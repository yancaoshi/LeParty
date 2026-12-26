// Pure Node.js binary inspector for Event Logo uploads (PNG / WebP / JPEG)
// Checks format, pixel dimensions, aspect ratio, embedded DPI (PNG pHYs / JPEG JFIF), and alpha channel.

export const DEFAULT_APP_LOGO = {
  sm: "/shared/assets/icons/icon-192.png",
  md: "/shared/assets/icons/icon-192.png",
  lg: "/shared/assets/icons/icon-512.png",
  fallbackPng: "/shared/assets/icons/icon-512.png",
  isDefault: true,
  presetKey: "app-default",
  label: "乐聚互动 · 默认应用标志",
};

export const EVENT_LOGO_PRESETS = [
  {
    key: "badge-cream",
    label: "默认活动徽章（米白内底 · 外部透明）",
    description: "圆徽章内米白底 + 外圈透明，已自动生成 128/256/512 WebP 及老设备 PNG 兜底",
    sm: "/shared/assets/event-logos/badge-cream-128.webp",
    md: "/shared/assets/event-logos/badge-cream-256.webp",
    lg: "/shared/assets/event-logos/badge-cream-512.webp",
    fallbackPng: "/shared/assets/event-logos/badge-cream-512.png",
    meta: { width: 4096, height: 4096, dpi: 300, hasAlpha: true, format: "webp" },
  },
];

export const LOGO_SPEC = {
  minPx: 256,
  recommendedPx: 512,
  maxPx: 8192,
  minDpi: 72,
  recommendedDpi: 150,
  minAspectRatio: 0.5,
  maxAspectRatio: 2.0,
  maxUploadBytes: 15 * 1024 * 1024, // 15 MB raw upload limit
  outputSizes: { sm: 128, md: 256, lg: 512 },
};

function parsePngMeta(buf) {
  if (buf.length < 33) return null;
  if (
    buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47 ||
    buf[4] !== 0x0d || buf[5] !== 0x0a || buf[6] !== 0x1a || buf[7] !== 0x0a
  ) {
    return null;
  }

  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  // PNG colorType: 4 = grayscale+alpha, 6 = RGBA
  let hasAlpha = colorType === 4 || colorType === 6;
  let dpiX = null;
  let dpiY = null;

  // Walk PNG chunks to inspect pHYs (DPI) and tRNS (palette/indexed transparency)
  let offset = 8;
  while (offset + 12 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    if (dataStart + len + 4 > buf.length) break;

    if (type === "tRNS") {
      hasAlpha = true;
    } else if (type === "pHYs" && len >= 9) {
      const ppmX = buf.readUInt32BE(dataStart);
      const ppmY = buf.readUInt32BE(dataStart + 4);
      const unit = buf[dataStart + 8];
      if (unit === 1 && ppmX > 0 && ppmY > 0) {
        dpiX = Math.round(ppmX * 0.0254);
        dpiY = Math.round(ppmY * 0.0254);
      }
    } else if (type === "IEND") {
      break;
    }
    offset = dataStart + len + 4;
  }

  return { format: "png", width, height, bitDepth, colorType, hasAlpha, dpiX, dpiY };
}

function parseWebpMeta(buf) {
  if (buf.length < 30) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X" && buf.length >= 30) {
    const flags = buf[20];
    const hasAlpha = Boolean(flags & 0x10);
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    return { format: "webp", width, height, hasAlpha, dpiX: null, dpiY: null };
  }
  if (chunk === "VP8L" && buf.length >= 25 && buf[20] === 0x2f) {
    const b0 = buf[21];
    const b1 = buf[22];
    const b2 = buf[23];
    const b3 = buf[24];
    const width = 1 + (b0 | ((b1 & 0x3f) << 8));
    const height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
    const hasAlpha = Boolean(b3 & 0x10);
    return { format: "webp", width, height, hasAlpha, dpiX: null, dpiY: null };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { format: "webp", width, height, hasAlpha: false, dpiX: null, dpiY: null };
  }
  return null;
}

