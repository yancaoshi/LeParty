// 3D 篝火：平时一直燃烧，大家添柴时越烧越旺；升空后火星像烟花一样炸成彩色星空（看不出有字），
// 镜头抬头，组成字的星星转为银白色，字才显现。
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const LAUNCH_SPAN = 4.5; // 烟花陆续升空的时间
const RISE = 1.8, BURST = 1.7; // 上升、炸开
const REVEAL_AT = 12.5; // 第一组字开始显形
const PERIOD = 14; // 之后每组字的间隔：变回彩色、挪位、再显形
const MOVE = 3;
const HUES = [[1, 0.25, 0.22], [1, 0.55, 0.1], [1, 0.86, 0.2], [0.3, 1, 0.4], [0.2, 0.92, 1], [0.35, 0.5, 1], [0.75, 0.4, 1], [1, 0.4, 0.75]];
const SILVER = [0.86, 0.93, 1];
const FOV = 50;
const CAM = new THREE.Vector3(0, 3, 15);
const FIRE_LOOK = new THREE.Vector3(0, 2.7, 0);
const ELEVATION = THREE.MathUtils.degToRad(42);
const DIR = new THREE.Vector3(0, Math.sin(ELEVATION), -Math.cos(ELEVATION));
const UP = new THREE.Vector3(0, Math.cos(ELEVATION), Math.sin(ELEVATION));
const SKY_D = 30; // 拼字平面到镜头的距离

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const k = clamp01(v); return k * k * (3 - 2 * k); };

/** 把一组字变成稀疏的点：笔画内随机取点，彼此保持间距。点数只由字决定 */
function sampleDots(text) {
  const W = 900, H = 300;
  const off = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = off.getContext("2d", { willReadFrequently: true });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // 用细笔画取点：每一笔大致是一串点，稀松但笔画多的字也认得出
  ctx.font = "300 260px sans-serif";
  const size = Math.floor(260 * Math.min(1, (W - 40) / ctx.measureText(text).width));
  ctx.font = `300 ${size}px sans-serif`;
  ctx.fillText(text, W / 2, H / 2 + 8);
  const data = ctx.getImageData(0, 0, W, H).data;
  const ink = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (data[(y * W + x) * 4 + 3] > 160) ink.push([x, y]);
  for (let i = ink.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ink[i], ink[j]] = [ink[j], ink[i]];
  }
  const gap = size * 0.047;
  const taken = spacedSet(gap);
  const points = ink.filter(([x, y]) => taken.add(x, y));
  return {
    points: points.map(([x, y]) => [(x - W / 2) / H, (y - H / 2) / H]),
    halfWidth: points.reduce((m, p) => Math.max(m, Math.abs(p[0] - W / 2) / H), 0.5),
    gap: gap / H,
  };
}

