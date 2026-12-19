import cors from "cors";
import crypto from "node:crypto";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import express, { type NextFunction, type Request, type Response } from "express";
import { bundle } from "@remotion/bundler";
import {
  getCompositions,
  makeCancelSignal,
  renderMedia,
  renderStill,
  selectComposition,
  type CancelSignal,
} from "@remotion/renderer";
import { enableTailwind } from "@remotion/tailwind-v4";
import { build as esbuildBundle } from "esbuild";
import { z } from "zod";
import { buildOpenApiSpec } from "./openapi";
import { AVAILABLE_ICON_NAMES } from "../src/IconLibrary";
import {
  getCustomDir,
  readCustomRegistry,
  restoreCustomState,
  snapshotCustomState,
  validateAndNormalizeComponentCode,
  validateCompositionId,
  withCustomMutationLock,
  writeCustomRegistryAndIndex,
  type CustomCompositionMeta,
} from "./customCompositions";
import {
  applyYouTubeSceneMutation,
  deleteYouTubeProjectFile,
  generateYouTubeCompositionTsx,
  listYouTubeSnapshots,
  loadYouTubeProject,
  loadYouTubeSnapshot,
  normalizeAndComputeTimeline,
  probeLocalAudioDurationSec,
  saveYouTubeProject,
  type BuildYouTubeProjectInput,
  type UpdateYouTubeSceneInput,
} from "./youtubeVideoBuilder";
import {
  ensureWhisperModelDownloaded,
  listWhisperModelsStatus,
  transcribeMediaFile,
  type TranscriptSegment,
} from "./whisperService";
import {
  auditRoughCutOutput,
  buildClipEditorialAudit,
  type ClipEditorialAudit,
} from "./editorialAudit";
import { executeTimelineVisualAudit, pickSmartTsxPreviewTimestamps } from "./timelineAuditService";
import { scanCompositionScenesDom } from "./layoutAuditService";
import { buildAssetVisualContactSheet, type VisualAssetPreviewInput } from "./assetPreviewSheet";
import {
  getMusicDir,
  listLocalMusicTracks,
  MUSIC_MOODS_CATALOG,
  searchRoyaltyFreeMusic,
  selectAndCacheMusicTrack,
} from "./musicService";
import {
  ensureStarterSfxPack,
  getSfxDir,
  listLocalSfx,
  searchSfxBank,
  selectAndCacheSfx,
  SFX_CATEGORIES_CATALOG,
} from "./sfxService";
import {
  getStockDir,
  getStockProvidersStatus,
  listLocalStockMedia,
  searchStockMedia,
  selectAndCacheStockMedia,
  type StockMediaFilter,
  type StockOrientation,
  type StockSourceFilter,
} from "./stockService";
import {
  fetchAndCacheWebImages,
  getWebImagesDir,
  listLocalWebImages,
  searchInternetImages,
  type WebImageOrientation,
  type WebImageSourceFilter,
} from "./webImageService";
import { AVAILABLE_GOOGLE_FONTS } from "../src/FontsLibrary";
import {
  detectSpeechSegments,
  executeAudioEdit,
  isAudioFileName,
  normalizeAudioFileInPlace,
  renderStudioAudioMix,
} from "./audioMastering";
import {
  analyzeClipAudioQuality,
  executeRoughCut,
  generateVideoContactSheet,
  probeFullMediaStreams,
  replaceVideoAudioTrack,
  type ContactSheetResult,
} from "./mediaEditorialService";
import {
  renderGraphicDesign,
  renderGraphicCarousel,
  renderThumbnailVariants,
  auditDesignImage,
  removeImageBackground,
  enhanceSubjectPhoto,
  preparePhotoBackground,
  extractImagePalette,
  analyzeReferenceDesign,
  SERVER_DESIGN_PRESETS,
  type PhotoGradePreset,
} from "./graphicDesignService";
import {
  composeDesign,
  DESIGN_TEMPLATES_CATALOG,
  editDesignLayers,
  inspectDesignLayersFast,
  previewLayerVariants,
  refineDesign,
  rollbackDesign,
  type ComposeDesignRecipe,
  type DesignTemplateId,
  type SemanticLayerAction,
} from "./designComposerService";
import { inspectDesignLayers } from "./spatialLayerService";
import sharp from "sharp";
import {
  AI_BACKGROUND_CATEGORIES,
  getAiBackgroundsDir,
  importAiBackgroundToVault,
  listLocalAiBackgrounds,
  searchAiBackgroundBank,
  selectAiBackground,
} from "./aiBackgroundBankService";
import {
  upscaleImageFile,
  type UpscaleMode,
  type UpscaleNoiseLevel,
  type UpscaleScale,
} from "./upscaleImageService";
import {
  downloadYoutubeResource,
  getYoutubeDir,
  getYoutubeVideoInfo,
  listDownloadedYoutubeFiles,
  type YoutubeAudioFormat,
  type YoutubeDownloadMode,
  type YoutubeQuality,
} from "./youtubeService";
import {
  generateVoiceover,
  getVoiceoversDir,
  getVoiceProvidersStatus,
  listLocalVoiceovers,
  listProviderVoices,
  normalizeVoiceProvider,
  testVoiceProvider,
} from "./voiceoverService";
import {
  downloadVectorIllustration,
  getLottieDir,
  getVectorsDir,
  importLottieAnimation,
  listLocalLottieAnimations,
  searchIconifyVectors,
  searchVectorIllustrations,
  selectIconifyVector,
  type VectorStyleFilter,
} from "./vectorAssetsService";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
const ENV_PATH = path.join(PROJECT_ROOT, ".env");
if (fs.existsSync(ENV_PATH) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(ENV_PATH);
}

const PORT = Number(process.env.PORT ?? 3030);
const HOST = process.env.HOST ?? "0.0.0.0";
const API_KEY = process.env.REMOTION_API_KEY?.trim() || "";
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") || "";
const MAX_CONCURRENT_RENDERS = Math.max(
  1,
  Number(process.env.MAX_CONCURRENT_RENDERS ?? 1),
);

const execFileAsync = promisify(execFile);

const ENGINE_VERSION: string = (() => {
  try {
    const raw = fs.readFileSync(path.join(PROJECT_ROOT, "package.json"), "utf-8");
    const parsed = JSON.parse(raw);
    return typeof parsed?.version === "string" ? parsed.version : "1.0.0";
  } catch {
    return "1.0.0";
  }
})();

let currentGitCommit = "unknown";
async function refreshGitCommit(): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: PROJECT_ROOT,
      timeout: 4000,
    });
    const hash = stdout.trim();
    if (hash) currentGitCommit = hash;
  } catch {
    // Non-git installation or git unavailable
  }
  return currentGitCommit;
}
void refreshGitCommit();

async function runUpdaterScript(scriptArgs: string[], timeoutMs = 180_000): Promise<Record<string, unknown>> {
  const scriptPath = path.join(PROJECT_ROOT, "scripts", "update.mjs");
  if (!fs.existsSync(scriptPath)) {
    throw new Error("scripts/update.mjs no encontrado en el servidor Remotion.");
  }
  try {
    const { stdout } = await execFileAsync(process.execPath, [scriptPath, ...scriptArgs, "--json"], {
      cwd: PROJECT_ROOT,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    return JSON.parse(stdout.trim() || "{}");
  } catch (err: any) {
    const stdout = typeof err?.stdout === "string" ? err.stdout.trim() : "";
    if (stdout.startsWith("{")) {
      try {
        return JSON.parse(stdout);
      } catch {
        // Fall through
      }
    }
    throw new Error(err?.stderr?.trim() || err?.message || "Error ejecutando scripts/update.mjs");
  }
}

let updateInProgress = false;

const ENTRY_POINT = path.join(PROJECT_ROOT, "src", "index.ts");
const DEFAULT_OUTPUT_DIR = path.join(PROJECT_ROOT, "out", "api");
const DEFAULT_MEDIA_DIR = path.join(PROJECT_ROOT, "media");

function resolveUserDirPath(rawPath: string | undefined, fallback: string): string {
  const trimmed = String(rawPath || "").trim();
  if (!trimmed) return fallback;
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.resolve(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

let OUTPUT_DIR = resolveUserDirPath(process.env.OUTPUT_DIR, DEFAULT_OUTPUT_DIR);
let STILLS_DIR = path.join(OUTPUT_DIR, "stills");
let MEDIA_DIR = resolveUserDirPath(process.env.MEDIA_DIR, DEFAULT_MEDIA_DIR);
let DESIGNS_DIR = path.join(MEDIA_DIR, "designs");
let CUTOUTS_DIR = path.join(MEDIA_DIR, "cutouts");

function ensureStorageDirs(mediaDir: string, outputDir: string): void {
  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(path.join(outputDir, "stills"), { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });
  for (const sub of [
    "designs",
    "cutouts",
    "ai-backgrounds",
    "upscaled",
    "youtube",
    "voiceovers",
    "vectors",
    "lottie",
    "music",
    "sfx",
    "stock",
    "web-images",
  ]) {
    fs.mkdirSync(path.join(mediaDir, sub), { recursive: true });
  }
}

function applyStorageDirectories(nextMediaDir: string, nextOutputDir: string): void {
  ensureStorageDirs(nextMediaDir, nextOutputDir);
  MEDIA_DIR = nextMediaDir;
  DESIGNS_DIR = path.join(MEDIA_DIR, "designs");
  CUTOUTS_DIR = path.join(MEDIA_DIR, "cutouts");
  OUTPUT_DIR = nextOutputDir;
  STILLS_DIR = path.join(OUTPUT_DIR, "stills");
}

function upsertEnvKeys(updates: Record<string, string | null>): void {
  let content = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, "utf-8") : "";
  const lines = content ? content.split(/\r?\n/) : [];
  const handled = new Set<string>();

  const nextLines = lines.filter((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!match) return true;
    const key = match[1];
    if (!(key in updates)) return true;
    handled.add(key);
    const val = updates[key];
    return val !== null; // Remove line if null (reset to default)
  }).map((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!match) return line;
    const key = match[1];
    if (!(key in updates)) return line;
    const val = updates[key];
    return val === null ? line : `${key}=${val}`;
  });

  for (const [key, val] of Object.entries(updates)) {
    if (!handled.has(key) && val !== null) {
      nextLines.push(`${key}=${val}`);
    }
  }

  const finalText = nextLines.join("\n").replace(/\n+$/, "") + "\n";
  fs.writeFileSync(ENV_PATH, finalText, { encoding: "utf-8", mode: 0o600 });
}

applyStorageDirectories(MEDIA_DIR, OUTPUT_DIR);

// Ensure src/custom/index.tsx always exists on fresh multi-PC clones without overwriting local registry.json!
try {
  const bootEntries = readCustomRegistry(PROJECT_ROOT);
  writeCustomRegistryAndIndex(PROJECT_ROOT, bootEntries);
} catch (bootErr) {
  console.warn("[remotion-api] Bootstrap src/custom warning:", bootErr instanceof Error ? bootErr.message : bootErr);
}

const MEDIA_MIME_BY_EXT: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".aac": "audio/aac",
  ".opus": "audio/opus",
  ".weba": "audio/webm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

async function probeMediaMetadata(filePath: string): Promise<{
  durationSec?: number;
  width?: number;
  height?: number;
  fps?: number;
}> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      { timeout: 8000 },
    );
    const parsed = JSON.parse(stdout || "{}");
    const videoStream = Array.isArray(parsed.streams)
      ? parsed.streams.find((s: any) => s.codec_type === "video")
      : null;
    const rawDuration = Number(parsed?.format?.duration ?? videoStream?.duration);
    const durationSec =
      Number.isFinite(rawDuration) && rawDuration > 0
        ? Number(rawDuration.toFixed(2))
        : undefined;
    let fps: number | undefined;
    const rawRate = String(videoStream?.avg_frame_rate || videoStream?.r_frame_rate || "");
    if (rawRate.includes("/")) {
      const [num, den] = rawRate.split("/").map(Number);
      if (num > 0 && den > 0) fps = Number((num / den).toFixed(2));
    }
    return {
      durationSec,
      width: videoStream?.width ? Number(videoStream.width) : undefined,
      height: videoStream?.height ? Number(videoStream.height) : undefined,
      fps,
    };
  } catch {
    return {};
  }
}

const CODEC_EXT: Record<string, string> = {
  h264: "mp4",
  h265: "mp4",
  vp8: "webm",
  vp9: "webm",
  gif: "gif",
  mp3: "mp3",
  wav: "wav",
  aac: "aac",
};

const renderRequestSchema = z
  .object({
    compositionId: z.string().min(1).optional(),
    composition: z.string().min(1).optional(),
    id: z.string().min(1).optional(),
    inputProps: z.record(z.string(), z.unknown()).optional(),
    props: z.record(z.string(), z.unknown()).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    codec: z
      .enum(["h264", "h265", "vp8", "vp9", "gif", "mp3", "wav", "aac"])
      .default("h264"),
    imageFormat: z.enum(["jpeg", "png"]).default("jpeg"),
    draft: z.boolean().default(false),
    wait: z.boolean().default(false),
    webhookUrl: z.string().url().optional(),
  })
  .transform((val) => ({
    compositionId: val.compositionId ?? val.composition ?? val.id ?? "AgentVideo",
    inputProps: val.inputProps ?? val.props ?? val.data ?? {},
    codec: val.codec,
    imageFormat: val.imageFormat,
    draft: val.draft,
    wait: val.wait,
    webhookUrl: val.webhookUrl,
  }));

const upsertCompositionSchema = z.object({
  id: z.string().min(2).max(64).optional(),
  compositionId: z.string().min(2).max(64).optional(),
  code: z.string().min(10),
  width: z.coerce.number().int().min(320).max(3840).default(1080),
  height: z.coerce.number().int().min(320).max(3840).default(1920),
  fps: z.coerce.number().int().min(15).max(60).default(30),
  durationInFrames: z.coerce.number().int().min(1).max(216000).optional(),
  durationInSeconds: z.coerce.number().min(0.5).max(3600).optional(),
  defaultProps: z.record(z.string(), z.unknown()).default({}),
  description: z.string().optional().transform((v) => (typeof v === "string" ? v.trim().slice(0, 800) : undefined)),
});

const stillRequestSchema = z
  .object({
    compositionId: z.string().min(1).optional(),
    composition: z.string().min(1).optional(),
    id: z.string().min(1).optional(),
    frame: z.coerce.number().int().min(0).default(0),
    frames: z.array(z.coerce.number().int().min(0)).max(4).optional(),
    inputProps: z.record(z.string(), z.unknown()).default({}),
    imageFormat: z.enum(["png", "jpeg"]).default("jpeg"),
    scale: z.coerce.number().min(0.25).max(1).optional(),
    jpegQuality: z.coerce.number().int().min(40).max(100).default(82),
    returnBase64: z.boolean().default(false),
  })
  .transform((val) => ({
    compositionId: val.compositionId ?? val.composition ?? val.id ?? "AgentVideo",
    frame: val.frame,
    frames: val.frames && val.frames.length > 0 ? val.frames : undefined,
    inputProps: val.inputProps,
    imageFormat: val.imageFormat,
    scale: val.scale ?? (val.returnBase64 ? 0.65 : 1),
    jpegQuality: val.jpegQuality,
    returnBase64: val.returnBase64,
  }));

type JobStatus = "queued" | "rendering" | "completed" | "failed" | "cancelled";

interface RenderJob {
  id: string;
  compositionId: string;
  codec: keyof typeof CODEC_EXT;
  imageFormat: "jpeg" | "png";
  draft?: boolean;
  inputProps: Record<string, unknown>;
  webhookUrl?: string;
  status: JobStatus;
  progress: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  outputPath?: string;
  fileSizeBytes?: number;
  error?: string;
  cancel?: () => void;
  cancelSignal?: CancelSignal;
  completionPromise?: Promise<RenderJob>;
  resolveCompletion?: (job: RenderJob) => void;
}

const jobs = new Map<string, RenderJob>();
const queue: string[] = [];
let activeRenders = 0;

let serveUrlPromise: Promise<string> | null = null;
let currentServeUrl: string | null = null;

const PLAYER_ENTRY = path.join(PROJECT_ROOT, "src", "PlayerPreviewApp.tsx");
const PLAYER_BUNDLE_DIR = path.join(os.tmpdir(), "remotion-player-preview-bundle");
let playerBundleVersion = Date.now();
let playerBundlePromise: Promise<void> | null = null;

async function ensurePlayerBundle(forceRebuild = false): Promise<void> {
  const outJs = path.join(PLAYER_BUNDLE_DIR, "player.js");
  if (!forceRebuild && fs.existsSync(outJs) && !playerBundlePromise) {
    return;
  }
  if (!forceRebuild && playerBundlePromise) {
    return playerBundlePromise;
  }
  playerBundlePromise = (async () => {
    try {
      // Ensure src/custom/index.tsx exports CUSTOM_COMPOSITION_MAP
      const entries = readCustomRegistry(PROJECT_ROOT);
      writeCustomRegistryAndIndex(PROJECT_ROOT, entries);
      fs.mkdirSync(PLAYER_BUNDLE_DIR, { recursive: true });
      const t0 = Date.now();
      await esbuildBundle({
        entryPoints: [PLAYER_ENTRY],
        bundle: true,
        format: "iife",
        platform: "browser",
        target: ["es2020"],
        minify: true,
        jsx: "automatic",
        define: {
          "process.env.NODE_ENV": '"production"',
        },
        outfile: outJs,
      });
      playerBundleVersion = Date.now();
      console.log(`[remotion-api] Live @remotion/player bundle ready in ${Date.now() - t0}ms`);
    } catch (err) {
      console.warn("[remotion-api] Live player bundle build warning:", err instanceof Error ? err.message : err);
    } finally {
      playerBundlePromise = null;
    }
  })();
  return playerBundlePromise;
}

async function ensureBundle(forceRebuild = false): Promise<string> {
  if (!forceRebuild && currentServeUrl) {
    return currentServeUrl;
  }
  if (!forceRebuild && serveUrlPromise) {
    return serveUrlPromise;
  }

  serveUrlPromise = (async () => {
    console.log(`[remotion-api] Bundling ${ENTRY_POINT}...`);
    const started = Date.now();
    // Ensure custom index is always up to date with CUSTOM_COMPOSITION_MAP
    const entries = readCustomRegistry(PROJECT_ROOT);
    writeCustomRegistryAndIndex(PROJECT_ROOT, entries);
    const prevServeUrl = currentServeUrl;
    const url = await bundle({
      entryPoint: ENTRY_POINT,
      rspack: true,
      bundlerOverride: enableTailwind,
    });
    currentServeUrl = url;
    // Automatically purge stale /tmp/remotion-webpack-bundle-* dirs so tmpfs NEVER fills up (ENOSPC)!
    try {
      const tmpRoot = os.tmpdir();
      const activeBase = path.basename(url);
      for (const entry of fs.readdirSync(tmpRoot)) {
        if (entry.startsWith("remotion-webpack-bundle-") && entry !== activeBase) {
          fs.rmSync(path.join(tmpRoot, entry), { recursive: true, force: true });
        }
      }
      if (prevServeUrl && prevServeUrl !== url && prevServeUrl.startsWith(tmpRoot)) {
        fs.rmSync(prevServeUrl, { recursive: true, force: true });
      }
    } catch {}
    console.log(
      `[remotion-api] Bundle ready in ${Date.now() - started}ms -> ${url}`,
    );
    void ensurePlayerBundle(true);
    return url;
  })();

  try {
    return await serveUrlPromise;
  } catch (err) {
    serveUrlPromise = null;
    throw err;
  }
}

function getBaseUrl(req: Request): string {
  if (PUBLIC_BASE_URL) {
    return PUBLIC_BASE_URL;
  }
  const proto = req.headers["x-forwarded-proto"]?.toString() || req.protocol;
  const host = req.headers["x-forwarded-host"]?.toString() || req.get("host");
  return `${proto}://${host}`;
}

const STUDIO_BASE_URL = (process.env.REMOTION_STUDIO_URL || "http://localhost:3000").replace(/\/+$/, "");
const STUDIO_PORT = (() => {
  try {
    const u = new URL(STUDIO_BASE_URL);
    return u.port || (u.protocol === "https:" ? "443" : "3000");
  } catch {
    return "3000";
  }
})();
let studioStartPromise: Promise<boolean> | null = null;

async function isRemotionStudioReachable(): Promise<boolean> {
  try {
    const resp = await fetch(STUDIO_BASE_URL, { signal: AbortSignal.timeout(1200) });
    return resp.ok || resp.status < 500;
  } catch {
    return false;
  }
}

async function ensureRemotionStudioRunning(): Promise<boolean> {
  if (await isRemotionStudioReachable()) return true;
  if (studioStartPromise) return studioStartPromise;

  studioStartPromise = (async () => {
    try {
      const studioLogPath = path.join(os.tmpdir(), "remotion-studio.log");
      const outFd = fs.openSync(studioLogPath, "a");
      const childEnv: NodeJS.ProcessEnv = { ...process.env, PORT: STUDIO_PORT, NODE_ENV: "development" };
      const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
      const child = spawn(npxCmd, ["remotion", "studio", "--port", STUDIO_PORT], {
        cwd: PROJECT_ROOT,
        env: childEnv,
        detached: true,
        shell: process.platform === "win32",
        windowsHide: true,
        stdio: ["ignore", outFd, outFd],
      });
      child.unref();
      fs.closeSync(outFd);
      console.log(`[remotion-api] Auto-starting Remotion Studio (${STUDIO_BASE_URL}) in background...`);
    } catch (err) {
      console.warn("[remotion-api] Could not auto-start Remotion Studio:", err instanceof Error ? err.message : err);
      return false;
    }

    for (let i = 0; i < 35; i++) {
      await new Promise((r) => setTimeout(r, 450));
      if (await isRemotionStudioReachable()) {
        return true;
      }
    }
    return false;
  })().finally(() => {
    studioStartPromise = null;
  });

  return studioStartPromise;
}

function buildStudioUrls(baseUrl: string, compositionId: string) {
  const safeId = encodeURIComponent(compositionId);
  return {
    studioUrl: `${baseUrl}/studio/${safeId}`,
    studioDirectUrl: `${STUDIO_BASE_URL}/${safeId}`,
    playerUrl: `${baseUrl}/player/${safeId}`,
  };
}

function serializeJob(job: RenderJob, baseUrl: string) {
  const readyDownloadUrl =
    job.status === "completed"
      ? `${baseUrl}/renders/${job.id}/download`
      : null;
  const studioLinks = buildStudioUrls(baseUrl, job.compositionId);
  return {
    id: job.id,
    jobId: job.id,
    renderId: job.id,
    compositionId: job.compositionId,
    codec: job.codec,
    status: job.status,
    progress: Number(job.progress.toFixed(4)),
    progressPercent: Math.round(job.progress * 100),
    createdAt: job.createdAt,
    startedAt: job.startedAt ?? null,
    finishedAt: job.finishedAt ?? null,
    fileSizeBytes: job.fileSizeBytes ?? null,
    statusUrl: `${baseUrl}/renders/${job.id}`,
    downloadUrl: readyDownloadUrl,
    videoUrl: readyDownloadUrl,
    ...studioLinks,
    outputPath: job.status === "completed" ? job.outputPath ?? null : null,
    error: job.error ?? null,
  };
}

function buildCapabilitiesPayload() {
  const customCompositions = readCustomRegistry(PROJECT_ROOT).map((c) => ({
    id: c.id,
    width: c.width,
    height: c.height,
    fps: c.fps,
    durationInFrames: c.durationInFrames,
    durationInSeconds: Number((c.durationInFrames / c.fps).toFixed(2)),
    description: c.description || "",
    updatedAt: c.updatedAt,
  }));

  return {
    customCompositionApi: {
      enabled: true,
      description:
        "Permite a los agentes diseñar y programar CUALQUIER composición libre desde cero en React/TSX + CSS + SVG + Tailwind v4, compilarla automáticamente con Remotion/Rspack (con rollback atómico si hay errores) y renderizarla de inmediato.",
      endpoints: {
        createOrUpdate: "POST /compositions (o PUT /compositions/:id)",
        patchComposition: "PATCH /compositions/:id (o POST /compositions/:id/patch — edición quirúrgica find/replace sin reenviar el archivo completo, con rollback atómico)",
        readSource: "GET /compositions/:id/source",
        delete: "DELETE /compositions/:id",
        listMedia: "GET /media (lista clips locales con duración, resolución y URL)",
        importMedia: "POST /media/import (importa videos/audios desde localPath, url o Google Drive driveFileId)",
        deleteMedia: "DELETE /media/:fileName",
        inspectMediaFrames: "POST /media/inspect-frames (genera hoja de contactos visual 3x3 con timestamps impresos para que el modelo de visión inspeccione clips crudos/B-roll)",
        analyzeClipsBatch: "POST /media/analyze-batch (importa, transcribe con Whisper, mide calidad/energía vocal y genera hojas de contactos de múltiples clips en una sola llamada)",
        roughCut: "POST /media/rough-cut (ensambla y corta múltiples clips con FFmpeg: normaliza resolución/fps y -14 LUFS, micro-crossfade de audio 35ms, overlays B-roll y re-transcripción alineada)",
        replaceAudio: "POST /video/replace-audio (o POST /renders/:id/replace-audio — cambia solo el audio de un MP4 ya renderizado en ~1s sin re-renderizar video)",
        transcribeMedia: "POST /media/:fileName/transcribe (o POST /transcribe — usa Whisper local con selector de modelo, timestamps por palabra, captions karaoke y silencios)",
        whisperModels: "GET /whisper/models y POST /whisper/models/download",
        searchMusic: "GET /music/search?mood=...&q=... (busca música 100% libre de derechos CC0/Dominio Público en bóveda local + Openverse + Internet Archive + Wikimedia Commons)",
        selectMusic: "POST /music/select (descarga/cachea automáticamente una pista CC0 normalizada a -20 LUFS con EQ de hueco vocal — 14 moods)",
        listSfx: "GET /sfx (lista el banco local de efectos de sonido SFX pre-cargados y cacheados)",
        searchSfx: "GET /sfx/search?category=...&q=... (busca efectos de sonido CC0 en bóveda local + Openverse)",
        selectSfx: "POST /sfx/select (devuelve o descarga y normaliza a -16 LUFS un SFX listo para <Sequence from={...}><Audio src={sfxUrl} /></Sequence>)",
        listStock: "GET /stock?mediaType=image|video|both (lista fotos y videos B-roll de stock ya cacheados en media/stock/)",
        searchStock: "GET /stock/search?q=...&mediaType=image|video|both&orientation=landscape|portrait|square&source=all|pexels|pixabay|openverse (busca fotos y videos HD en Pexels + Pixabay + Openverse)",
        selectStock: "POST /stock/select (descarga a media/stock/ 1..N fotos/videos de stock o un LOTE multi-escena 'requests: [{ label, query, mediaType, orientation, count }]' listo para <Img> y <OffthreadVideo>)",
        listWebImages: "GET /web-images (lista imágenes reales de internet ya descargadas y cacheadas en media/web-images/)",
        searchWebImages: "GET /web-images/search?q=...&source=all|web|wikimedia|wikipedia&orientation=landscape|portrait|square&minWidth=550 (busca imágenes reales en internet: personas históricas, marcas, logos, lugares específicos, noticias)",
        downloadWebImage: "POST /web-images/download (descarga a media/web-images/ cualquier URL directa de internet o busca y descarga por query / LOTE 'requests: [{ label, query | url, orientation, count }]' validado para <Img>)",
        livePlayerPreview: "GET /player/:compositionId (vista previa interactiva en vivo con @remotion/player sin renderizar)",
        auditTimeline: "POST /audit-timeline (o POST /compositions/:id/audit-timeline — auditoría visual + geométrica DOM completa sin puntos ciegos: renderiza hojas de contactos con guía CIAN de Safe Zone y recuadros ROJOS Rayos X sobre colisiones/desbordes + detecta pantallas negras, vacías, congeladas, colisiones reales entre bloques, texto recortado e invasión de Safe Zones)",
        inspectScenes: "POST /inspect-scenes (o POST /audit-layout — QA rápido de Dirección de Arte por escenas en ~3s: mide geometría DOM real en Chromium 1:1 para detectar colisiones, desbordes, texto cortado, invasión de Safe Zones y desbalance vertical + devuelve Hoja de Contactos HD 3x3 con guías CIAN y recuadros ROJOS directamente a tu visión multimodal)",
        scanLayout: "POST /scan-layout (o POST /compositions/:id/scan-layout — ESCÁNER DOM AUTOMÁTICO SIN CAPTURAS en ~2s: 0 imágenes, 0 tokens de visión; barre 3 fases [30%, 65%, 86%] de TODAS las escenas en 1 pestaña Chromium para detectar colisiones tardías, bloques rotados en Flexbox pisando vecinos, desbordes, Safe Zones, filas descentradas, escenas vacías y bloques pequeños)",
        draftRender: "POST /renders/draft (o POST /renders con draft: true — borrador rápido 360p ~6-8x más veloz)",
        mixAudio: "POST /audio/mix (mezcla estudio FFmpeg: voz a -14 LUFS + música de fondo a volumen estable constante sin bajadas/subidas al hablar + fade-in/out)",
        editAudio: "POST /audio/edit (edita y limpia pistas de audio MP3/WAV con Smart-Snap PCM 20ms: comprime silencios largos 'removeLongSilences: true', elimina tomas duplicadas/errores 'removeRanges' o ensambla 'segments' en un solo MP3 CBR 48kHz -14 LUFS sin usar <Audio startFrom> en TSX)",
        normalizeAudio: "POST /audio/normalize (normaliza LUFS y extrae speechSegments de un audio existente)",
        listAiBackgrounds: "GET /ai-backgrounds (lista los fondos pre-hechos en la bóveda local media/ai-backgrounds/ y las 13 categorías temáticas disponibles, incluida editorial_office)",
        searchAiBackgrounds: "GET /ai-backgrounds/search?category=editorial_office|podcast_studio|rivalry_vs|wealth_luxury|tech_cyber|finance_market|history_vintage|dark_drama|studio_spotlight|abstract_energy|space_epic|mystery_crime|minimal_clean&q=... (busca fondos TEMÁTICOS de alta calidad en Fotografía Editorial HD + Pixabay AI + Wallhaven 16:9 + Bóveda filtrada por tema, con Hoja Visual #01..#09 para inspección)",
        selectAiBackground: "POST /ai-backgrounds/select (descarga/cachea localmente en 16:9 HD un fondo del Banco de Fondos IA listo para compose_design o PhotoBackdrop)",
        importAiBackground: "POST /ai-backgrounds/import (guarda tus propios fondos hechos con Midjourney/Flux/Leonardo desde el chat attachmentIndex, URL o localPath en la bóveda permanente)",
        composeDesign: "POST /design/compose (MOTOR ESTUDIO DE 36 PLANTILLAS VIRALES CALIBRADAS — elige la plantilla exacta según el tipo de video: empire_origin, narrator_bio_sepia, founder_tragedy_stone, documentary_epic_center, dual_world_empire_hook, brand_liquid_emblem, editorial_duotone_live, ensemble_ceo_lineup, editorial_split_question, podcast_guest_truth, creator_white_props, keynote_stage_gold, speaker_yellow_box, creator_arc_workflow, icon_swarm_banner, brand_crown_growth, luxury_product_split, monochrome_brand_drama, downfall_arrow_logo, origin_product_vintage, rivalry_dual, brand_history, podcast_hero_quote, podcast_faceoff_bold, dark_studio_podcast, debate_hero_column, podcast_stacked_bars, intimate_glow_portrait, editorial_bw_highlight, mentor_keynote_waves, geopolitics_news_split, concept_diagram_behind, curve_story_grid, editorial_collage, split_compare, before_after_clean; genera TSX envuelto en <DesignLayerStage> editable por capas + Rayos X Espaciales reales + snapshot v1 para rollback)",
        refineDesign: "POST /design/refine (atajo semántico para cambiar textos, colores, escala global o reemplazar fotos/fondos de un diseño creado con compose_design)",
        inspectLayers: "POST /design/inspect-layers (INSPECTOR ESPACIAL REAL DE CAPAS EN CHROMIUM 1:1 + SHARP ALFA: mide cajas visibles reales visibleBox sin transparencia, zIndex, eyeLineY y faceDangerBox de cada persona, matriz de colisiones/solapes, zonas libres freeZones y genera Rayos X reales con coordenadas en 1280x720)",
        editLayers: "POST /design/edit-layers (MANIPULACIÓN QUIRÚRGICA EN < 1s CON HOT-CHROMIUM LIVE-PROPS + SOLVERS SEMÁNTICOS: mueve dx/dy, escala, voltea flipX, rota, reordena zIndex, oculta visible:false, iguala iluminación brightness/contrast/saturate/warmth, agrega/elimina capas extra image/text/glow/arrow o ejecuta semanticActions: align_eye_lines, fix_overlaps, put_text_behind_subject, put_text_in_front, connect_arrow)",
        previewLayerVariants: "POST /design/preview-batch (PREVISUALIZACIÓN EN LOTE < 2s: prueba 2 a 4 micro-ajustes de capas en paralelo en la pestaña Hot-Chromium y devuelve una Hoja Comparativa HD #A/#B/#C/#D en un solo turno sin sobrescribir tu diseño)",
        rollbackDesign: "POST /design/rollback (HISTORIAL & UNDO: revierte al instante un diseño a su versión anterior vN si una iteración empeoró la composición)",
        listDesignTemplates: "GET /design/templates (lista las 36 plantillas virales calibradas de YouTube y sus campos JSON exactos)",
        renderDesign: "POST /design/render (MOTOR PRINCIPAL DE ESTUDIO LIBRE — renderiza cualquier composición TSX personalizada de miniatura, post, infografía o flyer en PNG/JPG/WebP a resolución completa en ~2s + ejecuta Auditoría DOM Rayos X en Chromium 1:1 + Contraste Local WCAG detrás de cada texto + Mapa de Peso Visual por Cuadrantes + test 240px móvil + control automático de hombros)",
        analyzeReference: "POST /design/analyze-reference (Reference Blueprint Extractor: analiza cualquier imagen de referencia —URL, localPath o chat attachmentIndex— y devuelve dimensiones/preset, paleta HEX real, temperatura de luz, mapa de peso visual por cuadrantes y receta de grilla/SmartPortrait para clonar su arquitectura profesional con tu contenido)",
        auditDesign: "POST /design/audit (auditoría matemática + TSX de un diseño/miniatura ya creado o renderizado: score 0-100, visualBalance por cuadrantes, darkPixelPct, contrastSpread, zona 14:25 y defectos accionables)",
        renderCarousel: "POST /design/carousel (renderiza en lote las láminas 0..N-1 de un carrusel en PNG/JPG a resolución completa + hoja visual de contactos QA)",
        renderThumbnailVariants: "POST /design/thumbnail-variants (renderiza 2-4 variantes A/B/C de miniatura desde los frames 0..N-1 + genera Simulador de Feed Real de YouTube Desktop y Móvil 220px con reloj 14:25 + designAudits automáticos)",
        removeBackground: "POST /image/remove-bg (recorta el fondo localmente en PNG transparente con @imgly/background-removal-node — acepta base64/chat attachmentIndex, url, localPath o mediaFileName)",
        enhanceSubject: "POST /image/enhance-subject (recorte local + acabado Camera Raw/Clarity + tonos históricos warm_sepia/cinematic_warm/noir + Light Wrap/Rim-Light direccional real en el borde alfa exterior)",
        prepareBackground: "POST /image/prepare-background (crop inteligente + desenfoque óptico + Color Grading/LUT cinematográfico + viñeta + gradiente protector detrás del texto)",
        extractPalette: "POST /image/palette (extrae colores dominantes HEX y paleta recomendada accentColor/rimGlowColor/darkBackground de cualquier foto o logo real)",
        upscaleImage: "POST /image/upscale (super-resolución Waifu2x ONNX 2x/4x local respetando 100% transparencia RGBA)",
        searchVectors: "GET o POST /vectors/search?query=...&style=all|color|duotone|logos|outline&limit=12 (busca en 200,000+ vectores profesionales de Iconify con Hoja Visual #01..#12)",
        selectVector: "POST /vectors/select (descarga SVG + PNG 512px transparente a media/vectors/ listo para <Img> o <VectorShowcase>)",
        searchIllustrations: "GET o POST /vectors/illustrations?query=...&limit=9 (busca ilustraciones vectoriales transparentes en Pixabay Vectors + Iconify color con Hoja Visual)",
        downloadIllustration: "POST /vectors/download-illustration (guarda ilustración vectorial en media/vectors/)",
        importLottie: "POST /lottie/import (importa animación Lottie JSON de After Effects en media/lottie/ para <MotionLottie src={url} />)",
        listLottie: "GET /lottie/list (lista animaciones Lottie locales)",
        youtubeInfo: "POST /youtube/info (metadatos, capítulos, resoluciones e idiomas de subtítulos de YouTube)",
        youtubeDownload: "POST /youtube/download (descarga video MP4 H.264, audio MP3/WAV/M4A o subtítulos de YouTube con recorte opcional startSec/endSec)",
        youtubeSubtitles: "POST /youtube/subtitles (descarga subtítulos SRT/TXT limpios deduplicados + timestamps)",
        generateVoiceover: "POST /voice/generate (locuciones IA con Fish Audio y ElevenLabs, auto-chunking y normalización -14 LUFS)",
        listVoices: "GET o POST /voice/voices (lista y busca voces clonadas y de biblioteca en Fish Audio / ElevenLabs)",
      },
      graphicDesignPresets: Object.values(SERVER_DESIGN_PRESETS),
      availablePackagesInCode: [
        "react",
        "remotion (AbsoluteFill, Sequence, Series, Audio, Img, OffthreadVideo, interpolate, spring, Easing, random, staticFile, useCurrentFrame, useVideoConfig)",
        "../LayoutKit (GUARDARRAÍLES INVISIBLES + RELOJ MAESTRO + FÍSICA 30FPS PARA REELS 9:16 Y MOTION GRAPHICS 16:9/1:1 — 0% estilo forzado, 100% libertad creativa: SafeCanvas con 3 franjas físicas header/stage/caption + Safe Zones automáticas Reels/TikTok/YouTube/Square, FitText, SafeStack, SafeRow, SmartCaptions audioUrl={AUDIO}, useAudioTranscript, syncBeatsToWords, MotionScene, MotionItem, SmartSfx, useSafeArea, getSafeAreaInsets — también re-exportados desde ../MotionGraphicsKit)",
        "../MotionGraphicsKit (LIBRERÍA PRINCIPAL DE MOTION GRAPHICS DE NIVEL ESTUDIO — 12 componentes universales + 6 temas editoriales + TODO LayoutKit re-exportado [SafeCanvas, FitText, SafeStack, SafeRow, SmartCaptions, MotionScene, MotionItem, SmartSfx, useAudioTranscript, syncBeatsToWords]: CinematicCamera, FilmAtmosphere, KineticHeadline, EditorialHighlightCard, DocumentStampCard, NotificationStack, HeroMetricCard, SplitCompareStage, CalloutStage, EditorialPhotoPin, ProcessFlowStrip, VectorShowcase, MotionLottie, MOTION_THEMES)",
        "../TransitionsKit (LIBRERÍA PRINCIPAL DE TRANSICIONES CINEMATOGRÁFICAS DE NIVEL ESTUDIO — reemplaza fade/slide/wipe planos por 10 transiciones estilo After Effects/Premiere: whipPan con motion blur direccional, zoomThrough hiper-zoom óptico, filmBurn 35mm light leak, flashExposure destello cámara, glitchSplit RGB cromático, diagonalShutter hoja iluminada, irisReveal apertura circular, perspectiveSwing 3D con sombreado real, blurDissolve desenfoque óptico, curtainSplit cortina con brillo + timings whipTiming, snapTiming, cinematicTiming, impactSpringTiming + helper pickTransition y TransitionSfx + re-exporta TransitionSeries, linearTiming, springTiming)",
        "@remotion/lottie (Lottie — animaciones vectoriales After Effects sincronizadas frame a frame)",
        "lucide-react (1,500+ iconos vectoriales profesionales: ShieldAlert, Scale, Gavel, Coins, TrendingUp, Rocket, Brain, Sparkles, CheckCircle2, etc.)",
        "@remotion/transitions (TransitionSeries, linearTiming, springTiming) y @remotion/transitions/fade, /slide, /wipe, /flip",
        "../DesignStudioKit (BLOQUES ATÓMICOS DE CALIDAD PHOTOSHOP/FIGMA SIN PLANTILLAS RÍGIDAS — también re-exportados en ../DesignBlocks: useDesignGrid grilla matemática de 12 columnas y tercios col/row/area, SmartPortrait anclaje por línea de ojos y escala 1:1 de cabeza con doble sombra y armonización ambiental, StudioAtmosphere pegamento óptico 3 planos con backlight/scrim/light-leak/bokeh/grano, BalancedHeadline tipografía balanceada con auto-fit y halo protector de contraste)",
        "../DesignBlocks (Lego de Estudio para diseñar CUALQUIER formato desde 0: AutoFitText, PhotoBackdrop, MultiColumnBackdrop, StudioStageBackdrop, MultiSubjectRow, FramedPhoto, MagazineMasthead, OfferBurstBadge, CensoredBar + re-exporta useDesignGrid, SmartPortrait, StudioAtmosphere, BalancedHeadline)",
        "../ThumbnailArchetypes (26 PLANTILLAS VIRALES DE MINIATURAS DE YOUTUBE CALIBRADAS A ESTUDIO + FLECHA PROFESIONAL <StudioCurvedArrow />: EmpireOriginDocumentary, NarratorBioSepia, FounderTragedyStone, DocumentaryEpicCenter, DualWorldEmpireHook, BrandLiquidEmblem, EditorialDuotoneLive, MonochromeBrandDrama, DownfallArrowLogo, OriginProductVintage, RivalryDualPortrait, BrandHistoryBanner, PodcastHeroQuote, PodcastFaceoffBold, DarkStudioPodcast, DebateHeroColumn, PodcastStackedBars, IntimateGlowPortrait, EditorialBwHighlight, MentorKeynoteWaves, GeopoliticsNewsSplit, ConceptDiagramBehind, CurveStoryGrid, EditorialCollage, SplitCompare, BeforeAfterClean + StudioCurvedArrow, GrungeBrushBanner, FilmGrainOverlay, LightLeakOverlay, PaperTextureOverlay, HighlighterText, TornPaperPhoto — también disponibles directo en ../ViralThumbnailTemplates)",
        "../GraphicDesignKit (ThumbnailCanvas, ImpactText, CutoutSubject, AccentBadge, AnnotationArrow, AnnotationCircle, InfographicCanvas, KpiStatCard, TimelineSteps, CompareSplit, GraphicBarChart, GraphicDonutChart, CarouselSlide, DESIGN_PRESETS — también re-exporta todos los ThumbnailArchetypes)",
        "../ChartsLibrary (AnimatedBarChart, AnimatedLineChart, AnimatedDonutChart, ProgressRing, AnimatedCounter, ComparisonBadge, TimelineSteps)",
        "../FontsLibrary (loadVideoFont: " + AVAILABLE_GOOGLE_FONTS.join(", ") + ")",
        "../AudioMixLibrary (AudioMix, SmartBackgroundMusic, VoiceTrack — mezcla de voz + música de fondo a volumen estable constante con fade-in/out suave)",
        "../IconLibrary (AnimatedIconBadge — soporta los 54+ iconos propios + los 1,500+ de lucide-react por nombre)",
        "Tailwind CSS v4 (className) y estilos inline CSS (NO dibujar ilustraciones con <svg> primitivo a mano)",
      ],
      stockMediaProviders: getStockProvidersStatus(),
      musicMoods: MUSIC_MOODS_CATALOG.map((m) => ({
        id: m.id,
        label: m.label,
        idealFor: m.idealFor,
        recommendedVolume: m.recommendedVolume,
      })),
      sfxCategories: SFX_CATEGORIES_CATALOG.map((c) => ({
        id: c.id,
        label: c.label,
        idealFor: c.idealFor,
        recommendedVolume: c.recommendedVolume,
      })),
      whisper: listWhisperModelsStatus(),
      installedCustomCompositions: customCompositions,
    },
    compositionsRecommended: {
      ReelPro: "Vertical 1080x1920 con safe zones Instagram/TikTok, iconos SVG animados, karaoke y barra de progreso",
      AgentVideo: "Horizontal 1920x1080 (acepta format: 'reel' | 'vertical' | 'square' | 'landscape' o width/height custom)",
      SquareSocial: "Cuadrado 1080x1080 para Feed Instagram / LinkedIn",
    },
    videoOptions: {
      format: ["landscape", "reel", "vertical", "square"],
      backgroundStyle: ["animated-mesh", "radial-orbs", "grid-glow", "particles", "solid"],
      captionStyle: ["karaoke", "pill", "highlight", "minimal"],
      transitionStyle: ["fade", "slide-up", "slide-left", "zoom", "none"],
      fontFamily: ["inter", "poppins", "montserrat", "mono", "serif"],
      watermarkPosition: ["top-left", "top-right", "bottom-left", "bottom-right"],
      audioTracks: ["audioUrl + audioVolume (voz en off)", "musicUrl + musicVolume (música de fondo en loop)"],
      extras: ["safeZones (boolean)", "showProgressBar (boolean)", "showSceneCounter (boolean)"],
    },
    sceneOptions: {
      layout: ["hero", "icon-focus", "stat", "bullets", "quote", "cta", "split", "comparison"],
      iconAnimation: ["spring-pop", "pulse", "float", "spin-settle", "bounce"],
      icons: AVAILABLE_ICON_NAMES,
      customIconSupport: "También acepta iconEmoji (cualquier emoji) y customSvgPath (string o string[] de SVG path d en viewBox 0 0 24 24)",
      captionsSupport: [
        "narration: string (se divide automáticamente en frases karaoke de 2-4 palabras)",
        "captions: string[] (frases karaoke sincronizadas automáticamente)",
        "captions: [{ text, startSec?, endSec?, highlightWord? }]",
      ],
      mediaSupport: [
        "imageUrl + imageMode ('background' | 'card' | 'top') + imageKenBurns (boolean)",
        "videoUrl (B-roll de fondo)",
      ],
      dataFields: [
        "highlightWord (resalta una palabra del título en accentColor)",
        "statValue + statLabel + statTrend ('up' | 'down' | 'neutral')",
        "bullets: string[]",
        "comparisonLeft / comparisonRight: { label, items: string[] }",
        "ctaText (botón animado CTA)",
      ],
    },
    renderingTips: {
      synchronousWait: "Envía wait: true en POST /renders para esperar y recibir el videoUrl/outputPath directamente en una sola llamada (ideal para videos de hasta 60-90s).",
      longPollStatus: "Si usas wait: false, consulta GET /renders/{id}?waitSec=20 para esperar hasta 20s en cada chequeo y evitar bucles rápidos.",
    },
  };
}

async function notifyWebhook(job: RenderJob) {
  if (!job.webhookUrl) {
    return;
  }
  const fallbackBase = PUBLIC_BASE_URL || `http://localhost:${PORT}`;
  try {
    await fetch(job.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(serializeJob(job, fallbackBase)),
    });
  } catch (err) {
    console.error(`[remotion-api] Webhook failed for job ${job.id}:`, err);
  }
}

function processQueue() {
  while (activeRenders < MAX_CONCURRENT_RENDERS && queue.length > 0) {
    const jobId = queue.shift();
    if (!jobId) {
      continue;
    }
    const job = jobs.get(jobId);
    if (!job || job.status !== "queued") {
      continue;
    }
    void runRenderJob(job);
  }
}

async function runRenderJob(job: RenderJob) {
  activeRenders += 1;
  job.status = "rendering";
  job.startedAt = new Date().toISOString();

  const { cancelSignal, cancel } = makeCancelSignal();
  job.cancel = cancel;
  job.cancelSignal = cancelSignal;

  try {
    const serveUrl = await ensureBundle();
    const composition = await selectComposition({
      serveUrl,
      id: job.compositionId,
      inputProps: job.inputProps,
    });

    const ext = CODEC_EXT[job.codec] ?? "mp4";
    const outputLocation = path.join(OUTPUT_DIR, `${job.id}.${ext}`);
    const renderConcurrency = Number(process.env.REMOTION_CONCURRENCY) || Math.min(4, Math.max(2, Math.floor(os.cpus().length / 2)));

    await renderMedia({
      composition,
      serveUrl,
      codec: job.codec as Parameters<typeof renderMedia>[0]["codec"],
      imageFormat: job.imageFormat,
      outputLocation,
      inputProps: job.inputProps,
      concurrency: renderConcurrency,
      ...(job.draft
        ? {
            scale: 0.35,
            crf: 28,
            jpegQuality: 70,
          }
        : {}),
      cancelSignal,
      onProgress: ({ progress }) => {
        job.progress = progress;
      },
    });

    if ((job.status as JobStatus) === "cancelled") {
      if (fs.existsSync(outputLocation)) {
        fs.unlinkSync(outputLocation);
      }
      return;
    }

    const stat = fs.statSync(outputLocation);
    job.status = "completed";
    job.progress = 1;
    job.outputPath = outputLocation;
    job.fileSizeBytes = stat.size;
    job.finishedAt = new Date().toISOString();
  } catch (err) {
    if ((job.status as JobStatus) !== "cancelled") {
      job.status = "failed";
      job.error = err instanceof Error ? err.message : String(err);
      job.finishedAt = new Date().toISOString();
    }
  } finally {
    activeRenders -= 1;
    job.cancel = undefined;
    job.cancelSignal = undefined;
    job.resolveCompletion?.(job);
    void notifyWebhook(job);
    processQueue();
  }
}

function authMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!API_KEY) {
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const apiKeyHeader = req.headers["x-api-key"]?.toString().trim() || "";

  if (bearerToken === API_KEY || apiKeyHeader === API_KEY) {
    next();
    return;
  }

  res.status(401).json({
    error: "Unauthorized. Provide Authorization: Bearer <API_KEY> or X-API-Key header.",
  });
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "100mb" }));

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    engineVersion: ENGINE_VERSION,
    gitCommit: currentGitCommit,
    bundled: Boolean(currentServeUrl),
    activeRenders,
    queuedRenders: queue.length,
    totalJobs: jobs.size,
    authEnabled: Boolean(API_KEY),
  });
});

app.get("/openapi.json", (req, res) => {
  res.json(buildOpenApiSpec(getBaseUrl(req)));
});

// Public live interactive @remotion/player bundle & HTML preview route (iframe-ready for Nexus video_preview artifact!)
app.use("/player-assets", express.static(PLAYER_BUNDLE_DIR, { maxAge: 0 }));

app.get("/player/:compositionId", async (req, res) => {
  const compositionId = String(req.params.compositionId || "").trim();
  if (!compositionId) {
    res.status(400).send("Missing compositionId");
    return;
  }
  await ensurePlayerBundle(false);

  let inputProps: Record<string, unknown> = {};
  const rawProps = typeof req.query.props === "string" ? req.query.props.trim() : "";
  if (rawProps) {
    try {
      inputProps = JSON.parse(rawProps);
    } catch {
      try {
        inputProps = JSON.parse(Buffer.from(rawProps, "base64").toString("utf-8"));
      } catch {}
    }
  }

  const bootPayload = JSON.stringify({ compositionId, inputProps }).replace(/</g, "\\u003c");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Vista Previa — ${compositionId.replace(/[<>&"]/g, "")}</title>
  <style>html,body,#root{margin:0;padding:0;width:100%;height:100%;background:#050811;overflow:hidden;}</style>
</head>
<body>
  <div id="root"></div>
  <script>window.__REMOTION_PREVIEW__=${bootPayload};</script>
  <script src="/player-assets/player.js?v=${playerBundleVersion}"></script>
</body>
</html>`);
});

// Public smart launcher route for Remotion Studio: auto-starts Studio (:3000) if stopped and opens the exact composition!
async function handleOpenRemotionStudio(req: Request, res: Response) {
  const compositionId = String(req.params.compositionId || "").trim();
  const targetUrl = compositionId
    ? `${STUDIO_BASE_URL}/${encodeURIComponent(compositionId)}`
    : `${STUDIO_BASE_URL}/`;

  const ready = await ensureRemotionStudioRunning();
  if (ready) {
    res.redirect(302, targetUrl);
    return;
  }

  const safeTarget = targetUrl.replace(/[<>&"]/g, "");
  const safeTitle = (compositionId || "Remotion Studio").replace(/[<>&"]/g, "");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="refresh" content="2;url=${safeTarget}" />
  <title>Abriendo Remotion Studio — ${safeTitle}</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070b14;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;}
    .card{max-width:460px;padding:28px;border-radius:16px;background:#0f172a;border:1px solid #1e293b;text-align:center;}
    a{color:#38bdf8;text-decoration:none;font-weight:600;}
  </style>
</head>
<body>
  <div class="card">
    <h2>Iniciando Remotion Studio...</h2>
    <p>Estamos preparando el proyecto <strong>${safeTitle}</strong> en <code>${safeTarget}</code>.</p>
    <p><a href="${safeTarget}">Abrir Remotion Studio ahora →</a></p>
  </div>
</body>
</html>`);
}

app.get("/studio", handleOpenRemotionStudio);
app.get("/studio/:compositionId", handleOpenRemotionStudio);

// Public Range-capable streaming for local/cached Sound Effects (<Audio src="http://localhost:3030/media/sfx/..." />)
app.get("/media/sfx/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de SFX inválido." });
    return;
  }
  const fullPath = path.join(getSfxDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Efecto de sonido no encontrado." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || "audio/mpeg";
  const range = req.headers.range;

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);

  if (range && range.startsWith("bytes=")) {
    const [startStr, endStr] = range.replace(/bytes=/, "").split("-");
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : stat.size - 1;
    const safeStart = Number.isFinite(start) && start >= 0 ? start : 0;
    const safeEnd = Number.isFinite(end) && end < stat.size ? end : stat.size - 1;
    if (safeStart >= stat.size || safeStart > safeEnd) {
      res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${safeStart}-${safeEnd}/${stat.size}`);
    res.setHeader("Content-Length", safeEnd - safeStart + 1);
    fs.createReadStream(fullPath, { start: safeStart, end: safeEnd }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public Range-capable streaming for cached Pexels/Pixabay/Openverse Stock Photos & HD B-Roll Videos
app.get("/media/stock/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de recurso de stock inválido." });
    return;
  }
  const fullPath = path.join(getStockDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Recurso de stock no encontrado." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || "application/octet-stream";
  const range = req.headers.range;

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);

  if (range && range.startsWith("bytes=")) {
    const [startStr, endStr] = range.replace(/bytes=/, "").split("-");
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : stat.size - 1;
    const safeStart = Number.isFinite(start) && start >= 0 ? start : 0;
    const safeEnd = Number.isFinite(end) && end < stat.size ? end : stat.size - 1;
    if (safeStart >= stat.size || safeStart > safeEnd) {
      res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${safeStart}-${safeEnd}/${stat.size}`);
    res.setHeader("Content-Length", safeEnd - safeStart + 1);
    fs.createReadStream(fullPath, { start: safeStart, end: safeEnd }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public streaming for downloaded Internet Images (<Img src="http://localhost:3030/media/web-images/..." />)
app.get("/media/web-images/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de imagen web inválido." });
    return;
  }
  const fullPath = path.join(getWebImagesDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Imagen web no encontrada." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || "image/jpeg";

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public Range-capable streaming & download for rendered videos/audios (survives server restarts via disk fallback!)
app.get("/renders/:jobId/download", (req, res) => {
  const safeId = path.basename(String(req.params.jobId || "")).replace(/[^A-Za-z0-9._-]/g, "");
  if (!safeId) {
    res.status(400).json({ error: "Render ID inválido." });
    return;
  }

  let outputPath: string | undefined;
  const job = jobs.get(safeId);
  if (job) {
    if (job.status !== "completed" || !job.outputPath || !fs.existsSync(job.outputPath)) {
      res.status(409).json({ error: `Render file not ready (status: ${job.status})` });
      return;
    }
    outputPath = job.outputPath;
  } else {
    // Disk fallback so previously rendered MP4/WEBM/MOV/MP3 files STILL download even after restarting remotion-api!
    const exts = ["", ".mp4", ".webm", ".mov", ".gif", ".mp3", ".wav"];
    for (const ext of exts) {
      const candidate = path.join(OUTPUT_DIR, `${safeId}${ext}`);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        outputPath = candidate;
        break;
      }
    }
  }

  if (!outputPath || !fs.existsSync(outputPath)) {
    res.status(404).json({ error: "Render file not found" });
    return;
  }

  const stat = fs.statSync(outputPath);
  const ext = path.extname(outputPath).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || "video/mp4";
  const downloadName = path.basename(outputPath);

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);
  if (req.query.attachment === "1" || req.query.download === "1") {
    res.setHeader("Content-Disposition", `attachment; filename="${downloadName}"`);
  } else {
    res.setHeader("Content-Disposition", `inline; filename="${downloadName}"`);
  }

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (Number.isNaN(start) || start >= stat.size || end >= stat.size) {
      res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    res.setHeader("Content-Length", end - start + 1);
    fs.createReadStream(outputPath, { start, end }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(outputPath).pipe(res);
});

// Public Range-capable serving for YouTube downloaded videos, audio & subtitles (MP4, MP3, WAV, M4A, SRT, TXT)
app.get("/media/youtube/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de archivo de YouTube inválido." });
    return;
  }
  const fullPath = path.join(getYoutubeDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Archivo de YouTube no encontrado." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const extraMimes: Record<string, string> = {
    ".srt": "application/x-subrip; charset=utf-8",
    ".vtt": "text/vtt; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
  };
  const contentType = extraMimes[ext] || MEDIA_MIME_BY_EXT[ext] || "application/octet-stream";

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);
  if (req.query.attachment === "1" || req.query.download === "1") {
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  } else {
    res.setHeader("Content-Disposition", `inline; filename="${safeName}"`);
  }

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (Number.isNaN(start) || start >= stat.size || end >= stat.size) {
      res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    res.setHeader("Content-Length", end - start + 1);
    fs.createReadStream(fullPath, { start, end }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public Range-capable serving for AI Voiceovers generated via Fish Audio / ElevenLabs
app.get("/media/voiceovers/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de locución inválido." });
    return;
  }
  const fullPath = path.join(getVoiceoversDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Locución no encontrada." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || "audio/mpeg";

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);
  if (req.query.attachment === "1" || req.query.download === "1") {
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  } else {
    res.setHeader("Content-Disposition", `inline; filename="${safeName}"`);
  }

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (Number.isNaN(start) || start >= stat.size || end >= stat.size) {
      res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    res.setHeader("Content-Length", end - start + 1);
    fs.createReadStream(fullPath, { start, end }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public serving for downloaded professional SVG/PNG vectors (Iconify & Pixabay Vectors)
app.get("/media/vectors/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de vector inválido." });
    return;
  }
  const fullPath = path.join(getVectorsDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Vector no encontrado." });
    return;
  }
  const ext = path.extname(safeName).toLowerCase();
  const contentType =
    ext === ".svg" ? "image/svg+xml" : MEDIA_MIME_BY_EXT[ext] || "image/png";
  const stat = fs.statSync(fullPath);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", stat.size);
  res.setHeader("Cache-Control", "public, max-age=86400");
  fs.createReadStream(fullPath).pipe(res);
});

// Public serving for After Effects Lottie JSON animations (<MotionLottie src={url} />)
app.get("/media/lottie/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".") || !safeName.endsWith(".json")) {
    res.status(400).json({ error: "Nombre de animación Lottie inválido." });
    return;
  }
  const fullPath = path.join(getLottieDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Animación Lottie no encontrada." });
    return;
  }
  const stat = fs.statSync(fullPath);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public serving for Waifu2x ONNX upscaled images (2x/4x HD/4K preserving RGBA transparency!)
app.get("/media/upscaled/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de imagen escalada inválido." });
    return;
  }
  const fullPath = path.join(MEDIA_DIR, "upscaled", safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Imagen escalada no encontrada." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || (ext === ".png" ? "image/png" : "image/jpeg");

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public serving for pre-made AI Background Bank (local vault + cached Pixabay AI / Wallhaven AI 16:9 backdrops)
app.get(/^\/media\/ai-backgrounds\/(.+)$/, (req, res) => {
  const relRaw = decodeURIComponent(String(req.params[0] || ""));
  const safeRel = relRaw
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .join(path.sep);
  if (!safeRel) {
    res.status(400).json({ error: "Nombre de fondo IA inválido." });
    return;
  }
  const aiBgRoot = getAiBackgroundsDir(MEDIA_DIR);
  const fullPath = path.resolve(aiBgRoot, safeRel);
  if (!fullPath.startsWith(aiBgRoot) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.status(404).json({ error: "Fondo IA no encontrado." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || (ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg");

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public serving for rendered preview stills (so <img> tags in chat load without X-API-Key 401!)
app.get("/stills/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de still inválido." });
    return;
  }
  const fullPath = path.join(STILLS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Still image not found" });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || (ext === ".png" ? "image/png" : "image/jpeg");

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public serving for rendered Graphic Designs (thumbnails, infographics, carousel slides)
app.get("/media/designs/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de diseño inválido." });
    return;
  }
  const fullPath = path.join(DESIGNS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Diseño gráfico no encontrado." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || (ext === ".webp" ? "image/webp" : "image/png");

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", stat.size);
  if (req.query.download === "1") {
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  }
  fs.createReadStream(fullPath).pipe(res);
});

// Public serving for transparent PNG cutouts generated by /image/remove-bg
app.get("/media/cutouts/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de recorte inválido." });
    return;
  }
  const fullPath = path.join(CUTOUTS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Recorte transparente no encontrado." });
    return;
  }
  const stat = fs.statSync(fullPath);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Public Range-capable streaming for local/cached royalty-free music tracks (<Audio src="http://localhost:3030/media/music/..." />)
app.get("/media/music/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de pista inválido." });
    return;
  }
  const fullPath = path.join(getMusicDir(MEDIA_DIR), safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Pista de música no encontrada." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || "audio/mpeg";
  const range = req.headers.range;

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);

  if (range && range.startsWith("bytes=")) {
    const [startStr, endStr] = range.replace(/bytes=/, "").split("-");
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : stat.size - 1;
    const safeStart = Number.isFinite(start) && start >= 0 ? start : 0;
    const safeEnd = Number.isFinite(end) && end < stat.size ? end : stat.size - 1;
    if (safeStart >= stat.size || safeStart > safeEnd) {
      res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${safeStart}-${safeEnd}/${stat.size}`);
    res.setHeader("Content-Length", safeEnd - safeStart + 1);
    fs.createReadStream(fullPath, { start: safeStart, end: safeEnd }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

// Helper: mirror a voice file's official Whisper transcript onto its mixed MP3 so
// <SmartCaptions audioUrl={mixUrl} /> and useAudioTranscript(mixUrl) ALWAYS share the exact same single clock!
function linkVoiceTranscriptToMix(voiceLocalPath: string | undefined, mixFileName: string, mixDurationSec?: number): string | null {
  try {
    if (!voiceLocalPath || !mixFileName) return null;
    const transcriptsDir = path.join(MEDIA_DIR, ".transcripts");
    if (!fs.existsSync(transcriptsDir)) return null;
    const voiceBase = path.basename(voiceLocalPath);
    const candidates = fs
      .readdirSync(transcriptsDir)
      .filter((f) => f.endsWith(".json") && (f.startsWith(`${voiceBase}.`) || f.includes(`_${voiceBase}.`)));
    if (candidates.length === 0) return null;
    const pickBest =
      candidates.find((f) => f.includes("large-v3")) ||
      candidates.find((f) => f.includes("medium")) ||
      candidates.find((f) => f.includes("small")) ||
      candidates[0];
    const parsed = JSON.parse(fs.readFileSync(path.join(transcriptsDir, pickBest), "utf-8"));
    const linkedPath = path.join(transcriptsDir, `${path.basename(mixFileName)}.linked.json`);
    const payload = {
      ...parsed,
      sourceVoiceFile: voiceBase,
      linkedMixFile: path.basename(mixFileName),
      ...(mixDurationSec ? { durationSec: mixDurationSec } : {}),
    };
    fs.writeFileSync(linkedPath, JSON.stringify(payload), "utf-8");
    return linkedPath;
  } catch {
    return null;
  }
}

// Public single-source-of-truth transcript lookup for <SmartCaptions audioUrl={...} /> & useAudioTranscript()
app.get("/media/transcript", (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  const raw = String(req.query.audioUrl || req.query.file || "").trim();
  if (!raw) {
    res.status(400).json({ ok: false, error: "Falta query param 'audioUrl' o 'file'." });
    return;
  }
  const cleanPath = decodeURIComponent(raw).split("?")[0];
  const fileName = path.basename(cleanPath);
  const transcriptsDir = path.join(MEDIA_DIR, ".transcripts");
  if (!fileName || !fs.existsSync(transcriptsDir)) {
    res.status(404).json({ ok: false, error: `No se encontró transcripción para "${fileName}".`, words: [], segments: [] });
    return;
  }
  try {
    const allFiles = fs.readdirSync(transcriptsDir).filter((f) => f.endsWith(".json"));
    const matching = allFiles.filter((f) => f.startsWith(`${fileName}.`) || f.includes(`_${fileName}.`));
    const best =
      matching.find((f) => f.endsWith(".linked.json")) ||
      matching.find((f) => f.includes("large-v3")) ||
      matching.find((f) => f.includes("medium")) ||
      matching.find((f) => f.includes("small")) ||
      matching[0];
    if (!best) {
      res.status(404).json({ ok: false, error: `No existe caché de transcripción para "${fileName}".`, words: [], segments: [] });
      return;
    }
    const tr = JSON.parse(fs.readFileSync(path.join(transcriptsDir, best), "utf-8"));
    const words = Array.isArray(tr?.words)
      ? tr.words.map((w: any) => ({
          w: String(w.word ?? w.w ?? w.text ?? "").trim(),
          s: Number(w.startSec ?? w.s ?? w.start ?? 0),
          e: Number(w.endSec ?? w.e ?? w.end ?? 0),
        })).filter((w: any) => w.w.length > 0)
      : [];
    const segments = Array.isArray(tr?.segments)
      ? tr.segments.map((sg: any) => ({
          t: String(sg.text ?? sg.t ?? "").trim(),
          s: Number(sg.startSec ?? sg.s ?? sg.start ?? 0),
          e: Number(sg.endSec ?? sg.e ?? sg.end ?? 0),
        })).filter((sg: any) => sg.t.length > 0)
      : [];
    res.json({
      ok: true,
      fileName,
      transcriptFile: best,
      durationSec: Number(tr?.durationSec || (words.length > 0 ? words[words.length - 1].e : segments.length > 0 ? segments[segments.length - 1].e : 0)),
      words,
      segments,
      captions: Array.isArray(tr?.captions) ? tr.captions : [],
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err), words: [], segments: [] });
  }
});

// Public Range-capable streaming for local/imported media clips so Remotion's Chromium renderer
// can play <OffthreadVideo src="http://localhost:3030/media/..." /> seamlessly at full disk speed.
app.get("/media/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  if (!safeName || safeName.startsWith(".")) {
    res.status(400).json({ error: "Nombre de archivo inválido." });
    return;
  }
  const fullPath = path.join(MEDIA_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Archivo multimedia no encontrado." });
    return;
  }
  const stat = fs.statSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MEDIA_MIME_BY_EXT[ext] || "application/octet-stream";
  const range = req.headers.range;

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);

  if (range && range.startsWith("bytes=")) {
    const [startStr, endStr] = range.replace(/bytes=/, "").split("-");
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : stat.size - 1;
    const safeStart = Number.isFinite(start) && start >= 0 ? start : 0;
    const safeEnd = Number.isFinite(end) && end < stat.size ? end : stat.size - 1;
    if (safeStart >= stat.size || safeStart > safeEnd) {
      res.status(416).setHeader("Content-Range", `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${safeStart}-${safeEnd}/${stat.size}`);
    res.setHeader("Content-Length", safeEnd - safeStart + 1);
    fs.createReadStream(fullPath, { start: safeStart, end: safeEnd }).pipe(res);
    return;
  }

  res.setHeader("Content-Length", stat.size);
  fs.createReadStream(fullPath).pipe(res);
});

const apiRouter = express.Router();
apiRouter.use(authMiddleware);

apiRouter.get("/capabilities", (_req, res) => {
  res.json(buildCapabilitiesPayload());
});

apiRouter.get("/compositions", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const serveUrl = await ensureBundle();
    const compositions = await getCompositions(serveUrl);
    res.json({
      compositions: compositions.map((c) => ({
        id: c.id,
        width: c.width,
        height: c.height,
        fps: c.fps,
        durationInFrames: c.durationInFrames,
        durationInSeconds: Number((c.durationInFrames / c.fps).toFixed(2)),
        defaultProps: c.defaultProps,
        ...buildStudioUrls(baseUrl, c.id),
      })),
      capabilities: buildCapabilitiesPayload(),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

apiRouter.post("/rebuild", async (_req, res) => {
  try {
    const serveUrl = await ensureBundle(true);
    const compositions = await getCompositions(serveUrl);
    res.json({
      status: "rebuilt",
      compositions: compositions.map((c) => c.id),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// Tracks consecutive polish patch rounds per custom composition to prevent endless micro-tweak loops (#5)
const customPatchRoundTracker = new Map<string, { count: number; lastAt: number }>();
// Remembers timestamps of frames that had DOM layout errors in the previous round so patch_composition re-audits ALL of them!
const lastFailedTimestampsByComp = new Map<string, number[]>();
const PATCH_ROUND_TTL_MS = 15 * 60 * 1000;

function resetCustomPatchRounds(compId: string): void {
  customPatchRoundTracker.delete(compId);
  lastFailedTimestampsByComp.delete(compId);
}

function incrementCustomPatchRounds(compId: string): number {
  const now = Date.now();
  const prev = customPatchRoundTracker.get(compId);
  const nextCount = prev && now - prev.lastAt < PATCH_ROUND_TTL_MS ? prev.count + 1 : 1;
  customPatchRoundTracker.set(compId, { count: nextCount, lastAt: now });
  return nextCount;
}

/**
 * Fallback whitespace-tolerant matcher for patch_composition when find differs only by indentation/CRLF.
 * Returns { start, end } in `source` ONLY if there is a single unique match.
 */
function findWhitespaceNormalizedRange(source: string, findStr: string): { start: number; end: number } | null {
  const normLines = (s: string) =>
    s
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim().replace(/\s+/g, " "));
  const needleLines = normLines(findStr).filter((l) => l.length > 0);
  if (needleLines.length === 0) return null;

  const srcRawLines = source.replace(/\r\n/g, "\n").split("\n");
  const srcNormLines = srcRawLines.map((l) => l.trim().replace(/\s+/g, " "));

  // Map each line index to its exact character offset in original `source`
  const lineStarts: number[] = [];
  let cursor = 0;
  for (const rawLine of source.split("\n")) {
    lineStarts.push(cursor);
    cursor += rawLine.length + 1;
  }

  const matches: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < srcNormLines.length; i++) {
    if (srcNormLines[i] !== needleLines[0]) continue;
    let si = i;
    let ni = 0;
    while (si < srcNormLines.length && ni < needleLines.length) {
      if (srcNormLines[si].length === 0 && needleLines[ni].length > 0) {
        si++;
        continue;
      }
      if (srcNormLines[si] !== needleLines[ni]) break;
      si++;
      ni++;
    }
    if (ni === needleLines.length) {
      const startOffset = lineStarts[i];
      const endLineIdx = si - 1;
      const endOffset = endLineIdx + 1 < lineStarts.length ? lineStarts[endLineIdx + 1] - 1 : source.length;
      matches.push({ start: startOffset, end: endOffset });
      if (matches.length > 1) return null; // Ambiguous -> do not guess
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Extracts up to 8 closest matching lines (with 1-based line numbers) from `source` for a failed `find`
 * so the agent can fix its patch immediately WITHOUT downloading 50KB+ via GET /source!
 */
function findNearbySourceLines(source: string, findStr: string, maxLines = 8): string[] {
  const tokens = Array.from(
    new Set(
      findStr
        .replace(/[^A-Za-z0-9_$-]+/g, " ")
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 3 && !/^(const|return|style|div|span|true|false|px|flex)$/.test(t)),
    ),
  ).slice(0, 12);
  if (tokens.length === 0) return [];
  const lines = source.split("\n");
  const scored: Array<{ idx: number; score: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    let score = 0;
    for (const tok of tokens) {
      if (line.includes(tok)) score += tok.length >= 6 ? 2 : 1;
    }
    if (score > 0) scored.push({ idx: i, score });
  }
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  const picked = scored.slice(0, maxLines).sort((a, b) => a.idx - b.idx);
  return picked.map(({ idx }) => `L${idx + 1}: ${lines[idx].slice(0, 180)}`);
}

async function handleUpsertCustomComposition(req: Request, res: Response) {
  const parsed = upsertCompositionSchema.safeParse({
    ...req.body,
    id: req.params.id || req.body?.id || req.body?.compositionId,
  });
  if (!parsed.success) {
    res.status(400).json({
      error: "Payload inválido para crear/editar composición personalizada.",
      details: parsed.error.flatten(),
    });
    return;
  }

  const data = parsed.data;
  const rawId = data.id || data.compositionId || "";
  const idCheck = validateCompositionId(rawId);
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }
  const compId = idCheck.id;

  // Fix #1: Prevent split-brain reality (.tsx edited without updating modular .json!)
  if (loadYouTubeProject(MEDIA_DIR, compId) && req.body?.allowOverwriteModular !== true) {
    res.status(409).json({
      status: "blocked_modular_guard",
      code: "MODULAR_YOUTUBE_PROJECT_USE_UPDATE_YOUTUBE_SCENE",
      id: compId,
      error: `La composición "${compId}" pertenece al Motor Modular de YouTube (.json). PROHIBIDO sobrescribir su .tsx con create_composition porque crea una realidad dividida y futuros update_youtube_scene revertirán tus cambios. Usa update_youtube_scene (o envía allowOverwriteModular: true solo si quieres romper la vinculación modular).`,
    });
    return;
  }

  const durationFramesPreview =
    data.durationInFrames ??
    (data.durationInSeconds ? Math.max(1, Math.round(data.durationInSeconds * data.fps)) : 150);
  const codeCheck = validateAndNormalizeComponentCode(compId, data.code, {
    width: data.width,
    height: data.height,
    durationInFrames: durationFramesPreview,
  });
  if (!codeCheck.ok) {
    res.status(400).json({ error: codeCheck.error });
    return;
  }

  const fps = data.fps;
  const durationInFrames =
    data.durationInFrames ??
    (data.durationInSeconds
      ? Math.max(1, Math.round(data.durationInSeconds * fps))
      : fps * 10);

  const fileName = `${compId}.tsx`;

  await withCustomMutationLock(async () => {
    const prevServeUrl = currentServeUrl;
    const snap = snapshotCustomState(PROJECT_ROOT, fileName);

    try {
      const customDir = getCustomDir(PROJECT_ROOT);
      fs.mkdirSync(customDir, { recursive: true });
      fs.writeFileSync(path.join(customDir, fileName), codeCheck.code, "utf-8");

      const currentEntries = readCustomRegistry(PROJECT_ROOT).filter(
        (item) => item.id !== compId,
      );
      const newMeta: CustomCompositionMeta = {
        id: compId,
        fileName,
        width: data.width,
        height: data.height,
        fps,
        durationInFrames,
        defaultProps: data.defaultProps || {},
        description: data.description,
        updatedAt: new Date().toISOString(),
      };
      const updatedEntries = [...currentEntries, newMeta];
      writeCustomRegistryAndIndex(PROJECT_ROOT, updatedEntries);

      // Recompile bundle and verify composition actually mounts cleanly in Remotion
      const rebuiltServeUrl = await ensureBundle(true);
      const comps = await getCompositions(rebuiltServeUrl, {
        inputProps: newMeta.defaultProps,
      });
      const verified = comps.find((c) => c.id === compId);
      if (!verified) {
        throw new Error(
          `La composición "${compId}" compiló pero no apareció registrada en Remotion.`,
        );
      }

      const baseUrl = getBaseUrl(req);
      const studioLinks = buildStudioUrls(baseUrl, verified.id);
      resetCustomPatchRounds(verified.id);
      const liveFeedback =
        req.body?.autoPreview === false
          ? {}
          : await buildLiveCompositionFeedback({
              verified,
              serveUrl: rebuiltServeUrl,
              baseUrl,
              defaultProps: newMeta.defaultProps,
              tsxCode: codeCheck.code,
              tsxSourcePath: path.join(getCustomDir(PROJECT_ROOT), fileName),
              explicitTimestampsSec: Array.isArray(req.body?.previewTimestampsSec)
                ? req.body.previewTimestampsSec.map(Number).filter(Number.isFinite)
                : undefined,
            });
      res.json({
        status: "ready",
        ...(rawId.trim() !== verified.id
          ? { idSanitizedFrom: rawId.trim(), idNote: `ID normalizado de "${rawId.trim()}" a "${verified.id}" (Remotion no permite "_" en IDs).` }
          : {}),
        message: `Composición personalizada "${compId}" creada/actualizada y compilada con éxito. Puedes abrirla en Remotion Studio (${studioLinks.studioUrl}) o renderizarla con POST /renders usando composition: "${compId}".`,
        ...studioLinks,
        ...liveFeedback,
        composition: {
          id: verified.id,
          width: verified.width,
          height: verified.height,
          fps: verified.fps,
          durationInFrames: verified.durationInFrames,
          durationInSeconds: Number((verified.durationInFrames / verified.fps).toFixed(2)),
          defaultProps: verified.defaultProps,
          description: newMeta.description || "",
          updatedAt: newMeta.updatedAt,
          ...studioLinks,
        },
      });
    } catch (err) {
      // Atomic rollback so a broken agent TSX never breaks the Remotion server!
      restoreCustomState(PROJECT_ROOT, snap);
      currentServeUrl = prevServeUrl;
      serveUrlPromise = prevServeUrl ? Promise.resolve(prevServeUrl) : null;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`[remotion-api] Custom composition "${compId}" failed to compile (rolled back):`, errMsg);
      res.status(400).json({
        status: "compile_error",
        rolledBack: true,
        error: `Error compilando la composición "${compId}" (se revirtieron los cambios automáticamente para proteger el servidor): ${errMsg}`,
      });
    }
  });
}

async function buildLiveCompositionFeedback(params: {
  verified: { id: string; width: number; height: number; fps: number; durationInFrames: number };
  serveUrl: string;
  baseUrl: string;
  defaultProps?: Record<string, unknown>;
  tsxCode: string;
  tsxSourcePath?: string;
  explicitTimestampsSec?: number[];
  patchedCharOffsets?: number[];
}): Promise<Record<string, unknown>> {
  const { verified, serveUrl, baseUrl, defaultProps, tsxCode, tsxSourcePath, explicitTimestampsSec, patchedCharOffsets } = params;
  const tPrev = Date.now();
  try {
    // Case A: Static graphic design / thumbnail / flyer / infographic / carousel (<= 10 frames) -> instant JPEG preview (< 1.5s)
    if (verified.durationInFrames <= 10) {
      if (!fs.existsSync(DESIGNS_DIR)) fs.mkdirSync(DESIGNS_DIR, { recursive: true });
      const prevFile = `${verified.id}_live_${tPrev}.jpg`;
      const prevPath = path.join(DESIGNS_DIR, prevFile);
      await renderStill({
        composition: verified as any,
        serveUrl,
        output: prevPath,
        frame: 0,
        inputProps: defaultProps || {},
        imageFormat: "jpeg",
        jpegQuality: 88,
        scale: 0.75,
      });
      const prevBuf = fs.readFileSync(prevPath);
      const previewUrl = `${baseUrl}/media/designs/${encodeURIComponent(prevFile)}`;
      const domWarnings: string[] = [];
      const sunkMatch = tsxCode.match(/(?:SUBJ_BOTTOM|PORTRAIT_BOTTOM|bottom)\s*[:=]\s*(-\d+)/i);
      if (sunkMatch && Number(sunkMatch[1]) <= -140) {
        domWarnings.push(
          `PORTRAIT_SUNK_BELOW_CANVAS: detectado ${sunkMatch[0]}px. Empujar el retrato tan abajo oculta los hombros debajo del lienzo; reduce su height (580–680px) y ancla bottom cerca de 0.`
        );
      }
      if (/\bobjectFit\s*:\s*['"]fill['"]/i.test(tsxCode)) {
        domWarnings.push("STRETCHED_IMAGE_FILL: cambia objectFit: 'fill' a 'contain' o 'cover'.");
      }
      return {
        kind: "graphic_design_patch_preview",
        designId: verified.id,
        compositionId: verified.id,
        downloadUrl: previewUrl,
        previewUrl,
        imageFormat: "jpeg",
        base64: `data:image/jpeg;base64,${prevBuf.toString("base64")}`,
        renderElapsedMs: Date.now() - tPrev,
        ...(domWarnings.length > 0 ? { domWarnings } : {}),
      };
    }

    // Case B: Motion Graphics / Animated Video (> 5 frames) ->
    // 1) Zero-screenshot full-scene DOM scan across ALL scenes ([30%, 65%, 86%]) in ~1.5-2.5s to catch ANY late-entrance
    //    or rotated Flexbox collision anywhere in the timeline without needing screenshots!
    // 2) Instant multi-scene HD storyboard prioritizing every timestamp where the DOM scan found a defect!
    let fullDomScan: Awaited<ReturnType<typeof scanCompositionScenesDom>> | null = null;
    try {
      fullDomScan = await scanCompositionScenesDom({
        serveUrl,
        composition: verified,
        inputProps: defaultProps || undefined,
        tsxCode,
        safeZonePreset: "auto",
        phases: [0.30, 0.65, 0.86],
        maxFrames: 60,
      });
    } catch (scanErr) {
      console.warn(`[remotion-api] Full DOM scene scan skipped for "${verified.id}":`, scanErr);
    }

    const isFocusedPatch = Array.isArray(patchedCharOffsets) && patchedCharOffsets.length > 0;
    const prevFailedTs = isFocusedPatch ? (lastFailedTimestampsByComp.get(verified.id) || []) : [];
    const domFailedTs = fullDomScan?.failedTimestampsSec || [];
    const autoPickedTs =
      Array.isArray(explicitTimestampsSec) && explicitTimestampsSec.length > 0
        ? explicitTimestampsSec
        : pickSmartTsxPreviewTimestamps({
            tsxCode,
            fps: verified.fps,
            durationInFrames: verified.durationInFrames,
            patchedCharOffsets,
            maxTiles: isFocusedPatch ? 6 : 16,
          });
    // Merge DOM-detected failing timestamps FIRST, then previously failed timestamps, then panoramic picks!
    const mergedTs: number[] = [];
    for (const t of [...domFailedTs.slice(0, 8), ...prevFailedTs.slice(0, 4), ...autoPickedTs]) {
      if (!Number.isFinite(t)) continue;
      if (!mergedTs.some((x) => Math.abs(x - t) < 0.3)) mergedTs.push(Number(t.toFixed(2)));
    }
    mergedTs.sort((a, b) => a - b);
    const resolvedPreviewTs = isFocusedPatch ? mergedTs.slice(0, 8) : mergedTs.slice(0, 16);
    const hasExplicitTs = resolvedPreviewTs.length > 0;
    const tileCount = resolvedPreviewTs.length;
    const isPortraitComp = (verified.height || 0) > (verified.width || 0);
    // Vertical Reels (9:16): crisp 2x2 sheets (4 large 500x888 tiles/sheet) so the VLM clearly sees fine lines, kerning & cutouts.
    // Landscape (16:9 / YouTube): keep single-sheet 3x2..4x4 untouched.
    const dynamicCols = isPortraitComp ? 2 : tileCount > 9 ? 4 : 3;
    const dynamicRows = isPortraitComp ? 2 : tileCount > 12 ? 4 : tileCount > 6 ? 3 : 2;
    const dynamicMaxSheets = isPortraitComp ? Math.max(1, Math.min(4, Math.ceil(Math.max(1, tileCount) / 4))) : 1;
    const auditRes = await executeTimelineVisualAudit({
      serveUrl,
      compositionId: verified.id,
      inputProps: defaultProps || undefined,
      stillsDir: STILLS_DIR,
      mediaDir: MEDIA_DIR,
      baseUrl,
      tsxSourcePath,
      mode: hasExplicitTs ? "explicit" : "hybrid",
      ...(hasExplicitTs ? { timestampsSec: resolvedPreviewTs } : {}),
      cols: dynamicCols,
      rows: dynamicRows,
      page: 1,
      maxSheets: dynamicMaxSheets,
      concurrency: 3,
      returnBase64: true,
      checkLayout: true,
      safeZonePreset: "auto",
      drawGuides: true,
      highResTiles: false,
    });

    // Remember ALL frames that failed (full DOM scan + visual sheet) for the next patch_composition re-audit
    const failedFramesNow = [
      ...domFailedTs,
      ...(auditRes.sheets || [])
        .flatMap((s) => s.frames || [])
        .filter(
          (f) =>
            (f.layoutErrorCount || 0) > 0 ||
            f.status === "layout_issue" ||
            f.status === "render_error" ||
            f.status === "black_frame" ||
            f.status === "blank_solid_frame",
        )
        .map((f) => f.timeSec),
    ];
    const combinedIssues = Array.from(
      new Set([...(fullDomScan?.issues || []), ...(auditRes.issues || [])]),
    ).slice(0, 32);
    const passedAllChecks =
      Boolean(auditRes.passedVisualCheck) &&
      (fullDomScan ? fullDomScan.passedLayoutCheck : true) &&
      combinedIssues.length === 0;

    if (failedFramesNow.length > 0) {
      lastFailedTimestampsByComp.set(verified.id, Array.from(new Set(failedFramesNow)).slice(0, 8));
    } else if (passedAllChecks) {
      lastFailedTimestampsByComp.delete(verified.id);
    }

    // Non-blocking reminder if agent hand-drew complex <svg> illustrations instead of downloading real assets!
    const svgShapeCount = (tsxCode.match(/<(?:path|polygon|ellipse|rect|circle)\b/gi) || []).length;
    const hasDownloadedMedia = /\/media\/(?:vectors|web-images|cutouts|stock|ai-backgrounds|upscaled)\//i.test(tsxCode);
    const assetReminders: string[] = [];
    if (svgShapeCount >= 10 && !hasDownloadedMedia) {
      assetReminders.push(
        `Aviso de Recursos: detectadas ${svgShapeCount} primitivas <svg> dibujadas a mano sin activos descargados. Para acabado de estudio más rápido y limpio, usa 'search_vectors' (Iconify), 'search_web_images' + 'enhance_subject' o 'search_stock' / 'search_ai_backgrounds'.`
      );
    }

    const firstSheetUrl = auditRes.sheets?.[0]?.downloadUrl;
    return {
      kind: "motion_graphics_live_preview",
      previewIncluded: true,
      compositionId: verified.id,
      ...(firstSheetUrl ? { sheetUrl: firstSheetUrl, downloadUrl: firstSheetUrl } : {}),
      stills: auditRes.stills,
      passedVisualCheck: passedAllChecks,
      issueCount: combinedIssues.length,
      layoutAudit: auditRes.layoutAudit,
      ...(fullDomScan
        ? {
            domScan: {
              passedLayoutCheck: fullDomScan.passedLayoutCheck,
              totalScenes: fullDomScan.totalScenes,
              scenesOk: fullDomScan.scenesOk,
              scenesWithErrors: fullDomScan.scenesWithErrors,
              totalFramesScanned: fullDomScan.totalFramesScanned,
              totalErrors: fullDomScan.totalErrors,
              totalWarnings: fullDomScan.totalWarnings,
              elapsedMs: fullDomScan.elapsedMs,
              failedTimestampsSec: fullDomScan.failedTimestampsSec,
              sceneReports: fullDomScan.sceneReports.filter((s) => s.status !== "ok"),
              hint: fullDomScan.hint,
            },
          }
        : {}),
      issues: combinedIssues,
      timelineAuditHint: auditRes.timelineAuditHint,
      visualCheckHint: passedAllChecks
        ? `Escáner DOM completo (${fullDomScan ? `${fullDomScan.totalScenes} escenas / ${fullDomScan.totalFramesScanned} frames en fases 30/65/86%` : `${tileCount} cuadros`}) + hoja visual ${dynamicCols}×${dynamicRows} aprobados con 0 errores de colisión/alineación. NO gastes turnos extra llamando a /stills ni /audit-timeline; entrega o parchea solo si ves algo estético.`
        : `El Escáner DOM completo (${fullDomScan ? `${fullDomScan.totalScenes} escenas / ${fullDomScan.totalFramesScanned} frames` : `${tileCount} cuadros`}) detectó ${combinedIssues.length} error(es) exactos en issues[] y domScan.sceneReports[]. Corrige TODOS en UN SOLO patch_composition en lote y puedes re-verificar en ~2s sin capturas usando rpcMethod: 'scan_layout'.`,
      renderElapsedMs: Date.now() - tPrev,
      ...(assetReminders.length > 0 ? { assetReminders } : {}),
    };
  } catch (prevErr) {
    console.warn(`[remotion-api] Live composition feedback skipped for "${verified.id}":`, prevErr);
    return {};
  }
}

apiRouter.post("/compositions", handleUpsertCustomComposition);
apiRouter.put("/compositions/:id", handleUpsertCustomComposition);

async function handlePatchCustomComposition(req: Request, res: Response) {
  let rawId = String(
    req.params.id || req.body?.id || req.body?.compositionId || req.body?.composition || req.body?.name || "",
  ).trim();

  const rawEdits = Array.isArray(req.body?.edits)
    ? req.body.edits
    : typeof req.body?.find === "string" && typeof req.body?.replace === "string"
      ? [{ find: req.body.find, replace: req.body.replace, replaceAll: Boolean(req.body.replaceAll) }]
      : [];

  let autoResolvedFromRecent = false;
  if (!rawId) {
    // Auto-resolve missing composition ID by matching edits[0].find against the 5 most recently edited compositions
    const recentEntries = readCustomRegistry(PROJECT_ROOT)
      .slice()
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
      .slice(0, 5);
    const firstFind =
      typeof rawEdits[0]?.find === "string"
        ? rawEdits[0].find
        : typeof rawEdits[0]?.target === "string"
          ? rawEdits[0].target
          : "";
    if (firstFind && recentEntries.length > 0) {
      const matchedIds: string[] = [];
      for (const entry of recentEntries) {
        const fp = path.join(getCustomDir(PROJECT_ROOT), entry.fileName);
        if (!fs.existsSync(fp)) continue;
        const src = fs.readFileSync(fp, "utf-8");
        if (src.includes(firstFind) || findWhitespaceNormalizedRange(src, firstFind)) {
          matchedIds.push(entry.id);
        }
      }
      if (matchedIds.length === 1) {
        rawId = matchedIds[0];
        autoResolvedFromRecent = true;
      }
    }
    if (!rawId) {
      res.status(400).json({
        error: `Falta el ID de la composición ('id' o 'compositionId') en patch_composition.`,
        recentIds: recentEntries.slice(0, 5).map((e) => e.id),
      });
      return;
    }
  }

  const idCheck = validateCompositionId(rawId);
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }
  const compId = idCheck.id;

  // Fix #1: Prevent split-brain reality (.tsx patched directly while modular .json stays stale!)
  if (loadYouTubeProject(MEDIA_DIR, compId) && req.body?.allowPatchModularTsx !== true) {
    res.status(409).json({
      status: "blocked_modular_guard",
      code: "MODULAR_YOUTUBE_PROJECT_USE_UPDATE_YOUTUBE_SCENE",
      id: compId,
      error: `La composición "${compId}" pertenece al Motor Modular de YouTube (.json). PROHIBIDO parchar su .tsx con patch_composition porque desincroniza el .tsx del .json y la siguiente edición con update_youtube_scene revertiría tu cambio. Usa update_youtube_scene (action: "update" + patch mínimo) en su lugar.`,
    });
    return;
  }

  const hasMetaUpdate =
    req.body?.durationInSeconds !== undefined ||
    req.body?.durationInFrames !== undefined ||
    req.body?.width !== undefined ||
    req.body?.height !== undefined ||
    req.body?.fps !== undefined ||
    req.body?.description !== undefined ||
    req.body?.defaultProps !== undefined;

  if (rawEdits.length === 0 && !hasMetaUpdate) {
    res.status(400).json({
      error:
        "Debes enviar 'edits: [{ find, replace }]' (o 'find' + 'replace') o metadatos a actualizar (durationInSeconds, defaultProps, description, etc.).",
    });
    return;
  }

  await withCustomMutationLock(async () => {
    const existingList = readCustomRegistry(PROJECT_ROOT);
    const existing = existingList.find((c) => c.id === compId);
    if (!existing) {
      res.status(404).json({
        error: `No existe una composición personalizada con ID "${compId}". Usa POST /compositions para crearla primero.`,
      });
      return;
    }

    const filePath = path.join(getCustomDir(PROJECT_ROOT), existing.fileName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: `Archivo fuente no encontrado para "${compId}".` });
      return;
    }

    const currentCode = fs.readFileSync(filePath, "utf-8");
    let patchedCode = currentCode;
    let totalReplacements = 0;
    const patchedCharOffsets: number[] = [];

    for (let i = 0; i < rawEdits.length; i++) {
      const ed = rawEdits[i];
      const findStr = typeof ed?.find === "string" ? ed.find : typeof ed?.target === "string" ? ed.target : "";
      const replaceStr = typeof ed?.replace === "string" ? ed.replace : typeof ed?.replacement === "string" ? ed.replacement : "";
      if (!findStr) {
        res.status(400).json({ error: `edits[${i}] requiere un campo 'find' no vacío.` });
        return;
      }
      const matchPos = patchedCode.indexOf(findStr);
      if (matchPos < 0) {
        // Fallback: try whitespace-tolerant unique match before failing (saves full GET /source round-trips!)
        const fuzzyRange = !ed.replaceAll ? findWhitespaceNormalizedRange(patchedCode, findStr) : null;
        if (fuzzyRange) {
          patchedCharOffsets.push(fuzzyRange.start);
          patchedCode =
            patchedCode.slice(0, fuzzyRange.start) + replaceStr + patchedCode.slice(fuzzyRange.end);
          totalReplacements += 1;
          continue;
        }
        const nearbyLines = findNearbySourceLines(patchedCode, findStr, 8);
        res.status(400).json({
          error: `No se encontró el fragmento edits[${i}].find dentro de "${compId}". Usa 'nearbyLines' abajo para corregir tu 'find' sin releer todo el archivo con GET /source.`,
          missingFindPreview: findStr.slice(0, 160),
          nearbyLines,
        });
        return;
      }
      patchedCharOffsets.push(matchPos);
      if (ed.replaceAll) {
        const parts = patchedCode.split(findStr);
        totalReplacements += parts.length - 1;
        patchedCode = parts.join(replaceStr);
      } else {
        patchedCode = patchedCode.replace(findStr, replaceStr);
        totalReplacements += 1;
      }
    }

    const patchFps = req.body?.fps !== undefined ? Math.max(15, Math.min(60, Number(req.body.fps))) : existing.fps;
    const patchWidth = req.body?.width !== undefined ? Math.max(320, Math.min(3840, Number(req.body.width))) : existing.width;
    const patchHeight = req.body?.height !== undefined ? Math.max(320, Math.min(3840, Number(req.body.height))) : existing.height;
    const patchDuration =
      req.body?.durationInFrames !== undefined
        ? Math.max(1, Math.round(Number(req.body.durationInFrames)))
        : req.body?.durationInSeconds !== undefined
          ? Math.max(1, Math.round(Number(req.body.durationInSeconds) * patchFps))
          : existing.durationInFrames;

    const codeCheck = validateAndNormalizeComponentCode(compId, patchedCode, {
      width: patchWidth,
      height: patchHeight,
      durationInFrames: patchDuration,
    });
    if (!codeCheck.ok) {
      res.status(400).json({ error: codeCheck.error });
      return;
    }

    const prevServeUrl = currentServeUrl;
    const snap = snapshotCustomState(PROJECT_ROOT, existing.fileName);

    try {
      const fps = req.body?.fps !== undefined ? Math.max(15, Math.min(60, Number(req.body.fps))) : existing.fps;
      const width = req.body?.width !== undefined ? Math.max(320, Math.min(3840, Number(req.body.width))) : existing.width;
      const height = req.body?.height !== undefined ? Math.max(320, Math.min(3840, Number(req.body.height))) : existing.height;
      const durationInFrames =
        req.body?.durationInFrames !== undefined
          ? Math.max(1, Math.round(Number(req.body.durationInFrames)))
          : req.body?.durationInSeconds !== undefined
            ? Math.max(1, Math.round(Number(req.body.durationInSeconds) * fps))
            : existing.durationInFrames;

      const updatedMeta: CustomCompositionMeta = {
        ...existing,
        width,
        height,
        fps,
        durationInFrames,
        defaultProps:
          req.body?.defaultProps && typeof req.body.defaultProps === "object"
            ? { ...existing.defaultProps, ...req.body.defaultProps }
            : existing.defaultProps,
        description:
          typeof req.body?.description === "string" ? req.body.description.slice(0, 400) : existing.description,
        updatedAt: new Date().toISOString(),
      };

      fs.writeFileSync(filePath, codeCheck.code, "utf-8");
      const nextRegistry = existingList.map((c) => (c.id === compId ? updatedMeta : c));
      writeCustomRegistryAndIndex(PROJECT_ROOT, nextRegistry);

      const rebuiltServeUrl = await ensureBundle(true);
      const comps = await getCompositions(rebuiltServeUrl, { inputProps: updatedMeta.defaultProps });
      const verified = comps.find((c) => c.id === compId);
      if (!verified) {
        throw new Error(`La composición "${compId}" compiló pero no apareció registrada en Remotion.`);
      }

      const baseUrl = getBaseUrl(req);
      const studioLinks = buildStudioUrls(baseUrl, verified.id);
      const livePatchPreview =
        req.body?.autoPreview === false || req.body?.skipPreview === true
          ? {}
          : await buildLiveCompositionFeedback({
              verified,
              serveUrl: rebuiltServeUrl,
              baseUrl,
              defaultProps: updatedMeta.defaultProps,
              tsxCode: codeCheck.code,
              tsxSourcePath: filePath,
              patchedCharOffsets,
              explicitTimestampsSec: Array.isArray(req.body?.previewTimestampsSec)
                ? req.body.previewTimestampsSec.map(Number).filter(Number.isFinite)
                : undefined,
            });

      const polishRound = incrementCustomPatchRounds(verified.id);
      const passedCleanly =
        livePatchPreview &&
        (livePatchPreview as Record<string, unknown>).passedVisualCheck === true &&
        Number((livePatchPreview as Record<string, unknown>).issueCount || 0) === 0;
      const polishBudgetNotice =
        polishRound >= 2 && passedCleanly
          ? `PRESUPUESTO DE PULIDO COMPLETADO (${polishRound} rondas consecutivas, 0 errores de layout): la composición "${verified.id}" ya pasó la auditoría visual 1:1 sin solapamientos ni recortes. NO hagas más micro-parches estéticos ni llames a /stills; entrega ahora al usuario con studioUrl o ejecuta POST /renders si pidió el MP4.`
          : undefined;

      res.json({
        status: "ready",
        patched: true,
        ...(autoResolvedFromRecent ? { autoResolvedId: verified.id } : {}),
        polishRound,
        ...(polishBudgetNotice ? { polishBudgetNotice } : {}),
        replacementsApplied: totalReplacements,
        message: `Composición "${compId}" parcheada quirúrgicamente (${totalReplacements} reemplazo(s), ronda #${polishRound}) y recompilada con éxito. Enlace en Remotion Studio: ${studioLinks.studioUrl}`,
        ...studioLinks,
        ...livePatchPreview,
        composition: {
          id: verified.id,
          width: verified.width,
          height: verified.height,
          fps: verified.fps,
          durationInFrames: verified.durationInFrames,
          durationInSeconds: Number((verified.durationInFrames / verified.fps).toFixed(2)),
          defaultProps: verified.defaultProps,
          description: updatedMeta.description || "",
          updatedAt: updatedMeta.updatedAt,
          ...studioLinks,
        },
      });
    } catch (err) {
      restoreCustomState(PROJECT_ROOT, snap);
      currentServeUrl = prevServeUrl;
      serveUrlPromise = prevServeUrl ? Promise.resolve(prevServeUrl) : null;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`[remotion-api] Patch on "${compId}" failed to compile (rolled back):`, errMsg);
      res.status(400).json({
        status: "compile_error",
        rolledBack: true,
        error: `Error compilando el parche en "${compId}" (se revirtieron los cambios automáticamente): ${errMsg}`,
      });
    }
  });
}

apiRouter.patch("/compositions/:id", handlePatchCustomComposition);
apiRouter.post("/compositions/:id/patch", handlePatchCustomComposition);
apiRouter.post("/compositions/patch", handlePatchCustomComposition);

apiRouter.get("/compositions/:id/source", (req, res) => {
  const idCheck = validateCompositionId(req.params.id || "");
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }
  const entry = readCustomRegistry(PROJECT_ROOT).find((c) => c.id === idCheck.id);
  if (!entry) {
    res.status(404).json({
      error: `No existe una composición personalizada con ID "${idCheck.id}".`,
    });
    return;
  }
  const filePath = path.join(getCustomDir(PROJECT_ROOT), entry.fileName);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: `Archivo fuente no encontrado para "${idCheck.id}".` });
    return;
  }
  const fullCode = fs.readFileSync(filePath, "utf-8");
  const allLines = fullCode.split("\n");
  const totalLines = allLines.length;
  const startLineRaw = Number(req.query.startLine);
  const endLineRaw = Number(req.query.endLine);
  const hasRange = Number.isFinite(startLineRaw) && startLineRaw >= 1;
  const startLine = hasRange ? Math.min(Math.max(1, Math.floor(startLineRaw)), totalLines) : 1;
  const endLine =
    hasRange && Number.isFinite(endLineRaw) && endLineRaw >= startLine
      ? Math.min(Math.floor(endLineRaw), totalLines)
      : hasRange
        ? Math.min(startLine + 240, totalLines)
        : totalLines;
  const code = hasRange ? allLines.slice(startLine - 1, endLine).join("\n") : fullCode;

  res.json({
    ...entry,
    durationInSeconds: Number((entry.durationInFrames / entry.fps).toFixed(2)),
    totalLines,
    ...(hasRange ? { startLine, endLine, partialRange: true } : {}),
    code,
  });
});

apiRouter.delete("/compositions/:id", async (req, res) => {
  const idCheck = validateCompositionId(req.params.id || "");
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }
  const compId = idCheck.id;

  await withCustomMutationLock(async () => {
    const existing = readCustomRegistry(PROJECT_ROOT).find((c) => c.id === compId);
    if (!existing) {
      res.status(404).json({
        error: `No existe una composición personalizada con ID "${compId}".`,
      });
      return;
    }

    const prevServeUrl = currentServeUrl;
    const snap = snapshotCustomState(PROJECT_ROOT, existing.fileName);

    try {
      const targetPath = path.join(getCustomDir(PROJECT_ROOT), existing.fileName);
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      deleteYouTubeProjectFile(MEDIA_DIR, compId);
      const remaining = readCustomRegistry(PROJECT_ROOT).filter((c) => c.id !== compId);
      writeCustomRegistryAndIndex(PROJECT_ROOT, remaining);
      await ensureBundle(true);
      res.json({
        status: "deleted",
        id: compId,
        remainingCustomCompositions: remaining.map((c) => c.id),
      });
    } catch (err) {
      restoreCustomState(PROJECT_ROOT, snap);
      currentServeUrl = prevServeUrl;
      serveUrlPromise = prevServeUrl ? Promise.resolve(prevServeUrl) : null;
      res.status(500).json({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
});

// ============================================================================
// MODULAR YOUTUBE VIDEO ENGINE (/youtube-video/build, /update-scene, /:id)
// ============================================================================

function pickSmartYouTubePreviewTimestamps(params: {
  sceneMap: Array<{ index: number; id: string; type: string; startSec: number; endSec: number; durationSec: number }>;
  focusedSceneId?: string;
  focusedSceneIndex?: number;
}): number[] {
  const { sceneMap, focusedSceneId, focusedSceneIndex } = params;
  if (!sceneMap || sceneMap.length === 0) return [];

  const midOf = (s: { startSec: number; endSec: number; durationSec: number }, frac = 0.52): number =>
    Number((s.startSec + Math.max(0.2, s.durationSec * frac)).toFixed(2));

  // Case A: Focused edit (update_youtube_scene) -> show the edited scene + immediate neighbors!
  let focusIdx = -1;
  if (focusedSceneId) {
    focusIdx = sceneMap.findIndex((s) => s.id === focusedSceneId);
  }
  if (focusIdx < 0 && typeof focusedSceneIndex === "number" && focusedSceneIndex >= 0 && focusedSceneIndex < sceneMap.length) {
    focusIdx = focusedSceneIndex;
  }

  if (focusIdx >= 0) {
    const target = sceneMap[focusIdx];
    const pts: number[] = [];
    if (focusIdx > 0) pts.push(midOf(sceneMap[focusIdx - 1], 0.55));
    pts.push(midOf(target, 0.25));
    pts.push(midOf(target, 0.55));
    pts.push(midOf(target, 0.82));
    if (focusIdx + 1 < sceneMap.length) pts.push(midOf(sceneMap[focusIdx + 1], 0.5));
    if (focusIdx + 2 < sceneMap.length) pts.push(midOf(sceneMap[focusIdx + 2], 0.5));
    else if (focusIdx > 1) pts.unshift(midOf(sceneMap[focusIdx - 2], 0.5));
    return Array.from(new Set(pts)).sort((a, b) => a - b).slice(0, 6);
  }

  // Case B: Panoramic build preview -> 6 diverse key scenes spanning the ENTIRE video (start -> middle -> end)
  if (sceneMap.length <= 6) {
    return sceneMap.map((s) => midOf(s, 0.52));
  }

  const chosenIndices = new Set<number>();
  chosenIndices.add(0);
  chosenIndices.add(sceneMap.length - 1);

  // Pick distinct high-signal visual types distributed across the timeline
  const preferredTypes = ["chart_reveal", "stat_callout", "portrait_card", "news_clipping", "quote_highlight", "split_compare", "media_callout", "timeline_bar", "ranking_list", "custom_tsx"];
  for (const t of preferredTypes) {
    if (chosenIndices.size >= 5) break;
    const match = sceneMap.find((s, i) => s.type === t && !chosenIndices.has(i));
    if (match) chosenIndices.add(match.index);
  }

  // Fill remaining slots evenly across the whole timeline
  const totalSlots = 6;
  for (let k = 1; chosenIndices.size < totalSlots && k < totalSlots * 2; k++) {
    const idx = Math.min(sceneMap.length - 1, Math.round(((sceneMap.length - 1) * k) / (totalSlots - 1)));
    chosenIndices.add(idx);
  }

  return Array.from(chosenIndices)
    .sort((a, b) => a - b)
    .slice(0, 6)
    .map((idx) => midOf(sceneMap[idx], 0.52));
}

async function compileAndRespondYouTubeProject(params: {
  req: Request;
  res: Response;
  buildInput: BuildYouTubeProjectInput;
  changeSummary?: string;
  skipPreview?: boolean;
  focusedSceneId?: string;
  focusedSceneIndex?: number;
  extraSyncWarnings?: string[];
  editedSceneIds?: Set<string>;
  skipSnapshot?: boolean;
}) {
  const {
    req,
    res,
    buildInput,
    changeSummary,
    skipPreview,
    focusedSceneId,
    focusedSceneIndex,
    extraSyncWarnings,
    editedSceneIds,
    skipSnapshot,
  } = params;
  const idCheck = validateCompositionId(buildInput.id || "");
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }
  const compId = idCheck.id;

  let timeline: ReturnType<typeof normalizeAndComputeTimeline>;
  try {
    timeline = normalizeAndComputeTimeline(
      { ...buildInput, id: compId },
      { mediaDir: MEDIA_DIR, editedSceneIds },
    );
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }

  if (Array.isArray(extraSyncWarnings) && extraSyncWarnings.length > 0) {
    const mergedWarnings = Array.from(
      new Set([...(timeline.audioSyncReport.warnings || []), ...extraSyncWarnings]),
    );
    timeline.audioSyncReport = {
      ...timeline.audioSyncReport,
      warnings: mergedWarnings,
    };
  }

  const effectiveCustomScenes = timeline.customScenes ?? buildInput.customScenes;
  const tsxCode = generateYouTubeCompositionTsx(compId, timeline.spec, effectiveCustomScenes);
  const fileName = `${compId}.tsx`;

  await withCustomMutationLock(async () => {
    const prevServeUrl = currentServeUrl;
    const snap = snapshotCustomState(PROJECT_ROOT, fileName);

    try {
      const customDir = getCustomDir(PROJECT_ROOT);
      fs.mkdirSync(customDir, { recursive: true });
      const tsxPath = path.join(customDir, fileName);
      fs.writeFileSync(tsxPath, tsxCode, "utf-8");

      const currentEntries = readCustomRegistry(PROJECT_ROOT).filter((item) => item.id !== compId);
      const newMeta: CustomCompositionMeta = {
        id: compId,
        fileName,
        width: timeline.spec.width || 1920,
        height: timeline.spec.height || 1080,
        fps: timeline.spec.fps || 30,
        durationInFrames: timeline.totalDurationInFrames,
        defaultProps: {},
        description: `YouTube Video Engine: ${timeline.spec.title || compId} (${timeline.sceneMap.length} escenas, ${timeline.totalDurationSec}s)`,
        updatedAt: new Date().toISOString(),
      };
      writeCustomRegistryAndIndex(PROJECT_ROOT, [...currentEntries, newMeta]);

      const rebuiltServeUrl = await ensureBundle(true);
      const comps = await getCompositions(rebuiltServeUrl, { inputProps: {} });
      const verified = comps.find((c) => c.id === compId);
      if (!verified) {
        throw new Error(`El video "${compId}" compiló pero no apareció registrado en Remotion.`);
      }

      // Persist editable JSON spec only AFTER verified bundle success (auto-snapshots previous version!)
      saveYouTubeProject(
        MEDIA_DIR,
        {
          id: compId,
          aspectRatio: timeline.aspectRatio,
          targetDurationSec: buildInput.targetDurationSec,
          spec: timeline.spec,
          customScenes: effectiveCustomScenes,
          updatedAt: newMeta.updatedAt,
        },
        { skipSnapshot },
      );
      const historyCount = listYouTubeSnapshots(MEDIA_DIR, compId).length;

      const baseUrl = getBaseUrl(req);
      const studioLinks = buildStudioUrls(baseUrl, verified.id);
      const smartPreviewTimestamps = pickSmartYouTubePreviewTimestamps({
        sceneMap: timeline.sceneMap,
        focusedSceneId,
        focusedSceneIndex,
      });
      const liveFeedback = skipPreview
        ? {}
        : await buildLiveCompositionFeedback({
            verified,
            serveUrl: rebuiltServeUrl,
            baseUrl,
            defaultProps: {},
            tsxCode,
            tsxSourcePath: tsxPath,
            explicitTimestampsSec: smartPreviewTimestamps,
          });

      res.json({
        status: "ready",
        engine: "youtube_video_modular",
        id: verified.id,
        compositionId: verified.id,
        ...(changeSummary ? { changeSummary } : {}),
        message: changeSummary
          ? `Video "${verified.id}" actualizado quirúrgicamente (${changeSummary}). Total: ${timeline.sceneMap.length} escenas (${timeline.totalDurationSec}s).`
          : `Video de YouTube "${verified.id}" construido y compilado en 1 paso (${timeline.sceneMap.length} escenas, ${timeline.totalDurationSec}s). Usa update_youtube_scene para editar cualquier escena sin reescribir TSX.`,
        ...studioLinks,
        ...liveFeedback,
        audioSyncReport: timeline.audioSyncReport,
        historyCount,
        sceneCount: timeline.sceneMap.length,
        sceneMap: timeline.sceneMap,
        composition: {
          id: verified.id,
          width: verified.width,
          height: verified.height,
          fps: verified.fps,
          durationInFrames: verified.durationInFrames,
          durationInSeconds: Number((verified.durationInFrames / verified.fps).toFixed(2)),
          aspectRatio: timeline.aspectRatio,
          updatedAt: newMeta.updatedAt,
          ...studioLinks,
        },
      });
    } catch (err) {
      restoreCustomState(PROJECT_ROOT, snap);
      currentServeUrl = prevServeUrl;
      serveUrlPromise = prevServeUrl ? Promise.resolve(prevServeUrl) : null;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`[remotion-api] YouTube video "${compId}" failed to compile (rolled back):`, errMsg);
      res.status(400).json({
        status: "compile_error",
        rolledBack: true,
        error: `Error compilando el video modular "${compId}" (cambios revertidos automáticamente): ${errMsg}`,
      });
    }
  });
}

apiRouter.post("/youtube-video/build", async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawId = String(body.id || body.compositionId || "").trim();
  if (!rawId) {
    res.status(400).json({ error: "Debes proporcionar 'id' (PascalCase, ej: VideoRecesion2026)." });
    return;
  }
  const preIdCheck = validateCompositionId(rawId);
  if (!preIdCheck.ok) {
    res.status(400).json({ error: preIdCheck.error });
    return;
  }
  // HARD SURGICAL GUARD #1: Never allow accidentally rebuilding an existing modular YouTube video from scratch!
  const existingProject = loadYouTubeProject(MEDIA_DIR, preIdCheck.id);
  if (existingProject && body.allowOverwrite !== true) {
    res.status(409).json({
      status: "blocked_surgical_guard",
      code: "PROJECT_ALREADY_EXISTS_USE_UPDATE_SCENE",
      id: preIdCheck.id,
      existingSceneCount: existingProject.spec.scenes.length,
      error: `El proyecto modular "${preIdCheck.id}" ya existe con ${existingProject.spec.scenes.length} escenas. PROHIBIDO reconstruirlo desde cero con build_youtube_video para hacer correcciones: usa update_youtube_scene (action: "update" + patch mínimo) únicamente sobre las escenas afectadas. Solo envía allowOverwrite: true si el usuario pidió explícitamente rehacer el video completo desde cero.`,
    });
    return;
  }
  if (!Array.isArray(body.scenes) || body.scenes.length === 0) {
    res.status(400).json({ error: "Debes enviar un arreglo 'scenes' con al menos 1 escena." });
    return;
  }

  const buildInput: BuildYouTubeProjectInput = {
    id: rawId,
    title: typeof body.title === "string" ? body.title : undefined,
    aspectRatio: body.aspectRatio as BuildYouTubeProjectInput["aspectRatio"],
    width: typeof body.width === "number" ? body.width : undefined,
    height: typeof body.height === "number" ? body.height : undefined,
    fps: typeof body.fps === "number" ? body.fps : 30,
    targetDurationSec: typeof body.targetDurationSec === "number" ? body.targetDurationSec : undefined,
    theme: body.theme as BuildYouTubeProjectInput["theme"],
    audio: body.audio as BuildYouTubeProjectInput["audio"],
    brollPool: Array.isArray(body.brollPool) ? (body.brollPool as BuildYouTubeProjectInput["brollPool"]) : undefined,
    scenes: body.scenes as BuildYouTubeProjectInput["scenes"],
    captions: Array.isArray(body.captions) ? (body.captions as BuildYouTubeProjectInput["captions"]) : undefined,
    showCaptions: typeof body.showCaptions === "boolean" ? body.showCaptions : undefined,
    showProgressBar: typeof body.showProgressBar === "boolean" ? body.showProgressBar : undefined,
    channelWatermark: typeof body.channelWatermark === "string" ? body.channelWatermark : undefined,
    customScenes:
      body.customScenes && typeof body.customScenes === "object"
        ? (body.customScenes as Record<string, string>)
        : undefined,
  };

  await compileAndRespondYouTubeProject({
    req,
    res,
    buildInput,
    skipPreview: body.skipPreview === true || body.autoPreview === false,
  });
});

apiRouter.post("/youtube-video/update-scene", async (req, res) => {
  const body = (req.body || {}) as UpdateYouTubeSceneInput & {
    compositionId?: string;
    skipPreview?: boolean;
    autoPreview?: boolean;
    allowBulkRewrite?: boolean;
  };
  const rawId = String(body.id || body.compositionId || "").trim();
  const idCheck = validateCompositionId(rawId);
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }

  const existing = loadYouTubeProject(MEDIA_DIR, idCheck.id);
  if (!existing) {
    res.status(404).json({
      error: `No existe un proyecto modular de YouTube con ID "${idCheck.id}". Créalo primero con build_youtube_video.`,
    });
    return;
  }

  // HARD SURGICAL GUARD #2: Prevent runaway bulk rewrites of >25% (or >15 scenes) on an established video
  // unless the user explicitly asked for a full restructure (`allowBulkRewrite: true`).
  const batchOpsCount =
    (Array.isArray(body.operations) ? body.operations.length : 0) +
    (Array.isArray(body.updates) ? body.updates.length : 0) +
    (Array.isArray(body.insertScenes) ? body.insertScenes.length : 0);
  const existingCount = existing.spec.scenes.length;
  const maxSurgicalScenes = Math.max(15, Math.ceil(existingCount * 0.25));
  if (existingCount >= 12 && batchOpsCount > maxSurgicalScenes && body.allowBulkRewrite !== true) {
    res.status(409).json({
      status: "blocked_surgical_guard",
      code: "SURGICAL_SCOPE_EXCEEDED",
      id: idCheck.id,
      existingSceneCount: existingCount,
      attemptedOperations: batchOpsCount,
      maxSurgicalOperations: maxSurgicalScenes,
      error: `Bloqueo quirúrgico: intentaste modificar ${batchOpsCount} escenas de ${existingCount} en una sola llamada (máximo quirúrgico: ${maxSurgicalScenes}). En correcciones puntuales modifica ÚNICAMENTE las escenas que mencionó el usuario usando action: "update" con patch mínimo. Solo envía allowBulkRewrite: true si el usuario pidió explícitamente reestructurar todo el video.`,
    });
    return;
  }

  let mutation: ReturnType<typeof applyYouTubeSceneMutation>;
  try {
    mutation = applyYouTubeSceneMutation(existing, { ...body, id: idCheck.id });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }

  await compileAndRespondYouTubeProject({
    req,
    res,
    buildInput: mutation.updatedInput,
    changeSummary: mutation.changeSummary,
    skipPreview: body.skipPreview === true || body.autoPreview === false,
    focusedSceneId: mutation.focusedSceneId || body.sceneId || body.scene?.id,
    focusedSceneIndex: typeof body.sceneIndex === "number" ? body.sceneIndex : typeof body.insertAt === "number" ? body.insertAt : undefined,
    extraSyncWarnings: mutation.syncWarnings,
    editedSceneIds: mutation.editedSceneIds,
  });
});

// Fix #5C: Instant 1-call Rollback / Undo for modular YouTube projects!
apiRouter.post("/youtube-video/rollback", async (req, res) => {
  const body = (req.body || {}) as {
    id?: string;
    compositionId?: string;
    version?: number;
    stepsBack?: number;
    skipPreview?: boolean;
  };
  const rawId = String(body.id || body.compositionId || "").trim();
  const idCheck = validateCompositionId(rawId);
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }
  const snapshots = listYouTubeSnapshots(MEDIA_DIR, idCheck.id);
  if (snapshots.length === 0) {
    res.status(404).json({
      error: `El proyecto "${idCheck.id}" aún no tiene versiones anteriores guardadas para deshacer.`,
    });
    return;
  }
  const snap = loadYouTubeSnapshot(MEDIA_DIR, idCheck.id, body.version, body.stepsBack ?? 1);
  if (!snap) {
    res.status(404).json({
      error: `No se encontró la versión solicitada para "${idCheck.id}". Versiones disponibles: ${snapshots.map((s) => `v${s.version}`).join(", ")}.`,
      availableVersions: snapshots,
    });
    return;
  }
  const restored = snap.record;
  await compileAndRespondYouTubeProject({
    req,
    res,
    buildInput: {
      id: restored.id,
      title: restored.spec.title,
      aspectRatio: restored.aspectRatio,
      width: restored.spec.width,
      height: restored.spec.height,
      fps: restored.spec.fps,
      targetDurationSec: restored.targetDurationSec,
      theme: restored.spec.theme,
      audio: restored.spec.audio,
      brollPool: restored.spec.brollPool,
      scenes: restored.spec.scenes,
      captions: restored.spec.captions,
      showCaptions: restored.spec.showCaptions,
      showProgressBar: restored.spec.showProgressBar,
      channelWatermark: restored.spec.channelWatermark,
      customScenes: restored.customScenes,
    },
    changeSummary: `rollback restaurado a versión v${snap.version} (${restored.updatedAt})`,
    skipPreview: body.skipPreview === true,
  });
});

apiRouter.get("/youtube-video/:id", (req, res) => {
  const idCheck = validateCompositionId(req.params.id || "");
  if (!idCheck.ok) {
    res.status(400).json({ error: idCheck.error });
    return;
  }
  const existing = loadYouTubeProject(MEDIA_DIR, idCheck.id);
  if (!existing) {
    res.status(404).json({
      error: `No existe un proyecto modular de YouTube con ID "${idCheck.id}".`,
    });
    return;
  }
  const timeline = normalizeAndComputeTimeline({
    id: existing.id,
    title: existing.spec.title,
    aspectRatio: existing.aspectRatio,
    width: existing.spec.width,
    height: existing.spec.height,
    fps: existing.spec.fps,
    targetDurationSec: existing.targetDurationSec,
    theme: existing.spec.theme,
    audio: existing.spec.audio,
    brollPool: existing.spec.brollPool,
    scenes: existing.spec.scenes,
    captions: existing.spec.captions,
    showCaptions: existing.spec.showCaptions,
    showProgressBar: existing.spec.showProgressBar,
    channelWatermark: existing.spec.channelWatermark,
    customScenes: existing.customScenes,
  }, { mediaDir: MEDIA_DIR });

  // Compact by default so even 200-scene documentaries NEVER truncate in tool responses!
  // Caller can request ?sceneId=xxx, ?fromIndex=0&toIndex=30, or ?includeScenes=true for full scene objects.
  const qSceneId = typeof req.query.sceneId === "string" ? req.query.sceneId.trim() : "";
  const qFrom = req.query.fromIndex !== undefined ? Math.max(0, Number(req.query.fromIndex)) : undefined;
  const qTo = req.query.toIndex !== undefined ? Math.max(0, Number(req.query.toIndex)) : undefined;
  const includeScenes = String(req.query.includeScenes || "").toLowerCase() === "true";

  // Collect all unique media URLs already referenced in scenes + brollPool so the agent reuses them instead of re-downloading
  const usedBrollUrls = new Set<string>();
  const usedPortraitUrls = new Set<string>();
  const usedMediaUrls = new Set<string>();
  for (const item of existing.spec.brollPool || []) {
    if (item?.url) usedBrollUrls.add(item.url);
  }
  for (const sc of existing.spec.scenes || []) {
    if (Array.isArray(sc.brollUrls)) sc.brollUrls.forEach((u) => u && usedBrollUrls.add(u));
    if (sc.portraitUrl) usedPortraitUrls.add(sc.portraitUrl);
    if (sc.mediaUrl) usedMediaUrls.add(sc.mediaUrl);
  }

  let selectedScenes: typeof existing.spec.scenes | undefined;
  if (qSceneId) {
    selectedScenes = existing.spec.scenes.filter((s) => s.id === qSceneId);
  } else if (qFrom !== undefined || qTo !== undefined) {
    const start = Number.isFinite(qFrom) ? (qFrom as number) : 0;
    const end = Number.isFinite(qTo) ? (qTo as number) + 1 : Math.min(existing.spec.scenes.length, start + 30);
    selectedScenes = existing.spec.scenes.slice(start, end);
  } else if (includeScenes) {
    selectedScenes = existing.spec.scenes;
  }

  // When inspecting specific scene(s) (`sceneId` or `fromIndex`/`toIndex`), also attach exact word-level
  // Whisper timestamps from existing `.transcripts/` cache for that narrow window (0ms, ~400 bytes!) so
  // surgical audio-sync edits hit the exact spoken word to the tenth of a second without calling /transcribe!
  let windowAudioWords: string | undefined;
  if (selectedScenes && selectedScenes.length > 0 && selectedScenes.length <= 25) {
    try {
      const selIds = new Set(selectedScenes.map((s) => s.id));
      const matchedMap = timeline.sceneMap.filter((sm) => selIds.has(sm.id));
      if (matchedMap.length > 0) {
        const winStart = Math.max(0, matchedMap[0].startSec - 2);
        const winEnd = matchedMap[matchedMap.length - 1].endSec + 2;
        const transcriptsDir = path.join(MEDIA_DIR, ".transcripts");
        const voiceSegs = timeline.spec.audio?.voiceSegments || existing.spec.audio?.voiceSegments || [];
        const voiceItems: Array<{ fileName: string; offsetSec: number; endSec: number }> = [];
        if (voiceSegs.length > 0) {
          let cur = 0;
          for (const vs of voiceSegs) {
            const st = typeof vs.startSec === "number" ? vs.startSec : cur;
            const en = st + Math.max(0.5, vs.durationSec || 0);
            voiceItems.push({ fileName: path.basename(String(vs.url || "").split("?")[0]), offsetSec: st, endSec: en });
            cur = en;
          }
        } else if (existing.spec.audio?.voiceUrl) {
          voiceItems.push({
            fileName: path.basename(String(existing.spec.audio.voiceUrl).split("?")[0]),
            offsetSec: 0,
            endSec: timeline.totalDurationSec + 5,
          });
        }
        const wordTokens: string[] = [];
        if (fs.existsSync(transcriptsDir)) {
          const allCacheFiles = fs.readdirSync(transcriptsDir);
          for (const vi of voiceItems) {
            if (vi.endSec < winStart || vi.offsetSec > winEnd) continue;
            const matchFile =
              allCacheFiles.find((f) => f.startsWith(`${vi.fileName}.large-v3-turbo`)) ||
              allCacheFiles.find((f) => f.startsWith(`${vi.fileName}.`));
            if (!matchFile) continue;
            const trJson = JSON.parse(fs.readFileSync(path.join(transcriptsDir, matchFile), "utf-8"));
            if (Array.isArray(trJson?.words)) {
              for (const w of trJson.words) {
                const gs = vi.offsetSec + Number(w.startSec ?? w.start ?? 0);
                if (gs >= winStart && gs <= winEnd) {
                  wordTokens.push(`${gs.toFixed(2)}:${String(w.word || "").trim()}`);
                }
              }
            }
          }
        }
        if (wordTokens.length > 0) {
          windowAudioWords = wordTokens.slice(0, 260).join(" ");
        }
      }
    } catch {
      // Non-fatal
    }
  }

  // Compact single-line scene index ("0:i01|portrait_card|0-5.2s|Mark Zuckerberg...") so 200 scenes fit in ~10KB!
  const compactSceneIndex = timeline.sceneMap.map(
    (s) => `${s.index}:${s.id}|${s.type}|${s.startSec}-${s.endSec}s|${String(s.title || "").slice(0, 48)}`,
  );

  const historySnapshots = listYouTubeSnapshots(MEDIA_DIR, existing.id);

  res.json({
    id: existing.id,
    engine: "youtube_video_modular",
    aspectRatio: existing.aspectRatio,
    width: existing.spec.width,
    height: existing.spec.height,
    totalDurationSec: timeline.totalDurationSec,
    totalDurationInFrames: timeline.totalDurationInFrames,
    audioSyncReport: timeline.audioSyncReport,
    historyCount: historySnapshots.length,
    historyVersions: historySnapshots.slice(-5).map((s) => ({ version: s.version, savedAt: s.savedAt, sceneCount: s.sceneCount })),
    sceneCount: timeline.sceneMap.length,
    showProgressBar: existing.spec.showProgressBar !== false,
    showCaptions: Boolean(existing.spec.showCaptions),
    channelWatermark: existing.spec.channelWatermark ?? null,
    theme: existing.spec.theme || {},
    audio: existing.spec.audio || {},
    brollCount: (existing.spec.brollPool || []).length,
    brollPool: (existing.spec.brollPool || []).map((b) => ({ url: b.url, tags: b.tags })),
    reusableAssets: {
      brollUrls: Array.from(usedBrollUrls),
      portraitUrls: Array.from(usedPortraitUrls),
      mediaUrls: Array.from(usedMediaUrls),
    },
    captionCount: (existing.spec.captions || []).length,
    customSceneKeys: Object.keys(existing.customScenes || {}),
    updatedAt: existing.updatedAt,
    sceneIndex: compactSceneIndex,
    ...(windowAudioWords ? { windowAudioWords } : {}),
    ...(selectedScenes ? { scenes: selectedScenes } : { hint: "Para inspeccionar el JSON completo de escenas puntuales (con timestamps palabra por palabra del audio) usa sceneId o fromIndex/toIndex (ej. fromIndex: 20, toIndex: 30). Para insertar usa afterSceneId/beforeSceneId/insertAt; para mover usa action: 'move'; para editar varias escenas en 1 sola llamada usa update_youtube_scene con operations: [...]." }),
  });
});

apiRouter.get("/renders", (req, res) => {
  const baseUrl = getBaseUrl(req);
  const list = Array.from(jobs.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50)
    .map((job) => serializeJob(job, baseUrl));
  res.json({ renders: list });
});

apiRouter.post("/renders", async (req, res) => {
  const parsed = renderRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid request payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const data = parsed.data;
  const baseUrl = getBaseUrl(req);
  const propsFingerprint = `${data.compositionId}::${data.codec}::${data.draft ? "draft" : "hd"}::${JSON.stringify(data.inputProps || {})}`;

  // Anti-duplicate guard: if an identical composition render is already queued or rendering,
  // return the existing job instead of stacking duplicate renders in the queue!
  let job: RenderJob | undefined;
  let deduplicated = false;
  for (const existing of jobs.values()) {
    if (existing.status !== "queued" && existing.status !== "rendering") continue;
    const existingFp = `${existing.compositionId}::${existing.codec}::${existing.draft ? "draft" : "hd"}::${JSON.stringify(existing.inputProps || {})}`;
    if (existingFp === propsFingerprint) {
      job = existing;
      deduplicated = true;
      break;
    }
  }

  if (!job) {
    const id = crypto.randomUUID();
    job = {
      id,
      compositionId: data.compositionId,
      codec: data.codec,
      imageFormat: data.imageFormat,
      draft: data.draft,
      inputProps: data.inputProps,
      webhookUrl: data.webhookUrl,
      status: "queued",
      progress: 0,
      createdAt: new Date().toISOString(),
    };
    job.completionPromise = new Promise<RenderJob>((resolve) => {
      job!.resolveCompletion = resolve;
    });
    jobs.set(id, job);
    queue.push(id);
    processQueue();
  }

  // Safe capped synchronous wait (max 45s) so long renders NEVER trigger 5-minute Nginx/proxy timeouts!
  if (data.wait && job.completionPromise) {
    const rawMaxWait = Number(req.body?.maxWaitSec ?? 45);
    const waitMs = Math.min(50_000, Math.max(5_000, Number.isFinite(rawMaxWait) ? Math.round(rawMaxWait * 1000) : 45_000));
    await Promise.race([
      job.completionPromise,
      new Promise((resolve) => setTimeout(resolve, waitMs)),
    ]);

    if (job.status === "completed") {
      res.status(200).json({
        ...serializeJob(job, baseUrl),
        ...(deduplicated ? { deduplicated: true } : {}),
      });
      return;
    }
    if (job.status === "failed" || job.status === "cancelled") {
      res.status(500).json(serializeJob(job, baseUrl));
      return;
    }

    // Still rendering smoothly after 45s — return 202 OK so the agent polls GET /renders/:jobId?waitSec=20 instead of retrying POST /renders!
    res.status(202).json({
      ...serializeJob(job, baseUrl),
      ...(deduplicated ? { deduplicated: true } : {}),
      stillRendering: true,
      nextAction: `El render sigue avanzando normalmente (${Math.round(job.progress * 100)}%). NO vuelvas a llamar POST /renders. Consulta rpcMethod: 'status' con jobId: "${job.id}" (espera 20s por consulta) hasta que status sea 'completed'.`,
    });
    return;
  }

  res.status(202).json({
    ...serializeJob(job, baseUrl),
    ...(deduplicated
      ? {
          deduplicated: true,
          note: "Ya existía un render idéntico en curso; se devolvió el jobId activo sin crear duplicados.",
        }
      : {}),
  });
});

apiRouter.post("/renders/draft", (req, res, next) => {
  req.body = { ...(req.body || {}), draft: true, wait: req.body?.wait ?? true };
  req.url = "/renders";
  apiRouter(req, res, next);
});

apiRouter.get("/renders/:jobId", async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: "Render job not found" });
    return;
  }

  const waitSecRaw = Number(req.query.waitSec ?? req.query.wait ?? 0);
  if (
    Number.isFinite(waitSecRaw) &&
    waitSecRaw > 0 &&
    (job.status === "queued" || job.status === "rendering") &&
    job.completionPromise
  ) {
    const waitMs = Math.min(25_000, Math.max(1_000, Math.round(waitSecRaw * 1000)));
    await Promise.race([
      job.completionPromise,
      new Promise((resolve) => setTimeout(resolve, waitMs)),
    ]);
  }

  res.json(serializeJob(job, getBaseUrl(req)));
});

apiRouter.delete("/renders/:jobId", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: "Render job not found" });
    return;
  }

  if (job.status === "queued") {
    const idx = queue.indexOf(job.id);
    if (idx >= 0) {
      queue.splice(idx, 1);
    }
    job.status = "cancelled";
    job.finishedAt = new Date().toISOString();
    job.resolveCompletion?.(job);
    res.json({ status: "cancelled", id: job.id });
    return;
  }

  if (job.status === "rendering" && job.cancel) {
    job.status = "cancelled";
    job.finishedAt = new Date().toISOString();
    job.cancel();
    res.json({ status: "cancelled", id: job.id });
    return;
  }

  if (job.outputPath && fs.existsSync(job.outputPath)) {
    fs.unlinkSync(job.outputPath);
  }
  jobs.delete(job.id);
  res.json({ status: "deleted", id: job.id });
});

apiRouter.post("/stills", async (req, res) => {
  const parsed = stillRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid request payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const data = parsed.data;
  const baseUrl = getBaseUrl(req);
  const targetFrames = data.frames && data.frames.length > 0 ? data.frames : [data.frame];
  const ext = data.imageFormat === "png" ? "png" : "jpg";
  const mime = data.imageFormat === "png" ? "image/png" : "image/jpeg";

  try {
    const serveUrl = await ensureBundle();
    const composition = await selectComposition({
      serveUrl,
      id: data.compositionId,
      inputProps: data.inputProps,
    });

    const renderedStills: Array<Record<string, unknown>> = [];
    for (const rawFrame of targetFrames) {
      const clampedFrame = Math.min(Math.max(0, rawFrame), Math.max(0, composition.durationInFrames - 1));
      const id = crypto.randomUUID();
      const fileName = `${id}.${ext}`;
      const outputPath = path.join(STILLS_DIR, fileName);

      await renderStill({
        composition,
        serveUrl,
        output: outputPath,
        frame: clampedFrame,
        imageFormat: data.imageFormat,
        scale: data.scale,
        jpegQuality: data.imageFormat === "jpeg" ? data.jpegQuality : undefined,
        inputProps: data.inputProps,
      });

      const stat = fs.statSync(outputPath);
      const item: Record<string, unknown> = {
        id,
        compositionId: data.compositionId,
        frame: clampedFrame,
        durationInFrames: composition.durationInFrames,
        width: Math.round(composition.width * data.scale),
        height: Math.round(composition.height * data.scale),
        imageFormat: data.imageFormat,
        fileSizeBytes: stat.size,
        downloadUrl: `${baseUrl}/stills/${fileName}`,
        outputPath,
      };

      if (data.returnBase64) {
        item.base64 = `data:${mime};base64,${fs.readFileSync(outputPath).toString("base64")}`;
      }
      renderedStills.push(item);
    }

    if (renderedStills.length === 1 && !data.frames) {
      res.json(renderedStills[0]);
      return;
    }

    res.json({
      compositionId: data.compositionId,
      durationInFrames: composition.durationInFrames,
      fps: composition.fps,
      width: composition.width,
      height: composition.height,
      count: renderedStills.length,
      stills: renderedStills,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

async function handleTimelineVisualAudit(req: Request, res: Response) {
  try {
    const body = req.body || {};
    const compositionId = String(
      req.params.id || body.compositionId || body.composition || body.id || "",
    ).trim();
    if (!compositionId) {
      res.status(400).json({
        error: "Debes indicar 'composition' (o 'compositionId') para ejecutar la auditoría visual de la línea de tiempo.",
      });
      return;
    }

    const serveUrl = await ensureBundle();
    const baseUrl = getBaseUrl(req);
    const customEntry = readCustomRegistry(PROJECT_ROOT).find((c) => c.id === compositionId);
    const tsxSourcePath = customEntry
      ? path.join(getCustomDir(PROJECT_ROOT), customEntry.fileName)
      : undefined;

    const rawMode = String(body.mode || "hybrid").trim().toLowerCase();
    const mode: "hybrid" | "uniform" | "scenes" | "motion" | "explicit" =
      rawMode === "uniform" || rawMode === "scenes" || rawMode === "motion" || rawMode === "explicit"
        ? rawMode
        : "hybrid";

    const result = await executeTimelineVisualAudit({
      serveUrl,
      compositionId,
      inputProps: body.inputProps && typeof body.inputProps === "object" ? body.inputProps : undefined,
      stillsDir: STILLS_DIR,
      mediaDir: MEDIA_DIR,
      baseUrl,
      tsxSourcePath,
      mode,
      chapterIndex: body.chapterIndex !== undefined ? Number(body.chapterIndex) : undefined,
      startSec: body.startSec !== undefined ? Number(body.startSec) : undefined,
      endSec: body.endSec !== undefined ? Number(body.endSec) : undefined,
      intervalSec:
        body.intervalSec !== undefined
          ? Number(body.intervalSec)
          : body.everyNSeconds !== undefined
            ? Number(body.everyNSeconds)
            : undefined,
      frames: Array.isArray(body.frames) ? body.frames.map(Number) : undefined,
      timestampsSec: Array.isArray(body.timestampsSec) ? body.timestampsSec.map(Number) : undefined,
      cols: body.cols !== undefined ? Number(body.cols) : undefined,
      rows: body.rows !== undefined ? Number(body.rows) : undefined,
      page: body.page !== undefined ? Number(body.page) : undefined,
      maxSheets: body.maxSheets !== undefined ? Number(body.maxSheets) : undefined,
      concurrency: body.concurrency !== undefined ? Number(body.concurrency) : undefined,
      returnBase64: body.returnBase64 !== false,
      checkLayout: body.checkLayout !== false,
      safeZonePreset: typeof body.safeZonePreset === "string" ? (body.safeZonePreset as any) : "auto",
      drawGuides: body.drawGuides !== false,
      highResTiles: body.highResTiles === true,
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleInspectScenesLayout(req: Request, res: Response) {
  try {
    const body = req.body || {};
    const compositionId = String(
      req.params.id || body.compositionId || body.composition || body.id || "",
    ).trim();
    if (!compositionId) {
      res.status(400).json({
        error: "Debes indicar 'composition' (o 'compositionId') para inspeccionar el layout y encuadre de escenas.",
      });
      return;
    }

    const serveUrl = await ensureBundle();
    const baseUrl = getBaseUrl(req);
    const customEntry = readCustomRegistry(PROJECT_ROOT).find((c) => c.id === compositionId);
    const tsxSourcePath = customEntry
      ? path.join(getCustomDir(PROJECT_ROOT), customEntry.fileName)
      : undefined;

    const rawMode = String(body.mode || "hybrid").trim().toLowerCase();
    const mode: "hybrid" | "uniform" | "scenes" | "motion" | "explicit" =
      rawMode === "uniform" || rawMode === "scenes" || rawMode === "motion" || rawMode === "explicit"
        ? rawMode
        : "hybrid";

    const result = await executeTimelineVisualAudit({
      serveUrl,
      compositionId,
      inputProps: body.inputProps && typeof body.inputProps === "object" ? body.inputProps : undefined,
      stillsDir: STILLS_DIR,
      mediaDir: MEDIA_DIR,
      baseUrl,
      tsxSourcePath,
      mode,
      chapterIndex: body.chapterIndex !== undefined ? Number(body.chapterIndex) : undefined,
      startSec: body.startSec !== undefined ? Number(body.startSec) : undefined,
      endSec: body.endSec !== undefined ? Number(body.endSec) : undefined,
      intervalSec: body.intervalSec !== undefined ? Number(body.intervalSec) : undefined,
      frames: Array.isArray(body.frames) ? body.frames.map(Number) : undefined,
      timestampsSec: Array.isArray(body.timestampsSec) ? body.timestampsSec.map(Number) : undefined,
      cols: body.cols !== undefined ? Number(body.cols) : 3,
      rows: body.rows !== undefined ? Number(body.rows) : 3,
      page: body.page !== undefined ? Number(body.page) : 1,
      maxSheets: body.maxSheets !== undefined ? Number(body.maxSheets) : 3,
      concurrency: body.concurrency !== undefined ? Number(body.concurrency) : 3,
      returnBase64: body.returnBase64 !== false,
      checkLayout: true,
      safeZonePreset: typeof body.safeZonePreset === "string" ? (body.safeZonePreset as any) : "auto",
      drawGuides: body.drawGuides !== false,
      highResTiles: true,
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleScanCompositionDom(req: Request, res: Response) {
  try {
    const body = req.body || {};
    const compositionId = String(
      req.params.id || body.compositionId || body.composition || body.id || "",
    ).trim();
    if (!compositionId) {
      res.status(400).json({
        error: "Debes indicar 'composition' (o 'compositionId') para ejecutar el escáner DOM automático sin capturas.",
      });
      return;
    }

    const serveUrl = await ensureBundle();
    const inputProps = body.inputProps && typeof body.inputProps === "object" ? body.inputProps : undefined;
    const composition = await selectComposition({
      serveUrl,
      id: compositionId,
      inputProps,
    });

    const customEntry = readCustomRegistry(PROJECT_ROOT).find((c) => c.id === compositionId);
    const tsxSourcePath = customEntry
      ? path.join(getCustomDir(PROJECT_ROOT), customEntry.fileName)
      : undefined;
    const tsxCode =
      tsxSourcePath && fs.existsSync(tsxSourcePath)
        ? fs.readFileSync(tsxSourcePath, "utf-8")
        : undefined;

    const phases = Array.isArray(body.phases)
      ? body.phases.map(Number).filter((n: number) => Number.isFinite(n) && n > 0 && n < 1)
      : [0.30, 0.65, 0.86];

    const result = await scanCompositionScenesDom({
      serveUrl,
      composition,
      inputProps,
      tsxCode,
      safeZonePreset: typeof body.safeZonePreset === "string" ? (body.safeZonePreset as any) : "auto",
      phases,
      maxFrames: body.maxFrames !== undefined ? Number(body.maxFrames) : 60,
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

apiRouter.post("/audit-timeline", handleTimelineVisualAudit);
apiRouter.post("/compositions/:id/audit-timeline", handleTimelineVisualAudit);
apiRouter.post("/inspect-scenes", handleInspectScenesLayout);
apiRouter.post("/audit-layout", handleInspectScenesLayout);
apiRouter.post("/compositions/:id/inspect-scenes", handleInspectScenesLayout);
apiRouter.post("/compositions/:id/audit-layout", handleInspectScenesLayout);
apiRouter.post("/scan-layout", handleScanCompositionDom);
apiRouter.post("/scan-scenes", handleScanCompositionDom);
apiRouter.post("/compositions/:id/scan-layout", handleScanCompositionDom);
apiRouter.post("/compositions/:id/scan-scenes", handleScanCompositionDom);

// Graphic Design Studio Endpoints: full-res PNG/JPG/WebP still, multi-slide carousel & local background removal
async function handleRenderGraphicDesign(req: Request, res: Response) {
  try {
    const body = req.body || {};
    const compositionId = String(
      req.params.id || body.compositionId || body.composition || body.id || "",
    ).trim();
    if (!compositionId) {
      res.status(400).json({ error: "Debes indicar 'composition' (o 'compositionId') para renderizar el diseño gráfico." });
      return;
    }
    const serveUrl = await ensureBundle();
    const baseUrl = getBaseUrl(req);
    const fmtRaw = String(body.imageFormat || body.format || "png").toLowerCase();
    const imageFormat: "png" | "jpeg" | "webp" =
      fmtRaw === "jpeg" || fmtRaw === "jpg" ? "jpeg" : fmtRaw === "webp" ? "webp" : "png";

    const customEntry = readCustomRegistry(PROJECT_ROOT).find((c) => c.id === compositionId);
    const tsxSourcePath = customEntry ? path.join(getCustomDir(PROJECT_ROOT), customEntry.fileName) : undefined;

    const result = await renderGraphicDesign({
      serveUrl,
      compositionId,
      tsxSourcePath,
      inputProps: body.inputProps && typeof body.inputProps === "object" ? body.inputProps : {},
      frame: body.frame !== undefined ? Number(body.frame) : 0,
      imageFormat,
      jpegQuality: body.jpegQuality !== undefined ? Number(body.jpegQuality) : 94,
      scale: body.scale !== undefined ? Math.min(2, Math.max(0.25, Number(body.scale))) : 1,
      fileName: typeof body.fileName === "string" ? body.fileName : undefined,
      preset: typeof body.preset === "string" ? body.preset : undefined,
      thumbnailLegibilityCheck:
        body.thumbnailLegibilityCheck !== undefined ? Boolean(body.thumbnailLegibilityCheck) : undefined,
      allowFreeCanvas: Boolean(body.allowFreeCanvas || body.freeMode || body.noTemplate),
      returnBase64: body.returnBase64 !== false,
      designsDir: DESIGNS_DIR,
      baseUrl,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
}

apiRouter.post("/design/render", handleRenderGraphicDesign);
apiRouter.post("/design/still", handleRenderGraphicDesign);
apiRouter.post("/compositions/:id/design", handleRenderGraphicDesign);

apiRouter.post("/design/audit", async (req, res) => {
  try {
    const body = req.body || {};
    const compositionId = String(body.compositionId || body.composition || body.id || "").trim();
    const fileName = typeof body.fileName === "string" ? path.basename(body.fileName) : "";
    const urlStr = typeof body.url === "string" ? body.url : "";
    const customEntry = compositionId ? readCustomRegistry(PROJECT_ROOT).find((c) => c.id === compositionId) : undefined;
    const tsxSourcePath = customEntry ? path.join(getCustomDir(PROJECT_ROOT), customEntry.fileName) : undefined;

    let targetPath = "";
    if (fileName && fs.existsSync(path.join(DESIGNS_DIR, fileName))) {
      targetPath = path.join(DESIGNS_DIR, fileName);
    } else if (urlStr) {
      const m = urlStr.match(/\/media\/designs\/([^/?#]+)$/i);
      if (m) {
        const candidate = path.join(DESIGNS_DIR, path.basename(decodeURIComponent(m[1])));
        if (fs.existsSync(candidate)) targetPath = candidate;
      }
    }

    if (!targetPath) {
      if (!compositionId) {
        res.status(400).json({ error: "Indica 'composition' (o 'fileName'/'url' de un diseño) para ejecutar audit_design." });
        return;
      }
      const serveUrl = await ensureBundle();
      const baseUrl = getBaseUrl(req);
      const rendered = await renderGraphicDesign({
        serveUrl,
        compositionId,
        tsxSourcePath,
        frame: body.frame !== undefined ? Number(body.frame) : 0,
        imageFormat: "png",
        scale: 1,
        thumbnailLegibilityCheck: body.isThumbnail !== false,
        returnBase64: body.returnBase64 !== false,
        designsDir: DESIGNS_DIR,
        baseUrl,
      });
      res.json(rendered);
      return;
    }

    const report = await auditDesignImage({
      imagePath: targetPath,
      tsxSourcePath,
      isThumbnail: body.isThumbnail !== false,
    });
    res.json({ ok: true, compositionId: compositionId || undefined, fileName: path.basename(targetPath), designAudit: report });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/ai-backgrounds", async (req, res) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const localItems = await listLocalAiBackgrounds({
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
      category,
    });
    res.json({
      ok: true,
      vaultDir: getAiBackgroundsDir(MEDIA_DIR),
      localCount: localItems.length,
      categories: AI_BACKGROUND_CATEGORIES.map((c) => ({ id: c.id, label: c.label, idealFor: c.idealFor, defaultTint: c.defaultTint })),
      backgrounds: localItems,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/ai-backgrounds/search", async (req, res) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const query = typeof req.query.q === "string" ? req.query.q : typeof req.query.query === "string" ? req.query.query : undefined;
    const sourceRaw = String(req.query.source || "all").toLowerCase();
    const source: "all" | "editorial_photo" | "local_vault" | "pixabay_ai" | "wallhaven_ai" =
      sourceRaw === "editorial_photo" || sourceRaw === "local_vault" || sourceRaw === "pixabay_ai" || sourceRaw === "wallhaven_ai"
        ? sourceRaw
        : "all";
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 12;
    const result = await searchAiBackgroundBank({
      category,
      query,
      source,
      limit,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
      returnContactSheet: req.query.returnContactSheet !== "false",
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/ai-backgrounds/select", async (req, res) => {
  try {
    const body = req.body || {};
    const explicitUrl = typeof body.url === "string" ? body.url.trim() : "";
    if (!explicitUrl && body.allowBlindPick !== true) {
      res.status(400).json({
        error: "⛔ PROHIBIDO ELEGIR FONDO A CIEGAS (BLIND_BACKGROUND_SELECTION_FORBIDDEN) — No puedes llamar a 'select_ai_background' sin pasar la 'url' exacta que viste en la Hoja Visual.",
        fix: "Llama PRIMERO a 'search_ai_backgrounds' con 'category' y 'q' temático (devuelve 12 opciones #01..#12 con Hoja Visual), evalúa visualmente cuál fondo encaja mejor con el tema (o haz una 2ª búsqueda con otra 'q' si ninguno supera 8/10), y luego llama a 'select_ai_background' pasando la 'url' exacta del ganador.",
      });
      return;
    }
    const sourceRaw = String(body.source || "all").toLowerCase();
    const source: "all" | "editorial_photo" | "local_vault" | "pixabay_ai" | "wallhaven_ai" =
      sourceRaw === "editorial_photo" || sourceRaw === "local_vault" || sourceRaw === "pixabay_ai" || sourceRaw === "wallhaven_ai"
        ? sourceRaw
        : "all";
    const result = await selectAiBackground({
      category: typeof body.category === "string" ? body.category : undefined,
      query: typeof body.query === "string" ? body.query : typeof body.q === "string" ? body.q : undefined,
      url: explicitUrl || undefined,
      source,
      pickIndex: body.pickIndex !== undefined ? Number(body.pickIndex) : body.index !== undefined ? Number(body.index) : 1,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
      returnBase64: body.returnBase64 !== false,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/ai-backgrounds/import", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await importAiBackgroundToVault({
      base64: typeof body.base64 === "string" ? body.base64 : typeof body.imageBase64 === "string" ? body.imageBase64 : typeof body.dataUrl === "string" ? body.dataUrl : undefined,
      url: typeof body.url === "string" ? body.url : undefined,
      localPath: typeof body.localPath === "string" ? body.localPath : undefined,
      category: typeof body.category === "string" ? body.category : undefined,
      title: typeof body.title === "string" ? body.title : typeof body.name === "string" ? body.name : undefined,
      tags: typeof body.tags === "string" ? body.tags : undefined,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/design/templates", (_req, res) => {
  res.json({
    ok: true,
    count: DESIGN_TEMPLATES_CATALOG.length,
    templates: DESIGN_TEMPLATES_CATALOG,
  });
});

// Helper: flatten nested recipe wrappers (props / templateProps / fields / params / changes / data)
// that LLMs sometimes send around compose_design / refine_design parameters.
function flattenDesignRequestBody(raw: unknown): Record<string, any> {
  const base = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as Record<string, any>) } : {};
  const wrapperKeys = ["templateProps", "props", "fields", "params", "changes", "recipe", "data"] as const;
  for (const key of wrapperKeys) {
    const nested = base[key];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      for (const [k, v] of Object.entries(nested)) {
        if (base[k] === undefined) {
          base[k] = v;
        }
      }
      delete base[key];
    }
  }
  return base;
}

apiRouter.post("/design/compose", async (req, res) => {
  try {
    const body = flattenDesignRequestBody(req.body);
    const templateRaw = String(body.template || body.style || body.archetype || "podcast_hero_quote")
      .trim()
      .toLowerCase();
    const validIds = new Set(DESIGN_TEMPLATES_CATALOG.map((t) => t.id));
    if (!validIds.has(templateRaw as DesignTemplateId)) {
      res.status(400).json({
        error: `Template '${templateRaw}' no reconocido. Usa uno de: ${Array.from(validIds).join(", ")}`,
        availableTemplates: DESIGN_TEMPLATES_CATALOG,
      });
      return;
    }

    const recipe: ComposeDesignRecipe = {
      id: String(body.id || body.designId || body.compositionId || body.composition || "").trim(),
      template: templateRaw as DesignTemplateId,
      width: body.width !== undefined ? Number(body.width) : 1280,
      height: body.height !== undefined ? Number(body.height) : 720,
      prefixText: typeof body.prefixText === "string" ? body.prefixText : undefined,
      brandName: typeof body.brandName === "string" ? body.brandName : undefined,
      headline: typeof body.headline === "string" ? body.headline : undefined,
      subtitle: typeof body.subtitle === "string" ? body.subtitle : undefined,
      topLine: typeof body.topLine === "string" ? body.topLine : undefined,
      mainStat: typeof body.mainStat === "string" ? body.mainStat : undefined,
      highlightPill: typeof body.highlightPill === "string" ? body.highlightPill : undefined,
      bottomHook: typeof body.bottomHook === "string" ? body.bottomHook : undefined,
      brandBadge: typeof body.brandBadge === "string" ? body.brandBadge : undefined,
      subBadge: typeof body.subBadge === "string" ? body.subBadge : undefined,
      footerPrefix: typeof body.footerPrefix === "string" ? body.footerPrefix : undefined,
      footerBrand: typeof body.footerBrand === "string" ? body.footerBrand : undefined,
      statText: typeof body.statText === "string" ? body.statText : undefined,
      trend: body.trend === "down" ? "down" : body.trend === "up" ? "up" : undefined,
      leftLabel: typeof body.leftLabel === "string" ? body.leftLabel : undefined,
      rightLabel: typeof body.rightLabel === "string" ? body.rightLabel : undefined,
      centerBadgeText: typeof body.centerBadgeText === "string" ? body.centerBadgeText : undefined,
      // Extended slots for the 11 viral studio templates
      archivePhoto: body.archivePhoto ?? body.archiveImage ?? body.vintagePhoto,
      headlineLeft: typeof body.headlineLeft === "string" ? body.headlineLeft : undefined,
      headlineAccent: typeof body.headlineAccent === "string" ? body.headlineAccent : undefined,
      mainLine: typeof body.mainLine === "string" ? body.mainLine : undefined,
      accentLine: typeof body.accentLine === "string" ? body.accentLine : undefined,
      highlightWord: typeof body.highlightWord === "string" ? body.highlightWord : undefined,
      mainWord: typeof body.mainWord === "string" ? body.mainWord : undefined,
      actLeftTitle: typeof body.actLeftTitle === "string" ? body.actLeftTitle : undefined,
      actLeftSub: typeof body.actLeftSub === "string" ? body.actLeftSub : undefined,
      actRightTitle: typeof body.actRightTitle === "string" ? body.actRightTitle : undefined,
      actRightSub: typeof body.actRightSub === "string" ? body.actRightSub : undefined,
      pointLabels: Array.isArray(body.pointLabels) ? body.pointLabels : undefined,
      curveLabels: Array.isArray(body.curveLabels) ? body.curveLabels : undefined,
      clusters: Array.isArray(body.clusters) ? body.clusters : undefined,
      invertLogoToWhite: typeof body.invertLogoToWhite === "boolean" ? body.invertLogoToWhite : undefined,
      arrowColor: typeof body.arrowColor === "string" ? body.arrowColor : undefined,
      background: body.background ?? body.backgroundImage,
      rightBackground: body.rightBackground ?? body.rightBackgroundImage,
      aiBackgroundCategory: typeof body.aiBackgroundCategory === "string" ? body.aiBackgroundCategory : typeof body.backgroundCategory === "string" ? body.backgroundCategory : undefined,
      aiBackgroundQuery: typeof body.aiBackgroundQuery === "string" ? body.aiBackgroundQuery : undefined,
      buildingImage: body.buildingImage ?? body.building,
      subject: body.subject ?? body.subjectImage,
      leftSubject: body.leftSubject ?? body.leftSubjectImage,
      rightSubject: body.rightSubject ?? body.rightSubjectImage,
      farLeftSubject: body.farLeftSubject ?? body.farLeftSubjectImage,
      farRightSubject: body.farRightSubject ?? body.farRightSubjectImage,
      logo: body.logo ?? body.logoImage,
      productImage: body.productImage ?? body.product,
      propImage: body.propImage ?? body.prop,
      propImages: Array.isArray(body.propImages) ? body.propImages : undefined,
      photos: Array.isArray(body.photos) ? body.photos : undefined,
      layers: Array.isArray(body.layers) ? body.layers : undefined,
      baseColor: typeof body.baseColor === "string" ? body.baseColor : undefined,
      filmGrain: typeof body.filmGrain === "boolean" ? body.filmGrain : undefined,
      layerOverrides: body.layerOverrides && typeof body.layerOverrides === "object" ? body.layerOverrides : undefined,
      extraLayers: Array.isArray(body.extraLayers) ? body.extraLayers : undefined,
      accentColor: typeof body.accentColor === "string" ? body.accentColor : undefined,
      highlightColor: typeof body.highlightColor === "string" ? body.highlightColor : undefined,
      footerBrandColor: typeof body.footerBrandColor === "string" ? body.footerBrandColor : undefined,
      leftColor: typeof body.leftColor === "string" ? body.leftColor : undefined,
      rightColor: typeof body.rightColor === "string" ? body.rightColor : undefined,
      tone:
        body.tone === "warm_sepia" || body.tone === "cinematic_warm" || body.tone === "noir" || body.tone === "natural"
          ? body.tone
          : undefined,
      font: typeof body.font === "string" ? body.font : undefined,
      leftScale: body.leftScale !== undefined ? Number(body.leftScale) : undefined,
      rightScale: body.rightScale !== undefined ? Number(body.rightScale) : undefined,
      subjectScale: body.subjectScale !== undefined ? Number(body.subjectScale) : body.zoom !== undefined ? Number(body.zoom) : undefined,
      leftOffsetX: body.leftOffsetX !== undefined ? Number(body.leftOffsetX) : undefined,
      rightOffsetX: body.rightOffsetX !== undefined ? Number(body.rightOffsetX) : undefined,
      leftOffsetY: body.leftOffsetY !== undefined ? Number(body.leftOffsetY) : undefined,
      rightOffsetY: body.rightOffsetY !== undefined ? Number(body.rightOffsetY) : undefined,
      subjectOffsetX: body.subjectOffsetX !== undefined ? Number(body.subjectOffsetX) : undefined,
      subjectOffsetY: body.subjectOffsetY !== undefined ? Number(body.subjectOffsetY) : undefined,
      textScale: body.textScale !== undefined ? Number(body.textScale) : undefined,
      tintColor: typeof body.tintColor === "string" ? body.tintColor : undefined,
      backgroundBrightness:
        typeof body.backgroundBrightness === "number"
          ? body.backgroundBrightness
          : body.backgroundBrightness === "brighter" || body.backgroundBrightness === "darker" || body.backgroundBrightness === "normal"
            ? body.backgroundBrightness
            : undefined,
      backgroundBlur: body.backgroundBlur !== undefined ? Number(body.backgroundBlur) : body.blur !== undefined ? Number(body.blur) : undefined,
      variants: Boolean(body.variants),
      imageFormat: body.imageFormat === "jpeg" || body.imageFormat === "webp" ? body.imageFormat : "png",
    };

    const result = await composeDesign({
      recipe,
      projectRoot: PROJECT_ROOT,
      mediaDir: MEDIA_DIR,
      cutoutsDir: CUTOUTS_DIR,
      designsDir: DESIGNS_DIR,
      baseUrl: getBaseUrl(req),
      ensureBundle,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/refine", async (req, res) => {
  try {
    const body = flattenDesignRequestBody(req.body);
    const designId = String(body.designId || body.id || body.compositionId || body.composition || "").trim();
    if (!designId) {
      res.status(400).json({ error: "Debes indicar 'designId' (el ID devuelto por 'compose_design') para refinar el diseño." });
      return;
    }

    const changes: Record<string, unknown> = { ...body };
    delete changes.designId;
    delete changes.id;
    delete changes.compositionId;
    delete changes.composition;
    if (body.backgroundImage !== undefined && body.background === undefined) changes.background = body.backgroundImage;
    if (body.rightBackgroundImage !== undefined && body.rightBackground === undefined) changes.rightBackground = body.rightBackgroundImage;
    if (body.leftSubjectImage !== undefined && body.leftSubject === undefined) changes.leftSubject = body.leftSubjectImage;
    if (body.rightSubjectImage !== undefined && body.rightSubject === undefined) changes.rightSubject = body.rightSubjectImage;
    if (body.subjectImage !== undefined && body.subject === undefined) changes.subject = body.subjectImage;
    if (body.logoImage !== undefined && body.logo === undefined) changes.logo = body.logoImage;
    if (body.archiveImage !== undefined && body.archivePhoto === undefined) changes.archivePhoto = body.archiveImage;
    if (body.vintagePhoto !== undefined && body.archivePhoto === undefined) changes.archivePhoto = body.vintagePhoto;

    const result = await refineDesign({
      designId,
      changes: changes as Partial<ComposeDesignRecipe> & { swapSubjects?: boolean },
      projectRoot: PROJECT_ROOT,
      mediaDir: MEDIA_DIR,
      cutoutsDir: CUTOUTS_DIR,
      designsDir: DESIGNS_DIR,
      baseUrl: getBaseUrl(req),
      ensureBundle,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/inspect-layers", async (req, res) => {
  try {
    const body = flattenDesignRequestBody(req.body);
    const compositionId = String(body.designId || body.compositionId || body.composition || body.id || "").trim();
    if (!compositionId) {
      res.status(400).json({ error: "Debes indicar 'designId' (o 'compositionId') para inspeccionar sus capas reales." });
      return;
    }
    const frame = typeof body.frame === "number" && Number.isFinite(body.frame) ? Math.max(0, Math.round(body.frame)) : 0;
    const serveUrl = await ensureBundle(false);
    const baseUrl = getBaseUrl(req);
    fs.mkdirSync(DESIGNS_DIR, { recursive: true });

    let renderedImagePath: string | undefined;
    try {
      const candidates = fs
        .readdirSync(DESIGNS_DIR)
        .filter((f) => f.startsWith(`${compositionId}_`) && /\.(png|jpe?g|webp)$/i.test(f) && !f.includes("_xray_"))
        .map((f) => ({ f, mtime: fs.statSync(path.join(DESIGNS_DIR, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      if (candidates.length > 0) {
        renderedImagePath = path.join(DESIGNS_DIR, candidates[0].f);
      }
    } catch {
      // ignore
    }
    if (!renderedImagePath) {
      const quickOut = path.join(DESIGNS_DIR, `${compositionId}_inspect_${Date.now()}.png`);
      const comp = await selectComposition({ serveUrl, id: compositionId, inputProps: {} });
      await renderStill({
        composition: comp,
        serveUrl,
        output: quickOut,
        frame,
        imageFormat: "png",
      });
      renderedImagePath = quickOut;
    }

    const xrayName = `${compositionId}_xray_${Date.now()}.jpg`;
    const xrayPath = path.join(DESIGNS_DIR, xrayName);
    const inspection = await inspectDesignLayersFast({
      serveUrl,
      designId: compositionId,
      frame,
      designsDir: DESIGNS_DIR,
      mediaDir: MEDIA_DIR,
      renderedImagePath,
      outXrayPath: xrayPath,
      baseUrl,
    });

    const stills: Array<Record<string, unknown>> = [];
    let xRayUrl: string | undefined;
    if (inspection.xrayImagePath && fs.existsSync(inspection.xrayImagePath)) {
      const resizedBuf = await sharp(inspection.xrayImagePath)
        .resize({ width: 1024, withoutEnlargement: true })
        .jpeg({ quality: 86, mozjpeg: true })
        .toBuffer();
      const meta = await sharp(resizedBuf).metadata();
      xRayUrl = `${baseUrl}/media/designs/${encodeURIComponent(xrayName)}`;
      inspection.xrayImageUrl = xRayUrl;
      stills.push({
        label: `Inspector Espacial de Capas — "${compositionId}" (${inspection.layers.length} capas, ${inspection.errorCount} errores)`,
        compositionId,
        width: meta.width || 1024,
        height: meta.height || 576,
        imageFormat: "jpeg",
        downloadUrl: xRayUrl,
        base64: `data:image/jpeg;base64,${resizedBuf.toString("base64")}`,
      });
    }

    res.json({
      kind: "spatial_layer_inspection",
      designId: compositionId,
      ...inspection,
      xRayUrl,
      stills,
      howToEdit: `Usa 'edit_layers' ({ "designId": "${compositionId}", "layerUpdates": { "<layerId>": { "dx": 0, "dy": 0, "scale": 1, "flipX": false, "zIndex": 10, "brightness": 1 } }, "semanticActions": [{ "type": "align_eye_lines" }, { "type": "fix_overlaps" }, { "type": "connect_arrow", "fromLayer": "...", "toLayer": "..." }] }) para corregir con precisión quirúrgica.`,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/edit-layers", async (req, res) => {
  try {
    const body = flattenDesignRequestBody(req.body);
    const designId = String(body.designId || body.id || body.compositionId || body.composition || "").trim();
    if (!designId) {
      res.status(400).json({ error: "Debes indicar 'designId' para editar capas con 'edit_layers'." });
      return;
    }
    const layerUpdates =
      (body.layerUpdates && typeof body.layerUpdates === "object" ? body.layerUpdates : undefined) ||
      (body.overrides && typeof body.overrides === "object" ? body.overrides : undefined) ||
      (body.layers && typeof body.layers === "object" && !Array.isArray(body.layers) ? body.layers : undefined);
    const semanticActions = (Array.isArray(body.semanticActions)
      ? body.semanticActions
      : Array.isArray(body.actions)
        ? body.actions
        : undefined) as SemanticLayerAction[] | undefined;
    const addLayers = Array.isArray(body.addLayers)
      ? body.addLayers
      : Array.isArray(body.extraLayers)
        ? body.extraLayers
        : undefined;
    const removeExtraLayers = Array.isArray(body.removeExtraLayers)
      ? body.removeExtraLayers.map(String)
      : Array.isArray(body.removeLayers)
        ? body.removeLayers.map(String)
        : undefined;

    const result = await editDesignLayers({
      designId,
      layerUpdates: layerUpdates as Record<string, any> | undefined,
      semanticActions,
      addLayers,
      removeExtraLayers,
      resetAllOverrides: Boolean(body.resetAllOverrides),
      projectRoot: PROJECT_ROOT,
      mediaDir: MEDIA_DIR,
      cutoutsDir: CUTOUTS_DIR,
      designsDir: DESIGNS_DIR,
      baseUrl: getBaseUrl(req),
      ensureBundle,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/preview-batch", async (req, res) => {
  try {
    const body = flattenDesignRequestBody(req.body);
    const designId = String(body.designId || body.id || body.compositionId || body.composition || "").trim();
    if (!designId) {
      res.status(400).json({ error: "Debes indicar 'designId' para ejecutar 'preview_layer_variants'." });
      return;
    }
    const candidates = Array.isArray(body.candidates)
      ? body.candidates
      : Array.isArray(body.variants)
        ? body.variants
        : Array.isArray(body.options)
          ? body.options
          : [];
    const result = await previewLayerVariants({
      designId,
      candidates,
      designsDir: DESIGNS_DIR,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
      ensureBundle,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/rollback", async (req, res) => {
  try {
    const body = flattenDesignRequestBody(req.body);
    const designId = String(body.designId || body.id || body.compositionId || body.composition || "").trim();
    if (!designId) {
      res.status(400).json({ error: "Debes indicar 'designId' para revertir a una versión anterior." });
      return;
    }
    const version =
      body.version !== undefined && Number.isFinite(Number(body.version)) ? Number(body.version) : undefined;
    const result = await rollbackDesign({
      designId,
      version,
      projectRoot: PROJECT_ROOT,
      mediaDir: MEDIA_DIR,
      cutoutsDir: CUTOUTS_DIR,
      designsDir: DESIGNS_DIR,
      baseUrl: getBaseUrl(req),
      ensureBundle,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/carousel", async (req, res) => {
  try {
    const body = req.body || {};
    const compositionId = String(body.compositionId || body.composition || body.id || "").trim();
    if (!compositionId) {
      res.status(400).json({ error: "Debes indicar 'composition' (o 'compositionId') para exportar el carrusel." });
      return;
    }
    const serveUrl = await ensureBundle();
    const baseUrl = getBaseUrl(req);
    const fmtRaw = String(body.imageFormat || body.format || "png").toLowerCase();
    const imageFormat: "png" | "jpeg" | "webp" =
      fmtRaw === "jpeg" || fmtRaw === "jpg" ? "jpeg" : fmtRaw === "webp" ? "webp" : "png";

    const result = await renderGraphicCarousel({
      serveUrl,
      compositionId,
      inputProps: body.inputProps && typeof body.inputProps === "object" ? body.inputProps : {},
      frames: Array.isArray(body.frames) ? body.frames.map(Number) : undefined,
      slideCount: body.slideCount !== undefined ? Number(body.slideCount) : body.slides !== undefined ? Number(body.slides) : undefined,
      imageFormat,
      jpegQuality: body.jpegQuality !== undefined ? Number(body.jpegQuality) : 94,
      scale: body.scale !== undefined ? Math.min(2, Math.max(0.25, Number(body.scale))) : 1,
      filePrefix: typeof body.filePrefix === "string" ? body.filePrefix : typeof body.fileName === "string" ? body.fileName : undefined,
      returnBase64: body.returnBase64 !== false,
      designsDir: DESIGNS_DIR,
      baseUrl,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/image/upscale", async (req, res) => {
  try {
    const body = req.body || {};
    const rawUpscaleInput = String(body.url || body.imageUrl || body.localPath || body.mediaFileName || body.sourceFileName || "").trim();
    if (body.force !== true && /_waifu2x_/i.test(rawUpscaleInput)) {
      res.json({
        ok: true,
        alreadyUpscaled: true,
        skippedDoubleUpscale: true,
        url: rawUpscaleInput,
        downloadUrl: rawUpscaleInput,
        message: "Esta imagen ya fue escalada con Waifu2x (_waifu2x_). Se devolvió el mismo archivo sin re-procesar para evitar degradación plástica/sobre-enfocada en rostros.",
      });
      return;
    }
    const scaleRaw = Number(body.scale ?? 2);
    const scale: UpscaleScale = scaleRaw >= 4 ? 4 : 2;
    const modeRaw = String(body.mode || body.style || "auto").toLowerCase();
    const mode: UpscaleMode =
      modeRaw === "photo" || modeRaw === "art" || modeRaw === "logo" ? modeRaw : "auto";
    const noiseRaw = body.noise !== undefined ? Number(body.noise) : body.denoise !== undefined ? Number(body.denoise) : 1;
    const noise: UpscaleNoiseLevel =
      noiseRaw <= 0 ? 0 : noiseRaw >= 3 ? 3 : noiseRaw >= 2 ? 2 : 1;
    const sharpen = body.sharpen !== undefined ? Number(body.sharpen) : 0.25;
    const modelsDir = path.join(PROJECT_ROOT, "models", "waifu2x");

    const result = await upscaleImageFile({
      base64: typeof body.base64 === "string" ? body.base64 : typeof body.imageBase64 === "string" ? body.imageBase64 : typeof body.dataUrl === "string" ? body.dataUrl : undefined,
      url: typeof body.url === "string" ? body.url : typeof body.imageUrl === "string" ? body.imageUrl : undefined,
      localPath: typeof body.localPath === "string" ? body.localPath : undefined,
      mediaFileName: typeof body.mediaFileName === "string" ? body.mediaFileName : typeof body.sourceFileName === "string" ? body.sourceFileName : undefined,
      fileName: typeof body.fileName === "string" ? body.fileName : undefined,
      scale,
      mode,
      noise,
      sharpen,
      preserveAlpha: body.preserveAlpha !== false,
      returnBase64: body.returnBase64 !== false,
      mediaDir: MEDIA_DIR,
      modelsDir,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/image/remove-bg", async (req, res) => {
  try {
    const body = req.body || {};
    const baseUrl = getBaseUrl(req);
    const result = await removeImageBackground({
      base64: typeof body.base64 === "string" ? body.base64 : typeof body.imageBase64 === "string" ? body.imageBase64 : typeof body.dataUrl === "string" ? body.dataUrl : undefined,
      url: typeof body.url === "string" ? body.url : typeof body.imageUrl === "string" ? body.imageUrl : undefined,
      localPath: typeof body.localPath === "string" ? body.localPath : undefined,
      mediaFileName: typeof body.mediaFileName === "string" ? body.mediaFileName : typeof body.sourceFileName === "string" ? body.sourceFileName : undefined,
      fileName: typeof body.fileName === "string" ? body.fileName : undefined,
      trimTransparent: body.trimTransparent !== false,
      returnBase64: body.returnBase64 !== false,
      mediaDir: MEDIA_DIR,
      cutoutsDir: CUTOUTS_DIR,
      baseUrl,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/image/enhance-subject", async (req, res) => {
  try {
    const body = req.body || {};
    const baseUrl = getBaseUrl(req);
    const rimSideRaw = String(body.rimSide || "both").toLowerCase();
    const rimSide: "left" | "right" | "both" | "top" =
      rimSideRaw === "left" || rimSideRaw === "right" || rimSideRaw === "top" ? rimSideRaw : "both";
    const toneRaw = String(body.tone || "natural").toLowerCase();
    const tone: "natural" | "warm_sepia" | "cinematic_warm" | "noir" =
      toneRaw === "warm_sepia" || toneRaw === "cinematic_warm" || toneRaw === "noir" ? toneRaw : "natural";
    const framingRaw = String(body.framing || "bust").toLowerCase();
    const framing: "bust" | "head_shoulders" | "full" | "original" | "product" =
      framingRaw === "head_shoulders" || framingRaw === "full" || framingRaw === "original" || framingRaw === "product"
        ? framingRaw
        : "bust";
    const result = await enhanceSubjectPhoto({
      base64: typeof body.base64 === "string" ? body.base64 : typeof body.imageBase64 === "string" ? body.imageBase64 : typeof body.dataUrl === "string" ? body.dataUrl : undefined,
      url: typeof body.url === "string" ? body.url : typeof body.imageUrl === "string" ? body.imageUrl : undefined,
      localPath: typeof body.localPath === "string" ? body.localPath : undefined,
      mediaFileName: typeof body.mediaFileName === "string" ? body.mediaFileName : typeof body.sourceFileName === "string" ? body.sourceFileName : undefined,
      fileName: typeof body.fileName === "string" ? body.fileName : undefined,
      removeBg: body.removeBg !== false,
      framing,
      clarity: body.clarity !== undefined ? Number(body.clarity) : 0.7,
      tone,
      rimColor: typeof body.rimColor === "string" ? body.rimColor : undefined,
      rimSide,
      rimStrength: body.rimStrength !== undefined ? Number(body.rimStrength) : 0.45,
      matchBackgroundUrl: typeof body.matchBackgroundUrl === "string" ? body.matchBackgroundUrl : typeof body.backgroundUrl === "string" ? body.backgroundUrl : undefined,
      ambientTintColor: typeof body.ambientTintColor === "string" ? body.ambientTintColor : undefined,
      ambientStrength: body.ambientStrength !== undefined ? Number(body.ambientStrength) : 0.12,
      returnBase64: body.returnBase64 !== false,
      mediaDir: MEDIA_DIR,
      cutoutsDir: CUTOUTS_DIR,
      baseUrl,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/image/prepare-background", async (req, res) => {
  try {
    const body = req.body || {};
    const baseUrl = getBaseUrl(req);
    const grade = String(body.grade || "clean_cinema").toLowerCase() as PhotoGradePreset;
    const sideRaw = String(body.textSafeSide || "left").toLowerCase();
    const textSafeSide: "left" | "right" | "bottom" | "top" | "none" =
      sideRaw === "right" || sideRaw === "bottom" || sideRaw === "top" || sideRaw === "none" ? sideRaw : "left";
    const result = await preparePhotoBackground({
      base64: typeof body.base64 === "string" ? body.base64 : typeof body.imageBase64 === "string" ? body.imageBase64 : typeof body.dataUrl === "string" ? body.dataUrl : undefined,
      url: typeof body.url === "string" ? body.url : typeof body.imageUrl === "string" ? body.imageUrl : undefined,
      localPath: typeof body.localPath === "string" ? body.localPath : undefined,
      mediaFileName: typeof body.mediaFileName === "string" ? body.mediaFileName : typeof body.sourceFileName === "string" ? body.sourceFileName : undefined,
      fileName: typeof body.fileName === "string" ? body.fileName : undefined,
      width: body.width !== undefined ? Number(body.width) : 1280,
      height: body.height !== undefined ? Number(body.height) : 720,
      blurPx: body.blurPx !== undefined ? Number(body.blurPx) : 3,
      grade,
      tintColor: typeof body.tintColor === "string" ? body.tintColor : undefined,
      textSafeSide,
      darkness: body.darkness !== undefined ? Number(body.darkness) : 0.42,
      returnBase64: body.returnBase64 !== false,
      mediaDir: MEDIA_DIR,
      designsDir: DESIGNS_DIR,
      baseUrl,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/image/palette", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await extractImagePalette({
      base64: typeof body.base64 === "string" ? body.base64 : typeof body.imageBase64 === "string" ? body.imageBase64 : typeof body.dataUrl === "string" ? body.dataUrl : undefined,
      url: typeof body.url === "string" ? body.url : typeof body.imageUrl === "string" ? body.imageUrl : undefined,
      localPath: typeof body.localPath === "string" ? body.localPath : undefined,
      mediaFileName: typeof body.mediaFileName === "string" ? body.mediaFileName : typeof body.sourceFileName === "string" ? body.sourceFileName : undefined,
      mediaDir: MEDIA_DIR,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/analyze-reference", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await analyzeReferenceDesign({
      base64: typeof body.base64 === "string" ? body.base64 : typeof body.imageBase64 === "string" ? body.imageBase64 : typeof body.dataUrl === "string" ? body.dataUrl : undefined,
      url: typeof body.url === "string" ? body.url : typeof body.imageUrl === "string" ? body.imageUrl : undefined,
      localPath: typeof body.localPath === "string" ? body.localPath : undefined,
      mediaFileName: typeof body.mediaFileName === "string" ? body.mediaFileName : typeof body.sourceFileName === "string" ? body.sourceFileName : undefined,
      mediaDir: MEDIA_DIR,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/design/thumbnail-variants", async (req, res) => {
  try {
    const body = req.body || {};
    const compositionId = String(body.compositionId || body.composition || body.id || "").trim();
    if (!compositionId) {
      res.status(400).json({ error: "Debes indicar 'composition' (o 'compositionId') para generar las variantes A/B/C de miniatura." });
      return;
    }
    const serveUrl = await ensureBundle();
    const baseUrl = getBaseUrl(req);
    const fmtRaw = String(body.imageFormat || body.format || "png").toLowerCase();
    const imageFormat: "png" | "jpeg" = fmtRaw === "jpeg" || fmtRaw === "jpg" ? "jpeg" : "png";
    const customEntry = readCustomRegistry(PROJECT_ROOT).find((c) => c.id === compositionId);
    const tsxSourcePath = customEntry ? path.join(getCustomDir(PROJECT_ROOT), customEntry.fileName) : undefined;
    const result = await renderThumbnailVariants({
      serveUrl,
      compositionId,
      tsxSourcePath,
      inputProps: body.inputProps && typeof body.inputProps === "object" ? body.inputProps : {},
      frames: Array.isArray(body.frames) ? body.frames.map(Number) : undefined,
      variantLabels: Array.isArray(body.variantLabels) ? body.variantLabels.map(String) : undefined,
      imageFormat,
      scale: body.scale !== undefined ? Math.min(2, Math.max(0.25, Number(body.scale))) : 1,
      filePrefix: typeof body.filePrefix === "string" ? body.filePrefix : typeof body.fileName === "string" ? body.fileName : undefined,
      returnBase64: body.returnBase64 !== false,
      designsDir: DESIGNS_DIR,
      baseUrl,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/media", async (req, res) => {
  try {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const baseUrl = getBaseUrl(req);
    const names = fs.readdirSync(MEDIA_DIR).filter((n) => !n.startsWith("."));
    const files = await Promise.all(
      names.map(async (name) => {
        const fullPath = path.join(MEDIA_DIR, name);
        const st = fs.statSync(fullPath);
        if (!st.isFile()) return null;
        const ext = path.extname(name).toLowerCase();
        const meta = await probeMediaMetadata(fullPath);
        return {
          fileName: name,
          sizeBytes: st.size,
          mimeType: MEDIA_MIME_BY_EXT[ext] || "application/octet-stream",
          url: `${baseUrl}/media/${encodeURIComponent(name)}`,
          localPath: fullPath,
          modifiedAt: st.mtime.toISOString(),
          ...meta,
        };
      }),
    );
    res.json({
      mediaDir: MEDIA_DIR,
      files: files
        .filter((f): f is NonNullable<typeof f> => Boolean(f))
        .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

apiRouter.post("/media/import", async (req, res) => {
  try {
    const { url, localPath, driveFileId, fileName, authHeader, base64, imageBase64, dataUrl, mimeType } = req.body || {};
    const rawB64Input = base64 || imageBase64 || dataUrl;
    if (!url && !localPath && !driveFileId && !rawB64Input) {
      res.status(400).json({
        error: "Debes proporcionar 'localPath', 'url', 'driveFileId' o 'base64' para importar un archivo multimedia.",
      });
      return;
    }

    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const inferredExtFromMime = (() => {
      const m = String(mimeType || (typeof rawB64Input === "string" ? rawB64Input.match(/^data:([^;]+);/i)?.[1] : "") || "").toLowerCase();
      if (m.includes("png")) return ".png";
      if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
      if (m.includes("webp")) return ".webp";
      if (m.includes("gif")) return ".gif";
      if (m.includes("mpeg") || m.includes("mp3")) return ".mp3";
      if (m.includes("wav")) return ".wav";
      return rawB64Input ? ".png" : ".mp4";
    })();
    const rawName = String(
      fileName ||
        (localPath ? path.basename(String(localPath)) : "") ||
        (url ? path.basename(new URL(String(url)).pathname) : "") ||
        `media_${Date.now()}${inferredExtFromMime}`,
    ).trim();
    const safeName =
      path
        .basename(rawName)
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .replace(/^_+/, "") || `media_${Date.now()}${inferredExtFromMime}`;
    const ext = path.extname(safeName) || inferredExtFromMime;
    const stem = path.basename(safeName, ext).slice(0, 72) || "media";
    const destName = `${Date.now()}_${stem}${ext}`;
    const destPath = path.join(MEDIA_DIR, destName);

    if (rawB64Input && typeof rawB64Input === "string") {
      const cleanB64 = rawB64Input.includes(",") ? rawB64Input.split(",")[1] : rawB64Input;
      fs.writeFileSync(destPath, Buffer.from(cleanB64, "base64"));
    } else if (localPath && fs.existsSync(String(localPath)) && fs.statSync(String(localPath)).isFile()) {
      fs.copyFileSync(String(localPath), destPath);
    } else {
      const fetchUrl = driveFileId
        ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(driveFileId))}?alt=media&supportsAllDrives=true`
        : String(url);
      const fetchHeaders: Record<string, string> = {};
      if (authHeader && typeof authHeader === "string" && authHeader.trim()) {
        fetchHeaders["Authorization"] = authHeader.trim();
      }
      const resp = await fetch(fetchUrl, {
        headers: fetchHeaders,
        redirect: "follow",
        signal: AbortSignal.timeout(180_000),
      });
      if (!resp.ok || !resp.body) {
        const errText = await resp.text().catch(() => "");
        res.status(502).json({
          error: `No se pudo descargar el archivo multimedia (${resp.status}): ${errText.slice(0, 240)}`,
        });
        return;
      }
      const nodeReadable = Readable.fromWeb(resp.body as any);
      await pipeline(nodeReadable, fs.createWriteStream(destPath));
    }

    const shouldNormalize = req.body?.normalize !== false;
    const audioRole: "voice" | "music" = req.body?.audioRole === "music" ? "music" : "voice";
    let loudnessInfo: Record<string, unknown> = {};
    let speechSegments: Array<{ startSec: number; endSec: number }> | undefined;

    if (isAudioFileName(destName)) {
      if (shouldNormalize) {
        const norm = await normalizeAudioFileInPlace(destPath, audioRole);
        loudnessInfo = {
          normalized: norm.normalized,
          audioProfile: norm.profile,
          targetLufs: norm.targetLufs,
          beforeLufs: norm.beforeLufs,
          afterLufs: norm.afterLufs,
        };
      }
      if (audioRole === "voice") {
        speechSegments = await detectSpeechSegments(destPath);
      }
    }

    const st = fs.statSync(destPath);
    const meta = await probeMediaMetadata(destPath);
    const baseUrl = getBaseUrl(req);
    const mediaUrl = `${baseUrl}/media/${encodeURIComponent(destName)}`;

    res.json({
      ok: true,
      fileName: destName,
      url: mediaUrl,
      videoUrl: mediaUrl,
      audioUrl: isAudioFileName(destName) ? mediaUrl : undefined,
      localPath: destPath,
      sizeBytes: st.size,
      mimeType: MEDIA_MIME_BY_EXT[ext.toLowerCase()] || "video/mp4",
      ...meta,
      ...loudnessInfo,
      ...(speechSegments ? { speechSegments } : {}),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

apiRouter.delete("/media/:fileName", (req, res) => {
  const safeName = path.basename(String(req.params.fileName || ""));
  const fullPath = path.join(MEDIA_DIR, safeName);
  if (!safeName || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Archivo multimedia no encontrado." });
    return;
  }
  fs.unlinkSync(fullPath);
  res.json({ ok: true, deleted: safeName });
});

// Local Whisper Transcription Endpoints (selectable model precision, cached JSON, word-level sync + silences)
const WHISPER_WORKER_SCRIPT = path.join(import.meta.dirname, "whisperWorker.mjs");

apiRouter.get("/whisper/models", (_req, res) => {
  res.json(listWhisperModelsStatus());
});

apiRouter.post("/whisper/models/download", async (req, res) => {
  try {
    const model = String(req.body?.model || "").trim();
    if (!model) {
      res.status(400).json({ error: "Debes indicar el ID del modelo (ej. small, large-v3-turbo-q5, medium, large-v3)." });
      return;
    }
    const result = await ensureWhisperModelDownloaded(model);
    res.json({
      ok: true,
      model: result.spec.id,
      fileName: result.spec.fileName,
      modelPath: result.modelPath,
      downloadedNow: result.downloadedNow,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

async function handleTranscribeRequest(req: Request, res: Response) {
  try {
    const {
      fileName: bodyFileName,
      localPath,
      url,
      driveFileId,
      authHeader,
      model,
      language,
      wordsPerCaption,
      prompt,
      force,
    } = req.body || {};

    let targetFileName = req.params.fileName
      ? path.basename(String(req.params.fileName))
      : bodyFileName
        ? path.basename(String(bodyFileName))
        : "";
    let targetPath = targetFileName ? path.join(MEDIA_DIR, targetFileName) : "";
    if (targetFileName && (!targetPath || !fs.existsSync(targetPath))) {
      for (const subDir of ["voiceovers", "stock", "music"]) {
        const candidate = path.join(MEDIA_DIR, subDir, targetFileName);
        if (fs.existsSync(candidate)) {
          targetPath = candidate;
          break;
        }
      }
    }

    // If not already in MEDIA_DIR but caller provided localPath / url / driveFileId, auto-import seamlessly!
    if (!targetPath || !fs.existsSync(targetPath)) {
      if (localPath && fs.existsSync(String(localPath)) && fs.statSync(String(localPath)).isFile()) {
        targetPath = String(localPath);
        targetFileName = path.basename(targetPath);
      } else if (url || driveFileId) {
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
        const rawName = String(bodyFileName || `clip_${Date.now()}.mp4`).trim();
        const safeName =
          path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+/, "") ||
          `clip_${Date.now()}.mp4`;
        const ext = path.extname(safeName) || ".mp4";
        const stem = path.basename(safeName, ext).slice(0, 72) || "clip";
        targetFileName = `${Date.now()}_${stem}${ext}`;
        targetPath = path.join(MEDIA_DIR, targetFileName);

        const fetchUrl = driveFileId
          ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(driveFileId))}?alt=media&supportsAllDrives=true`
          : String(url);
        const fetchHeaders: Record<string, string> = {};
        if (authHeader && typeof authHeader === "string" && authHeader.trim()) {
          fetchHeaders["Authorization"] = authHeader.trim();
        }
        const dlResp = await fetch(fetchUrl, {
          headers: fetchHeaders,
          redirect: "follow",
          signal: AbortSignal.timeout(180_000),
        });
        if (!dlResp.ok || !dlResp.body) {
          const errText = await dlResp.text().catch(() => "");
          res.status(502).json({
            error: `No se pudo descargar el archivo para transcribir (${dlResp.status}): ${errText.slice(0, 200)}`,
          });
          return;
        }
        await pipeline(Readable.fromWeb(dlResp.body as any), fs.createWriteStream(targetPath));
      } else {
        res.status(404).json({
          error: `No se encontró el archivo "${targetFileName || "(vacío)"}" en ${MEDIA_DIR}. Importa el video primero con POST /media/import o pasa localPath/url/driveFileId.`,
        });
        return;
      }
    }

    const result = await transcribeMediaFile({
      filePath: targetPath,
      fileName: targetFileName,
      mediaDir: MEDIA_DIR,
      workerScriptPath: WHISPER_WORKER_SCRIPT,
      model: model ? String(model) : undefined,
      language: language ? String(language) : "es",
      wordsPerCaption: wordsPerCaption !== undefined ? Number(wordsPerCaption) : 3,
      prompt: prompt ? String(prompt) : undefined,
      force: Boolean(force),
    });

    const longSilences = (result.silences || []).filter((s) => s.durationSec >= 1.5);
    const editorialAudit = buildClipEditorialAudit(result.segments || [], result.words);

    res.json({
      ...result,
      longSilences,
      hasErrors: editorialAudit.hasErrors,
      errorRanges: editorialAudit.errorRanges,
      cleanRanges: editorialAudit.cleanRanges,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

apiRouter.post("/media/:fileName/transcribe", handleTranscribeRequest);
apiRouter.post("/transcribe", handleTranscribeRequest);

apiRouter.post("/transcribe-batch", async (req, res) => {
  try {
    const body = req.body || {};
    const rawFiles: any[] = Array.isArray(body.files)
      ? body.files
      : Array.isArray(body.items)
        ? body.items
        : [];
    if (rawFiles.length === 0) {
      res.status(400).json({ error: "Debes enviar 'files' (array de nombres de archivo o rutas locales)." });
      return;
    }
    const capped = rawFiles.slice(0, 20);
    const results: any[] = [];
    let cumulativeOffsetSec = 0;
    for (let i = 0; i < capped.length; i++) {
      const item = typeof capped[i] === "string" ? { fileName: capped[i] } : capped[i] || {};
      const fName = item.fileName ? path.basename(String(item.fileName)) : item.localPath ? path.basename(String(item.localPath)) : "";
      let resolvedPath = item.localPath && fs.existsSync(String(item.localPath)) ? String(item.localPath) : (fName ? path.join(MEDIA_DIR, fName) : "");
      if (fName && (!resolvedPath || !fs.existsSync(resolvedPath))) {
        for (const subDir of ["voiceovers", "stock", "music"]) {
          const cand = path.join(MEDIA_DIR, subDir, fName);
          if (fs.existsSync(cand)) {
            resolvedPath = cand;
            break;
          }
        }
      }
      if (!resolvedPath || !fs.existsSync(resolvedPath)) {
        results.push({ index: i, fileName: fName, ok: false, error: `Archivo "${fName}" no encontrado.` });
        continue;
      }
      try {
        const includeWords = Boolean(item.includeWords ?? body.includeWords ?? false);
        const includeCaptions = Boolean(item.includeCaptions ?? body.includeCaptions ?? false);
        const tr = await transcribeMediaFile({
          filePath: resolvedPath,
          fileName: fName || path.basename(resolvedPath),
          mediaDir: MEDIA_DIR,
          workerScriptPath: WHISPER_WORKER_SCRIPT,
          model: item.model || body.model ? String(item.model || body.model) : undefined,
          language: String(item.language || body.language || "es"),
          wordsPerCaption: item.wordsPerCaption !== undefined ? Number(item.wordsPerCaption) : (body.wordsPerCaption !== undefined ? Number(body.wordsPerCaption) : 8),
          force: Boolean(item.force || body.force),
        });
        const realDurSec =
          probeLocalAudioDurationSec(MEDIA_DIR, resolvedPath) ??
          (typeof tr.durationSec === "number" && tr.durationSec > 0 ? tr.durationSec : 0);
        const globalOffsetSec = Number(cumulativeOffsetSec.toFixed(3));
        const globalEndSec = Number((cumulativeOffsetSec + realDurSec).toFixed(3));
        // Compact segments by default with both local (s, e) AND global (gs, ge) timestamps!
        const compactSegments = (tr.segments || []).map((seg: any) => {
          const localS = Number(Number(seg.start ?? seg.startSec ?? 0).toFixed(2));
          const localE = Number(Number(seg.end ?? seg.endSec ?? 0).toFixed(2));
          const gs = Number((cumulativeOffsetSec + localS).toFixed(2));
          const ge = Number((cumulativeOffsetSec + localE).toFixed(2));
          return includeWords
            ? { ...seg, gs, ge }
            : {
                s: localS,
                e: localE,
                gs,
                ge,
                text: String(seg.text || "").trim(),
              };
        });
        results.push({
          index: i,
          label: item.label || fName,
          fileName: fName || path.basename(resolvedPath),
          ok: true,
          cached: Boolean(tr.cached),
          durationSec: Number(realDurSec.toFixed(3)),
          globalOffsetSec,
          globalEndSec,
          segments: compactSegments,
          ...(includeCaptions ? { captions: tr.captions } : {}),
        });
        cumulativeOffsetSec += realDurSec;
      } catch (err) {
        results.push({ index: i, fileName: fName, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    }
    res.json({
      ok: true,
      batch: true,
      count: results.length,
      totalDurationSec: Number(cumulativeOffsetSec.toFixed(2)),
      hint: "Usa 'gs' (globalStartSec) directamente como startSec en build_youtube_video, o usa voiceSegmentIndex + localStartSec ('s').",
      results,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Royalty-Free / CC0 Music Vault & Search Endpoints (local media/music/ + Openverse CC0)
apiRouter.get("/music", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const localTracks = await listLocalMusicTracks(MEDIA_DIR, baseUrl);
    res.json({
      musicDir: getMusicDir(MEDIA_DIR),
      moods: MUSIC_MOODS_CATALOG.map((m) => ({
        id: m.id,
        label: m.label,
        idealFor: m.idealFor,
        recommendedVolume: m.recommendedVolume,
      })),
      tracks: localTracks,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/music/search", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const mood = req.query.mood ? String(req.query.mood) : undefined;
    const query = req.query.q ? String(req.query.q) : req.query.query ? String(req.query.query) : undefined;
    const sourceRaw = String(req.query.source || "all").toLowerCase();
    const source =
      sourceRaw === "local" ||
      sourceRaw === "openverse" ||
      sourceRaw === "archive" ||
      sourceRaw === "wikimedia"
        ? sourceRaw
        : "all";
    const limit = req.query.limit ? Number(req.query.limit) : 6;

    const result = await searchRoyaltyFreeMusic({
      mediaDir: MEDIA_DIR,
      baseUrl,
      mood,
      query,
      source,
      limit,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/music/select", async (req, res) => {
  try {
    const { mood, topic, query, url, title, creator, license, sourceUrl, forceNew } = req.body || {};
    const track = await selectAndCacheMusicTrack({
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
      mood: mood ? String(mood) : undefined,
      topic: topic ? String(topic) : undefined,
      query: query ? String(query) : undefined,
      url: url ? String(url) : undefined,
      title: title ? String(title) : undefined,
      creator: creator ? String(creator) : undefined,
      license: license ? String(license) : undefined,
      sourceUrl: sourceUrl ? String(sourceUrl) : undefined,
      forceNew: Boolean(forceNew),
    });
    res.json({ ok: true, ...track });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Sound Effects (SFX) Vault & CC0 Search Endpoints (10 pre-populated studio SFX + live Openverse CC0)
apiRouter.get("/sfx", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const items = await listLocalSfx(MEDIA_DIR, baseUrl);
    res.json({
      sfxDir: getSfxDir(MEDIA_DIR),
      categories: SFX_CATEGORIES_CATALOG.map((c) => ({
        id: c.id,
        label: c.label,
        idealFor: c.idealFor,
        recommendedVolume: c.recommendedVolume,
      })),
      sfx: items,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/sfx/search", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const category = req.query.category ? String(req.query.category) : undefined;
    const query = req.query.q ? String(req.query.q) : req.query.query ? String(req.query.query) : undefined;
    const sourceRaw = String(req.query.source || "all").toLowerCase();
    const source = sourceRaw === "local" || sourceRaw === "openverse" ? sourceRaw : "all";
    const limit = req.query.limit ? Number(req.query.limit) : 6;
    const result = await searchSfxBank({
      mediaDir: MEDIA_DIR,
      baseUrl,
      category,
      query,
      source,
      limit,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/sfx/select", async (req, res) => {
  try {
    const { category, query, url, title, forceDownload } = req.body || {};
    const item = await selectAndCacheSfx({
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
      category: category ? String(category) : undefined,
      query: query ? String(query) : undefined,
      url: url ? String(url) : undefined,
      title: title ? String(title) : undefined,
      forceDownload: Boolean(forceDownload),
    });
    res.json({ ok: true, ...item });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Batch SFX Select: resuelve y cachea hasta 12 efectos de sonido en paralelo en 1 sola llamada
apiRouter.post("/sfx/batch", async (req, res) => {
  try {
    const body = req.body || {};
    const rawItems: any[] = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.sfx)
        ? body.sfx
        : Array.isArray(body.requests)
          ? body.requests
          : Array.isArray(body.categories)
            ? body.categories
            : [];
    if (rawItems.length === 0) {
      res.status(400).json({
        error: "Debes enviar 'items' (array de hasta 12 SFX, ej. ['whoosh', 'pop', 'impact'] o [{ label, category, query }]).",
      });
      return;
    }
    const baseUrl = getBaseUrl(req);
    const capped = rawItems.slice(0, 12);
    const results = await Promise.all(
      capped.map(async (raw: any, idx: number) => {
        const item = typeof raw === "string" ? { category: raw, query: raw, label: raw } : raw || {};
        const label = String(item.label || item.category || item.query || item.title || `sfx_${idx + 1}`).trim();
        try {
          const selected = await selectAndCacheSfx({
            mediaDir: MEDIA_DIR,
            baseUrl,
            category: item.category ? String(item.category) : undefined,
            query: item.query ? String(item.query) : undefined,
            url: item.url ? String(item.url) : undefined,
            title: item.title ? String(item.title) : undefined,
            forceDownload: Boolean(item.forceDownload),
          });
          return { index: idx, label, ok: true, ...selected };
        } catch (err) {
          return { index: idx, label, ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      }),
    );
    const byLabel: Record<string, string> = {};
    for (const r of results) {
      if (r.ok && (r as any).url) byLabel[r.label] = (r as any).url;
    }
    res.json({
      ok: true,
      batch: true,
      count: results.length,
      succeeded: results.filter((r) => r.ok).length,
      byLabel,
      items: results,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// =========================================================================
// Stock Media Vault & Multi-Source Search (Pexels + Pixabay + Openverse CC0)
// Supports strict `image`, strict `video`, or balanced `both` (single or batch!)
// =========================================================================
apiRouter.get("/stock", (req, res) => {
  try {
    const rawType = String(req.query.mediaType || req.query.type || "both").toLowerCase();
    const mediaType: StockMediaFilter =
      rawType === "image" || rawType === "video" ? rawType : "both";
    const items = listLocalStockMedia(MEDIA_DIR, getBaseUrl(req), mediaType);
    res.json({
      ok: true,
      stockDir: getStockDir(MEDIA_DIR),
      providersActive: getStockProvidersStatus(),
      count: items.length,
      items,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/stock/search", async (req, res) => {
  try {
    const q = String(req.query.q || req.query.query || "").trim();
    if (!q) {
      res.status(400).json({ error: "Debes pasar 'q' (o 'query') para buscar stock (ej. 'courthouse', 'city night')." });
      return;
    }
    const rawType = String(req.query.mediaType || req.query.type || "both").toLowerCase();
    const mediaType: StockMediaFilter =
      rawType === "image" || rawType === "video" ? rawType : "both";
    const rawOrient = String(req.query.orientation || "any").toLowerCase();
    const orientation: StockOrientation =
      rawOrient === "landscape" || rawOrient === "portrait" || rawOrient === "square"
        ? rawOrient
        : "any";
    const rawSource = String(req.query.source || "all").toLowerCase();
    const source: StockSourceFilter =
      rawSource === "pexels" || rawSource === "pixabay" || rawSource === "openverse"
        ? rawSource
        : "all";
    const limit = Number(req.query.limit) || 8;
    const minDurationSec = req.query.minDurationSec !== undefined ? Number(req.query.minDurationSec) : undefined;

    const result = await searchStockMedia({
      query: q,
      mediaType,
      orientation,
      source,
      limit,
      minDurationSec,
    });
    const returnVisualSheet = String(req.query.returnVisualSheet || "true").toLowerCase() !== "false";
    const returnBase64 = String(req.query.returnBase64 || "true").toLowerCase() !== "false";
    let stills: unknown[] = [];
    if (returnVisualSheet && Array.isArray(result.results) && result.results.length > 0) {
      const previewInputs: VisualAssetPreviewInput[] = result.results.slice(0, 12).map((item: any, idx: number) => ({
        index: idx + 1,
        label: item.title || item.source || q,
        mediaType: item.mediaType === "video" ? "video" : "image",
        previewUrl: item.previewUrl || item.url,
        durationSec: item.durationSec,
      }));
      stills = await buildAssetVisualContactSheet({
        items: previewInputs,
        stillsDir: STILLS_DIR,
        baseUrl: getBaseUrl(req),
        sheetPrefix: "stock_search",
        sheetTitle: `Búsqueda Stock "${q}"`,
        orientation,
        maxItems: 12,
        returnBase64,
      });
    }
    res.json({
      ok: true,
      ...result,
      ...(stills.length > 0
        ? {
            stills,
            visualSelectionHint:
              "Inspecciona la hoja visual de resultados (#01..#N) y elige el candidato que realmente encaje visualmente (puedes descargarlo exacto pasando remoteUrl + title en select_stock).",
          }
        : {}),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Batch Stock Search: ejecuta hasta 12 búsquedas de Pexels/Pixabay en 1 sola petición (reduce ~80% llamadas LLM)
apiRouter.post("/stock/search-batch", async (req, res) => {
  try {
    const body = req.body || {};
    const rawQueries: any[] = Array.isArray(body.queries)
      ? body.queries
      : Array.isArray(body.requests)
        ? body.requests
        : [];
    if (rawQueries.length === 0) {
      res.status(400).json({ error: "Debes enviar 'queries' (array de hasta 12 búsquedas, ej. [{ q: 'city night', label: 'Intro' }])." });
      return;
    }
    const capped = rawQueries.slice(0, 12);
    const defaultMediaType: StockMediaFilter =
      body.mediaType === "image" || body.mediaType === "video" ? body.mediaType : "video";
    const defaultOrientation: StockOrientation =
      body.orientation === "landscape" || body.orientation === "portrait" || body.orientation === "square"
        ? body.orientation
        : "landscape";
    const defaultSource: StockSourceFilter =
      body.source === "pexels" || body.source === "pixabay" || body.source === "openverse"
        ? body.source
        : "all";
    const defaultLimit = Math.max(1, Math.min(Number(body.limit) || 5, 8));
    const defaultMinDurationSec =
      body.minDurationSec !== undefined && Number(body.minDurationSec) > 0
        ? Number(body.minDurationSec)
        : undefined;

    const results: Array<{
      index: number;
      label: string;
      query: string;
      count: number;
      candidates: Array<{
        index: number;
        title: string;
        source: string;
        mediaType: string;
        remoteUrl: string;
        previewUrl?: string;
        durationSec?: number;
        width?: number;
        height?: number;
      }>;
      error?: string;
    }> = new Array(capped.length);

    const CONCURRENCY = 4;
    for (let start = 0; start < capped.length; start += CONCURRENCY) {
      const slice = capped.slice(start, start + CONCURRENCY);
      await Promise.all(
        slice.map(async (item: any, offset: number) => {
          const idx = start + offset;
          const q = typeof item === "string" ? item.trim() : String(item?.q || item?.query || "").trim();
          const label = typeof item === "string" ? q : String(item?.label || q || `Escena ${idx + 1}`).trim();
          if (!q) {
            results[idx] = { index: idx, label, query: "", count: 0, candidates: [], error: "Query vacía" };
            return;
          }
          const mType: StockMediaFilter =
            item?.mediaType === "image" || item?.mediaType === "video" || item?.mediaType === "both"
              ? item.mediaType
              : defaultMediaType;
          const orient: StockOrientation =
            item?.orientation === "landscape" || item?.orientation === "portrait" || item?.orientation === "square"
              ? item.orientation
              : defaultOrientation;
          const src: StockSourceFilter =
            item?.source === "pexels" || item?.source === "pixabay" || item?.source === "openverse"
              ? item.source
              : defaultSource;
          const lim = Math.max(1, Math.min(Number(item?.limit) || defaultLimit, 8));
          const minDur =
            item?.minDurationSec !== undefined && Number(item.minDurationSec) > 0
              ? Number(item.minDurationSec)
              : defaultMinDurationSec;
          try {
            const sr = await searchStockMedia({
              query: q,
              mediaType: mType,
              orientation: orient,
              source: src,
              limit: lim,
              minDurationSec: minDur,
            });
            const candidates = (sr.results || []).slice(0, lim).map((c: any, cIdx: number) => ({
              index: cIdx + 1,
              title: c.title || q,
              source: c.source || "stock",
              mediaType: c.mediaType || mType,
              remoteUrl: c.remoteUrl || c.url,
              previewUrl: c.previewUrl || c.thumbnailUrl,
              durationSec: c.durationSec,
              width: c.width,
              height: c.height,
            }));
            results[idx] = {
              index: idx,
              label,
              query: q,
              count: candidates.length,
              candidates,
            };
          } catch (err) {
            results[idx] = {
              index: idx,
              label,
              query: q,
              count: 0,
              candidates: [],
              error: err instanceof Error ? err.message : String(err),
            };
          }
        }),
      );
    }

    // Build clear visual sheet showing 3-4 candidates per query (for focused batches of <=6 scenes) or 2 per query
    // with REAL video description + duration printed on each tile so the agent never picks blindly!
    let stills: unknown[] = [];
    if (body.returnVisualSheet !== false) {
      const perQueryPreview = results.length <= 4 ? 4 : results.length <= 6 ? 3 : 2;
      const previewInputs: VisualAssetPreviewInput[] = [];
      for (const r of results) {
        if (!r || !Array.isArray(r.candidates)) continue;
        for (const c of r.candidates.slice(0, perQueryPreview)) {
          if (!c?.previewUrl && !c?.remoteUrl) continue;
          const descPreview = String(c.title || r.label).slice(0, 26);
          previewInputs.push({
            index: previewInputs.length + 1,
            label: `${r.label.slice(0, 12)} #${c.index} ${descPreview}`,
            mediaType: c.mediaType === "video" ? "video" : "image",
            previewUrl: c.previewUrl || c.remoteUrl,
            durationSec: c.durationSec,
          });
        }
      }
      if (previewInputs.length > 0) {
        stills = await buildAssetVisualContactSheet({
          items: previewInputs,
          stillsDir: STILLS_DIR,
          baseUrl: getBaseUrl(req),
          sheetPrefix: "stock_batch",
          sheetTitle: `Búsqueda Stock en Lote (${results.length} escenas)`,
          orientation: defaultOrientation,
          maxItems: 24,
          returnBase64: body.returnBase64 !== false,
        });
      }
    }

    res.json({
      ok: true,
      batch: true,
      queriesCount: results.length,
      results,
      ...(stills.length > 0 ? { stills } : {}),
      nextStepHint:
        "Inspecciona visualmente la Hoja de Contactos y lee el 'title' REAL de cada video antes de elegir. Si ningún candidato representa fielmente lo que dice el audio, REFORMULA la búsqueda con una acción visual más concreta (o usa search_web_images para hechos/marcas reales). Descarga los ganadores pasando { requests: [{ label, remoteUrl, title, mediaType }] } en 'select_stock'.",
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/stock/select", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const body = req.body || {};

    // ANTI-BLIND STOCK GATE: forbid downloading stock images/videos blindly by 'query' without inspecting candidates first!
    if (Array.isArray(body.requests) && body.requests.length > 0) {
      const blindItems = body.requests.filter(
        (r: any) => !String(r?.remoteUrl || r?.url || r?.itemId || r?.id || "").trim(),
      );
      if (blindItems.length > 0) {
        res.status(400).json({
          code: "BLIND_STOCK_SELECTION_FORBIDDEN",
          error:
            "⛔ PROHIBIDO DESCARGAR STOCK A CIEGAS POR 'query' (BLIND_STOCK_SELECTION_FORBIDDEN): enviaste peticiones sin 'remoteUrl'/'url' elegida tras revisar opciones. " +
            "Para productos, objetos, logos o personas usa SIEMPRE 'search_web_images' (limit: 12) → inspecciona la hoja visual → 'download_web_image' con la 'url' exacta. " +
            "Si necesitas B-roll de stock, llama primero a 'search_stock' para ver candidatos y pasa luego su 'remoteUrl' exacta en 'select_stock'.",
        });
        return;
      }
    } else if (!String(body.remoteUrl || body.url || body.itemId || body.id || "").trim()) {
      res.status(400).json({
        code: "BLIND_STOCK_SELECTION_FORBIDDEN",
        error:
          "⛔ PROHIBIDO DESCARGAR STOCK A CIEGAS POR 'query' (BLIND_STOCK_SELECTION_FORBIDDEN): debes pasar la 'remoteUrl' (o 'url' / 'itemId') exacta elegida tras revisar candidatos. " +
          "Para productos, objetos, logos o personas usa SIEMPRE 'search_web_images' (limit: 12) → 'download_web_image' con la 'url' ganadora.",
      });
      return;
    }

    // Batch mode for multi-scene / long-form videos: { requests: [{ label, query, mediaType, orientation, count }] }
    if (Array.isArray(body.requests) && body.requests.length > 0) {
      const capped = body.requests.slice(0, 25);
      const defaultOrientation = (body.orientation || "any") as StockOrientation;
      const defaultMediaType = (body.mediaType || "both") as StockMediaFilter;
      const defaultSource = (body.source || "all") as StockSourceFilter;

      const results: Array<{
        index: number;
        label: string;
        query: string;
        mediaType: StockMediaFilter;
        items: unknown[];
        primary: unknown;
        error?: string;
      }> = new Array(capped.length);

      // Process in controlled concurrency batches of 4 to stay fast & respectful of API rate limits
      const BATCH_CONCURRENCY = 4;
      for (let start = 0; start < capped.length; start += BATCH_CONCURRENCY) {
        const slice = capped.slice(start, start + BATCH_CONCURRENCY);
        await Promise.all(
          slice.map(async (reqItem: any, offset: number) => {
            const idx = start + offset;
            const query = String(reqItem?.query || reqItem?.q || "").trim();
            const label = String(reqItem?.label || `Escena ${idx + 1}`).trim();
            const mType = (reqItem?.mediaType || reqItem?.type || defaultMediaType) as StockMediaFilter;
            const orient = (reqItem?.orientation || defaultOrientation) as StockOrientation;
            const src = (reqItem?.source || defaultSource) as StockSourceFilter;
            const count = Number(reqItem?.count) || (mType === "both" ? 2 : 1);
            try {
              const selected = await selectAndCacheStockMedia({
                mediaDir: MEDIA_DIR,
                baseUrl,
                query,
                mediaType: mType,
                orientation: orient,
                source: src,
                count,
                remoteUrl: reqItem?.remoteUrl || reqItem?.url,
                itemId: reqItem?.itemId || reqItem?.id,
                title: reqItem?.title,
              });
              results[idx] = {
                index: idx,
                label,
                query,
                mediaType: selected.mediaType,
                items: selected.items,
                primary: selected.primary,
              };
            } catch (err) {
              results[idx] = {
                index: idx,
                label,
                query,
                mediaType: mType,
                items: [],
                primary: null,
                error: err instanceof Error ? err.message : String(err),
              };
            }
          }),
        );
      }

      const totalDownloaded = results.reduce((acc, r) => acc + (r?.items?.length || 0), 0);
      let stills: unknown[] = [];
      if (body.returnVisualSheet !== false && totalDownloaded > 0) {
        const previewInputs: VisualAssetPreviewInput[] = [];
        for (const r of results) {
          if (!r || !Array.isArray(r.items)) continue;
          for (const it of r.items as any[]) {
            if (!it) continue;
            previewInputs.push({
              index: previewInputs.length + 1,
              label: r.label || it.title || it.fileName || `Escena ${r.index + 1}`,
              mediaType: it.mediaType === "video" ? "video" : "image",
              localPath: it.localPath,
              previewUrl: it.previewUrl || it.url,
              durationSec: it.durationSec,
            });
          }
        }
        stills = await buildAssetVisualContactSheet({
          items: previewInputs,
          stillsDir: STILLS_DIR,
          baseUrl,
          sheetPrefix: "stock_batch",
          sheetTitle: `Stock descargado (${previewInputs.length} recursos)`,
          orientation: defaultOrientation,
          maxItems: 32,
          returnBase64: body.returnBase64 !== false,
        });
      }
      res.json({
        ok: true,
        batch: true,
        providersActive: getStockProvidersStatus(),
        scenesCount: results.length,
        totalDownloaded,
        results,
        ...(stills.length > 0
          ? {
              stills,
              visualSelectionHint:
                "Revisa visualmente CADA miniatura (#01..#N) de esta hoja ANTES de montar el TSX. Si algún clip o foto NO corresponde a su escena, reemplázalo ahora con una búsqueda más específica en search_stock/select_stock o download_web_image.",
            }
          : {}),
      });
      return;
    }

    // Single request mode
    const selected = await selectAndCacheStockMedia({
      mediaDir: MEDIA_DIR,
      baseUrl,
      query: body.query || body.q ? String(body.query || body.q) : undefined,
      mediaType: (body.mediaType || body.type || "both") as StockMediaFilter,
      orientation: (body.orientation || "any") as StockOrientation,
      source: (body.source || "all") as StockSourceFilter,
      count: body.count !== undefined ? Number(body.count) : undefined,
      remoteUrl: body.remoteUrl || body.url ? String(body.remoteUrl || body.url) : undefined,
      itemId: body.itemId || body.id ? String(body.itemId || body.id) : undefined,
      title: body.title ? String(body.title) : undefined,
    });

    let stills: unknown[] = [];
    if (body.returnVisualSheet !== false && selected.items.length > 0) {
      const previewInputs: VisualAssetPreviewInput[] = selected.items.map((it: any, idx: number) => ({
        index: idx + 1,
        label: body.label || it.title || body.query || it.fileName || `Stock ${idx + 1}`,
        mediaType: it.mediaType === "video" ? "video" : "image",
        localPath: it.localPath,
        previewUrl: it.previewUrl || it.url,
        durationSec: it.durationSec,
      }));
      stills = await buildAssetVisualContactSheet({
        items: previewInputs,
        stillsDir: STILLS_DIR,
        baseUrl,
        sheetPrefix: "stock_sel",
        sheetTitle: `Stock "${String(body.query || body.q || body.title || "selección")}"`,
        orientation: (body.orientation || "any") as StockOrientation,
        maxItems: 16,
        returnBase64: body.returnBase64 !== false,
      });
    }

    res.json({
      ok: true,
      providersActive: getStockProvidersStatus(),
      mediaType: selected.mediaType,
      count: selected.items.length,
      url: selected.primary?.url || null,
      primary: selected.primary,
      items: selected.items,
      ...(stills.length > 0
        ? {
            stills,
            visualSelectionHint:
              "Verifica visualmente la miniatura adjunta: si NO encaja con la escena, descártala y busca una alternativa antes de usarla en el TSX.",
          }
        : {}),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// =========================================================================
// Internet Image Search & Direct Downloader (Wikimedia + Wikipedia + Open Web + Direct URL)
// Ideal for documentaries: real brands, historical figures, landmarks, logos, news photos!
// =========================================================================
apiRouter.get("/web-images", (req, res) => {
  try {
    const items = listLocalWebImages(MEDIA_DIR, getBaseUrl(req));
    res.json({
      ok: true,
      webImagesDir: getWebImagesDir(MEDIA_DIR),
      count: items.length,
      items,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/web-images/search", async (req, res) => {
  try {
    const q = String(req.query.q || req.query.query || "").trim();
    if (!q) {
      res.status(400).json({
        error: "Debes pasar 'q' (o 'query') para buscar imágenes en internet (ej. 'Gerard Adriaan Heineken', 'Heineken brewery 1864').",
      });
      return;
    }
    const rawSource = String(req.query.source || "all").toLowerCase();
    const source: WebImageSourceFilter =
      rawSource === "web" || rawSource === "wikimedia" || rawSource === "wikipedia"
        ? rawSource
        : "all";
    const rawOrient = String(req.query.orientation || "any").toLowerCase();
    const orientation: WebImageOrientation =
      rawOrient === "landscape" || rawOrient === "portrait" || rawOrient === "square"
        ? rawOrient
        : "any";
    const minWidth = Number(req.query.minWidth) || 550;
    const limit = Number(req.query.limit) || 12;

    const result = await searchInternetImages({
      query: q,
      source,
      orientation,
      minWidth,
      limit,
    });
    const returnVisualSheet = String(req.query.returnVisualSheet || "true").toLowerCase() !== "false";
    const returnBase64 = String(req.query.returnBase64 || "true").toLowerCase() !== "false";
    let stills: unknown[] = [];
    if (returnVisualSheet && Array.isArray(result.results) && result.results.length > 0) {
      const previewInputs: VisualAssetPreviewInput[] = result.results.slice(0, 12).map((item: any, idx: number) => {
        const dims = item.width && item.height ? `${item.width}x${item.height} · ` : "";
        const srcTag = item.source ? `${item.source} · ` : "";
        return {
          index: idx + 1,
          label: `${dims}${srcTag}${item.title || q}`.slice(0, 56),
          mediaType: "image",
          previewUrl: item.thumbnailUrl || item.url,
        };
      });
      stills = await buildAssetVisualContactSheet({
        items: previewInputs,
        stillsDir: STILLS_DIR,
        baseUrl: getBaseUrl(req),
        sheetPrefix: "web_search",
        sheetTitle: `Búsqueda Web "${q}"`,
        orientation,
        maxItems: 12,
        returnBase64,
      });
    }
    res.json({
      ok: true,
      ...result,
      ...(stills.length > 0
        ? {
            stills,
            visualSelectionHint:
              "Inspecciona la hoja visual de resultados (#01..#N) y descarga la imagen exacta que mejor corresponda pasando su 'url' en download_web_image.",
          }
        : {}),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/web-images/download", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const body = req.body || {};

    // Batch multi-scene download: { requests: [{ label, query | url, source, orientation, count }] }
    if (Array.isArray(body.requests) && body.requests.length > 0) {
      const capped = body.requests.slice(0, 25);
      const defaultOrientation = (body.orientation || "any") as WebImageOrientation;
      const defaultSource = (body.source || "all") as WebImageSourceFilter;
      const defaultMinWidth = Number(body.minWidth) || 550;

      const results: Array<{
        index: number;
        label: string;
        query?: string;
        items: unknown[];
        primary: unknown;
        error?: string;
      }> = new Array(capped.length);

      const BATCH_CONCURRENCY = 4;
      for (let start = 0; start < capped.length; start += BATCH_CONCURRENCY) {
        const slice = capped.slice(start, start + BATCH_CONCURRENCY);
        await Promise.all(
          slice.map(async (item: any, offset: number) => {
            const idx = start + offset;
            const label = String(item?.label || `Imagen ${idx + 1}`).trim();
            const query = item?.query || item?.q ? String(item.query || item.q).trim() : undefined;
            const url = item?.url || item?.imageUrl ? String(item.url || item.imageUrl).trim() : undefined;
            try {
              const fetched = await fetchAndCacheWebImages({
                mediaDir: MEDIA_DIR,
                baseUrl,
                url,
                query,
                source: (item?.source || defaultSource) as WebImageSourceFilter,
                orientation: (item?.orientation || defaultOrientation) as WebImageOrientation,
                minWidth: Number(item?.minWidth) || defaultMinWidth,
                count: Number(item?.count) || 1,
                title: item?.title ? String(item.title) : label,
                fileName: item?.fileName ? String(item.fileName) : undefined,
              });
              results[idx] = {
                index: idx,
                label,
                query,
                items: fetched.items,
                primary: fetched.primary,
              };
            } catch (err) {
              results[idx] = {
                index: idx,
                label,
                query,
                items: [],
                primary: null,
                error: err instanceof Error ? err.message : String(err),
              };
            }
          }),
        );
      }

      const totalDownloaded = results.reduce((acc, r) => acc + (r?.items?.length || 0), 0);
      let stills: unknown[] = [];
      if (body.returnVisualSheet !== false && totalDownloaded > 0) {
        const previewInputs: VisualAssetPreviewInput[] = [];
        for (const r of results) {
          if (!r || !Array.isArray(r.items)) continue;
          for (const it of r.items as any[]) {
            if (!it) continue;
            previewInputs.push({
              index: previewInputs.length + 1,
              label: r.label || it.title || it.fileName || `Imagen ${r.index + 1}`,
              mediaType: "image",
              localPath: it.localPath,
              previewUrl: it.thumbnailUrl || it.url,
            });
          }
        }
        stills = await buildAssetVisualContactSheet({
          items: previewInputs,
          stillsDir: STILLS_DIR,
          baseUrl,
          sheetPrefix: "web_batch",
          sheetTitle: `Imágenes Web descargadas (${previewInputs.length})`,
          orientation: defaultOrientation,
          maxItems: 32,
          returnBase64: body.returnBase64 !== false,
        });
      }
      res.json({
        ok: true,
        batch: true,
        scenesCount: results.length,
        totalDownloaded,
        results,
        ...(stills.length > 0
          ? {
              stills,
              visualSelectionHint:
                "Revisa visualmente CADA imagen descargada (#01..#N) en esta hoja ANTES de usarla en el TSX. Si alguna imagen no coincide con el personaje/marca/tema o tiene marca de agua, descártala y descarga otra.",
            }
          : {}),
      });
      return;
    }

    // Single URL download (blind query-only downloads are blocked so agents MUST visually compare #01..#12 first!)
    const singleUrl = body.url || body.imageUrl ? String(body.url || body.imageUrl).trim() : undefined;
    const singleQuery = body.query || body.q ? String(body.query || body.q).trim() : undefined;
    if (!singleUrl && singleQuery && body.allowBlindPick !== true) {
      res.status(400).json({
        error: `⛔ PROHIBIDO DESCARGAR A CIEGAS POR QUERY ("${singleQuery}") — BLIND_IMAGE_DOWNLOAD_FORBIDDEN.`,
        fix: "Llama PRIMERO a 'search_web_images' (devuelve 12 opciones #01..#12 en Hoja Visual), compara visualmente todas las opciones (hombros completos, sin micrófonos ni marcas de agua, expresión e iluminación de estudio; o haz una 2ª búsqueda con otra query en inglés si ninguna supera 8/10) y luego llama a 'download_web_image' pasando la 'url' exacta de la opción elegida.",
      });
      return;
    }
    const fetched = await fetchAndCacheWebImages({
      mediaDir: MEDIA_DIR,
      baseUrl,
      url: singleUrl,
      query: singleQuery,
      source: (body.source || "all") as WebImageSourceFilter,
      orientation: (body.orientation || "any") as WebImageOrientation,
      minWidth: body.minWidth !== undefined ? Number(body.minWidth) : undefined,
      count: body.count !== undefined ? Number(body.count) : undefined,
      title: body.title ? String(body.title) : undefined,
      fileName: body.fileName ? String(body.fileName) : undefined,
    });

    let stills: unknown[] = [];
    if (body.returnVisualSheet !== false && fetched.items.length > 0) {
      const previewInputs: VisualAssetPreviewInput[] = fetched.items.map((it: any, idx: number) => ({
        index: idx + 1,
        label: body.label || it.title || body.query || it.fileName || `Imagen ${idx + 1}`,
        mediaType: "image",
        localPath: it.localPath,
        previewUrl: it.thumbnailUrl || it.url,
      }));
      stills = await buildAssetVisualContactSheet({
        items: previewInputs,
        stillsDir: STILLS_DIR,
        baseUrl,
        sheetPrefix: "web_dl",
        sheetTitle: `Imagen Web "${String(body.query || body.q || body.title || "descarga")}"`,
        orientation: (body.orientation || "any") as WebImageOrientation,
        maxItems: 16,
        returnBase64: body.returnBase64 !== false,
      });
    }

    res.json({
      ok: true,
      count: fetched.items.length,
      url: fetched.primary?.url || null,
      primary: fetched.primary,
      items: fetched.items,
      ...(stills.length > 0
        ? {
            stills,
            visualSelectionHint:
              "Verifica visualmente la imagen descargada en la hoja adjunta antes de usarla en tu composición.",
          }
        : {}),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

function resolveLocalAudioPath(input: { fileName?: string; url?: string; localPath?: string }): string | null {
  if (input.localPath && fs.existsSync(input.localPath) && fs.statSync(input.localPath).isFile()) {
    return input.localPath;
  }
  // 1) Direct relative resolution from /media/<subdir>/<file> URLs (covers voiceovers/, music/, sfx/, youtube/, etc.)
  if (input.url) {
    try {
      const cleanUrl = String(input.url).split("?")[0];
      const mediaIdx = cleanUrl.indexOf("/media/");
      if (mediaIdx >= 0) {
        const rel = decodeURIComponent(cleanUrl.slice(mediaIdx + "/media/".length));
        if (rel && !rel.includes("..")) {
          const direct = path.join(MEDIA_DIR, rel);
          if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
        }
      }
    } catch {
      // ignore invalid URL
    }
  }
  const candidates: string[] = [];
  if (input.fileName) candidates.push(path.basename(input.fileName));
  if (input.url) {
    try {
      const u = new URL(input.url);
      const decoded = decodeURIComponent(path.basename(u.pathname));
      if (decoded) candidates.push(decoded);
    } catch {
      // ignore invalid URL
    }
  }
  const searchDirs = [
    MEDIA_DIR,
    getVoiceoversDir(MEDIA_DIR),
    getMusicDir(MEDIA_DIR),
    getSfxDir(MEDIA_DIR),
    getYoutubeDir(MEDIA_DIR),
  ];
  for (const name of candidates) {
    for (const dir of searchDirs) {
      const full = path.join(dir, name);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
    }
  }
  return null;
}

// Studio Audio Mastering & Sidechain Auto-Ducking Mix Endpoints
apiRouter.post("/audio/mix", async (req, res) => {
  try {
    const {
      voiceFile,
      voiceUrl,
      voiceLocalPath,
      musicFile,
      musicUrl,
      musicLocalPath,
      musicBaseVolume,
      duckRatio,
      fadeInSec,
      fadeOutSec,
      totalDurationSec,
      outputName,
    } = req.body || {};

    const resolvedVoice = resolveLocalAudioPath({
      fileName: voiceFile ? String(voiceFile) : undefined,
      url: voiceUrl ? String(voiceUrl) : undefined,
      localPath: voiceLocalPath ? String(voiceLocalPath) : undefined,
    });
    if (!resolvedVoice) {
      res.status(404).json({
        error: "No se encontró la pista de voz. Importa la voz con POST /media/import o pasa voiceUrl / voiceFile / voiceLocalPath.",
      });
      return;
    }

    const resolvedMusic = resolveLocalAudioPath({
      fileName: musicFile ? String(musicFile) : undefined,
      url: musicUrl ? String(musicUrl) : undefined,
      localPath: musicLocalPath ? String(musicLocalPath) : undefined,
    });
    if (!resolvedMusic) {
      res.status(404).json({
        error: "No se encontró la pista musical. Selecciónala con POST /music/select o pasa musicUrl / musicFile / musicLocalPath.",
      });
      return;
    }

    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const safeOutStem = String(outputName || `mix_${Date.now()}`)
      .replace(/\.mp3$/i, "")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 64);
    const outFileName = `${safeOutStem}.mp3`;
    const outPath = path.join(MEDIA_DIR, outFileName);

    const mixed = await renderStudioAudioMix({
      voicePath: resolvedVoice,
      musicPath: resolvedMusic,
      outputPath: outPath,
      musicBaseVolume: musicBaseVolume !== undefined ? Number(musicBaseVolume) : undefined,
      duckRatio: duckRatio !== undefined ? Number(duckRatio) : undefined,
      fadeInSec: fadeInSec !== undefined ? Number(fadeInSec) : undefined,
      fadeOutSec: fadeOutSec !== undefined ? Number(fadeOutSec) : undefined,
      totalDurationSec: totalDurationSec !== undefined ? Number(totalDurationSec) : undefined,
    });

    const st = fs.statSync(outPath);
    const baseUrl = getBaseUrl(req);
    const audioUrl = `${baseUrl}/media/${encodeURIComponent(outFileName)}`;
    const linkedTranscript = linkVoiceTranscriptToMix(resolvedVoice, outFileName, mixed.durationSec);

    res.json({
      ok: true,
      fileName: outFileName,
      url: audioUrl,
      audioUrl,
      localPath: outPath,
      sizeBytes: st.size,
      durationSec: mixed.durationSec,
      finalLufs: mixed.finalLufs,
      transcriptLinked: Boolean(linkedTranscript),
      note: "Mezcla maestra lista (voz -14 LUFS + música de fondo a volumen estable constante sin ducking + fade-in/out suave) con transcripción oficial vinculada automáticamente. Pasa 'audioUrl' a <Audio src={audioUrl} /> y <SmartCaptions audioUrl={audioUrl} /> para sincronización 100% desde un solo reloj.",
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/audio/normalize", async (req, res) => {
  try {
    const { fileName, url, localPath, profile } = req.body || {};
    const resolved = resolveLocalAudioPath({
      fileName: fileName ? String(fileName) : undefined,
      url: url ? String(url) : undefined,
      localPath: localPath ? String(localPath) : undefined,
    });
    if (!resolved) {
      res.status(404).json({ error: "Archivo de audio no encontrado en media/ ni media/music/." });
      return;
    }
    const audioProfile: "voice" | "music" = profile === "music" ? "music" : "voice";
    const norm = await normalizeAudioFileInPlace(resolved, audioProfile);
    const speechSegments = audioProfile === "voice" ? await detectSpeechSegments(resolved) : undefined;
    res.json({
      ok: true,
      fileName: path.basename(resolved),
      ...norm,
      ...(speechSegments ? { speechSegments } : {}),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Studio FFmpeg Audio-Only Editor: Smart-Snap PCM cuts, automatic long-silence compression, duplicate/error removal -> single CBR 48kHz -14 LUFS MP3!
apiRouter.post("/audio/edit", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const body = req.body || {};
    const authHeader = typeof body.authHeader === "string" ? body.authHeader : undefined;

    let sourcePath: string | undefined;
    let sourceFileName: string | undefined;
    let resolvedSegments: Array<{
      filePath: string;
      fileName: string;
      startSec: number;
      endSec: number;
      label?: string;
    }> | undefined;

    if (Array.isArray(body.segments) && body.segments.length > 0) {
      resolvedSegments = [];
      for (const s of body.segments) {
        if (!s) continue;
        const r = await resolveOrImportMediaFile({
          fileName: s.fileName ? String(s.fileName) : undefined,
          localPath: s.localPath ? String(s.localPath) : undefined,
          url: s.url || s.audioUrl ? String(s.url || s.audioUrl) : undefined,
          driveFileId: s.driveFileId ? String(s.driveFileId) : undefined,
          authHeader: typeof s.authHeader === "string" ? s.authHeader : authHeader,
        });
        resolvedSegments.push({
          filePath: r.filePath,
          fileName: r.fileName,
          startSec: Number(s.startSec ?? 0),
          endSec: Number(s.endSec ?? 0),
          label: s.label ? String(s.label) : undefined,
        });
      }
    } else if (body.fileName || body.url || body.audioUrl || body.localPath || body.driveFileId) {
      const r = await resolveOrImportMediaFile({
        fileName: body.fileName ? String(body.fileName) : undefined,
        localPath: body.localPath ? String(body.localPath) : undefined,
        url: body.url || body.audioUrl ? String(body.url || body.audioUrl) : undefined,
        driveFileId: body.driveFileId ? String(body.driveFileId) : undefined,
        authHeader,
      });
      sourcePath = r.filePath;
      sourceFileName = r.fileName;
    } else {
      res.status(400).json({
        error:
          "Debes proporcionar 'fileName'/'url' (para limpieza automática de silencios y removeRanges) o 'segments: [{ fileName, startSec, endSec }]'.",
      });
      return;
    }

    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const safeOutStem = String(body.outputName || `audio_clean_${Date.now()}`)
      .replace(/\.(mp3|wav|m4a)$/i, "")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 64);
    const outFileName = `${safeOutStem}.mp3`;
    const outPath = path.join(MEDIA_DIR, outFileName);

    const userRemoveRanges: Array<{ startSec: number; endSec: number; reason?: string }> = Array.isArray(
      body.removeRanges,
    )
      ? [...body.removeRanges]
      : [];

    // Optional one-shot autoRemoveErrors: runs/reads source Whisper transcript + editorialAudit
    // and automatically adds every detected blooper, duplicate take, and TTS prefix glitch to removeRanges!
    let autoRemovedErrors: Array<{ startSec: number; endSec: number; text: string; reason: string }> = [];
    if (body.autoRemoveErrors === true && sourcePath && sourceFileName) {
      try {
        const srcTr = await transcribeMediaFile({
          filePath: sourcePath,
          fileName: sourceFileName,
          mediaDir: MEDIA_DIR,
          workerScriptPath: WHISPER_WORKER_SCRIPT,
          model: body.model ? String(body.model) : undefined,
          language: body.language ? String(body.language) : "es",
          prompt: body.prompt ? String(body.prompt) : undefined,
        });
        const srcAudit = buildClipEditorialAudit(srcTr.segments || [], srcTr.words);
        autoRemovedErrors = srcAudit.errorRanges || [];
        for (const errRange of autoRemovedErrors) {
          userRemoveRanges.push({
            startSec: errRange.startSec,
            endSec: errRange.endSec,
            reason: errRange.reason,
          });
        }
      } catch (autoErr) {
        console.warn("[audio/edit] autoRemoveErrors warning:", autoErr instanceof Error ? autoErr.message : autoErr);
      }
    }

    const edited = await executeAudioEdit({
      sourcePath,
      sourceFileName,
      segments: resolvedSegments,
      removeRanges: userRemoveRanges.length > 0 ? userRemoveRanges : undefined,
      removeLongSilences: body.removeLongSilences !== false,
      maxSilenceSec: body.maxSilenceSec !== undefined ? Number(body.maxSilenceSec) : 1.8,
      keepSilenceSec: body.keepSilenceSec !== undefined ? Number(body.keepSilenceSec) : 0.65,
      trimEdges: body.trimEdges !== false,
      gapBetweenCutsSec: body.gapBetweenCutsSec !== undefined ? Number(body.gapBetweenCutsSec) : undefined,
      normalizeAudio: body.normalizeAudio !== false,
      smartSnap: body.smartSnap !== false,
      outputPath: outPath,
    });

    const st = fs.statSync(outPath);
    const audioUrl = `${baseUrl}/media/${encodeURIComponent(outFileName)}`;

    let transcriptPayload: Record<string, unknown> = {};
    if (body.autoTranscribe !== false) {
      try {
        const tr = await transcribeMediaFile({
          filePath: outPath,
          fileName: outFileName,
          mediaDir: MEDIA_DIR,
          workerScriptPath: WHISPER_WORKER_SCRIPT,
          model: body.model ? String(body.model) : undefined,
          language: body.language ? String(body.language) : "es",
          wordsPerCaption: body.wordsPerCaption !== undefined ? Number(body.wordsPerCaption) : 3,
          prompt: body.prompt ? String(body.prompt) : undefined,
        });
        const editorialCheck = auditRoughCutOutput(
          tr.segments || [],
          edited.segmentMap.map((m) => ({
            index: m.index,
            sourceFile: m.sourceFile,
            sourceStartSec: m.sourceStartSec,
            sourceEndSec: m.sourceEndSec,
            outputStartSec: m.outputStartSec,
            outputEndSec: m.outputEndSec,
            durationSec: m.durationSec,
            label: m.label,
          })),
          tr.words,
        );
        const longSilences = (tr.silences || []).filter((s) => s.durationSec >= 1.5);
        transcriptPayload = {
          model: tr.model,
          text: tr.text,
          segments: tr.segments,
          captions: tr.captions,
          longSilences,
          ...editorialCheck,
        };
      } catch (trErr) {
        transcriptPayload = {
          transcribeWarning: trErr instanceof Error ? trErr.message : String(trErr),
        };
      }
    }

    res.json({
      ok: true,
      fileName: outFileName,
      url: audioUrl,
      audioUrl,
      localPath: outPath,
      sizeBytes: st.size,
      sourceDurationSec: edited.sourceDurationSec,
      durationSec: edited.durationSec,
      durationInFrames: Math.round(edited.durationSec * 30),
      removedSec: edited.removedSec,
      finalLufs: edited.finalLufs,
      segmentMap: edited.segmentMap,
      speechSegments: edited.speechSegments,
      spliceAudit: edited.spliceAudit,
      ...(autoRemovedErrors.length > 0 ? { autoRemovedErrors } : {}),
      compositionUsageHint:
        "IMPORTANTE: Esta pista ya está cortada y masterizada. En tu TSX monta UN ÚNICO <Audio src={AUDIO} /> continuo SIN startFrom, SIN endAt y SIN envolverlo en múltiples <Sequence> (y elimina cualquier <Audio startFrom/endAt> antiguo si estás parcheando una composición existente).",
      ...transcriptPayload,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

async function resolveOrImportMediaFile(input: {
  fileName?: string;
  localPath?: string;
  url?: string;
  driveFileId?: string;
  authHeader?: string;
}): Promise<{ filePath: string; fileName: string; importedNow: boolean }> {
  // 1. Direct fileName match in MEDIA_DIR or OUTPUT_DIR
  if (input.fileName) {
    const safe = path.basename(input.fileName);
    const inMedia = path.join(MEDIA_DIR, safe);
    if (fs.existsSync(inMedia) && fs.statSync(inMedia).isFile()) {
      return { filePath: inMedia, fileName: safe, importedNow: false };
    }
    const inStock = path.join(getStockDir(MEDIA_DIR), safe);
    if (fs.existsSync(inStock) && fs.statSync(inStock).isFile()) {
      return { filePath: inStock, fileName: safe, importedNow: false };
    }
    const inWebImg = path.join(getWebImagesDir(MEDIA_DIR), safe);
    if (fs.existsSync(inWebImg) && fs.statSync(inWebImg).isFile()) {
      return { filePath: inWebImg, fileName: safe, importedNow: false };
    }
    const inOut = path.join(OUTPUT_DIR, safe);
    if (fs.existsSync(inOut) && fs.statSync(inOut).isFile()) {
      return { filePath: inOut, fileName: safe, importedNow: false };
    }
  }

  // 2. URL pointing directly to our own /media/ or /renders/:id/download
  if (input.url) {
    try {
      const u = new URL(input.url);
      const decoded = decodeURIComponent(path.basename(u.pathname));
      if (decoded) {
        const inMedia = path.join(MEDIA_DIR, decoded);
        if (fs.existsSync(inMedia) && fs.statSync(inMedia).isFile()) {
          return { filePath: inMedia, fileName: decoded, importedNow: false };
        }
        const inStock = path.join(getStockDir(MEDIA_DIR), decoded);
        if (fs.existsSync(inStock) && fs.statSync(inStock).isFile()) {
          return { filePath: inStock, fileName: decoded, importedNow: false };
        }
        const inWebImg = path.join(getWebImagesDir(MEDIA_DIR), decoded);
        if (fs.existsSync(inWebImg) && fs.statSync(inWebImg).isFile()) {
          return { filePath: inWebImg, fileName: decoded, importedNow: false };
        }
      }
      const renderMatch = u.pathname.match(/\/renders\/([^/]+)\/download/i);
      if (renderMatch) {
        const j = jobs.get(renderMatch[1]);
        if (j?.outputPath && fs.existsSync(j.outputPath)) {
          return { filePath: j.outputPath, fileName: path.basename(j.outputPath), importedNow: false };
        }
        const diskMatch = fs
          .readdirSync(OUTPUT_DIR)
          .find((f) => f.startsWith(`${renderMatch[1]}.`));
        if (diskMatch) {
          return { filePath: path.join(OUTPUT_DIR, diskMatch), fileName: diskMatch, importedNow: false };
        }
      }
    } catch {
      // continue to import
    }
  }

  // 3. Direct existing localPath on disk: DEDUPLICATE + ZERO-COPY SYMLINK (0ms even for 1.5 GB 4K MOVs!)
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  if (input.localPath && fs.existsSync(input.localPath) && fs.statSync(input.localPath).isFile()) {
    const srcPath = path.resolve(input.localPath);
    const srcStat = fs.statSync(srcPath);
    const rawName = path.basename(input.fileName || srcPath);
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+/, "") || `clip_${Date.now()}.mp4`;

    // Reuse directly if already inside MEDIA_DIR
    if (path.resolve(path.dirname(srcPath)) === path.resolve(MEDIA_DIR)) {
      return { filePath: srcPath, fileName: path.basename(srcPath), importedNow: false };
    }

    // Check if an identical file (same sanitized suffix + exact same byte size) already exists in MEDIA_DIR!
    // Reusing it avoids re-copying GBs AND hits the existing Whisper transcript cache immediately!
    try {
      const existingNames = fs.readdirSync(MEDIA_DIR);
      const match = existingNames.find((name) => {
        if (name !== safeName && !name.endsWith(`_${safeName}`)) return false;
        try {
          const st = fs.statSync(path.join(MEDIA_DIR, name));
          return st.isFile() && st.size === srcStat.size;
        } catch {
          return false;
        }
      });
      if (match) {
        return { filePath: path.join(MEDIA_DIR, match), fileName: match, importedNow: false };
      }
    } catch {
      // fall through
    }

    const ext = path.extname(safeName) || ".mp4";
    const stem = path.basename(safeName, ext).slice(0, 72) || "clip";
    const destName = `${srcStat.size}_${stem}${ext}`;
    const destPath = path.join(MEDIA_DIR, destName);
    if (fs.existsSync(destPath)) {
      return { filePath: destPath, fileName: destName, importedNow: false };
    }

    // For video files, create an instant zero-copy symlink; for audio files (which may be LUFS-normalized in-place), copy cleanly
    if (!isAudioFileName(destName)) {
      try {
        fs.symlinkSync(srcPath, destPath);
        return { filePath: destPath, fileName: destName, importedNow: true };
      } catch {
        // Fallback to copy if filesystem disallows symlinks
      }
    }
    fs.copyFileSync(srcPath, destPath);
    return { filePath: destPath, fileName: destName, importedNow: true };
  }

  // 4. Remote HTTP URL or Google Drive file ID
  if (input.url || input.driveFileId) {
    const rawName = String(
      input.fileName ||
        (input.url ? path.basename(new URL(input.url).pathname) : "") ||
        `clip_${Date.now()}.mp4`,
    ).trim();
    const safeName =
      path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+/, "") ||
      `clip_${Date.now()}.mp4`;
    const ext = path.extname(safeName) || ".mp4";
    const stem = path.basename(safeName, ext).slice(0, 72) || "clip";
    const destName = `${Date.now()}_${stem}${ext}`;
    const destPath = path.join(MEDIA_DIR, destName);

    const fetchUrl = input.driveFileId
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.driveFileId)}?alt=media&supportsAllDrives=true`
      : String(input.url);
    const fetchHeaders: Record<string, string> = {};
    if (input.authHeader && input.authHeader.trim()) {
      fetchHeaders["Authorization"] = input.authHeader.trim();
    }
    const resp = await fetch(fetchUrl, {
      headers: fetchHeaders,
      redirect: "follow",
      signal: AbortSignal.timeout(180_000),
    });
    if (!resp.ok || !resp.body) {
      throw new Error(`No se pudo descargar "${rawName}" (${resp.status}).`);
    }
    await pipeline(Readable.fromWeb(resp.body as any), fs.createWriteStream(destPath));
    return { filePath: destPath, fileName: destName, importedNow: true };
  }

  throw new Error(
    `No se encontró el archivo multimedia "${input.fileName || input.url || input.localPath || "(vacío)"}".`,
  );
}

// 1. Visual Contact Sheets for raw clips / B-roll (multimodal vision ready!)
apiRouter.post("/media/inspect-frames", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const body = req.body || {};
    const authHeader = typeof body.authHeader === "string" ? body.authHeader : undefined;
    const rawItems: Array<Record<string, any>> = Array.isArray(body.files)
      ? body.files.slice(0, 4)
      : Array.isArray(body.clips)
        ? body.clips.slice(0, 4)
        : [body];

    const stills: ContactSheetResult[] = [];
    for (const item of rawItems) {
      const resolved = await resolveOrImportMediaFile({
        fileName: item.fileName ? String(item.fileName) : undefined,
        localPath: item.localPath ? String(item.localPath) : undefined,
        url: item.url ? String(item.url) : item.videoUrl ? String(item.videoUrl) : undefined,
        driveFileId: item.driveFileId ? String(item.driveFileId) : undefined,
        authHeader: typeof item.authHeader === "string" ? item.authHeader : authHeader,
      });

      const sheet = await generateVideoContactSheet({
        filePath: resolved.filePath,
        fileName: resolved.fileName,
        stillsDir: STILLS_DIR,
        baseUrl,
        cols: item.cols !== undefined ? Number(item.cols) : body.cols !== undefined ? Number(body.cols) : 3,
        rows: item.rows !== undefined ? Number(item.rows) : body.rows !== undefined ? Number(body.rows) : 3,
        timestampsSec: Array.isArray(item.timestampsSec)
          ? item.timestampsSec.map(Number)
          : Array.isArray(body.timestampsSec)
            ? body.timestampsSec.map(Number)
            : undefined,
        returnBase64: body.returnBase64 !== false,
      });
      stills.push(sheet);
    }

    res.json({
      ok: true,
      count: stills.length,
      stills,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 2. Batch Editorial Clip Analyzer (Import + Whisper + Audio Quality + Contact Sheets in 1 call!)
apiRouter.post("/media/analyze-batch", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const body = req.body || {};
    const rawClips = Array.isArray(body.clips)
      ? body.clips
      : Array.isArray(body.files)
        ? body.files
        : [];
    if (rawClips.length === 0) {
      res.status(400).json({
        error: "Debes enviar 'clips: [{ fileName | localPath | url | driveFileId }]' con al menos 1 clip.",
      });
      return;
    }

    const authHeader = typeof body.authHeader === "string" ? body.authHeader : undefined;
    const model = body.model ? String(body.model) : undefined;
    const language = body.language ? String(body.language) : "es";
    const prompt = body.prompt ? String(body.prompt) : undefined;
    // Compact 12-word editorial chunks keep even 8-12 long clips well under 20 KB JSON (zero truncation!)
    const wordsPerCaption = body.wordsPerCaption !== undefined ? Number(body.wordsPerCaption) : 12;
    const includeContactSheets = body.includeContactSheets !== false;
    const maxContactSheets = Math.max(0, Math.min(8, Number(body.maxContactSheets ?? 4)));
    const includeWords = Boolean(body.includeWords);

    const analyzedClips: Array<Record<string, unknown>> = [];
    const stills: ContactSheetResult[] = [];

    for (let i = 0; i < Math.min(12, rawClips.length); i++) {
      const raw = rawClips[i] || {};
      try {
        const resolved = await resolveOrImportMediaFile({
          fileName: raw.fileName ? String(raw.fileName) : undefined,
          localPath: raw.localPath ? String(raw.localPath) : undefined,
          url: raw.url ? String(raw.url) : raw.videoUrl ? String(raw.videoUrl) : undefined,
          driveFileId: raw.driveFileId ? String(raw.driveFileId) : undefined,
          authHeader: typeof raw.authHeader === "string" ? raw.authHeader : authHeader,
        });

        const probe = await probeFullMediaStreams(resolved.filePath);
        const mediaUrl = `${baseUrl}/media/${encodeURIComponent(resolved.fileName)}`;

        let transcriptText = "";
        let captions: Array<{ text: string; startSec: number; endSec: number }> = [];
        let rawSegments: TranscriptSegment[] = [];
        let silences: Array<{ startSec: number; endSec: number; durationSec: number }> = [];
        let longSilences: Array<{ startSec: number; endSec: number; durationSec: number }> = [];
        let wordCount = 0;
        let words: unknown[] | undefined;
        let editorialAudit: ClipEditorialAudit | undefined;

        if (probe.hasAudio) {
          const tr = await transcribeMediaFile({
            filePath: resolved.filePath,
            fileName: resolved.fileName,
            mediaDir: MEDIA_DIR,
            workerScriptPath: WHISPER_WORKER_SCRIPT,
            model,
            language,
            wordsPerCaption,
            prompt,
          });
          transcriptText = tr.text || "";
          rawSegments = tr.segments || [];
          captions = (tr.captions || []).map((c) => ({
            text: c.text,
            startSec: c.startSec,
            endSec: c.endSec,
          }));
          const allSilences = tr.silences || [];
          // NEVER hide long silences (>= 1.5s) even on 30-60 minute YouTube tracks!
          longSilences = allSilences.filter((s) => s.durationSec >= 1.5);
          silences = [...allSilences].sort((a, b) => b.durationSec - a.durationSec).slice(0, 25).sort((a, b) => a.startSec - b.startSec);
          wordCount = (tr.words || []).length;
          if (includeWords) words = tr.words;
          editorialAudit = buildClipEditorialAudit(rawSegments, tr.words);
        }

        const audioQuality = await analyzeClipAudioQuality(resolved.filePath, {
          wordCount,
          durationSec: probe.durationSec,
          silences,
        });

        let contactSheetUrl: string | undefined;
        if (includeContactSheets && probe.hasVideo && stills.length < maxContactSheets) {
          const sheet = await generateVideoContactSheet({
            filePath: resolved.filePath,
            fileName: resolved.fileName,
            stillsDir: STILLS_DIR,
            baseUrl,
            cols: 3,
            rows: 2,
            returnBase64: true,
          });
          contactSheetUrl = sheet.downloadUrl;
          stills.push(sheet);
        }

        const clipType =
          !probe.hasVideo
            ? "audio_only"
            : !probe.hasAudio || wordCount < 3
              ? "broll_or_silent"
              : "talking_head";

        analyzedClips.push({
          index: i,
          label: raw.label || `Clip ${i + 1}`,
          fileName: resolved.fileName,
          url: mediaUrl,
          clipType,
          durationSec: probe.durationSec,
          width: probe.displayWidth ?? probe.width,
          height: probe.displayHeight ?? probe.height,
          rotation: probe.rotation || 0,
          fps: probe.fps,
          hasVideo: probe.hasVideo,
          hasAudio: probe.hasAudio,
          audioQuality,
          text: transcriptText,
          wordCount,
          timelinePhrases: captions.map((c) => `[${c.startSec}s-${c.endSec}s] ${c.text}`),
          silences,
          longSilences,
          ...(editorialAudit
            ? {
                hasErrors: editorialAudit.hasErrors,
                cleanRanges: editorialAudit.cleanRanges,
                errorRanges: editorialAudit.errorRanges,
                takes: editorialAudit.takes,
              }
            : {}),
          ...(words ? { words } : {}),
          ...(contactSheetUrl ? { contactSheetUrl } : {}),
        });
      } catch (clipErr) {
        analyzedClips.push({
          index: i,
          label: raw.label || `Clip ${i + 1}`,
          error: clipErr instanceof Error ? clipErr.message : String(clipErr),
        });
      }
    }

    res.json({
      ok: true,
      count: analyzedClips.length,
      contactSheetsIncluded: stills.length,
      clips: analyzedClips,
      stills,
      editorialHint:
        "USA 'cleanRanges' y 'takes' (verdict: CLEAN vs ERROR_BLOOPER / INCOMPLETE_TAKE / DUPLICATE_TAKE) de cada clip para descartar 100% de los errores de grabación y tomas repetidas ANTES de llamar a POST /media/rough-cut. NUNCA incluyas ningún rango listado en 'errorRanges'.",
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 3. FFmpeg Multi-Clip Rough-Cut Assembler (normalize res/fps + -14 LUFS + 35ms crossfade + B-roll overlays + aligned transcription)
apiRouter.post("/media/rough-cut", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const body = req.body || {};
    const authHeader = typeof body.authHeader === "string" ? body.authHeader : undefined;
    const rawSegments = Array.isArray(body.segments) ? body.segments : [];
    if (rawSegments.length === 0) {
      res.status(400).json({
        error: "Debes enviar 'segments: [{ fileName | url | localPath, startSec, endSec }]' con al menos 1 corte.",
      });
      return;
    }

    const resolvedSegments = [];
    for (let i = 0; i < rawSegments.length; i++) {
      const s = rawSegments[i] || {};
      const r = await resolveOrImportMediaFile({
        fileName: s.fileName ? String(s.fileName) : undefined,
        localPath: s.localPath ? String(s.localPath) : undefined,
        url: s.url ? String(s.url) : s.videoUrl ? String(s.videoUrl) : undefined,
        driveFileId: s.driveFileId ? String(s.driveFileId) : undefined,
        authHeader: typeof s.authHeader === "string" ? s.authHeader : authHeader,
      });
      resolvedSegments.push({
        filePath: r.filePath,
        fileName: r.fileName,
        startSec: Number(s.startSec ?? 0),
        endSec: Number(s.endSec ?? 0),
        mute: Boolean(s.mute),
        volume: s.volume !== undefined ? Number(s.volume) : undefined,
        label: s.label ? String(s.label) : undefined,
      });
    }

    const rawBroll = Array.isArray(body.brollOverlays) ? body.brollOverlays : [];
    const resolvedBroll = [];
    for (const b of rawBroll) {
      if (!b) continue;
      const r = await resolveOrImportMediaFile({
        fileName: b.fileName ? String(b.fileName) : undefined,
        localPath: b.localPath ? String(b.localPath) : undefined,
        url: b.url ? String(b.url) : b.videoUrl ? String(b.videoUrl) : undefined,
        driveFileId: b.driveFileId ? String(b.driveFileId) : undefined,
        authHeader: typeof b.authHeader === "string" ? b.authHeader : authHeader,
      });
      resolvedBroll.push({
        filePath: r.filePath,
        fileName: r.fileName,
        startSec: Number(b.startSec ?? 0),
        endSec: b.endSec !== undefined ? Number(b.endSec) : undefined,
        atSec: Number(b.atSec ?? 0),
        durationSec: b.durationSec !== undefined ? Number(b.durationSec) : undefined,
      });
    }

    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const safeOutStem = String(body.outputName || `roughcut_${Date.now()}`)
      .replace(/\.mp4$/i, "")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 64);
    const outFileName = `${safeOutStem}.mp4`;
    const outPath = path.join(MEDIA_DIR, outFileName);

    const cutResult = await executeRoughCut({
      segments: resolvedSegments,
      brollOverlays: resolvedBroll,
      outputPath: outPath,
      width: body.width !== undefined ? Number(body.width) : 1080,
      height: body.height !== undefined ? Number(body.height) : 1920,
      fps: body.fps !== undefined ? Number(body.fps) : 30,
      audioCrossfadeMs: body.audioCrossfadeMs !== undefined ? Number(body.audioCrossfadeMs) : 20,
      normalizeAudio: body.normalizeAudio !== false,
      smartSnap: body.smartSnap !== false,
    });

    const st = fs.statSync(outPath);
    const videoUrl = `${baseUrl}/media/${encodeURIComponent(outFileName)}`;

    // Optionally re-transcribe the assembled cut with Whisper so captions are 100% synced to the new timeline
    let transcriptPayload: Record<string, unknown> = {};
    if (body.autoTranscribe !== false) {
      try {
        const tr = await transcribeMediaFile({
          filePath: outPath,
          fileName: outFileName,
          mediaDir: MEDIA_DIR,
          workerScriptPath: WHISPER_WORKER_SCRIPT,
          model: body.model ? String(body.model) : undefined,
          language: body.language ? String(body.language) : "es",
          wordsPerCaption: body.wordsPerCaption !== undefined ? Number(body.wordsPerCaption) : 3,
          prompt: body.prompt ? String(body.prompt) : undefined,
        });
        const editorialCheck = auditRoughCutOutput(tr.segments || [], cutResult.segmentMap, tr.words);
        transcriptPayload = {
          text: tr.text,
          segments: tr.segments,
          captions: tr.captions,
          words: tr.words,
          ...editorialCheck,
        };
      } catch (trErr) {
        transcriptPayload = {
          transcribeWarning: trErr instanceof Error ? trErr.message : String(trErr),
        };
      }
    }

    res.json({
      ok: true,
      fileName: outFileName,
      url: videoUrl,
      videoUrl,
      localPath: outPath,
      sizeBytes: st.size,
      durationSec: cutResult.durationSec,
      durationInFrames: Math.round(cutResult.durationSec * cutResult.fps),
      width: cutResult.width,
      height: cutResult.height,
      fps: cutResult.fps,
      finalLufs: cutResult.finalLufs,
      segmentMap: cutResult.segmentMap,
      speechSegments: cutResult.speechSegments,
      spliceAudit: cutResult.spliceAudit,
      ...transcriptPayload,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 4. Instant 1-second FFmpeg Audio Swap (-c:v copy, zero video re-encoding!)
// Updates an existing rendered job in-place by default (no duplicate/extra videos in out/api/ or GET /renders)
// and blocks accidental raw media/rough_cut targeting unless allowRawMedia: true is explicitly passed.
async function handleReplaceAudioRequest(req: Request, res: Response) {
  try {
    const baseUrl = getBaseUrl(req);
    const body = req.body || {};
    const allowRawMedia = Boolean(body.allowRawMedia);
    const keepOriginal = Boolean(body.keepOriginal);
    const renderId = String(req.params.id || body.renderId || body.jobId || "").trim();

    let resolvedVideoPath: string | null = null;
    let targetRenderId: string | null = null;
    let existingJob: RenderJob | undefined;

    if (renderId) {
      const j = jobs.get(renderId);
      if (j?.outputPath && fs.existsSync(j.outputPath)) {
        resolvedVideoPath = j.outputPath;
        targetRenderId = renderId;
        existingJob = j;
      } else if (fs.existsSync(OUTPUT_DIR)) {
        const match = fs.readdirSync(OUTPUT_DIR).find((f) => f.startsWith(`${renderId}.`));
        if (match) {
          resolvedVideoPath = path.join(OUTPUT_DIR, match);
          targetRenderId = renderId;
        }
      }
    }

    if (!resolvedVideoPath && (body.videoFile || body.videoUrl || body.videoLocalPath)) {
      const videoUrlStr = body.videoUrl ? String(body.videoUrl) : "";
      const renderUrlMatch = videoUrlStr.match(/\/renders\/([^/]+)\/download/i);
      if (renderUrlMatch) {
        const extractedId = renderUrlMatch[1];
        const j = jobs.get(extractedId);
        if (j?.outputPath && fs.existsSync(j.outputPath)) {
          resolvedVideoPath = j.outputPath;
          targetRenderId = extractedId;
          existingJob = j;
        } else if (fs.existsSync(OUTPUT_DIR)) {
          const match = fs.readdirSync(OUTPUT_DIR).find((f) => f.startsWith(`${extractedId}.`));
          if (match) {
            resolvedVideoPath = path.join(OUTPUT_DIR, match);
            targetRenderId = extractedId;
          }
        }
      }

      if (!resolvedVideoPath) {
        const r = await resolveOrImportMediaFile({
          fileName: body.videoFile ? String(body.videoFile) : undefined,
          url: body.videoUrl ? String(body.videoUrl) : undefined,
          localPath: body.videoLocalPath ? String(body.videoLocalPath) : undefined,
        });
        const isInsideMediaDir =
          path.resolve(path.dirname(r.filePath)) === path.resolve(MEDIA_DIR);
        if (isInsideMediaDir && !allowRawMedia) {
          res.status(400).json({
            error: `Bloqueado para evitar videos duplicados sin subtítulos: "${r.fileName}" está en media/ (clip crudo o rough_cut). Pasa el 'renderId' de un video YA renderizado con subtítulos/gráficos en Remotion (de GET /renders), o si realmente quieres mezclar un clip crudo pasa allowRawMedia: true.`,
          });
          return;
        }
        resolvedVideoPath = r.filePath;
      }
    }

    if (!resolvedVideoPath) {
      res.status(404).json({
        error: "No se encontró el video renderizado destino. Pasa 'renderId'/'jobId' de un render completado en Remotion.",
      });
      return;
    }

    const resolvedAudioPath = resolveLocalAudioPath({
      fileName: body.audioFile ? String(body.audioFile) : undefined,
      url: body.audioUrl ? String(body.audioUrl) : undefined,
      localPath: body.audioLocalPath ? String(body.audioLocalPath) : undefined,
    });
    if (!resolvedAudioPath) {
      res.status(404).json({
        error: "No se encontró la pista de audio nueva. Pasa 'audioUrl', 'audioFile' o 'audioLocalPath' (ej. salida de mix_audio).",
      });
      return;
    }

    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const nowIso = new Date().toISOString();

    // Update existing rendered job IN-PLACE (atomic rename) so we NEVER leave orphaned 85 MB extra videos in out/api/ or GET /renders!
    if (targetRenderId && !keepOriginal) {
      const tmpOutPath = path.join(OUTPUT_DIR, `.swap_${targetRenderId}_${Date.now()}.mp4`);
      try {
        const swapped = await replaceVideoAudioTrack({
          videoPath: resolvedVideoPath,
          audioPath: resolvedAudioPath,
          outputPath: tmpOutPath,
          audioVolume: body.audioVolume !== undefined ? Number(body.audioVolume) : 1,
        });
        fs.renameSync(tmpOutPath, resolvedVideoPath);

        if (existingJob) {
          existingJob.fileSizeBytes = swapped.sizeBytes;
          existingJob.finishedAt = nowIso;
          existingJob.status = "completed";
          existingJob.progress = 1;
        } else {
          jobs.set(targetRenderId, {
            id: targetRenderId,
            compositionId: "UpdatedRenderAudio",
            codec: "h264",
            imageFormat: "jpeg",
            inputProps: {},
            status: "completed",
            progress: 1,
            createdAt: nowIso,
            startedAt: nowIso,
            finishedAt: nowIso,
            outputPath: resolvedVideoPath,
            fileSizeBytes: swapped.sizeBytes,
          });
        }

        const downloadUrl = `${baseUrl}/renders/${targetRenderId}/download`;
        res.json({
          ok: true,
          id: targetRenderId,
          jobId: targetRenderId,
          status: "completed",
          updatedInPlace: true,
          downloadUrl,
          videoUrl: downloadUrl,
          outputPath: resolvedVideoPath,
          durationSec: swapped.durationSec,
          sizeBytes: swapped.sizeBytes,
          finalLufs: swapped.finalLufs,
          note: "Audio reemplazado al instante sobre el mismo render existente (-c:v copy, sin crear videos duplicados).",
        });
        return;
      } catch (swapErr) {
        try {
          if (fs.existsSync(tmpOutPath)) fs.unlinkSync(tmpOutPath);
        } catch {}
        throw swapErr;
      }
    }

    // Fallback when keepOriginal: true or allowRawMedia: true
    const newJobId = crypto.randomUUID();
    const outFileName = `${newJobId}.mp4`;
    const outPath = path.join(OUTPUT_DIR, outFileName);

    const swapped = await replaceVideoAudioTrack({
      videoPath: resolvedVideoPath,
      audioPath: resolvedAudioPath,
      outputPath: outPath,
      audioVolume: body.audioVolume !== undefined ? Number(body.audioVolume) : 1,
    });

    const syntheticJob: RenderJob = {
      id: newJobId,
      compositionId: "AudioReplacedVideo",
      codec: "h264",
      imageFormat: "jpeg",
      inputProps: {},
      status: "completed",
      progress: 1,
      createdAt: nowIso,
      startedAt: nowIso,
      finishedAt: nowIso,
      outputPath: outPath,
      fileSizeBytes: swapped.sizeBytes,
    };
    jobs.set(newJobId, syntheticJob);

    const downloadUrl = `${baseUrl}/renders/${newJobId}/download`;
    res.json({
      ok: true,
      id: newJobId,
      jobId: newJobId,
      status: "completed",
      downloadUrl,
      videoUrl: downloadUrl,
      outputPath: outPath,
      durationSec: swapped.durationSec,
      sizeBytes: swapped.sizeBytes,
      finalLufs: swapped.finalLufs,
      note: "Audio reemplazado al instante con FFmpeg (-c:v copy) sin re-renderizar el video.",
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
}

apiRouter.post("/renders/:id/replace-audio", handleReplaceAudioRequest);
apiRouter.post("/video/replace-audio", handleReplaceAudioRequest);

// ============================================================================
// YOUTUBE DOWNLOADER (Video MP4, Audio MP3/WAV/M4A & Subtitles SRT/TXT/JSON)
// ============================================================================
apiRouter.post("/youtube/info", async (req, res) => {
  try {
    const body = req.body || {};
    const url = String(body.url || body.youtubeUrl || body.videoUrl || body.videoId || "").trim();
    if (!url) {
      res.status(400).json({ error: "Debes proporcionar 'url' o 'videoId' de YouTube." });
      return;
    }
    const info = await getYoutubeVideoInfo({ url, projectRoot: PROJECT_ROOT });
    res.json(info);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/youtube/download", async (req, res) => {
  try {
    const body = req.body || {};
    const url = String(body.url || body.youtubeUrl || body.videoUrl || body.videoId || "").trim();
    if (!url) {
      res.status(400).json({ error: "Debes proporcionar 'url' o 'videoId' de YouTube." });
      return;
    }
    const rawMode = String(body.mode || body.type || "video").trim().toLowerCase();
    const mode: YoutubeDownloadMode =
      rawMode === "audio" || rawMode === "mp3" || rawMode === "wav"
        ? "audio"
        : rawMode === "subtitles" || rawMode === "subs" || rawMode === "transcript" || rawMode === "captions"
          ? "subtitles"
          : rawMode === "all" || rawMode === "both"
            ? "all"
            : "video";

    const rawQuality = String(body.quality || body.resolution || "1080p").trim().toLowerCase();
    const quality: YoutubeQuality =
      rawQuality === "360p" || rawQuality === "360"
        ? "360p"
        : rawQuality === "480p" || rawQuality === "480"
          ? "480p"
          : rawQuality === "720p" || rawQuality === "720"
            ? "720p"
            : rawQuality === "best" || rawQuality === "max" || rawQuality === "4k"
              ? "best"
              : "1080p";

    const rawAudioFmt = String(body.audioFormat || (rawMode === "wav" ? "wav" : "mp3")).trim().toLowerCase();
    const audioFormat: YoutubeAudioFormat =
      rawAudioFmt === "wav" ? "wav" : rawAudioFmt === "m4a" ? "m4a" : "mp3";

    const startSec = body.startSec !== undefined && body.startSec !== "" ? Number(body.startSec) : undefined;
    const endSec = body.endSec !== undefined && body.endSec !== "" ? Number(body.endSec) : undefined;

    const result = await downloadYoutubeResource({
      url,
      mode,
      quality,
      audioFormat,
      startSec: Number.isFinite(startSec as number) ? startSec : undefined,
      endSec: Number.isFinite(endSec as number) ? endSec : undefined,
      includeSubtitles: Boolean(body.includeSubtitles || body.withSubtitles),
      subtitleLang: typeof body.subtitleLang === "string"
        ? body.subtitleLang
        : typeof body.language === "string"
          ? body.language
          : "es,en",
      mediaDir: MEDIA_DIR,
      projectRoot: PROJECT_ROOT,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/youtube/subtitles", async (req, res) => {
  try {
    const body = req.body || {};
    const url = String(body.url || body.youtubeUrl || body.videoUrl || body.videoId || "").trim();
    if (!url) {
      res.status(400).json({ error: "Debes proporcionar 'url' o 'videoId' de YouTube." });
      return;
    }
    const result = await downloadYoutubeResource({
      url,
      mode: "subtitles",
      subtitleLang: typeof body.subtitleLang === "string"
        ? body.subtitleLang
        : typeof body.language === "string"
          ? body.language
          : "es,en",
      mediaDir: MEDIA_DIR,
      projectRoot: PROJECT_ROOT,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/youtube/list", (req, res) => {
  try {
    res.json(listDownloadedYoutubeFiles(MEDIA_DIR, getBaseUrl(req)));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ============================================================================
// AI VOICEOVERS (Fish Audio & ElevenLabs TTS + Voice Discovery + Key Config)
// ============================================================================
apiRouter.get("/voice/providers", (_req, res) => {
  res.json(getVoiceProvidersStatus());
});

apiRouter.post("/voice/config", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const envUpdates: Record<string, string | null> = {};

    const applyField = (bodyKey: string, envKey: string) => {
      if (body[bodyKey] === undefined) return;
      const val = String(body[bodyKey] ?? "").trim();
      if (!val) {
        envUpdates[envKey] = null;
        delete process.env[envKey];
      } else {
        envUpdates[envKey] = val;
        process.env[envKey] = val;
      }
    };

    applyField("fishAudioApiKey", "FISH_AUDIO_API_KEY");
    applyField("fishAudioDefaultVoiceId", "FISH_AUDIO_DEFAULT_VOICE_ID");
    applyField("fishAudioDefaultModel", "FISH_AUDIO_DEFAULT_MODEL");
    applyField("elevenLabsApiKey", "ELEVENLABS_API_KEY");
    applyField("elevenLabsDefaultVoiceId", "ELEVENLABS_DEFAULT_VOICE_ID");
    applyField("elevenLabsDefaultModel", "ELEVENLABS_DEFAULT_MODEL");

    if (Object.keys(envUpdates).length > 0) {
      upsertEnvKeys(envUpdates);
    }

    res.json({
      ...getVoiceProvidersStatus(),
      note: "Configuración de Fish Audio y ElevenLabs guardada en .env y aplicada al instante.",
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/voice/test", async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const provider = normalizeVoiceProvider(body.provider);
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : undefined;
    const result = await testVoiceProvider({ provider, apiKey });
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

async function handleListVoices(req: Request, res: Response) {
  try {
    const src: Record<string, any> = {
      ...(req.query || {}),
      ...(req.body && typeof req.body === "object" ? req.body : {}),
    };
    const rawProv = String(src.provider || "all").trim().toLowerCase();
    const provider =
      rawProv === "all" || rawProv === ""
        ? "all"
        : normalizeVoiceProvider(rawProv);

    const result = await listProviderVoices({
      provider,
      search: typeof (src as any).search === "string"
        ? (src as any).search
        : typeof (src as any).q === "string"
          ? (src as any).q
          : typeof (src as any).title === "string"
            ? (src as any).title
            : undefined,
      language: typeof (src as any).language === "string" ? (src as any).language : undefined,
      onlyMine: (src as any).onlyMine === true || (src as any).onlyMine === "true" || (src as any).self === true || (src as any).self === "true",
      limit: (src as any).limit ? Number((src as any).limit) : 20,
      fishAudioApiKey: typeof (src as any).fishAudioApiKey === "string"
        ? (src as any).fishAudioApiKey
        : provider === "fish_audio" && typeof (src as any).apiKey === "string"
          ? (src as any).apiKey
          : undefined,
      elevenLabsApiKey: typeof (src as any).elevenLabsApiKey === "string"
        ? (src as any).elevenLabsApiKey
        : provider === "elevenlabs" && typeof (src as any).apiKey === "string"
          ? (src as any).apiKey
          : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

apiRouter.get("/voice/voices", handleListVoices);
apiRouter.post("/voice/voices", handleListVoices);

async function handleGenerateVoiceover(req: Request, res: Response) {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const text = String(body.text || body.script || body.narration || "").trim();
    if (!text) {
      res.status(400).json({ error: "Debes proporcionar 'text' (o 'script') con el texto a narrar." });
      return;
    }

    const result = await generateVoiceover({
      provider: typeof body.provider === "string" ? body.provider : undefined,
      text,
      voiceId: typeof body.voiceId === "string"
        ? body.voiceId
        : typeof body.reference_id === "string"
          ? body.reference_id
          : typeof body.referenceId === "string"
            ? body.referenceId
            : typeof body.voice_id === "string"
              ? body.voice_id
              : undefined,
      model: typeof body.model === "string"
        ? body.model
        : typeof body.model_id === "string"
          ? body.model_id
          : typeof body.modelId === "string"
            ? body.modelId
            : undefined,
      format: body.format === "wav" ? "wav" : body.format === "mp3" ? "mp3" : undefined,
      latency:
        body.latency === "normal" || body.latency === "balanced" || body.latency === "low"
          ? body.latency
          : undefined,
      normalizeText: typeof body.normalize === "boolean" ? body.normalize : undefined,
      languageCode: typeof body.languageCode === "string"
        ? body.languageCode
        : typeof body.language_code === "string"
          ? body.language_code
          : typeof body.language === "string"
            ? body.language
            : undefined,
      speed: body.speed !== undefined ? Number(body.speed) : undefined,
      volume: body.volume !== undefined ? Number(body.volume) : undefined,
      temperature: body.temperature !== undefined ? Number(body.temperature) : undefined,
      topP: body.topP !== undefined ? Number(body.topP) : body.top_p !== undefined ? Number(body.top_p) : undefined,
      stability: body.stability !== undefined ? Number(body.stability) : undefined,
      similarityBoost:
        body.similarityBoost !== undefined
          ? Number(body.similarityBoost)
          : body.similarity_boost !== undefined
            ? Number(body.similarity_boost)
            : undefined,
      style: body.style !== undefined ? Number(body.style) : undefined,
      useSpeakerBoost: body.useSpeakerBoost !== false && body.use_speaker_boost !== false,
      normalizeLufs: body.normalizeLufs !== false,
      fileName: typeof body.fileName === "string" ? body.fileName : undefined,
      apiKey: typeof body.apiKey === "string" ? body.apiKey : undefined,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
    });

    // Optional instant auto-transcription in the SAME request (avoids separate /transcribe LLM round-trips!)
    const wantsTimestamps = body.withTimestamps === true || body.autoTranscribe === true;
    if (wantsTimestamps && result?.localPath && fs.existsSync(result.localPath)) {
      try {
        const tr = await transcribeMediaFile({
          filePath: result.localPath,
          fileName: result.fileName || path.basename(result.localPath),
          mediaDir: MEDIA_DIR,
          workerScriptPath: WHISPER_WORKER_SCRIPT,
          language: String(body.language || body.languageCode || "es"),
          wordsPerCaption: body.wordsPerCaption !== undefined ? Number(body.wordsPerCaption) : 3,
        });
        res.json({
          ...result,
          transcription: {
            ok: true,
            cached: Boolean(tr.cached),
            durationSec: tr.durationSec,
            text: tr.text,
            segments: tr.segments,
            captions: tr.captions,
          },
        });
        return;
      } catch (trErr) {
        res.json({
          ...result,
          transcriptionWarning: trErr instanceof Error ? trErr.message : String(trErr),
        });
        return;
      }
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

apiRouter.post("/voice/generate", handleGenerateVoiceover);
apiRouter.post("/voice/tts", handleGenerateVoiceover);

// Batch Voiceover Generation (+ optional auto-transcribe): genera hasta 16 bloques de voz en 1 sola llamada
apiRouter.post("/voice/generate-batch", async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const rawSegments: any[] = Array.isArray(body.segments)
      ? body.segments
      : Array.isArray(body.requests)
        ? body.requests
        : [];
    if (rawSegments.length === 0) {
      res.status(400).json({ error: "Debes enviar 'segments' (array de hasta 16 bloques con { label, text, fileName? })." });
      return;
    }
    const capped = rawSegments.slice(0, 16);
    const wantsTimestamps = body.withTimestamps === true || body.autoTranscribe === true;
    const includeWords = body.includeWords === true;
    const includeCaptions = body.includeCaptions === true;
    const baseUrl = getBaseUrl(req);
    const results: any[] = [];
    const voiceSegments: Array<{ url: string; startSec: number; durationSec: number; label: string }> = [];
    let cumulativeOffsetSec = 0;

    for (let i = 0; i < capped.length; i++) {
      const seg = capped[i] || {};
      const segText = String(seg.text || seg.script || seg.narration || "").trim();
      const label = String(seg.label || `bloque_${i + 1}`).trim();
      if (!segText) {
        results.push({ index: i, label, ok: false, error: "Texto vacío" });
        continue;
      }
      try {
        const vo = await generateVoiceover({
          provider: typeof (seg.provider || body.provider) === "string" ? (seg.provider || body.provider) : undefined,
          text: segText,
          voiceId: seg.voiceId || seg.reference_id || body.voiceId || body.reference_id || undefined,
          model: seg.model || body.model || undefined,
          format: (seg.format || body.format) === "wav" ? "wav" : (seg.format || body.format) === "mp3" ? "mp3" : undefined,
          languageCode: seg.languageCode || seg.language || body.languageCode || body.language || undefined,
          speed: seg.speed !== undefined ? Number(seg.speed) : (body.speed !== undefined ? Number(body.speed) : undefined),
          normalizeLufs: seg.normalizeLufs !== false && body.normalizeLufs !== false,
          fileName: typeof seg.fileName === "string" ? seg.fileName : undefined,
          apiKey: typeof (seg.apiKey || body.apiKey) === "string" ? (seg.apiKey || body.apiKey) : undefined,
          mediaDir: MEDIA_DIR,
          baseUrl,
        });
        const probedDur =
          (vo?.localPath ? probeLocalAudioDurationSec(MEDIA_DIR, vo.localPath) : null) ??
          (typeof vo?.durationSec === "number" && vo.durationSec > 0 ? vo.durationSec : 0);
        let realDurSec = probedDur;
        let transcription: any = undefined;
        if (wantsTimestamps && vo?.localPath && fs.existsSync(vo.localPath)) {
          try {
            const tr = await transcribeMediaFile({
              filePath: vo.localPath,
              fileName: vo.fileName || path.basename(vo.localPath),
              mediaDir: MEDIA_DIR,
              workerScriptPath: WHISPER_WORKER_SCRIPT,
              language: String(seg.language || body.language || body.languageCode || "es"),
              wordsPerCaption: body.wordsPerCaption !== undefined ? Number(body.wordsPerCaption) : 8,
            });
            if (realDurSec <= 0 && typeof tr.durationSec === "number" && tr.durationSec > 0) {
              realDurSec = tr.durationSec;
            }
            const compactSegments = (tr.segments || []).map((sItem: any) => {
              const localS = Number(Number(sItem.start ?? sItem.startSec ?? 0).toFixed(2));
              const localE = Number(Number(sItem.end ?? sItem.endSec ?? 0).toFixed(2));
              const gs = Number((cumulativeOffsetSec + localS).toFixed(2));
              const ge = Number((cumulativeOffsetSec + localE).toFixed(2));
              return includeWords
                ? { ...sItem, gs, ge }
                : { s: localS, e: localE, gs, ge, text: String(sItem.text || "").trim() };
            });
            transcription = {
              durationSec: Number(realDurSec.toFixed(3)),
              segments: compactSegments,
              ...(includeCaptions ? { captions: tr.captions } : {}),
            };
          } catch {}
        }
        const globalOffsetSec = Number(cumulativeOffsetSec.toFixed(3));
        const globalEndSec = Number((cumulativeOffsetSec + realDurSec).toFixed(3));
        if (vo?.url) {
          voiceSegments.push({
            url: vo.url,
            startSec: globalOffsetSec,
            durationSec: Number(realDurSec.toFixed(3)),
            label,
          });
        }
        results.push({
          index: i,
          label,
          ...vo,
          durationSec: Number(realDurSec.toFixed(3)),
          globalOffsetSec,
          globalEndSec,
          ...(transcription ? { transcription } : {}),
        });
        cumulativeOffsetSec += realDurSec;
      } catch (err) {
        results.push({ index: i, label, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    }

    res.json({
      ok: true,
      batch: true,
      count: results.length,
      succeeded: results.filter((r) => r.ok !== false).length,
      totalDurationSec: Number(cumulativeOffsetSec.toFixed(2)),
      voiceSegments,
      hint: "Pasa 'voiceSegments' directamente en audio.voiceSegments de build_youtube_video, y usa 'gs' como startSec (o voiceSegmentIndex + localStartSec 's').",
      results,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/voice/list", (req, res) => {
  try {
    res.json(listLocalVoiceovers(MEDIA_DIR, getBaseUrl(req)));
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// ============================================================================
// PROFESSIONAL VECTORS (Iconify 200k+ & Pixabay Vectors) & LOTTIE ANIMATIONS
// ============================================================================
async function handleSearchVectors(req: Request, res: Response) {
  try {
    const src: Record<string, any> = {
      ...(req.query || {}),
      ...(req.body && typeof req.body === "object" ? req.body : {}),
    };
    const query = String(
      src.query || src.q || src.keyword || src.term || src.search || src.text || "",
    ).trim();
    if (!query) {
      res.status(400).json({ error: "Debes proporcionar 'query' (ej. 'electricity', 'contract', 'money', 'rocket')." });
      return;
    }
    const rawStyle = String(src.style || "all").trim().toLowerCase();
    const style: VectorStyleFilter =
      rawStyle === "color" || rawStyle === "duotone" || rawStyle === "logos" || rawStyle === "outline"
        ? rawStyle
        : "all";
    const result = await searchIconifyVectors({
      query,
      style,
      limit: src.limit ? Number(src.limit) : 12,
      withPreviewSheet: src.withPreviewSheet !== false && src.withPreviewSheet !== "false",
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

apiRouter.get("/vectors/search", handleSearchVectors);
apiRouter.post("/vectors/search", handleSearchVectors);

apiRouter.post("/vectors/select", async (req, res) => {
  try {
    const body: Record<string, any> = {
      ...(req.query || {}),
      ...(req.body && typeof req.body === "object" ? req.body : {}),
    };
    const id = String(body.id || body.iconId || body.vectorId || "").trim();
    if (!id) {
      res.status(400).json({ error: "Debes proporcionar 'id' del vector de Iconify (ej. 'solar:bolt-bold-duotone')." });
      return;
    }
    const result = await selectIconifyVector({
      id,
      color: typeof body.color === "string" ? body.color : undefined,
      size: body.size !== undefined ? Number(body.size) : 512,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// Batch Vectors Search + Select: busca y descarga hasta 20 logos/iconos Iconify en 1 sola llamada
apiRouter.post("/vectors/batch", async (req, res) => {
  try {
    const body = req.body || {};
    const rawItems: any[] = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.requests)
        ? body.requests
        : Array.isArray(body.queries)
          ? body.queries
          : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: "Debes enviar 'items' (array de hasta 20 logos/vectores con { query | id, label?, style?, color?, size? })." });
      return;
    }
    const capped = rawItems.slice(0, 20);
    const baseUrl = getBaseUrl(req);
    const results: any[] = new Array(capped.length);

    const CONCURRENCY = 5;
    for (let start = 0; start < capped.length; start += CONCURRENCY) {
      const slice = capped.slice(start, start + CONCURRENCY);
      await Promise.all(
        slice.map(async (raw: any, offset: number) => {
          const idx = start + offset;
          const item = typeof raw === "string" ? { query: raw } : raw || {};
          const label = String(item.label || item.id || item.query || `vector_${idx + 1}`).trim();
          try {
            let iconId = String(item.id || item.iconId || item.vectorId || "").trim();
            if (!iconId) {
              const q = String(item.query || item.q || "").trim();
              if (!q) {
                results[idx] = { index: idx, label, ok: false, error: "Falta 'id' o 'query'" };
                return;
              }
              const rawStyle = String(item.style || body.style || "all").toLowerCase();
              const style: VectorStyleFilter =
                rawStyle === "color" || rawStyle === "duotone" || rawStyle === "logos" || rawStyle === "outline"
                  ? rawStyle
                  : "all";
              const sr: any = await searchIconifyVectors({
                query: q,
                style,
                limit: 3,
                withPreviewSheet: false,
              });
              const firstIcon =
                Array.isArray(sr?.items) && sr.items.length > 0
                  ? sr.items[0]
                  : Array.isArray(sr?.icons) && sr.icons.length > 0
                    ? sr.icons[0]
                    : Array.isArray(sr?.results) && sr.results.length > 0
                      ? sr.results[0]
                      : null;
              iconId = String(firstIcon?.id || firstIcon?.iconId || "").trim();
              if (!iconId) {
                results[idx] = { index: idx, label, query: q, ok: false, error: `Sin resultados Iconify para "${q}"` };
                return;
              }
            }
            const downloaded = await selectIconifyVector({
              id: iconId,
              color: typeof (item.color || body.color) === "string" ? (item.color || body.color) : undefined,
              size: item.size !== undefined ? Number(item.size) : (body.size !== undefined ? Number(body.size) : 512),
              mediaDir: MEDIA_DIR,
              baseUrl,
            });
            results[idx] = { index: idx, label, iconId, ...downloaded };
          } catch (err) {
            results[idx] = { index: idx, label, ok: false, error: err instanceof Error ? err.message : String(err) };
          }
        }),
      );
    }

    res.json({
      ok: true,
      batch: true,
      count: results.length,
      succeeded: results.filter((r) => r && r.ok !== false && !r.error).length,
      results,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// =========================================================================
// #1 ALL-IN-ONE ASSET PIPELINE: POST /pipeline/prepare-assets
// Generates voice + Whisper timestamps + selects music + mixes steady audio
// + resolves SFX batch + downloads Iconify vectors batch in ONE SINGLE CALL!
// Cuts ~12-18 LLM round-trips down to 1 with ZERO loss in output quality.
// =========================================================================
apiRouter.post("/pipeline/prepare-assets", async (req, res) => {
  const tStart = Date.now();
  try {
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, any>;
    const baseUrl = getBaseUrl(req);
    const fps = Math.max(15, Math.min(60, Number(body.fps) || 30));
    const warnings: string[] = [];

    // 1) Normalize voice config (accepts `voice: { text, ... }` OR top-level `voiceText` / `text`)
    const voiceInput: Record<string, any> | null =
      body.voice && typeof body.voice === "object"
        ? {
            ...body.voice,
            model: body.voice.model || body.voice.voiceModel || body.voice.model_id || body.voice.modelId || body.voiceModel || body.model,
          }
        : typeof body.voiceText === "string" || typeof body.text === "string"
          ? {
              text: String(body.voiceText || body.text || ""),
              provider: body.provider || body.voiceProvider,
              voiceId: body.voiceId || body.reference_id || body.referenceId || body.voice_id,
              model: body.voiceModel || body.model || body.model_id || body.modelId || body.ttsModel,
              format: body.format,
              speed: body.speed,
              latency: body.latency,
              normalizeLufs: body.normalizeLufs,
              apiKey: body.apiKey,
              withTimestamps: body.withTimestamps,
              language: body.language || body.languageCode,
              wordsPerCaption: body.wordsPerCaption,
            }
          : null;

    // 2) Normalize music config (accepts `music: { mood, query, url, ... }` OR top-level `musicMood`/`musicQuery`/`musicUrl`)
    const musicInput: Record<string, any> | null =
      body.music && typeof body.music === "object"
        ? body.music
        : body.musicMood || body.musicQuery || body.musicUrl || body.musicTopic
          ? {
              mood: body.musicMood,
              query: body.musicQuery,
              topic: body.musicTopic,
              url: body.musicUrl,
              volume: body.musicVolume ?? body.musicBaseVolume,
              fadeInSec: body.fadeInSec,
              fadeOutSec: body.fadeOutSec,
              forceNew: body.forceNewMusic,
            }
          : null;

    // 3) Normalize SFX batch & Vectors batch
    const rawSfx: any[] = Array.isArray(body.sfx)
      ? body.sfx
      : Array.isArray(body.sfxItems)
        ? body.sfxItems
        : [];
    const rawVectors: any[] = Array.isArray(body.vectors)
      ? body.vectors
      : Array.isArray(body.vectorItems)
        ? body.vectorItems
        : [];

    // Run independent stages in parallel: (Voice + Timestamps), (Music select), (SFX batch), (Vectors batch)
    const voicePromise = (async () => {
      if (voiceInput && typeof voiceInput.text === "string" && voiceInput.text.trim()) {
        const requestedProvider = typeof voiceInput.provider === "string" ? voiceInput.provider : undefined;
        const requestedModel = typeof voiceInput.model === "string" && voiceInput.model.trim() ? voiceInput.model.trim() : undefined;
        const baseVoiceArgs = {
          provider: requestedProvider,
          text: voiceInput.text.trim(),
          voiceId:
            typeof voiceInput.voiceId === "string"
              ? voiceInput.voiceId
              : typeof voiceInput.reference_id === "string"
                ? voiceInput.reference_id
                : typeof voiceInput.voice_id === "string"
                  ? voiceInput.voice_id
                  : undefined,
          format: (voiceInput.format === "mp3" ? "mp3" : "wav") as "mp3" | "wav",
          latency: (
            voiceInput.latency === "normal" || voiceInput.latency === "balanced" || voiceInput.latency === "low"
              ? voiceInput.latency
              : "normal"
          ) as "normal" | "balanced" | "low",
          speed: voiceInput.speed !== undefined ? Number(voiceInput.speed) : undefined,
          normalizeLufs: voiceInput.normalizeLufs !== false,
          fileName: typeof voiceInput.fileName === "string" ? voiceInput.fileName : undefined,
          apiKey: typeof voiceInput.apiKey === "string" ? voiceInput.apiKey : undefined,
          mediaDir: MEDIA_DIR,
          baseUrl,
        };

        let generated: Awaited<ReturnType<typeof generateVoiceover>> | undefined;
        try {
          generated = await generateVoiceover({ ...baseVoiceArgs, model: requestedModel });
        } catch (firstErr) {
          const isFish = !requestedProvider || requestedProvider.toLowerCase().includes("fish");
          const fallbackModel =
            requestedModel === "s3-pro-free" || requestedModel === "s3-pro"
              ? "s2.1-pro-free"
              : "s3-pro-free";
          if (isFish && fallbackModel !== requestedModel) {
            try {
              generated = await generateVoiceover({ ...baseVoiceArgs, model: fallbackModel });
              warnings.push(
                `Fish Audio modelo "${requestedModel || "default"}" falló (${firstErr instanceof Error ? firstErr.message.slice(0, 100) : String(firstErr)}); se usó fallback "${fallbackModel}" con éxito.`,
              );
            } catch (secondErr) {
              warnings.push(
                `Generación de voz falló incluso con fallback "${fallbackModel}": ${secondErr instanceof Error ? secondErr.message : String(secondErr)}`,
              );
              return { voice: undefined, transcription: undefined };
            }
          } else {
            warnings.push(
              `Generación de voz falló: ${firstErr instanceof Error ? firstErr.message : String(firstErr)}`,
            );
            return { voice: undefined, transcription: undefined };
          }
        }

        let transcription: Record<string, unknown> | undefined;
        const wantsTs = voiceInput.withTimestamps !== false && body.withTimestamps !== false;
        if (wantsTs && generated?.localPath && fs.existsSync(generated.localPath)) {
          try {
            const tr = await transcribeMediaFile({
              filePath: generated.localPath,
              fileName: generated.fileName || path.basename(generated.localPath),
              mediaDir: MEDIA_DIR,
              workerScriptPath: WHISPER_WORKER_SCRIPT,
              language: String(voiceInput.language || voiceInput.languageCode || body.language || "es"),
              wordsPerCaption:
                voiceInput.wordsPerCaption !== undefined
                  ? Number(voiceInput.wordsPerCaption)
                  : body.wordsPerCaption !== undefined
                    ? Number(body.wordsPerCaption)
                    : 4,
            });
            const compactWords = Array.isArray(tr.words)
              ? tr.words.slice(0, 450).map((w: any) => ({
                  w: String(w.word || "").trim(),
                  s: Number(Number(w.startSec ?? w.start ?? 0).toFixed(2)),
                  e: Number(Number(w.endSec ?? w.end ?? 0).toFixed(2)),
                })).filter((w: any) => w.w.length > 0)
              : [];
            transcription = {
              ok: true,
              cached: Boolean(tr.cached),
              durationSec: tr.durationSec,
              segments: tr.segments,
              captions: tr.captions,
              ...(compactWords.length > 0 ? { words: compactWords } : {}),
            };
          } catch (trErr) {
            warnings.push(`Whisper timestamps falló: ${trErr instanceof Error ? trErr.message : String(trErr)}`);
          }
        }
        return { voice: generated, transcription };
      }

      // Optional reuse of existing voiceUrl without regenerating
      if (typeof body.voiceUrl === "string" && body.voiceUrl.trim()) {
        const localPath = resolveLocalAudioPath({ url: body.voiceUrl.trim() });
        if (localPath) {
          return {
            voice: {
              ok: true,
              url: body.voiceUrl.trim(),
              localPath,
              fileName: path.basename(localPath),
              durationSec: probeLocalAudioDurationSec(MEDIA_DIR, localPath) ?? undefined,
            },
            transcription: undefined,
          };
        }
        warnings.push(`voiceUrl "${body.voiceUrl}" no se encontró en MEDIA_DIR.`);
      }
      return { voice: undefined, transcription: undefined };
    })();

    const musicPromise = (async () => {
      if (!musicInput) return undefined;
      try {
        return await selectAndCacheMusicTrack({
          mediaDir: MEDIA_DIR,
          baseUrl,
          mood: musicInput.mood ? String(musicInput.mood) : undefined,
          topic: musicInput.topic ? String(musicInput.topic) : undefined,
          query: musicInput.query ? String(musicInput.query) : undefined,
          url: musicInput.url ? String(musicInput.url) : undefined,
          title: musicInput.title ? String(musicInput.title) : undefined,
          forceNew: Boolean(musicInput.forceNew),
        });
      } catch (err) {
        warnings.push(`Selección de música falló: ${err instanceof Error ? err.message : String(err)}`);
        return undefined;
      }
    })();

    const sfxPromise = (async () => {
      if (rawSfx.length === 0) return { items: [] as any[], byLabel: {} as Record<string, string> };
      const capped = rawSfx.slice(0, 12);
      const items = await Promise.all(
        capped.map(async (raw: any, idx: number) => {
          const item = typeof raw === "string" ? { category: raw, query: raw, label: raw } : raw || {};
          const label = String(item.label || item.category || item.query || item.title || `sfx_${idx + 1}`).trim();
          try {
            const sel = await selectAndCacheSfx({
              mediaDir: MEDIA_DIR,
              baseUrl,
              category: item.category ? String(item.category) : undefined,
              query: item.query ? String(item.query) : undefined,
              url: item.url ? String(item.url) : undefined,
              title: item.title ? String(item.title) : undefined,
              forceDownload: Boolean(item.forceDownload),
            });
            return { label, ok: true, url: (sel as any).url, category: (sel as any).category, title: (sel as any).title };
          } catch (err) {
            warnings.push(`SFX "${label}": ${err instanceof Error ? err.message : String(err)}`);
            return { label, ok: false, error: err instanceof Error ? err.message : String(err) };
          }
        }),
      );
      const byLabel: Record<string, string> = {};
      for (const r of items) {
        if (r.ok && r.url) byLabel[r.label] = r.url;
      }
      return { items, byLabel };
    })();

    const vectorsPromise = (async () => {
      if (rawVectors.length === 0) return { items: [] as any[], byLabel: {} as Record<string, string> };
      const capped = rawVectors.slice(0, 20);
      const items: any[] = new Array(capped.length);
      const CONCURRENCY = 5;
      for (let start = 0; start < capped.length; start += CONCURRENCY) {
        const slice = capped.slice(start, start + CONCURRENCY);
        await Promise.all(
          slice.map(async (raw: any, offset: number) => {
            const idx = start + offset;
            const item = typeof raw === "string" ? { query: raw, label: raw } : raw || {};
            const label = String(item.label || item.id || item.query || `vector_${idx + 1}`).trim();
            try {
              let iconId = String(item.id || item.iconId || item.vectorId || "").trim();
              if (!iconId) {
                const q = String(item.query || item.q || "").trim();
                const rawStyle = String(item.style || body.vectorStyle || "color").toLowerCase();
                const style: VectorStyleFilter =
                  rawStyle === "color" || rawStyle === "duotone" || rawStyle === "logos" || rawStyle === "outline"
                    ? rawStyle
                    : "all";
                const sr: any = await searchIconifyVectors({ query: q, style, limit: 3, withPreviewSheet: false });
                const firstIcon =
                  Array.isArray(sr?.items) && sr.items.length > 0
                    ? sr.items[0]
                    : Array.isArray(sr?.icons) && sr.icons.length > 0
                      ? sr.icons[0]
                      : Array.isArray(sr?.results) && sr.results.length > 0
                        ? sr.results[0]
                        : null;
                iconId = String(firstIcon?.id || firstIcon?.iconId || "").trim();
              }
              if (!iconId) {
                items[idx] = { label, ok: false, error: `Sin resultados Iconify para "${item.query || label}"` };
                return;
              }
              const dl = await selectIconifyVector({
                id: iconId,
                color: typeof item.color === "string" ? item.color : undefined,
                size: item.size !== undefined ? Number(item.size) : 512,
                mediaDir: MEDIA_DIR,
                baseUrl,
              });
              items[idx] = { label, ok: true, iconId, url: (dl as any).url };
            } catch (err) {
              warnings.push(`Vector "${label}": ${err instanceof Error ? err.message : String(err)}`);
              items[idx] = { label, ok: false, error: err instanceof Error ? err.message : String(err) };
            }
          }),
        );
      }
      const byLabel: Record<string, string> = {};
      for (const r of items) {
        if (r?.ok && r.url) byLabel[r.label] = r.url;
      }
      return { items, byLabel };
    })();

    const [voiceStage, musicTrack, sfxStage, vectorsStage] = await Promise.all([
      voicePromise,
      musicPromise,
      sfxPromise,
      vectorsPromise,
    ]);

    // 4) Mix Voice + Steady Music automatically when both exist (unless mixAudio === false)
    let mixedAudio: Record<string, unknown> | undefined;
    const shouldMix = body.mixAudio !== false && Boolean(voiceStage.voice?.localPath && (musicTrack as any)?.localPath);
    if (shouldMix) {
      try {
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
        const safeOutStem = String(body.mixOutputName || `mix_${Date.now()}`)
          .replace(/\.mp3$/i, "")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(0, 64);
        const outFileName = `${safeOutStem}.mp3`;
        const outPath = path.join(MEDIA_DIR, outFileName);
        const musicVol =
          musicInput?.volume !== undefined
            ? Number(musicInput.volume)
            : body.musicBaseVolume !== undefined
              ? Number(body.musicBaseVolume)
              : 0.16;
        const mixed = await renderStudioAudioMix({
          voicePath: voiceStage.voice!.localPath,
          musicPath: (musicTrack as any).localPath,
          outputPath: outPath,
          musicBaseVolume: musicVol,
          fadeInSec: musicInput?.fadeInSec !== undefined ? Number(musicInput.fadeInSec) : 0.6,
          fadeOutSec: musicInput?.fadeOutSec !== undefined ? Number(musicInput.fadeOutSec) : 1.4,
          totalDurationSec: body.totalDurationSec !== undefined ? Number(body.totalDurationSec) : undefined,
        });
        const audioUrl = `${baseUrl}/media/${encodeURIComponent(outFileName)}`;
        linkVoiceTranscriptToMix((voiceStage.voice as any)?.localPath, outFileName, mixed.durationSec);
        mixedAudio = {
          ok: true,
          fileName: outFileName,
          url: audioUrl,
          audioUrl,
          durationSec: mixed.durationSec,
          durationInFrames: Math.ceil(mixed.durationSec * fps),
          finalLufs: mixed.finalLufs,
        };
      } catch (mixErr) {
        warnings.push(`Mezcla de audio falló: ${mixErr instanceof Error ? mixErr.message : String(mixErr)}`);
      }
    }

    const realDurationSec =
      Number((mixedAudio as any)?.durationSec) ||
      Number((voiceStage.transcription as any)?.durationSec) ||
      Number((voiceStage.voice as any)?.durationSec) ||
      0;
    const recommendedDurationInFrames = realDurationSec > 0 ? Math.ceil(realDurationSec * fps) : undefined;

    res.json({
      ok: true,
      elapsedMs: Date.now() - tStart,
      fps,
      recommendedDurationSec: realDurationSec > 0 ? Number(realDurationSec.toFixed(2)) : undefined,
      recommendedDurationInFrames,
      ...(voiceStage.voice
        ? {
            voice: {
              url: (voiceStage.voice as any).url,
              fileName: (voiceStage.voice as any).fileName,
              durationSec: (voiceStage.voice as any).durationSec,
            },
          }
        : {}),
      ...(voiceStage.transcription ? { transcription: voiceStage.transcription } : {}),
      ...(musicTrack
        ? {
            music: {
              url: (musicTrack as any).url,
              title: (musicTrack as any).title,
              mood: (musicTrack as any).mood,
            },
          }
        : {}),
      ...(mixedAudio ? { mixedAudio } : {}),
      ...(sfxStage.items.length > 0 ? { sfx: sfxStage.byLabel, sfxItems: sfxStage.items } : {}),
      ...(vectorsStage.items.length > 0 ? { vectors: vectorsStage.byLabel, vectorItems: vectorsStage.items } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
      nextStepHint:
        "Todos los activos están listos en disco (NO llames a /media/import, /transcribe, /audio/mix ni /sfx/select por separado). Usa directamente mixedAudio.url (o voice.url), sfx{} y vectors{} dentro de create_composition o build_youtube_video.",
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

async function handleSearchIllustrations(req: Request, res: Response) {
  try {
    const src: Record<string, any> = {
      ...(req.query || {}),
      ...(req.body && typeof req.body === "object" ? req.body : {}),
    };
    const query = String(
      src.query || src.q || src.keyword || src.term || src.search || src.text || "",
    ).trim();
    if (!query) {
      res.status(400).json({ error: "Debes proporcionar 'query' para buscar ilustraciones vectoriales." });
      return;
    }
    const result = await searchVectorIllustrations({
      query,
      limit: src.limit ? Number(src.limit) : 9,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

apiRouter.get("/vectors/illustrations", handleSearchIllustrations);
apiRouter.post("/vectors/illustrations", handleSearchIllustrations);

apiRouter.post("/vectors/download-illustration", async (req, res) => {
  try {
    const body = req.body || {};
    const url = String(body.url || body.downloadUrl || "").trim();
    const result = await downloadVectorIllustration({
      url,
      name: typeof body.name === "string" ? body.name : undefined,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.post("/lottie/import", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await importLottieAnimation({
      url: typeof body.url === "string" ? body.url : undefined,
      json: body.json || body.animationData,
      name: typeof body.name === "string" ? body.name : undefined,
      mediaDir: MEDIA_DIR,
      baseUrl: getBaseUrl(req),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

apiRouter.get("/lottie/list", (req, res) => {
  try {
    res.json(listLocalLottieAnimations(MEDIA_DIR, getBaseUrl(req)));
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// ============================================================================
// SYSTEM STORAGE DIRECTORIES (Per-PC Configurable MEDIA_DIR & OUTPUT_DIR)
// ============================================================================
apiRouter.get("/system/storage", (_req, res) => {
  res.json({
    ok: true,
    mediaDir: MEDIA_DIR,
    outputDir: OUTPUT_DIR,
    stillsDir: STILLS_DIR,
    defaultMediaDir: DEFAULT_MEDIA_DIR,
    defaultOutputDir: DEFAULT_OUTPUT_DIR,
    isCustomMediaDir: path.resolve(MEDIA_DIR) !== path.resolve(DEFAULT_MEDIA_DIR),
    isCustomOutputDir: path.resolve(OUTPUT_DIR) !== path.resolve(DEFAULT_OUTPUT_DIR),
    activeRenders,
    queuedRenders: queue.length,
  });
});

apiRouter.post("/system/storage", (req, res) => {
  try {
    if (activeRenders > 0 || queue.length > 0) {
      res.status(409).json({
        ok: false,
        error: `Hay ${activeRenders} render(s) activo(s) y ${queue.length} en cola. Espera a que terminen antes de cambiar las carpetas de almacenamiento.`,
        activeRenders,
        queuedRenders: queue.length,
      });
      return;
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const resetMediaDir = Boolean(body.resetMediaDir);
    const resetOutputDir = Boolean(body.resetOutputDir);
    const rawMediaDir = typeof body.mediaDir === "string" ? body.mediaDir.trim() : undefined;
    const rawOutputDir = typeof body.outputDir === "string" ? body.outputDir.trim() : undefined;

    const nextMediaDir = resetMediaDir
      ? DEFAULT_MEDIA_DIR
      : rawMediaDir !== undefined
        ? resolveUserDirPath(rawMediaDir, DEFAULT_MEDIA_DIR)
        : MEDIA_DIR;
    const nextOutputDir = resetOutputDir
      ? DEFAULT_OUTPUT_DIR
      : rawOutputDir !== undefined
        ? resolveUserDirPath(rawOutputDir, DEFAULT_OUTPUT_DIR)
        : OUTPUT_DIR;

    // Validate directories can be created and written to before persisting
    applyStorageDirectories(nextMediaDir, nextOutputDir);

    const isCustomMedia = path.resolve(MEDIA_DIR) !== path.resolve(DEFAULT_MEDIA_DIR);
    const isCustomOutput = path.resolve(OUTPUT_DIR) !== path.resolve(DEFAULT_OUTPUT_DIR);

    upsertEnvKeys({
      MEDIA_DIR: isCustomMedia ? MEDIA_DIR : null,
      OUTPUT_DIR: isCustomOutput ? OUTPUT_DIR : null,
    });

    process.env.MEDIA_DIR = isCustomMedia ? MEDIA_DIR : "";
    process.env.OUTPUT_DIR = isCustomOutput ? OUTPUT_DIR : "";

    res.json({
      ok: true,
      mediaDir: MEDIA_DIR,
      outputDir: OUTPUT_DIR,
      stillsDir: STILLS_DIR,
      defaultMediaDir: DEFAULT_MEDIA_DIR,
      defaultOutputDir: DEFAULT_OUTPUT_DIR,
      isCustomMediaDir: isCustomMedia,
      isCustomOutputDir: isCustomOutput,
      note: "Carpetas de Remotion actualizadas y guardadas en .env (aplicadas al instante sin reiniciar).",
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// ============================================================================
// SYSTEM ENV API KEYS (Per-PC Configurable Stock & Voice API Keys in .env)
// ============================================================================
function maskSecretKey(raw?: string): string {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••••${clean.slice(-4)}`;
}

function buildEnvKeysStatusPayload() {
  const pexels = String(process.env.PEXELS_API_KEY || "").trim();
  const pixabay = String(process.env.PIXABAY_API_KEY || "").trim();
  const fishKey = String(process.env.FISH_AUDIO_API_KEY || "").trim();
  const fishVoice = String(process.env.FISH_AUDIO_DEFAULT_VOICE_ID || "").trim();
  const fishModel = String(process.env.FISH_AUDIO_DEFAULT_MODEL || "s3-pro").trim();
  const elevenKey = String(process.env.ELEVENLABS_API_KEY || "").trim();
  const elevenVoice = String(process.env.ELEVENLABS_DEFAULT_VOICE_ID || "").trim();
  const elevenModel = String(process.env.ELEVENLABS_DEFAULT_MODEL || "eleven_multilingual_v2").trim();
  const maxConc = Number(process.env.MAX_CONCURRENT_RENDERS || 1) || 1;

  return {
    ok: true,
    keys: {
      pexelsConfigured: Boolean(pexels),
      pexelsMasked: maskSecretKey(pexels),
      pixabayConfigured: Boolean(pixabay),
      pixabayMasked: maskSecretKey(pixabay),
      fishAudioConfigured: Boolean(fishKey),
      fishAudioMasked: maskSecretKey(fishKey),
      fishAudioVoiceId: fishVoice,
      fishAudioModel: fishModel,
      elevenLabsConfigured: Boolean(elevenKey),
      elevenLabsMasked: maskSecretKey(elevenKey),
      elevenLabsVoiceId: elevenVoice,
      elevenLabsModel: elevenModel,
      maxConcurrentRenders: maxConc,
    },
    providersActive: {
      pexels: Boolean(pexels),
      pixabay: Boolean(pixabay),
      openverse: true,
      fishAudio: Boolean(fishKey),
      elevenLabs: Boolean(elevenKey),
    },
  };
}

apiRouter.get("/system/env-keys", (_req, res) => {
  res.json(buildEnvKeysStatusPayload());
});

apiRouter.post("/system/env-keys", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? (req.body as Record<string, any>) : {};
    const updates: Record<string, string | null> = {};
    const updatedFields: string[] = [];

    const applyKey = (envName: string, rawVal: unknown, clearFlag?: unknown) => {
      if (clearFlag === true) {
        updates[envName] = null;
        delete process.env[envName];
        updatedFields.push(envName);
        return;
      }
      if (typeof rawVal === "string") {
        const trimmed = rawVal.trim();
        if (trimmed.length > 0) {
          updates[envName] = trimmed;
          process.env[envName] = trimmed;
          updatedFields.push(envName);
        }
      }
    };

    applyKey("PEXELS_API_KEY", body.pexelsApiKey, body.clearPexelsApiKey);
    applyKey("PIXABAY_API_KEY", body.pixabayApiKey, body.clearPixabayApiKey);
    applyKey("FISH_AUDIO_API_KEY", body.fishAudioApiKey, body.clearFishAudioApiKey);
    applyKey("ELEVENLABS_API_KEY", body.elevenLabsApiKey, body.clearElevenLabsApiKey);

    if (typeof body.fishAudioVoiceId === "string") {
      const v = body.fishAudioVoiceId.trim();
      updates.FISH_AUDIO_DEFAULT_VOICE_ID = v || null;
      if (v) process.env.FISH_AUDIO_DEFAULT_VOICE_ID = v;
      else delete process.env.FISH_AUDIO_DEFAULT_VOICE_ID;
      updatedFields.push("FISH_AUDIO_DEFAULT_VOICE_ID");
    }
    if (typeof body.fishAudioModel === "string" && body.fishAudioModel.trim()) {
      const v = body.fishAudioModel.trim();
      updates.FISH_AUDIO_DEFAULT_MODEL = v;
      process.env.FISH_AUDIO_DEFAULT_MODEL = v;
      updatedFields.push("FISH_AUDIO_DEFAULT_MODEL");
    }
    if (typeof body.elevenLabsVoiceId === "string") {
      const v = body.elevenLabsVoiceId.trim();
      updates.ELEVENLABS_DEFAULT_VOICE_ID = v || null;
      if (v) process.env.ELEVENLABS_DEFAULT_VOICE_ID = v;
      else delete process.env.ELEVENLABS_DEFAULT_VOICE_ID;
      updatedFields.push("ELEVENLABS_DEFAULT_VOICE_ID");
    }
    if (typeof body.elevenLabsModel === "string" && body.elevenLabsModel.trim()) {
      const v = body.elevenLabsModel.trim();
      updates.ELEVENLABS_DEFAULT_MODEL = v;
      process.env.ELEVENLABS_DEFAULT_MODEL = v;
      updatedFields.push("ELEVENLABS_DEFAULT_MODEL");
    }

    if (Object.keys(updates).length > 0) {
      upsertEnvKeys(updates);
    }

    res.json({
      ...buildEnvKeysStatusPayload(),
      updatedFields,
      note:
        updatedFields.length > 0
          ? `Se actualizaron ${updatedFields.length} clave(s) en el .env de este PC y quedaron activas al instante sin reiniciar.`
          : "No hubo cambios nuevos para guardar.",
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// ============================================================================
// SYSTEM VERSION & SAFE ENGINE AUTO-UPDATE (Multi-PC Git Base Sync)
// ============================================================================
apiRouter.get("/system/version", async (_req, res) => {
  try {
    const status = await runUpdaterScript(["--check"], 20_000);
    await refreshGitCommit();
    res.json({
      ...status,
      engineVersion: status.engineVersion || ENGINE_VERSION,
      localCommit: status.localCommit || currentGitCommit,
      activeRenders,
      queuedRenders: queue.length,
      updateInProgress,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      engineVersion: ENGINE_VERSION,
      localCommit: currentGitCommit,
      activeRenders,
      queuedRenders: queue.length,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

apiRouter.post("/system/update", async (req, res) => {
  const force = Boolean(req.body?.force);
  if (updateInProgress) {
    res.status(409).json({
      ok: false,
      error: "Ya hay una actualización del motor Remotion en curso.",
    });
    return;
  }
  if ((activeRenders > 0 || queue.length > 0) && !force) {
    res.status(409).json({
      ok: false,
      error: `Hay ${activeRenders} render(s) activo(s) y ${queue.length} en cola. Espera a que terminen antes de actualizar (o envía { "force": true }).`,
      activeRenders,
      queuedRenders: queue.length,
    });
    return;
  }

  updateInProgress = true;
  try {
    const result = await runUpdaterScript(["--no-restart"], 240_000);
    if (!result.ok) {
      res.status(500).json(result);
      return;
    }

    const updated = Boolean(result.updated);
    res.json({
      ...result,
      restarting: updated,
      note: updated
        ? "Motor Remotion actualizado correctamente. Reiniciando el servicio en segundo plano..."
        : "El motor Remotion ya se encontraba en la última versión.",
    });

    if (updated) {
      setTimeout(() => {
        console.log("[remotion-api] Restarting after base engine update...");
        if (process.platform === "linux") {
          const child = spawn("systemctl", ["--user", "restart", "remotion-api.service"], {
            detached: true,
            stdio: "ignore",
          });
          child.unref();
        } else if (process.platform === "darwin" && typeof process.getuid === "function") {
          const child = spawn("launchctl", ["kickstart", "-k", `gui/${process.getuid()}/com.nexus.remotion-api`], {
            detached: true,
            stdio: "ignore",
          });
          child.unref();
        } else if (process.platform === "win32") {
          const psCmd =
            `Start-Sleep -Milliseconds 1200; ` +
            `Stop-Process -Id ${process.pid} -Force -ErrorAction SilentlyContinue; ` +
            `$conns = Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue; ` +
            `foreach ($c in $conns) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }; ` +
            `Start-Sleep -Milliseconds 800; ` +
            `schtasks /Run /TN NexusRemotionAPI`;
          const child = spawn("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-Command", psCmd], {
            detached: true,
            stdio: "ignore",
          });
          child.unref();
        }
        // Fallback: graceful exit so systemd/LaunchAgent/supervisor restarts process cleanly
        setTimeout(() => {
          server.close(() => process.exit(0));
          setTimeout(() => process.exit(0), 2000).unref();
        }, 400).unref();
      }, 600).unref();
    }
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    updateInProgress = false;
  }
});

// Soporta tanto las rutas estándar (/renders, /compositions, /stills) como /api/*
app.use("/api", apiRouter);
app.use("/", apiRouter);

const server = app.listen(PORT, HOST, () => {
  console.log(`[remotion-api] Nexus Remotion Engine v${ENGINE_VERSION} listening on http://${HOST}:${PORT}`);
  console.log(`[remotion-api] OpenAPI spec: http://localhost:${PORT}/openapi.json`);
  console.log(
    `[remotion-api] Auth: ${API_KEY ? "ENABLED (REMOTION_API_KEY)" : "DISABLED (set REMOTION_API_KEY to enable)"}`,
  );
  void ensureBundle().catch((err) => {
    console.error("[remotion-api] Initial bundle failed:", err);
  });
  void ensureStarterSfxPack(MEDIA_DIR, PUBLIC_BASE_URL || `http://localhost:${PORT}`)
    .then((n) => {
      if (n > 0) console.log(`[remotion-api] Pre-populated ${n} studio SFX in ${getSfxDir(MEDIA_DIR)}`);
    })
    .catch((err) => console.warn("[remotion-api] Starter SFX pack warning:", err));

  if (String(process.env.AUTO_UPDATE_ON_BOOT || "").toLowerCase() === "true") {
    setTimeout(() => {
      if (activeRenders > 0 || queue.length > 0) return;
      void runUpdaterScript(["--check"], 15_000)
        .then((status) => {
          if (status?.ok && status?.updateAvailable) {
            console.log(
              `[remotion-api] AUTO_UPDATE_ON_BOOT: update found (${status.localCommit} -> ${status.remoteCommit}), applying...`,
            );
            const child = spawn(process.execPath, [path.join(PROJECT_ROOT, "scripts", "update.mjs")], {
              cwd: PROJECT_ROOT,
              detached: true,
              stdio: "ignore",
            });
            child.unref();
          }
        })
        .catch((err) => console.warn("[remotion-api] AUTO_UPDATE_ON_BOOT check skipped:", err?.message || err));
    }, 5000).unref();
  }
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log(`[remotion-api] Received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
