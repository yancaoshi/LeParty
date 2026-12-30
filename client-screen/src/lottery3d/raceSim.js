// 3D 弹珠赛跑（试验版）：Rapier 物理，赛道见 course.js（像素 ÷ 50），加上纵深。
import { GATES, PEGS, SPINNERS, TRACK, WALLS } from "./course.js";

export const DT = 1 / 120;
export const S = 1 / 50;
export const DEPTH = 1;
export const R = 0.48;
export const PLATES = 6;
/** 弹珠很多时自动缩小半径，避免堆太高抛不起来 */
export function radiusFor(count) {
  if (count > 120) return 0.33;
  if (count > 66) return 0.40;
  return R;
}
export const X = (px) => (px - TRACK.width / 2) * S;
export const Y = (py) => -py * S;
const TOSS = 2.2; // 弹板行程，两次相同
const qz = (a) => ({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });
const qx90 = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };

export function createRace(RAPIER, count, { winners = 3, random = Math.random, emitEvents = false } = {}) {
  const world = new RAPIER.World({ x: 0, y: -11, z: 0 });
  world.timestep = DT;
  const eventQueue = emitEvents && RAPIER.EventQueue ? new RAPIER.EventQueue(true) : null;
  const colliderKinds = new Map();
  const colliderBodies = new Map();
  const statics = []; // 供渲染：{ kind, pos, rot, size }
  const addStatic = (kind, pos, rot, size, desc, restitution = 0.35, friction = 0.25) => {
    const c = world.createCollider(desc.setTranslation(pos.x, pos.y, pos.z).setRotation(rot).setRestitution(restitution).setFriction(friction));
    if (eventQueue) colliderKinds.set(c.handle, kind);
    statics.push({ kind, pos, rot, size });
  };
  const box = (kind, pos, rot, hx, hy, hz, rest, fric) => addStatic(kind, pos, rot, { hx, hy, hz }, RAPIER.ColliderDesc.cuboid(hx, hy, hz), rest, fric);
  const none = { x: 0, y: 0, z: 0, w: 1 };
  const bottom = Y(TRACK.finishY) - 6;
  const CEILING = 8.5;
  const half = (CEILING - bottom) / 2 + 1;
  const mid = (CEILING + bottom) / 2;
  for (const x of [-6.2, 6.2]) box("side", { x, y: mid, z: 0 }, none, 0.2, half, DEPTH / 2);
  for (const z of [-DEPTH / 2 - 0.2, DEPTH / 2 + 0.2]) box("glass", { x: 0, y: mid, z }, none, 6.2, half, 0.2, 0.2, 0);
  box("floor", { x: 0, y: bottom, z: 0 }, none, 6, 0.2, DEPTH / 2);
  box("glass", { x: 0, y: CEILING, z: 0 }, none, 6.2, 0.2, DEPTH / 2, 0.3, 0.1);

  for (const w of WALLS) {
    const x1 = X(w.x1), y1 = Y(w.y1), x2 = X(w.x2), y2 = Y(w.y2);
    box("ramp", { x: (x1 + x2) / 2, y: (y1 + y2) / 2, z: 0 }, qz(Math.atan2(y2 - y1, x2 - x1)), Math.hypot(x2 - x1, y2 - y1) / 2, 0.14, DEPTH / 2);
  }
  for (const p of PEGS) {
    const bumper = p.r > 20;
    addStatic(bumper ? "bumper" : "peg", { x: X(p.x), y: Y(p.y), z: 0 }, qx90, { r: p.r * S, h: DEPTH / 2 }, RAPIER.ColliderDesc.cylinder(DEPTH / 2, p.r * S), bumper ? 1.05 : p.bounce * 0.7);
  }

  // 会动的部件：运动学刚体，力是看得见的
  const kinematic = (kind, x, y, z, hx, hy, hz) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.4).setRestitution(0.2), body);
    if (eventQueue) {
      colliderKinds.set(col.handle, kind);
      colliderBodies.set(col.handle, body);
    }
    return { body, x, y, z, hx, hy, hz };
  };
  const spinners = SPINNERS.map((s) => ({ ...kinematic("spinner", X(s.x), Y(s.y), 0, s.len * S, 0.16, DEPTH / 2), speed: s.speed }));
  const plateRow = (py) => Array.from({ length: PLATES }, (_, i) => kinematic("plate", -6 + i * 2 + 1, Y(py) - 0.3, 0, 0.98, 0.3, DEPTH / 2));
  const floor = { py: TRACK.gateY, plates: plateRow(TRACK.gateY), jumps: [], tosses: 0, nextAt: 0.6 };
  const gates = GATES.map((g) => ({ py: g.y, plates: plateRow(g.y), jumps: [], tosses: 0, nextAt: null, open: false }));

  const r = radiusFor(count);
  const stepX = r * 2.18;
  const perRow = Math.max(1, Math.floor((11.6 - r * 2) / stepX) + 1);
  const startX = -((perRow - 1) * stepX) / 2 - r * 0.2;
  const stepY = r * 2.12;
  const marbles = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow);
    const x = startX + (i % perRow) * stepX + (row % 2 ? r * 0.4 : 0);
    const y = Y(TRACK.gateY) + r + 0.22 + row * stepY;
    const z = 0;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setCcdEnabled(true));
    const desc = RAPIER.ColliderDesc.ball(r).setRestitution(0.58).setFriction(0.2).setDensity(1);
    if (eventQueue && RAPIER.ActiveEvents) desc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const col = world.createCollider(desc, body);
    if (eventQueue) {
      colliderKinds.set(col.handle, "marble");
      colliderBodies.set(col.handle, body);
    }
    return { i, body, done: false, best: y, since: 0 };
  });

  return { world, marbles, r, statics, spinners, floor, gates, winners: Math.min(winners, count), finished: [], t: 0, floorGoneAt: null, nudges: 0, random, eventQueue, colliderKinds, colliderBodies, events: [] };
}

