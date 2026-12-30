// 3D 版专用赛道（单位：像素，弹珠直径 48）。
// 约束：任何固定件或转板，与两侧墙、与别的部件之间的空隙都大于一颗弹珠，否则会卡住。
export const TRACK = { width: 600, height: 8080, gateY: 720, finishY: 7940 };
export const GATES = [{ y: 3280 }];

export const PEGS = [];
export const WALLS = [];
export const SPINNERS = [];

const wall = (x1, y1, x2, y2) => WALLS.push({ x1, y1, x2, y2 });
/** 挡钉阵：离侧墙约 100，钉与钉之间大于两颗球，避免两颗并排“架桥”堵住 */
function pegField(top, rows, r, bounce) {
  for (let row = 0; row < rows; row++) {
    for (const x of row % 2 ? [172, 300, 428] : [108, 236, 364, 492]) PEGS.push({ x, y: top + row * 115, r, bounce });
  }
}
const bumpers = (top) => {
  for (const [x, dy] of [[170, 0], [430, 0], [300, 130]]) PEGS.push({ x, y: top + dy, r: 26, bounce: 1.15 });
};
// 对侧小斜坡（顺着主斜坡落点下移，够陡不架桥）：接住抛向墙边的弹珠，汇入下方旋转挡板
const lip = (side, y) => (side === "right" ? wall(600, y + 5, 528, y + 55) : wall(0, y + 5, 72, y + 55));

// 第一段
pegField(860, 3, 7, 0.6);
wall(0, 1300, 390, 1455);
wall(600, 1600, 210, 1755);
wall(0, 1900, 360, 2045);
lip("right", 2045);
SPINNERS.push({ x: 450, y: 2235, len: 78, speed: -2.6 }, { x: 200, y: 2245, len: 98, speed: 2.4 }, { x: 320, y: 2500, len: 108, speed: 3 });
bumpers(2710);
// 闸门 y=3280：上下各留出 300 以上的空场，弹起来才打得乱
pegField(3610, 3, 7, 0.75);
wall(600, 3970, 210, 4125);
wall(0, 4270, 360, 4415);
lip("right", 4415);
SPINNERS.push({ x: 440, y: 4610, len: 90, speed: -3 }, { x: 170, y: 4635, len: 94, speed: 3 });
bumpers(4825);
wall(600, 5020, 210, 5175);
wall(0, 5320, 360, 5465);
lip("right", 5465);
SPINNERS.push({ x: 450, y: 5660, len: 78, speed: -2.8 }, { x: 200, y: 5670, len: 98, speed: 2.6 });
pegField(5890, 3, 7, 0.7);
wall(600, 6260, 210, 6415);
wall(0, 6560, 360, 6705);
lip("right", 6705);
SPINNERS.push({ x: 440, y: 6900, len: 108, speed: -3 }, { x: 170, y: 6925, len: 94, speed: 3 });
pegField(7135, 2, 8, 0.95);
SPINNERS.push({ x: 300, y: 7455, len: 128, speed: 2.8 });
wall(0, 7640, 232, 7790);
wall(600, 7640, 368, 7790);
