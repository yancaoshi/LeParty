import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "leparty-rules-test-"));
process.env.PARTYLIVE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.PARTYLIVE_UPLOADS_DIR = path.join(tmpDir, "uploads");

const { default: db } = await import("../src/db.js");
const {
  createSessionWithDefaults,
  formatStage,
  getParticipantOtherWonRounds,
  getParticipantScoreLedger,
  recordScoreChange,
  replayRepeatableStage,
  settleStageInDb,
  stakeLotteryInDb,
  withdrawLotteryStakeInDb,
} = await import("../src/services/sessionService.js");

function createParticipant(sessionId, name, seqNo, totalScore = 0, status = "active") {
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO participant (id, session_id, seq_no, nickname, avatar, token, status, total_score)
    VALUES (?, ?, ?, ?, '😊', ?, ?, ?)
  `).run(id, sessionId, seqNo, name, crypto.randomUUID(), status, totalScore);
  return id;
}

function getScore(pid) {
  return db.prepare("SELECT total_score FROM participant WHERE id = ?").get(pid).total_score;
}

function createChoiceStage(sessionId, opts = {}) {
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO stage (
      id, session_id, order_index, type, title, status,
      question_type, question_text, options_json, correct_answer,
      time_limit_sec, points, hide_options_until_open, repeatable, round_no
    ) VALUES (?, ?, ?, 'question', ?, ?, ?, ?, ?, ?, 30, ?, ?, ?, 1)
  `).run(
    id,
    sessionId,
    opts.orderIndex ?? 1,
    opts.title ?? "测试选择题",
    opts.status ?? "ready",
    opts.questionType ?? "choice",
    opts.questionText ?? "测试题干",
    JSON.stringify(opts.options ?? [{ id: "A", label: "选项A" }, { id: "B", label: "选项B" }]),
    opts.correctAnswer ?? "A",
    opts.points ?? 20,
    opts.hideOptionsUntilOpen ? 1 : 0,
    opts.repeatable ? 1 : 0
  );
  return id;
}

function submitAnswer(stageId, participantId, value) {
  db.prepare(`
    INSERT INTO answer (id, stage_id, participant_id, submission_id, answer_value, is_correct, score_awarded, latency_ms)
    VALUES (?, ?, ?, ?, ?, 0, 0, 800)
  `).run(crypto.randomUUID(), stageId, participantId, crypto.randomUUID(), value);
}

