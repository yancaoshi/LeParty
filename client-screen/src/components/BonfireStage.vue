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
    <div v-if="activeStatus === 'gathering'" class="absolute bottom-[9vh] left-1/2 -translate-x-1/2 w-[56vw] text-center pointer-events-none">
      <div class="font-black tracking-widest mb-3" style="font-size: 3.4vh; color: #fde8b0; text-shadow: 0 2px 12px #000;">大家拿起手机，一起给篝火添柴！</div>
      <div class="h-[2.6vh] rounded-full bg-black/60 border border-amber-300/40 overflow-hidden">
        <div class="h-full rounded-full bg-gradient-to-r from-red-600 via-orange-500 to-yellow-300 transition-[width] duration-200" :style="{ width: activePercent + '%' }"></div>
      </div>
      <div class="mt-1.5 text-amber-200 font-bold" style="font-size: 2.4vh;">火势 {{ activePercent }}% · 已添 {{ activeTaps }} 把柴</div>
    </div>

    <!-- 仅在 ?demo=bonfire 调试模式下显示的参数面板 -->
    <div
      v-if="isDemo"
      class="fixed left-16 bottom-3 z-30 w-72 rounded-2xl border border-amber-300/35 bg-slate-950/80 backdrop-blur-md text-xs text-slate-100 shadow-2xl overflow-hidden"
    >
      <div class="flex items-center justify-between px-3 py-2 border-b border-white/10">
        <span class="font-black text-amber-300">篝火调试面板</span>
        <button type="button" class="text-slate-300 hover:text-white cursor-pointer" @click="panelOpen = !panelOpen">
          {{ panelOpen ? "收起" : "展开" }}
        </button>
      </div>
      <div v-if="panelOpen" class="p-3 space-y-2.5">
        <div class="grid grid-cols-3 gap-1.5">
          <button
            v-for="[st, label] in [['idle', '平时'], ['gathering', '添柴'], ['launched', '点火']]"
            :key="st"
            type="button"
            class="py-1.5 rounded-lg font-bold cursor-pointer transition"
            :class="demoState.status === st ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'"
            @click="setDemoStatus(st)"
          >{{ label }}</button>
        </div>

        <label class="block space-y-1">
          <div class="flex justify-between text-slate-300">
            <span>火势 / 添柴进度</span>
            <span class="font-mono text-amber-200">{{ demoState.percent }}%</span>
          </div>
          <input v-model.number="demoState.percent" type="range" min="0" max="100" step="1" class="w-full accent-amber-400" />
        </label>

        <div v-if="demoState.status === 'launched'" class="space-y-1">
          <div class="flex justify-between text-slate-300">
            <span>升空预览时刻</span>
            <span class="font-mono text-amber-200">{{ previewOffset.toFixed(1) }}s</span>
          </div>
          <input :value="previewOffset" @input="jumpOffset(Number($event.target.value))" type="range" min="0" max="26" step="0.5" class="w-full accent-amber-400" />
        </div>

        <label class="block space-y-1">
          <span class="text-slate-300">结尾拼字文字</span>
          <input
            v-model="demoState.words"
            type="text"
            class="w-full px-2 py-1 rounded-lg bg-slate-900 border border-white/15 text-white"
            placeholder="例如：重逢 2027"
            @change="demoState.status === 'launched' && ignite()"
          />
        </label>

        <div class="flex gap-1.5">
          <button type="button" class="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-bold cursor-pointer" @click="addDemoWood">+ 添柴 (+10%)</button>
          <button type="button" class="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-bold cursor-pointer" @click="resetDemo">重置</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { createBonfire } from "../ambient/bonfire.js";

const props = defineProps({
  config: { type: Object, required: true },
  campfire: { type: Object, required: true },
});

const isDemo = new URLSearchParams(location.search).get("demo") === "bonfire";
const panelOpen = ref(true);
const previewOffset = ref(0);
const demoState = reactive({
  status: "idle", // idle | gathering | launched
  percent: 0,
  taps: 0,
  words: props.config.finaleWords || "明年再聚",
});

const activeStatus = computed(() => (isDemo ? demoState.status : props.campfire.status));
const activePercent = computed(() => (isDemo ? demoState.percent : props.campfire.percent));
const activeTaps = computed(() => (isDemo ? demoState.taps : props.campfire.taps));
const lit = computed(() => activeStatus.value === "launched");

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
  const heat = activeStatus.value === "gathering" ? activePercent.value / 100 : 0;
  phase.value = scene.update(now, dt, heat);
}

const ignite = () => scene?.ignite(now - (window.__ambientOffset || 0), isDemo ? demoState.words : props.config.finaleWords);
function setDemoStatus(st) {
  demoState.status = st;
  if (st !== "launched") {
    previewOffset.value = 0;
    window.__ambientOffset = 0;
  }
}
function jumpOffset(sec) {
  previewOffset.value = sec;
  window.__ambientOffset = sec;
}
function addDemoWood() {
  demoState.status = "gathering";
  demoState.taps += 1;
  demoState.percent = Math.min(100, demoState.percent + 10);
}
function resetDemo() {
  demoState.status = "idle";
  demoState.percent = 0;
  demoState.taps = 0;
  previewOffset.value = 0;
  window.__ambientOffset = 0;
  scene?.reset();
}

watch(lit, (on) => (on ? ignite() : scene?.reset()));
watch(() => props.config.finaleWords, (w) => {
  if (isDemo && w) demoState.words = w;
  if (lit.value) ignite();
});

onMounted(() => {
  scene = createBonfire(canvas.value);
  if (lit.value) ignite();
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  if (isDemo) window.__ambientOffset = 0;
  scene?.dispose();
});
</script>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 1.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
