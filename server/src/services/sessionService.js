import crypto from "node:crypto";
import { sha256Hex } from "../../../client-shared/lotteryDraw.js";
import { matchPreset, matchScore } from "../../../client-shared/matchGame.js";
import os from "node:os";
import bcrypt from "bcryptjs";
import db from "../db.js";
import { DEFAULT_APP_LOGO } from "../utils/logoInspector.js";

export function resolveEventLogo(sessionRow) {
  const parsed = safeJsonParse(sessionRow?.event_logo_json, null);
  if (parsed && typeof parsed === "object" && (parsed.sm || parsed.md || parsed.lg)) {
    const fallback = parsed.md || parsed.lg || parsed.sm || DEFAULT_APP_LOGO.md;
    return {
      sm: parsed.sm || fallback,
      md: parsed.md || fallback,
      lg: parsed.lg || fallback,
      fallbackPng: parsed.fallbackPng || "",
      isDefault: false,
      presetKey: parsed.presetKey || "",
      label: parsed.label || "活动专属标志",
      meta: parsed.meta || null,
    };
  }
  return { ...DEFAULT_APP_LOGO };
}

export const DEFAULT_RANK_REWARDS = [
  { rank: 1, points: 30 },
  { rank: 2, points: 20 },
  { rank: 3, points: 15 },
  { rank: 4, points: 10 },
  { rank: 5, points: 8 },
  { rank: 6, points: 6 },
  { rank: 7, points: 5 },
  { rank: 8, points: 4 },
  { rank: 9, points: 3 },
  { rank: 10, points: 2 },
];

export const DEFAULT_DANMAKU_PRESETS = [
  { kind: "text", label: "哈哈哈太绝了！", sound_url: "", visual_effect: "" },
  { kind: "text", label: "青春回来了！", sound_url: "", visual_effect: "" },
  { kind: "text", label: "老板大气！", sound_url: "", visual_effect: "" },
  { kind: "text", label: "十五年没见一点没变！", sound_url: "", visual_effect: "" },
  { kind: "text", label: "全押了！大奖是我的！", sound_url: "", visual_effect: "" },
  { kind: "emoji", label: "🎉 烟花特效", sound_url: "/shared/assets/sounds/fireworks.wav", visual_effect: "confetti" },
  { kind: "emoji", label: "👏 掌声雷动", sound_url: "/shared/assets/sounds/applause.wav", visual_effect: "flash" },
  { kind: "emoji", label: "🔥 气氛拉满", sound_url: "/shared/assets/sounds/ding.wav", visual_effect: "shake" },
];

export const THEME_PRESETS = {
  crimson: {
    preset_key: "crimson",
    primary_color: "#C81E3A",
    accent_color: "#F5C451",
    surface_color: "#22070D",
    card_color: "rgba(56, 12, 22, 0.80)",
    card_border_color: "rgba(245, 196, 81, 0.38)",
    text_color: "#FFF8EC",
    muted_color: "#E9C7B5",
    glow_color: "rgba(245, 196, 81, 0.5)",
    particle_color: "rgba(245, 196, 81, 0.7)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-crimson.jpg",
    idle_title_style: "gold-emboss",
  },
  newyear: {
    preset_key: "newyear",
    primary_color: "#D81E2C",
    accent_color: "#FFD566",
    surface_color: "#A90F1E",
    card_color: "rgba(128, 8, 20, 0.82)",
    card_border_color: "rgba(255, 213, 102, 0.5)",
    text_color: "#FFF8EC",
    muted_color: "#FFE3C2",
    glow_color: "rgba(255, 213, 102, 0.55)",
    particle_color: "rgba(255, 213, 102, 0.8)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-newyear.jpg",
    idle_title_style: "gold-emboss",
  },
  gala: {
    preset_key: "gala",
    primary_color: "#B4530C",
    accent_color: "#FFD36B",
    surface_color: "#2A1405",
    card_color: "rgba(62, 32, 8, 0.84)",
    card_border_color: "rgba(255, 211, 107, 0.45)",
    text_color: "#FFF9EA",
    muted_color: "#F0D5A6",
    glow_color: "rgba(255, 211, 107, 0.55)",
    particle_color: "rgba(255, 220, 130, 0.8)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-gala.jpg",
    idle_title_style: "gold-emboss",
  },
  starlight: {
    preset_key: "starlight",
    primary_color: "#3454E0",
    accent_color: "#FFE3A0",
    surface_color: "#0A1240",
    card_color: "rgba(16, 28, 88, 0.82)",
    card_border_color: "rgba(170, 196, 255, 0.45)",
    text_color: "#FFFFFF",
    muted_color: "#C3D2FF",
    glow_color: "rgba(140, 175, 255, 0.6)",
    particle_color: "rgba(200, 220, 255, 0.8)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-starlight.jpg",
    idle_title_style: "minimal-bold",
  },
  neon: {
    preset_key: "neon",
    primary_color: "#7C3AED",
    accent_color: "#22D3EE",
    surface_color: "#090D24",
    card_color: "rgba(18, 22, 56, 0.82)",
    card_border_color: "rgba(34, 211, 238, 0.42)",
    text_color: "#F8FAFC",
    muted_color: "#A5B4FC",
    glow_color: "rgba(34, 211, 238, 0.55)",
    particle_color: "rgba(34, 211, 238, 0.65)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-neon.jpg",
    idle_title_style: "neon-glow",
  },
  party: {
    preset_key: "party",
    primary_color: "#EC4899",
    accent_color: "#FFD166",
    surface_color: "#191233",
    card_color: "rgba(37, 26, 74, 0.82)",
    card_border_color: "rgba(255, 209, 102, 0.45)",
    text_color: "#FFFFFF",
    muted_color: "#DDD6FE",
    glow_color: "rgba(255, 209, 102, 0.5)",
    particle_color: "rgba(255, 209, 102, 0.7)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-party.jpg",
    idle_title_style: "balloon-pop",
  },
};

