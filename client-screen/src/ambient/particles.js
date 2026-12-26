// 头像 + 光点的粒子舞台。两套剧本：
//   fire   中场：一团火 → 满天星 → 拼字 → 再燃起
//   finale 结尾：当年合影 → 岁月流转各奔东西 → 重新汇聚拼字，期待下次重逢
// 不限总时长，一直循环。
import { faceSprite, nameTag, sample } from "./sprites.js";

const FACES = 56;
const SPARKS = 760;
const WORD_TIME = 10; // 每组字：飞到位 + 停留

const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function glowDot(color) {
  const c = Object.assign(document.createElement("canvas"), { width: 32, height: 32 });
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return c;
}

/** 把一组字画到离屏画布上均匀取点；字多时整体缩小以放得下 */
export function sampleWord(text, count) {
  const W = 900, H = 300;
  const off = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = off.getContext("2d");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 270px sans-serif";
  const size = Math.floor(270 * Math.min(1, (W - 40) / ctx.measureText(text).width));
  ctx.font = `900 ${size}px sans-serif`;
  ctx.fillText(text, W / 2, H / 2 + 10);
  const data = ctx.getImageData(0, 0, W, H).data;
  let points = [];
  // 调整取点间距，使点数刚好略多于粒子数，笔画才能铺匀
  for (let step = 12; step >= 3; step--) {
    points = [];
    for (let y = 0; y < H; y += step) {
      for (let x = 0; x < W; x += step) if (data[(y * W + x) * 4 + 3] > 128) points.push([(x - W / 2) / H, (y - H / 2) / H]);
    }
    if (points.length >= count) break;
  }
  const halfWidth = points.reduce((m, p) => Math.max(m, Math.abs(p[0])), 0.5);
  return { points: sample(points, points.length).slice(0, count), halfWidth };
}

