/** 预设背景图底部带倒影的，放大高度并顶对齐裁掉 */
export function backgroundFitClass(url) {
  return /bg-(crimson|neon)\.jpg$/.test(url || "") ? "h-[115%] object-top" : "h-full";
}

/** 盖在背景图上的一层压暗，让文字清楚。深色主题用黑色暗角；明亮的主题用自己的底色，才不会发暗。
 *  busy：答题、榜单等内容铺满画面时，明亮的主题盖厚一些 */
export function themeVeil(surface, busy = false) {
  const hex = surface || "#22070D";
  if (luminance(hex) < 0.03) return "radial-gradient(circle at center, rgba(0,0,0,0.16) 0%, rgba(0,0,0,0.58) 100%)";
  const { r, g, b } = hexToRgb(hex);
  const [center, edge] = busy ? [0.62, 0.55] : [0.4, 0.12];
  return `radial-gradient(circle at center, rgba(${r},${g},${b},${center}) 0%, rgba(${r},${g},${b},${edge}) 75%)`;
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
  newyear: {
    preset_key: "newyear",
    name: "新春大红",
    tag: "新春 / 开年活动",
    primary_color: "#D81E2C",
    accent_color: "#FFD566",
    surface_color: "#A90F1E",
    card_color: "rgba(128, 8, 20, 0.82)",
    card_border_color: "rgba(255, 213, 102, 0.5)",
    text_color: "#FFF8EC",
    muted_color: "#FFE3C2",
    glow_color: "rgba(255, 213, 102, 0.55)",
    particle_color: "rgba(255, 213, 102, 0.8)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-newyear.jpg",
    idle_title_style: "gold-emboss",
  },
  gala: {
    preset_key: "gala",
    name: "鎏金盛典",
    tag: "颁奖 / 周年晚会",
    primary_color: "#B4530C",
    accent_color: "#FFD36B",
    surface_color: "#2A1405",
    card_color: "rgba(62, 32, 8, 0.84)",
    card_border_color: "rgba(255, 211, 107, 0.45)",
    text_color: "#FFF9EA",
    muted_color: "#F0D5A6",
    glow_color: "rgba(255, 211, 107, 0.55)",
    particle_color: "rgba(255, 220, 130, 0.8)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-gala.jpg",
    idle_title_style: "gold-emboss",
  },
  starlight: {
    preset_key: "starlight",
    name: "星光之夜",
    tag: "企业晚宴 / 发布会",
    primary_color: "#3454E0",
    accent_color: "#FFE3A0",
    surface_color: "#0A1240",
    card_color: "rgba(16, 28, 88, 0.82)",
    card_border_color: "rgba(170, 196, 255, 0.45)",
    text_color: "#FFFFFF",
    muted_color: "#C3D2FF",
    glow_color: "rgba(140, 175, 255, 0.6)",
    particle_color: "rgba(200, 220, 255, 0.8)",
    background_mode: "preset",
    background_asset_url: "/shared/assets/bg-starlight.jpg",
    idle_title_style: "minimal-bold",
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
