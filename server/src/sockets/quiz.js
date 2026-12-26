import { randomUUID } from "node:crypto";
import db from "../db.js";

// Stage lifecycle: idle -> open -> closed -> settled
// (ready is skipped in this MVP slice: host goes straight idle -> open)

const getSession = db.prepare("SELECT * FROM session WHERE id = ?");
const getStage = db.prepare("SELECT * FROM stage WHERE id = ?");
const listStages = db.prepare(
  "SELECT * FROM stage WHERE session_id = ? ORDER BY order_index ASC"
);
const setSessionCurrentStage = db.prepare(
  "UPDATE session SET current_stage_id = ? WHERE id = ?"
);
const setStageStatus = db.prepare(
  "UPDATE stage SET status = ?, opened_at = COALESCE(opened_at, ?), closed_at = ?, settled_at = ? WHERE id = ?"
);
const countAnswers = db.prepare(
  "SELECT COUNT(*) AS n FROM answer WHERE stage_id = ?"
);
const getAnswer = db.prepare(
  "SELECT * FROM answer WHERE stage_id = ? AND participant_id = ?"
);
const insertAnswer = db.prepare(`
  INSERT INTO answer (id, stage_id, participant_id, submission_id, selected_option_id, is_correct, points_awarded)
  VALUES (@id, @stage_id, @participant_id, @submission_id, @selected_option_id, @is_correct, @points_awarded)
`);
const addParticipantScore = db.prepare(
  "UPDATE participant SET total_score = total_score + ? WHERE id = ?"
);
const topParticipants = db.prepare(`
  SELECT id, display_name, total_score
  FROM participant
  WHERE session_id = ?
  ORDER BY total_score DESC, joined_at ASC
  LIMIT 10
`);
const stageAnswers = db.prepare(`
  SELECT a.*, p.display_name
  FROM answer a JOIN participant p ON p.id = a.participant_id
  WHERE a.stage_id = ?
`);

function roomOf(sessionId) {
  return `session:${sessionId}`;
}

function publicStage(stage) {
  // Never send correct_option_id to clients before settlement.
  const { correct_option_id, ...rest } = stage;
  return { ...rest, options: JSON.parse(stage.options_json) };
}

export function registerQuizHandlers(io, socket) {
  socket.on("session:join", ({ sessionId, role, participantId }, ack) => {
    const session = getSession.get(sessionId);
    if (!session) return ack?.({ ok: false, error: "session_not_found" });
    socket.join(roomOf(sessionId));
    socket.data.sessionId = sessionId;
    socket.data.role = role;
    socket.data.participantId = participantId || null;

    const stages = listStages.all(sessionId);
    const current = session.current_stage_id
      ? stages.find((s) => s.id === session.current_stage_id)
      : null;

    ack?.({
      ok: true,
      session: { id: session.id, name: session.name },
      currentStage:
        current && current.status === "open" ? publicStage(current) : null,
      answeredCount: current ? countAnswers.get(current.id).n : 0,
    });
  });

  socket.on("stage:open", ({ sessionId, stageId }, ack) => {
    const stage = getStage.get(stageId);
    if (!stage || stage.session_id !== sessionId) {
      return ack?.({ ok: false, error: "stage_not_found" });
    }
    if (stage.status === "open") {
      return ack?.({ ok: true }); // already open, idempotent no-op
    }
    if (stage.status !== "idle") {
      return ack?.({ ok: false, error: `cannot_open_from_${stage.status}` });
    }
    const now = new Date().toISOString();
    setStageStatus.run("open", now, null, null, stageId);
    setSessionCurrentStage.run(stageId, sessionId);
    const updated = getStage.get(stageId);
    io.to(roomOf(sessionId)).emit("stage:opened", publicStage(updated));
    ack?.({ ok: true });
  });

  socket.on("stage:close", ({ sessionId, stageId }, ack) => {
    const stage = getStage.get(stageId);
    if (!stage || stage.session_id !== sessionId) {
      return ack?.({ ok: false, error: "stage_not_found" });
    }
    if (stage.status === "closed") return ack?.({ ok: true });
    if (stage.status !== "open") {
      return ack?.({ ok: false, error: `cannot_close_from_${stage.status}` });
    }
    setStageStatus.run("closed", null, new Date().toISOString(), null, stageId);
    io.to(roomOf(sessionId)).emit("stage:closed", { stageId });
    ack?.({ ok: true });
  });

  // "settled is not a final lock" (ARCHITECTURE.md 8.3): can be called again
  // if answers were manually resynced after the first settle. Recomputes from
  // scratch each time rather than trusting a cached total.
  socket.on("stage:settle", ({ sessionId, stageId }, ack) => {
    const stage = getStage.get(stageId);
    if (!stage || stage.session_id !== sessionId) {
      return ack?.({ ok: false, error: "stage_not_found" });
    }
    if (stage.status !== "closed" && stage.status !== "settled") {
      return ack?.({ ok: false, error: `cannot_settle_from_${stage.status}` });
    }

    const answers = stageAnswers.all(stageId);
    const correctCount = answers.filter((a) => a.is_correct).length;

    setStageStatus.run(
      "settled",
      null,
      null,
      new Date().toISOString(),
      stageId
    );

    const leaderboard = topParticipants.all(sessionId);
    io.to(roomOf(sessionId)).emit("stage:settled", {
      stageId,
      correctOptionId: stage.correct_option_id,
      correctCount,
      answeredCount: answers.length,
      leaderboard,
    });
    ack?.({ ok: true });
  });

  socket.on(
    "answer:submit",
    ({ sessionId, stageId, participantId, selectedOptionId, submissionId }, ack) => {
      const stage = getStage.get(stageId);
      if (!stage || stage.session_id !== sessionId) {
        return ack?.({ accepted: false, error: "stage_not_found" });
      }
      if (stage.status !== "open") {
        return ack?.({ accepted: false, error: `stage_not_open (${stage.status})` });
      }

      const existing = getAnswer.get(stageId, participantId);
      if (existing) {
        if (existing.submission_id === submissionId) {
          // Same client retrying (e.g. after a dropped ack) — idempotent success.
          return ack?.({
            accepted: true,
            isCorrect: !!existing.is_correct,
            pointsAwarded: existing.points_awarded,
          });
        }
        // Different answer than what's on record: flagged as a conflict,
        // never silently overwritten (ARCHITECTURE.md 8.1/8.2).
        return ack?.({
          accepted: false,
          conflict: true,
          existingSelectedOptionId: existing.selected_option_id,
        });
      }

      const isCorrect = selectedOptionId === stage.correct_option_id;
      const pointsAwarded = isCorrect ? stage.correct_points : 0;

      insertAnswer.run({
        id: randomUUID(),
        stage_id: stageId,
        participant_id: participantId,
        submission_id: submissionId,
        selected_option_id: selectedOptionId,
        is_correct: isCorrect ? 1 : 0,
        points_awarded: pointsAwarded,
      });
      if (pointsAwarded > 0) {
        addParticipantScore.run(pointsAwarded, participantId);
      }

      io.to(roomOf(sessionId)).emit("answer:progress", {
        stageId,
        answeredCount: countAnswers.get(stageId).n,
      });

      ack?.({ accepted: true, isCorrect, pointsAwarded });
    }
  );
}
