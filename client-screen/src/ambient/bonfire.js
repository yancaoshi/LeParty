// 3D 篝火：平时一直燃烧，大家添柴时越烧越旺；升空后火星像烟花一样炸开，镜头抬头仰望，是一片散乱的彩色星星。
// 错位成像：每颗星都放在“终点视角”看向某个笔画的视线上，只是远近不同。镜头换到终点的角度时，
// 星星才连成字，并一起变白。星星炸开后不再移动，天空里也没有多余的星。
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { layoutSkyText } from "./skyText.js";

const LAUNCH_SPAN = 4.2; // 火焰火星陆续从火堆涌出的时间
const RISE = 5.4; // 单颗火星明显加速冲入深空的时间
const TURN_AT = 9.8, TURN = 2.2; // 抬头看火星飞远后快速对齐成字
const EMBER_COL = [1, 0.50, 0.10];
const GOLD_COL = [1, 0.79, 0.28];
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
        float t = time * 1.15;
        float n = fbm(vec2(vUv.x * 3.6 + seed, y * 2.6 - t));
        float n2 = fbm(vec2(vUv.x * 6.0 - seed, y * 4.2 - t * 1.25));
        float x = (vUv.x - 0.5) * 2.0 + (n - 0.5) * 0.95 * y;
        float width = 0.72 * pow(1.0 - y, 0.75) * smoothstep(0.0, 0.18, y + 0.05);
        float body = smoothstep(width, width * 0.22, abs(x));
        float tongue = smoothstep(0.08, 0.72, n2 * 1.2 + (1.0 - y) * 0.55 - y * 0.58);
        float f = body * tongue * smoothstep(0.0, 0.09, y);
        float heat = clamp(f * (1.2 - y) - abs(x) * 0.35, 0.0, 1.0);
        vec3 col = mix(vec3(0.75, 0.07, 0.0), vec3(1.0, 0.42, 0.02), smoothstep(0.05, 0.45, heat));
        col = mix(col, vec3(1.0, 0.86, 0.42), smoothstep(0.5, 0.96, heat));
        gl_FragColor = vec4(col * power, f * 0.68);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.15, z);
  mesh.renderOrder = 2;
  return { mesh, mat, width, height };
}

