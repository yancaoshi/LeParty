<template>
  <!-- 积分礼物特效演示（/demo/?demo=gifts）：CSS 飞入动画 + canvas-confetti + 音效 + 独立排队，不写入任何数据 -->
  <div class="relative w-screen h-screen overflow-hidden select-none flex flex-col" :style="{ background: theme.surface_color }">
    <img v-if="theme.background_asset_url" :src="withBase(theme.background_asset_url)" alt="" class="absolute inset-0 w-full h-full object-cover" />
    <div class="absolute inset-0" :style="{ background: themeVeil(theme.surface_color, true) }"></div>

    <!-- 顶部状态与模拟操作栏 -->
    <div class="relative z-20 shrink-0 flex flex-wrap items-center justify-center gap-2 px-4 pt-3 pb-2">
      <div
        class="px-4 py-1.5 rounded-full border-2 font-black text-xs md:text-sm whitespace-nowrap tabular-nums"
        style="background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
      >
        积分礼物演示 · 余额 {{ balance }} 分
        <span v-if="queue.length" class="ml-2 text-amber-200">· 排队 {{ queue.length }}</span>
      </div>

      <button
        v-for="g in GIFTS"
        :key="g.id"
        type="button"
        @click="sendGift(g)"
        :disabled="balance < g.cost"
        class="px-3.5 py-1.5 rounded-full font-black text-xs md:text-sm border transition cursor-pointer disabled:opacity-35 hover:scale-105 active:scale-95"
        style="background: var(--theme-card); border-color: var(--theme-card-border); color: var(--theme-text);"
      >{{ g.icon }} {{ g.name }}（{{ g.cost }} 分）</button>

      <button
        type="button"
        @click="balance = 300"
        class="px-3 py-1.5 rounded-full text-xs font-bold bg-white/15 border border-white/20 text-white hover:bg-white/25 cursor-pointer"
      >重置积分</button>
    </div>

    <!-- 中央舞台背景提示 -->
    <div class="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
      <div class="text-sm md:text-base font-bold tracking-widest uppercase mb-2" style="color: var(--theme-muted);">
        点击上方礼物按钮体验大屏特效（连续点击自动排队）
      </div>
      <div class="font-black opacity-20" style="font-size: clamp(2.5rem, 8vmin, 5.5rem); color: var(--theme-accent);">
        LIVE GIFTS
      </div>
    </div>

    <!-- 左侧直播风格礼物横幅（一次播 1 个） -->
    <transition name="banner">
      <div
        v-if="active"
        :key="active.uid"
        class="fixed left-6 top-[22vh] z-30 flex items-center gap-3.5 pl-2.5 pr-6 py-2.5 rounded-full border-2 shadow-2xl backdrop-blur-md pointer-events-none"
        :style="{ background: active.bg, borderColor: active.accent }"
      >
        <AvatarBadge :photo="active.sender.photo_now_path" :avatar="active.sender.avatar" :name="active.sender.nickname" size="md" />
        <div class="min-w-0">
          <div class="text-sm md:text-base font-black text-white leading-tight">
            {{ active.sender.nickname }}
            <span class="font-bold opacity-85 ml-1">送出</span>
          </div>
          <div class="text-base md:text-lg font-black leading-tight" :style="{ color: active.accent }">
            {{ active.gift.name }} ×1
          </div>
        </div>
        <span class="text-4xl md:text-5xl leading-none drop-shadow-lg">{{ active.gift.icon }}</span>
      </div>
    </transition>

    <!-- 火箭斜冲飞升特效 -->
    <div v-if="active?.gift.id === 'rocket'" :key="`rk-${active.uid}`" class="rocket-fly fixed z-40 pointer-events-none select-none">
      <div class="relative text-7xl md:text-8xl leading-none drop-shadow-[0_0_24px_rgba(255,180,60,0.9)]">
        🚀
        <div class="rocket-flame absolute -bottom-7 left-1/2 -translate-x-1/2 w-8 h-14 rounded-full"></div>
      </div>
    </div>

    <!-- 皇冠居中高光亮相 -->
    <transition name="crown">
      <div
        v-if="active?.gift.id === 'crown'"
        :key="`cr-${active.uid}`"
        class="fixed inset-0 z-30 flex items-center justify-center pointer-events-none"
      >
        <div class="flex flex-col items-center gap-2 px-10 py-6 rounded-3xl border-2 border-amber-300/80 bg-black/55 backdrop-blur-md shadow-[0_0_60px_rgba(251,191,36,0.45)]">
          <div class="text-7xl md:text-8xl leading-none animate-bounce">👑</div>
          <div class="text-2xl md:text-4xl font-black text-amber-200 tracking-wider">{{ active.sender.nickname }}</div>
          <div class="text-sm md:text-base font-bold text-amber-300/90 tracking-widest">豪掷皇冠礼炮 · 全场欢呼！</div>
        </div>
      </div>
    </transition>

    <!-- 玫瑰/烟花柔和闪光 -->
    <div v-if="flash" :key="flash" class="fixed inset-0 z-20 pointer-events-none gift-flash"></div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import confetti from "canvas-confetti";
