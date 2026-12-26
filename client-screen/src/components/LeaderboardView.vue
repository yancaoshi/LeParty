<template>
  <div class="w-full h-full flex flex-col">
    <div class="flex items-center justify-between mb-5">
      <h2 class="text-4xl md:text-5xl font-black" style="color: var(--theme-accent);">
        {{ mode === "grouped" ? "🚩 分组对抗总榜" : "🏆 个人总积分榜" }}
      </h2>
      <div v-if="mode === 'individual' && pageCount > 1" class="text-lg font-bold px-4 py-1.5 rounded-full bg-black/45 border border-white/15">
        第 {{ pageIdx + 1 }} / {{ pageCount }} 页（每屏 10 名）
      </div>
    </div>

    <transition name="fade" mode="out-in">
      <!-- Personal Leaderboard (Max 10 per page per SCREEN-LAYOUT.md §8) -->
      <div v-if="mode === 'individual'" key="individual" class="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 content-center">
        <div
          v-for="p in pagedIndividual"
          :key="p.id"
          class="flex items-center justify-between px-6 py-3.5 rounded-2xl border-2 backdrop-blur-md shadow-xl"
          :style="{
            background: 'var(--theme-card)',
            borderColor: p.rank <= 3 ? 'var(--theme-accent)' : 'var(--theme-card-border)',
          }"
        >
          <div class="flex items-center gap-4 min-w-0">
            <span
              class="text-3xl md:text-4xl font-black w-12 text-center shrink-0"
              :style="{ color: p.rank <= 3 ? 'var(--theme-accent)' : 'var(--theme-muted)' }"
            >
              {{ p.rank <= 3 ? ["🥇", "🥈", "🥉"][p.rank - 1] : p.rank }}
            </span>
            <AvatarBadge :photo="p.photo_now_path" :avatar="p.avatar" :name="p.nickname" size="lg" />
            <div class="min-w-0">
              <div class="text-2xl md:text-3xl font-extrabold truncate" style="color: var(--theme-text);">{{ p.nickname }}</div>
              <div v-if="p.group_name" class="text-sm font-semibold opacity-75" style="color: var(--theme-muted);">{{ p.group_name }}</div>
            </div>
          </div>
          <span class="text-3xl md:text-4xl font-black shrink-0 ml-3" style="color: var(--theme-accent);">{{ p.total_score }}</span>
        </div>
        <div v-if="!pagedIndividual.length" class="col-span-2 text-center text-2xl opacity-70">暂无积分记录</div>
      </div>

      <!-- Grouped Battle Leaderboard -->
      <div v-else key="grouped" class="flex-1 grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
        <div
          v-for="(g, i) in leaderboard.grouped"
          :key="g.id"
          class="rounded-3xl p-7 text-center border-2 backdrop-blur-md space-y-3 shadow-2xl"
          :style="{
            background: 'var(--theme-card)',
            borderColor: i === 0 ? 'var(--theme-accent)' : 'var(--theme-card-border)',
          }"
        >
          <div class="inline-block px-3 py-1 rounded-full text-sm font-bold text-white" :style="{ background: g.color || 'var(--theme-primary)' }">
            第 {{ i + 1 }} 名 · {{ methodLabel(g.aggregate_method) }}
          </div>
          <div class="text-3xl md:text-4xl font-black" style="color: var(--theme-text);">{{ g.name }}</div>
          <div class="text-6xl md:text-7xl font-black py-2" style="color: var(--theme-accent);">{{ g.score }}</div>
          <div class="flex flex-wrap justify-center gap-2 pt-3 border-t border-white/15">
            <span
              v-for="m in g.members.slice(0, 8)"
              :key="m.id"
              class="px-3 py-1 rounded-full bg-black/35 text-sm md:text-base font-semibold"
              style="color: var(--theme-muted);"
            >
              {{ m.nickname }} ({{ m.total_score }})
            </span>
          </div>
        </div>
        <div v-if="!leaderboard.grouped?.length" class="col-span-3 text-center text-2xl opacity-70">
          尚未配置分组，请在管理端创建分组并分配成员
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import AvatarBadge from "@shared/components/AvatarBadge.vue";

const props = defineProps({
  mode: { type: String, default: "individual" },
  leaderboard: { type: Object, default: () => ({ individual: [], grouped: [] }) },
});

const PAGE_SIZE = 10;
const pageIdx = ref(0);
let pageTimer = null;

const pageCount = computed(() => Math.max(1, Math.ceil((props.leaderboard?.individual?.length || 0) / PAGE_SIZE)));
const pagedIndividual = computed(() => {
  const list = props.leaderboard?.individual || [];
  const start = (pageIdx.value % pageCount.value) * PAGE_SIZE;
  return list.slice(start, start + PAGE_SIZE);
});

function methodLabel(m) {
  return { sum: "总分制", average: "平均分", max: "最高分" }[m] || "总分制";
}

onMounted(() => {
  pageTimer = setInterval(() => {
    if (pageCount.value > 1) pageIdx.value = (pageIdx.value + 1) % pageCount.value;
  }, 7000);
});

onBeforeUnmount(() => {
  if (pageTimer) clearInterval(pageTimer);
});
</script>
