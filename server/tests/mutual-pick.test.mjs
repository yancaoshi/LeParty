import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "leparty-mutual-test-"));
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

function createMutualStage(sessionId, theme = "如果流落荒岛，你最想带谁一起？", points = 25) {
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO stage (id, session_id, order_index, type, title, status, question_type, question_text, options_json, correct_answer, time_limit_sec, points)
    VALUES (?, ?, 1, 'question', ?, 'open', 'mutual_pick', ?, '[]', '', 45, ?)
  `).run(id, sessionId, theme, theme, points);
  return id;
}

function submitPick(stageId, participantId, targetId) {
  db.prepare(`
    INSERT INTO answer (id, stage_id, participant_id, submission_id, answer_value, is_correct, score_awarded, latency_ms)
    VALUES (?, ?, ?, ?, ?, 0, 0, 1000)
  `).run(crypto.randomUUID(), stageId, participantId, crypto.randomUUID(), targetId);
}

function getScore(pid) {
  return db.prepare("SELECT total_score FROM participant WHERE id = ?").get(pid).total_score;
}

describe("Mutual Pick (心有灵犀双向选择)", () => {
  after(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("matches only mutual pairs, strictly hides one-way picks, and awards points to both partners", () => {
    const session = createSessionWithDefaults("心有灵犀基础测试");
    const a = createParticipant(session.id, "林晓", 1);
    const b = createParticipant(session.id, "张明", 2);
    const c = createParticipant(session.id, "王磊", 3);
    const d = createParticipant(session.id, "陈思", 4);
    const e = createParticipant(session.id, "周航", 5);
    const stageId = createMutualStage(session.id, "默契搭档", 25);

    // A <-> B (mutual!)
    submitPick(stageId, a, b);
    submitPick(stageId, b, a);
    // C -> D -> E (all one-way, no mutual match!)
    submitPick(stageId, c, d);
    submitPick(stageId, d, e);
    // E -> E (self-pick even if inserted directly must never match)
    submitPick(stageId, e, e);

    // While open, progress MUST NOT expose any picks or matchedPairs
    const openRow = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
    const openProg = getStageProgress(openRow);
    assert.equal(openProg.completedCount, 5);
    assert.equal(openProg.matchedPairs, undefined);
    for (const r of openProg.recentCompleted) {
      assert.equal(r.answer_value, undefined);
    }

    // Settle
    const summary = settleStageInDb(stageId);
    assert.equal(summary.question_type, "mutual_pick");
    assert.equal(summary.matchedPairCount, 1);
    assert.equal(summary.matchedParticipantCount, 2);
    assert.equal(summary.matchedPairs.length, 1);

    const pairIds = [summary.matchedPairs[0].a.id, summary.matchedPairs[0].b.id].sort();
    assert.deepEqual(pairIds, [a, b].sort());

    // Only A and B get +25; C, D, E get 0 and never appear in matchedPairs
    assert.equal(getScore(a), 25);
    assert.equal(getScore(b), 25);
    assert.equal(getScore(c), 0);
    assert.equal(getScore(d), 0);
    assert.equal(getScore(e), 0);

    // Refreshing after settle exposes ONLY matchedPairs
    const settledRow = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
    const pub = formatStage(settledRow, { includeSecret: false });
    assert.equal(pub.matched_pairs.length, 1);
    const settledProg = getStageProgress(settledRow);
    assert.equal(settledProg.matchedPairs.length, 1);
  });

  it("handles zero mutual matches cleanly (all one-way picks stay hidden)", () => {
    const session = createSessionWithDefaults("心有灵犀零配对测试");
    const a = createParticipant(session.id, "甲", 1);
    const b = createParticipant(session.id, "乙", 2);
    const c = createParticipant(session.id, "丙", 3);
    const stageId = createMutualStage(session.id, "荒岛搭档", 20);

    submitPick(stageId, a, b);
    submitPick(stageId, b, c);
    submitPick(stageId, c, a);

    const summary = settleStageInDb(stageId);
    assert.equal(summary.matchedPairCount, 0);
    assert.deepEqual(summary.matchedPairs, []);
    assert.equal(getScore(a), 0);
    assert.equal(getScore(b), 0);
    assert.equal(getScore(c), 0);
  });

  it("reconciles scores idempotently on late sync forming a new mutual pair", () => {
    const session = createSessionWithDefaults("心有灵犀迟到补传测试");
    const a = createParticipant(session.id, "小A", 1);
    const b = createParticipant(session.id, "小B", 2);
    const stageId = createMutualStage(session.id, "默契考验", 30);

    submitPick(stageId, a, b);
    const s1 = settleStageInDb(stageId);
    assert.equal(s1.matchedPairCount, 0);
    assert.equal(getScore(a), 0);
    assert.equal(getScore(b), 0);

    // Late sync from B picking A -> now mutual!
    submitPick(stageId, b, a);
    const s2 = settleStageInDb(stageId);
    assert.equal(s2.matchedPairCount, 1);
    assert.equal(getScore(a), 30);
    assert.equal(getScore(b), 30);

    // Re-settling does NOT double-award
    settleStageInDb(stageId);
    assert.equal(getScore(a), 30);
    assert.equal(getScore(b), 30);
  });

  it("includes a sample mutual_pick stage in seedRehearsalDemoData", () => {
    const session = createSessionWithDefaults("演练数据心有灵犀校验");
    const state = seedRehearsalDemoData(session.id);
    const mp = state.stages.find((s) => s.question_type === "mutual_pick");
    assert.ok(mp, "demo seed should include a mutual_pick stage");
    assert.equal(mp.correct_answer, "");
  });
});
