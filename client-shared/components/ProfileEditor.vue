<template>
  <div class="space-y-4 text-sm">
    <!-- Status Banner -->
    <div
      class="p-3.5 rounded-xl border flex items-center justify-between gap-2"
      :class="statusBannerClass"
    >
      <div class="min-w-0">
        <div class="text-sm font-bold truncate">{{ form.name || form.username }}</div>
        <div class="text-xs opacity-85 mt-0.5">{{ statusSubtitle }}</div>
      </div>
      <span class="px-2.5 py-1 rounded-full text-xs font-bold shrink-0" :class="statusPillClass">
        {{ statusLabel }}
      </span>
    </div>

    <!-- Real Info -->
    <div class="bg-[#11182B] border border-[#253352] rounded-2xl p-4 space-y-4">
      <div class="text-base font-black text-[#F3F5FB]">真实信息</div>
      <div>
        <label for="pe-note" class="text-[#C7D2E7] block mb-1.5 text-sm font-semibold">班级 / 宿舍 / 部门（选填）</label>
        <input
          id="pe-note"
          name="organization"
          v-model="form.note"
          autocomplete="organization"
          placeholder="例如：高三2班 / 4栋302 / 研发部…"
          class="lp-input w-full border rounded-xl px-4 py-3 text-base"
        />
      </div>
      <div>
        <label for="pe-name" class="text-[#C7D2E7] block mb-1.5 text-sm font-semibold">真实姓名*</label>
        <input
          id="pe-name"
          name="name"
          v-model="form.name"
          autocomplete="name"
          placeholder="例如：林晓…"
          class="lp-input w-full border rounded-xl px-4 py-3 text-base"
        />
      </div>
      <div>
        <label for="pe-empno" class="text-[#C7D2E7] block mb-1.5 text-sm font-semibold">学号 / 工号（选填，填写时需唯一）</label>
        <input
          id="pe-empno"
          name="employeeNo"
          v-model="form.employeeNo"
          autocomplete="off"
          spellcheck="false"
          placeholder="例如：学号 101 或 工号 E001…"
          @input="onEmpNoInput"
          @blur="checkEmpNo({ immediate: true })"
          class="lp-input w-full border rounded-xl px-4 py-3 text-base"
          :class="
            empNoStatus.state === 'error'
              ? '!border-rose-500'
              : empNoStatus.state === 'ok'
              ? '!border-emerald-400/70'
              : ''
          "
        />
        <div aria-live="polite">
          <div v-if="empNoStatus.state === 'ok'" class="text-xs text-emerald-400 mt-1.5 font-semibold">
            ✓ {{ empNoStatus.message }}
          </div>
          <div v-else-if="empNoStatus.state === 'error'" class="text-xs text-rose-400 mt-1.5 font-semibold">
            ⚠️ {{ empNoStatus.message }}
          </div>
        </div>
      </div>
    </div>

    <!-- Account Info -->
    <div class="bg-[#11182B] border border-[#253352] rounded-2xl p-4 space-y-4">
      <div class="text-base font-black text-[#F3F5FB]">账号信息</div>
      <div>
        <label for="pe-phone" class="text-[#C7D2E7] block mb-1.5 text-sm font-semibold">手机号*</label>
        <input
          id="pe-phone"
          name="tel"
          v-model="form.phone"
          type="tel"
          inputmode="numeric"
          autocomplete="tel"
          maxlength="11"
          @input="form.phone = form.phone.replace(/\D/g, '').slice(0, 11)"
          class="lp-input w-full border rounded-xl px-4 py-3 text-base"
        />
      </div>
      <div>
        <label for="pe-username" class="text-[#C7D2E7] block mb-1.5 text-sm font-semibold">用户名*</label>
        <input
          id="pe-username"
          name="username"
          v-model="form.username"
          autocomplete="username"
          spellcheck="false"
          @input="onUsernameInput"
          @blur="checkUsername({ immediate: true })"
          class="lp-input w-full border rounded-xl px-4 py-3 text-base"
          :class="
            usernameStatus.state === 'error'
              ? '!border-rose-500'
              : usernameStatus.state === 'ok'
              ? '!border-emerald-400/70'
              : ''
          "
        />
        <div aria-live="polite">
          <div v-if="usernameStatus.state === 'ok'" class="text-xs text-emerald-400 mt-1.5 font-semibold">
            ✓ {{ usernameStatus.message }}
          </div>
          <div v-else-if="usernameStatus.state === 'error'" class="text-xs text-rose-400 mt-1.5 font-semibold">
            ⚠️ {{ usernameStatus.message }}
          </div>
        </div>
      </div>
    </div>

    <!-- Photos -->
    <p class="px-1 text-sm text-[#98A6C2] leading-relaxed">照片1 和照片2 用于现场互动游戏（如照片配对、照片抢答）。缺少照片时，部分游戏可能无法参与。</p>
    <PhotoCropper
      ref="photo1Ref"
      label="照片1"
      hint="不更换将保留原照片。"
      placeholder="点击此处上传照片1"
      :min-size="512"
      :output-size="512"
      :required="photoRules.photo1"
      :existing-url="form.removePhotoNow ? '' : form.existingPhotoNow"
      :forbid-signature="photo2Sig"
      @cropped="(url) => { form.photoNowDataUrl = url; if (url) form.removePhotoNow = false; }"
      @signature="(sig) => (photo1Sig = sig)"
      @remove-existing="() => { form.removePhotoNow = true; form.photoNowDataUrl = ''; }"
    />
    <PhotoCropper
      ref="photo2Ref"
      label="照片2"
      hint="不能与照片1 相同。不更换将保留原照片。"
      placeholder="点击此处上传照片2"
      :min-size="512"
      :output-size="512"
      :required="photoRules.photo2"
      :existing-url="form.removePhotoOld ? '' : form.existingPhotoOld"
      :forbid-signature="photo1Sig"
      @cropped="(url) => { form.photoOldDataUrl = url; if (url) form.removePhotoOld = false; }"
      @signature="(sig) => (photo2Sig = sig)"
      @remove-existing="() => { form.removePhotoOld = true; form.photoOldDataUrl = ''; }"
    />

    <!-- Optional Password Change -->
    <div class="bg-[#11182B] border border-[#253352] rounded-2xl p-4 space-y-3.5">
      <div class="text-base font-black text-[#F3F5FB]">修改密码（选填，留空则不改）</div>
      <input
        v-model="form.newPassword"
        type="password"
        autocomplete="new-password"
        placeholder="输入新密码（至少 4 位）…"
        class="lp-input w-full border rounded-xl px-4 py-3 text-base"
      />
      <input
        v-if="form.newPassword"
        v-model="form.confirmNewPassword"
        type="password"
        autocomplete="new-password"
        placeholder="再次输入新密码确认…"
        class="lp-input w-full border rounded-xl px-4 py-3 text-base"
        :class="
          form.confirmNewPassword && form.newPassword !== form.confirmNewPassword
            ? '!border-rose-500'
            : ''
        "
      />
      <div
        v-if="form.newPassword && form.confirmNewPassword && form.newPassword !== form.confirmNewPassword"
        aria-live="polite"
        class="text-xs text-rose-400 font-semibold"
      >
        ⚠️ 两次输入的新密码不一致
      </div>
    </div>

    <!-- Save Button -->
    <button
      type="button"
      @click="save"
      :disabled="saving"
      class="w-full min-h-[52px] py-3.5 rounded-xl lp-btn-primary disabled:opacity-50 font-black text-base"
    >
      {{ saving ? "保存中…" : "保存已报名资料" }}
    </button>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from "vue";
