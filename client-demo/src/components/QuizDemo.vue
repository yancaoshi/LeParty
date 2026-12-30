<template>
  <!-- 题型大屏综合演示（/demo/?demo=quiz）：展示全部 5 类题型在「作答中 / 已结算」两种状态下的大屏效果，不写入任何数据 -->
  <div class="relative w-screen h-screen overflow-hidden select-none flex flex-col" :style="{ background: theme.surface_color }">
    <img v-if="theme.background_asset_url" :src="withBase(theme.background_asset_url)" alt="" class="absolute inset-0 w-full h-full object-cover" />
    <div class="absolute inset-0" :style="{ background: themeVeil(theme.surface_color, true) }"></div>

    <!-- 顶部题型与状态切换条 -->
    <div class="relative z-20 shrink-0 flex flex-wrap items-center justify-center gap-2 px-4 pt-3 pb-2">
      <button
        v-for="t in TYPES"
        :key="t.key"
        type="button"
        @click="activeType = t.key"
        class="px-3.5 py-1.5 rounded-full text-xs md:text-sm font-black border transition cursor-pointer"
        :style="activeType === t.key
          ? { background: 'var(--theme-accent)', borderColor: 'var(--theme-accent)', color: '#1c0b0e' }
          : { background: 'var(--theme-card)', borderColor: 'var(--theme-card-border)', color: 'var(--theme-text)' }"
      >{{ t.label }}</button>

      <div class="w-px h-5 bg-white/20 mx-1"></div>

      <button
        type="button"
        @click="settled = !settled"
        class="px-4 py-1.5 rounded-full text-xs md:text-sm font-black border transition cursor-pointer"
        :class="settled ? 'bg-emerald-400 border-emerald-300 text-slate-950' : 'bg-white/15 border-white/25 text-white hover:bg-white/25'"
      >{{ settled ? "当前：已结算揭晓（点回作答中）" : "当前：作答中（点击结算揭晓）" }}</button>
    </div>

    <!-- 主展示区 -->
    <div class="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-[5vw] pb-[6vh]">
      <div
        class="w-full max-w-5xl rounded-3xl border-2 p-[3.5vmin] backdrop-blur-md shadow-2xl space-y-[2.5vh]"
        style="background: var(--theme-card); border-color: var(--theme-card-border);"
      >
        <!-- 题型角标 + 进度 -->
        <div class="flex items-center justify-between gap-4">
          <span
            class="px-4 py-1 rounded-full text-sm md:text-base font-black"
            style="background: rgba(245, 196, 81, 0.2); color: var(--theme-accent); border: 1px solid var(--theme-accent);"
          >{{ currentMeta.badge }}</span>
          <span class="text-sm md:text-lg font-bold tabular-nums" style="color: var(--theme-muted);">
            {{ settled ? "已截止作答 · 已结算" : `已作答 ${currentMeta.answered} / ${currentMeta.total} 人 · 倒计时 18s` }}
          </span>
        </div>

        <!-- 题干 -->
        <h2
          class="font-black leading-snug text-center"
          style="font-size: clamp(1.6rem, 4.2vmin, 3rem); color: var(--theme-text);"
        >{{ currentMeta.question }}</h2>

        <!-- 1. 选择题 -->
        <div v-if="activeType === 'choice'" class="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2">
          <div
            v-for="opt in CHOICE_OPTIONS"
            :key="opt.id"
            class="relative overflow-hidden flex items-center justify-between gap-4 px-5 py-4 rounded-2xl border-2 transition"
            :style="settled && opt.correct
              ? { borderColor: '#34d399', background: 'rgba(16, 185, 129, 0.24)' }
              : { borderColor: 'rgba(255,255,255,0.16)', background: 'rgba(0,0,0,0.28)' }"
          >
            <div
              v-if="settled"
              class="absolute inset-y-0 left-0 opacity-20 transition-all duration-500"
              :style="{ width: `${opt.pct}%`, background: opt.correct ? '#34d399' : '#f5c451' }"
            ></div>
            <div class="relative flex items-center gap-3.5 min-w-0">
              <span
                class="w-10 h-10 rounded-xl flex items-center justify-center font-black text-xl shrink-0"
                :style="settled && opt.correct
                  ? { background: '#34d399', color: '#052e16' }
                  : { background: 'rgba(245, 196, 81, 0.22)', color: 'var(--theme-accent)' }"
              >{{ opt.id }}</span>
              <span class="font-bold text-lg md:text-2xl truncate" style="color: var(--theme-text);">{{ opt.label }}</span>
            </div>
            <span v-if="settled" class="relative font-black text-lg tabular-nums shrink-0" :style="{ color: opt.correct ? '#6ee7b7' : 'var(--theme-muted)' }">
              {{ opt.votes }} 人 · {{ opt.pct }}%
            </span>
          </div>
        </div>

        <!-- 2. 填空题 -->
        <div v-else-if="activeType === 'fill_in_blank'" class="flex flex-col items-center gap-4 py-4">
          <div
            v-if="!settled"
            class="px-8 py-5 rounded-2xl border-2 border-dashed text-xl md:text-2xl font-bold tracking-widest"
            style="border-color: var(--theme-card-border); color: var(--theme-muted);"
          >观众正在手机端输入答案…</div>
          <template v-else>
            <div class="text-sm font-bold uppercase tracking-widest" style="color: var(--theme-muted);">正确答案</div>
            <div
              class="px-10 py-4 rounded-2xl border-2 font-black text-3xl md:text-5xl tracking-wider shadow-xl"
              style="border-color: #34d399; background: rgba(16, 185, 129, 0.2); color: #6ee7b7;"
            >老王烧烤 / 南门烧烤</div>
            <div class="text-lg font-bold" style="color: var(--theme-accent);">共 28 人答对 · 每人 +15 分</div>
          </template>
        </div>

        <!-- 3. 多数派获胜 -->
        <div v-else-if="activeType === 'majority_choice'" class="space-y-3 pt-1">
          <div class="text-center text-sm md:text-base font-bold" style="color: var(--theme-muted);">
            {{ settled ? "得票最多选项全员获胜（无预设标准答案）" : "作答期间隐藏各选项票数，选最多者赢" }}
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div
              v-for="opt in MAJORITY_OPTIONS"
              :key="opt.id"
              class="relative overflow-hidden flex items-center justify-between gap-4 px-5 py-4 rounded-2xl border-2 transition"
              :style="settled && opt.winner
                ? { borderColor: '#f5c451', background: 'rgba(245, 196, 81, 0.22)' }
                : { borderColor: 'rgba(255,255,255,0.16)', background: 'rgba(0,0,0,0.28)' }"
            >
              <div
                v-if="settled"
                class="absolute inset-y-0 left-0 opacity-25 transition-all duration-500"
                :style="{ width: `${opt.pct}%`, background: opt.winner ? '#f5c451' : '#e879f9' }"
              ></div>
              <div class="relative flex items-center gap-3.5 min-w-0">
                <span class="w-10 h-10 rounded-xl flex items-center justify-center font-black text-xl shrink-0" style="background: rgba(232, 121, 249, 0.22); color: #f5d0fe;">
                  {{ settled && opt.winner ? "👑" : opt.id }}
                </span>
                <span class="font-bold text-lg md:text-2xl truncate" style="color: var(--theme-text);">{{ opt.label }}</span>
              </div>
              <span v-if="settled" class="relative font-black text-lg tabular-nums shrink-0" :style="{ color: opt.winner ? '#fde68a' : 'var(--theme-muted)' }">
                {{ opt.votes }} 票 · {{ opt.pct }}%
              </span>
            </div>
          </div>
        </div>

        <!-- 4. 心有灵犀 -->
        <div v-else-if="activeType === 'mutual_pick'" class="py-2">
          <div v-if="!settled" class="text-center py-8 text-xl md:text-2xl font-bold" style="color: var(--theme-muted);">
            💞 单向选择严格保密中 · 结算后仅揭晓双向互选成功的组合
          </div>
          <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              v-for="(pair, idx) in demoPairs"
              :key="idx"
              class="flex items-center justify-center gap-4 px-5 py-4 rounded-2xl border-2"
              style="border-color: rgba(244, 114, 182, 0.6); background: rgba(236, 72, 153, 0.16);"
            >
              <div class="flex flex-col items-center gap-1.5">
                <AvatarBadge :photo="pair.a.photo_now_path" :avatar="pair.a.avatar" :name="pair.a.nickname" size="lg" />
                <span class="font-black text-base md:text-lg" style="color: var(--theme-text);">{{ pair.a.nickname }}</span>
              </div>
              <span class="text-3xl animate-pulse">💞</span>
              <div class="flex flex-col items-center gap-1.5">
                <AvatarBadge :photo="pair.b.photo_now_path" :avatar="pair.b.avatar" :name="pair.b.nickname" size="lg" />
                <span class="font-black text-base md:text-lg" style="color: var(--theme-text);">{{ pair.b.nickname }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 5. 观众打分 -->
        <div v-else-if="activeType === 'subjective'" class="flex flex-col items-center gap-5 py-3">
          <div class="text-2xl md:text-3xl font-black" style="color: var(--theme-accent);">
            🎤 林晓 · 吉他弹唱《同桌的你》
          </div>
          <div v-if="!settled" class="flex items-center gap-2 text-lg font-bold" style="color: var(--theme-muted);">
            请大家在手机上滑动打分（1～10 分 · 去掉最高与最低分后取平均）
          </div>
          <template v-else>
            <div class="font-black tabular-nums leading-none" style="font-size: clamp(3.5rem, 11vmin, 6rem); color: var(--theme-accent);">
              9.4 <span class="text-2xl font-bold" style="color: var(--theme-muted);">/ 10 分</span>
            </div>
            <div class="text-lg font-bold" style="color: #6ee7b7;">42 位观众参与打分 · 换算积分 +94 分</div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import AvatarBadge from "@shared/components/AvatarBadge.vue";
import { withBase } from "@shared/basePath.js";
import { apiFetch, resolveSessionId } from "@shared/socket.js";
import { applyThemeToRoot, THEME_PRESETS, themeVeil } from "@shared/theme.js";

const TYPES = [
  { key: "choice", label: "选择题" },
  { key: "fill_in_blank", label: "填空题" },
  { key: "majority_choice", label: "多数派获胜" },
  { key: "mutual_pick", label: "心有灵犀" },
  { key: "subjective", label: "观众打分" },
];

const CHOICE_OPTIONS = [
  { id: "A", label: "1998 年", votes: 6, pct: 14, correct: false },
  { id: "B", label: "2000 年", votes: 29, pct: 66, correct: true },
  { id: "C", label: "2004 年", votes: 7, pct: 16, correct: false },
  { id: "D", label: "2008 年", votes: 2, pct: 4, correct: false },
];

const MAJORITY_OPTIONS = [
  { id: "A", label: "海底捞火锅", votes: 14, pct: 32, winner: false },
  { id: "B", label: "海边露营烧烤", votes: 21, pct: 48, winner: true },
  { id: "C", label: "剧本杀通宵", votes: 5, pct: 11, winner: false },
  { id: "D", label: "回家睡觉", votes: 4, pct: 9, winner: false },
];

const META = {
  choice: { badge: "选择题 · +10 分", question: "我们公司是在哪一年正式成立的？", answered: 44, total: 50 },
  fill_in_blank: { badge: "填空题 · +15 分", question: "团建夜宵大家去得最多的是哪家店？", answered: 39, total: 50 },
  majority_choice: { badge: "多数派获胜 · +10 分", question: "下一次团建你最想去哪里？", answered: 44, total: 50 },
  mutual_pick: { badge: "心有灵犀 · 双向互选 +20 分", question: "如果流落荒岛，你最想带谁一起？", answered: 46, total: 50 },
  subjective: { badge: "观众打分 · 1～10 分", question: "请为本场才艺表演打分", answered: 42, total: 50 },
};

const activeType = ref("choice");
const settled = ref(false);
const theme = ref(THEME_PRESETS.crimson);
const people = ref([
  { nickname: "林晓", avatar: "👩🏻‍💻", photo_now_path: "" },
  { nickname: "张明", avatar: "🧑🏻‍🚀", photo_now_path: "" },
  { nickname: "陈思", avatar: "👩🏻‍🎨", photo_now_path: "" },
  { nickname: "王磊", avatar: "🧑🏻‍🍳", photo_now_path: "" },
]);

const currentMeta = computed(() => META[activeType.value]);
const demoPairs = computed(() => [
  { a: people.value[0], b: people.value[1] },
  { a: people.value[2] || people.value[0], b: people.value[3] || people.value[1] },
]);

onMounted(async () => {
  try {
    const id = await resolveSessionId();
    if (!id) return;
    const [state, themeRes] = await Promise.all([
      apiFetch(`/api/sessions/${id}`),
      apiFetch(`/api/sessions/${id}/theme`),
    ]);
    if (themeRes?.theme) {
      theme.value = themeRes.theme;
      applyThemeToRoot(themeRes.theme);
    }
    const active = (state?.participants || []).filter((p) => !p.status || p.status === "active");
    if (active.length >= 4) people.value = active.slice(0, 4);
  } catch { /* 使用内置示例数据 */ }
});
</script>
