<template>
  <!-- 弹珠赛跑循环演示：/screen/?demo=race 。名次由本机随机决定，不写入任何抽奖数据 -->
  <div class="relative w-screen h-screen overflow-hidden select-none" :style="{ background: theme.surface_color }">
    <img v-if="theme.background_asset_url" :src="withBase(theme.background_asset_url)" alt="" class="absolute inset-0 w-full h-full object-cover" />
    <div class="absolute inset-0" :style="{ background: themeVeil(theme.surface_color, true) }"></div>

    <div class="relative z-10 h-full flex flex-col items-center gap-[1.5vh] p-[1.5vmin]">
      <div class="shrink-0 max-w-full px-[0.9em] py-[0.25em] rounded-full border-2 font-black text-center whitespace-nowrap" style="font-size: clamp(0.8rem, 3vmin, 1.6rem); background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);">
        弹珠赛跑演示 · 第 {{ round }} 局
        <span class="ml-[0.4em] text-[0.7em] font-bold" style="color: var(--theme-muted);">仅供观赏，不计入抽奖</span>
      </div>
      <Lottery3D ref="stage" mode="race" @ready="next" />
    </div>

    <transition name="fade">
      <div v-if="podium.length" class="absolute inset-0 z-20 flex items-center justify-center bg-black/60">
        <div class="max-w-[94vw] px-[4vw] py-[4vh] rounded-3xl border-4 text-center" style="background: var(--theme-surface); border-color: var(--theme-accent);">
          <div class="text-3xl font-black mb-6" style="color: var(--theme-accent);">第 {{ round }} 局名次</div>
          <div class="flex items-end justify-center gap-[3vw]">
            <div
              v-for="slot in podiumSlots"
              :key="slot.person.participant_id"
              class="flex flex-col items-center gap-3"
              :class="slot.rank === 0 ? 'pb-6' : ''"
            >
              <AvatarBadge
                :photo="slot.person.photo_now_path"
                :avatar="slot.person.avatar"
                :name="slot.person.nickname"
                size="2xl"
              />
              <div class="font-black whitespace-nowrap" style="font-size: clamp(1rem, 5vmin, 2.25rem); color: var(--theme-text);">{{ slot.person.nickname }}</div>
              <div class="leading-none" style="font-size: clamp(2.5rem, 11vmin, 5rem);" role="img" :aria-label="`第 ${slot.rank + 1} 名`">{{ ["🥇", "🥈", "🥉"][slot.rank] }}</div>
            </div>
          </div>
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

const Lottery3D = defineAsyncComponent(() => import("./components/Lottery3D.vue"));

const WINNERS = 3;
const LINEUP_MS = 3000; // 开跑前亮相
const PODIUM_MS = 6000; // 名次停留
const STUCK_MS = 180000; // 万一跑不完，重开一局
const COLORS = ["#C81E3A", "#2563EB", "#D97706", "#059669", "#7C3AED", "#DB2777", "#0891B2", "#65A30D"];
const FALLBACK = ["红豆", "橙子", "柠檬", "青提", "蓝莓", "葡萄", "樱桃", "芒果", "椰子", "山竹", "荔枝", "西柚"].map((nickname, i) => ({ participant_id: `demo-${i}`, nickname, avatar: "🏃" }));

const stage = ref(null);
const theme = ref(THEME_PRESETS.crimson);
const round = ref(0);
const podium = ref([]);
// 按领奖台习惯排列：亚军（左）、冠军（中，略高）、季军（右）
const podiumSlots = computed(() => {
  const order = podium.value.length === 3 ? [1, 0, 2] : podium.value.map((_, i) => i);
  return order.map((rank) => ({ rank, person: podium.value[rank] }));
});
let runners = FALLBACK;
let timer = null;
let watchdog = null;
let wakeLock = null;

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 每局重新取一次名单，中途加入的人下一局就能出场；取不到时沿用上一局的 */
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

/** 只在画面可见时计时：窗口被挡住时浏览器会暂停动画，不算卡住 */
function watch() {
  let seen = 0;
  watchdog = setInterval(() => {
    if (!document.hidden && (seen += 5000) >= STUCK_MS) next();
  }, 5000);
}

async function next() {
  clearTimeout(timer);
  clearInterval(watchdog);
  await loadRunners();
  if (!stage.value) return;
  podium.value = [];
  round.value++;
  const line = shuffled(runners).map((p, i) => ({ ...p, count: 1, color: COLORS[i % COLORS.length] }));
  const winners = shuffled(line).slice(0, WINNERS);
  stage.value.setup(line, WINNERS);
  watch();
  timer = setTimeout(() => {
    stage.value?.start(winners.map((p) => p.participant_id), () => {
      podium.value = winners;
      clearInterval(watchdog);
      timer = setTimeout(next, PODIUM_MS);
    });
  }, LINEUP_MS);
}

// 不让电脑熄屏；切走再回来要重新申请
async function keepAwake() {
  if (document.hidden) return;
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* 不支持就算了 */ }
}
onMounted(() => {
  keepAwake();
  document.addEventListener("visibilitychange", keepAwake);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  clearInterval(watchdog);
  document.removeEventListener("visibilitychange", keepAwake);
  wakeLock?.release();
});
</script>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.5s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
