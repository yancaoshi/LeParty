import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Isolate DB and uploads in a temp directory BEFORE importing server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "leparty-majority-test-"));
process.env.PARTYLIVE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.PARTYLIVE_UPLOADS_DIR = path.join(tmpDir, "uploads");

const { default: db } = await import("../src/db.js");
const {
  createSessionWithDefaults,
  formatStage,
  getStageProgress,
  seedRehearsalDemoData,
  settleStageInDb,
} = await import("../src/services/sessionService.js");

function createParticipant(sessionId, name, seqNo) {
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO participant (id, session_id, seq_no, nickname, avatar, token, status, total_score)
    VALUES (?, ?, ?, ?, '😊', ?, 'active', 0)
  `).run(id, sessionId, seqNo, name, crypto.randomUUID());
  return id;
}

function createMajorityStage(sessionId, points = 20) {
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO stage (id, session_id, order_index, type, title, status, question_type, question_text, options_json, correct_answer, time_limit_sec, points)
    VALUES (?, ?, 1, 'question', '多数派测试题', 'open', 'majority_choice', '下次去哪玩？', ?, '', 30, ?)
  `).run(
    id,
    sessionId,
    JSON.stringify([
      { id: "A", label: "海边" },
      { id: "B", label: "温泉" },
      { id: "C", label: "露营" },
      { id: "D", label: "轰趴" },
    ]),
    points
  );
  return id;
}

function submitAnswer(stageId, participantId, val) {
  db.prepare(`
    INSERT INTO answer (id, stage_id, participant_id, submission_id, answer_value, is_correct, score_awarded, latency_ms)
    VALUES (?, ?, ?, ?, ?, 0, 0, 1200)
  `).run(crypto.randomUUID(), stageId, participantId, crypto.randomUUID(), val);
}

function getScore(participantId) {
  return db.prepare("SELECT total_score FROM participant WHERE id = ?").get(participantId).total_score;
}