import { apiFetch } from "../socket.js";
import { showToast } from "../toast.js";
import PhotoCropper from "./PhotoCropper.vue";

const CHINA_PHONE_RE = /^1[3-9]\d{9}$/;

const props = defineProps({
  profileToken: { type: String, required: true },
  registrant: { type: Object, required: true },
});

const emit = defineEmits(["saved", "expired"]);

const saving = ref(false);
// 是否必填由管理员设置；取到之前按必填处理，避免误移除
const photoRules = ref({ photo1: true, photo2: true });
onMounted(async () => {
  try {
    photoRules.value = (await apiFetch("/api/registrations/branding")).photo_rules || photoRules.value;
  } catch { /* 服务端仍会校验 */ }
});
const photo1Ref = ref(null);
const photo2Ref = ref(null);
const photo1Sig = ref("");
const photo2Sig = ref("");

const form = reactive({
  phone: "",
  username: "",
  name: "",
  employeeNo: "",
  note: "",
  existingPhotoNow: "",
  existingPhotoOld: "",
  photoNowDataUrl: "",
  photoOldDataUrl: "",
  removePhotoOld: false,
  removePhotoNow: false,
  newPassword: "",
  confirmNewPassword: "",
});

const usernameStatus = reactive({ state: "idle", message: "" });
const empNoStatus = reactive({ state: "idle", message: "" });
let userTimer = null;
let userSeq = 0;
let empTimer = null;
let empSeq = 0;

