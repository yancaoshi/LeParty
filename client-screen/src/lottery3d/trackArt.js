// 弹珠赛道的外观：霓虹弹珠台风格。只管画，不参与物理；部件尺寸以 raceSim.js 的碰撞体为准。
// 整条赛道只搭一次，每局复用。
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GATES, TRACK } from "./course.js";
import { DEPTH, PLATES, R, S, Y } from "./raceSim.js";

const ZONES = ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24", "#34d399"]; // 由上到下五段的灯光颜色
const MEDALS = ["#ffd23f", "#e5e9f0", "#e08a4a"];
const FRONT = DEPTH / 2;
const BOARD_Z = -DEPTH / 2 - 0.05;
const TOP = 24; // 起点上方多留的背板，窗口很高时会露出来
const BOTTOM = Y(TRACK.finishY) - 14;
const START_Y = Y(TRACK.gateY), FINISH_Y = Y(TRACK.finishY);

const zoneAt = (y) => Math.max(0, Math.min(ZONES.length - 1, Math.floor((y / FINISH_Y) * ZONES.length)));
const zoneColor = (y) => new THREE.Color(ZONES[zoneAt(y)]);

function texture(w, h, draw, repeat = false) {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  draw(canvas.getContext("2d"), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

/** 自发光材质：不受灯光和色调映射影响，颜色才鲜亮 */
const neon = (color, extra) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...extra });
const glowMat = (map, color = "#ffffff", opacity = 1) =>
  new THREE.MeshBasicMaterial({ map, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const metal = (color, roughness = 0.3) => new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness });

function star(ctx, x, y, r, points = 5, inner = 0.45) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
}

function makeTextures() {
  const stripes = (a, b) => (ctx, w, h) => {
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = b;
    for (let x = -h; x < w + h; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.lineTo(x + h + 32, 0); ctx.lineTo(x + 32, h);
      ctx.fill();
    }
  };
  return {
    glow: texture(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    }),
    chevron: texture(128, 128, (ctx) => {
      ctx.fillStyle = "#181329"; ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 16; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(38, 22); ctx.lineTo(84, 64); ctx.lineTo(38, 106); ctx.stroke();
    }, true),
    candy: texture(256, 64, stripes("#ffffff", "#ef3355")),
    start: texture(256, 80, stripes("#d81e3c", "#ff5a6e")),
    hazard: texture(256, 80, stripes("#ffb91d", "#1d1626")),
    checker: texture(512, 64, (ctx) => {
      for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) { ctx.fillStyle = (x + y) % 2 ? "#ffffff" : "#14101c"; ctx.fillRect(x * 32, y * 32, 32, 32); }
    }),
    cap: texture(256, 256, (ctx) => {
      ctx.fillStyle = "#fff4d6"; ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "#ef3355"; ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(128, 128, 106, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#ef3355"; star(ctx, 128, 134, 74); ctx.fill();
    }),
  };
}

