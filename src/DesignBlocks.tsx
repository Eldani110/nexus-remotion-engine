import React, { useMemo } from "react";
import { AbsoluteFill, Img } from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";
export {
  useDesignGrid,
  SmartPortrait,
  StudioAtmosphere,
  BalancedHeadline,
  type DesignGridOptions,
  type SmartPortraitMetrics,
  type SmartPortraitProps,
  type StudioAtmosphereProps,
  type BalancedHeadlineProps,
} from "./DesignStudioKit";
import { FilmGrainOverlay, LightLeakOverlay, TornPaperPhoto } from "./ThumbnailArchetypes";

// ============================================================================
// 1. AutoFitText: Measures real text geometry in Chromium Canvas 2D so ANY
//    headline ("BMW" or "MERCADOLIBRE") fills 90-96% of its container width
//    with ZERO tiny text and ZERO awkward overflow!
// ============================================================================
function measureTextWidthPx(text: string, fontFamily: string, fontSize: number, fontWeight: number | string): number {
  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        return ctx.measureText(text).width;
      }
    } catch {
      // fallback below
    }
  }
  // Safe deterministic heuristic if canvas unavailable
  return text.length * fontSize * 0.62;
}

export const AutoFitText: React.FC<{
  text: string;
  highlightText?: string; // Optional second word/phrase rendered in highlightColor
  boxWidth: number;
  boxHeight?: number;
  maxLines?: 1 | 2 | 3;
  minSize?: number;
  maxSize?: number;
  font?: VideoFontName;
  fontWeight?: number;
  color?: string;
  highlightColor?: string;
  gradient?: string;
  strokeColor?: string;
  strokeWidth?: number;
  uppercase?: boolean;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: string;
  style?: React.CSSProperties;
}> = ({
  text,
  highlightText,
  boxWidth,
  boxHeight = 260,
  maxLines = 1,
  minSize = 36,
  maxSize = 180,
  font = "ArchivoBlack",
  fontWeight = 900,
  color = "#ffffff",
  highlightColor = "#facc15",
  gradient,
  strokeColor = "#06080f",
  strokeWidth = 8,
  uppercase = true,
  align = "left",
  lineHeight = 0.96,
  letterSpacing = "-0.02em",
  style,
}) => {
  const fontFamily = loadVideoFont(font);
  const fullRaw = highlightText ? `${text} ${highlightText}` : text;
  const displayFull = uppercase ? fullRaw.toUpperCase() : fullRaw;

  const computedSize = useMemo(() => {
    const targetW = Math.max(120, boxWidth * 0.94);
    const lines = displayFull.includes("\n")
      ? displayFull.split("\n").map((l) => l.trim()).filter(Boolean)
      : maxLines === 1
        ? [displayFull]
        : (() => {
            const words = displayFull.split(/\s+/).filter(Boolean);
            if (words.length <= 1) return [displayFull];
            const perLine = Math.ceil(words.length / maxLines);
            const chunks: string[] = [];
            for (let i = 0; i < words.length; i += perLine) {
              chunks.push(words.slice(i, i + perLine).join(" "));
            }
            return chunks;
          })();

    const longestLine = lines.reduce((a, b) => (b.length > a.length ? b : a), lines[0] || "A");
    // Binary search optimal fontSize for exact fit
    let lo = minSize;
    let hi = maxSize;
    let best = minSize;
    for (let iter = 0; iter < 14; iter++) {
      const mid = Math.round((lo + hi) / 2);
      const measuredW = measureTextWidthPx(longestLine, fontFamily, mid, fontWeight);
      const totalH = lines.length * mid * lineHeight;
      if (measuredW <= targetW && totalH <= boxHeight * 0.96) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return Math.max(minSize, Math.min(maxSize, best));
  }, [displayFull, boxWidth, boxHeight, maxLines, minSize, maxSize, fontFamily, fontWeight, lineHeight]);

  const commonStyle: React.CSSProperties = {
    fontFamily,
    fontSize: computedSize,
    fontWeight,
    lineHeight,
    letterSpacing,
    textAlign: align,
    textTransform: uppercase ? "uppercase" : undefined,
    maxWidth: boxWidth,
    margin: 0,
    textShadow: `0 ${Math.round(computedSize * 0.08)}px ${Math.round(computedSize * 0.22)}px rgba(0,0,0,0.88)`,
    ...style,
  };

  if (highlightText) {
    return (
      <div
        style={{
          ...commonStyle,
          display: "flex",
          flexWrap: maxLines === 1 ? "nowrap" : "wrap",
          justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
          alignItems: "baseline",
          gap: Math.round(computedSize * 0.24),
        }}
      >
        <span
          style={{
            color,
            WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px ${strokeColor}` : undefined,
            paintOrder: "stroke fill",
          }}
        >
          {uppercase ? text.toUpperCase() : text}
        </span>
        <span
          style={{
            color: highlightColor,
            WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px ${strokeColor}` : undefined,
            paintOrder: "stroke fill",
            textShadow: `0 6px 18px rgba(0,0,0,0.88), 0 0 26px ${highlightColor}55`,
          }}
        >
          {uppercase ? highlightText.toUpperCase() : highlightText}
        </span>
      </div>
    );
  }

  if (gradient) {
    return (
      <div style={{ position: "relative", display: "inline-block", maxWidth: boxWidth }}>
        <div
          aria-hidden="true"
          style={{
            ...commonStyle,
            color: strokeColor,
            WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth * 2}px ${strokeColor}` : undefined,
          }}
        >
          {text}
        </div>
        <div
          style={{
            ...commonStyle,
            position: "absolute",
            inset: 0,
            backgroundImage: gradient,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          {text}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        ...commonStyle,
        color,
        WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px ${strokeColor}` : undefined,
        paintOrder: "stroke fill",
      }}
    >
      {text}
    </div>
  );
};

// ============================================================================
// 2. BACKDROP LEGO BLOCKS (Real photography + studio lighting, zero flat CSS)
// ============================================================================

/** Full-bleed photographic backdrop with DSLR depth blur, cinema color pop & directional text protection. */
export const PhotoBackdrop: React.FC<{
  src: string;
  objectPosition?: string;
  blurPx?: number;
  brightness?: number;
  contrast?: number;
  saturate?: number;
  safeSide?: "left" | "right" | "top" | "bottom" | "center" | "none";
  safeStrength?: number;
  tintOverlay?: string;
  grain?: boolean;
}> = ({
  src,
  objectPosition = "50% 45%",
  blurPx = 1.5,
  brightness = 0.96,
  contrast = 1.12,
  saturate = 1.14,
  safeSide = "left",
  safeStrength = 0.72,
  tintOverlay,
  grain = true,
}) => {
  const safeBg =
    safeSide === "left"
      ? `linear-gradient(90deg, rgba(5,8,16,${safeStrength}) 0%, rgba(5,8,16,${(safeStrength * 0.45).toFixed(2)}) 46%, rgba(5,8,16,0) 76%)`
      : safeSide === "right"
        ? `linear-gradient(270deg, rgba(5,8,16,${safeStrength}) 0%, rgba(5,8,16,${(safeStrength * 0.45).toFixed(2)}) 46%, rgba(5,8,16,0) 76%)`
        : safeSide === "top"
          ? `linear-gradient(180deg, rgba(5,8,16,${safeStrength}) 0%, rgba(5,8,16,${(safeStrength * 0.4).toFixed(2)}) 38%, rgba(5,8,16,0) 68%)`
          : safeSide === "bottom"
            ? `linear-gradient(0deg, rgba(5,8,16,${safeStrength}) 0%, rgba(5,8,16,${(safeStrength * 0.4).toFixed(2)}) 38%, rgba(5,8,16,0) 68%)`
            : safeSide === "center"
              ? `radial-gradient(ellipse 62% 72% at 50% 50%, rgba(5,8,16,${safeStrength}) 0%, rgba(5,8,16,${(safeStrength * 0.38).toFixed(2)}) 58%, rgba(5,8,16,0) 100%)`
              : undefined;

  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#090d16" }}>
      <Img
        src={src}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition,
          transform: blurPx > 0 ? "scale(1.05)" : undefined,
          filter: `${blurPx > 0 ? `blur(${blurPx}px) ` : ""}brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`,
        }}
      />
      {tintOverlay && <AbsoluteFill style={{ background: tintOverlay }} />}
      {safeBg && <AbsoluteFill style={{ background: safeBg }} />}
      {grain && <FilmGrainOverlay opacity={0.07} />}
    </AbsoluteFill>
  );
};

