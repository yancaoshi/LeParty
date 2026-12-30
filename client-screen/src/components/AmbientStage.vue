<template>
  <div class="absolute inset-0 z-[5] overflow-hidden">
    <BonfireStage v-if="mode === 'bonfire'" :config="config" :campfire="campfire" />
    <BalloonsStage v-else-if="mode === 'balloons'" :people="people" />
    <canvas v-show="mode !== 'bonfire' && mode !== 'balloons'" ref="canvas" class="absolute inset-0 w-full h-full"></canvas>
    <!-- 标题移到顶部 -->
    <div class="absolute top-0 inset-x-0 flex items-center justify-center gap-5 pt-5 px-40 pointer-events-none">
      <EventLogo :logo="logo" class="h-[11vh] w-[11vh] shrink-0 drop-shadow-lg" />
      <div class="min-w-0">
        <h1 :class="`wordart-${wordart}`" class="leading-tight whitespace-nowrap px-4 -mx-4" style="font-size: calc(clamp(2rem, 6vh, 4.5rem));">{{ title }}</h1>
        <p v-if="subtitle" class="text-base md:text-xl tracking-widest opacity-85 truncate" style="color: var(--theme-muted);">{{ subtitle }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createParticles } from "../ambient/particles.js";
import EventLogo from "@shared/components/EventLogo.vue";

// three.js 体积大，进入篝火或 3D 气球画面时才加载
const BonfireStage = defineAsyncComponent(() => import("./BonfireStage.vue"));
const BalloonsStage = defineAsyncComponent(() => import("./BalloonsStage.vue"));

const props = defineProps({
  mode: { type: String, required: true },
  people: { type: Array, default: () => [] },
  config: { type: Object, required: true },
  title: { type: String, default: "" },
  subtitle: { type: String, default: "" },
  wordart: { type: String, default: "gold-emboss" },
  logo: { type: Object, default: null },
  campfire: { type: Object, default: () => ({ status: "idle", percent: 0, taps: 0 }) },
});

const canvas = ref(null);
let scene = null;
let raf = 0;
let start = 0;
let last = 0;

function build() {
  start = 0;
  if (props.mode === "bonfire" || props.mode === "balloons") scene = null;
  else scene = createParticles(props.mode, props.people, props.config);
}
// 名单只在人员或照片变化时重建，避免每次广播都打断动画
watch(
  () => [props.mode, JSON.stringify(props.config), props.people.map((p) => p.id + p.photo_now + p.photo_old).join()],
  build
);

function frame(now) {
  raf = requestAnimationFrame(frame);
  const c = canvas.value;
  if (!c || !scene) return;
  const ratio = Math.min(1.5, devicePixelRatio || 1);
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
    c.width = Math.round(w * ratio);
    c.height = Math.round(h * ratio);
  }
  const ctx = c.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  start ||= now;
  const dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  // __ambientOffset 仅用于预览某个段落
  scene.update(ctx, w, h, (now - start) / 1000 + (window.__ambientOffset || 0), dt);
}

onMounted(() => {
  build();
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => cancelAnimationFrame(raf));
</script>