/** 生成木柴树皮纹理，避免纯色圆柱显得单调 */
function makeBarkTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#5c341d";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256;
    const w = 2 + Math.random() * 6;
    ctx.fillStyle = i % 3 === 0 ? "rgba(32,16,8,0.65)" : i % 3 === 1 ? "rgba(118,68,36,0.45)" : "rgba(255,110,30,0.08)";
    ctx.fillRect(x, 0, w, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** 柴堆、炭火床、石圈和地面 */
function buildCamp(scene) {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 64),
    new THREE.MeshStandardMaterial({ color: 0x261c15, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // 底部炭火床（暗红到橙红发光，衬出木柴轮廓）
  const coalCanvas = document.createElement("canvas");
  coalCanvas.width = 128; coalCanvas.height = 128;
  const cctx = coalCanvas.getContext("2d");
  const grad = cctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, "rgba(255,190,70,1)");
  grad.addColorStop(0.35, "rgba(255,88,20,0.95)");
  grad.addColorStop(0.7, "rgba(120,24,6,0.75)");
  grad.addColorStop(1, "rgba(20,8,4,0)");
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, 128, 128);
  const coalTex = new THREE.CanvasTexture(coalCanvas);
  coalTex.colorSpace = THREE.SRGBColorSpace;
  const coalBed = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 32),
    new THREE.MeshBasicMaterial({ map: coalTex, transparent: true, depthWrite: false })
  );
  coalBed.rotation.x = -Math.PI / 2;
  coalBed.position.y = 0.04;
  scene.add(coalBed);

  // 几块暗红炭块点缀在柴堆底座
  const emberMat = new THREE.MeshStandardMaterial({ color: 0x2a140d, emissive: 0xd93a06, emissiveIntensity: 1.1, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const a = rand(0, Math.PI * 2), r = rand(0.25, 1.15);
    const coal = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(0.14, 0.28), 0), emberMat);
    coal.position.set(Math.cos(a) * r, rand(0.08, 0.2), Math.sin(a) * r);
    coal.scale.set(rand(0.9, 1.4), rand(0.45, 0.75), rand(0.9, 1.3));
    coal.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    scene.add(coal);
  }

  const barkTex = makeBarkTexture();
  const bark = new THREE.MeshStandardMaterial({
    map: barkTex,
    color: 0x8f5b38,
    roughness: 0.88,
    emissive: 0x3b1202,
    emissiveIntensity: 0.65,
  });
  const endCap = new THREE.MeshStandardMaterial({ color: 0xa46c40, roughness: 0.85, emissive: 0x1c0802 });
  const logMats = [bark, endCap, endCap];

  // 外圈斜架大木柴（锥形柴堆，加宽加高避免被火焰完全遮住）
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rand(-0.12, 0.12);
    const len = rand(2.9, 3.5);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, len, 10), logMats);
    const foot = new THREE.Vector3(Math.cos(a) * 1.65, 0.14, Math.sin(a) * 1.65);
    const tip = new THREE.Vector3(-Math.cos(a) * 0.22, 2.05, -Math.sin(a) * 0.22);
    log.position.copy(foot).add(tip).multiplyScalar(0.5);
    log.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(foot).normalize());
    scene.add(log);
  }

  // 底部横放的粗木柴（交错垫底，轮廓更扎实）
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.35 + rand(-0.12, 0.12);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, rand(3.1, 3.6), 10), logMats);
    log.position.set(Math.cos(a + Math.PI / 2) * rand(-0.35, 0.35), 0.22 + i * 0.08, Math.sin(a + Math.PI / 2) * rand(-0.35, 0.35));
    log.rotation.z = Math.PI / 2;
    log.rotation.y = a;
    scene.add(log);
  }

  // 石圈更大一些，错落接住火光
  const stone = new THREE.MeshStandardMaterial({ color: 0x7a7066, roughness: 0.95, flatShading: true });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(0.32, 0.5), 0), stone);
    rock.position.set(Math.cos(a) * 2.25, 0.2, Math.sin(a) * 2.25);
    rock.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    rock.scale.y = rand(0.6, 0.8);
    scene.add(rock);
  }

  // 底部暖光辐射环（照亮石圈周围地面，层次更柔和）
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = 256; haloCanvas.height = 256;
  const hctx = haloCanvas.getContext("2d");
  const hgrad = hctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  hgrad.addColorStop(0, "rgba(255,140,45,0.45)");
  hgrad.addColorStop(0.35, "rgba(210,85,22,0.22)");
  hgrad.addColorStop(0.7, "rgba(95,32,12,0.08)");
  hgrad.addColorStop(1, "rgba(0,0,0,0)");
  hctx.fillStyle = hgrad;
  hctx.fillRect(0, 0, 256, 256);
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  const groundHalo = new THREE.Mesh(
    new THREE.CircleGeometry(10.5, 48),
    new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  groundHalo.rotation.x = -Math.PI / 2;
  groundHalo.position.y = 0.02;
  scene.add(groundHalo);

  // 远景松树剪影环，营造营地氛围
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x0b1019, roughness: 1, flatShading: true });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + rand(-0.08, 0.08);
    // 给正前方镜头留出视野缺口
    if (Math.cos(a - Math.PI / 2) > 0.72) continue;
    const dist = rand(21, 29);
    const h = rand(6.5, 11.5);
    const tree = new THREE.Group();
    const cone1 = new THREE.Mesh(new THREE.ConeGeometry(h * 0.24, h * 0.55, 7), treeMat);
    cone1.position.y = h * 0.35;
    const cone2 = new THREE.Mesh(new THREE.ConeGeometry(h * 0.17, h * 0.45, 7), treeMat);
    cone2.position.y = h * 0.65;
    tree.add(cone1, cone2);
    tree.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
    scene.add(tree);
  }

  // 主暖光 + 稍亮一点的冷色环境光，让暗面的木柴轮廓也清晰可见
  const light = new THREE.PointLight(0xff8e30, 58, 45, 1.5);
  light.position.set(0, 2.2, 1.2);
  const fill = new THREE.PointLight(0xff6b1a, 18, 18, 1.6);
  fill.position.set(0, 1.2, 3.6);
  scene.add(light, fill, new THREE.AmbientLight(0x3a4262, 0.95));
  return { light, groundHalo };
}