describe("Majority Choice Question (多数派获胜题)", () => {
  after(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("hides per-option vote breakdown while open, and awards points to single majority winner on settle", () => {
    const session = createSessionWithDefaults("多数派单赢测试");
    const p1 = createParticipant(session.id, "甲", 1);
    const p2 = createParticipant(session.id, "乙", 2);
    const p3 = createParticipant(session.id, "丙", 3);
    const p4 = createParticipant(session.id, "丁", 4);
    const p5 = createParticipant(session.id, "戊", 5);
    const stageId = createMajorityStage(session.id, 20);

    submitAnswer(stageId, p1, "B");
    submitAnswer(stageId, p2, "B");
    submitAnswer(stageId, p3, "B");
    submitAnswer(stageId, p4, "A");
    submitAnswer(stageId, p5, "C");

    // While open, progress MUST NOT expose optionCounts or winningOptions
    const openRow = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
    const openProg = getStageProgress(openRow);
    assert.equal(openProg.completedCount, 5);
    assert.equal(openProg.optionCounts, undefined);
    assert.equal(openProg.winningOptions, undefined);

    // Settle
    const summary = settleStageInDb(stageId);
    assert.equal(summary.question_type, "majority_choice");
    assert.deepEqual(summary.winningOptions, ["B"]);
    assert.equal(summary.isTie, false);
    assert.deepEqual(summary.optionCounts, { A: 1, B: 3, C: 1, D: 0 });
    assert.equal(summary.correctCount, 3);
    assert.equal(summary.answeredCount, 5);

    // Scores awarded strictly to B voters
    assert.equal(getScore(p1), 20);
    assert.equal(getScore(p2), 20);
    assert.equal(getScore(p3), 20);
    assert.equal(getScore(p4), 0);
    assert.equal(getScore(p5), 0);

    // After settle, formatStage and getStageProgress expose full results for page refresh
    const settledRow = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
    const formatted = formatStage(settledRow, { includeSecret: false });
    assert.deepEqual(formatted.winning_options, ["B"]);
    const settledProg = getStageProgress(settledRow);
    assert.deepEqual(settledProg.optionCounts, { A: 1, B: 3, C: 1, D: 0 });
    assert.deepEqual(settledProg.winningOptions, ["B"]);
  });

  it("awards points to ALL tied first-place options when there is a tie", () => {
    const session = createSessionWithDefaults("多数派并列第一测试");
    const p1 = createParticipant(session.id, "一", 1);
    const p2 = createParticipant(session.id, "二", 2);
    const p3 = createParticipant(session.id, "三", 3);
    const p4 = createParticipant(session.id, "四", 4);
    const p5 = createParticipant(session.id, "五", 5);
    const stageId = createMajorityStage(session.id, 15);

    submitAnswer(stageId, p1, "A");
    submitAnswer(stageId, p2, "A");
    submitAnswer(stageId, p3, "C");
    submitAnswer(stageId, p4, "C");
    submitAnswer(stageId, p5, "B");

    const summary = settleStageInDb(stageId);
    assert.deepEqual(summary.winningOptions, ["A", "C"]);
    assert.equal(summary.isTie, true);
    assert.equal(summary.correctCount, 4);
    assert.deepEqual(summary.optionCounts, { A: 2, B: 1, C: 2, D: 0 });

    assert.equal(getScore(p1), 15);
    assert.equal(getScore(p2), 15);
    assert.equal(getScore(p3), 15);
    assert.equal(getScore(p4), 15);
    assert.equal(getScore(p5), 0);
  });

  it("reconciles scores idempotently if a late sync shifts the majority before finalize", () => {
    const session = createSessionWithDefaults("多数派迟到补传重算测试");
    const p1 = createParticipant(session.id, "A1", 1);
    const p2 = createParticipant(session.id, "A2", 2);
    const p3 = createParticipant(session.id, "B1", 3);
    const p4 = createParticipant(session.id, "B2", 4);
    const p5 = createParticipant(session.id, "B3迟到", 5);
    const stageId = createMajorityStage(session.id, 30);

    submitAnswer(stageId, p1, "A");
    submitAnswer(stageId, p2, "A");
    submitAnswer(stageId, p3, "B");
    submitAnswer(stageId, p4, "B");

    // First settle: 2 vs 2 tie -> all 4 get +30
    const s1 = settleStageInDb(stageId);
    assert.deepEqual(s1.winningOptions, ["A", "B"]);
    assert.equal(getScore(p1), 30);
    assert.equal(getScore(p3), 30);

    // Re-settling with no changes does NOT double-award
    settleStageInDb(stageId);
    assert.equal(getScore(p1), 30);
    assert.equal(getScore(p3), 30);

    // Late sync for B breaks tie (B=3, A=2): A voters reversed to 0, B voters all have 30
    submitAnswer(stageId, p5, "B");
    const s2 = settleStageInDb(stageId);
    assert.deepEqual(s2.winningOptions, ["B"]);
    assert.equal(s2.isTie, false);
    assert.equal(getScore(p1), 0);
    assert.equal(getScore(p2), 0);
    assert.equal(getScore(p3), 30);
    assert.equal(getScore(p4), 30);
    assert.equal(getScore(p5), 30);
  });

  it("handles zero answers cleanly without errors", () => {
    const session = createSessionWithDefaults("多数派无人作答测试");
    const stageId = createMajorityStage(session.id, 20);
    const summary = settleStageInDb(stageId);
    assert.deepEqual(summary.winningOptions, []);
    assert.equal(summary.answeredCount, 0);
    assert.equal(summary.correctCount, 0);
  });

  it("includes a sample majority_choice stage in seedRehearsalDemoData", () => {
    const session = createSessionWithDefaults("演练数据多数派校验");
    const state = seedRehearsalDemoData(session.id);
    const maj = state.stages.find((s) => s.question_type === "majority_choice");
    assert.ok(maj, "demo seed should include a majority_choice stage");
    assert.equal(maj.options.length, 4);
    assert.equal(maj.correct_answer, "");
  });
});
