import db from "../db.js";

export function requireStaff(requiredRole = "admin") {
  return (req, res, next) => {
    const token = String(req.headers["x-staff-token"] || req.query.token || "").trim();
    if (!token) {
      return res.status(401).json({ error: "admin_auth_required", message: "请先登录管理员账号" });
    }
    const user = db.prepare("SELECT id, username, display_name, role, status FROM admin_user WHERE token = ?").get(token);
    if (!user || user.status !== "active") {
      return res.status(401).json({ error: "invalid_staff_token", message: "管理员登录已失效，请重新登录" });
    }
    if (requiredRole && user.role !== "admin_host" && user.role !== requiredRole) {
      return res.status(403).json({ error: "insufficient_role", message: "当前账号权限不足" });
    }
    req.staffUser = user;
    next();
  };
}

export const requireAdmin = requireStaff("admin");
