import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const dataDir = path.join(__dirname, "..", "data");
export const uploadsDir = process.env.PARTYLIVE_UPLOADS_DIR || path.join(dataDir, "uploads");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const dbPath = process.env.PARTYLIVE_DB_PATH || path.join(dataDir, "partylive.sqlite");

function ensureCompatibleDb(filePath) {
  if (!fs.existsSync(filePath)) return;
  let tmp;
  try {
    tmp = new Database(filePath);
    const tables = tmp.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
    if (tables.includes("participant")) {
      const cols = tmp.prepare("PRAGMA table_info(participant)").all().map((c) => c.name);
      if (!cols.includes("nickname") || !cols.includes("token")) {
        tmp.close();
        const backup = `${filePath}.legacy-${Date.now()}.bak`;
        fs.renameSync(filePath, backup);
        for (const ext of ["-wal", "-shm"]) {
          if (fs.existsSync(filePath + ext)) fs.rmSync(filePath + ext, { force: true });
        }
        console.log(`[db] Archived legacy minimal-slice DB to ${path.basename(backup)}`);
        return;
      }
    }
    tmp.close();
  } catch {
    if (tmp) try { tmp.close(); } catch {}
  }
}

ensureCompatibleDb(dbPath);

export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

// Run additive column migrations BEFORE schema indexes that reference new columns
function addColumnIfMissing(table, col, definition) {
  const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
  if (!exists) return;
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition}`);
    console.log(`[db] Migrated: added ${table}.${col}`);
  }
}

addColumnIfMissing("registrant", "employee_no", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("session", "require_registration_approval", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("session", "event_logo_json", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("stage", "hide_options_until_open", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("stage", "repeatable", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("stage", "round_no", "INTEGER NOT NULL DEFAULT 1");
addColumnIfMissing("lottery_round", "max_tickets_per_person", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("lottery_round", "max_total_tickets", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("screen_theme", "font_scale", "REAL NOT NULL DEFAULT 1.15");
addColumnIfMissing("screen_theme", "media_scale", "REAL NOT NULL DEFAULT 1.15");
addColumnIfMissing("participant", "seq_no", "INTEGER");
addColumnIfMissing("participant", "employee_no", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("participant", "status", "TEXT NOT NULL DEFAULT 'active'");

const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
db.exec(schema);

// 抽奖可验算：下一次开奖的种子（保密）、每次开奖的指纹与票号名单、是否已向全场公布
// 报名时照片1 / 照片2 是否必填，由管理员设置
addColumnIfMissing("session", "photo1_required", "INTEGER NOT NULL DEFAULT 1");
addColumnIfMissing("session", "photo2_required", "INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("session", "ambient_json", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("stage", "audio_url", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("lottery_round", "next_seed", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("lottery_draw", "commit_hash", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("lottery_draw", "pool_json", "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("lottery_draw", "revealed", "INTEGER NOT NULL DEFAULT 1");

// 老虎机样式已下线，旧轮次改用摇奖机
db.prepare("UPDATE lottery_round SET spin_style = 'ball_machine', title = REPLACE(title, '老虎机', '奖') WHERE spin_style = 'slot_reel'").run();

// 限时配对的得分上限。首次加列时，把旧的配对关卡从每对 10 分改为默认 2 分
if (!db.prepare("PRAGMA table_info(stage)").all().some((c) => c.name === "score_cap")) {
  addColumnIfMissing("stage", "score_cap", "INTEGER NOT NULL DEFAULT 100");
  db.prepare("UPDATE stage SET points = 2 WHERE type = 'game' AND game_subtype = 'match_classic'").run();
}

// Backfill seq_no for any existing participants that don't have one yet
const sessionsWithoutSeq = db.prepare("SELECT DISTINCT session_id FROM participant WHERE seq_no IS NULL").all();
for (const { session_id } of sessionsWithoutSeq) {
  let maxSeq = db.prepare("SELECT COALESCE(MAX(seq_no), 0) AS m FROM participant WHERE session_id = ?").get(session_id).m;
  const rows = db.prepare("SELECT id FROM participant WHERE session_id = ? AND seq_no IS NULL ORDER BY joined_at ASC").all(session_id);
  const upd = db.prepare("UPDATE participant SET seq_no = ? WHERE id = ?");
  for (const r of rows) {
    maxSeq++;
    upd.run(maxSeq, r.id);
  }
}

// Bootstrap admin & host accounts if admin_user table is empty.
// Passwords come from the environment (.env). There is no built-in default: when unset,
// a random password is generated and printed once in the startup log.
const envAdminPwd = String(process.env.ADMIN_DEFAULT_PASSWORD || "");
const envHostPwd = String(process.env.HOST_DEFAULT_PASSWORD || "");
const staffCount = db.prepare("SELECT COUNT(*) AS n FROM admin_user").get().n;
if (staffCount === 0) {
  const insertStaff = db.prepare(`
    INSERT INTO admin_user (id, username, password_hash, display_name, role, status)
    VALUES (?, ?, ?, ?, ?, 'active')
  `);
  for (const [username, envPwd, displayName, role] of [
    ["admin", envAdminPwd, "系统管理员", "admin_host"],
    ["host", envHostPwd, "现场主持人", "host"],
  ]) {
    const pwd = envPwd || crypto.randomBytes(9).toString("base64url");
    insertStaff.run(crypto.randomUUID(), username, bcrypt.hashSync(pwd, 8), displayName, role);
    console.log(
      envPwd
        ? `[db] 已创建账号 ${username}，密码取自环境变量`
        : `[db] ${username} 初始密码: ${pwd} （随机生成，仅显示这一次，请尽快登录修改）`
    );
  }
} else if (process.env.SYNC_STAFF_PASSWORDS === "1") {
  // Reset existing accounts from the environment, and sign out their current sessions.
  const syncStaff = db.prepare("UPDATE admin_user SET password_hash = ?, token = NULL WHERE username = ?");
  for (const [username, envPwd] of [["admin", envAdminPwd], ["host", envHostPwd]]) {
    if (!envPwd) continue;
    syncStaff.run(bcrypt.hashSync(envPwd, 8), username);
    console.log(`[db] 已用环境变量重设 ${username} 的密码`);
  }
}

export default db;
