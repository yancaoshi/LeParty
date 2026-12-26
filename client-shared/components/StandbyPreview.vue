<template>
  <div
    class="relative w-full h-full overflow-hidden flex flex-col items-center justify-center text-center select-none"
    :style="{ background: theme.surface_color || '#22070D' }"
  >
    <img
      v-if="theme.background_asset_url"
      :src="withBase(theme.background_asset_url)"
      alt="主题背景"
      class="absolute inset-0 w-full object-cover transition-opacity duration-700"
      :class="[backgroundFitClass(theme.background_asset_url), { 'anim-kenburns': hasEffect('parallax_zoom') }]"
    />
    <div
      class="absolute inset-0"
      style="background: radial-gradient(circle at center, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.58) 100%);"
    ></div>
    <ParticleCanvas
      v-if="hasEffect('particles')"
      :color="theme.particle_color || 'rgba(245,196,81,0.7)'"
      :count="compact ? 18 : 38"
    />
    <div class="relative z-10 px-6 flex flex-col items-center justify-center w-full">
      <img
        v-if="eventLogo"
        :src="withBase(eventLogo.md || eventLogo.lg || '/shared/assets/icons/icon-512.png')"
        alt="活动标志"
        class="object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.55)] transition-all duration-200"
        :style="{
          width: compact ? `calc(4.2rem * ${mediaScale})` : `calc(13rem * ${mediaScale})`,
          height: compact ? `calc(4.2rem * ${mediaScale})` : `calc(13rem * ${mediaScale})`,
          marginBottom: compact ? '0.6rem' : '1.5rem',
        }"
      />
      <h1
        :class="[
          `wordart-${theme.idle_title_style || 'gold-emboss'}`,
          hasEffect('shimmer') ? 'anim-shimmer' : '',
          compact ? 'leading-snug max-w-[90%]' : 'leading-tight max-w-[88%]'
        ]"
        :style="{
          fontSize: compact ? `calc(1.65rem * ${fontScale})` : `calc(4.8rem * ${fontScale})`,
        }"
      >
        {{ theme.idle_title_text || "欢迎来到聚会现场" }}
      </h1>
      <p
        v-if="theme.idle_subtitle_text"
        :class="compact ? 'mt-1.5' : 'mt-6'"
        class="font-medium tracking-widest opacity-90"
        :style="{
          color: theme.muted_color || '#E9C7B5',
          fontSize: compact ? `calc(0.8rem * ${fontScale})` : `calc(1.9rem * ${fontScale})`,
        }"
      >
        {{ theme.idle_subtitle_text }}
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import ParticleCanvas from "./ParticleCanvas.vue";
import { withBase } from "../basePath.js";

const props = defineProps({
  theme: { type: Object, required: true },
  eventLogo: { type: Object, default: null },
  compact: { type: Boolean, default: false },
});

const fontScale = computed(() => Math.max(0.8, Math.min(1.6, Number(props.theme?.font_scale) || 1.15)));
const mediaScale = computed(() => Math.max(0.75, Math.min(1.5, Number(props.theme?.media_scale) || 1.15)));

function hasEffect(key) {
  const list = props.theme?.effects;
  if (!Array.isArray(list)) return true;
  return list.includes(key);
}
</script>