/** 2- or 3-column real photo split backdrop with crisp glowing dividers (debates, evolutions, comparisons). */
export const MultiColumnBackdrop: React.FC<{
  images: Array<{ src: string; filter?: string; tint?: string; objectPosition?: string }>;
  dividerColor?: string;
  dividerWidth?: number;
}> = ({ images, dividerColor = "#ffffff", dividerWidth = 6 }) => (
  <AbsoluteFill style={{ display: "flex", flexDirection: "row", background: "#090d16", overflow: "hidden" }}>
    {images.slice(0, 3).map((item, idx) => (
      <div
        key={idx}
        style={{
          flex: 1,
          position: "relative",
          height: "100%",
          overflow: "hidden",
          borderLeft: idx > 0 ? `${dividerWidth}px solid ${dividerColor}` : undefined,
        }}
      >
        <Img
          src={item.src}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: item.objectPosition || "50% 40%",
            filter: item.filter || "contrast(1.1) saturate(1.12)",
          }}
        />
        {item.tint && <AbsoluteFill style={{ background: item.tint }} />}
      </div>
    ))}
    <FilmGrainOverlay opacity={0.06} />
  </AbsoluteFill>
);

/** Bright, high-contrast studio cyclorama stage with overhead key-light & subtle floor glow (flyers, podcasts, products). */
export const StudioStageBackdrop: React.FC<{
  baseColor?: string;
  keyLightColor?: string;
  accentGlowColor?: string;
  floorColor?: string;
}> = ({
  baseColor = "#101828",
  keyLightColor = "rgba(56, 189, 248, 0.36)",
  accentGlowColor = "rgba(250, 204, 21, 0.24)",
  floorColor = "rgba(255,255,255,0.06)",
}) => (
  <AbsoluteFill style={{ background: `linear-gradient(180deg, ${baseColor} 0%, #070b14 100%)`, overflow: "hidden" }}>
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 68% 58% at 50% 24%, ${keyLightColor} 0%, transparent 66%)`,
      }}
    />
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 46% 42% at 84% 72%, ${accentGlowColor} 0%, transparent 60%)`,
      }}
    />
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: "24%",
        background: `linear-gradient(180deg, ${floorColor} 0%, rgba(0,0,0,0.45) 100%)`,
        borderTop: "1px solid rgba(255,255,255,0.1)",
      }}
    />
    <LightLeakOverlay color={accentGlowColor} position="top-right" opacity={0.7} />
    <FilmGrainOverlay opacity={0.06} />
  </AbsoluteFill>
);

