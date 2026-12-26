<template>
  <div class="space-y-5 text-xs">
    <!-- Top Actions: Manual Add & Desktop CSV/Excel Import -->
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-sm font-bold text-white">参会人名单管理与电脑端批量导入</h3>
          <p class="text-slate-400 mt-0.5">支持序号（供主持人快速定位加分）、员工工号/学号（区分重名）、参会状态（停用/封禁后无法参与互动）</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button @click="downloadTemplate" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold">
            ⬇ 下载 CSV 模板
          </button>
          <button @click="showImporter = !showImporter" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
            {{ showImporter ? "收起导入" : "📥 批量导入员工 / 同学名单" }}
          </button>
        </div>
      </div>

      <!-- Desktop Batch Importer (CSV File or Excel TSV Paste) -->
      <div v-if="showImporter" class="p-4 rounded-xl bg-slate-950 border border-indigo-500/40 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="font-bold text-indigo-300">支持上传 CSV 文件，或直接从 Excel 复制整块表格粘贴到下方</div>
          <label class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 font-bold cursor-pointer">
            📂 选择本地 CSV / TXT 文件
            <input type="file" accept=".csv,.txt,.tsv" class="hidden" @change="onCsvFile" />
          </label>
        </div>
        <div class="text-[11px] text-slate-400 font-mono">
          列顺序（可带表头）：序号(留空自动生成), 姓名*, 工号/学号, 分组(自动建组), 手机号, 登录用户名(可选), 初始密码(默认123456), 初始积分, 状态(有效/停用/封禁)
        </div>
        <textarea
          v-model="csvText"
          rows="5"
          placeholder="序号,姓名,工号,分组,手机号,用户名,初始密码,初始积分,状态
