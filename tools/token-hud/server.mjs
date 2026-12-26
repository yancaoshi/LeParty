import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, "config.json");
const statePath = path.join(__dirname, "state.json");
const hudHtmlPath = path.join(__dirname, "hud.html");
const controlHtmlPath = path.join(__dirname, "control.html");
const iconPath = path.resolve(__dirname, "../../client-shared/assets/icons/icon-192.png");
const outDir = path.join(__dirname, "out");
fs.mkdirSync(outDir, { recursive: true });

const DEFAULT_STREAM_STATE = {
  title: "乐聚互动 · Build in Public",
  subtitle: "AI 实时共创多屏现场互动平台",
  taskTag: "NOW BUILDING",
  currentTask: "开发多数派获胜题 & 优化直播看板",
  tasks: [
    { text: "注册端上线 ECS (/party30)", done: true },
    { text: "实时 Token HUD 直播看板", done: true },
    { text: "多数派获胜题 (majority_choice)", done: false },
    { text: "现场大屏多端联调演练", done: false },
  ],
  interactTitle: "直播互动",
  interactPrompt: "弹幕扣 1 看大屏效果，欢迎直接提你想加的聚会小游戏！",
  footerTag: "开源共创 · 乐聚多屏互动平台",
  cardOrder: ["token", "streamInfo", "roadmap", "interact"],
  modules: {
    token: true,
    streamInfo: true,
    roadmap: true,
    interact: true,
  },
};

function sanitizeStreamState(input, base = DEFAULT_STREAM_STATE) {
  const src = input && typeof input === "object" ? input : {};
  const baseMods = base.modules || DEFAULT_STREAM_STATE.modules;
  const inMods = src.modules && typeof src.modules === "object" ? src.modules : {};
  const tasks = Array.isArray(src.tasks)
    ? src.tasks
        .map((t) => ({
          text: String(t?.text || "").trim().slice(0, 80),
          done: Boolean(t?.done),
        }))
        .filter((t) => t.text)
        .slice(0, 8)
    : base.tasks;

  const validOrderIds = ["token", "streamInfo", "roadmap", "interact"];
  const rawOrder = Array.isArray(src.cardOrder) ? src.cardOrder : (base.cardOrder || validOrderIds);
  const cardOrder = [];
  for (const id of rawOrder) {
    if (validOrderIds.includes(id) && !cardOrder.includes(id)) cardOrder.push(id);
  }
  for (const id of validOrderIds) {
    if (!cardOrder.includes(id)) cardOrder.push(id);
  }

  return {
    title: typeof src.title === "string" ? src.title.trim().slice(0, 60) : base.title,
    subtitle: typeof src.subtitle === "string" ? src.subtitle.trim().slice(0, 90) : base.subtitle,
    taskTag: typeof src.taskTag === "string" ? src.taskTag.trim().slice(0, 24) : base.taskTag,
    currentTask: typeof src.currentTask === "string" ? src.currentTask.trim().slice(0, 90) : base.currentTask,
    tasks,
    interactTitle: typeof src.interactTitle === "string" ? src.interactTitle.trim().slice(0, 30) : base.interactTitle,
    interactPrompt: typeof src.interactPrompt === "string" ? src.interactPrompt.trim().slice(0, 160) : base.interactPrompt,
    footerTag: typeof src.footerTag === "string" ? src.footerTag.trim().slice(0, 60) : base.footerTag,
    cardOrder,
    modules: {
      token: inMods.token !== undefined ? Boolean(inMods.token) : Boolean(baseMods.token),
      streamInfo: inMods.streamInfo !== undefined ? Boolean(inMods.streamInfo) : Boolean(baseMods.streamInfo),
      roadmap: inMods.roadmap !== undefined ? Boolean(inMods.roadmap) : Boolean(baseMods.roadmap),
      interact: inMods.interact !== undefined ? Boolean(inMods.interact) : Boolean(baseMods.interact),
    },
  };
}

function loadStreamState() {
  try {
    if (fs.existsSync(statePath)) {
      const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
      return sanitizeStreamState(parsed, DEFAULT_STREAM_STATE);
    }
  } catch {
    // fallback to default
  }
  const initial = sanitizeStreamState({}, DEFAULT_STREAM_STATE);
  try {
    fs.writeFileSync(statePath, JSON.stringify(initial, null, 2) + "\n", "utf8");
  } catch {}
  return initial;
}

function saveStreamState(nextState) {
  streamState = sanitizeStreamState(nextState, streamState);
  stateVersion += 1;
  try {
    fs.writeFileSync(statePath, JSON.stringify(streamState, null, 2) + "\n", "utf8");
  } catch {}
  return streamState;
}

