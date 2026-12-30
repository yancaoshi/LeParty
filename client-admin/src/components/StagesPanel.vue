<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 class="text-sm font-bold text-white">节目单与题库编排（支持拖拽排序 / 批量导入题库）</h3>
        <p class="text-xs text-slate-400">活动前排好全部内容：内容展示、选择题/看照片猜人、填空题、主观评分题、连连看、抽奖环节</p>
      </div>
      <div class="flex gap-2">
        <button @click="showBatch = !showBatch" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-indigo-300 text-xs font-bold">
          📋 批量导入题库
        </button>
        <button @click="showCreator = !showCreator" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
          {{ showCreator ? "收起表单" : "+ 添加阶段 / 题目" }}
        </button>
      </div>
    </div>

    <!-- 批量导入 -->
    <QuestionImport v-if="showBatch" :session-id="sessionId" @close="showBatch = false" @imported="showBatch = false; $emit('refresh')" />

    <!-- New Stage Form -->
    <div v-if="showCreator" class="bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3.5 text-xs">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label class="text-slate-400 block mb-1">阶段类型</label>
          <select v-model="form.type" @change="if (form.type === 'game') { form.time_limit_sec = matchPreset(form.group_count).seconds; }" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
            <option value="question">答题 / 猜人 / 主观评分</option>
            <option value="game">互动游戏（连连看）</option>
            <option value="content">内容展示（照片轮播 / H5小游戏）</option>
            <option value="lottery">抽奖环节</option>
          </select>
        </div>
        <div class="md:col-span-2">
          <label class="text-slate-400 block mb-1">显示标题 / 题干</label>
          <input v-model="form.title" placeholder="例如：大二秋游谁把烧烤架忘在车上？" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        </div>
      </div>

      <!-- Content fields -->
      <div v-if="form.type === 'content'" class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label class="text-slate-400 block mb-1">展示模式</label>
          <select v-model="form.content_mode" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
            <option value="photo_carousel">照片1 + 照片2 轮播</option>
            <option value="html5_game">HTML5 互动小游戏（iframe 嵌入）</option>
          </select>
        </div>
        <div v-if="form.content_mode === 'html5_game'">
          <label class="text-slate-400 block mb-1">页面 URL（默认内置示例）</label>
          <input v-model="form.content_url" placeholder="/shared/demo-h5-game.html" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        </div>
      </div>

      <!-- Question fields -->
      <template v-if="form.type === 'question'">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label class="text-slate-400 block mb-1">题目类型</label>
            <select v-model="form.question_type" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="choice">选择题（支持看照片猜人）</option>
              <option value="majority_choice">多数派获胜题（无标准答案，选最多者赢）</option>
              <option value="mutual_pick">心有灵犀（双向互选，互相选中即获胜）</option>
              <option value="fill_in_blank">填空题（支持看照片猜人）</option>
              <option value="subjective">主观评分题（快问快答/才艺）</option>
            </select>
          </div>
          <template v-if="form.question_type !== 'subjective'">
            <div>
              <label class="text-slate-400 block mb-1">本题分值</label>
              <input v-model.number="form.points" type="number" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            </div>
            <div>
              <label class="text-slate-400 block mb-1">作答时限（秒）</label>
              <input v-model.number="form.time_limit_sec" type="number" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            </div>
          </template>
          <div v-else>
            <label class="text-slate-400 block mb-1">主观计分模式</label>
            <select v-model="form.scoring_mode" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="host_award">主持人现场手动加分（快问快答）</option>
              <option value="audience_vote">观众投票打分（节目/才艺）</option>
            </select>
          </div>
        </div>

        <!-- 题目图片 / 音频 -->
        <div v-if="form.question_type !== 'subjective'" class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div v-for="m in MEDIA" :key="m.key" class="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div>
                <div class="font-bold text-slate-200">{{ m.label }}（选填）</div>
                <div class="text-slate-500">{{ m.hint }}</div>
              </div>
              <label class="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-indigo-300 font-semibold cursor-pointer whitespace-nowrap">
                {{ form[m.key] ? "更换" : "上传" }}
                <input type="file" :accept="m.accept" class="hidden" @change="uploadMedia($event, m)" />
              </label>
            </div>
            <div v-if="form[m.key]" class="flex items-center gap-3">
              <img v-if="m.key === 'photo_url'" :src="withBase(form.photo_url)" alt="题目图片预览" class="h-20 max-w-full rounded-lg object-contain" />
              <audio v-else :src="withBase(form.audio_url)" controls class="h-9 flex-1 min-w-0"></audio>
              <button type="button" @click="form[m.key] = ''" class="px-2 py-1 rounded bg-rose-500/15 text-rose-300 font-bold whitespace-nowrap">移除</button>
            </div>
          </div>
        </div>

        <!-- Choice / Majority Choice Options -->
        <div v-if="form.question_type === 'choice' || form.question_type === 'majority_choice'" class="space-y-2">
          <div class="grid grid-cols-2 gap-2">
            <div v-for="opt in form.options" :key="opt.id" class="flex items-center gap-2">
              <span class="w-6 text-center font-black text-amber-300">{{ opt.id }}</span>
              <input v-model="opt.label" :placeholder="`选项 ${opt.id}`" class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white" />
            </div>
          </div>
          <div v-if="form.question_type === 'choice'" class="flex items-center gap-2">
            <span class="text-slate-400">正确选项：</span>
            <select v-model="form.correct_answer" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white">
              <option value="">（留空 · 主持人结算前现场选择）</option>
              <option v-for="opt in form.options" :key="opt.id" :value="opt.id">{{ opt.id }} · {{ opt.label }}</option>
            </select>
          </div>
          <div v-else class="p-2.5 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/30 text-fuchsia-200 leading-relaxed">
            👑 多数派规则：无需预设标准答案，作答期间大屏仅显示总人数（隐藏各选项票数）；主持人结算后，得票最多的选项（若并列第一均算赢）全员获得本题积分。
          </div>
        </div>

        <!-- Mutual Pick Rule Callout -->
        <div v-if="form.question_type === 'mutual_pick'" class="p-3 rounded-xl bg-pink-500/10 border border-pink-500/35 text-pink-200 leading-relaxed">
          💞 心有灵犀规则：上方「显示标题 / 题干」即为本轮自定义主题（如“如果流落荒岛你最想带谁一起？”）。全场每人只能选 1 位伙伴（不能选自己），单向选择严格保密不展示；主持人结算后，大屏仅揭晓双向互选成功的配对组合，双方各得本题积分。
        </div>

        <!-- Fill in blank answers -->
        <div v-if="form.question_type === 'fill_in_blank'">
          <label class="text-slate-400 block mb-1">等价正确答案（多个用逗号分隔；留空则由主持人结算前现场填写）</label>
          <input v-model="form.fill_answers" placeholder="例如：老王烧烤, 南门烧烤（可留空）" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        </div>

        <!-- Subjective Audience Vote Config -->
        <div v-if="form.question_type === 'subjective' && form.scoring_mode === 'audience_vote'" class="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div class="col-span-2">
            <label class="text-slate-400 block mb-1">表演者 / 节目展示名</label>
            <input v-model="form.target_display_name" placeholder="例如：林晓 · 吉他弹唱" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
          </div>
          <div>
            <label class="text-slate-400 block mb-1">打分范围（低～高）</label>
            <div class="flex gap-1">
              <input v-model.number="form.vote_min" type="number" class="w-1/2 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white" />
              <input v-model.number="form.vote_max" type="number" class="w-1/2 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white" />
            </div>
          </div>
          <div>
            <label class="text-slate-400 block mb-1">汇总方式 & 换算倍数</label>
            <div class="flex gap-1">
              <select v-model="form.aggregate_method" class="w-2/3 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1.5 text-white">
                <option value="average">直接平均</option>
                <option value="trimmed_mean">掐头去尾</option>
              </select>
              <input v-model.number="form.score_multiplier" type="number" step="0.5" class="w-1/3 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1.5 text-white" />
            </div>
          </div>
          <div class="col-span-2 md:col-span-4">
            <label class="text-slate-400 block mb-1">关联加分参与者（可多选）</label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="p in participants"
                :key="p.id"
                type="button"
                @click="toggleTargetParticipant(p.id)"
                class="px-2.5 py-1 rounded-full border text-xs font-semibold"
                :class="form.target_participant_ids.includes(p.id) ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-950 border-slate-700 text-slate-400'"
              >{{ p.nickname }}</button>
            </div>
          </div>
        </div>
        <!-- Display & Replay Controls -->
        <div class="flex flex-wrap gap-4 pt-1">
          <label
            v-if="form.question_type === 'choice' || form.question_type === 'majority_choice'"
            class="inline-flex items-center gap-2 text-slate-200 cursor-pointer select-none"
          >
            <input v-model="form.hide_options_until_open" type="checkbox" class="w-4 h-4 accent-amber-500" />
            <span>开始前隐藏选项（大屏先只显题干，点「开始」后再弹出选项）</span>
          </label>
          <label class="inline-flex items-center gap-2 text-slate-200 cursor-pointer select-none">
            <input v-model="form.repeatable" type="checkbox" class="w-4 h-4 accent-emerald-500" />
            <span>允许重复游玩（结算后主持人可点「再来一局」，保留已发积分）</span>
          </label>
        </div>
      </template>

      <!-- Game fields -->
      <template v-if="form.type === 'game'">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label class="text-slate-400 block mb-1">游戏玩法</label>
            <select v-model="form.game_subtype" @change="if (form.game_subtype === 'match_classic') { form.time_limit_sec = matchPreset(form.group_count).seconds; }" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="match_classic">限时配对（牌面全开，12 / 18 / 24 / 32 对）</option>
              <option value="match_photo_duel">照片连连看（大屏双列现场抢答）</option>
            </select>
          </div>
          <div v-if="form.game_subtype === 'match_classic'" class="grid grid-cols-3 gap-2 md:col-span-2">
            <div>
              <label class="text-slate-400 block mb-1">配对数量</label>
              <select v-model.number="form.group_count" @change="form.time_limit_sec = matchPreset(form.group_count).seconds" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                <option v-for="lv in MATCH_PRESETS" :key="lv.pairs" :value="lv.pairs">{{ lv.pairs }} 对（建议 {{ lv.seconds }} 秒）</option>
              </select>
            </div>
            <div>
              <label class="text-slate-400 block mb-1">游戏时长（秒）</label>
              <input v-model.number="form.time_limit_sec" type="number" min="10" max="900" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            </div>
            <div>
              <label class="text-slate-400 block mb-1">每对分值</label>
              <input v-model.number="form.pair_points" type="number" min="1" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            </div>
            <div>
              <label class="text-slate-400 block mb-1">单局得分上限（默认 100）</label>
              <input v-model.number="form.score_cap" type="number" min="1" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            </div>
          </div>
          <div v-else>
            <label class="text-slate-400 block mb-1">配对规则</label>
            <select v-model="form.pairing_mode" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="same_person">同一人的两张照片自动配对</option>
              <option value="custom">自定义配对</option>
            </select>
          </div>
          <div v-if="form.game_subtype !== 'match_classic'">
            <label class="text-slate-400 block mb-1">名次奖励表（第1~5名分值）</label>
            <input v-model="form.rank_rewards_str" placeholder="30,20,15,10,8,6,5,4,3,2" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
          </div>
        </div>
        <label class="inline-flex items-center gap-2 text-slate-200 cursor-pointer select-none pt-1">
          <input v-model="form.repeatable" type="checkbox" class="w-4 h-4 accent-emerald-500" />
          <span>允许重复游玩（结算后主持人可点「再来一局」，保留已发积分）</span>
        </label>
      </template>

      <!-- Lottery Link -->
      <div v-if="form.type === 'lottery'">
        <label class="text-slate-400 block mb-1">绑定抽奖轮次</label>
        <select v-model="form.lottery_round_id" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
          <option v-for="r in lotteryRounds" :key="r.id" :value="r.id">{{ r.title }} ({{ r.spin_style === "wheel" ? "转盘" : r.spin_style === "marble_race" ? "弹珠赛跑" : "摇奖机" }})</option>
        </select>
      </div>

      <div class="flex justify-end gap-2 pt-2">
        <button @click="showCreator = false" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold">取消</button>
        <button @click="createStage" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">保存添加</button>
      </div>
    </div>

    <!-- Draggable Stage List -->
    <div class="space-y-2 text-xs">
      <div
        v-for="(st, idx) in localStages"
        :key="st.id"
        draggable="true"
        @dragstart="dragIdx = idx"
        @dragover.prevent
        @drop="onDrop(idx)"
        class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition"
      >
        <div class="flex items-center gap-3 min-w-0">
          <span class="text-slate-500 cursor-grab select-none text-base" title="拖拽调整顺序">⋮⋮</span>
          <span class="w-6 text-slate-500 font-mono">#{{ idx + 1 }}</span>
          <span class="px-2 py-0.5 rounded font-bold shrink-0" :class="badgeClass(st)">{{ stageLabel(st) }}</span>
          <span v-if="st.hide_options_until_open" class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-bold shrink-0">先隐选项</span>
          <span v-if="st.repeatable" class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold shrink-0">可重复</span>
          <span v-if="st.photo_url" class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-bold shrink-0">图片</span>
          <span v-if="st.audio_url" class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-bold shrink-0">音频</span>
          <span class="font-bold text-white truncate">{{ st.title }}</span>
          <template v-if="st.type === 'game' && st.game_subtype === 'match_classic'">
            <label class="shrink-0 text-slate-400">每对
              <input type="number" min="1" :value="st.points" @change="saveMatchScore(st, 'points', $event)" class="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-white" /> 分
            </label>
            <label class="shrink-0 text-slate-400">上限
              <input type="number" min="1" :value="st.score_cap" @change="saveMatchScore(st, 'score_cap', $event)" class="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-white" /> 分
            </label>
          </template>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-slate-400 hidden sm:inline">{{ stageMeta(st) }}</span>
          <button @click="moveStage(idx, -1)" :disabled="idx === 0" class="px-2 py-1 rounded bg-slate-800 disabled:opacity-30 text-slate-300">↑</button>
          <button @click="moveStage(idx, 1)" :disabled="idx === localStages.length - 1" class="px-2 py-1 rounded bg-slate-800 disabled:opacity-30 text-slate-300">↓</button>
          <button @click="deleteStage(st.id)" class="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 font-bold">删除</button>
        </div>
      </div>
      <div v-if="!localStages.length" class="p-8 text-center text-slate-500 border border-dashed border-slate-800 rounded-2xl">
        节目单为空，点击右上角「+ 添加阶段 / 题目」或前往「活动与二维码」一键生成彩排演示数据
      </div>
    </div>
  </div>
