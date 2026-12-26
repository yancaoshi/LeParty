import { withBase } from "@shared/basePath.js";

/** 圆形头像贴图（带暖色光晕）。先用头像表情占位，照片加载好后重画 */
export function faceSprite(person, path) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 160, height: 160 });
  const ctx = canvas.getContext("2d");
  const paint = (img) => {
    ctx.clearRect(0, 0, 160, 160);
    const glow = ctx.createRadialGradient(80, 80, 46, 80, 80, 80);
    glow.addColorStop(0, "rgba(255,196,96,0.75)");
    glow.addColorStop(1, "rgba(255,150,40,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 160, 160);
    ctx.save();
    ctx.beginPath();
    ctx.arc(80, 80, 52, 0, Math.PI * 2);
    ctx.fillStyle = "#2b1620";
    ctx.fill();
    ctx.clip();
    if (img) {
      const k = 104 / Math.min(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(img, 80 - (img.naturalWidth * k) / 2, 80 - (img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    } else {
      ctx.font = "64px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      ctx.fillText(person.avatar || "🙂", 80, 84);
    }
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#f7d58a";
    ctx.beginPath();
    ctx.arc(80, 80, 52, 0, Math.PI * 2);
    ctx.stroke();
  };
  paint(null);
  if (path) {
    const img = new Image();
    img.onload = () => paint(img);
    img.src = withBase(path);
  }
  return canvas;
}

export function sample(list, n) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

export function nameTag(ctx, text, x, y, size) {
  ctx.font = `bold ${size}px sans-serif`;
  const w = ctx.measureText(text).width + size;
  ctx.fillStyle = "rgba(0,0,0,0.62)";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y, w, size * 1.6, size);
  ctx.fill();
  ctx.fillStyle = "#fde8b0";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + size * 0.82);
}
