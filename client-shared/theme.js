/** 预设背景图底部带倒影的，放大高度并顶对齐裁掉 */
export function backgroundFitClass(url) {
  return /bg-(crimson|neon)\.jpg$/.test(url || "") ? "h-[115%] object-top" : "h-full";
}

export const THEME_PRESETS = {
  crimson: {
    preset_key: "crimson",
    name: "喜庆红金",
    tag: "年会 / 庆典首选",
    primary_color: "#C81E3A",
    accent_color: "#F5C451",
    surface_color: "#22070D",
    card_color: "rgba(56, 12, 22, 0.80)",
    card_border_color: "rgba(245, 196, 81, 0.38)",
    text_color: "#FFF8EC",
    muted_color: "#E9C7B5",
    glow_color: "rgba(245, 196, 81, 0.5)",
    particle_color: "rgba(245, 196, 81, 0.7)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-crimson.jpg",
    idle_title_style: "gold-emboss",
  },
  neon: {
    preset_key: "neon",
    name: "赛博霓虹",
    tag: "年轻派对 / 电竞感",
    primary_color: "#7C3AED",
    accent_color: "#22D3EE",
    surface_color: "#090D24",
    card_color: "rgba(18, 22, 56, 0.82)",
    card_border_color: "rgba(34, 211, 238, 0.42)",
    text_color: "#F8FAFC",
    muted_color: "#A5B4FC",
    glow_color: "rgba(34, 211, 238, 0.55)",
    particle_color: "rgba(34, 211, 238, 0.65)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-neon.jpg",
    idle_title_style: "neon-glow",
  },
  ink: {
    preset_key: "ink",
    name: "青墨雅韵",
    tag: "怀旧同学聚会",
    primary_color: "#1E6F6B",
    accent_color: "#E5C586",
    surface_color: "#0C1C1D",
    card_color: "rgba(15, 36, 38, 0.82)",
    card_border_color: "rgba(229, 197, 134, 0.38)",
    text_color: "#F6EFE2",
    muted_color: "#A7C4C2",
    glow_color: "rgba(229, 197, 134, 0.45)",
    particle_color: "rgba(229, 197, 134, 0.65)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-ink.jpg",
    idle_title_style: "ink-brush",
  },
  party: {
    preset_key: "party",
    name: "派对彩糖",
    tag: "生日 / 轻松团建",
    primary_color: "#EC4899",
    accent_color: "#FFD166",
    surface_color: "#191233",
    card_color: "rgba(37, 26, 74, 0.82)",
    card_border_color: "rgba(255, 209, 102, 0.45)",
    text_color: "#FFFFFF",
    muted_color: "#DDD6FE",
    glow_color: "rgba(255, 209, 102, 0.5)",
    particle_color: "rgba(255, 209, 102, 0.7)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-party.jpg",
    idle_title_style: "balloon-pop",
  },
};

export const WORD_ART_OPTIONS = [
  { key: "gold-emboss", label: "烫金浮雕" },
  { key: "neon-glow", label: "霓虹灯效" },
  { key: "ink-brush", label: "书法水墨" },
  { key: "balloon-pop", label: "气球彩带" },
  { key: "minimal-bold", label: "简约大字" },
];

export function hexToRgb(hex) {
  const clean = String(hex || "#000000").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const [rs, gs, bs] = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

export function contrastRatio(hex1, hex2) {
  const l1 = luminance(hex1);
  const l2 = luminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function darkenHex(hex, factor = 0.16) {
  const { r, g, b } = hexToRgb(hex);
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n * factor))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// HCT + Leonardo-inspired seed generator: automatically ensures surface contrast >= 4.5:1
export function generateThemeFromSeeds(primaryHex, accentHex, currentTheme = {}) {
  let factor = 0.18;
  let surface = darkenHex(primaryHex, factor);
  while (contrastRatio("#FFFDF7", surface) < 7.0 && factor > 0.04) {
    factor -= 0.03;
    surface = darkenHex(primaryHex, factor);
  }
  const { r, g, b } = hexToRgb(primaryHex);
  const { r: ar, g: ag, b: ab } = hexToRgb(accentHex);
  return {
    ...currentTheme,
    preset_key: "custom",
    primary_color: primaryHex,
    accent_color: accentHex,
    surface_color: surface,
    card_color: `rgba(${Math.round(r * 0.26)}, ${Math.round(g * 0.26)}, ${Math.round(b * 0.26)}, 0.82)`,
    card_border_color: `rgba(${ar}, ${ag}, ${ab}, 0.42)`,
    text_color: "#FFFDF7",
    muted_color: "#E2E8F0",
    glow_color: `rgba(${ar}, ${ag}, ${ab}, 0.55)`,
    particle_color: `rgba(${ar}, ${ag}, ${ab}, 0.70)`,
  };
}

export function applyThemeToRoot(theme) {
  if (!theme) return;
  const root = document.documentElement;
  root.style.setProperty("--theme-primary", theme.primary_color || "#C81E3A");
  root.style.setProperty("--theme-accent", theme.accent_color || "#F5C451");
  root.style.setProperty("--theme-surface", theme.surface_color || "#22070D");
  root.style.setProperty("--theme-card", theme.card_color || "rgba(56, 12, 22, 0.80)");
  root.style.setProperty("--theme-card-border", theme.card_border_color || "rgba(245, 196, 81, 0.38)");
  root.style.setProperty("--theme-text", theme.text_color || "#FFF8EC");
  root.style.setProperty("--theme-muted", theme.muted_color || "#E9C7B5");
  root.style.setProperty("--theme-glow", theme.glow_color || "rgba(245, 196, 81, 0.5)");
  root.style.setProperty("--theme-particle", theme.particle_color || "rgba(245, 196, 81, 0.7)");
}
