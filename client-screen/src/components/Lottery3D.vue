<template>
  <!-- 占满父容器给的空间；跑道优先，名单按比例让位，很窄时排到跑道上方 -->
  <div ref="root" class="relative w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden" :class="fit.stacked ? 'flex-col gap-2' : 'gap-3'">
    <ol v-if="mode === 'race' && fit.stacked" class="shrink-0 w-full flex justify-center gap-1.5 font-bold" :style="{ fontSize: `${fit.chip}px` }">
      <li v-for="(r, i) in status.ranking.slice(0, 3)" :key="r.person.participant_id" class="px-[0.6em] py-[0.15em] rounded-full truncate min-w-0" :class="rankClass(r, i)">{{ rankText(r, i) }}</li>
    </ol>
    <canvas ref="canvas" class="block shrink-0" :style="{ width: `${fit.w}px`, height: `${fit.h}px` }"></canvas>
    <!-- 弹珠赛跑：实时排名 -->
    <ol v-if="mode === 'race' && !fit.stacked" class="shrink-0 self-start space-y-1.5 font-bold" :style="{ width: `${fit.list}px`, fontSize: `${fit.font}px` }">
      <li class="font-black truncate" style="color: var(--theme-accent);">{{ status.running ? "实时排名" : `参赛 ${people.length} 人` }}</li>
      <li v-for="(r, i) in status.ranking.slice(0, fit.rows)" :key="r.person.participant_id" class="px-[0.7em] py-[0.2em] rounded-full truncate" :class="rankClass(r, i)">{{ rankText(r, i) }}</li>
    </ol>
    <div v-if="error" class="absolute inset-0 flex items-center justify-center text-xl font-bold text-rose-300">{{ error }}</div>
    <div v-else-if="loading" class="absolute inset-0 flex items-center justify-center text-xl font-bold text-white/80">3D 场景加载中…</div>
    <div v-else-if="!people.length" class="absolute inset-0 flex items-center justify-center text-xl font-bold text-white/80">等待观众押分参与…</div>
    <div v-if="status.preparing" class="absolute bottom-3 px-5 py-2 rounded-full bg-black/70 text-lg font-black text-amber-200">准备开跑…</div>
    <Teleport to="body">
      <button
        v-if="audioLocked"
        type="button"
        @click.stop="enableAudio"
        aria-label="点击开启声音"
        title="点击开启声音"
        class="fixed top-3 right-16 z-50 w-11 h-11 rounded-xl bg-black/60 border border-white/20 text-white flex items-center justify-center backdrop-blur opacity-30 hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
      >
        <VolumeX class="w-5 h-5" />
      </button>
    </Teleport>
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
      class="absolute bottom-2 px-6 py-2 rounded-full bg-amber-400 text-slate-950 text-lg font-black shadow-2xl disabled:opacity-40"
    >开闸（空格）</button>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { VolumeX } from "lucide-vue-next";
import { isAudioUnlocked, playSound, unlockAudio } from "@shared/sound.js";
import { createView } from "../lottery3d/view.js";

const props = defineProps({
  mode: { type: String, required: true }, // race | drum
});
const emit = defineEmits(["ready"]);

const canvas = ref(null);
const root = ref(null);
const fit = reactive({ w: 0, h: 0, list: 0, rows: 10, font: 18, chip: 14, stacked: false });
// 会中奖的名次金色底；已冲线的再加一圈亮边
const rankClass = (r, i) => [i < status.winners ? "bg-amber-400/30 text-amber-200" : "bg-black/50 text-white", r.done ? "ring-2 ring-inset ring-amber-300" : ""];
const MEDALS = ["🥇", "🥈", "🥉"];
/** 前三名用奖牌代替序号；只给会中奖的名次，免得名额不足 3 个时误会 */
function rankText(r, i) {
  const medal = i < Math.min(3, status.winners) ? MEDALS[i] : "";
  const mark = !status.running ? "·" : medal || (r.done ? "🏁" : `${i + 1}.`);
  return `${mark} ${r.person.nickname}`;
}
/** 这一局最长的名字有几个汉字宽（字母数字约半个），按 3～6 个字算，更长的截断 */
function nameWidth() {
  const width = (name) => [...String(name || "")].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0);
  return Math.min(6, Math.max(3, ...people.value.map((p) => width(p.nickname))));
}

/** 按可用空间分配画面和名单 */
function layout() {
  const W = root.value.clientWidth, H = root.value.clientHeight;
  if (!W || !H) return;
  if (props.mode === "drum") {
    fit.w = Math.floor(Math.min(W, (H * 6) / 7));
    fit.h = Math.floor((fit.w * 7) / 6);
    return;
  }
  // 宽高比 3:4 时正好放下赛道；更窄时镜头后退，多露出一段赛道
  const WIDE = 3 / 4, NARROW = 1 / 2;
  const list = Math.round(Math.min(208, Math.max(104, W * 0.2)));
  // 名单放旁边会让跑道明显变窄时，改放上方
  fit.stacked = W - list - 12 < Math.min(W, (H - 40) * WIDE) * 0.8;
  const w = fit.stacked ? W : W - list - 12;
  const h = fit.stacked ? H - 40 : H;
  fit.w = Math.floor(Math.min(w, h * WIDE));
  fit.h = Math.floor(Math.min(h, fit.w / NARROW));
  // 一行 = 序号约 1.8 字 + 名字 + 两侧留白 1.4 字；窗口矮时缩小一些，至少排得下 7 行
  const chars = nameWidth();
  // 跑道已撑满高度、旁边还有空位时，名单放大到正好排满 10 行
  fit.list = Math.max(list, Math.floor(Math.min(W - fit.w - 12, (h / 22) * (chars + 3.4))));
  fit.font = Math.floor(Math.max(13, Math.min(fit.list / (chars + 3.4), h / 17)));
  fit.chip = Math.floor(Math.min(20, Math.max(13, (W - 12) / (3 * (chars + 3.2)))));
  fit.rows = Math.max(3, Math.min(10, Math.floor((fit.h - fit.font * 1.6) / (fit.font * 1.9 + 6))));
}
let resizer = null;
const loading = ref(true);
const error = ref("");
const audioLocked = ref(false);

async function enableAudio() {
  await unlockAudio();
  audioLocked.value = !isAudioUnlocked();
}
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

function setup(list, winners, maxBalls = 0) {
  people.value = list;
  layout();
  key = "";
  view?.setup(props.mode, list, { winners, maxBalls });
}
function update(list, winners, maxBalls = 0) {
  people.value = list;
  layout();
  key = "";
  for (const c of view?.update(list, { winners, maxBalls }) || []) {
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
  audioLocked.value = !isAudioUnlocked();
  window.addEventListener("pointerdown", enableAudio, { once: true });
  window.addEventListener("keydown", enableAudio, { once: true });
  layout();
  resizer = new ResizeObserver(layout);
  resizer.observe(root.value);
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
  window.removeEventListener("pointerdown", enableAudio);
  window.removeEventListener("keydown", enableAudio);
  resizer?.disconnect();
  view?.dispose();
});

defineExpose({ setup, update, start, openGate });
</script>