export function safeJsonParse(str, fallback) {
  if (typeof str !== "string" || !str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function getLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    // Skip virtual tunnel / VPN / container interfaces when possible
    const isVirtual = /^(utun|tun|tap|wg|tailscale|docker|br-|veth|vmnet|vboxnet|awdl|llw)/i.test(name);
    for (const info of ifaces[name] || []) {
      if (info.family === "IPv4" && !info.internal) {
        const addr = info.address;
        const isPrivate =
          addr.startsWith("192.168.") ||
          addr.startsWith("10.") ||
          /^172\.(1[6-9]|2\d|3[01])\./.test(addr);
        const isFakeProxy = addr.startsWith("198.18.");
        const score =
          (isFakeProxy ? -100 : 0) +
          (isVirtual ? -50 : 50) +
          (isPrivate ? 30 : 0) +
          (/^en0$/i.test(name) ? 20 : /^(en\d|eth\d|wlan\d)$/i.test(name) ? 10 : 0);
        candidates.push({ addr, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.addr || "127.0.0.1";
}

export function createSessionWithDefaults(name) {
  const id = crypto.randomUUID();
  const tx = db.transaction(() => {
    db.prepare("INSERT INTO session (id, name) VALUES (?, ?)").run(id, name);
    const preset = THEME_PRESETS.crimson;
    db.prepare(`
      INSERT INTO screen_theme (
        id, session_id, preset_key, primary_color, accent_color, surface_color,
        card_color, card_border_color, text_color, muted_color, glow_color,
        particle_color, background_mode, background_asset_url,
        idle_title_text, idle_subtitle_text, idle_title_style, effects_json
      ) VALUES (
        @id, @session_id, @preset_key, @primary_color, @accent_color, @surface_color,
        @card_color, @card_border_color, @text_color, @muted_color, @glow_color,
        @particle_color, @background_mode, @background_asset_url,
        @idle_title_text, @idle_subtitle_text, @idle_title_style, @effects_json
      )
    `).run({
      id: crypto.randomUUID(),
      session_id: id,
      ...preset,
      idle_title_text: name,
      idle_subtitle_text: "欢迎来到互动现场 · 扫码加入一起玩",
      effects_json: JSON.stringify(["particles", "parallax_zoom", "shimmer"]),
    });

    const insertPreset = db.prepare(`
      INSERT INTO danmaku_preset (id, session_id, kind, label, asset_url, sound_url, visual_effect, sort_order)
      VALUES (?, ?, ?, ?, '', ?, ?, ?)
    `);
    DEFAULT_DANMAKU_PRESETS.forEach((p, idx) => {
      insertPreset.run(crypto.randomUUID(), id, p.kind, p.label, p.sound_url, p.visual_effect, idx + 1);
    });
  });
  tx();
  return db.prepare("SELECT * FROM session WHERE id = ?").get(id);
}

export function formatStage(row, { includeSecret = true } = {}) {
  if (!row) return null;
  const formatted = {
    ...row,
    finalized: !!row.finalized,
    hide_options_until_open: !!row.hide_options_until_open,
    repeatable: !!row.repeatable,
    round_no: Number(row.round_no || 1),
    server_now: new Date().toISOString(),
    options: safeJsonParse(row.options_json, []),
    content_config: safeJsonParse(row.content_config_json, {}),
    target_participant_ids: safeJsonParse(row.target_participant_ids_json, []),
    rank_rewards: safeJsonParse(row.rank_rewards_json, DEFAULT_RANK_REWARDS),
    pairing_config: safeJsonParse(row.pairing_config_json, []),
  };
  if (!includeSecret && row.status !== "settled") {
    delete formatted.correct_answer;
  }
  if (row.question_type === "majority_choice" && row.status === "settled") {
    const parsedWin = safeJsonParse(row.correct_answer, []);
    formatted.winning_options = Array.isArray(parsedWin) ? parsedWin : [];
  }
  if (row.question_type === "mutual_pick" && row.status === "settled") {
    const parsedPairs = safeJsonParse(row.correct_answer, []);
    formatted.matched_pairs = Array.isArray(parsedPairs) ? parsedPairs : [];
  }
  delete formatted.score_applied_json;
  return formatted;
}

export function getTheme(sessionId) {
  let theme = db.prepare("SELECT * FROM screen_theme WHERE session_id = ?").get(sessionId);
  if (!theme) {
    const s = db.prepare("SELECT name FROM session WHERE id = ?").get(sessionId);
    const preset = THEME_PRESETS.crimson;
    db.prepare(`
      INSERT INTO screen_theme (
        id, session_id, preset_key, primary_color, accent_color, surface_color,
        card_color, card_border_color, text_color, muted_color, glow_color,
        particle_color, background_mode, background_asset_url,
        idle_title_text, idle_subtitle_text, idle_title_style
      ) VALUES (
        @id, @session_id, @preset_key, @primary_color, @accent_color, @surface_color,
        @card_color, @card_border_color, @text_color, @muted_color, @glow_color,
        @particle_color, @background_mode, @background_asset_url,
        @idle_title_text, @idle_subtitle_text, @idle_title_style
      )
    `).run({
      id: crypto.randomUUID(),
      session_id: sessionId,
      ...preset,
      idle_title_text: s?.name || "聚会现场",
      idle_subtitle_text: "时光不老，我们不散",
    });
    theme = db.prepare("SELECT * FROM screen_theme WHERE session_id = ?").get(sessionId);
  }
  const clamp = (v, min, max, fb) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
  };
  return {
    ...theme,
    font_scale: clamp(theme.font_scale, 0.8, 1.6, 1.15),
    media_scale: clamp(theme.media_scale, 0.75, 1.5, 1.15),
    effects: safeJsonParse(theme.effects_json, ["particles", "parallax_zoom", "shimmer"]),
  };
}

export function getParticipants(sessionId) {
  return db.prepare(`
    SELECT p.id, p.session_id, p.registrant_id, p.group_id, p.seq_no, p.employee_no,
           p.nickname, p.avatar, p.photo_now_path, p.photo_old_path, p.status,
           p.total_score, p.spotlight_pick_count, p.is_virtual, p.joined_at, p.last_seen_at,
           g.name AS group_name, g.color AS group_color
    FROM participant p
    LEFT JOIN party_group g ON g.id = p.group_id
    WHERE p.session_id = ?
    ORDER BY COALESCE(p.seq_no, 999999) ASC, p.joined_at ASC
  `).all(sessionId);
}

export function computeLeaderboard(sessionId) {
  const activeParticipants = getParticipants(sessionId)
    .filter((p) => p.status === "active")
    .sort((a, b) => b.total_score - a.total_score || (a.seq_no ?? 999999) - (b.seq_no ?? 999999));
  const groups = db.prepare("SELECT * FROM party_group WHERE session_id = ?").all(sessionId);
  const grouped = groups
    .map((g) => {
      const members = activeParticipants.filter((p) => p.group_id === g.id);
      let score = 0;
      if (members.length > 0) {
        if (g.aggregate_method === "average") {
          score = Math.round((members.reduce((s, m) => s + m.total_score, 0) / members.length) * 10) / 10;
        } else if (g.aggregate_method === "max") {
          score = Math.max(...members.map((m) => m.total_score));
        } else {
          score = members.reduce((s, m) => s + m.total_score, 0);
        }
      }
      return {
        id: g.id,
        name: g.name,
        color: g.color,
        aggregate_method: g.aggregate_method,
        score,
        member_count: members.length,
        members: members.map((m) => ({
          id: m.id,
          seq_no: m.seq_no,
          employee_no: m.employee_no,
          nickname: m.nickname,
          avatar: m.avatar,
          photo_now_path: m.photo_now_path,
          total_score: m.total_score,
        })),
      };
    })
    .sort((a, b) => b.score - a.score);

  return {
    individual: activeParticipants.map((p, idx) => ({
      rank: idx + 1,
      id: p.id,
      seq_no: p.seq_no,
      employee_no: p.employee_no,
      nickname: p.nickname,
      avatar: p.avatar,
      photo_now_path: p.photo_now_path,
      total_score: p.total_score,
      group_id: p.group_id,
      group_name: p.group_name,
      group_color: p.group_color,
    })),
    grouped,
  };
}

export function getPhotoCarouselSlides(sessionId) {
  // Prefer registrants with photos (or participants with photos)
  const regs = db.prepare(`
    SELECT id, name, note, photo_old_path, photo_now_path
    FROM registrant
    WHERE admin_approval_status != 'rejected'
      AND (photo_old_path != '' OR photo_now_path != '')
    ORDER BY created_at ASC
  `).all();

  if (regs.length > 0) {
    return regs.map((r) => ({
      id: r.id,
      title: r.name,
      note: r.note || "时光不老，我们不散",
      photo_old_path: r.photo_old_path,
      photo_now_path: r.photo_now_path,
      name: r.name,
    }));
  }

  // Fallback to participants in session so slideshow always looks alive
  const parts = getParticipants(sessionId).slice(0, 12);
  if (parts.length > 0) {
    return parts.map((p) => ({
      id: p.id,
      title: `${p.nickname} · 现场留念`,
      note: p.group_name ? `${p.group_name} 成员` : "愿每一次重逢都像当年一样热烈",
      photo_old_path: p.photo_old_path || "",
      photo_now_path: p.photo_now_path || "",
      avatar: p.avatar,
      name: p.nickname,
    }));
  }

  return [
    { id: "demo-1", title: "2011 军训操场 vs 2026 现场", note: "那年夏天我们在南门拍下第一张合影", avatar: "📸" },
    { id: "demo-2", title: "2012 图书馆窗边 vs 2026 现场", note: "期末周通宵自习室的咖啡味还记得吗", avatar: "📚" },
    { id: "demo-3", title: "2015 毕业礼堂大合照", note: "愿每一次重逢都像当年一样热烈", avatar: "🎓" },
  ];
}

export function getPhotoDuelPairs(stage) {
  const parsed = safeJsonParse(stage.pairing_config_json, []);
  if (parsed.length > 0 && parsed[0]?.pairId) {
    return parsed;
  }

  const regs = db.prepare(`
    SELECT id, name, photo_old_path, photo_now_path
    FROM registrant
    WHERE admin_approval_status != 'rejected'
    ORDER BY created_at ASC
    LIMIT 16
  `).all();

  if (stage.pairing_mode === "custom" && parsed.length > 0) {
    return parsed.map((pair, idx) => {
      const [aId, bId] = Array.isArray(pair) ? pair : [pair.a, pair.b];
      const regA = regs.find((r) => r.id === aId);
      const regB = regs.find((r) => r.id === bId);
      return {
        pairId: `pair-${idx + 1}`,
        leftLabel: regA?.name || `照片 A${idx + 1}`,
        leftPhoto: regA?.photo_old_path || regA?.photo_now_path || "",
        leftEmoji: "📸",
        rightLabel: regB?.name || `照片 B${idx + 1}`,
        rightPhoto: regB?.photo_now_path || regB?.photo_old_path || "",
        rightEmoji: "✨",
      };
    });
  }

  if (regs.length >= 2) {
    return regs.slice(0, 12).map((r, idx) => ({
      pairId: `pair-${r.id}`,
      leftLabel: `照片 #${idx + 1}`,
      leftPhoto: r.photo_old_path || "",
      leftEmoji: ["👶🏻", "👧🏻", "👦🏻", "🎓", "🎒", "📷"][idx % 6],
      rightLabel: r.name,
      rightPhoto: r.photo_now_path || "",
      rightEmoji: ["👩🏻‍💻", "🧑🏻‍🚀", "👩🏻‍🎨", "🧑🏻‍🍳", "👨🏻‍🎤", "👩🏻‍🔬"][idx % 6],
    }));
  }

  // Fallback built-in pairs using participants or defaults
  const parts = getParticipants(stage.session_id).slice(0, 8);
  const src = parts.length >= 4
    ? parts.map((p, idx) => ({
        pairId: `pair-${idx + 1}`,
        leftLabel: `照片 #${idx + 1}`,
        leftPhoto: p.photo_old_path || "",
        leftEmoji: ["👶🏻", "👧🏻", "👦🏻", "🎓", "🎒", "📷", "🚲", "🎵"][idx % 8],
        rightLabel: p.nickname,
        rightPhoto: p.photo_now_path || "",
        rightEmoji: p.avatar || "😊",
      }))
    : [
        { pairId: "pair-1", leftLabel: "照片 #1", leftPhoto: "", leftEmoji: "👶🏻", rightLabel: "张明", rightPhoto: "", rightEmoji: "🧑🏻‍🚀" },
        { pairId: "pair-2", leftLabel: "照片 #2", leftPhoto: "", leftEmoji: "👧🏻", rightLabel: "林晓", rightPhoto: "", rightEmoji: "👩🏻‍💻" },
        { pairId: "pair-3", leftLabel: "照片 #3", leftPhoto: "", leftEmoji: "👦🏻", rightLabel: "王磊", rightPhoto: "", rightEmoji: "🧑🏻‍🍳" },
        { pairId: "pair-4", leftLabel: "照片 #4", leftPhoto: "", leftEmoji: "🎓", rightLabel: "陈思", rightPhoto: "", rightEmoji: "👩🏻‍🎨" },
        { pairId: "pair-5", leftLabel: "照片 #5", leftPhoto: "", leftEmoji: "🎒", rightLabel: "周航", rightPhoto: "", rightEmoji: "👨🏻‍🎤" },
        { pairId: "pair-6", leftLabel: "照片 #6", leftPhoto: "", leftEmoji: "📷", rightLabel: "赵敏", rightPhoto: "", rightEmoji: "👩🏻‍🔬" },
      ];
  return src;
}

export function getClassicMatchPairs(stage) {
  const targetCount = matchPreset(stage.group_count).pairs;

  // Gather candidates from participants in this session + approved registrants with photos.
  // Priority: 1) Real uploaded photos (/uploads/) before demo photos; 2) People with BOTH old & now photos.
  const rows = db.prepare(`
    SELECT id, name, photo_old_path, photo_now_path
    FROM registrant
    WHERE admin_approval_status = 'approved'
      AND (photo_old_path != '' OR photo_now_path != '')
    ORDER BY
      CASE WHEN photo_old_path LIKE '/uploads/%' OR photo_now_path LIKE '/uploads/%' THEN 0 ELSE 1 END ASC,
      CASE WHEN photo_old_path != '' AND photo_now_path != '' THEN 0 ELSE 1 END ASC,
      created_at DESC
    LIMIT ?
  `).all(targetCount);

  const pairs = [];
  for (const r of rows) {
    const hasOld = !!r.photo_old_path;
    const hasNow = !!r.photo_now_path;
    if (hasOld && hasNow) {
      pairs.push({
        pairKey: `reg-${r.id}`,
        name: r.name,
        isPhoto: true,
        cardA: { kind: "old", badge: "照片2", photo: r.photo_old_path, filter: "" },
        cardB: { kind: "now", badge: "照片1", photo: r.photo_now_path, filter: "" },
      });
    } else {
      // Single uploaded photo: pair a sepia version with the original color version
      const p = r.photo_old_path || r.photo_now_path;
      pairs.push({
        pairKey: `reg-${r.id}`,
        name: r.name,
        isPhoto: true,
        cardA: { kind: "old", badge: "照片", photo: p, filter: "sepia(0.85) contrast(1.06)" },
        cardB: { kind: "now", badge: "照片", photo: p, filter: "" },
      });
    }
  }

  // Fallback emoji pairs only if uploaded photos are fewer than targetCount
  // 不足的组数用互不相同的图标补齐（最多 32 组）
  const FALLBACK_ICONS = [
    "🎸", "📸", "🎓", "🚲", "☕", "🏀", "🎤", "🎂", "🚀", "🎨",
    "📚", "🎮", "🍕", "🏆", "🌟", "🎉", "🎧", "🧩", "🌈", "🔥",
    "💎", "🍀", "🎵", "⚡", "🐶", "🐱", "🐼", "🦊", "🐸", "🐵",
    "🐧", "🦉", "🐢", "🐬", "🦋", "🌵", "🌻", "🍎", "🍌", "🍇",
    "🍉", "🍓", "🥕", "🌽", "🍔", "🍦", "🍩", "⚽", "🎲", "🎯",
    "🚗", "✈️", "⛵", "🏠", "⏰", "🔑", "🎁", "🎈", "☂️", "👑",
  ];
  let fbIdx = 0;
  while (pairs.length < targetCount) {
    const icon = FALLBACK_ICONS[fbIdx];
    pairs.push({
      pairKey: `icon-${fbIdx}`,
      name: icon,
      isPhoto: false,
      cardA: { kind: "icon", badge: "", photo: "", emoji: icon, filter: "" },
      cardB: { kind: "icon", badge: "", photo: "", emoji: icon, filter: "" },
    });
    fbIdx++;
  }

  return pairs;
}

export function getStageProgress(stage) {
  if (!stage) return null;
  const totalParticipants = db.prepare("SELECT COUNT(*) AS n FROM participant WHERE session_id = ?").get(stage.session_id).n;

  if (stage.type === "question") {
    if (stage.question_type === "subjective" && stage.scoring_mode === "audience_vote") {
      const votes = db.prepare(`
        SELECT v.participant_id, v.score, p.nickname, p.avatar, p.photo_now_path
        FROM subjective_vote v JOIN participant p ON p.id = v.participant_id
        WHERE v.stage_id = ?
        ORDER BY v.voted_at ASC
      `).all(stage.id);
      return {
        totalParticipants,
        completedCount: votes.length,
        completedParticipantIds: votes.map((v) => v.participant_id),
        recentCompleted: votes.slice(-10),
      };
    }
    if (stage.question_type === "subjective" && stage.scoring_mode === "host_award") {
      const awards = db.prepare(`
        SELECT h.id, h.participant_id, h.points, h.awarded_at, p.nickname, p.avatar, p.photo_now_path
        FROM host_award_log h JOIN participant p ON p.id = h.participant_id
        WHERE h.stage_id = ?
        ORDER BY h.awarded_at DESC
      `).all(stage.id);
      return {
        totalParticipants,
        completedCount: awards.length,
        completedParticipantIds: [...new Set(awards.map((a) => a.participant_id))],
        awards,
      };
    }
    const answers = db.prepare(`
      SELECT a.participant_id, a.answer_value, a.is_correct, a.score_awarded, a.latency_ms, p.nickname, p.avatar, p.photo_now_path
      FROM answer a JOIN participant p ON p.id = a.participant_id
      WHERE a.stage_id = ?
      ORDER BY a.answered_at ASC
    `).all(stage.id);
    const baseProgress = {
      totalParticipants,
      completedCount: answers.length,
      completedParticipantIds: answers.map((a) => a.participant_id),
      recentCompleted: answers.slice(-12).map(({ answer_value: _av, ...rest }) => rest),
    };
    // Only expose per-option vote breakdown AFTER settlement (never leak while open/closed)
    if (stage.question_type === "majority_choice" && stage.status === "settled") {
      const options = safeJsonParse(stage.options_json, []);
      const optionCounts = {};
      for (const opt of options) {
        if (opt?.id) optionCounts[opt.id] = 0;
      }
      for (const a of answers) {
        const val = String(a.answer_value || "").trim();
        if (val) optionCounts[val] = (optionCounts[val] || 0) + 1;
      }
      const winningOptions = safeJsonParse(stage.correct_answer, []);
      baseProgress.optionCounts = optionCounts;
      baseProgress.winningOptions = Array.isArray(winningOptions) ? winningOptions : [];
    }
    // Only expose mutual matched pairs AFTER settlement (strictly hide all one-way picks)
    if (stage.question_type === "mutual_pick" && stage.status === "settled") {
      const matchedPairs = safeJsonParse(stage.correct_answer, []);
      baseProgress.matchedPairs = Array.isArray(matchedPairs) ? matchedPairs : [];
    }
    return baseProgress;
  }

  if (stage.type === "game" && stage.game_subtype === "match_classic") {
    const results = db.prepare(`
      SELECT r.participant_id, r.elapsed_ms, r.correct_count, r.rank, r.score_awarded,
             p.nickname, p.avatar, p.photo_now_path
      FROM game_result r JOIN participant p ON p.id = r.participant_id
      WHERE r.stage_id = ?
      ORDER BY r.correct_count DESC, r.elapsed_ms ASC
    `).all(stage.id);
    return {
      totalParticipants,
      completedCount: results.length,
      completedParticipantIds: results.map((r) => r.participant_id),
      recentCompleted: results.slice(0, 12),
      classicPairs: getClassicMatchPairs(stage),
    };
  }

  if (stage.type === "game" && stage.game_subtype === "match_photo_duel") {
    const pairs = getPhotoDuelPairs(stage);
    const claims = db.prepare(`
      SELECT c.pair_id, c.participant_id, c.claimed_at, p.nickname, p.avatar, p.photo_now_path
      FROM game_claim c JOIN participant p ON p.id = c.participant_id
      WHERE c.stage_id = ?
      ORDER BY c.claimed_at ASC
    `).all(stage.id);
    const scoreMap = {};
    for (const c of claims) {
      if (!scoreMap[c.participant_id]) {
        scoreMap[c.participant_id] = {
          participant_id: c.participant_id,
          nickname: c.nickname,
          avatar: c.avatar,
          photo_now_path: c.photo_now_path,
          count: 0,
          lastClaimedAt: c.claimed_at,
        };
      }
      scoreMap[c.participant_id].count++;
      scoreMap[c.participant_id].lastClaimedAt = c.claimed_at;
    }
    const standings = Object.values(scoreMap).sort((a, b) => b.count - a.count || a.lastClaimedAt.localeCompare(b.lastClaimedAt));
    return {
      totalParticipants,
      totalPairs: pairs.length,
      solvedCount: claims.length,
      pairs,
      claims,
      standings,
    };
  }

  return { totalParticipants, completedCount: 0, completedParticipantIds: [] };
}

/** 本轮奖品按开出顺序排队：第 n 个开出的人拿第 n 个（不够时沿用最后一个） */
export function prizeQueue(prizes) {
  return prizes.flatMap((p) => Array.from({ length: Math.max(1, Number(p.quantity) || 1) }, () => p));
}
export const prizeForRank = (queue, rank) => queue[Math.min(rank, queue.length - 1)] || null;

/** 下一次开奖的种子提前生成并保密，只公开它的指纹 */
export function ensureNextSeed(roundRow) {
  if (roundRow.next_seed) return roundRow.next_seed;
  const seed = crypto.randomBytes(32).toString("hex");
  db.prepare("UPDATE lottery_round SET next_seed = ? WHERE id = ?").run(seed, roundRow.id);
  return seed;
}

export function hydrateLotteryRound(roundRow) {
  if (!roundRow) return null;
  const prizeIds = safeJsonParse(roundRow.prize_ids_json, []);
  const prizes = prizeIds.length > 0
    ? db.prepare(`SELECT * FROM prize WHERE id IN (${prizeIds.map(() => "?").join(",")})`).all(...prizeIds)
        .sort((x, y) => prizeIds.indexOf(x.id) - prizeIds.indexOf(y.id)) // 按管理端选择的顺序
    : [];
  const entries = db.prepare(`
    SELECT e.*, p.seq_no, p.employee_no, p.nickname, p.avatar, p.photo_now_path, p.total_score, p.status AS participant_status
    FROM lottery_entry e JOIN participant p ON p.id = e.participant_id
    WHERE e.lottery_round_id = ?
    ORDER BY e.tickets DESC, e.created_at ASC
  `).all(roundRow.id);
  const draws = db.prepare(`
    SELECT * FROM lottery_draw WHERE lottery_round_id = ? AND revealed = 1 ORDER BY draw_index ASC
  `).all(roundRow.id);

  const winnerIds = [];
  for (const d of draws) {
    winnerIds.push(...safeJsonParse(d.winner_participant_ids_json, []));
  }
  const winnerSet = new Set(winnerIds);
  const queue = prizeQueue(prizes);
  const winners = winnerIds.map((pid, rank) => {
    const p = db.prepare("SELECT id, seq_no, employee_no, nickname, avatar, photo_now_path FROM participant WHERE id = ?").get(pid);
    return { ...(p || { id: pid, nickname: "参与者", avatar: "🎉", photo_now_path: "" }), prize: prizeForRank(queue, rank)?.name || "" };
  });
  const candidatePool = entries.filter((e) => !winnerSet.has(e.participant_id) && e.participant_status === "active");
  const remainingQuota = Math.max(0, roundRow.target_winner_count - winners.length);

  const { next_seed: _secret, ...publicRow } = roundRow;
  return {
    ...publicRow,
    next_hash: sha256Hex(ensureNextSeed(roundRow)),
    stake_unit_points: Number(roundRow.stake_unit_points ?? 0),
    min_stake_points: Number(roundRow.min_stake_points ?? 0),
    max_tickets_per_person: Number(roundRow.max_tickets_per_person ?? 0),
    max_total_tickets: Number(roundRow.max_total_tickets ?? 0),
    is_free: Number(roundRow.stake_unit_points ?? 0) === 0,
    can_withdraw: roundRow.status === "open" && draws.length === 0,
    prize_ids: prizeIds,
    prizes,
    entries,
    draws: draws.map(({ pool_json: _pool, ...d }) => ({
      ...d,
      winner_participant_ids: safeJsonParse(d.winner_participant_ids_json, []),
    })),
    winners,
    candidate_pool: candidatePool,
    remaining_quota: remainingQuota,
    total_tickets: candidatePool.reduce((s, c) => s + c.tickets, 0),
  };
}

export function getFullSessionState(sessionId, { includeSecret = false } = {}) {
  const session = db.prepare("SELECT * FROM session WHERE id = ?").get(sessionId);
  if (!session) return null;

  const theme = getTheme(sessionId);
  const stages = db.prepare("SELECT * FROM stage WHERE session_id = ? ORDER BY order_index ASC").all(sessionId);
  const currentStageRow = session.current_stage_id ? stages.find((s) => s.id === session.current_stage_id) : null;
  const groups = db.prepare("SELECT * FROM party_group WHERE session_id = ?").all(sessionId);
  const participants = getParticipants(sessionId);
  const leaderboard = computeLeaderboard(sessionId);
  const prizes = db.prepare("SELECT * FROM prize WHERE session_id = ? ORDER BY created_at ASC").all(sessionId);
  const lotteryRounds = db.prepare("SELECT * FROM lottery_round WHERE session_id = ? ORDER BY created_at ASC").all(sessionId).map(hydrateLotteryRound);
  const currentLotteryRound = session.current_lottery_round_id
    ? lotteryRounds.find((r) => r.id === session.current_lottery_round_id) || null
    : (currentStageRow?.type === "lottery" && currentStageRow.lottery_round_id
        ? lotteryRounds.find((r) => r.id === currentStageRow.lottery_round_id) || null
        : null);
  const danmakuPresets = db.prepare("SELECT * FROM danmaku_preset WHERE session_id = ? ORDER BY sort_order ASC").all(sessionId);

  return {
    session: {
      ...session,
      allow_join: !!session.allow_join,
      allow_guest_join: !!session.allow_guest_join,
      require_registration_approval: !!session.require_registration_approval,
      event_logo: resolveEventLogo(session),
    },
    theme,
    stages: stages.map((s) => formatStage(s, { includeSecret })),
    currentStage: currentStageRow ? formatStage(currentStageRow, { includeSecret }) : null,
    stageProgress: currentStageRow ? getStageProgress(currentStageRow) : null,
    slides: getPhotoCarouselSlides(sessionId),
    groups,
    participants,
    leaderboard,
    prizes,
    lotteryRounds,
    currentLotteryRound,
    danmakuPresets,
  };
}

export function checkAnswerCorrect(stage, answerValue) {
  const submitted = String(answerValue ?? "").trim();
  if (!submitted) return false;
  if (stage.question_type === "choice") {
    return submitted === String(stage.correct_answer ?? "").trim();
  }
  if (stage.question_type === "majority_choice") {
    if (stage.status !== "settled") return false;
    const winners = safeJsonParse(stage.correct_answer, []);
    return Array.isArray(winners) && winners.includes(submitted);
  }
  if (stage.question_type === "mutual_pick") {
    return false;
  }
  if (stage.question_type === "fill_in_blank") {
    const accepted = safeJsonParse(stage.correct_answer, null);
    const list = Array.isArray(accepted)
      ? accepted
      : String(stage.correct_answer || "").split(/[,，|\/]/).map((s) => s.trim()).filter(Boolean);
    const norm = submitted.toLowerCase();
    return list.some((a) => String(a).trim().toLowerCase() === norm);
  }
  return false;
}

// Record a transparent score delta in participant.total_score + score_ledger
export function recordScoreChange({
  sessionId,
  participantId,
  stageId = null,
  roundNo = 1,
  sourceType = "stage",
  delta,
  reason,
}) {
  const cleanDelta = Math.round(Number(delta) || 0);
  if (cleanDelta === 0) return null;
  db.prepare("UPDATE participant SET total_score = MAX(0, total_score + ?) WHERE id = ?").run(cleanDelta, participantId);
  const row = db.prepare("SELECT total_score FROM participant WHERE id = ?").get(participantId);
  const balanceAfter = row ? row.total_score : 0;
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO score_ledger (id, session_id, participant_id, stage_id, round_no, source_type, delta, balance_after, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, sessionId, participantId, stageId, Math.max(1, Number(roundNo) || 1), sourceType, cleanDelta, balanceAfter, String(reason || "积分变动").slice(0, 140));
  return { id, delta: cleanDelta, balance_after: balanceAfter };
}

export function getParticipantScoreLedger(sessionId, participantId, { limit = 100 } = {}) {
  return db.prepare(`
    SELECT id, session_id, participant_id, stage_id, round_no, source_type, delta, balance_after, reason, created_at
    FROM score_ledger
    WHERE session_id = ? AND participant_id = ?
    ORDER BY rowid DESC
    LIMIT ?
  `).all(sessionId, participantId, Math.max(1, Math.min(500, Number(limit) || 100)));
}

// Reconcile per-stage awarded points into participant.total_score using delta tracking.
// Because `settled` is NOT a final lock (ARCHITECTURE.md §8.3), this makes repeated
// settlement (e.g. after late manual resyncs) completely exact without double-counting.
function applyStageScoreDelta(stage, desiredPointsByParticipant, reasonByParticipant = {}, defaultReason = "") {
  const prevApplied = safeJsonParse(stage.score_applied_json, {});
  const allPids = new Set([...Object.keys(prevApplied), ...Object.keys(desiredPointsByParticipant)]);
  const roundNo = Math.max(1, Number(stage.round_no || 1));
  const roundSuffix = roundNo > 1 ? `（第 ${roundNo} 局）` : "";

  for (const pid of allPids) {
    const prev = Number(prevApplied[pid] || 0);
    const next = Number(desiredPointsByParticipant[pid] || 0);
    const delta = next - prev;
    if (delta !== 0) {
      const baseReason = delta > 0
        ? (reasonByParticipant[pid] || defaultReason || `《${stage.title}》得分`)
        : `《${stage.title}》结算重算调整`;
      recordScoreChange({
        sessionId: stage.session_id,
        participantId: pid,
        stageId: stage.id,
        roundNo,
        sourceType: "stage",
        delta,
        reason: `${baseReason}${roundSuffix}`,
      });
    }
  }
  db.prepare("UPDATE stage SET score_applied_json = ? WHERE id = ?").run(
    JSON.stringify(desiredPointsByParticipant),
    stage.id
  );
}

// Replay a repeatable stage: preserves all previously awarded points in total_score & score_ledger,
// increments round_no, clears per-round answers/results, and opens the fresh round immediately.
export function replayRepeatableStage(stageId, { force = false } = {}) {
  const tx = db.transaction(() => {
    const stage = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
    if (!stage) throw new Error("stage_not_found");
    if (!stage.repeatable && !force) throw new Error("stage_not_repeatable");
    if (stage.finalized) throw new Error("stage_finalized");

    const now = new Date().toISOString();
    const nextRound = Math.max(1, Number(stage.round_no || 1)) + 1;

    db.prepare("DELETE FROM answer WHERE stage_id = ?").run(stageId);
    db.prepare("DELETE FROM subjective_vote WHERE stage_id = ?").run(stageId);
    db.prepare("DELETE FROM game_result WHERE stage_id = ?").run(stageId);
    db.prepare("DELETE FROM game_claim WHERE stage_id = ?").run(stageId);
    db.prepare("DELETE FROM game_claim_attempt WHERE stage_id = ?").run(stageId);

    db.prepare(`
      UPDATE stage
      SET status = 'open',
          round_no = ?,
          opened_at = ?,
          closed_at = NULL,
          settled_at = NULL,
          score_applied_json = '{}',
          correct_answer = CASE WHEN question_type IN ('majority_choice', 'mutual_pick') THEN '' ELSE correct_answer END
      WHERE id = ?
    `).run(nextRound, now, stageId);

    db.prepare("UPDATE session SET current_stage_id = ?, current_lottery_round_id = NULL, screen_view_override = '' WHERE id = ?").run(
      stageId,
      stage.session_id
    );

    return db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
  });
  return tx();
}

// Check which other lottery rounds in this session a participant has already won (non-blocking info)
export function getParticipantOtherWonRounds(sessionId, participantId, excludeRoundId = "") {
  const rounds = db.prepare("SELECT id, title FROM lottery_round WHERE session_id = ?").all(sessionId);
  const won = [];
  for (const r of rounds) {
    if (r.id === excludeRoundId) continue;
    const draws = db.prepare("SELECT winner_participant_ids_json FROM lottery_draw WHERE lottery_round_id = ?").all(r.id);
    for (const d of draws) {
      if (safeJsonParse(d.winner_participant_ids_json, []).includes(participantId)) {
        won.push({ id: r.id, title: r.title });
        break;
      }
    }
  }
  return won;
}

// Transactional lottery stake: supports 0-point free rounds, max_tickets_per_person cap, and ledger logging
export function stakeLotteryInDb({ sessionId, lotteryRoundId, participantId, stakedPoints = 0 }) {
  const tx = db.transaction(() => {
    const round = db.prepare("SELECT * FROM lottery_round WHERE id = ? AND session_id = ?").get(lotteryRoundId, sessionId);
    if (!round) throw new Error("round_not_found");
    if (round.status === "settled") throw new Error("round_already_settled");

    const participant = db.prepare("SELECT * FROM participant WHERE session_id = ? AND id = ?").get(sessionId, participantId);
    if (!participant) throw new Error("participant_not_found");
    if (participant.status !== "active") throw new Error("您的参会状态当前为无效或已停用，无法参与抽奖");

    // Same-round no repeat win
    const draws = db.prepare("SELECT winner_participant_ids_json FROM lottery_draw WHERE lottery_round_id = ?").all(round.id);
    for (const d of draws) {
      if (safeJsonParse(d.winner_participant_ids_json, []).includes(participant.id)) {
        throw new Error("本轮已中奖，不可重复参与");
      }
    }

    const existing = db.prepare("SELECT * FROM lottery_entry WHERE lottery_round_id = ? AND participant_id = ?").get(round.id, participant.id);
    const existingTickets = Number(existing?.tickets || 0);
    const stakeUnit = Math.max(0, Number(round.stake_unit_points ?? 0));
    const maxTickets = Math.max(0, Number(round.max_tickets_per_person ?? 0));
    const maxTotalTickets = Math.max(0, Number(round.max_total_tickets ?? 0));
    const currentTotalTickets = maxTotalTickets > 0
      ? Number(db.prepare("SELECT COALESCE(SUM(tickets), 0) AS total FROM lottery_entry WHERE lottery_round_id = ?").get(round.id)?.total || 0)
      : 0;
    const assertTotalCap = (adding) => {
      if (maxTotalTickets <= 0 || currentTotalTickets + adding <= maxTotalTickets) return;
      const remainTotal = Math.max(0, maxTotalTickets - currentTotalTickets);
      throw new Error(remainTotal > 0
        ? `本轮总份数上限为 ${maxTotalTickets} 份，当前仅剩 ${remainTotal} 份`
        : `本轮总份数已达上限（${maxTotalTickets} 份）`);
    };

    let pts = 0;
    let addTickets = 0;

    if (stakeUnit === 0) {
      // Free lottery round: 0 points required, strictly 1 ticket per person
      if (existingTickets >= 1) {
        throw new Error("本轮免费抽奖每人限领 1 份资格");
      }
      pts = 0;
      addTickets = 1;
      assertTotalCap(addTickets);
    } else {
      if (participant.total_score <= 0) throw new Error("可用积分不足");
      pts = Math.round(Number(stakedPoints) || 0);
      const minStake = Math.max(stakeUnit, Number(round.min_stake_points || stakeUnit));
      if (pts < minStake) {
        throw new Error(`最低押注 ${minStake} 分`);
      }
      if (pts % stakeUnit !== 0) {
        throw new Error(`押注分数须为 ${stakeUnit} 的整数倍`);
      }
      if (pts > participant.total_score) {
        throw new Error("可用积分不足");
      }
      addTickets = Math.floor(pts / stakeUnit);
      if (maxTickets > 0 && existingTickets + addTickets > maxTickets) {
        const remain = Math.max(0, maxTickets - existingTickets);
        throw new Error(remain > 0
          ? `本轮每人最多押 ${maxTickets} 份，您已押 ${existingTickets} 份，最多还可再押 ${remain} 份`
          : `本轮每人最多押 ${maxTickets} 份，您已达到上限`);
      }
      assertTotalCap(addTickets);
      recordScoreChange({
        sessionId,
        participantId: participant.id,
        sourceType: "lottery_stake",
        delta: -pts,
        reason: `抽奖押注《${round.title}》（${addTickets} 份）`,
      });
    }

    if (existing) {
      db.prepare("UPDATE lottery_entry SET staked_points = staked_points + ?, tickets = tickets + ? WHERE id = ?").run(
        pts, addTickets, existing.id
      );
    } else {
      db.prepare("INSERT INTO lottery_entry (id, lottery_round_id, participant_id, staked_points, tickets) VALUES (?, ?, ?, ?, ?)").run(
        crypto.randomUUID(), round.id, participant.id, pts, addTickets
      );
    }

    const updatedParticipant = db.prepare("SELECT * FROM participant WHERE id = ?").get(participant.id);
    const hydratedRound = hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(round.id));
    const otherWonRounds = getParticipantOtherWonRounds(sessionId, participant.id, round.id);
    return {
      participant: updatedParticipant,
      round: hydratedRound,
      addedTickets: addTickets,
      deductedPoints: pts,
      otherWonRounds,
    };
  });
  return tx();
}

// Withdraw stake before a lottery round starts drawing (refunds points & records ledger)
export function withdrawLotteryStakeInDb({ sessionId, lotteryRoundId, participantId }) {
  const tx = db.transaction(() => {
    const round = db.prepare("SELECT * FROM lottery_round WHERE id = ? AND session_id = ?").get(lotteryRoundId, sessionId);
    if (!round) throw new Error("round_not_found");
    if (round.status !== "open") throw new Error("本轮已开抽或结束，无法撤回押注");

    const drawCount = db.prepare("SELECT COUNT(*) AS n FROM lottery_draw WHERE lottery_round_id = ?").get(round.id).n;
    if (drawCount > 0) throw new Error("本轮已经开抽，无法撤回押注");

    const existing = db.prepare("SELECT * FROM lottery_entry WHERE lottery_round_id = ? AND participant_id = ?").get(round.id, participantId);
    if (!existing) throw new Error("您在本轮尚未押注");

    db.prepare("DELETE FROM lottery_entry WHERE id = ?").run(existing.id);

    const refundPts = Math.max(0, Number(existing.staked_points || 0));
    if (refundPts > 0) {
      recordScoreChange({
        sessionId,
        participantId,
        sourceType: "lottery_withdraw",
        delta: refundPts,
        reason: `撤回抽奖押注《${round.title}》（退回 ${existing.tickets} 份）`,
      });
    }

    const updatedParticipant = db.prepare("SELECT * FROM participant WHERE id = ?").get(participantId);
    const hydratedRound = hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(round.id));
    return {
      participant: updatedParticipant,
      round: hydratedRound,
      refundedPoints: refundPts,
      withdrawnTickets: existing.tickets,
    };
  });
  return tx();
}

export function settleStageInDb(stageId) {
  const tx = db.transaction(() => {
    const stage = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
    if (!stage) throw new Error("stage_not_found");

    const now = new Date().toISOString();
    const desiredPoints = {};
    let settlementSummary = { stageId, type: stage.type };

    if (stage.type === "question") {
      if (stage.question_type === "choice" || stage.question_type === "fill_in_blank") {
        const answers = db.prepare(`
          SELECT a.*, p.nickname, p.avatar, p.photo_now_path
          FROM answer a JOIN participant p ON p.id = a.participant_id
          WHERE a.stage_id = ?
          ORDER BY a.latency_ms ASC, a.answered_at ASC
        `).all(stageId);

        const updateAns = db.prepare("UPDATE answer SET is_correct = ?, score_awarded = ? WHERE id = ?");
        const topCorrect = [];
        let correctCount = 0;

        for (const a of answers) {
          const ok = checkAnswerCorrect(stage, a.answer_value);
          const pts = ok ? Number(stage.points || 10) : 0;
          updateAns.run(ok ? 1 : 0, pts, a.id);
          desiredPoints[a.participant_id] = pts;
          if (ok) {
            correctCount++;
            topCorrect.push({
              participant_id: a.participant_id,
              nickname: a.nickname,
              avatar: a.avatar,
              photo_now_path: a.photo_now_path,
              score_awarded: pts,
              latency_ms: a.latency_ms,
            });
          }
        }
        const typeName = stage.question_type === "fill_in_blank" ? "填空题" : "选择题";
        applyStageScoreDelta(stage, desiredPoints, {}, `${typeName}《${stage.title}》答对`);
        settlementSummary = {
          stageId,
          type: "question",
          question_type: stage.question_type,
          correct_answer: stage.correct_answer,
          options: safeJsonParse(stage.options_json, []),
          correctCount,
          answeredCount: answers.length,
          topAwarded: topCorrect.slice(0, 10),
        };
      } else if (stage.question_type === "majority_choice") {
        const answers = db.prepare(`
          SELECT a.*, p.nickname, p.avatar, p.photo_now_path
          FROM answer a JOIN participant p ON p.id = a.participant_id
          WHERE a.stage_id = ?
          ORDER BY a.latency_ms ASC, a.answered_at ASC
        `).all(stageId);

        const options = safeJsonParse(stage.options_json, []);
        const optionCounts = {};
        for (const opt of options) {
          if (opt?.id) optionCounts[opt.id] = 0;
        }
        for (const a of answers) {
          const val = String(a.answer_value || "").trim();
          if (val) optionCounts[val] = (optionCounts[val] || 0) + 1;
        }

        const counts = Object.values(optionCounts);
        const maxVotes = counts.length ? Math.max(...counts) : 0;
        const orderedIds = [
          ...options.map((o) => o.id).filter(Boolean),
          ...Object.keys(optionCounts).filter((k) => !options.some((o) => o.id === k)),
        ];
        const winningOptions = maxVotes > 0 ? orderedIds.filter((id) => optionCounts[id] === maxVotes) : [];
        const winningSet = new Set(winningOptions);
        const winningJson = JSON.stringify(winningOptions);

        db.prepare("UPDATE stage SET correct_answer = ? WHERE id = ?").run(winningJson, stageId);

        const updateAns = db.prepare("UPDATE answer SET is_correct = ?, score_awarded = ? WHERE id = ?");
        const topCorrect = [];
        let correctCount = 0;

        for (const a of answers) {
          const val = String(a.answer_value || "").trim();
          const ok = winningSet.has(val);
          const pts = ok ? Number(stage.points || 10) : 0;
          updateAns.run(ok ? 1 : 0, pts, a.id);
          desiredPoints[a.participant_id] = pts;
          if (ok) {
            correctCount++;
            topCorrect.push({
              participant_id: a.participant_id,
              nickname: a.nickname,
              avatar: a.avatar,
              photo_now_path: a.photo_now_path,
              score_awarded: pts,
              latency_ms: a.latency_ms,
            });
          }
        }
        applyStageScoreDelta(stage, desiredPoints, {}, `多数派题《${stage.title}》站队胜出`);
        settlementSummary = {
          stageId,
          type: "question",
          question_type: "majority_choice",
          correct_answer: winningJson,
          winningOptions,
          optionCounts,
          maxVotes,
          isTie: winningOptions.length > 1,
          options,
          correctCount,
          answeredCount: answers.length,
          topAwarded: topCorrect.slice(0, 10),
        };
      } else if (stage.question_type === "mutual_pick") {
        const answers = db.prepare(`
          SELECT a.*, p.nickname, p.avatar, p.photo_now_path, p.seq_no, p.employee_no
          FROM answer a JOIN participant p ON p.id = a.participant_id
          WHERE a.stage_id = ?
          ORDER BY a.answered_at ASC
        `).all(stageId);

        const byPid = new Map();
        const pickByPid = new Map();
        for (const a of answers) {
          const targetId = String(a.answer_value || "").trim();
          byPid.set(a.participant_id, a);
          if (targetId && targetId !== a.participant_id) {
            pickByPid.set(a.participant_id, targetId);
          }
        }

        const pts = Number(stage.points || 20);
        const seenPairKeys = new Set();
        const matchedPairs = [];
        const matchedSet = new Set();

        for (const [pidA, pidB] of pickByPid.entries()) {
          if (pidA === pidB) continue;
          if (pickByPid.get(pidB) !== pidA) continue;
          const pairKey = [pidA, pidB].sort().join("::");
          if (seenPairKeys.has(pairKey)) continue;
          seenPairKeys.add(pairKey);

          const rowA = byPid.get(pidA);
          const rowB = byPid.get(pidB);
          if (!rowA || !rowB) continue;
          matchedSet.add(pidA);
          matchedSet.add(pidB);
          matchedPairs.push({
            pairKey,
            points: pts,
            a: {
              id: rowA.participant_id,
              seq_no: rowA.seq_no,
              employee_no: rowA.employee_no,
              nickname: rowA.nickname,
              avatar: rowA.avatar,
              photo_now_path: rowA.photo_now_path,
            },
            b: {
              id: rowB.participant_id,
              seq_no: rowB.seq_no,
              employee_no: rowB.employee_no,
              nickname: rowB.nickname,
              avatar: rowB.avatar,
              photo_now_path: rowB.photo_now_path,
            },
          });
        }

        const pairsJson = JSON.stringify(matchedPairs);
        db.prepare("UPDATE stage SET correct_answer = ? WHERE id = ?").run(pairsJson, stageId);

        const updateAns = db.prepare("UPDATE answer SET is_correct = ?, score_awarded = ? WHERE id = ?");
        for (const a of answers) {
          const ok = matchedSet.has(a.participant_id);
          const awarded = ok ? pts : 0;
          updateAns.run(ok ? 1 : 0, awarded, a.id);
          desiredPoints[a.participant_id] = awarded;
        }
        const partnerReason = {};
        for (const pair of matchedPairs) {
          partnerReason[pair.a.id] = `心有灵犀《${stage.title}》与 ${pair.b.nickname} 双向奔赴`;
          partnerReason[pair.b.id] = `心有灵犀《${stage.title}》与 ${pair.a.nickname} 双向奔赴`;
        }
        applyStageScoreDelta(stage, desiredPoints, partnerReason, `心有灵犀《${stage.title}》双向奔赴`);

        settlementSummary = {
          stageId,
          type: "question",
          question_type: "mutual_pick",
          correct_answer: pairsJson,
          matchedPairs,
          matchedPairCount: matchedPairs.length,
          matchedParticipantCount: matchedSet.size,
          answeredCount: answers.length,
          points: pts,
        };
      } else if (stage.question_type === "subjective" && stage.scoring_mode === "audience_vote") {
        const votes = db.prepare("SELECT score FROM subjective_vote WHERE stage_id = ? ORDER BY score ASC").all(stageId);
        let avg = 0;
        if (votes.length > 0) {
          let vals = votes.map((v) => Number(v.score));
          if (stage.aggregate_method === "trimmed_mean" && vals.length >= 3) {
            vals = vals.slice(1, -1);
          }
          avg = Math.round((vals.reduce((s, x) => s + x, 0) / vals.length) * 100) / 100;
        }
        const awardedPoints = Math.round(avg * Number(stage.score_multiplier || 1));
        const targets = safeJsonParse(stage.target_participant_ids_json, []);
        for (const pid of targets) {
          desiredPoints[pid] = awardedPoints;
        }
        applyStageScoreDelta(stage, desiredPoints, {}, `观众投票《${stage.target_display_name || stage.title}》得分奖励`);
        const targetInfo = targets.map((pid) =>
          db.prepare("SELECT id, nickname, avatar, photo_now_path FROM participant WHERE id = ?").get(pid)
        ).filter(Boolean);

        settlementSummary = {
          stageId,
          type: "question",
          question_type: "subjective",
          scoring_mode: "audience_vote",
          voteCount: votes.length,
          averageScore: avg,
          scoreMultiplier: Number(stage.score_multiplier || 1),
          awardedPoints,
          targetDisplayName: stage.target_display_name,
          targets: targetInfo,
        };
      } else if (stage.question_type === "subjective" && stage.scoring_mode === "host_award") {
        // host_award already adds directly to participant.total_score on each award action
        const awards = db.prepare(`
          SELECT h.participant_id, SUM(h.points) AS total_pts, p.nickname, p.avatar, p.photo_now_path
          FROM host_award_log h JOIN participant p ON p.id = h.participant_id
          WHERE h.stage_id = ?
          GROUP BY h.participant_id
          ORDER BY total_pts DESC
        `).all(stageId);
        settlementSummary = {
          stageId,
          type: "question",
          question_type: "subjective",
          scoring_mode: "host_award",
          topAwarded: awards.slice(0, 10).map((a) => ({
            participant_id: a.participant_id,
            nickname: a.nickname,
            avatar: a.avatar,
            photo_now_path: a.photo_now_path,
            score_awarded: a.total_pts,
          })),
        };
      }
    } else if (stage.type === "game") {
      const rankRewards = safeJsonParse(stage.rank_rewards_json, DEFAULT_RANK_REWARDS);
      const rewardForRank = (rank) => {
        const hit = rankRewards.find((r) => Number(r.rank) === rank);
        return hit ? Number(hit.points) : 0;
      };

      if (stage.game_subtype === "match_classic") {
        // 得分只取决于自己消除的对数；列表顺序仅用于展示（高分在前，同分用时短者靠前）
        const results = db.prepare(`
          SELECT r.*, p.nickname, p.avatar, p.photo_now_path
          FROM game_result r JOIN participant p ON p.id = r.participant_id
          WHERE r.stage_id = ?
          ORDER BY r.elapsed_ms ASC, r.server_received_at ASC
        `).all(stageId);

        const totalPairs = matchPreset(stage.group_count).pairs;
        const scored = results
          .map((r) => ({
            ...r,
            pts: matchScore({
              correct: r.correct_count,
              totalPairs,
              pointsPerPair: stage.points,
              scoreCap: stage.score_cap,
            }),
          }))
          .sort((x, y) => y.pts - x.pts || x.elapsed_ms - y.elapsed_ms);

        const updateRes = db.prepare("UPDATE game_result SET rank = ?, score_awarded = ? WHERE id = ?");
        const ranked = scored.map((r, idx) => {
          const rank = idx + 1;
          updateRes.run(rank, r.pts, r.id);
          desiredPoints[r.participant_id] = r.pts;
          return {
            rank,
            participant_id: r.participant_id,
            nickname: r.nickname,
            avatar: r.avatar,
            photo_now_path: r.photo_now_path,
            correct_count: r.correct_count,
            elapsed_ms: r.elapsed_ms,
            score_awarded: r.pts,
          };
        });
        const rankReasons = {};
        for (const r of ranked) {
          if (r.score_awarded > 0) rankReasons[r.participant_id] = `限时配对《${stage.title}》消除 ${r.correct_count} 对`;
        }
        applyStageScoreDelta(stage, desiredPoints, rankReasons, `限时配对《${stage.title}》得分`);
        settlementSummary = {
          stageId,
          type: "game",
          game_subtype: "match_classic",
          totalSubmitted: ranked.length,
          rankings: ranked,
          top10: ranked.slice(0, 10),
        };
      } else if (stage.game_subtype === "match_photo_duel") {
        const claims = db.prepare(`
          SELECT c.participant_id, COUNT(*) AS correct_count, MAX(c.claimed_at) AS finished_at,
                 p.nickname, p.avatar, p.photo_now_path
          FROM game_claim c JOIN participant p ON p.id = c.participant_id
          WHERE c.stage_id = ?
          GROUP BY c.participant_id
          ORDER BY correct_count DESC, finished_at ASC
        `).all(stageId);

        const ranked = claims.map((c, idx) => {
          const rank = idx + 1;
          const pts = rewardForRank(rank);
          desiredPoints[c.participant_id] = pts;
          return {
            rank,
            participant_id: c.participant_id,
            nickname: c.nickname,
            avatar: c.avatar,
            photo_now_path: c.photo_now_path,
            correct_count: c.correct_count,
            score_awarded: pts,
          };
        });
        const duelReasons = {};
        for (const r of ranked) {
          if (r.score_awarded > 0) duelReasons[r.participant_id] = `照片抢答《${stage.title}》第 ${r.rank} 名奖励`;
        }
        applyStageScoreDelta(stage, desiredPoints, duelReasons, `照片抢答《${stage.title}》名次奖励`);
        settlementSummary = {
          stageId,
          type: "game",
          game_subtype: "match_photo_duel",
          totalSubmitted: ranked.length,
          rankings: ranked,
          top10: ranked.slice(0, 10),
        };
      }
    }

    db.prepare("UPDATE stage SET status = 'settled', settled_at = ? WHERE id = ?").run(now, stageId);
    const leaderboard = computeLeaderboard(stage.session_id);
    return {
      ...settlementSummary,
      leaderboard,
      hostLeaderboardTop10: leaderboard.individual.slice(0, 10),
    };
  });

  return tx();
}

export function seedRehearsalDemoData(sessionId) {
  const tx = db.transaction(() => {
    // 1. Groups
    const existingGroups = db.prepare("SELECT * FROM party_group WHERE session_id = ?").all(sessionId);
    let groupIds = existingGroups.map((g) => g.id);
    if (groupIds.length === 0) {
      const defaults = [
        { name: "组1", color: "#E11D48" },
        { name: "组2", color: "#2563EB" },
        { name: "组3", color: "#D97706" },
      ];
      for (const g of defaults) {
        const gid = crypto.randomUUID();
        db.prepare("INSERT INTO party_group (id, session_id, name, color, aggregate_method) VALUES (?, ?, ?, ?, 'sum')").run(gid, sessionId, g.name, g.color);
        groupIds.push(gid);
      }
    }

    // 2. Virtual participants & registrants (with seq_no, employee_no, duplicate-name example, and 1 inactive status example)
    const demoPeople = [
      { name: "林晓", emp: "EMP-001", avatar: "👩🏻‍💻", score: 85, g: 0, status: "active" },
      { name: "张明", emp: "EMP-002", avatar: "🧑🏻‍🚀", score: 120, g: 1, status: "active" },
      { name: "陈思", emp: "EMP-003", avatar: "👩🏻‍🎨", score: 95, g: 0, status: "active" },
      { name: "王磊", emp: "EMP-004", avatar: "🧑🏻‍🍳", score: 110, g: 2, status: "active" },
      { name: "周航", emp: "EMP-005", avatar: "👨🏻‍🎤", score: 78, g: 1, status: "active" },
      { name: "赵敏", emp: "EMP-006", avatar: "👩🏻‍🔬", score: 102, g: 2, status: "active" },
      { name: "孙悦", emp: "EMP-007", avatar: "🧑🏻‍🏫", score: 66, g: 0, status: "active" },
      { name: "吴迪", emp: "EMP-008", avatar: "👨🏻‍💼", score: 90, g: 1, status: "active" },
      { name: "李想", emp: "EMP-009", avatar: "🧑🏻‍⚕️", score: 74, g: 2, status: "active" },
      { name: "黄婷", emp: "EMP-010", avatar: "👩🏻‍🚒", score: 88, g: 0, status: "active" },
      { name: "王磊", emp: "EMP-011", avatar: "👨🏻‍🌾", score: 62, g: 1, status: "active" }, // 重名示例：靠工号与序号区分
      { name: "测试停用号", emp: "EMP-012", avatar: "🚫", score: 50, g: 2, status: "inactive" }, // 状态无效示例
      { name: "刘洋", emp: "EMP-013", avatar: "👨🏻‍💻", score: 0, g: 0, status: "active" },
      { name: "何静", emp: "EMP-014", avatar: "👩🏻‍🚀", score: 37, g: 1, status: "active" },
      { name: "郭强", emp: "EMP-015", avatar: "👨🏻‍🎨", score: 74, g: 2, status: "active" },
      { name: "马丽", emp: "EMP-016", avatar: "👩🏻‍🍳", score: 111, g: 0, status: "inactive" },
      { name: "罗军", emp: "EMP-017", avatar: "👩🏻‍🎤", score: 148, g: 1, status: "active" },
      { name: "梁芳", emp: "EMP-018", avatar: "👨🏻‍🔬", score: 25, g: 2, status: "active" },
      { name: "宋伟", emp: "EMP-019", avatar: "👨🏻‍🏫", score: 62, g: 0, status: "banned" },
      { name: "郑爽", emp: "EMP-020", avatar: "👩🏻‍💼", score: 99, g: 1, status: "active" },
      { name: "谢飞", emp: "EMP-021", avatar: "👨🏻‍⚕️", score: 0, g: 2, status: "active" },
      { name: "韩梅", emp: "EMP-022", avatar: "👨🏻‍🚒", score: 13, g: 0, status: "active" },
      { name: "唐磊", emp: "EMP-023", avatar: "👩🏻‍🌾", score: 50, g: 1, status: "active" },
      { name: "冯娟", emp: "EMP-024", avatar: "👨🏻‍🔧", score: 87, g: 2, status: "active" },
      { name: "于涛", emp: "EMP-025", avatar: "👩🏻‍🔧", score: 124, g: 0, status: "active" },
      { name: "董洁", emp: "EMP-026", avatar: "👨🏻‍✈️", score: 1, g: 1, status: "active" },
      { name: "萧峰", emp: "EMP-027", avatar: "👩🏻‍✈️", score: 38, g: 2, status: "inactive" },
      { name: "程琳", emp: "EMP-028", avatar: "👨🏻‍⚖️", score: 75, g: 0, status: "active" },
      { name: "曹阳", emp: "EMP-029", avatar: "👩🏻‍⚖️", score: 0, g: 1, status: "active" },
      { name: "袁媛", emp: "EMP-030", avatar: "👨🏻‍🏭", score: 149, g: 2, status: "active" },
      { name: "邓超", emp: "EMP-031", avatar: "👩🏻‍🏭", score: 26, g: 0, status: "active" },
      { name: "许晴", emp: "EMP-032", avatar: "👮🏻‍♂️", score: 63, g: 1, status: "active" },
      { name: "傅明", emp: "EMP-033", avatar: "👮🏻‍♀️", score: 100, g: 2, status: "banned" },
      { name: "沈佳", emp: "EMP-034", avatar: "🕵🏻‍♂️", score: 137, g: 0, status: "active" },
      { name: "曾毅", emp: "EMP-035", avatar: "🕵🏻‍♀️", score: 14, g: 1, status: "active" },
      { name: "彭丽", emp: "EMP-036", avatar: "👷🏻‍♂️", score: 51, g: 2, status: "active" },
      { name: "吕方", emp: "EMP-037", avatar: "👷🏻‍♀️", score: 0, g: 0, status: "active" },
      { name: "苏敏", emp: "EMP-038", avatar: "💂🏻‍♂️", score: 125, g: 1, status: "inactive" },
      { name: "卢刚", emp: "EMP-039", avatar: "💂🏻‍♀️", score: 2, g: 2, status: "active" },
      { name: "蒋欣", emp: "EMP-040", avatar: "🧙🏻‍♂️", score: 39, g: 0, status: "active" },
      { name: "蔡康", emp: "EMP-041", avatar: "🧙🏻‍♀️", score: 76, g: 1, status: "active" },
      { name: "贾玲", emp: "EMP-042", avatar: "🦸🏻‍♂️", score: 113, g: 2, status: "active" },
      { name: "丁一", emp: "EMP-043", avatar: "🦸🏻‍♀️", score: 150, g: 0, status: "active" },
      { name: "魏晨", emp: "EMP-044", avatar: "🧑🏻‍🎓", score: 27, g: 1, status: "inactive" },
      { name: "薛佳", emp: "EMP-045", avatar: "👨🏻‍🎓", score: 0, g: 2, status: "active" },
      { name: "叶童", emp: "EMP-046", avatar: "👩🏻‍🎓", score: 101, g: 0, status: "active" },
      { name: "阎妮", emp: "EMP-047", avatar: "🤵🏻", score: 138, g: 1, status: "banned" },
      { name: "余男", emp: "EMP-048", avatar: "👰🏻", score: 15, g: 2, status: "active" },
      { name: "潘虹", emp: "EMP-049", avatar: "🧑🏻‍🔧", score: 52, g: 0, status: "active" },
      { name: "杜鹃", emp: "EMP-050", avatar: "🧑🏻‍✈️", score: 89, g: 1, status: "active" },
    ];

    let maxSeq = db.prepare("SELECT COALESCE(MAX(seq_no), 0) AS m FROM participant WHERE session_id = ?").get(sessionId).m;
    const existingEmps = new Set(db.prepare("SELECT employee_no FROM participant WHERE session_id = ? AND employee_no != ''").all(sessionId).map((x) => x.employee_no));
    const demoHash = bcrypt.hashSync("1234", 6);
    const ansHash = bcrypt.hashSync("张老师", 6);

    demoPeople.forEach((p, idx) => {
      if (existingEmps.has(p.emp)) return;
      // 测试照片用职业头像；同一人的新旧两张图案相同，配对游戏可辨认。停用示例账号不配图
      // 照片情况也做区分：部分人没有照片，部分人只传了现在照
      const noPhoto = p.status !== "active" || idx % 11 === 10;
      const photoOld = noPhoto || idx % 7 === 6 ? "" : `/shared/assets/demo-photos/job-old-${idx + 1}.svg`;
      const photoNow = noPhoto ? "" : `/shared/assets/demo-photos/job-now-${idx + 1}.svg`;
      const username = `demo${String(idx + 1).padStart(2, "0")}`; // demo01 ~ demo50
      let reg = db.prepare("SELECT id FROM registrant WHERE username = ?").get(username);
      if (!reg) {
        const rid = crypto.randomUUID();
        db.prepare(`
          INSERT INTO registrant (id, username, password_hash, security_question, security_answer_hash, phone, name, employee_no, note, admin_approval_status, photo_old_path, photo_now_path, source)
          VALUES (?, ?, ?, '班主任姓什么？', ?, '13800000000', ?, ?, '彩排测试数据', 'approved', ?, ?, 'onsite')
        `).run(rid, username, demoHash, ansHash, p.name, p.emp, photoOld, photoNow);
        reg = { id: rid };
      }
      maxSeq++;
      const pid = crypto.randomUUID();
      db.prepare(`
        INSERT INTO participant (id, session_id, registrant_id, group_id, seq_no, employee_no, nickname, avatar, photo_old_path, photo_now_path, token, status, total_score, is_virtual)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).run(pid, sessionId, reg.id, groupIds[p.g % groupIds.length], maxSeq, p.emp, p.name, p.avatar, photoOld, photoNow, crypto.randomUUID(), p.status, p.score);
    });

    // Also add 2 pending registrants for admin audit demo
    const pendingList = [
      { u: `pending_${sessionId.slice(0, 4)}_1`, name: "周婷", emp: "EMP-101", note: "待核对实名 · 市场部" },
      { u: `pending_${sessionId.slice(0, 4)}_2`, name: "钢铁侠999", emp: "EMP-999", note: "疑似虚构姓名" },
      { u: `pending_${sessionId.slice(0, 4)}_3`, name: "钱多多", emp: "EMP-103", note: "待核对实名 · 研发部" },
      { u: `pending_${sessionId.slice(0, 4)}_4`, name: "孙小美", emp: "EMP-104", note: "工号与名单不符" },
      { u: `pending_${sessionId.slice(0, 4)}_5`, name: "李雷", emp: "EMP-105", note: "现场临时补录" },
      { u: `pending_${sessionId.slice(0, 4)}_6`, name: "王芳芳", emp: "EMP-106", note: "照片待确认" },
      { u: `pending_${sessionId.slice(0, 4)}_7`, name: "赵铁柱", emp: "EMP-107", note: "待核对实名 · 财务部" },
      { u: `pending_${sessionId.slice(0, 4)}_8`, name: "奥特曼", emp: "EMP-108", note: "明显虚构姓名", status: "rejected" },
      { u: `pending_${sessionId.slice(0, 4)}_9`, name: "重复报名-张明", emp: "EMP-109", note: "与已通过记录重复", status: "rejected" },
      { u: `pending_${sessionId.slice(0, 4)}_10`, name: "路人甲", emp: "EMP-110", note: "不在参会名单内", status: "rejected" },
    ];
    for (const pr of pendingList) {
      if (!db.prepare("SELECT id FROM registrant WHERE username = ?").get(pr.u)) {
        db.prepare(`
          INSERT INTO registrant (id, username, password_hash, security_question, security_answer_hash, phone, name, employee_no, note, admin_approval_status, source)
          VALUES (?, ?, ?, '你的母校是？', ?, '13900000000', ?, ?, ?, ?, 'online_pre_reg')
        `).run(crypto.randomUUID(), pr.u, demoHash, ansHash, pr.name, pr.emp, pr.note, pr.status || "pending");
      }
    }

    // 3. Prizes & Lottery Rounds if none exist
    let lotteryRoundIds = db.prepare("SELECT id FROM lottery_round WHERE session_id = ?").all(sessionId).map((r) => r.id);
    if (lotteryRoundIds.length === 0) {
      const p1 = crypto.randomUUID();
      const p2 = crypto.randomUUID();
      const p3 = crypto.randomUUID();
      db.prepare("INSERT INTO prize (id, session_id, name, type, points_value, quantity) VALUES (?, ?, '一等奖 · 降噪耳机', 'physical', 0, 3)").run(p1, sessionId);
      db.prepare("INSERT INTO prize (id, session_id, name, type, points_value, quantity) VALUES (?, ?, '幸运翻倍奖 · +50 积分', 'points', 50, 5)").run(p2, sessionId);
      db.prepare("INSERT INTO prize (id, session_id, name, type, points_value, quantity) VALUES (?, ?, '阳光普照奖 · 定制纪念杯', 'physical', 0, 6)").run(p3, sessionId);

      const r1 = crypto.randomUUID();
      const r2 = crypto.randomUUID();
      const r3 = crypto.randomUUID();
      db.prepare(`
        INSERT INTO lottery_round (id, session_id, title, prize_ids_json, spin_target, spin_style, quota_per_draw, target_winner_count, stake_unit_points, min_stake_points, max_tickets_per_person, status)
        VALUES (?, ?, '一等奖 · 降噪耳机', ?, 'people', 'ball_machine', 2, 3, 5, 5, 2, 'open')
      `).run(r1, sessionId, JSON.stringify([p1]));
      db.prepare(`
        INSERT INTO lottery_round (id, session_id, title, prize_ids_json, spin_target, spin_style, quota_per_draw, target_winner_count, stake_unit_points, min_stake_points, max_tickets_per_person, status)
        VALUES (?, ?, '幸运翻倍大转盘', ?, 'people', 'wheel', 1, 5, 10, 10, 2, 'open')
      `).run(r2, sessionId, JSON.stringify([p2]));
      db.prepare(`
        INSERT INTO lottery_round (id, session_id, title, prize_ids_json, spin_target, spin_style, quota_per_draw, target_winner_count, stake_unit_points, min_stake_points, max_tickets_per_person, status)
        VALUES (?, ?, '阳光普照奖', ?, 'people', 'marble_race', 3, 3, 5, 5, 2, 'open')
      `).run(r3, sessionId, JSON.stringify([p3]));
      lotteryRoundIds = [r1, r2, r3];

      const allParts = db.prepare("SELECT id, total_score FROM participant WHERE session_id = ? AND status = 'active'").all(sessionId);
      for (const part of allParts.slice(0, 9)) {
        const stake1 = 15;
        if (part.total_score >= stake1) {
          db.prepare("INSERT OR IGNORE INTO lottery_entry (id, lottery_round_id, participant_id, staked_points, tickets) VALUES (?, ?, ?, ?, ?)").run(
            crypto.randomUUID(), r1, part.id, stake1, Math.floor(stake1 / 5)
          );
          db.prepare("INSERT OR IGNORE INTO lottery_entry (id, lottery_round_id, participant_id, staked_points, tickets) VALUES (?, ?, ?, ?, ?)").run(
            crypto.randomUUID(), r2, part.id, 20, 2
          );
          db.prepare("INSERT OR IGNORE INTO lottery_entry (id, lottery_round_id, participant_id, staked_points, tickets) VALUES (?, ?, ?, ?, ?)").run(
            crypto.randomUUID(), r3, part.id, 10, 2
          );
        }
      }
    }

    // 4. Complete Stages covering ALL stage types if none exist
    const existingStages = db.prepare("SELECT COUNT(*) AS n FROM stage WHERE session_id = ?").get(sessionId).n;
    if (existingStages === 0) {
      const allParts = db.prepare("SELECT id FROM participant WHERE session_id = ? AND status = 'active'").all(sessionId);
      const firstPid = allParts[0]?.id ? [allParts[0].id] : [];
      const stagesToCreate = [
        {
          type: "content",
          title: "开场 · 照片轮播",
          content_mode: "photo_carousel",
        },
        {
          type: "content",
          title: "暖场互动 · HTML5 小游戏示例",
          content_mode: "html5_game",
          content_url: "/shared/demo-h5-game.html",
        },
        {
          type: "question",
          question_type: "choice",
          title: "大二那年全班秋游，是谁把烧烤架忘在了大巴车上？",
          question_text: "大二那年全班秋游，是谁把烧烤架忘在了大巴车上？",
          options_json: JSON.stringify([
            { id: "A", label: "张明" },
            { id: "B", label: "王磊" },
            { id: "C", label: "陈思" },
            { id: "D", label: "班长周航" },
          ]),
          correct_answer: "B",
          time_limit_sec: 30,
          points: 20,
        },
        {
          type: "question",
          question_type: "majority_choice",
          title: "多数派默契大考验 · 下次聚会大家最想去哪里？",
          question_text: "多数派默契大考验 · 下次聚会大家最想去哪里？（选人数最多者赢）",
          options_json: JSON.stringify([
            { id: "A", label: "海边度假村" },
            { id: "B", label: "山间温泉民宿" },
            { id: "C", label: "城市露营烧烤" },
            { id: "D", label: "KTV 轰趴包场" },
          ]),
          correct_answer: "",
          time_limit_sec: 30,
          points: 20,
        },
        {
          type: "question",
          question_type: "mutual_pick",
          title: "心有灵犀 · 默契搭档双向选择",
          question_text: "如果流落荒岛，你最想带现场哪一位伙伴一起？（互选成功各得 +25 分）",
          options_json: "[]",
          correct_answer: "",
          time_limit_sec: 45,
          points: 25,
        },
        {
          type: "question",
          question_type: "fill_in_blank",
          title: "当年我们宿舍楼下最火的夜宵摊叫什么名字？",
          question_text: "当年我们宿舍楼下最火的夜宵摊叫什么名字？",
          correct_answer: JSON.stringify(["老王烧烤", "南门烧烤", "阿强炒粉"]),
          time_limit_sec: 30,
          points: 25,
        },
        {
          type: "question",
          question_type: "subjective",
          scoring_mode: "host_award",
          title: "快问快答 · 用一句话模仿班主任口头禅（主持人按序号加分）",
          question_text: "现场举手抢答！主持人可通过序号快速定位加分",
        },
        {
          type: "question",
          question_type: "subjective",
          scoring_mode: "audience_vote",
          title: "才艺节目打分 · 林晓吉他弹唱《同桌的你》",
          question_text: "请各位观众为台上表演打分（1～10 分）",
          target_participant_ids_json: JSON.stringify(firstPid),
          target_display_name: "林晓 · 吉他弹唱",
          vote_min: 1,
          vote_max: 10,
          aggregate_method: "trimmed_mean",
          score_multiplier: 10,
        },
        {
          type: "game",
          game_subtype: "match_classic",
          title: "限时配对 · 校园记忆大挑战",
          group_count: 6,
          ranking_rule: "elapsed_asc",
          rank_rewards_json: JSON.stringify(DEFAULT_RANK_REWARDS),
        },
        {
          type: "game",
          game_subtype: "match_photo_duel",
          title: "照片连连看 · 现场抢答",
          ranking_rule: "correct_count_desc",
          pairing_mode: "same_person",
          rank_rewards_json: JSON.stringify(DEFAULT_RANK_REWARDS),
        },
        {
          type: "lottery",
          title: "终极大奖 · 摇奖机现场抽取",
          lottery_round_id: lotteryRoundIds[0],
        },
      ];

      const ins = db.prepare(`
        INSERT INTO stage (
          id, session_id, order_index, type, title,
          content_mode, content_url, question_type, question_text, options_json, correct_answer,
          time_limit_sec, points, scoring_mode, target_participant_ids_json,
          target_display_name, vote_min, vote_max, aggregate_method, score_multiplier,
          game_subtype, group_count, ranking_rule, rank_rewards_json, pairing_mode, lottery_round_id
        ) VALUES (
          @id, @session_id, @order_index, @type, @title,
          @content_mode, @content_url, @question_type, @question_text, @options_json, @correct_answer,
          @time_limit_sec, @points, @scoring_mode, @target_participant_ids_json,
          @target_display_name, @vote_min, @vote_max, @aggregate_method, @score_multiplier,
          @game_subtype, @group_count, @ranking_rule, @rank_rewards_json, @pairing_mode, @lottery_round_id
        )
      `);

      stagesToCreate.forEach((st, idx) => {
        ins.run({
          id: crypto.randomUUID(),
          session_id: sessionId,
          order_index: idx + 1,
          type: st.type,
          title: st.title,
          content_mode: st.content_mode || "photo_carousel",
          content_url: st.content_url || "",
          question_type: st.question_type || "choice",
          question_text: st.question_text || "",
          options_json: st.options_json || "[]",
          correct_answer: st.correct_answer || "",
          time_limit_sec: st.time_limit_sec || 30,
          points: st.points || (st.type === "game" && (st.game_subtype || "match_classic") === "match_classic" ? 2 : 10),
          scoring_mode: st.scoring_mode || "host_award",
          target_participant_ids_json: st.target_participant_ids_json || "[]",
          target_display_name: st.target_display_name || "",
          vote_min: st.vote_min || 1,
          vote_max: st.vote_max || 10,
          aggregate_method: st.aggregate_method || "average",
          score_multiplier: st.score_multiplier || 1,
          game_subtype: st.game_subtype || "match_classic",
          group_count: st.group_count || 6,
          ranking_rule: st.ranking_rule || "elapsed_asc",
          rank_rewards_json: st.rank_rewards_json || JSON.stringify(DEFAULT_RANK_REWARDS),
          pairing_mode: st.pairing_mode || "same_person",
          lottery_round_id: st.lottery_round_id || null,
        });
      });
    }
  });

  tx();
  return getFullSessionState(sessionId, { includeSecret: true });
}

export function clearTestData(sessionId, { clearAll = false } = {}) {
  const tx = db.transaction(() => {
    const prefix = sessionId.slice(0, 4);
    if (clearAll) {
      db.prepare("UPDATE session SET current_stage_id = NULL, current_lottery_round_id = NULL, screen_view_override = '' WHERE id = ?").run(sessionId);
      db.prepare("DELETE FROM stage WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM lottery_round WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM prize WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM participant WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM party_group WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM danmaku WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM spotlight_pick_log WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM score_ledger WHERE session_id = ?").run(sessionId);
    } else {
      db.prepare("DELETE FROM participant WHERE session_id = ? AND is_virtual = 1").run(sessionId);
    }
    db.prepare("DELETE FROM registrant WHERE username LIKE ? OR username LIKE ?").run(`demo_${prefix}_%`, `pending_${prefix}_%`);
    // demo01~demo50 各场次共用，只删除已经没有任何场次在使用的
    db.prepare("DELETE FROM registrant WHERE username GLOB 'demo[0-9][0-9]' AND id NOT IN (SELECT registrant_id FROM participant WHERE registrant_id IS NOT NULL)").run();
  });
  tx();
  return getFullSessionState(sessionId, { includeSecret: true });
}

export function resetRehearsalDemoData(sessionId) {
  clearTestData(sessionId, { clearAll: true });
  return seedRehearsalDemoData(sessionId);
}
