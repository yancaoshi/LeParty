// 3D 篝火：平时一直燃烧，大家添柴时越烧越旺；升空后火星像烟花一样炸开，镜头抬头仰望，是一片散乱的彩色星星。
// 错位成像：每颗星都放在“终点视角”看向某个笔画的视线上，只是远近不同。镜头换到终点的角度时，
// 星星才连成字，并一起变白。星星炸开后不再移动，天空里也没有多余的星。
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { layoutSkyText } from "./skyText.js";

const LAUNCH_SPAN = 4.5; // 烟花陆续升空的时间
const RISE = 1.8, BURST = 1.7; // 上升、炸开
const TURN_AT = 10.5, TURN = 6; // 仰望片刻后，镜头开始换角度
const WHITEN_AT = 15.2, WHITEN = 1.6; // 快对准时一起变白
const HUES = [[1, 0.25, 0.22], [1, 0.55, 0.1], [1, 0.86, 0.2], [0.3, 1, 0.4], [0.2, 0.92, 1], [0.35, 0.5, 1], [0.75, 0.4, 1], [1, 0.4, 0.75]];
const WHITE = [1, 1, 1];
const FOV = 50;
const CAM = new THREE.Vector3(0, 3, 15);
const FIRE_LOOK = new THREE.Vector3(0, 2.7, 0);
const NEAR = 22, FAR = 70; // 星星离终点视角的远近范围
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

/** 仰望星空的镜头：始终看着星空中心。turn 从 0 到 1，由火堆旁仰望移到能看出字的角度 */
const SKY_D = 40;
const skyDir = (turn, out) => {
  const elevation = THREE.MathUtils.degToRad(60 - 25 * turn), azimuth = THREE.MathUtils.degToRad(50 * turn);
  return out.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation));
};
const SKY_CENTER = CAM.clone().addScaledVector(skyDir(0, new THREE.Vector3()), SKY_D);
const skyEye = (turn, out) => skyDir(turn, out).multiplyScalar(-SKY_D).add(SKY_CENTER);
const Y = new THREE.Vector3(0, 1, 0);
// 终点视角（字在这里对齐）和它的朝向
const END = skyEye(1, new THREE.Vector3());
const END_DIR = skyDir(1, new THREE.Vector3());
const END_RIGHT = new THREE.Vector3().crossVectors(END_DIR, Y).normalize();
const END_UP = new THREE.Vector3().crossVectors(END_RIGHT, END_DIR);

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const k = clamp01(v); return k * k * (3 - 2 * k); };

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

