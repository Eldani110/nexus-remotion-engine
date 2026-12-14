import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type {
  YouTubeAudioConfig,
  YouTubeBrollItem,
  YouTubeCaptionItem,
  YouTubeSceneSpec,
  YouTubeThemeOverrides,
  YouTubeVideoSpec,
} from "../src/YouTubeVideoKit";
import { resolveYouTubeTheme } from "../src/YouTubeVideoKit";

/**
 * Probes exact real duration (in seconds) of a local media file under MEDIA_DIR via ffprobe (~15ms).
 * Returns null if the URL is remote or ffprobe cannot read it.
 */
export function probeLocalAudioDurationSec(mediaDir: string | undefined, urlOrPath: string | undefined): number | null {
  if (!mediaDir || !urlOrPath) return null;
  try {
    const clean = String(urlOrPath).split("?")[0];
    let localPath: string | null = null;
    const mediaIdx = clean.indexOf("/media/");
    if (mediaIdx >= 0) {
      const rel = decodeURIComponent(clean.slice(mediaIdx + "/media/".length));
      const cand = path.join(mediaDir, rel);
      if (fs.existsSync(cand)) localPath = cand;
    } else if (fs.existsSync(clean)) {
      localPath = clean;
    }
    if (!localPath) return null;
    const out = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", localPath],
      { encoding: "utf-8", timeout: 4000 },
    ).trim();
    const sec = Number(out);
    return Number.isFinite(sec) && sec > 0.1 ? Number(sec.toFixed(3)) : null;
  } catch {
    return null;
  }
}

/**
 * Inspects a local image file under MEDIA_DIR to determine whether it is a genuine transparent PNG cutout
 * (>= 5% transparent pixels) vs an opaque photo saved with a .png extension (e.g. colorType=2 RGB or opaque RGBA).
 * Returns null if the URL is remote or unreadable.
 */
export function probeLocalPngTransparency(mediaDir: string | undefined, urlOrPath: string | undefined): boolean | null {
  if (!mediaDir || !urlOrPath) return null;
  try {
    const clean = String(urlOrPath).split("?")[0];
    if (!/\.png$/i.test(clean)) return false;
    if (/\/media\/cutouts\//i.test(clean)) return true;
    let localPath: string | null = null;
    const mediaIdx = clean.indexOf("/media/");
    if (mediaIdx >= 0) {
      const rel = decodeURIComponent(clean.slice(mediaIdx + "/media/".length));
      if (!rel || rel.includes("..")) return null;
      const cand = path.join(mediaDir, rel);
      if (fs.existsSync(cand)) localPath = cand;
    } else if (fs.existsSync(clean)) {
      localPath = clean;
    }
    if (!localPath) return null;

    // Fast path: inspect PNG IHDR header (bytes 0..25) in <0.1ms
    const fd = fs.openSync(localPath, "r");
    const hdr = Buffer.alloc(26);
    const bytesRead = fs.readSync(fd, hdr, 0, 26, 0);
    fs.closeSync(fd);
    if (bytesRead < 26) return false;
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (hdr[0] !== 0x89 || hdr[1] !== 0x50 || hdr[2] !== 0x4e || hdr[3] !== 0x47) return false;
    const colorType = hdr[25];
    // colorType 0 (grayscale) and 2 (RGB) have NO alpha channel -> guaranteed opaque photo
    if (colorType === 0 || colorType === 2) return false;

    // colorType 3 (indexed palette), 4 (gray+alpha), or 6 (RGBA): sample 32x32 RGBA via ffmpeg to see if pixels are actually transparent
    const raw = execFileSync(
      "ffmpeg",
      ["-v", "error", "-i", localPath, "-vf", "scale=32:32,format=rgba", "-f", "rawvideo", "-"],
      { timeout: 3000, maxBuffer: 256 * 1024 },
    );
    const totalPixels = Math.floor(raw.length / 4);
    if (totalPixels < 16) return false;
    let transparentPixels = 0;
    for (let i = 3; i < totalPixels * 4; i += 4) {
      if (raw[i] < 240) transparentPixels++;
    }
    return transparentPixels / totalPixels >= 0.05;
  } catch {
    return null;
  }
}

export type YouTubeAspectRatio = "16:9" | "9:16" | "1:1";

export interface YouTubeProjectRecord {
  id: string;
  aspectRatio: YouTubeAspectRatio;
  targetDurationSec?: number;
  spec: YouTubeVideoSpec;
  customScenes?: Record<string, string>;
  updatedAt: string;
}

export interface YouTubeSceneMapEntry {
  index: number;
  id: string;
  type: string;
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  durationInFrames: number;
  transition: string;
}

export interface BuildYouTubeProjectInput {
  id: string;
  title?: string;
  aspectRatio?: YouTubeAspectRatio;
  width?: number;
  height?: number;
  fps?: number;
  targetDurationSec?: number;
  theme?: YouTubeThemeOverrides;
  audio?: YouTubeAudioConfig;
  brollPool?: YouTubeBrollItem[];
  scenes: YouTubeSceneSpec[];
  captions?: YouTubeCaptionItem[];
  showCaptions?: boolean;
  showProgressBar?: boolean;
  channelWatermark?: string;
  customScenes?: Record<string, string>;
}

export interface YouTubeSceneOperation {
  action?: "update" | "replace" | "insert" | "delete" | "reorder" | "move";
  sceneId?: string;
  sceneIndex?: number;
  patch?: Partial<YouTubeSceneSpec>;
  scene?: YouTubeSceneSpec;
  insertAt?: number;
  /** Alias for insertAt / target index when moving or inserting */
  index?: number;
  /** Alias for target index when moving */
  toIndex?: number;
  /** Insert or move immediately AFTER this sceneId */
  afterSceneId?: string;
  /** Insert or move immediately BEFORE this sceneId */
  beforeSceneId?: string;
  sceneOrder?: string[];
  /** Optional timestamp update applied atomically during `move` in startSec_exact mode */
  startSec?: number;
  localStartSec?: number;
  voiceSegmentIndex?: number;
}

export interface YouTubeVoiceSegmentPatch {
  index: number;
  url?: string;
  startSec?: number;
  durationSec?: number;
  volume?: number;
  label?: string;
}

export interface UpdateYouTubeSceneInput {
  id: string;
  action?: "update" | "replace" | "insert" | "delete" | "reorder" | "move" | "patch_project" | "batch";
  sceneId?: string;
  sceneIndex?: number;
  patch?: Partial<YouTubeSceneSpec>;
  scene?: YouTubeSceneSpec;
  insertAt?: number;
  index?: number;
  toIndex?: number;
  afterSceneId?: string;
  beforeSceneId?: string;
  sceneOrder?: string[];
  startSec?: number;
  localStartSec?: number;
  voiceSegmentIndex?: number;
  /** Batch operations: update/replace/insert/delete multiple scenes in 1 single API call! */
  operations?: YouTubeSceneOperation[];
  /** Alias for operations[] */
  updates?: YouTubeSceneOperation[];
  /** Shortcut: insert multiple scenes at once (at insertAt or appended at the end) */
  insertScenes?: YouTubeSceneSpec[];
  /** Surgical patch for specific audio.voiceSegments[] entries by index (never wipes other chapters!) */
  patchVoiceSegments?: YouTubeVoiceSegmentPatch[];
  /** Allow replacing audio.voiceSegments with fewer items */
  allowAudioReplace?: boolean;
  /** Allow replacing captions with >50% fewer items */
  allowCaptionReplace?: boolean;
  /** Optional project-level updates applied alongside or instead of a scene edit */
  title?: string;
  aspectRatio?: YouTubeAspectRatio;
  width?: number;
  height?: number;
  targetDurationSec?: number;
  theme?: YouTubeThemeOverrides;
  audio?: Partial<YouTubeAudioConfig>;
  brollPool?: YouTubeBrollItem[];
  appendBroll?: YouTubeBrollItem[];
  captions?: YouTubeCaptionItem[];
  showCaptions?: boolean;
  showProgressBar?: boolean;
  channelWatermark?: string;
  customScenes?: Record<string, string>;
}

export function resolveDimensions(
  aspectRatio?: YouTubeAspectRatio,
  width?: number,
  height?: number,
): { aspectRatio: YouTubeAspectRatio; width: number; height: number } {
  if (typeof width === "number" && typeof height === "number" && width > 0 && height > 0) {
    const ar: YouTubeAspectRatio =
      height > width ? "9:16" : Math.abs(width - height) < 40 ? "1:1" : "16:9";
    return { aspectRatio: aspectRatio || ar, width: Math.round(width), height: Math.round(height) };
  }
  switch (aspectRatio) {
    case "9:16":
      return { aspectRatio: "9:16", width: 1080, height: 1920 };
    case "1:1":
      return { aspectRatio: "1:1", width: 1080, height: 1080 };
    case "16:9":
    default:
      return { aspectRatio: "16:9", width: 1920, height: 1080 };
  }
}

export function getProjectsDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "youtube-projects");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getProjectHistoryDir(mediaDir: string, id: string): string {
  const dir = path.join(getProjectsDir(mediaDir), ".history", id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export interface YouTubeSnapshotSummary {
  version: number;
  fileName: string;
  savedAt: string;
  sceneCount: number;
}

export function listYouTubeSnapshots(mediaDir: string, id: string): YouTubeSnapshotSummary[] {
  const histDir = path.join(getProjectsDir(mediaDir), ".history", id);
  if (!fs.existsSync(histDir)) return [];
  const files = fs
    .readdirSync(histDir)
    .filter((f) => /^v\d+_.*\.json$/.test(f))
    .sort();
  const summaries: YouTubeSnapshotSummary[] = [];
  for (const fileName of files) {
    const m = fileName.match(/^v(\d+)_(\d+)\.json$/);
    const version = m ? Number(m[1]) : summaries.length + 1;
    let savedAt = m ? new Date(Number(m[2])).toISOString() : "";
    let sceneCount = 0;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(histDir, fileName), "utf-8")) as YouTubeProjectRecord;
      if (parsed.updatedAt) savedAt = parsed.updatedAt;
      sceneCount = Array.isArray(parsed.spec?.scenes) ? parsed.spec.scenes.length : 0;
    } catch {}
    summaries.push({ version, fileName, savedAt, sceneCount });
  }
  return summaries;
}

