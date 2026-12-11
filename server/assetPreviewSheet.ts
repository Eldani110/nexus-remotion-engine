import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { fetchRemoteImageWithRetry, isWikimediaUrl } from "./webImageService";

const execFileAsync = promisify(execFile);

export interface VisualAssetPreviewInput {
  index: number; // 1-based badge number (#01, #02, ...)
  label: string;
  mediaType?: "image" | "video";
  localPath?: string;
  previewUrl?: string;
  durationSec?: number;
}

export interface VisualAssetPreviewSheet {
  id: string;
  sheetIndex: number;
  totalSheets: number;
  fileName: string;
  downloadUrl: string;
  imageFormat: "jpeg";
  tileCount: number;
  label: string;
  base64?: string;
}

function findSystemFontFile(): string | null {
  const candidates = [
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "C:\\Windows\\Fonts\\arialbd.ttf",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function sanitizeBadgeLabel(raw: string, maxLen = 34): string {
  const cleaned = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ._\-/#[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}...` : cleaned;
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%");
}

async function fetchRemoteThumbToFile(url: string, destPath: string): Promise<boolean> {
  try {
    const resp = await fetchRemoteImageWithRetry(url, 8000);
    if (!resp.ok) return false;
    const ct = (resp.headers.get("content-type") || "").toLowerCase();
    if (ct && !ct.includes("image") && !ct.includes("octet-stream")) return false;
    const arr = Buffer.from(await resp.arrayBuffer());
    if (arr.length < 256 || arr.length > 12 * 1024 * 1024) return false;
    fs.writeFileSync(destPath, arr);
    return true;
  } catch {
    return false;
  }
}

/**
 * Generates crisp visual contact sheet(s) (up to 4x4 = 16 tiles per sheet) for Stock photos/videos
 * and Web Images so multimodal AI agents SEE every candidate or downloaded asset with their own eyes
 * BEFORE placing it in the TSX composition!
 */
export async function buildAssetVisualContactSheet(params: {
  items: VisualAssetPreviewInput[];
  stillsDir: string;
  baseUrl: string;
  sheetPrefix: string;
  sheetTitle: string;
  orientation?: "landscape" | "portrait" | "square" | "any";
  maxItems?: number;
  returnBase64?: boolean;
}): Promise<VisualAssetPreviewSheet[]> {
  const maxItems = Math.max(1, Math.min(48, params.maxItems ?? 32));
  const capped = (params.items || []).slice(0, maxItems);
  if (capped.length === 0) return [];

  const isPortrait = params.orientation === "portrait";
  const tileW = isPortrait ? 240 : 360;
  const tileH = isPortrait ? 360 : 204;
  const fontFile = findSystemFontFile();
  const fontArg = fontFile ? `:fontfile='${escapeDrawtext(fontFile)}'` : "";

  fs.mkdirSync(params.stillsDir, { recursive: true });
  const tempDir = path.join(params.stillsDir, `.as_${crypto.randomUUID().slice(0, 8)}`);
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    const renderedPaths: Array<{ idx: number; path: string }> = [];
    const hasWikiThumbs = capped.some((it) => it.previewUrl && isWikimediaUrl(it.previewUrl));
    // Throttle concurrency gently on Wikimedia to prevent triggering thumb.wikimedia.org HTTP 429 burst limits
    const CONCURRENCY = hasWikiThumbs ? 2 : 5;

    for (let start = 0; start < capped.length; start += CONCURRENCY) {
      if (hasWikiThumbs && start > 0) {
        await new Promise((r) => setTimeout(r, 220));
      }
      const batch = capped.slice(start, start + CONCURRENCY);
      await Promise.all(
        batch.map(async (item, offset) => {
          const i = start + offset;
          const outTile = path.join(tempDir, `tile_${String(i).padStart(3, "0")}.jpg`);
          let inputPath: string | null = null;
          let isVideo = item.mediaType === "video";

          if (item.localPath && fs.existsSync(item.localPath)) {
            inputPath = item.localPath;
            const ext = path.extname(item.localPath).toLowerCase();
            if ([".mp4", ".mov", ".webm", ".mkv"].includes(ext)) isVideo = true;
          } else if (item.previewUrl) {
            const rawThumb = path.join(tempDir, `raw_${String(i).padStart(3, "0")}.img`);
            const ok = await fetchRemoteThumbToFile(item.previewUrl, rawThumb);
            if (ok) {
              inputPath = rawThumb;
              isVideo = false; // previewUrl is already a JPEG/PNG thumbnail
            }
          }

          if (!inputPath) return;

          const typeTag = item.mediaType === "video" ? "VID" : "IMG";
          const safeLabel = sanitizeBadgeLabel(item.label, isPortrait ? 22 : 34);
          const badge = escapeDrawtext(`#${String(item.index).padStart(2, "0")} [${typeTag}] ${safeLabel}`);

          const vf = [
            `scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease`,
            `pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#0b1120`,
            `drawbox=x=3:y=3:w=${tileW - 6}:h=24:color=black@0.80:t=fill`,
            `drawtext=text='${badge}'${fontArg}:x=8:y=8:fontsize=13:fontcolor=white`,
          ].join(",");

          const tryExtract = async (seekSec: number | null): Promise<boolean> => {
            try {
              const ffArgs = [
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                ...(seekSec !== null && seekSec > 0 ? ["-ss", seekSec.toFixed(2)] : []),
                "-i",
                inputPath!,
                "-frames:v",
                "1",
                "-vf",
                vf,
                "-q:v",
                "4",
                outTile,
              ];
              await execFileAsync("ffmpeg", ffArgs, { timeout: 12_000 });
              return fs.existsSync(outTile) && fs.statSync(outTile).size > 400;
            } catch {
              return false;
            }
          };

          let ok = false;
          if (isVideo) {
            const seekT =
              item.durationSec && item.durationSec > 1.2
                ? Math.min(3.0, Math.max(0.4, item.durationSec * 0.3))
                : 0.6;
            ok = await tryExtract(seekT);
            if (!ok) ok = await tryExtract(null);
          } else {
            ok = await tryExtract(null);
          }

          if (ok) {
            renderedPaths.push({ idx: i, path: outTile });
          }
        }),
      );
    }

    renderedPaths.sort((a, b) => a.idx - b.idx);
    if (renderedPaths.length === 0) return [];

    const TILES_PER_SHEET = 16;
    const totalSheets = Math.ceil(renderedPaths.length / TILES_PER_SHEET);
    const sheets: VisualAssetPreviewSheet[] = [];

    for (let sIdx = 0; sIdx < totalSheets; sIdx++) {
      const chunk = renderedPaths.slice(sIdx * TILES_PER_SHEET, (sIdx + 1) * TILES_PER_SHEET);
      if (chunk.length === 0) continue;

      const sheetDir = path.join(tempDir, `s_${sIdx}`);
      fs.mkdirSync(sheetDir, { recursive: true });
      chunk.forEach((c, localI) => {
        fs.copyFileSync(c.path, path.join(sheetDir, `t_${String(localI).padStart(3, "0")}.jpg`));
      });

      const cols = chunk.length <= 2 ? chunk.length : chunk.length <= 4 ? 2 : chunk.length <= 9 ? 3 : 4;
      const rows = Math.ceil(chunk.length / cols);

      const safePrefix = params.sheetPrefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20) || "assets";
      const id = `asset_${safePrefix}_${sIdx + 1}_${crypto.randomUUID().slice(0, 6)}`;
      const fileName = `${id}.jpg`;
      const outSheetPath = path.join(params.stillsDir, fileName);

      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-framerate",
          "1",
          "-i",
          path.join(sheetDir, "t_%03d.jpg"),
          "-vf",
          `tile=${cols}x${rows}:padding=4:margin=6:color=#020617`,
          "-frames:v",
          "1",
          "-q:v",
          "4",
          outSheetPath,
        ],
        { timeout: 20_000 },
      );

      if (!fs.existsSync(outSheetPath)) continue;

      const downloadUrl = `${params.baseUrl}/stills/${fileName}`;
      const sheetSuffix = totalSheets > 1 ? ` (Hoja ${sIdx + 1}/${totalSheets})` : "";
      const label = `Hoja visual de recursos: ${params.sheetTitle}${sheetSuffix} (${chunk.length} miniatura${chunk.length === 1 ? "" : "s"})`;
      const base64 =
        params.returnBase64 !== false
          ? `data:image/jpeg;base64,${fs.readFileSync(outSheetPath).toString("base64")}`
          : undefined;

      sheets.push({
        id,
        sheetIndex: sIdx + 1,
        totalSheets,
        fileName,
        downloadUrl,
        imageFormat: "jpeg",
        tileCount: chunk.length,
        label,
        ...(base64 ? { base64 } : {}),
      });
    }

    return sheets;
  } catch (err) {
    console.warn("[assetPreviewSheet] Warning:", err instanceof Error ? err.message : err);
    return [];
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
