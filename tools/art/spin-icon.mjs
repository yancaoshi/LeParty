// 由 App 图标生成旋转的闪光球动图：外圈光晕取自原图，镜面按原图颜色在球面上重画并转动。
// 用法：node tools/art/spin-icon.mjs （需要 ImageMagick 的 magick 和 libwebp 的 cwebp、webpmux）
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const icons = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client-shared/assets/icons");
const N = 1024, CX = 515, CY = 511, RADIUS = 388; // 球在原图里的位置
const ROWS = 22, COLS = 48;
const PERIOD = 12; // 镜面明暗每 12 列重复，转过 12 列（90°）就首尾相接
const FRAMES = 24, FRAME_MS = 80;
const SIZES = [512, 320]; // 大屏、手机
const GROUT = [40, 28, 48];
const FIXED = [[241, 243], [795, 250], [232, 765], [795, 765]]; // 球边缘的星芒，保持常亮
const TWINKLE = [[360, 400, 1], [668, 400, 1], [377, 715, 0.55], [562, 715, 0.5]]; // 球面星芒，轮流闪

const src = execFileSync("magick", [path.join(icons, "icon-1024.png"), "-depth", "8", "rgba:-"], { maxBuffer: 1 << 26 });
const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 + 1;
const mod = (a, b) => ((a % b) + b) % b;

// 采样正面每块镜面的颜色
const tiles = [];
for (let r = 0; r < ROWS; r++) {
  const lat = ((r + 0.5) / ROWS - 0.5) * Math.PI;
  for (let k = -COLS / 4; k < COLS / 4; k++) {
    const lon = ((k + 0.5) / COLS) * Math.PI * 2;
    const x = CX + RADIUS * Math.cos(lat) * Math.sin(lon), y = CY + RADIUS * Math.sin(lat);
    const color = [0, 0, 0];
    for (let dy = -4; dy <= 4; dy += 4) for (let dx = -4; dx <= 4; dx += 4) {
      const i = (Math.round(y + dy) * N + Math.round(x + dx)) * 4;
      for (let q = 0; q < 3; q++) color[q] += src[i + q] / 9;
    }
    tiles.push({ r, k, x, y, color });
  }
}
/** 某个位置的环境光色：附近镜面颜色的平均，不随球转动 */
function ambient(x, y) {
  const out = [0, 0, 0];
  let sum = 0;
  for (const t of tiles) {
    const w = Math.exp(-((t.x - x) ** 2 + (t.y - y) ** 2) / (2 * 62 ** 2));
    sum += w;
    for (let q = 0; q < 3; q++) out[q] += t.color[q] * w;
  }
  // 平均后颜色会发灰，补回饱和度
  const l = lum(out) / sum;
  return out.map((v) => Math.max(8, Math.min(255, (l + (v / sum - l) * 1.45) * 1.1)));
}
// 每块镜面自身的明暗，随球转动
const facet = Array.from({ length: ROWS }, () => new Array(PERIOD));
for (const t of tiles) if (t.k >= -PERIOD / 2 && t.k < PERIOD / 2) facet[t.r][mod(t.k, PERIOD)] = Math.min(2.4, Math.max(0.42, lum(t.color) / lum(ambient(t.x, t.y))));

