import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import {
  auditCompositionLayoutGeometry,
  buildFfmpegXRayFilterParts,
  type CompositionLayoutAuditSummary,
  type FrameLayoutAuditResult,
} from "./layoutAuditService";
import {
  loadYouTubeProject,
  normalizeAndComputeTimeline,
  probeLocalAudioDurationSec,
} from "./youtubeVideoBuilder";
import type { SafeZonePreset } from "../src/LayoutKit";

const execFileAsync = promisify(execFile);

export type TimelineAuditMode = "hybrid" | "uniform" | "scenes" | "motion" | "explicit";

export interface TimelineSamplePoint {
  index: number; // 1-based global tile index
  frame: number;
  timeSec: number;
  timecode: string;
  source: "start" | "scene" | "interval" | "end" | "explicit" | "motion_start" | "motion_mid" | "motion_end";
  sceneId?: string;
  motionRole?: "15%" | "50%" | "85%";
}

export interface TilePixelMetrics {
  meanLuma: number; // 0..255
  stdDevLuma: number; // 0..128
  /** Tiny 16x9 grayscale signature (144 bytes) for fast frozen-frame MAD comparison */
  thumbLuma?: Uint8Array;
}

export interface MotionAuditAlert {
  sceneId: string;
  code: "FROZEN_VIDEO" | "INTERNAL_HARD_CUT" | "BLACK_FLASH" | "BROLL_SHORTER_THAN_SCENE";
  timecode: string;
  detail: string;
}

export interface AuditedTimelineFrame {
  index: number;
  frame: number;
  timeSec: number;
  timecode: string;
  sheetIndex: number;
  meanLuma: number | null;
  stdDevLuma: number | null;
  status: "ok" | "black_frame" | "blank_solid_frame" | "render_error" | "layout_issue";
  sceneId?: string;
  sceneType?: string;
  spokenText?: string;
  assetFile?: string;
  motionRole?: "15%" | "50%" | "85%";
  motionScore?: number;
  note?: string;
  layoutErrorCount?: number;
  layoutWarningCount?: number;
  layoutDefects?: string[];
}

export interface FrozenVisualRun {
  startFrame: number;
  endFrame: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  tileCount: number;
  avgDiff: number;
  reason: string;
}

export interface TimelineAuditSheet {
  sheetIndex: number;
  totalSheets: number;
  cols: number;
  rows: number;
  frameCount: number;
  rangeSec: [number, number];
  rangeFrames: [number, number];
  imageFileName: string;
  downloadUrl: string;
  label: string;
  frames: AuditedTimelineFrame[];
}

