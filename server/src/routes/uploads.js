import { Router } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { uploadsDir } from "../db.js";

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase() || ".jpg";
    const safeExt = /^[.a-z0-9]{1,8}$/.test(ext) ? ext : ".jpg";
    cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});

export function getImageDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  // PNG: signature 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offset 16..24
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG: FF D8 ... scan SOF0/SOF1/SOF2/SOF3 (FF C0..C3)
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) break;
      // Skip consecutive 0xFF fill bytes per JPEG spec
      while (offset + 1 < buf.length && buf[offset + 1] === 0xff) offset++;
      if (offset + 1 >= buf.length) break;
      const marker = buf[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      if (offset + 3 >= buf.length) break;
      const len = buf.readUInt16BE(offset + 2);
      if (len < 2) break;
      if (marker >= 0xc0 && marker <= 0xc3) {
        if (offset + 8 >= buf.length) break;
        return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
      }
      offset += 2 + len;
    }
  }
  // WebP: RIFF....WEBP
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buf.length >= 30) {
      const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width: w, height: h };
    }
    if (chunk === "VP8 " && buf.length >= 30) {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

export function validateDataUrlMinSize(dataUrl, minWidth = 512, minHeight = 512) {
  const m = String(dataUrl || "").match(/^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/);
  if (!m) return { ok: false, error: "invalid_data_url", message: "图片格式无效" };
  const buf = Buffer.from(m[2], "base64");
  const dims = getImageDimensions(buf);
  if (!dims) return { ok: false, error: "unreadable_image", message: "无法解析图片尺寸，请上传 JPG/PNG/WebP 图片" };
  if (dims.width < minWidth || dims.height < minHeight) {
    return {
      ok: false,
      error: "photo_too_small",
      message: `照片分辨率不能低于 ${minWidth}×${minHeight}（当前为 ${dims.width}×${dims.height}）`,
      dims,
    };
  }
  return { ok: true, dims };
}

export function saveBase64DataUrl(dataUrl, prefix = "img") {
  const m = String(dataUrl || "").match(/^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1];
  const extMap = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/ogg": ".ogg",
  };
  const ext = extMap[mime] || ".bin";
  const filename = `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
  const fullPath = path.join(uploadsDir, filename);
  fs.writeFileSync(fullPath, Buffer.from(m[2], "base64"));
  return `/uploads/${filename}`;
}

export function readUploadAsDataUrl(urlPath) {
  if (!urlPath || !urlPath.startsWith("/uploads/")) return "";
  const filename = path.basename(urlPath);
  const fullPath = path.join(uploadsDir, filename);
  if (!fs.existsSync(fullPath)) return "";
  const ext = path.extname(filename).toLowerCase();
  const mimeMap = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
  };
  const mime = mimeMap[ext] || "application/octet-stream";
  const b64 = fs.readFileSync(fullPath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

export const uploadsRouter = Router();

uploadsRouter.post("/", upload.single("file"), (req, res) => {
  if (req.file) {
    return res.json({ url: `/uploads/${req.file.filename}` });
  }
  if (req.body?.dataUrl) {
    const url = saveBase64DataUrl(req.body.dataUrl, req.body.prefix || "upload");
    if (!url) return res.status(400).json({ error: "invalid_data_url" });
    return res.json({ url });
  }
  return res.status(400).json({ error: "no_file_provided" });
});
