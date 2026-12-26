<template>
  <div
    class="bg-slate-900 border rounded-2xl p-4 space-y-3"
    :class="errorMsg ? 'border-rose-500/60' : confirmedDataUrl ? 'border-emerald-500/50' : rawImgSrc ? 'border-amber-500/50' : 'border-slate-800'"
  >
    <!-- Hidden shared file input -->
    <input
      ref="fileInputRef"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      class="hidden"
      @change="onFile"
    />

    <!-- Header Row (Clean title + status only, no upload button cramped on top right) -->
    <div>
      <div class="text-sm font-black text-white flex items-center gap-1.5 flex-wrap">
        <span>{{ label }}</span>
        <span v-if="required" class="text-rose-400">*</span>
        <span v-else class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] font-semibold">选填</span>
        <span v-if="confirmedDataUrl" class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
          已就绪
        </span>
        <span v-else-if="rawImgSrc" class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
          调整构图中
        </span>
        <span v-else-if="existingUrl" class="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold">
          已上传
        </span>
      </div>
      <p class="text-[11px] text-slate-400 mt-1 leading-relaxed">{{ hint }}</p>
    </div>

    <!-- Error Notice -->
    <div v-if="errorMsg" class="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 font-semibold">
      ⚠️ {{ errorMsg }}
    </div>

    <!-- STATE 1: Direct Large Interactive 1:1 Cropper Frame right after upload -->
    <div v-if="rawImgSrc && mode === 'cropping'" class="flex flex-col items-center gap-3">
      <div class="text-[11px] text-amber-300 font-semibold self-start">
        拖动图片调整人脸位置，滑块缩放，满意后点「确认使用」
      </div>
      <div
        class="w-full max-w-[320px] aspect-square rounded-2xl border-2 border-indigo-400 bg-slate-950 overflow-hidden relative cursor-move touch-none shadow-2xl"
        @pointerdown="startDrag"
        @pointermove="onDrag"
        @pointerup="endDrag"
        @pointercancel="endDrag"
      >
        <canvas ref="previewCanvas" width="360" height="360" class="w-full h-full"></canvas>
        <!-- Rule-of-thirds crop guide lines -->
        <div class="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
          <div class="border-r border-b border-white/20"></div>
          <div class="border-r border-b border-white/20"></div>
          <div class="border-b border-white/20"></div>
          <div class="border-r border-b border-white/20"></div>
          <div class="border-r border-b border-white/20"></div>
          <div class="border-b border-white/20"></div>
          <div class="border-r border-white/20"></div>
          <div class="border-r border-white/20"></div>
          <div></div>
        </div>
      </div>

      <label class="w-full flex items-center gap-2.5 text-xs text-slate-300">
        <span class="shrink-0">缩放</span>
        <input v-model.number="zoom" type="range" min="1" :max="maxZoom" step="0.05" class="flex-1 accent-indigo-500" @input="renderCropCanvas" />
        <span class="w-10 text-right font-mono text-slate-400">{{ zoom.toFixed(1) }}x</span>
      </label>

      <div class="w-full flex gap-2">
        <button
          type="button"
          @click="triggerFilePicker"
          class="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold whitespace-nowrap"
        >
          重选照片
        </button>
        <button
          v-if="!required"
          type="button"
          @click="clearPhoto"
          class="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-semibold whitespace-nowrap"
        >
          移除
        </button>
        <button
          type="button"
          @click="confirmCrop"
          class="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
        >
          ✅ 确认使用
        </button>
      </div>
    </div>

    <!-- STATE 2: Confirmed Preview + Bottom Action Bar -->
    <div v-else-if="confirmedDataUrl && mode === 'confirmed'" class="space-y-3">
      <div class="flex items-center gap-3.5">
        <img
          :src="confirmedDataUrl"
          alt="已选照片"
          class="w-24 h-24 rounded-2xl object-cover border-2 border-emerald-400/70 shrink-0 shadow-lg"
        />
        <div class="flex-1 min-w-0 space-y-1">
          <div class="text-xs font-bold text-emerald-300">照片已准备好</div>
          <div class="text-[11px] text-slate-400">可点击下方按钮重新调整构图或更换照片</div>
        </div>
      </div>

      <div class="flex items-center gap-2 pt-1">
        <button
          type="button"
          @click="triggerFilePicker"
          class="flex-1 py-2.5 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-bold"
        >
          重新上传
        </button>
        <button
          type="button"
          @click="enterCropMode"
          class="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-indigo-300 text-xs font-bold"
        >
          调整构图
        </button>
        <button
          v-if="!required"
          type="button"
          @click="clearPhoto"
          class="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-semibold"
        >
          移除
        </button>
      </div>
    </div>

    <!-- STATE 2b: Existing server photo preview (for profile edit mode) -->
    <div v-else-if="existingUrl && mode === 'empty'" class="space-y-3">
      <div class="flex items-center gap-3.5">
        <img
          :src="withBase(existingUrl)"
          alt="当前照片"
          class="w-24 h-24 rounded-2xl object-cover border-2 border-sky-400/60 shrink-0 shadow-lg"
        />
        <div class="flex-1 min-w-0 space-y-1">
          <div class="text-xs font-bold text-sky-300">当前已保存照片</div>
          <div class="text-[11px] text-slate-400">无需修改可直接保留，或点击下方更换</div>
        </div>
      </div>

      <div class="flex items-center gap-2 pt-1">
        <button
          type="button"
          @click="triggerFilePicker"
          class="flex-1 py-2.5 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-bold"
        >
          更换照片
        </button>
        <button
          v-if="!required"
          type="button"
          @click="removeExisting"
          class="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-semibold"
        >
          移除
        </button>
      </div>
    </div>

    <!-- STATE 0: Whole Clickable Upload Area (Button integrated below) -->
    <button
      v-else
      type="button"
      @click="triggerFilePicker"
      class="w-full py-7 px-4 text-center border-2 border-dashed border-slate-700 hover:border-indigo-500/80 hover:bg-indigo-500/5 active:scale-[0.99] rounded-xl transition flex flex-col items-center justify-center gap-2 cursor-pointer"
    >
      <div class="w-11 h-11 rounded-full bg-indigo-500/15 border border-indigo-500/35 flex items-center justify-center text-xl">
        📷
      </div>
      <div class="text-xs font-bold text-slate-200">{{ placeholder }}</div>
      <div class="text-[11px] text-slate-400">请上传清晰度足够的照片（分辨率不低于 {{ minSize }}×{{ minSize }}）</div>
      <span class="mt-1 inline-flex items-center px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold">
        选择照片
      </span>
    </button>
  </div>
