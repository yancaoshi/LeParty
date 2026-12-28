<template>
  <div v-if="stage.photo_url || stage.audio_url" class="space-y-2.5">
    <button v-if="stage.photo_url" type="button" @click="zoom = true" aria-label="放大题目图片" class="block w-full active:scale-[0.98] transition-transform">
      <img :src="withBase(stage.photo_url)" alt="题目图片" class="max-w-full max-h-52 mx-auto rounded-2xl object-contain border-2 border-amber-400/60 shadow-lg" />
      <span class="block mt-1 text-xs text-slate-400">点图片可放大</span>
    </button>
    <div v-if="stage.audio_url" class="px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/40 text-sm font-bold text-amber-200 text-center">🎧 请听现场播放</div>
    <Teleport to="body">
      <div v-if="zoom" @click="zoom = false" class="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center gap-4 p-3">
        <img :src="withBase(stage.photo_url)" alt="题目图片" class="max-w-full max-h-[82dvh] object-contain" />
        <button type="button" class="min-h-11 px-6 rounded-xl bg-white/15 text-white text-sm font-bold">关闭</button>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, watch } from "vue";
import { withBase } from "@shared/basePath.js";

const props = defineProps({ stage: { type: Object, required: true } });
const zoom = ref(false);
watch(() => props.stage.id, () => (zoom.value = false));
</script>
