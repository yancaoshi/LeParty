<template>
  <div ref="root" class="fixed top-3 right-3 z-50 flex flex-col items-end gap-2">
    <button
      type="button"
      @click="open = !open"
      :aria-expanded="open"
      aria-label="大屏控制"
      title="大屏控制"
      class="w-11 h-11 rounded-xl bg-black/60 border border-white/20 text-white flex items-center justify-center backdrop-blur transition-opacity hover:opacity-100 focus-visible:opacity-100"
      :class="open ? 'opacity-100' : 'opacity-30'"
    >
      <component :is="open ? X : Menu" class="w-5 h-5" />
    </button>

    <div v-if="open" class="w-64 p-3 rounded-2xl bg-black/85 border border-white/20 text-white text-sm font-bold space-y-3 backdrop-blur">
      <div class="space-y-1.5">
        <button type="button" class="item" @click="$emit('mute')">
          <component :is="muted ? VolumeX : Volume2" class="w-5 h-5" />{{ muted ? "打开音效" : "关闭音效" }}
        </button>
        <button type="button" class="item" @click="$emit('fullscreen')">
          <component :is="full ? Minimize : Maximize" class="w-5 h-5" />{{ full ? "退出全屏" : "全屏" }}
        </button>
        <button type="button" class="item" @click="$emit('qr')">
          <QrCode class="w-5 h-5" />{{ cornerQr ? "隐藏二维码" : "显示二维码" }}
        </button>
      </div>

      <div class="pt-3 border-t border-white/15">
        <div class="text-xs text-white/70 mb-1.5">待机画面</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button
            v-for="[key, label] in MODES"
            :key="key"
            type="button"
            :aria-pressed="ambientMode === key"
            @click="$emit('ambient', key)"
            class="min-h-10 rounded-lg border"
            :class="ambientMode === key ? 'bg-amber-300 border-amber-300 text-black' : 'bg-white/10 border-white/15 hover:bg-white/20'"
          >{{ label }}</button>
        </div>
      </div>

      <div v-if="campfire" class="pt-3 border-t border-white/15">
        <div class="text-xs text-white/70 mb-1.5">篝火</div>
        <button type="button" class="item" @click="fire"><Flame class="w-5 h-5" />{{ next.label }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { Flame, Maximize, Menu, Minimize, QrCode, Volume2, VolumeX, X } from "lucide-vue-next";

const props = defineProps({
  muted: Boolean,
  cornerQr: Boolean,
  ambientMode: { type: String, required: true },
  /** 只在篝火画面传入，此时菜单里多出篝火操作 */
  campfire: { type: Object, default: null },
});
const emit = defineEmits(["mute", "fullscreen", "qr", "ambient", "campfire"]);

const MODES = [["title", "大标题"], ["fire", "火焰拼字"], ["finale", "星轨拼字"], ["bonfire", "篝火星空"], ["balloons", "气球升空"]];
const next = computed(() => ({
  idle: { action: "open", label: "开始添柴" },
  gathering: { action: "launch", label: "立即升空" },
  launched: { action: "reset", label: "重新燃起篝火" },
}[props.campfire?.status] || {}));

const root = ref(null);
const open = ref(false);
const full = ref(!!document.fullscreenElement);

// 升空是全场要看的画面，点完就收起菜单
function fire() {
  emit("campfire", next.value.action);
  open.value = false;
}
const onFull = () => (full.value = !!document.fullscreenElement);
const onDown = (e) => { if (!root.value?.contains(e.target)) open.value = false; };
const onKey = (e) => { if (e.key === "Escape") open.value = false; };
onMounted(() => {
  document.addEventListener("fullscreenchange", onFull);
  document.addEventListener("pointerdown", onDown);
  document.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener("fullscreenchange", onFull);
  document.removeEventListener("pointerdown", onDown);
  document.removeEventListener("keydown", onKey);
});
</script>

<style scoped>
.item {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  width: 100%;
  min-height: 2.75rem;
  padding: 0 0.75rem;
  border-radius: 0.625rem;
  background: rgb(255 255 255 / 0.1);
}
.item:hover { background: rgb(255 255 255 / 0.2); }
</style>