1,张三,E001,组1,13800138001,zhangsan,123456,50,有效
2,李四,E002,组2,13800138002,lisi,123456,30,有效
,张三,E003,组1,13800138003,zhangsan2,123456,20,有效"
          class="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
        ></textarea>
        <div class="flex items-center justify-between">
          <span v-if="importReport" class="text-emerald-300 font-bold">
            导入结果：总 {{ importReport.totalCount }} 条 · 成功 {{ importReport.successCount }} 条 · 失败 {{ importReport.failedCount }} 条
          </span>
          <span v-else class="text-slate-500">如填写了工号或用户名，将自动生成可登录账号（默认已通过审核）</span>
          <button @click="runImport" :disabled="importing" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold">
            {{ importing ? "导入中..." : "开始导入名单" }}
          </button>
        </div>
      </div>

      <!-- Quick Manual Add Row -->
      <div class="grid grid-cols-2 md:grid-cols-7 gap-2 pt-2 border-t border-slate-800">
        <input v-model="addForm.seq_no" type="number" min="1" placeholder="序号(留空自动)" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white" />
        <input v-model="addForm.nickname" placeholder="姓名 / 昵称*" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white" />
        <input v-model="addForm.employee_no" placeholder="工号 / 学号" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white" />
        <select v-model="addForm.group_id" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white">
          <option value="">不分组</option>
          <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }}</option>
        </select>
        <input v-model.number="addForm.total_score" type="number" min="0" placeholder="初始积分" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white" />
        <select v-model="addForm.status" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white">
          <option value="active">有效</option>
          <option value="inactive">停用</option>
          <option value="banned">封禁</option>
        </select>
        <button @click="addOne" class="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">+ 添加参会人</button>
      </div>
    </div>

    <!-- Filter Bar + Participant Table -->
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <input v-model="search" placeholder="搜索序号 / 姓名 / 工号..." class="w-56 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white" />
          <select v-model="statusFilter" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white">
            <option value="all">全部状态 ({{ participants.length }})</option>
            <option value="active">有效 ({{ countBy('active') }})</option>
            <option value="inactive">停用 ({{ countBy('inactive') }})</option>
            <option value="banned">封禁 ({{ countBy('banned') }})</option>
          </select>
        </div>
        <span class="text-slate-400">修改序号、工号、分组或状态后自动保存并实时生效</span>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-800 text-slate-400 text-[11px]">
              <th class="py-2 px-2 w-20">序号</th>
              <th class="py-2 px-2">参会人</th>
              <th class="py-2 px-2 w-32">工号 / 学号</th>
              <th class="py-2 px-2 w-36">分组</th>
              <th class="py-2 px-2 w-24">积分</th>
              <th class="py-2 px-2 w-28">状态</th>
              <th class="py-2 px-2 w-16 text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in filtered" :key="p.id" class="border-b border-slate-800/60 hover:bg-slate-800/40">
              <td class="py-2 px-2">
                <input
                  :value="p.seq_no"
                  type="number"
                  min="1"
                  @change="(e) => patchParticipant(p.id, { seq_no: e.target.value })"
                  class="w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 font-mono font-bold text-amber-300 text-center"
                />
              </td>
              <td class="py-2 px-2">
                <div class="flex items-center gap-2">
                  <AvatarBadge :photo="p.photo_now_path" :avatar="p.avatar" :name="p.nickname" size="sm" />
                  <div>
                    <div class="font-bold text-white flex items-center gap-1.5">
                      {{ p.nickname }}
                      <span v-if="p.is_virtual" class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]">虚拟</span>
                    </div>
                  </div>
                </div>
              </td>
              <td class="py-2 px-2">
                <input
                  :value="p.employee_no"
                  placeholder="无"
                  @change="(e) => patchParticipant(p.id, { employee_no: e.target.value })"
                  class="w-28 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 font-mono text-slate-200"
                />
              </td>
              <td class="py-2 px-2">
                <select
                  :value="p.group_id || ''"
                  @change="(e) => patchParticipant(p.id, { group_id: e.target.value || null })"
                  class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                >
                  <option value="">未分组</option>
                  <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }}</option>
                </select>
              </td>
              <td class="py-2 px-2">
                <input
                  :value="p.total_score"
                  type="number"
                  min="0"
                  @change="(e) => patchParticipant(p.id, { total_score: Number(e.target.value) })"
                  class="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 font-mono font-bold text-emerald-400"
                />
              </td>
              <td class="py-2 px-2">
                <select
                  :value="p.status"
                  @change="(e) => patchParticipant(p.id, { status: e.target.value })"
                  class="w-full rounded-lg px-2 py-1 font-bold border"
                  :class="statusSelectClass(p.status)"
                >
                  <option value="active">有效</option>
                  <option value="inactive">停用</option>
                  <option value="banned">封禁</option>
                </select>
              </td>
              <td class="py-2 px-2 text-right space-x-2 whitespace-nowrap">
                <button @click="openLedger(p)" class="text-sky-400 hover:text-sky-300 font-bold">明细</button>
                <button @click="removeParticipant(p.id)" class="text-rose-400 hover:text-rose-300 font-bold">删除</button>
              </td>
            </tr>
            <tr v-if="!filtered.length">
              <td colspan="7" class="py-8 text-center text-slate-500">暂无匹配的参会人记录</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Participant Score Ledger Modal -->
    <div v-if="ledgerModal.open" class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" @click.self="ledgerModal.open = false">
      <div class="bg-[#131B2B] border border-slate-700 rounded-2xl max-w-lg w-full max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
        <div class="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div>
            <div class="text-sm font-black text-white">
              积分明细 · {{ ledgerModal.participant?.nickname }}
              <span v-if="ledgerModal.participant?.seq_no" class="text-amber-300 font-mono">#{{ ledgerModal.participant.seq_no }}</span>
            </div>
            <div class="text-[11px] text-slate-400">当前总分：{{ ledgerModal.participant?.total_score ?? 0 }} 分</div>
          </div>
          <button @click="ledgerModal.open = false" class="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold">关闭</button>
        </div>
        <div class="flex-1 overflow-y-auto p-4 space-y-2">
          <div v-if="ledgerModal.loading" class="py-8 text-center text-slate-400">加载积分流水中...</div>
          <div v-else-if="!ledgerModal.entries.length" class="py-8 text-center text-slate-500">暂无积分变动记录</div>
          <div
            v-for="item in ledgerModal.entries"
            :key="item.id"
            class="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3"
          >
            <div class="min-w-0">
              <div class="font-bold text-white break-words">{{ item.reason }}</div>
              <div class="text-[11px] text-slate-400 mt-0.5">{{ item.created_at }} · 余额 {{ item.balance_after }} 分</div>
            </div>
            <span
              class="text-sm font-black font-mono shrink-0"
              :class="item.delta >= 0 ? 'text-emerald-400' : 'text-rose-400'"
            >
              {{ item.delta >= 0 ? `+${item.delta}` : item.delta }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from "vue";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";
import AvatarBadge from "@shared/components/AvatarBadge.vue";

const props = defineProps({
  sessionId: { type: String, required: true },
  participants: { type: Array, default: () => [] },
  groups: { type: Array, default: () => [] },
});
const emit = defineEmits(["refresh"]);

const showImporter = ref(false);
const csvText = ref("");
const importing = ref(false);
const importReport = ref(null);
const search = ref("");
const statusFilter = ref("all");
const ledgerModal = reactive({ open: false, loading: false, participant: null, entries: [] });

async function openLedger(p) {
  ledgerModal.open = true;
  ledgerModal.loading = true;
  ledgerModal.participant = p;
  ledgerModal.entries = [];
  try {
    const res = await apiFetch(`/api/sessions/${props.sessionId}/participants/${p.id}/ledger`);
    ledgerModal.entries = res.entries || [];
    if (res.participant) ledgerModal.participant = res.participant;
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    ledgerModal.loading = false;
  }
}

const addForm = reactive({
  seq_no: "",
  nickname: "",
  employee_no: "",
  group_id: "",
  total_score: 0,
  status: "active",
});

function countBy(st) {
  return props.participants.filter((p) => p.status === st).length;
}

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return props.participants.filter((p) => {
    if (statusFilter.value !== "all" && p.status !== statusFilter.value) return false;
    if (!q) return true;
    return (
      String(p.seq_no || "").includes(q) ||
      (p.nickname || "").toLowerCase().includes(q) ||
      (p.employee_no || "").toLowerCase().includes(q)
    );
  });
});

