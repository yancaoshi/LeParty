<template>
  <!-- 新旧照片连连看演示（/demo/?demo=match）：可直接在浏览器体验配对，也支持一键揭晓，不写入任何数据 -->
  <div class="relative w-screen h-screen overflow-hidden select-none flex flex-col" :style="{ background: theme.surface_color }">
    <img v-if="theme.background_asset_url" :src="withBase(theme.background_asset_url)" alt="" class="absolute inset-0 w-full h-full object-cover" />
    <div class="absolute inset-0" :style="{ background: themeVeil(theme.surface_color, true) }"></div>

    <!-- 顶部标题与控制条 -->
    <div class="relative z-20 shrink-0 flex flex-wrap items-center justify-center gap-2.5 px-4 pt-3 pb-2">
      <div
        class="px-4 py-1.5 rounded-full border-2 font-black text-sm md:text-base whitespace-nowrap"
        style="background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
      >
        新旧照片连连看 · 已配对 {{ matchedIds.length }} / {{ pairs.length }}
      </div>
      <button
        type="button"
        @click="revealAll"
        class="px-3.5 py-1.5 rounded-full text-xs md:text-sm font-black bg-emerald-400 text-slate-950 shadow cursor-pointer hover:bg-emerald-300"
      >一键揭晓</button>
      <button
        type="button"
        @click="resetGame"
        class="px-3.5 py-1.5 rounded-full text-xs md:text-sm font-bold bg-white/15 border border-white/20 text-white cursor-pointer hover:bg-white/25"
      >重新洗牌</button>
    </div>

    <!-- 连连看主面板：左列旧照 | 右列新照 -->
    <div class="relative z-10 flex-1 min-h-0 flex items-center justify-center px-[4vw] pb-[6vh]">
      <div
        class="w-full max-w-5xl h-full max-h-[76vh] rounded-3xl border-2 p-[3vmin] backdrop-blur-md shadow-2xl grid grid-cols-2 gap-[4vw]"
        style="background: var(--theme-card); border-color: var(--theme-card-border);"
      >
        <!-- 左列：照片 1（旧照 / 早期照） -->
        <div class="flex flex-col min-h-0 gap-2">
          <div class="text-center font-black text-sm md:text-lg tracking-widest shrink-0" style="color: var(--theme-accent);">照片 1（旧照）</div>
          <div class="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <button
              v-for="card in leftCards"
              :key="`l-${card.id}`"
              type="button"
              :disabled="isMatched(card.id)"
              @click="pick('left', card.id)"
              class="relative overflow-hidden rounded-2xl border-2 transition cursor-pointer flex flex-col items-center justify-center p-1.5"
              :class="[
                isMatched(card.id) ? 'opacity-85 border-emerald-400 bg-emerald-500/20' :
                selectedLeft === card.id ? 'border-amber-300 ring-2 ring-amber-200 scale-[1.03] bg-amber-400/20' :
                wrongFlash.left === card.id ? 'border-rose-500 bg-rose-500/25' :
                'border-white/20 bg-black/30 hover:border-amber-300/70'
              ]"
            >
              <img v-if="card.photoOld" :src="withBase(card.photoOld)" :alt="card.label" class="w-full h-full object-cover rounded-xl" />
              <span v-else class="text-4xl md:text-5xl">{{ card.emoji }}</span>
              <span
                class="absolute bottom-1.5 left-1.5 right-1.5 px-1.5 py-0.5 rounded-lg text-[11px] font-black text-center truncate"
                :class="isMatched(card.id) ? 'bg-emerald-500/90 text-slate-950' : 'bg-black/65 text-white'"
              >{{ isMatched(card.id) ? `✓ ${card.nickname}` : card.label }}</span>
            </button>
          </div>
        </div>

        <!-- 右列：照片 2（新照 / 近期照） -->
        <div class="flex flex-col min-h-0 gap-2">
          <div class="text-center font-black text-sm md:text-lg tracking-widest shrink-0" style="color: var(--theme-accent);">照片 2（新照）</div>
          <div class="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <button
              v-for="card in rightCards"
              :key="`r-${card.id}`"
              type="button"
              :disabled="isMatched(card.id)"
              @click="pick('right', card.id)"
              class="relative overflow-hidden rounded-2xl border-2 transition cursor-pointer flex flex-col items-center justify-center p-1.5"
              :class="[
                isMatched(card.id) ? 'opacity-85 border-emerald-400 bg-emerald-500/20' :
                selectedRight === card.id ? 'border-amber-300 ring-2 ring-amber-200 scale-[1.03] bg-amber-400/20' :
                wrongFlash.right === card.id ? 'border-rose-500 bg-rose-500/25' :
                'border-white/20 bg-black/30 hover:border-amber-300/70'
              ]"
            >
              <img v-if="card.photoNow" :src="withBase(card.photoNow)" :alt="card.nickname" class="w-full h-full object-cover rounded-xl" />
              <span v-else class="text-4xl md:text-5xl">{{ card.emoji }}</span>
              <span
                class="absolute bottom-1.5 left-1.5 right-1.5 px-1.5 py-0.5 rounded-lg text-[11px] font-black text-center truncate"
                :class="isMatched(card.id) ? 'bg-emerald-500/90 text-slate-950' : 'bg-black/65 text-white'"
              >{{ isMatched(card.id) ? `✓ ${card.nickname}` : card.nickname }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from "vue";
import { withBase } from "@shared/basePath.js";
import { apiFetch, resolveSessionId } from "@shared/socket.js";
import { applyThemeToRoot, THEME_PRESETS, themeVeil } from "@shared/theme.js";

const FALLBACK_PAIRS = [
  { id: "p1", nickname: "林晓", emoji: "👩🏻‍💻", photoOld: "", photoNow: "" },
  { id: "p2", nickname: "张明", emoji: "🧑🏻‍🚀", photoOld: "", photoNow: "" },
  { id: "p3", nickname: "陈思", emoji: "👩🏻‍🎨", photoOld: "", photoNow: "" },
  { id: "p4", nickname: "王磊", emoji: "🧑🏻‍🍳", photoOld: "", photoNow: "" },
  { id: "p5", nickname: "周航", emoji: "👨🏻‍🎤", photoOld: "", photoNow: "" },
  { id: "p6", nickname: "赵敏", emoji: "👩🏻‍🔬", photoOld: "", photoNow: "" },
];

const theme = ref(THEME_PRESETS.crimson);
const pairs = ref(FALLBACK_PAIRS.map((p, i) => ({ ...p, label: `旧照 #${i + 1}` })));
const leftCards = ref([]);
const rightCards = ref([]);
const selectedLeft = ref("");
const selectedRight = ref("");
const matchedIds = ref([]);
const wrongFlash = reactive({ left: "", right: "" });

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const isMatched = (id) => matchedIds.value.includes(id);

function resetGame() {
  selectedLeft.value = "";
  selectedRight.value = "";
  matchedIds.value = [];
  wrongFlash.left = wrongFlash.right = "";
  leftCards.value = shuffled(pairs.value);
  rightCards.value = shuffled(pairs.value);
}

function revealAll() {
  selectedLeft.value = "";
  selectedRight.value = "";
  matchedIds.value = pairs.value.map((p) => p.id);
}

function pick(side, id) {
  if (isMatched(id)) return;
  if (side === "left") selectedLeft.value = selectedLeft.value === id ? "" : id;
  else selectedRight.value = selectedRight.value === id ? "" : id;

  if (selectedLeft.value && selectedRight.value) {
    const l = selectedLeft.value;
    const r = selectedRight.value;
    if (l === r) {
      matchedIds.value = [...matchedIds.value, l];
      selectedLeft.value = "";
      selectedRight.value = "";
    } else {
      wrongFlash.left = l;
      wrongFlash.right = r;
      selectedLeft.value = "";
      selectedRight.value = "";
      setTimeout(() => {
        if (wrongFlash.left === l) wrongFlash.left = "";
        if (wrongFlash.right === r) wrongFlash.right = "";
      }, 450);
    }
  }
}

onMounted(async () => {
  try {
    const id = await resolveSessionId();
    if (id) {
      const [state, themeRes] = await Promise.all([
        apiFetch(`/api/sessions/${id}`),
        apiFetch(`/api/sessions/${id}/theme`),
      ]);
      if (themeRes?.theme) {
        theme.value = themeRes.theme;
        applyThemeToRoot(themeRes.theme);
      }
      const candidates = (state?.participants || []).filter((p) => p.photo_old_path && p.photo_now_path);
      if (candidates.length >= 4) {
        pairs.value = shuffled(candidates).slice(0, 6).map((p, i) => ({
          id: p.id,
          nickname: p.nickname,
          emoji: p.avatar || "😊",
          photoOld: p.photo_old_path,
          photoNow: p.photo_now_path,
          label: `旧照 #${i + 1}`,
        }));
      }
    }
  } catch { /* 使用内置示例 */ }
  resetGame();
});
</script>