/** 网格索引：只接受与已有点距离不小于 gap 的点 */
function spacedSet(gap) {
  const cells = new Map();
  const near = (x, y) => {
    const cx = Math.floor(x / gap), cy = Math.floor(y / gap);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) {
      for (const [px, py] of cells.get(`${i},${j}`) || []) if ((px - x) ** 2 + (py - y) ** 2 < gap * gap) return true;
    }
    return false;
  };
  const put = (x, y) => {
    const key = `${Math.floor(x / gap)},${Math.floor(y / gap)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push([x, y]);
  };
  return { put, add: (x, y) => (near(x, y) ? false : (put(x, y), true)) };
}

/** 发光圆点：大小和颜色逐个指定 */
function glowPoints(count, additive = true) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), color = new Float32Array(count * 3), size = new Float32Array(count);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("color", new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 600 } },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      attribute float size; attribute vec3 color; uniform float scale; varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * scale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vColor, a * a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const commit = () => { for (const k of ["position", "color", "size"]) geo.attributes[k].needsUpdate = true; };
  return { points, pos, color, size, mat, commit };
}

/** 火焰：朝向镜头的平面 + 流动噪声 */
function flameLayer(width, height, seed, z) {
  const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, seed: { value: seed }, power: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float time, seed, power; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        float y = vUv.y;
        float t = time * 1.7;
        float n = fbm(vec2(vUv.x * 4.0 + seed, y * 3.0 - t));
        float n2 = fbm(vec2(vUv.x * 7.0 - seed, y * 5.0 - t * 1.6));
        float x = (vUv.x - 0.5) * 2.0 + (n - 0.5) * 1.1 * y;
        float width = 0.72 * pow(1.0 - y, 0.75) * smoothstep(0.0, 0.16, y + 0.05);
        float body = smoothstep(width, width * 0.25, abs(x));
        float tongue = smoothstep(0.12, 0.62, n2 * 1.25 + (1.0 - y) * 0.55 - y * 0.62);
        float f = body * tongue * smoothstep(0.0, 0.07, y);
        float heat = clamp(f * (1.25 - y) - abs(x) * 0.35, 0.0, 1.0);
        vec3 col = mix(vec3(0.75, 0.07, 0.0), vec3(1.0, 0.42, 0.02), smoothstep(0.05, 0.42, heat));
        col = mix(col, vec3(1.0, 0.86, 0.42), smoothstep(0.48, 0.95, heat));
        gl_FragColor = vec4(col * power, f * 0.72);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.15, z);
  mesh.renderOrder = 2;
  return { mesh, mat, width, height };
}

/** 柴堆、石圈和地面 */
function buildCamp(scene) {
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const bark = new THREE.MeshStandardMaterial({ color: 0x4a2b17, roughness: 0.95, emissive: 0x2a0b00 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand(-0.15, 0.15);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, rand(2.2, 2.7), 9), bark);
    const foot = new THREE.Vector3(Math.cos(a) * 1.25, 0.1, Math.sin(a) * 1.25);
    const tip = new THREE.Vector3(-Math.cos(a) * 0.15, 1.6, -Math.sin(a) * 0.15);
    log.position.copy(foot).add(tip).multiplyScalar(0.5);
    log.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.sub(foot).normalize());
    scene.add(log);
  }
  const stone = new THREE.MeshStandardMaterial({ color: 0x6b625a, roughness: 1, flatShading: true });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(0.26, 0.4), 0), stone);
    rock.position.set(Math.cos(a) * 1.85, 0.16, Math.sin(a) * 1.85);
    rock.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    rock.scale.y = 0.7;
    scene.add(rock);
  }
  const light = new THREE.PointLight(0xff8a2a, 40, 40, 1.7);
  light.position.set(0, 2, 0.6);
  scene.add(light, new THREE.AmbientLight(0x2a3350, 0.7));
  return light;
}

export function createBonfire(canvas, config) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04050d);
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 400);
  camera.position.copy(CAM);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.75, 0.55, 0.18);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const light = buildCamp(scene);
  const flames = [flameLayer(3.4, 4.6, 1.3, -0.2), flameLayer(2.5, 3.6, 7.9, 0.15), flameLayer(1.6, 2.5, 4.2, 0.45)];
  flames.forEach((f) => scene.add(f.mesh));

  // 背景星空
  const sky = glowPoints(1600);
  const twinkle = [];
  for (let i = 0; i < 1600; i++) {
    const a = rand(-Math.PI, Math.PI), e = Math.asin(rand(0.03, 1)), r = 160;
    sky.pos.set([Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, -Math.cos(a) * Math.cos(e) * r], i * 3);
    twinkle.push({ phase: rand(0, 7), speed: rand(0.4, 1.6), base: rand(0.25, 0.8), size: rand(0.5, 1.3) * (Math.random() < 0.04 ? 2.4 : 1) });
  }
  scene.add(sky.points);

  // 随时飘起的火星
  const embers = glowPoints(420);
  const sparks = Array.from({ length: 420 }, () => ({ life: Math.random(), speed: rand(0.18, 0.5), a: rand(0, 6.28), r: Math.random(), size: rand(0.05, 0.13) }));
  scene.add(embers.points);

  // 升空的星星
  let rise = null;
  const words = String(config.finaleWords).split(/\s+/).filter(Boolean);
  let stars = [];
  let layouts = [];
  let visW = 40, visH = 2 * SKY_D * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const skyPoint = (x, y) => CAM.clone().addScaledVector(DIR, SKY_D).addScaledVector(UP, y).add(new THREE.Vector3(x, 0, 0));
  /** 沿视线前后挪一点：屏幕上位置不变，但有远近层次 */
  const along = (point, k) => point.sub(CAM).multiplyScalar(k).add(CAM);

  /** 每组字一套星位：组成字的点 + 同样疏密的陪衬星，彩色时混在一起看不出字 */
  function layout(word) {
    const { points, halfWidth, gap } = sampleDots(word);
    const fit = Math.min(visH * 0.5, (visW * 0.4) / halfWidth);
    const spacing = gap * fit;
    const taken = spacedSet(spacing * 1.05);
    const letters = points.map(([x, y]) => {
      const px = x * fit, py = -y * fit;
      taken.put(px, py);
      return { x: px, y: py, letter: true, pos: skyPoint(px, py), k: 1 };
    });
    const others = [];
    for (let i = 0; i < 60000 && others.length < 5000; i++) {
      const px = rand(-0.62, 0.62) * visW, py = rand(-0.52, 0.62) * visH;
      if (!taken.add(px, py)) continue;
      const k = rand(0.97, 1.25);
      others.push({ x: px, y: py, letter: false, pos: along(skyPoint(px, py), k), k });
    }
    return letters.concat(others);
  }

  function prepare() {
    visW = visH * camera.aspect;
    layouts = (words.length ? words : ["重逢"]).map(layout);
    const count = Math.max(...layouts.map((l) => l.length));
    for (const list of layouts) {
      while (list.length < count) list.push({ x: rand(-0.6, 0.6) * visW, y: rand(-0.5, 0.6) * visH, letter: false, pos: null, k: 1 });
      for (const slot of list) slot.pos ||= skyPoint(slot.x, slot.y);
      // 打乱顺序，挪位时各奔东西
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    }
    // 烟花的炸点：天空里错开排布，每颗星从最近的炸点散出
    const shells = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        shells.push({ x: (col / 4 - 0.5) * visW * 0.82 + rand(-2.5, 2.5), y: (row / 2 - 0.5) * visH * 0.62 + rand(-2, 2) });
      }
    }
    shells.sort(() => Math.random() - 0.5);
    shells.forEach((shell, i) => {
      shell.delay = 0.4 + (i / shells.length) * LAUNCH_SPAN + rand(0, 0.3);
      shell.pos = skyPoint(shell.x, shell.y);
    });
    stars = layouts[0].map((slot) => {
      let shell = shells[0], best = Infinity;
      for (const c of shells) {
        const d = (c.x - slot.x) ** 2 + (c.y - slot.y) ** 2 + rand(0, 12);
        if (d < best) { best = d; shell = c; }
      }
      return {
        shell,
        from: new THREE.Vector3(rand(-0.5, 0.5), rand(1.2, 3), rand(-0.4, 0.4)),
        jitter: new THREE.Vector3(rand(-0.45, 0.45), rand(-0.45, 0.45), rand(-0.3, 0.3)),
        lag: Math.random(),
        hue: HUES[Math.floor(Math.random() * HUES.length)],
        size: rand(0.2, 0.3),
        phase: rand(0, 7),
      };
    });
    if (rise) { scene.remove(rise.points); rise.points.geometry.dispose(); rise.mat.dispose(); }
    rise = glowPoints(stars.length);
    rise.mat.uniforms.scale.value = sky.mat.uniforms.scale.value;
    scene.add(rise.points);
  }

  let ignitedAt = null;
  let size = "";
  let heat = 0;
  const tmp = new THREE.Vector3(), mid = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || size === `${w}x${h}`) return;
    size = `${w}x${h}`;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const scale = (h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    for (const p of [sky, embers, rise]) if (p) p.mat.uniforms.scale.value = scale;
    if (ignitedAt !== null) prepare();
  }

  /** 升空后第 s 秒，逐颗算位置和颜色 */
  function paintStar(i, s, t) {
    const star = stars[i];
    const n = layouts.length;
    const index = Math.max(0, Math.min(n - 1, Math.floor((s - (REVEAL_AT + PERIOD - MOVE - 2)) / PERIOD) + 1));
    const slot = layouts[index][i];
    const local = s - (REVEAL_AT + index * PERIOD); // 相对本组字显形时刻
    const age = s - star.shell.delay - star.lag * 0.12;
    let bright = 1, sizeK = 1;
    let r = 1, g = 0.5, b = 0.12;

    if (index === 0 && age < RISE) {
      // 上升：一簇橙色火星
      const k = clamp01(age / RISE);
      const e = 1 - (1 - k) ** 2;
      tmp.copy(star.from).lerp(star.shell.pos, e).addScaledVector(star.jitter, 0.5 + k);
      tmp.x += Math.sin(s * 9 + star.phase) * 0.12;
      bright = age > 0 ? 0.9 : 0;
      sizeK = 0.8;
    } else if (index === 0 && age < RISE + BURST) {
      // 炸开：各自的颜色
      const k = (age - RISE) / BURST;
      tmp.copy(star.shell.pos).addScaledVector(star.jitter, 1.5 * (1 - k)).lerp(slot.pos, 1 - (1 - k) ** 3);
      tmp.y -= Math.sin(k * Math.PI) * 0.5;
      const c = smooth(k * 3);
      r = 1 + (star.hue[0] - 1) * c; g = 0.5 + (star.hue[1] - 0.5) * c; b = 0.12 + (star.hue[2] - 0.12) * c;
      bright = 1.25 - k * 0.25;
      sizeK = 1.5 - k * 0.5;
    } else {
      tmp.copy(slot.pos);
      if (index > 0) {
        const m = smooth((s - (REVEAL_AT + index * PERIOD - MOVE - 2) - star.lag * 0.6) / MOVE);
        if (m < 1) tmp.copy(layouts[index - 1][i].pos).lerp(slot.pos, m);
      }
      // 从左到右扫过，组成字的星星转银白，其余暗下去
      const shown = smooth((local - (slot.x / visW + 0.5) * 1.6 - star.lag * 0.4) / 1.4);
      const hide = index > 0 ? smooth((local + MOVE + 2) / 1.2) : 1;
      const prev = index > 0 ? layouts[index - 1][i].letter : false;
      [r, g, b] = star.hue;
      bright = 0.62 + 0.2 * Math.sin(t * (1.2 + star.lag * 2) + star.phase);
      if (hide < 1) {
        // 上一组字先变回彩色
        const was = prev ? SILVER : star.hue;
        const dim = prev ? 1.25 : 0.14;
        r = was[0] + (r - was[0]) * hide; g = was[1] + (g - was[1]) * hide; b = was[2] + (b - was[2]) * hide;
        bright = dim + (bright - dim) * hide;
        sizeK = (prev ? 1.45 : 0.75) + (1 - (prev ? 1.45 : 0.75)) * hide;
      }
      if (slot.letter) {
        r += (SILVER[0] - r) * shown; g += (SILVER[1] - g) * shown; b += (SILVER[2] - b) * shown;
        bright += (1.15 + 0.15 * Math.sin(t * 2.4 + star.phase * 2) - bright) * shown;
        sizeK *= 1 + 0.45 * shown;
      } else {
        bright *= 1 - 0.83 * shown;
        sizeK *= 1 - 0.25 * shown;
      }
    }
    rise.pos[i * 3] = tmp.x; rise.pos[i * 3 + 1] = tmp.y; rise.pos[i * 3 + 2] = tmp.z;
    rise.color[i * 3] = r * bright; rise.color[i * 3 + 1] = g * bright; rise.color[i * 3 + 2] = b * bright;
    rise.size[i] = star.size * sizeK * slot.k;
  }

  function update(t, dt, target = 0) {
    resize();
    heat += (target - heat) * (1 - Math.exp(-3 * dt));
    const s = ignitedAt === null ? -1 : t - ignitedAt;
    // 火势：添柴时随热度变旺，升空时猛地蹿起，之后缓缓回落
    const burst = s < 0 ? 0 : smooth(s / 1.2) * (1 - 0.65 * smooth((s - 7) / 6));
    const flare = s < 0 ? heat * 0.75 : burst;
    const grow = 1 + flare * 1.3;
    const flicker = 1 + Math.sin(t * 11) * 0.04 + Math.sin(t * 17.3) * 0.03;
    for (const f of flames) {
      f.mat.uniforms.time.value = t;
      // 三层叠加又有辉光，火变大时要压低亮度，否则中心一片死白
      f.mat.uniforms.power.value = 1 - flare * 0.5;
      f.mesh.scale.set(f.width * (1 + flare * 0.8) * flicker, f.height * grow * flicker, 1);
    }
    light.intensity = 40 * flicker * (1 + flare * 0.6);
    // 显字时收一点辉光，点与点之间不糊在一起
    bloom.strength = 0.75 - flare * 0.3 - (s > REVEAL_AT ? smooth((s - REVEAL_AT) / 2) * 0.25 : 0);

    sparks.forEach((p, i) => {
      p.life += dt * p.speed * (1 + flare * 1.6);
      if (p.life > 1) { p.life %= 1; p.a = rand(0, 6.28); p.r = Math.random(); }
      // 平时只有一部分火星可见，点燃时全部迸出
      const on = i < 130 || flare > 0.05;
      const spread = (0.25 + p.r * 0.8) * (1 + p.life * (1.3 + flare * 2.5));
      embers.pos.set([
        Math.cos(p.a) * spread * 0.8 + Math.sin(t * 1.9 + p.a * 5) * p.life * 0.5,
        0.7 + p.life * (4.5 + flare * 9) * (0.55 + p.r * 0.45),
        Math.sin(p.a) * spread * 0.5,
      ], i * 3);
      const fade = (1 - p.life) * (on ? 1 : 0);
      embers.color.set([1.0 * fade, (0.55 - p.life * 0.35) * fade, 0.12 * fade], i * 3);
      embers.size[i] = p.size * (1 + flare * 0.5);
    });
    embers.commit();

    twinkle.forEach((p, i) => {
      const b = p.base * (0.7 + 0.3 * Math.sin(t * p.speed + p.phase));
      sky.color.set([b * 0.82, b * 0.88, b], i * 3);
      sky.size[i] = p.size;
    });
    sky.commit();

    if (rise) rise.points.visible = s >= 0;
    if (s >= 0) {
      for (let i = 0; i < stars.length; i++) paintStar(i, s, t);
      rise.commit();
    }

    // 镜头：先稍稍后退，再慢慢抬头看向星空
    const back = s < 0 ? 0 : smooth(s / 4);
    const tilt = s < 0 ? 0 : smooth((s - 1.8) / 6);
    camera.position.set(Math.sin(t * 0.12) * 0.35 * (1 - tilt), CAM.y, CAM.z - 2 + back * 2);
    tmp.copy(CAM).addScaledVector(DIR, SKY_D);
    camera.lookAt(mid.copy(FIRE_LOOK).lerp(tmp, tilt));
    composer.render();

    if (s < 0) return "idle";
    if (s < REVEAL_AT - 2) return "rising";
    return s > REVEAL_AT + (layouts.length - 1) * PERIOD + 3 ? "end" : "words";
  }

  return {
    update,
    ignite(t) {
      resize();
      prepare();
      ignitedAt = t;
    },
    reset() { ignitedAt = null; },
    dispose() {
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
