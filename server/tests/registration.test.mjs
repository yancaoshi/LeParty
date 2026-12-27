import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import express from "express";

// Isolate SQLite DB and uploads directory BEFORE importing db.js
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "partylive-reg-ut-"));
process.env.PARTYLIVE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.PARTYLIVE_UPLOADS_DIR = path.join(tmpDir, "uploads");
process.env.ADMIN_DEFAULT_PASSWORD = "ut-admin-pass";
process.env.HOST_DEFAULT_PASSWORD = "ut-host-pass";

const { db, uploadsDir } = await import("../src/db.js");
const {
  getImageDimensions,
  validateDataUrlMinSize,
  saveBase64DataUrl,
  readUploadAsDataUrl,
} = await import("../src/routes/uploads.js");
const { registrationRouter } = await import("../src/routes/registration.js");
const { staffRouter } = await import("../src/routes/staff.js");
const { createApiRouter } = await import("../src/routes/api.js");
const { withBase } = await import("../../client-shared/basePath.js");

// ---------- Synthetic Image Generators (PNG / JPEG / WebP) ----------
function makePngBuffer(width, height, fillByte = 0) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (b) => {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height, fillByte);
  for (let y = 0; y < height; y++) raw[y * (width * 3 + 1)] = 0;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

function makePngDataUrl(w, h, fillByte = 10) {
  return `data:image/png;base64,${makePngBuffer(w, h, fillByte).toString("base64")}`;
}

