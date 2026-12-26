<template>
  <div class="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-sm font-black text-white">🏷️ 活动专属标志（Event Logo · 自动三规格压缩）</h3>
        <p class="text-slate-400 mt-0.5">
          用于本次聚会的报名页、观众登录页与大屏待机页展示；未上传时自动使用乐聚互动默认 APP 标志。
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button
          v-if="!currentLogo.isDefault"
          type="button"
          :disabled="busy"
          @click="resetToDefault"
          class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold disabled:opacity-50"
        >
          恢复默认 APP 标志
        </button>
        <label class="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
          <span>{{ busy ? "处理并上传中..." : "📤 上传活动标志图" }}</span>
          <input type="file" accept="image/png,image/webp,image/jpeg" class="hidden" :disabled="busy" @change="onFileSelect" />
        </label>
      </div>
    </div>

    <!-- Current Active Logo Preview + Spec Guide -->
    <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-4 rounded-2xl bg-[#090D1A] border border-slate-800">
      <div class="md:col-span-4 flex items-center gap-4">
        <div
          class="w-24 h-24 rounded-2xl border border-slate-700/80 flex items-center justify-center p-2 shrink-0 relative overflow-hidden"
          style="background: repeating-conic-gradient(#131b31 0% 25%, #0b1020 0% 50%) 50% / 14px 14px;"
        >
          <img :src="withBase(currentLogo.md)" alt="活动标志预览" class="w-full h-full object-contain drop-shadow" />
        </div>
        <div class="min-w-0 space-y-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              class="px-2 py-0.5 rounded-full text-[10px] font-bold"
              :class="currentLogo.isDefault ? 'bg-slate-800 text-slate-300' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'"
            >
              {{ currentLogo.isDefault ? "默认 APP 标志" : "已启用活动标志" }}
            </span>
          </div>
          <div class="font-bold text-white truncate">{{ currentLogo.label || "乐聚互动 · 默认应用标志" }}</div>
          <div v-if="currentLogo.meta" class="text-[11px] text-slate-400 space-y-0.5">
            <div>原图：{{ currentLogo.meta.width }}×{{ currentLogo.meta.height }}px · {{ currentLogo.meta.dpi ? `${currentLogo.meta.dpi} DPI` : "网页 72 DPI" }}</div>
            <div v-if="currentLogo.meta.variantBytes">
              Web 规格：128({{ fmtKb(currentLogo.meta.variantBytes.sm) }}) / 256({{ fmtKb(currentLogo.meta.variantBytes.md) }}) / 512({{ fmtKb(currentLogo.meta.variantBytes.lg) }})
            </div>
          </div>
        </div>
      </div>

      <div class="md:col-span-8 space-y-2 border-t md:border-t-0 md:border-l border-slate-800 pt-3 md:pt-0 md:pl-4">
        <div class="font-bold text-slate-200">上传规范（自动外围抠透明 + 生成 WebP 与老设备 PNG 兜底）</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-400">
          <div>• 格式：支持 <span class="text-sky-300 font-semibold">PNG / WebP / JPG</span>（非透明底自动抠去外围背景）</div>
          <div>• 像素：最低 <span class="text-sky-300 font-semibold">256×256</span>，大屏推荐 ≥ 512×512</div>
          <div>• DPI：至少 <span class="text-sky-300 font-semibold">72 DPI</span>（印刷级 300 DPI 自动兼容）</div>
          <div>• 兼容与流量：自动生成 <span class="text-emerald-300 font-semibold">128/256/512 WebP + PNG 兜底</span></div>
        </div>
      </div>
    </div>

    <!-- Live Inspection Result Banner -->
    <div v-if="report" class="p-3.5 rounded-xl border space-y-1.5" :class="report.ok ? 'bg-emerald-500/10 border-emerald-500/35' : 'bg-rose-500/10 border-rose-500/40'">
      <div class="font-bold flex items-center justify-between gap-2" :class="report.ok ? 'text-emerald-300' : 'text-rose-300'">
        <span>{{ report.ok ? "✅ 标志图检测通过并已保存（已生成 128 / 256 / 512 三规格）" : "❌ 图片未通过规范检测" }}</span>
        <span v-if="report.width" class="font-mono text-[11px]">
          {{ report.width }}×{{ report.height }}px · {{ report.dpi ? `${report.dpi} DPI` : "72 DPI" }} · {{ report.hasAlpha ? "含透明通道" : "无透明通道" }}
        </span>
      </div>
      <ul v-if="report.errors?.length" class="list-disc pl-4 text-rose-200 space-y-0.5">
        <li v-for="(err, idx) in report.errors" :key="'e-' + idx">{{ err }}</li>
      </ul>
      <ul v-if="report.warnings?.length" class="list-disc pl-4 text-amber-200 space-y-0.5">
        <li v-for="(w, idx) in report.warnings" :key="'w-' + idx">{{ w }}</li>
      </ul>
      <div v-if="report.ok && report.savedText" class="text-emerald-200 font-mono text-[11px]">
        {{ report.savedText }}
      </div>
    </div>

    <!-- Built-in Default Event Logo Preset (Single streamlined option) -->
    <div v-if="presets.length" class="space-y-2">
      <div class="text-slate-300 font-bold">内置默认活动徽章（已生成 128/256/512 WebP 及老设备 PNG 兜底）：</div>
      <div class="grid grid-cols-1 gap-3">
        <button
          v-for="p in presets"
          :key="p.key"
          type="button"
          :disabled="busy"
          @click="applyPreset(p.key)"
          class="p-3.5 rounded-2xl border text-left transition flex items-center gap-3.5 active:scale-[0.99] max-w-xl"
          :class="currentLogo.presetKey === p.key
            ? 'bg-indigo-600/20 border-indigo-400 shadow-lg'
            : 'bg-slate-950/90 border-slate-800 hover:border-slate-600'"
        >
          <div
            class="w-16 h-16 rounded-xl p-1.5 flex items-center justify-center shrink-0 border border-slate-800"
            style="background: #140812;"
          >
            <img :src="withBase(p.sm)" :alt="p.label" class="w-full h-full object-contain" />
          </div>
          <div class="min-w-0 flex-1 space-y-1">
            <div class="font-bold text-white leading-snug">{{ p.label }}</div>
            <div class="text-[11px] text-slate-400">{{ p.description }}</div>
            <div v-if="currentLogo.presetKey === p.key" class="text-[10px] font-black text-emerald-400">✓ 当前使用中</div>
            <div v-else class="text-[10px] font-bold text-indigo-300">点击一键启用</div>
          </div>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { apiFetch } from "@shared/socket.js";
import { showToast } from "@shared/toast.js";
import { withBase } from "@shared/basePath.js";

const props = defineProps({
  sessionId: { type: String, default: "" },
  endpoint: { type: String, default: "" },
  eventLogo: { type: Object, default: null },
});
const emit = defineEmits(["refresh"]);

const apiEndpoint = computed(() => props.endpoint || `/api/sessions/${props.sessionId}/event-logo`);

const presets = ref([]);
const busy = ref(false);
const report = ref(null);

const currentLogo = computed(() => {
  if (props.eventLogo && (props.eventLogo.sm || props.eventLogo.md || props.eventLogo.lg)) {
    return props.eventLogo;
  }
  return {
    sm: "/shared/assets/icons/icon-192.png",
    md: "/shared/assets/icons/icon-192.png",
    lg: "/shared/assets/icons/icon-512.png",
    isDefault: true,
    presetKey: "app-default",
    label: "乐聚互动 · 默认应用标志",
  };
});

function fmtKb(bytes) {
  if (!bytes) return "-";
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + "MB";
  return Math.max(1, Math.round(bytes / 1024)) + "KB";
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片解码失败，请确认文件未损坏"));
    img.src = src;
  });
}

