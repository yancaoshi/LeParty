<template>
  <!-- 弹珠赛跑综合演示：支持自动循环，也支持在准备阶段手动 +1 / +10 / 模拟押分到 200 颗再开跑（不写入任何抽奖数据） -->
  <div class="relative w-screen h-screen overflow-hidden select-none" :style="{ background: theme.surface_color }">
    <img v-if="theme.background_asset_url" :src="withBase(theme.background_asset_url)" alt="" class="absolute inset-0 w-full h-full object-cover" />
    <div class="absolute inset-0" :style="{ background: themeVeil(theme.surface_color, true) }"></div>

    <div class="relative z-10 h-full flex flex-col items-center gap-[1.2vh] p-[1.5vmin]">
      <!-- 顶部标题 + 紧凑控制栏 -->
      <div class="shrink-0 flex flex-wrap items-center justify-center gap-2 max-w-full">
        <div
          class="px-4 py-1.5 rounded-full border-2 font-black text-center whitespace-nowrap"
          style="font-size: clamp(0.85rem, 2.5vmin, 1.3rem); background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
        >
          弹珠赛跑演示 · 第 {{ round }} 局 · {{ totalBalls }}/{{ TARGET }} 颗
          <span class="ml-2 text-[0.75em] font-bold" style="color: var(--theme-muted);">
            {{ phase === "running" ? "比赛中" : phase === "done" ? "已结束" : "准备中" }}
          </span>
        </div>

        <template v-if="phase === 'prep'">
          <button
            type="button"
            class="px-3 py-1.5 rounded-full font-black text-xs bg-amber-400 text-slate-950 shadow cursor-pointer disabled:opacity-40"
            :disabled="totalBalls >= TARGET"
            @click="addBatch(1)"
          >+1 球</button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-full font-bold text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer disabled:opacity-40"
            :disabled="totalBalls >= TARGET"
            @click="addBatch(10)"
          >+10 球</button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-full font-bold text-xs shadow cursor-pointer disabled:opacity-40"
            :class="autoStaking ? 'bg-rose-500 text-white' : 'bg-white/15 text-white hover:bg-white/25'"
            :disabled="totalBalls >= TARGET"
            @click="toggleAutoStake"
          >{{ autoStaking ? "暂停加球" : "模拟加到 200" }}</button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-full font-bold text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer disabled:opacity-40"
            :disabled="totalBalls >= TARGET"
            @click="fillToTarget"
          >补满 200</button>
          <button
            type="button"
            class="px-4 py-1.5 rounded-full font-black text-xs shadow-lg cursor-pointer transition"
            :class="totalBalls >= TARGET ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-200' : 'bg-emerald-500/85 text-slate-950 hover:bg-emerald-400'"
            @click="startRace"
          >开始</button>
        </template>

        <button
          v-else
          type="button"
          class="px-3.5 py-1.5 rounded-full font-black text-xs bg-amber-400 text-slate-950 shadow cursor-pointer"
          @click="resetPrep"
        >重新准备</button>

        <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 border border-white/15 text-xs text-white/85 cursor-pointer select-none">
          <input v-model="autoLoop" type="checkbox" class="accent-amber-400" @change="onAutoLoopChange" />
          自动循环
        </label>
      </div>

      <Lottery3D ref="stage" mode="race" @ready="resetPrep" />
    </div>

    <transition name="fade">
      <div v-if="podium.length" class="absolute inset-0 z-20 flex items-center justify-center bg-black/60">
        <div class="max-w-[94vw] px-[4vw] py-[4vh] rounded-3xl border-4 text-center" style="background: var(--theme-surface); border-color: var(--theme-accent);">
          <div class="text-3xl font-black mb-6" style="color: var(--theme-accent);">第 {{ round }} 局名次（{{ totalBalls }} 颗）</div>
          <div class="flex items-end justify-center gap-[3vw]">
            <div
              v-for="slot in podiumSlots"
              :key="slot.person.participant_id"
              class="flex flex-col items-center gap-3"
              :class="slot.rank === 0 ? 'pb-6' : ''"
            >
              <AvatarBadge :photo="slot.person.photo_now_path" :avatar="slot.person.avatar" :name="slot.person.nickname" size="2xl" />
              <div class="font-black whitespace-nowrap" style="font-size: clamp(1rem, 5vmin, 2.25rem); color: var(--theme-text);">{{ slot.person.nickname }}</div>
              <div class="leading-none" style="font-size: clamp(2.5rem, 11vmin, 5rem);" role="img" :aria-label="`第 ${slot.rank + 1} 名`">{{ ["🥇", "🥈", "🥉"][slot.rank] }}</div>
            </div>
          </div>
          <button
            type="button"
            class="mt-6 px-6 py-2 rounded-full font-black text-lg bg-amber-400 text-slate-950 shadow cursor-pointer"
            @click="resetPrep"
          >再来一局</button>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from "vue";
import AvatarBadge from "@shared/components/AvatarBadge.vue";
import { withBase } from "@shared/basePath.js";
import { apiFetch, resolveSessionId } from "@shared/socket.js";
import { applyThemeToRoot, THEME_PRESETS, themeVeil } from "@shared/theme.js";

const Lottery3D = defineAsyncComponent(() => import("@screen/components/Lottery3D.vue"));

const TARGET = 200;
const WINNERS = 3;
const LINEUP_MS = 3500; // 自动循环时准备阶段停留时间
const PODIUM_MS = 6000; // 自动循环时名次停留时间
const STUCK_MS = 180000;
const COLORS = ["#C81E3A", "#2563EB", "#D97706", "#059669", "#7C3AED", "#DB2777", "#0891B2", "#65A30D"];
const FALLBACK = ["红豆", "橙子", "柠檬", "青提", "蓝莓", "葡萄", "樱桃", "芒果", "椰子", "山竹", "荔枝", "西柚"].map((nickname, i) => ({ participant_id: `demo-${i}`, nickname, avatar: "🏃" }));