function makeMinimalJpegBuffer(width, height, { sofMarker = 0xc0, extraFillFf = false } = {}) {
  const parts = [Buffer.from([0xff, 0xd8])];
  // APP0 segment
  parts.push(Buffer.from([0xff, 0xe0, 0x00, 0x08, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]));
  if (extraFillFf) parts.push(Buffer.from([0xff, 0xff]));
  // SOF segment (length = 11, precision = 8, height, width, components = 1)
  const sof = Buffer.alloc(13);
  sof[0] = 0xff;
  sof[1] = sofMarker;
  sof.writeUInt16BE(11, 2);
  sof[4] = 8;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = 1;
  parts.push(sof);
  parts.push(Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
}

function makeWebpVp8xBuffer(width, height) {
  const buf = Buffer.alloc(30, 0);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  const w1 = width - 1;
  const h1 = height - 1;
  buf[24] = w1 & 0xff;
  buf[25] = (w1 >> 8) & 0xff;
  buf[26] = (w1 >> 16) & 0xff;
  buf[27] = h1 & 0xff;
  buf[28] = (h1 >> 8) & 0xff;
  buf[29] = (h1 >> 16) & 0xff;
  return buf;
}

const PHOTO_NOW_512 = makePngDataUrl(512, 512, 15);
const PHOTO_OLD_512 = makePngDataUrl(512, 512, 180);
const PHOTO_640 = makePngDataUrl(640, 640, 90);
const PHOTO_SMALL_W = makePngDataUrl(511, 600, 30);
const PHOTO_SMALL_H = makePngDataUrl(600, 511, 40);

// ---------- Ephemeral Express App for HTTP Integration UTs ----------
let server;
let baseUrl;
let adminToken = "";
let hostToken = "";
let sessionId = "";

const noopIo = { to: () => ({ emit: () => {} }) };

async function reqJson(urlPath, { method = "GET", body, token, headers = {} } = {}) {
  const h = {
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(token ? { "x-staff-token": token } : {}),
    ...headers,
  };
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

before(async () => {
  const app = express();
  app.use(express.json({ limit: "30mb" }));
  app.use("/api/staff", staffRouter);
  app.use("/api/registrations", registrationRouter);
  app.use("/api", createApiRouter(noopIo));

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;

  // Log in as admin & host, and create a test session
  const aRes = await reqJson("/api/staff/login", {
    method: "POST",
    body: { username: "admin", password: "ut-admin-pass", requiredRole: "admin" },
  });
  assert.equal(aRes.status, 200);
  adminToken = aRes.data.token;

  const hRes = await reqJson("/api/staff/login", {
    method: "POST",
    body: { username: "host", password: "ut-host-pass", requiredRole: "host" },
  });
  assert.equal(hRes.status, 200);
  hostToken = hRes.data.token;

  const sRes = await reqJson("/api/sessions", {
    method: "POST",
    body: { name: "注册单元测试活动" },
  });
  assert.equal(sRes.status, 201);
  sessionId = sRes.data.session.id;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    db.close();
  } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ====================================================================
// 1. PURE UNIT TESTS: Image Dimension Parser, Photo Storage, BasePath
// ====================================================================
describe("1. Image Validation & Storage Helpers (uploads.js)", () => {
  it("parses PNG dimensions accurately", () => {
    const dims = getImageDimensions(makePngBuffer(512, 640));
    assert.deepEqual(dims, { width: 512, height: 640 });
  });

  it("parses baseline JPEG (SOF0), progressive JPEG (SOF2), and JPEG with 0xFF fill bytes", () => {
    assert.deepEqual(getImageDimensions(makeMinimalJpegBuffer(800, 600, { sofMarker: 0xc0 })), { width: 800, height: 600 });
    assert.deepEqual(getImageDimensions(makeMinimalJpegBuffer(1024, 768, { sofMarker: 0xc2 })), { width: 1024, height: 768 });
    assert.deepEqual(getImageDimensions(makeMinimalJpegBuffer(512, 512, { sofMarker: 0xc0, extraFillFf: true })), {
      width: 512,
      height: 512,
    });
  });

  it("handles malformed JPEG with len < 2 without hanging or crashing", () => {
    const badJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0xff, 0xd9, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    assert.equal(getImageDimensions(badJpeg), null);
  });

  it("parses WebP VP8X dimensions accurately", () => {
    assert.deepEqual(getImageDimensions(makeWebpVp8xBuffer(1080, 1920)), { width: 1080, height: 1920 });
  });

  it("rejects non-image/short buffers cleanly", () => {
    assert.equal(getImageDimensions(Buffer.from("hello")), null);
    assert.equal(getImageDimensions(null), null);
  });

  it("validateDataUrlMinSize enforces >= 512x512 on both width and height", () => {
    assert.equal(validateDataUrlMinSize(PHOTO_NOW_512, 512, 512).ok, true);
    assert.equal(validateDataUrlMinSize(PHOTO_SMALL_W, 512, 512).error, "photo_too_small");
    assert.equal(validateDataUrlMinSize(PHOTO_SMALL_H, 512, 512).error, "photo_too_small");
    assert.equal(validateDataUrlMinSize("not-a-data-url", 512, 512).error, "invalid_data_url");
    assert.equal(validateDataUrlMinSize("data:image/png;base64,AAAA", 512, 512).error, "unreadable_image");
  });

  it("saveBase64DataUrl & readUploadAsDataUrl round-trip in isolated uploadsDir and block traversal", () => {
    const savedUrl = saveBase64DataUrl(PHOTO_NOW_512, "ut");
    assert.ok(savedUrl.startsWith("/uploads/ut-"));
    const diskPath = path.join(uploadsDir, path.basename(savedUrl));
    assert.ok(fs.existsSync(diskPath));
    const roundTrip = readUploadAsDataUrl(savedUrl);
    assert.equal(roundTrip, PHOTO_NOW_512);
    // Traversal / invalid paths return empty string
    assert.equal(readUploadAsDataUrl("/etc/passwd"), "");
    assert.equal(readUploadAsDataUrl("/uploads/does-not-exist.png"), "");
  });

  it("withBase leaves external/data/blob URLs untouched", () => {
    assert.equal(withBase("https://example.com/a.png"), "https://example.com/a.png");
    assert.equal(withBase("data:image/png;base64,abc"), "data:image/png;base64,abc");
    assert.equal(withBase("blob:http://localhost/123"), "blob:http://localhost/123");
    assert.equal(withBase("/api/registrations"), "/api/registrations");
  });
});

// ====================================================================
// 2. STEP 1: Real-Time Username Availability & Format Validation
// ====================================================================
describe("2. Step 1: GET /api/registrations/check-username", () => {
  it("rejects empty, 1-char, >32-char, and whitespace usernames", async () => {
    const empty = await reqJson("/api/registrations/check-username?username=");
    assert.equal(empty.data.available, false);
    assert.equal(empty.data.reason, "empty");

    const short = await reqJson("/api/registrations/check-username?username=a");
    assert.equal(short.data.available, false);
    assert.equal(short.data.reason, "too_short");

    const longName = "u".repeat(33);
    const tooLong = await reqJson(`/api/registrations/check-username?username=${longName}`);
    assert.equal(tooLong.data.available, false);
    assert.equal(tooLong.data.reason, "too_long");

    const space = await reqJson("/api/registrations/check-username?username=lin%20xiao");
    assert.equal(space.data.available, false);
    assert.equal(space.data.reason, "has_whitespace");
  });

  it("accepts valid unused usernames (phone, Chinese, alphanumeric)", async () => {
    for (const u of ["13800138000", "林晓同学", "alice_01"]) {
      const res = await reqJson(`/api/registrations/check-username?username=${encodeURIComponent(u)}`);
      assert.equal(res.status, 200);
      assert.equal(res.data.available, true);
      assert.equal(res.data.reason, "available");
    }
  });
});

// ====================================================================
// 3. STEP 1-3: Registration Creation, Validation & Concurrency
// ====================================================================
describe("3. POST /api/registrations (Phone, Username, Real Info & Photos)", () => {
  const basePayload = {
    phone: "13912345678",
    username: "user_valid_1",
    password: "pass123",
    securityQuestion: "我们班主任（或直属领导）姓什么？",
    securityAnswer: "王老师",
    note: "高三2班",
    name: "张伟",
    employeeNo: "101",
    photoNowDataUrl: PHOTO_NOW_512,
    photoOldDataUrl: PHOTO_OLD_512,
  };

  it("rejects invalid China mainland mobile numbers", async () => {
    for (const badPhone of ["", "12345678901", "1380013800", "138001380001", "23800138000", "1380013800a"]) {
      const r = await reqJson("/api/registrations", {
        method: "POST",
        body: { ...basePayload, phone: badPhone },
      });
      assert.equal(r.status, 400, `phone=${badPhone}`);
      assert.equal(r.data.error, "invalid_phone");
    }
  });

  it("rejects bad username, short password, missing security Q/A, and missing real name", async () => {
    const badSpace = await reqJson("/api/registrations", { method: "POST", body: { ...basePayload, username: "a b" } });
    assert.equal(badSpace.status, 400);
    assert.equal(badSpace.data.error, "invalid_username");

    const badPass = await reqJson("/api/registrations", { method: "POST", body: { ...basePayload, password: "123" } });
    assert.equal(badPass.status, 400);
    assert.equal(badPass.data.error, "password_required");

    const badSec = await reqJson("/api/registrations", { method: "POST", body: { ...basePayload, securityAnswer: "   " } });
    assert.equal(badSec.status, 400);
    assert.equal(badSec.data.error, "security_question_required");

    const badName = await reqJson("/api/registrations", { method: "POST", body: { ...basePayload, name: "" } });
    assert.equal(badName.status, 400);
    assert.equal(badName.data.error, "name_required");
  });

  it("enforces Photo 1 required (>=512x512) and Photo 2 optional (>=512x512 & != Photo 1)", async () => {
    const noPhoto1 = await reqJson("/api/registrations", {
      method: "POST",
      body: { ...basePayload, photoNowDataUrl: "", photoOldDataUrl: "" },
    });
    assert.equal(noPhoto1.status, 400);
    assert.equal(noPhoto1.data.error, "photo1_required");

    const smallPhoto1 = await reqJson("/api/registrations", {
      method: "POST",
      body: { ...basePayload, photoNowDataUrl: PHOTO_SMALL_W },
    });
    assert.equal(smallPhoto1.status, 400);
    assert.equal(smallPhoto1.data.error, "photo_too_small");

    const smallPhoto2 = await reqJson("/api/registrations", {
      method: "POST",
      body: { ...basePayload, photoOldDataUrl: PHOTO_SMALL_H },
    });
    assert.equal(smallPhoto2.status, 400);
    assert.equal(smallPhoto2.data.error, "photo_too_small");

    const dupPhoto2 = await reqJson("/api/registrations", {
      method: "POST",
      body: { ...basePayload, photoNowDataUrl: PHOTO_NOW_512, photoOldDataUrl: PHOTO_NOW_512 },
    });
    assert.equal(dupPhoto2.status, 400);
    assert.equal(dupPhoto2.data.error, "duplicate_photo");
  });

  it("creates registration with BOTH photos, persists all fields, and never exposes password hashes", async () => {
    const res = await reqJson("/api/registrations", { method: "POST", body: basePayload });
    assert.equal(res.status, 201);
    assert.equal(res.data.ok, true);
    const reg = res.data.registrant;
    assert.equal(reg.username, "user_valid_1");
    assert.equal(reg.phone, "13912345678");
    assert.equal(reg.name, "张伟");
    assert.equal(reg.employee_no, "101");
    assert.equal(reg.note, "高三2班");
    assert.equal(reg.admin_approval_status, "pending");
    assert.ok(reg.photo_now_path.startsWith("/uploads/now-"));
    assert.ok(reg.photo_old_path.startsWith("/uploads/old-"));
    assert.equal(reg.password_hash, undefined);
    assert.equal(reg.security_answer_hash, undefined);

    // check-username now immediately reports taken!
    const chk = await reqJson("/api/registrations/check-username?username=user_valid_1");
    assert.equal(chk.data.available, false);
    assert.equal(chk.data.reason, "taken");
  });

  it("auto-defaults username to phone when username is omitted, and allows skipping optional Photo 2", async () => {
    const res = await reqJson("/api/registrations", {
      method: "POST",
      body: {
        phone: "13800009999",
        username: "",
        password: "pass456",
        securityQuestion: "你的家乡在哪个城市？",
        securityAnswer: "Chengdu",
        name: "李娜",
        employeeNo: "E-009",
        note: "研发部",
        photoNowDataUrl: PHOTO_640,
        photoOldDataUrl: "",
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.registrant.username, "13800009999");
    assert.ok(res.data.registrant.photo_now_path.startsWith("/uploads/now-"));
    assert.equal(res.data.registrant.photo_old_path, "");
  });

  it("handles 5 concurrent duplicate registrations safely (1x 201 + 4x 409, zero 500s, no orphan files)", async () => {
    const beforeFiles = fs.readdirSync(uploadsDir).length;
    const attempts = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        reqJson("/api/registrations", {
          method: "POST",
          body: {
            ...basePayload,
            phone: `1370000000${i}`,
            username: "race_same_user",
            employeeNo: "",
            photoNowDataUrl: PHOTO_NOW_512,
            photoOldDataUrl: "",
          },
        })
      )
    );
    const created = attempts.filter((r) => r.status === 201);
    const conflicts = attempts.filter((r) => r.status === 409 && r.data.error === "username_taken");
    assert.equal(created.length, 1);
    assert.equal(conflicts.length, 4);
    // Only 1 photo file should remain on disk for the single winner
    assert.equal(fs.readdirSync(uploadsDir).length, beforeFiles + 1);
  });
});

// ====================================================================
// 4. LOGIN, APPROVAL GATE, REJECTION BLOCK & RE-LOGIN
// ====================================================================
describe("4. Login, Optional Approval Gate, Rejection Block & Re-Login", () => {
  let reg1Id = "";
  let reg2Id = "";

  before(async () => {
    const list = await reqJson("/api/registrations", { token: adminToken });
    reg1Id = list.data.registrants.find((r) => r.username === "user_valid_1").id;
    reg2Id = list.data.registrants.find((r) => r.username === "13800009999").id;
  });

  it("blocks pending user when require_registration_approval=1, allows when approved", async () => {
    await reqJson(`/api/sessions/${sessionId}`, {
      method: "PATCH",
      body: { require_registration_approval: true },
    });

    const blocked = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "user_valid_1", password: "pass123" },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.error, "approval_pending");

    // Admin approves reg1 (and verify employee_no returned in approval response)
    const appr = await reqJson(`/api/registrations/${reg1Id}/approval`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "approved" },
    });
    assert.equal(appr.status, 200);
    assert.equal(appr.data.registrant.admin_approval_status, "approved");
    assert.equal(appr.data.registrant.employee_no, "101");

    // Now login by phone number works!
    const loginByPhone = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "13912345678", password: "pass123" },
    });
    assert.equal(loginByPhone.status, 200);
    assert.equal(loginByPhone.data.participant.nickname, "张伟");
    assert.equal(loginByPhone.data.participant.employee_no, "101");
    assert.equal(loginByPhone.data.participant.seq_no, 1);

    // Re-login preserves token and seq_no
    const relogin = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "user_valid_1", password: "pass123" },
    });
    assert.equal(relogin.status, 200);
    assert.equal(relogin.data.token, loginByPhone.data.token);
    assert.equal(relogin.data.participant.seq_no, 1);
  });

  it("allows pending user directly when require_registration_approval=0, but ALWAYS blocks rejected user", async () => {
    await reqJson(`/api/sessions/${sessionId}`, {
      method: "PATCH",
      body: { require_registration_approval: false },
    });

    // Pending user (13800009999) succeeds when gate is off
    const okPending = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "13800009999", password: "pass456" },
    });
    assert.equal(okPending.status, 200);
    assert.equal(okPending.data.participant.seq_no, 2);

    // Reject reg2 -> MUST be blocked with exact message even with approval gate off
    await reqJson(`/api/registrations/${reg2Id}/approval`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "rejected", rejectionReason: "信息不符" },
    });
    const rejectedLogin = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "13800009999", password: "pass456" },
    });
    assert.equal(rejectedLogin.status, 403);
    assert.equal(rejectedLogin.data.error, "registration_rejected");
    assert.equal(rejectedLogin.data.message, "请联系组织者核实身份");
  });

  it("blocks wrong password and blocks inactive participants from logging in", async () => {
    const wrongPw = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "user_valid_1", password: "wrong" },
    });
    assert.equal(wrongPw.status, 401);

    // Mark user_valid_1 participant inactive
    const s = await reqJson(`/api/sessions/${sessionId}?role=admin`);
    const p1 = s.data.participants.find((p) => p.nickname === "张伟");
    await reqJson(`/api/sessions/${sessionId}/participants/${p1.id}`, {
      method: "PATCH",
      body: { status: "inactive" },
    });

    const inactiveLogin = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "user_valid_1", password: "pass123" },
    });
    assert.equal(inactiveLogin.status, 403);

    // Restore active for subsequent tests
    await reqJson(`/api/sessions/${sessionId}/participants/${p1.id}`, {
      method: "PATCH",
      body: { status: "active" },
    });
  });
});

