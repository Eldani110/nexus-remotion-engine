import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AbsoluteFill, Audio, Easing, Sequence, continueRender, delayRender, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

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
const SafeCanvasAlignContext = createContext<React.CSSProperties["alignItems"] | null>(null);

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

  // Automatically reserve bottom caption clearance in vertical Reels/Shorts (210px at 1080x1920)
  // even when captions are mounted at root (e.g. <SmartCaptions audioUrl={...} />), so `justify="center"`
  // centers on the TRUE optical midpoint between header and captions instead of sinking ~128px down.
  // Pass `reserveCaptionHeight={0}` explicitly on full-bleed EndCards or captionless scenes.
  const effectiveCaptionHeight =
    reserveCaptionHeight !== undefined
      ? Math.max(0, reserveCaptionHeight)
      : caption
        ? safe.isPortrait
          ? Math.round(190 * (safe.width / 1080))
          : Math.round(120 * (safe.width / 1920))
        : safe.isPortrait && (safe.resolvedPreset === "reels_tiktok" || safe.resolvedPreset === "shorts")
          ? Math.round(210 * (safe.width / 1080))
          : 0;
  const shouldRenderCaptionSlot = Boolean(caption) || effectiveCaptionHeight > 0;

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
          <SafeCanvasAlignContext.Provider value={align}>
            {children}
          </SafeCanvasAlignContext.Provider>
        </div>

        {shouldRenderCaptionSlot ? (
          <div
            data-layout-role="caption-slot"
            data-layout-ignore={caption ? undefined : "true"}
            style={{
              flexShrink: 0,
              width: "100%",
              height: effectiveCaptionHeight,
              minHeight: effectiveCaptionHeight,
              overflow: "visible",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxSizing: "border-box",
              minWidth: 0,
              pointerEvents: caption ? undefined : "none",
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
}> = ({ gap = 20, align = "center", justify, wrap = false, style, children }) => {
  const canvasAlign = useContext(SafeCanvasAlignContext);
  const resolvedJustify: React.CSSProperties["justifyContent"] =
    justify !== undefined
      ? justify
      : canvasAlign === "flex-start" || canvasAlign === "start"
        ? "flex-start"
        : canvasAlign === "flex-end" || canvasAlign === "end"
          ? "flex-end"
          : "center";
  return (
    <div
      data-layout-role="safe-row"
      style={{
        display: "flex",
        flexDirection: "row",
        flexWrap: wrap ? "wrap" : "nowrap",
        gap,
        alignItems: align,
        justifyContent: resolvedJustify,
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
};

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
  /** Audio URL (e.g. mixedAudio.url or voice.url) to auto-load its official Whisper transcript from Remotion — SINGLE CLOCK guarantee! */
  audioUrl?: string;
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

export interface LoadedAudioTranscript {
  words: SmartCaptionWord[];
  segments: SmartCaptionSegment[];
  durationSec: number;
  loaded: boolean;
}

const transcriptCacheByUrl = new Map<string, LoadedAudioTranscript>();
const transcriptPromiseByUrl = new Map<string, Promise<LoadedAudioTranscript>>();

function resolveTranscriptEndpoint(audioUrl: string): string {
  try {
    const u = new URL(audioUrl);
    return `${u.origin}/media/transcript?audioUrl=${encodeURIComponent(audioUrl)}`;
  } catch {
    return `http://localhost:3030/media/transcript?audioUrl=${encodeURIComponent(audioUrl)}`;
  }
}

async function fetchAudioTranscriptCached(audioUrl: string): Promise<LoadedAudioTranscript> {
  const existing = transcriptCacheByUrl.get(audioUrl);
  if (existing) return existing;
  const inflight = transcriptPromiseByUrl.get(audioUrl);
  if (inflight) return inflight;

  const p = (async (): Promise<LoadedAudioTranscript> => {
    try {
      const endpoint = resolveTranscriptEndpoint(audioUrl);
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = setTimeout(() => ctrl?.abort(), 4000);
      try {
        const res = await fetch(endpoint, { signal: ctrl?.signal });
        if (!res.ok) {
          const empty: LoadedAudioTranscript = { words: [], segments: [], durationSec: 0, loaded: true };
          transcriptCacheByUrl.set(audioUrl, empty);
          return empty;
        }
        const json = await res.json();
        const data: LoadedAudioTranscript = {
          words: Array.isArray(json?.words) ? json.words : [],
          segments: Array.isArray(json?.segments) ? json.segments : [],
          durationSec: Number(json?.durationSec || 0),
          loaded: true,
        };
        transcriptCacheByUrl.set(audioUrl, data);
        return data;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      const empty: LoadedAudioTranscript = { words: [], segments: [], durationSec: 0, loaded: true };
      transcriptCacheByUrl.set(audioUrl, empty);
      return empty;
    } finally {
      transcriptPromiseByUrl.delete(audioUrl);
    }
  })();

  transcriptPromiseByUrl.set(audioUrl, p);
  return p;
}

/**
 * useAudioTranscript — Loads the official Whisper word-level transcript linked to `audioUrl`
 * (using Remotion's delayRender/continueRender + in-memory cache so Studio & headless Chromium stay 100% deterministic).
 */
export function useAudioTranscript(audioUrl?: string): LoadedAudioTranscript {
  const [state, setState] = useState<LoadedAudioTranscript>(() => {
    if (!audioUrl) return { words: [], segments: [], durationSec: 0, loaded: true };
    return transcriptCacheByUrl.get(audioUrl) || { words: [], segments: [], durationSec: 0, loaded: false };
  });

  useEffect(() => {
    if (!audioUrl) return;
    const cached = transcriptCacheByUrl.get(audioUrl);
    if (cached) {
      setState(cached);
      return;
    }
    let cancelled = false;
    const handle = delayRender(`Loading transcript for ${audioUrl}`);
    fetchAudioTranscriptCached(audioUrl)
      .then((data) => {
        if (!cancelled) setState(data);
      })
      .finally(() => {
        continueRender(handle);
      });
    return () => {
      cancelled = true;
    };
  }, [audioUrl]);

  return state;
}

export interface SyncedBeatResult {
  s: number;
  e: number;
  startFrame: number;
  durationInFrames: number;
  matchedAnchor?: boolean;
}

/**
 * syncBeatsToWords — SINGLE MASTER CLOCK for Reels & Motion Graphics!
 * Resolves each scene's exact `s`, `e`, `startFrame`, and `durationInFrames` directly from the real Whisper `words[]`
 * using `beat.anchorText` (the spoken phrase where that scene begins).
 * When voice speed or script changes, audio + captions + scenes + scene-anchored SFX all stay 100% locked together!
 */
export function syncBeatsToWords<T extends { anchorText?: string; s?: number; e?: number }>(
  beats: T[],
  words: SmartCaptionWord[] | undefined,
  totalDurationSec: number,
  fps = 30,
): Array<T & SyncedBeatResult> {
  if (!Array.isArray(beats) || beats.length === 0) return [];
  const normWords = (Array.isArray(words) ? words : [])
    .map((w) => ({
      key: normalizeWordKey(String(w?.w ?? w?.word ?? w?.text ?? "")),
      s: Number(w?.s ?? w?.startSec ?? w?.start ?? 0),
      e: Number(w?.e ?? w?.endSec ?? w?.end ?? 0),
    }))
    .filter((w) => w.key.length > 0 && Number.isFinite(w.s));

  const safeTotalDur = Math.max(
    1,
    Number.isFinite(totalDurationSec) && totalDurationSec > 0
      ? totalDurationSec
      : normWords.length > 0
        ? normWords[normWords.length - 1].e + 0.5
        : beats.reduce((max, b) => Math.max(max, Number(b.e || 0)), 10),
  );

  let searchCursor = 0;
  const resolvedStarts: Array<{ s: number; matched: boolean }> = [];

  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    const prevS = i > 0 ? resolvedStarts[i - 1].s : -1;

    if (i === 0 && !b.anchorText) {
      resolvedStarts.push({ s: Math.max(0, Number(b.s ?? 0)), matched: false });
      continue;
    }

    if (b.anchorText && normWords.length > 0) {
      const needle = String(b.anchorText)
        .split(/\s+/)
        .map(normalizeWordKey)
        .filter((k) => k.length >= 2);

      let bestIdx = -1;
      let bestScore = 0;

      if (needle.length > 0) {
        const winLen = Math.min(needle.length, 6);
        const target = needle.slice(0, winLen);
        for (let wIdx = searchCursor; wIdx < normWords.length; wIdx++) {
          let hits = 0;
          let probe = wIdx;
          let firstMatchIdx = -1;
          for (let k = 0; k < target.length && probe < Math.min(normWords.length, wIdx + target.length + 3); k++) {
            const want = target[k];
            for (let look = probe; look < Math.min(normWords.length, probe + 3); look++) {
              const have = normWords[look].key;
              if (have === want || (want.length >= 4 && have.startsWith(want.slice(0, 4)))) {
                if (firstMatchIdx < 0) firstMatchIdx = look;
                hits++;
                probe = look + 1;
                break;
              }
            }
          }
          const score = hits / target.length;
          if (firstMatchIdx >= 0 && score > bestScore && score >= (target.length === 1 ? 1.0 : 0.65)) {
            bestScore = score;
            bestIdx = firstMatchIdx;
            if (score >= 0.99) break;
          }
        }
      }

      if (bestIdx >= 0) {
        const rawSec = Math.max(0, normWords[bestIdx].s - 0.06);
        const clampedS = i === 0 ? 0 : Math.max(prevS + 0.15, Math.min(safeTotalDur - 0.25, rawSec));
        searchCursor = Math.min(normWords.length - 1, bestIdx + 1);
        resolvedStarts.push({ s: Number(clampedS.toFixed(2)), matched: true });
        continue;
      }
    }

    // Fallback: explicit `b.s` or evenly spaced
    const fallbackS =
      typeof b.s === "number" && Number.isFinite(b.s)
        ? Math.max(i === 0 ? 0 : prevS + 0.15, b.s)
        : i === 0
          ? 0
          : Math.min(safeTotalDur - 0.25, prevS + (safeTotalDur - Math.max(0, prevS)) / Math.max(1, beats.length - i));
    resolvedStarts.push({ s: Number(fallbackS.toFixed(2)), matched: false });
  }

  return beats.map((b, i) => {
    const s = resolvedStarts[i].s;
    const nextS = i < beats.length - 1 ? resolvedStarts[i + 1].s : typeof b.e === "number" && b.e > s ? Math.min(safeTotalDur, b.e) : safeTotalDur;
    const e = Math.max(s + 0.1, Number(nextS.toFixed(2)));
    const startFrame = Math.round(s * fps);
    const endFrame = Math.round(e * fps);
    const durationInFrames = Math.max(1, endFrame - startFrame);
    return {
      ...b,
      s,
      e,
      startFrame,
      durationInFrames,
      matchedAnchor: resolvedStarts[i].matched,
    };
  });
}

/**
 * SmartCaptions — Official zero-desync subtitle overlay for Reels, Shorts & YouTube.
 * Mount ONCE at the root of the composition (outside <Sequence>) passing `audioUrl={AUDIO}` (or `words`/`segments`)
 * so it ALWAYS reads global time from the exact audio file playing, never resets to 00:00, and never vibrates.
 */
export const SmartCaptions: React.FC<SmartCaptionsProps> = ({
  audioUrl,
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
  const needsAutoLoad = Boolean(audioUrl && (!words || words.length === 0) && (!segments || segments.length === 0));
  const fetchedTranscript = useAudioTranscript(needsAutoLoad ? audioUrl : undefined);
  const effectiveWords = words && words.length > 0 ? words : fetchedTranscript.words;
  const effectiveSegments = segments && segments.length > 0 ? segments : fetchedTranscript.segments;
  const isVertical = height > width;
  const resolvedFontSize = fontSize ?? (isVertical ? 56 : 44);
  const resolvedMaxWidth = maxWidth ?? Math.min(safe.width - 16, isVertical ? 900 : 1480);

  const groups = useMemo(
    () => normalizeSmartCaptionGroups(effectiveWords, effectiveSegments, wordsPerGroup, maxCharsPerGroup),
    [effectiveWords, effectiveSegments, wordsPerGroup, maxCharsPerGroup],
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

// ============================================================================
// MotionScene & MotionItem — Official 30fps Physics Animation Kit (Zero Lag, Auto Exit)
// ============================================================================

export type MotionEnterPreset =
  | "slide-up"
  | "slide-down"
  | "slide-left"
  | "slide-right"
  | "pop"
  | "zoom-in"
  | "blur-in"
  | "stamp"
  | "wipe-x"
  | "fade"
  | "none";

export type MotionExitPreset =
  | "fade"
  | "slide-up"
  | "slide-down"
  | "slide-left"
  | "slide-right"
  | "zoom-out"
  | "blur-out"
  | "none";

export type MotionFeel = "smooth" | "snappy" | "bouncy" | "cinematic" | "subtle";
export type MotionIdlePreset = "none" | "float" | "pulse" | "ken-burns";

interface MotionSceneContextValue {
  durationInFrames: number;
  feel: MotionFeel;
  exit: MotionExitPreset;
  exitFrames: number;
}

const MotionSceneContext = createContext<MotionSceneContextValue | null>(null);

export interface MotionSceneProps {
  /** Exact duration of this scene in frames (enables automatic coordinated exit on all child MotionItems) */
  durationInFrames: number;
  /** Default animation feel inherited by child <MotionItem> elements (default: "smooth") */
  feel?: MotionFeel;
  /** Default exit preset inherited by child <MotionItem> elements (default: "fade") */
  exit?: MotionExitPreset;
  /** Number of frames for smooth exit before scene ends (default: 7) */
  exitFrames?: number;
  /** Flex gap between children (default: 22) */
  gap?: number;
  align?: React.CSSProperties["alignItems"];
  justify?: React.CSSProperties["justifyContent"];
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * MotionScene — Scene wrapper that automatically shares scene duration and smooth exit timing
 * with all nested <MotionItem /> components so nothing ever cuts out abruptly or lags.
 */
export const MotionScene: React.FC<MotionSceneProps> = ({
  durationInFrames,
  feel = "smooth",
  exit = "fade",
  exitFrames = 7,
  gap = 22,
  align = "center",
  justify = "center",
  style,
  children,
}) => {
  const ctxValue = useMemo<MotionSceneContextValue>(
    () => ({
      durationInFrames: Math.max(1, Math.round(durationInFrames)),
      feel,
      exit,
      exitFrames: Math.max(3, Math.min(18, Math.round(exitFrames))),
    }),
    [durationInFrames, feel, exit, exitFrames],
  );

  return (
    <MotionSceneContext.Provider value={ctxValue}>
      <div
        data-layout-role="motion-scene"
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          alignItems: align,
          justifyContent: justify,
          gap,
          width: "100%",
          height: "100%",
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          boxSizing: "border-box",
          ...style,
        }}
      >
        {children}
      </div>
    </MotionSceneContext.Provider>
  );
};

export interface MotionItemProps {
  /** Entrance animation preset (default: "slide-up") */
  enter?: MotionEnterPreset;
  /** Exit animation preset; inherits from <MotionScene> if omitted (default: "fade") */
  exit?: MotionExitPreset;
  /** Physics feel; inherits from <MotionScene> if omitted (default: "smooth") */
  feel?: MotionFeel;
  /** Subtle continuous motion while on screen (default: "none") */
  idle?: MotionIdlePreset;
  /** Stagger delay in frames from scene start (default: 0) */
  delay?: number;
  /** Override scene duration in frames when not wrapped in <MotionScene> */
  durationInFrames?: number;
  /** Override exit duration in frames (default: 7) */
  exitFrames?: number;
  /** Slide travel distance in px (default: 28) */
  distance?: number;
  /** Optional extra rotation in degrees preserved alongside motion transforms (e.g. -5 for stamps) */
  rotateDeg?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

const EASE_OUT_EXPO = Easing.bezier(0.22, 1, 0.36, 1);
const EASE_IN_CUBIC = Easing.bezier(0.4, 0, 1, 1);

function getFeelSpringConfig(feel: MotionFeel): { damping: number; stiffness: number; mass: number } {
  switch (feel) {
    case "snappy":
      return { damping: 18, stiffness: 240, mass: 0.65 };
    case "bouncy":
      return { damping: 11, stiffness: 200, mass: 0.7 };
    case "cinematic":
      return { damping: 26, stiffness: 110, mass: 1.0 };
    case "subtle":
      return { damping: 28, stiffness: 140, mass: 0.9 };
    case "smooth":
    default:
      return { damping: 22, stiffness: 170, mass: 0.8 };
  }
}

function getFeelEnterFrames(feel: MotionFeel): number {
  switch (feel) {
    case "snappy":
      return 9;
    case "bouncy":
      return 12;
    case "cinematic":
      return 16;
    case "subtle":
      return 12;
    case "smooth":
    default:
      return 12;
  }
}

/**
 * MotionItem — Style-agnostic 30fps physics wrapper for any text, card, badge, chart, photo or icon.
 * Provides smooth cinema-grade entrance + automatic exit before scene end with zero manual math.
 */
export const MotionItem: React.FC<MotionItemProps> = ({
  enter = "slide-up",
  exit,
  feel,
  idle = "none",
  delay = 0,
  durationInFrames,
  exitFrames,
  distance = 28,
  rotateDeg = 0,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sceneCtx = useContext(MotionSceneContext);

  const resolvedFeel: MotionFeel = feel ?? sceneCtx?.feel ?? "smooth";
  const resolvedExit: MotionExitPreset = exit ?? sceneCtx?.exit ?? "fade";
  const resolvedSceneDur = durationInFrames ?? sceneCtx?.durationInFrames;
  const resolvedExitFrames = exitFrames ?? sceneCtx?.exitFrames ?? 7;

  const safeDelay = Math.max(0, Math.round(delay));
  const localF = frame - safeDelay;
  const enterFrames = getFeelEnterFrames(resolvedFeel);

  // 1. Smooth 30fps Entrance Progress (0 -> 1)
  let enterP = 1;
  if (enter !== "none") {
    if (localF <= 0) {
      enterP = 0;
    } else if (enter === "pop" || enter === "stamp" || resolvedFeel === "bouncy" || resolvedFeel === "snappy") {
      enterP = spring({
        frame: localF,
        fps,
        config: enter === "stamp" ? { damping: 13, stiffness: 230, mass: 0.6 } : getFeelSpringConfig(resolvedFeel),
      });
    } else {
      enterP = interpolate(localF, [0, enterFrames], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: EASE_OUT_EXPO,
      });
    }
  }

  // 2. Smooth Coordinated Exit Progress (1 -> 0 in the last `resolvedExitFrames` of the scene)
  let exitP = 1;
  if (resolvedExit !== "none" && resolvedSceneDur && resolvedSceneDur > safeDelay + resolvedExitFrames + 6) {
    const exitStart = resolvedSceneDur - resolvedExitFrames;
    if (frame > exitStart) {
      exitP = interpolate(frame, [exitStart, resolvedSceneDur], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: EASE_IN_CUBIC,
      });
    }
  }

  // 3. Compose Transforms, Opacity, Filter & ClipPath
  let tx = 0;
  let ty = 0;
  let sc = 1;
  let opacity = enter === "none" ? 1 : Math.max(0, Math.min(1, enterP * 1.15));
  let blurPx = 0;
  let clipPath: string | undefined;

  if (enter === "slide-up") ty += (1 - enterP) * distance;
  else if (enter === "slide-down") ty -= (1 - enterP) * distance;
  else if (enter === "slide-left") tx += (1 - enterP) * distance;
  else if (enter === "slide-right") tx -= (1 - enterP) * distance;
  else if (enter === "pop") sc *= 0.84 + 0.16 * enterP;
  else if (enter === "zoom-in") sc *= 0.9 + 0.1 * enterP;
  else if (enter === "stamp") sc *= 1.45 - 0.45 * enterP;
  else if (enter === "blur-in") {
    blurPx += Math.max(0, (1 - enterP) * 10);
    ty += (1 - enterP) * 10;
  } else if (enter === "wipe-x") {
    const pctRight = Math.max(0, Math.min(100, (1 - enterP) * 100));
    clipPath = `inset(0 ${pctRight.toFixed(1)}% 0 0)`;
    opacity = 1;
  }

  // Apply Exit
  if (exitP < 1) {
    opacity *= exitP;
    const outAmt = 1 - exitP;
    if (resolvedExit === "slide-up") ty -= outAmt * Math.round(distance * 0.65);
    else if (resolvedExit === "slide-down") ty += outAmt * Math.round(distance * 0.65);
    else if (resolvedExit === "slide-left") tx -= outAmt * Math.round(distance * 0.65);
    else if (resolvedExit === "slide-right") tx += outAmt * Math.round(distance * 0.65);
    else if (resolvedExit === "zoom-out") sc *= 1 - outAmt * 0.1;
    else if (resolvedExit === "blur-out") blurPx += outAmt * 8;
  }

  // Apply Subtle Idle Motion
  if (idle !== "none" && localF > 0) {
    const tSec = localF / Math.max(1, fps);
    if (idle === "float") {
      ty += Math.sin(tSec * 2.4) * 5;
    } else if (idle === "pulse") {
      sc *= 1 + Math.sin(tSec * 3.0) * 0.018;
    } else if (idle === "ken-burns") {
      const kbDur = Math.max(30, resolvedSceneDur ?? 120);
      sc *= interpolate(frame, [0, kbDur], [1.0, 1.07], { extrapolateRight: "clamp" });
    }
  }

  const transforms: string[] = [];
  if (Math.abs(tx) > 0.05 || Math.abs(ty) > 0.05) {
    transforms.push(`translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`);
  }
  if (rotateDeg !== 0) {
    transforms.push(`rotate(${rotateDeg}deg)`);
  }
  if (Math.abs(sc - 1) > 0.001) {
    transforms.push(`scale(${sc.toFixed(4)})`);
  }

  // Auto-reserve vertical clearance in Flexbox when `rotateDeg` tilts a wide block
  // so rotated corners never stab into sibling cards/lines above or below!
  const absRot = Math.abs(rotateDeg || 0);
  const autoRotateMarginY =
    absRot >= 2 ? Math.min(72, Math.max(18, Math.ceil(Math.sin((absRot * Math.PI) / 180) * 320))) : 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        maxWidth: "100%",
        boxSizing: "border-box",
        ...(autoRotateMarginY > 0
          ? { marginTop: autoRotateMarginY, marginBottom: autoRotateMarginY }
          : {}),
        opacity: Math.max(0, Math.min(1, opacity)),
        transform: transforms.length > 0 ? transforms.join(" ") : undefined,
        filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
        clipPath,
        willChange: "transform, opacity",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

// ============================================================================
// SmartSfx — Peak-Aligned Sound Effects Wrapper (0ms Lag, Smooth Tail Fade)
// ============================================================================

export interface SmartSfxProps {
  /** Audio URL returned by select_sfx / sfx_batch / prepare_assets */
  src: string;
  /** Exact frame where the visual hit/cut occurs (local frame if inside a scene <Sequence>, global frame if at root) */
  at?: number;
  /** Peak offset in frames returned by Remotion SFX metadata so whoosh/riser climaxes land right ON `at` (default: 0) */
  peakOffsetFrames?: number;
  /** Volume 0..1 (default: 0.34) */
  volume?: number;
  /** Duration in frames (default: 54 = 1.8s at 30fps) */
  durationInFrames?: number;
  /** Optional timeline label in Remotion Studio */
  name?: string;
}

/**
 * SmartSfx — Mounts a sound effect aligned by its real audio peak (`at - peakOffsetFrames`)
 * with a clean 4-frame tail fade so SFX hit with frame-accurate punch and never click.
 */
export const SmartSfx: React.FC<SmartSfxProps> = ({
  src,
  at = 0,
  peakOffsetFrames = 0,
  volume = 0.34,
  durationInFrames = 54,
  name,
}) => {
  if (!src) return null;
  const safeDur = Math.max(8, Math.round(durationInFrames));
  const rawFrom = Math.round(at - Math.max(0, peakOffsetFrames));
  const from = Math.max(0, rawFrom);
  const startFrom = rawFrom < 0 ? Math.abs(rawFrom) : 0;

  return (
    <Sequence from={from} durationInFrames={safeDur} name={name || `SFX @ f${at}`}>
      <Audio
        src={src}
        startFrom={startFrom}
        volume={(f) =>
          interpolate(f, [0, Math.max(1, safeDur - 4), safeDur], [volume, volume, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        }
      />
    </Sequence>
  );
};