</template>

<script setup>
import { MATCH_POINTS_PER_PAIR, MATCH_PRESETS, MATCH_SCORE_CAP, matchPoints, matchPreset } from "@shared/matchGame.js";
import { reactive, ref, watch } from "vue";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";
import { withBase } from "@shared/basePath.js";
import QuestionImport from "./QuestionImport.vue";

const props = defineProps({
  sessionId: { type: String, required: true },
  stages: { type: Array, default: () => [] },
  participants: { type: Array, default: () => [] },
  lotteryRounds: { type: Array, default: () => [] },
});
const emit = defineEmits(["refresh"]);

const localStages = ref([]);
const dragIdx = ref(null);
const showCreator = ref(false);
const showBatch = ref(false);

const form = reactive({
  type: "question",
  title: "",
  content_mode: "photo_carousel",
  content_url: "/shared/demo-h5-game.html",
  question_type: "choice",
  photo_url: "",
  audio_url: "",
  options: [
    { id: "A", label: "" },
    { id: "B", label: "" },
    { id: "C", label: "" },
    { id: "D", label: "" },
  ],
  correct_answer: "A",
  fill_answers: "",
  points: 20,
  time_limit_sec: 30,
  scoring_mode: "host_award",
  target_display_name: "",
  target_participant_ids: [],
  vote_min: 1,
  vote_max: 10,
  aggregate_method: "trimmed_mean",
  score_multiplier: 10,
  game_subtype: "match_classic",
  group_count: 18,
  pair_points: MATCH_POINTS_PER_PAIR,
  score_cap: MATCH_SCORE_CAP,
  pairing_mode: "same_person",
  rank_rewards_str: "30,20,15,10,8,6,5,4,3,2",
  lottery_round_id: "",
  hide_options_until_open: false,
  repeatable: false,
});

