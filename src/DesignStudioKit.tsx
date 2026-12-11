import React from "react";
import { AbsoluteFill, Img, useVideoConfig } from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";
import { fitSingleLineFontSize, FilmGrainOverlay, LightLeakOverlay } from "./ThumbnailArchetypes";

// ============================================================================
// 1. USE DESIGN GRID — Mathematical 12-Column & Rule-of-Thirds Spatial Engine
// ============================================================================

export interface DesignGridOptions {
  columns?: number;
  rows?: number;
  marginX?: number;
  marginY?: number;
  gutterX?: number;
  gutterY?: number;
}

export interface GridRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Invisible mathematical 12-column + Rule-of-Thirds grid engine for ANY graphic design format
 * (1280x720 thumbnails, 1080x1080 posts, 1080x1350 carousels, 1080x2160 infographics, A4 flyers).
 * Eliminates pixel guesswork so layouts have crisp Figma-grade margins, gutters & proportions.
 */
export function useDesignGrid(options: DesignGridOptions = {}) {
  const { width, height } = useVideoConfig();
  const columns = Math.max(2, Math.min(24, Math.round(options.columns ?? 12)));
  const rows = Math.max(2, Math.min(24, Math.round(options.rows ?? 6)));

  const marginX = Math.round(options.marginX ?? Math.max(36, width * 0.045));
  const marginY = Math.round(options.marginY ?? Math.max(32, height * 0.045));
  const gutterX = Math.round(options.gutterX ?? Math.max(16, width * 0.018));
  const gutterY = Math.round(options.gutterY ?? Math.max(16, height * 0.022));

  const innerW = Math.max(100, width - marginX * 2);
  const innerH = Math.max(100, height - marginY * 2);
  const colW = (innerW - gutterX * (columns - 1)) / columns;
  const rowH = (innerH - gutterY * (rows - 1)) / rows;

  /** 1-indexed column span: col(1, 5) spans columns 1..5 */
  const col = (startCol: number, spanCols = 1): { left: number; width: number } => {
    const s = Math.max(1, Math.min(columns, startCol));
    const sp = Math.max(1, Math.min(columns - s + 1, spanCols));
    return {
      left: Math.round(marginX + (s - 1) * (colW + gutterX)),
      width: Math.round(sp * colW + (sp - 1) * gutterX),
    };
  };

  /** 1-indexed row span: row(1, 2) spans rows 1..2 */
  const row = (startRow: number, spanRows = 1): { top: number; height: number } => {
    const s = Math.max(1, Math.min(rows, startRow));
    const sp = Math.max(1, Math.min(rows - s + 1, spanRows));
    return {
      top: Math.round(marginY + (s - 1) * (rowH + gutterY)),
      height: Math.round(sp * rowH + (sp - 1) * gutterY),
    };
  };

  /** Absolute-positioned rectangle spanning (startCol..+spanCols, startRow..+spanRows) */
  const area = (
    startCol: number,
    spanCols: number,
    startRow: number,
    spanRows: number,
  ): React.CSSProperties & GridRect => {
    const c = col(startCol, spanCols);
    const r = row(startRow, spanRows);
    return {
      position: "absolute",
      left: c.left,
      top: r.top,
      width: c.width,
      height: r.height,
    };
  };

  return {
    width,
    height,
    columns,
    rows,
    marginX,
    marginY,
    gutterX,
    gutterY,
    colW: Math.round(colW),
    rowH: Math.round(rowH),
    safe: {
      left: marginX,
      top: marginY,
      right: width - marginX,
      bottom: height - marginY,
      width: innerW,
      height: innerH,
    },
    thirds: {
      x1: Math.round(width / 3),
      x2: Math.round((width * 2) / 3),
      y1: Math.round(height / 3),
      y2: Math.round((height * 2) / 3),
      centerX: Math.round(width / 2),
      centerY: Math.round(height / 2),
    },
    /** Reserved bottom-right YouTube 14:25 timer box */
    ytTimerZone: {
      left: width - 204,
      top: height - 78,
      width: 192,
      height: 66,
    },
    col,
    row,
    area,
  };
}

// ============================================================================
// 2. SMART PORTRAIT — Exact Face/Eye-Line Geometric Anchoring + Dual Shadow
// ============================================================================

