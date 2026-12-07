import fs from "node:fs";
import path from "node:path";
import * as ort from "onnxruntime-node";
import sharp from "sharp";

export type UpscaleMode = "photo" | "art" | "logo" | "auto";
export type UpscaleScale = 2 | 4;
export type UpscaleNoiseLevel = 0 | 1 | 2 | 3;

interface LoadedWaifuSession {
  session: ort.InferenceSession;
  inputName: string;
  outputName: string;
  scale: UpscaleScale;
  padIn: number;
  tileInputSize: number;
  modelKey: string;
}

const sessionCache = new Map<string, LoadedWaifuSession>();
const HF_WAIFU2X_BASE =
  "https://huggingface.co/deepghs/waifu2x_onnx/resolve/main/20250502/onnx_models";

function sanitizeStem(raw: string, fallback: string): string {
  const cleaned = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return cleaned || fallback;
}

function resolveModelSpec(mode: "photo" | "art", scale: UpscaleScale, noise: UpscaleNoiseLevel) {
  // Photo: Swin-UNet Photo (razor-sharp faces, textures, real photos, 2x or 4x)
  // Art/Logo: CUnet Art for ultra-fast 2x crisp vectors/logos; Swin-UNet Art for 4x!
  const n = Math.max(0, Math.min(3, Math.round(noise))) as UpscaleNoiseLevel;
  if (mode === "art" && scale === 2) {
    return {
      key: `art_noise${n}_scale2x`,
      localName: `art_noise${n}_scale2x.onnx`,
      remoteUrl: `${HF_WAIFU2X_BASE}/cunet/art/noise${n}_scale2x.onnx`,
      scale: 2 as UpscaleScale,
      tileInputSize: 256,
    };
  }
  const family = mode === "art" ? "art" : "photo";
  return {
    key: `${family}_noise${n}_scale${scale}x`,
    localName: `${family}_noise${n}_scale${scale}x.onnx`,
    remoteUrl: `${HF_WAIFU2X_BASE}/swin_unet/${family}/noise${n}_scale${scale}x.onnx`,
    scale,
    tileInputSize: 256,
  };
}

async function ensureWaifuSession(params: {
  modelsDir: string;
  mode: "photo" | "art";
  scale: UpscaleScale;
  noise: UpscaleNoiseLevel;
}): Promise<LoadedWaifuSession> {
  const spec = resolveModelSpec(params.mode, params.scale, params.noise);
  const cached = sessionCache.get(spec.key);
  if (cached) return cached;

  fs.mkdirSync(params.modelsDir, { recursive: true });
  const modelPath = path.join(params.modelsDir, spec.localName);

  if (!fs.existsSync(modelPath) || fs.statSync(modelPath).size < 100_000) {
    console.log(`[waifu2x-onnx] Downloading ${spec.localName} from HuggingFace...`);
    const resp = await fetch(spec.remoteUrl, {
      headers: { "User-Agent": "NexusAgents-Waifu2x/1.0" },
      signal: AbortSignal.timeout(90_000),
    });
    if (!resp.ok) {
      throw new Error(`No se pudo descargar el modelo Waifu2x ONNX (${resp.status}): ${spec.remoteUrl}`);
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    fs.writeFileSync(modelPath, buf);
  }

  const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ["cpu"],
    graphOptimizationLevel: "all",
  });
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];

  // Dynamically probe exact crop offset / input padding so EVERY Waifu2x model aligns pixel-perfectly!
  const probeIn = 64;
  const probeTensor = new ort.Tensor("float32", new Float32Array(3 * probeIn * probeIn).fill(0.5), [1, 3, probeIn, probeIn]);
  const probeOut = await session.run({ [inputName]: probeTensor });
  const outH = Number(probeOut[outputName].dims[2]);
  const padIn = Math.max(0, Math.round((probeIn * spec.scale - outH) / (2 * spec.scale)));

  const loaded: LoadedWaifuSession = {
    session,
    inputName,
    outputName,
    scale: spec.scale,
    padIn,
    tileInputSize: spec.tileInputSize,
    modelKey: spec.key,
  };
  sessionCache.set(spec.key, loaded);
  return loaded;
}

/**
 * Dilates RGB colors outward from opaque silhouette pixels into adjacent transparent pixels (alpha < 16).
 * Prevents dark/white halo bleeding around hair, shoulders and logos during neural super-resolution!
 */
