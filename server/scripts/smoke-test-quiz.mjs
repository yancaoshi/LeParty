import { io } from "socket.io-client";

const BASE_URL = "http://localhost:3000";
const assert = (cond, msg) => { if (!cond) throw new Error("ASSERT FAILED: " + msg); };

async function jsonFetch(path, opts) {
  const res = await fetch(BASE_URL + path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

function connect(role, sessionId, participantId) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE_URL, { transports: ["websocket"] });
    socket.on("connect", () => {
      socket.emit("session:join", { sessionId, role, participantId }, (resp) => {
        if (!resp?.ok) return reject(new Error("join failed: " + JSON.stringify(resp)));
        resolve(socket);
      });
    });
    socket.on("connect_error", reject);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}

async function main() {
  // 1. create session
  const sessionRes = await jsonFetch("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ name: "冒烟测试同学聚会" }),
  });
  assert(sessionRes.ok, "create session: " + JSON.stringify(sessionRes.data));
  const sessionId = sessionRes.data.id;
  console.log("session created:", sessionId);

  // 2. create a stage
  const stageRes = await jsonFetch(`/api/sessions/${sessionId}/stages`, {
    method: "POST",
    body: JSON.stringify({
      title: "我们班第一次春游去的是哪里？",
      options: [
        { id: "A", label: "动物园" },
        { id: "B", label: "植物园" },
        { id: "C", label: "科技馆" },
      ],
      correctOptionId: "B",
      correctPoints: 10,
    }),
  });
  assert(stageRes.ok, "create stage: " + JSON.stringify(stageRes.data));
  const stageId = stageRes.data.id;
  console.log("stage created:", stageId);

  // 3. two participants join
  const p1 = await jsonFetch(`/api/sessions/${sessionId}/join`, {
    method: "POST",
    body: JSON.stringify({ displayName: "张三" }),
  });
  const p2 = await jsonFetch(`/api/sessions/${sessionId}/join`, {
    method: "POST",
    body: JSON.stringify({ displayName: "李四" }),
  });
  assert(p1.ok && p2.ok, "join participants");
  console.log("participants joined:", p1.data.id, p2.data.id);

  // 4. connect host/screen/audience sockets
  const hostSocket = await connect("host", sessionId);
  const screenSocket = await connect("screen", sessionId);
  const aud1 = await connect("audience", sessionId, p1.data.id);
  const aud2 = await connect("audience", sessionId, p2.data.id);
  console.log("all sockets joined room");

  let screenSawOpen = false;
  let screenSawProgress = [];
  let screenSawSettled = null;
  screenSocket.on("stage:opened", () => (screenSawOpen = true));
  screenSocket.on("answer:progress", (p) => screenSawProgress.push(p.answeredCount));
  screenSocket.on("stage:settled", (p) => (screenSawSettled = p));

  // 5. host opens the stage
  const openResp = await emitAck(hostSocket, "stage:open", { sessionId, stageId });
  assert(openResp.ok, "open stage: " + JSON.stringify(openResp));
  await new Promise((r) => setTimeout(r, 200));
  assert(screenSawOpen, "screen should have received stage:opened");
  console.log("stage opened, screen notified ✓");

  // 6. participant 1 answers correctly (B), participant 2 answers wrong (A)
  const sub1 = await emitAck(aud1, "answer:submit", {
    sessionId, stageId, participantId: p1.data.id, selectedOptionId: "B", submissionId: "sub-1-first",
  });
  assert(sub1.accepted && sub1.isCorrect === true && sub1.pointsAwarded === 10, "p1 correct answer: " + JSON.stringify(sub1));
  console.log("p1 answered correctly ✓", sub1);

  const sub2 = await emitAck(aud2, "answer:submit", {
    sessionId, stageId, participantId: p2.data.id, selectedOptionId: "A", submissionId: "sub-2-first",
  });
  assert(sub2.accepted && sub2.isCorrect === false && sub2.pointsAwarded === 0, "p2 wrong answer: " + JSON.stringify(sub2));
  console.log("p2 answered incorrectly ✓", sub2);

  // 7. idempotent retry with same submissionId should succeed silently
  const retrySame = await emitAck(aud1, "answer:submit", {
    sessionId, stageId, participantId: p1.data.id, selectedOptionId: "B", submissionId: "sub-1-first",
  });
  assert(retrySame.accepted && retrySame.pointsAwarded === 10, "idempotent retry: " + JSON.stringify(retrySame));
  console.log("idempotent retry (same submissionId) ✓");

  // 8. conflicting resubmit with a DIFFERENT submissionId/answer must be rejected as a conflict, not silently overwritten
  const conflictAttempt = await emitAck(aud1, "answer:submit", {
    sessionId, stageId, participantId: p1.data.id, selectedOptionId: "A", submissionId: "sub-1-DIFFERENT",
  });
  assert(conflictAttempt.accepted === false && conflictAttempt.conflict === true, "conflict should be rejected: " + JSON.stringify(conflictAttempt));
  console.log("conflicting resubmit correctly rejected ✓", conflictAttempt);

  await new Promise((r) => setTimeout(r, 200));
  assert(screenSawProgress.length >= 2, "screen should have seen answer:progress at least twice, got " + screenSawProgress.length);
  console.log("screen saw answer:progress updates:", screenSawProgress);

  // 9. host closes then settles
  const closeResp = await emitAck(hostSocket, "stage:close", { sessionId, stageId });
  assert(closeResp.ok, "close stage: " + JSON.stringify(closeResp));
  const settleResp = await emitAck(hostSocket, "stage:settle", { sessionId, stageId });
  assert(settleResp.ok, "settle stage: " + JSON.stringify(settleResp));
  await new Promise((r) => setTimeout(r, 200));

  assert(screenSawSettled, "screen should have received stage:settled");
  assert(screenSawSettled.correctOptionId === "B", "correct option broadcast");
  assert(screenSawSettled.correctCount === 1, "correct count should be 1, got " + screenSawSettled.correctCount);
  const zhangsan = screenSawSettled.leaderboard.find((p) => p.id === p1.data.id);
  assert(zhangsan && zhangsan.total_score === 10, "leaderboard score for p1: " + JSON.stringify(zhangsan));
  console.log("settlement broadcast correct ✓", screenSawSettled);

  // 10. REST leaderboard endpoint agrees
  const lbRes = await jsonFetch(`/api/sessions/${sessionId}/leaderboard`);
  const lbZhang = lbRes.data.leaderboard.find((p) => p.id === p1.data.id);
  assert(lbZhang.total_score === 10, "REST leaderboard agrees");
  console.log("REST leaderboard agrees ✓");

  console.log("\nALL SMOKE TESTS PASSED");
  process.exit(0);
}

main().catch((err) => {
  console.error("SMOKE TEST FAILED:", err);
  process.exit(1);
});