function hydrate(reg) {
  if (!reg) return;
  form.phone = reg.phone || "";
  form.username = reg.username || "";
  form.name = reg.name || "";
  form.employeeNo = reg.employee_no || "";
  form.note = reg.note || "";
  form.existingPhotoNow = reg.photo_now_path || "";
  form.existingPhotoOld = reg.photo_old_path || "";
  form.photoNowDataUrl = "";
  form.photoOldDataUrl = "";
  form.removePhotoOld = false;
  form.removePhotoNow = false;
  form.newPassword = "";
  form.confirmNewPassword = "";
  usernameStatus.state = "idle";
  usernameStatus.message = "";
  empNoStatus.state = "idle";
  empNoStatus.message = "";
  photo1Sig.value = "";
  photo2Sig.value = "";
  photo1Ref.value?.reset();
  photo2Ref.value?.reset();
}

watch(() => props.registrant, (reg) => hydrate(reg), { immediate: true });

const statusLabel = computed(() => {
  const s = props.registrant?.admin_approval_status;
  if (s === "approved") return "已审核通过";
  if (s === "rejected") return "待重新核验";
  return "待审核";
});

const statusSubtitle = computed(() => {
  const s = props.registrant?.admin_approval_status;
  if (s === "approved") return "资料修改后将即时同步至现场";
  if (s === "rejected") return "修改并保存后将自动重新提交审核";
  return "可随时核对并修改你的报名资料与照片";
});

const statusBannerClass = computed(() => {
  const s = props.registrant?.admin_approval_status;
  if (s === "approved") return "bg-emerald-500/10 border-emerald-500/30 text-emerald-200";
  if (s === "rejected") return "bg-rose-500/10 border-rose-500/35 text-rose-200";
  return "bg-amber-500/10 border-amber-500/30 text-amber-200";
});

const statusPillClass = computed(() => {
  const s = props.registrant?.admin_approval_status;
  if (s === "approved") return "bg-emerald-500/20 text-emerald-300";
  if (s === "rejected") return "bg-rose-500/20 text-rose-300";
  return "bg-amber-500/20 text-amber-300";
});

function onUsernameInput() {
  if (userTimer) clearTimeout(userTimer);
  const clean = form.username.trim();
  if (!clean || clean.length < 2 || /\s/.test(clean)) {
    usernameStatus.state = "error";
    usernameStatus.message = !clean ? "请填写用户名" : /\s/.test(clean) ? "用户名不能包含空格" : "用户名至少需要 2 个字符";
    return;
  }
  userTimer = setTimeout(() => checkUsername({ immediate: true }), 350);
}

async function checkUsername({ immediate = false } = {}) {
  if (userTimer) clearTimeout(userTimer);
  const clean = form.username.trim();
  if (immediate && form.username !== clean) form.username = clean;
  if (!clean || clean.length < 2 || /\s/.test(clean)) {
    usernameStatus.state = "error";
    usernameStatus.message = !clean ? "请填写用户名" : /\s/.test(clean) ? "用户名不能包含空格" : "用户名至少需要 2 个字符";
    return false;
  }
  const seq = ++userSeq;
  try {
    const res = await apiFetch(
      `/api/registrations/check-username?username=${encodeURIComponent(clean)}&excludeId=${encodeURIComponent(props.registrant.id)}`
    );
    if (seq !== userSeq) return false;
    usernameStatus.state = res.available ? "ok" : "error";
    usernameStatus.message = res.message || (res.available ? "该用户名可以使用" : "该用户名已被注册");
    return !!res.available;
  } catch (e) {
    if (seq !== userSeq) return false;
    usernameStatus.state = "error";
    usernameStatus.message = e.message;
    return false;
  }
}

