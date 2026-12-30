// 3D 弹珠赛跑 / 摇奖机：three.js 负责画面，Rapier 负责物理。大屏和试验页共用。
// 中奖者由服务端决定（可验算）。开跑 / 开闸时先在内存里试算出哪颗球会赢，再把中奖者放到那颗球上，之后不再干预。
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { withBase } from "@shared/basePath.js";
import { setSoundLoopVolume, startSoundLoop, stopSoundLoop } from "@shared/sound.js";
import * as Race from "./raceSim.js";
import * as Drum from "./drumSim.js";
import { TRACK } from "./course.js";
import { createTrackArt } from "./trackArt.js";
import { FOV, buildMachine, viewFor } from "./machine.js";

let ready = null;
const initPhysics = () => (ready ||= RAPIER.init());
const MAX_MARBLES = 200;
const pause = () => new Promise((r) => setTimeout(r, 0));

/** 系统随机数：洗牌和随机种子都用它 */
function randomInt(n) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

/** 按票数展开成一颗颗球；超过上限时按比例缩减（每人至少 1 颗） */
export function expand(entries, cap) {
  const total = entries.reduce((s, e) => s + Math.max(1, e.count || 1), 0);
  const scale = Math.min(1, cap / total);
  return entries.flatMap((e) => Array.from({ length: Math.max(1, Math.round(Math.max(1, e.count || 1) * scale)) }, () => ({ ...e })));
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 缓存已加载的头像图片，加球重建场景时同步直接绘制，避免旧球闪烁
const avatarImgCache = new Map();

/** 球面贴图：底色 + 两面头像（有照片用照片），滚动时能看出在转 */
function marbleMaterial(person) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 256, height: 128 });
  const ctx = canvas.getContext("2d");
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const draw = (img) => {
    ctx.fillStyle = person.color;
    ctx.fillRect(0, 0, 256, 128);
    for (const x of [64, 192]) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, 64, 44, 52, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.clip();
      if (img) {
        const k = (104 / Math.min(img.naturalWidth, img.naturalHeight)) * 1.2;
        ctx.drawImage(img, x - (img.naturalWidth * k) / 2, 64 - (img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
      } else {
        ctx.font = "76px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#000";
        ctx.fillText(person.avatar || "🎱", x, 68);
      }
      ctx.restore();
    }
    map.needsUpdate = true;
  };
  const src = person.photo_now_path ? withBase(person.photo_now_path) : "";
  const cached = src ? avatarImgCache.get(src) : null;
  if (cached && cached.complete && cached.naturalWidth > 0) {
    draw(cached);
  } else {
    draw(null);
    if (src) {
      const img = cached || new Image();
      if (!cached) {
        avatarImgCache.set(src, img);
        img.src = src;
      }
      img.addEventListener("load", () => draw(img), { once: true });
    }
  }
  return new THREE.MeshPhysicalMaterial({ map, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.6 });
}