export function createBonfire(canvas) {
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

  // 随时飘起的火星
  const embers = glowPoints(420);
  const sparks = Array.from({ length: 420 }, () => ({ life: Math.random(), speed: rand(0.18, 0.5), a: rand(0, 6.28), r: Math.random(), size: rand(0.05, 0.13) }));
  scene.add(embers.points);

  // 升空的星星
  let rise = null;
  let words = [];
  let stars = [];

  function prepare() {
    // 坐标用视角的正切值：乘以距离就是空间位置。上方留给标题，下方留给字幕
    const { points, gap } = layoutSkyText(words, 2 * TAN * camera.aspect * 0.84, 2 * TAN * 0.6);
    // 镜头刚抬头时的视角，用来检查星星看起来够不够散
        const view = new THREE.Matrix4().lookAt(CAM, SKY_CENTER, Y).setPosition(CAM).invert();
    const seen = [];
    const p = new THREE.Vector3();
    stars = points.map(({ x, y }) => {
      const ray = END_DIR.clone().addScaledVector(END_RIGHT, x).addScaledVector(END_UP, y - TAN * 0.06);
      // 沿视线试几个远近，取仰望时离其他星最远的一个：分布均匀，又看不出规律
      let best = null;
      for (let i = 0; i < 12; i++) {
        const depth = rand(NEAR, FAR);
        p.copy(END).addScaledVector(ray, depth).applyMatrix4(view);
        const sx = p.x / -p.z, sy = p.y / -p.z;
        const outside = Math.max(0, Math.abs(sx) - TAN * camera.aspect * 0.95) + Math.max(0, Math.abs(sy) - TAN * 0.92);
        let room = 1;
        for (const o of seen) room = Math.min(room, (o.sx - sx) ** 2 + (o.sy - sy) ** 2);
        const score = room - outside * 10;
        if (!best || score > best.score) best = { depth, sx, sy, score };
      }
      seen.push(best);
      return {
        sx: best.sx, sy: best.sy,
        pos: END.clone().addScaledVector(ray, best.depth),
        from: new THREE.Vector3(rand(-0.5, 0.5), rand(1.2, 3), rand(-0.4, 0.4)),
        jitter: new THREE.Vector3(rand(-0.45, 0.45), rand(-0.45, 0.45), rand(-0.3, 0.3)),
        lag: Math.random(),
        hue: HUES[Math.floor(Math.random() * HUES.length)],
        size: gap * best.depth * rand(0.8, 1.3), // 越远越大，终点看去大小相近
        phase: rand(0, 7),
      };
    });
    // 烟花的炸点：仰望时彼此错开，每颗星从最近的炸点散出
    const shells = [];
    for (let tries = 0; tries < 400 && shells.length < 16; tries++) {
      const c = stars[Math.floor(Math.random() * stars.length)];
      if (shells.every((o) => Math.hypot(o.sx - c.sx, o.sy - c.sy) > TAN * 0.32)) shells.push({ sx: c.sx, sy: c.sy, pos: c.pos });
    }
    shells.forEach((shell, i) => { shell.delay = 0.4 + (i / shells.length) * LAUNCH_SPAN + rand(0, 0.3); });
    for (const star of stars) {
      let best = Infinity;
      for (const c of shells) {
        const d = Math.hypot(c.sx - star.sx, c.sy - star.sy) + rand(0, 0.08);
        if (d < best) { best = d; star.shell = c; }
      }
    }
    if (rise) { scene.remove(rise.points); rise.points.geometry.dispose(); rise.mat.dispose(); }
    rise = glowPoints(stars.length);
    rise.mat.uniforms.scale.value = embers.mat.uniforms.scale.value;
    scene.add(rise.points);
  }

  let ignitedAt = null;
  let size = "";
  let heat = 0;
  const tmp = new THREE.Vector3(), mid = new THREE.Vector3(), look = new THREE.Matrix4(), aim = new THREE.Quaternion();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || size === `${w}x${h}`) return;
    size = `${w}x${h}`;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const scale = (h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    for (const p of [embers, rise]) if (p) p.mat.uniforms.scale.value = scale;
    if (ignitedAt !== null) prepare();
  }

  /** 升空后第 s 秒，逐颗算位置和颜色 */
  function paintStar(i, s, t) {
    const star = stars[i];
    const age = s - star.shell.delay - star.lag * 0.12;
    let bright, size;
    let r = 1, g = 0.5, b = 0.12;

    if (age < RISE) {
      // 上升：一簇橙色火星
      const k = clamp01(age / RISE);
      tmp.copy(star.from).lerp(star.shell.pos, 1 - (1 - k) ** 2).addScaledVector(star.jitter, 0.5 + k);
      tmp.x += Math.sin(s * 9 + star.phase) * 0.12;
      bright = age > 0 ? 0.9 : 0;
      size = 0.25 + (star.size * 1.2 - 0.25) * k * k;
    } else {
      // 炸开：带着各自的颜色散开，落定后不再移动
      const k = clamp01((age - RISE) / BURST);
      tmp.copy(star.shell.pos).addScaledVector(star.jitter, 1.5 * (1 - k)).lerp(star.pos, 1 - (1 - k) ** 3);
      tmp.y -= Math.sin(k * Math.PI) * 0.5;
      const c = smooth(k * 3);
      r += (star.hue[0] - r) * c; g += (star.hue[1] - g) * c; b += (star.hue[2] - b) * c;
      const white = smooth((s - WHITEN_AT) / WHITEN);
      r += (WHITE[0] - r) * white; g += (WHITE[1] - g) * white; b += (WHITE[2] - b) * white;
      // 彩色时各闪各的；变白后亮度基本一致，只留轻微星光
      const twinkle = Math.sin(t * (1.2 + star.lag * 2) + star.phase);
      bright = 1.25 - k * 0.4 + twinkle * 0.2 * k * (1 - white * 0.6) + white * 0.25;
      size = star.size * (1.2 + white * 0.15);
    }
    rise.pos[i * 3] = tmp.x; rise.pos[i * 3 + 1] = tmp.y; rise.pos[i * 3 + 2] = tmp.z;
    rise.color[i * 3] = r * bright; rise.color[i * 3 + 1] = g * bright; rise.color[i * 3 + 2] = b * bright;
    rise.size[i] = size;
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
    // 看天空时收一点辉光，点与点之间不糊在一起
    bloom.strength = 0.75 - flare * 0.3 - smooth((s - 4) / 4) * 0.3 - smooth((s - WHITEN_AT) / WHITEN) * 0.2;
    // 镜头抬起后火星渐隐，不飘进天空混在字里
    const emberFade = 1 - smooth((s - 3) / 3);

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
      const fade = (1 - p.life) * (on ? 1 : 0) * emberFade;
      embers.color.set([1.0 * fade, (0.55 - p.life * 0.35) * fade, 0.12 * fade], i * 3);
      embers.size[i] = p.size * (1 + flare * 0.5);
    });
    embers.commit();

    if (rise) rise.points.visible = s >= 0;
    if (s >= 0) {
      for (let i = 0; i < stars.length; i++) paintStar(i, s, t);
      rise.commit();
    }

    // 镜头：先稍稍后退，由平视抬头仰望，再移到字对齐的角度
    const back = s < 0 ? 0 : smooth(s / 4);
    const tilt = s < 0 ? 0 : smooth((s - 1.8) / 6);
    const turn = s < 0 ? 0 : smooth((s - TURN_AT) / TURN);
    camera.position.set(Math.sin(t * 0.12) * 0.35, CAM.y, CAM.z - 2 + back * 2);
    camera.quaternion.setFromRotationMatrix(look.lookAt(camera.position, FIRE_LOOK, camera.up));
    if (tilt > 0) {
      camera.position.lerp(skyEye(turn, mid), tilt);
      camera.quaternion.slerp(aim.setFromRotationMatrix(look.lookAt(mid, SKY_CENTER, Y)), tilt);
    }
    composer.render();

    return s > WHITEN_AT + WHITEN + 2 ? "end" : "";
  }

  return {
    update,
    ignite(t, text) {
      words = String(text).split(/\s+/).filter(Boolean);
      if (!words.length) words = ["重逢"];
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
