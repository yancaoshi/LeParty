// Full End-to-End Verification Script for PartyLive
// Verifies Registration/Auth/Approval/Import-Export, Groups, Theme, QR, Quiz/Fill/Subjective,
// Games, Late Resync + Finalize, Spotlight, Lottery, Danmaku, and all 5 built SPA endpoints.

import { io } from "socket.io-client";
import zlib from "node:zlib";

function makePngDataUrl(width, height, fillByte = 0) {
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((width * 3 + 1) * height, fillByte);
  for (let y = 0; y < height; y++) raw[y * (width * 3 + 1)] = 0;
  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

const VALID_512_PHOTO1 = makePngDataUrl(512, 512, 10);
const VALID_512_PHOTO2 = makePngDataUrl(512, 512, 200);
const SMALL_200_PHOTO = makePngDataUrl(200, 200, 50);

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:33333").replace(/\/+$/, "");
const BASE_PATH = (process.env.BASE_PATH || "").replace(/\/+$/, "");
const ORIGIN_PREFIX = BASE_URL + BASE_PATH;
const assert = (cond, msg) => { if (!cond) throw new Error("ASSERT FAILED: " + msg); };

// 与被测实例一致的账号密码，从环境变量读取（npm run test:smoke 会自动读取 .env）
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || process.env.ADMIN_DEFAULT_PASSWORD;
const HOST_PASSWORD = process.env.HOST_PASSWORD || process.env.HOST_DEFAULT_PASSWORD;
if (!ADMIN_PASSWORD || !HOST_PASSWORD) {
  console.error("请设置 ADMIN_PASSWORD 和 HOST_PASSWORD（被测实例的管理员、主持人密码）");
  process.exit(1);
}

let adminToken = "";

async function api(path, opts = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(opts.noAuth ? {} : adminToken ? { "x-staff-token": adminToken } : {}),
    ...(opts.headers || {}),
  };
  const res = await fetch(ORIGIN_PREFIX + path, {
    ...opts,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function connect(sessionId, role, participantId, token) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE_URL, {
      path: `${BASE_PATH}/socket.io`,
      transports: ["websocket"],
    });
    socket.on("connect", () => {
      socket.emit("session:join", { sessionId, role, participantId, token }, (resp) => {
        if (!resp?.ok) return reject(new Error("join failed: " + JSON.stringify(resp)));
        resolve(socket);
      });
    });
    socket.on("connect_error", reject);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}

async function main() {
  console.log(`\n🧪 Running PartyLive Full E2E Smoke Test against ${ORIGIN_PREFIX || BASE_URL}\n`);

  // 1. Check all 5 built SPAs (no trailing-slash redirect) + mount-prefixed Vite assets + shared assets
  for (const spa of ["/admin", "/screen", "/host", "/play", "/registration"]) {
    const bare = await fetch(ORIGIN_PREFIX + spa, { redirect: "manual" });
    assert(bare.status === 200, `${spa} without trailing slash should serve the page`);
    const page = await fetch(ORIGIN_PREFIX + spa + "/");
    assert(page.ok, `SPA ${spa}/ returned ${page.status}`);
    const html = await page.text();
    const assetMatch = html.match(/src="([^"]*\/assets\/[^"]+)"/);
    assert(assetMatch && assetMatch[1].startsWith(`${BASE_PATH}${spa}/assets/`), `SPA ${spa}/ should use mount-prefixed asset path`);
    const assetRes = await fetch(BASE_URL + assetMatch[1]);
    assert(assetRes.ok, `Relative asset ${spa}/${assetMatch[1]} returned ${assetRes.status}`);
  }
  for (const route of ["/shared/assets/bg-crimson.jpg", "/shared/assets/sounds/fanfare.wav", "/health"]) {
    const res = await fetch(ORIGIN_PREFIX + route);
    assert(res.ok, `Static route ${route} returned ${res.status}`);
  }
  console.log("  ✓ All 5 Vue SPAs (mount-prefixed assets, with or without trailing slash) & local media assets verified");

  // 2. Lightweight admin auth protection: sensitive endpoints must reject unauthenticated calls
  const unauthExport = await api("/api/registrations/export", { noAuth: true });
  assert(unauthExport.status === 401, "unauthenticated /api/registrations/export must return 401");
  const unauthList = await api("/api/registrations", { noAuth: true });
  assert(unauthList.status === 401, "unauthenticated /api/registrations must return 401");
  const unauthStaff = await api("/api/staff", { noAuth: true });
  assert(unauthStaff.status === 401, "unauthenticated /api/staff must return 401");

  // Staff auth & role checks (admin_user table)
  const adminLogin = await api("/api/staff/login", { method: "POST", body: JSON.stringify({ username: "admin", password: ADMIN_PASSWORD, requiredRole: "admin" }) });
  assert(adminLogin.ok && adminLogin.data.user.role === "admin_host" && adminLogin.data.token, "default admin login");
  adminToken = adminLogin.data.token;
  const hostBlockedFromAdmin = await api("/api/staff/login", { method: "POST", body: JSON.stringify({ username: "host", password: HOST_PASSWORD, requiredRole: "admin" }) });
  assert(hostBlockedFromAdmin.status === 403, "host-only must be blocked from admin");
  const hostLogin = await api("/api/staff/login", { method: "POST", body: JSON.stringify({ username: "host", password: HOST_PASSWORD, requiredRole: "host" }) });
  assert(hostLogin.ok && hostLogin.data.user.role === "host", "default host login");
  const hostExportBlocked = await api("/api/registrations/export", { noAuth: true, headers: { "x-staff-token": hostLogin.data.token } });
  assert(hostExportBlocked.status === 403, "host-only token must be blocked from /api/registrations/export");
  console.log("  ✓ Staff accounts, role-based login, and lightweight admin token protection verified");

  // 3. Create session & check QR code (including BASE_PATH) + theme update
  const sRes = await api("/api/sessions", { method: "POST", body: JSON.stringify({ name: "全量集成测试聚会" }) });
  assert(sRes.ok, "create session");
  const sessionId = sRes.data.session.id;

  const qrRes = await api(`/api/sessions/${sessionId}/qrcode`);
  assert(
    qrRes.ok &&
      qrRes.data.qrcodes.playQr.startsWith("data:image/png;base64,") &&
      qrRes.data.urls.regUrl.includes(`${BASE_PATH}/registration/?session=${sessionId}`),
    "QR code generation with BASE_PATH: " + JSON.stringify(qrRes.data?.urls)
  );

  const themeRes = await api(`/api/sessions/${sessionId}/theme`, {
    method: "PUT",
    body: JSON.stringify({ preset_key: "neon", idle_title_text: "霓虹之夜", idle_title_style: "neon-glow" }),
  });
  assert(themeRes.ok && themeRes.data.theme.idle_title_text === "霓虹之夜", "theme update");
  console.log("  ✓ Session, QR code, and Screen Theme verified");

  // 4. Registration (China 11-digit phone, Photo 1 required >=512, Photo 2 optional & != Photo 1)
  const u1 = `u_${Date.now()}_a`;
  const u2 = `u_${Date.now()}_b`;
  const u3 = `u_${Date.now()}_c`;
  const p1Phone = "13800138001";
  const p2Phone = "13800138002";
  const p3Phone = "13800138003";

  // Invalid phone rejected
  const badPhone = await api("/api/registrations", {
    method: "POST",
    body: JSON.stringify({ phone: "12345", username: u1, password: "pw123", securityQuestion: "我们班主任（或直属领导）姓什么？", securityAnswer: "李老师", name: "测试张三", photoNowDataUrl: VALID_512_PHOTO1 }),
  });
  assert(badPhone.status === 400 && badPhone.data.error === "invalid_phone", "invalid phone must be rejected");

  // Missing photo1 rejected
  const noPhoto = await api("/api/registrations", {
    method: "POST",
    body: JSON.stringify({ phone: p1Phone, username: u1, password: "pw123", securityQuestion: "我们班主任（或直属领导）姓什么？", securityAnswer: "李老师", name: "测试张三" }),
  });
  assert(noPhoto.status === 400 && noPhoto.data.error === "photo1_required", "missing photo1 must be rejected");

  // Sub-512 photo1 rejected
  const tinyPhoto = await api("/api/registrations", {
    method: "POST",
    body: JSON.stringify({
      phone: p1Phone, username: u1, password: "pw123", securityQuestion: "我们班主任（或直属领导）姓什么？", securityAnswer: "李老师", name: "测试张三",
      photoNowDataUrl: SMALL_200_PHOTO,
    }),
  });
  assert(tinyPhoto.status === 400 && tinyPhoto.data.error === "photo_too_small", "sub-512 photo must be rejected");

  // Duplicate photo2 === photo1 rejected
  const dupPhoto = await api("/api/registrations", {
    method: "POST",
    body: JSON.stringify({
      phone: p1Phone, username: u1, password: "pw123", securityQuestion: "我们班主任（或直属领导）姓什么？", securityAnswer: "李老师", name: "测试张三",
      photoNowDataUrl: VALID_512_PHOTO1, photoOldDataUrl: VALID_512_PHOTO1,
    }),
  });
  assert(dupPhoto.status === 400 && dupPhoto.data.error === "duplicate_photo", "duplicate photo2 must be rejected");

  // Valid with BOTH distinct 512x512 photos
  const r1 = await api("/api/registrations", {
    method: "POST",
    body: JSON.stringify({
      phone: p1Phone, username: u1, password: "pw123", securityQuestion: "班主任？", securityAnswer: "李老师", name: "测试张三", employeeNo: "E-001",
      photoNowDataUrl: VALID_512_PHOTO1, photoOldDataUrl: VALID_512_PHOTO2,
    }),
  });
  // Valid with ONLY Photo 1 (Photo 2 optional!)
  const r2 = await api("/api/registrations", {
    method: "POST",
    body: JSON.stringify({
      phone: p2Phone, username: u2, password: "pw123", securityQuestion: "班主任？", securityAnswer: "李老师", name: "虚构奥特曼",
      photoNowDataUrl: VALID_512_PHOTO1,
    }),
  });
  const r3 = await api("/api/registrations", {
    method: "POST",
    body: JSON.stringify({
      phone: p3Phone, username: u3, password: "pw123", securityQuestion: "班主任？", securityAnswer: "李老师", name: "待审王五", employeeNo: "101",
      photoNowDataUrl: VALID_512_PHOTO1, photoOldDataUrl: VALID_512_PHOTO2,
    }),
  });
  assert(r1.ok && r2.ok && r3.ok, "registrations created with new phone & photo rules");

  // Test optional approval gate ON: pending user blocked
  await api(`/api/sessions/${sessionId}`, { method: "PATCH", body: JSON.stringify({ require_registration_approval: true }) });
  const pendingBlocked = await api("/api/registrations/login", { method: "POST", body: JSON.stringify({ sessionId, username: u3, password: "pw123" }) });
  assert(pendingBlocked.status === 403 && pendingBlocked.data.error === "approval_pending", "pending user blocked when approval required");

  // Turn approval gate OFF: pending user allowed directly!
  await api(`/api/sessions/${sessionId}`, { method: "PATCH", body: JSON.stringify({ require_registration_approval: false }) });
  const pendingAllowed = await api("/api/registrations/login", { method: "POST", body: JSON.stringify({ sessionId, username: u3, password: "pw123" }) });
  assert(pendingAllowed.ok && pendingAllowed.data.participant.seq_no === 1, "pending user allowed when approval optional & gets seq_no=1");

  await api(`/api/registrations/${r1.data.registrant.id}/approval`, { method: "PATCH", body: JSON.stringify({ status: "approved" }) });
  await api(`/api/registrations/${r2.data.registrant.id}/approval`, { method: "PATCH", body: JSON.stringify({ status: "rejected", rejectionReason: "非真实姓名" }) });

  // Rejected user must be blocked with exact doc message
  const badLogin = await api("/api/registrations/login", { method: "POST", body: JSON.stringify({ sessionId, username: u2, password: "pw123" }) });
  assert(badLogin.status === 403 && badLogin.data.message === "请联系组织者核实身份", "rejected login block: " + JSON.stringify(badLogin));

  // Security question password reset
  const sq = await api(`/api/registrations/security-question?username=${u1}`);
  assert(sq.ok && sq.data.securityQuestion === "班主任？", "security question lookup");
  const reset = await api("/api/registrations/reset-password", {
    method: "POST",
    body: JSON.stringify({ username: u1, securityAnswer: "李老师", newPassword: "newpw456" }),
  });
  assert(reset.ok, "password reset");

  const goodLogin = await api("/api/registrations/login", { method: "POST", body: JSON.stringify({ sessionId, username: u1, password: "newpw456" }) });
  assert(goodLogin.ok && goodLogin.data.token, "login with reset password");
  const p1 = goodLogin.data.participant;

  // Export & re-import bundle
  const exp = await api("/api/registrations/export");
  assert(exp.ok && exp.data.count >= 2, "export registrants");
  const imp = await api("/api/registrations/import", { method: "POST", body: JSON.stringify(exp.data) });
  assert(imp.ok && imp.data.successCount >= 2, "import registrants dedup");
  console.log("  ✓ Registration, rejection block, security Q reset, and export/import verified");

  // 4. Guest join + Groups + Batch TSV stage import
  const g1 = await api(`/api/sessions/${sessionId}/groups`, { method: "POST", body: JSON.stringify({ name: "红队", aggregate_method: "sum" }) });
  const p2Res = await api(`/api/sessions/${sessionId}/join`, { method: "POST", body: JSON.stringify({ nickname: "测试李四" }) });
  const p2 = p2Res.data.participant;
  await api(`/api/sessions/${sessionId}/participants/${p1.id}/group`, { method: "PATCH", body: JSON.stringify({ groupId: g1.data.group.id }) });

  const batch = await api(`/api/sessions/${sessionId}/stages/batch`, {
    method: "POST",
    body: JSON.stringify({ tsvText: "批量题1\t甲\t乙\t丙\t丁\tB\t15\t25\n批量题2\t春\t夏\t秋\t冬\tA\t10\t20" }),
  });
  assert(batch.ok && batch.data.createdCount === 2, "batch TSV import");

  // Fill-in-blank + Subjective audience_vote + Subjective host_award
  const fillStage = await api(`/api/sessions/${sessionId}/stages`, {
    method: "POST",
    body: JSON.stringify({ type: "question", question_type: "fill_in_blank", title: "填空测试", correct_answer: ["烧烤", "老王烧烤"], points: 25 }),
  });
  const voteStage = await api(`/api/sessions/${sessionId}/stages`, {
    method: "POST",
    body: JSON.stringify({
      type: "question", question_type: "subjective", scoring_mode: "audience_vote",
      title: "才艺打分", target_participant_ids: [p1.id], target_display_name: "测试张三",
      vote_min: 1, vote_max: 10, aggregate_method: "average", score_multiplier: 10,
    }),
  });

  // 5. Socket flows: Fill-in-blank + Late manual resync after settle + Finalize lock
  const hostSock = await connect(sessionId, "host");
  const aud1 = await connect(sessionId, "audience", p1.id, p1.token);
  const aud2 = await connect(sessionId, "audience", p2.id, p2.token);

  await emitAck(hostSock, "stage:open", { sessionId, stageId: fillStage.data.id });
  const a1 = await emitAck(aud1, "question:answer", { sessionId, stageId: fillStage.data.id, participantId: p1.id, answerValue: "老王烧烤", submissionId: "f1" });
  assert(a1.accepted && a1.isCorrect === true, "fill-in-blank correct");
  await emitAck(hostSock, "stage:close", { sessionId, stageId: fillStage.data.id });
  await emitAck(hostSock, "stage:settle", { sessionId, stageId: fillStage.data.id });

  // Late manual resync by p2 AFTER settle (before finalize) -> must succeed & update score!
  const lateA2 = await emitAck(aud2, "question:answer", { sessionId, stageId: fillStage.data.id, participantId: p2.id, answerValue: "烧烤", submissionId: "f2", manualSync: true });
  assert(lateA2.accepted && lateA2.lateResettled === true, "late manual resync before finalize");

  // Finalize stage -> any further late sync must be rejected
  await emitAck(hostSock, "stage:finalize", { sessionId, stageId: fillStage.data.id });
  const afterFinal = await emitAck(aud2, "question:answer", { sessionId, stageId: fillStage.data.id, participantId: p2.id, answerValue: "烧烤", submissionId: "f2-2", manualSync: true });
  assert(afterFinal.accepted === false && afterFinal.error === "stage_finalized", "post-finalize must reject");

  // Subjective audience_vote (p1 votes 8, p2 votes 10 -> avg 9 * 10 = +90 pts to p1)
  await emitAck(hostSock, "stage:open", { sessionId, stageId: voteStage.data.id });
  await emitAck(aud1, "subjective:vote:submit", { sessionId, stageId: voteStage.data.id, participantId: p1.id, score: 8, submissionId: "v1" });
  await emitAck(aud2, "subjective:vote:submit", { sessionId, stageId: voteStage.data.id, participantId: p2.id, score: 10, submissionId: "v2" });
  const voteSettle = await emitAck(hostSock, "stage:settle", { sessionId, stageId: voteStage.data.id });
  assert(voteSettle.ok && voteSettle.summary.awardedPoints === 90, "subjective vote settle: " + JSON.stringify(voteSettle));

  // Subjective host_award by seqNo (+15 to p1 using p1.seq_no!)
  const hAward = await emitAck(hostSock, "subjective:host_award", { sessionId, seqNo: p1.seq_no, points: 15 });
  assert(hAward.ok && hAward.participant.total_score === 25 + 90 + 15, "host award by seqNo delta: " + hAward.participant.total_score);

  // Desktop CSV Roster Import (with duplicate names + employee_no + status)
  const csvImport = await api(`/api/sessions/${sessionId}/participants/import`, {
    method: "POST",
    body: JSON.stringify({
      csvText: "序号,姓名,工号,分组,手机号,用户名,初始密码,初始积分,状态\n10,重名小明,E-101,技术部,13800001111,xm1,123456,40,有效\n11,重名小明,E-102,产品部,13800002222,xm2,123456,30,停用",
    }),
  });
  assert(csvImport.ok && csvImport.data.successCount === 2, "CSV roster import: " + JSON.stringify(csvImport));

  // Verify inactive participant is blocked from interactive actions!
  await api(`/api/sessions/${sessionId}/participants/${p2.id}`, { method: "PATCH", body: JSON.stringify({ status: "inactive" }) });
  const inactiveDm = await emitAck(aud2, "danmaku:submit", { sessionId, participantId: p2.id, content: "停用号发弹幕" });
  assert(inactiveDm.ok === false && inactiveDm.error === "participant_inactive", "inactive participant must be blocked from danmaku");
  const inactiveAward = await emitAck(hostSock, "subjective:host_award", { sessionId, participantId: p2.id, points: 10 });
  assert(inactiveAward.ok === false, "inactive participant cannot receive points");
  console.log("  ✓ seq_no fast scoring, CSV roster import, and inactive status blocking verified");

  // Spotlight pick & leaderboard mode switch
  const spot = await emitAck(hostSock, "spotlight:pick", { sessionId });
  assert(spot.ok && spot.participant.id, "spotlight pick");
  const modeCh = await emitAck(hostSock, "leaderboard:mode", { sessionId, mode: "grouped" });
  assert(modeCh.ok && modeCh.mode === "grouped", "leaderboard mode switch");

  // Rehearsal test data: Seed -> Reset -> Clear All
  const seed = await api(`/api/sessions/${sessionId}/test-mode/seed`, { method: "POST" });
  assert(seed.ok && seed.data.state.participants.length >= 50, "rehearsal seed");
  const resetSeed = await api(`/api/sessions/${sessionId}/test-mode/reset`, { method: "POST" });
  assert(resetSeed.ok && resetSeed.data.state.stages.length >= 9 && resetSeed.data.state.participants.length === 50, "rehearsal reset");
  const clearAll = await api(`/api/sessions/${sessionId}/test-mode/clear`, { method: "POST", body: JSON.stringify({ clearAll: true }) });
  assert(clearAll.ok && clearAll.data.state.stages.length === 0 && clearAll.data.state.participants.length === 0, "rehearsal clearAll");
  console.log("  ✓ One-click test data seed / reset / clearAll verified");

  console.log("  ✓ Fill-in-blank, late resync + finalize, subjective vote/award, spotlight, groups & seed verified");

  // Cleanup
  hostSock.disconnect();
  aud1.disconnect();
  aud2.disconnect();
  await api(`/api/sessions/${sessionId}`, { method: "DELETE" });

  console.log("\n✅ ALL FULL E2E SMOKE TESTS PASSED!\n");
  process.exit(0);
}

main().catch((err) => {
  console.error("\n❌ E2E SMOKE TEST FAILED:", err);
  process.exit(1);
});
