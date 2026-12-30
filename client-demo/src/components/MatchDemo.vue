<template>
  <!-- 直接复用观众端真实的 ClassicMatchGame 组件：随机抽取新旧照片，不显示姓名，支持切换预设对数 -->
  <div class="relative w-screen h-screen overflow-y-auto select-none flex flex-col" :style="{ background: theme.surface_color }">
    <img v-if="theme.background_asset_url" :src="withBase(theme.background_asset_url)" alt="" class="fixed inset-0 w-full h-full object-cover" />
    <div class="fixed inset-0" :style="{ background: themeVeil(theme.surface_color, true) }"></div>

    <!-- 顶部档位与重开控制条（MATCH_PRESETS: 12 / 18 / 24 / 32 对） -->
    <div class="relative z-20 shrink-0 flex flex-wrap items-center justify-center gap-2 px-4 pt-3 pb-2">
      <div
        class="px-3.5 py-1.5 rounded-full border font-black text-xs md:text-sm whitespace-nowrap"
        style="background: var(--theme-card); border-color: var(--theme-accent); color: var(--theme-accent);"
      >新旧照片连连看（复用正式组件）</div>

      <button
        v-for="p in MATCH_PRESETS"
        :key="p.pairs"
        type="button"
        @click="selectPreset(p.pairs)"
        class="px-3 py-1.5 rounded-full text-xs md:text-sm font-black border transition cursor-pointer"
        :style="pairCount === p.pairs
          ? { background: 'var(--theme-accent)', borderColor: 'var(--theme-accent)', color: '#1c0b0e' }
          : { background: 'var(--theme-card)', borderColor: 'var(--theme-card-border)', color: 'var(--theme-text)' }"
      >{{ p.pairs }} 对 / {{ p.seconds }}s</button>

      <button
        type="button"
        @click="restart"
        class="px-3.5 py-1.5 rounded-full text-xs md:text-sm font-bold bg-white/15 border border-white/20 text-white cursor-pointer hover:bg-white/25"
      >重新洗牌</button>
    </div>

    <!-- 正式 ClassicMatchGame 棋盘（居中展示，支持多档位纵向滚动） -->
    <div class="relative z-10 flex-1 w-full max-w-3xl mx-auto px-4 pb-16 pt-2">
      <ClassicMatchGame
        :stage="demoStage"
        :pairs="deckPairs"
        :sync-state="syncState"
        @complete="onComplete"
      />
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from "vue";
import ClassicMatchGame from "@audience/components/ClassicMatchGame.vue";
import { MATCH_POINTS_PER_PAIR, MATCH_PRESETS, MATCH_SCORE_CAP, matchPreset } from "@shared/matchGame.js";
import { withBase } from "@shared/basePath.js";
import { apiFetch, resolveSessionId } from "@shared/socket.js";
import { applyThemeToRoot, THEME_PRESETS, themeVeil } from "@shared/theme.js";

const FALLBACK_EMOJIS = ["🐶", "🐱", "🐼", "🦊", "🐸", "🦁", "🐵", "🐯", "🐨", "🐻", "🐰", "🐷", "🐙", "🦉", "🐢", "🐬", "🦋", "🐝", "🍓", "🍉", "🍒", "🍑", "🍍", "🥑", "⚽", "🏀", "🎸", "🎨", "🚀", "🎈", "🎁", "🌟"];

const theme = ref(THEME_PRESETS.crimson);
const pairCount = ref(MATCH_PRESETS[0].pairs); // 默认 12 对 / 60s
const pool = ref([]);
const deckPairs = ref([]);
const syncState = ref("idle");
const demoStage = ref(makeStage(MATCH_PRESETS[0].pairs));

function makeStage(count) {
  const preset = matchPreset(count);
  const nowIso = new Date().toISOString();
  return {
    id: `demo-match-${Date.now()}`,
    status: "open",
    group_count: preset.pairs,
    time_limit_sec: preset.seconds,
    points: MATCH_POINTS_PER_PAIR,
    score_cap: MATCH_SCORE_CAP,
    opened_at: nowIso,
    server_now: nowIso,
  };
}

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildPairs(count) {
  const chosen = [];
  const source = pool.value.length ? shuffled(pool.value) : [];
  for (let i = 0; i < count; i++) {
    const p = source[i % (source.length || 1)];
    if (p?.photo_old_path && p?.photo_now_path) {
      chosen.push({
        pairKey: `demo-pair-${i}`,
        cardA: { photo: p.photo_old_path, emoji: p.avatar || "😊", kind: "old", badge: "照片1" },
        cardB: { photo: p.photo_now_path, emoji: p.avatar || "😊", kind: "now", badge: "照片2" },
      });
    } else {
      const em = FALLBACK_EMOJIS[i % FALLBACK_EMOJIS.length];
      chosen.push({
        pairKey: `demo-pair-${i}`,
        cardA: { photo: "", emoji: em, kind: "old", badge: "照片1" },
        cardB: { photo: "", emoji: em, kind: "now", badge: "照片2" },
      });
    }
  }
  return chosen;
}

function restart() {
  syncState.value = "idle";
  deckPairs.value = buildPairs(pairCount.value);
  demoStage.value = makeStage(pairCount.value);
}

function selectPreset(count) {
  pairCount.value = count;
  restart();
}

function onComplete() {
  syncState.value = "synced";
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
      if (candidates.length) pool.value = candidates;
    }
  } catch { /* 无后端时使用内置 emoji 对 */ }
  restart();
});
</script>