function loadConfig() {
  const raw = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const brainDir = String(raw.brainDir || "~/.gemini/antigravity/brain").replace(/^~/, os.homedir());
  return {
    projectName: raw.projectName || "乐聚互动 · LeParty",
    badgeTag: raw.badgeTag || "BUILD IN PUBLIC",
    port: Number(process.env.HUD_PORT || raw.port || 33339),
    host: process.env.HUD_HOST || raw.host || "0.0.0.0",
    pollIntervalMs: Math.max(500, Number(raw.pollIntervalMs || 3000)),
    brainDir,
    autoDiscoverByWorkspace: raw.autoDiscoverByWorkspace !== false,
    workspaceKeyword: String(raw.workspaceKeyword || ""),
    conversationIds: Array.isArray(raw.conversationIds) ? raw.conversationIds : [],
    baseline: {
      input: Number(raw.baseline?.input || 0),
      cacheRead: Number(raw.baseline?.cacheRead || 0),
      output: Number(raw.baseline?.output || 0),
      turns: Number(raw.baseline?.turns || 0),
    },
  };
}

const config = loadConfig();
let streamState = loadStreamState();
let stateVersion = 1;

// Cache parsed stats per transcript.jsonl so unchanged files cost ~0 CPU
const fileCache = new Map();
const sseClients = new Set();

let sessionStartTotal = null;
let sessionStartTime = Date.now();
let lastSnapshot = null;
let lastBroadcastKey = "";

function parseTranscriptFile(filePath, mustCheckWorkspace, workspaceKeyword) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    fileCache.delete(filePath);
    return null;
  }

  const cached = fileCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached;
  }

  let content;
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch {
    return cached || null;
  }

  const matched = !mustCheckWorkspace || !workspaceKeyword || content.includes(workspaceKeyword);
  if (!matched) {
    const entry = { mtimeMs: stat.mtimeMs, size: stat.size, matched: false, input: 0, cacheRead: 0, output: 0, turns: 0, recentTurns: [], lastTs: 0 };
    fileCache.set(filePath, entry);
    return entry;
  }

  let input = 0;
  let cacheRead = 0;
  let output = 0;
  let turns = 0;
  let lastTs = 0;
  const recentTurns = [];

  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || (!line.includes("input_tokens") && !line.includes("output_tokens") && !line.includes("cache_read_tokens"))) {
      continue;
    }
    try {
      const obj = JSON.parse(line);
      const inT = Number(obj.input_tokens || 0);
      const crT = Number(obj.cache_read_tokens || 0);
      const outT = Number(obj.output_tokens || 0);
      if (inT || crT || outT) {
        input += inT;
        cacheRead += crT;
        output += outT;
        turns += 1;
        const ts = obj.created_at ? Date.parse(obj.created_at) : 0;
        if (ts > lastTs) lastTs = ts;
        recentTurns.push({
          ts,
          total: inT + crT + outT,
          direct: inT + outT,
          input: inT,
          cacheRead: crT,
          output: outT,
        });
      }
    } catch {
      // Ignore partially flushed trailing line while agent is writing
    }
  }

  const entry = {
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    matched: true,
    input,
    cacheRead,
    output,
    turns,
    recentTurns: recentTurns.slice(-24),
    lastTs,
  };
  fileCache.set(filePath, entry);
  return entry;
}

function formatCompact(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n);
}

function collectStats() {
  const pinnedSet = new Set(config.conversationIds);
  const candidateFiles = new Map();

  for (const id of pinnedSet) {
    const p = path.join(config.brainDir, id, ".system_generated", "logs", "transcript.jsonl");
    candidateFiles.set(p, true);
  }

  if (config.autoDiscoverByWorkspace && fs.existsSync(config.brainDir)) {
    try {
      const entries = fs.readdirSync(config.brainDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const p = path.join(config.brainDir, ent.name, ".system_generated", "logs", "transcript.jsonl");
        if (!candidateFiles.has(p) && fs.existsSync(p)) {
          candidateFiles.set(p, false);
        }
      }
    } catch {
      // ignore unreadable brainDir
    }
  }

  let input = config.baseline.input;
  let cacheRead = config.baseline.cacheRead;
  let output = config.baseline.output;
  let turns = config.baseline.turns;
  let lastTs = 0;
  let conversationCount = 0;
  const mergedRecent = [];

  for (const [filePath, isPinned] of candidateFiles.entries()) {
    const parsed = parseTranscriptFile(filePath, !isPinned, config.workspaceKeyword);
    if (!parsed || !parsed.matched) continue;
    conversationCount += 1;
    input += parsed.input;
    cacheRead += parsed.cacheRead;
    output += parsed.output;
    turns += parsed.turns;
    if (parsed.lastTs > lastTs) lastTs = parsed.lastTs;
    for (const r of parsed.recentTurns) mergedRecent.push(r);
  }

  mergedRecent.sort((a, b) => a.ts - b.ts);
  const recent = mergedRecent.slice(-18);
  const directTokens = input + output;
  const totalTokens = input + cacheRead + output;

  if (sessionStartTotal === null) {
    sessionStartTotal = totalTokens;
  }
  const streamDelta = Math.max(0, totalTokens - sessionStartTotal);
  const lastTurn = recent[recent.length - 1] || null;
  const isActive = lastTs > 0 && Date.now() - lastTs < 45000;

  return {
    projectName: config.projectName,
    badgeTag: config.badgeTag,
    totalTokens,
    directTokens,
    inputTokens: input,
    cacheReadTokens: cacheRead,
    outputTokens: output,
    turns,
    conversationCount,
    streamDelta,
    streamStartedAt: sessionStartTime,
    lastTurnDelta: lastTurn ? lastTurn.total : 0,
    lastTurnDirect: lastTurn ? lastTurn.direct : 0,
    lastActivityAt: lastTs ? new Date(lastTs).toISOString() : null,
    isActive,
    sparkline: recent.map((r) => r.total),
    streamState,
    stateVersion,
    updatedAt: new Date().toISOString(),
  };
}