// ====================================================================
// 5. FORGOT PASSWORD & SECURITY QUESTION RESET
// ====================================================================
describe("5. Forgot Password via Preset Security Question", () => {
  it("looks up security question by username or phone, and handles unknown users", async () => {
    const byUser = await reqJson("/api/registrations/security-question?username=user_valid_1");
    assert.equal(byUser.status, 200);
    assert.equal(byUser.data.securityQuestion, "我们班主任（或直属领导）姓什么？");

    const byPhone = await reqJson("/api/registrations/security-question?username=13800009999");
    assert.equal(byPhone.status, 200);
    assert.equal(byPhone.data.securityQuestion, "你的家乡在哪个城市？");

    const missing = await reqJson("/api/registrations/security-question?username=nobody_here");
    assert.equal(missing.status, 404);
  });

  it("rejects wrong answer / short new password, and resets password with case-insensitive answer match", async () => {
    const wrong = await reqJson("/api/registrations/reset-password", {
      method: "POST",
      body: { username: "13800009999", securityAnswer: "Beijing", newPassword: "newpass789" },
    });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.data.error, "wrong_answer");

    const shortPw = await reqJson("/api/registrations/reset-password", {
      method: "POST",
      body: { username: "13800009999", securityAnswer: "chengdu", newPassword: "123" },
    });
    assert.equal(shortPw.status, 400);

    // Re-approve reg2 so we can test login after password reset
    const list = await reqJson("/api/registrations", { token: adminToken });
    const reg2Id = list.data.registrants.find((r) => r.username === "13800009999").id;
    await reqJson(`/api/registrations/${reg2Id}/approval`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "approved" },
    });

    const resetOk = await reqJson("/api/registrations/reset-password", {
      method: "POST",
      body: { username: "13800009999", securityAnswer: "  cHeNgDu  ", newPassword: "newpass789" },
    });
    assert.equal(resetOk.status, 200);

    // Old password fails, new password succeeds
    const oldLogin = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "13800009999", password: "pass456" },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "13800009999", password: "newpass789" },
    });
    assert.equal(newLogin.status, 200);
  });
});