export function createBonfire(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040712);
  scene.fog = new THREE.FogExp2(0x050814, 0.022);
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 400);
  camera.position.copy(CAM);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.72, 0.55, 0.2);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // 远空微弱背景星点（升空拼字时淡出，避免干扰星空文字）
  const skyStars = glowPoints(260);
  const skyMeta = Array.from({ length: 260 }, () => {
    const theta = rand(0, Math.PI * 2);
    const phi = rand(0.18, 1.38);
    const rad = rand(95, 145);
    return {
      x: Math.cos(theta) * Math.cos(phi) * rad,
      y: Math.sin(phi) * rad + 4,
      z: Math.sin(theta) * Math.cos(phi) * rad,
      size: rand(0.55, 1.25),
      phase: rand(0, 6.28),
      warm: Math.random() < 0.25,
    };
  });
  scene.add(skyStars.points);

  const { light, groundHalo } = buildCamp(scene);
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
        from: new THREE.Vector3(rand(-0.55, 0.55), rand(1.0, 2.5), rand(-0.45, 0.45)),
        drift: new THREE.Vector3(rand(-1, 1), rand(0.1, 0.8), rand(-1, 1)).normalize().multiplyScalar(rand(6, 16)),
        swirlR: rand(1.0, 3.6),
        swirlSpeed: rand(0.8, 1.5) * (Math.random() < 0.5 ? 1 : -1),
        delay: 0.15 + Math.random() * LAUNCH_SPAN,
        lag: Math.random(),
        size: gap * best.depth * rand(0.85, 1.3), // 越远越大，终点看去大小相近
        phase: rand(0, 6.28),
      };
    });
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
    for (const p of [embers, rise, skyStars]) if (p) p.mat.uniforms.scale.value = scale;
    if (ignitedAt !== null) prepare();
  }

  /** 升空后第 s 秒，纯火焰颗粒盘旋直升高空并汇聚成星图 */
  function paintStar(i, s, t) {
    const star = stars[i];
    const age = s - star.delay;
    if (age <= 0) {
      rise.pos[i * 3] = star.from.x;
      rise.pos[i * 3 + 1] = star.from.y;
      rise.pos[i * 3 + 2] = star.from.z;
      rise.color[i * 3] = rise.color[i * 3 + 1] = rise.color[i * 3 + 2] = 0;
      rise.size[i] = 0;
      return;
    }

    const k = clamp01(age / RISE);
    // 强加速冲入深空：离开火堆后越飞越快、越散越开
    const easeY = Math.pow(k, 3.1) * 0.92 + k * 0.08;
    const easeSpread = k * k;
    const fanOut = Math.sin(k * Math.PI) * (0.45 + k * 0.9);
    const swirlFade = Math.sin(k * Math.PI) * (1 - k * 0.55);
    const angle = star.phase + age * star.swirlSpeed;
    const swirlX = Math.cos(angle) * star.swirlR * swirlFade + star.drift.x * fanOut;
    const swirlZ = Math.sin(angle) * star.swirlR * 0.65 * swirlFade + star.drift.z * fanOut * 0.7;

    tmp.x = THREE.MathUtils.lerp(star.from.x, star.pos.x, easeSpread) + swirlX;
    tmp.y = THREE.MathUtils.lerp(star.from.y, star.pos.y, easeY) + star.drift.y * fanOut * 0.5;
    tmp.z = THREE.MathUtils.lerp(star.from.z, star.pos.z, easeSpread) + swirlZ;

    // 颜色：暖橙火星 → 金色星辉（保持温暖金色，不变白）
    const warm = smooth(k * 0.85);
    const r = EMBER_COL[0] + (GOLD_COL[0] - EMBER_COL[0]) * warm;
    const g = EMBER_COL[1] + (GOLD_COL[1] - EMBER_COL[1]) * warm;
    const b = EMBER_COL[2] + (GOLD_COL[2] - EMBER_COL[2]) * warm;

    const fadeIn = smooth(age / 0.35);
    // 定格后叠加呼吸感：整体慢波呼吸 + 单颗星点微闪
    const settled = smooth((s - (TURN_AT + TURN * 0.6)) / 2.2);
    const wave = Math.sin(t * 1.35 + star.pos.x * 0.08 + star.phase * 0.45);
    const twinkle = Math.sin(t * (1.5 + star.lag * 2.4) + star.phase);
    const breath = 1 + settled * (wave * 0.18 + twinkle * 0.14);
    const bright = fadeIn * (0.98 - fanOut * 0.20 + twinkle * 0.16) * breath;
    // 飘远时颗粒先收细变远，再随对齐柔和显影，定格后随呼吸微微伸缩
    const size = THREE.MathUtils.lerp(0.32, star.size * 1.15, smooth(k * 0.95)) * (1 - fanOut * 0.28) * (1 + settled * (wave * 0.09 + twinkle * 0.06));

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
    const lightFlicker = 1 + Math.sin(t * 2.3) * 0.03 + Math.sin(t * 3.9 + 0.8) * 0.02;
    flames.forEach((f, idx) => {
      const phase = idx * 2.1;
      const swayX = 1 + Math.sin(t * 1.8 + phase) * 0.015 + Math.sin(t * 3.1 + phase) * 0.01;
      const swayY = 1 + Math.sin(t * 2.2 + phase + 0.7) * 0.02 + Math.sin(t * 3.7 + phase) * 0.012;
      f.mat.uniforms.time.value = t;
      // 三层叠加又有辉光，火变大时要压低亮度，否则中心一片死白
      f.mat.uniforms.power.value = 1 - flare * 0.5;
      f.mesh.scale.set(f.width * (1 + flare * 0.8) * swayX, f.height * grow * swayY, 1);
    });
    light.intensity = 58 * lightFlicker * (1 + flare * 0.6);
    groundHalo.scale.setScalar(1 + flare * 0.35 + (lightFlicker - 1) * 1.4);
    groundHalo.material.opacity = 0.85 + (lightFlicker - 1) * 1.5;
    // 看天空时收一点辉光，金色笔画更锐利
    bloom.strength = 0.72 - flare * 0.26 - smooth((s - 6) / 6) * 0.32;
    // 镜头抬起后火星与背景星点渐隐，不干扰天空拼字
    const emberFade = 1 - smooth((s - 5) / 4);
    const skyFade = s < 0 ? 1 : 1 - smooth((s - 5) / 6);

    skyMeta.forEach((st, i) => {
      const tw = 0.65 + 0.35 * Math.sin(t * 1.1 + st.phase);
      const b = tw * 0.48 * skyFade;
      skyStars.pos.set([st.x, st.y, st.z], i * 3);
      skyStars.color.set(st.warm ? [b * 1.0, b * 0.88, b * 0.72] : [b * 0.78, b * 0.88, b * 1.0], i * 3);
      skyStars.size[i] = st.size;
    });
    skyStars.commit();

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

    // 镜头：跟随攀升 → 明显拉远停稳仰拍火星飘远 → 快速绕到成字视角
    const climb = s < 0 ? 0 : smooth(s / 6.2);
    const followY = CAM.y + climb * 9.5;
    const lookY = FIRE_LOOK.y + climb * 16;
    const pullBack = s < 0 ? 0 : smooth((s - 1.2) / 7.5);
    const tilt = s < 0 ? 0 : smooth((s - 3.0) / 8.5);
    const turn = s < 0 ? 0 : smooth((s - TURN_AT) / TURN);
    camera.position.set(Math.sin(t * 0.12) * 0.35, followY, CAM.z - 2 + pullBack * 16);
    camera.quaternion.setFromRotationMatrix(look.lookAt(camera.position, tmp.set(0, lookY, 0), camera.up));
    if (tilt > 0) {
      skyEye(turn, mid);
      // 飘远中段稍稍拉远，对齐成字时再平滑收回最佳视距
      const driftOut = Math.sin(tilt * Math.PI) * (1 - turn) * 14;
      mid.addScaledVector(skyDir(turn, tmp), -driftOut);
      // 保持仰拍起始高度衔接 climb，避免镜头往下坠
      mid.y = THREE.MathUtils.lerp(Math.max(mid.y, followY), mid.y, turn);
      camera.position.lerp(mid, tilt);
      camera.quaternion.slerp(aim.setFromRotationMatrix(look.lookAt(mid, SKY_CENTER, Y)), tilt);
    }
    composer.render();

    return s > TURN_AT + TURN + 1.2 ? "end" : "";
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