function bleedRgbIntoTransparentPixels(rgba: Buffer, w: number, h: number, passes = 12): Uint8Array {
  const rgb = new Uint8Array(w * h * 3);
  const mask = new Uint8Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3];
    if (a >= 16) {
      rgb[i * 3] = rgba[i * 4];
      rgb[i * 3 + 1] = rgba[i * 4 + 1];
      rgb[i * 3 + 2] = rgba[i * 4 + 2];
      mask[i] = 1;
    }
  }

  const nextRgb = new Uint8Array(rgb);
  const nextMask = new Uint8Array(mask);
  const offsets = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];

  for (let pass = 0; pass < passes; pass++) {
    let changed = false;
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const idx = rowOff + x;
        if (mask[idx]) continue;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let cnt = 0;
        for (let k = 0; k < 8; k++) {
          const nIdx = idx + offsets[k];
          const nx = x + (k === 0 || k === 3 || k === 5 ? -1 : k === 2 || k === 4 || k === 7 ? 1 : 0);
          const ny = y + (k <= 2 ? -1 : k >= 5 ? 1 : 0);
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          if (mask[nIdx]) {
            rSum += rgb[nIdx * 3];
            gSum += rgb[nIdx * 3 + 1];
            bSum += rgb[nIdx * 3 + 2];
            cnt++;
          }
        }
        if (cnt > 0) {
          nextRgb[idx * 3] = Math.round(rSum / cnt);
          nextRgb[idx * 3 + 1] = Math.round(gSum / cnt);
          nextRgb[idx * 3 + 2] = Math.round(bSum / cnt);
          nextMask[idx] = 1;
          changed = true;
        }
      }
    }
    rgb.set(nextRgb);
    mask.set(nextMask);
    if (!changed) break;
  }

  return rgb;
}

function reflectCoord(c: number, max: number): number {
  if (max <= 1) return 0;
  let v = c;
  while (v < 0 || v >= max) {
    if (v < 0) v = -v;
    if (v >= max) v = 2 * max - 2 - v;
  }
  return v;
}

/**
 * Runs seamless tiled Waifu2x ONNX inference over an RGB uint8 buffer (W x H x 3)
 * and returns upscaled RGB uint8 buffer ((W * scale) x (H * scale) x 3).
 */
async function runTiledWaifu2xRgb(
  rgb: Uint8Array,
  w: number,
  h: number,
  loaded: LoadedWaifuSession,
): Promise<Uint8Array> {
  const { session, inputName, outputName, scale, padIn, tileInputSize } = loaded;
  const outW = w * scale;
  const outH = h * scale;
  const outRgb = new Uint8Array(outW * outH * 3);

  const innerIn = tileInputSize - 2 * padIn; // e.g., 240 for Swin-UNet, 220 for CUnet
  const innerOut = innerIn * scale;
  const tileFloats = new Float32Array(3 * tileInputSize * tileInputSize);
  const planeSize = tileInputSize * tileInputSize;

  for (let ty = 0; ty < h; ty += innerIn) {
    const validInH = Math.min(innerIn, h - ty);
    const validOutH = validInH * scale;
    for (let tx = 0; tx < w; tx += innerIn) {
      const validInW = Math.min(innerIn, w - tx);
      const validOutW = validInW * scale;

      // Fill NCHW float32 [0..1] tile with reflection border padding
      for (let py = 0; py < tileInputSize; py++) {
        const sy = reflectCoord(ty - padIn + py, h);
        const srcRow = sy * w;
        const dstRow = py * tileInputSize;
        for (let px = 0; px < tileInputSize; px++) {
          const sx = reflectCoord(tx - padIn + px, w);
          const sIdx = (srcRow + sx) * 3;
          const dIdx = dstRow + px;
          tileFloats[dIdx] = rgb[sIdx] / 255;
          tileFloats[planeSize + dIdx] = rgb[sIdx + 1] / 255;
          tileFloats[2 * planeSize + dIdx] = rgb[sIdx + 2] / 255;
        }
      }

      const inputTensor = new ort.Tensor("float32", tileFloats, [1, 3, tileInputSize, tileInputSize]);
      const result = await session.run({ [inputName]: inputTensor });
      const outTensor = result[outputName];
      const outData = outTensor.data as Float32Array;
      const actualOutH = Number(outTensor.dims[2]);
      const actualOutW = Number(outTensor.dims[3]);
      const outPlane = actualOutH * actualOutW;

      const dstBaseY = ty * scale;
      const dstBaseX = tx * scale;
      const copyH = Math.min(validOutH, actualOutH);
      const copyW = Math.min(validOutW, actualOutW);
      for (let oy = 0; oy < copyH; oy++) {
        const dstRow = (dstBaseY + oy) * outW + dstBaseX;
        const srcRow = oy * actualOutW;
        for (let ox = 0; ox < copyW; ox++) {
          const sIdx = srcRow + ox;
          const dIdx = (dstRow + ox) * 3;
          outRgb[dIdx] = Math.max(0, Math.min(255, Math.round(outData[sIdx] * 255)));
          outRgb[dIdx + 1] = Math.max(0, Math.min(255, Math.round(outData[outPlane + sIdx] * 255)));
          outRgb[dIdx + 2] = Math.max(0, Math.min(255, Math.round(outData[2 * outPlane + sIdx] * 255)));
        }
      }
    }
  }

  return outRgb;
}