// ====================================================================
// 6. ADMIN AUTH, PORTABLE EXPORT & IDEMPOTENT IMPORT
// ====================================================================
describe("6. Admin Auth Enforcement & Portable Export / Import Bundle", () => {
  it("enforces admin token (401 without token, 403 for host-only token)", async () => {
    for (const ep of ["/api/registrations", "/api/registrations/export", "/api/registrations/imports"]) {
      const noAuth = await reqJson(ep);
      assert.equal(noAuth.status, 401, `${ep} should require auth`);
      const hostAuth = await reqJson(ep, { token: hostToken });
      assert.equal(hostAuth.status, 403, `${ep} should reject host-only`);
    }
  });

  it("exports bundle with embedded base64 photos and imports idempotently + logs import history", async () => {
    const exp = await reqJson("/api/registrations/export", { token: adminToken });
    assert.equal(exp.status, 200);
    assert.equal(exp.data.format, "partylive-registrants-v1");
    assert.ok(exp.data.count >= 3);
    const rec1 = exp.data.records.find((r) => r.username === "user_valid_1");
    assert.ok(rec1.photo_now_data_url.startsWith("data:image/png;base64,"));
    assert.ok(rec1.photo_old_data_url.startsWith("data:image/png;base64,"));

    // Import bundle with 1 existing record (updated), 1 brand-new record, and 1 malformed record
    const imp = await reqJson("/api/registrations/import", {
      method: "POST",
      token: adminToken,
      body: {
        records: [
          { ...rec1, note: "高三2班（已更新）" },
          {
            external_reg_id: "ext-new-1",
            username: "imported_new_user",
            password: "init999",
            phone: "13600001111",
            name: "导入新同学",
            employee_no: "E-777",
            note: "校友会",
            photo_now_data_url: PHOTO_640,
          },
          { username: "", name: "" }, // invalid -> failedCount = 1
        ],
      },
    });
    assert.equal(imp.status, 200);
    assert.equal(imp.data.totalCount, 3);
    assert.equal(imp.data.successCount, 2);
    assert.equal(imp.data.failedCount, 1);

    const logs = await reqJson("/api/registrations/imports", { token: adminToken });
    assert.equal(logs.status, 200);
    assert.ok(logs.data.imports.length >= 1);
    assert.equal(logs.data.imports[0].success_count, 2);
    assert.equal(logs.data.imports[0].failed_count, 1);

    // Imported new user can log in immediately
    const impLogin = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "imported_new_user", password: "init999" },
    });
    assert.equal(impLogin.status, 200);
    assert.equal(impLogin.data.participant.employee_no, "E-777");
  });
});

