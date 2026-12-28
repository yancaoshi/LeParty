import { Router } from "express";
import { parseQuestionBank } from "../services/questionBank.js";
import { getAmbientConfig, getAmbientPeople, saveAmbientConfig } from "../services/ambient.js";
import { pendingDraws } from "../lotteryPending.js";
import { MATCH_POINTS_PER_PAIR, MATCH_SCORE_CAP, matchPoints } from "../../../client-shared/matchGame.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import db, { uploadsDir } from "../db.js";
import { writeQueue } from "../writeQueue.js";
import { formatPublicRegistrant, signProfileToken } from "./registration.js";
import { DEFAULT_APP_LOGO, EVENT_LOGO_PRESETS, LOGO_SPEC, inspectLogoBuffer } from "../utils/logoInspector.js";
import {
  DEFAULT_RANK_REWARDS,
  THEME_PRESETS,
  clearTestData,
  computeLeaderboard,
  createSessionWithDefaults,
  formatStage,
  getFullSessionState,
  getLanIp,
  getParticipantScoreLedger,
  getTheme,
  hydrateLotteryRound,
  recordScoreChange,
  resetRehearsalDemoData,
  resolveEventLogo,
  safeJsonParse,
  seedRehearsalDemoData,
} from "../services/sessionService.js";

const AVATAR_POOL = ["👩🏻‍💻", "🧑🏻‍🚀", "👩🏻‍🎨", "🧑🏻‍🍳", "👨🏻‍🎤", "👩🏻‍🔬", "🧑🏻‍🏫", "👨🏻‍💼", "🦊", "🐼", "🦁", "🐰"];
function pickAvatar(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_POOL[h % AVATAR_POOL.length];
}