watch(() => props.stages, (val) => { localStages.value = [...val]; }, { immediate: true, deep: true });

function stageLabel(st) {
  if (st.type === "content") return st.content_mode === "html5_game" ? "H5游戏" : "照片轮播";
  if (st.type === "lottery") return "抽奖";
  if (st.type === "game") return st.game_subtype === "match_photo_duel" ? "照片抢答" : "限时配对";
  if (st.question_type === "subjective") return st.scoring_mode === "audience_vote" ? "观众打分" : "快问快答";
  if (st.question_type === "majority_choice") return "多数派题";
  if (st.question_type === "mutual_pick") return "心有灵犀";
  const rawAns = String(st.correct_answer ?? "").trim();
  const emptyAns = !rawAns || rawAns === "[]";
  const base = st.question_type === "fill_in_blank" ? "填空题" : "选择题";
  return emptyAns ? `${base} · 现场定答案` : base;
}

function badgeClass(st) {
  if (st.type === "lottery") return "bg-rose-500/20 text-rose-300";
  if (st.type === "game") return "bg-amber-500/20 text-amber-300";
  if (st.type === "content") return "bg-emerald-500/20 text-emerald-300";
  if (st.type === "question" && st.question_type === "majority_choice") return "bg-fuchsia-500/20 text-fuchsia-300";
  if (st.type === "question" && st.question_type === "mutual_pick") return "bg-pink-500/20 text-pink-300";
  return "bg-indigo-500/20 text-indigo-300";
}