export function createParticles(script, people, config) {
  const warm = glowDot("rgba(255,170,60,0.9)");
  const hot = glowDot("rgba(255,90,40,0.85)");
  const cool = glowDot("rgba(170,200,255,0.85)");
  const span = Math.max(0, config.endYear - config.startYear);
  const words = String(script === "fire" ? config.fireWords : config.finaleWords).split(/\s+/).filter(Boolean);
  const intro = script === "fire"
    ? [{ key: "fire", time: 22 }, { key: "burst", time: 9 }, { key: "stars", time: 20 }]
    : [{ key: "photo", time: 14 }, { key: "years", time: 18 }, { key: "orbit", time: 10 }];
  // 结尾剧本最后一组字多停一会儿
  const phases = [
    ...intro,
    ...words.map((word, i) => ({ key: "word", word, index: i, time: WORD_TIME + (script === "finale" && i === words.length - 1 ? 10 : 0) })),
  ];
  const LOOP = phases.reduce((s, p) => s + p.time, 0);
  const shapes = new Map();
  let particles = [];
  let cycle = -1;

  /** 每一轮换一批人 */
  function cast() {
    const chosen = sample(people, FACES);
    particles = Array.from({ length: chosen.length + SPARKS }, (_, i) => {
      const person = chosen[i];
      return {
        person,
        old: person && faceSprite(person, person.photo_old || person.photo_now),
        now: person && faceSprite(person, person.photo_now || person.photo_old),
        dot: i % 3 === 0 ? hot : warm,
        a: Math.random(), b: Math.random(), c: Math.random(),
        x: null, y: null, px: 0, py: 0,
      };
    });
  }

  function update(ctx, w, h, t, dt) {
    const loop = Math.floor(t / LOOP);
    if (loop !== cycle) {
      cycle = loop;
      const before = particles;
      cast();
      // 换人时沿用位置，画面不跳
      particles.forEach((p, i) => { if (before[i]) { p.x = before[i].x; p.y = before[i].y; } });
    }
    let local = t % LOOP;
    let phase = phases[0];
    for (const p of phases) {
      phase = p;
      if (local < p.time) break;
      local -= p.time;
    }
    const k = local / phase.time;
    const cx = w / 2;
    const cy = h * 0.6;
    const S = Math.min(w * 0.9, h * 0.74);
    const faces = particles.filter((p) => p.person).length;
    const spotlight = (phase.key === "stars" || phase.key === "orbit") && faces ? Math.floor(local / 3) % faces : -1;
    let shape = null;
    if (phase.key === "word") {
      if (!shapes.has(phase.word)) shapes.set(phase.word, sampleWord(phase.word, FACES + SPARKS));
      shape = shapes.get(phase.word);
    }
    const cols = Math.max(1, Math.ceil(Math.sqrt(faces * 2.2)));
    const rows = Math.max(1, Math.ceil(faces / cols));

    particles.forEach((p, i) => {
      const isFace = !!p.person;
      let tx, ty, rate, alpha = 1, scale = 1;
      if (phase.key === "fire") {
        // 水滴状火焰：下部饱满、顶部收尖，火星不断向上飘
        const u = isFace ? (((i * 0.618) % 1) * 0.7 + 0.02 + Math.sin(t * 0.9 + p.a * 9) * 0.02) : (p.a + t * (0.05 + p.b * 0.12)) % 1;
        const width = S * 0.5 * Math.sin(Math.PI * clamp01(u * 0.62 + 0.14)) * Math.pow(1 - u * 0.9, 1.1);
        const side = p.c * 2 - 1;
        tx = cx + side * width + Math.sin(t * 2.2 + u * 7) * S * 0.07 * u * u + Math.sin(t * 3 + p.c * 12) * S * 0.012;
        ty = cy + S * 0.36 - u * S * 0.82;
        rate = 2.2;
        alpha = isFace ? 1 : 1 - u;
        if (!isFace && u < 0.03 && p.y !== null) { p.x = tx; p.y = ty; }
        scale = isFace ? 0.68 - u * 0.2 : 1.15;
      } else if (phase.key === "burst" || phase.key === "stars") {
        const drift = t * (0.004 + p.c * 0.006);
        tx = ((p.a + Math.sin(drift + p.b * 6) * 0.03) * 0.94 + 0.03) * w;
        ty = ((p.b + Math.cos(drift + p.a * 6) * 0.03) * 0.72 + 0.24) * h;
        rate = phase.key === "burst" ? 0.9 : 0.5;
        alpha = 0.35 + 0.45 * Math.abs(Math.sin(t * (0.5 + p.c) + p.a * 20));
        scale = isFace ? 0.6 + p.c * 0.35 : 0.7;
      } else if (phase.key === "photo") {
        // 当年的大合影：头像排队站好，光点在四周缓缓浮动
        if (isFace) {
          const col = i % cols, row = Math.floor(i / cols);
          const gap = Math.min((w * 0.62) / cols, (h * 0.5) / rows);
          tx = cx + (col - (cols - 1) / 2) * gap + (row % 2 ? gap * 0.18 : -gap * 0.18);
          ty = cy + (row - (rows - 1) / 2) * gap;
          scale = Math.min(1, gap / (S * 0.11));
        } else {
          tx = ((p.a + Math.sin(t * 0.03 + p.b * 6) * 0.02) * 0.96 + 0.02) * w;
          ty = ((p.b + Math.cos(t * 0.03 + p.a * 6) * 0.02) * 0.72 + 0.24) * h;
          alpha = 0.35;
          scale = 0.6;
        }
        rate = 1.6;
      } else if (phase.key === "years" || phase.key === "orbit") {
        // 岁月星轨：沿着各自的椭圆轨道慢慢越走越远
        const out = phase.key === "years" ? clamp01(k * 1.15) : 1;
        const radius = (0.06 + p.b * 0.94) * out + 0.04;
        const angle = p.a * Math.PI * 2 + t * (0.03 + (1 - p.b) * 0.08);
        tx = cx + Math.cos(angle) * radius * w * 0.47;
        ty = cy + Math.sin(angle) * radius * h * 0.36;
        rate = 1.4;
        alpha = phase.key === "orbit" ? 0.45 + 0.4 * Math.abs(Math.sin(t * (0.4 + p.c) + p.a * 9)) : 0.9;
        scale = isFace ? 0.78 - radius * 0.25 : 0.7;
      } else {
        const point = shape.points[i % shape.points.length] || [0, 0];
        const fit = Math.min(S * 1.02, (w * 0.46) / shape.halfWidth);
        tx = cx + point[0] * fit + Math.sin(t * 1.3 + p.a * 20) * 3;
        ty = cy - S * 0.04 + point[1] * fit + Math.cos(t * 1.1 + p.b * 20) * 3;
        rate = local < 3 ? 0.4 + local * 0.9 : 3;
        // 汉字笔画细，头像缩小，只点缀其上
        alpha = isFace ? 0.95 : 0.9;
        scale = isFace ? 0.45 : 0.8;
      }
      if (i === spotlight) { alpha = 1; scale = 1.8; }
      if (p.x === null) { p.x = tx; p.y = ty; }
      p.px = p.x;
      p.py = p.y;
      p.x = ease(p.x, tx, rate, dt);
      p.y = ease(p.y, ty, rate, dt);
      p.alpha = alpha;
      p.scale = scale;
    });

    const unit = S / 720;
    const flying = phase.key === "word" && local < 3.5;
    const trails = flying || phase.key === "years";
    ctx.globalCompositeOperation = "lighter";
    for (const p of particles) {
      if (p.person) continue;
      const dot = (phase.key === "stars" || phase.key === "orbit") && p.c > 0.45 ? cool : p.dot;
      const r = (9 + p.b * 14) * unit * (p.scale || 1);
      ctx.globalAlpha = p.alpha * 0.85;
      // 汇聚和远去时拖出尾迹
      if (trails) {
        ctx.strokeStyle = "rgba(255,200,110,0.45)";
        ctx.lineWidth = 2 * unit;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - (p.x - p.px) * 10, p.y - (p.y - p.py) * 10);
        ctx.stroke();
      }
      ctx.drawImage(dot, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = "source-over";
    const then = ["fire", "burst", "stars", "photo", "years"].includes(phase.key);
    particles.forEach((p, i) => {
      if (!p.person) return;
      const d = 66 * unit * p.scale * 1.5;
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(then ? p.old : p.now, p.x - d / 2, p.y - d / 2, d, d);
      if (i === spotlight) nameTag(ctx, p.person.nickname, p.x, p.y + d * 0.34, 24 * unit);
    });

    // 文案与年份
    const fade = clamp01(Math.min(local / 1.5, (phase.time - local) / 1.5));
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#fde8b0";
    const line = (text, y, px, alpha = fade) => {
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${px * unit}px sans-serif`;
      ctx.fillText(text, cx, y);
    };
    const bottom = h * 0.93;
    if (phase.key === "fire") line("聚是一团火", bottom, 40);
    if (phase.key === "stars") line("散作满天星", bottom, 40);
    if (phase.key === "photo") line(`${config.startYear} · 那一年的我们`, bottom, 40);
    if (phase.key === "years") {
      line(String(Math.round(config.startYear + span * clamp01(k * 1.1))), cy, 140, fade * 0.92);
      line("时光把我们带向四面八方", bottom, 36);
    }
    if (phase.key === "orbit") line("无论走到哪里", bottom, 38);
    if (phase.key === "word" && script === "finale") line(`${config.endYear} · 期待下次重逢`, bottom, 44, phase.index ? 1 : clamp01(local / 2));
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    return phase.key;
  }

  return { update };
}
