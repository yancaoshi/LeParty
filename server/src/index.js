import express from "express";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";

import { uploadsDir } from "./db.js";
import { createApiRouter } from "./routes/api.js";
import { registrationRouter } from "./routes/registration.js";
import { staffRouter } from "./routes/staff.js";
import { uploadsRouter } from "./routes/uploads.js";
import { registerRealtimeHandlers } from "./sockets/realtime.js";
import { getLanIp } from "./services/sessionService.js";

function normalizeBasePath(raw) {
  const s = String(raw || "").trim();
  if (!s || s === "/") return "";
  const withLead = s.startsWith("/") ? s : `/${s}`;
  return withLead.replace(/\/+$/, "");
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 33333);
const HOST = process.env.HOST || "0.0.0.0";
const BASE_PATH = normalizeBasePath(process.env.BASE_PATH || "");
const REGISTRATION_ONLY = ["1", "true", "yes"].includes(String(process.env.REGISTRATION_ONLY || "").toLowerCase());
const clientsRoot = path.join(__dirname, "..", "..");

const app = express();
app.set("trust proxy", true);

const server = http.createServer(app);
const io = new Server(server, {
  path: `${BASE_PATH}/socket.io`,
  cors: { origin: "*" },
  pingTimeout: 20000,
  pingInterval: 10000,
});

app.use(express.json({ limit: "30mb" }));
app.use(express.urlencoded({ extended: true, limit: "30mb" }));

const subApp = express.Router();

// Uploaded photos & media assets (registrants, custom themes, prizes, questions)
subApp.use("/uploads", express.static(uploadsDir));

// Shared assets (preset backgrounds, synthesized local WAV sounds, app icons)
subApp.use("/shared", express.static(path.join(clientsRoot, "client-shared")));
const faviconFile = path.join(clientsRoot, "client-shared", "assets", "icons", "favicon-32.png");
subApp.get("/favicon.ico", (_req, res) => (fs.existsSync(faviconFile) ? res.sendFile(faviconFile) : res.status(404).end()));

// Mount each built Vue SPA (falling back to public/ if dist/ not yet built)
function getSpaDir(dirName) {
  const distDir = path.join(clientsRoot, dirName, "dist");
  const fallbackDir = path.join(clientsRoot, dirName, "public");
  return fs.existsSync(distDir) ? distDir : fallbackDir;
}

function sendSpaHtml(res, targetDir, routePath) {
  const idx = path.join(targetDir, "index.html");
  if (!fs.existsSync(idx)) return false;
  let html = fs.readFileSync(idx, "utf8");
  const mountPrefix = `${BASE_PATH}${routePath}`;
  const sharedPrefix = `${BASE_PATH}/shared/`;
  const baseMeta = `<meta name="leparty-base" content="${BASE_PATH}" />`;
  html = html
    .replace("<head>", `<head>\n    ${baseMeta}`)
    .replaceAll('href="./assets/', `href="${mountPrefix}/assets/`)
    .replaceAll('src="./assets/', `src="${mountPrefix}/assets/`)
    .replaceAll('href="../shared/', `href="${sharedPrefix}`)
    .replaceAll('src="../shared/', `src="${sharedPrefix}`);
  res.type("html").send(html);
  return true;
}

function mountSpa(router, routePath, dirName) {
  const targetDir = getSpaDir(dirName);

  // Serve static assets without Express's built-in trailing-slash 301 redirect
  router.use(routePath, express.static(targetDir, { index: false, redirect: false }));
  router.get([routePath, `${routePath}/`, `${routePath}/*`], (_req, res, next) => {
    if (sendSpaHtml(res, targetDir, routePath)) return;
    next();
  });
}

mountSpa(subApp, "/registration", "client-registration");
mountSpa(subApp, "/admin", "client-admin");
mountSpa(subApp, "/demo", "client-demo");

