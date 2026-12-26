// 篝火添柴：主持人开启后大家点手机，热度攒满即升空。只存内存，重启后回到燃烧状态。
export const TAPS_PER_PERSON = 40; // 按在线人数定目标，人多人少都能攒满
const MIN_PEOPLE = 10;
const BURST = 12; // 单人最多累积的可用次数
const RATE = 8; // 单人每秒最多计数

const states = new Map();

function stateOf(sessionId) {
  if (!states.has(sessionId)) states.set(sessionId, { status: "idle", heat: 0, taps: 0, target: MIN_PEOPLE * TAPS_PER_PERSON, buckets: new Map() });
  return states.get(sessionId);
}

export function campfireView(sessionId) {
  const s = stateOf(sessionId);
  return { status: s.status, percent: Math.min(100, Math.floor((s.heat / s.target) * 100)), taps: s.taps };
}

const filled = (s) => {
  if (s.status === "gathering" && s.heat >= s.target) s.status = "launched";
};

/** 主持人操作：open 开始添柴 / set 拖动进度条 / launch 立即升空 / reset 重新燃起 */
export function controlCampfire(sessionId, action, { online = 0, percent = 0 } = {}) {
  const s = stateOf(sessionId);
  if (action === "open") {
    Object.assign(s, { status: "gathering", heat: 0, taps: 0, target: Math.max(MIN_PEOPLE, online) * TAPS_PER_PERSON, buckets: new Map() });
  } else if (action === "set" && s.status === "gathering") {
    s.heat = (Math.max(0, Math.min(100, Number(percent) || 0)) / 100) * s.target;
    filled(s);
  } else if (action === "launch") {
    s.status = "launched";
    s.heat = s.target;
  } else if (action === "reset") {
    Object.assign(s, { status: "idle", heat: 0, taps: 0 });
  }
  return campfireView(sessionId);
}

/** 返回实际计入的次数 */
export function tapCampfire(sessionId, participantId, n, now = Date.now()) {
  const s = stateOf(sessionId);
  if (s.status !== "gathering") return 0;
  const bucket = s.buckets.get(participantId) || { left: BURST, at: now };
  bucket.left = Math.min(BURST, bucket.left + ((now - bucket.at) / 1000) * RATE);
  bucket.at = now;
  const counted = Math.min(Math.floor(bucket.left), Math.max(0, Math.floor(Number(n) || 0)));
  bucket.left -= counted;
  s.buckets.set(participantId, bucket);
  s.heat += counted;
  s.taps += counted;
  filled(s);
  return counted;
}
