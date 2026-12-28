<template>
  <div class="w-full h-full flex flex-col justify-between">
    <!-- Top Prize Banner -->
    <div class="flex items-center justify-between gap-4 mb-2">
      <div
        class="px-6 py-2.5 rounded-full text-xl md:text-2xl font-black border-2 shadow-xl backdrop-blur-md"
        style="background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
      >
        🎁 {{ round?.title || "幸运抽奖" }}
        <span class="ml-3 text-base md:text-xl opacity-90" style="color: var(--theme-text);">
          剩余名额：{{ round?.remaining_quota ?? 0 }} / {{ round?.target_winner_count ?? 0 }}
        </span>
      </div>
      <div class="text-sm md:text-lg font-bold px-4 py-2 rounded-full bg-black/45 text-white border border-white/15 backdrop-blur">
        {{ skinBadgeText }} · 候选 {{ displayPool.length }} 人 / {{ totalTickets }} 票
        <div v-if="fairness" class="text-xs font-mono font-normal opacity-70">{{ fairness }}</div>
      </div>
    </div>

    <!-- Main 3-Column Stage: Left Winners | 70% Center Animation | Right Winners -->
    <div class="flex-1 grid grid-cols-12 grid-rows-[minmax(0,1fr)] gap-4 items-center min-h-0">
      <!-- Left Winner Sidebar -->
      <div :class="sideSpan" class="h-full flex flex-col justify-center space-y-3 overflow-y-auto px-1">
        <div class="text-sm font-bold uppercase tracking-widest opacity-80 text-center" style="color: var(--theme-muted);">
          本轮中奖名单
        </div>
        <template v-if="leftWinners.length">
          <div
            v-for="w in leftWinners"
            :key="w.id"
            :class="round?.spin_style === 'marble_race' ? 'flex-col gap-1 px-2 py-2' : 'gap-3 px-4 py-3'"
            class="flex items-center rounded-2xl border-2 shadow-xl backdrop-blur-md"
            style="background: var(--theme-card); border-color: var(--theme-accent);"
          >
            <AvatarBadge :photo="w.photo_now_path" :avatar="w.avatar" :name="w.nickname" size="lg" />
            <span :class="round?.spin_style === 'marble_race' ? 'text-xl max-w-full' : 'text-2xl md:text-3xl'" class="font-black truncate min-w-0" style="color: var(--theme-text);">{{ w.nickname }}<span v-if="w.prize" class="block text-sm font-bold truncate" style="color: var(--theme-accent);">{{ w.prize }}</span></span>
          </div>
        </template>
        <div v-else class="text-center text-sm opacity-55 py-6 border border-dashed border-white/25 rounded-2xl">
          等待开奖...
        </div>
      </div>

      <!-- Center 70%+ Lottery Stage (Direct click triggers draw!) -->
      <div
        :class="round?.spin_style === 'marble_race' ? 'col-span-8' : 'col-span-6'"
        class="h-full min-h-0 flex flex-col items-center justify-center cursor-pointer group select-none"
        @click="onStageClick"
        title="点击大屏也可直接发起抽取"
      >
        <!-- 转盘：挡钉 + 弹片指针，按物理过程停下 -->
        <div v-if="round?.spin_style === 'wheel'" class="flex flex-col items-center">
          <canvas ref="wheelCanvasRef" width="800" height="850" class="h-[min(64vh,48vw)] aspect-[800/850]"></canvas>
          <div class="mt-1 px-6 py-1.5 rounded-full bg-black/60 border border-amber-400/50 text-2xl font-black min-w-64 text-center" style="color: var(--theme-text);">
            指针：{{ pointed || "—" }}
          </div>
        </div>

        <!-- 弹珠赛跑 / 摇奖机：3D 场景，按需加载 -->
        <Lottery3D v-else :key="mode3d" ref="stage3d" :mode="mode3d" @ready="on3dReady" />

        <div
          class="mt-4 text-sm md:text-lg font-black px-5 py-2 rounded-full bg-black/55 border border-amber-400/50 text-amber-300 group-hover:bg-amber-400 group-hover:text-slate-950 transition"
        >
          <span v-if="!canExecute" class="text-rose-300">本机未登录员工账号，不能开奖：请在此浏览器登录一次管理端或主持人端</span>
          <span v-else-if="isSpinning">正在抽取中...</span>
          <span v-else-if="(round?.remaining_quota ?? 0) <= 0">🎊 本轮中奖名额已全部抽出</span>
          <span v-else-if="displayPool.length === 0">请观众在手机端押分参与抽奖</span>
          <span v-else>点击舞台或由主持人发起抽取</span>
        </div>
      </div>

      <!-- Right Winner Sidebar -->
      <div :class="sideSpan" class="h-full flex flex-col justify-center space-y-3 overflow-y-auto px-1">
        <div class="text-sm font-bold uppercase tracking-widest opacity-80 text-center" style="color: var(--theme-muted);">
          实时追加更新
        </div>
        <template v-if="rightWinners.length">
          <div
            v-for="w in rightWinners"
            :key="w.id"
            :class="round?.spin_style === 'marble_race' ? 'flex-col gap-1 px-2 py-2' : 'gap-3 px-4 py-3'"
            class="flex items-center rounded-2xl border-2 shadow-xl backdrop-blur-md"
            style="background: var(--theme-card); border-color: var(--theme-accent);"
          >
            <AvatarBadge :photo="w.photo_now_path" :avatar="w.avatar" :name="w.nickname" size="lg" />
            <span :class="round?.spin_style === 'marble_race' ? 'text-xl max-w-full' : 'text-2xl md:text-3xl'" class="font-black truncate min-w-0" style="color: var(--theme-text);">{{ w.nickname }}<span v-if="w.prize" class="block text-sm font-bold truncate" style="color: var(--theme-accent);">{{ w.prize }}</span></span>
          </div>
        </template>
        <div v-else class="text-center text-sm opacity-55 py-6 border border-dashed border-white/25 rounded-2xl">
          同轮不可连中
        </div>
      </div>
    </div>

    <!-- Winner Spotlight Banner Modal -->
    <transition name="fade">
      <div
        v-if="showWinnerPopup && justWon.length"
        class="fixed inset-0 z-40 flex items-center justify-center bg-black/65 backdrop-blur-sm pointer-events-none"
      >
        <div
          class="px-12 py-10 rounded-3xl border-4 text-center shadow-[0_0_80px_rgba(245,196,81,0.5)] max-w-3xl"
          style="background: var(--theme-surface); border-color: var(--theme-accent);"
        >
          <div class="text-2xl font-bold tracking-widest mb-4" style="color: var(--theme-accent);">
            🎉 恭喜中奖 · {{ round?.title }}
          </div>
          <div class="flex flex-wrap items-center justify-center gap-8">
            <div v-for="w in justWon" :key="w.id" class="flex flex-col items-center gap-3">
              <AvatarBadge :photo="w.photo_now_path" :avatar="w.avatar" :name="w.nickname" size="2xl" />
              <div class="text-5xl md:text-6xl font-black" style="color: var(--theme-text);">{{ w.nickname }}</div>
              <div v-if="w.prize" class="text-2xl font-black" style="color: var(--theme-accent);">{{ w.prize }}</div>
            </div>
          </div>
          <div v-if="lastPointsBonus > 0" class="mt-5 text-2xl font-black text-emerald-400">
            额外获得 +{{ lastPointsBonus }} 积分奖励！
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import confetti from "canvas-confetti";
import AvatarBadge from "@shared/components/AvatarBadge.vue";
import { playSound } from "@shared/sound.js";
import { playPeg, playWinChime } from "@shared/synth.js";
import { withBase } from "@shared/basePath.js";
import { PEGS, WHEEL_DT, createWheel, fractionAtPointer, planSpin, stepWheel } from "../lottery/wheelPhysics.js";

