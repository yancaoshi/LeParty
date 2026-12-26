<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between bg-slate-800/80 border border-slate-700 rounded-2xl px-4 py-2.5">
      <div>
        <div class="text-[11px] text-slate-400">每对 {{ stage.points }} 分 · 最高 {{ stage.score_cap }} 分</div>
        <div class="text-lg font-black text-emerald-400">{{ matchedCount }} / {{ level.pairs }} 对</div>
      </div>
      <div class="text-right">
        <div class="text-[11px] text-slate-400">剩余时间</div>
        <div class="text-lg font-mono font-black" :class="remainSec <= 10 ? 'text-rose-400' : 'text-amber-300'">{{ remainSec }}s</div>
      </div>
    </div>

    <div v-if="finished" class="bg-slate-800/80 border border-slate-700 rounded-2xl p-5 text-center space-y-3">
      <div class="text-5xl">{{ syncState === "synced" ? "✅" : syncState === "conflict" ? "⚠️" : "📡" }}</div>
      <div class="text-base font-extrabold text-white">
        <span v-if="syncState === 'synced'">成绩已同步</span>
        <span v-else-if="syncState === 'syncing'">正在同步成绩...</span>
        <span v-else-if="syncState === 'conflict'">检测到记录冲突（已保留原始记录）</span>
        <span v-else>同步失败，成绩已暂存手机本地</span>
      </div>
      <div class="text-3xl font-black text-amber-300">{{ finalScore }} 分</div>
      <div class="text-xs text-slate-400">
        配对 {{ matchedCount }} / {{ level.pairs }} 对 · 用时 {{ Math.round(finalElapsed / 1000) }} 秒
      </div>
      <button
        v-if="syncState === 'failed'"
        @click="$emit('retry-sync')"
        class="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm"
      >
        点击重试同步
      </button>
    </div>

    <!-- 开始前不显示牌面，避免提前看牌 -->
    <div v-else-if="!playable" class="bg-slate-800/80 border border-slate-700 rounded-2xl p-8 text-center space-y-2">
      <div class="text-4xl">🧩</div>
      <div class="text-sm font-bold text-white">{{ stage.status === "ready" || stage.status === "idle" ? "等待主持人开始" : "本局已结束" }}</div>
      <div class="text-xs text-slate-400">限时 {{ stage.time_limit_sec }} 秒，点选两张相同的牌即可消除</div>
    </div>

    <div v-else class="grid gap-1.5" :style="{ gridTemplateColumns: `repeat(${MATCH_COLUMNS}, minmax(0, 1fr))` }">
      <button
        v-for="card in cards"
        :key="card.uid"
        type="button"
        @click="pick(card)"
        :disabled="matched.has(card.pairKey)"
        class="relative aspect-square rounded-md overflow-hidden border-2 flex items-center justify-center select-none transition"
        :class="[
          matched.has(card.pairKey)
            ? 'opacity-0 border-transparent'
            : wrong.includes(card.uid)
              ? 'border-rose-400 bg-rose-600/50'
              : selected?.uid === card.uid
                ? 'border-amber-300 bg-amber-500/40 scale-105'
                : 'border-slate-600 bg-slate-800',
        ]"
      >
        <template v-if="card.photo">
          <img :src="withBase(card.photo)" :alt="card.badge" class="w-full h-full object-cover" :style="card.filter ? { filter: card.filter } : undefined" />
          <span
            class="absolute bottom-0 inset-x-0 text-[9px] font-black leading-tight"
            :class="card.kind === 'old' ? 'bg-amber-500/90 text-slate-950' : 'bg-sky-500/90 text-white'"
          >{{ card.badge }}</span>
        </template>
        <span v-else class="leading-none text-3xl">{{ card.emoji }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { playSound } from "@shared/sound.js";
import { withBase } from "@shared/basePath.js";
import { MATCH_COLUMNS, matchPreset, matchScore } from "@shared/matchGame.js";

const props = defineProps({
  stage: { type: Object, required: true },
  pairs: { type: Array, default: () => [] },
  syncState: { type: String, default: "idle" },
  savedResult: { type: Object, default: null },
});
const emit = defineEmits(["complete", "retry-sync"]);

const level = computed(() => matchPreset(props.stage.group_count));
const playable = computed(() => props.stage.status === "open");
const limitMs = computed(() => (props.stage.time_limit_sec || level.value.seconds) * 1000);
const storageKey = computed(() => `partylive:match:${props.stage.id}:${props.stage.opened_at}`);

const cards = ref([]);
const matched = ref(new Set());
const selected = ref(null);
const wrong = ref([]);
const done = ref(null); // { elapsedMs, correctCount }
const now = ref(Date.now());
let clockOffset = 0; // 服务器时间 - 手机时间

const finished = computed(() => !!(props.savedResult || done.value));
const matchedCount = computed(() => props.savedResult?.correctCount ?? done.value?.correctCount ?? matched.value.size);
const finalElapsed = computed(() => props.savedResult?.elapsedMs ?? done.value?.elapsedMs ?? 0);
const finalScore = computed(() => matchScore({
  correct: matchedCount.value,
  totalPairs: level.value.pairs,
  pointsPerPair: props.stage.points,
  scoreCap: props.stage.score_cap,
}));

function elapsedNow() {
  if (!props.stage.opened_at) return 0;
  return Math.max(0, now.value + clockOffset - Date.parse(props.stage.opened_at));
}
const remainSec = computed(() => {
  if (finished.value) return Math.max(0, Math.round((limitMs.value - finalElapsed.value) / 1000));
  if (!playable.value) return Math.round(limitMs.value / 1000);
  return Math.max(0, Math.ceil((limitMs.value - elapsedNow()) / 1000));
});

watch(() => props.stage.server_now, (t) => { if (t) clockOffset = Date.parse(t) - Date.now(); }, { immediate: true });

// 只在换关卡 / 重新开局 / 组数变化时发牌，进度广播不会打乱棋盘
watch(
  () => [storageKey.value, level.value.pairs, props.pairs.length].join("|"),
  () => {
    done.value = null;
    selected.value = null;
    wrong.value = [];
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(storageKey.value)) || []; } catch { /* 忽略损坏的缓存 */ }
    matched.value = new Set(saved);
    const deck = props.pairs.length === level.value.pairs
      ? props.pairs.flatMap((p, i) => [p.cardA, p.cardB].map((c, j) => ({ ...c, uid: `${i}-${j}`, pairKey: p.pairKey })))
      : [];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    cards.value = deck;
  },
  { immediate: true }
);

