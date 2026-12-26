// 摇奖机外壳：只取生成图片里的玻璃球和金环贴在球体前面（黑底抠成透明），金环上加一圈跑马灯。
// 图里的支架和底座不用，出球托盘由 main.js 画，避免挡住落下来的球。
import * as THREE from "three";
import { withBase } from "@shared/basePath.js";

// 图片 864×1152 内玻璃球的圆心与半径（像素，实测）
const IMG = { w: 864, h: 1152, cx: 432, cy: 404, r: 270, ring: 297, keep: 315 };
export const FOV = 18;
/** 让球罩顶部到托盘正好入画 */
export function viewFor(radius, trayY) {
  const top = radius * 1.18, bottom = trayY - 0.5;
  return { camY: (top + bottom) / 2, dist: ((top - bottom) / 2 * 1.07) / Math.tan((FOV / 2) * (Math.PI / 180)) };
}

function cutBlack(image) {
  const canvas = Object.assign(document.createElement("canvas"), { width: IMG.w, height: IMG.h });
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, IMG.w, IMG.h);
  const px = data.data;
  for (let y = 0; y < IMG.h; y++) {
    for (let x = 0; x < IMG.w; x++) {
      const i = (y * IMG.w + x) * 4;
      const max = Math.max(px[i], px[i + 1], px[i + 2]);
      // 玻璃保持通透，金属基本不透明；金环以外（支架、底座）全部裁掉
      const d = Math.hypot(x - IMG.cx, y - IMG.cy);
      const glass = d < IMG.r;
      px[i + 3] = max <= 8 || d > IMG.keep ? 0 : glass ? (max - 8) * 0.65 : Math.min(255, (max - 8) * 7);
      if (glass && max > 8) for (let c = 0; c < 3; c++) px[i + c] = Math.min(255, (px[i + c] * 255) / max);
    }
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

// 抠图只做一次，重新摆场时直接复用，避免外壳闪一下
let shellCache = null;
let shellReady = null;
function loadShell() {
  if (shellReady) return { then: (fn) => fn(shellReady) }; // 已就绪时同步贴上
  shellCache ||= new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve((shellReady = cutBlack(image)));
    image.src = withBase("/shared/assets/lottery/machine.jpg");
  });
  return shellCache;
}

function glowTexture() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.22, "rgba(255,236,170,1)");
  g.addColorStop(0.5, "rgba(255,180,60,0.35)");
  g.addColorStop(1, "rgba(255,160,40,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function buildMachine(radius, view) {
  const group = new THREE.Group();
  const s = radius / IMG.r; // 每像素对应的世界长度
  // 图片放在球体前面；按透视缩小，使它看起来和球心平面对齐
  const z = radius + 0.15;
  const k = (view.dist - z) / view.dist;
  const at = (x, y) => new THREE.Vector3(x * k, view.camY + (y - view.camY) * k, z);

  loadShell().then((shell) => {
    const map = new THREE.CanvasTexture(shell);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(IMG.w * s * k, IMG.h * s * k), material);
    plane.position.copy(at((IMG.w / 2 - IMG.cx) * s, (IMG.cy - IMG.h / 2) * s));
    plane.renderOrder = 2;
    group.add(plane);
  });

  // 灯珠：沿金环排布，避开底部支架
  const glow = glowTexture();
  const bulbs = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + Math.PI / 2;
    if (Math.sin(a) < -0.96) continue; // 最底下是出球口
    const bulb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    bulb.position.copy(at(Math.cos(a) * IMG.ring * s, Math.sin(a) * IMG.ring * s));
    bulb.position.z += 0.05;
    bulb.scale.setScalar(0.62 * (radius / 4));
    bulb.renderOrder = 3;
    group.add(bulb);
    bulbs.push(bulb);
  }

  /** mode: idle 缓慢呼吸 / mix 跑马 / gate 快速交替 / win 齐闪 */
  function blink(time, mode) {
    bulbs.forEach((b, i) => {
      let v;
      if (mode === "mix") v = (i - Math.floor(time * 14)) % 4 === 0 ? 1 : 0.18;
      else if (mode === "gate") v = (i + Math.floor(time * 9)) % 2 === 0 ? 1 : 0.15;
      else if (mode === "win") v = Math.floor(time * 4) % 2 === 0 ? 1 : 0.25;
      else v = 0.3 + 0.2 * Math.sin(time * 1.6 + i * 0.5);
      b.material.opacity = v;
    });
  }
  return { group, blink };
}
