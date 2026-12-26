import { io } from "socket.io-client";
import { withBase } from "./basePath.js";

export function createSocket() {
  return io({
    path: withBase("/socket.io"),
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
  });
}

export function emitAck(socket, event, payload, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("请求超时，请检查局域网连接"));
      }
    }, timeoutMs);

    socket.emit(event, payload, (resp) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(resp);
      }
    });
  });
}

export async function resolveSessionId() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("session");
  if (fromUrl) return fromUrl;
  try {
    const data = await apiFetch("/api/sessions");
    if (data?.sessions?.length > 0) {
      return data.sessions[0].id;
    }
  } catch {
    // ignore
  }
  return null;
}

function getStoredStaffToken() {
  if (typeof window === "undefined" || !window.localStorage) return "";
  return (
    window.localStorage.getItem("partylive:staff:admin:token") ||
    window.localStorage.getItem("partylive:staff:host:token") ||
    ""
  );
}

export async function apiFetch(url, options = {}) {
  const staffToken = getStoredStaffToken();
  const mergedHeaders = {
    ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
    ...(staffToken ? { "x-staff-token": staffToken } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(withBase(url), {
    ...options,
    headers: mergedHeaders,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