function parseJpegMeta(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let width = 0;
  let height = 0;
  let dpiX = null;
  let dpiY = null;
  let i = 2;
  while (i + 3 < buf.length) {
    while (i < buf.length && buf[i] === 0xff) i++;
    if (i >= buf.length) break;
    const marker = buf[i++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (i + 1 >= buf.length) break;
    const len = buf.readUInt16BE(i);
    if (len < 2 || i + len > buf.length) break;
    if (marker === 0xe0 && len >= 16 && buf.toString("ascii", i + 2, i + 7) === "JFIF\0") {
      const units = buf[i + 9];
      const xDen = buf.readUInt16BE(i + 10);
      const yDen = buf.readUInt16BE(i + 12);
      if (units === 1 && xDen > 0 && yDen > 0) {
        dpiX = xDen;
        dpiY = yDen;
      } else if (units === 2 && xDen > 0 && yDen > 0) {
        dpiX = Math.round(xDen * 2.54);
        dpiY = Math.round(yDen * 2.54);
      }
    } else if (marker >= 0xc0 && marker <= 0xc3 && len >= 7) {
      height = buf.readUInt16BE(i + 3);
      width = buf.readUInt16BE(i + 5);
    }
    i += len;
  }
  if (!width || !height) return null;
  return { format: "jpeg", width, height, hasAlpha: false, dpiX, dpiY };
}

export function inspectLogoBuffer(buf, { clientTransparentRatio = null, requireTransparency = true } = {}) {
  const errors = [];
  const warnings = [];

  if (!Buffer.isBuffer(buf) || buf.length < 24) {
    return { ok: false, errors: ["图片文件为空或已损坏"], warnings };
  }
  if (buf.length > LOGO_SPEC.maxUploadBytes) {
    return {
      ok: false,
      errors: [`图片体积 ${(buf.length / 1024 / 1024).toFixed(1)}MB 超过上限 15MB`],
      warnings,
    };
  }

  const meta = parsePngMeta(buf) || parseWebpMeta(buf) || parseJpegMeta(buf);
  if (!meta) {
    return { ok: false, errors: ["无法识别图片格式，请上传透明 PNG 或 WebP 标志图"], warnings };
  }

  const aspectRatio = meta.height > 0 ? Math.round((meta.width / meta.height) * 100) / 100 : 0;
  const dpi = meta.dpiX || meta.dpiY || null;
  const transparentRatio = Number.isFinite(Number(clientTransparentRatio)) ? Number(clientTransparentRatio) : null;

  // 1. Format & Alpha Transparency Check
  if (meta.format === "jpeg") {
    if (requireTransparency) {
      errors.push("JPG 格式不支持透明背景，请上传透明底 PNG 或 WebP 标志图");
    } else {
      warnings.push("JPG 不支持透明背景，在深色大屏/报名页上可能出现白底方框");
    }
  } else if (!meta.hasAlpha) {
    if (requireTransparency) {
      errors.push("该图片不包含 Alpha 透明通道，请导出带透明背景的 PNG/WebP");
    } else {
      warnings.push("未检测到 Alpha 透明通道");
    }
  } else if (transparentRatio !== null && transparentRatio < 0.01) {
    warnings.push("图片虽含透明通道，但画面几乎没有透明像素（在深色页面可能呈方形边框）");
  }

  // 2. Pixel Dimension Check
  if (meta.width < LOGO_SPEC.minPx || meta.height < LOGO_SPEC.minPx) {
    errors.push(`分辨率过低（当前 ${meta.width}×${meta.height}px），至少需要 ${LOGO_SPEC.minPx}×${LOGO_SPEC.minPx}px`);
  } else if (meta.width < LOGO_SPEC.recommendedPx || meta.height < LOGO_SPEC.recommendedPx) {
    warnings.push(`当前分辨率 ${meta.width}×${meta.height}px 可用于手机端，但大屏投影建议 ≥ ${LOGO_SPEC.recommendedPx}×${LOGO_SPEC.recommendedPx}px`);
  }
  if (meta.width > LOGO_SPEC.maxPx || meta.height > LOGO_SPEC.maxPx) {
    errors.push(`分辨率过高（${meta.width}×${meta.height}px），最大支持 ${LOGO_SPEC.maxPx}×${LOGO_SPEC.maxPx}px`);
  }

  // 3. Aspect Ratio Check
  if (aspectRatio < LOGO_SPEC.minAspectRatio || aspectRatio > LOGO_SPEC.maxAspectRatio) {
    errors.push(`宽高比 ${aspectRatio} 过于狭长，标志图建议接近正方形（1:1）`);
  }

  // 4. DPI Check
  if (dpi !== null && dpi < LOGO_SPEC.minDpi) {
    errors.push(`图片 DPI 过低（${dpi} DPI），至少需要 ${LOGO_SPEC.minDpi} DPI`);
  } else if (dpi === null) {
    warnings.push("未写入 DPI 元数据（网页按标准 72 DPI 渲染，像素达标即可正常显示）");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    format: meta.format,
    width: meta.width,
    height: meta.height,
    aspectRatio,
    dpi,
    dpiX: meta.dpiX,
    dpiY: meta.dpiY,
    hasAlpha: meta.hasAlpha,
    transparentRatio,
    bytes: buf.length,
  };
}
