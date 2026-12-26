// 公布一次开奖：标记为已公布、发积分奖励、更新轮次状态。
import db from "../db.js";
import { hydrateLotteryRound, prizeForRank, prizeQueue, recordScoreChange } from "./sessionService.js";

export function revealDraw(drawId) {
  const tx = db.transaction(() => {
    const draw = db.prepare("SELECT * FROM lottery_draw WHERE id = ? AND revealed = 0").get(drawId);
    if (!draw) return null;
    db.prepare("UPDATE lottery_draw SET revealed = 1 WHERE id = ?").run(drawId);
    const round = db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(draw.lottery_round_id);
    const hydrated = hydrateLotteryRound(round);
    const pool = JSON.parse(draw.pool_json || "[]");
    const ids = JSON.parse(draw.winner_participant_ids_json);
    const queue = prizeQueue(hydrated.prizes);
    const offset = hydrated.winners.length - ids.length; // 本轮此前已开出的人数
    let pointsBonus = 0;
    const newWinners = ids.map((id, k) => {
      const entry = pool.find((e) => e.participant_id === id) || {};
      const prize = prizeForRank(queue, offset + k);
      const bonus = prize?.type === "points" ? Number(prize.points_value) || 0 : 0;
      if (bonus > 0) {
        recordScoreChange({ sessionId: round.session_id, participantId: id, sourceType: "lottery_prize", delta: bonus, reason: `抽奖中奖积分奖励 · 《${round.title}》` });
        pointsBonus = Math.max(pointsBonus, bonus);
      }
      return { id, nickname: entry.nickname, avatar: entry.avatar, photo_now_path: entry.photo_now_path, tickets: entry.tickets, prize: prize?.name || "" };
    });
    const status = hydrated.remaining_quota <= 0 ? "settled" : "drawing";
    db.prepare("UPDATE lottery_round SET status = ? WHERE id = ?").run(status, round.id);
    return {
      drawId,
      lotteryRoundId: round.id,
      drawIndex: draw.draw_index,
      spinStyle: round.spin_style,
      pointsBonus,
      newWinners,
      seed: draw.random_seed,
      commit_hash: draw.commit_hash,
      round: hydrateLotteryRound(db.prepare("SELECT * FROM lottery_round WHERE id = ?").get(round.id)),
      settled: status === "settled",
      sessionId: round.session_id,
    };
  });
  return tx();
}

/** 服务重启时，把上次没来得及公布的开奖直接公布（结果早已确定） */
export function revealLeftovers() {
  for (const { id } of db.prepare("SELECT id FROM lottery_draw WHERE revealed = 0").all()) revealDraw(id);
}
