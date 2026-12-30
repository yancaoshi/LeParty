function detectAppBase() {
  if (typeof window === "undefined") return "";
  if (typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="leparty-base"]');
    if (meta) {
      return String(meta.getAttribute("content") || "").replace(/\/+$/, "");
    }
  }
  const pathname = window.location.pathname || "/";
  const match = pathname.match(/^(.*)\/(?:registration|admin|host|screen|play|demo)(?:\/.*)?$/);
  if (match) {
    return match[1].replace(/\/+$/, "");
  }
  const trimmed = pathname.replace(/\/+$/, "");
  if (trimmed && trimmed !== "/") {
    return trimmed;
  }
  return "";
}

export const APP_BASE = detectAppBase();

/**
 * Prefix an app-absolute path (e.g. "/api/...", "/uploads/...", "/shared/...", "/play/...")
 * with the detected deployment subpath (e.g. "/party30"), while leaving external/data/blob URLs untouched.
 */
export function withBase(url) {
  if (!url) return url;
  const s = String(url);
  if (
    s.startsWith("http://") ||
    s.startsWith("https://") ||
    s.startsWith("data:") ||
    s.startsWith("blob:") ||
    s.startsWith("//")
  ) {
    return s;
  }
  if (!APP_BASE) return s;
  if (s === APP_BASE || s.startsWith(`${APP_BASE}/`)) return s;
  if (s.startsWith("/")) return `${APP_BASE}${s}`;
  return s;
}
