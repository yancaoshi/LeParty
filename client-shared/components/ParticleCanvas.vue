<template>
  <canvas ref="canvasRef" class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps({
  color: { type: String, default: "rgba(245, 196, 81, 0.7)" },
  count: { type: Number, default: 36 },
  active: { type: Boolean, default: true },
});

const canvasRef = ref(null);
let rafId = null;

onMounted(() => {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const particles = Array.from({ length: props.count }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.5 + Math.random() * 3.5,
    vy: 0.00035 + Math.random() * 0.001,
    vx: (Math.random() - 0.5) * 0.0005,
    a: 0.25 + Math.random() * 0.65,
  }));

  const tick = () => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height))) {
      canvas.width = Math.round(rect.width);
      canvas.height = Math.round(rect.height);
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (props.active) {
      for (const p of particles) {
        p.y -= p.vy;
        p.x += p.vx;
        if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
        if (p.x < 0) p.x = 1;
        if (p.x > 1) p.x = 0;
        ctx.beginPath();
        ctx.arc(p.x * canvas.width, p.y * canvas.height, p.r, 0, Math.PI * 2);
        ctx.fillStyle = props.color || "rgba(245,196,81,0.7)";
        ctx.globalAlpha = p.a;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
});

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId);
});
</script>
