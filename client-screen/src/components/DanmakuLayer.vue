<template>
  <div
    class="absolute inset-x-0 bottom-0 z-30 pointer-events-none overflow-hidden transition-all duration-500"
    :style="{ height: layerHeight }"
  >
    <div
      v-for="item in activeItems"
      :key="item.uid"
      class="danmaku-item px-5 py-2 rounded-full text-xl md:text-2xl font-bold shadow-2xl border backdrop-blur-md flex items-center gap-2"
      :style="{
        top: item.topPct + '%',
        '--dur': item.durSec + 's',
        background: item.isEgg ? 'rgba(245, 196, 81, 0.94)' : 'rgba(15, 23, 42, 0.72)',
        color: item.isEgg ? '#1E1B4B' : '#FFFFFF',
        borderColor: item.isEgg ? '#FFF7CC' : 'rgba(255,255,255,0.25)',
      }"
    >
      <span class="opacity-85 text-base md:text-lg">{{ item.senderName }}：</span>
      <span>{{ item.content }}</span>
    </div>
  </div>
  <!-- Flash visual effect overlay -->
  <div
    v-if="flashActive"
    class="fixed inset-0 z-40 pointer-events-none bg-amber-300/60 anim-flash"
  ></div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import confetti from "canvas-confetti";
import { playSound } from "@shared/sound.js";

const props = defineProps({
  mode: { type: String, default: "half_screen" }, // off | half_screen | full_screen
  minConcurrency: { type: Number, default: 3 },
  maxConcurrency: { type: Number, default: 8 },
});

const emit = defineEmits(["shake"]);

const activeItems = ref([]);
const pendingQueue = [];
const flashActive = ref(false);
let uidSeq = 1;
let laneCursor = 0;
let pumpTimer = null;

const layerHeight = computed(() => {
  if (props.mode === "off") return "0%";
  if (props.mode === "full_screen") return "92%";
  return "36%";
});

function enqueue(item) {
  if (props.mode === "off") return;
  pendingQueue.push(item);
  pumpQueue();
}

function triggerEffect(item) {
  if (item.soundUrl) {
    playSound(item.soundUrl);
  }
  if (item.visualEffect === "confetti") {
    confetti({ particleCount: 70, spread: 80, origin: { y: 0.65 } });
  } else if (item.visualEffect === "flash") {
    flashActive.value = true;
    setTimeout(() => { flashActive.value = false; }, 650);
  } else if (item.visualEffect === "shake") {
    emit("shake");
  }
}

function launchOne(item) {
  const lanes = props.mode === "full_screen" ? 8 : 4;
  const lane = laneCursor % lanes;
  laneCursor++;
  const topPct = 6 + (lane / lanes) * 80;
  const durSec = 7.5 + Math.random() * 2.5;
  const uid = uidSeq++;
  const isEgg = !!(item.visualEffect || item.soundUrl);

  activeItems.value.push({
    uid,
    senderName: item.senderName || "观众",
    content: item.content,
    topPct,
    durSec,
    isEgg,
  });

  if (isEgg) triggerEffect(item);

  setTimeout(() => {
    const idx = activeItems.value.findIndex((x) => x.uid === uid);
    if (idx !== -1) activeItems.value.splice(idx, 1);
    pumpQueue();
  }, durSec * 1000 + 200);
}

function pumpQueue() {
  if (props.mode === "off") {
    pendingQueue.length = 0;
    activeItems.value = [];
    return;
  }
  const maxC = Math.max(1, props.maxConcurrency || 8);
  while (pendingQueue.length > 0 && activeItems.value.length < maxC) {
    const next = pendingQueue.shift();
    launchOne(next);
    // If we already have enough concurrent items (>= minConcurrency), pace remaining releases
    if (activeItems.value.length >= (props.minConcurrency || 3)) break;
  }
}

onMounted(() => {
  pumpTimer = setInterval(() => {
    if (pendingQueue.length > 0 && activeItems.value.length < (props.maxConcurrency || 8)) {
      pumpQueue();
    }
  }, 550);
});

onBeforeUnmount(() => {
  if (pumpTimer) clearInterval(pumpTimer);
});

defineExpose({ enqueue });
</script>