// 3D 引擎较大，只在用到弹珠赛跑 / 摇奖机时加载
const Lottery3D = defineAsyncComponent(() => import("./Lottery3D.vue"));

const props = defineProps({
  round: { type: Object, default: null },
  canExecute: { type: Boolean, default: true }, // 本机是否有权执行开奖
});

const emit = defineEmits(["trigger-draw", "draw-finished", "played"]);

const wheelCanvasRef = ref(null);
const stage3d = ref(null);
const isSpinning = ref(false);
const justWon = ref([]);
const lastPointsBonus = ref(0);
const showWinnerPopup = ref(false);
const frozenPool = ref(null);
const displayedWinners = ref([]);
const pointed = ref("");
const winningWheelPid = ref(null);

// 转盘外壳素材（AI 生成，黑底）。扇区、指针和运动由代码绘制
const WHEEL = { cx: 400, cy: 440, outer: 392, inner: 296 }; // 外圈图：内外半径比 359 : 475
const art = {};
for (const [key, file] of [["rim", "wheel-rim"], ["hub", "wheel-hub"]]) {
  art[key] = new Image();
  art[key].src = withBase(`/shared/assets/lottery/${file}.jpg`);
}
const ready = (img) => img.complete && img.naturalWidth > 0;

const wheelAngleStart = 0.13;
let wheel = createWheel(wheelAngleStart, {});
wheel.done = true;
let rafId = null;
let lastFrame = 0;
let carry = 0;
let clicksPlayed = 0;
let popupTimer = null;
let finishTimer = null;
let activeDraw = null;
let ready3d = false;
let built = null; // 3D 场景当前摆的是哪一轮
let waiting = null; // 3D 场景还没加载好时先记下的开奖

