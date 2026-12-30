<template>
  <canvas ref="canvas" class="absolute inset-0 w-full h-full"></canvas>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createBalloons3D } from "../ambient/balloons3d.js";

const props = defineProps({
  people: { type: Array, default: () => [] },
});

const canvas = ref(null);
let scene = null;
let raf = 0;
let start = 0;
let last = 0;

function init() {
  scene?.dispose();
  if (!canvas.value) return;
  scene = createBalloons3D(canvas.value, props.people);
  start = 0;
  last = 0;
}

function frame(ms) {
  raf = requestAnimationFrame(frame);
  if (!scene) return;
  start ||= ms;
  const t = (ms - start) / 1000 + (window.__ambientOffset || 0);
  const dt = Math.min(0.05, (ms - (last || ms)) / 1000);
  last = ms;
  scene.update(t, dt);
}

watch(
  () => props.people.map((p) => p.id || p.nickname).join(),
  init
);

onMounted(() => {
  init();
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  scene?.dispose();
});
</script>