const star = (x, y, sx, sy, size) => {
  const dx = Math.abs(x - sx) / size, dy = Math.abs(y - sy) / size, d = Math.hypot(dx, dy);
  if (d > 1.1) return 0;
  const arm = (a, b) => Math.max(0, 1 - a) ** 2 * Math.exp(-b * 70);
  return Math.min(1.3, arm(dx, dy) + arm(dy, dx) + 0.4 * arm(d * 1.6, Math.abs(dx - dy) * 0.9) + Math.exp(-d * d * 90));
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "spin-icon-"));
for (let f = 0; f < FRAMES; f++) {
  const shift = (f / FRAMES) * PERIOD;
  const out = Buffer.from(src);
  const cache = new Map();
  for (let y = CY - RADIUS; y <= CY + RADIUS; y++) {
    for (let x = CX - RADIUS; x <= CX + RADIUS; x++) {
      const nx = (x - CX) / RADIUS, ny = (y - CY) / RADIUS, rr = Math.hypot(nx, ny);
      if (rr >= 1) continue;
      const lat = Math.asin(ny), u = (lat / Math.PI + 0.5) * ROWS;
      const lon = Math.asin(Math.max(-1, Math.min(1, nx / Math.cos(lat))));
      const v = (lon / (Math.PI * 2)) * COLS - shift;
      const r = Math.min(ROWS - 1, Math.floor(u)), k = Math.floor(v);
      const key = r * 1000 + k;
      if (!cache.has(key)) {
        const la = ((r + 0.5) / ROWS - 0.5) * Math.PI;
        const lo = Math.max(-1.5, Math.min(1.5, ((k + 0.5 + shift) / COLS) * Math.PI * 2));
        const g = facet[r][mod(k, PERIOD)];
        // 亮的镜面偏白，像在反光
        const white = Math.max(0, g - 1.35) * 0.45;
        cache.set(key, ambient(CX + RADIUS * Math.cos(la) * Math.sin(lo), CY + RADIUS * Math.sin(la)).map((c) => { const b = c * g; return b + (255 - b) * white; }));
      }
      // 到镜面边缘的距离（像素），画出缝隙和亮边
      const fu = u - Math.floor(u), fv = v - k;
      const du = Math.min(fu, 1 - fu) * (RADIUS * Math.PI / ROWS) * Math.max(0.25, Math.cos(lat));
      const dv = Math.min(fv, 1 - fv) * ((RADIUS * Math.PI * 2) / COLS) * Math.cos(lat) * Math.max(0.12, Math.cos(lon));
      const d = Math.min(du, dv), body = Math.min(1, Math.max(0, (d - 1.2) / 1.4)), rim = Math.max(0, 1 - Math.abs(d - 4) / 2.2) * 0.2;
      const sheen = 1.07 - 0.14 * (fu * 0.6 + fv * 0.4);
      const edge = Math.min(1, (1 - rr) * RADIUS / 2);
      let light = 0;
      for (const [sx, sy] of FIXED) light += star(x, y, sx, sy, 118);
      TWINKLE.forEach(([sx, sy, s], i) => { light += s * star(x, y, sx, sy, 104) * (0.35 + 0.95 * (0.5 + 0.5 * Math.cos((f / FRAMES + i / TWINKLE.length) * Math.PI * 2)) ** 2); });
      const color = cache.get(key), i = (y * N + x) * 4;
      for (let q = 0; q < 3; q++) {
        let c = GROUT[q] + (color[q] * sheen + (255 - color[q]) * rim - GROUT[q]) * body;
        c += (255 - c) * Math.min(1, light);
        out[i + q] = Math.max(0, Math.min(255, src[i + q] + (c - src[i + q]) * edge));
      }
      out[i + 3] = 255;
    }
  }
  const name = path.join(tmp, String(f).padStart(2, "0"));
  for (const size of SIZES) execFileSync("magick", ["-size", `${N}x${N}`, "-depth", "8", "rgba:-", "-resize", `${size}x${size}`, `${name}-${size}.png`], { input: out });
}
for (const size of SIZES) {
  const frames = fs.readdirSync(tmp).filter((n) => n.endsWith(`-${size}.png`)).sort().map((n) => path.join(tmp, n));
  for (const n of frames) execFileSync("cwebp", ["-quiet", "-q", "70", "-m", "6", n, "-o", `${n}.webp`]);
  const file = path.join(icons, `icon-spin-${size}.webp`);
  // 每帧整张替换（+1 清空、-b 不混合），否则半透明光晕会越叠越实
  execFileSync("webpmux", [...frames.flatMap((n) => ["-frame", `${n}.webp`, `+${FRAME_MS}+0+0+1-b`]), "-loop", "0", "-o", file], { stdio: "ignore" });
  console.log(file, Math.round(fs.statSync(file).size / 1024) + "KB");
}
console.log("逐帧预览：" + tmp);