const SLICE_COLORS = ["#C81E3A", "#D97706", "#2563EB", "#059669", "#7C3AED", "#DB2777", "#0891B2", "#4F46E5", "#EA580C", "#0D9488"];

const displayPool = computed(() => frozenPool.value ?? (props.round?.candidate_pool || []));
const totalTickets = computed(() => displayPool.value.reduce((s, c) => s + (c.tickets || 1), 0));
const mode3d = computed(() => (props.round?.spin_style === "marble_race" ? "race" : "drum"));
const sideSpan = computed(() => (props.round?.spin_style === "marble_race" ? "col-span-2" : "col-span-3"));
const lastProof = ref(null); // 最近一次开奖公开的种子
/** 开抽前显示指纹，开完显示种子 */
const fairness = computed(() => {
  if (isSpinning.value && activeHash.value) return `本次指纹 ${activeHash.value.slice(0, 16)}…`;
  if (lastProof.value?.roundId === props.round?.id) return `种子 ${lastProof.value.seed.slice(0, 16)}…（管理端可验算）`;
  return props.round?.next_hash ? `下次指纹 ${props.round.next_hash.slice(0, 16)}…` : "";
});
const activeHash = ref("");
const skinBadgeText = computed(() => {
  const s = props.round?.spin_style;
  if (s === "wheel") return "大转盘（每次 1 名）";
  if (s === "marble_race") return `弹珠赛跑（前 ${props.round?.quota_per_draw || 1} 名中奖 · 每人 1 颗）`;
  return `摇奖机（每次 ${props.round?.quota_per_draw || 2} 名 · 手动开闸）`;
});

// ==================== 3D：弹珠赛跑 / 摇奖机 ====================
/** 每张票一颗球 */
function entries(pool) {
  return pool.map((p, idx) => ({ ...p, count: p.tickets, color: SLICE_COLORS[idx % SLICE_COLORS.length] }));
}

const quota = (pool) => Math.max(1, Math.min(props.round?.quota_per_draw || 1, props.round?.remaining_quota || 1, pool.length || 1));

/** 空闲时同步场景：首次摆场，之后只增减变化的球 */
function idle3d() {
  if (!ready3d || !stage3d.value || !props.round || props.round.spin_style === "wheel" || frozenPool.value) return;
  const pool = props.round.candidate_pool || [];
  const key = `${props.round.id}|${mode3d.value}`;
  const maxBalls = Number(props.round?.max_total_tickets || 0);
  if (built !== key) {
    built = key;
    stage3d.value.setup(entries(pool), quota(pool), maxBalls);
  } else stage3d.value.update(entries(pool), quota(pool), maxBalls);
}