import AvatarBadge from "@shared/components/AvatarBadge.vue";
import { playSound } from "@shared/sound.js";
import { withBase } from "@shared/basePath.js";
import { apiFetch, resolveSessionId } from "@shared/socket.js";
import { applyThemeToRoot, THEME_PRESETS, themeVeil } from "@shared/theme.js";

const GIFTS = [
  { id: "rose", name: "玫瑰花", icon: "🌹", cost: 5, duration: 4000, bg: "rgba(95, 18, 45, 0.88)", accent: "#fda4af", sound: "ding" },
  { id: "firework", name: "烟花", icon: "🎆", cost: 20, duration: 5000, bg: "rgba(42, 24, 82, 0.88)", accent: "#fde047", sound: "fireworks" },
  { id: "rocket", name: "火箭", icon: "🚀", cost: 50, duration: 5200, bg: "rgba(18, 36, 68, 0.90)", accent: "#7dd3fc", sound: "fanfare" },
  { id: "crown", name: "皇冠礼炮", icon: "👑", cost: 100, duration: 5800, bg: "rgba(72, 42, 8, 0.92)", accent: "#fcd34d", sound: "applause" },
];

const theme = ref(THEME_PRESETS.crimson);
const balance = ref(300);
const queue = ref([]);
const active = ref(null);
const flash = ref(0);
const people = ref([
  { nickname: "林晓", avatar: "👩🏻‍💻", photo_now_path: "" },
  { nickname: "张明", avatar: "🧑🏻‍🚀", photo_now_path: "" },
  { nickname: "陈思", avatar: "👩🏻‍🎨", photo_now_path: "" },
  { nickname: "王磊", avatar: "🧑🏻‍🍳", photo_now_path: "" },
]);

let seq = 0;
let playTimer = null;
const waveTimers = [];

function clearWaves() {
  while (waveTimers.length) clearTimeout(waveTimers.pop());
}

function schedule(ms, fn) {
  waveTimers.push(setTimeout(fn, ms));
}

