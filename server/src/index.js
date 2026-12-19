// PartyLive server —— 规划阶段的最小骨架，尚未实现完整业务逻辑。
// 后续按 docs/ARCHITECTURE.md 的状态机与 docs/DATA-MODEL.md 的数据结构补全。

import express from "express";
import http from "node:http";
import { Server } from "socket.io";

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// TODO: 托管五个前端构建产物
// app.use("/registration", express.static("../client-registration/dist"));
// app.use("/admin", express.static("../client-admin/dist"));
// app.use("/host", express.static("../client-host/dist"));
// app.use("/screen", express.static("../client-screen/dist"));
// app.use("/play", express.static("../client-audience/dist"));

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

io.on("connection", (socket) => {
  // TODO: participant:join / question:answer 等事件处理
  // 见 docs/DATA-MODEL.md 中「实时广播事件」一节
  console.log("client connected:", socket.id);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`PartyLive server listening on 0.0.0.0:${PORT}`);
});