function statusSelectClass(st) {
  if (st === "active") return "bg-emerald-500/15 border-emerald-500/40 text-emerald-300";
  if (st === "inactive") return "bg-amber-500/15 border-amber-500/40 text-amber-300";
  return "bg-rose-500/15 border-rose-500/40 text-rose-300";
}

function downloadTemplate() {
  const bom = "\uFEFF";
  const content = [
    "序号,姓名,工号,分组,手机号,用户名,初始密码,初始积分,状态",
    "1,张三,E001,组1,13800000001,zhangsan,123456,50,有效",
    "2,李四,E002,组2,13800000002,lisi,123456,30,有效",
    "3,张三,E003,组3,13800000003,zhangsan_2,123456,20,有效",
    "4,王五,E004,组1,13800000004,wangwu,123456,0,停用",
  ].join("\n");
  const blob = new Blob([bom + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "partylive-participants-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

async function onCsvFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  csvText.value = await file.text();
  showToast(`已读取文件「${file.name}」，点击「开始导入名单」即可入库`, "info");
}

async function runImport() {
  if (!csvText.value.trim()) return showToast("请先上传 CSV 文件或粘贴表格内容", "warn");
  importing.value = true;
  try {
    const res = await apiFetch(`/api/sessions/${props.sessionId}/participants/import`, {
      method: "POST",
      body: JSON.stringify({ csvText: csvText.value }),
    });
    importReport.value = res;
    showToast(`批量导入完成：成功 ${res.successCount} 条`, "success");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    importing.value = false;
  }
}

async function addOne() {
  if (!addForm.nickname.trim()) return showToast("请填写姓名/昵称", "warn");
  try {
    await apiFetch(`/api/sessions/${props.sessionId}/participants`, {
      method: "POST",
      body: JSON.stringify(addForm),
    });
    addForm.seq_no = "";
    addForm.nickname = "";
    addForm.employee_no = "";
    addForm.total_score = 0;
    showToast("已添加参会人", "success");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function patchParticipant(id, body) {
  try {
    await apiFetch(`/api/sessions/${props.sessionId}/participants/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    showToast("参会人信息已更新", "success");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
    emit("refresh");
  }
}

async function removeParticipant(id) {
  await apiFetch(`/api/sessions/${props.sessionId}/participants/${id}`, { method: "DELETE" });
  showToast("已移除参会人", "info");
  emit("refresh");
}
</script>
