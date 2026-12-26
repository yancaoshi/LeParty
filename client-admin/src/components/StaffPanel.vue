<template>
  <div class="space-y-5 text-xs">
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div>
        <h3 class="text-sm font-bold text-white">管理员与主持人账号管理（`admin_user`）</h3>
        <p class="text-slate-400 mt-0.5">区分「管理端」与「主持人端」登录权限；若某人既是参会者又是主持人，可将其关联到对应的参会注册账号。</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-6 gap-2">
        <input v-model="form.username" placeholder="登录账号*" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <input v-model="form.password" type="password" placeholder="初始密码(≥4位)*" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <input v-model="form.displayName" placeholder="显示名称*" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
        <select v-model="form.role" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
          <option value="host">主持人（仅主持人端）</option>
          <option value="admin">管理员（仅管理端）</option>
          <option value="admin_host">管理员 + 主持人</option>
        </select>
        <select v-model="form.linkedRegistrantId" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
          <option value="">不关联参会账号</option>
          <option v-for="r in registrants" :key="r.id" :value="r.id">关联：{{ r.name }} {{ r.employee_no ? `(${r.employee_no})` : "" }}</option>
        </select>
        <button @click="createStaff" class="py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold">+ 新建账号</button>
      </div>
    </div>

    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
      <div v-for="u in staffList" :key="u.id" class="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-0.5">
          <div class="font-bold text-white text-sm flex items-center gap-2">
            {{ u.display_name }}
            <span class="text-xs font-mono text-slate-400">@{{ u.username }}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold" :class="roleBadge(u.role)">{{ roleLabel(u.role) }}</span>
            <span v-if="u.status !== 'active'" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300">已停用</span>
          </div>
          <div class="text-slate-400">
            <span v-if="u.linked_registrant_name">已关联参会身份：{{ u.linked_registrant_name }} {{ u.linked_employee_no ? `(${u.linked_employee_no})` : "" }}</span>
            <span v-else>未关联参会者身份</span>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select :value="u.role" @change="(e) => updateStaff(u.id, { role: e.target.value })" class="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white">
            <option value="host">仅主持人</option>
            <option value="admin">仅管理员</option>
            <option value="admin_host">管理员+主持人</option>
          </select>
          <select :value="u.linked_registrant_id || ''" @change="(e) => updateStaff(u.id, { linkedRegistrantId: e.target.value || null })" class="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white max-w-[170px]">
            <option value="">不关联参会人</option>
            <option v-for="r in registrants" :key="r.id" :value="r.id">{{ r.name }} ({{ r.username }})</option>
          </select>
          <button
            @click="updateStaff(u.id, { status: u.status === 'active' ? 'disabled' : 'active' })"
            class="px-3 py-1 rounded-lg font-bold"
            :class="u.status === 'active' ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-600 text-white'"
          >
            {{ u.status === "active" ? "停用" : "启用" }}
          </button>
          <button @click="deleteStaff(u.id)" class="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 font-bold">删除</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from "vue";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";

defineProps({
  registrants: { type: Array, default: () => [] },
});

const staffList = ref([]);
const form = reactive({
  username: "",
  password: "",
  displayName: "",
  role: "host",
  linkedRegistrantId: "",
});

function roleLabel(r) {
  return { admin: "管理员", host: "主持人", admin_host: "管理员 + 主持人" }[r] || r;
}

function roleBadge(r) {
  if (r === "admin_host") return "bg-amber-500/20 text-amber-300";
  if (r === "admin") return "bg-indigo-500/20 text-indigo-300";
  return "bg-emerald-500/20 text-emerald-300";
}

async function loadStaff() {
  const res = await apiFetch("/api/staff");
  staffList.value = res.staff || [];
}

async function createStaff() {
  try {
    await apiFetch("/api/staff", { method: "POST", body: JSON.stringify(form) });
    form.username = "";
    form.password = "";
    form.displayName = "";
    form.linkedRegistrantId = "";
    showToast("账号已创建", "success");
    await loadStaff();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function updateStaff(id, patch) {
  try {
    await apiFetch(`/api/staff/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
    showToast("账号已更新", "success");
    await loadStaff();
  } catch (err) {
    showToast(err.message, "error");
    await loadStaff();
  }
}

async function deleteStaff(id) {
  try {
    await apiFetch(`/api/staff/${id}`, { method: "DELETE" });
    showToast("账号已删除", "info");
    await loadStaff();
  } catch (err) {
    showToast(err.message, "error");
  }
}

onMounted(loadStaff);
</script>