export function createApiRouter(io, { basePath = "" } = {}) {
  const router = Router();
  const roomOf = (sid) => `session:${sid}`;

  const broadcastState = (sessionId) => {
    const pub = getFullSessionState(sessionId, { includeSecret: false });
    if (pub) io.to(roomOf(sessionId)).emit("session:state", pub);
  };

  // ==================== SESSIONS ====================
  router.get("/sessions", (_req, res) => {
    const sessions = db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM participant p WHERE p.session_id = s.id) AS participant_count,
        (SELECT COUNT(*) FROM stage st WHERE st.session_id = s.id) AS stage_count
      FROM session s
      ORDER BY s.created_at DESC
    `).all().map((s) => ({ ...s, event_logo: resolveEventLogo(s) }));
    res.json({ sessions });
  });

  // ==================== EVENT LOGO (MULTI-SIZE + VALIDATION) ====================
  function decodeDataUrlToBuffer(dataUrl) {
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

  router.get("/event-logo/presets", (_req, res) => {
    res.json({
      ok: true,
      presets: EVENT_LOGO_PRESETS,
      defaultLogo: DEFAULT_APP_LOGO,
      spec: LOGO_SPEC,
    });
  });

  router.post("/sessions/:sessionId/event-logo", async (req, res) => {
    try {
      const session = db.prepare("SELECT * FROM session WHERE id = ?").get(req.params.sessionId);
      if (!session) return res.status(404).json({ error: "session_not_found" });

      const b = req.body || {};

      // 1) Reset to App default logo
      if (b.resetToDefault) {
        await writeQueue.enqueue(() => {
          removeUploadedLogoFiles(session.event_logo_json);
          db.prepare("UPDATE session SET event_logo_json = '' WHERE id = ?").run(session.id);
        });
        broadcastState(session.id);
        return res.json({ ok: true, event_logo: { ...DEFAULT_APP_LOGO }, message: "已恢复为默认应用标志" });
      }

      // 2) Apply a built-in processed preset logo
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
        broadcastState(session.id);
        return res.json({ ok: true, event_logo: resolveEventLogo({ event_logo_json: JSON.stringify(payload) }) });
      }

      // 3) Upload custom logo: inspect original buffer (pixels, DPI, alpha, aspect ratio) & store sm/md/lg variants
      const origDecoded = decodeDataUrlToBuffer(b.originalDataUrl || b.variants?.lg || b.variants?.md);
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
          const decoded = decodeDataUrlToBuffer(b.variants?.[sizeKey]) || origDecoded;
          const fileName = `${batchId}-${px}${decoded.ext}`;
          const filePath = path.join(logoDir, fileName);
          fs.writeFileSync(filePath, decoded.buffer);
          createdFiles.push(filePath);
          savedUrls[sizeKey] = `/uploads/event-logos/${fileName}`;
          variantBytes[sizeKey] = decoded.buffer.length;
        }
        const pngDecoded = decodeDataUrlToBuffer(b.variants?.fallbackPng);
        if (pngDecoded) {
          const pngName = `${batchId}-512.png`;
          const pngPath = path.join(logoDir, pngName);
          fs.writeFileSync(pngPath, pngDecoded.buffer);
          createdFiles.push(pngPath);
          savedUrls.fallbackPng = `/uploads/event-logos/${pngName}`;
          variantBytes.fallbackPng = pngDecoded.buffer.length;
        }
      } catch (err) {
        for (const f of createdFiles) {
          try { fs.unlinkSync(f); } catch {}
        }
        throw err;
      }

      const stored = {
        ...savedUrls,
        presetKey: "custom",
        label: String(b.label || "自定义活动标志").trim().slice(0, 40) || "自定义活动标志",
        meta: {
          width: inspection.width,
          height: inspection.height,
          dpi: inspection.dpi,
          hasAlpha: inspection.hasAlpha,
          transparentRatio: inspection.transparentRatio,
          format: inspection.format,
          originalBytes: inspection.bytes,
          variantBytes,
        },
      };

      await writeQueue.enqueue(() => {
        removeUploadedLogoFiles(session.event_logo_json);
        db.prepare("UPDATE session SET event_logo_json = ? WHERE id = ?").run(JSON.stringify(stored), session.id);
      });
      broadcastState(session.id);

      return res.json({
        ok: true,
        event_logo: resolveEventLogo({ event_logo_json: JSON.stringify(stored) }),
        inspection,
        variantBytes,
      });
    } catch (err) {
      res.status(500).json({ error: "server_error", message: err.message });
    }
  });

  router.post("/sessions", async (req, res) => {
    const name = String(req.body?.name || "").trim();
    if (!name) return res.status(400).json({ error: "name_required" });
    const session = await writeQueue.enqueue(() => createSessionWithDefaults(name));
    if (req.body?.seedDemo) {
      await writeQueue.enqueue(() => seedRehearsalDemoData(session.id));
    }
    res.status(201).json(getFullSessionState(session.id, { includeSecret: true }));
  });

  router.get("/sessions/:sessionId", (req, res) => {
    const includeSecret = req.query.role === "admin" || req.query.role === "host";
    const full = getFullSessionState(req.params.sessionId, { includeSecret });
    if (!full) return res.status(404).json({ error: "session_not_found" });
    res.json(full);
  });

  router.patch("/sessions/:sessionId", async (req, res) => {
    const session = db.prepare("SELECT * FROM session WHERE id = ?").get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });

    const b = req.body || {};
    await writeQueue.enqueue(() => {
      db.prepare(`
        UPDATE session SET
          name = COALESCE(@name, name),
          status = COALESCE(@status, status),
          allow_join = COALESCE(@allow_join, allow_join),
          allow_guest_join = COALESCE(@allow_guest_join, allow_guest_join),
          require_registration_approval = COALESCE(@require_registration_approval, require_registration_approval),
          leaderboard_mode = COALESCE(@leaderboard_mode, leaderboard_mode),
          danmaku_display_mode = COALESCE(@danmaku_display_mode, danmaku_display_mode),
          danmaku_min_concurrency = COALESCE(@danmaku_min_concurrency, danmaku_min_concurrency),
          danmaku_max_concurrency = COALESCE(@danmaku_max_concurrency, danmaku_max_concurrency),
          danmaku_cooldown_sec = COALESCE(@danmaku_cooldown_sec, danmaku_cooldown_sec),
          spotlight_reward_points = COALESCE(@spotlight_reward_points, spotlight_reward_points)
        WHERE id = @id
      `).run({
        id: session.id,
        name: b.name !== undefined ? String(b.name).trim() : null,
        status: b.status !== undefined ? b.status : null,
        allow_join: b.allow_join !== undefined ? (b.allow_join ? 1 : 0) : null,
        allow_guest_join: b.allow_guest_join !== undefined ? (b.allow_guest_join ? 1 : 0) : null,
        require_registration_approval: b.require_registration_approval !== undefined ? (b.require_registration_approval ? 1 : 0) : null,
        leaderboard_mode: b.leaderboard_mode !== undefined ? b.leaderboard_mode : null,
        danmaku_display_mode: b.danmaku_display_mode !== undefined ? b.danmaku_display_mode : null,
        danmaku_min_concurrency: b.danmaku_min_concurrency !== undefined ? Number(b.danmaku_min_concurrency) : null,
        danmaku_max_concurrency: b.danmaku_max_concurrency !== undefined ? Number(b.danmaku_max_concurrency) : null,
        danmaku_cooldown_sec: b.danmaku_cooldown_sec !== undefined ? Number(b.danmaku_cooldown_sec) : null,
        spotlight_reward_points: b.spotlight_reward_points !== undefined ? Number(b.spotlight_reward_points) : null,
      });
    });

    broadcastState(session.id);
    res.json(getFullSessionState(session.id, { includeSecret: true }));
  });

  router.delete("/sessions/:sessionId", async (req, res) => {
    await writeQueue.enqueue(() => {
      db.prepare("DELETE FROM session WHERE id = ?").run(req.params.sessionId);
    });
    res.json({ ok: true });
  });

  // ==================== QR CODE & LAN DISCOVERY ====================
  router.get("/sessions/:sessionId/qrcode", async (req, res) => {
    const session = db.prepare("SELECT * FROM session WHERE id = ?").get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });

    const port = req.socket.localPort || process.env.PORT || 33333;
    const lanIp = getLanIp();
    const reqHost = req.get("x-forwarded-host") || req.get("host") || "";
    const isLocalHost = !reqHost || /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(reqHost);
    const baseHost = req.query.host || (isLocalHost ? `${lanIp}:${port}` : reqHost);
    const proto = (req.get("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim();
    const prefix = basePath || "";
    const playUrl = `${proto}://${baseHost}${prefix}/play/?session=${session.id}`;
    const regUrl = `${proto}://${baseHost}${prefix}/registration/?session=${session.id}`;
    const hostUrl = `${proto}://${baseHost}${prefix}/host/?session=${session.id}`;
    const screenUrl = `${proto}://${baseHost}${prefix}/screen/?session=${session.id}`;

    const [playQr, regQr, hostQr] = await Promise.all([
      QRCode.toDataURL(playUrl, { width: 360, margin: 1 }),
      QRCode.toDataURL(regUrl, { width: 320, margin: 1 }),
      QRCode.toDataURL(hostUrl, { width: 320, margin: 1 }),
    ]);

    res.json({
      lanIp,
      port,
      urls: { playUrl, regUrl, hostUrl, screenUrl },
      qrcodes: { playQr, regQr, hostQr },
    });
  });

  // ==================== SCREEN THEME ====================
  router.get("/sessions/:sessionId/ambient", (req, res) => {
    const config = getAmbientConfig(req.params.sessionId);
    if (!config) return res.status(404).json({ error: "session_not_found" });
    res.json({ config, people: getAmbientPeople(req.params.sessionId) });
  });

  router.put("/sessions/:sessionId/ambient", async (req, res) => {
    const config = await writeQueue.enqueue(() => saveAmbientConfig(req.params.sessionId, req.body));
    if (!config) return res.status(404).json({ error: "session_not_found" });
    io.to(roomOf(req.params.sessionId)).emit("ambient:updated", config);
    res.json({ ok: true, config });
  });

  router.get("/sessions/:sessionId/theme", (req, res) => {
    res.json({ theme: getTheme(req.params.sessionId), presets: THEME_PRESETS });
  });

  router.put("/sessions/:sessionId/theme", async (req, res) => {
    const sessionId = req.params.sessionId;
    const session = db.prepare("SELECT id FROM session WHERE id = ?").get(sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });

    const current = getTheme(sessionId);
    const b = req.body || {};
    const clamp = (v, min, max, fb) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fb;
      return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
    };
    const next = {
      preset_key: b.preset_key ?? current.preset_key,
      primary_color: b.primary_color ?? current.primary_color,
      accent_color: b.accent_color ?? current.accent_color,
      surface_color: b.surface_color ?? current.surface_color,
      card_color: b.card_color ?? current.card_color,
      card_border_color: b.card_border_color ?? current.card_border_color,
      text_color: b.text_color ?? current.text_color,
      muted_color: b.muted_color ?? current.muted_color,
      glow_color: b.glow_color ?? current.glow_color,
      particle_color: b.particle_color ?? current.particle_color,
      background_mode: b.background_mode ?? current.background_mode,
      background_asset_url: b.background_asset_url ?? current.background_asset_url,
      idle_title_text: b.idle_title_text ?? current.idle_title_text,
      idle_subtitle_text: b.idle_subtitle_text ?? current.idle_subtitle_text,
      idle_title_style: b.idle_title_style ?? current.idle_title_style,
      effects_json: JSON.stringify(Array.isArray(b.effects) ? b.effects : current.effects),
      font_scale: clamp(b.font_scale ?? current.font_scale, 0.8, 1.6, 1.15),
      media_scale: clamp(b.media_scale ?? current.media_scale, 0.75, 1.5, 1.15),
    };

    await writeQueue.enqueue(() => {
      db.prepare(`
        UPDATE screen_theme SET
          preset_key = @preset_key,
          primary_color = @primary_color,
          accent_color = @accent_color,
          surface_color = @surface_color,
          card_color = @card_color,
          card_border_color = @card_border_color,
          text_color = @text_color,
          muted_color = @muted_color,
          glow_color = @glow_color,
          particle_color = @particle_color,
          background_mode = @background_mode,
          background_asset_url = @background_asset_url,
          idle_title_text = @idle_title_text,
          idle_subtitle_text = @idle_subtitle_text,
          idle_title_style = @idle_title_style,
          effects_json = @effects_json,
          font_scale = @font_scale,
          media_scale = @media_scale,
          updated_at = datetime('now')
        WHERE session_id = @session_id
      `).run({ ...next, session_id: sessionId });
    });

    const updated = getTheme(sessionId);
    io.to(roomOf(sessionId)).emit("theme:updated", updated);
    res.json({ ok: true, theme: updated });
  });

  // ==================== GROUPS ====================
  router.post("/sessions/:sessionId/groups", async (req, res) => {
    const { name, color = "#C81E3A", aggregate_method = "sum" } = req.body || {};
    if (!String(name || "").trim()) return res.status(400).json({ error: "name_required" });
    const id = crypto.randomUUID();
    await writeQueue.enqueue(() => {
      db.prepare("INSERT INTO party_group (id, session_id, name, color, aggregate_method) VALUES (?, ?, ?, ?, ?)").run(
        id, req.params.sessionId, String(name).trim(), color, aggregate_method
      );
    });
    broadcastState(req.params.sessionId);
    res.status(201).json({ ok: true, group: db.prepare("SELECT * FROM party_group WHERE id = ?").get(id) });
  });

  router.patch("/sessions/:sessionId/groups/:groupId", async (req, res) => {
    const { name, color, aggregate_method } = req.body || {};
    await writeQueue.enqueue(() => {
      db.prepare(`
        UPDATE party_group SET
          name = COALESCE(?, name),
          color = COALESCE(?, color),
          aggregate_method = COALESCE(?, aggregate_method)
        WHERE id = ? AND session_id = ?
      `).run(name ?? null, color ?? null, aggregate_method ?? null, req.params.groupId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  router.delete("/sessions/:sessionId/groups/:groupId", async (req, res) => {
    await writeQueue.enqueue(() => {
      db.prepare("DELETE FROM party_group WHERE id = ? AND session_id = ?").run(req.params.groupId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  router.patch("/sessions/:sessionId/participants/:participantId/group", async (req, res) => {
    const groupId = req.body?.groupId || null;
    await writeQueue.enqueue(() => {
      db.prepare("UPDATE participant SET group_id = ? WHERE id = ? AND session_id = ?").run(
        groupId, req.params.participantId, req.params.sessionId
      );
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  // ==================== PARTICIPANTS / GUEST JOIN & ADMIN MANAGEMENT ====================
  router.post("/sessions/:sessionId/join", async (req, res) => {
    try {
      const session = db.prepare("SELECT * FROM session WHERE id = ?").get(req.params.sessionId);
      if (!session) return res.status(404).json({ error: "session_not_found" });
      if (!session.allow_join) return res.status(403).json({ error: "join_closed", message: "当前活动暂未开放新观众加入" });
      if (!session.allow_guest_join) {
        return res.status(403).json({ error: "guest_join_disabled", message: "本场活动已关闭免注册加入，请使用注册账号登录" });
      }
      const nickname = String(req.body?.nickname || req.body?.displayName || "").trim();
      if (!nickname) return res.status(400).json({ error: "nickname_required", message: "请输入昵称" });

      const id = crypto.randomUUID();
      const token = crypto.randomUUID();
      const avatar = req.body?.avatar || pickAvatar(nickname);
      const groupId = req.body?.groupId || null;
      const employeeNo = String(req.body?.employeeNo || req.body?.employee_no || "").trim();

      const participant = await writeQueue.enqueue(() => {
        const nextSeq = db.prepare("SELECT COALESCE(MAX(seq_no), 0) + 1 AS n FROM participant WHERE session_id = ?").get(session.id).n;
        db.prepare(`
          INSERT INTO participant (id, session_id, group_id, seq_no, employee_no, nickname, avatar, token, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
        `).run(id, session.id, groupId, nextSeq, employeeNo, nickname, avatar, token);
        return db.prepare("SELECT * FROM participant WHERE id = ?").get(id);
      });

      const participants = db.prepare("SELECT id, seq_no, employee_no, nickname, avatar, photo_now_path, status, total_score, group_id FROM participant WHERE session_id = ? ORDER BY COALESCE(seq_no, 999999) ASC").all(session.id);
      io.to(roomOf(session.id)).emit("participant:joined", {
        participant: {
          id: participant.id,
          seq_no: participant.seq_no,
          employee_no: participant.employee_no,
          nickname: participant.nickname,
          avatar: participant.avatar,
          photo_now_path: participant.photo_now_path,
          status: participant.status,
          total_score: participant.total_score,
        },
        totalParticipants: participants.length,
        participants,
      });

      res.json({
        ok: true,
        id: participant.id,
        seq_no: participant.seq_no,
        displayName: participant.nickname,
        nickname: participant.nickname,
        token: participant.token,
        participant,
      });
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return res.status(503).json({ error: "queue_busy", message: err.message });
      res.status(500).json({ error: "server_error", message: err.message });
    }
  });

  // Admin: manually add a participant
  router.post("/sessions/:sessionId/participants", async (req, res) => {
    try {
      const session = db.prepare("SELECT id FROM session WHERE id = ?").get(req.params.sessionId);
      if (!session) return res.status(404).json({ error: "session_not_found" });
      const b = req.body || {};
      const nickname = String(b.nickname || b.name || "").trim();
      if (!nickname) return res.status(400).json({ error: "nickname_required", message: "请填写姓名/昵称" });

      const employeeNo = String(b.employee_no || b.employeeNo || "").trim();
      const status = ["active", "inactive", "banned"].includes(b.status) ? b.status : "active";
      const totalScore = Number.isFinite(Number(b.total_score)) ? Math.max(0, Math.round(Number(b.total_score))) : 0;
      const groupId = b.group_id || null;
      const desiredSeq = b.seq_no ? Math.max(1, Math.round(Number(b.seq_no))) : null;

      const participant = await writeQueue.enqueue(() => {
        const seqNo = desiredSeq || db.prepare("SELECT COALESCE(MAX(seq_no), 0) + 1 AS n FROM participant WHERE session_id = ?").get(session.id).n;
        const pid = crypto.randomUUID();
        db.prepare(`
          INSERT INTO participant (id, session_id, group_id, seq_no, employee_no, nickname, avatar, token, status, total_score)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(pid, session.id, groupId, seqNo, employeeNo, nickname, b.avatar || pickAvatar(nickname), crypto.randomUUID(), status, totalScore);
        return db.prepare("SELECT * FROM participant WHERE id = ?").get(pid);
      });

      broadcastState(session.id);
      res.status(201).json({ ok: true, participant });
    } catch (err) {
      if (String(err.message).includes("UNIQUE")) {
        return res.status(409).json({ error: "seq_no_conflict", message: "该序号已被占用，请更换序号或留空自动分配" });
      }
      res.status(500).json({ error: "server_error", message: err.message });
    }
  });

  // Admin: update participant status / seq_no / employee_no / nickname / group_id / total_score
  router.patch("/sessions/:sessionId/participants/:participantId", async (req, res) => {
    try {
      const existing = db.prepare("SELECT * FROM participant WHERE id = ? AND session_id = ?").get(req.params.participantId, req.params.sessionId);
      if (!existing) return res.status(404).json({ error: "participant_not_found" });
      const b = req.body || {};
      const nextStatus = b.status !== undefined ? b.status : existing.status;
      if (!["active", "inactive", "banned"].includes(nextStatus)) {
        return res.status(400).json({ error: "invalid_status" });
      }

      const nextScore = b.total_score !== undefined ? Math.max(0, Math.round(Number(b.total_score))) : existing.total_score;
      const scoreDiff = nextScore - Number(existing.total_score || 0);

      const updated = await writeQueue.enqueue(() => {
        db.prepare(`
          UPDATE participant SET
            nickname = ?,
            employee_no = ?,
            seq_no = ?,
            group_id = ?,
            status = ?
          WHERE id = ?
        `).run(
          b.nickname !== undefined ? String(b.nickname).trim() : existing.nickname,
          b.employee_no !== undefined ? String(b.employee_no).trim() : existing.employee_no,
          b.seq_no !== undefined && b.seq_no !== "" ? Math.max(1, Math.round(Number(b.seq_no))) : existing.seq_no,
          b.group_id !== undefined ? (b.group_id || null) : existing.group_id,
          nextStatus,
          existing.id
        );
        if (scoreDiff !== 0) {
          recordScoreChange({
            sessionId: req.params.sessionId,
            participantId: existing.id,
            sourceType: "admin_adjust",
            delta: scoreDiff,
            reason: String(b.score_reason || "管理员手动调整积分"),
          });
        }
        return db.prepare("SELECT * FROM participant WHERE id = ?").get(existing.id);
      });

      io.to(roomOf(req.params.sessionId)).emit("participant:updated", {
        participantId: updated.id,
        status: updated.status,
        seq_no: updated.seq_no,
        employee_no: updated.employee_no,
        nickname: updated.nickname,
        total_score: updated.total_score,
      });
      broadcastState(req.params.sessionId);
      res.json({ ok: true, participant: updated });
    } catch (err) {
      if (String(err.message).includes("UNIQUE")) {
        return res.status(409).json({ error: "seq_no_conflict", message: "该序号已被其他参会人占用" });
      }
      res.status(500).json({ error: "server_error", message: err.message });
    }
  });

  // Admin: delete participant
  router.delete("/sessions/:sessionId/participants/:participantId", async (req, res) => {
    await writeQueue.enqueue(() => {
      db.prepare("DELETE FROM participant WHERE id = ? AND session_id = ?").run(req.params.participantId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  // Admin (Desktop): Batch CSV / Excel TSV Roster Import (Employee / Classmate list)
  // Supports header detection or positional columns:
  // 序号(可选), 姓名*, 工号/学号, 分组, 手机号, 登录用户名(可选), 初始密码(默认123456), 初始积分(默认0), 状态(有效/停用/封禁)
  router.post("/sessions/:sessionId/participants/import", async (req, res) => {
    try {
      const session = db.prepare("SELECT id FROM session WHERE id = ?").get(req.params.sessionId);
      if (!session) return res.status(404).json({ error: "session_not_found" });

      const rawText = String(req.body?.csvText || "").replace(/^\uFEFF/, "").trim();
      if (!rawText) return res.status(400).json({ error: "empty_csv", message: "导入内容为空" });

      const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return res.status(400).json({ error: "empty_csv", message: "未解析到有效行" });

      const delimiter = lines[0].includes("\t") ? "\t" : ",";
      const splitLine = (line) => line.split(delimiter).map((c) => c.trim().replace(/^"(.*)"$/, "$1").trim());

      const firstCols = splitLine(lines[0]);
      const hasHeader = firstCols.some((c) => /姓名|名字|昵称|name|工号|序号/i.test(c));
      const dataLines = hasHeader ? lines.slice(1) : lines;

      // Build column index map
      let colMap = { seq: 0, name: 1, emp: 2, group: 3, phone: 4, username: 5, password: 6, score: 7, status: 8 };
      if (hasHeader) {
        const findCol = (re) => firstCols.findIndex((c) => re.test(c));
        colMap = {
          seq: findCol(/序号|顺序|编号|seq/i),
          name: findCol(/姓名|名字|昵称|name/i),
          emp: findCol(/工号|学号|员工|emp/i),
          group: findCol(/分组|部门|组别|team|group/i),
          phone: findCol(/手机|电话|phone/i),
          username: findCol(/用户名|账号|user/i),
          password: findCol(/密码|pass/i),
          score: findCol(/积分|分数|score/i),
          status: findCol(/状态|status/i),
        };
      }

      const defaultPassHash = bcrypt.hashSync("123456", 6);
      const defaultAnsHash = bcrypt.hashSync("聚会", 6);
      const groupColors = ["#E11D48", "#2563EB", "#D97706", "#059669", "#7C3AED", "#0891B2"];
      let successCount = 0;
      let failedCount = 0;
      const errors = [];

      await writeQueue.enqueue(() => {
        const tx = db.transaction(() => {
          let maxSeq = db.prepare("SELECT COALESCE(MAX(seq_no), 0) AS m FROM participant WHERE session_id = ?").get(session.id).m;
          const usedSeqs = new Set(db.prepare("SELECT seq_no FROM participant WHERE session_id = ? AND seq_no IS NOT NULL").all(session.id).map((r) => r.seq_no));
          const existingGroups = new Map(db.prepare("SELECT id, name FROM party_group WHERE session_id = ?").all(session.id).map((g) => [g.name, g.id]));

          const getVal = (cols, idx) => (idx >= 0 && idx < cols.length ? cols[idx] : "");

          dataLines.forEach((line, i) => {
            const cols = splitLine(line);
            try {
              const name = getVal(cols, colMap.name);
              if (!name) throw new Error("缺少姓名");

              const empNo = getVal(cols, colMap.emp);
              const groupName = getVal(cols, colMap.group);
              const phone = getVal(cols, colMap.phone);
              const rawUser = getVal(cols, colMap.username);
              const rawPass = getVal(cols, colMap.password);
              const rawScore = Number(getVal(cols, colMap.score));
              const score = Number.isFinite(rawScore) && rawScore > 0 ? Math.round(rawScore) : 0;
              const rawStatus = getVal(cols, colMap.status).toLowerCase();
              let status = "active";
              if (["inactive", "停用", "无效", "disabled", "0"].includes(rawStatus)) status = "inactive";
              else if (["banned", "封禁", "禁止", "rejected"].includes(rawStatus)) status = "banned";

              // Resolve or auto-create group
              let groupId = null;
              if (groupName) {
                if (existingGroups.has(groupName)) {
                  groupId = existingGroups.get(groupName);
                } else {
                  groupId = crypto.randomUUID();
                  db.prepare("INSERT INTO party_group (id, session_id, name, color, aggregate_method) VALUES (?, ?, ?, ?, 'sum')").run(
                    groupId, session.id, groupName, groupColors[existingGroups.size % groupColors.length]
                  );
                  existingGroups.set(groupName, groupId);
                }
              }

              // Resolve seq_no
              const rawSeq = parseInt(getVal(cols, colMap.seq), 10);
              let seqNo;
              if (Number.isInteger(rawSeq) && rawSeq > 0 && !usedSeqs.has(rawSeq)) {
                seqNo = rawSeq;
                if (seqNo > maxSeq) maxSeq = seqNo;
              } else {
                do { maxSeq++; } while (usedSeqs.has(maxSeq));
                seqNo = maxSeq;
              }
              usedSeqs.add(seqNo);

              // Create or link registrant if username or employee_no provided
              let registrantId = null;
              const username = rawUser || (empNo ? empNo.toLowerCase() : "");
              if (username) {
                const existingReg = db.prepare("SELECT id FROM registrant WHERE username = ?").get(username);
                if (existingReg) {
                  registrantId = existingReg.id;
                  db.prepare("UPDATE registrant SET name = ?, employee_no = CASE WHEN ? != '' THEN ? ELSE employee_no END, phone = CASE WHEN ? != '' THEN ? ELSE phone END WHERE id = ?").run(
                    name, empNo, empNo, phone, phone, registrantId
                  );
                } else {
                  registrantId = crypto.randomUUID();
                  const pwHash = rawPass ? bcrypt.hashSync(rawPass, 6) : defaultPassHash;
                  db.prepare(`
                    INSERT INTO registrant (id, username, password_hash, security_question, security_answer_hash, phone, name, employee_no, note, admin_approval_status, source)
                    VALUES (?, ?, ?, '默认安全问题', ?, ?, ?, ?, '管理端批量导入', 'approved', 'online_pre_reg')
                  `).run(registrantId, username, pwHash, defaultAnsHash, phone, name, empNo);
                }
              }

              // Upsert participant in this session (dedup by registrant_id or employee_no)
              let existingPart = null;
              if (registrantId) {
                existingPart = db.prepare("SELECT id FROM participant WHERE session_id = ? AND registrant_id = ?").get(session.id, registrantId);
              }
              if (!existingPart && empNo) {
                existingPart = db.prepare("SELECT id FROM participant WHERE session_id = ? AND employee_no = ?").get(session.id, empNo);
              }

              if (existingPart) {
                db.prepare("UPDATE participant SET nickname = ?, employee_no = ?, group_id = COALESCE(?, group_id), status = ? WHERE id = ?").run(
                  name, empNo, groupId, status, existingPart.id
                );
              } else {
                db.prepare(`
                  INSERT INTO participant (id, session_id, registrant_id, group_id, seq_no, employee_no, nickname, avatar, token, status, total_score)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `).run(crypto.randomUUID(), session.id, registrantId, groupId, seqNo, empNo, name, pickAvatar(name), crypto.randomUUID(), status, score);
              }
              successCount++;
            } catch (err) {
              failedCount++;
              errors.push({ line: i + (hasHeader ? 2 : 1), raw: line, error: err.message });
            }
          });
        });
        tx();
      });

      broadcastState(session.id);
      res.json({ ok: true, totalCount: dataLines.length, successCount, failedCount, errors });
    } catch (err) {
      res.status(500).json({ error: "server_error", message: err.message });
    }
  });

  router.get("/sessions/:sessionId/me", (req, res) => {
    const token = String(req.query.token || "").trim();
    if (!token) return res.status(401).json({ error: "token_required" });
    const p = db.prepare(`
      SELECT p.*, g.name AS group_name, g.color AS group_color
      FROM participant p LEFT JOIN party_group g ON g.id = p.group_id
      WHERE p.session_id = ? AND p.token = ?
    `).get(req.params.sessionId, token);
    if (!p) return res.status(404).json({ error: "participant_not_found" });
    let profileToken = "";
    let registrant = null;
    if (p.registrant_id) {
      const reg = db.prepare("SELECT * FROM registrant WHERE id = ?").get(p.registrant_id);
      if (reg) {
        profileToken = signProfileToken(reg);
        registrant = formatPublicRegistrant(reg);
      }
    }
    res.json({ ok: true, participant: p, profileToken, registrant });
  });

  // Audience: view own transparent score ledger
  router.get("/sessions/:sessionId/me/ledger", (req, res) => {
    const token = String(req.query.token || "").trim();
    if (!token) return res.status(401).json({ error: "token_required" });
    const p = db.prepare("SELECT id, nickname, total_score FROM participant WHERE session_id = ? AND token = ?").get(
      req.params.sessionId,
      token
    );
    if (!p) return res.status(404).json({ error: "participant_not_found" });
    const entries = getParticipantScoreLedger(req.params.sessionId, p.id);
    res.json({ ok: true, participant: p, entries });
  });

  // Admin: view any participant's transparent score ledger
  router.get("/sessions/:sessionId/participants/:participantId/ledger", (req, res) => {
    const p = db.prepare("SELECT id, seq_no, employee_no, nickname, total_score FROM participant WHERE session_id = ? AND id = ?").get(
      req.params.sessionId,
      req.params.participantId
    );
    if (!p) return res.status(404).json({ error: "participant_not_found" });
    const entries = getParticipantScoreLedger(req.params.sessionId, p.id);
    res.json({ ok: true, participant: p, entries });
  });

  router.get("/sessions/:sessionId/leaderboard", (req, res) => {
    const session = db.prepare("SELECT id, leaderboard_mode FROM session WHERE id = ?").get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });
    const lb = computeLeaderboard(session.id);
    res.json({
      mode: session.leaderboard_mode,
      leaderboard: lb.individual,
      individual: lb.individual,
      grouped: lb.grouped,
    });
  });

  // ==================== STAGES ====================
  router.post("/sessions/:sessionId/stages", async (req, res) => {
    const session = db.prepare("SELECT id FROM session WHERE id = ?").get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });
    const b = req.body || {};
    const title = String(b.title || b.question_text || "").trim();
    if (!title) return res.status(400).json({ error: "title_required" });

    const type = b.type || "question";
    const id = crypto.randomUUID();
    const maxIdx = db.prepare("SELECT COALESCE(MAX(order_index), 0) AS m FROM stage WHERE session_id = ?").get(session.id).m;

    const options = Array.isArray(b.options) ? b.options : [];
    const questionType = b.question_type || "choice";
    const correctAnswer =
      questionType === "majority_choice" || questionType === "mutual_pick"
        ? ""
        : b.correct_answer !== undefined
          ? (Array.isArray(b.correct_answer) ? JSON.stringify(b.correct_answer) : String(b.correct_answer))
          : String(b.correctOptionId || "");

    await writeQueue.enqueue(() => {
      db.prepare(`
        INSERT INTO stage (
          id, session_id, order_index, type, title,
          content_mode, content_url, content_config_json,
          question_type, question_text, photo_url, audio_url, options_json, correct_answer, time_limit_sec, points,
          scoring_mode, target_participant_ids_json, target_display_name, vote_min, vote_max, aggregate_method, score_multiplier,
          game_subtype, group_count, ranking_rule, rank_rewards_json, pairing_mode, pairing_config_json,
          lottery_round_id, hide_options_until_open, repeatable, score_cap
        ) VALUES (
          @id, @session_id, @order_index, @type, @title,
          @content_mode, @content_url, @content_config_json,
          @question_type, @question_text, @photo_url, @audio_url, @options_json, @correct_answer, @time_limit_sec, @points,
          @scoring_mode, @target_participant_ids_json, @target_display_name, @vote_min, @vote_max, @aggregate_method, @score_multiplier,
          @game_subtype, @group_count, @ranking_rule, @rank_rewards_json, @pairing_mode, @pairing_config_json,
          @lottery_round_id, @hide_options_until_open, @repeatable, @score_cap
        )
      `).run({
        id,
        session_id: session.id,
        order_index: maxIdx + 1,
        type,
        title,
        content_mode: b.content_mode || "photo_carousel",
        content_url: b.content_url || "",
        content_config_json: JSON.stringify(b.content_config || {}),
        question_type: questionType,
        question_text: b.question_text || title,
        photo_url: b.photo_url || "",
        audio_url: b.audio_url || "",
        options_json: JSON.stringify(options),
        correct_answer: correctAnswer,
        time_limit_sec: Number(b.time_limit_sec) || 30,
        points: type === "game" && (b.game_subtype || "match_classic") === "match_classic"
          ? matchPoints(b.points, MATCH_POINTS_PER_PAIR)
          : Number(b.points ?? b.correctPoints) || 10,
        score_cap: matchPoints(b.score_cap, MATCH_SCORE_CAP),
        scoring_mode: b.scoring_mode || "host_award",
        target_participant_ids_json: JSON.stringify(Array.isArray(b.target_participant_ids) ? b.target_participant_ids : []),
        target_display_name: b.target_display_name || "",
        vote_min: Number(b.vote_min) || 1,
        vote_max: Number(b.vote_max) || 10,
        aggregate_method: b.aggregate_method || "average",
        score_multiplier: Number(b.score_multiplier) || 1,
        game_subtype: b.game_subtype || "match_classic",
        group_count: Number(b.group_count) || 8,
        ranking_rule: b.ranking_rule || (b.game_subtype === "match_photo_duel" ? "correct_count_desc" : "elapsed_asc"),
        rank_rewards_json: JSON.stringify(Array.isArray(b.rank_rewards) && b.rank_rewards.length ? b.rank_rewards : DEFAULT_RANK_REWARDS),
        pairing_mode: b.pairing_mode || "same_person",
        pairing_config_json: JSON.stringify(Array.isArray(b.pairing_config) ? b.pairing_config : []),
        lottery_round_id: b.lottery_round_id || null,
        hide_options_until_open: b.hide_options_until_open ? 1 : 0,
        repeatable: b.repeatable ? 1 : 0,
      });
    });

    broadcastState(session.id);
    const created = formatStage(db.prepare("SELECT * FROM stage WHERE id = ?").get(id), { includeSecret: true });
    res.status(201).json({ ok: true, id, stage: created });
  });

  router.patch("/sessions/:sessionId/stages/:stageId", async (req, res) => {
    const existing = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(req.params.stageId, req.params.sessionId);
    if (!existing) return res.status(404).json({ error: "stage_not_found" });
    const b = req.body || {};
    await writeQueue.enqueue(() => {
      db.prepare(`
        UPDATE stage SET
          title = @title,
          type = @type,
          content_mode = @content_mode,
          content_url = @content_url,
          question_type = @question_type,
          question_text = @question_text,
          photo_url = @photo_url,
          audio_url = @audio_url,
          options_json = @options_json,
          correct_answer = @correct_answer,
          time_limit_sec = @time_limit_sec,
          points = @points,
          scoring_mode = @scoring_mode,
          target_participant_ids_json = @target_participant_ids_json,
          target_display_name = @target_display_name,
          vote_min = @vote_min,
          vote_max = @vote_max,
          aggregate_method = @aggregate_method,
          score_multiplier = @score_multiplier,
          game_subtype = @game_subtype,
          group_count = @group_count,
          ranking_rule = @ranking_rule,
          rank_rewards_json = @rank_rewards_json,
          pairing_mode = @pairing_mode,
          pairing_config_json = @pairing_config_json,
          lottery_round_id = @lottery_round_id,
          hide_options_until_open = @hide_options_until_open,
          repeatable = @repeatable,
          score_cap = @score_cap
        WHERE id = @id
      `).run({
        id: existing.id,
        title: b.title ?? existing.title,
        type: b.type ?? existing.type,
        content_mode: b.content_mode ?? existing.content_mode,
        content_url: b.content_url ?? existing.content_url,
        question_type: b.question_type ?? existing.question_type,
        question_text: b.question_text ?? existing.question_text,
        photo_url: b.photo_url ?? existing.photo_url,
        audio_url: b.audio_url ?? existing.audio_url,
        options_json: b.options !== undefined ? JSON.stringify(b.options) : existing.options_json,
        correct_answer: b.correct_answer !== undefined
          ? (Array.isArray(b.correct_answer) ? JSON.stringify(b.correct_answer) : String(b.correct_answer))
          : existing.correct_answer,
        time_limit_sec: b.time_limit_sec !== undefined ? Number(b.time_limit_sec) : existing.time_limit_sec,
        points: b.points !== undefined ? Number(b.points) : existing.points,
        score_cap: b.score_cap !== undefined ? matchPoints(b.score_cap, MATCH_SCORE_CAP) : existing.score_cap,
        scoring_mode: b.scoring_mode ?? existing.scoring_mode,
        target_participant_ids_json: b.target_participant_ids !== undefined ? JSON.stringify(b.target_participant_ids) : existing.target_participant_ids_json,
        target_display_name: b.target_display_name ?? existing.target_display_name,
        vote_min: b.vote_min !== undefined ? Number(b.vote_min) : existing.vote_min,
        vote_max: b.vote_max !== undefined ? Number(b.vote_max) : existing.vote_max,
        aggregate_method: b.aggregate_method ?? existing.aggregate_method,
        score_multiplier: b.score_multiplier !== undefined ? Number(b.score_multiplier) : existing.score_multiplier,
        game_subtype: b.game_subtype ?? existing.game_subtype,
        group_count: b.group_count !== undefined ? Number(b.group_count) : existing.group_count,
        ranking_rule: b.ranking_rule ?? existing.ranking_rule,
        rank_rewards_json: b.rank_rewards !== undefined ? JSON.stringify(b.rank_rewards) : existing.rank_rewards_json,
        pairing_mode: b.pairing_mode ?? existing.pairing_mode,
        pairing_config_json: b.pairing_config !== undefined ? JSON.stringify(b.pairing_config) : existing.pairing_config_json,
        lottery_round_id: b.lottery_round_id !== undefined ? b.lottery_round_id : existing.lottery_round_id,
        hide_options_until_open: b.hide_options_until_open !== undefined ? (b.hide_options_until_open ? 1 : 0) : existing.hide_options_until_open,
        repeatable: b.repeatable !== undefined ? (b.repeatable ? 1 : 0) : existing.repeatable,
      });
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true, stage: formatStage(db.prepare("SELECT * FROM stage WHERE id = ?").get(existing.id), { includeSecret: true }) });
  });

  router.delete("/sessions/:sessionId/stages/:stageId", async (req, res) => {
    await writeQueue.enqueue(() => {
      db.prepare("DELETE FROM stage WHERE id = ? AND session_id = ?").run(req.params.stageId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  router.post("/sessions/:sessionId/stages/reorder", async (req, res) => {
    const ids = Array.isArray(req.body?.stageIds) ? req.body.stageIds : [];
    await writeQueue.enqueue(() => {
      const upd = db.prepare("UPDATE stage SET order_index = ? WHERE id = ? AND session_id = ?");
      const tx = db.transaction(() => {
        ids.forEach((id, idx) => upd.run(idx + 1, id, req.params.sessionId));
      });
      tx();
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  // Batch import questions from Excel/TSV pasted text (columns: see services/questionBank.js).
  // dryRun: only check. media: { 文件名: /uploads/... } for files already uploaded.
  // Nothing is created while any question still has an error.
  router.post("/sessions/:sessionId/stages/batch", async (req, res) => {
    const { tsvText, dryRun = false, files = [], media = {} } = req.body || {};
    if (!String(tsvText || "").trim()) return res.status(400).json({ error: "empty_tsv", message: "请粘贴题目内容" });
    if (!db.prepare("SELECT id FROM session WHERE id = ?").get(req.params.sessionId)) return res.status(404).json({ error: "session_not_found" });
    const names = dryRun ? (Array.isArray(files) ? files.map(String) : []) : Object.keys(media || {});
    const { questions, unusedFiles } = parseQuestionBank(tsvText, names);
    if (dryRun) return res.json({ ok: true, questions, unusedFiles });

    if (!questions.length) return res.status(400).json({ error: "no_questions", message: "没有识别到题目" });
    const bad = questions.find((q) => q.errors.length);
    if (bad) return res.status(400).json({ error: "invalid_questions", message: `第 ${bad.line} 行：${bad.errors[0]}`, questions });
    if (Object.values(media).some((url) => !/^\/uploads\/[\w.-]+$/.test(String(url)))) return res.status(400).json({ error: "invalid_media", message: "素材地址无效" });

    const created = [];
    await writeQueue.enqueue(() => {
      let idx = db.prepare("SELECT COALESCE(MAX(order_index), 0) AS m FROM stage WHERE session_id = ?").get(req.params.sessionId).m;
      const ins = db.prepare(`
        INSERT INTO stage (id, session_id, order_index, type, title, question_type, question_text, photo_url, audio_url, options_json, correct_answer, points, time_limit_sec)
        VALUES (?, ?, ?, 'question', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      db.transaction(() => {
        for (const q of questions) {
          const id = crypto.randomUUID();
          ins.run(id, req.params.sessionId, ++idx, q.title, q.type, q.title, media[q.image] || "", media[q.audio] || "", JSON.stringify(q.options), q.correct, q.points, q.seconds);
          created.push(id);
        }
      })();
    });

    broadcastState(req.params.sessionId);
    res.json({ ok: true, createdCount: created.length, createdIds: created });
  });

  // ==================== CONFLICTS REVIEW ====================
  router.get("/sessions/:sessionId/conflicts", (req, res) => {
    const answerConflicts = db.prepare(`
      SELECT a.*, s.title AS stage_title, p.nickname
      FROM answer a
      JOIN stage s ON s.id = a.stage_id
      JOIN participant p ON p.id = a.participant_id
      WHERE s.session_id = ? AND a.is_conflict = 1
    `).all(req.params.sessionId);

    const gameConflicts = db.prepare(`
      SELECT g.*, s.title AS stage_title, p.nickname
      FROM game_result g
      JOIN stage s ON s.id = g.stage_id
      JOIN participant p ON p.id = g.participant_id
      WHERE s.session_id = ? AND g.is_conflict = 1
    `).all(req.params.sessionId);

    res.json({
      answerConflicts: answerConflicts.map((c) => ({ ...c, conflicting_payload: safeJsonParse(c.conflicting_payload_json, null) })),
      gameConflicts: gameConflicts.map((c) => ({ ...c, conflicting_payload: safeJsonParse(c.conflicting_payload_json, null) })),
    });
  });

  router.post("/sessions/:sessionId/conflicts/:kind/:recordId/resolve", async (req, res) => {
    const { kind, recordId } = req.params;
    const { acceptConflicting = false } = req.body || {};
    await writeQueue.enqueue(() => {
      if (kind === "game") {
        const rec = db.prepare("SELECT * FROM game_result WHERE id = ?").get(recordId);
        if (!rec) return;
        const alt = safeJsonParse(rec.conflicting_payload_json, null);
        if (acceptConflicting && alt) {
          db.prepare("UPDATE game_result SET elapsed_ms = ?, correct_count = ?, is_conflict = 0, conflicting_payload_json = '' WHERE id = ?").run(
            alt.elapsed_ms, alt.correct_count, recordId
          );
        } else {
          db.prepare("UPDATE game_result SET is_conflict = 0, conflicting_payload_json = '' WHERE id = ?").run(recordId);
        }
      } else if (kind === "answer") {
        const rec = db.prepare("SELECT * FROM answer WHERE id = ?").get(recordId);
        if (!rec) return;
        const alt = safeJsonParse(rec.conflicting_payload_json, null);
        if (acceptConflicting && alt) {
          db.prepare("UPDATE answer SET answer_value = ?, is_conflict = 0, conflicting_payload_json = '' WHERE id = ?").run(
            alt.answer_value, recordId
          );
        } else {
          db.prepare("UPDATE answer SET is_conflict = 0, conflicting_payload_json = '' WHERE id = ?").run(recordId);
        }
      }
    });
    res.json({ ok: true });
  });

  // ==================== PRIZES & LOTTERY ROUNDS ====================
  router.post("/sessions/:sessionId/prizes", async (req, res) => {
    const { name, type = "physical", points_value = 0, quantity = 1, image_url = "" } = req.body || {};
    if (!String(name || "").trim()) return res.status(400).json({ error: "name_required" });
    const id = crypto.randomUUID();
    await writeQueue.enqueue(() => {
      db.prepare("INSERT INTO prize (id, session_id, name, type, points_value, quantity, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        id, req.params.sessionId, String(name).trim(), type, Number(points_value) || 0, Math.max(1, Number(quantity) || 1), image_url
      );
    });
    broadcastState(req.params.sessionId);
    res.status(201).json({ ok: true, prize: db.prepare("SELECT * FROM prize WHERE id = ?").get(id) });
  });

  router.delete("/sessions/:sessionId/prizes/:prizeId", async (req, res) => {
    await writeQueue.enqueue(() => {
      db.prepare("DELETE FROM prize WHERE id = ? AND session_id = ?").run(req.params.prizeId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  router.post("/sessions/:sessionId/lottery-rounds", async (req, res) => {
    const b = req.body || {};
    const title = String(b.title || "").trim();
    if (!title) return res.status(400).json({ error: "title_required" });
    const spinStyle = b.spin_style || "wheel";
    // Per LOTTERY.md §5: wheel always produces 1 winner per draw
    const quotaPerDraw = spinStyle === "wheel" ? 1 : Math.max(1, Number(b.quota_per_draw) || 2);
    const id = crypto.randomUUID();
    const prizeIds = Array.isArray(b.prize_ids) ? b.prize_ids : [];
    const stakeUnit = b.stake_unit_points !== undefined && b.stake_unit_points !== "" ? Math.max(0, Math.round(Number(b.stake_unit_points) || 0)) : 5;
    const minStake = stakeUnit === 0 ? 0 : Math.max(stakeUnit, Math.round(Number(b.min_stake_points) || stakeUnit));
    const maxTickets = stakeUnit === 0 ? 1 : Math.max(0, Math.round(Number(b.max_tickets_per_person) || 0));
    const maxTotalTickets = Math.max(0, Math.round(Number(b.max_total_tickets) || 0));

    await writeQueue.enqueue(() => {
      db.prepare(`
        INSERT INTO lottery_round (
          id, session_id, title, prize_ids_json, spin_target, spin_style,
          quota_per_draw, target_winner_count, stake_unit_points, min_stake_points, max_tickets_per_person, max_total_tickets, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
      `).run(
        id,
        req.params.sessionId,
        title,
        JSON.stringify(prizeIds),
        b.spin_target || "people",
        spinStyle,
        quotaPerDraw,
        Math.max(1, Number(b.target_winner_count) || 1),
        stakeUnit,
        minStake,
        maxTickets,
        maxTotalTickets
      );
    });

    broadcastState(req.params.sessionId);
    const round = hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(id));
    res.status(201).json({ ok: true, round });
  });

  router.patch("/sessions/:sessionId/lottery-rounds/:roundId", async (req, res) => {
    const existing = db.prepare("SELECT * FROM lottery_round WHERE id = ? AND session_id = ?").get(req.params.roundId, req.params.sessionId);
    if (!existing) return res.status(404).json({ error: "round_not_found" });
    const b = req.body || {};
    const spinStyle = b.spin_style ?? existing.spin_style;
    const quotaPerDraw = spinStyle === "wheel" ? 1 : Math.max(1, Number(b.quota_per_draw ?? existing.quota_per_draw) || 1);

    const nextStakeUnit = b.stake_unit_points !== undefined ? Math.max(0, Math.round(Number(b.stake_unit_points) || 0)) : existing.stake_unit_points;
    const nextMinStake = nextStakeUnit === 0 ? 0 : (b.min_stake_points !== undefined ? Math.max(nextStakeUnit, Math.round(Number(b.min_stake_points) || nextStakeUnit)) : Math.max(nextStakeUnit, existing.min_stake_points));
    const nextMaxTickets = nextStakeUnit === 0 ? 1 : (b.max_tickets_per_person !== undefined ? Math.max(0, Math.round(Number(b.max_tickets_per_person) || 0)) : Number(existing.max_tickets_per_person || 0));
    const nextMaxTotalTickets = b.max_total_tickets !== undefined ? Math.max(0, Math.round(Number(b.max_total_tickets) || 0)) : Number(existing.max_total_tickets || 0);

    await writeQueue.enqueue(() => {
      db.prepare(`
        UPDATE lottery_round SET
          title = ?, prize_ids_json = ?, spin_style = ?, quota_per_draw = ?,
          target_winner_count = ?, stake_unit_points = ?, min_stake_points = ?, max_tickets_per_person = ?, max_total_tickets = ?, status = ?
        WHERE id = ?
      `).run(
        b.title ?? existing.title,
        b.prize_ids !== undefined ? JSON.stringify(b.prize_ids) : existing.prize_ids_json,
        spinStyle,
        quotaPerDraw,
        b.target_winner_count !== undefined ? Math.max(1, Number(b.target_winner_count)) : existing.target_winner_count,
        nextStakeUnit,
        nextMinStake,
        nextMaxTickets,
        nextMaxTotalTickets,
        b.status ?? existing.status,
        existing.id
      );
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true, round: hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(existing.id)) });
  });

  router.delete("/sessions/:sessionId/lottery-rounds/:roundId", async (req, res) => {
    await writeQueue.enqueue(() => {
      db.prepare("DELETE FROM lottery_round WHERE id = ? AND session_id = ?").run(req.params.roundId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  router.post("/sessions/:sessionId/lottery-rounds/:roundId/reset", async (req, res) => {
    await writeQueue.enqueue(() => {
      pendingDraws.delete(req.params.roundId);
      db.prepare("DELETE FROM lottery_draw WHERE lottery_round_id = ?").run(req.params.roundId);
      db.prepare("UPDATE lottery_round SET status = 'open' WHERE id = ? AND session_id = ?").run(req.params.roundId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  // 撤回最近一次开奖（保留前面已确认的中奖记录），用于误点或大屏异常重开本次
  router.post("/sessions/:sessionId/lottery-rounds/:roundId/undo-last-draw", async (req, res) => {
    const round = db.prepare("SELECT id FROM lottery_round WHERE id = ? AND session_id = ?").get(req.params.roundId, req.params.sessionId);
    if (!round) return res.status(404).json({ error: "round_not_found" });
    const removed = await writeQueue.enqueue(() => {
      pendingDraws.delete(round.id);
      const last = db.prepare("SELECT id, draw_index, winner_participant_ids_json FROM lottery_draw WHERE lottery_round_id = ? ORDER BY draw_index DESC LIMIT 1").get(round.id);
      if (!last) return null;
      db.prepare("DELETE FROM lottery_draw WHERE id = ?").run(last.id);
      db.prepare("UPDATE lottery_round SET status = 'open' WHERE id = ? AND session_id = ?").run(round.id, req.params.sessionId);
      return last;
    });
    if (!removed) return res.status(400).json({ error: "no_draw_to_undo", message: "本轮暂无可撤回的开奖记录" });
    broadcastState(req.params.sessionId);
    res.json({ ok: true, undoneDrawIndex: removed.draw_index });
  });

  // 验算：返回已公布开奖的种子、指纹和当时的票号名单
  router.get("/sessions/:sessionId/lottery-rounds/:roundId/verify", (req, res) => {
    const round = db.prepare("SELECT id, title FROM lottery_round WHERE id = ? AND session_id = ?").get(req.params.roundId, req.params.sessionId);
    if (!round) return res.status(404).json({ error: "round_not_found" });
    const draws = db.prepare("SELECT * FROM lottery_draw WHERE lottery_round_id = ? AND revealed = 1 ORDER BY draw_index ASC").all(round.id);
    res.json({
      title: round.title,
      // 启用验算之前开的奖没有指纹和票号名单，单独计数
      legacyCount: draws.filter((d) => !d.commit_hash).length,
      draws: draws.filter((d) => d.commit_hash).map((d) => ({
        drawIndex: d.draw_index,
        seed: d.random_seed,
        commitHash: d.commit_hash,
        pool: JSON.parse(d.pool_json || "[]").map(({ participant_id, seq_no, nickname, tickets }) => ({ participant_id, seq_no, nickname, tickets })),
        winnerIds: JSON.parse(d.winner_participant_ids_json),
      })),
    });
  });

  // ==================== DANMAKU PRESETS ====================
  router.post("/sessions/:sessionId/danmaku-presets", async (req, res) => {
    const { kind = "text", label, asset_url = "", sound_url = "", visual_effect = "" } = req.body || {};
    if (!String(label || "").trim()) return res.status(400).json({ error: "label_required" });
    const id = crypto.randomUUID();
    const maxSort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM danmaku_preset WHERE session_id = ?").get(req.params.sessionId).m;
    await writeQueue.enqueue(() => {
      db.prepare(`
        INSERT INTO danmaku_preset (id, session_id, kind, label, asset_url, sound_url, visual_effect, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, req.params.sessionId, kind, String(label).trim(), asset_url, sound_url, visual_effect, maxSort + 1);
    });
    broadcastState(req.params.sessionId);
    res.status(201).json({ ok: true, preset: db.prepare("SELECT * FROM danmaku_preset WHERE id = ?").get(id) });
  });

  router.delete("/sessions/:sessionId/danmaku-presets/:presetId", async (req, res) => {
    await writeQueue.enqueue(() => {
      db.prepare("DELETE FROM danmaku_preset WHERE id = ? AND session_id = ?").run(req.params.presetId, req.params.sessionId);
    });
    broadcastState(req.params.sessionId);
    res.json({ ok: true });
  });

  // ==================== REHEARSAL TEST MODE ====================
  router.post("/sessions/:sessionId/test-mode/seed", async (req, res) => {
    const session = db.prepare("SELECT id FROM session WHERE id = ?").get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });
    const full = await writeQueue.enqueue(() => seedRehearsalDemoData(session.id));
    broadcastState(session.id);
    res.json({ ok: true, state: full });
  });

  router.post("/sessions/:sessionId/test-mode/reset", async (req, res) => {
    const session = db.prepare("SELECT id FROM session WHERE id = ?").get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });
    const full = await writeQueue.enqueue(() => resetRehearsalDemoData(session.id));
    broadcastState(session.id);
    res.json({ ok: true, state: full });
  });

  router.post("/sessions/:sessionId/test-mode/clear", async (req, res) => {
    const session = db.prepare("SELECT id FROM session WHERE id = ?").get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "session_not_found" });
    const clearAll = !!req.body?.clearAll;
    const full = await writeQueue.enqueue(() => clearTestData(session.id, { clearAll }));
    broadcastState(session.id);
    res.json({ ok: true, state: full });
  });

  router.post("/sessions/:sessionId/test-mode/clear-virtual", async (req, res) => {
    const full = await writeQueue.enqueue(() => clearTestData(req.params.sessionId, { clearAll: false }));
    broadcastState(req.params.sessionId);
    res.json({ ok: true, state: full });
  });

  // ==================== HEALTH & QUEUE STATS ====================
  router.get("/health", (_req, res) => {
    res.json({ ok: true, queue: writeQueue.stats(), lanIp: getLanIp() });
  });

  return router;
}