function finish() {
  if (finished.value || !cards.value.length || !props.stage.opened_at) return;
  now.value = Date.now();
  done.value = {
    elapsedMs: Math.round(Math.min(limitMs.value, Math.max(200, elapsedNow()))),
    correctCount: matched.value.size,
  };
  emit("complete", { ...done.value });
}

function pick(card) {
  if (!playable.value || finished.value || wrong.value.length || matched.value.has(card.pairKey)) return;
  const first = selected.value;
  if (!first) { selected.value = card; return; }
  selected.value = null;
  if (first.uid === card.uid) return;
  if (first.pairKey === card.pairKey) {
    matched.value = new Set([...matched.value, card.pairKey]);
    localStorage.setItem(storageKey.value, JSON.stringify([...matched.value]));
    playSound("ding");
    if (matched.value.size >= level.value.pairs) finish();
  } else {
    wrong.value = [first.uid, card.uid];
    setTimeout(() => (wrong.value = []), 350);
  }
}

const timer = setInterval(() => {
  now.value = Date.now();
  if (playable.value && !finished.value && elapsedNow() >= limitMs.value) finish();
}, 200);
// 主持人提前结束时，按当前进度交卷
watch(playable, (val, old) => { if (old && !val) finish(); });
onBeforeUnmount(() => clearInterval(timer));
</script>