if (!REGISTRATION_ONLY) {
  mountSpa(subApp, "/host", "client-host");
  mountSpa(subApp, "/screen", "client-screen");
  mountSpa(subApp, "/play", "client-audience");
} else {
  const closedHandler = (_req, res) => {
    res.status(404).type("html").send(
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>仅开放报名</title></head>` +
        `<body style="font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center">` +
        `<div><h2>当前服务仅开放活动报名</h2><p><a href="${BASE_PATH}/registration/" style="color:#fbbf24">前往活动报名页面 →</a></p></div></body></html>`
    );
  };
  for (const disabled of ["/host", "/screen", "/play"]) {
    subApp.get([disabled, `${disabled}/*`], closedHandler);
  }
}

// Built-in sample HTML5 mini-game endpoint for html5_game content stage demonstration
subApp.get("/shared/demo-h5-game.html", (_req, res) => {
  res.type("html").send(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,#312e81,#0f172a);color:#fff;font-family:system-ui,sans-serif;overflow:hidden;user-select:none}
    .box{text-align:center}button{padding:18px 42px;font-size:28px;font-weight:900;border:none;border-radius:999px;background:linear-gradient(135deg,#f59e0b,#ef4444);color:#fff;cursor:pointer;box-shadow:0 10px 30px rgba(239,68,68,.45)}
    h1{font-size:48px;margin:0 0 16px}p{font-size:24px;opacity:.85}
  </style></head><body><div class="box"><h1>🎮 HTML5 互动小游戏示例</h1><p id="cnt">点击计数器：0</p><button onclick="n++;cnt.textContent='点击计数器：'+n">点我加气氛！</button></div><script>let n=0;</script></body></html>`);
});

subApp.get("/health", (_req, res) =>
  res.json({
    ok: true,
    basePath: BASE_PATH || "/",
    registrationOnly: REGISTRATION_ONLY,
  })
);

const defaultSpaDir = REGISTRATION_ONLY ? getSpaDir("client-registration") : getSpaDir("client-screen");
const defaultSpaRoute = REGISTRATION_ONLY ? "/registration" : "/screen";
subApp.get("/", (_req, res, next) => {
  if (sendSpaHtml(res, defaultSpaDir, defaultSpaRoute)) return;
  next();
});

subApp.use("/api/staff", staffRouter);
subApp.use("/api/registrations", registrationRouter);

if (REGISTRATION_ONLY) {
  // Keep read-only empty sessions list so frontends never error; block all other non-registration APIs
  subApp.get("/api/sessions", (_req, res) => res.json({ sessions: [] }));
  subApp.use("/api", (_req, res) =>
    res.status(403).json({
      error: "registration_only_mode",
      message: "当前服务仅开放活动报名与报名审核，其他互动功能暂未开放",
    })
  );
} else {
  subApp.use("/api/uploads", uploadsRouter);
  subApp.use("/api", createApiRouter(io, { basePath: BASE_PATH }));
}

if (BASE_PATH) {
  app.get("/health", (_req, res) =>
    res.json({
      ok: true,
      basePath: BASE_PATH,
      registrationOnly: REGISTRATION_ONLY,
    })
  );
  app.get(BASE_PATH, (_req, res, next) => {
    if (sendSpaHtml(res, defaultSpaDir, defaultSpaRoute)) return;
    next();
  });
  app.use(BASE_PATH, subApp);
} else {
  app.use("/", subApp);
}

io.on("connection", (socket) => {
  if (REGISTRATION_ONLY) {
    socket.disconnect(true);
    return;
  }
  registerRealtimeHandlers(io, socket);
});

function startListening(port, retriesLeft = 20) {
  const onError = (err) => {
    if (err.code === "EADDRINUSE" && retriesLeft > 0 && !process.env.STRICT_PORT) {
      const nextPort = port + 1;
      console.warn(`⚠️  端口 ${port} 已被占用，自动尝试切换到端口 ${nextPort}...`);
      startListening(nextPort, retriesLeft - 1);
      return;
    }
    console.error(`❌ 无法监听端口 ${port}:`, err.message);
    process.exit(1);
  };

  server.once("error", onError);
  server.listen(port, HOST, () => {
    server.removeListener("error", onError);
    const lanIp = getLanIp();
    const pfx = BASE_PATH;
    console.log(`\n🎉 乐聚互动 (LeParty) server running!${REGISTRATION_ONLY ? " [REGISTRATION_ONLY]" : ""}`);
    console.log(`   Bind Host:    ${HOST}:${port}`);
    console.log(`   Base Path:    ${pfx || "/"}`);
    console.log(`   Local:        http://localhost:${port}${pfx || "/"}`);
    if (HOST === "0.0.0.0") {
      console.log(`   LAN Network:  http://${lanIp}:${port}${pfx || "/"}`);
    }
    console.log(`   Registration: http://${HOST === "127.0.0.1" ? "127.0.0.1" : lanIp}:${port}${pfx}/registration/`);
    console.log(`   Admin:        http://${HOST === "127.0.0.1" ? "127.0.0.1" : lanIp}:${port}${pfx}/admin/`);
    if (!REGISTRATION_ONLY) {
      console.log(`   Screen:       http://${lanIp}:${port}${pfx}/screen/`);
      console.log(`   Host:         http://${lanIp}:${port}${pfx}/host/`);
      console.log(`   Audience:     http://${lanIp}:${port}${pfx}/play/`);
    }
    console.log("");
  });
}

startListening(PORT);
