// PartyLive Concurrency & Load Test Harness (docs/SCALE-AND-TESTING.md §3)
// Simulates N concurrent virtual audience clients (default 60) across all 6 stress scenarios:
// 1. Batch join
// 2. Simultaneous quiz answers (atomicity & score consistency)
// 3. Classic match simultaneous submission (unique constraint + idempotency + conflict detection)
// 4. Photo duel claim race (only 1 winner per pair under simultaneous contention)
// 5. Danmaku burst & rate limiting
// 6. Simultaneous lottery atomic staking (real deduction) + weighted no-repeat draw

import { io } from "socket.io-client";
import { pickWinners, sha256Hex } from "../client-shared/lotteryDraw.js";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:33333";
const USER_COUNT = Number(process.env.LOAD_USERS || 60);

const assert = (cond, msg) => {
  if (!cond) throw new Error("ASSERT FAILED: " + msg);
};

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function summarizeLatencies(label, latencies) {
  const s = [...latencies].sort((a, b) => a - b);
  console.log(
    `  [${label}] n=${s.length} | P50=${percentile(s, 50).toFixed(1)}ms | P95=${percentile(s, 95).toFixed(1)}ms | P99=${percentile(s, 99).toFixed(1)}ms`
  );
}

async function api(path, opts = {}) {
  const res = await fetch(BASE_URL + path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path} -> ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

function connectSocket(sessionId, role, participantId, token) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE_URL, { transports: ["websocket"] });
    socket.on("connect", () => {
      socket.emit("session:join", { sessionId, role, participantId, token }, (resp) => {
        if (!resp?.ok) return reject(new Error("join failed: " + JSON.stringify(resp)));
        resolve(socket);
      });
    });
    socket.on("connect_error", reject);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    socket.emit(event, payload, (resp) => {
      resolve({ resp, ms: performance.now() - t0 });
    });
  });
}

