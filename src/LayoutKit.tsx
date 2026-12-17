import React, { useMemo } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";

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
