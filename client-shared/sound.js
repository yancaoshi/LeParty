import { Howl, Howler } from "howler";
import { withBase } from "./basePath.js";

const cache = new Map();
const loops = new Map();
let muted = false;

const BUILTIN_SOUNDS = {
  tick: "/shared/assets/sounds/tick.wav",
  fanfare: "/shared/assets/sounds/fanfare.wav",
  fireworks: "/shared/assets/sounds/fireworks.wav",
  applause: "/shared/assets/sounds/applause.wav",
  ding: "/shared/assets/sounds/ding.wav",
  drum: "/shared/assets/sounds/drum.wav",
  race_roll: "/shared/assets/sounds/race_roll_soft.wav",
  race_bumper: "/shared/assets/sounds/race_bumper.wav",
  race_board: "/shared/assets/sounds/race_board.wav",
  race_peg: "/shared/assets/sounds/race_peg.wav",
  race_launch: "/shared/assets/sounds/race_launch.wav",
};

function getHowl(url, { loop = false } = {}) {
  if (!url) return null;
  const resolved = withBase(url);
  const key = loop ? `loop:${resolved}` : resolved;
  if (!cache.has(key)) {
    cache.set(
      key,
      new Howl({
        src: [resolved],
        volume: loop ? 0 : 0.75,
        loop,
        preload: true,
      })
    );
  }
  return cache.get(key);
}

export function playSound(keyOrUrl, { volume, rate } = {}) {
  if (muted || !keyOrUrl) return;
  const url = BUILTIN_SOUNDS[keyOrUrl] || keyOrUrl;
  try {
    const h = getHowl(url);
    if (!h) return;
    const id = h.play();
    if (typeof volume === "number") h.volume(Math.max(0, Math.min(1, volume)), id);
    if (typeof rate === "number") h.rate(rate, id);
  } catch {
    // Ignore browser autoplay restrictions silently until first gesture
  }
}

export function startSoundLoop(keyOrUrl, volume = 0.25) {
  if (!keyOrUrl) return;
  const url = BUILTIN_SOUNDS[keyOrUrl] || keyOrUrl;
  try {
    const h = getHowl(url, { loop: true });
    if (!h) return;
    const target = Math.max(0, Math.min(1, volume));
    if (!loops.has(keyOrUrl) || !h.playing(loops.get(keyOrUrl))) {
      h.volume(target);
      loops.set(keyOrUrl, h.play());
    } else {
      h.volume(target, loops.get(keyOrUrl));
    }
  } catch {
    // Ignore autoplay errors until first user gesture
  }
}

export function setSoundLoopVolume(keyOrUrl, volume) {
  const id = loops.get(keyOrUrl);
  if (id === undefined) return;
  const url = BUILTIN_SOUNDS[keyOrUrl] || keyOrUrl;
  const h = getHowl(url, { loop: true });
  h?.volume(Math.max(0, Math.min(1, volume)), id);
}

export function stopSoundLoop(keyOrUrl) {
  const id = loops.get(keyOrUrl);
  if (id === undefined) return;
  const url = BUILTIN_SOUNDS[keyOrUrl] || keyOrUrl;
  const h = getHowl(url, { loop: true });
  if (h) h.stop(id);
  loops.delete(keyOrUrl);
}

export function setMuted(val) {
  muted = !!val;
  Howler.mute(muted);
}

export function isMuted() {
  return muted;
}

export function isAudioUnlocked() {
  const ctx = Howler.ctx;
  return !!ctx && ctx.state === "running";
}

export async function unlockAudio() {
  try {
    const ctx = Howler.ctx;
    if (ctx && ctx.state !== "running") await ctx.resume();
    return isAudioUnlocked();
  } catch {
    return false;
  }
}