function writeAuxOutputs(stats) {
  const txt = [
    `${stats.projectName} · AI Tokens`,
    `TOTAL: ${stats.totalTokens.toLocaleString("en-US")} (${formatCompact(stats.totalTokens)})`,
    `IN: ${formatCompact(stats.inputTokens)} | OUT: ${formatCompact(stats.outputTokens)} | CACHE: ${formatCompact(stats.cacheReadTokens)} | TURNS: ${stats.turns}`,
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "token-count.txt"), txt, "utf8");

  const badge = {
    schemaVersion: 1,
    label: "AI Tokens Used",
    message: `${formatCompact(stats.totalTokens)} (${stats.turns} turns)`,
    color: "E83E8C",
    namedLogo: "googlegemini",
    logoColor: "white",
  };
  fs.writeFileSync(path.join(outDir, "shields-badge.json"), JSON.stringify(badge, null, 2) + "\n", "utf8");
}

function broadcast(stats) {
  const payload = `data: ${JSON.stringify(stats)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function tick(forceBroadcast = false) {
  const stats = collectStats();
  const key = `${stats.totalTokens}:${stats.turns}:${stats.isActive}:${stats.stateVersion}:${stats.streamStartedAt}`;
  lastSnapshot = stats;
  if (forceBroadcast || key !== lastBroadcastKey) {
    lastBroadcastKey = key;
    writeAuxOutputs(stats);
    broadcast(stats);
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

tick();
setInterval(() => tick(false), config.pollIntervalMs);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  if (pathname === "/" || pathname === "/hud") {
    const html = fs.readFileSync(hudHtmlPath, "utf8");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(html);
    return;
  }

  if (pathname === "/control") {
    const html = fs.readFileSync(controlHtmlPath, "utf8");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(html);
    return;
  }

  if (pathname === "/icon.png") {
    if (fs.existsSync(iconPath)) {
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" });
      fs.createReadStream(iconPath).pipe(res);
      return;
    }
    res.writeHead(404).end();
    return;
  }

  if (pathname === "/api/stats") {
    const stats = lastSnapshot || collectStats();
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify(stats));
    return;
  }

  if (pathname === "/api/state" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify(streamState));
    return;
  }

  if (pathname === "/api/state" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const updated = saveStreamState(body);
      tick(true);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify({ ok: true, streamState: updated }));
    } catch {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: "Invalid JSON" }));
    }
    return;
  }

  if (pathname === "/api/reset-stream-delta" && req.method === "POST") {
    const stats = collectStats();
    sessionStartTotal = stats.totalTokens;
    sessionStartTime = Date.now();
    tick(true);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === "/events") {
    req.setTimeout(0);
    res.setTimeout(0);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    sseClients.add(res);
    const snap = lastSnapshot || collectStats();
    res.write(`data: ${JSON.stringify(snap)}\n\n`);
    const keepAlive = setInterval(() => {
      try {
        res.write(": ping\n\n");
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 15000);
    req.on("close", () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
    return;
  }

  res.writeHead(404).end("Not Found");
});

function getLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    const isVirtual = /^(utun|tun|tap|wg|tailscale|docker|br-|veth|vmnet|vboxnet|awdl|llw)/i.test(name);
    for (const info of ifaces[name] || []) {
      if (info.family === "IPv4" && !info.internal) {
        const addr = info.address;
        const isPrivate = addr.startsWith("192.168.") || addr.startsWith("10.") || /^172\.(1[6-9]|2\d|3[01])\./.test(addr);
        const isFakeProxy = addr.startsWith("198.18.");
        const score = (isFakeProxy ? -100 : 0) + (isVirtual ? -50 : 50) + (isPrivate ? 30 : 0) + (/^en0$/i.test(name) ? 20 : 0);
        candidates.push({ addr, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.addr || "127.0.0.1";
}

server.requestTimeout = 0;

server.listen(config.port, config.host, () => {
  const s = lastSnapshot || collectStats();
  const lanIp = getLanIp();
  console.log(`\n🎬 LeParty Build-in-Public Live Token HUD running!`);
  console.log(`   LAN HUD (默认自适应看板):   http://${lanIp}:${config.port}/hud`);
  console.log(`   LAN HUD (独立窗口深色底):   http://${lanIp}:${config.port}/hud?preview=1`);
  console.log(`   LAN HUD (全屏透明Overlay):  http://${lanIp}:${config.port}/hud?style=overlay`);
  console.log(`   LAN 实时直播控制台:         http://${lanIp}:${config.port}/control`);
  console.log(`   Current Total Tokens:       ${s.totalTokens.toLocaleString("en-US")} (${s.turns} turns across ${s.conversationCount} session(s))\n`);
});