// Multi-step halving resize for crisp downscaling of high-res emblems down to 512 / 256 / 128px
function buildSquareCanvas(img, targetPx) {
  let cur = document.createElement("canvas");
  const maxSide = Math.max(img.naturalWidth, img.naturalHeight);
  let curSize = maxSide;

  cur.width = curSize;
  cur.height = curSize;
  const ctx0 = cur.getContext("2d");
  ctx0.imageSmoothingEnabled = true;
  ctx0.imageSmoothingQuality = "high";
  const dx = Math.round((curSize - img.naturalWidth) / 2);
  const dy = Math.round((curSize - img.naturalHeight) / 2);
  ctx0.drawImage(img, dx, dy);

  while (curSize / 2 >= targetPx) {
    const nextSize = Math.round(curSize / 2);
    const next = document.createElement("canvas");
    next.width = nextSize;
    next.height = nextSize;
    const nctx = next.getContext("2d");
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(cur, 0, 0, nextSize, nextSize);
    cur = next;
    curSize = nextSize;
  }

  if (curSize !== targetPx) {
    const finalCanvas = document.createElement("canvas");
    finalCanvas.width = targetPx;
    finalCanvas.height = targetPx;
    const fctx = finalCanvas.getContext("2d");
    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = "high";
    fctx.drawImage(cur, 0, 0, targetPx, targetPx);
    cur = finalCanvas;
  }
  return cur;
}

