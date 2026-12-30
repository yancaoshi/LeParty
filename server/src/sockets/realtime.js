import crypto from "node:crypto";
import { saveAmbientConfig } from "../services/ambient.js";
import { campfireView, controlCampfire, tapCampfire } from "../services/campfire.js";
import { pickWinners, sha256Hex } from "../../../client-shared/lotteryDraw.js";
import { revealDraw, revealLeftovers } from "../services/lotteryReveal.js";
import { pendingDraws } from "../lotteryPending.js";
import { MATCH_PRESETS, matchPreset } from "../../../client-shared/matchGame.js";
import db from "../db.js";
import { writeQueue } from "../writeQueue.js";
import {
  checkAnswerCorrect,
  computeLeaderboard,
  formatStage,
  getFullSessionState,
  getPhotoDuelPairs,
  getStageProgress,
  ensureNextSeed,
  hydrateLotteryRound,
  recordScoreChange,
  replayRepeatableStage,
  safeJsonParse,
  settleStageInDb,
  stakeLotteryInDb,
  withdrawLotteryStakeInDb,
} from "../services/sessionService.js";

// Per-participant danmaku throttle timestamps (in-memory, fast)
const lastDanmakuAt = new Map();

function roomOf(sessionId) {
  return `session:${sessionId}`;
}

// 作答 / 交卷进度只有大屏和主持人端需要；发给全部观众会让流量按人数平方增长
function progressRooms(sessionId) {
  return [`${roomOf(sessionId)}:screen`, `${roomOf(sessionId)}:host`];
}

function resolveParticipant(sessionId, participantId, token) {
  if (token) {
    const byToken = db.prepare("SELECT * FROM participant WHERE session_id = ? AND token = ?").get(sessionId, token);
    if (byToken) return byToken;
  }
  if (participantId) {
    return db.prepare("SELECT * FROM participant WHERE session_id = ? AND id = ?").get(sessionId, participantId);
  }
  return null;
}

function broadcastLeaderboard(io, sessionId) {
  const lb = computeLeaderboard(sessionId);
  const session = db.prepare("SELECT leaderboard_mode FROM session WHERE id = ?").get(sessionId);
  io.to(roomOf(sessionId)).emit("leaderboard:updated", {
    mode: session?.leaderboard_mode || "individual",
    leaderboard: lb,
    hostTop10: lb.individual.slice(0, 10),
  });
}

let leftoversRevealed = false;

// 篝火：状态变化发给所有人；热度进度只发大屏和主持端，且最多每 200ms 一次
const campfireTimers = new Map();
function pushCampfireProgress(io, sessionId) {
  if (campfireTimers.has(sessionId)) return;
  campfireTimers.set(sessionId, setTimeout(() => {
    campfireTimers.delete(sessionId);
    io.to(progressRooms(sessionId)).emit("campfire:update", campfireView(sessionId));
  }, 200));
}
function broadcastCampfire(io, sessionId) {
  const view = campfireView(sessionId);
  io.to(roomOf(sessionId)).emit("campfire:status", { status: view.status });
  io.to(progressRooms(sessionId)).emit("campfire:update", view);
}
function resetCampfire(io, sessionId) {
  if (campfireView(sessionId).status === "idle") return;
  controlCampfire(sessionId, "reset");
  broadcastCampfire(io, sessionId);
}