// ====================================================================
// 7. STUDENT / EMPLOYEE ID UNIQUENESS CHECKS
// ====================================================================
describe("7. Student / Employee ID Uniqueness (check-employee-no & POST)", () => {
  it("allows empty employeeNo, rejects spaces/too-long, and checks case-insensitive uniqueness", async () => {
    const empty = await reqJson("/api/registrations/check-employee-no?employeeNo=");
    assert.equal(empty.status, 200);
    assert.equal(empty.data.available, true);

    const space = await reqJson("/api/registrations/check-employee-no?employeeNo=E%20001");
    assert.equal(space.data.available, false);
    assert.equal(space.data.reason, "has_whitespace");

    const fresh = await reqJson("/api/registrations/check-employee-no?employeeNo=E-888");
    assert.equal(fresh.data.available, true);

    // E-009 was registered by 13800009999 -> lowercase e-009 must be detected as taken
    const taken = await reqJson("/api/registrations/check-employee-no?employeeNo=e-009");
    assert.equal(taken.data.available, false);
    assert.equal(taken.data.reason, "taken");

    // With excludeId of the owner, e-009 is allowed
    const list = await reqJson("/api/registrations", { token: adminToken });
    const owner = list.data.registrants.find((r) => r.username === "13800009999");
    const selfOk = await reqJson(`/api/registrations/check-employee-no?employeeNo=e-009&excludeId=${owner.id}`);
    assert.equal(selfOk.data.available, true);
  });

  it("blocks duplicate employeeNo on POST /api/registrations (409) without leaving orphan files, while allowing multiple empty employeeNos", async () => {
    const beforeFiles = fs.readdirSync(uploadsDir).length;
    const dupEmp = await reqJson("/api/registrations", {
      method: "POST",
      body: {
        phone: "13511112222",
        username: "dup_emp_user",
        password: "pass123",
        securityQuestion: "你的家乡在哪个城市？",
        securityAnswer: "上海",
        name: "重复工号测试",
        employeeNo: "e-009", // collides case-insensitively with E-009
        photoNowDataUrl: PHOTO_NOW_512,
      },
    });
    assert.equal(dupEmp.status, 409);
    assert.equal(dupEmp.data.error, "employee_no_taken");
    assert.equal(fs.readdirSync(uploadsDir).length, beforeFiles);

    // Empty employeeNo succeeds even when other registrants also have empty employeeNo
    const okEmpty = await reqJson("/api/registrations", {
      method: "POST",
      body: {
        phone: "13511113333",
        username: "empty_emp_user",
        password: "pass123",
        securityQuestion: "你的家乡在哪个城市？",
        securityAnswer: "上海",
        name: "无工号用户",
        employeeNo: "",
        photoNowDataUrl: PHOTO_NOW_512,
      },
    });
    assert.equal(okEmpty.status, 201);
  });
});