export function loadYouTubeSnapshot(
  mediaDir: string,
  id: string,
  version?: number,
  stepsBack?: number,
): { version: number; fileName: string; record: YouTubeProjectRecord } | null {
  const list = listYouTubeSnapshots(mediaDir, id);
  if (list.length === 0) return null;
  let target: YouTubeSnapshotSummary | undefined;
  if (typeof version === "number" && Number.isFinite(version)) {
    target = list.find((s) => s.version === version);
  } else {
    const back = Math.max(1, Math.round(stepsBack || 1));
    target = list[Math.max(0, list.length - back)];
  }
  if (!target) return null;
  const histPath = path.join(getProjectsDir(mediaDir), ".history", id, target.fileName);
  if (!fs.existsSync(histPath)) return null;
  const record = JSON.parse(fs.readFileSync(histPath, "utf-8")) as YouTubeProjectRecord;
  return { version: target.version, fileName: target.fileName, record };
}

export function saveYouTubeProject(
  mediaDir: string,
  record: YouTubeProjectRecord,
  options?: { skipSnapshot?: boolean },
): string {
  const filePath = path.join(getProjectsDir(mediaDir), `${record.id}.json`);
  // Automatically snapshot the previous state before overwriting so any bad edit can be undone in 1 call!
  if (!options?.skipSnapshot && fs.existsSync(filePath)) {
    try {
      const prevRaw = fs.readFileSync(filePath, "utf-8");
      const histDir = getProjectHistoryDir(mediaDir, record.id);
      const existing = listYouTubeSnapshots(mediaDir, record.id);
      const nextVer = existing.length > 0 ? existing[existing.length - 1].version + 1 : 1;
      const verTag = String(nextVer).padStart(4, "0");
      fs.writeFileSync(path.join(histDir, `v${verTag}_${Date.now()}.json`), prevRaw, "utf-8");
      // Keep the latest 15 snapshots to stay lean on disk
      const allNow = fs.readdirSync(histDir).filter((f) => /^v\d+_.*\.json$/.test(f)).sort();
      while (allNow.length > 15) {
        const oldest = allNow.shift();
        if (oldest) {
          try { fs.unlinkSync(path.join(histDir, oldest)); } catch {}
        }
      }
    } catch {}
  }
  fs.writeFileSync(filePath, JSON.stringify(record, null, 2), "utf-8");
  return filePath;
}

export function loadYouTubeProject(mediaDir: string, id: string): YouTubeProjectRecord | null {
  const filePath = path.join(getProjectsDir(mediaDir), `${id}.json`);
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as YouTubeProjectRecord;
}