function run3d(start) {
  // 空闲场景和开奖名单一致时直接用，不重新摆场
  const key = `${start.lotteryRoundId}|${mode3d.value}`;
  const maxBalls = Number(props.round?.max_total_tickets || 0);
  if (built === key) stage3d.value.update(entries(start.poolBeforeDraw), start.count, maxBalls);
  else stage3d.value.setup(entries(start.poolBeforeDraw), start.count, maxBalls);
  built = key;
  stage3d.value.start((start.newWinners || []).map((w) => w.id), () => {
    if (activeDraw === start) reportPlayed(start);
  });
}

function on3dReady() {
  ready3d = true;
  built = null;
  if (waiting) {
    const d = waiting;
    waiting = null;
    run3d(d);
  } else idle3d();
}

const openGate = () => stage3d.value?.openGate();

watch(mode3d, () => { ready3d = false; built = null; });
watch(() => props.round?.spin_style, (s) => { if (s === "wheel") { ready3d = false; built = null; } });

watch(
  () => props.round,
  (r, old) => {
    if (r?.id !== old?.id && old) abortAnimation();
    if (isSpinning.value) return;
    // 开奖后保持停下时的画面，直到换轮次、重置或有人重新押分
    const frozen = frozenPool.value;
    if (frozen) {
      const changed = r?.id !== old?.id
        || (r?.winners?.length || 0) < displayedWinners.value.length
        || (r?.candidate_pool || []).some((c) => !frozen.some((f) => f.participant_id === c.participant_id && f.tickets === c.tickets));
      if (!changed) return;
      frozenPool.value = null;
      built = null;
    }
    winningWheelPid.value = null;
    displayedWinners.value = r?.winners || [];
    nextTick(() => {
      drawWheel();
      idle3d();
    });
  },
  { immediate: true, deep: true }
);

const leftWinners = computed(() => displayedWinners.value.filter((_, i) => i % 2 === 0));
const rightWinners = computed(() => displayedWinners.value.filter((_, i) => i % 2 === 1));

function onStageClick() {
  if (isSpinning.value) return;
  if (!props.canExecute || !props.round || props.round.remaining_quota <= 0 || !props.round.candidate_pool?.length) return;
  emit("trigger-draw", props.round.id);
}

// ==================== 转盘 ====================
function slices() {
  const pool = displayPool.value;
  const total = pool.reduce((sum, p) => sum + p.tickets, 0) || 1;
  let acc = 0;
  return pool.map((p, idx) => {
    const lo = acc / total;
    acc += p.tickets;
    return { p, idx, lo, hi: acc / total };
  });
}

// 外圈图上的灯泡：24 颗，每 15° 一颗，半径 388 / 外径 475（实测）
const BULB = { count: 24, radius: 388 };
let chase = 0;
let chaseAt = 0;

/** 待机两组交替；转动时跑马，随转速放慢；出结果后齐闪 */
function drawBulbs(ctx, cx, cy, radius) {
  const now = performance.now();
  const spinning = isSpinning.value && !wheel.done;
  if (spinning) chase += Math.min(0.5, ((now - (chaseAt || now)) / 1000) * (4 + Math.abs(wheel.speed) * 3));
  chaseAt = now;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < BULB.count; i++) {
    let level;
    if (spinning) level = (((i - Math.floor(chase)) % 4) + 4) % 4 === 0 ? 1 : 0;
    else if (winningWheelPid.value) level = Math.floor(now / 220) % 2 ? 1 : 0.15;
    else level = (i + Math.floor(now / 650)) % 2 ? 0.55 : 0;
    if (!level) continue;
    const a = (i / BULB.count) * Math.PI * 2;
    const x = cx + Math.cos(a) * radius, y = cy + Math.sin(a) * radius;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 30);
    g.addColorStop(0, `rgba(255,250,220,${level})`);
    g.addColorStop(0.3, `rgba(255,205,90,${level * 0.75})`);
    g.addColorStop(1, "rgba(255,150,30,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - 30, y - 30, 60, 60);
  }
  ctx.restore();
}

