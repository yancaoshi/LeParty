import { Howl, Howler } from "howler";
import { withBase } from "./basePath.js";

const cache = new Map();
let muted = false;

const BUILTIN_SOUNDS = {
  tick: "/shared/assets/sounds/tick.wav",
  fanfare: "/shared/assets/sounds/fanfare.wav",
  fireworks: "/shared/assets/sounds/fireworks.wav",
  applause: "/shared/assets/sounds/applause.wav",
  ding: "/shared/assets/sounds/ding.wav",
  drum: "/shared/assets/sounds/drum.wav",
};

function getHowl(url) {
  if (!url) return null;
  const resolved = withBase(url);
  if (!cache.has(resolved)) {
    cache.set(
      resolved,
      new Howl({
        src: [resolved],
        volume: 0.75,
        preload: true,
      })
    );
  }
  return cache.get(resolved);
}

export function playSound(keyOrUrl) {
  if (muted || !keyOrUrl) return;
  const url = BUILTIN_SOUNDS[keyOrUrl] || keyOrUrl;
  try {
    const h = getHowl(url);
    h?.play();
  } catch {
    // Ignore browser autoplay restrictions silently until first gesture
  }
}

export function setMuted(val) {
  muted = !!val;
  Howler.mute(muted);
}

export function isMuted() {
  return muted;
}