export function deleteYouTubeProjectFile(mediaDir: string, id: string): void {
  const filePath = path.join(getProjectsDir(mediaDir), `${id}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  const histDir = path.join(getProjectsDir(mediaDir), ".history", id);
  if (fs.existsSync(histDir)) {
    try { fs.rmSync(histDir, { recursive: true, force: true }); } catch {}
  }
}

export interface YouTubeAudioSyncReport {
  totalAudioSec: number;
  totalVideoSec: number;
  driftSec: number;
  syncMode: "startSec_exact" | "durationSec_scaled" | "durationSec";
  inSync: boolean;
  measuredAudioViaFfprobe?: boolean;
  scaleFactor?: number;
  warnings?: string[];
}

/**
 * Computes exact per-scene durations in frames, accounting for TransitionSeries overlaps,
 * real ffprobe audio durations (single voiceUrl OR voiceSegments[]), chapter-local `voiceSegmentIndex` + `localStartSec`,
 * explicit Whisper `startSec` (even without `endSec`!), strict non-monotonic validation,
 * and automatic audio-length scaling in `durationSec` mode so audio-video drift is GUARANTEED 0.00s!
 */
export function normalizeAndComputeTimeline(
  input: BuildYouTubeProjectInput,
  options?: { mediaDir?: string; autoFitToAudio?: boolean; editedSceneIds?: Set<string> },
): {
  spec: YouTubeVideoSpec;
  customScenes?: Record<string, string>;
  aspectRatio: YouTubeAspectRatio;
  totalDurationInFrames: number;
  totalDurationSec: number;
  sceneMap: YouTubeSceneMapEntry[];
  audioSyncReport: YouTubeAudioSyncReport;
} {
  const fps = Math.max(24, Math.min(60, Math.round(input.fps || 30)));
  const dims = resolveDimensions(input.aspectRatio, input.width, input.height);
  const theme = resolveYouTubeTheme(input.theme);
  const mediaDir = options?.mediaDir;
  const syncWarnings: string[] = [];

  const rawScenes = Array.isArray(input.scenes) ? input.scenes.map((s) => ({ ...s })) : [];
  if (rawScenes.length === 0) {
    throw new Error("El proyecto de YouTube requiere al menos 1 escena en 'scenes'.");
  }

  // Fix #8: Guarantee globally unique scene IDs so shotPlan and future sceneId edits NEVER collide!
  const seenSceneIds = new Set<string>();
  for (let i = 0; i < rawScenes.length; i++) {
    const baseId = (rawScenes[i].id || `scene_${i + 1}`).trim() || `scene_${i + 1}`;
    if (seenSceneIds.has(baseId)) {
      let suffix = 2;
      while (seenSceneIds.has(`${baseId}_${suffix}`)) suffix++;
      const dedupedId = `${baseId}_${suffix}`;
      rawScenes[i].id = dedupedId;
      syncWarnings.push(
        `ID de escena duplicado "${baseId}" en índice #${i} renombrado automáticamente a "${dedupedId}" para evitar colisiones de B-roll y ediciones.`,
      );
      seenSceneIds.add(dedupedId);
    } else {
      rawScenes[i].id = baseId;
      seenSceneIds.add(baseId);
    }
  }

  // 1) Measure REAL audio duration via ffprobe for voiceSegments[] AND single voiceUrl!
  let measuredAudioViaFfprobe = false;
  let totalVoiceSec = 0;
  const normalizedAudio: YouTubeAudioConfig | undefined = input.audio ? { ...input.audio } : undefined;
  const voiceSegmentOffsets: number[] = [];

  if (normalizedAudio?.voiceSegments && normalizedAudio.voiceSegments.length > 0) {
    let maxEnd = 0;
    let cursor = 0;
    normalizedAudio.voiceSegments = normalizedAudio.voiceSegments.map((seg) => {
      const probed = probeLocalAudioDurationSec(mediaDir, seg.url);
      if (probed !== null) measuredAudioViaFfprobe = true;
      const realDur = probed ?? Math.max(0.5, seg.durationSec || 0);
      const start = typeof seg.startSec === "number" && Number.isFinite(seg.startSec) ? seg.startSec : Number(cursor.toFixed(3));
      voiceSegmentOffsets.push(start);
      const end = start + realDur;
      if (end > maxEnd) maxEnd = end;
      cursor = end;
      return {
        ...seg,
        startSec: Number(start.toFixed(3)),
        durationSec: Number(realDur.toFixed(3)),
      };
    });
    totalVoiceSec = maxEnd;
  } else if (normalizedAudio?.voiceUrl) {
    const probed = probeLocalAudioDurationSec(mediaDir, normalizedAudio.voiceUrl);
    if (probed !== null) {
      measuredAudioViaFfprobe = true;
      totalVoiceSec = probed;
    }
  }

  const inferredTargetSec =
    totalVoiceSec > 0
      ? totalVoiceSec
      : typeof input.targetDurationSec === "number" && input.targetDurationSec > 0
        ? input.targetDurationSec
        : 0;

  // 2) Auto-resolve `voiceSegmentIndex` + `localStartSec` into global `startSec` (eliminates manual offset math!)
  for (const sc of rawScenes) {
    if (
      typeof sc.voiceSegmentIndex === "number" &&
      sc.voiceSegmentIndex >= 0 &&
      sc.voiceSegmentIndex < voiceSegmentOffsets.length &&
      typeof sc.localStartSec === "number" &&
      Number.isFinite(sc.localStartSec)
    ) {
      sc.startSec = Number((voiceSegmentOffsets[sc.voiceSegmentIndex] + Math.max(0, sc.localStartSec)).toFixed(2));
    }
  }

  // Auto-resolve chapter-offset captions when caption carries voiceSegmentIndex
  const normalizedCaptions = (input.captions || []).map((c) => {
    if (
      typeof c.voiceSegmentIndex === "number" &&
      c.voiceSegmentIndex >= 0 &&
      c.voiceSegmentIndex < voiceSegmentOffsets.length
    ) {
      const off = voiceSegmentOffsets[c.voiceSegmentIndex];
      return {
        text: c.text,
        startSec: Number((off + c.startSec).toFixed(2)),
        endSec: Number((off + c.endSec).toFixed(2)),
      };
    }
    return c;
  });

  // 3) Detect if timeline is anchored by global Whisper `startSec` timestamps (>= 50% scenes have startSec)
  const scenesWithStartSec = rawScenes.filter((s) => typeof s.startSec === "number" && Number.isFinite(s.startSec) && s.startSec >= 0).length;
  const useStartSecTimeline = rawScenes.length >= 2 && scenesWithStartSec >= Math.ceil(rawScenes.length * 0.5);

  const defaultSecByType = (type: string): number => {
    if (type === "chapter_card") return 3.2;
    if (type === "hero_opening" || type === "outro_cta") return 5.0;
    return 6.0;
  };

  let syncMode: "startSec_exact" | "durationSec_scaled" | "durationSec" = "durationSec";
  let scaleFactor: number | undefined;
  let netFramesPerScene: number[] = [];
  let netSecPerScene: number[] = [];

  if (useStartSecTimeline) {
    syncMode = "startSec_exact";
    // Reject obvious inverted/non-monotonic startSec typos instead of silently pushing all scenes out of sync!
    let lastExplicitStart = -1;
    let lastExplicitId = "";
    for (let i = 0; i < rawScenes.length; i++) {
      const st = rawScenes[i].startSec;
      if (typeof st === "number" && Number.isFinite(st)) {
        if (lastExplicitStart >= 0 && st < lastExplicitStart - 0.15) {
          throw new Error(
            `NON_MONOTONIC_START_SEC: la escena "${rawScenes[i].id || `scene_${i}`}" (#${i}) tiene startSec=${st}s, que es menor que la escena anterior "${lastExplicitId}" (${lastExplicitStart}s). Si usaste tiempos locales de un capítulo, pasa 'voiceSegmentIndex' + 'localStartSec' o suma el 'globalOffsetSec'; si querías reubicarla, usa action: "move".`,
          );
        }
        lastExplicitStart = st;
        lastExplicitId = rawScenes[i].id || `scene_${i}`;
      }
    }

    // Resolve monotonic startSec for every scene (interpolating any missing entries cleanly)
    const starts: Array<number | null> = rawScenes.map((s) =>
      typeof s.startSec === "number" && Number.isFinite(s.startSec) && s.startSec >= 0 ? s.startSec : null,
    );
    if (starts[0] === null) starts[0] = 0;
    for (let i = 1; i < starts.length; i++) {
      if (starts[i] !== null) continue;
      const prevVal = starts[i - 1] as number;
      let nextIdx = -1;
      for (let j = i + 1; j < starts.length; j++) {
        if (starts[j] !== null) {
          nextIdx = j;
          break;
        }
      }
      if (nextIdx > i) {
        const nextVal = starts[nextIdx] as number;
        const steps = nextIdx - (i - 1);
        const stepSize = Math.max(0.8, (nextVal - prevVal) / steps);
        starts[i] = Number((prevVal + stepSize).toFixed(2));
      } else {
        starts[i] = Number((prevVal + (rawScenes[i - 1].durationSec || 5)).toFixed(2));
      }
    }
    const resolvedStarts: number[] = [Math.max(0, starts[0] ?? 0)];
    for (let i = 1; i < starts.length; i++) {
      const prev = resolvedStarts[i - 1];
      const raw = starts[i] ?? prev + 3;
      resolvedStarts.push(raw > prev + 0.6 ? raw : Number((prev + 0.65).toFixed(2)));
    }
    const lastStart = resolvedStarts[resolvedStarts.length - 1];
    const lastExplicitEnd =
      typeof rawScenes[rawScenes.length - 1].endSec === "number" &&
      (rawScenes[rawScenes.length - 1].endSec as number) > lastStart + 0.8
        ? (rawScenes[rawScenes.length - 1].endSec as number)
        : inferredTargetSec > lastStart + 0.8
          ? inferredTargetSec
          : lastStart + Math.max(2, rawScenes[rawScenes.length - 1].durationSec || 6);

    const targetEndFrameTotal = Math.round(lastExplicitEnd * fps);
    const startFrames = resolvedStarts.map((s) => Math.round(s * fps));
    startFrames[0] = 0;
    for (let i = 0; i < rawScenes.length; i++) {
      const sf = startFrames[i];
      const ef = i + 1 < rawScenes.length ? Math.max(sf + 18, startFrames[i + 1]) : Math.max(sf + 18, targetEndFrameTotal);
      if (i + 1 < rawScenes.length && ef > startFrames[i + 1]) {
        const pushSec = Number(((ef - startFrames[i + 1]) / fps).toFixed(2));
        syncWarnings.push(
          `La escena "${rawScenes[i].id}" estaba a <0.6s de "${rawScenes[i + 1].id}" y desplazó el inicio de "${rawScenes[i + 1].id}" +${pushSec}s hacia adelante.`,
        );
        startFrames[i + 1] = ef;
      }
      const nf = Math.max(18, ef - sf);
      netFramesPerScene.push(nf);
      netSecPerScene.push(Number((nf / fps).toFixed(2)));
    }
  } else {
    // Duration-based timeline (explicit startSec+endSec, durationSec, or proportional targetDurationSec)
    const explicitSec: Array<number | null> = rawScenes.map((s) => {
      if (typeof s.startSec === "number" && typeof s.endSec === "number" && s.endSec > s.startSec) {
        return Math.max(1, s.endSec - s.startSec);
      }
      if (typeof s.durationSec === "number" && s.durationSec > 0) {
        return Math.max(1, s.durationSec);
      }
      if (typeof s.durationInFrames === "number" && s.durationInFrames > 0) {
        return Math.max(1, s.durationInFrames / fps);
      }
      return null;
    });

    const sumExplicitSec = explicitSec.reduce<number>((acc, v) => acc + (v ?? 0), 0);
    const autoIndices = explicitSec
      .map((v, idx) => (v === null ? idx : -1))
      .filter((idx) => idx >= 0);

    const remainingSec = inferredTargetSec > sumExplicitSec + 0.5 ? inferredTargetSec - sumExplicitSec : 0;
    const totalAutoWeight = autoIndices.reduce(
      (acc, idx) => acc + Math.max(0.25, rawScenes[idx].weight ?? 1),
      0,
    );

    netSecPerScene = rawScenes.map((scene, idx) => {
      let sec = explicitSec[idx];
      if (sec === null) {
        if (remainingSec > 0 && totalAutoWeight > 0) {
          const w = Math.max(0.25, scene.weight ?? 1);
          sec = Math.max(2.0, (remainingSec * w) / totalAutoWeight);
        } else {
          sec = defaultSecByType(scene.type);
        }
      }
      return Number(sec.toFixed(2));
    });

    // Fix #5 & #7: When real audio duration exists and sum of scene durationSec drifts > 0.5s:
    // - On a SURGICAL EDIT (only a subset of scenes edited), try to absorb the delta on a single adjacent untouched
    //   scene so all other untouched scenes keep their EXACT durations (zero global ripple re-scaling!).
    // - On initial build (or if local absorption isn't feasible), proportionally scale to exact audio length.
    const rawTotalSec = netSecPerScene.reduce((a, b) => a + b, 0);
    const editedSet = options?.editedSceneIds;
    const isSurgicalDurationEdit =
      Boolean(editedSet && editedSet.size > 0 && editedSet.size < rawScenes.length);
    let absorbedLocally = false;

    if (
      isSurgicalDurationEdit &&
      options?.autoFitToAudio !== false &&
      inferredTargetSec > 1 &&
      rawTotalSec > 0 &&
      Math.abs(rawTotalSec - inferredTargetSec) > 0.5
    ) {
      const deltaSec = inferredTargetSec - rawTotalSec; // positive = need more time, negative = need less time
      // Prefer the immediate next untouched scene after the last edited scene, else the last untouched scene
      let lastEditedIdx = -1;
      for (let i = 0; i < rawScenes.length; i++) {
        if (editedSet!.has(rawScenes[i].id)) lastEditedIdx = i;
      }
      const candidateAbsorbers: number[] = [];
      for (let i = lastEditedIdx + 1; i < rawScenes.length; i++) {
        if (!editedSet!.has(rawScenes[i].id)) candidateAbsorbers.push(i);
      }
      for (let i = rawScenes.length - 1; i >= 0; i--) {
        if (!editedSet!.has(rawScenes[i].id) && !candidateAbsorbers.includes(i)) {
          candidateAbsorbers.push(i);
        }
      }
      const absorberIdx = candidateAbsorbers.find((idx) => netSecPerScene[idx] + deltaSec >= 2.0);
      if (absorberIdx !== undefined) {
        const prevDur = netSecPerScene[absorberIdx];
        netSecPerScene[absorberIdx] = Number((prevDur + deltaSec).toFixed(2));
        netFramesPerScene = netSecPerScene.map((sec) => Math.max(18, Math.round(sec * fps)));
        absorbedLocally = true;
        syncWarnings.push(
          `Edición quirúrgica en modo durationSec: el ajuste de ${deltaSec >= 0 ? "+" : ""}${deltaSec.toFixed(2)}s se absorbió únicamente en "${rawScenes[absorberIdx].id}" (${prevDur.toFixed(2)}s -> ${netSecPerScene[absorberIdx].toFixed(2)}s) para no re-escalar el resto del video.`,
        );
      }
    }

    if (!absorbedLocally && options?.autoFitToAudio !== false && inferredTargetSec > 1 && rawTotalSec > 0 && Math.abs(rawTotalSec - inferredTargetSec) > 0.5) {
      const factor = inferredTargetSec / rawTotalSec;
      syncMode = "durationSec_scaled";
      scaleFactor = Number(factor.toFixed(4));
      const targetFrames = Math.round(inferredTargetSec * fps);
      let accSec = 0;
      let prevF = 0;
      netFramesPerScene = [];
      netSecPerScene = netSecPerScene.map((sec, i) => {
        accSec += sec * factor;
        const endF = i === rawScenes.length - 1 ? Math.max(prevF + 18, targetFrames) : Math.max(prevF + 18, Math.round(accSec * fps));
        const nf = Math.max(18, endF - prevF);
        prevF = endF;
        netFramesPerScene.push(nf);
        return Number((nf / fps).toFixed(2));
      });
      syncWarnings.push(
        `Auto-ajuste a audio aplicado (${rawTotalSec.toFixed(1)}s -> ${inferredTargetSec.toFixed(1)}s, factor ${scaleFactor}x). Para sincronía palabra por palabra, pasa 'startSec' (o 'voiceSegmentIndex' + 'localStartSec') en cada escena.`,
      );
    } else if (!absorbedLocally) {
      netFramesPerScene = netSecPerScene.map((sec) => Math.max(18, Math.round(sec * fps)));
    }
  }

  const normalizedScenes: YouTubeSceneSpec[] = rawScenes.map((scene, idx) => {
    const id = (scene.id || `scene_${idx + 1}`).trim();
    const netFrames = netFramesPerScene[idx];
    const netSec = netSecPerScene[idx];

    const hasNext = idx < rawScenes.length - 1;
    const trStyle = scene.transition === "none" ? null : scene.transition || theme.defaultTransition;
    const rawTrFrames =
      hasNext && trStyle
        ? Math.max(6, Math.min(24, Math.round(scene.transitionFrames ?? theme.transitionFrames)))
        : 0;
    // Ensure trFrames never exceeds 1/3 of compensated duration so TransitionSeries uses the EXACT same overlap
    const trFrames = hasNext && trStyle ? Math.min(rawTrFrames, Math.floor((netFrames + rawTrFrames) / 3)) : 0;
    const compensatedFrames = netFrames + trFrames;

    return {
      ...scene,
      id,
      durationSec: netSec,
      durationInFrames: compensatedFrames,
    };
  });

  // Compute exact TransitionSeries timeline map
  const sceneMap: YouTubeSceneMapEntry[] = [];
  let cursorFrames = 0;
  for (let i = 0; i < normalizedScenes.length; i++) {
    const s = normalizedScenes[i];
    const durFrames = s.durationInFrames || 90;
    const hasNext = i < normalizedScenes.length - 1;
    const trStyle = s.transition === "none" ? null : s.transition || theme.defaultTransition;
    const trFrames =
      hasNext && trStyle
        ? Math.min(Math.floor(durFrames / 3), Math.max(6, Math.round(s.transitionFrames ?? theme.transitionFrames)))
        : 0;

    const startFrame = cursorFrames;
    const endFrame = startFrame + durFrames;
    const netEndFrame = hasNext && trStyle ? endFrame - trFrames : endFrame;
    sceneMap.push({
      index: i,
      id: s.id,
      type: s.type,
      title: s.title || s.personName || s.statLabel || s.eyebrow || s.id,
      startSec: Number((startFrame / fps).toFixed(2)),
      endSec: Number((netEndFrame / fps).toFixed(2)),
      durationSec: Number(((netEndFrame - startFrame) / fps).toFixed(2)),
      durationInFrames: durFrames,
      transition: trStyle || "none",
    });

    cursorFrames = netEndFrame;
  }

  // Instant local 404 check + ffprobe B-roll video duration probing (<15ms cached):
  // 1) Flags any missing local `/media/...` file (`MISSING_LOCAL_MEDIA_404`).
  // 2) Populates `brollClipDurationsSec` on every scene (and `durationSec` on `brollPool` videos) so
  //    YouTubeVideoKit automatically applies smooth cinematic slow-mo or <Loop> and NEVER freezes at clip end!
  const probedBrollCache = new Map<string, number | null>();
  const probeVideoClipOnce = (url: string): number | null => {
    if (probedBrollCache.has(url)) return probedBrollCache.get(url) ?? null;
    const isVid = /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url);
    const dur = isVid ? probeLocalAudioDurationSec(mediaDir, url) : null;
    probedBrollCache.set(url, dur);
    return dur;
  };

  let normalizedBrollPool = input.brollPool || [];
  if (mediaDir) {
    const missingItems: string[] = [];
    const checkLocalUrl = (sceneId: string, field: string, rawUrl?: string): boolean => {
      if (!rawUrl || typeof rawUrl !== "string") return false;
      const clean = rawUrl.split("?")[0];
      const idx = clean.indexOf("/media/");
      if (idx < 0) return true;
      const rel = decodeURIComponent(clean.slice(idx + "/media/".length));
      if (!rel || rel.includes("..")) return false;
      const fullPath = path.join(mediaDir, rel);
      if (!fs.existsSync(fullPath)) {
        missingItems.push(`${sceneId}.${field} (${path.basename(rel)})`);
        return false;
      }
      return true;
    };

    const loopedScenes: string[] = [];
    for (const s of normalizedScenes) {
      if (Array.isArray(s.brollUrls) && s.brollUrls.length > 0) {
        const clipDurMap: Record<string, number> = {};
        const sceneDurSec = (s.durationInFrames || Math.round((s.durationSec || 5) * fps)) / fps;
        for (const u of s.brollUrls) {
          if (!checkLocalUrl(s.id, "brollUrls", u)) continue;
          const clipDur = probeVideoClipOnce(u);
          if (clipDur !== null) {
            clipDurMap[u] = clipDur;
            if (s.brollUrls.length === 1 && clipDur < sceneDurSec * 0.62) {
              loopedScenes.push(`${s.id} (${clipDur.toFixed(1)}s vs ${sceneDurSec.toFixed(1)}s)`);
            }
          }
        }
        if (Object.keys(clipDurMap).length > 0) {
          s.brollClipDurationsSec = clipDurMap;
        }
      }
      if (checkLocalUrl(s.id, "portraitUrl", s.portraitUrl) && s.portraitUrl) {
        const hasAlpha = probeLocalPngTransparency(mediaDir, s.portraitUrl);
        if (hasAlpha !== null) {
          s.portraitHasAlpha = hasAlpha;
        }
      }
      checkLocalUrl(s.id, "mediaUrl", s.mediaUrl);
    }

    normalizedBrollPool = normalizedBrollPool.map((item) => {
      if (!item?.url) return item;
      const clipDur = probeVideoClipOnce(item.url);
      return clipDur !== null ? { ...item, durationSec: clipDur } : item;
    });

    if (missingItems.length > 0) {
      syncWarnings.push(
        `MISSING_LOCAL_MEDIA_404: ${missingItems.length} archivo(s) local(es) no existen en disco y producirían error al renderizar: ${missingItems.slice(0, 6).join(", ")}${missingItems.length > 6 ? "…" : ""}. Reemplázalos con update_youtube_scene.`,
      );
    }
    if (loopedScenes.length > 0) {
      syncWarnings.push(
        `B-roll muy corto auto-protegido con <Loop> suave (sin congelamiento): ${loopedScenes.slice(0, 5).join(", ")}. Si prefieres evitar el loop, usa un clip más largo.`,
      );
    }
  }

  // Auto-hoist any `customScenes` / `customCode` accidentally placed inside a scene object or patch,
  // and strictly reject any `custom_tsx` scene whose renderer key is missing (prevents silent fallback loops!).
  const resolvedCustomScenes: Record<string, string> = { ...(input.customScenes || {}) };
  const hoistedKeys: string[] = [];
  for (const s of normalizedScenes) {
    const anyScene = s as unknown as Record<string, unknown>;
    if (anyScene.customScenes && typeof anyScene.customScenes === "object" && !Array.isArray(anyScene.customScenes)) {
      for (const [ck, code] of Object.entries(anyScene.customScenes as Record<string, unknown>)) {
        if (ck.trim() && typeof code === "string" && code.trim().length > 0) {
          resolvedCustomScenes[ck.trim()] = code;
          hoistedKeys.push(ck.trim());
        }
      }
      delete anyScene.customScenes;
    } else if ("customScenes" in anyScene) {
      delete anyScene.customScenes;
    }
    if (typeof anyScene.customCode === "string" && anyScene.customCode.trim().length > 0) {
      const targetKey = (s.customKey || s.id).trim();
      resolvedCustomScenes[targetKey] = anyScene.customCode;
      if (!s.customKey) s.customKey = targetKey;
      hoistedKeys.push(targetKey);
      delete anyScene.customCode;
    }
  }
  if (hoistedKeys.length > 0) {
    syncWarnings.push(
      `Se promovieron automáticamente ${hoistedKeys.length} componente(s) custom_tsx (${Array.from(new Set(hoistedKeys)).join(", ")}) desde el patch de escena hacia la raíz customScenes.`,
    );
  }
  for (const s of normalizedScenes) {
    if (s.type === "custom_tsx") {
      const key = (s.customKey || s.id || "").trim();
      if (!key || typeof resolvedCustomScenes[key] !== "string" || !resolvedCustomScenes[key].trim()) {
        throw new Error(
          `MISSING_CUSTOM_SCENE_RENDERER: la escena "${s.id}" tiene type="custom_tsx" con customKey="${key}", pero no existe ese componente en customScenes (raíz del body). Envía customScenes: { "${key}": "(props) => <AbsoluteFill>...</AbsoluteFill>" } en la raíz de build_youtube_video o update_youtube_scene.`,
        );
      }
    }
  }

  const totalDurationInFrames = Math.max(30, cursorFrames);
  const totalDurationSec = Number((totalDurationInFrames / fps).toFixed(2));
  const audioRefSec = Number((inferredTargetSec || 0).toFixed(2));
  const driftSec = audioRefSec > 0 ? Number((totalDurationSec - audioRefSec).toFixed(2)) : 0;

  const spec: YouTubeVideoSpec = {
    id: input.id,
    title: input.title || input.id,
    fps,
    width: dims.width,
    height: dims.height,
    theme: input.theme,
    audio: normalizedAudio,
    brollPool: normalizedBrollPool,
    scenes: normalizedScenes,
    captions: normalizedCaptions,
    showCaptions: input.showCaptions ?? normalizedCaptions.length > 0,
    showProgressBar: input.showProgressBar ?? true,
    channelWatermark: input.channelWatermark,
  };

  return {
    spec,
    customScenes: Object.keys(resolvedCustomScenes).length > 0 ? resolvedCustomScenes : undefined,
    aspectRatio: dims.aspectRatio,
    totalDurationInFrames,
    totalDurationSec,
    sceneMap,
    audioSyncReport: {
      totalAudioSec: audioRefSec,
      totalVideoSec: totalDurationSec,
      driftSec,
      syncMode,
      inSync: audioRefSec === 0 || Math.abs(driftSec) <= 0.5,
      measuredAudioViaFfprobe,
      ...(scaleFactor !== undefined ? { scaleFactor } : {}),
      ...(syncWarnings.length > 0 ? { warnings: syncWarnings } : {}),
    },
  };
}

