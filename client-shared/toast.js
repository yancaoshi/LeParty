import { reactive } from "vue";

export const toastState = reactive({
  items: [],
});

let seq = 1;

export function showToast(message, tone = "info", durationMs = 2600) {
  const id = seq++;
  toastState.items.push({ id, message, tone });
  setTimeout(() => {
    const idx = toastState.items.findIndex((i) => i.id === id);
    if (idx !== -1) toastState.items.splice(idx, 1);
  }, durationMs);
}