/**
 * Resolves any input image source (base64, url, localPath, mediaFileName) to a Buffer.
 */
async function resolveSourceBuffer(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  mediaDir: string;
}): Promise<{ buffer: Buffer; label: string }> {
  if (params.base64) {
    const clean = params.base64.includes(",") ? params.base64.split(",")[1] : params.base64;
    return { buffer: Buffer.from(clean, "base64"), label: "chat_image" };
  }
  if (params.localPath && fs.existsSync(params.localPath)) {
    return { buffer: fs.readFileSync(params.localPath), label: path.basename(params.localPath, path.extname(params.localPath)) };
  }
  if (params.mediaFileName) {
    const candidates = [
      path.join(params.mediaDir, params.mediaFileName),
      path.join(params.mediaDir, "cutouts", params.mediaFileName),
      path.join(params.mediaDir, "web-images", params.mediaFileName),
      path.join(params.mediaDir, "stock", params.mediaFileName),
      path.join(params.mediaDir, "designs", params.mediaFileName),
      path.join(params.mediaDir, "ai-backgrounds", params.mediaFileName),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        return { buffer: fs.readFileSync(c), label: path.basename(c, path.extname(c)) };
      }
    }
  }
  if (params.url) {
    // Fast local disk shortcut if URL points to this Remotion server's /media/*
    const m = params.url.match(/\/media\/(cutouts|web-images|stock|designs|ai-backgrounds|upscaled)\/([^?#]+)/i);
    if (m) {
      const diskPath = path.join(params.mediaDir, m[1], decodeURIComponent(m[2]));
      if (fs.existsSync(diskPath)) {
        return { buffer: fs.readFileSync(diskPath), label: path.basename(diskPath, path.extname(diskPath)) };
      }
    }
    const resp = await fetch(params.url, {
      headers: { "User-Agent": "NexusAgents-Waifu2x/1.0" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) throw new Error(`No se pudo descargar la imagen (${resp.status}) desde ${params.url}`);
    return { buffer: Buffer.from(await resp.arrayBuffer()), label: "remote_image" };
  }
  throw new Error("Debes enviar 'url', 'localPath', 'mediaFileName' o 'base64' (attachmentIndex) para escalar la imagen.");
}

/**
 * Low-level Buffer-to-Buffer Waifu2x Neural Super-Resolution preserving RGBA transparency cleanly.
 * Can be called directly from `enhanceSubjectPhoto` OR from the `POST /image/upscale` endpoint!
 */
export async function upscaleImageBufferWaifu2x(params: {
  inputBuffer: Buffer;
  scale?: UpscaleScale;
  mode?: UpscaleMode;
  noise?: UpscaleNoiseLevel;
  sharpen?: number; // 0..1 optional subtle final micro-contrast
  preserveAlpha?: boolean;
  maxInputEdge?: number; // safety cap before upscaling (default 1400px so 2x <= 2800px)
  modelsDir: string;
}): Promise<{
  buffer: Buffer;
  inputWidth: number;
  inputHeight: number;
  outputWidth: number;
  outputHeight: number;
  hasTransparency: boolean;
  engine: string;
  elapsedMs: number;
}> {
  const started = Date.now();
  const scale: UpscaleScale = params.scale === 4 ? 4 : 2;
  const noise: UpscaleNoiseLevel =
    params.noise === 0 || params.noise === 2 || params.noise === 3 ? params.noise : 1;
  const maxInputEdge = params.maxInputEdge ?? (scale === 4 ? 960 : 1500);
  const preserveAlpha = params.preserveAlpha !== false;

  // Normalize orientation & guard against massive 4000px inputs blowing up 4x into 16000px!
  let prepPipe = sharp(params.inputBuffer).rotate().ensureAlpha();
  const initMeta = await prepPipe.metadata();
  const rawW = initMeta.width || 1;
  const rawH = initMeta.height || 1;
  if (Math.max(rawW, rawH) > maxInputEdge) {
    prepPipe = prepPipe.resize({ width: maxInputEdge, height: maxInputEdge, fit: "inside", withoutEnlargement: true });
  }

  const { data: rgbaBuf, info } = await prepPipe.raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;

  // Detect real transparency
  let transparentCount = 0;
  for (let i = 3; i < rgbaBuf.length; i += 4) {
    if (rgbaBuf[i] < 250) transparentCount++;
  }
  const hasTransparency = preserveAlpha && transparentCount > 0;

  // Auto-detect art/logo vs photo when mode === "auto"
  let effectiveMode: "photo" | "art" =
    params.mode === "art" || params.mode === "logo" ? "art" : "photo";
  if (params.mode === "auto" || !params.mode) {
    // Logos/icons tend to have small dimensions + lots of flat identical neighboring pixels
    let flatPairs = 0;
    let totalPairs = 0;
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w - 1; x += 4) {
        const i1 = (y * w + x) * 4;
        const i2 = i1 + 4;
        if (rgbaBuf[i1 + 3] < 200 || rgbaBuf[i2 + 3] < 200) continue;
        totalPairs++;
        const diff =
          Math.abs(rgbaBuf[i1] - rgbaBuf[i2]) +
          Math.abs(rgbaBuf[i1 + 1] - rgbaBuf[i2 + 1]) +
          Math.abs(rgbaBuf[i1 + 2] - rgbaBuf[i2 + 2]);
        if (diff <= 4) flatPairs++;
      }
    }
    const flatRatio = flatPairs / Math.max(1, totalPairs);
    effectiveMode = flatRatio > 0.68 && Math.max(w, h) <= 900 ? "art" : "photo";
  }

  // Alpha-safe RGB preparation: bleed opaque edge colors into transparent pixels so neural kernels NEVER create black/white halos!
  let rgbIn: Uint8Array;
  if (hasTransparency) {
    rgbIn = bleedRgbIntoTransparentPixels(rgbaBuf, w, h, effectiveMode === "art" ? 16 : 12);
  } else {
    rgbIn = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      rgbIn[i * 3] = rgbaBuf[i * 4];
      rgbIn[i * 3 + 1] = rgbaBuf[i * 4 + 1];
      rgbIn[i * 3 + 2] = rgbaBuf[i * 4 + 2];
    }
  }

  const outW = w * scale;
  const outH = h * scale;
  let upscaledRgb: Uint8Array;
  let engineName = "";

  try {
    const loaded = await ensureWaifuSession({
      modelsDir: params.modelsDir,
      mode: effectiveMode,
      scale,
      noise,
    });
    upscaledRgb = await runTiledWaifu2xRgb(rgbIn, w, h, loaded);
    engineName = `waifu2x-onnx:${loaded.modelKey}`;
  } catch (err) {
    // Graceful high-quality Lanczos3 + unsharp fallback if model cannot be downloaded offline
    console.warn("[waifu2x-onnx] Fallback to Lanczos3 sharpening:", err instanceof Error ? err.message : err);
    const fb = await sharp(Buffer.from(rgbIn), { raw: { width: w, height: h, channels: 3 } })
      .resize(outW, outH, { kernel: sharp.kernel.lanczos3 })
      .sharpen({ sigma: 1.0, m1: 0.9, m2: 1.4 })
      .raw()
      .toBuffer();
    upscaledRgb = new Uint8Array(fb);
    engineName = "lanczos3-unsharp-fallback";
  }

  let finalBuf: Buffer;
  if (hasTransparency) {
    // Extract & cleanly upscale Alpha channel (always read exact info.channels so sharp NEVER causes stride stripes!)
    const alphaIn = Buffer.alloc(w * h);
    for (let i = 0; i < w * h; i++) {
      alphaIn[i] = rgbaBuf[i * 4 + 3];
    }
    const alphaRes = await sharp(alphaIn, { raw: { width: w, height: h, channels: 1 } })
      .resize(outW, outH, { kernel: sharp.kernel.lanczos3 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const alphaUp = alphaRes.data;
    const aCh = alphaRes.info.channels;

    const outRgba = Buffer.alloc(outW * outH * 4);
    for (let i = 0; i < outW * outH; i++) {
      const a = alphaUp[i * aCh];
      outRgba[i * 4] = upscaledRgb[i * 3];
      outRgba[i * 4 + 1] = upscaledRgb[i * 3 + 1];
      outRgba[i * 4 + 2] = upscaledRgb[i * 3 + 2];
      outRgba[i * 4 + 3] = a < 4 ? 0 : a > 251 ? 255 : a;
    }

    let outPipe = sharp(outRgba, { raw: { width: outW, height: outH, channels: 4 } });
    if (params.sharpen && params.sharpen > 0.05) {
      const s = Math.max(0.05, Math.min(1, params.sharpen));
      outPipe = outPipe.sharpen({ sigma: 0.7, m1: 0.5, m2: 0.9 * s });
    }
    finalBuf = await outPipe.png({ compressionLevel: 6 }).toBuffer();
  } else {
    let outPipe = sharp(Buffer.from(upscaledRgb), { raw: { width: outW, height: outH, channels: 3 } });
    if (params.sharpen && params.sharpen > 0.05) {
      const s = Math.max(0.05, Math.min(1, params.sharpen));
      outPipe = outPipe.sharpen({ sigma: 0.7, m1: 0.5, m2: 0.9 * s });
    }
    finalBuf = await outPipe.png({ compressionLevel: 6 }).toBuffer();
  }

  return {
    buffer: finalBuf,
    inputWidth: w,
    inputHeight: h,
    outputWidth: outW,
    outputHeight: outH,
    hasTransparency,
    engine: engineName,
    elapsedMs: Date.now() - started,
  };
}

/**
 * Full API service for `POST /image/upscale` (Waifu2x ONNX 2x/4x Super-Resolution with 100% Alpha Preservation).
 */
export async function upscaleImageFile(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  fileName?: string;
  scale?: UpscaleScale;
  mode?: UpscaleMode;
  noise?: UpscaleNoiseLevel;
  sharpen?: number;
  preserveAlpha?: boolean;
  returnBase64?: boolean;
  mediaDir: string;
  modelsDir: string;
  baseUrl: string;
}) {
  const upscaledDir = path.join(params.mediaDir, "upscaled");
  fs.mkdirSync(upscaledDir, { recursive: true });

  const { buffer: srcBuf, label } = await resolveSourceBuffer(params);
  const res = await upscaleImageBufferWaifu2x({
    inputBuffer: srcBuf,
    scale: params.scale,
    mode: params.mode,
    noise: params.noise,
    sharpen: params.sharpen ?? 0.25,
    preserveAlpha: params.preserveAlpha !== false,
    modelsDir: params.modelsDir,
  });

  const stem = sanitizeStem(params.fileName || label, "upscaled");
  const outName = `${stem}_waifu${params.scale === 4 ? "4x" : "2x"}_${Date.now()}.png`;
  const outPath = path.join(upscaledDir, outName);
  fs.writeFileSync(outPath, res.buffer);

  const downloadUrl = `${params.baseUrl}/media/upscaled/${encodeURIComponent(outName)}`;

  const stills: Array<Record<string, unknown>> = [];
  if (params.returnBase64 !== false) {
    // Render crisp preview over dark checker-friendly studio backdrop if transparent so Vision sees sharpness + clean edges!
    const resized = await sharp(res.buffer)
      .resize({ width: 960, height: 960, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const rMeta = await sharp(resized).metadata();
    const rw = rMeta.width || 512;
    const rh = rMeta.height || 512;

    let previewBuf: Buffer;
    if (res.hasTransparency) {
      const bg = await sharp({
        create: { width: rw, height: rh, channels: 4, background: { r: 22, g: 28, b: 42, alpha: 1 } },
      })
        .composite([{ input: resized, left: 0, top: 0 }])
        .jpeg({ quality: 88 })
        .toBuffer();
      previewBuf = bg;
    } else {
      previewBuf = await sharp(resized).jpeg({ quality: 88 }).toBuffer();
    }

    stills.push({
      label: `Imagen mejorada con Waifu2x (${res.inputWidth}×${res.inputHeight} → ${res.outputWidth}×${res.outputHeight}${res.hasTransparency ? " · PNG transparente intacto" : ""})`,
      width: res.outputWidth,
      height: res.outputHeight,
      imageFormat: "png",
      downloadUrl,
      base64: `data:image/jpeg;base64,${previewBuf.toString("base64")}`,
    });
  }

  return {
    ok: true,
    kind: "upscaled_image",
    engine: res.engine,
    fileName: outName,
    url: downloadUrl,
    downloadUrl,
    inputWidth: res.inputWidth,
    inputHeight: res.inputHeight,
    width: res.outputWidth,
    height: res.outputHeight,
    scale: params.scale === 4 ? 4 : 2,
    hasTransparency: res.hasTransparency,
    elapsedMs: res.elapsedMs,
    fileSizeBytes: res.buffer.length,
    stills,
  };
}
