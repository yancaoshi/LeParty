<template>
  <div class="bg-slate-900 border border-indigo-500/40 rounded-2xl p-4 space-y-4 text-xs">
    <div class="flex items-center justify-between">
      <h4 class="text-sm font-bold text-white">批量导入题库</h4>
      <button type="button" @click="$emit('close')" class="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-bold">关闭</button>
    </div>

    <div class="space-y-1.5">
      <label for="qi-text" class="font-bold text-slate-200 block">1. 粘贴题目</label>
      <p class="text-slate-400">在 Excel / WPS 里按下面的列顺序填好，选中后复制，粘贴到这里。每行一题。</p>
      <p class="text-indigo-300 font-semibold">题干、选项A、选项B、选项C、选项D、正确答案、分值、时限秒、图片、音频</p>
      <textarea
        id="qi-text"
        v-model="text"
        rows="6"
        placeholder="这是哪里？	天坛	故宫	颐和园	长城	A	10	30	天坛.jpg"
        class="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-white font-mono"
      ></textarea>
    </div>

    <div class="space-y-1.5">
      <div class="font-bold text-slate-200">2. 选择图片和音频（没有可跳过）</div>
      <p class="text-slate-400">把表格里写到的文件全部选进来，按文件名自动对应。可以直接拖入整个文件夹。</p>
      <label
        @dragover.prevent="over = true"
        @dragleave="over = false"
        @drop.prevent="onDrop"
        class="flex flex-col items-center justify-center gap-1 min-h-24 rounded-xl border-2 border-dashed cursor-pointer text-slate-300"
        :class="over ? 'border-indigo-400 bg-indigo-500/10' : 'border-slate-700 bg-slate-950'"
      >
        <span class="font-bold">{{ files.length ? `已选 ${files.length} 个文件，点击或拖入可继续添加` : "点击选择，或把文件拖到这里" }}</span>
        <span class="text-slate-500">图片 JPG、PNG、WebP、GIF；音频 MP3、M4A、AAC、WAV、OGG；单个不超过 {{ MAX_MB }} MB</span>
        <input type="file" multiple :accept="ACCEPT" class="hidden" @change="onPick" />
      </label>
      <button v-if="files.length" type="button" @click="files = []" class="text-rose-300 font-semibold">清空已选文件</button>
    </div>

    <div v-if="questions" class="space-y-2">
      <div class="font-bold" :class="badCount || !questions.length ? 'text-rose-300' : 'text-emerald-300'">
        {{ !questions.length ? "没有识别到题目" : badCount ? `共 ${questions.length} 题，其中 ${badCount} 题有问题，改好后才能导入` : `共 ${questions.length} 题，检查通过` }}
      </div>
      <div v-if="unused.length" class="text-amber-300">有 {{ unused.length }} 个文件没有题目用到，不会上传：{{ unused.join("、") }}</div>
      <div class="max-h-80 overflow-auto rounded-xl border border-slate-800">
        <table class="w-full text-left">
          <thead class="sticky top-0 bg-slate-950 text-slate-400">
            <tr><th class="p-2">行</th><th class="p-2">题干</th><th class="p-2">题型</th><th class="p-2">答案</th><th class="p-2">素材</th><th class="p-2">检查结果</th></tr>
          </thead>
          <tbody>
            <tr v-for="q in questions" :key="q.line" class="border-t border-slate-800 align-top" :class="q.errors.length ? 'bg-rose-500/10' : ''">
              <td class="p-2 text-slate-500">{{ q.line }}</td>
              <td class="p-2 text-white font-semibold min-w-40">{{ q.title || "（空）" }}</td>
              <td class="p-2 text-slate-300 whitespace-nowrap">{{ TYPES[q.type] }}</td>
              <td class="p-2 text-slate-300">{{ answerText(q) }}</td>
              <td class="p-2 text-slate-300">{{ [q.image, q.audio].filter(Boolean).join("、") || "无" }}</td>
              <td class="p-2" :class="q.errors.length ? 'text-rose-300 font-semibold' : 'text-emerald-300'">{{ q.errors.join("；") || "通过" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="flex justify-end gap-2">
      <button type="button" @click="check" :disabled="busy" class="px-4 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white font-bold disabled:opacity-50">{{ questions ? "重新检查" : "检查题目" }}</button>
      <button type="button" @click="run" :disabled="busy || !ready" class="px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold disabled:opacity-40">{{ progress || (ready ? `导入 ${questions.length} 题` : "导入") }}</button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";

const props = defineProps({ sessionId: { type: String, required: true } });
const emit = defineEmits(["close", "imported"]);

const MAX_MB = 20;
const ACCEPT = ".jpg,.jpeg,.png,.webp,.gif,.mp3,.m4a,.aac,.wav,.ogg";
const MEDIA_RE = /\.(jpe?g|png|webp|gif|mp3|m4a|aac|wav|ogg)$/i;
const TYPES = { choice: "选择题", majority_choice: "多数派", fill_in_blank: "填空题" };

const text = ref("");
const files = ref([]);
const over = ref(false);
const busy = ref(false);
const progress = ref("");
const questions = ref(null); // 检查结果；内容或文件一改就作废
const unused = ref([]);
const badCount = computed(() => (questions.value || []).filter((q) => q.errors.length).length);
const ready = computed(() => !!questions.value?.length && !badCount.value);
watch([text, files], () => (questions.value = null));

const url = () => `/api/sessions/${props.sessionId}/stages/batch`;

function answerText(q) {
  if (q.type === "majority_choice") return "选的人最多";
  if (q.type === "choice") return `${q.correct} ${q.options.find((o) => o.id === q.correct)?.label || ""}`;
  try { return JSON.parse(q.correct).join(" / "); } catch { return ""; }
}

function add(list) {
  const media = list.filter((f) => MEDIA_RE.test(f.name) && !f.name.startsWith("."));
  const big = media.filter((f) => f.size > MAX_MB * 1024 * 1024);
  if (big.length) showToast(`超过 ${MAX_MB} MB，未加入：${big.map((f) => f.name).join("、")}`, "warn");
  // 同名的以后选的为准
  const map = new Map(files.value.map((f) => [f.name, f]));
  for (const f of media) if (!big.includes(f)) map.set(f.name, f);
  files.value = [...map.values()];
  if (list.length && !media.length) showToast("没有可用的图片或音频文件，题目请复制后粘贴到上方", "warn");
}
function onPick(e) {
  add([...e.target.files]);
  e.target.value = "";
}
async function onDrop(e) {
  over.value = false;
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  const plain = [...e.dataTransfer.files];
  if (!entries.length) return add(plain);
  const found = [];
  const walk = async (entry) => {
    if (entry.isFile) return found.push(await new Promise((ok, no) => entry.file(ok, no)));
    const reader = entry.createReader();
    // readEntries 每次最多返回 100 个，要读到空为止
    for (let batch; (batch = await new Promise((ok, no) => reader.readEntries(ok, no))).length; ) for (const x of batch) await walk(x);
  };
  try {
    for (const entry of entries) await walk(entry);
    add(found);
  } catch {
    showToast("读取文件夹失败，请改用点击选择", "error");
  }
}

async function check() {
  if (!text.value.trim()) return showToast("请先粘贴题目", "warn");
  busy.value = true;
  try {
    const res = await apiFetch(url(), { method: "POST", body: JSON.stringify({ tsvText: text.value, files: files.value.map((f) => f.name), dryRun: true }) });
    questions.value = res.questions;
    unused.value = res.unusedFiles;
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    busy.value = false;
  }
}

async function run() {
  busy.value = true;
  try {
    const needed = [...new Set(questions.value.flatMap((q) => [q.image, q.audio]).filter(Boolean))];
    const media = {};
    for (const [i, name] of needed.entries()) {
      progress.value = `上传素材 ${i + 1} / ${needed.length}`;
      const fd = new FormData();
      fd.append("file", files.value.find((f) => f.name === name));
      try {
        media[name] = (await apiFetch("/api/uploads", { method: "POST", body: fd })).url;
      } catch (err) {
        throw new Error(`${name}：${err.message}`);
      }
    }
    progress.value = "创建题目…";
    const res = await apiFetch(url(), { method: "POST", body: JSON.stringify({ tsvText: text.value, media }) });
    showToast(`已导入 ${res.createdCount} 题`, "success");
    emit("imported");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    busy.value = false;
    progress.value = "";
  }
}
</script>