function stageMeta(st) {
  if (st.type === "question" && st.question_type !== "subjective") return `${st.points}分 · ${st.time_limit_sec}s`;
  if (st.type === "game" && st.game_subtype === "match_classic") return `${matchPreset(st.group_count).pairs} 对 · ${st.time_limit_sec}s`;
  return st.status;
}

function toggleTargetParticipant(pid) {
  const idx = form.target_participant_ids.indexOf(pid);
  if (idx === -1) form.target_participant_ids.push(pid);
  else form.target_participant_ids.splice(idx, 1);
}

const MEDIA = [
  { key: "photo_url", label: "题目图片", hint: "大屏完整显示，手机可点开放大", accept: "image/jpeg,image/png,image/webp,image/gif" },
  { key: "audio_url", label: "题目音频", hint: "只从大屏播放，由主持人控制", accept: ".mp3,.m4a,.aac,.wav,.ogg" },
];
async function uploadMedia(e, m) {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  try {
    form[m.key] = (await apiFetch("/api/uploads", { method: "POST", body: fd })).url;
    showToast(`${m.label}已上传`, "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function createStage() {
  if (!form.title.trim()) return showToast("请填写标题/题干", "warn");
  const rankRewards = form.rank_rewards_str
    .split(/[,，\s]+/)
    .map((n, i) => ({ rank: i + 1, points: Number(n) || 0 }))
    .filter((r) => r.points > 0);

  const isChoiceLike = form.type === "question" && (form.question_type === "choice" || form.question_type === "majority_choice");
  const validOptions = isChoiceLike ? form.options.filter((o) => o.label.trim()) : [];
  if (isChoiceLike && validOptions.length < 2) {
    return showToast("请至少填写 2 个选项", "warn");
  }

  const payload = {
    type: form.type,
    title: form.title.trim(),
    content_mode: form.content_mode,
    content_url: form.content_url,
    question_type: form.question_type,
    question_text: form.title.trim(),
    photo_url: form.photo_url,
    audio_url: form.audio_url,
    options: validOptions,
    correct_answer: form.question_type === "majority_choice" || form.question_type === "mutual_pick"
      ? ""
      : form.question_type === "fill_in_blank"
        ? form.fill_answers.split(/[,，]/).map((s) => s.trim()).filter(Boolean)
        : form.correct_answer,
    points: form.type === "game" && form.game_subtype === "match_classic" ? form.pair_points : form.points,
    score_cap: form.score_cap,
    time_limit_sec: form.time_limit_sec,
    scoring_mode: form.scoring_mode,
    target_display_name: form.target_display_name,
    target_participant_ids: form.target_participant_ids,
    vote_min: form.vote_min,
    vote_max: form.vote_max,
    aggregate_method: form.aggregate_method,
    score_multiplier: form.score_multiplier,
    game_subtype: form.game_subtype,
    group_count: form.group_count,
    pairing_mode: form.pairing_mode,
    rank_rewards: rankRewards,
    lottery_round_id: form.lottery_round_id || null,
    hide_options_until_open: form.hide_options_until_open,
    repeatable: form.repeatable,
  };

  try {
    await apiFetch(`/api/sessions/${props.sessionId}/stages`, { method: "POST", body: JSON.stringify(payload) });
    form.title = "";
    form.photo_url = "";
    form.audio_url = "";
    form.options.forEach((o) => (o.label = ""));
    showCreator.value = false;
    showToast("阶段已添加", "success");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function saveOrder() {
  await apiFetch(`/api/sessions/${props.sessionId}/stages/reorder`, {
    method: "POST",
    body: JSON.stringify({ stageIds: localStages.value.map((s) => s.id) }),
  });
  emit("refresh");
}

function onDrop(targetIdx) {
  if (dragIdx.value === null || dragIdx.value === targetIdx) return;
  const arr = [...localStages.value];
  const [moved] = arr.splice(dragIdx.value, 1);
  arr.splice(targetIdx, 0, moved);
  localStages.value = arr;
  dragIdx.value = null;
  saveOrder();
}

function moveStage(idx, dir) {
  const next = idx + dir;
  if (next < 0 || next >= localStages.value.length) return;
  const arr = [...localStages.value];
  [arr[idx], arr[next]] = [arr[next], arr[idx]];
  localStages.value = arr;
  saveOrder();
}

async function saveMatchScore(st, field, event) {
  try {
    await apiFetch(`/api/sessions/${props.sessionId}/stages/${st.id}`, {
      method: "PATCH",
      body: JSON.stringify({ [field]: matchPoints(event.target.value, st[field]) }),
    });
    showToast("分值已保存", "success");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteStage(id) {
  await apiFetch(`/api/sessions/${props.sessionId}/stages/${id}`, { method: "DELETE" });
  showToast("已删除阶段", "info");
  emit("refresh");
}
</script>