// Flood-fill exterior background to transparent from the 4 corners when the uploaded image is opaque.
// Preserves interior colors (e.g., cream background inside a circular badge).
function knockoutExteriorIfOpaque(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d");
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const cornerCoords = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
  let opaqueCorners = 0;
  let bgR = 0, bgG = 0, bgB = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * w + cx) * 4;
    if (d[idx + 3] > 235) {
      opaqueCorners++;
      bgR += d[idx];
      bgG += d[idx + 1];
      bgB += d[idx + 2];
    }
  }
  // Already has transparent exterior -> leave pixels untouched
  if (opaqueCorners < 3) return false;

  bgR = Math.round(bgR / opaqueCorners);
  bgG = Math.round(bgG / opaqueCorners);
  bgB = Math.round(bgB / opaqueCorners);

  const tol = 36;
  const softTol = 60;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  const colorDist = (i4) =>
    Math.max(Math.abs(d[i4] - bgR), Math.abs(d[i4 + 1] - bgG), Math.abs(d[i4 + 2] - bgB));

  for (const [cx, cy] of cornerCoords) {
    const pos = cy * w + cx;
    if (!visited[pos] && colorDist(pos * 4) <= tol) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % w;
    const y = (pos - x) / w;
    const i4 = pos * 4;
    const dist = colorDist(i4);
    if (dist <= tol) {
      d[i4 + 3] = 0;
    } else if (dist <= softTol) {
      const ratio = (dist - tol) / (softTol - tol);
      d[i4 + 3] = Math.round(d[i4 + 3] * ratio);
      continue;
    } else {
      continue;
    }
    if (x > 0 && !visited[pos - 1]) { visited[pos - 1] = 1; queue[tail++] = pos - 1; }
    if (x + 1 < w && !visited[pos + 1]) { visited[pos + 1] = 1; queue[tail++] = pos + 1; }
    if (y > 0 && !visited[pos - w]) { visited[pos - w] = 1; queue[tail++] = pos - w; }
    if (y + 1 < h && !visited[pos + w]) { visited[pos + w] = 1; queue[tail++] = pos + w; }
  }

  ctx.putImageData(imgData, 0, 0);
  return true;
}