</template>

<script setup>
import { nextTick, ref } from "vue";
import { showToast } from "@shared/toast.js";
import { withBase } from "@shared/basePath.js";

const props = defineProps({
  label: { type: String, required: true },
  hint: { type: String, default: "" },
  placeholder: { type: String, default: "点击此处上传照片" },
  minSize: { type: Number, default: 512 },
  outputSize: { type: Number, default: 512 },
  required: { type: Boolean, default: true },
  forbidSignature: { type: String, default: "" },
  existingUrl: { type: String, default: "" },
});

const emit = defineEmits(["cropped", "signature", "remove-existing"]);

const fileInputRef = ref(null);
const previewCanvas = ref(null);
const rawImgSrc = ref("");
const confirmedDataUrl = ref("");
const mode = ref("empty"); // empty | cropping | confirmed
const origDims = ref(null);
const errorMsg = ref("");
const zoom = ref(1);
const maxZoom = ref(2.5);
const offsetX = ref(0);
const offsetY = ref(0);

let imgObj = null;
let dragging = false;
let lastX = 0;
let lastY = 0;

function triggerFilePicker() {
  if (fileInputRef.value) {
    fileInputRef.value.value = "";
    fileInputRef.value.click();
  }
}

function computeSignature(dataUrl, w, h) {
  return `${w}x${h}:${dataUrl.length}:${dataUrl.slice(0, 80)}:${dataUrl.slice(-80)}`;
}