function drawWheel() {
  const canvas = wheelCanvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const { cx, cy, inner, outer } = WHEEL;
  const r = inner + 4;
  const angle = wheel.angle;
  const list = slices();
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  if (!list.length) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
  }
  for (const { p, idx, lo, hi } of list) {
    const a0 = lo * Math.PI * 2, a1 = hi * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, a0, a1);
    ctx.closePath();
    const won = winningWheelPid.value === p.participant_id;
    ctx.fillStyle = won ? "#fde68a" : SLICE_COLORS[idx % SLICE_COLORS.length];
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();
    const arc = a1 - a0;
    if (arc > 0.05) {
      ctx.save();
      ctx.rotate((a0 + a1) / 2);
      ctx.fillStyle = won ? "#111827" : "#fff";
      ctx.font = `bold ${Math.max(13, Math.min(30, arc * 170))}px sans-serif`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(p.nickname.slice(0, 6), r - 34, 0);
      ctx.restore();
    }
  }
  // 挡钉（与物理模块里的位置一致）
  const step = (Math.PI * 2) / PEGS;
  for (let i = 0; i < PEGS; i++) {
    const b = i * step + step * 0.32;
    ctx.beginPath();
    ctx.arc(Math.cos(b) * (r - 13), Math.sin(b) * (r - 13), 7.5, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(Math.cos(b) * (r - 13) - 3, Math.sin(b) * (r - 13) - 3, 1, Math.cos(b) * (r - 13), Math.sin(b) * (r - 13), 8);
    g.addColorStop(0, "#fff");
    g.addColorStop(1, "#a16207");
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();

  // 盘面内缘阴影，让盘面像嵌在外圈里
  const shade = ctx.createRadialGradient(cx, cy, inner - 34, cx, cy, inner + 4);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.beginPath();
  ctx.arc(cx, cy, inner + 4, 0, Math.PI * 2);
  ctx.fillStyle = shade;
  ctx.fill();

  // 黄铜外圈：只取图中的圆环部分
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outer, 0, Math.PI * 2);
  ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
  if (ready(art.rim)) {
    ctx.clip();
    const size = (1024 * outer) / 475;
    ctx.drawImage(art.rim, cx - size / 2, cy - size / 2, size, size);
  } else {
    ctx.fillStyle = "#a16207";
    ctx.fill("evenodd");
  }
  ctx.restore();

  drawBulbs(ctx, cx, cy, (outer * BULB.radius) / 475);

  // 中心盖
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 66, 0, Math.PI * 2);
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 16;
  ctx.fillStyle = "#b45309";
  ctx.fill();
  ctx.shadowBlur = 0;
  if (ready(art.hub)) {
    ctx.clip();
    const size = (art.hub.naturalWidth * 66) / (art.hub.naturalWidth * (470 / 1024));
    ctx.drawImage(art.hub, cx - size / 2, cy - size / 2, size, size);
  }
  ctx.restore();

  // 弹片指针：水滴形，转轴在圆头中心；摆角来自挡钉物理
  ctx.save();
  ctx.translate(cx, cy - r - 52);
  ctx.rotate(wheel.flap);
  ctx.scale(1.55, 1.55);
  ctx.translate(-30, -22);
  const body = new Path2D("M30 68 C26 60 8 34 8 22 A22 22 0 1 1 52 22 C52 34 34 60 30 68 Z");
  const red = ctx.createLinearGradient(8, 0, 52, 68);
  red.addColorStop(0, "#f87171");
  red.addColorStop(1, "#dc2626");
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = red;
  ctx.fill(body);
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#fef08a";
  ctx.stroke(body);
  for (const [radius, color] of [[8, "rgba(255,255,255,0.92)"], [4, "#dc2626"]]) {
    ctx.beginPath();
    ctx.arc(30, 22, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();

  const f = fractionAtPointer(angle);
  pointed.value = list.find((x) => f >= x.lo && f < x.hi)?.p.nickname || "";
}

// ==================== 转盘动画循环（固定步长） ====================
function frame(now) {
  rafId = requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - (lastFrame || now)) / 1000);
  lastFrame = now;
  if (props.round?.spin_style !== "wheel") return;
  carry += elapsed;
  while (carry >= WHEEL_DT) {
    stepWheel(wheel);
    carry -= WHEEL_DT;
  }
  if (wheel.clicks > clicksPlayed) {
    clicksPlayed = wheel.clicks;
    playPeg(wheel.speed);
  }
  drawWheel();
  if (isSpinning.value && wheel.done && !finishTimer && activeDraw?.spinStyle === "wheel") {
    winningWheelPid.value = activeDraw.newWinners?.[0]?.id || null;
    playWinChime(); // 指针一停就响
    const draw = activeDraw;
    finishTimer = setTimeout(() => reportPlayed(draw), 1600);
  }
}