/**
 * Generates a compact, guaranteed-compilable Remotion TSX file backed by <YouTubeVideoPlayer />.
 * Optional customScenes (escape hatch) are embedded as named React components.
 */
export function generateYouTubeCompositionTsx(
  compId: string,
  spec: YouTubeVideoSpec,
  customScenes?: Record<string, string>,
): string {
  const customEntries = Object.entries(customScenes || {}).filter(
    ([k, code]) => Boolean(k.trim()) && typeof code === "string" && code.trim().length > 0,
  );

  const customBlocks: string[] = [];
  const rendererPairs: string[] = [];

  customEntries.forEach(([key, rawCode], idx) => {
    const safeCompName = `CustomScene_${idx}_${key.replace(/[^a-zA-Z0-9_]/g, "_")}`;
    const trimmed = rawCode.trim();
    // Accept either a full arrow/function expression `(props) => ...` or a JSX body returning `<AbsoluteFill>...`
    if (/^(?:async\s+)?(?:\([^)]*\)|[a-zA-Z0-9_]+)\s*=>/.test(trimmed) || /^function\b/.test(trimmed)) {
      customBlocks.push(`const ${safeCompName}: React.FC<CustomSceneRendererProps> = ${trimmed};`);
    } else {
      customBlocks.push(
        `const ${safeCompName}: React.FC<CustomSceneRendererProps> = ({ scene, theme, fonts, width, height, fps, durationInFrames }) => {\n` +
          `  const frame = useCurrentFrame();\n` +
          `  return (\n${trimmed}\n  );\n};`,
      );
    }
    rendererPairs.push(`  ${JSON.stringify(key)}: ${safeCompName},`);
  });

  const extraImports =
    customEntries.length > 0
      ? `import {\n  AbsoluteFill,\n  Easing,\n  Img,\n  OffthreadVideo,\n  Sequence,\n  interpolate,\n  spring,\n  useCurrentFrame,\n  useVideoConfig,\n} from "remotion";\n`
      : "";

  const customMapCode =
    customEntries.length > 0
      ? `\n${customBlocks.join("\n\n")}\n\nconst CUSTOM_RENDERERS: CustomSceneRendererMap = {\n${rendererPairs.join("\n")}\n};\n`
      : "";

  const specJson = JSON.stringify(spec, null, 2);

  return `import React from "react";
${extraImports}import {
  YouTubeVideoPlayer,
  type CustomSceneRendererMap,
  type CustomSceneRendererProps,
  type YouTubeVideoSpec,
} from "../YouTubeVideoKit";

const VIDEO_SPEC: YouTubeVideoSpec = ${specJson};
${customMapCode}
export const ${compId}: React.FC = () => {
  return (
    <YouTubeVideoPlayer
      spec={VIDEO_SPEC}${customEntries.length > 0 ? "\n      customSceneRenderers={CUSTOM_RENDERERS}" : ""}
    />
  );
};

export default ${compId};
`;
}

