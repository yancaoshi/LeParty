// 把要拼的字变成一颗颗星的位置：取每一笔的中心线，沿线等距放星。
const GLYPH = 200; // 取样时每个字的像素大小
const GAP = 0.05; // 星与星的间距（相对字的大小）
const LINE = 1.22; // 行高
const SPACE = 0.5; // 同一行两组字之间的空隙

/** 分行：每组字不拆开，在给定宽高内选字最大的一种排法 */
export function arrange(groups, width, height) {
  let best = null;
  for (let mask = 0; mask < 1 << (groups.length - 1); mask++) {
    const rows = [[groups[0]]];
    for (let i = 1; i < groups.length; i++) {
      if (mask & (1 << (i - 1))) rows.push([groups[i]]);
      else rows.at(-1).push(groups[i]);
    }
    const widest = Math.max(...rows.map((r) => r.reduce((n, g) => n + [...g].length, 0) + (r.length - 1) * SPACE));
    const size = Math.min(width / widest, height / (rows.length * LINE));
    if (!best || size > best.size) best = { rows, size };
  }
  return best;
}

/** Zhang-Suen 细化：把笔画削成一像素宽的中心线 */
function thin(ink, W, H) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const drop = [];
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (!ink[i]) continue;
          const n = [ink[i - W], ink[i - W + 1], ink[i + 1], ink[i + W + 1], ink[i + W], ink[i + W - 1], ink[i - 1], ink[i - W - 1]];
          let count = 0, turns = 0;
          for (let k = 0; k < 8; k++) {
            count += n[k];
            if (!n[k] && n[(k + 1) % 8]) turns++;
          }
          if (count < 2 || count > 6 || turns !== 1) continue;
          const [up, , right, , down, , left] = n;
          if (pass === 0 ? (up && right && down) || (right && down && left) : (up && right && left) || (up && down && left)) continue;
          drop.push(i);
        }
      }
      for (const i of drop) ink[i] = 0;
      if (drop.length) changed = true;
    }
  }
}

/** 一个字的星位，坐标以字的中心为原点、字的大小为 1 */
function glyphDots(char) {
  const W = Math.round(GLYPH * 1.3), H = W;
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `300 ${GLYPH}px "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
  ctx.fillText(char, W / 2, H / 2);
  const data = ctx.getImageData(0, 0, W, H).data;
  const ink = new Uint8Array(W * H);
  for (let i = 0; i < ink.length; i++) ink[i] = data[i * 4 + 3] > 128 ? 1 : 0;
  thin(ink, W, H);

  const around = [-W, 1, W, -1, -W + 1, W + 1, W - 1, -W - 1];
  const next = (i) => around.map((d) => i + d).filter((j) => ink[j]);
  const lineIdx = [...ink.keys()].filter((i) => ink[i]);
  // 从笔画端点开始沿线走，间距才均匀；没有端点的（如“口”）随后补上
  const starts = lineIdx.filter((i) => next(i).length === 1).concat(lineIdx);
  const seen = new Uint8Array(W * H);
  const gap = GLYPH * GAP;
  const dots = [];
  for (const start of starts) {
    if (seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % W, y = (i - x) / W;
      if (dots.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 >= gap * gap)) dots.push([x, y]);
      for (const j of next(i)) if (!seen[j]) { seen[j] = 1; stack.push(j); }
    }
  }
  return dots.map(([x, y]) => [(x - W / 2) / GLYPH, (y - H / 2) / GLYPH]);
}

/** 所有字一次排好。返回以画面中心为原点、y 向上的坐标，以及星与星的间距 */
export function layoutSkyText(groups, width, height) {
  const { rows, size } = arrange(groups, width, height);
  const cache = new Map();
  const points = [];
  rows.forEach((row, r) => {
    const cells = [];
    let x = 0;
    row.forEach((group, g) => {
      if (g) x += SPACE;
      for (const char of group) { cells.push([char, x + 0.5]); x += 1; }
    });
    const cy = ((rows.length - 1) / 2 - r) * LINE;
    for (const [char, cx] of cells) {
      if (!cache.has(char)) cache.set(char, glyphDots(char));
      for (const [dx, dy] of cache.get(char)) points.push({ x: (cx - x / 2 + dx) * size, y: (cy - dy) * size });
    }
  });
  return { points, gap: GAP * size };
}
