<template>
  <!-- 左下角浅色快捷切换按钮（样式镜像大屏右上角 ScreenMenu） -->
  <div ref="root" class="fixed bottom-3 left-3 z-50 flex flex-col-reverse items-start gap-2">
    <button
      type="button"
      @click="open = !open"
      :aria-expanded="open"
      aria-label="演示切换"
      title="演示切换"
      class="w-11 h-11 rounded-xl bg-black/60 border border-white/20 text-white flex items-center justify-center backdrop-blur transition-opacity hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
      :class="open ? 'opacity-100' : 'opacity-30'"
    >
      <component :is="open ? X : PlayCircle" class="w-5 h-5" />
    </button>

    <div v-if="open" class="w-64 p-3 rounded-2xl bg-black/85 border border-white/20 text-white text-sm font-bold space-y-2.5 backdrop-blur shadow-2xl">
      <div class="flex items-center justify-between text-xs text-white/70">
        <span>演示列表（?demo=）</span>
        <span class="font-mono">{{ idx + 1 }} / {{ DEMOS.length }}</span>
      </div>

      <div class="space-y-1">
        <button
          v-for="(item, i) in DEMOS"
          :key="item.key"
          type="button"
          :aria-pressed="item.key === current"
          @click="emit('select', item.key)"
          class="w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left transition cursor-pointer"
          :class="item.key === current ? 'bg-amber-300 border-amber-300 text-black' : 'bg-white/10 border-white/10 hover:bg-white/20 text-white'"
        >
          <span>{{ i + 1 }}. {{ item.label }}</span>
          <span class="font-mono text-[11px] opacity-70">{{ item.key }}</span>
        </button>
      </div>

      <div class="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/15">
        <button
          type="button"
          @click="step(-1)"
          class="min-h-9 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center gap-1 cursor-pointer"
        >
          <ChevronLeft class="w-4 h-4" />上一项
        </button>
        <button
          type="button"
          @click="step(1)"
          class="min-h-9 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center gap-1 cursor-pointer"
        >
          下一项<ChevronRight class="w-4 h-4" />
        </button>
      </div>
    </div>
  </div>
</template>

<script>
export const DEMOS = [
  { key: "title", label: "大标题" },
  { key: "fire", label: "火焰拼字" },
  { key: "finale", label: "星轨拼字" },
  { key: "bonfire", label: "篝火星空" },
  { key: "balloons", label: "晴空 3D 气球" },
  { key: "race", label: "弹珠赛跑（含加球）" },
  { key: "quiz", label: "题型大屏演示" },
  { key: "match", label: "新旧照片连连看" },
  { key: "gifts", label: "积分礼物特效" },
];
export const DEMO_KEYS = DEMOS.map((d) => d.key);
</script>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ChevronLeft, ChevronRight, PlayCircle, X } from "lucide-vue-next";

const props = defineProps({
  current: { type: String, required: true },
});
const emit = defineEmits(["select"]);

const open = ref(false);
const root = ref(null);
const idx = computed(() => Math.max(0, DEMOS.findIndex((d) => d.key === props.current)));

function step(delta) {
  const next = (idx.value + delta + DEMOS.length) % DEMOS.length;
  emit("select", DEMOS[next].key);
}

function onDocClick(e) {
  if (open.value && root.value && !root.value.contains(e.target)) open.value = false;
}
onMounted(() => document.addEventListener("pointerdown", onDocClick));
onBeforeUnmount(() => document.removeEventListener("pointerdown", onDocClick));
</script>
