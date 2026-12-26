<template>
  <Teleport to="body">
    <div
      class="toast-viewport fixed top-4 right-4 z-[9999] pointer-events-none flex flex-col items-end gap-2 max-w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      <transition-group name="toast-slide">
        <div
          v-for="item in toastState.items"
          :key="item.id"
          class="px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md max-w-sm pointer-events-auto"
          :class="toneClass(item.tone)"
        >
          {{ item.message }}
        </div>
      </transition-group>
    </div>
  </Teleport>
</template>

<script setup>
import { toastState } from "../toast.js";

function toneClass(tone) {
  if (tone === "success") return "bg-emerald-600/95 border-emerald-400/50 text-white";
  if (tone === "warn") return "bg-amber-600/95 border-amber-400/50 text-white";
  if (tone === "error") return "bg-rose-600/95 border-rose-400/50 text-white";
  return "bg-slate-800/95 border-slate-600 text-white";
}
</script>

<style scoped>
.toast-viewport {
  position: fixed;
  top: 1rem;
  right: 1rem;
  z-index: 9999;
  pointer-events: none;
}
.toast-slide-enter-active,
.toast-slide-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}
.toast-slide-enter-from,
.toast-slide-leave-to {
  opacity: 0;
  transform: translateY(-10px) scale(0.98);
}
</style>