function clearPhoto() {
  rawImgSrc.value = "";
  confirmedDataUrl.value = "";
  origDims.value = null;
  errorMsg.value = "";
  mode.value = "empty";
  imgObj = null;
  if (fileInputRef.value) fileInputRef.value.value = "";
  emit("cropped", "");
  emit("signature", "");
}

function removeExisting() {
  clearPhoto();
  emit("remove-existing");
}

function onFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  errorMsg.value = "";
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result);
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth < props.minSize || img.naturalHeight < props.minSize) {
        const msg = `照片清晰度不足（当前 ${img.naturalWidth}×${img.naturalHeight}），请上传至少 ${props.minSize}×${props.minSize} 的清晰照片`;
        clearPhoto();
        errorMsg.value = msg;
        showToast(msg, "error", 3600);
        return;
      }

      const sig = computeSignature(dataUrl, img.naturalWidth, img.naturalHeight);
      if (props.forbidSignature && sig === props.forbidSignature) {
        const msg = "照片2 不能与照片1 相同，请更换一张不同的照片";
        clearPhoto();
        errorMsg.value = msg;
        showToast(msg, "error", 3600);
        return;
      }

      imgObj = img;
      rawImgSrc.value = dataUrl;
      confirmedDataUrl.value = "";
      origDims.value = { width: img.naturalWidth, height: img.naturalHeight };
      const minSide = Math.min(img.naturalWidth, img.naturalHeight);
      maxZoom.value = Math.max(1.2, Math.min(3, Math.round((minSide / props.outputSize) * 10) / 10));
      zoom.value = 1;
      offsetX.value = 0;
      offsetY.value = 0;
      // Directly enter interactive cropper frame right after upload
      mode.value = "cropping";
      emit("cropped", "");
      emit("signature", sig);
      nextTick(() => renderCropCanvas());
    };
    img.onerror = () => {
      clearPhoto();
      errorMsg.value = "无法读取该图片文件，请更换 JPG/PNG/WebP 图片";
      showToast(errorMsg.value, "error", 3200);
    };
    img.src = dataUrl;
  };
  reader.readAsDataURL(file);
}

function enterCropMode() {
  mode.value = "cropping";
  nextTick(() => renderCropCanvas());
}

function drawToCanvas(canvas, size) {
  if (!canvas || !imgObj) return;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, size, size);

  const scaleBase = Math.max(size / imgObj.naturalWidth, size / imgObj.naturalHeight);
  const s = scaleBase * zoom.value;
  const dw = imgObj.naturalWidth * s;
  const dh = imgObj.naturalHeight * s;

  const maxPanX = Math.max(0, (dw - size) / 2);
  const maxPanY = Math.max(0, (dh - size) / 2);
  const scaledPanX = Math.max(-maxPanX, Math.min(maxPanX, offsetX.value * (size / 360)));
  const scaledPanY = Math.max(-maxPanY, Math.min(maxPanY, offsetY.value * (size / 360)));

  const dx = (size - dw) / 2 + scaledPanX;
  const dy = (size - dh) / 2 + scaledPanY;
  ctx.drawImage(imgObj, dx, dy, dw, dh);
}

function renderCropCanvas() {
  drawToCanvas(previewCanvas.value, 360);
}

function confirmCrop() {
  if (!imgObj) return;
  const out = document.createElement("canvas");
  out.width = props.outputSize;
  out.height = props.outputSize;
  drawToCanvas(out, props.outputSize);
  confirmedDataUrl.value = out.toDataURL("image/jpeg", 0.88);
  mode.value = "confirmed";
  emit("cropped", confirmedDataUrl.value);
  showToast("照片构图已确认", "success");
}

function startDrag(e) {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  e.currentTarget.setPointerCapture?.(e.pointerId);
}
function onDrag(e) {
  if (!dragging) return;
  offsetX.value += e.clientX - lastX;
  offsetY.value += e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  renderCropCanvas();
}
function endDrag() {
  dragging = false;
}

defineExpose({
  hasUnconfirmedImage: () => !!rawImgSrc.value && !confirmedDataUrl.value,
  reset: clearPhoto,
});
</script>
