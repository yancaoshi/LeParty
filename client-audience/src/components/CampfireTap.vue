<template>
  <div class="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 px-6 text-center select-none" style="background: radial-gradient(circle at 50% 62%, #5a2408, #0b0709 70%)">
    <template v-if="status === 'gathering'">
      <div class="text-2xl font-black text-amber-100">给篝火添柴！</div>
      <button
        @pointerdown.prevent="tap"
        class="w-56 h-56 rounded-full text-8xl bg-gradient-to-b from-amber-400 to-red-600 shadow-[0_0_80px_rgba(255,140,40,0.7)] active:scale-95 transition-transform"
        style="touch-action: none"
        aria-label="添柴"
      >🔥</button>
      <div class="text-amber-200 font-bold">我添了 <span class="text-3xl font-black">{{ mine }}</span> 把</div>
      <div class="text-sm text-amber-100/60">越快越旺，看大屏！</div>
    </template>
    <template v-else>
      <div class="text-6xl">✨</div>
      <div class="text-2xl font-black text-amber-100">火星升空了，抬头看大屏</div>
      <button @click="$emit('close')" class="mt-4 px-5 py-2 rounded-full border border-amber-300/40 text-amber-200 text-sm">关闭</button>
    </template>
  </div>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from "vue";

const props = defineProps({ status: { type: String, required: true } });
const emit = defineEmits(["tap", "close"]);

const mine = ref(0);
let pending = 0;

function tap() {
  mine.value++;
  pending++;
  navigator.vibrate?.(15);
}
// 攒一小段时间再发，几十人狂点也不会压垮服务器
const timer = setInterval(() => {
  if (!pending) return;
  emit("tap", pending);
  pending = 0;
}, 350);

let closing = 0;
watch(() => props.status, (status) => {
  clearTimeout(closing);
  if (status === "gathering") mine.value = 0;
  else closing = setTimeout(() => emit("close"), 8000);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  clearTimeout(closing);
});
</script>