// ============================================================================
// 3. SUBJECT & PHOTO LEGO BLOCKS (Zero ghost fade masks, balanced multi-person)
// ============================================================================

/** Balanced 2- or 3-person foreground cutout row for Podcasts, Debates, Interviews & Conferences. */
export const MultiSubjectRow: React.FC<{
  subjects: Array<{
    src: string;
    name?: string;
    role?: string;
    scale?: number;
    rimGlowColor?: string;
    featured?: boolean;
  }>;
  bottomOffset?: number;
  heightPct?: number;
  gap?: number;
  accentColor?: string;
}> = ({ subjects, bottomOffset = -10, heightPct = 78, gap = -28, accentColor = "#facc15" }) => {
  const list = subjects.slice(0, 3);
  return (
    <div
      style={{
        position: "absolute",
        left: 24,
        right: 24,
        bottom: bottomOffset,
        height: `${heightPct}%`,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-around",
        gap,
        zIndex: 5,
      }}
    >
      {list.map((s, idx) => {
        const isFeatured = s.featured || (list.length === 3 && idx === 1);
        const hScale = (s.scale ?? 1) * (isFeatured ? 1.08 : 0.96);
        const glow = s.rimGlowColor || accentColor;
        return (
          <div
            key={idx}
            style={{
              position: "relative",
              flex: 1,
              height: `${Math.min(100, Math.round(92 * hScale))}%`,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "flex-end",
              zIndex: isFeatured ? 7 : 5,
            }}
          >
            <Img
              src={s.src}
              style={{
                height: "100%",
                width: "100%",
                objectFit: "contain",
                objectPosition: "center bottom",
                filter: `drop-shadow(0 18px 28px rgba(0,0,0,0.78)) drop-shadow(0 0 22px ${glow}55)`,
              }}
            />
            {s.name && (
              <div
                style={{
                  position: "absolute",
                  bottom: 24,
                  padding: "6px 16px",
                  borderRadius: 10,
                  background: "rgba(9, 13, 22, 0.9)",
                  border: `2px solid ${glow}`,
                  color: "#ffffff",
                  fontFamily: loadVideoFont("Montserrat"),
                  fontSize: 20,
                  fontWeight: 900,
                  textTransform: "uppercase",
                  boxShadow: "0 8px 20px rgba(0,0,0,0.7)",
                  whiteSpace: "nowrap",
                }}
              >
                {s.name}
                {s.role ? <span style={{ color: glow, marginLeft: 8, fontWeight: 700 }}>· {s.role}</span> : null}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

/** Styled photo card in 4 physical finishes (polaroid, torn_paper, editorial_card, tilted_3d). */
export const FramedPhoto: React.FC<{
  src: string;
  width: number;
  height: number;
  variant?: "polaroid" | "torn_paper" | "editorial_card" | "tilted_3d";
  caption?: string;
  accentColor?: string;
  rotateDeg?: number;
  style?: React.CSSProperties;
}> = ({
  src,
  width,
  height,
  variant = "editorial_card",
  caption,
  accentColor = "#38bdf8",
  rotateDeg = 0,
  style,
}) => {
  if (variant === "torn_paper" || variant === "polaroid") {
    return (
      <TornPaperPhoto
        src={src}
        width={width}
        height={height}
        rotateDeg={rotateDeg || (variant === "polaroid" ? -3 : 2)}
        caption={caption}
        pinColor={accentColor}
        style={style}
      />
    );
  }
  if (variant === "tilted_3d") {
    return (
      <div
        style={{
          width,
          height,
          transform: `perspective(1100px) rotateY(${rotateDeg || -12}deg) rotateX(3deg)`,
          borderRadius: 18,
          overflow: "hidden",
          border: `3px solid ${accentColor}`,
          boxShadow: `0 26px 60px rgba(0,0,0,0.8), 0 0 42px ${accentColor}44`,
          ...style,
        }}
      >
        <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </div>
    );
  }
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 16,
        overflow: "hidden",
        border: `2px solid rgba(255,255,255,0.22)`,
        boxShadow: "0 20px 44px rgba(0,0,0,0.65)",
        transform: rotateDeg ? `rotate(${rotateDeg}deg)` : undefined,
        position: "relative",
        ...style,
      }}
    >
      <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      {caption && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            padding: "10px 16px",
            background: "linear-gradient(0deg, rgba(0,0,0,0.88) 0%, transparent 100%)",
            fontFamily: loadVideoFont("Montserrat"),
            fontSize: 20,
            fontWeight: 800,
            color: "#ffffff",
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. EDITORIAL & PROMO CALLOUT BLOCKS (Magazines, Flyers, Mystery, Podcasts)
// ============================================================================

/** Luxury editorial magazine masthead (Forbes / Time / Vogue style) using AutoFitText. */
export const MagazineMasthead: React.FC<{
  title: string;
  issueLine?: string;
  color?: string;
  accentColor?: string;
  width?: number;
  font?: VideoFontName;
}> = ({
  title,
  issueLine,
  color = "#ffffff",
  accentColor = "#facc15",
  width = 1160,
  font = "DMSerifDisplay",
}) => (
  <div
    style={{
      position: "absolute",
      top: 22,
      left: "50%",
      transform: "translateX(-50%)",
      width,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 6,
      zIndex: 8,
    }}
  >
    {issueLine && (
      <div
        style={{
          width: "100%",
          display: "flex",
          justifyContent: "space-between",
          borderBottom: `2px solid ${accentColor}`,
          paddingBottom: 6,
          fontFamily: loadVideoFont("Montserrat"),
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: accentColor,
        }}
      >
        <span>{issueLine}</span>
        <span>EDICIÓN ESPECIAL</span>
      </div>
    )}
    <AutoFitText
      text={title}
      boxWidth={width}
      boxHeight={170}
      maxLines={1}
      maxSize={164}
      font={font}
      color={color}
      strokeWidth={3}
      align="center"
    />
  </div>
);

/** Crisp commercial starburst / promo badge for Flyers, Offers & Launches. */
export const OfferBurstBadge: React.FC<{
  primary: string; // e.g. "-50%" or "GRATIS"
  secondary?: string; // e.g. "SOLO HOY"
  bg?: string;
  color?: string;
  size?: number;
  style?: React.CSSProperties;
}> = ({ primary, secondary, bg = "#facc15", color = "#090d16", size = 180, style }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: 999,
      background: bg,
      color,
      border: "6px solid #ffffff",
      boxShadow: "0 16px 36px rgba(0,0,0,0.6)",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
      transform: "rotate(-8deg)",
      padding: 12,
      ...style,
    }}
  >
    <div style={{ fontFamily: loadVideoFont("ArchivoBlack"), fontSize: Math.round(size * 0.3), lineHeight: 0.95 }}>
      {primary}
    </div>
    {secondary && (
      <div style={{ fontFamily: loadVideoFont("Montserrat"), fontSize: Math.round(size * 0.11), fontWeight: 900, marginTop: 4, letterSpacing: "0.06em" }}>
        {secondary}
      </div>
    )}
  </div>
);

/** Bold slanted censorship bar for mystery / exposed / investigative thumbnails. */
export const CensoredBar: React.FC<{
  label?: string;
  width?: number;
  height?: number;
  bg?: string;
  color?: string;
  rotateDeg?: number;
  style?: React.CSSProperties;
}> = ({ label = "CENSURADO", width = 340, height = 66, bg = "#090d16", color = "#facc15", rotateDeg = -4, style }) => (
  <div
    style={{
      width,
      height,
      background: bg,
      border: `3px solid ${color}`,
      color,
      fontFamily: loadVideoFont("ArchivoBlack"),
      fontSize: Math.round(height * 0.56),
      letterSpacing: "0.08em",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      transform: `rotate(${rotateDeg}deg)`,
      boxShadow: "0 14px 30px rgba(0,0,0,0.75)",
      ...style,
    }}
  >
    {label}
  </div>
);
