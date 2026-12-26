<template>
  <div
    class="rounded-full overflow-hidden flex items-center justify-center shrink-0 select-none border border-white/25 bg-white/10"
    :class="sizeClass"
  >
    <img v-if="photo" :src="withBase(photo)" :alt="name" class="w-full h-full object-cover" />
    <span v-else :class="emojiClass">{{ avatar || "😊" }}</span>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { withBase } from "../basePath.js";

const props = defineProps({
  photo: { type: String, default: "" },
  avatar: { type: String, default: "😊" },
  name: { type: String, default: "" },
  size: { type: String, default: "md" }, // xs | sm | md | lg | xl | 2xl
});

const sizeClass = computed(() => ({
  xs: "w-7 h-7",
  sm: "w-9 h-9",
  md: "w-11 h-11",
  lg: "w-14 h-14",
  xl: "w-20 h-20",
  "2xl": "w-32 h-32",
}[props.size] || "w-11 h-11"));

const emojiClass = computed(() => ({
  xs: "text-sm",
  sm: "text-lg",
  md: "text-2xl",
  lg: "text-3xl",
  xl: "text-5xl",
  "2xl": "text-7xl",
}[props.size] || "text-2xl"));
</script>
