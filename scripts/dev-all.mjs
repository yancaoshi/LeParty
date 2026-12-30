// 本地热更新统一入口（端口 33332）：
// 将 5 个前端子应用的 Vite HMR 挂载到同一个端口，与打包版 33333 路径完全一致；
// /api、/uploads、/shared、/socket.io 自动代理到 http://127.0.0.1:33333。
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEV_PORT = Number(process.env.DEV_PORT || 33332);
const BACKEND_HOST = process.env.BACKEND_HOST || "127.0.0.1";
const BACKEND_PORT = Number(process.env.BACKEND_PORT || 33333);

const APPS = [
  { prefix: "/screen", dir: "client-screen", label: "大屏展示端" },
  { prefix: "/admin", dir: "client-admin", label: "管理后台" },
  { prefix: "/host", dir: "client-host", label: "主持人播控端" },
  { prefix: "/play", dir: "client-audience", label: "观众互动端" },
  { prefix: "/registration", dir: "client-registration", label: "活动报名" },
  { prefix: "/demo", dir: "client-demo", label: "独立演示台" },
];
const PROXY_PREFIXES = ["/api", "/uploads", "/shared", "/socket.io"];

function matchPrefix(pathname, prefixes) {
  return prefixes.find((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function proxyHttp(req, res) {
  const upstream = http.request(
    {
      hostname: BACKEND_HOST,
      port: BACKEND_PORT,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: `${BACKEND_HOST}:${BACKEND_PORT}` },
    },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res, { end: true });
    }
  );
  upstream.on("error", (err) => {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`后端 ${BACKEND_HOST}:${BACKEND_PORT} 未响应：${err.message}\n`);
  });
  req.pipe(upstream, { end: true });
}

function proxyUpgrade(req, socket, head) {
  const upstream = http.request({
    hostname: BACKEND_HOST,
    port: BACKEND_PORT,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: `${BACKEND_HOST}:${BACKEND_PORT}` },
  });
  upstream.on("upgrade", (upRes, upSocket, upHead) => {
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\n` +
        Object.entries(upRes.headers)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
          .join("\r\n") +
        "\r\n\r\n"
    );
    if (upHead?.length) socket.write(upHead);
    if (head?.length) upSocket.write(head);
    upSocket.pipe(socket);
    socket.pipe(upSocket);
    upSocket.on("error", () => socket.destroy());
    socket.on("error", () => upSocket.destroy());
  });
  upstream.on("error", () => socket.destroy());
  upstream.end();
}

const server = http.createServer();
const vites = [];

for (const app of APPS) {
  const vite = await createViteServer({
    root: path.join(ROOT, app.dir),
    configFile: path.join(ROOT, app.dir, "vite.config.js"),
    base: `${app.prefix}/`,
    server: {
      middlewareMode: true,
      hmr: {
        server,
        path: `${app.prefix}/__hmr`,
      },
      proxy: {}, // 由本入口统一代理，避免重复配置
    },
    appType: "spa",
  });
  vites.push({ ...app, vite });
}

const launcherHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /><title>LeParty 开发热更新入口 (:${DEV_PORT})</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;background:#080c18;color:#f3f5fb;padding:40px;margin:0}
  h1{margin:0 0 8px}p{color:#98a6c2;margin:0 0 24px}
  ul{list-style:none;padding:0;display:grid;gap:12px;max-width:460px}
  a{display:flex;justify-content:space-between;padding:14px 18px;border-radius:12px;background:#11182b;border:1px solid #253352;color:#f3f5fb;text-decoration:none;font-weight:700}
  a:hover{border-color:#38d9f5}span{color:#98a6c2;font-weight:400;font-family:monospace}
</style></head>
<body>
  <h1>乐聚互动 · 本地热更新 (:${DEV_PORT})</h1>
  <p>接口 / 照片 / WebSocket 自动代理到打包测试端口 http://${BACKEND_HOST}:${BACKEND_PORT}</p>
  <ul>
    ${APPS.map((a) => `<li><a href="${a.prefix}/">${a.label}<span>${a.prefix}/</span></a></li>`).join("\n    ")}
    <li><a href="/demo/?demo=race">弹珠赛跑（含加球）<span>/demo/?demo=race</span></a></li>
    <li><a href="/demo/?demo=balloons">晴空 3D 气球演示<span>/demo/?demo=balloons</span></a></li>
    <li><a href="/demo/?demo=bonfire">篝火星空调试<span>/demo/?demo=bonfire</span></a></li>
  </ul>
</body></html>`;

server.on("request", (req, res) => {
  const urlObj = new URL(req.url || "/", `http://localhost:${DEV_PORT}`);
  const { pathname, search } = urlObj;

  // 兼容旧习惯：根路径 /?demo=... 直接跳到独立演示台 /demo/
  if (pathname === "/" && urlObj.searchParams.has("demo")) {
    res.writeHead(302, { Location: `/demo/${search}` });
    res.end();
    return;
  }

  if (pathname === "/" || pathname === "/index.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(launcherHtml);
    return;
  }

  if (matchPrefix(pathname, PROXY_PREFIXES)) {
    return proxyHttp(req, res);
  }

  const matched = vites.find((v) => pathname === v.prefix || pathname.startsWith(`${v.prefix}/`));
  if (matched) {
    if (pathname === matched.prefix) {
      res.writeHead(302, { Location: `${matched.prefix}/${search}` });
      res.end();
      return;
    }
    matched.vite.middlewares(req, res, () => {
      res.writeHead(404);
      res.end("Not found");
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(`未匹配到路径 ${pathname}，请访问 http://localhost:${DEV_PORT}/`);
});

// Socket.IO 走 backend proxy；各子应用的 HMR websocket 由对应 Vite server 监听
server.on("upgrade", (req, socket, head) => {
  const pathname = (req.url || "").split("?")[0];
  if (matchPrefix(pathname, PROXY_PREFIXES)) {
    return proxyUpgrade(req, socket, head);
  }
});

server.listen(DEV_PORT, () => {
  console.log(`\n🔥 LeParty 全端热更新入口已启动: http://localhost:${DEV_PORT}/`);
  for (const a of APPS) {
    console.log(`   ${a.label.padEnd(8, "　")} http://localhost:${DEV_PORT}${a.prefix}/`);
  }
  console.log(`   后端代理   → http://${BACKEND_HOST}:${BACKEND_PORT}\n`);
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    server.close();
    await Promise.all(vites.map((v) => v.vite.close()));
    process.exit(0);
  });
}