const stage = ref(null);
const theme = ref(THEME_PRESETS.crimson);
const round = ref(0);
const entries = ref([]);
const phase = ref("prep"); // prep | running | done
const podium = ref([]);
const autoStaking = ref(false);
const autoLoop = ref(false); // 默认停在准备阶段，方便手动 +1 / +10 / 模拟加到 200
let runners = FALLBACK;
let timer = null;
let stakeTimer = null;
let watchdog = null;
let wakeLock = null;

const totalBalls = computed(() => entries.value.reduce((s, e) => s + e.count, 0));
// 按领奖台习惯排列：亚军（左）、冠军（中，略高）、季军（右）
const podiumSlots = computed(() => {
  const order = podium.value.length === 3 ? [1, 0, 2] : podium.value.map((_, i) => i);
  return order.map((rank) => ({ rank, person: podium.value[rank] }));
});

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function loadRunners() {
  try {
    const id = await resolveSessionId();
    if (!id) return;
    const [state, { theme: t }] = await Promise.all([apiFetch(`/api/sessions/${id}`), apiFetch(`/api/sessions/${id}/theme`)]);
    theme.value = t;
    applyThemeToRoot(t);
    const people = (state.participants || []).filter((p) => !p.status || p.status === "active");
    if (people.length >= WINNERS) runners = people.map((p) => ({ ...p, participant_id: p.id }));
  } catch { /* 沿用现有名单 */ }
}

function stopAutoStake() {
  autoStaking.value = false;
  clearInterval(stakeTimer);
  stakeTimer = null;
}

function watchStuck() {
  clearInterval(watchdog);
  let seen = 0;
  watchdog = setInterval(() => {
    if (!document.hidden && (seen += 5000) >= STUCK_MS) resetPrep();
  }, 5000);
}

function scheduleAutoStart() {
  clearTimeout(timer);
  if (!autoLoop.value || phase.value !== "prep") return;
  timer = setTimeout(startRace, LINEUP_MS);
}

function onAutoLoopChange() {
  if (autoLoop.value) {
    if (phase.value === "prep") scheduleAutoStart();
    else if (phase.value === "done") timer = setTimeout(resetPrep, 1500);
  } else {
    clearTimeout(timer);
  }
}

async function resetPrep() {
  clearTimeout(timer);
  clearInterval(watchdog);
  stopAutoStake();
  await loadRunners();
  if (!stage.value) return;
  podium.value = [];
  phase.value = "prep";
  round.value++;
  entries.value = shuffled(runners).map((p, i) => ({ ...p, count: 1, color: COLORS[i % COLORS.length] }));
  stage.value.setup(entries.value.map((e) => ({ ...e })), WINNERS, TARGET);
  scheduleAutoStart();
}

function addBatch(amount) {
  if (phase.value !== "prep" || !entries.value.length) return;
  // 手动加球时取消自动开跑倒计时，避免正调着球突然发车
  clearTimeout(timer);
  let remaining = Math.min(amount, TARGET - totalBalls.value);
  if (remaining <= 0) {
    stopAutoStake();
    return;
  }
  const next = entries.value.map((e) => ({ ...e }));
  while (remaining > 0) {
    const pick = next[Math.floor(Math.random() * next.length)];
    const step = amount === 1 ? 1 : Math.min(remaining, 1 + Math.floor(Math.random() * 2));
    pick.count += step;
    remaining -= step;
  }
  entries.value = next;
  stage.value?.update(next.map((e) => ({ ...e })), WINNERS, TARGET);
  if (totalBalls.value >= TARGET) stopAutoStake();
}

function fillToTarget() {
  addBatch(TARGET - totalBalls.value);
}

function toggleAutoStake() {
  if (autoStaking.value) return stopAutoStake();
  if (totalBalls.value >= TARGET) return;
  clearTimeout(timer);
  autoStaking.value = true;
  addBatch(2);
  stakeTimer = setInterval(() => {
    if (phase.value !== "prep" || totalBalls.value >= TARGET) return stopAutoStake();
    addBatch(1 + Math.floor(Math.random() * 3));
  }, 450);
}

function startRace() {
  if (phase.value !== "prep" || entries.value.length < WINNERS) return;
  clearTimeout(timer);
  stopAutoStake();
  phase.value = "running";
  // 按球数加权抽前 3 名不重复的人
  const pool = entries.value.flatMap((e) => Array.from({ length: e.count }, () => e));
  const winners = [];
  const seen = new Set();
  for (const p of shuffled(pool)) {
    if (seen.has(p.participant_id)) continue;
    seen.add(p.participant_id);
    winners.push(p);
    if (winners.length >= WINNERS) break;
  }
  watchStuck();
  stage.value?.start(winners.map((p) => p.participant_id), () => {
    clearInterval(watchdog);
    podium.value = winners;
    phase.value = "done";
    if (autoLoop.value) timer = setTimeout(resetPrep, PODIUM_MS);
  });
}

async function keepAwake() {
  if (document.hidden) return;
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* 忽略 */ }
}
onMounted(() => {
  keepAwake();
  document.addEventListener("visibilitychange", keepAwake);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  clearInterval(watchdog);
  stopAutoStake();
  document.removeEventListener("visibilitychange", keepAwake);
  wakeLock?.release();
});
</script>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.5s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
