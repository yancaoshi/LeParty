<template>
  <div class="absolute inset-0">
    <canvas ref="canvas" class="absolute inset-0 w-full h-full"></canvas>
    <transition name="fade">
      <p
        v-if="caption"
        :key="caption"
        class="absolute bottom-[9vh] inset-x-0 text-center font-black tracking-[0.3em] pointer-events-none"
        style="font-size: 4.2vh; color: #fde8b0; text-shadow: 0 2px 16px #000;"
      >{{ caption }}</p>
    </transition>
    <!-- 添柴热度 -->
    <div v-if="campfire.status === 'gathering'" class="absolute bottom-[9vh] left-1/2 -translate-x-1/2 w-[56vw] text-center pointer-events-none">
      <div class="font-black tracking-widest mb-3" style="font-size: 3.4vh; color: #fde8b0; text-shadow: 0 2px 12px #000;">大家拿起手机，一起给篝火添柴！</div>
      <div class="h-[2.6vh] rounded-full bg-black/60 border border-amber-300/40 overflow-hidden">
        <div class="h-full rounded-full bg-gradient-to-r from-red-600 via-orange-500 to-yellow-300 transition-[width] duration-200" :style="{ width: campfire.percent + '%' }"></div>
      </div>
      <div class="mt-1.5 text-amber-200 font-bold" style="font-size: 2.4vh;">火势 {{ campfire.percent }}% · 已添 {{ campfire.taps }} 把柴</div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createBonfire } from "../ambient/bonfire.js";

const props = defineProps({
  config: { type: Object, required: true },
  campfire: { type: Object, required: true },
});

const lit = computed(() => props.campfire.status === "launched");

const canvas = ref(null);
const phase = ref("");
// 篝火和星空不配说明文字，字拼好后只落款年份
const caption = computed(() => (lit.value && phase.value === "end" ? `${props.config.startYear} — ${props.config.endYear}` : ""));

let scene = null;
let raf = 0;
let start = 0;
let last = 0;
let now = 0;

function frame(ms) {
  raf = requestAnimationFrame(frame);
  start ||= ms;
  // __ambientOffset 仅用于预览点燃后的某个时刻
  now = (ms - start) / 1000 + (window.__ambientOffset || 0);
  const dt = Math.min(0.05, (ms - (last || ms)) / 1000);
  last = ms;
  const heat = props.campfire.status === "gathering" ? props.campfire.percent / 100 : 0;
  phase.value = scene.update(now, dt, heat);
}

const ignite = () => scene?.ignite(now - (window.__ambientOffset || 0), props.config.finaleWords);
watch(lit, (on) => (on ? ignite() : scene?.reset()));
watch(() => props.config.finaleWords, () => lit.value && ignite());

onMounted(() => {
  scene = createBonfire(canvas.value);
  if (lit.value) scene.ignite(0, props.config.finaleWords);
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  scene?.dispose();
});
</script>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 1.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