function nameTag(text) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 256, height: 72 });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(0,0,0,0.75)";
  ctx.beginPath();
  ctx.roundRect(20, 6, 216, 60, 30);
  ctx.fill();
  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 38px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(text).slice(0, 6), 128, 38);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set(2.4, 0.68, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/**
 * @param canvas 画布（透明背景）
 * @param onUpdate (status) 每帧回调
 * @param onSound (name) 音效
 */
export async function createView(canvas, { onUpdate = () => {}, onSound = () => {} } = {}) {
  await initPhysics();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  const sun = new THREE.DirectionalLight("#fff4d6", 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 16, bottom: -16, far: 80 });
  scene.add(sun, sun.target, new THREE.HemisphereLight("#ffe9c4", "#2a0d18", 0.7));

  const metal = (color, roughness = 0.3) => new THREE.MeshStandardMaterial({ color, metalness: 0.9, roughness });
  const mats = {
    gold: metal("#f5c451"),
    steel: metal("#94a3b8", 0.35),
    red: new THREE.MeshStandardMaterial({ color: "#ef4444", roughness: 0.35 }),
  };

  let group = new THREE.Group();
  scene.add(group);
  let mode = "race";
  let sim = null;
  let owners = []; // owners[球编号] = 人
  let views = []; // views[球编号] = { mesh, tag, body }
  let extras = {};
  let seed = 1;
  let winners = 1;
  let running = false;
  let done = false;
  let doneAt = null;
  let carry = 0;
  let last = 0;
  let raf = 0;
  let onDone = null;
  let targets = []; // 服务端给定的中奖者 id（按名次）
  let preparing = false;
  let generation = 0;
  let won = []; // 已中奖的人（按名次，不重复）
  let settleUntil = 0; // 摇奖机静止时，新球落下期间仍需计算
  let geometry = null;
  let art = null; // 弹珠赛道的外观，搭一次反复用

  function add(geometry, material, parent = group) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addView(body, i) {
    const mesh = add(geometry, marbleMaterial(owners[i]));
    const tag = nameTag(owners[i].nickname);
    tag.visible = false;
    group.add(tag);
    views[i] = { mesh, tag, body };
  }

  function buildBalls(bodies, radius) {
    geometry = new THREE.SphereGeometry(radius, 32, 20);
    views = [];
    bodies.forEach((b) => addView(b.body, b.i));
  }

  function removeView(i) {
    const v = views[i];
    if (!v) return;
    group.remove(v.mesh, v.tag);
    v.mesh.material.map.dispose();
    v.mesh.material.dispose();
    v.tag.material.map.dispose();
    v.tag.material.dispose();
    views[i] = null;
  }

  /** 两颗球交换身份（外观与名字一起换） */
  function swap(a, b) {
    if (a === b) return;
    [owners[a], owners[b]] = [owners[b], owners[a]];
    [views[a].mesh.material, views[b].mesh.material] = [views[b].mesh.material, views[a].mesh.material];
    const tag = views[a].tag.material;
    views[a].tag.material = views[b].tag.material;
    views[b].tag.material = tag;
  }

  /** 让 ball 这颗球属于中奖者 id；locked 里的球不能拿来交换 */
  function assign(ball, id, locked) {
    if (owners[ball].participant_id === id) return;
    const j = owners.findIndex((o, i) => views[i] && o.participant_id === id && !locked.has(i));
    if (j >= 0) swap(ball, j);
  }

  let lastBoardAt = 0;
  let lastPegAt = 0;
  let lastBumperAt = 0;
  let lastGateAt = 0;
  let lastAnyHitAt = 0;
  let recentHitTimes = [];
  let rollActive = false;

  function stopRoll() {
    if (!rollActive) return;
    rollActive = false;
    stopSoundLoop("race_roll");
  }

  function newRace(opts = {}) {
    return Race.createRace(RAPIER, owners.length, { winners, random: rng(seed), ...opts });
  }

  function buildRace() {
    stopRoll();
    sim = newRace({ emitEvents: true });
    sim.scanned = 0;
    art ||= createTrackArt(sim);
    art.reset();
    group.add(art.root);
    extras = { camY: Race.Y(TRACK.gateY) + 6, crossed: [], celebrated: false };
    buildBalls(sim.marbles, sim.r);
  }

  function buildDrum() {
    sim = Drum.createDrum(RAPIER, owners.length, { draws: winners, random: rng(seed) });
    const look = viewFor(sim.radius, sim.trayY);
    const machine = buildMachine(sim.radius, look);
    group.add(machine.group);
    // 短出球管 + 浅托盘：前沿做得很低，落下的球完全露出来
    const glass = new THREE.MeshPhysicalMaterial({ color: "#dbeafe", transparent: true, opacity: 0.22, roughness: 0.03, clearcoat: 1, envMapIntensity: 2, depthWrite: false, side: THREE.DoubleSide });
    const tube = add(new THREE.CylinderGeometry(sim.holeR, sim.holeR, 0.7, 32, 1, true), glass);
    tube.position.y = sim.mouth - 0.35;
    tube.castShadow = false;
    const collar = add(new THREE.TorusGeometry(sim.holeR, 0.07, 12, 48), mats.gold);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = sim.mouth - 0.7;
    const tray = add(new THREE.BoxGeometry(6.2, 0.3, 2.6), mats.steel);
    tray.position.y = sim.trayY;
    const lip = add(new THREE.BoxGeometry(6.3, 0.16, 0.12), mats.gold);
    lip.position.set(0, sim.trayY + 0.2, 1.3);
    for (const x of [-3.1, 3.1]) add(new THREE.BoxGeometry(0.14, 0.5, 2.6), mats.gold).position.set(x, sim.trayY + 0.3, 0);
    const gate = add(new THREE.CylinderGeometry(sim.holeR, sim.holeR, 0.16, 32), mats.red);
    const paddles = sim.paddles.map((p) => {
      const pivot = new THREE.Group();
      group.add(pivot);
      add(new THREE.BoxGeometry(p.outer - p.inner, 0.28, 3), mats.gold, pivot).position.x = (p.inner + p.outer) / 2;
      return pivot;
    });
    add(new THREE.CylinderGeometry(0.45, 0.45, 3.2, 24), mats.steel).rotation.x = Math.PI / 2;
    extras = { gate, paddles, machine, look };
    camera.userData.look ||= { ...look };
    buildBalls(sim.balls, sim.r);
    for (let i = 0; i < 300; i++) Drum.stepDrum(sim);
  }

  function clear() {
    stopRoll();
    scene.remove(group);
    group.traverse((o) => {
      if (o.userData.keep) return;
      o.geometry?.dispose();
      o.material?.map?.dispose();
    });
    sim?.world.free();
    sim = null;
    group = new THREE.Group();
    scene.add(group);
    views = [];
    won = [];
    running = done = false;
    doneAt = null;
    onDone = null;
    preparing = false;
    generation++;
    carry = 0;
    settleUntil = 0;
  }

  let raceCap = MAX_MARBLES;
  const capFor = () => (mode === "drum" ? Drum.MAX_BALLS : raceCap);

  function build() {
    camera.fov = mode === "race" ? 38 : FOV;
    camera.updateProjectionMatrix();
    if (!owners.length) return;
    seed = randomInt(0x7fffffff);
    if (mode === "race") buildRace();
    else buildDrum();
  }

  /** 摆好场景（未开始）。entries 为候选人及其球数 */
  function setup(nextMode, entries, options = {}) {
    clear();
    camera.userData.look = null;
    mode = nextMode;
    if (options.maxBalls > 0) raceCap = options.maxBalls;
    winners = Math.max(1, Math.min(options.winners || 1, entries.length || 1));
    owners = expand(entries, capFor());
    build();
  }

  /** 按现有顺序保留旧球位置，把新增的球追加到末尾，避免下面的球颜色/头像跳动 */
  function mergeOwners(prevOwners, targetList) {
    const remaining = new Map();
    const sample = new Map();
    for (const o of targetList) {
      remaining.set(o.participant_id, (remaining.get(o.participant_id) || 0) + 1);
      if (!sample.has(o.participant_id)) sample.set(o.participant_id, o);
    }
    const kept = [];
    for (const o of prevOwners) {
      if (!o) continue;
      const n = remaining.get(o.participant_id) || 0;
      if (n > 0) {
        kept.push(o);
        remaining.set(o.participant_id, n - 1);
      }
    }
    const added = [];
    for (const [id, n] of remaining) {
      const proto = sample.get(id);
      for (let k = 0; k < n; k++) added.push({ ...proto });
    }
    return [...kept, ...added];
  }

  /** 名单变化（有人押分 / 撤回）时增减球，返回变化的人，供界面提示 */
  function update(entries, options = {}) {
    if (running || preparing) return [];
    if (options.maxBalls > 0) raceCap = options.maxBalls;
    const rawNext = expand(entries, capFor());
    const next = mode === "race" && owners.length ? mergeOwners(owners, rawNext) : rawNext;
    const tally = (list) => list.reduce((m, o) => m.set(o.participant_id, (m.get(o.participant_id) || 0) + 1), new Map());
    const before = tally(views.length ? views.map((v, i) => (v ? owners[i] : null)).filter(Boolean) : []);
    const after = tally(next);
    const changes = [];
    for (const [id, n] of after) if (n !== (before.get(id) || 0)) changes.push({ nickname: next.find((o) => o.participant_id === id).nickname, delta: n - (before.get(id) || 0) });
    winners = Math.max(1, Math.min(options.winners || winners, entries.length || 1));
    const alive = views.filter(Boolean).length;
    // 弹珠场景重摆很快；摇奖机只有球罩要换档时才重建
    if (!sim || mode === "race" || !next.length || Drum.radiusFor(next.length) !== sim.radius || alive !== sim.balls.length) {
      if (!changes.length && sim && alive === next.length) {
        sim.draws = winners;
        return changes;
      }
      const look = camera.userData.look;
      const isRaceGrow = mode === "race" && sim && next.length > alive;
      const prevCamY = extras.camY;
      const prevDrops = isRaceGrow ? views.map((v) => ({ y: v?.dropY || 0, vy: v?.dropVy || 0 })) : [];
      clear();
      camera.userData.look = look;
      owners = next;
      build();
      if (isRaceGrow) {
        if (typeof prevCamY === "number") extras.camY = prevCamY;
        // 仅新加的球从上方落下，保留上一批尚未落稳的球，不改动物理初始位置（保证试算结果一致）
        for (let i = 0; i < views.length; i++) {
          const v = views[i];
          if (!v) continue;
          if (i < alive && prevDrops[i]?.y) {
            v.dropY = prevDrops[i].y;
            v.dropVy = prevDrops[i].vy;
          } else if (i >= alive) {
            v.dropY = 10 + (i - alive) * 0.85;
            v.dropVy = 0;
          }
        }
      }
      return changes;
    }
    sim.draws = winners;
    for (const [id, n] of after) {
      for (let k = before.get(id) || 0; k < n; k++) {
        const ball = Drum.addBall(sim);
        owners[ball.i] = { ...next.find((o) => o.participant_id === id) };
        addView(ball.body, ball.i);
      }
    }
    for (const [id, n] of before) {
      let extra = n - (after.get(id) || 0);
      for (let i = views.length - 1; i >= 0 && extra > 0; i--) {
        if (views[i] && owners[i].participant_id === id) {
          Drum.removeBall(sim, i);
          removeView(i);
          extra--;
        }
      }
    }
    if (changes.length) settleUntil = sim.t + 4;
    return changes;
  }

  /** 弹珠：试跑一遍，按到达顺序把中奖者依次放到“会先到”的弹珠上 */
  async function planRace() {
    const mine = generation;
    const plan = newRace();
    const locked = new Set();
    let next = 0;
    let read = 0;
    while (next < targets.length && plan.t < 180) {
      for (let i = 0; i < 240; i++) Race.stepRace(plan);
      while (read < plan.finished.length && next < targets.length) {
        const ball = plan.finished[read++].i;
        // 已经给了前面中奖者的其他弹珠，不占名次
        if (targets.slice(0, next).includes(owners[ball].participant_id)) continue;
        locked.add(ball);
        assign(ball, targets[next++], locked);
      }
      await pause();
      if (mine !== generation) break;
    }
    plan.world.free();
    return mine === generation;
  }

  /** 开始演出。winnerIds 由服务端给定，finished() 在演完后回调 */
  async function start(winnerIds, finished) {
    if (!sim || running || preparing) return false;
    targets = [...winnerIds];
    winners = targets.length;
    onDone = finished || null;
    if (mode === "race") {
      // 开跑前把还在空中下落的视觉偏移归零，确保与物理初始位置一致
      for (const v of views) if (v) v.dropY = v.dropVy = 0;
      preparing = true;
      const ok = await planRace();
      preparing = false;
      if (!ok) return false;
    } else {
      sim.draws = winners;
      Drum.startDraw(sim);
    }
    running = true;
    onSound("drum");
    return true;
  }

  const canOpenGate = () => mode === "drum" && running && !done && sim.captured.length < sim.draws && Drum.canOpen(sim);

  function openGate() {
    if (!canOpenGate()) return false;
    const next = targets[won.length];
    if (next) {
      // 快进试算这次开闸会掉出哪颗球，再把中奖者放上去
      const plan = Drum.cloneDrum(sim);
      const before = plan.captured.length;
      Drum.requestOpen(plan);
      while (plan.captured.length === before && plan.t - sim.t < 12) Drum.stepDrum(plan);
      const ball = plan.captured[before]?.i;
      plan.world.free();
      if (ball !== undefined) assign(ball, next, new Set([...sim.captured.map((c) => c.i), ball]));
    }
    Drum.requestOpen(sim);
    onSound("tick");
    return true;
  }

  const isWinner = (o) => won.some((w) => w.participant_id === o.participant_id);

  function ranking() {
    if (!sim) return [];
    const list = won.map((person) => ({ person, done: true }));
    if (mode === "drum") return list;
    const seen = new Set(won.map((w) => w.participant_id));
    const live = sim.marbles.filter((m) => !m.done).sort((a, b) => a.body.translation().y - b.body.translation().y);
    for (const m of live) {
      const person = owners[m.i];
      if (!seen.has(person.participant_id)) {
        seen.add(person.participant_id);
        list.push({ person, done: false });
      }
    }
    return list;
  }

  function syncRace(dt) {
    const slope = Math.tan((camera.fov / 2) * (Math.PI / 180));
    const dist = 6.5 / (slope * camera.aspect) + 1.27; // 两侧灯轨正好入画
    const halfViewH = dist * slope;
    // 窗口内满音量，边缘到 1.8 倍半高平滑衰减，更远处直接忽略
    const viewGain = (y) => {
      if (typeof y !== "number") return 1;
      const d = Math.abs(y - extras.camY);
      const inner = halfViewH * 0.9;
      const outer = halfViewH * 1.8;
      if (d <= inner) return 1;
      if (d >= outer) return 0;
      const k = (d - inner) / (outer - inner);
      return 1 - k * 0.85;
    };

    if (running) {
      carry += dt;
      while (carry >= Race.DT) {
        // 名次决出后再跑 3 秒，让中奖的球落到底板上
        if (!doneAt || sim.t - doneAt < 3) {
          Race.stepRace(sim);
          // 物理碰撞 / 弹板 / 闸门音效：窗口衰减 + 每帧只挑最强的一声 + 全局节流与并发上限
          if (sim.events?.length) {
            const nowMs = performance.now();
            recentHitTimes = recentHitTimes.filter((t) => nowMs - t < 500);
            const activeCount = sim.marbles.reduce((n, m) => n + (m.done ? 0 : 1), 0);
            const crowdBoost = activeCount > 24 ? 1.35 : activeCount > 12 ? 1.15 : 1;

            let bestGate = null;
            let bestGateGain = 0;
            let bestHit = null;
            let bestHitGain = 0;
            let bestScore = 0;
            const PRIO = { bumper: 1.35, board: 1.0, peg: 0.9 };
            for (const ev of sim.events) {
              const g = viewGain(ev.y);
              if (g <= 0) continue;
              if (ev.type === "gate" || ev.type === "toss") {
                if (!bestGate || ev.type === "gate" || g > bestGateGain) {
                  bestGate = ev;
                  bestGateGain = g;
                }
              } else if (ev.speed >= 2.6 * crowdBoost) {
                const score = ev.speed * g * PRIO[ev.type];
                if (score > bestScore) {
                  bestScore = score;
                  bestHit = ev;
                  bestHitGain = g;
                }
              }
            }

            if (bestGate && nowMs - lastGateAt >= 320) {
              lastGateAt = nowMs;
              const baseVol = bestGate.type === "gate" ? 0.52 : 0.45;
              onSound("race_launch", { volume: baseVol * bestGateGain, rate: bestGate.type === "gate" ? 1.08 : 0.96 + Math.random() * 0.08 });
            }

            // 全局限制：任意两次碰撞至少间隔 70ms，500ms 窗口内最多响 5 次
            if (bestHit && nowMs - lastAnyHitAt >= 70 && recentHitTimes.length < 5) {
              let play = false;
              if (bestHit.type === "bumper" && nowMs - lastBumperAt >= 140) {
                lastBumperAt = nowMs;
                onSound("race_bumper", { volume: Math.min(0.46, 0.18 + (bestHit.speed / 16) * 0.28) * bestHitGain, rate: 0.92 + Math.random() * 0.2 });
                play = true;
              } else if (bestHit.type === "board" && nowMs - lastBoardAt >= 130) {
                lastBoardAt = nowMs;
                onSound("race_board", { volume: Math.min(0.42, 0.15 + (bestHit.speed / 14) * 0.27) * bestHitGain, rate: 0.88 + Math.random() * 0.26 });
                play = true;
              } else if (bestHit.type === "peg" && nowMs - lastPegAt >= 140) {
                lastPegAt = nowMs;
                onSound("race_peg", { volume: Math.min(0.32, 0.12 + (bestHit.speed / 16) * 0.2) * bestHitGain, rate: 0.9 + Math.random() * 0.3 });
                play = true;
              }
              if (play) {
                lastAnyHitAt = nowMs;
                recentHitTimes.push(nowMs);
              }
            }
          }
          // 同一个人的多颗球只算一次名次
          while (won.length < winners && sim.scanned < sim.finished.length) {
            const { i } = sim.finished[sim.scanned++];
            const person = owners[i];
            if (isWinner(person)) continue;
            won.push(person);
            extras.crossed.push({ x: sim.marbles[i].body.translation().x, marble: sim.marbles[i] });
            onSound("ding", { volume: 0.8 });
          }
          if (won.length >= winners && !doneAt) {
            doneAt = sim.t;
            if (!extras.celebrated) {
              extras.celebrated = true;
              onSound("fanfare", { volume: 0.78 });
              onSound("applause", { volume: 0.62 });
              onSound("fireworks", { volume: 0.55 });
            }
          }
        } else {
          done = true;
          stopRoll();
        }
        carry -= Race.DT;
      }
      // 持续滚动底噪：开闸下落期间按场上活跃球平均速度调整音量
      if (sim.floorGoneAt !== null && !done) {
        const active = sim.marbles.filter((m) => !m.done);
        if (active.length) {
          let sumSpd = 0;
          for (const m of active) {
            const v = m.body.linvel();
            sumSpd += Math.hypot(v.x, v.y);
          }
          const avg = sumSpd / active.length;
          const tailFade = doneAt ? Math.max(0, 1 - (sim.t - doneAt) / 2.2) : 1;
          const targetVol = Math.min(0.09, (avg / 14) * 0.08) * tailFade;
          if (!rollActive) {
            rollActive = true;
            startSoundLoop("race_roll", targetVol);
          } else {
            setSoundLoopVolume("race_roll", targetVol);
          }
        } else {
          stopRoll();
        }
      }
    }
    const falling = sim.floorGoneAt !== null;
    if (!running) {
      for (const v of views) {
        if (!v?.dropY) continue;
        v.dropVy = (v.dropVy || 0) - 34 * dt;
        v.dropY += v.dropVy * dt;
        if (v.dropY <= 0) {
          v.dropY = 0;
          if (Math.abs(v.dropVy) > 2.2) {
            v.dropVy = -v.dropVy * 0.42;
            v.dropY = 0.001;
          } else {
            v.dropVy = 0;
          }
        }
      }
    }
    const live = sim.marbles.filter((m) => !m.done).sort((a, b) => a.body.translation().y - b.body.translation().y);
    const decided = won.length >= winners;
    const leaders = new Set(live.slice(0, 3).map((m) => m.i));
    const arrived = new Set(sim.finished.map((f) => f.i));
    views.forEach((v, i) => { v.tag.visible = running && falling && (decided ? arrived.has(i) && isWinner(owners[i]) : leaders.has(i)); });
    // 镜头跟着领先者；结束时把最下面的底板收进画面
    const end = Race.Y(TRACK.finishY) + 0.5;
    // 画面比 3:4 更窄时镜头后退，保证赛道宽度完整，多出来的高度用来看更长的赛道
    const prepBase = Race.Y(TRACK.gateY) - 2.6 + dist * slope;
    const pileTop = sim.marbles.length ? Math.max(...sim.marbles.map((m) => m.body.translation().y)) + sim.r : Race.Y(TRACK.gateY);
    const prepTarget = Math.max(prepBase, pileTop + 2.5 - dist * slope);
    const target = !running || !falling ? prepTarget : decided ? end : Math.max(end, (live[0]?.body.translation().y ?? end) - 1);
    extras.camY += (target - extras.camY) * Math.min(1, dt * 3.5);
    art.update(sim, dt, extras.camY, extras.crossed);
    camera.position.set(0, extras.camY, dist);
    camera.lookAt(0, extras.camY, 0);
    sun.position.set(6, extras.camY + 12, 20);
    sun.target.position.set(0, extras.camY, 0);
  }

  function syncDrum(dt) {
    if (running || sim.t < settleUntil) {
      carry += dt;
      while (carry >= Drum.DT) {
        const before = sim.captured.length;
        Drum.stepDrum(sim);
        if (sim.captured.length > before) {
          const ball = sim.captured[before].i;
          const person = owners[ball];
          won.push(person);
          onSound("ding");
          // 中奖的人其余的球撤出，同一轮不重复中奖
          for (let i = 0; i < views.length; i++) {
            if (i !== ball && views[i] && owners[i].participant_id === person.participant_id) {
              Drum.removeBall(sim, i);
              removeView(i);
            }
          }
          if (won.length >= sim.draws) doneAt = performance.now() + 2500;
        }
        carry -= Drum.DT;
      }
      if (running && doneAt && performance.now() >= doneAt) done = true;
    }
    extras.gate.visible = !!sim.gate;
    extras.gate.position.y = sim.mouth - 0.05;
    extras.paddles.forEach((pivot, k) => { pivot.rotation.z = sim.angle + sim.paddles[k].phase; });
    const out = new Set(sim.captured.map((c) => c.i));
    views.forEach((v, i) => { if (v) v.tag.visible = out.has(i); });
    // 球罩换档时镜头平滑拉远
    const look = camera.userData.look, goal = extras.look, ease = Math.min(1, dt * 3);
    look.camY += (goal.camY - look.camY) * ease;
    look.dist += (goal.dist - look.dist) * ease;
    camera.position.set(0, look.camY, look.dist);
    camera.lookAt(0, look.camY, 0);
    sun.position.set(8, 12, 14);
    sun.target.position.set(0, -2, 0);
    extras.machine.blink(performance.now() / 1000, running && won.length >= sim.draws ? "win" : !running ? "idle" : sim.phase === "gate" ? "gate" : "mix");
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (sim) {
      if (mode === "race") syncRace(dt);
      else syncDrum(dt);
      for (const v of views) {
        if (!v) continue;
        const p = v.body.translation();
        const dy = running ? 0 : (v.dropY || 0);
        v.mesh.position.set(p.x, p.y + dy, p.z);
        v.mesh.quaternion.copy(v.body.rotation());
        v.tag.position.set(p.x, p.y + dy + 0.95, p.z);
      }
    }
    renderer.render(scene, camera);
    onUpdate({ mode, running, preparing, done, winners: sim ? winners : 0, ranking: ranking(), canOpen: !!sim && canOpenGate(), balls: views.filter(Boolean).length });
    if (done && onDone) {
      const cb = onDone;
      onDone = null;
      cb();
    }
  }
  raf = requestAnimationFrame(frame);

  return {
    setup,
    update,
    start,
    openGate,
    dispose() {
      cancelAnimationFrame(raf);
      clear();
      art?.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}
