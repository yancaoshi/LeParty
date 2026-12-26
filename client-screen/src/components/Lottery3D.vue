<template>
  <div class="relative flex flex-col items-center">
    <div class="flex items-start gap-3">
      <canvas ref="canvas" class="block" :class="mode === 'race' ? 'h-[min(73vh,46vw)] aspect-[3/4]' : 'h-[min(73vh,52vw)] aspect-[6/7]'"></canvas>
      <!-- 弹珠赛跑：实时排名 -->
      <ol v-if="mode === 'race'" class="w-52 space-y-1.5 text-lg font-bold">
        <li class="text-xl font-black" style="color: var(--theme-accent);">{{ status.running ? "实时排名" : `参赛 ${people.length} 人` }}</li>
        <li
          v-for="(r, i) in status.ranking.slice(0, 10)"
          :key="r.person.participant_id"
          class="px-3 py-1 rounded-full truncate"
          :class="i < status.winners ? 'bg-amber-400/30 text-amber-200' : 'bg-black/50 text-white'"
        >{{ status.running ? `${i + 1}.` : "·" }} {{ r.person.nickname }}{{ r.done ? " 🏁" : "" }}</li>
      </ol>
    </div>
    <div v-if="error" class="absolute inset-0 flex items-center justify-center text-xl font-bold text-rose-300">{{ error }}</div>
    <div v-else-if="loading" class="absolute inset-0 flex items-center justify-center text-xl font-bold text-white/80">3D 场景加载中…</div>
    <div v-else-if="!people.length" class="absolute inset-0 flex items-center justify-center text-xl font-bold text-white/80">等待观众押分参与…</div>
    <div v-if="status.preparing" class="absolute bottom-3 px-5 py-2 rounded-full bg-black/70 text-lg font-black text-amber-200">准备开跑…</div>
    <!-- 有人押分 / 撤回：顶部弹出提示 -->
    <transition-group name="fade" tag="div" class="absolute top-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none">
      <div
        v-for="j in joins"
        :key="j.key"
        class="px-4 py-1 rounded-full text-lg font-black whitespace-nowrap shadow-xl"
        :class="j.delta > 0 ? 'bg-amber-400 text-slate-950' : 'bg-black/70 text-white/80'"
      >{{ j.nickname }} {{ j.delta > 0 ? `+${j.delta}` : j.delta }} {{ mode === "race" ? "颗弹珠" : "个球" }}</div>
    </transition-group>
    <button
      v-if="mode === 'drum' && status.running && !status.done && status.ranking.length < status.winners"
      type="button"
      :disabled="!status.canOpen"
      @click.stop="openGate"
      class="absolute -bottom-2 px-6 py-2 rounded-full bg-amber-400 text-slate-950 text-lg font-black shadow-2xl disabled:opacity-40"
    >开闸（空格）</button>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { playSound } from "@shared/sound.js";
import { createView } from "../lottery3d/view.js";

const props = defineProps({
  mode: { type: String, required: true }, // race | drum
});
const emit = defineEmits(["ready"]);

const canvas = ref(null);
const loading = ref(true);
const error = ref("");
const people = ref([]);
const status = reactive({ preparing: false, running: false, done: false, winners: 0, ranking: [], canOpen: false, balls: 0 });
const joins = ref([]);
let joinKey = 0;
let view = null;
let key = "";
let gone = false;

function onUpdate(s) {
  // 只在变化时更新，避免每帧重渲染
  const next = `${s.preparing}${s.running}${s.balls}${s.done}${s.canOpen}${s.winners}${s.ranking.slice(0, 10).map((r) => r.person.participant_id + r.done).join()}`;
  if (next === key) return;
  key = next;
  Object.assign(status, { preparing: s.preparing, running: s.running, balls: s.balls, done: s.done, winners: s.winners, ranking: s.ranking.slice(0, 10), canOpen: s.canOpen });
}

function setup(list, winners) {
  people.value = list;
  key = "";
  view?.setup(props.mode, list, { winners });
}
function update(list, winners) {
  people.value = list;
  key = "";
  for (const c of view?.update(list, { winners }) || []) {
    const item = { ...c, key: ++joinKey };
    joins.value = [...joins.value.slice(-4), item];
    if (c.delta > 0) playSound("ding");
    setTimeout(() => { joins.value = joins.value.filter((j) => j.key !== item.key); }, 3500);
  }
}
const start = (winnerIds, finished) => view?.start(winnerIds, finished);
const openGate = () => view?.openGate();

function onKey(e) {
  if (e.code !== "Space" || props.mode !== "drum") return;
  e.preventDefault();
  openGate();
}

onMounted(async () => {
  addEventListener("keydown", onKey);
  try {
    const created = await createView(canvas.value, { onUpdate, onSound: playSound });
    if (gone) return created.dispose();
    view = created;
    loading.value = false;
    emit("ready");
  } catch (e) {
    console.error(e);
    loading.value = false;
    error.value = "3D 场景无法启动，请检查浏览器的硬件加速设置";
  }
});

onBeforeUnmount(() => {
  gone = true;
  removeEventListener("keydown", onKey);
  view?.dispose();
});

defineExpose({ setup, update, start, openGate });
</script>
