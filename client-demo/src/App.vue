<template>
  <!-- 独立演示台客户端（/demo/）：与正式 /screen/ 完全隔离，不写入任何活动或抽奖数据 -->
  <div class="relative w-screen h-screen overflow-hidden select-none" :style="{ background: theme.surface_color }">
    <RaceDemo v-if="mode === 'race'" />
    <QuizDemo v-else-if="mode === 'quiz'" />
    <MatchDemo v-else-if="mode === 'match'" />
    <GiftDemo v-else-if="mode === 'gifts'" />

    <template v-else>
      <!-- 背景层 -->
      <img
        v-if="theme.background_asset_url"
        :src="withBase(theme.background_asset_url)"
        alt=""
        class="absolute inset-0 w-full h-full object-cover"
      />
      <div class="absolute inset-0" :style="{ background: themeVeil(theme.surface_color, true) }"></div>

      <!-- 大标题模式 -->
      <div v-if="mode === 'title'" class="relative z-10 h-full flex flex-col items-center justify-center text-center px-8">
        <EventLogo :logo="eventLogo" class="h-28 w-28 mb-6 drop-shadow-2xl" />
        <h1
          :class="`wordart-${theme.wordart_style || 'gold-emboss'}`"
          class="leading-tight anim-shimmer"
          style="font-size: clamp(2.8rem, 8.5vh, 6rem);"
        >{{ theme.title || "乐聚互动 · LeParty" }}</h1>
        <p v-if="theme.subtitle" class="mt-4 text-xl md:text-2xl tracking-widest opacity-85" style="color: var(--theme-muted);">
          {{ theme.subtitle }}
        </p>
      </div>

      <!-- 火焰拼字 / 星轨拼字 / 篝火星空 / 晴空 3D 气球 -->
      <AmbientStage
        v-else
        :mode="mode"
        :people="ambient.people"
        :config="ambient.config"
        :title="theme.title || '乐聚互动 · LeParty'"
        :subtitle="theme.subtitle || ''"
        :wordart="theme.wordart_style || 'gold-emboss'"
        :logo="eventLogo"
        :campfire="campfire"
      />
    </template>

    <DemoMenu :current="mode" @select="setMode" />
  </div>
</template>

<script setup>
import { defineAsyncComponent, onMounted, ref } from "vue";
import EventLogo from "@shared/components/EventLogo.vue";
import AmbientStage from "@screen/components/AmbientStage.vue";
import { withBase } from "@shared/basePath.js";
import { apiFetch, resolveSessionId } from "@shared/socket.js";
import { applyThemeToRoot, THEME_PRESETS, themeVeil } from "@shared/theme.js";
import DemoMenu, { DEMO_KEYS } from "./components/DemoMenu.vue";

const RaceDemo = defineAsyncComponent(() => import("./components/RaceDemo.vue"));
const QuizDemo = defineAsyncComponent(() => import("./components/QuizDemo.vue"));
const MatchDemo = defineAsyncComponent(() => import("./components/MatchDemo.vue"));
const GiftDemo = defineAsyncComponent(() => import("./components/GiftDemo.vue"));

function readMode() {
  const key = new URLSearchParams(location.search).get("demo");
  if (key === "stake") return "race";
  return DEMO_KEYS.includes(key) ? key : "title";
}

const mode = ref(readMode());
const theme = ref(THEME_PRESETS.crimson);
const eventLogo = ref(null);
const ambient = ref({ config: { mode: "title", startYear: 1996, endYear: 2026, fireWords: "聚在一起", finaleWords: "期待 下次重逢" }, people: [] });
const campfire = ref({ status: "idle", percent: 0, taps: 0 });

function setMode(nextKey) {
  mode.value = nextKey;
  const url = new URL(location.href);
  url.searchParams.set("demo", nextKey);
  history.replaceState(null, "", url.toString());
}

onMounted(async () => {
  try {
    const id = await resolveSessionId();
    if (!id) return;
    const [state, themeRes, ambientRes] = await Promise.all([
      apiFetch(`/api/sessions/${id}`),
      apiFetch(`/api/sessions/${id}/theme`),
      apiFetch(`/api/sessions/${id}/ambient`),
    ]);
    if (themeRes?.theme) {
      theme.value = themeRes.theme;
      applyThemeToRoot(themeRes.theme);
    }
    if (state?.session?.event_logo) eventLogo.value = state.session.event_logo;
    if (ambientRes?.config) ambient.value = ambientRes;
  } catch { /* 无后端时使用内置默认主题和演示数据 */ }
});
</script>
