// 气球升空：气球上写着每个人的姓，缓缓上升；隔几秒请一位到近前亮出全名。
import { nameTag, sample } from "./sprites.js";

// [主色, 暗部, 亮部]
const COLORS = [
  ["#e11d48", "#8a0f2e", "#ff7d98"],
  ["#f59e0b", "#a85a05", "#ffd477"],
  ["#2563eb", "#143a96", "#7fa9ff"],
  ["#10b981", "#06694a", "#70e8c0"],
  ["#8b5cf6", "#4c2a9e", "#c2a8ff"],
  ["#ec4899", "#92215c", "#ff9ccd"],
  ["#f97316", "#a2440a", "#ffb27a"],
];
const COUNT = 20;
const COMPOUND = ["欧阳", "司马", "上官", "诸葛", "东方", "皇甫", "尉迟", "公孙", "慕容", "令狐", "长孙", "宇文", "司徒", "夏侯", "独孤", "南宫"];

/** 取姓：中文名取首字（复姓取两字），其他名字取首字母 */
export function surname(name = "") {
  const n = String(name).trim();
  if (!n) return "友";
  if (!/^[\u4e00-\u9fff]/.test(n)) return n[0].toUpperCase();
  return COMPOUND.find((c) => n.startsWith(c)) || n[0];
}

/** 气球球身：上圆下收，底部收到结扣处 */
function body(r) {
  const p = new Path2D();
  p.moveTo(0, r * 1.22);
  p.bezierCurveTo(-r * 0.25, r * 1.12, -r, r * 0.62, -r, -r * 0.1);
  p.bezierCurveTo(-r, -r * 0.72, -r * 0.55, -r * 1.14, 0, -r * 1.14);
  p.bezierCurveTo(r * 0.55, -r * 1.14, r, -r * 0.72, r, -r * 0.1);
  p.bezierCurveTo(r, r * 0.62, r * 0.25, r * 1.12, 0, r * 1.22);
  p.closePath();
  return p;
}

function drawBalloon(ctx, x, y, r, tilt, [main, dark, light], text) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  // 细线
  ctx.strokeStyle = "rgba(255,235,205,0.6)";
  ctx.lineWidth = Math.max(1, r * 0.022);
  ctx.beginPath();
  ctx.moveTo(0, r * 1.36);
  ctx.bezierCurveTo(-r * 0.35, r * 1.85, r * 0.35, r * 2.25, -tilt * r * 2, r * 2.8);
  ctx.stroke();

  const path = body(r);
  const fill = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.05, 0, 0, r * 1.45);
  fill.addColorStop(0, light);
  fill.addColorStop(0.45, main);
  fill.addColorStop(1, dark);
  ctx.fillStyle = fill;
  ctx.fill(path);

  // 结扣
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(0, r * 1.19);
  ctx.lineTo(-r * 0.13, r * 1.38);
  ctx.quadraticCurveTo(0, r * 1.33, r * 0.13, r * 1.38);
  ctx.closePath();
  ctx.fill();

  // 高光
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.47, -r * 0.55, r * 0.16, r * 0.3, 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.arc(-r * 0.62, -r * 0.14, r * 0.055, 0, Math.PI * 2);
  ctx.fill();

  // 姓
  ctx.fillStyle = "rgba(255,246,222,0.96)";
  ctx.font = `900 ${r * (text.length > 1 ? 0.62 : 0.9)}px "Songti SC", "STSong", serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = r * 0.08;
  ctx.fillText(text, 0, r * 0.04);
  ctx.restore();
}

export function createBalloons(people) {
  let queue = [];
  const balloons = [];
  let featured = null;
  let nextFeature = 2;

  function nextPerson() {
    if (!queue.length) queue = sample(people, people.length);
    return queue.pop();
  }
  function spawn(b, first) {
    Object.assign(b, {
      person: nextPerson(),
      x: Math.random(),
      y: first ? 0.25 + Math.random() * 1.1 : 1.18 + Math.random() * 0.25,
      speed: 0.022 + Math.random() * 0.03,
      sway: Math.random() * 6,
      size: 0.72 + Math.random() * 0.55,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      zoom: 0,
    });
  }
  for (let i = 0; i < Math.min(COUNT, Math.max(10, people.length)); i++) {
    const b = {};
    spawn(b, true);
    balloons.push(b);
  }

  function update(ctx, w, h, t, dt) {
    const unit = Math.min(w, h) / 800;
    if (t > nextFeature) {
      const visible = balloons.filter((b) => b.y > 0.42 && b.y < 0.8 && b.person);
      featured = visible[Math.floor(Math.random() * visible.length)] || null;
      nextFeature = t + 6;
      if (featured) featured.until = t + 4.5;
    }
    for (const b of [...balloons].sort((a, c) => a.zoom - c.zoom || a.size - c.size)) {
      const on = b === featured && t < b.until;
      b.zoom += ((on ? 1 : 0) - b.zoom) * (1 - Math.exp(-2.5 * dt));
      b.y -= b.speed * dt * (on ? 0.35 : 1);
      if (b.y < -0.25) spawn(b, false);
      const r = 58 * unit * b.size * (1 + b.zoom * 0.85);
      const x = b.x * w * 0.92 + w * 0.04 + Math.sin(t * 0.6 + b.sway) * 26 * unit;
      const y = b.y * h;
      const tilt = Math.cos(t * 0.6 + b.sway) * 0.09;
      // 接近顶部标题时淡出，不挡字
      ctx.globalAlpha = Math.max(0.12, Math.min(1, (y - h * 0.1) / (h * 0.18)));
      drawBalloon(ctx, x, y, r, tilt, b.color, surname(b.person?.nickname));
      ctx.globalAlpha = 1;
      if (b.zoom > 0.4 && b.person) {
        ctx.globalAlpha = (b.zoom - 0.4) / 0.6;
        nameTag(ctx, b.person.nickname, x, y + r * 1.5, 30 * unit);
        ctx.globalAlpha = 1;
      }
    }
    return "balloons";
  }

  return { update };
}
