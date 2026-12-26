// 已经开出并记账、但大屏还没演完的开奖。演完（或大屏断开、超时）才向全场公布，期间该轮不能押分 / 撤回 / 再次开奖。
export const pendingDraws = new Map(); // lotteryRoundId -> { drawId, sessionId, socketId, timer }
