<template>
  <div v-if="open" class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="bg-[#161F33] border border-slate-700 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
      <div class="text-base font-extrabold text-white">{{ title }}</div>
      <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">{{ description }}</p>
      <div class="flex gap-2.5 pt-1">
        <button
          @click="$emit('cancel')"
          class="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-bold whitespace-nowrap"
        >
          取消
        </button>
        <button
          @click="$emit('confirm')"
          class="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold whitespace-nowrap"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: "确认执行现场操作？" },
  description: { type: String, default: "" },
  confirmLabel: { type: String, default: "确认" },
});
defineEmits(["confirm", "cancel"]);
</script>