const JUMP = 0.45;
function jump(race, row) {
  row.jumps.push({ t: race.t, power: row.plates.map(() => TOSS * (0.88 + race.random() * 0.12)) });
  if (race.eventQueue) race.events.push({ type: "toss", speed: 10, y: Y(row.py) });
}

/** 大部分落在这块板上方的球是否已经落回板面附近 */
function settled(race, py) {
  const above = race.marbles.filter((m) => !m.done && m.body.translation().y > Y(py));
  const low = above.filter((m) => m.body.translation().y < Y(py) + 4);
  return above.length > 0 && low.length >= above.length * 0.75;
}

/** 弹板：抛两次（第二次等球落回来），第二次顶起后整块板消失 */
function runPlates(race, row) {
  if (!row.plates.length || row.nextAt === null) return false;
  const last = row.jumps[row.jumps.length - 1];
  if (row.tosses === 2) {
    movePlates(race, row, row.py);
    if (race.t - last.t < JUMP * 0.35) return false;
    removeRow(race, row);
    return true;
  }
  const waited = last ? race.t - last.t : Infinity;
  if (race.t >= row.nextAt && (row.tosses === 0 || (waited > 1.6 && settled(race, row.py)) || waited > 4)) {
    jump(race, row);
    row.tosses++;
  }
  movePlates(race, row, row.py);
  return false;
}
function movePlates(race, row, py) {
  const j = row.jumps[row.jumps.length - 1];
  row.plates.forEach((p, i) => {
    let lift = 0;
    if (j) {
      const k = (race.t - j.t) / JUMP;
      // 快速顶起（前 30%），慢慢落回
      if (k < 1) lift = j.power[i] * (k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7);
    }
    p.lift = lift;
    p.body.setNextKinematicTranslation({ x: p.x, y: Y(py) - 0.3 + lift, z: p.z });
  });
}
function removeRow(race, row) {
  for (const p of row.plates) race.world.removeRigidBody(p.body);
  row.plates = [];
}

export function stepRace(race) {
  race.t += DT;
  if (race.events?.length) race.events.length = 0;
  const { t, floor } = race;
  if (runPlates(race, floor)) {
    race.floorGoneAt = t;
    if (race.eventQueue) race.events.push({ type: "gate", speed: 12, y: Y(floor.py) });
  }
  for (const g of race.gates) {
    if (g.open) continue;
    if (g.nextAt === null) {
      // 第一颗到达后稍等一下，让后面的球聚过来
      const near = race.marbles.some((m) => {
        const y = m.body.translation().y;
        return !m.done && y < Y(g.py) + 1.2 && y > Y(g.py);
      });
      if (near) g.nextAt = t + 2.5;
    }
    if (runPlates(race, g)) {
      g.open = true;
      if (race.eventQueue) race.events.push({ type: "gate", speed: 12, y: Y(g.py) });
    }
  }
  const spin = race.floorGoneAt === null ? 0 : t - race.floorGoneAt;
  for (const s of race.spinners) s.body.setNextKinematicRotation(qz(-spin * s.speed));

  if (race.eventQueue) {
    race.world.step(race.eventQueue);
    race.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const k1 = race.colliderKinds.get(h1);
      const k2 = race.colliderKinds.get(h2);
      if (k1 !== "marble" && k2 !== "marble") return;
      const b1 = race.colliderBodies.get(h1);
      const b2 = race.colliderBodies.get(h2);
      const v1 = b1 ? b1.linvel() : { x: 0, y: 0 };
      const v2 = b2 ? b2.linvel() : { x: 0, y: 0 };
      const speed = Math.hypot(v1.x - v2.x, v1.y - v2.y);
      const other = k1 === "marble" ? k2 : k1;
      const y = b1 && b2
        ? (b1.translation().y + b2.translation().y) * 0.5
        : (b1 ? b1.translation().y : b2 ? b2.translation().y : 0);
      if (other === "bumper") {
        if (speed >= 2.0) race.events.push({ type: "bumper", speed, y });
      } else if (other === "peg") {
        if (speed >= 2.5) race.events.push({ type: "peg", speed, y });
      } else if (other === "plate" || other === "ramp" || other === "side" || other === "floor" || other === "spinner") {
        if (speed >= 2.5) race.events.push({ type: "board", speed, y });
      }
    });
  } else {
    race.world.step();
  }

  for (const m of race.marbles) {
    if (m.done) continue;
    const p = m.body.translation();
    if (p.y < Y(TRACK.finishY)) {
      m.done = true;
      race.finished.push({ i: m.i, t: race.t });
      continue;
    }
    // 兜底：6 秒没有往下走才轻推一下
    const waiting = race.floorGoneAt === null || race.gates.some((g) => !g.open && p.y > Y(g.py));
    if (waiting || p.y < m.best - 0.8) { m.best = p.y; m.since = t; }
    else if (t - m.since > 6) {
      m.body.setLinvel({ x: -p.x * 0.8 + (race.random() - 0.5) * 3, y: 5, z: 0 }, true);
      m.since = t;
      race.nudges++;
      race.spots?.push(`${Math.round(p.x / S + 300)},${Math.round(-p.y / S / 100) * 100}`);
    }
  }
  return race;
}
