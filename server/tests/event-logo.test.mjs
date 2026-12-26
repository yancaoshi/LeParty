import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_APP_LOGO, EVENT_LOGO_PRESETS, inspectLogoBuffer } from "../src/utils/logoInspector.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

// Helper to craft minimal valid PNG header with optional pHYs (DPI) & colorType
function makeSyntheticPng({ width, height, colorType = 6, dpi = null }) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = colorType; // 6=RGBA, 2=RGB
  const mkChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    return Buffer.concat([len, Buffer.from(type, "ascii"), data, crc]);
  };
  const chunks = [sig, mkChunk("IHDR", ihdrData)];
  if (dpi !== null) {
    const ppm = Math.round(dpi / 0.0254);
    const phys = Buffer.alloc(9);
    phys.writeUInt32BE(ppm, 0);
    phys.writeUInt32BE(ppm, 4);
    phys[8] = 1; // meters
    chunks.push(mkChunk("pHYs", phys));
  }
  chunks.push(mkChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

describe("Event Logo Inspector & Processed WebP Assets", () => {
  // The original event artwork is private and not shipped in the public repo.
  const hasArtwork = fs.existsSync(path.join(repoRoot, "assets"));
  it("validates the 3 real 4096x4096 300-DPI RGBA PNGs in /assets", { skip: !hasArtwork }, () => {
    const names = ["米白内底徽章版.png", "聚会标志透明.png", "红围巾专用纯浅金色单色镂空透明底.png"];
    for (const name of names) {
      const p = path.join(repoRoot, "assets", name);
      const buf = fs.readFileSync(p);
      const res = inspectLogoBuffer(buf, { clientTransparentRatio: 0.25 });
      assert.equal(res.ok, true, `${name} should pass: ${res.errors.join("; ")}`);
      assert.equal(res.format, "png");
      assert.equal(res.width, 4096);
      assert.equal(res.height, 4096);
      assert.equal(res.dpi, 300);
      assert.equal(res.hasAlpha, true);
    }
  });

  it("verifies single preset WebP sizes (<100KB, alpha) and legacy PNG fallback (512px, alpha)", () => {
    assert.equal(EVENT_LOGO_PRESETS.length, 1);
    const preset = EVENT_LOGO_PRESETS[0];
    for (const [k, expectedPx] of [["sm", 128], ["md", 256], ["lg", 512]]) {
      const rel = preset[k].replace(/^\/shared\//, "client-shared/");
      const abs = path.join(repoRoot, rel);
      assert.ok(fs.existsSync(abs), `missing ${rel}`);
      const buf = fs.readFileSync(abs);
      assert.ok(buf.length < 100 * 1024, `${rel} should be < 100KB, got ${buf.length}`);
      const res = inspectLogoBuffer(buf, { requireTransparency: true });
      assert.equal(res.format, "webp");
      assert.equal(res.width, expectedPx);
      assert.equal(res.height, expectedPx);
      assert.equal(res.hasAlpha, true);
    }
    const pngRel = preset.fallbackPng.replace(/^\/shared\//, "client-shared/");
    const pngAbs = path.join(repoRoot, pngRel);
    assert.ok(fs.existsSync(pngAbs), `missing ${pngRel}`);
    const pngRes = inspectLogoBuffer(fs.readFileSync(pngAbs), { requireTransparency: true });
    assert.equal(pngRes.format, "png");
    assert.equal(pngRes.width, 512);
    assert.equal(pngRes.height, 512);
    assert.equal(pngRes.hasAlpha, true);
  });

  it("handles opaque PNG according to requireTransparency, and rejects low-res (<256px) / low-DPI (<72 DPI)", () => {
    const noAlphaStrict = inspectLogoBuffer(makeSyntheticPng({ width: 512, height: 512, colorType: 2, dpi: 150 }), { requireTransparency: true });
    assert.equal(noAlphaStrict.ok, false);
    assert.ok(noAlphaStrict.errors.some((e) => e.includes("透明通道")));

    const noAlphaAuto = inspectLogoBuffer(makeSyntheticPng({ width: 512, height: 512, colorType: 2, dpi: 150 }), { requireTransparency: false });
    assert.equal(noAlphaAuto.ok, true);

    const tooSmall = inspectLogoBuffer(makeSyntheticPng({ width: 128, height: 128, colorType: 6, dpi: 150 }));
    assert.equal(tooSmall.ok, false);
    assert.ok(tooSmall.errors.some((e) => e.includes("分辨率过低")));

    const lowDpi = inspectLogoBuffer(makeSyntheticPng({ width: 512, height: 512, colorType: 6, dpi: 36 }));
    assert.equal(lowDpi.ok, false);
    assert.ok(lowDpi.errors.some((e) => e.includes("DPI")));

    const good = inspectLogoBuffer(makeSyntheticPng({ width: 512, height: 512, colorType: 6, dpi: 150 }));
    assert.equal(good.ok, true);
    assert.equal(good.dpi, 150);
  });

  it("exposes valid APP default fallback logo", () => {
    assert.equal(DEFAULT_APP_LOGO.isDefault, true);
    assert.ok(DEFAULT_APP_LOGO.sm.includes("icon-192.png"));
    assert.ok(DEFAULT_APP_LOGO.lg.includes("icon-512.png"));
  });
});
