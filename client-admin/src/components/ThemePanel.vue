<template>
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
    <!-- Left Controls -->
    <div class="lg:col-span-5 min-w-0 space-y-5">
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3.5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-white">大屏待机页与主题配置</h3>
          <button @click="saveTheme" :disabled="saving" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">
            {{ saving ? "保存中..." : "保存并推送大屏" }}
          </button>
        </div>

        <div>
          <label class="text-xs text-slate-400 block mb-1">待机页主标题</label>
          <input v-model="draft.idle_title_text" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white" />
        </div>
        <div>
          <label class="text-xs text-slate-400 block mb-1">副标题 / 日期</label>
          <input v-model="draft.idle_subtitle_text" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white" />
        </div>

        <!-- 5 Word-Art Styles -->
        <div>
          <label class="text-xs text-slate-400 block mb-1.5">标题花字风格</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="w in WORD_ART_OPTIONS"
              :key="w.key"
              @click="draft.idle_title_style = w.key"
              class="px-2.5 py-1.5 rounded-lg text-xs font-bold border transition"
              :class="draft.idle_title_style === w.key ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-950 border-slate-700 text-slate-300'"
            >{{ w.label }}</button>
          </div>
        </div>

        <!-- 4 Preset Themes -->
        <div>
          <label class="text-xs text-slate-400 block mb-1.5">一键套用预设主题</label>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="(p, key) in THEME_PRESETS"
              :key="key"
              @click="pickPreset(key)"
              class="p-2.5 rounded-xl border text-left transition"
              :class="draft.preset_key === key ? 'bg-slate-800 border-amber-400' : 'bg-slate-950 border-slate-800 hover:border-slate-600'"
            >
              <div class="flex items-center justify-between mb-1.5">
                <span class="text-xs font-bold text-white">{{ p.name }}</span>
                <span class="text-[10px] text-slate-400">{{ p.tag }}</span>
              </div>
              <div class="flex gap-1">
                <span class="h-3 flex-1 rounded" :style="{ background: p.surface_color }"></span>
                <span class="h-3 flex-1 rounded" :style="{ background: p.primary_color }"></span>
                <span class="h-3 flex-1 rounded" :style="{ background: p.accent_color }"></span>
                <span class="h-3 flex-1 rounded" :style="{ background: p.text_color }"></span>
              </div>
            </button>
          </div>
        </div>

        <!-- Custom Background Upload + Dynamic Effects Toggles -->
        <div class="flex items-center justify-between pt-1">
          <div class="flex items-center gap-3 text-xs text-slate-300">
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" :checked="hasEffect('particles')" @change="toggleEffect('particles')" class="accent-indigo-500" /> 粒子
            </label>
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" :checked="hasEffect('parallax_zoom')" @change="toggleEffect('parallax_zoom')" class="accent-indigo-500" /> 运镜
            </label>
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" :checked="hasEffect('shimmer')" @change="toggleEffect('shimmer')" class="accent-indigo-500" /> 微光
            </label>
          </div>
          <label class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-indigo-300 cursor-pointer">
            上传自定义背景图
            <input type="file" accept="image/*" class="hidden" @change="uploadBg" />
          </label>
        </div>
      </div>

      <!-- LED Big-Screen Font & Media Scale Controls -->
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="text-xs font-bold text-white">🖥️ LED 大屏字号与图片尺寸调节</div>
            <div class="text-[11px] text-slate-400">按现场 LED 观看距离实时微调大屏主标题、题干选项、徽章与二维码大小</div>
          </div>
          <button
            type="button"
            @click="draft.font_scale = 1.15; draft.media_scale = 1.15"
            class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-300 shrink-0"
          >
            恢复推荐
          </button>
        </div>

        <div class="space-y-3">
          <div class="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-slate-200">主要字号大小（标题 / 题干 / 选项）</span>
              <span class="font-mono font-black text-amber-300">{{ Math.round((draft.font_scale || 1.15) * 100) }}%</span>
            </div>
            <input
              v-model.number="draft.font_scale"
              type="range"
              min="0.8"
              max="1.6"
              step="0.05"
              class="w-full accent-amber-400 cursor-pointer"
            />
            <div class="flex items-center justify-between text-[10px] text-slate-400">
              <span>80%</span>
              <div class="flex gap-1.5">
                <button type="button" @click="draft.font_scale = 1.0" class="px-2 py-0.5 rounded whitespace-nowrap bg-slate-800 hover:bg-slate-700 text-slate-300">标准 100%</button>
                <button type="button" @click="draft.font_scale = 1.2" class="px-2 py-0.5 rounded whitespace-nowrap bg-slate-800 hover:bg-slate-700 text-amber-300">LED 推荐 120%</button>
                <button type="button" @click="draft.font_scale = 1.45" class="px-2 py-0.5 rounded whitespace-nowrap bg-slate-800 hover:bg-slate-700 text-emerald-300">远距超大 145%</button>
              </div>
              <span>160%</span>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-slate-200">图片 / 徽章 / 二维码大小</span>
              <span class="font-mono font-black text-sky-300">{{ Math.round((draft.media_scale || 1.15) * 100) }}%</span>
            </div>
            <input
              v-model.number="draft.media_scale"
              type="range"
              min="0.75"
              max="1.5"
              step="0.05"
              class="w-full accent-sky-400 cursor-pointer"
            />
            <div class="flex items-center justify-between text-[10px] text-slate-400">
              <span>75%</span>
              <div class="flex gap-1.5">
                <button type="button" @click="draft.media_scale = 1.0" class="px-2 py-0.5 rounded whitespace-nowrap bg-slate-800 hover:bg-slate-700 text-slate-300">标准 100%</button>
                <button type="button" @click="draft.media_scale = 1.2" class="px-2 py-0.5 rounded whitespace-nowrap bg-slate-800 hover:bg-slate-700 text-sky-300">LED 推荐 120%</button>
                <button type="button" @click="draft.media_scale = 1.4" class="px-2 py-0.5 rounded whitespace-nowrap bg-slate-800 hover:bg-slate-700 text-emerald-300">醒目大图 140%</button>
              </div>
              <span>150%</span>
            </div>
          </div>
        </div>
      </div>

      <!-- HCT + Leonardo Seed Color Generator & Contrast Check -->
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div class="text-xs font-bold text-white">种子色自动推导 & WCAG 对比度校验</div>
        <div class="flex flex-wrap items-center gap-3">
          <label class="flex items-center gap-2 text-xs text-slate-200 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-700">
            主色
            <input v-model="seedPrimary" type="color" class="w-6 h-6 rounded cursor-pointer bg-transparent border-0" />
            <span class="font-mono text-slate-400">{{ seedPrimary.toUpperCase() }}</span>
          </label>
          <label class="flex items-center gap-2 text-xs text-slate-200 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-700">
            强调色
            <input v-model="seedAccent" type="color" class="w-6 h-6 rounded cursor-pointer bg-transparent border-0" />
            <span class="font-mono text-slate-400">{{ seedAccent.toUpperCase() }}</span>
          </label>
          <button @click="applySeeds" class="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
            推导色板
          </button>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <div v-for="c in contrastChecks" :key="c.label" class="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <div class="text-[10px] text-slate-400">{{ c.label }}</div>
            <div class="flex items-center justify-between">
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold" :style="{ color: c.fg, background: c.bg }">Aa</span>
              <span class="font-mono text-[11px] font-black" :class="c.pass ? 'text-emerald-400' : 'text-amber-400'">
                {{ c.ratio }}:1 {{ c.pass ? "✓" : "⚠" }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 待机氛围画面 -->
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-white">待机氛围画面</h3>
          <button @click="saveAmbient" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">保存</button>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <label class="text-slate-400 col-span-2">大屏默认画面
            <select v-model="amb.mode" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white">
              <option value="title">居中大标题</option>
              <option value="fire">火焰拼字</option>
              <option value="finale">星轨拼字</option>
              <option value="bonfire">篝火星空</option>
              <option value="balloons">气球升空</option>
            </select>
          </label>
          <label class="text-slate-400">当年<input v-model.number="amb.startYear" type="number" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white" /></label>
          <label class="text-slate-400">今年<input v-model.number="amb.endYear" type="number" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white" /></label>
          <label class="text-slate-400 col-span-2">火焰拼字的文字<input v-model="amb.fireWords" placeholder="30 相聚" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white" /></label>
          <label class="text-slate-400 col-span-2">星轨拼字、篝火星空的文字<input v-model="amb.finaleWords" placeholder="期待 下次重逢" class="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white" /></label>
        </div>
        <div class="text-slate-500">用空格分组。火焰拼字、星轨拼字一次拼一组，轮流出现；篝火星空把所有字同时分行显示，总共 8 个字以内最清楚。每组最多 6 个字，最多 6 组。</div>
      </div>
    </div>

    <!-- Right Live 16:9 Standby Preview -->
    <!-- 预览固定在视口里，不随左侧设置滚动 -->
    <div class="lg:col-span-7 min-w-0 self-start space-y-3 lg:sticky lg:top-[101px] lg:max-h-[calc(100vh-125px)] lg:overflow-y-auto">
      <div class="flex items-center justify-between text-xs">
        <span class="font-bold text-slate-200">大屏待机页实时预览（16:9）</span>
        <span class="text-emerald-400">所见即所得 · 点击「保存并推送大屏」同步现场</span>
      </div>
      <div class="aspect-video rounded-2xl overflow-hidden border border-slate-700 shadow-2xl">
        <StandbyPreview :theme="draft" :event-logo="eventLogo" compact />
      </div>
      <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
        <div class="text-xs font-bold text-slate-300 mb-2">当前主题 CSS Variables Token</div>
        <pre class="bg-slate-950 border border-slate-800 rounded-xl p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto leading-relaxed">{{ cssPreview }}</pre>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { THEME_PRESETS, WORD_ART_OPTIONS, contrastRatio, generateThemeFromSeeds } from "@shared/theme.js";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";
import StandbyPreview from "@shared/components/StandbyPreview.vue";

const props = defineProps({
  sessionId: { type: String, required: true },
  theme: { type: Object, required: true },
  eventLogo: { type: Object, default: null },
});
const emit = defineEmits(["updated"]);

const saving = ref(false);
const amb = reactive({ mode: "title", startYear: 1996, endYear: 2026, fireWords: "", finaleWords: "" });
watch(
  () => props.sessionId,
  async (id) => {
    if (id) Object.assign(amb, (await apiFetch(`/api/sessions/${id}/ambient`)).config);
  },
  { immediate: true }
);
async function saveAmbient() {
  try {
    const res = await apiFetch(`/api/sessions/${props.sessionId}/ambient`, { method: "PUT", body: JSON.stringify(amb) });
    Object.assign(amb, res.config);
    showToast("待机画面设置已保存", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}
const draft = reactive({
  ...THEME_PRESETS.crimson,
  font_scale: 1.15,
  media_scale: 1.15,
  effects: ["particles", "parallax_zoom", "shimmer"],
});
const seedPrimary = ref("#C81E3A");
const seedAccent = ref("#F5C451");

watch(
  () => props.theme,
  (t) => {
    if (!t) return;
    Object.assign(draft, t, {
      font_scale: Number(t.font_scale) || 1.15,
      media_scale: Number(t.media_scale) || 1.15,
      effects: Array.isArray(t.effects) ? [...t.effects] : ["particles", "parallax_zoom", "shimmer"],
    });
    seedPrimary.value = t.primary_color || "#C81E3A";
    seedAccent.value = t.accent_color || "#F5C451";
  },
  { immediate: true, deep: true }
);

function hasEffect(k) {
  return (draft.effects || []).includes(k);
}

function toggleEffect(k) {
  const list = [...(draft.effects || [])];
  const idx = list.indexOf(k);
  if (idx === -1) list.push(k);
  else list.splice(idx, 1);
  draft.effects = list;
}

function pickPreset(key) {
  const p = THEME_PRESETS[key];
  if (!p) return;
  Object.assign(draft, {
    ...p,
    idle_title_text: draft.idle_title_text,
    idle_subtitle_text: draft.idle_subtitle_text,
    effects: draft.effects,
  });
  seedPrimary.value = p.primary_color;
  seedAccent.value = p.accent_color;
}

function applySeeds() {
  const gen = generateThemeFromSeeds(seedPrimary.value, seedAccent.value, draft);
  Object.assign(draft, gen);
  showToast("已按种子色生成并校验色板", "success");
}

const contrastChecks = computed(() => {
  const r1 = contrastRatio(draft.text_color, draft.surface_color);
  const r2 = contrastRatio(draft.accent_color, draft.surface_color);
  const r3 = contrastRatio("#FFFFFF", draft.primary_color);
  return [
    { label: "主字/底色", fg: draft.text_color, bg: draft.surface_color, ratio: r1.toFixed(1), pass: r1 >= 4.5 },
    { label: "强调/底色", fg: draft.accent_color, bg: draft.surface_color, ratio: r2.toFixed(1), pass: r2 >= 4.5 },
    { label: "白字/主色", fg: "#FFFFFF", bg: draft.primary_color, ratio: r3.toFixed(1), pass: r3 >= 4.5 },
  ];
});

const cssPreview = computed(() => `:root[data-theme="${draft.preset_key}"] {
  --theme-primary: ${draft.primary_color};
  --theme-accent: ${draft.accent_color};
  --theme-surface: ${draft.surface_color};
  --theme-card: ${draft.card_color};
  --theme-text: ${draft.text_color};
}`);

async function uploadBg(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  try {
    const res = await apiFetch("/api/uploads", { method: "POST", body: fd });
    draft.background_mode = "custom";
    draft.background_asset_url = res.url;
    showToast("自定义背景上传成功！点击保存即可推送大屏", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function saveTheme() {
  saving.value = true;
  try {
    const res = await apiFetch(`/api/sessions/${props.sessionId}/theme`, {
      method: "PUT",
      body: JSON.stringify(draft),
    });
    emit("updated", res.theme);
    showToast("主题已保存并实时同步至大屏端！", "success");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    saving.value = false;
  }
}
</script>
