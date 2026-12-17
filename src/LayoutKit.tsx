import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * LayoutKit — Invisible Spatial Guardrails & Style-Agnostic Auto-Fitting Typography for Remotion.
 *
 * ZERO visual templates, ZERO forced aesthetics, ZERO dark boxes or borders.
 * Only provides invisible physical geometry so creative freedom NEVER causes:
 *  - Text/cards colliding with captions or platform UI (Reels/TikTok/Shorts/YouTube safe zones)
 *  - Headlines unexpectedly wrapping to extra lines and crashing into elements below
 *  - Horizontal edge bleed or cramped margins
 */

export type SafeZonePreset =
  | "auto"
  | "reels_tiktok"
  | "shorts"
  | "youtube"
  | "square"
  | "editorial_clean"
  | "none";

export interface SafeAreaInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface SafeAreaMetrics {
  width: number;
  height: number;
  isPortrait: boolean;
  isSquare: boolean;
  isLandscape: boolean;
  resolvedPreset: Exclude<SafeZonePreset, "auto">;
  insets: SafeAreaInsets;
  safeWidth: number;
  safeHeight: number;
  centerX: number;
  centerY: number;
  /** 8px optical grid unit scaled cleanly to canvas resolution */
  unit: number;
}

/**
 * Computes exact safe-zone insets in canvas pixels, scaling proportionally
 * for 720p, 1080p, 1440p, or 4K canvases.
 */
export function getSafeAreaInsets(
  width: number,
  height: number,
  preset: SafeZonePreset = "auto",
): { insets: SafeAreaInsets; resolvedPreset: Exclude<SafeZonePreset, "auto"> } {
  const safeW = Math.max(320, width || 1080);
  const safeH = Math.max(320, height || 1920);
  const ratio = safeW / safeH;

  const resolvedPreset: Exclude<SafeZonePreset, "auto"> =
    preset !== "auto"
      ? preset
      : ratio < 0.85
        ? "reels_tiktok"
        : ratio <= 1.15
          ? "square"
          : "youtube";

  // Scale factors relative to standard 1080p reference sizes
  const scalePortrait = safeW / 1080;
  const scaleLandscape = safeW / 1920;

  if (resolvedPreset === "none") {
    return { insets: { top: 0, bottom: 0, left: 0, right: 0 }, resolvedPreset };
  }

  if (resolvedPreset === "editorial_clean") {
    const m = Math.round(Math.min(safeW, safeH) * 0.055);
    return { insets: { top: m, bottom: m, left: m, right: m }, resolvedPreset };
  }

  if (resolvedPreset === "reels_tiktok") {
    return {
      resolvedPreset,
      insets: {
        top: Math.round(170 * scalePortrait),
        bottom: Math.round(220 * scalePortrait),
        left: Math.round(64 * scalePortrait),
        right: Math.round(80 * scalePortrait), // Balanced vertical frame with right-rail clearance
      },
    };
  }

  if (resolvedPreset === "shorts") {
    return {
      resolvedPreset,
      insets: {
        top: Math.round(160 * scalePortrait),
        bottom: Math.round(210 * scalePortrait),
        left: Math.round(60 * scalePortrait),
        right: Math.round(76 * scalePortrait),
      },
    };
  }

  if (resolvedPreset === "square") {
    const s = safeW / 1080;
    return {
      resolvedPreset,
      insets: {
        top: Math.round(68 * s),
        bottom: Math.round(120 * s),
        left: Math.round(68 * s),
        right: Math.round(68 * s),
      },
    };
  }

  // youtube / 16:9 landscape
  return {
    resolvedPreset: "youtube",
    insets: {
      top: Math.round(68 * scaleLandscape),
      bottom: Math.round(108 * scaleLandscape),
      left: Math.round(96 * scaleLandscape),
      right: Math.round(96 * scaleLandscape),
    },
  };
}

/**
 * React hook exposing exact canvas safe-zone geometry for freeform creative scenes.
 */