async function main() {
  console.log(`\n🚀 PartyLive Load Test (${USER_COUNT} concurrent users) against ${BASE_URL}\n`);

  // Create isolated load-test session
  const created = await api("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ name: `压测活动 (${USER_COUNT}人)` }),
  });
  const sessionId = created.session.id;

  // Create test stages: 1 choice quiz, 1 classic match, 1 photo duel, 1 prize + lottery round
  const quizStage = await api(`/api/sessions/${sessionId}/stages`, {
    method: "POST",
    body: JSON.stringify({
      type: "question",
      question_type: "choice",
      title: "压测选择题",
      options: [{ id: "A", label: "一" }, { id: "B", label: "二" }],
      correct_answer: "B",
      points: 20,
    }),
  });
  const classicStage = await api(`/api/sessions/${sessionId}/stages`, {
    method: "POST",
    body: JSON.stringify({
      type: "game",
      game_subtype: "match_classic",
      title: "压测经典连连看",
      group_count: 6,
    }),
  });
  const duelStage = await api(`/api/sessions/${sessionId}/stages`, {
    method: "POST",
    body: JSON.stringify({
      type: "game",
      game_subtype: "match_photo_duel",
      title: "压测照片抢答",
      pairing_mode: "same_person",
    }),
  });
  const prize = await api(`/api/sessions/${sessionId}/prizes`, {
    method: "POST",
    body: JSON.stringify({ name: "压测一等奖", type: "physical", quantity: 3 }),
  });
  const round = await api(`/api/sessions/${sessionId}/lottery-rounds`, {
    method: "POST",
    body: JSON.stringify({
      title: "压测抽奖轮",
      prize_ids: [prize.prize.id],
      spin_style: "ball_machine",
      quota_per_draw: 2,
      target_winner_count: 3,
      stake_unit_points: 5,
      min_stake_points: 5,
    }),
  });

  const hostSocket = await connectSocket(sessionId, "host");

  // SCENARIO 1: Batch Join
  console.log("1) Batch Join...");
  const joinLat = [];
  const users = await Promise.all(
    Array.from({ length: USER_COUNT }, async (_, i) => {
      const t0 = performance.now();
      const j = await api(`/api/sessions/${sessionId}/join`, {
        method: "POST",
        body: JSON.stringify({ nickname: `压测用户_${i + 1}` }),
      });
      const sock = await connectSocket(sessionId, "audience", j.id, j.token);
      joinLat.push(performance.now() - t0);
      return { id: j.id, token: j.token, socket: sock, idx: i };
    })
  );
  summarizeLatencies("Batch Join", joinLat);
  assert(users.length === USER_COUNT, "All users joined");

  // SCENARIO 2: Simultaneous Quiz Answers
  console.log("2) Simultaneous Quiz Answers...");
  await emitAck(hostSocket, "stage:open", { sessionId, stageId: quizStage.id });
  const ansResults = await Promise.all(
    users.map((u, i) =>
      emitAck(u.socket, "question:answer", {
        sessionId,
        stageId: quizStage.id,
        participantId: u.id,
        answerValue: i % 2 === 0 ? "B" : "A",
        submissionId: `qsub-${u.id}`,
      })
    )
  );
  summarizeLatencies("Quiz Submit", ansResults.map((r) => r.ms));
  const acceptedAns = ansResults.filter((r) => r.resp?.accepted).length;
  assert(acceptedAns === USER_COUNT, `Expected ${USER_COUNT} accepted answers, got ${acceptedAns}`);
  await emitAck(hostSocket, "stage:close", { sessionId, stageId: quizStage.id });
  const settleQ = await emitAck(hostSocket, "stage:settle", { sessionId, stageId: quizStage.id });
  assert(settleQ.resp?.ok && settleQ.resp.summary.correctCount === Math.ceil(USER_COUNT / 2), "Correct count mismatch");
  console.log(`  ✓ Settled quiz: ${settleQ.resp.summary.correctCount}/${USER_COUNT} correct`);

  // SCENARIO 3: Classic Match Simultaneous Submission + Idempotency + Conflict
  console.log("3) Classic Match Simultaneous Submission...");
  await emitAck(hostSocket, "stage:open", { sessionId, stageId: classicStage.id });
  const matchRes = await Promise.all(
    users.map((u, i) =>
      emitAck(u.socket, "game:result:submit", {
        sessionId,
        stageId: classicStage.id,
        participantId: u.id,
        submissionId: `msub-${u.id}`,
        elapsedMs: 12000 + i * 150,
        correctCount: 6,
      })
    )
  );
  summarizeLatencies("Classic Match Submit", matchRes.map((r) => r.ms));
  assert(matchRes.every((r) => r.resp?.ok), "All classic submissions succeeded");
  // Retry same submissionId -> idempotent already_synced
  const idem = await emitAck(users[0].socket, "game:result:submit", {
    sessionId, stageId: classicStage.id, participantId: users[0].id, submissionId: `msub-${users[0].id}`, elapsedMs: 12000, correctCount: 6,
  });
  assert(idem.resp?.status === "already_synced", "Idempotent retry failed");
  // Submit conflicting data -> conflict flagged without overwriting
  const conf = await emitAck(users[0].socket, "game:result:submit", {
    sessionId, stageId: classicStage.id, participantId: users[0].id, submissionId: `msub-conflict`, elapsedMs: 5000, correctCount: 6,
  });
  assert(conf.resp?.conflict === true, "Conflict detection failed");
  await emitAck(hostSocket, "stage:close", { sessionId, stageId: classicStage.id });
  const settleM = await emitAck(hostSocket, "stage:settle", { sessionId, stageId: classicStage.id });
  assert(settleM.resp?.ok && settleM.resp.summary.rankings[0].participant_id === users[0].id, "Fastest player should rank #1");
  console.log("  ✓ Unique constraint, idempotency, conflict preservation, and rank_rewards verified");

  // SCENARIO 4: Photo Duel Atomic Claim Race (All N users race for same pair!)
  console.log("4) Photo Duel Atomic Claim Race...");
  await emitAck(hostSocket, "stage:open", { sessionId, stageId: duelStage.id });
  const stateNow = await api(`/api/sessions/${sessionId}`);
  const firstPairId = stateNow.stageProgress?.pairs?.[0]?.pairId || "pair-1";
  const raceRes = await Promise.all(
    users.map((u) =>
      emitAck(u.socket, "game:claim", {
        sessionId, stageId: duelStage.id, participantId: u.id, pairId: firstPairId, choice: firstPairId,
      })
    )
  );
  summarizeLatencies("Photo Duel Claim Race", raceRes.map((r) => r.ms));
  const winners = raceRes.filter((r) => r.resp?.ok);
  const losers = raceRes.filter((r) => r.resp?.reason === "already_claimed");
  assert(winners.length === 1, `Expected EXACTLY 1 winner for pair ${firstPairId}, got ${winners.length}`);
  assert(losers.length === USER_COUNT - 1, `Expected ${USER_COUNT - 1} already_claimed losers, got ${losers.length}`);
  console.log(`  ✓ Atomic race passed: 1 winner (${winners[0].resp.winner.nickname}), ${losers.length} cleanly rejected`);

  // SCENARIO 5: Danmaku Burst & Throttle
  console.log("5) Danmaku Burst & Per-User Throttle...");
  const dm1 = await Promise.all(
    users.map((u, i) => emitAck(u.socket, "danmaku:submit", { sessionId, participantId: u.id, content: `压测弹幕 #${i}` }))
  );
  summarizeLatencies("Danmaku Burst", dm1.map((r) => r.ms));
  assert(dm1.every((r) => r.resp?.ok), "First danmaku from each user should succeed");
  const dmThrottle = await emitAck(users[0].socket, "danmaku:submit", { sessionId, participantId: users[0].id, content: "连发测试" });
  assert(dmThrottle.resp?.error === "rate_limited", "Danmaku rate limiter should block immediate repeat");
  console.log("  ✓ Burst accepted & immediate repeat throttled");

  // SCENARIO 6: Simultaneous Lottery Atomic Staking & No-Repeat Draws
  console.log("6) Simultaneous Lottery Staking & No-Repeat Draws...");
  // Even-indexed users have >= 20 points from Quiz!
  const eligible = users.filter((_, i) => i % 2 === 0);
  const stakeRes = await Promise.all(
    eligible.map((u) =>
      emitAck(u.socket, "lottery:stake", {
        sessionId, lotteryRoundId: round.round.id, participantId: u.id, stakedPoints: 15,
      })
    )
  );
  summarizeLatencies("Lottery Stake", stakeRes.map((r) => r.ms));
  assert(stakeRes.every((r) => r.resp?.ok && r.resp.addedTickets === 3), "All eligible stakes should succeed");
  // Draw twice (quota_per_draw=2, target=3 -> 2 winners + 1 winner, zero repeats)
  // 结果由大屏决定：这里扮演一块登记过员工令牌的大屏
  const login = await api("/api/staff/login", {
    method: "POST",
    body: JSON.stringify({ username: "admin", password: process.env.ADMIN_PASSWORD || process.env.ADMIN_DEFAULT_PASSWORD || "" }),
  });
  const screenSocket = await connectSocket(sessionId, "screen");
  const ready = await emitAck(screenSocket, "lottery:screen_ready", { token: login.token });
  assert(ready.resp?.ok, "Screen registration should succeed");
  const rejected = await emitAck(users[0].socket, "lottery:draw:played", { lotteryRoundId: round.round.id, drawId: "x" });
  assert(rejected.resp?.ok === false, "Audience must not be able to publish a draw");
  const runDraw = async () => {
    const started = new Promise((resolve) => screenSocket.once("lottery:draw:start", resolve));
    const published = new Promise((resolve) => hostSocket.once("lottery:draw:result", resolve));
    const begin = await emitAck(hostSocket, "lottery:draw", { sessionId, lotteryRoundId: round.round.id, triggeredBy: "host" });
    assert(begin.resp?.ok, "Draw should start: " + JSON.stringify(begin.resp));
    const start = await started;
    await emitAck(screenSocket, "lottery:draw:played", { lotteryRoundId: round.round.id, drawId: start.drawId });
    const result = await published;
    assert(result.newWinners.map((w) => w.id).join() === start.newWinners.map((w) => w.id).join(), "Published winners must match");
    return { resp: { drawResult: result } };
  };
  const d1 = await runDraw();
  const d2 = await runDraw();
  const proof = await api(`/api/sessions/${sessionId}/lottery-rounds/${round.round.id}/verify`);
  for (const d of proof.draws) {
    assert(sha256Hex(d.seed) === d.commitHash, "Seed must match the committed hash");
    assert(pickWinners(d.seed, d.drawIndex, d.pool, d.winnerIds.length).map((w) => w.participant_id).join() === d.winnerIds.join(), "Draw must be reproducible");
  }
  screenSocket.disconnect();
  const allWinnerIds = [...d1.resp.drawResult.newWinners, ...d2.resp.drawResult.newWinners].map((w) => w.id);
  assert(allWinnerIds.length === 3 && new Set(allWinnerIds).size === 3, "Expected 3 unique winners with no repeats");
  assert(d2.resp.drawResult.settled === true, "Round should be settled after 3 winners");
  console.log(`  ✓ Lottery drew 3 unique winners across 2 draws; queue stats:`, (await api("/api/health")).queue);

  // Clean up test session & sockets
  users.forEach((u) => u.socket.disconnect());
  hostSocket.disconnect();
  await api(`/api/sessions/${sessionId}`, { method: "DELETE" });
  console.log("\n✅ ALL LOAD & CONCURRENCY TESTS PASSED!\n");
  process.exit(0);
}

main().catch((err) => {
  console.error("\n❌ LOAD TEST FAILED:", err);
  process.exit(1);
});
