// 转盘物理：角速度 + 摩擦 / 风阻 + 挡钉拨动弹片指针。固定步长，同样的输入必然得到同样的过程。
export const PEGS = 48;
export const WHEEL_DT = 1 / 480;
const STEP = (Math.PI * 2) / PEGS;
const WINDOW = STEP * 0.36; // 挡钉与弹片接触的角度范围
const LAUNCH_TIME = 0.8;

const mod = (v, m) => ((v % m) + m) % m;

/** 指针（正上方）当前指着转盘上的哪个位置，0～1 */
export function fractionAtPointer(angle) {
  return mod(-Math.PI / 2 - angle, Math.PI * 2) / (Math.PI * 2);
}

export function createWheel(angle, params) {
  return { angle, speed: 0, t: 0, still: 0, done: false, flap: 0, flapSpeed: 0, contact: false, clicks: 0, ...params };
}

export function stepWheel(s) {
  if (s.done) return s;
  const dt = WHEEL_DT;
  // 当前挡钉在接触区内的位置
  const phase = mod(s.angle + STEP / 2, STEP);
  const inContact = phase < WINDOW;
  let torque = 0;
  if (inContact) {
    const x = phase / WINDOW;
    // 爬坡段阻力渐增，越过弹片尖端后被弹一下
    torque = x < 0.8 ? -s.peg * (x / 0.8) : s.peg * 0.35;
  }

  if (s.t < LAUNCH_TIME) {
    s.speed += (s.launch - s.speed) * Math.min(1, dt * 7); // 主持人“推一把”
  } else {
    const before = s.speed;
    // 低速时弹片与挡钉的摩擦更明显，来回晃两三下就停住
    const rub = inContact && Math.abs(s.speed) < 1.2 ? 1.6 : 0;
    s.speed += (torque - (s.drag + rub) * s.speed) * dt;
    // 库仑摩擦：只能让转盘减速，不能反向推动
    const f = s.friction * dt;
    s.speed = Math.abs(s.speed) <= f ? 0 : s.speed - Math.sign(s.speed) * f;
    if (before > 0 && s.speed < 0) s.bounced = true;
  }
  s.angle += s.speed * dt;

  // 弹片指针：接触时被挡钉顶开，脱离后按阻尼弹簧回摆
  const now = mod(s.angle + STEP / 2, STEP);
  const touching = now < WINDOW;
  if (touching) {
    const target = -0.55 * (now / WINDOW);
    s.flapSpeed = (target - s.flap) / dt * 0.25;
    s.flap = target;
  } else {
    if (s.contact && s.speed > 0) s.clicks++;
    s.flapSpeed += (-900 * s.flap - 14 * s.flapSpeed) * dt;
    s.flap += s.flapSpeed * dt;
  }
  s.contact = touching;

  s.t += dt;
  s.still = s.t > LAUNCH_TIME && Math.abs(s.speed) < 0.03 ? s.still + dt : 0;
  if (s.still > 0.6 || s.t > 30) {
    s.done = true;
    s.speed = 0;
  }
  return s;
}

/**
 * 找一个能“自然”停进目标扇区 [lo, hi)（0～1）的起转力度。
 * 只挑选起转力度，之后完全按物理过程走，不做任何中途修正。
 */
export function planSpin(angle, lo, hi, random = Math.random) {
  const pad = (hi - lo) * 0.08;
  const base = { friction: 0.5, drag: 0.24 };
  for (let i = 0; i < 4000; i++) {
    // 扇区极窄时逐步放软弹片，保证一定有解
    const peg = i < 2500 ? 7 : i < 3500 ? 3 : 0;
    const params = { ...base, peg, launch: 9.5 + random() * 4.5 };
    const s = createWheel(angle, params);
    while (!s.done) stepWheel(s);
    const f = fractionAtPointer(s.angle);
    if (f >= lo + pad && f <= hi - pad) return { params, finalAngle: s.angle, duration: s.t, tries: i + 1 };
  }
  return null;
}