export function useSafeArea(preset: SafeZonePreset = "auto"): SafeAreaMetrics {
  const { width, height } = useVideoConfig();
  return useMemo(() => {
    const { insets, resolvedPreset } = getSafeAreaInsets(width, height, preset);
    const safeWidth = Math.max(120, width - insets.left - insets.right);
    const safeHeight = Math.max(120, height - insets.top - insets.bottom);
    const ratio = width / Math.max(1, height);
    return {
      width,
      height,
      isPortrait: ratio < 0.85,
      isSquare: ratio >= 0.85 && ratio <= 1.15,
      isLandscape: ratio > 1.15,
      resolvedPreset,
      insets,
      safeWidth,
      safeHeight,
      centerX: insets.left + safeWidth / 2,
      centerY: insets.top + safeHeight / 2,
      unit: Math.max(4, Math.round(Math.min(width, height) / 135)),
    };
  }, [width, height, preset]);
}

/**
 * SafeCanvas — Invisible 3-band structural guardrail (paints ZERO pixels).
 *
 * Keeps full creative freedom inside `children` (any style, asymmetry, color, collage,
 * typography, or animation) while making it physically impossible for stage content
 * to collide with `header`, `caption`, or Reels/TikTok/YouTube UI safe zones.
 */
export const SafeCanvas: React.FC<{
  /** Platform safe-zone preset. Defaults to "auto" (reels_tiktok for 9:16, youtube for 16:9, square for 1:1). */
  preset?: SafeZonePreset;
  /** Optional custom inset overrides (in px). */
  insets?: Partial<SafeAreaInsets>;
  /** Full-bleed background layer behind everything (photos, B-roll, gradients, FilmAtmosphere). Ignored by collision auditor. */
  background?: React.ReactNode;
  /** Optional top bar inside the safe zone (wordmark, chapter pill, scene counter). */
  header?: React.ReactNode;
  /** Optional dedicated bottom caption/footer slot. Physically isolated from `children` so captions NEVER overlap visuals. */
  caption?: React.ReactNode;
  /** Minimum height reserved for caption slot when caption is rendered (or reserved globally across scenes). */
  reserveCaptionHeight?: number;
  /** Optional foreground overlay FX (grain, vignette, particles, lens flares). Marked decorative so auditor ignores it. */
  overlay?: React.ReactNode;
  /** Vertical alignment of freeform content inside the central stage. Default: "center". */
  justify?: React.CSSProperties["justifyContent"];
  /** Horizontal alignment of freeform content inside the central stage. Default: "stretch". */
  align?: React.CSSProperties["alignItems"];
  /** Gap between direct children in the central stage (px). Default: 24. */
  gap?: number;
  /** Gap between header, stage, and caption bands (px). Default: 20. */
  bandGap?: number;
  /** Optional translucent alignment guide overlay for manual debugging (off by default). */
  debugGuides?: boolean;
  /** Custom style applied to the outer AbsoluteFill. */
  style?: React.CSSProperties;
  /** Custom style applied to the central creative stage container. */
  stageStyle?: React.CSSProperties;
  children: React.ReactNode;
}> = ({
  preset = "auto",
  insets: customInsets,
  background,
  header,
  caption,
  reserveCaptionHeight,
  overlay,
  justify = "center",
  align = "stretch",
  gap = 24,
  bandGap = 20,
  debugGuides = false,
  style,
  stageStyle,
  children,
}) => {
  const safe = useSafeArea(preset);
  const top = customInsets?.top ?? safe.insets.top;
  const bottom = customInsets?.bottom ?? safe.insets.bottom;
  const left = customInsets?.left ?? safe.insets.left;
  const right = customInsets?.right ?? safe.insets.right;

  return (
    <AbsoluteFill
      data-layout-role="safe-canvas"
      data-layout-preset={safe.resolvedPreset}
      style={{
        overflow: "hidden",
        boxSizing: "border-box",
        ...style,
      }}
    >
      {background ? (
        <AbsoluteFill
          data-layout-role="background"
          data-layout-ignore="true"
          style={{ pointerEvents: "none" }}
        >
          {background}
        </AbsoluteFill>
      ) : null}

      <div
        data-layout-role="safe-frame"
        style={{
          position: "absolute",
          top,
          right,
          bottom,
          left,
          display: "flex",
          flexDirection: "column",
          gap: bandGap,
          boxSizing: "border-box",
          minWidth: 0,
          minHeight: 0,
        }}
      >
        {header ? (
          <div
            data-layout-role="header-slot"
            style={{
              flexShrink: 0,
              width: "100%",
              boxSizing: "border-box",
              minWidth: 0,
            }}
          >
            {header}
          </div>
        ) : null}

        <div
          data-layout-role="safe-stage"
          style={{
            position: "relative",
            flex: "1 1 0%",
            minHeight: 0,
            minWidth: 0,
            width: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: justify,
            alignItems: align,
            gap,
            boxSizing: "border-box",
            ...stageStyle,
          }}
        >
          {children}
        </div>

        {caption || (reserveCaptionHeight && reserveCaptionHeight > 0) ? (
          <div
            data-layout-role="caption-slot"
            style={{
              flexShrink: 0,
              width: "100%",
              height: reserveCaptionHeight && reserveCaptionHeight > 0 ? reserveCaptionHeight : safe.isPortrait ? 190 : 120,
              minHeight: reserveCaptionHeight && reserveCaptionHeight > 0 ? reserveCaptionHeight : safe.isPortrait ? 190 : 120,
              overflow: "visible",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxSizing: "border-box",
              minWidth: 0,
            }}
          >
            {caption}
          </div>
        ) : null}
      </div>

      {overlay ? (
        <AbsoluteFill
          data-layout-role="overlay"
          data-layout-ignore="true"
          style={{ pointerEvents: "none" }}
        >
          {overlay}
        </AbsoluteFill>
      ) : null}

      {debugGuides ? (
        <AbsoluteFill
          data-layout-ignore="true"
          style={{ pointerEvents: "none", zIndex: 9999 }}
        >
          <div
            style={{
              position: "absolute",
              top,
              right,
              bottom,
              left,
              border: "2px dashed rgba(56, 189, 248, 0.7)",
              boxSizing: "border-box",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: safe.centerX,
              top,
              bottom,
              width: 1,
              background: "rgba(56, 189, 248, 0.35)",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: safe.centerY,
              left,
              right,
              height: 1,
              background: "rgba(56, 189, 248, 0.35)",
            }}
          />
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

// ============================================================================
// Style-Agnostic Multi-Line FitText (Real Canvas 2D Word-Wrap Binary Search)
// ============================================================================

let sharedMeasureCanvas: HTMLCanvasElement | null = null;

function measureLinePx(
  text: string,
  fontFamily: string,
  fontSize: number,
  fontWeight: number | string,
  letterSpacingPx: number,
): number {
  if (!text) return 0;
  let baseWidth = text.length * fontSize * 0.58;
  if (typeof document !== "undefined") {
    try {
      if (!sharedMeasureCanvas) {
        sharedMeasureCanvas = document.createElement("canvas");
      }
      const ctx = sharedMeasureCanvas.getContext("2d");
      if (ctx) {
        ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        baseWidth = ctx.measureText(text).width;
      }
    } catch {
      // keep heuristic fallback
    }
  }
  const extraTracking = text.length > 1 ? (text.length - 1) * letterSpacingPx : 0;
  return baseWidth + extraTracking;
}

function parseLetterSpacingPx(letterSpacing: string | number | undefined, fontSize: number): number {
  if (letterSpacing === undefined || letterSpacing === "normal") return 0;
  if (typeof letterSpacing === "number") return letterSpacing;
  const trimmed = letterSpacing.trim();
  if (trimmed.endsWith("em")) {
    const val = parseFloat(trimmed);
    return Number.isFinite(val) ? val * fontSize : 0;
  }
  if (trimmed.endsWith("px")) {
    const val = parseFloat(trimmed);
    return Number.isFinite(val) ? val : 0;
  }
  return 0;
}

function simulateWrappedLines(
  text: string,
  maxWidth: number,
  fontFamily: string,
  fontSize: number,
  fontWeight: number | string,
  letterSpacing: string | number | undefined,
): { lineCount: number; widestLinePx: number; overflowsSingleWord: boolean } {
  const lsPx = parseLetterSpacingPx(letterSpacing, fontSize);
  const paragraphs = text.split("\n");
  let totalLines = 0;
  let widestLinePx = 0;
  let overflowsSingleWord = false;

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      totalLines += 1;
      continue;
    }

    let currentLine = "";
    for (const word of words) {
      const wordW = measureLinePx(word, fontFamily, fontSize, fontWeight, lsPx);
      if (wordW > maxWidth) {
        overflowsSingleWord = true;
      }
      if (!currentLine) {
        currentLine = word;
        widestLinePx = Math.max(widestLinePx, wordW);
      } else {
        const candidate = `${currentLine} ${word}`;
        const candW = measureLinePx(candidate, fontFamily, fontSize, fontWeight, lsPx);
        if (candW <= maxWidth) {
          currentLine = candidate;
          widestLinePx = Math.max(widestLinePx, candW);
        } else {
          totalLines += 1;
          currentLine = word;
          widestLinePx = Math.max(widestLinePx, wordW);
        }
      }
    }
    if (currentLine) {
      totalLines += 1;
    }
  }

  return { lineCount: Math.max(1, totalLines), widestLinePx, overflowsSingleWord };
}

/**
 * FitText — Style-agnostic auto-fitting multi-line typography.
 *
 * Imposes ZERO forced look (works with any font, color, case, weight, gradient,
 * alignment, or editorial aesthetic) while guaranteeing the text fits cleanly
 * inside `maxWidth` / `maxHeight` / `maxLines` without breaking layout alignment.
 */
export const FitText: React.FC<{
  /** Text string to fit and render. Supports explicit `\n` line breaks. */
  text: string;
  /** Maximum available width in px. Defaults to safe area width from `useSafeArea()`. */
  maxWidth?: number;
  /** Optional maximum height in px. */
  maxHeight?: number;
  /** Maximum allowed visual lines (default: 3). */
  maxLines?: number;
  /** Minimum font size in px (default: 24). */
  minSize?: number;
  /** Maximum / ideal font size in px (default: 96). */
  maxSize?: number;
  /** Any CSS fontFamily string (Google Fonts, FontsLibrary, system, etc.). */
  fontFamily?: string;
  fontWeight?: number | string;
  lineHeight?: number;
  letterSpacing?: string | number;
  color?: string;
  align?: React.CSSProperties["textAlign"];
  uppercase?: boolean;
  /** Optional words or substrings to emphasize with custom `highlightStyle` or `highlightColor`. */
  highlightWords?: string[];
  highlightColor?: string;
  highlightStyle?: React.CSSProperties;
  /** Balanced multi-line wrapping (prevents orphan single words on the last line). Default: true. */
  balance?: boolean;
  /** Extra CSS styles merged on top (never forces shadows/strokes unless you pass them). */
  style?: React.CSSProperties;
}> = ({
  text,
  maxWidth,
  maxHeight,
  maxLines = 3,
  minSize = 24,
  maxSize = 96,
  fontFamily = "Inter, system-ui, sans-serif",
  fontWeight = 800,
  lineHeight = 1.08,
  letterSpacing = "-0.02em",
  color,
  align = "left",
  uppercase = false,
  highlightWords,
  highlightColor,
  highlightStyle,
  balance = true,
  style,
}) => {
  const safe = useSafeArea("auto");
  const effectiveMaxWidth = Math.max(120, maxWidth ?? safe.safeWidth);
  const displayStr = uppercase ? String(text || "").toUpperCase() : String(text || "");

  const computedSize = useMemo(() => {
    const safeMin = Math.max(10, Math.round(minSize));
    const safeMax = Math.max(safeMin, Math.round(maxSize));
    const safeMaxLines = Math.max(1, Math.round(maxLines));
    // Give 4% horizontal breathing safety margin so browser subpixel kerning never triggers an extra wrap
    const fitWidth = effectiveMaxWidth * 0.96;

    let lo = safeMin;
    let hi = safeMax;
    let best = safeMin;

    for (let iter = 0; iter < 14; iter++) {
      const mid = Math.round((lo + hi) / 2);
      const sim = simulateWrappedLines(displayStr, fitWidth, fontFamily, mid, fontWeight, letterSpacing);
      const totalH = sim.lineCount * mid * lineHeight;
      const fitsLines = sim.lineCount <= safeMaxLines;
      const fitsWords = !sim.overflowsSingleWord;
      const fitsHeight = maxHeight ? totalH <= maxHeight * 0.98 : true;

      if (fitsLines && fitsWords && fitsHeight) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    return Math.max(safeMin, Math.min(safeMax, best));
  }, [displayStr, effectiveMaxWidth, maxHeight, maxLines, minSize, maxSize, fontFamily, fontWeight, lineHeight, letterSpacing]);

  const renderedContent = useMemo(() => {
    const hasHighlights = Array.isArray(highlightWords) && highlightWords.length > 0 && (highlightColor || highlightStyle);
    const lines = displayStr.split("\n");

    const renderLine = (line: string, lineIdx: number) => {
      if (!hasHighlights) return line;
      const tokens = line.split(/(\s+)/);
      const normalizedTargets = highlightWords!.map((w) => w.trim().toLowerCase()).filter(Boolean);
      return tokens.map((tok, tIdx) => {
        if (!tok.trim()) return tok;
        const cleanTok = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").toLowerCase();
        const isHit = normalizedTargets.some((target) => cleanTok === target || tok.toLowerCase().includes(target));
        if (!isHit) return <React.Fragment key={`${lineIdx}-${tIdx}`}>{tok}</React.Fragment>;
        return (
          <span
            key={`${lineIdx}-${tIdx}`}
            style={{
              ...(highlightColor ? { color: highlightColor } : {}),
              ...highlightStyle,
            }}
          >
            {tok}
          </span>
        );
      });
    };

    return lines.map((line, i) => (
      <React.Fragment key={i}>
        {renderLine(line, i)}
        {i < lines.length - 1 ? <br /> : null}
      </React.Fragment>
    ));
  }, [displayStr, highlightWords, highlightColor, highlightStyle]);

  return (
    <div
      data-layout-role="fit-text"
      style={{
        fontFamily,
        fontSize: computedSize,
        fontWeight,
        lineHeight,
        letterSpacing,
        color,
        textAlign: align,
        maxWidth: effectiveMaxWidth,
        ...(maxHeight ? { maxHeight } : {}),
        width: "100%",
        boxSizing: "border-box",
        overflowWrap: "break-word",
        wordBreak: "normal",
        ...(balance ? ({ textWrap: "balance" } as React.CSSProperties) : {}),
        ...style,
      }}
    >
      {renderedContent}
    </div>
  );
};

/**
 * SafeStack — Invisible vertical flex container with safe shrinking (`minHeight: 0`, `minWidth: 0`)
 * so stacked elements align crisply without ever overlapping or overflowing siblings.
 */
export const SafeStack: React.FC<{
  gap?: number;
  align?: React.CSSProperties["alignItems"];
  justify?: React.CSSProperties["justifyContent"];
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ gap = 20, align = "stretch", justify = "flex-start", style, children }) => (
  <div
    data-layout-role="safe-stack"
    style={{
      display: "flex",
      flexDirection: "column",
      gap,
      alignItems: align,
      justifyContent: justify,
      width: "100%",
      minWidth: 0,
      minHeight: 0,
      boxSizing: "border-box",
      ...style,
    }}
  >
    {children}
  </div>
);

/**
 * SafeRow — Invisible horizontal flex container with safe shrinking (`minWidth: 0`)
 * so side-by-side elements stay evenly aligned and never push past the right margin.
 */
export const SafeRow: React.FC<{
  gap?: number;
  align?: React.CSSProperties["alignItems"];
  justify?: React.CSSProperties["justifyContent"];
  wrap?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ gap = 20, align = "center", justify = "flex-start", wrap = false, style, children }) => (
  <div
    data-layout-role="safe-row"
    style={{
      display: "flex",
      flexDirection: "row",
      flexWrap: wrap ? "wrap" : "nowrap",
      gap,
      alignItems: align,
      justifyContent: justify,
      width: "100%",
      minWidth: 0,
      minHeight: 0,
      boxSizing: "border-box",
      ...style,
    }}
  >
    {children}
  </div>
);

// ============================================================================
// SmartCaptions — Official Zero-Desync, Zero-Vibration Subtitle Engine for Reels & Video
// ============================================================================

export interface SmartCaptionWord {
  w?: string;
  word?: string;
  text?: string;
  s?: number;
  startSec?: number;
  start?: number;
  e?: number;
  endSec?: number;
  end?: number;
}

export interface SmartCaptionSegment {
  t?: string;
  text?: string;
  s?: number;
  startSec?: number;
  start?: number;
  e?: number;
  endSec?: number;
  end?: number;
}

export type SmartCaptionAnimation = "pop" | "slide-up" | "fade" | "karaoke-scale" | "none";
export type SmartCaptionPosition = "bottom" | "middle" | "top";
export type SmartCaptionBoxStyle = "shadow" | "pill" | "box" | "none";

export interface SmartCaptionsProps {
  /** Word-level timestamps from Whisper / prepare_assets (`{ w, s, e }` or `{ word, startSec, endSec }`) */
  words?: SmartCaptionWord[];
  /** Segment-level timestamps fallback (`{ t, s, e }` or `{ text, startSec, endSec }`) */
  segments?: SmartCaptionSegment[];
  /** Words displayed together per caption beat (default: 3) */
  wordsPerGroup?: number;
  /** Max characters per group before breaking to the next beat (default: 28) */
  maxCharsPerGroup?: number;
  /** Entrance / active word animation style (default: "pop") */
  animation?: SmartCaptionAnimation;
  /** Vertical placement preset (default: "bottom") */
  position?: SmartCaptionPosition;
  /** Explicit bottom offset in px when position="bottom" (defaults inside safe zone: 235 vertical / 88 landscape) */
  bottomPx?: number;
  /** Explicit top offset in px when position="top" */
  topPx?: number;
  /** Safe-zone preset used for default margins (default: "auto") */
  preset?: SafeZonePreset;
  /** Font family (default: "Montserrat, Inter, sans-serif") */
  fontFamily?: string;
  /** Font size in px (default: 56 vertical / 44 landscape) */
  fontSize?: number;
  /** Font weight (default: 900) */
  fontWeight?: number | string;
  /** Letter spacing in px (default: 0.4) */
  letterSpacing?: number;
  /** Line height multiplier (default: 1.14) */
  lineHeight?: number;
  /** Text casing transform (default: "none") */
  textTransform?: "none" | "uppercase" | "capitalize";
  /** Base text color (default: "#FFFFFF") */
  color?: string;
  /** Active/spoken word color (default: "#FACC15") */
  activeColor?: string;
  /** Opacity of not-yet-spoken words in the current group (default: 0.72) */
  inactiveOpacity?: number;
  /** Optional keywords always highlighted with highlightColor (or activeColor) */
  highlightWords?: string[];
  /** Optional color for highlightWords (defaults to activeColor) */
  highlightColor?: string;
  /** Visual container treatment (default: "shadow") */
  boxStyle?: SmartCaptionBoxStyle;
  /** Background color for boxStyle="pill" | "box" */
  boxBg?: string;
  /** Custom padding for pill/box container */
  boxPadding?: string;
  /** Custom border radius for pill/box container */
  boxRadius?: number;
  /** Max width in px (defaults to safe inner width) */
  maxWidth?: number;
  /** Scene offset in seconds ONLY if mounted inside a <Sequence> (default: 0 — recommended to mount once at root!) */
  offsetSec?: number;
  /** Hide captions before this global second */
  hideBeforeSec?: number;
  /** Hide captions after this global second (great for brand outros) */
  hideAfterSec?: number;
  /** Additional [startSec, endSec] windows where captions stay hidden */
  hideRanges?: Array<[number, number]>;
  /** Extra container styles */
  style?: React.CSSProperties;
}

interface NormalizedCaptionWord {
  text: string;
  s: number;
  e: number;
}

interface CaptionGroup {
  s: number;
  e: number;
  words: NormalizedCaptionWord[];
}

function normalizeWordKey(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function normalizeSmartCaptionGroups(
  words: SmartCaptionWord[] | undefined,
  segments: SmartCaptionSegment[] | undefined,
  wordsPerGroup: number,
  maxCharsPerGroup: number,
): CaptionGroup[] {
  const flatWords: NormalizedCaptionWord[] = [];

  if (Array.isArray(words) && words.length > 0) {
    for (const item of words) {
      const text = String(item?.w ?? item?.word ?? item?.text ?? "").trim();
      if (!text) continue;
      const s = Number(item?.s ?? item?.startSec ?? item?.start ?? 0);
      const eRaw = Number(item?.e ?? item?.endSec ?? item?.end ?? s + 0.25);
      const e = Number.isFinite(eRaw) && eRaw > s ? eRaw : s + 0.25;
      if (Number.isFinite(s)) flatWords.push({ text, s, e });
    }
  } else if (Array.isArray(segments) && segments.length > 0) {
    for (const seg of segments) {
      const fullText = String(seg?.t ?? seg?.text ?? "").trim();
      if (!fullText) continue;
      const segS = Number(seg?.s ?? seg?.startSec ?? seg?.start ?? 0);
      const segE = Number(seg?.e ?? seg?.endSec ?? seg?.end ?? segS + 1);
      if (!Number.isFinite(segS) || !Number.isFinite(segE) || segE <= segS) continue;
      const segWords = fullText.split(/\s+/).filter(Boolean);
      const totalWeight = segWords.reduce((acc, w) => acc + w.length + 1, 0) || 1;
      let cursor = 0;
      for (const w of segWords) {
        const ws = segS + (cursor / totalWeight) * (segE - segS);
        cursor += w.length + 1;
        const we = segS + (cursor / totalWeight) * (segE - segS);
        flatWords.push({ text: w, s: ws, e: Math.max(ws + 0.06, we) });
      }
    }
  }

  if (flatWords.length === 0) return [];
  flatWords.sort((a, b) => a.s - b.s);

  const safeMaxWords = Math.max(1, Math.min(8, Math.round(wordsPerGroup || 3)));
  const safeMaxChars = Math.max(10, Math.min(80, Math.round(maxCharsPerGroup || 28)));
  const groups: CaptionGroup[] = [];
  let cur: NormalizedCaptionWord[] = [];
  let curChars = 0;

  const flush = () => {
    if (cur.length === 0) return;
    groups.push({
      s: cur[0].s,
      e: cur[cur.length - 1].e,
      words: cur,
    });
    cur = [];
    curChars = 0;
  };

  for (let i = 0; i < flatWords.length; i++) {
    const w = flatWords[i];
    const prev = cur.length > 0 ? cur[cur.length - 1] : null;
    const pauseGap = prev ? w.s - prev.e : 0;
    const nextChars = curChars + (cur.length > 0 ? 1 : 0) + w.text.length;

    if (
      cur.length > 0 &&
      (cur.length >= safeMaxWords || nextChars > safeMaxChars || pauseGap > 0.55)
    ) {
      flush();
    }

    cur.push(w);
    curChars += (cur.length > 1 ? 1 : 0) + w.text.length;

    if (/[.!?;:]$/.test(w.text) && cur.length >= 2) {
      flush();
    }
  }
  flush();
  return groups;
}

/**
 * SmartCaptions — Official zero-desync subtitle overlay for Reels, Shorts & YouTube.
 * Mount ONCE at the root of the composition (outside <Sequence>) so it always reads global time
 * and never resets to 00:00 on scene cuts, never glues words together, and never pushes/vibrates stage content.
 */
export const SmartCaptions: React.FC<SmartCaptionsProps> = ({
  words,
  segments,
  wordsPerGroup = 3,
  maxCharsPerGroup = 28,
  animation = "pop",
  position = "bottom",
  bottomPx,
  topPx,
  preset = "auto",
  fontFamily = "Montserrat, Inter, sans-serif",
  fontSize,
  fontWeight = 900,
  letterSpacing = 0.4,
  lineHeight = 1.14,
  textTransform = "none",
  color = "#FFFFFF",
  activeColor = "#FACC15",
  inactiveOpacity = 0.72,
  highlightWords,
  highlightColor,
  boxStyle = "shadow",
  boxBg = "rgba(8, 14, 18, 0.78)",
  boxPadding = "12px 24px",
  boxRadius,
  maxWidth,
  offsetSec = 0,
  hideBeforeSec,
  hideAfterSec,
  hideRanges,
  style,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const safe = useSafeArea(preset);
  const isVertical = height > width;
  const resolvedFontSize = fontSize ?? (isVertical ? 56 : 44);
  const resolvedMaxWidth = maxWidth ?? Math.min(safe.width - 16, isVertical ? 900 : 1480);

  const groups = useMemo(
    () => normalizeSmartCaptionGroups(words, segments, wordsPerGroup, maxCharsPerGroup),
    [words, segments, wordsPerGroup, maxCharsPerGroup],
  );

  const highlightSet = useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(highlightWords)) {
      for (const hw of highlightWords) {
        const k = normalizeWordKey(hw);
        if (k) set.add(k);
      }
    }
    return set;
  }, [highlightWords]);

  const globalSec = (Number.isFinite(offsetSec) ? offsetSec : 0) + frame / Math.max(1, fps);

  if (hideBeforeSec !== undefined && globalSec < hideBeforeSec) return null;
  if (hideAfterSec !== undefined && globalSec > hideAfterSec) return null;
  if (Array.isArray(hideRanges) && hideRanges.some(([a, b]) => globalSec >= a && globalSec <= b)) {
    return null;
  }

  let activeGroup: CaptionGroup | null = null;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const nextStart = i < groups.length - 1 ? groups[i + 1].s : g.e + 0.35;
    const effectiveEnd = Math.min(g.e + 0.35, nextStart);
    if (globalSec >= g.s - 0.03 && globalSec < effectiveEnd) {
      activeGroup = g;
      break;
    }
  }

  if (!activeGroup) return null;

  const groupLocalFrame = Math.max(0, Math.round((globalSec - activeGroup.s) * fps));
  const enterSpring = spring({
    frame: groupLocalFrame,
    fps,
    config: { damping: 18, stiffness: 220, mass: 0.65 },
  });

  let containerOpacity = 1;
  let containerTransform = "none";
  if (animation === "fade") {
    containerOpacity = interpolate(groupLocalFrame, [0, 5], [0, 1], { extrapolateRight: "clamp" });
  } else if (animation === "slide-up") {
    containerOpacity = interpolate(groupLocalFrame, [0, 5], [0, 1], { extrapolateRight: "clamp" });
    const ty = interpolate(enterSpring, [0, 1], [18, 0]);
    containerTransform = `translateY(${ty.toFixed(1)}px)`;
  } else if (animation === "pop") {
    containerOpacity = interpolate(groupLocalFrame, [0, 4], [0, 1], { extrapolateRight: "clamp" });
    const sc = interpolate(enterSpring, [0, 1], [0.88, 1]);
    containerTransform = `scale(${sc.toFixed(3)})`;
  }

  const wordGapPx = Math.max(10, Math.round(resolvedFontSize * 0.28));
  const resolvedBottom = bottomPx ?? (isVertical ? Math.max(228, safe.bottom + 12) : Math.max(76, safe.bottom + 12));
  const resolvedTop = topPx ?? (isVertical ? safe.top + 16 : safe.top + 12);

  const posStyle: React.CSSProperties =
    position === "top"
      ? { top: resolvedTop, alignItems: "flex-start" }
      : position === "middle"
        ? { top: 0, bottom: 0, alignItems: "center" }
        : { bottom: resolvedBottom, alignItems: "flex-end" };

  const wrapperBoxStyle: React.CSSProperties =
    boxStyle === "pill"
      ? {
          backgroundColor: boxBg,
          padding: boxPadding,
          borderRadius: boxRadius ?? 999,
          boxShadow: "0 10px 30px rgba(0,0,0,0.45)",
        }
      : boxStyle === "box"
        ? {
            backgroundColor: boxBg,
            padding: boxPadding,
            borderRadius: boxRadius ?? 16,
            boxShadow: "0 10px 30px rgba(0,0,0,0.45)",
          }
        : {};

  const wordShadow =
    boxStyle === "none"
      ? "none"
      : "0 4px 18px rgba(0,0,0,0.92), 0 1px 4px rgba(0,0,0,0.95)";

  return (
    <div
      data-layout-role="caption-slot"
      style={{
        position: "absolute",
        left: safe.left,
        right: safe.right,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 50,
        minHeight: isVertical ? 140 : 96,
        ...posStyle,
        ...style,
      }}
    >
      <div
        style={{
          maxWidth: resolvedMaxWidth,
          display: "flex",
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          columnGap: wordGapPx,
          rowGap: 4,
          opacity: containerOpacity,
          transform: containerTransform,
          ...wrapperBoxStyle,
        }}
      >
        {activeGroup.words.map((w, idx) => {
          const isSpoken = globalSec >= w.s - 0.02;
          const isCurrentlySpeaking = globalSec >= w.s - 0.02 && globalSec <= w.e + 0.05;
          const isKeyword = highlightSet.has(normalizeWordKey(w.text));
          const resolvedColor = isKeyword
            ? highlightColor || activeColor
            : isSpoken
              ? activeColor
              : color;
          const wordScale =
            animation === "karaoke-scale" && isCurrentlySpeaking ? 1.09 : 1;

          return (
            <span
              key={`${activeGroup!.s}-${idx}`}
              style={{
                display: "inline-block",
                fontFamily,
                fontSize: resolvedFontSize,
                fontWeight,
                letterSpacing,
                lineHeight,
                textTransform,
                color: resolvedColor,
                opacity: isSpoken || isKeyword ? 1 : inactiveOpacity,
                textShadow: wordShadow,
                transform: wordScale !== 1 ? `scale(${wordScale})` : undefined,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
