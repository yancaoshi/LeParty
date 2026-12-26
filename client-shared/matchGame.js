// 限时配对（game_subtype: match_classic）的公共规则，服务端与各前端共用
export const MATCH_COLUMNS = 6; // 手机上每行固定张数，往下顺排
export const MATCH_POINTS_PER_PAIR = 2; // 默认每对分值，管理员可改
export const MATCH_SCORE_CAP = 100; // 单局得分上限的默认值，管理员可调
export const MATCH_SCORE_MAX = 10000; // 仅用于拦截误输入

export const MATCH_PRESETS = [
  { pairs: 12, seconds: 60 },
  { pairs: 18, seconds: 90 },
  { pairs: 24, seconds: 120 },
  { pairs: 32, seconds: 180 },
];

/** 组数归到最接近的上一档预设（旧数据如 6 组按最小档处理） */
export function matchPreset(groupCount) {
  const n = Number(groupCount) || 0;
  return MATCH_PRESETS.find((p) => n <= p.pairs) || MATCH_PRESETS[MATCH_PRESETS.length - 1];
}

/** 把管理员填写的分值限制为 1～10000 的整数，空值用默认值 */
export function matchPoints(value, fallback) {
  return Math.min(MATCH_SCORE_MAX, Math.max(1, Math.round(Number(value) || fallback)));
}

/** 只看自己的完成情况：消除对数 × 每对分值，不超过上限。与名次无关。 */
export function matchScore({ correct, totalPairs, pointsPerPair, scoreCap }) {
  const done = Math.max(0, Math.min(totalPairs, Math.round(Number(correct) || 0)));
  return Math.min(matchPoints(scoreCap, MATCH_SCORE_CAP), done * matchPoints(pointsPerPair, MATCH_POINTS_PER_PAIR));
}