function burstEffect(gift) {
  clearWaves();
  if (gift.id === "rose") {
    const colors = ["#fb7185", "#fda4af", "#ffe4e6", "#f59e0b"];
    confetti({ particleCount: 45, spread: 75, origin: { x: 0.2, y: 0.45 }, colors });
    schedule(750, () => confetti({ particleCount: 38, spread: 85, origin: { x: 0.35, y: 0.38 }, colors }));
    schedule(1650, () => confetti({ particleCount: 42, spread: 90, origin: { x: 0.25, y: 0.42 }, colors }));
    schedule(2600, () => confetti({ particleCount: 32, spread: 80, origin: { x: 0.5, y: 0.35 }, colors }));
  } else if (gift.id === "firework") {
    const waves = [
      [0, 60, 0.16, 0.68],
      [450, 120, 0.84, 0.68],
      [1200, 75, 0.32, 0.55],
      [1850, 105, 0.68, 0.55],
      [2700, 90, 0.5, 0.48],
      [3450, 65, 0.22, 0.62],
      [3650, 115, 0.78, 0.62],
    ];
    for (const [delay, angle, x, y] of waves) {
      schedule(delay, () => {
        flash.value++;
        confetti({ particleCount: 70, angle, spread: 78, origin: { x, y }, colors: ["#fde047", "#fb7185", "#38bdf8", "#c084fc", "#34d399"] });
      });
    }
  } else if (gift.id === "rocket") {
    flash.value++;
    const colors = ["#7dd3fc", "#fde047", "#fb923c", "#ffffff"];
    confetti({ particleCount: 80, spread: 100, startVelocity: 42, origin: { x: 0.18, y: 0.88 }, colors });
    schedule(800, () => confetti({ particleCount: 75, spread: 95, startVelocity: 45, origin: { x: 0.36, y: 0.66 }, colors }));
    schedule(1700, () => confetti({ particleCount: 80, spread: 105, startVelocity: 46, origin: { x: 0.56, y: 0.46 }, colors }));
    schedule(2600, () => {
      flash.value++;
      confetti({ particleCount: 110, spread: 130, startVelocity: 48, origin: { x: 0.72, y: 0.28 }, colors });
    });
    schedule(3500, () => confetti({ particleCount: 85, spread: 120, origin: { x: 0.5, y: 0.35 }, colors }));
  } else if (gift.id === "crown") {
    const colors = ["#fbbf24", "#fde68a", "#fff7ed", "#f59e0b"];
    for (const delay of [0, 950, 1950, 3000, 4100]) {
      schedule(delay, () => {
        flash.value++;
        confetti({ particleCount: 85, angle: 58, spread: 80, origin: { x: 0, y: 0.72 }, colors });
        confetti({ particleCount: 85, angle: 122, spread: 80, origin: { x: 1, y: 0.72 }, colors });
      });
    }
  }
}

function playNext() {
  if (active.value || !queue.value.length) return;
  const item = queue.value.shift();
  active.value = item;
  playSound(item.gift.sound);
  burstEffect(item.gift);
  playTimer = setTimeout(() => {
    active.value = null;
    playTimer = setTimeout(playNext, 180);
  }, item.gift.duration);
}

function sendGift(gift) {
  if (balance.value < gift.cost) return;
  balance.value -= gift.cost;
  const sender = people.value[seq % people.value.length];
  queue.value.push({ uid: ++seq, gift, sender, bg: gift.bg, accent: gift.accent });
  playNext();
}

onMounted(async () => {
  try {
    const id = await resolveSessionId();
    if (!id) return;
    const [state, themeRes] = await Promise.all([
      apiFetch(`/api/sessions/${id}`),
      apiFetch(`/api/sessions/${id}/theme`),
    ]);
    if (themeRes?.theme) {
      theme.value = themeRes.theme;
      applyThemeToRoot(themeRes.theme);
    }
    const activePeople = (state?.participants || []).filter((p) => !p.status || p.status === "active");
    if (activePeople.length) people.value = activePeople.slice(0, 12);
  } catch { /* 无后端时使用内置示例 */ }
});

onBeforeUnmount(() => {
  clearTimeout(playTimer);
  clearWaves();
});
</script>

<style scoped>
.banner-enter-active { transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease; }
.banner-leave-active { transition: transform 0.3s ease, opacity 0.3s ease; }
.banner-enter-from { transform: translateX(-120%); opacity: 0; }
.banner-leave-to { transform: translateY(-20px); opacity: 0; }

.crown-enter-active { transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.4s ease; }
.crown-leave-active { transition: opacity 0.4s ease, transform 0.4s ease; }
.crown-enter-from { transform: scale(0.6); opacity: 0; }
.crown-leave-to { transform: scale(1.08); opacity: 0; }

@keyframes rocketLaunch {
  0% { left: 10%; bottom: -18%; transform: rotate(22deg) scale(0.9); opacity: 0; }
  12% { opacity: 1; }
  100% { left: 82%; bottom: 112%; transform: rotate(22deg) scale(1.15); opacity: 0.9; }
}
.rocket-fly {
  animation: rocketLaunch 4.2s cubic-bezier(0.32, 0.04, 0.28, 1) forwards;
}
.rocket-flame {
  background: radial-gradient(circle at 50% 20%, #fef08a 0%, #fb923c 45%, rgba(239, 68, 68, 0) 100%);
  filter: blur(2px);
}

@keyframes giftFlash {
  0% { background: rgba(255, 226, 140, 0.22); }
  100% { background: rgba(255, 226, 140, 0); }
}
.gift-flash {
  animation: giftFlash 0.55s ease-out forwards;
}
</style>