/** 一段背板：深色底、斜格、向下的大箭头，两侧透出该段的灯光颜色 */
function boardTexture(color, next) {
  return texture(512, 1380, (ctx, w, h) => {
    // 逐条画：颜色在最后三成过渡到下一段，接缝处看不出来
    const from = new THREE.Color(color), to = new THREE.Color(next), base = new THREE.Color("#07050f");
    for (let y = 0; y < h; y += 6) {
      const c = from.clone().lerp(to, Math.max(0, (y / h - 0.7) / 0.3));
      ctx.fillStyle = `#${base.clone().lerp(c, 0.07).getHexString()}`;
      ctx.fillRect(0, y, w, 6);
      for (const [x, dir] of [[0, 1], [w, -1]]) {
        const s = ctx.createLinearGradient(x, 0, x + dir * 150, 0);
        s.addColorStop(0, `#${c.getHexString()}`); s.addColorStop(1, `#${c.getHexString()}00`);
        ctx.globalAlpha = 0.3; ctx.fillStyle = s; ctx.fillRect(0, y, w, 6); ctx.globalAlpha = 1;
      }
    }
    ctx.strokeStyle = "rgba(255,255,255,.045)"; ctx.lineWidth = 2;
    for (let i = -h; i < w + h; i += 46) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.moveTo(i, h); ctx.lineTo(i + h, 0); ctx.stroke(); }
    ctx.strokeStyle = color; ctx.lineWidth = 22; ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (let y = 60; y < h; y += 230) {
      ctx.globalAlpha = 0.1; ctx.beginPath(); ctx.moveTo(120, y); ctx.lineTo(256, y + 92); ctx.lineTo(392, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

function sign(text, color, size = 150) {
  return texture(1024, 256, (ctx, w, h) => {
    ctx.font = `900 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = color; ctx.shadowBlur = 42; ctx.fillStyle = color;
    ctx.fillText(text, w / 2, h / 2); ctx.shadowBlur = 14; ctx.fillStyle = "#ffffff"; ctx.fillText(text, w / 2, h / 2);
  });
}

export function createTrackArt(sim) {
  const root = new THREE.Group();
  const tex = makeTextures();
  const gold = metal("#f5c451"), dark = metal("#3a3054", 0.38), chrome = metal("#dfe6f2", 0.18), rail = metal("#4a4166", 0.35);
  const zoneNeon = ZONES.map((c) => neon(c));
  const zoneGlow = ZONES.map((c) => glowMat(tex.glow, c, 0.6));
  const mesh = (geometry, material, parent = root, shadow = true) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };
  /** 贴在背板上的一团光，像灯打在板上 */
  const castGlow = (x, y, w, h, zone, parent = root) => {
    const g = mesh(new THREE.PlaneGeometry(w, h), zoneGlow[zone], parent, false);
    g.position.set(x, y, BOARD_Z + 0.04);
    return g;
  };
  const tube = (length, radius, material, parent) => {
    const m = mesh(new THREE.CapsuleGeometry(radius, length, 4, 10), material, parent, false);
    m.rotation.z = Math.PI / 2;
    return m;
  };

  // ---- 背板 ----
  const zoneH = -FINISH_Y / ZONES.length;
  ZONES.forEach((c, i) => {
    const top = i === 0 ? TOP : -zoneH * i;
    const bottom = i === ZONES.length - 1 ? BOTTOM : -zoneH * (i + 1);
    const board = mesh(new THREE.PlaneGeometry(12.4, top - bottom), new THREE.MeshStandardMaterial({ map: boardTexture(c, ZONES[Math.min(i + 1, ZONES.length - 1)]), color: "#8f8f9c", roughness: 0.9, metalness: 0 }), root, false);
    board.receiveShadow = true;
    board.position.set(0, (top + bottom) / 2, BOARD_Z);
  });
  const addSign = (text, y, color, width = 7, size) => {
    const s = mesh(new THREE.PlaneGeometry(width, width / 4), new THREE.MeshBasicMaterial({ map: sign(text, color, size), transparent: true, depthWrite: false, toneMapped: false }), root, false);
    s.position.set(0, y, BOARD_Z + 0.06);
    return s;
  };
  addSign("预备", START_Y + 7.4, ZONES[0], 6);
  // 进度牌放在最接近该进度、又没有部件遮挡的空档
  for (const [py, text] of [[2375, "25%"], [4520, "半程"], [6185, "75%"]]) addSign(text, Y(py), ZONES[zoneAt(Y(py))], 5);
  addSign("最后冲刺", Y(7270), ZONES[4], 7.5);

  // ---- 侧轨：金属轨 + 霓虹线 + 跑马灯 ----
  const BULB_GAP = 0.9;
  const rows = Math.floor((TOP - BOTTOM) / BULB_GAP);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 10, 8), neon("#ffffff"), rows * 2);
  bulbs.frustumCulled = false;
  const place = new THREE.Matrix4();
  for (const [k, x] of [[0, -6.2], [1, 6.2]]) {
    const r = mesh(new RoundedBoxGeometry(0.44, TOP - BOTTOM, DEPTH + 0.1, 2, 0.1), rail);
    r.position.set(x, (TOP + BOTTOM) / 2, 0);
    for (let i = 0; i < rows; i++) {
      bulbs.setMatrixAt(k * rows + i, place.makeTranslation(x, TOP - i * BULB_GAP, FRONT + 0.07));
      bulbs.setColorAt(k * rows + i, new THREE.Color("#000000"));
    }
    ZONES.forEach((_, i) => {
      const line = mesh(new THREE.CylinderGeometry(0.045, 0.045, zoneH, 8), zoneNeon[i], root, false);
      line.position.set(x * 0.968, -zoneH * (i + 0.5), FRONT - 0.05);
    });
  }
  root.add(bulbs);

  // ---- 坡道、挡钉、弹柱 ----
  const belts = neon("#ffffff", { map: tex.chevron });
  const pegs = [], bumpers = [];
  for (const s of sim.statics) {
    const { x, y } = s.pos;
    const zone = zoneAt(y);
    if (s.kind === "ramp") {
      const g = new THREE.Group();
      root.add(g);
      // 统一成“上表面朝上”，再由倾斜方向决定箭头朝哪边流
      let a = 2 * Math.atan2(s.rot.z, s.rot.w);
      if (Math.cos(a) < 0) a += Math.PI;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      g.position.set(x, y, 0);
      g.rotation.z = a;
      const len = s.size.hx * 2;
      mesh(new RoundedBoxGeometry(len, 0.28, DEPTH, 3, 0.1), dark, g);
      const fascia = mesh(new RoundedBoxGeometry(len, 0.34, 0.1, 3, 0.05), gold, g);
      fascia.position.z = FRONT;
      tube(len - 0.5, 0.06, zoneNeon[zone], g).position.z = FRONT + 0.06;
      const belt = mesh(new THREE.PlaneGeometry(len - 0.25, DEPTH - 0.3), belts, g, false);
      belt.rotation.x = -Math.PI / 2;
      belt.position.y = 0.146;
      const uv = belt.geometry.attributes.uv, dir = a < 0 ? 1 : -1;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len * 0.55 * dir, uv.getY(i));
      // 靠中间的一头是悬空的，装一颗灯
      for (const end of [-1, 1]) {
        const ex = x + Math.cos(a) * end * s.size.hx;
        if (Math.abs(ex) > 5) continue;
        const knob = mesh(new THREE.CylinderGeometry(0.21, 0.21, DEPTH + 0.16, 20), gold, g);
        knob.rotation.x = Math.PI / 2;
        knob.position.x = end * s.size.hx;
        const lamp = mesh(new THREE.SphereGeometry(0.14, 14, 10), zoneNeon[zone], g, false);
        lamp.position.set(end * s.size.hx, 0, FRONT + 0.1);
      }
      castGlow(x, y, len + 2.4, 3.4, zone).rotation.z = a;
    } else if (s.kind === "peg") {
      const post = mesh(new THREE.CylinderGeometry(s.size.r, s.size.r, DEPTH, 16), chrome);
      post.rotation.x = Math.PI / 2;
      post.position.set(x, y, 0);
      pegs.push({ x, y, r: s.size.r, flash: 0, color: zoneColor(y) });
    } else if (s.kind === "bumper") {
      const g = new THREE.Group();
      root.add(g);
      g.position.set(x, y, 0);
      const body = mesh(new THREE.CylinderGeometry(s.size.r, s.size.r, DEPTH, 32), new THREE.MeshStandardMaterial({ color: "#ef3355", roughness: 0.25, metalness: 0.2 }), g);
      body.rotation.x = Math.PI / 2;
      const head = new THREE.Group();
      g.add(head);
      head.position.z = FRONT + 0.04;
      const ring = mesh(new THREE.TorusGeometry(s.size.r, 0.07, 10, 40), neon("#ffffff"), head, false);
      mesh(new THREE.CircleGeometry(s.size.r - 0.03, 36), neon("#ffffff", { map: tex.cap }), head, false).position.z = 0.02;
      const glow = mesh(new THREE.PlaneGeometry(4, 4), glowMat(tex.glow, "#ff4d6d", 0.5), g, false);
      glow.position.z = BOARD_Z + 0.05;
      bumpers.push({ x, y, r: s.size.r, flash: 0, head, ring, glow });
    } else if (s.kind === "floor") {
      const f = mesh(new RoundedBoxGeometry(12, 0.4, DEPTH, 3, 0.1), gold);
      f.position.set(x, y, 0);
      const strip = mesh(new THREE.PlaneGeometry(11.8, 0.34), neon("#ffffff", { map: tex.checker }), root, false);
      strip.position.set(x, y, FRONT + 0.02);
    }
  }
  const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 16, 12), neon("#ffffff"), pegs.length);
  const pegGlow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 1.9), glowMat(tex.glow), pegs.length);
  caps.frustumCulled = pegGlow.frustumCulled = false;
  pegs.forEach((p, i) => {
    caps.setMatrixAt(i, place.makeTranslation(p.x, p.y, FRONT + 0.02));
    pegGlow.setMatrixAt(i, place.makeTranslation(p.x, p.y, BOARD_Z + 0.05));
  });
  root.add(caps, pegGlow);

  // ---- 转板 ----
  const candy = new THREE.MeshStandardMaterial({ map: tex.candy, roughness: 0.3, metalness: 0.15 });
  const spinners = sim.spinners.map((p) => {
    const g = new THREE.Group();
    root.add(g);
    const zone = zoneAt(p.y);
    mesh(new RoundedBoxGeometry(p.hx * 2, p.hy * 2, DEPTH, 3, 0.13), candy, g);
    for (const end of [-1, 1]) {
      const lamp = mesh(new THREE.SphereGeometry(0.13, 12, 10), zoneNeon[zone], g, false);
      lamp.position.set(end * (p.hx - 0.2), 0, FRONT + 0.03);
    }
    const hub = mesh(new THREE.CylinderGeometry(0.22, 0.22, DEPTH + 0.24, 24), chrome, g);
    hub.rotation.x = Math.PI / 2;
    mesh(new THREE.SphereGeometry(0.15, 14, 10), zoneNeon[zone], g, false).position.z = FRONT + 0.14;
    castGlow(p.x, p.y, p.hx * 2 + 2, p.hx * 2 + 2, zone);
    return g;
  });

  // ---- 起跑板和闸门 ----
  const plateSets = [["start", TRACK.gateY], ...GATES.map((g) => ["hazard", g.y])].map(([map, py]) => {
    const material = new THREE.MeshStandardMaterial({ map: tex[map], roughness: 0.35, metalness: 0.15 });
    return Array.from({ length: PLATES }, (_, i) => {
      const g = new THREE.Group();
      root.add(g);
      g.position.set(-5 + i * 2, Y(py) - 0.3, 0);
      mesh(new RoundedBoxGeometry(1.94, 0.6, DEPTH, 3, 0.12), material, g);
      const light = tube(1.35, 0.045, neon(map === "start" ? "#ffd9df" : "#fff1b8"), g);
      light.position.set(0, 0.2, FRONT + 0.03);
      const rod = mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 12), chrome);
      return { g, rod, y: Y(py) - 0.3 };
    });
  });

  // ---- 终点 ----
  const band = mesh(new THREE.PlaneGeometry(12, 1.5), new THREE.MeshBasicMaterial({ map: tex.checker, transparent: true, opacity: 0.85 }), root, false);
  band.position.set(0, FINISH_Y, BOARD_Z + 0.05);
  const line = mesh(new THREE.PlaneGeometry(12, 0.16), neon("#ffffff"), root, false);
  line.position.set(0, FINISH_Y, FRONT + 0.05);
  addSign("终点", FINISH_Y - 2.6, "#ffd23f", 8, 180);

  // ---- 冲线后冠亚季军光圈 ----
  const halos = MEDALS.map((c) => {
    const h = mesh(new THREE.RingGeometry(R + 0.05, R + 0.19, 36), neon(c, { side: THREE.DoubleSide }), root, false);
    h.visible = false;
    return h;
  });

  // ---- 冲线彩纸 ----
  const PIECES = 240;
  const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.12), neon("#ffffff", { side: THREE.DoubleSide }), PIECES);
  confetti.frustumCulled = false;
  const bits = Array.from({ length: PIECES }, () => ({ life: 0 }));
  root.add(confetti);
  let nextBit = 0;
  function burst(x, y) {
    for (let i = 0; i < 80; i++) {
      const n = nextBit++ % PIECES;
      const a = Math.PI * (0.1 + Math.random() * 0.8), v = 5 + Math.random() * 7;
      bits[n] = { life: 2.4, x, y, z: FRONT, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: Math.random() * 2, spin: Math.random() * 9 };
      confetti.setColorAt(n, new THREE.Color([...ZONES, "#ffffff"][n % 6]));
    }
    confetti.instanceColor.needsUpdate = true;
  }

  // 整条赛道每局复用，view.js 清场时不要释放
  root.traverse((o) => (o.userData.keep = true));

  const color = new THREE.Color(), white = new THREE.Color("#ffffff"), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const dummy = new THREE.Object3D();
  let clock = 0;
  let celebrated = 0;

  function reset() {
    celebrated = 0;
    bits.forEach((b) => (b.life = 0));
    for (const p of [...pegs, ...bumpers]) p.flash = 0;
    halos.forEach((h) => (h.visible = false));
  }

  /**
   * @param race    当前物理场景
   * @param camY    镜头高度（只更新附近的灯）
   * @param winners 已决出名次的弹珠，用来放彩纸
   */
  function update(race, dt, camY, winners) {
    clock += dt;
    tex.chevron.offset.x = -(clock * 0.9) % 1;

    spinners.forEach((g, i) => {
      g.position.copy(race.spinners[i].body.translation());
      g.quaternion.copy(race.spinners[i].body.rotation());
    });
    [race.floor, ...race.gates].forEach((row, r) => plateSets[r].forEach((p, i) => {
      const plate = row.plates[i];
      p.g.visible = p.rod.visible = !!plate;
      if (!plate) return;
      const lift = plate.lift || 0;
      p.g.position.y = p.y + lift;
      p.rod.position.set(p.g.position.x, p.y - 0.8 + lift / 2, 0);
      p.rod.scale.y = 1.2 + lift;
    }));

    // 被撞到的挡钉和弹柱闪一下
    const ballR = race.r || R;
    const live = race.marbles.filter((m) => !m.done).map((m) => m.body.translation());
    const touch = (o) => live.some((m) => Math.abs(m.y - o.y) < 1.2 && Math.hypot(m.x - o.x, m.y - o.y) < ballR + o.r + 0.07);
    pegs.forEach((p, i) => {
      p.flash = touch(p) ? 1 : Math.max(0, p.flash - dt * 2.6);
      caps.setColorAt(i, color.copy(p.color).lerp(white, p.flash));
      pegGlow.setColorAt(i, color.copy(p.color).multiplyScalar(0.35 + p.flash * 1.4));
    });
    caps.instanceColor.needsUpdate = pegGlow.instanceColor.needsUpdate = true;
    for (const b of bumpers) {
      b.flash = touch(b) ? 1 : Math.max(0, b.flash - dt * 2.6);
      b.head.scale.setScalar(1 + b.flash * 0.18);
      b.ring.material.color.set("#ffd6de").lerp(white, b.flash);
      b.glow.material.opacity = 0.4 + b.flash * 0.6;
    }

    // 跑马灯：向下追逐，只算画面附近的
    const from = Math.max(0, Math.floor((TOP - camY - 22) / BULB_GAP)), to = Math.min(rows, Math.ceil((TOP - camY + 22) / BULB_GAP));
    for (let i = from; i < to; i++) {
      const on = (((i - Math.floor(clock * 9)) % 5) + 5) % 5;
      color.set(ZONES[zoneAt(TOP - i * BULB_GAP)]).multiplyScalar(on === 0 ? 1.5 : on === 4 ? 0.65 : 0.22);
      bulbs.setColorAt(i, color);
      bulbs.setColorAt(rows + i, color);
    }
    bulbs.instanceColor.needsUpdate = true;

    const haloScale = (race.r || R) / R;
    halos.forEach((h, i) => {
      const m = winners[i]?.marble;
      h.visible = !!m;
      if (m) {
        h.position.copy(m.body.translation());
        h.scale.setScalar(haloScale);
      }
    });

    while (celebrated < winners.length) {
      burst(winners[celebrated].x, FINISH_Y + 0.4);
      celebrated++;
    }
    bits.forEach((b, i) => {
      if (b.life <= 0) return confetti.setMatrixAt(i, hidden);
      b.life -= dt;
      b.vy -= 9 * dt;
      b.vx *= 1 - dt * 0.8;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(clock * b.spin, clock * b.spin * 0.7, b.spin);
      dummy.scale.setScalar(Math.min(1, b.life * 2));
      dummy.updateMatrix();
      confetti.setMatrixAt(i, dummy.matrix);
    });
    confetti.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    root.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
  }

  return { root, reset, update, dispose };
}