function createLotteryRound(sessionId, opts = {}) {
  const prizeId = crypto.randomUUID();
  db.prepare("INSERT INTO prize (id, session_id, name, type, points_value, quantity) VALUES (?, ?, ?, 'physical', 0, 5)").run(
    prizeId,
    sessionId,
    opts.prizeName ?? "测试奖品"
  );
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO lottery_round (
      id, session_id, title, prize_ids_json, spin_target, spin_style,
      quota_per_draw, target_winner_count, stake_unit_points, min_stake_points,
      max_tickets_per_person, status
    ) VALUES (?, ?, ?, ?, 'people', 'ball_machine', 1, 3, ?, ?, ?, ?)
  `).run(
    id,
    sessionId,
    opts.title ?? "测试抽奖轮",
    JSON.stringify([prizeId]),
    opts.stakeUnitPoints ?? 10,
    opts.minStakePoints ?? (opts.stakeUnitPoints ?? 10),
    opts.maxTicketsPerPerson ?? 0,
    opts.status ?? "open"
  );
  return id;
}

describe("Hide options, Repeatable stages, Score ledger & Lottery rules", () => {
  after(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("persists and formats hide_options_until_open, repeatable, and round_no cleanly", () => {
    const session = createSessionWithDefaults("开关字段测试");
    const s1 = createChoiceStage(session.id, {
      title: "先露题干后露选项",
      hideOptionsUntilOpen: true,
      repeatable: true,
      status: "ready",
    });
    const s2 = createChoiceStage(session.id, {
      orderIndex: 2,
      title: "常规单局题",
      hideOptionsUntilOpen: false,
      repeatable: false,
      status: "ready",
    });

    const f1 = formatStage(db.prepare("SELECT * FROM stage WHERE id = ?").get(s1), { includeSecret: false });
    const f2 = formatStage(db.prepare("SELECT * FROM stage WHERE id = ?").get(s2), { includeSecret: false });

    assert.equal(f1.hide_options_until_open, true);
    assert.equal(f1.repeatable, true);
    assert.equal(f1.round_no, 1);
    assert.equal(f1.correct_answer, undefined);

    assert.equal(f2.hide_options_until_open, false);
    assert.equal(f2.repeatable, false);
    assert.equal(f2.round_no, 1);
  });

  it("blocks replay on non-repeatable stage and preserves scores + increments round_no on repeatable stage", () => {
    const session = createSessionWithDefaults("可重复答题测试");
    const alice = createParticipant(session.id, "林晓", 1, 0);
    const bob = createParticipant(session.id, "张明", 2, 0);

    const fixedStage = createChoiceStage(session.id, {
      orderIndex: 1,
      title: "一次性题",
      repeatable: false,
      status: "settled",
    });
    assert.throws(() => replayRepeatableStage(fixedStage), /stage_not_repeatable/);

    const repStage = createChoiceStage(session.id, {
      orderIndex: 2,
      title: "随机快问快答",
      repeatable: true,
      status: "open",
      correctAnswer: "A",
      points: 20,
    });

    // Round 1: Alice right (+20), Bob wrong (0)
    submitAnswer(repStage, alice, "A");
    submitAnswer(repStage, bob, "B");
    settleStageInDb(repStage);
    assert.equal(getScore(alice), 20);
    assert.equal(getScore(bob), 0);

    // Replay -> Round 2
    const replayed = replayRepeatableStage(repStage);
    assert.equal(replayed.status, "open");
    assert.equal(replayed.round_no, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM answer WHERE stage_id = ?").get(repStage).n, 0);
    // Scores from Round 1 are preserved
    assert.equal(getScore(alice), 20);
    assert.equal(getScore(bob), 0);

    // Round 2: Both Alice and Bob answer right (+20 each)
    submitAnswer(repStage, alice, "A");
    submitAnswer(repStage, bob, "A");
    settleStageInDb(repStage);
    assert.equal(getScore(alice), 40);
    assert.equal(getScore(bob), 20);

    // Ledger reflects both rounds distinctly with (第 2 局)
    const aliceLedger = getParticipantScoreLedger(session.id, alice);
    assert.equal(aliceLedger.length, 2);
    assert.equal(aliceLedger[0].delta, 20);
    assert.equal(aliceLedger[0].balance_after, 40);
    assert.equal(aliceLedger[0].round_no, 2);
    assert.match(aliceLedger[0].reason, /第 2 局/);
    assert.equal(aliceLedger[1].delta, 20);
    assert.equal(aliceLedger[1].balance_after, 20);
    assert.equal(aliceLedger[1].round_no, 1);
  });

  it("records transparent score_ledger entries for stage settlements, manual awards, and keeps balance_after accurate", () => {
    const session = createSessionWithDefaults("积分明细台账测试");
    const a = createParticipant(session.id, "陈思", 1, 10);
    const b = createParticipant(session.id, "王磊", 2, 10);

    // Mutual pick settlement
    const mpId = createChoiceStage(session.id, {
      orderIndex: 1,
      title: "心有灵犀搭档",
      questionType: "mutual_pick",
      correctAnswer: "",
      status: "open",
      points: 25,
    });
    submitAnswer(mpId, a, b);
    submitAnswer(mpId, b, a);
    settleStageInDb(mpId);

    // Host manual award
    recordScoreChange({
      sessionId: session.id,
      participantId: a,
      stageId: mpId,
      sourceType: "host_award",
      delta: 15,
      reason: "主持人现场加分（模仿太像了）",
    });

    // Admin adjustment (-5)
    recordScoreChange({
      sessionId: session.id,
      participantId: a,
      sourceType: "admin_adjust",
      delta: -5,
      reason: "管理员手动调分（录入纠错）",
    });

    assert.equal(getScore(a), 45); // 10 + 25 + 15 - 5
    const ledger = getParticipantScoreLedger(session.id, a);
    assert.equal(ledger.length, 3);
    // Ordered newest first
    assert.equal(ledger[0].source_type, "admin_adjust");
    assert.equal(ledger[0].delta, -5);
    assert.equal(ledger[0].balance_after, 45);
    assert.equal(ledger[1].source_type, "host_award");
    assert.equal(ledger[1].delta, 15);
    assert.equal(ledger[1].balance_after, 50);
    assert.equal(ledger[2].source_type, "stage");
    assert.equal(ledger[2].delta, 25);
    assert.equal(ledger[2].balance_after, 35);
    assert.match(ledger[2].reason, /心有灵犀/);
  });

  it("enforces max_tickets_per_person cap, supports pre-draw withdrawal with ledger refund, and blocks withdrawal after draw", () => {
    const session = createSessionWithDefaults("付费抽奖限额与撤回测试");
    const player = createParticipant(session.id, "周航", 1, 200);
    const roundId = createLotteryRound(session.id, {
      title: "二等奖 · 智能手表",
      stakeUnitPoints: 20,
      minStakePoints: 20,
      maxTicketsPerPerson: 3,
      status: "open",
    });

    // Stake 2 tickets (40 pts)
    const r1 = stakeLotteryInDb({ sessionId: session.id, lotteryRoundId: roundId, participantId: player, stakedPoints: 40 });
    assert.equal(r1.addedTickets, 2);
    assert.equal(r1.deductedPoints, 40);
    assert.equal(getScore(player), 160);

    // Stake 1 more ticket (20 pts) -> total 3 tickets (at cap)
    const r2 = stakeLotteryInDb({ sessionId: session.id, lotteryRoundId: roundId, participantId: player, stakedPoints: 20 });
    assert.equal(r2.addedTickets, 1);
    assert.equal(getScore(player), 140);

    // Attempting 4th ticket must be rejected
    assert.throws(
      () => stakeLotteryInDb({ sessionId: session.id, lotteryRoundId: roundId, participantId: player, stakedPoints: 20 }),
      /最多押 3 份/
    );
    assert.equal(getScore(player), 140);

    // Withdraw before any draw -> refunds all 60 pts & allows re-staking
    const w = withdrawLotteryStakeInDb({ sessionId: session.id, lotteryRoundId: roundId, participantId: player });
    assert.equal(w.refundedPoints, 60);
    assert.equal(w.withdrawnTickets, 3);
    assert.equal(getScore(player), 200);

    const ledger = getParticipantScoreLedger(session.id, player);
    assert.equal(ledger[0].source_type, "lottery_withdraw");
    assert.equal(ledger[0].delta, 60);
    assert.equal(ledger[0].balance_after, 200);

    // Re-stake 1 ticket (20 pts), then simulate a draw occurring
    stakeLotteryInDb({ sessionId: session.id, lotteryRoundId: roundId, participantId: player, stakedPoints: 20 });
    assert.equal(getScore(player), 180);

    db.prepare(`
      INSERT INTO lottery_draw (id, lottery_round_id, draw_index, winner_participant_ids_json, random_seed)
      VALUES (?, ?, 1, ?, 'seed-1')
    `).run(crypto.randomUUID(), roundId, JSON.stringify(["someone-else"]));

    // Withdrawal MUST be blocked once draws exist
    assert.throws(
      () => withdrawLotteryStakeInDb({ sessionId: session.id, lotteryRoundId: roundId, participantId: player }),
      /已经开抽/
    );
    assert.equal(getScore(player), 180);
  });

  it("supports 0-point free lottery rounds (1 ticket per person, 0 deduction) and distinguishes same-round block vs cross-round notice", () => {
    const session = createSessionWithDefaults("零分免费抽奖与跨轮提醒测试");
    const zeroScoreUser = createParticipant(session.id, "赵敏", 1, 0);
    const freeRound = createLotteryRound(session.id, {
      title: "阳光普照 · 免费抽",
      stakeUnitPoints: 0,
      minStakePoints: 0,
      maxTicketsPerPerson: 1,
      status: "open",
    });

    // 0-score participant can join free round with 0 deduction
    const joined = stakeLotteryInDb({
      sessionId: session.id,
      lotteryRoundId: freeRound,
      participantId: zeroScoreUser,
      stakedPoints: 0,
    });
    assert.equal(joined.addedTickets, 1);
    assert.equal(joined.deductedPoints, 0);
    assert.equal(joined.round.is_free, true);
    assert.equal(joined.round.can_withdraw, true);
    assert.equal(getScore(zeroScoreUser), 0);

    // Second free entry must be blocked
    assert.throws(
      () => stakeLotteryInDb({ sessionId: session.id, lotteryRoundId: freeRound, participantId: zeroScoreUser, stakedPoints: 0 }),
      /每人限领 1 份/
    );

    // Simulate zeroScoreUser winning freeRound
    db.prepare(`
      INSERT INTO lottery_draw (id, lottery_round_id, draw_index, winner_participant_ids_json, random_seed)
      VALUES (?, ?, 1, ?, 'seed-2')
    `).run(crypto.randomUUID(), freeRound, JSON.stringify([zeroScoreUser]));

    // Same-round repeat stake is strictly blocked
    assert.throws(
      () => stakeLotteryInDb({ sessionId: session.id, lotteryRoundId: freeRound, participantId: zeroScoreUser, stakedPoints: 0 }),
      /本轮已中奖/
    );

    // Cross-round: create a second round, give user 50 pts -> allowed to stake, and otherWonRounds reports the first round
    recordScoreChange({
      sessionId: session.id,
      participantId: zeroScoreUser,
      sourceType: "host_award",
      delta: 50,
      reason: "测试加分",
    });
    const secondRound = createLotteryRound(session.id, {
      title: "一等奖 · 终极大奖",
      stakeUnitPoints: 10,
      minStakePoints: 10,
      maxTicketsPerPerson: 3,
      status: "open",
    });

    const wonOther = getParticipantOtherWonRounds(session.id, zeroScoreUser, secondRound);
    assert.equal(wonOther.length, 1);
    assert.equal(wonOther[0].id, freeRound);

    const crossStake = stakeLotteryInDb({
      sessionId: session.id,
      lotteryRoundId: secondRound,
      participantId: zeroScoreUser,
      stakedPoints: 20,
    });
    assert.equal(crossStake.addedTickets, 2);
    assert.equal(crossStake.otherWonRounds.length, 1);
    assert.equal(crossStake.otherWonRounds[0].title, "阳光普照 · 免费抽");
    assert.equal(getScore(zeroScoreUser), 30);
  });
});
