// 转盘用的合成音效（WebAudio）：每次挡钉音高略有变化，力度随转速走，比固定采样更像真的拨片。
import { Howler } from "howler";
import { isMuted } from "./sound.js";

let own = null;
function output() {
  if (isMuted()) return null;
  // 优先复用 Howler 的音频上下文：它已处理浏览器的点击解锁和静音开关
  const ctx = Howler.ctx || (own ||= new (window.AudioContext || window.webkitAudioContext)());
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return { ctx, out: (Howler.ctx && Howler.masterGain) || ctx.destination };
}

function tone({ type, from, to, at, attack = 0, peak, length }) {
  const a = output();
  if (!a) return;
  const start = a.ctx.currentTime + at;
  const osc = a.ctx.createOscillator();
  const gain = a.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(attack ? 0.001 : peak, start);
  if (attack) gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(gain);
  gain.connect(a.out);
  osc.start(start);
  osc.stop(start + length + 0.01);
}

/** 指针拨过一颗挡钉。speed 为转盘角速度（弧度/秒） */
export function playPeg(speed = 0) {
  const k = Math.min(1, Math.abs(speed) / 8);
  tone({ type: "triangle", from: 560 + k * 120 + Math.random() * 120, to: 180, at: 0, peak: 0.22 - k * 0.08, length: 0.05 });
}

/** 中奖：C-E-G-C 上行琶音 */
export function playWinChime() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ type: "sine", from: f, at: i * 0.085, attack: 0.02, peak: 0.28, length: 0.45 }));
}
