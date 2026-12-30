// 3D 气球升空（晚宴高定版）：香槟金 / 酒红 / 玫瑰金 / 珍珠白 / 琥珀铜 / 午夜蓝
// 饱满圆润的 LatheGeometry 轮廓 + 柔和绸缎金属光泽（去掉刺眼方形反射）+ 姓氏正中对齐 + 飘逸金色丝带。
import * as THREE from "three";
import { sample } from "./sprites.js";

// 与暗红金舞台背景和谐搭配的晚宴配色
const PALETTE = [
  { hex: "#d4a84f", edge: "#6b4710", text: "#2c1705", ribbon: "#f6d98a", metal: 0.62, rough: 0.28 }, // 香槟金
  { hex: "#a31637", edge: "#420412", text: "#fff1d6", ribbon: "#eab85b", metal: 0.35, rough: 0.32 }, // 酒红丝绒
  { hex: "#d4848c", edge: "#5e222b", text: "#fff7ed", ribbon: "#f5c6aa", metal: 0.48, rough: 0.30 }, // 玫瑰金
  { hex: "#e8dfd1", edge: "#6e6254", text: "#3b2314", ribbon: "#e9c46a", metal: 0.25, rough: 0.34 }, // 珍珠白
  { hex: "#c77d32", edge: "#4f2a09", text: "#fff8eb", ribbon: "#f3cb78", metal: 0.55, rough: 0.29 }, // 琥珀铜
  { hex: "#354f8c", edge: "#111b3b", text: "#fef3c7", ribbon: "#d8b467", metal: 0.42, rough: 0.31 }, // 午夜蓝
];
const COUNT = 50;
const rand = (a, b) => a + Math.random() * (b - a);

/** 匀称优雅的真实乳胶气球轮廓（柔顺卵形，避免头重脚轻） */
function createBalloonGeometry() {
  const controlPts = [
    new THREE.Vector2(0.0, -1.16),
    new THREE.Vector2(0.10, -1.14),
    new THREE.Vector2(0.055, -1.04),
    new THREE.Vector2(0.11, -0.96),
    new THREE.Vector2(0.36, -0.82),
    new THREE.Vector2(0.66, -0.56),
    new THREE.Vector2(0.84, -0.22),
    new THREE.Vector2(0.89, 0.16),
    new THREE.Vector2(0.84, 0.54),
    new THREE.Vector2(0.68, 0.86),
    new THREE.Vector2(0.40, 1.09),
    new THREE.Vector2(0.0, 1.18),
  ];
  const smoothPts = new THREE.SplineCurve(controlPts).getPoints(56);
  // 确保首尾端点严格在旋转轴上（避免破面）
  smoothPts[0].x = 0;
  smoothPts[smoothPts.length - 1].x = 0;
  return new THREE.LatheGeometry(smoothPts, 80);
}

/**
 * 贴图：细腻垂直渐变 + 居中柔和圆润体全名
 * LatheGeometry 在 Three.js 中 u=0.5 (x=256) 对应 -Z，因此将 body.rotation.y 基础偏置为 +Math.PI，
 * 即可让 u=0.5（无接缝的正中央）严格正对镜头！
 */