function onEmpNoInput() {
  if (empTimer) clearTimeout(empTimer);
  const clean = form.employeeNo.trim();
  if (!clean) {
    empNoStatus.state = "idle";
    empNoStatus.message = "";
    return;
  }
  if (/\s/.test(clean)) {
    empNoStatus.state = "error";
    empNoStatus.message = "学号 / 工号不能包含空格";
    return;
  }
  empTimer = setTimeout(() => checkEmpNo({ immediate: true }), 350);
}

async function checkEmpNo({ immediate = false } = {}) {
  if (empTimer) clearTimeout(empTimer);
  const clean = form.employeeNo.trim();
  if (immediate && form.employeeNo !== clean) form.employeeNo = clean;
  if (!clean) {
    empNoStatus.state = "idle";
    empNoStatus.message = "";
    return true;
  }
  if (/\s/.test(clean) || clean.length > 32) {
    empNoStatus.state = "error";
    empNoStatus.message = "学号 / 工号不能包含空格，且不超过 32 位";
    return false;
  }
  const seq = ++empSeq;
  try {
    const res = await apiFetch(
      `/api/registrations/check-employee-no?employeeNo=${encodeURIComponent(clean)}&excludeId=${encodeURIComponent(props.registrant.id)}`
    );
    if (seq !== empSeq) return false;
    empNoStatus.state = res.available ? "ok" : "error";
    empNoStatus.message = res.message || (res.available ? "该学号 / 工号可以使用" : "该学号 / 工号已被他人使用");
    return !!res.available;
  } catch (e) {
    if (seq !== empSeq) return false;
    empNoStatus.state = "error";
    empNoStatus.message = e.message;
    return false;
  }
}

async function save() {
  if (!CHINA_PHONE_RE.test(form.phone.trim())) {
    return showToast("请输入有效的 11 位中国大陆手机号", "warn");
  }
  if (!form.name.trim()) {
    return showToast("请填写真实姓名", "warn");
  }
  if (!(await checkUsername({ immediate: true }))) {
    return showToast(usernameStatus.message || "用户名不可用", "warn");
  }
  if (!(await checkEmpNo({ immediate: true }))) {
    return showToast(empNoStatus.message || "学号 / 工号重复", "warn");
  }
  if (photo1Ref.value?.hasUnconfirmedImage()) {
    return showToast("请先点击「确认使用」完成照片1的构图调整", "warn");
  }
  if (photo2Ref.value?.hasUnconfirmedImage()) {
    return showToast("照片2 尚未确认，请点击「确认使用」或「移除」", "warn");
  }
  if (form.newPassword) {
    if (form.newPassword.length < 4) return showToast("新密码至少 4 位", "warn");
    if (form.newPassword !== form.confirmNewPassword) return showToast("两次输入的新密码不一致", "warn");
  }

  saving.value = true;
  try {
    const res = await apiFetch("/api/registrations/profile", {
      method: "PUT",
      headers: { "x-profile-token": props.profileToken },
      body: JSON.stringify({
        phone: form.phone.trim(),
        username: form.username.trim(),
        name: form.name.trim(),
        employeeNo: form.employeeNo.trim(),
        note: form.note.trim(),
        newPassword: form.newPassword || "",
        photoNowDataUrl: form.photoNowDataUrl || "",
        photoOldDataUrl: form.photoOldDataUrl || "",
        removePhotoOld: form.removePhotoOld,
        removePhotoNow: form.removePhotoNow,
      }),
    });
    showToast("已报名资料修改成功！", "success");
    emit("saved", { profileToken: res.profileToken, registrant: res.registrant });
  } catch (e) {
    showToast(e.message, "error");
    if (e.status === 401) emit("expired");
  } finally {
    saving.value = false;
  }
}
</script>
