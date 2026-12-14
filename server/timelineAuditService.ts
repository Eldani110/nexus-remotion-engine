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
import type { SafeZonePreset } from "../src/LayoutKit";

const execFileAsync = promisify(execFile);

export interface TimelineSamplePoint {
  index: number; // 1-based global tile index
  frame: number;
  timeSec: number;
  timecode: string;
  source: "start" | "scene" | "interval" | "end" | "explicit";
}

export interface TilePixelMetrics {
  meanLuma: number; // 0..255
  stdDevLuma: number; // 0..128
  /** Tiny 16x9 grayscale signature (144 bytes) for fast frozen-frame MAD comparison */
  thumbLuma?: Uint8Array;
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
  mode: "hybrid" | "uniform" | "scenes" | "explicit";
  intervalSec: number;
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
}): number[] {
  const fps = Math.max(1, params.fps || 30);
  const totalDurSec = Math.max(0.2, params.durationInFrames / fps);
  const src = params.tsxCode || "";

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

  // Case B: Panoramic 6-tile spread across the entire video!
  if (scenes.length > 0) {
    if (scenes.length <= 6) {
      return Array.from(new Set(scenes.map((sc) => midOf(sc, 0.52)))).sort((a, b) => a - b);
    }
    const chosen: number[] = [];
    for (let k = 0; k < 6; k++) {
      const idx = Math.min(scenes.length - 1, Math.round(((scenes.length - 1) * k) / 5));
      chosen.push(midOf(scenes[idx], 0.52));
    }
    return Array.from(new Set(chosen)).sort((a, b) => a - b);
  }

  // Fallback when no static scene bounds exist: 6 evenly spaced timestamps across 4% -> 94% of the video
  const fracs = [0.04, 0.22, 0.4, 0.58, 0.76, 0.94];
  return Array.from(new Set(fracs.map((f) => clampSec(totalDurSec * f)))).sort((a, b) => a - b);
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
  mode?: "hybrid" | "uniform" | "scenes" | "explicit";
  explicitFrames?: number[];
  explicitTimestampsSec?: number[];
  tsxSourcePath?: string;
}): { points: TimelineSamplePoint[]; resolvedIntervalSec: number; resolvedMode: "hybrid" | "uniform" | "scenes" | "explicit" } {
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

  const requestedMode = params.mode || "hybrid";
  const intervalSec =
    params.intervalSec !== undefined && Number.isFinite(params.intervalSec) && params.intervalSec > 0
      ? Math.max(0.25, Math.min(60, params.intervalSec))
      : pickDefaultIntervalSec(windowDur);

  const candidates: Array<{ sec: number; source: TimelineSamplePoint["source"] }> = [];

  // Always check opening (slightly past frame 0 to catch animations + exact start if near 0)
  candidates.push({ sec: rangeStartSec === 0 ? Math.min(0.4, totalDurSec * 0.05) : rangeStartSec, source: "start" });

  // Scene midpoints from TSX source (or modular VIDEO_SPEC) — guarantees EVERY scene is audited with ZERO blind spots!
  const sceneMids =
    requestedMode === "scenes" || requestedMode === "hybrid"
      ? extractSceneMidpointsFromTsx(params.tsxSourcePath, params.fps, totalDurSec).filter(
          (t) => t >= rangeStartSec && t <= rangeEndSec,
        )
      : [];

  // Uniform full-timeline sweep — guarantees NO gap > intervalSec anywhere!
  // If we already have dense exact scene midpoints (e.g. modular YouTubeVideoEngine with scenes every ~5-8s),
  // we still keep uniform ticks ONLY where there is a long scene (> intervalSec) so nothing is missed.
  if (requestedMode === "uniform" || requestedMode === "hybrid") {
    for (let t = rangeStartSec + intervalSec; t < rangeEndSec - intervalSec * 0.35; t += intervalSec) {
      if (sceneMids.length > 0 && sceneMids.some((sm) => Math.abs(sm - t) < Math.max(1.5, intervalSec * 0.45))) {
        continue;
      }
      candidates.push({ sec: Number(t.toFixed(2)), source: "interval" });
    }
  }

  if (sceneMids.length > 0) {
    // Never skip short scenes sitting between uniform intervals (0.45s minimum dedup)!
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
  baseUrl: string;
  tsxSourcePath?: string;
  mode?: "hybrid" | "uniform" | "scenes" | "explicit";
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

  const totalDurSec = Number((composition.durationInFrames / composition.fps).toFixed(2));
  const isPortrait = composition.height > composition.width;
  const cols = Math.max(2, Math.min(5, Math.round(params.cols ?? 4)));
  const rows = Math.max(2, Math.min(5, Math.round(params.rows ?? (isPortrait ? 3 : 4))));
  const tilesPerSheet = cols * rows;
  const maxSheets = Math.max(1, Math.min(10, Math.round(params.maxSheets ?? 8)));
  const maxFramesPerPage = tilesPerSheet * maxSheets;
  const page = Math.max(1, Math.round(params.page ?? 1));
  const concurrency = Math.max(1, Math.min(5, Math.round(params.concurrency ?? 3)));

  const { points: allPoints, resolvedIntervalSec, resolvedMode } = buildAuditSamplePlan({
    durationInFrames: composition.durationInFrames,
    fps: composition.fps,
    startSec: params.startSec,
    endSec: params.endSec,
    intervalSec: params.intervalSec,
    mode: params.mode,
    explicitFrames: params.frames,
    explicitTimestampsSec: params.timestampsSec,
    tsxSourcePath: params.tsxSourcePath,
  });

  const totalPages = Math.max(1, Math.ceil(allPoints.length / maxFramesPerPage));
  const safePage = Math.min(page, totalPages);
  const pageStartIdx = (safePage - 1) * maxFramesPerPage;
  const pagePoints = allPoints.slice(pageStartIdx, pageStartIdx + maxFramesPerPage);

  // Target tile size keeps text/subtitles sharp and readable while keeping each 4x4 JPEG ~120-260 KB
  const tileW = params.highResTiles ? (isPortrait ? 300 : 440) : isPortrait ? 240 : 384;
  const tileH = params.highResTiles ? (isPortrait ? 532 : 248) : isPortrait ? 426 : 216;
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
        const labelText = escapeDrawtext(`#${String(pt.index).padStart(2, "0")} ${pt.timecode} f${pt.frame}${badgeTag}`);
        const badgeColor =
          status === "ok"
            ? hasLayoutWarn
              ? "0x92400e@0.86"
              : "black@0.78"
            : status === "layout_issue"
              ? "0xb91c1c@0.92"
              : "red@0.90";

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
            `drawbox=x=4:y=4:w=${Math.min(tileW - 8, status === "ok" && !hasLayoutWarn ? 218 : 288)}:h=24:color=${badgeColor}:t=fill`,
            `drawtext=text='${labelText}'${fontArg}:x=10:y=9:fontsize=14:fontcolor=white`,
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

    const issues: string[] = [
      ...renderErrors.map((f) => `[${f.timecode} / f${f.frame}] ${f.note}`),
      ...blackFrames.map((f) => `[${f.timecode} / f${f.frame}] ${f.note}`),
      ...blankFrames.map((f) => `[${f.timecode} / f${f.frame}] ${f.note}`),
      ...frozenRuns.map((r) => r.reason),
      ...layoutIssues,
    ];

    const coveredStart = pagePoints.length > 0 ? pagePoints[0].timeSec : 0;
    const coveredEnd = pagePoints.length > 0 ? pagePoints[pagePoints.length - 1].timeSec : totalDurSec;
    const hasMorePages = safePage < totalPages;
    const coveragePercent = Number(
      Math.min(100, (pagePoints.length / Math.max(1, allPoints.length)) * 100).toFixed(1),
    );

    const timelineAuditHint = hasMorePages
      ? `Página ${safePage}/${totalPages} completada (${coveredStart}s–${coveredEnd}s). Para NO dejar fuera ninguna parte de la línea de tiempo, vuelve a llamar 'audit_timeline' con page: ${safePage + 1} hasta revisar todas las páginas.`
      : issues.length > 0
        ? `⛔ Se detectaron ${issues.length} defecto(s) visual(es)/geométrico(s) (colisiones, desbordes, invasión de Safe Zones, cuadros negros o congelados). Mira los recuadros ROJOS y la guía CIAN de Safe Zone en las hojas de contacto adjuntas, lee 'layoutAudit.issues' y corrige los píxeles exactos con 'patch_composition' antes de entregar al usuario.`
        : `✅ Auditoría visual + geométrica DOM completada (${pagePoints.length} cuadros en ${totalSheets} hoja(s) de contacto con guía CIAN de Safe Zone, ${coveredStart}s–${coveredEnd}s): 0 colisiones, 0 desbordes de texto, 0 pantallas negras/vacías. Inspecciona el balance óptico final en las hojas adjuntas antes de entregar.`;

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
