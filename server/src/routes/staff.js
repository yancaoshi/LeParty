import { Router } from "express";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import db from "../db.js";
import { writeQueue } from "../writeQueue.js";
import { requireAdmin } from "../middleware/staffAuth.js";

export const staffRouter = Router();

function formatStaff(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role, // admin | host | admin_host
    linked_registrant_id: row.linked_registrant_id || null,
    linked_registrant_name: row.linked_registrant_name || "",
    linked_employee_no: row.linked_employee_no || "",
    status: row.status,
    created_at: row.created_at,
  };
}

function hasRequiredRole(userRole, requiredRole) {
  if (!requiredRole) return true;
  if (userRole === "admin_host") return true;
  return userRole === requiredRole;
}

// 1. Staff Login (Admin / Host)
staffRouter.post("/login", async (req, res) => {
  try {
    const { username, password, requiredRole = "" } = req.body || {};
    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "");
    if (!cleanUser || !cleanPass) {
      return res.status(400).json({ error: "missing_credentials", message: "请输入管理员/主持人账号和密码" });
    }

    const row = db.prepare(`
      SELECT a.*, r.name AS linked_registrant_name, r.employee_no AS linked_employee_no
      FROM admin_user a
      LEFT JOIN registrant r ON r.id = a.linked_registrant_id
      WHERE a.username = ?
    `).get(cleanUser);

    if (!row) {
      return res.status(401).json({ error: "invalid_credentials", message: "账号或密码错误" });
    }
    if (row.status !== "active") {
      return res.status(403).json({ error: "staff_disabled", message: "该账号已被停用，请联系管理员" });
    }
    const ok = await bcrypt.compare(cleanPass, row.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "invalid_credentials", message: "账号或密码错误" });
    }
    if (!hasRequiredRole(row.role, requiredRole)) {
      const label = requiredRole === "admin" ? "管理端" : "主持人端";
      return res.status(403).json({ error: "insufficient_role", message: `该账号没有「${label}」访问权限` });
    }

    const token = row.token || crypto.randomUUID();
    if (!row.token) {
      await writeQueue.enqueue(() => {
        db.prepare("UPDATE admin_user SET token = ? WHERE id = ?").run(token, row.id);
      });
    }

    res.json({ ok: true, token, user: formatStaff(row) });
  } catch (err) {
    res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 2. Verify staff session token
staffRouter.get("/me", (req, res) => {
  const token = String(req.query.token || req.headers["x-staff-token"] || "").trim();
  const requiredRole = String(req.query.requiredRole || "").trim();
  if (!token) return res.status(401).json({ error: "token_required" });

  const row = db.prepare(`
    SELECT a.*, r.name AS linked_registrant_name, r.employee_no AS linked_employee_no
    FROM admin_user a
    LEFT JOIN registrant r ON r.id = a.linked_registrant_id
    WHERE a.token = ?
  `).get(token);

  if (!row || row.status !== "active") {
    return res.status(401).json({ error: "invalid_token" });
  }
  if (!hasRequiredRole(row.role, requiredRole)) {
    return res.status(403).json({ error: "insufficient_role" });
  }
  res.json({ ok: true, user: formatStaff(row) });
});

// 3. List all staff accounts
staffRouter.get("/", requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT a.*, r.name AS linked_registrant_name, r.employee_no AS linked_employee_no
    FROM admin_user a
    LEFT JOIN registrant r ON r.id = a.linked_registrant_id
    ORDER BY a.created_at ASC
  `).all();
  res.json({ staff: rows.map(formatStaff) });
});

// 4. Create staff account
staffRouter.post("/", requireAdmin, async (req, res) => {
  try {
    const { username, password, displayName, role = "host", linkedRegistrantId = null } = req.body || {};
    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "");
    const cleanName = String(displayName || "").trim();

    if (!cleanUser || cleanUser.length < 2) {
      return res.status(400).json({ error: "username_required", message: "请填写登录用户名（至少 2 个字符）" });
    }
    if (!cleanPass || cleanPass.length < 4) {
      return res.status(400).json({ error: "password_required", message: "密码至少 4 位" });
    }
    if (!cleanName) {
      return res.status(400).json({ error: "name_required", message: "请填写显示名称" });
    }
    if (!["admin", "host", "admin_host"].includes(role)) {
      return res.status(400).json({ error: "invalid_role", message: "无效角色" });
    }

    const exists = db.prepare("SELECT id FROM admin_user WHERE username = ?").get(cleanUser);
    if (exists) {
      return res.status(409).json({ error: "username_taken", message: "该账号名已存在" });
    }

    const id = crypto.randomUUID();
    const hash = await bcrypt.hash(cleanPass, 8);
    await writeQueue.enqueue(() => {
      db.prepare(`
        INSERT INTO admin_user (id, username, password_hash, display_name, role, linked_registrant_id, status)
        VALUES (?, ?, ?, ?, ?, ?, 'active')
      `).run(id, cleanUser, hash, cleanName, role, linkedRegistrantId || null);
    });

    const created = db.prepare(`
      SELECT a.*, r.name AS linked_registrant_name, r.employee_no AS linked_employee_no
      FROM admin_user a
      LEFT JOIN registrant r ON r.id = a.linked_registrant_id
      WHERE a.id = ?
    `).get(id);
    res.status(201).json({ ok: true, user: formatStaff(created) });
  } catch (err) {
    res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 5. Update staff account (role / status / displayName / linkedRegistrantId / password)
staffRouter.patch("/:id", requireAdmin, async (req, res) => {
  try {
    const existing = db.prepare("SELECT * FROM admin_user WHERE id = ?").get(req.params.id);
    if (!existing) return res.status(404).json({ error: "not_found" });

    const { displayName, role, status, linkedRegistrantId, password } = req.body || {};
    const nextRole = role ?? existing.role;
    const nextStatus = status ?? existing.status;

    if (!["admin", "host", "admin_host"].includes(nextRole)) {
      return res.status(400).json({ error: "invalid_role" });
    }
    if (!["active", "disabled"].includes(nextStatus)) {
      return res.status(400).json({ error: "invalid_status" });
    }

    // Prevent disabling/demoting the last active admin
    const isCurrentlyAdmin = existing.status === "active" && (existing.role === "admin" || existing.role === "admin_host");
    const willBeAdmin = nextStatus === "active" && (nextRole === "admin" || nextRole === "admin_host");
    if (isCurrentlyAdmin && !willBeAdmin) {
      const activeAdmins = db.prepare("SELECT COUNT(*) AS n FROM admin_user WHERE status = 'active' AND role IN ('admin', 'admin_host')").get().n;
      if (activeAdmins <= 1) {
        return res.status(400).json({ error: "last_admin", message: "系统至少保留一位有效的管理员账号" });
      }
    }

    const newHash = password && String(password).length >= 4 ? await bcrypt.hash(String(password), 8) : existing.password_hash;
    await writeQueue.enqueue(() => {
      db.prepare(`
        UPDATE admin_user SET
          display_name = ?,
          role = ?,
          status = ?,
          linked_registrant_id = ?,
          password_hash = ?,
          token = CASE WHEN ? != 'active' THEN NULL ELSE token END
        WHERE id = ?
      `).run(
        displayName !== undefined ? String(displayName).trim() : existing.display_name,
        nextRole,
        nextStatus,
        linkedRegistrantId !== undefined ? (linkedRegistrantId || null) : existing.linked_registrant_id,
        newHash,
        nextStatus,
        existing.id
      );
    });

    const updated = db.prepare(`
      SELECT a.*, r.name AS linked_registrant_name, r.employee_no AS linked_employee_no
      FROM admin_user a
      LEFT JOIN registrant r ON r.id = a.linked_registrant_id
      WHERE a.id = ?
    `).get(existing.id);
    res.json({ ok: true, user: formatStaff(updated) });
  } catch (err) {
    res.status(500).json({ error: "server_error", message: err.message });
  }
});

// 6. Delete staff account
staffRouter.delete("/:id", requireAdmin, async (req, res) => {
  const existing = db.prepare("SELECT * FROM admin_user WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "not_found" });
  if (existing.status === "active" && (existing.role === "admin" || existing.role === "admin_host")) {
    const activeAdmins = db.prepare("SELECT COUNT(*) AS n FROM admin_user WHERE status = 'active' AND role IN ('admin', 'admin_host')").get().n;
    if (activeAdmins <= 1) {
      return res.status(400).json({ error: "last_admin", message: "不能删除最后一个有效管理员" });
    }
  }
  await writeQueue.enqueue(() => {
    db.prepare("DELETE FROM admin_user WHERE id = ?").run(existing.id);
  });
  res.json({ ok: true });
});
