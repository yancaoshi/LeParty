// 待机氛围画面的配置与出场人员
import db from "../db.js";

export const AMBIENT_MODES = ["title", "fire", "finale", "bonfire", "balloons"];
const DEFAULTS = {
  mode: "title",
  startYear: 1996,
  endYear: 2026,
  // 拼字内容：空格分组，一组拼一次
  fireWords: "相聚",
  finaleWords: "期待 下次重逢",
};

/** 按空格分组，每组最多 6 个字，最多 6 组 */
const tidyWords = (text) =>
  String(text).trim().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => [...w].slice(0, 6).join("")).join(" ");

export function getAmbientConfig(sessionId) {
  const row = db.prepare("SELECT ambient_json FROM session WHERE id = ?").get(sessionId);
  if (!row) return null;
  let saved = {};
  try { saved = JSON.parse(row.ambient_json || "{}"); } catch { /* 损坏时用默认值 */ }
  const merged = {};
  for (const k of Object.keys(DEFAULTS)) merged[k] = saved[k] ?? DEFAULTS[k];
  if (merged.mode === "reunion") merged.mode = "fire"; // 旧名称
  return merged;
}

export function saveAmbientConfig(sessionId, patch = {}) {
  const next = getAmbientConfig(sessionId);
  if (!next) return null;
  if (AMBIENT_MODES.includes(patch.mode)) next.mode = patch.mode;
  for (const k of ["startYear", "endYear"]) {
    const y = Math.round(Number(patch[k]));
    if (y >= 1900 && y <= 2100) next[k] = y;
  }
  for (const k of ["fireWords", "finaleWords"]) {
    if (typeof patch[k] === "string") next[k] = tidyWords(patch[k]) || DEFAULTS[k];
  }
  db.prepare("UPDATE session SET ambient_json = ? WHERE id = ?").run(JSON.stringify(next), sessionId);
  return next;
}

/** 出场人员：有效参与者；照片只在报名已审核通过时给出 */
export function getAmbientPeople(sessionId) {
  return db.prepare(`
    SELECT p.id, p.nickname, p.avatar,
      CASE WHEN r.admin_approval_status = 'approved' THEN p.photo_now_path ELSE '' END AS photo_now,
      CASE WHEN r.admin_approval_status = 'approved' THEN p.photo_old_path ELSE '' END AS photo_old
    FROM participant p LEFT JOIN registrant r ON r.id = p.registrant_id
    WHERE p.session_id = ? AND p.status = 'active'
  `).all(sessionId);
}
