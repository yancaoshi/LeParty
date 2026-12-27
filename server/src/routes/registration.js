import { Router } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import db, { uploadsDir } from "../db.js";
import { writeQueue } from "../writeQueue.js";
import { saveBase64DataUrl, readUploadAsDataUrl, validateDataUrlMinSize } from "./uploads.js";
import { requireAdmin } from "../middleware/staffAuth.js";
import { createSessionWithDefaults, resolveEventLogo, safeJsonParse } from "../services/sessionService.js";
import { DEFAULT_APP_LOGO, EVENT_LOGO_PRESETS, inspectLogoBuffer } from "../utils/logoInspector.js";

export const registrationRouter = Router();

function decodeLogoDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(image\/(?:png|webp|jpeg|jpg));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = mime.includes("webp") ? ".webp" : mime.includes("png") ? ".png" : ".jpg";
  return { mime, ext, buffer: Buffer.from(match[2], "base64") };
}

function removeUploadedLogoFiles(prevJson) {
  const prev = safeJsonParse(prevJson, null);
  if (!prev || typeof prev !== "object") return;
  for (const key of ["sm", "md", "lg", "fallbackPng"]) {
    const url = String(prev[key] || "");
    if (url.startsWith("/uploads/event-logos/")) {
      const rel = url.replace(/^\/uploads\//, "");
      const abs = path.resolve(uploadsDir, rel);
      if (abs.startsWith(path.resolve(uploadsDir)) && fs.existsSync(abs)) {
        try { fs.unlinkSync(abs); } catch {}
      }
    }
  }
}

/** 照片1 / 照片2 是否必填。取指定活动的设置，未指定或不存在时取最近的活动 */
export function getPhotoRules(sessionId = "") {
  const cols = "SELECT photo1_required, photo2_required FROM session";
  const row =
    (sessionId && db.prepare(`${cols} WHERE id = ?`).get(String(sessionId))) ||
    db.prepare(`${cols} ORDER BY created_at DESC LIMIT 1`).get();
  return { photo1: row ? !!row.photo1_required : true, photo2: row ? !!row.photo2_required : false };
}

// Admin: whether photo 1 / photo 2 are required (works in REGISTRATION_ONLY mode too)
registrationRouter.post("/photo-rules", requireAdmin, async (req, res) => {
  const b = req.body || {};
  if (typeof b.photo1 !== "boolean" || typeof b.photo2 !== "boolean") {
    return res.status(400).json({ error: "invalid_photo_rules", message: "照片设置无效" });
  }
  const find = () =>
    b.sessionId
      ? db.prepare("SELECT id FROM session WHERE id = ?").get(String(b.sessionId))
      : db.prepare("SELECT id FROM session ORDER BY created_at DESC LIMIT 1").get();
  const session = find() || (b.sessionId ? null : createSessionWithDefaults("乐聚互动 · LeParty"));
  if (!session) return res.status(404).json({ error: "session_not_found", message: "未找到该活动" });
  await writeQueue.enqueue(() => {
    db.prepare("UPDATE session SET photo1_required = ?, photo2_required = ? WHERE id = ?").run(b.photo1 ? 1 : 0, b.photo2 ? 1 : 0, session.id);
  });
  res.json({ ok: true, photo_rules: getPhotoRules(session.id) });
});

// Public branding endpoint for registration & login screens (works even in REGISTRATION_ONLY mode)
registrationRouter.get("/branding", (req, res) => {
  const sid = String(req.query.session || "").trim();
  const session = sid
    ? db.prepare("SELECT id, name, event_logo_json FROM session WHERE id = ?").get(sid)
    : db.prepare("SELECT id, name, event_logo_json FROM session ORDER BY created_at DESC LIMIT 1").get();
  const eventLogo = session ? resolveEventLogo(session) : { ...DEFAULT_APP_LOGO };
  res.json({
    ok: true,
    sessionId: session?.id || null,
    sessionName: session?.name || "乐聚互动 · LeParty",
    event_logo: eventLogo,
    photo_rules: getPhotoRules(session?.id),
    presets: EVENT_LOGO_PRESETS,
    defaultLogo: DEFAULT_APP_LOGO,
  });
});

// Admin endpoint to update event logo / branding even in REGISTRATION_ONLY mode
registrationRouter.post("/branding", requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    let session = db.prepare("SELECT * FROM session ORDER BY created_at DESC LIMIT 1").get();
    if (!session) {
      session = createSessionWithDefaults(String(b.sessionName || "乐聚互动 · LeParty").trim() || "乐聚互动 · LeParty");
    }

    if (typeof b.sessionName === "string" && b.sessionName.trim()) {
      await writeQueue.enqueue(() => {
        db.prepare("UPDATE session SET name = ? WHERE id = ?").run(b.sessionName.trim().slice(0, 60), session.id);
      });
      session = db.prepare("SELECT * FROM session WHERE id = ?").get(session.id);
    }

    if (b.resetToDefault) {
      await writeQueue.enqueue(() => {
        removeUploadedLogoFiles(session.event_logo_json);
        db.prepare("UPDATE session SET event_logo_json = '' WHERE id = ?").run(session.id);
      });
      return res.json({ ok: true, sessionName: session.name, event_logo: { ...DEFAULT_APP_LOGO } });
    }

    if (b.presetKey) {
      const preset = EVENT_LOGO_PRESETS.find((p) => p.key === b.presetKey);
      if (!preset) return res.status(400).json({ error: "invalid_preset", message: "未找到指定的预设标志" });
      const payload = {
        sm: preset.sm,
        md: preset.md,
        lg: preset.lg,
        fallbackPng: preset.fallbackPng || "",
        presetKey: preset.key,
        label: preset.label,
        meta: preset.meta,
      };
      await writeQueue.enqueue(() => {
        removeUploadedLogoFiles(session.event_logo_json);
        db.prepare("UPDATE session SET event_logo_json = ? WHERE id = ?").run(JSON.stringify(payload), session.id);
      });
      return res.json({
        ok: true,
        sessionName: session.name,
        event_logo: resolveEventLogo({ event_logo_json: JSON.stringify(payload) }),
      });
    }

    if (b.originalDataUrl || b.variants) {
      const origDecoded = decodeLogoDataUrl(b.originalDataUrl || b.variants?.lg || b.variants?.md);
      if (!origDecoded) {
        return res.status(400).json({ error: "invalid_image", message: "请上传有效的 PNG 或 WebP 标志图片" });
      }
      const inspection = inspectLogoBuffer(origDecoded.buffer, {
        clientTransparentRatio: b.clientTransparentRatio ?? null,
        requireTransparency: false,
      });
      if (!inspection.ok) {
        return res.status(400).json({
          error: "logo_validation_failed",
          message: inspection.errors.join("；"),
          inspection,
        });
      }

      const logoDir = path.join(uploadsDir, "event-logos");
      fs.mkdirSync(logoDir, { recursive: true });
      const batchId = `${session.id.slice(0, 8)}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const savedUrls = {};
      const variantBytes = {};
      const createdFiles = [];
      try {
        for (const [sizeKey, px] of [["sm", 128], ["md", 256], ["lg", 512]]) {
          const decoded = decodeLogoDataUrl(b.variants?.[sizeKey]) || origDecoded;
          const fileName = `${batchId}-${px}${decoded.ext}`;
          const filePath = path.join(logoDir, fileName);
          fs.writeFileSync(filePath, decoded.buffer);
          createdFiles.push(filePath);
          savedUrls[sizeKey] = `/uploads/event-logos/${fileName}`;
          variantBytes[sizeKey] = decoded.buffer.length;
        }
        const pngDecoded = decodeLogoDataUrl(b.variants?.fallbackPng);
        if (pngDecoded) {
          const pngName = `${batchId}-512.png`;
          const pngPath = path.join(logoDir, pngName);
          fs.writeFileSync(pngPath, pngDecoded.buffer);
          createdFiles.push(pngPath);
          savedUrls.fallbackPng = `/uploads/event-logos/${pngName}`;
          variantBytes.fallbackPng = pngDecoded.buffer.length;
        }
        const payload = {
          sm: savedUrls.sm,
          md: savedUrls.md,
          lg: savedUrls.lg,
          fallbackPng: savedUrls.fallbackPng || "",
          presetKey: "",
          label: String(b.label || "自定义活动标志").trim().slice(0, 40) || "自定义活动标志",
          meta: {
            width: inspection.width,
            height: inspection.height,
            dpi: inspection.dpi,
            hasAlpha: inspection.hasAlpha,
            format: inspection.format,
            variantBytes,
          },
        };
        await writeQueue.enqueue(() => {
          removeUploadedLogoFiles(session.event_logo_json);
          db.prepare("UPDATE session SET event_logo_json = ? WHERE id = ?").run(JSON.stringify(payload), session.id);
        });
        return res.json({
          ok: true,
          sessionName: session.name,
          event_logo: resolveEventLogo({ event_logo_json: JSON.stringify(payload) }),
          inspection,
          variantBytes,
        });
      } catch (err) {
        for (const f of createdFiles) { try { fs.unlinkSync(f); } catch {} }
        throw err;
      }
    }

    return res.json({ ok: true, sessionName: session.name, event_logo: resolveEventLogo(session) });
  } catch (err) {
    return res.status(500).json({ error: err.message || "branding_update_failed" });
  }
});

const AVATAR_POOL = ["👩🏻‍💻", "🧑🏻‍🚀", "👩🏻‍🎨", "🧑🏻‍🍳", "👨🏻‍🎤", "👩🏻‍🔬", "🧑🏻‍🏫", "👨🏻‍💼", "🦊", "🐼", "🦁", "🐰"];
function pickAvatar(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_POOL[h % AVATAR_POOL.length];
}

const PROFILE_TOKEN_SECRET = process.env.PROFILE_TOKEN_SECRET || crypto.randomBytes(32).toString("hex");
const PROFILE_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export function signProfileToken(reg) {
  const payload = Buffer.from(
    JSON.stringify({
      id: reg.id,
      ph: String(reg.password_hash || "").slice(-12),
      exp: Date.now() + PROFILE_TOKEN_TTL_MS,
    })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", PROFILE_TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyProfileToken(token) {
  const raw = String(token || "").trim();
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = crypto.createHmac("sha256", PROFILE_TOKEN_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed?.id || !parsed?.exp || Date.now() > parsed.exp) return null;
    const reg = db.prepare("SELECT * FROM registrant WHERE id = ?").get(parsed.id);
    if (!reg) return null;
    if (String(reg.password_hash || "").slice(-12) !== parsed.ph) return null;
    return reg;
  } catch {
    return null;
  }
}

export function formatPublicRegistrant(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    security_question: row.security_question,
    phone: row.phone,
    name: row.name,
    employee_no: row.employee_no || "",
    note: row.note || "",
    admin_approval_status: row.admin_approval_status,
    photo_old_path: row.photo_old_path || "",
    photo_now_path: row.photo_now_path || "",
    source: row.source,
    created_at: row.created_at,
  };
}

function sha256DataUrl(dataUrl) {
  if (!dataUrl) return "";
  return crypto.createHash("sha256").update(String(dataUrl)).digest("hex");
}

// 0. Check username validity & availability in real-time (Step 1 of registration & profile edit)
registrationRouter.get("/check-username", (req, res) => {
  const cleanUser = String(req.query.username || "").trim();
  const excludeId = String(req.query.excludeId || "").trim();
  if (!cleanUser) {
    return res.json({ ok: false, available: false, reason: "empty", message: "请填写用户名" });
  }
  if (cleanUser.length < 2) {
    return res.json({ ok: false, available: false, reason: "too_short", message: "用户名至少需要 2 个字符" });
  }
  if (cleanUser.length > 32) {
    return res.json({ ok: false, available: false, reason: "too_long", message: "用户名不能超过 32 个字符" });
  }
  if (/\s/.test(cleanUser)) {
    return res.json({ ok: false, available: false, reason: "has_whitespace", message: "用户名不能包含空格" });
  }
  const exists = excludeId
    ? db.prepare("SELECT id FROM registrant WHERE username = ? AND id != ?").get(cleanUser, excludeId)
    : db.prepare("SELECT id FROM registrant WHERE username = ?").get(cleanUser);
  if (exists) {
    return res.json({ ok: true, available: false, reason: "taken", message: "该用户名已被注册，请换一个" });
  }
  return res.json({ ok: true, available: true, reason: "available", message: "该用户名可以使用" });
});

// 0b. Check student/employee ID uniqueness in real-time (optional field, unique when non-empty)
registrationRouter.get("/check-employee-no", (req, res) => {
  const cleanEmp = String(req.query.employeeNo || "").trim();
  const excludeId = String(req.query.excludeId || "").trim();
  if (!cleanEmp) {
    return res.json({ ok: true, available: true, reason: "empty", message: "" });
  }
  if (cleanEmp.length > 32) {
    return res.json({ ok: false, available: false, reason: "too_long", message: "学号 / 工号不能超过 32 个字符" });
  }
  if (/\s/.test(cleanEmp)) {
    return res.json({ ok: false, available: false, reason: "has_whitespace", message: "学号 / 工号不能包含空格" });
  }
  const exists = excludeId
    ? db.prepare("SELECT id FROM registrant WHERE employee_no != '' AND LOWER(employee_no) = LOWER(?) AND id != ?").get(cleanEmp, excludeId)
    : db.prepare("SELECT id FROM registrant WHERE employee_no != '' AND LOWER(employee_no) = LOWER(?)").get(cleanEmp);
  if (exists) {
    return res.json({ ok: true, available: false, reason: "taken", message: "该学号 / 工号已被他人使用，请核对后再填" });
  }
  return res.json({ ok: true, available: true, reason: "available", message: "该学号 / 工号可以使用" });
});

// 1. Register new account (per docs/REGISTRATION-AUTH.md)
registrationRouter.post("/", async (req, res) => {
  try {
    const {
      username,
      password,
      securityQuestion,
      securityAnswer,
      phone = "",
      name,
      employeeNo = "",
      note = "",
      photoOldPath = "",
      photoNowPath = "",
      photoOldDataUrl = "",
      photoNowDataUrl = "",
      source = "onsite",
      sessionId = "",
    } = req.body || {};

    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "");
    const cleanQ = String(securityQuestion || "").trim();
    const cleanA = String(securityAnswer || "").trim().toLowerCase();
    const cleanName = String(name || "").trim();
    const cleanEmpNo = String(employeeNo || "").trim();
    const cleanPhone = String(phone || "").trim();

    if (!/^1[3-9]\d{9}$/.test(cleanPhone)) {
      return res.status(400).json({ error: "invalid_phone", message: "请输入有效的 11 位中国大陆手机号" });
    }
    const finalUsername = cleanUser || cleanPhone;
    if (finalUsername.length < 2) {
      return res.status(400).json({ error: "username_required", message: "请填写用户名（至少 2 个字符）" });
    }
    if (finalUsername.length > 32 || /\s/.test(finalUsername)) {
      return res.status(400).json({ error: "invalid_username", message: "用户名不能包含空格，且不超过 32 个字符" });
    }
    if (!cleanPass || cleanPass.length < 4) {
      return res.status(400).json({ error: "password_required", message: "请设置密码（至少 4 位，建议临时简单密码）" });
    }
    if (!cleanQ || !cleanA) {
      return res.status(400).json({ error: "security_question_required", message: "请选择安全问题并填写答案" });
    }
    if (!cleanName) {
      return res.status(400).json({ error: "name_required", message: "请填写真实姓名" });
    }
    if (cleanEmpNo && (cleanEmpNo.length > 32 || /\s/.test(cleanEmpNo))) {
      return res.status(400).json({ error: "invalid_employee_no", message: "学号 / 工号不能包含空格，且不超过 32 个字符" });
    }

    // Whether each photo is required is set by the admin. Provided photos must be >= 512x512 and differ.
    const rules = getPhotoRules(sessionId);
    if (rules.photo1 && !photoNowDataUrl && !photoNowPath) {
      return res.status(400).json({ error: "photo1_required", message: "请上传照片1（分辨率须至少 512×512）" });
    }
    if (rules.photo2 && !photoOldDataUrl && !photoOldPath) {
      return res.status(400).json({ error: "photo2_required", message: "请上传照片2（分辨率须至少 512×512）" });
    }
    let hashNow = "";
    if (photoNowDataUrl) {
      const vNow = validateDataUrlMinSize(photoNowDataUrl, 512, 512);
      if (!vNow.ok) return res.status(400).json({ error: vNow.error, message: `照片1：${vNow.message}` });
      hashNow = crypto.createHash("sha256").update(photoNowDataUrl).digest("hex");
    }
    if (photoOldDataUrl) {
      const vOld = validateDataUrlMinSize(photoOldDataUrl, 512, 512);
      if (!vOld.ok) return res.status(400).json({ error: vOld.error, message: `照片2：${vOld.message}` });
      const hashOld = crypto.createHash("sha256").update(photoOldDataUrl).digest("hex");
      if (hashNow && hashOld === hashNow) {
        return res.status(400).json({ error: "duplicate_photo", message: "照片2 不能与照片1 相同，请更换一张不同的照片" });
      }
    }

    const exists = db.prepare("SELECT id FROM registrant WHERE username = ?").get(finalUsername);
    if (exists) {
      return res.status(409).json({ error: "username_taken", message: "该用户名已被占用，请换一个" });
    }
    if (cleanEmpNo) {
      const empExists = db.prepare("SELECT id FROM registrant WHERE employee_no != '' AND LOWER(employee_no) = LOWER(?)").get(cleanEmpNo);
      if (empExists) {
        return res.status(409).json({ error: "employee_no_taken", message: "该学号 / 工号已被他人使用，请核对后再填" });
      }
    }

    let finalOld = photoOldPath;
    let finalNow = photoNowPath;
    const savedFiles = [];
    if (photoOldDataUrl) {
      finalOld = saveBase64DataUrl(photoOldDataUrl, "old") || finalOld;
      if (finalOld) savedFiles.push(finalOld);
    }
    if (photoNowDataUrl) {
      finalNow = saveBase64DataUrl(photoNowDataUrl, "now") || finalNow;
      if (finalNow) savedFiles.push(finalNow);
    }

    const passwordHash = await bcrypt.hash(cleanPass, 8);
    const answerHash = await bcrypt.hash(cleanA, 8);
    const id = crypto.randomUUID();

    try {
      await writeQueue.enqueue(() => {
        const dup = db.prepare("SELECT id FROM registrant WHERE username = ?").get(finalUsername);
        if (dup) {
          const e = new Error("该用户名已被占用，请换一个");
          e.code = "USERNAME_TAKEN";
          throw e;
        }
        if (cleanEmpNo) {
          const empDup = db.prepare("SELECT id FROM registrant WHERE employee_no != '' AND LOWER(employee_no) = LOWER(?)").get(cleanEmpNo);
          if (empDup) {
            const e = new Error("该学号 / 工号已被他人使用，请核对后再填");
            e.code = "EMPLOYEE_NO_TAKEN";
            throw e;
          }
        }
        db.prepare(`
          INSERT INTO registrant (
            id, username, password_hash, security_question, security_answer_hash,
            phone, name, employee_no, note, admin_approval_status, photo_old_path, photo_now_path, source
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
        `).run(id, finalUsername, passwordHash, cleanQ, answerHash, cleanPhone, cleanName, cleanEmpNo, String(note || "").trim(), finalOld, finalNow, source);
      });
    } catch (insertErr) {
      for (const f of savedFiles) {
        try {
          if (f.startsWith("/uploads/")) {
            fs.rmSync(path.join(uploadsDir, path.basename(f)), { force: true });
          }
        } catch {}
      }
      if (insertErr.code === "USERNAME_TAKEN" || insertErr.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "username_taken", message: "该用户名已被占用，请换一个" });
      }
      if (insertErr.code === "EMPLOYEE_NO_TAKEN") {
        return res.status(409).json({ error: "employee_no_taken", message: insertErr.message });
      }
      throw insertErr;
    }

    const created = db.prepare(`
      SELECT id, username, security_question, phone, name, employee_no, note, admin_approval_status,
             photo_old_path, photo_now_path, source, created_at
      FROM registrant WHERE id = ?
    `).get(id);

    return res.status(201).json({ ok: true, registrant: created });
  } catch (err) {
    if (err.code === "QUEUE_BUSY") return res.status(503).json({ error: "queue_busy", message: err.message });
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 2. Login into a session using registered account
registrationRouter.post("/login", async (req, res) => {
  try {
    const { sessionId, username, password } = req.body || {};
    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "");
    if (!sessionId || !cleanUser || !cleanPass) {
      return res.status(400).json({ error: "missing_credentials", message: "请输入用户名和密码" });
    }

    const session = db.prepare("SELECT * FROM session WHERE id = ?").get(sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found", message: "活动不存在" });

    const reg =
      db.prepare("SELECT * FROM registrant WHERE username = ?").get(cleanUser) ||
      db.prepare("SELECT * FROM registrant WHERE phone = ? ORDER BY created_at DESC").get(cleanUser);
    if (!reg) return res.status(401).json({ error: "invalid_credentials", message: "用户名或密码错误" });

    const valid = await bcrypt.compare(cleanPass, reg.password_hash);
    if (!valid) return res.status(401).json({ error: "invalid_credentials", message: "用户名或密码错误" });

    const profileToken = signProfileToken(reg);
    const publicReg = formatPublicRegistrant(reg);

    // Per REGISTRATION-AUTH.md §3: rejected accounts are blocked from interactive play,
    // but still receive profileToken so the user can review & edit their submitted info.
    if (reg.admin_approval_status === "rejected") {
      return res.status(403).json({
        error: "registration_rejected",
        message: "请联系组织者核实身份",
        profileToken,
        registrant: publicReg,
      });
    }
    // Optional approval gate per session setting
    if (session.require_registration_approval && reg.admin_approval_status !== "approved") {
      return res.status(403).json({
        error: "approval_pending",
        message: "您的报名正在等待管理员审核通过，请稍后再试",
        profileToken,
        registrant: publicReg,
      });
    }

    const participant = await writeQueue.enqueue(() => {
      let existing = db.prepare("SELECT * FROM participant WHERE session_id = ? AND registrant_id = ?").get(sessionId, reg.id);
      const now = new Date().toISOString();
      if (existing) {
        if (existing.status !== "active") {
          const e = new Error("您的参会状态当前为无效或已停用，请联系管理员");
          e.status = 403;
          e.code = "participant_inactive";
          e.profileToken = profileToken;
          e.registrant = publicReg;
          throw e;
        }
        db.prepare(`
          UPDATE participant
          SET nickname = ?, employee_no = CASE WHEN ? != '' THEN ? ELSE employee_no END,
              photo_now_path = CASE WHEN ? != '' THEN ? ELSE photo_now_path END,
              photo_old_path = CASE WHEN ? != '' THEN ? ELSE photo_old_path END,
              last_seen_at = ?
          WHERE id = ?
        `).run(reg.name, reg.employee_no, reg.employee_no, reg.photo_now_path, reg.photo_now_path, reg.photo_old_path, reg.photo_old_path, now, existing.id);
        return db.prepare("SELECT * FROM participant WHERE id = ?").get(existing.id);
      }
      if (!session.allow_join) {
        const e = new Error("当前活动暂未开放新观众加入");
        e.status = 403;
        e.code = "join_closed";
        e.profileToken = profileToken;
        e.registrant = publicReg;
        throw e;
      }
      const pid = crypto.randomUUID();
      const token = crypto.randomUUID();
      const nextSeq = db.prepare("SELECT COALESCE(MAX(seq_no), 0) + 1 AS n FROM participant WHERE session_id = ?").get(sessionId).n;
      db.prepare(`
        INSERT INTO participant (id, session_id, registrant_id, seq_no, employee_no, nickname, avatar, photo_now_path, photo_old_path, token, status, last_seen_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
      `).run(pid, sessionId, reg.id, nextSeq, reg.employee_no || "", reg.name, pickAvatar(reg.name), reg.photo_now_path, reg.photo_old_path, token, now);
      return db.prepare("SELECT * FROM participant WHERE id = ?").get(pid);
    });

    return res.json({
      ok: true,
      token: participant.token,
      participant,
      approvalStatus: reg.admin_approval_status,
      profileToken,
      registrant: publicReg,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        error: err.code || "join_blocked",
        message: err.message,
        ...(err.profileToken ? { profileToken: err.profileToken, registrant: err.registrant } : {}),
      });
    }
    if (err.code === "QUEUE_BUSY") return res.status(503).json({ error: "queue_busy", message: err.message });
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 3. Forgot password: fetch security question by username or phone
registrationRouter.get("/security-question", (req, res) => {
  const key = String(req.query.username || "").trim();
  if (!key) return res.status(400).json({ error: "username_required", message: "请输入用户名或手机号" });
  const reg =
    db.prepare("SELECT username, security_question FROM registrant WHERE username = ?").get(key) ||
    db.prepare("SELECT username, security_question FROM registrant WHERE phone = ? ORDER BY created_at DESC").get(key);
  if (!reg) return res.status(404).json({ error: "user_not_found", message: "未找到该用户名或手机号" });
  return res.json({ ok: true, username: reg.username, securityQuestion: reg.security_question });
});

// 4. Reset password via security question answer
registrationRouter.post("/reset-password", async (req, res) => {
  try {
    const { username, securityAnswer, newPassword } = req.body || {};
    const cleanUser = String(username || "").trim();
    const cleanA = String(securityAnswer || "").trim().toLowerCase();
    const cleanPass = String(newPassword || "");

    if (!cleanUser || !cleanA || cleanPass.length < 4) {
      return res.status(400).json({ error: "invalid_input", message: "请填写完整信息（新密码至少 4 位）" });
    }
    const reg =
      db.prepare("SELECT * FROM registrant WHERE username = ?").get(cleanUser) ||
      db.prepare("SELECT * FROM registrant WHERE phone = ? ORDER BY created_at DESC").get(cleanUser);
    if (!reg) return res.status(404).json({ error: "user_not_found", message: "未找到该用户名或手机号" });

    const match = await bcrypt.compare(cleanA, reg.security_answer_hash);
    if (!match) return res.status(403).json({ error: "wrong_answer", message: "安全问题答案不正确" });

    const hash = await bcrypt.hash(cleanPass, 8);
    await writeQueue.enqueue(() => {
      db.prepare("UPDATE registrant SET password_hash = ? WHERE id = ?").run(hash, reg.id);
    });
    return res.json({ ok: true, message: "密码已重置，请使用新密码登录" });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 4b. Self-service profile edit: verify account credentials to load profile
registrationRouter.post("/profile/auth", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "");
    if (!cleanUser || !cleanPass) {
      return res.status(400).json({ error: "missing_credentials", message: "请输入用户名或手机号以及密码" });
    }
    const reg =
      db.prepare("SELECT * FROM registrant WHERE username = ?").get(cleanUser) ||
      db.prepare("SELECT * FROM registrant WHERE phone = ? ORDER BY created_at DESC").get(cleanUser);
    if (!reg) {
      return res.status(401).json({ error: "invalid_credentials", message: "用户名/手机号或密码错误" });
    }
    const valid = await bcrypt.compare(cleanPass, reg.password_hash);
    if (!valid) {
      return res.status(401).json({ error: "invalid_credentials", message: "用户名/手机号或密码错误" });
    }
    const profileToken = signProfileToken(reg);
    return res.json({ ok: true, profileToken, registrant: formatPublicRegistrant(reg) });
  } catch (err) {
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 4c. Self-service profile edit: update profile, photos, and optional password
registrationRouter.put("/profile", async (req, res) => {
  try {
    const token = req.headers["x-profile-token"] || req.body?.profileToken || "";
    const reg = verifyProfileToken(token);
    if (!reg) {
      return res.status(401).json({ error: "invalid_profile_token", message: "验证已失效，请重新验证密码后再修改" });
    }

    const {
      phone = reg.phone,
      username = reg.username,
      name = reg.name,
      employeeNo = reg.employee_no || "",
      note = reg.note || "",
      securityQuestion = reg.security_question,
      securityAnswer = "",
      newPassword = "",
      photoNowDataUrl = "",
      photoOldDataUrl = "",
      removePhotoOld = false,
      removePhotoNow = false,
    } = req.body || {};

    const cleanPhone = String(phone || "").trim();
    const cleanUser = String(username || "").trim();
    const cleanName = String(name || "").trim();
    const cleanEmpNo = String(employeeNo || "").trim();
    const cleanNote = String(note || "").trim();
    const cleanQ = String(securityQuestion || "").trim();
    const cleanA = String(securityAnswer || "").trim().toLowerCase();
    const cleanNewPass = String(newPassword || "");

    if (!/^1[3-9]\d{9}$/.test(cleanPhone)) {
      return res.status(400).json({ error: "invalid_phone", message: "请输入有效的 11 位中国大陆手机号" });
    }
    if (!cleanUser || cleanUser.length < 2) {
      return res.status(400).json({ error: "username_required", message: "请填写用户名（至少 2 个字符）" });
    }
    if (cleanUser.length > 32 || /\s/.test(cleanUser)) {
      return res.status(400).json({ error: "invalid_username", message: "用户名不能包含空格，且不超过 32 个字符" });
    }
    if (!cleanName) {
      return res.status(400).json({ error: "name_required", message: "请填写真实姓名" });
    }
    if (cleanEmpNo && (cleanEmpNo.length > 32 || /\s/.test(cleanEmpNo))) {
      return res.status(400).json({ error: "invalid_employee_no", message: "学号 / 工号不能包含空格，且不超过 32 个字符" });
    }
    if (cleanNewPass && cleanNewPass.length < 4) {
      return res.status(400).json({ error: "password_required", message: "新密码至少 4 位" });
    }

    // Validate new photos if provided & check Photo 1 != Photo 2 against both new & existing photos
    // 必填的照片只能更换，不能移除
    const rules = getPhotoRules();
    if (rules.photo1 && removePhotoNow && !photoNowDataUrl) {
      return res.status(400).json({ error: "photo1_required", message: "照片1 为必填，只能更换，不能移除" });
    }
    if (rules.photo2 && removePhotoOld) {
      return res.status(400).json({ error: "photo2_required", message: "照片2 为必填，只能更换，不能移除" });
    }

    let effectiveNowDataUrl = photoNowDataUrl;
    let effectiveOldDataUrl = removePhotoOld ? "" : photoOldDataUrl;
    if (photoNowDataUrl) {
      const vNow = validateDataUrlMinSize(photoNowDataUrl, 512, 512);
      if (!vNow.ok) return res.status(400).json({ error: vNow.error, message: `照片1：${vNow.message}` });
    }
    if (effectiveOldDataUrl) {
      const vOld = validateDataUrlMinSize(effectiveOldDataUrl, 512, 512);
      if (!vOld.ok) return res.status(400).json({ error: vOld.error, message: `照片2：${vOld.message}` });
    }

    // Ensure Photo 1 & Photo 2 are not identical
    const compareNow = effectiveNowDataUrl || (removePhotoNow ? "" : readUploadAsDataUrl(reg.photo_now_path));
    const compareOld = removePhotoOld ? "" : (effectiveOldDataUrl || readUploadAsDataUrl(reg.photo_old_path));
    if (compareNow && compareOld && sha256DataUrl(compareNow) === sha256DataUrl(compareOld)) {
      return res.status(400).json({ error: "duplicate_photo", message: "照片2 不能与照片1 相同，请更换一张不同的照片" });
    }

    const savedFiles = [];
    let finalNow = removePhotoNow ? "" : (reg.photo_now_path || "");
    let finalOld = removePhotoOld ? "" : (reg.photo_old_path || "");
    if (photoNowDataUrl) {
      finalNow = saveBase64DataUrl(photoNowDataUrl, "now") || finalNow;
      if (finalNow) savedFiles.push(finalNow);
    }
    if (!removePhotoOld && photoOldDataUrl) {
      finalOld = saveBase64DataUrl(photoOldDataUrl, "old") || finalOld;
      if (finalOld) savedFiles.push(finalOld);
    }

    const nextPasswordHash = cleanNewPass ? await bcrypt.hash(cleanNewPass, 8) : reg.password_hash;
    const nextAnswerHash = cleanA ? await bcrypt.hash(cleanA, 8) : reg.security_answer_hash;
    const nextQ = cleanQ || reg.security_question;

    try {
      await writeQueue.enqueue(() => {
        const dupUser = db.prepare("SELECT id FROM registrant WHERE username = ? AND id != ?").get(cleanUser, reg.id);
        if (dupUser) {
          const e = new Error("该用户名已被占用，请换一个");
          e.code = "USERNAME_TAKEN";
          throw e;
        }
        if (cleanEmpNo) {
          const dupEmp = db.prepare("SELECT id FROM registrant WHERE employee_no != '' AND LOWER(employee_no) = LOWER(?) AND id != ?").get(cleanEmpNo, reg.id);
          if (dupEmp) {
            const e = new Error("该学号 / 工号已被他人使用，请核对后再填");
            e.code = "EMPLOYEE_NO_TAKEN";
            throw e;
          }
        }
        const nextApprovalStatus = reg.admin_approval_status === "rejected" ? "pending" : reg.admin_approval_status;
        const nextRejectionReason = reg.admin_approval_status === "rejected" ? "" : reg.rejection_reason;

        db.prepare(`
          UPDATE registrant SET
            phone = ?,
            username = ?,
            name = ?,
            employee_no = ?,
            note = ?,
            security_question = ?,
            security_answer_hash = ?,
            password_hash = ?,
            photo_now_path = ?,
            photo_old_path = ?,
            admin_approval_status = ?,
            rejection_reason = ?
          WHERE id = ?
        `).run(
          cleanPhone,
          cleanUser,
          cleanName,
          cleanEmpNo,
          cleanNote,
          nextQ,
          nextAnswerHash,
          nextPasswordHash,
          finalNow,
          finalOld,
          nextApprovalStatus,
          nextRejectionReason,
          reg.id
        );

        // Sync already-joined session participant records if any
        db.prepare(`
          UPDATE participant SET
            nickname = ?,
            employee_no = ?,
            photo_now_path = ?,
            photo_old_path = ?
          WHERE registrant_id = ?
        `).run(cleanName, cleanEmpNo, finalNow, finalOld, reg.id);
      });
    } catch (updErr) {
      for (const f of savedFiles) {
        try {
          if (f.startsWith("/uploads/")) {
            fs.rmSync(path.join(uploadsDir, path.basename(f)), { force: true });
          }
        } catch {}
      }
      if (updErr.code === "USERNAME_TAKEN" || updErr.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "username_taken", message: "该用户名已被占用，请换一个" });
      }
      if (updErr.code === "EMPLOYEE_NO_TAKEN") {
        return res.status(409).json({ error: "employee_no_taken", message: updErr.message });
      }
      throw updErr;
    }

    const updated = db.prepare("SELECT * FROM registrant WHERE id = ?").get(reg.id);
    const nextToken = signProfileToken(updated);
    return res.json({
      ok: true,
      profileToken: nextToken,
      registrant: formatPublicRegistrant(updated),
      message: "资料修改已保存",
    });
  } catch (err) {
    if (err.code === "QUEUE_BUSY") return res.status(503).json({ error: "queue_busy", message: err.message });
    return res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 5. Admin: list all registrants
registrationRouter.get("/", requireAdmin, (_req, res) => {
  const list = db.prepare(`
    SELECT id, external_reg_id, username, security_question, phone, name, employee_no, note,
           admin_approval_status, rejection_reason, photo_old_path, photo_now_path,
           source, created_at
    FROM registrant
    ORDER BY CASE admin_approval_status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, created_at DESC
  `).all();
  res.json({ registrants: list });
});

// 6. Admin: approve or reject a registrant
registrationRouter.patch("/:id/approval", requireAdmin, async (req, res) => {
  const { status, rejectionReason = "" } = req.body || {};
  if (!["pending", "approved", "rejected"].includes(status)) {
    return res.status(400).json({ error: "invalid_status" });
  }
  const existing = db.prepare("SELECT id FROM registrant WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "not_found" });

  await writeQueue.enqueue(() => {
    db.prepare("UPDATE registrant SET admin_approval_status = ?, rejection_reason = ? WHERE id = ?").run(
      status,
      String(rejectionReason || "").trim(),
      req.params.id
    );
  });
  const updated = db.prepare(`
    SELECT id, username, phone, name, employee_no, note, admin_approval_status, rejection_reason,
           photo_old_path, photo_now_path, source, created_at
    FROM registrant WHERE id = ?
  `).get(req.params.id);
  res.json({ ok: true, registrant: updated });
});

// 7. Export registrants + photos as portable JSON bundle (for public pre-reg -> local LAN import)
registrationRouter.get("/export", requireAdmin, (_req, res) => {
  const rows = db.prepare("SELECT * FROM registrant ORDER BY created_at ASC").all();
  const records = rows.map((r) => ({
    external_reg_id: r.external_reg_id || r.id,
    username: r.username,
    password_hash: r.password_hash,
    security_question: r.security_question,
    security_answer_hash: r.security_answer_hash,
    phone: r.phone,
    name: r.name,
    employee_no: r.employee_no || "",
    note: r.note,
    admin_approval_status: r.admin_approval_status,
    rejection_reason: r.rejection_reason,
    photo_old_data_url: readUploadAsDataUrl(r.photo_old_path),
    photo_now_data_url: readUploadAsDataUrl(r.photo_now_path),
    source: "online_pre_reg",
    created_at: r.created_at,
  }));

  res.json({
    format: "partylive-registrants-v1",
    exported_at: new Date().toISOString(),
    count: records.length,
    records,
  });
});

// 8. Admin: import registrants bundle (with photos)
registrationRouter.post("/import", requireAdmin, async (req, res) => {
  const records = Array.isArray(req.body?.records) ? req.body.records : [];
  if (!records.length) {
    return res.status(400).json({ error: "empty_records", message: "导入数据包为空" });
  }

  let successCount = 0;
  let failedCount = 0;
  const errors = [];

  await writeQueue.enqueue(() => {
    const insertStmt = db.prepare(`
      INSERT INTO registrant (
        id, external_reg_id, username, password_hash, security_question, security_answer_hash,
        phone, name, employee_no, note, admin_approval_status, rejection_reason,
        photo_old_path, photo_now_path, source
      ) VALUES (
        @id, @external_reg_id, @username, @password_hash, @security_question, @security_answer_hash,
        @phone, @name, @employee_no, @note, @admin_approval_status, @rejection_reason,
        @photo_old_path, @photo_now_path, 'online_pre_reg'
      )
    `);
    const updateStmt = db.prepare(`
      UPDATE registrant SET
        name = @name,
        employee_no = CASE WHEN @employee_no != '' THEN @employee_no ELSE employee_no END,
        phone = @phone,
        note = @note,
        photo_old_path = CASE WHEN @photo_old_path != '' THEN @photo_old_path ELSE photo_old_path END,
        photo_now_path = CASE WHEN @photo_now_path != '' THEN @photo_now_path ELSE photo_now_path END
      WHERE id = @id
    `);

    for (let i = 0; i < records.length; i++) {
      const rec = records[i] || {};
      try {
        const username = String(rec.username || "").trim();
        const name = String(rec.name || "").trim();
        if (!username || !name) {
          throw new Error("缺少用户名或姓名");
        }
        const photoOld = rec.photo_old_data_url ? saveBase64DataUrl(rec.photo_old_data_url, "imp-old") || "" : "";
        const photoNow = rec.photo_now_data_url ? saveBase64DataUrl(rec.photo_now_data_url, "imp-now") || "" : "";

        const existing = db.prepare("SELECT id FROM registrant WHERE username = ? OR (external_reg_id IS NOT NULL AND external_reg_id = ?)").get(
          username,
          rec.external_reg_id || "__none__"
        );
        if (existing) {
          updateStmt.run({
            id: existing.id,
            name,
            employee_no: String(rec.employee_no || rec.employeeNo || "").trim(),
            phone: String(rec.phone || ""),
            note: String(rec.note || ""),
            photo_old_path: photoOld,
            photo_now_path: photoNow,
          });
        } else {
          const passwordHash = rec.password_hash || bcrypt.hashSync(String(rec.password || "123456"), 8);
          const answerHash = rec.security_answer_hash || bcrypt.hashSync(String(rec.security_answer || "聚会").toLowerCase(), 8);
          insertStmt.run({
            id: crypto.randomUUID(),
            external_reg_id: rec.external_reg_id || null,
            username,
            password_hash: passwordHash,
            security_question: String(rec.security_question || "我们的聚会主题是？"),
            security_answer_hash: answerHash,
            phone: String(rec.phone || ""),
            name,
            employee_no: String(rec.employee_no || rec.employeeNo || "").trim(),
            note: String(rec.note || ""),
            admin_approval_status: ["pending", "approved", "rejected"].includes(rec.admin_approval_status)
              ? rec.admin_approval_status
              : "pending",
            rejection_reason: String(rec.rejection_reason || ""),
            photo_old_path: photoOld,
            photo_now_path: photoNow,
          });
        }
        successCount++;
      } catch (err) {
        failedCount++;
        errors.push({ index: i, username: rec.username || "", error: err.message });
      }
    }

    db.prepare(`
      INSERT INTO registration_import (id, total_count, success_count, failed_count, error_detail)
      VALUES (?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), records.length, successCount, failedCount, JSON.stringify(errors));
  });

  res.json({ ok: true, totalCount: records.length, successCount, failedCount, errors });
});

registrationRouter.get("/imports", requireAdmin, (_req, res) => {
  const logs = db.prepare("SELECT * FROM registration_import ORDER BY imported_at DESC LIMIT 20").all();
  res.json({ imports: logs });
});