export interface SmartPortraitMetrics {
  /** Percentage of cutout PNG height from top to eye line (from enhance_subject.framingMetrics.eyeLinePct) */
  eyeLinePct?: number;
  /** Percentage of cutout PNG height occupied by the head (from enhance_subject.framingMetrics.headHeightPct) */
  headHeightPct?: number;
  /** Horizontal center of the head inside the PNG as % of width (from enhance_subject.framingMetrics.headCenterXPct) */
  headCenterXPct?: number;
  /** Width / Height of the cutout PNG (optional, improves exact horizontal head centering) */
  aspectRatio?: number;
}

export interface SmartPortraitProps {
  src: string;
  /** Silhouette metrics returned by enhance_subject.framingMetrics (defaults work cleanly for bust cutouts) */
  metrics?: SmartPortraitMetrics;
  /** Target horizontal center of the person's face: 0..1 fraction of canvas width OR pixels if > 1 */
  centerX?: number;
  /** Target vertical eye line: 0..1 fraction of canvas height OR pixels if > 1 (default 0.36 = rule of thirds!) */
  eyeY?: number;
  /** Target rendered head height as % of canvas height (default 29; guarantees 1:1 matching heads between 2 people!) */
  targetHeadPct?: number;
  /** Flip horizontally so the subject looks inward toward the center/headline */
  flipX?: boolean;
  /** Guarantee bust torso reaches the bottom edge of the canvas (prevents floating horizontal bottom cutoffs; default true) */
  anchorBottom?: boolean;
  /** Optional rim/backlight glow color matching the scene lighting */
  rimGlowColor?: string;
  /** Optional subtle ambient color wash (hex) matching the background so the cutout feels photographed in-scene */
  ambientTint?: string;
  /** Shadow direction away from key light */
  shadowDirection?: "left" | "right" | "center";
  /** Extra CSS brightness/contrast/saturation tuning */
  filterExtra?: string;
  zIndex?: number;
  style?: React.CSSProperties;
}

/**
 * Precision studio portrait layer (100% style-free — NOT a rigid template).
 * Anchors ANY bust cutout by its REAL eye-line & head center so two subjects automatically
 * match head scale 1:1 and eye height to the exact pixel — with ZERO horizontal overflow:hidden
 * guillotine clipping and realistic Photoshop dual shadows!
 */