// ==================== 开奖：结果由服务端给定，本机演出完后通知公布 ====================
function abortAnimation() {
  if (finishTimer) clearTimeout(finishTimer);
  if (popupTimer) clearTimeout(popupTimer);
  finishTimer = null;
  popupTimer = null;
  activeDraw = null;
  waiting = null;
  built = null;
  isSpinning.value = false;
  showWinnerPopup.value = false;
  justWon.value = [];
  frozenPool.value = null;
  wheel.done = true;
}

function beginDraw(start) {
  isSpinning.value = true;
  showWinnerPopup.value = false;
  justWon.value = [];
  winningWheelPid.value = null;
  lastPointsBonus.value = 0;
  frozenPool.value = start.poolBeforeDraw;
  activeHash.value = start.commit_hash || "";
  activeDraw = start;
}

/** execute=false：别的大屏在开奖，这里只等结果 */
function startDraw(start) {
  if (!start) return;
  if (popupTimer) clearTimeout(popupTimer);
  beginDraw(start);
  if (!start.execute) return;
  if (start.spinStyle === "wheel") {
    const slice = slices().find((x) => x.p.participant_id === start.newWinners?.[0]?.id);
    const plan = slice && planSpin(wheel.angle, slice.lo, slice.hi);
    if (!plan) return reportPlayed(start);
    wheel = createWheel(wheel.angle, plan.params);
    clicksPlayed = 0;
    carry = 0;
  } else if (ready3d && stage3d.value) {
    run3d(start);
  } else {
    waiting = start;
  }
}

function reportPlayed(start) {
  finishTimer = null;
  built = null; // 场景已经演过一局，下次开奖或名单变化时重新摆场（画面先保持停下的样子）
  emit("played", { drawId: start.drawId, lotteryRoundId: start.lotteryRoundId });
}

/** 服务端记账完成（或别处开的奖）后亮出结果 */
function showResult(drawResult) {
  if (activeDraw && activeDraw.drawId !== drawResult.drawId) return;
  lastPointsBonus.value = drawResult.pointsBonus || 0;
  lastProof.value = { roundId: drawResult.lotteryRoundId, seed: drawResult.seed || "" };
  completeAnimation(drawResult);
}

function completeAnimation(drawResult) {
  finishTimer = null;
  activeDraw = null;
  isSpinning.value = false;
  justWon.value = drawResult.newWinners || [];
  displayedWinners.value = drawResult.round?.winners || [];
  // 不重建转盘和球池：停在哪里就保持在哪里
  emit("draw-finished", drawResult.round);

  if (drawResult.spinStyle !== "wheel") playSound("fanfare");
  confetti({ particleCount: 110, spread: 95, origin: { y: 0.55 } });
  if (popupTimer) clearTimeout(popupTimer);
  popupTimer = setTimeout(() => {
    showWinnerPopup.value = true;
    popupTimer = setTimeout(() => {
      showWinnerPopup.value = false;
    }, 3500);
  }, 1500);
}

onMounted(() => {
  drawWheel();
  art.rim.onload = art.hub.onload = () => drawWheel();
  rafId = requestAnimationFrame(frame);
});

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId);
  if (popupTimer) clearTimeout(popupTimer);
  if (finishTimer) clearTimeout(finishTimer);
});

defineExpose({ startDraw, showResult, abort: abortAnimation, openGate });
</script>