// ====================================================================
// 8. SELF-SERVICE PROFILE EDIT (Auth, Info, Photos, Sync & Password)
// ====================================================================
describe("8. Self-Service Profile Edit (POST /profile/auth & PUT /profile)", () => {
  let profileToken = "";

  it("authenticates registrant via username or phone, and rejects wrong credentials", async () => {
    const bad = await reqJson("/api/registrations/profile/auth", {
      method: "POST",
      body: { username: "user_valid_1", password: "wrong" },
    });
    assert.equal(bad.status, 401);

    const ok = await reqJson("/api/registrations/profile/auth", {
      method: "POST",
      body: { username: "13912345678", password: "pass123" },
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.data.profileToken);
    assert.equal(ok.data.registrant.username, "user_valid_1");
    assert.equal(ok.data.registrant.password_hash, undefined);
    profileToken = ok.data.profileToken;
  });

  it("rejects tampered token, duplicate username/employeeNo, and duplicate photo1===photo2", async () => {
    const badTok = await reqJson("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": "invalid.token" },
      body: { name: "Hacker" },
    });
    assert.equal(badTok.status, 401);

    const dupUser = await reqJson("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": profileToken },
      body: { username: "13800009999" },
    });
    assert.equal(dupUser.status, 409);
    assert.equal(dupUser.data.error, "username_taken");

    const dupEmp = await reqJson("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": profileToken },
      body: { employeeNo: "e-009" },
    });
    assert.equal(dupEmp.status, 409);
    assert.equal(dupEmp.data.error, "employee_no_taken");

    // Replacing Photo 2 with exact same image as existing Photo 1 must be blocked!
    const dupPhoto = await reqJson("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": profileToken },
      body: { photoOldDataUrl: PHOTO_NOW_512 },
    });
    assert.equal(dupPhoto.status, 400);
    assert.equal(dupPhoto.data.error, "duplicate_photo");
  });

  it("updates profile, swaps photos, syncs linked participant, and invalidates old token on password change", async () => {
    const upd = await reqJson("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": profileToken },
      body: {
        name: "张伟（已修改）",
        note: "高三1班",
        employeeNo: "101-A",
        photoNowDataUrl: PHOTO_640,
        removePhotoOld: true,
        newPassword: "updatedPw888",
      },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.registrant.name, "张伟（已修改）");
    assert.equal(upd.data.registrant.note, "高三1班");
    assert.equal(upd.data.registrant.employee_no, "101-A");
    assert.equal(upd.data.registrant.photo_old_path, "");
    assert.ok(upd.data.profileToken && upd.data.profileToken !== profileToken);

    // Old token must now be invalidated because password changed
    const stale = await reqJson("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": profileToken },
      body: { note: "stale" },
    });
    assert.equal(stale.status, 401);

    // Linked session participant must have synced name & employee_no
    const sess = await reqJson(`/api/sessions/${sessionId}?role=admin`);
    const p = sess.data.participants.find((x) => x.employee_no === "101-A");
    assert.ok(p && p.nickname === "张伟（已修改）", "participant synced from profile edit");

    // Login with new password works and returns profileToken + registrant
    const relogin = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "user_valid_1", password: "updatedPw888" },
    });
    assert.equal(relogin.status, 200);
    assert.ok(relogin.data.profileToken && relogin.data.registrant?.id);

    // GET /sessions/:id/me also returns profileToken & registrant for page-reload personal center
    const meRes = await reqJson(`/api/sessions/${sessionId}/me?token=${encodeURIComponent(relogin.data.token)}`);
    assert.equal(meRes.status, 200);
    assert.ok(meRes.data.profileToken && meRes.data.registrant?.username === "user_valid_1");
  });

  it("allows rejected user to receive profileToken on login, edit profile, and automatically return to pending status", async () => {
    const list = await reqJson("/api/registrations", { token: adminToken });
    const target = list.data.registrants.find((r) => r.username === "empty_emp_user");
    assert.ok(target);

    // Reject the registrant
    await reqJson(`/api/registrations/${target.id}/approval`, {
      method: "PATCH",
      token: adminToken,
      body: { status: "rejected", rejectionReason: "姓名有误" },
    });

    // Login still blocks interactive play with 403, BUT includes profileToken so user can edit!
    const loginBlocked = await reqJson("/api/registrations/login", {
      method: "POST",
      body: { sessionId, username: "empty_emp_user", password: "pass123" },
    });
    assert.equal(loginBlocked.status, 403);
    assert.equal(loginBlocked.data.error, "registration_rejected");
    assert.ok(loginBlocked.data.profileToken && loginBlocked.data.registrant?.id === target.id);

    // Editing profile succeeds and resets rejected -> pending for admin re-review
    const fixed = await reqJson("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": loginBlocked.data.profileToken },
      body: { name: "已更正真实姓名" },
    });
    assert.equal(fixed.status, 200);
    assert.equal(fixed.data.registrant.name, "已更正真实姓名");
    assert.equal(fixed.data.registrant.admin_approval_status, "pending");
  });
});