function canvasToDataUrl(canvas, mime = "image/webp") {
  if (mime === "image/png") return canvas.toDataURL("image/png");
  const webp = canvas.toDataURL("image/webp", 0.9);
  if (webp.startsWith("data:image/webp")) return webp;
  return canvas.toDataURL("image/png");
}

function measureCanvasTransparentRatio(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const data = canvas.getContext("2d").getImageData(0, 0, w, h).data;
  let transparentCount = 0;
  const total = w * h;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) transparentCount++;
  }
  return Math.round((transparentCount / total) * 1000) / 1000;
}

async function onFileSelect(e) {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  busy.value = true;
  report.value = null;

  try {
    const originalDataUrl = await readAsDataUrl(file);
    const img = await loadImg(originalDataUrl);

    const canvas512 = buildSquareCanvas(img, 512);
    const knockedOut = knockoutExteriorIfOpaque(canvas512);

    const canvas256 = document.createElement("canvas");
    canvas256.width = 256;
    canvas256.height = 256;
    const ctx256 = canvas256.getContext("2d");
    ctx256.imageSmoothingEnabled = true;
    ctx256.imageSmoothingQuality = "high";
    ctx256.drawImage(canvas512, 0, 0, 256, 256);

    const canvas128 = document.createElement("canvas");
    canvas128.width = 128;
    canvas128.height = 128;
    const ctx128 = canvas128.getContext("2d");
    ctx128.imageSmoothingEnabled = true;
    ctx128.imageSmoothingQuality = "high";
    ctx128.drawImage(canvas256, 0, 0, 128, 128);

    const clientTransparentRatio = measureCanvasTransparentRatio(canvas128);

    const variants = {
      lg: canvasToDataUrl(canvas512, "image/webp"),
      md: canvasToDataUrl(canvas256, "image/webp"),
      sm: canvasToDataUrl(canvas128, "image/webp"),
      fallbackPng: canvasToDataUrl(canvas512, "image/png"),
    };

    const res = await apiFetch(apiEndpoint.value, {
      method: "POST",
      body: JSON.stringify({
        originalDataUrl,
        variants,
        clientTransparentRatio,
        label: file.name.replace(/\.[^.]+$/, "").slice(0, 36) || "自定义活动标志",
      }),
    });

    const vb = res.variantBytes || {};
    report.value = {
      ...(res.inspection || { ok: true }),
      ok: true,
      savedText: `${knockedOut ? "已自动抠去外围底色 · " : ""}流量优化：原图 ${fmtKb(file.size)} → 128px (${fmtKb(vb.sm)}) / 256px (${fmtKb(vb.md)}) / 512px (${fmtKb(vb.lg)}) + PNG 兜底`,
    };
    showToast(knockedOut ? "已自动抠去外围背景并保存活动标志" : "活动专属标志已通过检测并生效", "success");
    emit("refresh");
  } catch (err) {
    report.value = err.data?.inspection || { ok: false, errors: [err.message || "上传失败"], warnings: [] };
    showToast(err.message || "标志图上传失败", "error");
  } finally {
    busy.value = false;
  }
}

async function applyPreset(presetKey) {
  busy.value = true;
  report.value = null;
  try {
    await apiFetch(apiEndpoint.value, {
      method: "POST",
      body: JSON.stringify({ presetKey }),
    });
    showToast("已切换活动标志预设", "success");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    busy.value = false;
  }
}

async function resetToDefault() {
  busy.value = true;
  report.value = null;
  try {
    await apiFetch(apiEndpoint.value, {
      method: "POST",
      body: JSON.stringify({ resetToDefault: true }),
    });
    showToast("已恢复为默认 APP 标志", "info");
    emit("refresh");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  try {
    const res = await apiFetch(props.endpoint ? "/api/registrations/branding" : "/api/event-logo/presets");
    presets.value = res.presets || [];
  } catch {
    try {
      const fallback = await apiFetch("/api/registrations/branding");
      presets.value = fallback.presets || [];
    } catch {}
  }
});
</script>