export const SmartPortrait: React.FC<SmartPortraitProps> = ({
  src,
  metrics,
  centerX = 0.24,
  eyeY = 0.36,
  targetHeadPct = 29,
  flipX = false,
  anchorBottom = true,
  rimGlowColor = "rgba(56, 189, 248, 0.42)",
  ambientTint,
  shadowDirection = "center",
  filterExtra = "",
  zIndex = 5,
  style,
}) => {
  const { width, height } = useVideoConfig();

  const eyeLineFrac = Math.max(0.14, Math.min(0.55, (metrics?.eyeLinePct ?? 26) / 100));
  const headHeightFrac = Math.max(0.24, Math.min(0.72, (metrics?.headHeightPct ?? 50) / 100));
  const rawHeadCenterX = Math.max(0.2, Math.min(0.8, (metrics?.headCenterXPct ?? 50) / 100));
  const effHeadCenterX = flipX ? 1 - rawHeadCenterX : rawHeadCenterX;

  // Target head height in px, capped safely so shoulders always remain visibly grounded inside canvas
  const desiredHeadPx = (Math.max(16, Math.min(44, targetHeadPct)) / 100) * height;
  let computedImgH = Math.round(
    Math.max(height * 0.48, Math.min(height * 1.18, desiredHeadPx / headHeightFrac)),
  );

  const targetEyePx = eyeY <= 1 ? eyeY * height : eyeY;
  const targetCenterXPx = centerX <= 1 ? centerX * width : centerX;

  // Position top so eyes hit targetEyePx exactly (never letting crown clip above y=12 unless intended)
  let topPx = Math.round(Math.max(-computedImgH * 0.08, targetEyePx - computedImgH * eyeLineFrac));

  // Auto-ground bust torso to bottom edge so the portrait NEVER floats mid-air with a visible horizontal bottom cut!
  if (anchorBottom && topPx + computedImgH < height + 4) {
    const neededH = Math.round((height + 8 - targetEyePx) / Math.max(0.25, 1 - eyeLineFrac));
    if (neededH <= height * 1.24) {
      computedImgH = Math.max(computedImgH, neededH);
      topPx = Math.round(Math.max(-computedImgH * 0.06, targetEyePx - computedImgH * eyeLineFrac));
    } else {
      topPx = Math.round(height + 6 - computedImgH);
    }
  }

  // If aspectRatio is known, shift horizontally so the exact face center hits targetCenterXPx;
  // otherwise use translateX(-effHeadCenterX * 100%) on the img!
  const shadowX = shadowDirection === "left" ? -16 : shadowDirection === "right" ? 16 : 0;
  const dropShadows = [
    `drop-shadow(${shadowX}px 14px 26px rgba(0,0,0,0.82))`,
    `drop-shadow(0px 4px 10px rgba(0,0,0,0.58))`,
    rimGlowColor && rimGlowColor !== "none" ? `drop-shadow(0px 0px 24px ${rimGlowColor})` : "",
    filterExtra.trim(),
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      style={{
        position: "absolute",
        left: Math.round(targetCenterXPx),
        top: topPx,
        height: computedImgH,
        zIndex,
        pointerEvents: "none",
        ...style,
      }}
    >
      <div
        style={{
          position: "relative",
          height: "100%",
          transform: `translateX(${-(effHeadCenterX * 100).toFixed(2)}%)`,
        }}
      >
        <Img
          src={src}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            transform: flipX ? "scaleX(-1)" : undefined,
            filter: dropShadows,
          }}
        />
        {ambientTint && ambientTint !== "none" && (
          <div
            data-layout-ignore="true"
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse 80% 70% at 50% 42%, ${ambientTint}22 0%, ${ambientTint}00 72%)`,
              mixBlendMode: "screen",
              pointerEvents: "none",
            }}
          />
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 3. STUDIO ATMOSPHERE — 3-Plane Photoshop Optical Glue (Backlight + Scrim + Lens)
// ============================================================================

export interface StudioAtmosphereProps {
  /** Backlight spotlight glow color behind subjects/headline */
  glowColor?: string;
  /** Spotlight center X as % (default 50) */
  glowX?: number;
  /** Spotlight center Y as % (default 48) */
  glowY?: number;
  /** Spotlight opacity 0..1 (default 0.36) */
  glowOpacity?: number;
  /** Optional protective dark gradient scrim to guarantee WCAG headline contrast */
  scrimZone?: "none" | "left" | "right" | "top" | "bottom" | "top_bottom" | "center";
  scrimOpacity?: number;
  /** Subtle grounding dark gradient along very bottom edge to anchor cut-out torsos cleanly */
  groundBottom?: boolean;
  /** Foreground light leak passing OVER subjects & background to unify them in one lens */
  lightLeakColor?: string;
  lightLeakPosition?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center-right";
  /** Subtle bokeh orbs in foreground/midground */
  bokehColor?: string;
  bokehCount?: number;
  /** Film grain opacity (default 0.065) */
  grainOpacity?: number;
  /** Optical lens vignette strength 0..0.8 (default 0.36) */
  vignetteStrength?: number;
  /** Layer mode: 'behind' puts glow/scrim behind subjects (zIndex 2); 'front' puts lens leak/grain/vignette over everything (zIndex 14) */
  layer?: "behind" | "front";
}

/**
 * Unifying Photoshop-grade optical atmosphere layers (100% decorative, auto-ignored by DOM collision auditor).
 * Use once with `layer="behind"` (zIndex 2) behind subjects/text for backlight + protective contrast scrim,
 * and once with `layer="front"` (zIndex 14) on top for lens light-leak, subtle bokeh, film grain & vignette.
 */
export const StudioAtmosphere: React.FC<StudioAtmosphereProps> = ({
  glowColor = "#38bdf8",
  glowX = 50,
  glowY = 48,
  glowOpacity = 0.34,
  scrimZone = "none",
  scrimOpacity = 0.78,
  groundBottom = false,
  lightLeakColor,
  lightLeakPosition = "top-right",
  bokehColor,
  bokehCount = 0,
  grainOpacity = 0.065,
  vignetteStrength = 0.34,
  layer = "front",
}) => {
  const scrimBg: Record<string, string> = {
    none: "",
    left: `linear-gradient(90deg, rgba(4,7,14,${scrimOpacity}) 0%, rgba(4,7,14,${(scrimOpacity * 0.62).toFixed(2)}) 46%, rgba(4,7,14,0) 76%)`,
    right: `linear-gradient(270deg, rgba(4,7,14,${scrimOpacity}) 0%, rgba(4,7,14,${(scrimOpacity * 0.62).toFixed(2)}) 46%, rgba(4,7,14,0) 76%)`,
    top: `linear-gradient(180deg, rgba(4,7,14,${scrimOpacity}) 0%, rgba(4,7,14,${(scrimOpacity * 0.45).toFixed(2)}) 34%, rgba(4,7,14,0) 62%)`,
    bottom: `linear-gradient(0deg, rgba(4,7,14,${scrimOpacity}) 0%, rgba(4,7,14,${(scrimOpacity * 0.45).toFixed(2)}) 32%, rgba(4,7,14,0) 60%)`,
    top_bottom: `linear-gradient(180deg, rgba(4,7,14,${scrimOpacity}) 0%, rgba(4,7,14,0.08) 38%, rgba(4,7,14,0.08) 64%, rgba(4,7,14,${scrimOpacity}) 100%)`,
    center: `radial-gradient(ellipse 56% 58% at 50% 48%, rgba(4,7,14,${scrimOpacity}) 0%, rgba(4,7,14,${(scrimOpacity * 0.35).toFixed(2)}) 58%, rgba(4,7,14,0) 88%)`,
  };

  if (layer === "behind") {
    return (
      <AbsoluteFill data-layout-ignore="true" style={{ pointerEvents: "none", zIndex: 2 }}>
        {glowColor && glowOpacity > 0 && (
          <AbsoluteFill
            style={{
              background: `radial-gradient(ellipse 58% 62% at ${glowX}% ${glowY}%, ${glowColor} 0%, transparent 66%)`,
              opacity: glowOpacity,
            }}
          />
        )}
        {scrimZone !== "none" && scrimBg[scrimZone] && (
          <AbsoluteFill style={{ background: scrimBg[scrimZone] }} />
        )}
      </AbsoluteFill>
    );
  }

  const bokehPresets = [
    { left: "6%", top: "14%", size: 110, op: 0.16, blur: 18 },
    { left: "88%", top: "18%", size: 140, op: 0.14, blur: 22 },
    { left: "12%", top: "82%", size: 95, op: 0.15, blur: 16 },
    { left: "78%", top: "76%", size: 125, op: 0.13, blur: 20 },
    { left: "48%", top: "8%", size: 85, op: 0.12, blur: 14 },
  ];

  return (
    <AbsoluteFill data-layout-ignore="true" style={{ pointerEvents: "none", zIndex: 14 }}>
      {groundBottom && (
        <AbsoluteFill
          style={{
            background: "linear-gradient(to top, rgba(4,8,16,0.88) 0%, rgba(4,8,16,0.38) 14%, transparent 30%)",
          }}
        />
      )}
      {bokehColor && bokehCount > 0 &&
        bokehPresets.slice(0, Math.min(5, bokehCount)).map((b, idx) => (
          <div
            key={idx}
            style={{
              position: "absolute",
              left: b.left,
              top: b.top,
              width: b.size,
              height: b.size,
              borderRadius: "50%",
              background: `radial-gradient(circle, ${bokehColor} 0%, transparent 72%)`,
              opacity: b.op,
              filter: `blur(${b.blur}px)`,
            }}
          />
        ))}
      {lightLeakColor && (
        <LightLeakOverlay color={lightLeakColor} position={lightLeakPosition} opacity={0.75} />
      )}
      {grainOpacity > 0 && <FilmGrainOverlay opacity={grainOpacity} />}
      {vignetteStrength > 0 && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse at 50% 50%, transparent 56%, rgba(0,0,0,${vignetteStrength.toFixed(2)}) 100%)`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

// ============================================================================
// 4. BALANCED HEADLINE — Optical Line-Wrapping + Guaranteed Mobile Contrast
// ============================================================================

export interface BalancedHeadlineProps {
  /** Array of lines OR a single headline string */
  lines?: string[];
  text?: string;
  /** Max container width in px used to auto-fit display font size accurately */
  maxWidth: number;
  font?: VideoFontName;
  minSize?: number;
  maxSize?: number;
  color?: string;
  highlightWords?: string[];
  highlightColor?: string;
  highlightStyle?: "color" | "pill" | "underline";
  align?: "left" | "center" | "right";
  uppercase?: boolean;
  strokeWidth?: number;
  strokeColor?: string;
  /** Optional subtle dark backing halo behind text to guarantee >= 7:1 contrast over bright photos */
  backingGlow?: boolean;
  lineHeight?: number;
  letterSpacing?: string;
  style?: React.CSSProperties;
}

/**
 * Editorial & YouTube studio headline with optical `textWrap: "balance"`, Canvas-2D auto-fit sizing,
 * highlight words (color/pill/underline), tight display leading, and protective stroke + double shadow.
 */
export const BalancedHeadline: React.FC<BalancedHeadlineProps> = ({
  lines,
  text,
  maxWidth,
  font = "ArchivoBlack",
  minSize = 44,
  maxSize = 116,
  color = "#ffffff",
  highlightWords = [],
  highlightColor = "#facc15",
  highlightStyle = "color",
  align = "left",
  uppercase = true,
  strokeWidth = 6,
  strokeColor = "#04070e",
  backingGlow = false,
  lineHeight = 0.96,
  letterSpacing = "-0.025em",
  style,
}) => {
  const fontFamily = loadVideoFont(font);
  const rawLines =
    Array.isArray(lines) && lines.length > 0
      ? lines
      : String(text || "")
          .split(/\n+/)
          .filter(Boolean);

  const normalizedHighlights = highlightWords.map((w) => w.trim().toLowerCase()).filter(Boolean);

  const longestLine = rawLines.reduce((best, cur) => (cur.length > best.length ? cur : best), rawLines[0] || "");
  const displayLongest = uppercase ? longestLine.toUpperCase() : longestLine;
  const computedSize = fitSingleLineFontSize(displayLongest, fontFamily, maxWidth, minSize, maxSize, 900);

  const renderWords = (line: string) => {
    const tokens = (uppercase ? line.toUpperCase() : line).split(/(\s+)/);
    return tokens.map((tok, i) => {
      const clean = tok.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ$%.,+-]/g, "").toLowerCase();
      const isHit = clean.length > 0 && normalizedHighlights.some((h) => clean === h || clean.includes(h));
      if (!isHit) return <React.Fragment key={i}>{tok}</React.Fragment>;
      if (highlightStyle === "pill") {
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              background: highlightColor,
              color: "#050912",
              padding: "0.06em 0.24em 0.08em",
              borderRadius: "0.14em",
              WebkitTextStroke: "0px transparent",
              textShadow: "none",
              boxShadow: "0 10px 26px rgba(0,0,0,0.62)",
            }}
          >
            {tok}
          </span>
        );
      }
      if (highlightStyle === "underline") {
        return (
          <span
            key={i}
            style={{
              color: highlightColor,
              textDecoration: "underline",
              textDecorationColor: highlightColor,
              textDecorationThickness: "0.1em",
              textUnderlineOffset: "0.12em",
            }}
          >
            {tok}
          </span>
        );
      }
      return (
        <span key={i} style={{ color: highlightColor }}>
          {tok}
        </span>
      );
    });
  };

  return (
    <div
      style={{
        position: "relative",
        maxWidth,
        textAlign: align,
        fontFamily,
        fontSize: computedSize,
        fontWeight: 900,
        lineHeight,
        letterSpacing,
        color,
        textWrap: "balance",
        ...style,
      }}
    >
      {backingGlow && (
        <div
          data-layout-ignore="true"
          style={{
            position: "absolute",
            inset: "-24px -32px",
            background: "radial-gradient(ellipse at center, rgba(4,7,14,0.72) 0%, rgba(4,7,14,0) 74%)",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />
      )}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          flexDirection: "column",
          gap: Math.max(4, Math.round(computedSize * 0.08)),
          alignItems: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
        }}
      >
        {rawLines.map((ln, idx) => (
          <div
            key={idx}
            style={{
              paintOrder: "stroke fill",
              WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px ${strokeColor}` : undefined,
              textShadow: "0 8px 24px rgba(0,0,0,0.85), 0 2px 6px rgba(0,0,0,0.9)",
            }}
          >
            {renderWords(ln)}
          </div>
        ))}
      </div>
    </div>
  );
};
