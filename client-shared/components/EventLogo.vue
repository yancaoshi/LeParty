<template>
  <!-- 活动标志；没有设置时用转动的 App 图标。尺寸由外层 class 决定 -->
  <picture v-if="custom" class="block">
    <source v-if="main.endsWith('.webp')" :srcset="withBase(main)" type="image/webp" />
    <img :src="withBase(logo.fallbackPng || main)" :alt="alt" class="w-full h-full object-contain" />
  </picture>
  <picture v-else class="block">
    <!-- 系统设置了“减少动态效果”时保持静止 -->
    <source :srcset="withBase('/shared/assets/icons/icon-512.png')" media="(prefers-reduced-motion: reduce)" />
    <img :src="withBase(`/shared/assets/icons/icon-spin-${large ? 512 : 320}.webp`)" :alt="alt" class="w-full h-full object-contain" />
  </picture>
</template>

<script setup>
import { computed } from "vue";
import { withBase } from "../basePath.js";

const props = defineProps({
  logo: { type: Object, default: null },
  alt: { type: String, default: "活动标志" },
  /** 大屏用高清动图，手机端默认用小的 */
  large: Boolean,
});
const main = computed(() => props.logo?.lg || props.logo?.md || props.logo?.fallbackPng || "");
const custom = computed(() => main.value && !props.logo.isDefault && !main.value.includes("/assets/icons/"));
</script>