export function registerRealtimeHandlers(io, socket) {
  if (!leftoversRevealed) {
    leftoversRevealed = true;
    revealLeftovers();
  }
  // ==================== SESSION JOIN & HEARTBEAT ====================
  socket.on("session:join", ({ sessionId, role = "audience", token, participantId } = {}, ack) => {
    const session = db.prepare("SELECT * FROM session WHERE id = ?").get(sessionId);
    if (!session) return ack?.({ ok: false, error: "session_not_found" });

    socket.join(roomOf(sessionId));
    socket.join(`${roomOf(sessionId)}:${role}`);
    socket.data.sessionId = sessionId;
    socket.data.role = role;

    let me = null;
    if (role === "audience") {
      me = resolveParticipant(sessionId, participantId, token);
      if (me) {
        socket.data.participantId = me.id;
        db.prepare("UPDATE participant SET last_seen_at = datetime('now') WHERE id = ?").run(me.id);
      }
    }

    const includeSecret = role === "admin" || role === "host";
    const fullState = getFullSessionState(sessionId, { includeSecret });
    ack?.({
      ok: true,
      ...fullState,
      me,
      answeredCount: fullState?.stageProgress?.completedCount || 0,
    });
  });

  socket.on("participant:heartbeat", ({ sessionId, participantId, token } = {}) => {
    const p = resolveParticipant(sessionId, participantId, token);
    if (p) {
      db.prepare("UPDATE participant SET last_seen_at = datetime('now') WHERE id = ?").run(p.id);
    }
  });

  // ==================== STAGE LIFECYCLE ====================
  socket.on("stage:select", async ({ sessionId, stageId } = {}, ack) => {
    try {
      const result = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) throw new Error("stage_not_found");
        if (stage.status === "idle") {
          db.prepare("UPDATE stage SET status = 'ready' WHERE id = ?").run(stageId);
        }
        const lotteryRoundId = stage.type === "lottery" ? stage.lottery_round_id : null;
        db.prepare("UPDATE session SET current_stage_id = ?, current_lottery_round_id = ?, screen_view_override = '' WHERE id = ?").run(
          stageId,
          lotteryRoundId,
          sessionId
        );
        return db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
      });

      const pubStage = formatStage(result, { includeSecret: false });
      const progress = getStageProgress(result);
      io.to(roomOf(sessionId)).emit("stage:change", {
        stage: pubStage,
        stageProgress: progress,
        currentLotteryRound: result.type === "lottery" && result.lottery_round_id
          ? hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(result.lottery_round_id))
          : null,
      });
      ack?.({ ok: true, stage: formatStage(result, { includeSecret: true }), stageProgress: progress });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // 主持人开始前设置限时配对：组数 / 时长（分值与上限只在管理端设置）
  socket.on("game:config", async ({ sessionId, stageId, pairs, timeLimitSec } = {}, ack) => {
    try {
      const updated = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage || stage.type !== "game" || stage.game_subtype !== "match_classic") throw new Error("invalid_stage");
        if (stage.finalized || !["idle", "ready", "settled"].includes(stage.status)) throw new Error("游戏开始后不能修改设置");
        const lv = MATCH_PRESETS.find((p) => p.pairs === Number(pairs)) || matchPreset(stage.group_count);
        const seconds = Math.min(900, Math.max(10, Math.round(Number(timeLimitSec) || lv.seconds)));
        db.prepare("UPDATE stage SET group_count = ?, time_limit_sec = ? WHERE id = ?").run(lv.pairs, seconds, stageId);
        return db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
      });
      io.to(roomOf(sessionId)).emit("stage:change", { stage: formatStage(updated, { includeSecret: false }), stageProgress: getStageProgress(updated) });
      ack?.({ ok: true });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("stage:open", async ({ sessionId, stageId } = {}, ack) => {
    resetCampfire(io, sessionId); // 开始环节时收起添柴按钮
    try {
      const updated = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) throw new Error("stage_not_found");
        if (stage.finalized) throw new Error("stage_finalized");
        if (stage.status === "open") return stage;
        // 限时配对结束后再点「开始」= 新的一局：上一局未结算的先结算，积分累加
        if (stage.type === "game" && stage.game_subtype === "match_classic" && ["closed", "settled"].includes(stage.status)) {
          if (stage.status === "closed") settleStageInDb(stageId);
          return replayRepeatableStage(stageId, { force: true });
        }
        if (!["idle", "ready", "closed"].includes(stage.status)) {
          throw new Error(`cannot_open_from_${stage.status}`);
        }
        const now = new Date().toISOString();
        db.prepare("UPDATE stage SET status = 'open', opened_at = COALESCE(opened_at, ?), closed_at = NULL WHERE id = ?").run(now, stageId);
        const lotteryRoundId = stage.type === "lottery" ? stage.lottery_round_id : null;
        if (lotteryRoundId) {
          db.prepare("UPDATE lottery_round SET status = 'open' WHERE id = ? AND status = 'idle'").run(lotteryRoundId);
        }
        db.prepare("UPDATE session SET current_stage_id = ?, current_lottery_round_id = ?, screen_view_override = '' WHERE id = ?").run(
          stageId,
          lotteryRoundId,
          sessionId
        );
        return db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
      });

      const pubStage = formatStage(updated, { includeSecret: false });
      const progress = getStageProgress(updated);
      const room = io.to(roomOf(sessionId));
      if (updated.type === "game") broadcastLeaderboard(io, sessionId);
      room.emit("stage:opened", pubStage);
      room.emit("stage:change", {
        stage: pubStage,
        stageProgress: progress,
        currentLotteryRound: updated.type === "lottery" && updated.lottery_round_id
          ? hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(updated.lottery_round_id))
          : null,
      });

      if (updated.type === "question" && updated.question_type === "subjective" && updated.scoring_mode === "audience_vote") {
        room.emit("subjective:vote:open", {
          stageId: updated.id,
          voteMin: updated.vote_min,
          voteMax: updated.vote_max,
          targetDisplayName: updated.target_display_name,
        });
      } else if (updated.type === "question") {
        room.emit("question:open", {
          stageId: updated.id,
          timeLimitSec: updated.time_limit_sec,
          openedAt: updated.opened_at,
        });
      } else if (updated.type === "game") {
        room.emit("game:open", {
          stageId: updated.id,
          gameSubtype: updated.game_subtype,
          openedAt: updated.opened_at,
        });
      }

      ack?.({ ok: true, stage: formatStage(updated, { includeSecret: true }) });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("stage:close", async ({ sessionId, stageId } = {}, ack) => {
    try {
      const updated = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) throw new Error("stage_not_found");
        if (stage.status === "closed") return stage;
        if (stage.status !== "open") throw new Error(`cannot_close_from_${stage.status}`);
        db.prepare("UPDATE stage SET status = 'closed', closed_at = ? WHERE id = ?").run(new Date().toISOString(), stageId);
        return db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
      });

      const pubStage = formatStage(updated, { includeSecret: false });
      const room = io.to(roomOf(sessionId));
      room.emit("stage:closed", { stageId });
      room.emit("stage:change", { stage: pubStage, stageProgress: getStageProgress(updated) });
      if (updated.type === "question") room.emit("question:close", { stageId });
      if (updated.type === "game") room.emit("game:close", { stageId });

      ack?.({ ok: true });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("stage:settle", async ({ sessionId, stageId, correctAnswer } = {}, ack) => {
    try {
      const summary = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) throw new Error("stage_not_found");
        if (!["open", "closed", "settled", "ready"].includes(stage.status)) {
          throw new Error(`cannot_settle_from_${stage.status}`);
        }
        // 支持主持人结算前现场选择/填写答案（choice / fill_in_blank）
        if (stage.type === "question" && (stage.question_type === "choice" || stage.question_type === "fill_in_blank")) {
          const isFill = stage.question_type === "fill_in_blank";
          if (correctAnswer !== undefined && correctAnswer !== null) {
            let nextVal = "";
            if (isFill) {
              const list = Array.isArray(correctAnswer)
                ? correctAnswer.map((s) => String(s || "").trim()).filter(Boolean)
                : String(correctAnswer).split(/[,，|\/]/).map((s) => s.trim()).filter(Boolean);
              if (list.length) nextVal = JSON.stringify(list);
            } else {
              const picked = String(correctAnswer).trim();
              if (picked) nextVal = picked;
            }
            if (nextVal) {
              db.prepare("UPDATE stage SET correct_answer = ? WHERE id = ?").run(nextVal, stageId);
              stage.correct_answer = nextVal;
            }
          }
          const rawAns = String(stage.correct_answer ?? "").trim();
          const hasAns = isFill
            ? (() => {
                if (!rawAns) return false;
                try {
                  const arr = JSON.parse(rawAns);
                  return Array.isArray(arr) ? arr.some((s) => String(s || "").trim()) : Boolean(String(arr || "").trim());
                } catch {
                  return rawAns.split(/[,，|\/]/).some((s) => s.trim());
                }
              })()
            : Boolean(rawAns);
          if (!hasAns) {
            throw new Error("answer_required");
          }
        }
        return settleStageInDb(stageId);
      });

      const updated = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
      const pubStage = formatStage(updated, { includeSecret: true }); // reveal correct_answer on settle
      const room = io.to(roomOf(sessionId));

      // Backwards-compatible payload + full rich settlement summary
      const payload = {
        ...summary,
        stage: pubStage,
        correctOptionId: summary.correct_answer,
        leaderboard: summary.leaderboard.individual,
        fullLeaderboard: summary.leaderboard,
      };
      room.emit("stage:settled", payload);
      room.emit("stage:change", { stage: pubStage, stageProgress: getStageProgress(updated), settlement: summary });

      if (summary.type === "question" && summary.question_type === "subjective" && summary.scoring_mode === "audience_vote") {
        room.emit("subjective:vote:settled", summary);
      } else if (summary.type === "question") {
        room.emit("question:settled", payload);
      } else if (summary.type === "game") {
        room.emit("game:settled", payload);
      }

      broadcastLeaderboard(io, sessionId);
      ack?.({ ok: true, summary });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("stage:finalize", async ({ sessionId, stageId } = {}, ack) => {
    try {
      await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) throw new Error("stage_not_found");
        db.prepare("UPDATE stage SET finalized = 1 WHERE id = ?").run(stageId);
      });
      const updated = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
      io.to(roomOf(sessionId)).emit("stage:finalized", { stageId });
      io.to(roomOf(sessionId)).emit("stage:change", { stage: formatStage(updated, { includeSecret: true }), stageProgress: getStageProgress(updated) });
      ack?.({ ok: true });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // Rehearsal / test mode reset for a stage
  socket.on("stage:reset", async ({ sessionId, stageId } = {}, ack) => {
    try {
      await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) throw new Error("stage_not_found");
        db.prepare("DELETE FROM answer WHERE stage_id = ?").run(stageId);
        db.prepare("DELETE FROM subjective_vote WHERE stage_id = ?").run(stageId);
        db.prepare("DELETE FROM game_result WHERE stage_id = ?").run(stageId);
        db.prepare("DELETE FROM game_claim WHERE stage_id = ?").run(stageId);
        db.prepare(`
          UPDATE stage
          SET status = 'ready', finalized = 0, opened_at = NULL, closed_at = NULL, settled_at = NULL,
              score_applied_json = '{}',
              correct_answer = CASE WHEN question_type IN ('majority_choice', 'mutual_pick') THEN '' ELSE correct_answer END
          WHERE id = ?
        `).run(stageId);
      });
      const updated = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
      io.to(roomOf(sessionId)).emit("stage:change", { stage: formatStage(updated, { includeSecret: false }), stageProgress: getStageProgress(updated) });
      ack?.({ ok: true });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // Replay a repeatable stage: keeps prior points, starts round_no + 1 immediately
  socket.on("stage:replay", async ({ sessionId, stageId } = {}, ack) => {
    try {
      const updated = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) throw new Error("stage_not_found");
        return replayRepeatableStage(stageId);
      });

      const pubStage = formatStage(updated, { includeSecret: false });
      const progress = getStageProgress(updated);
      const room = io.to(roomOf(sessionId));
      room.emit("stage:opened", pubStage);
      room.emit("stage:change", { stage: pubStage, stageProgress: progress });

      if (updated.type === "question" && updated.question_type === "subjective" && updated.scoring_mode === "audience_vote") {
        room.emit("subjective:vote:open", {
          stageId: updated.id,
          voteMin: updated.vote_min,
          voteMax: updated.vote_max,
          targetDisplayName: updated.target_display_name,
        });
      } else if (updated.type === "question") {
        room.emit("question:open", {
          stageId: updated.id,
          timeLimitSec: updated.time_limit_sec,
          openedAt: updated.opened_at,
          roundNo: updated.round_no,
        });
      } else if (updated.type === "game") {
        room.emit("game:open", {
          stageId: updated.id,
          gameSubtype: updated.game_subtype,
          openedAt: updated.opened_at,
          roundNo: updated.round_no,
        });
      }

      ack?.({ ok: true, stage: formatStage(updated, { includeSecret: true }), roundNo: updated.round_no });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // 题目音频只在大屏播放：主持人发指令，大屏回报状态
  const relayMedia = (event, pick) => (payload = {}, ack) => {
    if (socket.data.role === "audience") return ack?.({ ok: false, error: "forbidden" });
    if (!payload.sessionId || !payload.stageId) return ack?.({ ok: false, error: "invalid_payload" });
    io.to(roomOf(payload.sessionId)).except(`${roomOf(payload.sessionId)}:audience`).emit(event, { stageId: payload.stageId, ...pick(payload) });
    ack?.({ ok: true });
  };
  socket.on("stage:media", relayMedia("stage:media", (p) => ({ action: ["play", "pause", "restart", "status"].includes(p.action) ? p.action : "status" })));
  socket.on("stage:media_status", relayMedia("stage:media_status", (p) => ({ state: String(p.state || "") })));

  // Host override big screen view (standby / leaderboard / qrcode / auto '')
  socket.on("screen:view", async ({ sessionId, view = "" } = {}, ack) => {
    try {
      await writeQueue.enqueue(() => {
        db.prepare("UPDATE session SET screen_view_override = ? WHERE id = ?").run(view, sessionId);
      });
      io.to(roomOf(sessionId)).emit("screen:view_changed", { view });
      ack?.({ ok: true, view });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("slideshow:navigate", ({ sessionId, index = 0 } = {}, ack) => {
    io.to(roomOf(sessionId)).emit("slideshow:changed", { index });
    ack?.({ ok: true });
  });

  // ==================== QUIZ ANSWER SUBMISSION ====================
  async function handleAnswerSubmit(payload, ack) {
    const {
      sessionId,
      stageId,
      participantId,
      token,
      answerValue,
      selectedOptionId,
      submissionId = crypto.randomUUID(),
      manualSync = false,
    } = payload || {};
    const val = String(answerValue ?? selectedOptionId ?? "").trim();

    try {
      const outcome = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage) return { accepted: false, error: "stage_not_found" };
        if (stage.finalized) return { accepted: false, error: "stage_finalized" };
        if (stage.status !== "open" && !manualSync) {
          return { accepted: false, error: `stage_not_open (${stage.status})` };
        }
        const participant = resolveParticipant(sessionId, participantId, token);
        if (!participant) return { accepted: false, error: "participant_not_found" };
        if (participant.status !== "active") {
          return { accepted: false, error: "participant_inactive", message: "您的参会状态当前为无效或已停用，请联系管理员" };
        }

        const existing = db.prepare("SELECT * FROM answer WHERE stage_id = ? AND participant_id = ?").get(stageId, participant.id);
        if (existing) {
          if (existing.submission_id === submissionId || existing.answer_value === val) {
            return {
              accepted: true,
              status: "already_synced",
              isCorrect: !!existing.is_correct,
              pointsAwarded: existing.score_awarded,
            };
          }
          // Record conflict without overwriting original (ARCHITECTURE.md §8.1)
          db.prepare("UPDATE answer SET is_conflict = 1, conflicting_payload_json = ? WHERE id = ?").run(
            JSON.stringify({ submission_id: submissionId, answer_value: val, received_at: new Date().toISOString() }),
            existing.id
          );
          return {
            accepted: false,
            conflict: true,
            status: "conflict",
            existingAnswerValue: existing.answer_value,
            existingSelectedOptionId: existing.answer_value,
          };
        }

        const isMajority = stage.question_type === "majority_choice";
        const isMutualPick = stage.question_type === "mutual_pick";
        if (isMajority || stage.question_type === "choice") {
          const validOpts = safeJsonParse(stage.options_json, []).map((o) => String(o?.id || "").trim()).filter(Boolean);
          if (validOpts.length > 0 && !validOpts.includes(val)) {
            return { accepted: false, error: "invalid_option" };
          }
        }
        if (isMutualPick) {
          if (!val) return { accepted: false, error: "target_required", message: "请选择一位现场伙伴" };
          if (val === participant.id) {
            return { accepted: false, error: "cannot_pick_self", message: "不能选择自己哦，请选一位现场伙伴" };
          }
          const target = db.prepare("SELECT id FROM participant WHERE id = ? AND session_id = ? AND status = 'active'").get(val, sessionId);
          if (!target) {
            return { accepted: false, error: "invalid_target", message: "所选伙伴不存在或当前不可选" };
          }
        }

        const isCorrect = (isMajority || isMutualPick) ? false : checkAnswerCorrect(stage, val);
        const pointsAwarded = isCorrect ? Number(stage.points || 10) : 0;
        const openedMs = stage.opened_at ? Date.parse(stage.opened_at) : Date.now();
        const latencyMs = Math.max(0, Date.now() - openedMs);

        db.prepare(`
          INSERT INTO answer (id, stage_id, participant_id, submission_id, answer_value, is_correct, score_awarded, latency_ms)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), stageId, participant.id, submissionId, val, isCorrect ? 1 : 0, pointsAwarded, latencyMs);

        // If already settled (and not finalized), re-reconcile scores right away
        let lateResettled = false;
        let finalIsCorrect = isCorrect;
        let finalPointsAwarded = pointsAwarded;
        let lateSummary = null;
        if (stage.status === "settled") {
          lateSummary = settleStageInDb(stageId);
          lateResettled = true;
          const refreshed = db.prepare("SELECT is_correct, score_awarded FROM answer WHERE stage_id = ? AND participant_id = ?").get(stageId, participant.id);
          if (refreshed) {
            finalIsCorrect = !!refreshed.is_correct;
            finalPointsAwarded = refreshed.score_awarded;
          }
        }

        return {
          accepted: true,
          status: "synced",
          isCorrect: finalIsCorrect,
          pointsAwarded: finalPointsAwarded,
          pendingSettlement: (isMajority || isMutualPick) && !lateResettled,
          lateResettled,
          lateSummary,
          stage,
        };
      });

      if (outcome.accepted && outcome.stage) {
        const progress = getStageProgress(outcome.stage);
        io.to(progressRooms(sessionId)).emit("question:progress", {
          stageId,
          answeredCount: progress.completedCount,
          completedParticipantIds: progress.completedParticipantIds,
          recentCompleted: progress.recentCompleted,
          totalParticipants: progress.totalParticipants,
        });
        io.to(progressRooms(sessionId)).emit("answer:progress", {
          stageId,
          answeredCount: progress.completedCount,
        });
        if (outcome.lateResettled) {
          if (outcome.lateSummary) {
            const refreshedStage = db.prepare("SELECT * FROM stage WHERE id = ?").get(stageId);
            const pubStage = formatStage(refreshedStage, { includeSecret: true });
            io.to(roomOf(sessionId)).emit("stage:settled", {
              ...outcome.lateSummary,
              stage: pubStage,
              correctOptionId: outcome.lateSummary.correct_answer,
              leaderboard: outcome.lateSummary.leaderboard.individual,
              fullLeaderboard: outcome.lateSummary.leaderboard,
            });
          }
          broadcastLeaderboard(io, sessionId);
        }
      }

      const { stage: _s, lateSummary: _ls, ...clientResp } = outcome;
      ack?.(clientResp);
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ accepted: false, error: "queue_busy", message: err.message });
      ack?.({ accepted: false, error: err.message });
    }
  }

  socket.on("question:answer", handleAnswerSubmit);
  socket.on("answer:submit", handleAnswerSubmit);

  // ==================== SUBJECTIVE: AUDIENCE VOTE & HOST AWARD ====================
  socket.on("subjective:vote:submit", async (payload = {}, ack) => {
    const { sessionId, stageId, participantId, token, score, submissionId = crypto.randomUUID(), manualSync = false } = payload;
    try {
      const outcome = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage || stage.question_type !== "subjective" || stage.scoring_mode !== "audience_vote") {
          return { accepted: false, error: "invalid_vote_stage" };
        }
        if (stage.finalized) return { accepted: false, error: "stage_finalized" };
        if (stage.status !== "open" && !manualSync) return { accepted: false, error: "stage_not_open" };
        const participant = resolveParticipant(sessionId, participantId, token);
        if (!participant) return { accepted: false, error: "participant_not_found" };
        if (participant.status !== "active") {
          return { accepted: false, error: "participant_inactive", message: "您的参会状态当前为无效或已停用，请联系管理员" };
        }

        const numScore = Number(score);
        if (!Number.isFinite(numScore) || numScore < stage.vote_min || numScore > stage.vote_max) {
          return { accepted: false, error: "score_out_of_range" };
        }

        const existing = db.prepare("SELECT * FROM subjective_vote WHERE stage_id = ? AND participant_id = ?").get(stageId, participant.id);
        if (existing) {
          if (existing.submission_id === submissionId || existing.score === numScore) {
            return { accepted: true, status: "already_synced", score: existing.score };
          }
          db.prepare("UPDATE subjective_vote SET is_conflict = 1, conflicting_payload_json = ? WHERE id = ?").run(
            JSON.stringify({ submission_id: submissionId, score: numScore }),
            existing.id
          );
          return { accepted: false, conflict: true, status: "conflict" };
        }

        db.prepare(`
          INSERT INTO subjective_vote (id, stage_id, participant_id, submission_id, score)
          VALUES (?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), stageId, participant.id, submissionId, Math.round(numScore));

        let lateResettled = false;
        if (stage.status === "settled") {
          settleStageInDb(stageId);
          lateResettled = true;
        }
        return { accepted: true, status: "synced", score: Math.round(numScore), stage, lateResettled };
      });

      if (outcome.accepted && outcome.stage) {
        const progress = getStageProgress(outcome.stage);
        io.to(progressRooms(sessionId)).emit("subjective:vote:progress", {
          stageId,
          voteCount: progress.completedCount,
          completedParticipantIds: progress.completedParticipantIds,
          totalParticipants: progress.totalParticipants,
        });
        if (outcome.lateResettled) broadcastLeaderboard(io, sessionId);
      }
      const { stage: _s, ...resp } = outcome;
      ack?.(resp);
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ accepted: false, error: "queue_busy", message: err.message });
      ack?.({ accepted: false, error: err.message });
    }
  });

  socket.on("subjective:host_award", async ({ sessionId, stageId, participantId, seqNo, points } = {}, ack) => {
    try {
      const pts = Number(points);
      if (!Number.isFinite(pts) || pts === 0) return ack?.({ ok: false, error: "invalid_points" });
      const res = await writeQueue.enqueue(() => {
        let participant = null;
        if (participantId) {
          participant = db.prepare("SELECT * FROM participant WHERE id = ? AND session_id = ?").get(participantId, sessionId);
        } else if (seqNo !== undefined && seqNo !== null && seqNo !== "") {
          participant = db.prepare("SELECT * FROM participant WHERE session_id = ? AND seq_no = ?").get(sessionId, Number(seqNo));
        }
        if (!participant) throw new Error("participant_not_found");
        if (participant.status !== "active") throw new Error("该参会人当前状态为无效/已停用，不能加分");
        let stageTitle = "";
        if (stageId) {
          const st = db.prepare("SELECT title FROM stage WHERE id = ?").get(stageId);
          stageTitle = st?.title || "";
          db.prepare("INSERT INTO host_award_log (id, stage_id, participant_id, points) VALUES (?, ?, ?, ?)").run(
            crypto.randomUUID(), stageId, participant.id, Math.round(pts)
          );
        }
        recordScoreChange({
          sessionId,
          participantId: participant.id,
          stageId: stageId || null,
          sourceType: "host_award",
          delta: Math.round(pts),
          reason: stageTitle ? `主持人加分 · 《${stageTitle}》` : "主持人现场加分",
        });
        const updated = db.prepare("SELECT * FROM participant WHERE id = ?").get(participant.id);
        return { participant: updated, points: Math.round(pts) };
      });

      io.to(roomOf(sessionId)).emit("subjective:host_award", {
        stageId,
        participantId: res.participant.id,
        seq_no: res.participant.seq_no,
        employee_no: res.participant.employee_no,
        nickname: res.participant.nickname,
        avatar: res.participant.avatar,
        photo_now_path: res.participant.photo_now_path,
        points: res.points,
        newTotalScore: res.participant.total_score,
      });
      broadcastLeaderboard(io, sessionId);
      ack?.({ ok: true, ...res });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // ==================== GAME 1: CLASSIC MATCH (IDEMPOTENT + MANUAL SYNC) ====================
  socket.on("game:result:submit", async (payload = {}, ack) => {
    const {
      sessionId,
      stageId,
      participantId,
      token,
      submissionId = crypto.randomUUID(),
      elapsedMs,
      correctCount,
      syncedVia = "auto",
      clientSubmittedAt = new Date().toISOString(),
    } = payload;

    try {
      const outcome = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage || stage.type !== "game" || stage.game_subtype !== "match_classic") {
          return { ok: false, status: "invalid_stage", error: "invalid_stage" };
        }
        if (stage.finalized) {
          return { ok: false, status: "finalized", error: "stage_finalized" };
        }
        const participant = resolveParticipant(sessionId, participantId, token);
        if (!participant) return { ok: false, status: "invalid_participant", error: "participant_not_found" };
        if (participant.status !== "active") {
          return { ok: false, status: "inactive", error: "您的参会状态当前为无效或已停用，请联系管理员" };
        }

        const limitMs = stage.time_limit_sec > 0 ? stage.time_limit_sec * 1000 : Infinity;
        const cleanElapsed = Math.min(limitMs, Math.max(100, Math.round(Number(elapsedMs) || 0)));
        const cleanCorrect = Math.min(matchPreset(stage.group_count).pairs, Math.max(0, Math.round(Number(correctCount) || 0)));

        const existing = db.prepare("SELECT * FROM game_result WHERE stage_id = ? AND participant_id = ?").get(stageId, participant.id);
        if (existing) {
          if (
            existing.submission_id === submissionId ||
            (existing.elapsed_ms === cleanElapsed && existing.correct_count === cleanCorrect)
          ) {
            return { ok: true, status: "already_synced", result: existing };
          }
          // Preserve both versions and flag conflict for admin review (ARCHITECTURE.md §8.1)
          db.prepare("UPDATE game_result SET is_conflict = 1, conflicting_payload_json = ? WHERE id = ?").run(
            JSON.stringify({
              submission_id: submissionId,
              elapsed_ms: cleanElapsed,
              correct_count: cleanCorrect,
              synced_via: syncedVia,
              client_submitted_at: clientSubmittedAt,
            }),
            existing.id
          );
          return { ok: false, status: "conflict", conflict: true, existing };
        }

        const id = crypto.randomUUID();
        db.prepare(`
          INSERT INTO game_result (id, stage_id, participant_id, submission_id, elapsed_ms, correct_count, synced_via, client_submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, stageId, participant.id, submissionId, cleanElapsed, cleanCorrect, syncedVia, clientSubmittedAt);

        let lateResettled = false;
        if (stage.status === "settled") {
          settleStageInDb(stageId);
          lateResettled = true;
        }
        const saved = db.prepare("SELECT * FROM game_result WHERE id = ?").get(id);
        return { ok: true, status: "synced", result: saved, stage, lateResettled };
      });

      socket.emit("game:result:ack", {
        stageId,
        status: outcome.status,
        ok: outcome.ok,
      });

      if (outcome.ok && outcome.stage) {
        const progress = getStageProgress(outcome.stage);
        io.to(progressRooms(sessionId)).emit("game:progress", {
          stageId,
          completedCount: progress.completedCount,
          completedParticipantIds: progress.completedParticipantIds,
          recentCompleted: progress.recentCompleted,
          totalParticipants: progress.totalParticipants,
        });
        if (outcome.lateResettled) {
          broadcastLeaderboard(io, sessionId);
        }
      }
      const { stage: _s, ...resp } = outcome;
      ack?.(resp);
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ ok: false, status: "queue_busy", error: err.message });
      ack?.({ ok: false, status: "error", error: err.message });
    }
  });

  // ==================== GAME 2: PHOTO DUEL (ATOMIC CLAIM RACE) ====================
  socket.on("game:claim", async (payload = {}, ack) => {
    const { sessionId, stageId, participantId, token, pairId, choice } = payload;
    try {
      const outcome = await writeQueue.enqueue(() => {
        const stage = db.prepare("SELECT * FROM stage WHERE id = ? AND session_id = ?").get(stageId, sessionId);
        if (!stage || stage.type !== "game" || stage.game_subtype !== "match_photo_duel") {
          return { ok: false, reason: "invalid_stage" };
        }
        if (stage.status !== "open") return { ok: false, reason: "stage_not_open" };
        const participant = resolveParticipant(sessionId, participantId, token);
        if (!participant) return { ok: false, reason: "participant_not_found" };
        if (participant.status !== "active") return { ok: false, reason: "participant_inactive", message: "您的参会状态当前为无效或已停用" };

        const pairs = getPhotoDuelPairs(stage);
        const targetPair = pairs.find((p) => p.pairId === pairId);
        if (!targetPair) return { ok: false, reason: "invalid_pair" };

        // Check match correctness: choice must match pairId or rightLabel
        const isCorrect = !choice || choice === pairId || choice === targetPair.rightLabel;
        if (!isCorrect) {
          db.prepare("INSERT INTO game_claim_attempt (id, stage_id, pair_id, participant_id, succeeded) VALUES (?, ?, ?, ?, 0)").run(
            crypto.randomUUID(), stageId, pairId, participant.id
          );
          return { ok: false, reason: "wrong_match" };
        }

        const existing = db.prepare("SELECT * FROM game_claim WHERE stage_id = ? AND pair_id = ?").get(stageId, pairId);
        if (existing) {
          db.prepare("INSERT INTO game_claim_attempt (id, stage_id, pair_id, participant_id, succeeded) VALUES (?, ?, ?, ?, 0)").run(
            crypto.randomUUID(), stageId, pairId, participant.id
          );
          return { ok: false, reason: "already_claimed", winnerParticipantId: existing.participant_id };
        }

        db.prepare("INSERT INTO game_claim (id, stage_id, pair_id, participant_id) VALUES (?, ?, ?, ?)").run(
          crypto.randomUUID(), stageId, pairId, participant.id
        );
        db.prepare("INSERT INTO game_claim_attempt (id, stage_id, pair_id, participant_id, succeeded) VALUES (?, ?, ?, ?, 1)").run(
          crypto.randomUUID(), stageId, pairId, participant.id
        );

        return {
          ok: true,
          pairId,
          winner: {
            id: participant.id,
            nickname: participant.nickname,
            avatar: participant.avatar,
            photo_now_path: participant.photo_now_path,
          },
          stage,
        };
      });

      if (outcome.ok && outcome.stage) {
        const progress = getStageProgress(outcome.stage);
        io.to(roomOf(sessionId)).emit("game:claim:result", {
          stageId,
          pairId: outcome.pairId,
          winner: outcome.winner,
          solvedCount: progress.solvedCount,
          totalPairs: progress.totalPairs,
          claims: progress.claims,
          standings: progress.standings,
        });
      }
      const { stage: _s, ...resp } = outcome;
      ack?.(resp);
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ ok: false, reason: "queue_busy", message: err.message });
      ack?.({ ok: false, reason: err.message });
    }
  });

  // ==================== LEADERBOARD MODE & SPOTLIGHT PICK ====================
  socket.on("leaderboard:mode", async ({ sessionId, mode } = {}, ack) => {
    if (!["individual", "grouped"].includes(mode)) return ack?.({ ok: false, error: "invalid_mode" });
    await writeQueue.enqueue(() => {
      db.prepare("UPDATE session SET leaderboard_mode = ? WHERE id = ?").run(mode, sessionId);
    });
    const lb = computeLeaderboard(sessionId);
    io.to(roomOf(sessionId)).emit("leaderboard:mode_changed", { mode, leaderboard: lb });
    ack?.({ ok: true, mode });
  });

  socket.on("spotlight:pick", async ({ sessionId } = {}, ack) => {
    try {
      const picked = await writeQueue.enqueue(() => {
        const session = db.prepare("SELECT * FROM session WHERE id = ?").get(sessionId);
        if (!session) throw new Error("session_not_found");
        const candidates = db.prepare(`
          SELECT * FROM participant
          WHERE session_id = ? AND status = 'active'
          ORDER BY spotlight_pick_count ASC, last_seen_at DESC
        `).all(sessionId);
        if (!candidates.length) throw new Error("no_participants");

        // Fair rotation: pick randomly among participants tied for minimum spotlight_pick_count
        const minCount = candidates[0].spotlight_pick_count;
        const pool = candidates.filter((c) => c.spotlight_pick_count === minCount);
        const chosen = pool[crypto.randomInt(pool.length)];
        const reward = Number(session.spotlight_reward_points || 0);

        db.prepare("UPDATE participant SET spotlight_pick_count = spotlight_pick_count + 1 WHERE id = ?").run(chosen.id);
        if (reward > 0) {
          recordScoreChange({
            sessionId,
            participantId: chosen.id,
            sourceType: "spotlight",
            delta: reward,
            reason: "随机点名幸运奖励",
          });
        }
        db.prepare("INSERT INTO spotlight_pick_log (id, session_id, participant_id, points_awarded) VALUES (?, ?, ?, ?)").run(
          crypto.randomUUID(), sessionId, chosen.id, reward
        );

        const updated = db.prepare("SELECT * FROM participant WHERE id = ?").get(chosen.id);
        return { participant: updated, pointsAwarded: reward };
      });

      io.to(roomOf(sessionId)).emit("spotlight:pick", {
        participant: {
          id: picked.participant.id,
          nickname: picked.participant.nickname,
          avatar: picked.participant.avatar,
          photo_now_path: picked.participant.photo_now_path,
          total_score: picked.participant.total_score,
          spotlight_pick_count: picked.participant.spotlight_pick_count,
        },
        pointsAwarded: picked.pointsAwarded,
      });
      if (picked.pointsAwarded > 0) broadcastLeaderboard(io, sessionId);
      ack?.({ ok: true, ...picked });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // ==================== LOTTERY (ATOMIC STAKE & WEIGHTED DRAW) ====================
  socket.on("lottery:select_round", async ({ sessionId, lotteryRoundId } = {}, ack) => {
    try {
      const round = await writeQueue.enqueue(() => {
        const r = db.prepare("SELECT * FROM lottery_round WHERE id = ? AND session_id = ?").get(lotteryRoundId, sessionId);
        if (!r) throw new Error("round_not_found");
        if (r.status === "idle") {
          db.prepare("UPDATE lottery_round SET status = 'open' WHERE id = ?").run(lotteryRoundId);
        }
        db.prepare("UPDATE session SET current_lottery_round_id = ?, screen_view_override = 'lottery' WHERE id = ?").run(
          lotteryRoundId, sessionId
        );
        return hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(lotteryRoundId));
      });
      io.to(roomOf(sessionId)).emit("lottery:round_changed", { round });
      ack?.({ ok: true, round });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("lottery:stake", async ({ sessionId, lotteryRoundId, participantId, token, stakedPoints } = {}, ack) => {
    try {
      const outcome = await writeQueue.enqueue(() => {
        const participant = resolveParticipant(sessionId, participantId, token);
        if (!participant) throw new Error("participant_not_found");
        if (pendingDraws.has(lotteryRoundId)) throw new Error("开奖进行中，请稍后再操作");
        return stakeLotteryInDb({ sessionId, lotteryRoundId, participantId: participant.id, stakedPoints });
      });

      io.to(roomOf(sessionId)).emit("lottery:updated", { round: outcome.round });
      broadcastLeaderboard(io, sessionId);
      ack?.({
        ok: true,
        deductedPoints: outcome.deductedPoints,
        addedTickets: outcome.addedTickets,
        newTotalScore: outcome.participant.total_score,
        otherWonRounds: outcome.otherWonRounds,
        round: outcome.round,
      });
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ ok: false, error: "queue_busy", message: err.message });
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("lottery:withdraw", async ({ sessionId, lotteryRoundId, participantId, token } = {}, ack) => {
    try {
      const outcome = await writeQueue.enqueue(() => {
        const participant = resolveParticipant(sessionId, participantId, token);
        if (!participant) throw new Error("participant_not_found");
        if (pendingDraws.has(lotteryRoundId)) throw new Error("开奖进行中，请稍后再操作");
        return withdrawLotteryStakeInDb({ sessionId, lotteryRoundId, participantId: participant.id });
      });

      io.to(roomOf(sessionId)).emit("lottery:updated", { round: outcome.round });
      broadcastLeaderboard(io, sessionId);
      ack?.({
        ok: true,
        refundedPoints: outcome.refundedPoints,
        withdrawnTickets: outcome.withdrawnTickets,
        newTotalScore: outcome.participant.total_score,
        round: outcome.round,
      });
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ ok: false, error: "queue_busy", message: err.message });
      ack?.({ ok: false, error: err.message });
    }
  });

  // 待机画面切换（大标题 / 火焰拼字 / 星轨拼字 / 篝火星空 / 气球升空）
  socket.on("screen:ambient", async ({ sessionId, mode } = {}, ack) => {
    const config = await writeQueue.enqueue(() => saveAmbientConfig(sessionId, { mode }));
    if (!config) return ack?.({ ok: false, error: "session_not_found" });
    if (config.mode !== "bonfire") resetCampfire(io, sessionId);
    io.to(roomOf(sessionId)).emit("ambient:updated", config);
    ack?.({ ok: true, config });
  });

  // 待机篝火：主持端或大屏控制，观众点击添柴
  socket.on("campfire:state", ({ sessionId } = {}, ack) => ack?.({ ok: true, ...campfireView(sessionId) }));

  socket.on("campfire:control", ({ sessionId, action, percent } = {}, ack) => {
    if (socket.data.role === "audience") return ack?.({ ok: false, error: "forbidden" });
    const before = campfireView(sessionId).status;
    const online = io.sockets.adapter.rooms.get(`${roomOf(sessionId)}:audience`)?.size || 0;
    const view = controlCampfire(sessionId, action, { online, percent });
    if (action === "set" && view.status === before) pushCampfireProgress(io, sessionId);
    else broadcastCampfire(io, sessionId);
    ack?.({ ok: true, ...view });
  });

  socket.on("campfire:tap", ({ sessionId, n } = {}) => {
    const participantId = socket.data.participantId;
    if (!participantId || socket.data.sessionId !== sessionId) return;
    if (!tapCampfire(sessionId, participantId, n)) return;
    if (campfireView(sessionId).status === "launched") broadcastCampfire(io, sessionId);
    else pushCampfireProgress(io, sessionId);
  });

  // 摇奖机人工开闸：主持人端发起，大屏执行
  socket.on("lottery:open_gate", ({ sessionId } = {}, ack) => {
    io.to(`${roomOf(sessionId)}:screen`).emit("lottery:open_gate");
    ack?.({ ok: true });
  });

  // ==================== LOTTERY DRAW：服务端决定，大屏演出后公布 ====================
  // 中奖名单在公布前只发给登记过员工令牌的那块大屏
  socket.on("lottery:screen_ready", ({ token } = {}, ack) => {
    const staff = token && db.prepare("SELECT id FROM admin_user WHERE token = ? AND status = 'active'").get(String(token));
    socket.data.lotteryScreenAt = staff ? Date.now() : 0;
    ack?.({ ok: !!staff });
  });

  socket.on("lottery:draw", async ({ sessionId, lotteryRoundId, triggeredBy = "host" } = {}, ack) => {
    try {
      const room = roomOf(sessionId);
      const screen = [...(await io.in(`${room}:screen`).fetchSockets())]
        .filter((s) => s.data.lotteryScreenAt)
        .sort((a, b) => b.data.lotteryScreenAt - a.data.lotteryScreenAt)[0];
      if (!screen) throw new Error("没有可开奖的大屏：请打开大屏页面，并在同一浏览器登录过管理端或主持人端");

      const start = await writeQueue.enqueue(() => {
        const tx = db.transaction(() => {
          const round = db.prepare("SELECT * FROM lottery_round WHERE id = ? AND session_id = ?").get(lotteryRoundId, sessionId);
          if (!round) throw new Error("round_not_found");
          if (pendingDraws.has(round.id)) throw new Error("上一次开奖还在进行中");
          const seed = ensureNextSeed(round);
          const before = hydrateLotteryRound(round);
          if (before.remaining_quota <= 0) throw new Error("本轮名额已抽满");
          if (before.candidate_pool.length === 0) throw new Error("当前候选池为空（请先等待观众押分）");
          const quota = round.spin_style === "wheel" ? 1 : round.quota_per_draw;
          const count = Math.min(quota, before.remaining_quota, before.candidate_pool.length);
          const drawIndex = before.draws.length + 1;
          const pool = before.candidate_pool.map(({ participant_id, seq_no, nickname, avatar, photo_now_path, tickets }) => ({ participant_id, seq_no, nickname, avatar, photo_now_path, tickets }));
          const winners = pickWinners(seed, drawIndex, pool, count);
          const drawId = crypto.randomUUID();
          db.prepare(`
            INSERT INTO lottery_draw (id, lottery_round_id, draw_index, winner_participant_ids_json, random_seed, triggered_by, commit_hash, pool_json, revealed)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
          `).run(drawId, round.id, drawIndex, JSON.stringify(winners.map((w) => w.participant_id)), seed, triggeredBy, sha256Hex(seed), JSON.stringify(pool));
          db.prepare("UPDATE lottery_round SET next_seed = '' WHERE id = ?").run(round.id);
          db.prepare("UPDATE session SET current_lottery_round_id = ?, screen_view_override = 'lottery' WHERE id = ?").run(round.id, sessionId);
          return {
            drawId,
            lotteryRoundId: round.id,
            spinStyle: round.spin_style,
            count,
            commit_hash: sha256Hex(seed),
            poolBeforeDraw: before.candidate_pool,
            round: before,
            newWinners: winners.map((w) => ({ id: w.participant_id, nickname: w.nickname })),
          };
        });
        return tx();
      });

      // 大屏迟迟不回报（例如手动开闸一直没按）时，10 分钟后照样公布
      const timer = setTimeout(() => publish(start.lotteryRoundId, start.drawId), 10 * 60 * 1000);
      timer.unref?.();
      pendingDraws.set(start.lotteryRoundId, { drawId: start.drawId, sessionId, socketId: screen.id, timer });
      const { newWinners: _hidden, ...publicStart } = start;
      screen.emit("lottery:draw:start", { ...start, execute: true });
      io.to(room).except(screen.id).emit("lottery:draw:start", { ...publicStart, execute: false });
      ack?.({ ok: true, drawId: start.drawId });
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ ok: false, error: "queue_busy", message: err.message });
      ack?.({ ok: false, error: err.message });
    }
  });

  async function publish(lotteryRoundId, drawId) {
    const pending = pendingDraws.get(lotteryRoundId);
    if (!pending || pending.drawId !== drawId) return null;
    clearTimeout(pending.timer);
    pendingDraws.delete(lotteryRoundId);
    const result = await writeQueue.enqueue(() => revealDraw(drawId));
    if (!result) return null;
    const room = io.to(roomOf(result.sessionId));
    room.emit("lottery:draw:result", result);
    if (result.settled) io.to(roomOf(result.sessionId)).emit("lottery:round:settled", { lotteryRoundId, round: result.round });
    if (result.pointsBonus > 0) broadcastLeaderboard(io, result.sessionId);
    return result;
  }

  // 大屏演完了
  socket.on("lottery:draw:played", async ({ lotteryRoundId, drawId } = {}, ack) => {
    try {
      const pending = pendingDraws.get(lotteryRoundId);
      if (!pending || pending.drawId !== drawId || pending.socketId !== socket.id) return ack?.({ ok: false, error: "draw_not_pending" });
      await publish(lotteryRoundId, drawId);
      ack?.({ ok: true });
    } catch (err) {
      ack?.({ ok: false, error: err.message });
    }
  });

  // 大屏中途断开：结果早已记账，直接公布
  socket.on("disconnect", () => {
    for (const [roundId, pending] of pendingDraws) {
      if (pending.socketId === socket.id) publish(roundId, pending.drawId).catch(() => {});
    }
  });

  // ==================== DANMAKU (NO MODERATION, THROTTLED) ====================
  socket.on("danmaku:submit", async ({ sessionId, participantId, token, content = "", presetId = null, bypassThrottle = false } = {}, ack) => {
    try {
      const session = db.prepare("SELECT * FROM session WHERE id = ?").get(sessionId);
      if (!session) return ack?.({ ok: false, error: "session_not_found" });

      const participant = resolveParticipant(sessionId, participantId, token);
      if (participant && participant.status !== "active") {
        return ack?.({ ok: false, error: "participant_inactive", message: "您的参会状态当前为无效或已停用，无法发送弹幕" });
      }
      const senderKey = participant ? participant.id : socket.id;
      const cooldownMs = Math.max(0, Number(session.danmaku_cooldown_sec ?? 10)) * 1000;
      const nowMs = Date.now();
      const prevMs = lastDanmakuAt.get(senderKey) || 0;
      if (!bypassThrottle && cooldownMs > 0 && nowMs - prevMs < cooldownMs) {
        const waitSec = Math.ceil((cooldownMs - (nowMs - prevMs)) / 1000);
        return ack?.({ ok: false, error: "rate_limited", waitSec, message: `发送太快啦，请等待 ${waitSec} 秒` });
      }

      let finalContent = String(content || "").trim().slice(0, 30);
      let soundUrl = "";
      let visualEffect = "";
      if (presetId) {
        const preset = db.prepare("SELECT * FROM danmaku_preset WHERE id = ? AND session_id = ?").get(presetId, sessionId);
        if (preset) {
          finalContent = finalContent || preset.label;
          soundUrl = preset.sound_url || "";
          visualEffect = preset.visual_effect || "";
        }
      } else {
        // Auto-match configured emoji easter eggs even if typed directly
        const presets = db.prepare("SELECT * FROM danmaku_preset WHERE session_id = ? AND (visual_effect != '' OR sound_url != '')").all(sessionId);
        for (const p of presets) {
          const icon = p.label.split(/\s+/)[0];
          if (icon && finalContent.includes(icon)) {
            soundUrl = p.sound_url || soundUrl;
            visualEffect = p.visual_effect || visualEffect;
            break;
          }
        }
      }

      if (!finalContent) return ack?.({ ok: false, error: "empty_content" });

      lastDanmakuAt.set(senderKey, nowMs);
      const item = await writeQueue.enqueue(() => {
        const id = crypto.randomUUID();
        const senderName = participant?.nickname || "现场观众";
        db.prepare(`
          INSERT INTO danmaku (id, session_id, participant_id, sender_name, preset_id, content, sound_url, visual_effect)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, sessionId, participant?.id || null, senderName, presetId, finalContent, soundUrl, visualEffect);
        return {
          id,
          senderName,
          avatar: participant?.avatar || "💬",
          content: finalContent,
          presetId,
          soundUrl,
          visualEffect,
          createdAt: new Date().toISOString(),
        };
      });

      io.to(roomOf(sessionId)).emit("danmaku:new", item);
      ack?.({ ok: true, item, cooldownSec: Math.round(cooldownMs / 1000) });
    } catch (err) {
      if (err.code === "QUEUE_BUSY") return ack?.({ ok: false, error: "queue_busy", message: err.message });
      ack?.({ ok: false, error: err.message });
    }
  });

  socket.on("danmaku:display_mode", async ({ sessionId, mode } = {}, ack) => {
    if (!["off", "half_screen", "full_screen"].includes(mode)) return ack?.({ ok: false, error: "invalid_mode" });
    await writeQueue.enqueue(() => {
      db.prepare("UPDATE session SET danmaku_display_mode = ? WHERE id = ?").run(mode, sessionId);
    });
    io.to(roomOf(sessionId)).emit("danmaku:display_mode_changed", { mode });
    ack?.({ ok: true, mode });
  });
}