function makeBalloonTexture(pal, fullName) {
  const label = String(fullName || "宾客").trim().slice(0, 6);
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, pal.hex);
  bg.addColorStop(0.55, pal.hex);
  bg.addColorStop(1, pal.edge);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // 柔和顶部缎面亮部（避免塑料感硬白斑）
  const gloss = ctx.createRadialGradient(200, 120, 12, 200, 120, 190);
  gloss.addColorStop(0, "rgba(255,255,255,0.28)");
  gloss.addColorStop(0.5, "rgba(255,255,255,0.06)");
  gloss.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, 512, 512);

  // 按字数自适应字号 + 柔和圆体 + 宽松字间距（逐字绘制）
  const chars = [...label];
  const fontSize = chars.length <= 2 ? 64 : chars.length === 3 ? 54 : chars.length === 4 ? 44 : 36;
  const letterGap = fontSize * 0.24;
  ctx.save();
  ctx.font = `700 ${fontSize}px "Yuanti SC", "Hiragino Maru Gothic ProN", "PingFang SC", "Noto Sans SC", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.text;
  ctx.shadowColor = pal.text === "#2c1705" || pal.text === "#3b2314" ? "rgba(255,248,220,0.35)" : "rgba(0,0,0,0.28)";
  ctx.shadowBlur = 8;
  const totalW = chars.length * fontSize + Math.max(0, chars.length - 1) * letterGap;
  for (const cx of [256, 0, 512]) {
    ctx.save();
    ctx.translate(cx, 192);
    ctx.scale(0.54, 1);
    chars.forEach((ch, idx) => {
      const px = -totalW / 2 + fontSize / 2 + idx * (fontSize + letterGap);
      ctx.fillText(ch, px, 0);
    });
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 精致香槟玻璃质感全名标签 */
function makeNameSprite(fullName) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  const text = String(fullName || "").slice(0, 8);
  ctx.font = '800 52px -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
  const tw = Math.min(430, ctx.measureText(text).width + 80);
  const x = (512 - tw) / 2;
  const y = 24;
  const h = 80;

  const fill = ctx.createLinearGradient(0, y, 0, y + h);
  fill.addColorStop(0, "rgba(38, 12, 22, 0.86)");
  fill.addColorStop(1, "rgba(18, 6, 12, 0.90)");
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, tw, h, 40);
  ctx.fill();

  const border = ctx.createLinearGradient(x, y, x + tw, y + h);
  border.addColorStop(0, "rgba(255, 228, 150, 0.95)");
  border.addColorStop(0.5, "rgba(212, 168, 79, 0.65)");
  border.addColorStop(1, "rgba(255, 228, 150, 0.95)");
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = "#fff4d2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 8;
  ctx.fillText(text, 256, y + h / 2 + 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false }));
  sp.scale.set(3.1, 0.78, 1);
  sp.position.set(0, -1.62, 0.4);
  sp.renderOrder = 25;
  return sp;
}

/** 柔和金色特写背光 */
function makeGlowSprite() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  g.addColorStop(0, "rgba(255, 222, 140, 0.52)");
  g.addColorStop(0.45, "rgba(218, 165, 65, 0.22)");
  g.addColorStop(1, "rgba(218, 165, 65, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  sp.scale.set(4.8, 4.8, 1);
  sp.position.set(0, 0.05, -0.9);
  return sp;
}

/** 优雅微卷的金色细丝带：起点直接插在结扣内部，不脱离 */
function makeRibbon(color) {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const k = i / 16;
    pts.push(new THREE.Vector3(Math.sin(k * Math.PI * 2.0) * 0.10 * k, -1.04 - k * 2.55, Math.cos(k * Math.PI * 1.6) * 0.05 * k));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 24, 0.015, 8, false);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.65, transparent: true, opacity: 0.85 });
  return new THREE.Mesh(geo, mat);
}

/** 缓慢上升的暖金光尘 */
function makeSparkles(count = 160) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const meta = [];
  for (let i = 0; i < count; i++) {
    const x = rand(-19, 19), y = rand(-11, 12), z = rand(-14, 8);
    pos.set([x, y, z], i * 3);
    col.set(Math.random() < 0.78 ? [1, 0.86, 0.48] : [1, 0.72, 0.62], i * 3);
    meta.push({ x, y, z, speed: rand(0.22, 0.7), phase: rand(0, 6.28), sway: rand(0.35, 1.1) });
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(255,250,225,1)");
  g.addColorStop(0.4, "rgba(255,215,120,0.55)");
  g.addColorStop(1, "rgba(255,215,120,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c);
  const mat = new THREE.PointsMaterial({ map, size: 0.36, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending });
  return { points: new THREE.Points(geo, mat), pos, meta };
}

/** 明亮晴空渐变背景贴图（天顶蔚蓝 → 天空蓝 → 暖白地平线） */
function makeSkyTexture() {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 512;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, "#2467ad");
  g.addColorStop(0.28, "#4c9ae0");
  g.addColorStop(0.62, "#8cc8f5");
  g.addColorStop(0.86, "#d9eefc");
  g.addColorStop(1.0, "#fbe9d7");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 柔和漂浮的蓬松白云贴图 */
function makeCloudTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d");
  const puffs = [
    [130, 155, 78], [210, 128, 92], [295, 134, 86],
    [370, 158, 72], [250, 168, 90], [175, 174, 70],
  ];
  for (const [x, y, r] of puffs) {
    const g = ctx.createRadialGradient(x, y - r * 0.18, r * 0.12, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.92)");
    g.addColorStop(0.55, "rgba(250,253,255,0.62)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBalloons3D(canvas, people = []) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const skyTex = makeSkyTexture();
  scene.background = skyTex;
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 120);
  camera.position.set(0, 0, 19);

  // 远景缓缓飘动的白云
  const cloudTex = makeCloudTexture();
  const clouds = Array.from({ length: 8 }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: rand(0.52, 0.85), depthWrite: false });
    const sp = new THREE.Sprite(mat);
    const scale = rand(13, 24);
    sp.scale.set(scale * 2.1, scale, 1);
    const x = -28 + (i / 8) * 60 + rand(-4, 4);
    const y = rand(-6.5, 9.5);
    const z = rand(-38, -22);
    sp.position.set(x, y, z);
    scene.add(sp);
    return { sp, x, y, z, speed: rand(0.28, 0.62) };
  });

  // 明亮阳光布光：暖白日光 + 清透天光 + 柔和地面反光
  const key = new THREE.DirectionalLight("#fff8ea", 2.1);
  key.position.set(8, 14, 15);
  const fill = new THREE.DirectionalLight("#bae6fd", 0.75);
  fill.position.set(-10, -2, 8);
  const rim = new THREE.DirectionalLight("#fef3c7", 0.9);
  rim.position.set(-6, 9, -10);
  const hemi = new THREE.HemisphereLight("#e0f2fe", "#c4b5a0", 1.25);
  scene.add(key, fill, rim, hemi);

  const balloonGeo = createBalloonGeometry();
  const sparkles = makeSparkles(160);
  scene.add(sparkles.points);

  let queue = [];
  function nextPerson() {
    if (!people.length) return { nickname: "宾客" };
    if (!queue.length) queue = sample(people, people.length);
    return queue.pop();
  }

  const items = [];
  function resetBalloon(b, first = false) {
    const person = nextPerson();
    const pal = PALETTE[Math.floor(Math.random() * PALETTE.length)];

    if (b.tex) b.tex.dispose();

    b.tex = makeBalloonTexture(pal, person?.nickname || "宾客");
    b.body.material.map = b.tex;
    b.body.material.metalness = pal.metal;
    b.body.material.roughness = pal.rough;
    b.body.material.needsUpdate = true;
    b.ribbon.material.color.set(pal.ribbon);

    Object.assign(b, {
      person,
      x: rand(-14.5, 14.5),
      y: first ? rand(-10.5, 10.5) : rand(-14.5, -10.5),
      z: rand(-12.5, 1.8),
      speed: rand(0.55, 1.15),
      sway: rand(0, 6.28),
      swayAmp: rand(0.35, 0.9),
      // 轻柔左右摇曳，确保姓氏大都在正面朝向观众
      rotAmp: rand(0.10, 0.22),
      rotSpeed: rand(0.38, 0.72),
      rotPhase: rand(0, 6.28),
      scale: rand(0.68, 1.14),
      zoom: 0,
      until: 0,
    });
  }

  const total = Math.min(COUNT, Math.max(22, people.length || 24));
  for (let i = 0; i < total; i++) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.3,
      metalness: 0.45,
      transparent: true,
      opacity: 1,
    });
    const body = new THREE.Mesh(balloonGeo, mat);
    const ribbon = makeRibbon("#e9c46a");
    const glow = makeGlowSprite();
    group.add(glow, body, ribbon);
    scene.add(group);
    const b = { group, body, ribbon, glow, tex: null };
    resetBalloon(b, true);
    items.push(b);
  }

  let featured = null;
  let nextFeature = 1.8;
  let sizeKey = "";

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || sizeKey === `${w}x${h}`) return;
    sizeKey = `${w}x${h}`;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function update(t, dt) {
    resize();

    camera.position.x = Math.sin(t * 0.16) * 0.7;
    camera.position.y = Math.cos(t * 0.12) * 0.25;
    camera.lookAt(0, 0.2, 0);

    // 白云缓慢向右飘过晴空
    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x > 46) c.x = -46;
      c.sp.position.x = c.x;
    }

    sparkles.meta.forEach((m, i) => {
      const y = ((m.y + 11 + t * m.speed) % 24) - 11;
      const x = m.x + Math.sin(t * 0.45 + m.phase) * m.sway;
      sparkles.pos.set([x, y, m.z], i * 3);
    });
    sparkles.points.geometry.attributes.position.needsUpdate = true;

    if (t > nextFeature) {
      const visible = items.filter((b) => b.y > -4.2 && b.y < 3.0 && b.person);
      featured = visible[Math.floor(Math.random() * visible.length)] || null;
      nextFeature = t + 6.2;
      if (featured) featured.until = t + 4.6;
    }

    for (const b of items) {
      const on = b === featured && t < b.until;
      b.zoom += ((on ? 1 : 0) - b.zoom) * (1 - Math.exp(-2.8 * dt));
      b.y += b.speed * dt * (on ? 0.15 : 1);
      if (b.y > 12.2) resetBalloon(b, false);

      const bobX = Math.sin(t * 0.55 + b.sway) * b.swayAmp;
      const targetX = THREE.MathUtils.lerp(b.x + bobX, 0, b.zoom * 0.92);
      const targetY = THREE.MathUtils.lerp(b.y, -0.35, b.zoom * 0.65);
      const targetZ = THREE.MathUtils.lerp(b.z, 8.8, b.zoom);

      b.group.position.set(targetX, targetY, targetZ);
      b.group.scale.setScalar(b.scale * (1 + b.zoom * 0.42));

      // 基础旋转 Math.PI 让贴图 u=0.5 严格正对镜头；特写时平滑归正
      const gentleYaw = Math.sin(t * b.rotSpeed + b.rotPhase) * b.rotAmp;
      b.body.rotation.y = Math.PI + gentleYaw * (1 - b.zoom * 0.92);
      b.group.rotation.z = Math.cos(t * 0.55 + b.sway) * 0.065 * (1 - b.zoom * 0.7);

      // 靠近顶部标题区域时柔和淡出，不遮挡大标题
      const topFade = Math.max(0.18, Math.min(1, (8.6 - targetY) / 3.4));
      const alpha = b.zoom > 0.1 ? 1 : topFade;
      b.body.material.opacity = alpha;
      b.ribbon.material.opacity = alpha * 0.82;

      // 丝带与气球一体，不再单独晃动以免脱离结扣
      b.glow.material.opacity = b.zoom * 0.9;
    }

    renderer.render(scene, camera);
  }

  return {
    update,
    dispose() {
      balloonGeo.dispose();
      skyTex.dispose();
      cloudTex.dispose();
      for (const c of clouds) c.sp.material.dispose();
      sparkles.points.geometry.dispose();
      sparkles.points.material.map?.dispose();
      sparkles.points.material.dispose();
      for (const b of items) {
        b.tex?.dispose();
        b.body.material.dispose();
        b.ribbon.geometry.dispose();
        b.ribbon.material.dispose();
        b.glow.material.map?.dispose();
        b.glow.material.dispose();
      }
      renderer.dispose();
    },
  };
}