describe("Photo rules (admin decides whether photo 1 / photo 2 are required)", () => {
  const setRules = (photo1, photo2, token = adminToken) =>
    reqJson("/api/registrations/photo-rules", { method: "POST", token, body: { photo1, photo2, sessionId } });
  let seq = 0;
  const register = (photos) =>
    reqJson("/api/registrations", {
      method: "POST",
      body: {
        phone: `1370000${String(++seq).padStart(4, "0")}`,
        password: "pass123",
        securityQuestion: "问题",
        securityAnswer: "答案",
        name: `照片规则${seq}`,
        sessionId,
        ...photos,
      },
    });

  it("only admins can change the rules, and the public form can read them", async () => {
    assert.ok([401, 403].includes((await setRules(false, false, "")).status));
    assert.ok([401, 403].includes((await setRules(false, false, hostToken)).status));
    assert.equal((await reqJson("/api/registrations/photo-rules", { method: "POST", token: adminToken, body: { photo1: "yes" } })).status, 400);
    assert.deepEqual((await setRules(false, true)).data.photo_rules, { photo1: false, photo2: true });
    const pub = await reqJson(`/api/registrations/branding?session=${sessionId}`);
    assert.deepEqual(pub.data.photo_rules, { photo1: false, photo2: true });
  });

  it("enforces the configured rules on registration", async () => {
    await setRules(false, false);
    assert.equal((await register({})).ok, true);
    await setRules(true, true);
    assert.equal((await register({ photoOldDataUrl: PHOTO_OLD_512 })).data.error, "photo1_required");
    assert.equal((await register({ photoNowDataUrl: PHOTO_NOW_512 })).data.error, "photo2_required");
    assert.equal((await register({ photoNowDataUrl: PHOTO_NOW_512, photoOldDataUrl: PHOTO_OLD_512 })).ok, true);
  });

  it("a required photo cannot be removed later, an optional one can", async () => {
    const username = `1370000${String(seq).padStart(4, "0")}`;
    const auth = await reqJson("/api/registrations/profile/auth", { method: "POST", body: { username, password: "pass123" } });
    const edit = (body) => reqJson("/api/registrations/profile", { method: "PUT", headers: { "x-profile-token": auth.data.profileToken }, body });
    assert.equal((await edit({ removePhotoNow: true })).data.error, "photo1_required");
    assert.equal((await edit({ removePhotoOld: true })).data.error, "photo2_required");
    await setRules(false, false);
    const done = await edit({ removePhotoNow: true, removePhotoOld: true });
    assert.equal(done.data.registrant.photo_now_path + done.data.registrant.photo_old_path, "");
    await setRules(true, false);
  });
});