export interface TimelineVisualAuditResult {
  ok: true;
  compositionId: string;
  totalDurationSec: number;
  totalFrames: number;
  fps: number;
  width: number;
  height: number;
  mode: TimelineAuditMode;
  intervalSec: number;
  chapterIndex?: number;
  totalChapters?: number;
  page: number;
  totalPages: number;
  hasMorePages: boolean;
  nextPage?: number;
  totalPlannedFrames: number;
  sampledFrameCount: number;
  coveredRangeSec: [number, number];
  coveragePercent: number;
  elapsedMs: number;
  passedVisualCheck: boolean;
  issueCount: number;
  blackFrames: AuditedTimelineFrame[];
  blankFrames: AuditedTimelineFrame[];
  renderErrors: AuditedTimelineFrame[];
  frozenRuns: FrozenVisualRun[];
  motionAlerts?: MotionAuditAlert[];
  layoutAudit?: {
    auditedFrames: number;
    passedLayoutCheck: boolean;
    totalErrors: number;
    totalWarnings: number;
    resolvedPreset: string;
    safeInsets: { top: number; bottom: number; left: number; right: number };
    elapsedMs: number;
    issues: string[];
    warnings: string[];
  };
  issues: string[];
  sheets: TimelineAuditSheet[];
  stills: Array<{
    id: string;
    compositionId: string;
    sheetIndex: number;
    fileName: string;
    downloadUrl: string;
    imageFormat: "jpeg";
    label: string;
    base64?: string;
  }>;
  timelineAuditHint: string;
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

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${tenths}`;
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%");
}

/**
 * Strips FFmpeg filter-breaking characters from Spanish/UTF-8 transcript snippets so drawtext NEVER fails.
 */
function sanitizeBannerText(raw: string, maxChars: number): string {
  const cleaned = String(raw || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/['"`\\;,\[\]{}%]/g, " ")
    .replace(/:/g, ".")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(8, maxChars - 3)).trim()}...`;
}

interface EditorialSceneInfo {
  id: string;
  index: number;
  type: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  assetFile?: string;
  brollUrls: string[];
  hasVideoBroll: boolean;
}

interface EditorialAuditContext {
  scenes: EditorialSceneInfo[];
  chapters: Array<{ index: number; label: string; startSec: number; endSec: number }>;
  lookupSceneAtSec: (sec: number, preferredId?: string) => EditorialSceneInfo | undefined;
  lookupSpokenText: (startSec: number, endSec: number) => string;
  probeClipDurationSec: (url: string) => number | null;
}

/**
 * Loads modular YouTube project scenes + cached Whisper word timestamps (<10ms from disk)
 * so audit_timeline can burn [sceneId + exact spoken audio phrase] beneath every tile and run
 * automatic ffprobe duration checks on B-roll clips!
 */
function loadEditorialAuditContext(
  mediaDir: string | undefined,
  compositionId: string,
  tsxSourcePath?: string,
): EditorialAuditContext | null {
  if (!mediaDir) return null;
  const project = loadYouTubeProject(mediaDir, compositionId);
  if (!project) {
    // Fallback for custom TSX Reels / Motion Graphics: load cached Whisper words (or inline CAPTIONS)
    // so every audited Reel tile still burns the exact spoken phrase beneath the frame!
    if (!tsxSourcePath || !fs.existsSync(tsxSourcePath)) return null;
    try {
      const tsxSrc = fs.readFileSync(tsxSourcePath, "utf-8");
      const words: Array<{ gs: number; word: string }> = [];
      const transcriptsDir = path.join(mediaDir, ".transcripts");
      if (fs.existsSync(transcriptsDir)) {
        const allCacheFiles = fs.readdirSync(transcriptsDir);
        const audioMatches = Array.from(
          tsxSrc.matchAll(/\/media\/(?:voiceovers\/)?([A-Za-z0-9._-]+\.(?:wav|mp3|m4a|ogg|flac|aac))/gi),
        ).map((m) => m[1]);
        const uniqueFiles = Array.from(new Set(audioMatches)).filter((f) => !/^(?:studio_|whoosh|pop|boom|click|ding|stamp|camera|riser|error|cash)/i.test(f));
        for (const audioFile of uniqueFiles) {
          const matchFile =
            allCacheFiles.find((f) => f.startsWith(`${audioFile}.large-v3-turbo`)) ||
            allCacheFiles.find((f) => f.startsWith(`${audioFile}.`));
          if (!matchFile) continue;
          const trJson = JSON.parse(fs.readFileSync(path.join(transcriptsDir, matchFile), "utf-8"));
          if (Array.isArray(trJson?.words)) {
            for (const w of trJson.words) {
              const text = String(w.word || "").trim();
              if (!text) continue;
              words.push({ gs: Number(w.startSec ?? w.start ?? 0), word: text });
            }
          } else if (Array.isArray(trJson?.segments)) {
            for (const seg of trJson.segments) {
              const text = String(seg.text || "").trim();
              if (!text) continue;
              words.push({ gs: Number(seg.start ?? seg.startSec ?? 0), word: text });
            }
          }
          if (words.length > 0) break;
        }
      }
      // Inline TSX fallback if audio was pre-mixed (mix_*.mp3) without a direct voiceover filename reference
      if (words.length === 0) {
        const capRe = /\{\s*(?:text|t)\s*:\s*['"]([^'"]{2,120})['"]\s*,\s*(?:startSec|start|s)\s*:\s*(\d+(?:\.\d+)?)/g;
        let cm: RegExpExecArray | null;
        while ((cm = capRe.exec(tsxSrc)) !== null) {
          words.push({ gs: Number(cm[2]), word: cm[1].trim() });
        }
        const segRe = /\{\s*(?:s|startSec|start)\s*:\s*(\d+(?:\.\d+)?)\s*,\s*(?:e|endSec|end)\s*:\s*\d+(?:\.\d+)?\s*,\s*(?:t|text)\s*:\s*['"]([^'"]{2,180})['"]/g;
        while ((cm = segRe.exec(tsxSrc)) !== null) {
          words.push({ gs: Number(cm[1]), word: cm[2].trim() });
        }
      }
      if (words.length === 0) return null;
      words.sort((a, b) => a.gs - b.gs);
      return {
        scenes: [],
        chapters: [],
        lookupSceneAtSec: () => undefined,
        lookupSpokenText: (startSec: number, endSec: number) => {
          const matched = words.filter((w) => w.gs >= startSec - 0.35 && w.gs <= endSec + 0.35);
          return matched.map((w) => w.word).join(" ").replace(/\s+/g, " ").trim();
        },
        probeClipDurationSec: () => null,
      };
    } catch {
      return null;
    }
  }

  let timeline: ReturnType<typeof normalizeAndComputeTimeline>;
  try {
    timeline = normalizeAndComputeTimeline(
      {
        id: project.id,
        title: project.spec.title,
        aspectRatio: project.aspectRatio,
        width: project.spec.width,
        height: project.spec.height,
        fps: project.spec.fps,
        targetDurationSec: project.targetDurationSec,
        theme: project.spec.theme,
        audio: project.spec.audio,
        brollPool: project.spec.brollPool,
        scenes: project.spec.scenes,
        captions: project.spec.captions,
        showCaptions: project.spec.showCaptions,
        showProgressBar: project.spec.showProgressBar,
        channelWatermark: project.spec.channelWatermark,
        customScenes: project.customScenes,
      },
      { mediaDir },
    );
  } catch {
    return null;
  }

  const isVideoFile = (u: string) => /\.(mp4|mov|webm|mkv|m4v)(\?|$)/i.test(u);
  const scenes: EditorialSceneInfo[] = timeline.sceneMap.map((sm, idx) => {
    const raw = timeline.spec.scenes[idx] || ({} as any);
    const brollUrls: string[] = Array.isArray(raw.brollUrls) ? raw.brollUrls.filter(Boolean) : [];
    const primaryAsset = brollUrls[0] || raw.portraitUrl || raw.mediaUrl || "";
    const assetFile = primaryAsset ? path.basename(String(primaryAsset).split("?")[0]) : undefined;
    return {
      id: sm.id,
      index: sm.index,
      type: sm.type,
      startSec: sm.startSec,
      endSec: sm.endSec,
      durationSec: sm.durationSec,
      assetFile,
      brollUrls,
      hasVideoBroll: brollUrls.some(isVideoFile),
    };
  });

  // Chapters from normalized voiceSegments[]
  const chapters: Array<{ index: number; label: string; startSec: number; endSec: number }> = [];
  const voiceSegs = timeline.spec.audio?.voiceSegments || [];
  let chCursor = 0;
  for (let i = 0; i < voiceSegs.length; i++) {
    const vs = voiceSegs[i];
    const st = typeof vs.startSec === "number" ? vs.startSec : chCursor;
    const en = st + Math.max(0.5, vs.durationSec || 0);
    chapters.push({
      index: i,
      label: vs.label || `cap_${i + 1}`,
      startSec: Number(st.toFixed(2)),
      endSec: Number(en.toFixed(2)),
    });
    chCursor = en;
  }

  // Load Whisper word timestamps from `.transcripts/` disk cache (0ms network, ~5ms disk)
  const words: Array<{ gs: number; word: string }> = [];
  try {
    const transcriptsDir = path.join(mediaDir, ".transcripts");
    if (fs.existsSync(transcriptsDir)) {
      const allCacheFiles = fs.readdirSync(transcriptsDir);
      const voiceItems: Array<{ fileName: string; offsetSec: number }> = [];
      if (voiceSegs.length > 0) {
        let cur = 0;
        for (const vs of voiceSegs) {
          const st = typeof vs.startSec === "number" ? vs.startSec : cur;
          voiceItems.push({ fileName: path.basename(String(vs.url || "").split("?")[0]), offsetSec: st });
          cur = st + Math.max(0.5, vs.durationSec || 0);
        }
      } else if (timeline.spec.audio?.voiceUrl) {
        voiceItems.push({
          fileName: path.basename(String(timeline.spec.audio.voiceUrl).split("?")[0]),
          offsetSec: 0,
        });
      }
      for (const vi of voiceItems) {
        const matchFile =
          allCacheFiles.find((f) => f.startsWith(`${vi.fileName}.large-v3-turbo`)) ||
          allCacheFiles.find((f) => f.startsWith(`${vi.fileName}.`));
        if (!matchFile) continue;
        const trJson = JSON.parse(fs.readFileSync(path.join(transcriptsDir, matchFile), "utf-8"));
        if (Array.isArray(trJson?.words)) {
          for (const w of trJson.words) {
            const text = String(w.word || "").trim();
            if (!text) continue;
            words.push({ gs: vi.offsetSec + Number(w.startSec ?? w.start ?? 0), word: text });
          }
        } else if (Array.isArray(trJson?.segments)) {
          for (const seg of trJson.segments) {
            const text = String(seg.text || "").trim();
            if (!text) continue;
            words.push({ gs: vi.offsetSec + Number(seg.start ?? seg.startSec ?? 0), word: text });
          }
        }
      }
    }
  } catch {
    // Non-fatal
  }
  words.sort((a, b) => a.gs - b.gs);

  const captions = timeline.spec.captions || [];
  const durationProbeCache = new Map<string, number | null>();

  const lookupSceneAtSec = (sec: number, preferredId?: string): EditorialSceneInfo | undefined => {
    if (preferredId) {
      const byId = scenes.find((s) => s.id === preferredId);
      if (byId) return byId;
    }
    return (
      scenes.find((s) => sec >= s.startSec - 0.05 && sec < s.endSec + 0.05) ||
      scenes[scenes.length - 1]
    );
  };

  const lookupSpokenText = (startSec: number, endSec: number): string => {
    if (words.length > 0) {
      const matched = words.filter((w) => w.gs >= startSec - 0.25 && w.gs <= endSec + 0.25);
      if (matched.length > 0) {
        return matched.map((w) => w.word).join(" ").replace(/\s+/g, " ").trim();
      }
    }
    if (captions.length > 0) {
      const matchedCaps = captions.filter((c) => c.endSec >= startSec && c.startSec <= endSec);
      if (matchedCaps.length > 0) {
        return matchedCaps.map((c) => c.text).join(" ").replace(/\s+/g, " ").trim();
      }
    }
    return "";
  };

  const probeClipDurationSec = (url: string): number | null => {
    if (durationProbeCache.has(url)) return durationProbeCache.get(url) ?? null;
    const dur = probeLocalAudioDurationSec(mediaDir, url);
    durationProbeCache.set(url, dur);
    return dur;
  };

  return { scenes, chapters, lookupSceneAtSec, lookupSpokenText, probeClipDurationSec };
}

/**
 * Extracts scene midpoint seconds from a custom composition's TSX source (if available)
 * by recognizing common Remotion patterns: `{ s: 12.5, e: 24.0 }`, `startSec`/`endSec`, or `<Sequence from={...} durationInFrames={...}>`.
 */
function extractSceneMidpointsFromTsx(tsxPath: string | undefined, fps: number, durationSec: number): number[] {
  if (!tsxPath || !fs.existsSync(tsxPath)) return [];
  try {
    const src = fs.readFileSync(tsxPath, "utf-8");
    const points: number[] = [];

    // Pattern 1: { s: 12.5, e: 24.0 } or { startSec: 12.5, endSec: 24.0 } or { start: 12.5, end: 24.0 }
    const objRangeRe = /\{\s*(?:s|startSec|start)\s*:\s*(\d+(?:\.\d+)?)\s*,\s*(?:e|endSec|end)\s*:\s*(\d+(?:\.\d+)?)\b/g;
    let m: RegExpExecArray | null;
    while ((m = objRangeRe.exec(src)) !== null) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (Number.isFinite(a) && Number.isFinite(b) && b > a && a < durationSec) {
        const clampedEnd = Math.min(durationSec, b);
        const mid = (a + clampedEnd) / 2;
        points.push(Number(mid.toFixed(2)));
      }
    }

    // Pattern 2: <Sequence from={120} durationInFrames={150}>
    const seqRe = /<Sequence\b[^>]*\bfrom=\{\s*(\d+)\s*\}[^>]*\bdurationInFrames=\{\s*(\d+)\s*\}/g;
    while ((m = seqRe.exec(src)) !== null) {
      const fromF = Number(m[1]);
      const durF = Number(m[2]);
      if (Number.isFinite(fromF) && Number.isFinite(durF) && durF >= 10) {
        const midSec = (fromF + durF * 0.45) / fps;
        if (midSec >= 0 && midSec <= durationSec) {
          points.push(Number(midSec.toFixed(2)));
        }
      }
    }

    // Pattern 3: { from: 90, dur: 270 } or { from: 90, durationInFrames: 270 }
    const frameObjRe = /\{\s*[^}]*\bfrom\s*:\s*(\d+)\s*,\s*(?:dur|durationInFrames)\s*:\s*(\d+)\b/g;
    while ((m = frameObjRe.exec(src)) !== null) {
      const fromF = Number(m[1]);
      const durF = Number(m[2]);
      if (Number.isFinite(fromF) && Number.isFinite(durF) && durF >= 15) {
        const midSec = (fromF + durF * 0.5) / fps;
        if (midSec >= 0 && midSec <= durationSec) {
          points.push(Number(midSec.toFixed(2)));
        }
      }
    }

    // Pattern 4: <TransitionSeries.Sequence durationInFrames={...}> or <Series.Sequence durationInFrames={...}>
    const seriesSeqRe = /<(?:TransitionSeries|Series)\.Sequence\b[^>]*\bdurationInFrames=\{\s*(\d+)\s*\}/g;
    let cursorF = 0;
    while ((m = seriesSeqRe.exec(src)) !== null) {
      const durF = Number(m[1]);
      if (Number.isFinite(durF) && durF >= 12) {
        const midSec = (cursorF + durF * 0.5) / fps;
        if (midSec >= 0 && midSec <= durationSec) {
          points.push(Number(midSec.toFixed(2)));
        }
        cursorF += durF;
      }
    }

    // Pattern 5: Modular YouTubeVideoEngine (`const VIDEO_SPEC: YouTubeVideoSpec = { ... };`)
    // Extracts the EXACT midpoint of EVERY scene so zero short scenes are ever skipped!
    if (src.includes("YouTubeVideoPlayer") && src.includes("const VIDEO_SPEC")) {
      const specStart = src.indexOf("const VIDEO_SPEC");
      const braceStart = specStart >= 0 ? src.indexOf("{", specStart) : -1;
      const specEnd = braceStart >= 0 ? src.indexOf(";\n", braceStart) : -1;
      if (braceStart >= 0 && specEnd > braceStart) {
        try {
          const parsedSpec = JSON.parse(src.slice(braceStart, specEnd)) as {
            fps?: number;
            theme?: { transitionFrames?: number; defaultTransition?: string };
            scenes?: Array<{
              durationInFrames?: number;
              durationSec?: number;
              transition?: string;
              transitionFrames?: number;
            }>;
          };
          const specFps = Number(parsedSpec.fps || fps || 30);
          const defaultTrFrames = Number(parsedSpec.theme?.transitionFrames ?? 14);
          const defaultTrStyle = parsedSpec.theme?.defaultTransition || "blur-dissolve";
          const scenes = Array.isArray(parsedSpec.scenes) ? parsedSpec.scenes : [];
          let curF = 0;
          for (let i = 0; i < scenes.length; i++) {
            const sc = scenes[i];
            const durF = Math.max(
              18,
              Math.round(sc.durationInFrames ?? (sc.durationSec ?? 5) * specFps),
            );
            const hasNext = i < scenes.length - 1;
            const trStyle = sc.transition === "none" ? null : sc.transition || defaultTrStyle;
            const trF =
              hasNext && trStyle
                ? Math.min(Math.floor(durF / 3), Math.max(6, Math.round(sc.transitionFrames ?? defaultTrFrames)))
                : 0;
            // Sample slightly past the start (52%) so enter animations have settled cleanly
            const midSec = (curF + durF * 0.52) / specFps;
            if (midSec >= 0 && midSec <= durationSec) {
              points.push(Number(midSec.toFixed(2)));
            }
            curF += durF - (hasNext && trStyle ? trF : 0);
          }
        } catch {
          // Ignore malformed JSON
        }
      }
    }

    // Pattern 6: Beat arrays with sequential start times `{ s: 0.00, ... }` (common in Reels using <Series>)
    if (points.length < 3) {
      const beatStarts: number[] = [];
      const beatStartRe = /\{\s*(?:s|startSec|start)\s*:\s*(\d+(?:\.\d+)?)\s*,/g;
      while ((m = beatStartRe.exec(src)) !== null) {
        const st = Number(m[1]);
        if (Number.isFinite(st) && st >= 0 && st < durationSec) {
          if (beatStarts.length === 0 || st > beatStarts[beatStarts.length - 1] + 0.25) {
            beatStarts.push(st);
          }
        }
      }
      if (beatStarts.length >= 3) {
        for (let i = 0; i < beatStarts.length; i++) {
          const st = beatStarts[i];
          const en = i < beatStarts.length - 1 ? beatStarts[i + 1] : durationSec;
          if (en > st + 0.25) {
            points.push(Number(((st + en) / 2).toFixed(2)));
          }
        }
      }
    }

    // Deduplicate sorted points separated by >= 0.4s (never drop short 2-4s scenes!)
    points.sort((a, b) => a - b);
    const deduped: number[] = [];
    for (const p of points) {
      if (deduped.length === 0 || p - deduped[deduped.length - 1] >= 0.4) {
        deduped.push(p);
      }
    }
    return deduped;
  } catch {
    return [];
  }
}

/**
 * Extracts explicit [startSec, endSec] scene ranges from a custom TSX composition
 * so `mode: "motion"` can emit [15% | 50% | 85%] per scene on Reels just like YouTube.
 */
function extractTsxSceneRanges(
  tsxPath: string | undefined,
  fps: number,
  durationSec: number,
): Array<{ id: string; startSec: number; endSec: number }> {
  if (!tsxPath || !fs.existsSync(tsxPath)) return [];
  try {
    const src = fs.readFileSync(tsxPath, "utf-8");
    const ranges: Array<{ startSec: number; endSec: number }> = [];
    let m: RegExpExecArray | null;

    // 1. Explicit { s, e } / { startSec, endSec }
    const objRangeRe = /\{\s*(?:s|startSec|start)\s*:\s*(\d+(?:\.\d+)?)\s*,\s*(?:e|endSec|end)\s*:\s*(\d+(?:\.\d+)?)\b/g;
    while ((m = objRangeRe.exec(src)) !== null) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (Number.isFinite(a) && Number.isFinite(b) && b > a + 0.25 && a < durationSec) {
        ranges.push({ startSec: a, endSec: Math.min(durationSec, b) });
      }
    }

    // 2. Sequential beat arrays `{ s: 0.00, ... }` (e.g. BEATS + <Series>)
    if (ranges.length < 3) {
      const beatStarts: number[] = [];
      const beatStartRe = /\{\s*(?:s|startSec|start)\s*:\s*(\d+(?:\.\d+)?)\s*,/g;
      while ((m = beatStartRe.exec(src)) !== null) {
        const st = Number(m[1]);
        if (Number.isFinite(st) && st >= 0 && st < durationSec) {
          if (beatStarts.length === 0 || st > beatStarts[beatStarts.length - 1] + 0.25) {
            beatStarts.push(st);
          }
        }
      }
      if (beatStarts.length >= 3) {
        for (let i = 0; i < beatStarts.length; i++) {
          const st = beatStarts[i];
          const en = i < beatStarts.length - 1 ? beatStarts[i + 1] : durationSec;
          if (en > st + 0.25) ranges.push({ startSec: st, endSec: en });
        }
      }
    }

    // 3. <Sequence from={...} durationInFrames={...}>
    if (ranges.length < 3) {
      const seqRe = /<Sequence\b[^>]*\bfrom=\{\s*(\d+)\s*\}[^>]*\bdurationInFrames=\{\s*(\d+)\s*\}/g;
      while ((m = seqRe.exec(src)) !== null) {
        const fromF = Number(m[1]);
        const durF = Number(m[2]);
        if (Number.isFinite(fromF) && Number.isFinite(durF) && durF >= 12) {
          const st = fromF / fps;
          const en = Math.min(durationSec, (fromF + durF) / fps);
          if (en > st + 0.25 && st < durationSec) ranges.push({ startSec: st, endSec: en });
        }
      }
    }

    ranges.sort((a, b) => a.startSec - b.startSec);
    return ranges.map((r, idx) => ({
      id: `scene_${idx + 1}`,
      startSec: Number(r.startSec.toFixed(2)),
      endSec: Number(r.endSec.toFixed(2)),
    }));
  } catch {
    return [];
  }
}

/**
 * Computes 6 smart preview timestamps for ANY Remotion video composition (Motion Graphics TSX, Reels, rough_cut, etc.):
 * - If `patchedCharOffsets` is provided (from `patch_composition`), locates the edited scene in the TSX and focuses
 *   the 3x2 live preview right around that edited scene + its neighbors!
 * - Otherwise (from `create_composition` or global edits), returns 6 panoramic scene midpoints spanning start -> end
 *   of the entire video so the live 3x2 preview shows the whole arc instead of only the first few seconds.
 */
export function pickSmartTsxPreviewTimestamps(params: {
  tsxCode: string;
  fps: number;
  durationInFrames: number;
  patchedCharOffsets?: number[];
  maxTiles?: number;
}): number[] {
  const fps = Math.max(1, params.fps || 30);
  const totalDurSec = Math.max(0.2, params.durationInFrames / fps);
  const src = params.tsxCode || "";
  const maxTiles = Math.max(4, Math.min(16, Math.round(params.maxTiles ?? 16)));

  interface LocatedScene {
    startSec: number;
    endSec: number;
    charStart: number;
  }

  const located: LocatedScene[] = [];
  let m: RegExpExecArray | null;

  const objRangeRe = /\{\s*(?:s|startSec|start)\s*:\s*(\d+(?:\.\d+)?)\s*,\s*(?:e|endSec|end)\s*:\s*(\d+(?:\.\d+)?)\b/g;
  while ((m = objRangeRe.exec(src)) !== null) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && b > a && a < totalDurSec) {
      located.push({ startSec: a, endSec: Math.min(totalDurSec, b), charStart: m.index });
    }
  }

  const seqRe = /<Sequence\b[^>]*\bfrom=\{\s*(\d+)\s*\}[^>]*\bdurationInFrames=\{\s*(\d+)\s*\}/g;
  while ((m = seqRe.exec(src)) !== null) {
    const fromF = Number(m[1]);
    const durF = Number(m[2]);
    if (Number.isFinite(fromF) && Number.isFinite(durF) && durF >= 10) {
      const a = fromF / fps;
      const b = Math.min(totalDurSec, (fromF + durF) / fps);
      if (b > a && a < totalDurSec) {
        located.push({ startSec: a, endSec: b, charStart: m.index });
      }
    }
  }

  const frameObjRe = /\{\s*[^}]*\bfrom\s*:\s*(\d+)\s*,\s*(?:dur|durationInFrames)\s*:\s*(\d+)\b/g;
  while ((m = frameObjRe.exec(src)) !== null) {
    const fromF = Number(m[1]);
    const durF = Number(m[2]);
    if (Number.isFinite(fromF) && Number.isFinite(durF) && durF >= 15) {
      const a = fromF / fps;
      const b = Math.min(totalDurSec, (fromF + durF) / fps);
      if (b > a && a < totalDurSec) {
        located.push({ startSec: a, endSec: b, charStart: m.index });
      }
    }
  }

  const seriesSeqRe = /<(?:TransitionSeries|Series)\.Sequence\b[^>]*\bdurationInFrames=\{\s*(\d+)\s*\}/g;
  let cursorF = 0;
  while ((m = seriesSeqRe.exec(src)) !== null) {
    const durF = Number(m[1]);
    if (Number.isFinite(durF) && durF >= 12) {
      const a = cursorF / fps;
      const b = Math.min(totalDurSec, (cursorF + durF) / fps);
      if (b > a && a < totalDurSec) {
        located.push({ startSec: a, endSec: b, charStart: m.index });
      }
      cursorF += durF;
    }
  }

  // Deduplicate by startSec preserving order
  located.sort((a, b) => a.startSec - b.startSec);
  const scenes: LocatedScene[] = [];
  for (const sc of located) {
    if (scenes.length === 0 || Math.abs(sc.startSec - scenes[scenes.length - 1].startSec) >= 0.35) {
      scenes.push(sc);
    }
  }

  const clampSec = (t: number) => Number(Math.max(0.1, Math.min(totalDurSec - 0.1, t)).toFixed(2));
  const midOf = (sc: LocatedScene, frac = 0.52) => clampSec(sc.startSec + Math.max(0.15, (sc.endSec - sc.startSec) * frac));

  // Case A: Focused patch -> jump straight to the scene containing the patched line!
  if (scenes.length > 0 && Array.isArray(params.patchedCharOffsets) && params.patchedCharOffsets.length > 0) {
    const byChar = [...scenes].sort((a, b) => a.charStart - b.charStart);
    const editPos = params.patchedCharOffsets[0];
    let matched: LocatedScene | null = null;
    for (let i = 0; i < byChar.length; i++) {
      const cur = byChar[i];
      const nextChar = i + 1 < byChar.length ? byChar[i + 1].charStart : src.length;
      if (editPos >= cur.charStart && editPos < nextChar) {
        matched = cur;
        break;
      }
    }
    if (matched) {
      const focusIdx = scenes.indexOf(matched);
      if (focusIdx >= 0) {
        const pts: number[] = [];
        if (focusIdx > 0) pts.push(midOf(scenes[focusIdx - 1], 0.55));
        pts.push(midOf(matched, 0.22));
        pts.push(midOf(matched, 0.52));
        pts.push(midOf(matched, 0.82));
        if (focusIdx + 1 < scenes.length) pts.push(midOf(scenes[focusIdx + 1], 0.5));
        if (focusIdx + 2 < scenes.length) pts.push(midOf(scenes[focusIdx + 2], 0.5));
        else if (focusIdx > 1) pts.unshift(midOf(scenes[focusIdx - 2], 0.5));
        return Array.from(new Set(pts)).sort((a, b) => a - b).slice(0, 6);
      }
    }
  }

  // Case B: Panoramic multi-scene spread across the entire video (up to maxTiles, e.g. 16 in 4x4 so Reels have ZERO blind spots!)
  if (scenes.length > 0) {
    if (scenes.length <= maxTiles) {
      return Array.from(new Set(scenes.map((sc) => midOf(sc, 0.52)))).sort((a, b) => a - b);
    }
    const chosen: number[] = [];
    for (let k = 0; k < maxTiles; k++) {
      const idx = Math.min(scenes.length - 1, Math.round(((scenes.length - 1) * k) / Math.max(1, maxTiles - 1)));
      chosen.push(midOf(scenes[idx], 0.52));
    }
    return Array.from(new Set(chosen)).sort((a, b) => a - b);
  }

  // Fallback when no static scene bounds exist: evenly spaced timestamps across 4% -> 94% of the video
  const fallbackCount = Math.min(maxTiles, 8);
  const chosenFallback: number[] = [];
  for (let k = 0; k < fallbackCount; k++) {
    const frac = 0.04 + (0.9 * k) / Math.max(1, fallbackCount - 1);
    chosenFallback.push(clampSec(totalDurSec * frac));
  }
  return Array.from(new Set(chosenFallback)).sort((a, b) => a - b);
}

/**
 * Picks an automatic zero-blind-spot sampling interval based on total window duration
 * so short Reels get ~1.5s granularity and 15-20 min YouTube documentaries get ~8s granularity
 * (fitting cleanly into 6-8 4x4 storyboard sheets covering 100% of the timeline in a single call!).
 */
function pickDefaultIntervalSec(windowDurSec: number): number {
  if (windowDurSec <= 25) return 1.0;
  if (windowDurSec <= 75) return 2.0;
  if (windowDurSec <= 180) return 3.0;
  if (windowDurSec <= 420) return 5.0;
  if (windowDurSec <= 1100) return 8.0;
  if (windowDurSec <= 2400) return 15.0;
  return 25.0;
}

/**
 * Builds the complete ordered list of sample points covering [rangeStartSec, rangeEndSec] with ZERO blind spots.
 */
function buildAuditSamplePlan(params: {
  durationInFrames: number;
  fps: number;
  startSec?: number;
  endSec?: number;
  intervalSec?: number;
  mode?: TimelineAuditMode;
  explicitFrames?: number[];
  explicitTimestampsSec?: number[];
  tsxSourcePath?: string;
  editorialContext?: EditorialAuditContext | null;
}): { points: TimelineSamplePoint[]; resolvedIntervalSec: number; resolvedMode: TimelineAuditMode } {
  const maxFrame = Math.max(0, params.durationInFrames - 1);
  const totalDurSec = params.durationInFrames / params.fps;

  // Explicit frames/timestamps override
  if (
    (Array.isArray(params.explicitFrames) && params.explicitFrames.length > 0) ||
    (Array.isArray(params.explicitTimestampsSec) && params.explicitTimestampsSec.length > 0)
  ) {
    const rawFrames: number[] = [];
    if (Array.isArray(params.explicitFrames)) {
      for (const f of params.explicitFrames) {
        const n = Math.round(Number(f));
        if (Number.isFinite(n)) rawFrames.push(Math.max(0, Math.min(maxFrame, n)));
      }
    }
    if (Array.isArray(params.explicitTimestampsSec)) {
      for (const t of params.explicitTimestampsSec) {
        const n = Math.round(Number(t) * params.fps);
        if (Number.isFinite(n)) rawFrames.push(Math.max(0, Math.min(maxFrame, n)));
      }
    }
    const uniqueFrames = Array.from(new Set(rawFrames)).sort((a, b) => a - b);
    const points: TimelineSamplePoint[] = uniqueFrames.map((frame, i) => {
      const timeSec = Number((frame / params.fps).toFixed(2));
      return { index: i + 1, frame, timeSec, timecode: formatTimecode(timeSec), source: "explicit" };
    });
    return { points, resolvedIntervalSec: 0, resolvedMode: "explicit" };
  }

  const rangeStartSec = Math.max(0, Math.min(totalDurSec, params.startSec ?? 0));
  const rangeEndSec = Math.max(
    rangeStartSec + 0.1,
    Math.min(totalDurSec, params.endSec ?? totalDurSec),
  );
  const windowDur = Math.max(0.2, rangeEndSec - rangeStartSec);

  const requestedMode: TimelineAuditMode = params.mode || "hybrid";

  // Dedicated MOTION FILMSTRIP mode: emits 3 frames per scene [15% | 50% | 85%] so each 3-column row
  // reveals clip motion, animation entry/exit, frozen B-roll, or unexpected internal stock cuts!
  if (requestedMode === "motion") {
    const points: TimelineSamplePoint[] = [];
    const modularScenes = (params.editorialContext?.scenes || []).filter(
      (s) => s.endSec > rangeStartSec + 0.05 && s.startSec < rangeEndSec - 0.05,
    );
    const tsxScenes =
      modularScenes.length === 0
        ? extractTsxSceneRanges(params.tsxSourcePath, params.fps, totalDurSec).filter(
            (s) => s.endSec > rangeStartSec + 0.05 && s.startSec < rangeEndSec - 0.05,
          )
        : [];
    const effectiveMotionScenes = modularScenes.length > 0 ? modularScenes : tsxScenes;
    if (effectiveMotionScenes.length > 0) {
      for (const sc of effectiveMotionScenes) {
        const dur = Math.max(0.6, sc.endSec - sc.startSec);
        const stops: Array<{ frac: number; role: "15%" | "50%" | "85%"; src: TimelineSamplePoint["source"] }> = [
          { frac: 0.15, role: "15%", src: "motion_start" },
          { frac: 0.5, role: "50%", src: "motion_mid" },
          { frac: 0.85, role: "85%", src: "motion_end" },
        ];
        for (const st of stops) {
          const sec = Math.max(0, Math.min(totalDurSec - 0.05, sc.startSec + dur * st.frac));
          const frame = Math.max(0, Math.min(maxFrame, Math.round(sec * params.fps)));
          const timeSec = Number((frame / params.fps).toFixed(2));
          points.push({
            index: points.length + 1,
            frame,
            timeSec,
            timecode: formatTimecode(timeSec),
            source: st.src,
            sceneId: sc.id,
            motionRole: st.role,
          });
        }
      }
      return { points, resolvedIntervalSec: 0, resolvedMode: "motion" };
    }
    // Fallback for non-modular videos: split window into segments and emit 3 frames [15%, 50%, 85%] per segment
    const segStep = params.intervalSec && params.intervalSec > 0 ? Math.max(2, params.intervalSec) : 6;
    for (let s = rangeStartSec; s < rangeEndSec - 0.2; s += segStep) {
      const e = Math.min(rangeEndSec, s + segStep);
      const dur = Math.max(0.5, e - s);
      const stops: Array<{ frac: number; role: "15%" | "50%" | "85%"; src: TimelineSamplePoint["source"] }> = [
        { frac: 0.15, role: "15%", src: "motion_start" },
        { frac: 0.5, role: "50%", src: "motion_mid" },
        { frac: 0.85, role: "85%", src: "motion_end" },
      ];
      for (const st of stops) {
        const sec = Math.max(0, Math.min(totalDurSec - 0.05, s + dur * st.frac));
        const frame = Math.max(0, Math.min(maxFrame, Math.round(sec * params.fps)));
        const timeSec = Number((frame / params.fps).toFixed(2));
        points.push({
          index: points.length + 1,
          frame,
          timeSec,
          timecode: formatTimecode(timeSec),
          source: st.src,
          motionRole: st.role,
        });
      }
    }
    return { points, resolvedIntervalSec: segStep, resolvedMode: "motion" };
  }

  const intervalSec =
    params.intervalSec !== undefined && Number.isFinite(params.intervalSec) && params.intervalSec > 0
      ? Math.max(0.25, Math.min(60, params.intervalSec))
      : pickDefaultIntervalSec(windowDur);

  const candidates: Array<{ sec: number; source: TimelineSamplePoint["source"]; sceneId?: string }> = [];

  // Prefer exact modular scenes when available in `scenes` mode (zero extra start/end clutter, 1 tile = 1 exact scene!)
  const modularInRange = (params.editorialContext?.scenes || []).filter(
    (s) => s.endSec > rangeStartSec + 0.05 && s.startSec < rangeEndSec - 0.05,
  );
  if (requestedMode === "scenes" && modularInRange.length > 0) {
    for (const sc of modularInRange) {
      const mid = Math.max(rangeStartSec, Math.min(rangeEndSec - 0.05, sc.startSec + (sc.endSec - sc.startSec) * 0.5));
      candidates.push({ sec: Number(mid.toFixed(2)), source: "scene", sceneId: sc.id });
    }
  } else {
    // Always check opening (slightly past frame 0 to catch animations + exact start if near 0)
    candidates.push({ sec: rangeStartSec === 0 ? Math.min(0.4, totalDurSec * 0.05) : rangeStartSec, source: "start" });

    // Scene midpoints from TSX source (or modular VIDEO_SPEC) — guarantees EVERY scene is audited with ZERO blind spots!
    const sceneMids =
      requestedMode === "scenes" || requestedMode === "hybrid"
        ? extractSceneMidpointsFromTsx(params.tsxSourcePath, params.fps, totalDurSec).filter(
            (t) => t >= rangeStartSec && t <= rangeEndSec,
          )
        : [];

    if (requestedMode === "uniform" || requestedMode === "hybrid") {
      for (let t = rangeStartSec + intervalSec; t < rangeEndSec - intervalSec * 0.35; t += intervalSec) {
        if (sceneMids.length > 0 && sceneMids.some((sm) => Math.abs(sm - t) < Math.max(1.5, intervalSec * 0.45))) {
          continue;
        }
        candidates.push({ sec: Number(t.toFixed(2)), source: "interval" });
      }
    }

    if (sceneMids.length > 0) {
      const minSep = requestedMode === "scenes" ? 0.35 : 0.45;
      for (const sm of sceneMids) {
        const tooClose = candidates.some((c) => Math.abs(c.sec - sm) < minSep);
        if (!tooClose) {
          candidates.push({ sec: sm, source: "scene" });
        }
      }
    }

    // Always check closing frame!
    const closingSec = Math.max(rangeStartSec, Math.min(totalDurSec - 0.15, rangeEndSec - 0.15));
    candidates.push({ sec: Number(closingSec.toFixed(2)), source: "end" });
  }

  // Sort & deduplicate by clamped frame
  candidates.sort((a, b) => a.sec - b.sec);
  const seenFrames = new Set<number>();
  const points: TimelineSamplePoint[] = [];
  for (const c of candidates) {
    const frame = Math.max(0, Math.min(maxFrame, Math.round(c.sec * params.fps)));
    if (seenFrames.has(frame)) continue;
    seenFrames.add(frame);
    const timeSec = Number((frame / params.fps).toFixed(2));
    points.push({
      index: points.length + 1,
      frame,
      timeSec,
      timecode: formatTimecode(timeSec),
      source: c.source,
      ...(c.sceneId ? { sceneId: c.sceneId } : {}),
    });
  }

  return { points, resolvedIntervalSec: intervalSec, resolvedMode: requestedMode };
}

/**
 * Fast pixel-level visual analyzer using FFmpeg raw grayscale 16x9 thumbnail decode (~15ms per tile):
 * computes exact mean brightness, luminance stdDev (contrast/detail), and a 144-byte thumbnail signature
 * to detect black frames, empty solid frames, and frozen/stuck visual runs.
 */
async function analyzeImagePixels(imagePath: string): Promise<TilePixelMetrics> {
  try {
    const { stdout } = await execFileAsync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        imagePath,
        "-vf",
        "scale=16:9:flags=area,format=gray",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "pipe:1",
      ],
      { encoding: "buffer", timeout: 8_000, maxBuffer: 64 * 1024 },
    );
    const buf = stdout as unknown as Buffer;
    if (!buf || buf.length < 16) {
      return { meanLuma: 128, stdDevLuma: 30 };
    }
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i];
    const mean = sum / buf.length;
    let varSum = 0;
    for (let i = 0; i < buf.length; i++) {
      const d = buf[i] - mean;
      varSum += d * d;
    }
    const std = Math.sqrt(varSum / buf.length);
    return {
      meanLuma: Number(mean.toFixed(1)),
      stdDevLuma: Number(std.toFixed(1)),
      thumbLuma: new Uint8Array(buf),
    };
  } catch {
    return { meanLuma: 128, stdDevLuma: 30 };
  }
}

function computeThumbMad(a?: Uint8Array, b?: Uint8Array): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 999;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff += Math.abs(a[i] - b[i]);
  return diff / a.length;
}

/**
 * Runs a complete zero-blind-spot visual audit across a Remotion composition's timeline:
 * - Opens a single Chromium browser instance and renders all sampled frames rapidly in parallel batches.
 * - Analyzes every rendered frame's pixels for black screens, empty solid screens, frozen visuals, and render errors.
 * - Burns exact tile index, timecode (MM:SS.d), frame number, and alert borders onto every tile.
 * - Stitches crisp 4x4 (or 4x3) storyboard contact sheets saved to STILLS_DIR and returned as base64 for agent vision.
 */
export async function executeTimelineVisualAudit(params: {
  serveUrl: string;
  compositionId: string;
  inputProps?: Record<string, unknown>;
  stillsDir: string;
  mediaDir?: string;
  baseUrl: string;
  tsxSourcePath?: string;
  mode?: TimelineAuditMode;
  chapterIndex?: number;
  startSec?: number;
  endSec?: number;
  intervalSec?: number;
  frames?: number[];
  timestampsSec?: number[];
  cols?: number;
  rows?: number;
  page?: number;
  maxSheets?: number;
  concurrency?: number;
  returnBase64?: boolean;
  /** Runs real Chromium DOM layout & collision geometry checks across audited frames (default: true). */
  checkLayout?: boolean;
  /** Safe-zone preset for layout geometry audit & X-Ray guide overlay (default: "auto"). */
  safeZonePreset?: SafeZonePreset;
  /** Draws translucent cyan Safe-Zone guide + red X-Ray collision boxes on Contact Sheet tiles (default: true). */
  drawGuides?: boolean;
  /** Uses larger, sharper tiles (ideal for scene-level Art Direction QA). */
  highResTiles?: boolean;
}): Promise<TimelineVisualAuditResult> {
  const startedAt = Date.now();
  const composition = await selectComposition({
    serveUrl: params.serveUrl,
    id: params.compositionId,
    inputProps: params.inputProps || {},
  });

  const editorialContext = loadEditorialAuditContext(params.mediaDir, params.compositionId, params.tsxSourcePath);
  const totalChapters = editorialContext && editorialContext.chapters.length > 0 ? editorialContext.chapters.length : undefined;

  let effectiveStartSec = params.startSec;
  let effectiveEndSec = params.endSec;
  let resolvedChapterIndex: number | undefined;
  if (
    typeof params.chapterIndex === "number" &&
    Number.isFinite(params.chapterIndex) &&
    editorialContext &&
    editorialContext.chapters.length > 0
  ) {
    const chIdx = Math.max(0, Math.min(editorialContext.chapters.length - 1, Math.round(params.chapterIndex)));
    const ch = editorialContext.chapters[chIdx];
    resolvedChapterIndex = chIdx;
    if (effectiveStartSec === undefined) effectiveStartSec = ch.startSec;
    if (effectiveEndSec === undefined) effectiveEndSec = ch.endSec;
  }

  const totalDurSec = Number((composition.durationInFrames / composition.fps).toFixed(2));
  const isPortrait = composition.height > composition.width;
  const isMotionMode = params.mode === "motion";
  // In motion filmstrip mode, 3 columns = 1 complete scene [15% | 50% | 85%] per row!
  // For vertical Reels (9:16), default to crisp 2x2 sheets (4 large tiles/sheet, ~4x more pixel area)
  // while keeping landscape YouTube (16:9) sheets 100% untouched (4x4 / 3x4).
  const cols = isMotionMode
    ? 3
    : Math.max(2, Math.min(5, Math.round(params.cols ?? (isPortrait ? 2 : 4))));
  const rows = Math.max(
    2,
    Math.min(5, Math.round(params.rows ?? (isMotionMode ? (isPortrait ? 2 : 4) : isPortrait ? 2 : 4))),
  );
  const tilesPerSheet = cols * rows;
  const maxSheets = Math.max(1, Math.min(12, Math.round(params.maxSheets ?? (isMotionMode ? (isPortrait ? 6 : 4) : 8))));
  const maxFramesPerPage = tilesPerSheet * maxSheets;
  const page = Math.max(1, Math.round(params.page ?? 1));
  const concurrency = Math.max(1, Math.min(5, Math.round(params.concurrency ?? 3)));

  const { points: allPoints, resolvedIntervalSec, resolvedMode } = buildAuditSamplePlan({
    durationInFrames: composition.durationInFrames,
    fps: composition.fps,
    startSec: effectiveStartSec,
    endSec: effectiveEndSec,
    intervalSec: params.intervalSec,
    mode: params.mode,
    explicitFrames: params.frames,
    explicitTimestampsSec: params.timestampsSec,
    tsxSourcePath: params.tsxSourcePath,
    editorialContext,
  });

  const totalPages = Math.max(1, Math.ceil(allPoints.length / maxFramesPerPage));
  const safePage = Math.min(page, totalPages);
  const pageStartIdx = (safePage - 1) * maxFramesPerPage;
  const pagePoints = allPoints.slice(pageStartIdx, pageStartIdx + maxFramesPerPage);

  // Target tile size: vertical 2x2 Reels get large sharp 500x888 tiles so VLMs see fine lines, cutouts & kerning;
  // landscape YouTube (16:9) stays at its proven 384x216 / 440x248 sizing.
  const tileW = isPortrait
    ? cols <= 2
      ? 500
      : params.highResTiles || isMotionMode
        ? 340
        : 280
    : params.highResTiles
      ? 440
      : 384;
  const tileH = isPortrait
    ? cols <= 2
      ? 888
      : params.highResTiles || isMotionMode
        ? 604
        : 498
    : params.highResTiles
      ? 248
      : 216;
  const hasEditorialFooter = Boolean(editorialContext);
  const footerH = hasEditorialFooter ? 42 : 0;
  const fullTileH = tileH + footerH;
  const renderScale = Number(
    Math.max(0.18, Math.min(0.6, Math.max(tileW / Math.max(1, composition.width), tileH / Math.max(1, composition.height)))).toFixed(3),
  );
  const fontFile = findSystemFontFile();
  const fontArg = fontFile ? `:fontfile='${escapeDrawtext(fontFile)}'` : "";

  fs.mkdirSync(params.stillsDir, { recursive: true });
  const tempDir = path.join(params.stillsDir, `.tla_${crypto.randomUUID().slice(0, 8)}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const browser = await openBrowser("chrome");

  try {
    // Run fast single-tab Chromium DOM Layout & Collision Audit BEFORE burning Contact Sheet tiles
    // so tiles get real cyan Safe-Zone guides and red/amber X-Ray collision/overflow boxes!
    const shouldCheckLayout = params.checkLayout !== false;
    const shouldDrawGuides = params.drawGuides !== false;
    let layoutSummary: CompositionLayoutAuditSummary | null = null;
    if (shouldCheckLayout && pagePoints.length > 0) {
      try {
        // Prioritize scene midpoints + evenly distributed frames (up to 24 frames per page)
        const layoutFrames: number[] = [];
        if (pagePoints.length <= 24) {
          layoutFrames.push(...pagePoints.map((p) => p.frame));
        } else {
          const step = pagePoints.length / 24;
          for (let i = 0; i < 24; i++) {
            layoutFrames.push(pagePoints[Math.min(pagePoints.length - 1, Math.floor(i * step))].frame);
          }
        }
        layoutSummary = await auditCompositionLayoutGeometry({
          serveUrl: params.serveUrl,
          composition,
          inputProps: params.inputProps,
          frames: layoutFrames,
          safeZonePreset: params.safeZonePreset || "auto",
          puppeteerInstance: browser,
          maxFrames: 24,
        });
      } catch (layoutErr) {
        console.warn("[timelineAuditService] DOM layout audit fallback warning:", layoutErr);
      }
    }

    interface RenderedTileInfo {
      point: TimelineSamplePoint;
      localIdx: number;
      rawPath: string;
      labeledPath: string;
      metrics?: TilePixelMetrics;
      status: AuditedTimelineFrame["status"];
      note?: string;
      layoutFrame?: FrameLayoutAuditResult;
      sceneInfo?: EditorialSceneInfo;
      spokenText?: string;
      motionScore?: number;
    }

    const renderedTiles: RenderedTileInfo[] = new Array(pagePoints.length);
    let nextQueueIdx = 0;

    const worker = async () => {
      while (true) {
        const idx = nextQueueIdx++;
        if (idx >= pagePoints.length) break;
        const pt = pagePoints[idx];
        const rawPath = path.join(tempDir, `raw_${String(idx).padStart(4, "0")}.jpg`);
        const labeledPath = path.join(tempDir, `tile_${String(idx).padStart(4, "0")}.jpg`);
        const layoutFrame = layoutSummary?.byFrame?.[pt.frame];

        let status: AuditedTimelineFrame["status"] = "ok";
        let note: string | undefined;
        let metrics: TilePixelMetrics | undefined;

        try {
          await renderStill({
            composition,
            serveUrl: params.serveUrl,
            output: rawPath,
            frame: pt.frame,
            imageFormat: "jpeg",
            jpegQuality: params.highResTiles ? 84 : 80,
            scale: renderScale,
            inputProps: params.inputProps || {},
            puppeteerInstance: browser,
          });

          metrics = await analyzeImagePixels(rawPath);
          if (metrics.meanLuma < 11 && metrics.stdDevLuma < 10) {
            status = "black_frame";
            note = `Pantalla negra detectada (brillo=${metrics.meanLuma}, contraste=${metrics.stdDevLuma})`;
          } else if (metrics.stdDevLuma < 5.5) {
            status = "blank_solid_frame";
            note = `Cuadro vacío/color sólido sin elementos visibles (brillo=${metrics.meanLuma}, contraste=${metrics.stdDevLuma})`;
          } else if (layoutFrame && layoutFrame.errorCount > 0) {
            status = "layout_issue";
            note = layoutFrame.defects
              .filter((d) => d.severity === "error")
              .map((d) => d.message)
              .slice(0, 2)
              .join(" | ");
          }
        } catch (err) {
          status = "render_error";
          note = `Error renderizando frame ${pt.frame}: ${err instanceof Error ? err.message.slice(0, 140) : String(err)}`;
        }

        // Burn crisp timecode + tile index + optional cyan Safe-Zone guide & red X-Ray collision boxes
        const hasLayoutWarn = Boolean(layoutFrame && layoutFrame.errorCount === 0 && layoutFrame.warningCount > 0);
        const badgeTag =
          status === "black_frame"
            ? " !NEGRO"
            : status === "blank_solid_frame"
              ? " !VACIO"
              : status === "render_error"
                ? " !ERROR"
                : status === "layout_issue"
                  ? ` !LAYOUT(${layoutFrame?.errorCount || 1})`
                  : hasLayoutWarn
                    ? " ~MARGEN"
                    : "";
        const roleTag = pt.motionRole ? ` (${pt.motionRole.replace("%", "pct")})` : "";
        const labelText = escapeDrawtext(
          `#${String(pt.index).padStart(2, "0")} ${pt.timecode}${roleTag} f${pt.frame}${badgeTag}`,
        );
        const badgeColor =
          status === "ok"
            ? hasLayoutWarn
              ? "0x92400e@0.86"
              : "black@0.78"
            : status === "layout_issue"
              ? "0xb91c1c@0.92"
              : "red@0.90";

        // Resolve editorial scene + real spoken Whisper phrase for audio<->visual verification!
        const sceneInfo = editorialContext?.lookupSceneAtSec(pt.timeSec, pt.sceneId);
        const spokenText = editorialContext
          ? sceneInfo
            ? editorialContext.lookupSpokenText(sceneInfo.startSec, sceneInfo.endSec)
            : editorialContext.lookupSpokenText(Math.max(0, pt.timeSec - 1.5), pt.timeSec + 1.5)
          : "";
        const maxBannerChars = Math.max(26, Math.floor((tileW - 16) / 7));
        const footerLine1 = sceneInfo
          ? sanitizeBannerText(
              `${sceneInfo.id} | ${sceneInfo.type} (${sceneInfo.durationSec}s)${pt.motionRole ? ` [${pt.motionRole.replace("%", "pct")}]` : ""}`,
              maxBannerChars,
            )
          : "";
        const footerLine2 = spokenText
          ? sanitizeBannerText(spokenText, maxBannerChars)
          : sceneInfo?.assetFile
            ? sanitizeBannerText(`asset: ${sceneInfo.assetFile}`, maxBannerChars)
            : "";

        const footerFilters = hasEditorialFooter
          ? [
              `pad=${tileW}:${fullTileH}:0:0:color=#020617`,
              `drawbox=x=0:y=${tileH}:w=${tileW}:h=1:color=0x334155@0.9:t=fill`,
              ...(footerLine1
                ? [`drawtext=text='${escapeDrawtext(footerLine1)}'${fontArg}:x=8:y=${tileH + 5}:fontsize=12:fontcolor=#fbbf24`]
                : []),
              ...(footerLine2
                ? [`drawtext=text='${escapeDrawtext(footerLine2)}'${fontArg}:x=8:y=${tileH + 23}:fontsize=11:fontcolor=#f8fafc`]
                : []),
            ]
          : [];

        if (fs.existsSync(rawPath)) {
          const xrayParts = shouldDrawGuides
            ? buildFfmpegXRayFilterParts({
                tileW,
                tileH,
                canvasW: composition.width,
                canvasH: composition.height,
                safeInsets: layoutFrame?.safeInsets || layoutSummary?.safeInsets,
                highlightBoxes: layoutFrame?.highlightBoxes,
                showSafeZoneGuide: true,
              })
            : [];
          const vfParts = [
            `scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease`,
            `pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#0b1120`,
            ...xrayParts,
            ...(status !== "ok"
              ? [`drawbox=x=0:y=0:w=${tileW}:h=${tileH}:color=${status === "layout_issue" ? "red@0.85" : "red@0.95"}:t=3`]
              : []),
            `drawbox=x=4:y=4:w=${Math.min(tileW - 8, status === "ok" && !hasLayoutWarn ? 248 : 300)}:h=24:color=${badgeColor}:t=fill`,
            `drawtext=expansion=none:text='${labelText}'${fontArg}:x=10:y=9:fontsize=13:fontcolor=white`,
            ...footerFilters,
          ];
          await execFileAsync(
            "ffmpeg",
            [
              "-y",
              "-hide_banner",
              "-loglevel",
              "error",
              "-i",
              rawPath,
              "-vf",
              vfParts.join(","),
              "-frames:v",
              "1",
              "-q:v",
              "4",
              labeledPath,
            ],
            { timeout: 15_000 },
          );
        } else {
          // Synthesize a clear red error tile so the contact sheet grid stays aligned
          const vfParts = [
            `drawbox=x=0:y=0:w=${tileW}:h=${tileH}:color=red@0.95:t=5`,
            `drawtext=text='${labelText}'${fontArg}:x=12:y=12:fontsize=15:fontcolor=white`,
            ...footerFilters,
          ];
          await execFileAsync(
            "ffmpeg",
            [
              "-y",
              "-hide_banner",
              "-loglevel",
              "error",
              "-f",
              "lavfi",
              "-i",
              `color=c=#3b0a0a:s=${tileW}x${tileH}:d=1`,
              "-vf",
              vfParts.join(","),
              "-frames:v",
              "1",
              "-q:v",
              "4",
              labeledPath,
            ],
            { timeout: 15_000 },
          );
        }

        renderedTiles[idx] = {
          point: pt,
          localIdx: idx,
          rawPath,
          labeledPath,
          metrics,
          status,
          note,
          layoutFrame,
          sceneInfo,
          spokenText,
        };
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, pagePoints.length)) }, () => worker()));

    // Detect frozen visual runs (3+ consecutive identical tiles spanning >= 12s)
    const frozenRuns: FrozenVisualRun[] = [];
    let runStart = -1;
    let diffSum = 0;
    let diffCount = 0;

    const flushFrozenRun = (endIdx: number) => {
      if (runStart < 0) return;
      const tileCount = endIdx - runStart + 1;
      const firstPt = renderedTiles[runStart].point;
      const lastPt = renderedTiles[endIdx].point;
      const durSec = Number((lastPt.timeSec - firstPt.timeSec).toFixed(2));
      if (tileCount >= 3 && durSec >= 12) {
        const avgDiff = Number((diffCount > 0 ? diffSum / diffCount : 0).toFixed(2));
        frozenRuns.push({
          startFrame: firstPt.frame,
          endFrame: lastPt.frame,
          startSec: firstPt.timeSec,
          endSec: lastPt.timeSec,
          durationSec: durSec,
          tileCount,
          avgDiff,
          reason: `Visual prácticamente estático/congelado durante ${durSec}s (${tileCount} cuadros consecutivos entre ${firstPt.timecode} y ${lastPt.timecode}, diferencia media=${avgDiff})`,
        });
      }
      runStart = -1;
      diffSum = 0;
      diffCount = 0;
    };

    for (let i = 1; i < renderedTiles.length; i++) {
      const prev = renderedTiles[i - 1];
      const curr = renderedTiles[i];
      const mad = computeThumbMad(prev.metrics?.thumbLuma, curr.metrics?.thumbLuma);
      if (prev.status === "ok" && curr.status === "ok" && mad < 2.2) {
        if (runStart < 0) runStart = i - 1;
        diffSum += mad;
        diffCount++;
      } else {
        flushFrozenRun(i - 1);
      }
    }
    flushFrozenRun(renderedTiles.length - 1);

    // Automatic Motion & B-roll Duration Sensors (0 extra vision tokens!)
    const motionAlerts: MotionAuditAlert[] = [];
    const seenDurationCheckedScenes = new Set<string>();

    // Sensor A (all modes): detect single-clip B-roll videos shorter than their scene duration (would loop/restart!)
    if (editorialContext) {
      for (const t of renderedTiles) {
        const sc = t.sceneInfo;
        if (!sc || seenDurationCheckedScenes.has(sc.id)) continue;
        seenDurationCheckedScenes.add(sc.id);
        if (sc.hasVideoBroll && sc.brollUrls.length === 1) {
          const clipDur = editorialContext.probeClipDurationSec(sc.brollUrls[0]);
          if (clipDur !== null && clipDur < sc.durationSec - 0.6) {
            motionAlerts.push({
              sceneId: sc.id,
              code: "BROLL_SHORTER_THAN_SCENE",
              timecode: formatTimecode(sc.startSec),
              detail: `Escena "${sc.id}" dura ${sc.durationSec}s pero su clip "${sc.assetFile || "broll"}" solo dura ${clipDur}s (se reiniciará/hará loop al segundo ${clipDur}s).`,
            });
          }
        }
      }
    }

    // Sensor B (`mode: "motion"`): compare 15% -> 50% -> 85% within each scene for frozen video, hard internal cuts, or black flashes!
    if (resolvedMode === "motion") {
      const bySceneGroup = new Map<string, RenderedTileInfo[]>();
      for (const t of renderedTiles) {
        const groupKey = t.sceneInfo?.id || t.point.sceneId || `row_${Math.floor(t.localIdx / 3)}`;
        const arr = bySceneGroup.get(groupKey) || [];
        arr.push(t);
        bySceneGroup.set(groupKey, arr);
      }
      for (const [scKey, group] of bySceneGroup.entries()) {
        if (group.length < 3) continue;
        const [t15, t50, t85] = group;
        // Skip pixel-diff math if any sample failed to render (already reported in renderErrors!)
        if (group.some((g) => g.status === "render_error" || !g.metrics?.thumbLuma)) {
          continue;
        }
        const mad1 = computeThumbMad(t15.metrics?.thumbLuma, t50.metrics?.thumbLuma);
        const mad2 = computeThumbMad(t50.metrics?.thumbLuma, t85.metrics?.thumbLuma);
        if (mad1 >= 900 || mad2 >= 900) continue;
        const avgMotion = Number(((mad1 + mad2) / 2).toFixed(1));
        for (const g of group) g.motionScore = avgMotion;

        const hasBlack = group.some((g) => g.status === "black_frame");
        const hasOk = group.some((g) => g.status === "ok");
        if (hasBlack && hasOk) {
          motionAlerts.push({
            sceneId: scKey,
            code: "BLACK_FLASH",
            timecode: t15.point.timecode,
            detail: `Escena "${scKey}" presentó un destello/cuadro negro momentáneo entre 15% y 85%.`,
          });
        } else if (t15.sceneInfo?.hasVideoBroll && mad1 < 1.8 && mad2 < 1.8) {
          motionAlerts.push({
            sceneId: scKey,
            code: "FROZEN_VIDEO",
            timecode: t15.point.timecode,
            detail: `Escena "${scKey}" con video B-roll ("${t15.sceneInfo.assetFile || "video"}") prácticamente congelada entre 15%, 50% y 85% (motionScore=${avgMotion}).`,
          });
        } else if (t15.sceneInfo?.hasVideoBroll && t15.sceneInfo.brollUrls.length === 1 && (mad1 > 38 || mad2 > 38)) {
          motionAlerts.push({
            sceneId: scKey,
            code: "INTERNAL_HARD_CUT",
            timecode: t50.point.timecode,
            detail: `Escena "${scKey}" tiene un cambio brusco de plano dentro del mismo clip de stock "${t15.sceneInfo.assetFile || "video"}" (salto MAD=${Math.max(mad1, mad2).toFixed(1)}). Verifica en la tira [15%|50%|85%] si la segunda parte sigue cuadrando con el audio.`,
          });
        }
      }
    }

    // Stitch tiles into numbered storyboard contact sheets
    const totalSheets = Math.max(1, Math.ceil(renderedTiles.length / tilesPerSheet));
    const sheets: TimelineAuditSheet[] = [];
    const stills: TimelineVisualAuditResult["stills"] = [];
    const allAuditedFrames: AuditedTimelineFrame[] = [];

    for (let sIdx = 0; sIdx < totalSheets; sIdx++) {
      const chunk = renderedTiles.slice(sIdx * tilesPerSheet, (sIdx + 1) * tilesPerSheet);
      if (chunk.length === 0) continue;

      const sheetDir = path.join(tempDir, `sheet_${sIdx}`);
      fs.mkdirSync(sheetDir, { recursive: true });
      chunk.forEach((t, localI) => {
        fs.copyFileSync(t.labeledPath, path.join(sheetDir, `t_${String(localI).padStart(3, "0")}.jpg`));
      });

      const actualCols = Math.min(cols, chunk.length);
      const actualRows = Math.ceil(chunk.length / actualCols);
      const sheetId = `audit_${params.compositionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24)}_p${safePage}_s${sIdx + 1}_${crypto.randomUUID().slice(0, 6)}`;
      const imageFileName = `${sheetId}.jpg`;
      const outSheetPath = path.join(params.stillsDir, imageFileName);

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
          `tile=${actualCols}x${actualRows}:padding=4:margin=6:color=#020617`,
          "-frames:v",
          "1",
          "-q:v",
          "4",
          outSheetPath,
        ],
        { timeout: 25_000 },
      );

      const firstPt = chunk[0].point;
      const lastPt = chunk[chunk.length - 1].point;
      const downloadUrl = `${params.baseUrl}/stills/${imageFileName}`;
      const label = `Auditoría de línea de tiempo "${params.compositionId}" — Hoja ${sIdx + 1}/${totalSheets}${totalPages > 1 ? ` (Pág ${safePage}/${totalPages})` : ""} · ${firstPt.timecode}–${lastPt.timecode} (${chunk.length} cuadros)`;

      const sheetFrames: AuditedTimelineFrame[] = chunk.map((t) => ({
        index: t.point.index,
        frame: t.point.frame,
        timeSec: t.point.timeSec,
        timecode: t.point.timecode,
        sheetIndex: sIdx + 1,
        meanLuma: t.metrics?.meanLuma ?? null,
        stdDevLuma: t.metrics?.stdDevLuma ?? null,
        status: t.status,
        ...(t.sceneInfo ? { sceneId: t.sceneInfo.id, sceneType: t.sceneInfo.type } : {}),
        ...(t.spokenText ? { spokenText: t.spokenText.slice(0, 140) } : {}),
        ...(t.sceneInfo?.assetFile ? { assetFile: t.sceneInfo.assetFile } : {}),
        ...(t.point.motionRole ? { motionRole: t.point.motionRole } : {}),
        ...(t.motionScore !== undefined ? { motionScore: t.motionScore } : {}),
        ...(t.note ? { note: t.note } : {}),
        ...(t.layoutFrame ? { layoutErrorCount: t.layoutFrame.errorCount, layoutWarningCount: t.layoutFrame.warningCount } : {}),
        ...(t.layoutFrame && t.layoutFrame.defects.length > 0
          ? { layoutDefects: t.layoutFrame.defects.map((d) => `[${d.severity}] ${d.message}`) }
          : {}),
      }));
      allAuditedFrames.push(...sheetFrames);

      sheets.push({
        sheetIndex: sIdx + 1,
        totalSheets,
        cols: actualCols,
        rows: actualRows,
        frameCount: chunk.length,
        rangeSec: [firstPt.timeSec, lastPt.timeSec],
        rangeFrames: [firstPt.frame, lastPt.frame],
        imageFileName,
        downloadUrl,
        label,
        frames: sheetFrames,
      });

      const base64 =
        params.returnBase64 !== false
          ? `data:image/jpeg;base64,${fs.readFileSync(outSheetPath).toString("base64")}`
          : undefined;

      stills.push({
        id: sheetId,
        compositionId: params.compositionId,
        sheetIndex: sIdx + 1,
        fileName: imageFileName,
        downloadUrl,
        imageFormat: "jpeg",
        label,
        ...(base64 ? { base64 } : {}),
      });
    }

    const blackFrames = allAuditedFrames.filter((f) => f.status === "black_frame");
    const blankFrames = allAuditedFrames.filter((f) => f.status === "blank_solid_frame");
    const renderErrors = allAuditedFrames.filter((f) => f.status === "render_error");
    const layoutIssues = layoutSummary ? layoutSummary.issues : [];

    // Sensor: CAPTION_DESYNC_LOCAL_FRAME
    // Compares the visible caption text on screen (at t >= 8s) against the real Whisper transcript at that second.
    // If it has 0 overlap with the real spoken audio at `t` AND matches the opening 0..6.5s of the video,
    // the agent mounted a caption component inside <Sequence> using local useCurrentFrame() (restarting at 00:00)!
    const captionDesyncIssues: string[] = [];
    if (editorialContext) {
      const normWords = (s: string): string[] =>
        String(s || "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, " ")
          .trim()
          .split(" ")
          .filter((w) => w.length >= 4);

      const openingTokens = new Set(normWords(editorialContext.lookupSpokenText(0, 6.5)));
      if (openingTokens.size >= 3) {
        for (const tile of renderedTiles) {
          if (!tile || tile.point.timeSec < 8.0 || !tile.layoutFrame?.textBoxes?.length) continue;
          const capBoxes = tile.layoutFrame.textBoxes.filter((tb) => tb.y >= composition.height * 0.64);
          if (capBoxes.length === 0) continue;
          const onScreenCap = capBoxes.map((b) => b.text).join(" ").trim();
          const capTokens = normWords(onScreenCap);
          if (capTokens.length < 2) continue;

          const spokenWindow = editorialContext.lookupSpokenText(
            Math.max(0, tile.point.timeSec - 3.5),
            tile.point.timeSec + 3.5,
          );
          const nowTokens = new Set(normWords(spokenWindow));
          if (nowTokens.size < 2) continue;

          const matchesNow = capTokens.filter((tk) => nowTokens.has(tk)).length;
          const matchesOpening = capTokens.filter((tk) => openingTokens.has(tk)).length;
          if (matchesNow === 0 && matchesOpening >= 2 && matchesOpening / capTokens.length >= 0.5) {
            captionDesyncIssues.push(
              `[CAPTION_DESYNC_LOCAL_FRAME @ ${tile.point.timecode}] El subtítulo en pantalla ("${onScreenCap.slice(0, 60)}") corresponde al inicio del video (00:00) y NO al audio real de ${tile.point.timecode} ("${spokenWindow.slice(0, 70)}"). Causa: montaste subtítulos dentro de un <Sequence> usando useCurrentFrame() local sin sumar el inicio de la escena. Usa <SmartCaptions words={...} /> (de '../LayoutKit') montado UNA SOLA VEZ en la raíz FUERA de <Sequence> (o pásale offsetSec={b.s}).`,
            );
            if (captionDesyncIssues.length >= 2) break;
          }
        }
      }
    }

    const issues: string[] = [
      ...renderErrors.map((f) => `[${f.timecode} / f${f.frame}] ${f.note}`),
      ...blackFrames.map((f) => `[${f.timecode} / f${f.frame}] ${f.note}`),
      ...blankFrames.map((f) => `[${f.timecode} / f${f.frame}] ${f.note}`),
      ...frozenRuns.map((r) => r.reason),
      ...motionAlerts.map((a) => `[${a.code} · ${a.sceneId} @ ${a.timecode}] ${a.detail}`),
      ...captionDesyncIssues,
      ...layoutIssues,
    ];

    const coveredStart = pagePoints.length > 0 ? pagePoints[0].timeSec : 0;
    const coveredEnd = pagePoints.length > 0 ? pagePoints[pagePoints.length - 1].timeSec : totalDurSec;
    const hasMorePages = safePage < totalPages;
    const coveragePercent = Number(
      Math.min(100, (pagePoints.length / Math.max(1, allPoints.length)) * 100).toFixed(1),
    );

    const timelineAuditHint = hasMorePages
      ? `Página ${safePage}/${totalPages} completada (${coveredStart}s–${coveredEnd}s${resolvedChapterIndex !== undefined ? `, capítulo ${resolvedChapterIndex + 1}/${totalChapters}` : ""}). Para NO dejar fuera ninguna parte, llama 'audit_timeline' con page: ${safePage + 1} (o cambia chapterIndex).`
      : issues.length > 0
        ? `⛔ Se detectaron ${issues.length} alerta(s) visual/movimiento/layout (incluye ${motionAlerts.length} alertas de movimiento/duración de clips). Cada cuadro muestra su sceneId + frase real del audio al pie para validar coherencia audio↔imagen; corrige solo las escenas afectadas con 'update_youtube_scene' (o 'patch_composition' en TSX libre).`
        : `✅ Auditoría visual + audio↔imagen${resolvedMode === "motion" ? " + tiras de movimiento [15%|50%|85%]" : ""} completada (${pagePoints.length} cuadros en ${totalSheets} hoja(s), ${coveredStart}s–${coveredEnd}s): 0 colisiones, 0 pantallas negras/vacías, 0 alertas de movimiento. Revisa cada cuadro junto a la frase del audio impresa al pie para confirmar coherencia editorial.`;

    return {
      ok: true,
      compositionId: params.compositionId,
      totalDurationSec: totalDurSec,
      totalFrames: composition.durationInFrames,
      fps: composition.fps,
      width: composition.width,
      height: composition.height,
      mode: resolvedMode,
      intervalSec: resolvedIntervalSec,
      ...(resolvedChapterIndex !== undefined ? { chapterIndex: resolvedChapterIndex } : {}),
      ...(totalChapters !== undefined ? { totalChapters } : {}),
      page: safePage,
      totalPages,
      hasMorePages,
      ...(hasMorePages ? { nextPage: safePage + 1 } : {}),
      totalPlannedFrames: allPoints.length,
      sampledFrameCount: pagePoints.length,
      coveredRangeSec: [coveredStart, coveredEnd],
      coveragePercent,
      elapsedMs: Date.now() - startedAt,
      passedVisualCheck: issues.length === 0,
      issueCount: issues.length,
      blackFrames,
      blankFrames,
      renderErrors,
      frozenRuns,
      ...(motionAlerts.length > 0 ? { motionAlerts } : {}),
      ...(layoutSummary
        ? {
            layoutAudit: {
              auditedFrames: layoutSummary.auditedFrames,
              passedLayoutCheck: layoutSummary.passedLayoutCheck,
              totalErrors: layoutSummary.totalErrors,
              totalWarnings: layoutSummary.totalWarnings,
              resolvedPreset: layoutSummary.resolvedPreset,
              safeInsets: layoutSummary.safeInsets,
              elapsedMs: layoutSummary.elapsedMs,
              issues: layoutSummary.issues,
              warnings: layoutSummary.warnings,
              ...(layoutSummary.spatialReports ? { spatialReports: layoutSummary.spatialReports } : {}),
            },
          }
        : {}),
      issues,
      sheets,
      stills,
      timelineAuditHint,
    };
  } finally {
    await browser.close({ silent: true }).catch(() => {});
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
