// 3D 摇奖机（试验版）：球形玻璃罩 + 两支搅拌桨，开闸后掉进出球管的球就是结果。
export const DT = 1 / 90;
export const BALL = 0.46; // 球大小固定，球多时放大的是摇奖机
export const MAX_BALLS = 160; // 再多老笔记本算不动
/** 按球数分档的球罩半径（超过 60、110 各放大一档） */
export const radiusFor = (count) => (count <= 60 ? 4 : count <= 110 ? 4.8 : 5.6);
const MIN_MIX = 2; // 至少搅拌这么久才允许开闸（秒）
const qz = (a) => ({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });

/** 底部开孔的球面三角网 */
export function shell(radius, hole, seg = 40) {
  const verts = [], idx = [];
  const rings = seg;
  for (let i = 0; i <= rings; i++) {
    const th = (Math.PI - hole) * (i / rings);
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI * 2;
      verts.push(radius * Math.sin(th) * Math.cos(ph), radius * Math.cos(th), radius * Math.sin(th) * Math.sin(ph));
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { verts: new Float32Array(verts), idx: new Uint32Array(idx) };
}

function makeBall(RAPIER, world, r, x, y, z) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z));
  world.createCollider(RAPIER.ColliderDesc.ball(r).setRestitution(0.6).setFriction(0.3), body);
  return body;
}

/** 从顶部投入一颗新球（有人押分时） */
export function addBall(d) {
  const spread = d.radius * 0.4;
  const body = makeBall(d.RAPIER, d.world, d.r, (d.random() - 0.5) * spread, d.radius * 0.6 + d.random() * d.radius * 0.2, (d.random() - 0.5) * spread);
  const ball = { i: d.balls.length, body, out: false };
  d.balls.push(ball);
  return ball;
}

export function removeBall(d, i) {
  const b = d.balls[i];
  if (!b || b.removed) return;
  b.removed = true;
  b.out = true;
  d.world.removeRigidBody(b.body);
}

export function createDrum(RAPIER, count, { draws = 2, random = Math.random } = {}) {
  const RADIUS = radiusFor(count);
  const world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  world.timestep = DT;
  const r = BALL;
  const holeR = r * 1.45;
  const hole = Math.asin(holeR / RADIUS);
  const mesh = shell(RADIUS, hole);
  world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.verts, mesh.idx).setRestitution(0.5).setFriction(0.3));

  // 出球管
  const mouth = -RADIUS * Math.cos(hole);
  const SIDES = 12;
  for (let k = 0; k < SIDES; k++) {
    const a = (k / SIDES) * Math.PI * 2;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid((holeR * Math.PI) / SIDES + 0.03, 0.35, 0.06)
        .setTranslation(Math.sin(a) * (holeR + 0.05), mouth - 0.35, Math.cos(a) * (holeR + 0.05))
        .setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) })
    );
  }
  const trayY = mouth - 2.4;
  world.createCollider(RAPIER.ColliderDesc.cuboid(3.0, 0.15, 1.2).setTranslation(0, trayY, 0).setRestitution(0.3).setFriction(0.8));
  for (const [x, z, hx, hz] of [[0, 1.3, 3.1, 0.1], [0, -1.3, 3.1, 0.1], [3.1, 0, 0.1, 1.4], [-3.1, 0, 0.1, 1.4]]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 0.4, hz).setTranslation(x, trayY + 0.4, z));
  }

  // 搅拌桨：绕水平轴转动，看得见的动力来源
  const paddles = [0, Math.PI].map((phase) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    const inner = 0.5, outer = RADIUS - r * 2.3;
    const half = (outer - inner) / 2;
    world.createCollider(RAPIER.ColliderDesc.cuboid(half, 0.14, 1.5).setTranslation(inner + half, 0, 0).setRestitution(0.5), body);
    return { body, phase, inner, outer };
  });

  const balls = Array.from({ length: count }, (_, i) => {
    let x, y, z;
    do {
      x = (random() - 0.5) * RADIUS * 1.6;
      y = (random() - 0.7) * RADIUS;
      z = (random() - 0.5) * RADIUS * 1.6;
    } while (Math.hypot(x, y, z) > RADIUS - r * 1.2 || Math.hypot(x, z) < holeR * 1.3);
    return { i, body: makeBall(RAPIER, world, r, x, y + 0.5, z), out: false };
  });

  return { world, balls, paddles, radius: RADIUS, r, holeR, hole, mouth, trayY, draws: Math.min(draws, count), captured: [], gate: null, phase: "rest", phaseAt: 0, angle: 0, speed: 0, t: 0, RAPIER, random };
}

function closeGate(d) {
  if (d.gate) return;
  d.gate = d.world.createCollider(d.RAPIER.ColliderDesc.cylinder(0.08, d.holeR).setTranslation(0, d.mouth - 0.05, 0));
}
function openGate(d) {
  if (!d.gate) return;
  d.world.removeCollider(d.gate, true);
  d.gate = null;
  for (const b of d.balls) if (!b.removed) b.body.wakeUp();
}

export function startDraw(d) {
  d.captured = [];
  d.phase = "mix";
  d.phaseAt = d.t;
}

/** 复制当前局面（含物理快照），用来在不影响画面的情况下快进试算 */
export function cloneDrum(d) {
  const world = d.RAPIER.World.restoreSnapshot(d.world.takeSnapshot());
  world.timestep = DT;
  const body = (b) => world.getRigidBody(b.handle);
  return {
    ...d,
    world,
    balls: d.balls.map((b) => (b.removed ? { ...b } : { ...b, body: body(b.body) })),
    paddles: d.paddles.map((p) => ({ ...p, body: body(p.body) })),
    gate: d.gate && world.getCollider(d.gate.handle),
    captured: [...d.captured],
  };
}

export const canOpen = (d) => d.phase === "mix" && d.t - d.phaseAt >= MIN_MIX;

/** 人工开闸：放出一个球后自动关闸继续搅拌，等下一次开闸 */
export function requestOpen(d) {
  if (!canOpen(d)) return false;
  d.phase = "gate";
  d.phaseAt = d.t;
  return true;
}

export function stepDrum(d) {
  d.t += DT;
  if (d.phase === "gate") openGate(d);
  else closeGate(d);
  const target = d.phase === "mix" ? 4.2 : d.phase === "gate" ? 1.3 : 0;
  d.speed += (target - d.speed) * DT * 2.5;
  d.angle += d.speed * DT;
  for (const p of d.paddles) p.body.setNextKinematicRotation(qz(d.angle + p.phase));

  d.world.step();

  for (const b of d.balls) {
    if (b.removed) continue;
    const p = b.body.translation();
    // 出球落到管口下方时向两侧分开，免得在托盘里叠在一起
    if (b.out) {
      // 持续往两侧推，直到离开管口，在托盘里分开亮相
      if (p.y < d.mouth - 1.0 && Math.abs(p.x) < 1.7) {
        const side = d.captured.findIndex((c) => c.i === b.i) % 2 ? 1 : -1;
        b.body.setLinvel({ x: side * 2.4, y: b.body.linvel().y, z: 0 }, true);
      }
      continue;
    }
    if (p.y < d.mouth - 0.9 && d.phase !== "rest") {
      b.out = true;
      d.captured.push({ i: b.i, t: d.t });
      d.phase = d.captured.length >= d.draws ? "rest" : "mix";
      d.phaseAt = d.t;
    }
  }
  return d;
}