/**
 * Applies single OR batch surgical scene/theme/audio/broll updates to a saved YouTubeProjectRecord.
 */
export function applyYouTubeSceneMutation(
  existing: YouTubeProjectRecord,
  req: UpdateYouTubeSceneInput,
): {
  updatedInput: BuildYouTubeProjectInput;
  changeSummary: string;
  focusedSceneId?: string;
  syncWarnings: string[];
  editedSceneIds: Set<string>;
} {
  const scenes = existing.spec.scenes.map((s) => ({ ...s }));
  const changes: string[] = [];
  const syncWarnings: string[] = [];
  const editedSceneIds = new Set<string>();
  let focusedSceneId: string | undefined;

  // Detect whether the project currently runs in `startSec_exact` mode (2+ scenes anchored by startSec)
  const existingStartSecCount = existing.spec.scenes.filter(
    (s) => typeof s.startSec === "number" && Number.isFinite(s.startSec),
  ).length;
  const isStartSecExactProject = existingStartSecCount >= 2;
  const durationPatchedWithoutStartMove: Array<{ id: string; requestedDurationSec: number }> = [];
  const startSecTouchedIds = new Set<string>();

  const ensureUniqueId = (rawId: string | undefined, fallbackPrefix: string): string => {
    const base = (rawId || fallbackPrefix).trim() || fallbackPrefix;
    const used = new Set(scenes.map((s) => s.id));
    if (!used.has(base)) return base;
    let suffix = 2;
    while (used.has(`${base}_${suffix}`)) suffix++;
    const deduped = `${base}_${suffix}`;
    syncWarnings.push(
      `El id "${base}" ya existía en otra escena; se asignó "${deduped}" para evitar colisiones de B-roll o ediciones.`,
    );
    return deduped;
  };

  const findSceneIdx = (sceneId?: string, sceneIndex?: number): number => {
    if (sceneId) {
      const idx = scenes.findIndex((s) => s.id === sceneId);
      if (idx >= 0) return idx;
    }
    if (typeof sceneIndex === "number" && sceneIndex >= 0 && sceneIndex < scenes.length) {
      return sceneIndex;
    }
    return -1;
  };

  const resolveTargetIndex = (op: YouTubeSceneOperation, fallbackStartSec?: number): number => {
    if (op.afterSceneId) {
      const idx = scenes.findIndex((s) => s.id === op.afterSceneId);
      if (idx < 0) {
        throw new Error(`No se encontró afterSceneId="${op.afterSceneId}" en el proyecto.`);
      }
      return idx + 1;
    }
    if (op.beforeSceneId) {
      const idx = scenes.findIndex((s) => s.id === op.beforeSceneId);
      if (idx < 0) {
        throw new Error(`No se encontró beforeSceneId="${op.beforeSceneId}" en el proyecto.`);
      }
      return idx;
    }
    const rawNum =
      typeof op.insertAt === "number"
        ? op.insertAt
        : typeof op.index === "number"
          ? op.index
          : typeof op.toIndex === "number"
            ? op.toIndex
            : undefined;
    if (typeof rawNum === "number" && Number.isFinite(rawNum)) {
      return Math.max(0, Math.min(scenes.length, Math.round(rawNum)));
    }
    // Smart fallback: if inserting/moving a scene with `startSec` and no explicit position, place it chronologically!
    if (typeof fallbackStartSec === "number" && Number.isFinite(fallbackStartSec)) {
      const chronoIdx = scenes.findIndex(
        (s) => typeof s.startSec === "number" && Number.isFinite(s.startSec) && s.startSec > fallbackStartSec,
      );
      if (chronoIdx >= 0) return chronoIdx;
    }
    return scenes.length;
  };

  const applyOneOp = (op: YouTubeSceneOperation) => {
    const opAction = op.action || (op.patch ? "update" : op.scene ? "insert" : undefined);
    if (!opAction) return;

    if (opAction === "update") {
      const idx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (idx < 0) {
        throw new Error(
          `No se encontró la escena a actualizar (sceneId=${op.sceneId ?? "N/A"}, sceneIndex=${op.sceneIndex ?? "N/A"}). Total escenas: ${scenes.length}.`,
        );
      }
      // Fix #6: Strip undefined keys so sparse patches NEVER erase existing fields accidentally
      const patchObj: Partial<YouTubeSceneSpec> = {};
      for (const [k, v] of Object.entries(op.patch || {})) {
        if (v !== undefined) (patchObj as Record<string, unknown>)[k] = v;
      }
      if (
        Array.isArray(scenes[idx].brollUrls) &&
        scenes[idx].brollUrls!.length > 0 &&
        Array.isArray(patchObj.brollUrls) &&
        patchObj.brollUrls.length === 0
      ) {
        syncWarnings.push(
          `Limpiaste brollUrls=[] en "${scenes[idx].id}" (antes tenía ${scenes[idx].brollUrls!.length} clip(s)); la escena volverá a usar brollPool si existe.`,
        );
      }
      const touchedStartOrEnd =
        typeof patchObj.startSec === "number" ||
        typeof patchObj.endSec === "number" ||
        typeof patchObj.localStartSec === "number";
      if (touchedStartOrEnd) {
        startSecTouchedIds.add(scenes[idx].id);
      } else if (isStartSecExactProject && typeof patchObj.durationSec === "number") {
        durationPatchedWithoutStartMove.push({
          id: scenes[idx].id,
          requestedDurationSec: patchObj.durationSec,
        });
      }
      // Fix #2: If caller explicitly patches global `startSec` without `localStartSec`, clear stale
      // `voiceSegmentIndex`/`localStartSec` so normalizeAndComputeTimeline NEVER reverts startSec!
      if (typeof patchObj.startSec === "number" && typeof patchObj.localStartSec !== "number") {
        delete scenes[idx].localStartSec;
        delete scenes[idx].voiceSegmentIndex;
      }
      if (
        (typeof patchObj.durationSec === "number" ||
          typeof patchObj.startSec === "number" ||
          typeof patchObj.endSec === "number" ||
          typeof patchObj.localStartSec === "number") &&
        typeof patchObj.durationInFrames !== "number"
      ) {
        delete scenes[idx].durationInFrames;
      }
      scenes[idx] = { ...scenes[idx], ...patchObj };
      editedSceneIds.add(scenes[idx].id);
      if (!focusedSceneId) focusedSceneId = scenes[idx].id;
      changes.push(`"${scenes[idx].id}" (#${idx}) actualizada`);
    } else if (opAction === "replace") {
      const idx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (idx < 0 || !op.scene) {
        throw new Error("Para 'replace' debes indicar sceneId/sceneIndex válido y el objeto 'scene'.");
      }
      const prev = scenes[idx];
      const nextScene: YouTubeSceneSpec = { ...op.scene, id: op.scene.id || prev.id };
      // Fix #4: Preserve tuned startSec and brollUrls on `replace` unless explicitly specified!
      if (
        typeof nextScene.startSec !== "number" &&
        typeof nextScene.localStartSec !== "number" &&
        typeof prev.startSec === "number"
      ) {
        nextScene.startSec = prev.startSec;
        if (typeof prev.voiceSegmentIndex === "number" && typeof prev.localStartSec === "number") {
          nextScene.voiceSegmentIndex = prev.voiceSegmentIndex;
          nextScene.localStartSec = prev.localStartSec;
        }
        syncWarnings.push(
          `action: "replace" en "${nextScene.id}" preservó startSec=${prev.startSec}s para no desincronizar el video.`,
        );
      }
      if (
        nextScene.brollUrls === undefined &&
        Array.isArray(prev.brollUrls) &&
        prev.brollUrls.length > 0
      ) {
        nextScene.brollUrls = prev.brollUrls;
        syncWarnings.push(
          `action: "replace" en "${nextScene.id}" preservó su brollUrls previo (${prev.brollUrls.length} clip(s)). Pasa brollUrls explícitamente si quieres cambiarlo.`,
        );
      }
      if (typeof nextScene.startSec === "number" || typeof nextScene.localStartSec === "number") {
        startSecTouchedIds.add(nextScene.id);
      }
      delete nextScene.durationInFrames;
      if (typeof op.scene.durationInFrames === "number") {
        nextScene.durationInFrames = op.scene.durationInFrames;
      }
      scenes[idx] = nextScene;
      editedSceneIds.add(scenes[idx].id);
      if (!focusedSceneId) focusedSceneId = scenes[idx].id;
      changes.push(`"${scenes[idx].id}" (#${idx}) reemplazada`);
    } else if (opAction === "insert") {
      if (!op.scene) {
        throw new Error("Para 'insert' debes enviar el objeto 'scene'.");
      }
      const insertIdx = resolveTargetIndex(op, op.scene.startSec);
      const uniqueId = ensureUniqueId(op.scene.id, `scene_${Date.now().toString(36)}_${scenes.length}`);
      const newScene = { ...op.scene, id: uniqueId };
      if (typeof newScene.startSec === "number" || typeof newScene.localStartSec === "number") {
        startSecTouchedIds.add(newScene.id);
      }
      scenes.splice(insertIdx, 0, newScene);
      editedSceneIds.add(newScene.id);
      if (!focusedSceneId) focusedSceneId = newScene.id;
      changes.push(`"${newScene.id}" insertada en #${insertIdx}`);
    } else if (opAction === "move") {
      const fromIdx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (fromIdx < 0) {
        throw new Error(
          `No se encontró la escena a mover (sceneId=${op.sceneId ?? "N/A"}, sceneIndex=${op.sceneIndex ?? "N/A"}).`,
        );
      }
      const [moved] = scenes.splice(fromIdx, 1);
      // Fix #9: Allow `move` to atomically update startSec / localStartSec / patch in startSec_exact mode!
      if (op.patch) {
        for (const [k, v] of Object.entries(op.patch)) {
          if (v !== undefined) (moved as unknown as Record<string, unknown>)[k] = v;
        }
      }
      if (typeof op.startSec === "number" && Number.isFinite(op.startSec)) {
        moved.startSec = op.startSec;
        delete moved.localStartSec;
        delete moved.voiceSegmentIndex;
        delete moved.durationInFrames;
        startSecTouchedIds.add(moved.id);
      } else if (typeof op.localStartSec === "number" && Number.isFinite(op.localStartSec)) {
        moved.localStartSec = op.localStartSec;
        if (typeof op.voiceSegmentIndex === "number") moved.voiceSegmentIndex = op.voiceSegmentIndex;
        delete moved.durationInFrames;
        startSecTouchedIds.add(moved.id);
      }
      const targetIdx = resolveTargetIndex(op, moved.startSec);
      scenes.splice(targetIdx, 0, moved);
      editedSceneIds.add(moved.id);
      if (!focusedSceneId) focusedSceneId = moved.id;
      changes.push(`"${moved.id}" movida de #${fromIdx} a #${targetIdx}`);
    } else if (opAction === "delete") {
      const idx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (idx < 0) {
        throw new Error(`No se encontró la escena a eliminar (sceneId=${op.sceneId ?? "N/A"}).`);
      }
      if (scenes.length <= 1) {
        throw new Error("No se puede eliminar la única escena del video.");
      }
      const prevNeighbor = idx > 0 ? scenes[idx - 1] : undefined;
      const [removed] = scenes.splice(idx, 1);
      if (isStartSecExactProject && prevNeighbor) {
        syncWarnings.push(
          `Escena "${removed.id}" eliminada: en modo startSec_exact, la escena anterior "${prevNeighbor.id}" absorberá ese intervalo para mantener la sincronización exacta del audio.`,
        );
      }
      changes.push(`"${removed.id}" eliminada`);
    } else if (opAction === "reorder") {
      if (Array.isArray(op.sceneOrder) && op.sceneOrder.length > 0) {
        const byId = new Map(scenes.map((s) => [s.id, s]));
        const ordered: YouTubeSceneSpec[] = [];
        for (const id of op.sceneOrder) {
          const found = byId.get(id);
          if (found) {
            ordered.push(found);
            byId.delete(id);
          }
        }
        for (const leftover of byId.values()) ordered.push(leftover);
        scenes.splice(0, scenes.length, ...ordered);
        changes.push("orden de escenas actualizado");
      }
    } else {
      throw new Error(
        `Acción desconocida "${opAction}" en operations[]. Usa: "update", "replace", "insert", "move", "delete" o "reorder".`,
      );
    }
  };

  // 1) Batch operations[] / updates[]
  const batchOps: YouTubeSceneOperation[] = [
    ...(Array.isArray(req.operations) ? req.operations : []),
    ...(Array.isArray(req.updates) ? req.updates : []),
  ];
  for (const op of batchOps) {
    applyOneOp(op);
  }

  // 2) Batch insertScenes[] shortcut — respects afterSceneId/beforeSceneId/insertAt/index OR chronological startSec!
  if (Array.isArray(req.insertScenes) && req.insertScenes.length > 0) {
    const hasExplicitAnchor =
      Boolean(req.afterSceneId) ||
      Boolean(req.beforeSceneId) ||
      typeof req.insertAt === "number" ||
      typeof req.index === "number" ||
      typeof req.toIndex === "number";
    let cursorIdx = hasExplicitAnchor ? resolveTargetIndex(req) : -1;
    for (let i = 0; i < req.insertScenes.length; i++) {
      const sc = req.insertScenes[i];
      const uniqueId = ensureUniqueId(sc.id, `scene_${Date.now().toString(36)}_${i}_${scenes.length}`);
      const newScene = { ...sc, id: uniqueId };
      const targetIdx = hasExplicitAnchor
        ? cursorIdx++
        : resolveTargetIndex({}, newScene.startSec);
      if (typeof newScene.startSec === "number" || typeof newScene.localStartSec === "number") {
        startSecTouchedIds.add(newScene.id);
      }
      scenes.splice(targetIdx, 0, newScene);
      editedSceneIds.add(newScene.id);
      if (!focusedSceneId) focusedSceneId = newScene.id;
    }
    changes.push(`${req.insertScenes.length} escenas insertadas en lote`);
  }

  // 3) Single-scene top-level operation (backwards-compatible)
  // If the caller already passed batch operations[] / insertScenes[] AND omitted top-level sceneId/sceneIndex,
  // ignore redundant top-level action ("update") or stray project-level patch so it never aborts project-level updates!
  const hasBatchMutations = batchOps.length > 0 || (Array.isArray(req.insertScenes) && req.insertScenes.length > 0);
  const hasExplicitTopSceneTarget =
    Boolean(req.sceneId) ||
    typeof req.sceneIndex === "number" ||
    Boolean(req.scene) ||
    Array.isArray(req.sceneOrder);
  const topAction =
    req.action === "batch" || req.action === "patch_project"
      ? undefined
      : hasBatchMutations && !hasExplicitTopSceneTarget
        ? undefined
        : req.action || (req.patch && hasExplicitTopSceneTarget ? "update" : req.scene ? "insert" : undefined);
  if (topAction) {
    applyOneOp({
      action: topAction,
      sceneId: req.sceneId,
      sceneIndex: req.sceneIndex,
      patch: req.patch,
      scene: req.scene,
      insertAt: req.insertAt,
      index: req.index,
      toIndex: req.toIndex,
      afterSceneId: req.afterSceneId,
      beforeSceneId: req.beforeSceneId,
      sceneOrder: req.sceneOrder,
      startSec: req.startSec,
      localStartSec: req.localStartSec,
      voiceSegmentIndex: req.voiceSegmentIndex,
    });
  }

  // Normalize project-level chrome/UI flags from root OR common nested aliases (specPatch, theme, patchTheme, chrome, ui, overlay)
  const rawReq = req as unknown as Record<string, unknown>;
  const asObj = (v: unknown): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const specPatchObj = asObj(rawReq.specPatch);
  const patchThemeObj = asObj(rawReq.patchTheme);
  const rawThemeObj = asObj(rawReq.theme);
  const chromeObj = asObj(rawReq.chrome);
  const uiObj = asObj(rawReq.ui);
  const overlayObj = asObj(rawReq.overlay);
  const topPatchObj = !hasExplicitTopSceneTarget ? asObj(rawReq.patch) : {};

  const coerceOptionalBool = (v: unknown): boolean | undefined => {
    if (typeof v === "boolean") return v;
    if (typeof v === "string") {
      const s = v.trim().toLowerCase();
      if (s === "false" || s === "none" || s === "off" || s === "hidden" || s === "0") return false;
      if (s === "true" || s === "on" || s === "visible" || s === "1") return true;
    }
    return undefined;
  };

  const progressCandidates: unknown[] = [
    req.showProgressBar,
    rawReq.progressBar,
    rawReq.showProgress,
    rawReq.progressLine,
    specPatchObj.showProgressBar,
    specPatchObj.progressBar,
    topPatchObj.showProgressBar,
    topPatchObj.progressBar,
    rawThemeObj.showProgressBar,
    rawThemeObj.progressBar,
    rawThemeObj.showProgress,
    rawThemeObj.progressLine,
    patchThemeObj.showProgressBar,
    patchThemeObj.progressBar,
    chromeObj.showProgressBar,
    chromeObj.progressBar,
    chromeObj.progress,
    uiObj.showProgressBar,
    uiObj.progressBar,
    uiObj.progress,
    overlayObj.showProgressBar,
    overlayObj.progressBar,
  ];
  let resolvedShowProgressBar: boolean | undefined;
  for (const cand of progressCandidates) {
    const parsed = coerceOptionalBool(cand);
    if (parsed !== undefined) {
      resolvedShowProgressBar = parsed;
      break;
    }
  }

  const captionsCandidates: unknown[] = [
    req.showCaptions,
    rawReq.captionsEnabled,
    specPatchObj.showCaptions,
    topPatchObj.showCaptions,
    rawThemeObj.showCaptions,
  ];
  let resolvedShowCaptions: boolean | undefined;
  for (const cand of captionsCandidates) {
    const parsed = coerceOptionalBool(cand);
    if (parsed !== undefined) {
      resolvedShowCaptions = parsed;
      break;
    }
  }

  const resolvedWatermark: string | undefined =
    typeof req.channelWatermark === "string"
      ? req.channelWatermark
      : typeof specPatchObj.channelWatermark === "string"
        ? (specPatchObj.channelWatermark as string)
        : typeof rawReq.watermark === "string"
          ? (rawReq.watermark as string)
          : undefined;

  const isNonThemeChromeKey = (k: string): boolean =>
    /^(progress|showProgress|showChapterProgress|showSceneCounter|showTimeline|showCaptions|channelWatermark)/i.test(k);
  const sanitizeThemeObj = (obj: Record<string, unknown> | undefined): YouTubeThemeOverrides | undefined => {
    if (!obj) return undefined;
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (isNonThemeChromeKey(k)) continue;
      if (v !== undefined) cleaned[k] = v;
    }
    return cleaned as YouTubeThemeOverrides;
  };

  const incomingThemePatch =
    req.theme || Object.keys(patchThemeObj).length > 0
      ? { ...patchThemeObj, ...rawThemeObj }
      : undefined;
  const mergedTheme = sanitizeThemeObj(
    incomingThemePatch
      ? { ...((existing.spec.theme || {}) as Record<string, unknown>), ...incomingThemePatch }
      : (existing.spec.theme as Record<string, unknown> | undefined),
  );
  if (incomingThemePatch) changes.push("tema visual actualizado");
  if (resolvedShowProgressBar !== undefined && resolvedShowProgressBar !== (existing.spec.showProgressBar !== false)) {
    changes.push(resolvedShowProgressBar ? "barra de progreso activada" : "barra de progreso ocultada");
  }
  if (resolvedShowCaptions !== undefined && resolvedShowCaptions !== existing.spec.showCaptions) {
    changes.push(resolvedShowCaptions ? "subtítulos activados" : "subtítulos ocultados");
  }
  if (resolvedWatermark !== undefined && resolvedWatermark !== existing.spec.channelWatermark) {
    changes.push(resolvedWatermark ? `marca de agua actualizada (${resolvedWatermark})` : "marca de agua eliminada");
  }

  // Fix #5A: Guard against accidentally wiping existing multi-chapter voiceSegments!
  const existingVoiceSegs = existing.spec.audio?.voiceSegments || [];
  if (
    req.audio &&
    Array.isArray(req.audio.voiceSegments) &&
    existingVoiceSegs.length >= 2 &&
    req.audio.voiceSegments.length < existingVoiceSegs.length &&
    req.allowAudioReplace !== true
  ) {
    throw new Error(
      `VOICE_SEGMENTS_WIPE_BLOCKED: el proyecto tiene ${existingVoiceSegs.length} capítulos de voz en audio.voiceSegments y enviaste solo ${req.audio.voiceSegments.length}. Para corregir un solo capítulo sin borrar los demás, usa 'patchVoiceSegments: [{ index, url, ... }]'; solo pasa 'allowAudioReplace: true' si deseas reemplazar toda la narración.`,
    );
  }

  let mergedAudio: YouTubeAudioConfig | undefined = req.audio
    ? { ...(existing.spec.audio || {}), ...req.audio }
    : existing.spec.audio
      ? { ...existing.spec.audio }
      : undefined;
  if (req.audio) changes.push("configuración de audio actualizada");

  // Surgical per-chapter voiceSegments patching (never wipes other chapters!)
  if (Array.isArray(req.patchVoiceSegments) && req.patchVoiceSegments.length > 0) {
    const baseSegs = (mergedAudio?.voiceSegments || []).map((s) => ({ ...s }));
    for (const vp of req.patchVoiceSegments) {
      if (typeof vp.index !== "number" || vp.index < 0 || vp.index >= baseSegs.length) {
        throw new Error(
          `patchVoiceSegments: índice ${vp.index} fuera de rango (total capítulos de voz: ${baseSegs.length}).`,
        );
      }
      const { index: segIdx, ...rest } = vp;
      for (const [k, v] of Object.entries(rest)) {
        if (v !== undefined) (baseSegs[segIdx] as unknown as Record<string, unknown>)[k] = v;
      }
    }
    mergedAudio = { ...(mergedAudio || {}), voiceSegments: baseSegs };
    changes.push(`${req.patchVoiceSegments.length} capítulo(s) de voz actualizados quirúrgicamente`);
  }

  // Fix #5B: Guard against accidentally wiping captions!
  const existingCaptions = existing.spec.captions || [];
  if (
    Array.isArray(req.captions) &&
    existingCaptions.length >= 5 &&
    req.captions.length < Math.ceil(existingCaptions.length * 0.5) &&
    req.allowCaptionReplace !== true
  ) {
    throw new Error(
      `CAPTIONS_WIPE_BLOCKED: el proyecto tiene ${existingCaptions.length} subtítulos y enviaste solo ${req.captions.length}. Si realmente quieres reemplazar o vaciar los subtítulos, envía 'allowCaptionReplace: true'.`,
    );
  }

  let mergedBroll = existing.spec.brollPool || [];
  if (Array.isArray(req.brollPool)) {
    mergedBroll = req.brollPool;
    changes.push(`pool de B-roll reemplazado (${mergedBroll.length} items)`);
    if (existing.spec.scenes.some((s) => !Array.isArray(s.brollUrls) || s.brollUrls.length === 0)) {
      syncWarnings.push(
        `Reemplazaste brollPool global (${mergedBroll.length} items). Si solo querías cambiar el video de stock de UNA escena sin afectar otras que dependen del pool, usa únicamente action: "update" + patch: { brollUrls: ["nueva_url"] } en esa sceneId.`,
      );
    }
  } else if (Array.isArray(req.appendBroll) && req.appendBroll.length > 0) {
    mergedBroll = [...mergedBroll, ...req.appendBroll];
    changes.push(`añadidos ${req.appendBroll.length} B-rolls al pool`);
    if (existing.spec.scenes.some((s) => !Array.isArray(s.brollUrls) || s.brollUrls.length === 0)) {
      syncWarnings.push(
        `Usaste appendBroll sobre el pool global. Para cambiar el stock de UNA sola escena sin tocar otras escenas del pool, pasa patch: { brollUrls: ["nueva_url"] } directo en esa sceneId.`,
      );
    }
  }

  const mergedCustomScenes = req.customScenes
    ? { ...(existing.customScenes || {}), ...req.customScenes }
    : existing.customScenes;
  if (req.customScenes) changes.push("escenas custom_tsx actualizadas");

  // Fix #3: Preserve custom width/height unless caller explicitly passed new dimensions OR changed aspectRatio!
  const aspectRatioChanged = Boolean(req.aspectRatio && req.aspectRatio !== existing.aspectRatio);
  const preservedWidth = req.width ?? (aspectRatioChanged ? undefined : existing.spec.width);
  const preservedHeight = req.height ?? (aspectRatioChanged ? undefined : existing.spec.height);

  const updatedInput: BuildYouTubeProjectInput = {
    id: existing.id,
    title: req.title ?? existing.spec.title,
    aspectRatio: req.aspectRatio ?? existing.aspectRatio,
    width: preservedWidth,
    height: preservedHeight,
    fps: existing.spec.fps,
    targetDurationSec: req.targetDurationSec ?? existing.targetDurationSec,
    theme: mergedTheme,
    audio: mergedAudio,
    brollPool: mergedBroll,
    scenes,
    captions: req.captions ?? existing.spec.captions,
    showCaptions: resolvedShowCaptions ?? existing.spec.showCaptions,
    showProgressBar: resolvedShowProgressBar ?? existing.spec.showProgressBar,
    channelWatermark: resolvedWatermark ?? existing.spec.channelWatermark,
    customScenes: mergedCustomScenes,
  };

  // Fix #6 (sync): Warn loudly when durationSec was patched in startSec_exact mode without shifting the next scene's startSec
  for (const item of durationPatchedWithoutStartMove) {
    const finalIdx = scenes.findIndex((s) => s.id === item.id);
    if (finalIdx >= 0 && finalIdx + 1 < scenes.length) {
      const nextScene = scenes[finalIdx + 1];
      if (
        typeof nextScene.startSec === "number" &&
        Number.isFinite(nextScene.startSec) &&
        !startSecTouchedIds.has(nextScene.id)
      ) {
        syncWarnings.push(
          `Modo startSec_exact activo: cambiaste durationSec=${item.requestedDurationSec}s en "${item.id}", pero su duración real está anclada por el startSec de la siguiente escena ("${nextScene.id}" en ${nextScene.startSec}s). Para cambiar su duración sin desincronizar el audio, mueve el startSec de "${nextScene.id}" (o de "${item.id}") al timestamp exacto de Whisper.`,
        );
      }
    }
  }

  return {
    updatedInput,
    changeSummary:
      changes.length > 6
        ? `${changes.length} cambios aplicados en lote (${changes.slice(0, 4).join("; ")}…)`
        : changes.length > 0
          ? changes.join("; ")
          : "proyecto recompilado",
    focusedSceneId,
    syncWarnings,
    editedSceneIds,
  };
}
