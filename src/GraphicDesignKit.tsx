import React from "react";
import { AbsoluteFill, Img } from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";

export interface DesignPresetSpec {
  id: string;
  label: string;
  width: number;
  height: number;
  aspectRatio: string;
  recommendedFormat: "png" | "jpeg";
  isThumbnail?: boolean;
}

export const DESIGN_PRESETS: Record<string, DesignPresetSpec> = {
  youtube_thumbnail: {
    id: "youtube_thumbnail",
    label: "Miniatura YouTube (1280×720)",
    width: 1280,
    height: 720,
    aspectRatio: "16:9",
    recommendedFormat: "png",
    isThumbnail: true,
  },
  youtube_thumbnail_hd: {
    id: "youtube_thumbnail_hd",
    label: "Miniatura YouTube Full HD (1920×1080)",
    width: 1920,
    height: 1080,
    aspectRatio: "16:9",
    recommendedFormat: "png",
    isThumbnail: true,
  },
  instagram_post: {
    id: "instagram_post",
    label: "Post Cuadrado Instagram / LinkedIn (1080×1080)",
    width: 1080,
    height: 1080,
    aspectRatio: "1:1",
    recommendedFormat: "png",
  },
  instagram_portrait: {
    id: "instagram_portrait",
    label: "Post / Carrusel Vertical 4:5 (1080×1350)",
    width: 1080,
    height: 1350,
    aspectRatio: "4:5",
    recommendedFormat: "png",
  },
  story_cover: {
    id: "story_cover",
    label: "Portada Reel / Story / TikTok (1080×1920)",
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    recommendedFormat: "png",
  },
  infographic_vertical: {
    id: "infographic_vertical",
    label: "Infografía Vertical (1080×2160)",
    width: 1080,
    height: 2160,
    aspectRatio: "1:2",
    recommendedFormat: "png",
  },
  infographic_tall: {
    id: "infographic_tall",
    label: "Infografía Larga Detallada (1080×3200)",
    width: 1080,
    height: 3200,
    aspectRatio: "9:27",
    recommendedFormat: "png",
  },
  twitter_card: {
    id: "twitter_card",
    label: "Banner / Card X & LinkedIn (1600×900)",
    width: 1600,
    height: 900,
    aspectRatio: "16:9",
    recommendedFormat: "png",
  },
  flyer_a4: {
    id: "flyer_a4",
    label: "Flyer / Afiche Vertical A4 (1240×1754)",
    width: 1240,
    height: 1754,
    aspectRatio: "1:1.414",
    recommendedFormat: "png",
  },
};

// ---------------------------------------------------------------------------
// 1. ThumbnailCanvas: High-contrast canvas with photo/gradient bg, vignette,
//    radial spotlight glow, and subtle geometric texture (grid / dots / none)
// ---------------------------------------------------------------------------
export const ThumbnailCanvas: React.FC<{
  background?: string;
  backgroundImage?: string;
  backgroundBlurPx?: number;
  backgroundOverlay?: string;
  glowColor?: string;
  glowPosition?: string;
  secondaryGlowColor?: string;
  secondaryGlowPosition?: string;
  pattern?: "none" | "grid" | "dots" | "diagonal";
  vignetteStrength?: number;
  padding?: number;
  font?: VideoFontName;
  children?: React.ReactNode;
}> = ({
  background = "linear-gradient(135deg, #090d1a 0%, #131b35 55%, #070b14 100%)",
  backgroundImage,
  backgroundBlurPx = 0,
  backgroundOverlay = "linear-gradient(90deg, rgba(6,10,22,0.82) 0%, rgba(6,10,22,0.45) 55%, rgba(6,10,22,0.28) 100%)",
  glowColor = "rgba(255, 196, 0, 0.32)",
  glowPosition = "72% 48%",
  secondaryGlowColor,
  secondaryGlowPosition = "18% 82%",
  pattern = "none",
  vignetteStrength = 0.55,
  padding = 0,
  font = "Montserrat",
  children,
}) => {
  const fontFamily = loadVideoFont(font);
  const patternBg =
    pattern === "grid"
      ? "linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)"
      : pattern === "dots"
        ? "radial-gradient(rgba(255,255,255,0.14) 1.5px, transparent 1.5px)"
        : pattern === "diagonal"
          ? "repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 2px, transparent 2px, transparent 22px)"
          : undefined;
  const patternSize = pattern === "grid" ? "48px 48px" : pattern === "dots" ? "26px 26px" : undefined;

  return (
    <AbsoluteFill style={{ background, fontFamily, overflow: "hidden" }}>
      {backgroundImage && (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: backgroundBlurPx > 0 ? `blur(${backgroundBlurPx}px)` : undefined,
              transform: backgroundBlurPx > 0 ? "scale(1.06)" : undefined,
            }}
          />
          {backgroundOverlay && <AbsoluteFill style={{ background: backgroundOverlay }} />}
        </AbsoluteFill>
      )}
      {patternBg && (
        <AbsoluteFill
          style={{
            backgroundImage: patternBg,
            backgroundSize: patternSize,
            pointerEvents: "none",
          }}
        />
      )}
      {glowColor && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at ${glowPosition}, ${glowColor} 0%, transparent 56%)`,
            pointerEvents: "none",
          }}
        />
      )}
      {secondaryGlowColor && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at ${secondaryGlowPosition}, ${secondaryGlowColor} 0%, transparent 52%)`,
            pointerEvents: "none",
          }}
        />
      )}
      {vignetteStrength > 0 && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse at center, transparent 48%, rgba(0,0,0,${vignetteStrength}) 100%)`,
            pointerEvents: "none",
          }}
        />
      )}
      <AbsoluteFill style={{ padding }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 2. ImpactText: Ultra-legible YouTube/Poster headline with crisp stroke,
//    deep drop-shadow, optional metallic/fire gradient, and tight line-height
// ---------------------------------------------------------------------------
export const ImpactText: React.FC<{
  children: React.ReactNode;
  font?: VideoFontName;
  size?: number;
  color?: string;
  gradient?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  uppercase?: boolean;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: string;
  tiltDeg?: number;
  style?: React.CSSProperties;
}> = ({
  children,
  font = "Anton",
  size = 112,
  color = "#FFFFFF",
  gradient,
  strokeColor = "#06080f",
  strokeWidth = 10,
  shadowColor = "rgba(0,0,0,0.88)",
  uppercase = true,
  align = "left",
  lineHeight = 0.96,
  letterSpacing = "-0.01em",
  tiltDeg = 0,
  style,
}) => {
  const fontFamily = loadVideoFont(font);
  const baseTextStyle: React.CSSProperties = {
    fontFamily,
    fontSize: size,
    fontWeight: 900,
    lineHeight,
    letterSpacing,
    textAlign: align,
    textTransform: uppercase ? "uppercase" : undefined,
    margin: 0,
    transform: tiltDeg ? `rotate(${tiltDeg}deg)` : undefined,
    ...style,
  };

  if (gradient) {
    // Two-layer render: outer stroke/shadow layer behind, gradient fill on top so stroke never eats the fill
    return (
      <div style={{ position: "relative", display: "inline-block" }}>
        <div
          aria-hidden="true"
          style={{
            ...baseTextStyle,
            color: strokeColor,
            WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth * 2}px ${strokeColor}` : undefined,
            textShadow: `0 ${Math.round(size * 0.08)}px ${Math.round(size * 0.22)}px ${shadowColor}`,
          }}
        >
          {children}
        </div>
        <div
          style={{
            ...baseTextStyle,
            position: "absolute",
            inset: 0,
            backgroundImage: gradient,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        ...baseTextStyle,
        color,
        WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px ${strokeColor}` : undefined,
        paintOrder: "stroke fill",
        textShadow: `0 ${Math.round(size * 0.08)}px ${Math.round(size * 0.22)}px ${shadowColor}`,
      }}
    >
      {children}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. CutoutSubject: Renders a transparent PNG cutout (from remove_background)
//    with YouTube sticker outline, rim glow, and clean bottom anchor
// ---------------------------------------------------------------------------
export const CutoutSubject: React.FC<{
  src: string;
  outlineColor?: string;
  outlineSize?: number;
  rimGlowColor?: string;
  rimGlowBlur?: number;
  shadow?: boolean;
  flipX?: boolean;
  style?: React.CSSProperties;
}> = ({
  src,
  outlineColor = "#FFFFFF",
  outlineSize = 5,
  rimGlowColor = "rgba(56, 189, 248, 0.7)",
  rimGlowBlur = 28,
  shadow = true,
  flipX = false,
  style,
}) => {
  const filters: string[] = [];
  if (outlineSize > 0 && outlineColor) {
    const s = outlineSize;
    filters.push(
      `drop-shadow(${s}px 0 0 ${outlineColor})`,
      `drop-shadow(-${s}px 0 0 ${outlineColor})`,
      `drop-shadow(0 ${s}px 0 ${outlineColor})`,
      `drop-shadow(0 -${s}px 0 ${outlineColor})`,
    );
  }
  if (rimGlowColor && rimGlowBlur > 0) {
    filters.push(`drop-shadow(0 0 ${rimGlowBlur}px ${rimGlowColor})`);
  }
  if (shadow) {
    filters.push("drop-shadow(0 22px 32px rgba(0,0,0,0.72))");
  }

  return (
    <Img
      src={src}
      style={{
        objectFit: "contain",
        filter: filters.join(" "),
        transform: flipX ? "scaleX(-1)" : undefined,
        ...style,
      }}
    />
  );
};

// ---------------------------------------------------------------------------
// 4. AccentBadge: High-impact pill tag for thumbnails, promos & infographics
// ---------------------------------------------------------------------------
export const AccentBadge: React.FC<{
  text: string;
  bg?: string;
  color?: string;
  borderColor?: string;
  font?: VideoFontName;
  fontSize?: number;
  tiltDeg?: number;
  icon?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({
  text,
  bg = "#ef4444",
  color = "#ffffff",
  borderColor = "rgba(255,255,255,0.35)",
  font = "Montserrat",
  fontSize = 28,
  tiltDeg = -2,
  icon,
  style,
}) => {
  const fontFamily = loadVideoFont(font);
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 24px",
        borderRadius: 14,
        background: bg,
        color,
        border: `2px solid ${borderColor}`,
        fontFamily,
        fontSize,
        fontWeight: 900,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
        transform: tiltDeg ? `rotate(${tiltDeg}deg)` : undefined,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {icon}
      <span>{text}</span>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. AnnotationArrow & AnnotationCircle: Crisp hand-drawn SVG callouts
// ---------------------------------------------------------------------------
export const AnnotationArrow: React.FC<{
  width?: number;
  height?: number;
  color?: string;
  strokeWidth?: number;
  rotateDeg?: number;
  flipX?: boolean;
  style?: React.CSSProperties;
}> = ({
  width = 210,
  height = 120,
  color = "#facc15",
  strokeWidth = 11,
  rotateDeg = 0,
  flipX = false,
  style,
}) => (
  <svg
    width={width}
    height={height}
    viewBox="0 0 220 120"
    fill="none"
    style={{
      transform: `${rotateDeg ? `rotate(${rotateDeg}deg) ` : ""}${flipX ? "scaleX(-1)" : ""}`.trim() || undefined,
      filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.65))",
      overflow: "visible",
      ...style,
    }}
  >
    <path
      d="M 14 96 Q 92 14 196 48"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
    <path
      d="M 164 22 L 202 50 L 160 68"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const AnnotationCircle: React.FC<{
  width?: number;
  height?: number;
  color?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
}> = ({ width = 180, height = 180, color = "#ef4444", strokeWidth = 9, style }) => (
  <svg
    width={width}
    height={height}
    viewBox="0 0 200 200"
    fill="none"
    style={{
      filter: "drop-shadow(0 4px 14px rgba(0,0,0,0.65))",
      overflow: "visible",
      ...style,
    }}
  >
    <path
      d="M 105 16 C 160 12 188 55 184 108 C 180 158 140 188 88 184 C 36 180 12 138 18 86 C 24 38 66 16 118 22"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
  </svg>
);

// ---------------------------------------------------------------------------
// 6. InfographicCanvas: Structured editorial layout with Header, Body, Footer
// ---------------------------------------------------------------------------
export const InfographicCanvas: React.FC<{
  title: string;
  subtitle?: string;
  kicker?: string;
  brandName?: string;
  brandHandle?: string;
  brandLogoUrl?: string;
  accentColor?: string;
  background?: string;
  surfaceColor?: string;
  textColor?: string;
  titleFont?: VideoFontName;
  bodyFont?: VideoFontName;
  padding?: number;
  children?: React.ReactNode;
}> = ({
  title,
  subtitle,
  kicker,
  brandName,
  brandHandle,
  brandLogoUrl,
  accentColor = "#38bdf8",
  background = "linear-gradient(180deg, #0b1020 0%, #0f172a 100%)",
  textColor = "#f8fafc",
  titleFont = "PlusJakartaSans",
  bodyFont = "Inter",
  padding = 56,
  children,
}) => {
  const headingFamily = loadVideoFont(titleFont);
  const bodyFamily = loadVideoFont(bodyFont);

  return (
    <AbsoluteFill
      style={{
        background,
        color: textColor,
        fontFamily: bodyFamily,
        padding,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 32,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 14,
          borderBottom: `2px solid rgba(255,255,255,0.1)`,
          paddingBottom: 28,
        }}
      >
        {kicker && (
          <div
            style={{
              display: "inline-flex",
              alignSelf: "flex-start",
              padding: "6px 16px",
              borderRadius: 999,
              background: `${accentColor}22`,
              border: `1.5px solid ${accentColor}66`,
              color: accentColor,
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {kicker}
          </div>
        )}
        <h1
          style={{
            margin: 0,
            fontFamily: headingFamily,
            fontSize: 64,
            fontWeight: 900,
            lineHeight: 1.06,
            letterSpacing: "-0.02em",
            color: textColor,
          }}
        >
          {title}
        </h1>
        {subtitle && (
          <p
            style={{
              margin: 0,
              fontSize: 26,
              lineHeight: 1.38,
              color: "rgba(226,232,240,0.82)",
              fontWeight: 500,
            }}
          >
            {subtitle}
          </p>
        )}
      </div>

      {/* Main Content Body */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 24 }}>{children}</div>

      {/* Footer / Brand Bar */}
      {(brandName || brandHandle || brandLogoUrl) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1.5px solid rgba(255,255,255,0.1)",
            paddingTop: 22,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {brandLogoUrl && (
              <Img
                src={brandLogoUrl}
                style={{ width: 44, height: 44, objectFit: "contain", borderRadius: 10 }}
              />
            )}
            {brandName && (
              <span style={{ fontFamily: headingFamily, fontSize: 24, fontWeight: 800 }}>
                {brandName}
              </span>
            )}
          </div>
          {brandHandle && (
            <span style={{ fontSize: 22, fontWeight: 700, color: accentColor }}>{brandHandle}</span>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 7. KpiStatCard, TimelineSteps, CompareSplit, GraphicBarChart, GraphicDonutChart
// ---------------------------------------------------------------------------
export const KpiStatCard: React.FC<{
  label: string;
  value: string;
  delta?: string;
  positive?: boolean;
  accentColor?: string;
  bg?: string;
  style?: React.CSSProperties;
}> = ({
  label,
  value,
  delta,
  positive = true,
  accentColor = "#38bdf8",
  bg = "rgba(15, 23, 42, 0.85)",
  style,
}) => (
  <div
    style={{
      background: bg,
      border: "1.5px solid rgba(255,255,255,0.12)",
      borderTop: `5px solid ${accentColor}`,
      borderRadius: 20,
      padding: "24px 28px",
      display: "flex",
      flexDirection: "column",
      gap: 10,
      flex: 1,
      ...style,
    }}
  >
    <div style={{ fontSize: 20, fontWeight: 600, color: "rgba(203,213,225,0.85)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
      {label}
    </div>
    <div style={{ fontSize: 54, fontWeight: 900, lineHeight: 1, color: "#ffffff", letterSpacing: "-0.02em" }}>
      {value}
    </div>
    {delta && (
      <div
        style={{
          fontSize: 20,
          fontWeight: 800,
          color: positive ? "#34d399" : "#fb7185",
        }}
      >
        {delta}
      </div>
    )}
  </div>
);

export const TimelineSteps: React.FC<{
  steps: Array<{ step?: string; title: string; description: string; highlight?: string }>;
  accentColor?: string;
  cardBg?: string;
}> = ({ steps, accentColor = "#38bdf8", cardBg = "rgba(30, 41, 59, 0.72)" }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
    {steps.map((item, idx) => (
      <div key={idx} style={{ display: "flex", alignItems: "stretch", gap: 20 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 58, flexShrink: 0 }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 999,
              background: accentColor,
              color: "#06101f",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 24,
              fontWeight: 900,
              boxShadow: `0 0 20px ${accentColor}66`,
              flexShrink: 0,
            }}
          >
            {item.step || String(idx + 1).padStart(2, "0")}
          </div>
          {idx < steps.length - 1 && (
            <div style={{ width: 4, flex: 1, minHeight: 16, background: `${accentColor}44`, marginTop: 6, borderRadius: 2 }} />
          )}
        </div>
        <div
          style={{
            flex: 1,
            background: cardBg,
            border: "1.5px solid rgba(255,255,255,0.1)",
            borderRadius: 18,
            padding: "20px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: "#ffffff" }}>{item.title}</div>
            {item.highlight && (
              <span
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: accentColor,
                  background: `${accentColor}1f`,
                  padding: "4px 12px",
                  borderRadius: 999,
                }}
              >
                {item.highlight}
              </span>
            )}
          </div>
          <div style={{ fontSize: 22, lineHeight: 1.4, color: "rgba(226,232,240,0.85)" }}>{item.description}</div>
        </div>
      </div>
    ))}
  </div>
);

export const CompareSplit: React.FC<{
  leftTitle: string;
  leftItems: string[];
  rightTitle: string;
  rightItems: string[];
  leftColor?: string;
  rightColor?: string;
}> = ({
  leftTitle,
  leftItems,
  rightTitle,
  rightItems,
  leftColor = "#f43f5e",
  rightColor = "#10b981",
}) => (
  <div style={{ display: "flex", gap: 24, width: "100%" }}>
    {[
      { title: leftTitle, items: leftItems, color: leftColor, mark: "✕" },
      { title: rightTitle, items: rightItems, color: rightColor, mark: "✓" },
    ].map((col, ci) => (
      <div
        key={ci}
        style={{
          flex: 1,
          background: "rgba(15, 23, 42, 0.85)",
          border: `2px solid ${col.color}55`,
          borderRadius: 22,
          padding: 28,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            fontSize: 28,
            fontWeight: 900,
            color: col.color,
            borderBottom: `1.5px solid ${col.color}44`,
            paddingBottom: 12,
          }}
        >
          {col.title}
        </div>
        {col.items.map((txt, i) => (
          <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 14, fontSize: 22, lineHeight: 1.38, color: "#e2e8f0" }}>
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                background: `${col.color}25`,
                color: col.color,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 900,
                fontSize: 18,
                flexShrink: 0,
                marginTop: 2,
              }}
            >
              {col.mark}
            </span>
            <span>{txt}</span>
          </div>
        ))}
      </div>
    ))}
  </div>
);

export const GraphicBarChart: React.FC<{
  title?: string;
  data: Array<{ label: string; value: number; displayValue?: string; color?: string }>;
  accentColor?: string;
}> = ({ title, data, accentColor = "#38bdf8" }) => {
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  return (
    <div
      style={{
        background: "rgba(15, 23, 42, 0.85)",
        border: "1.5px solid rgba(255,255,255,0.12)",
        borderRadius: 22,
        padding: 28,
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      {title && <div style={{ fontSize: 26, fontWeight: 800, color: "#ffffff" }}>{title}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {data.map((d, idx) => {
          const pct = Math.max(4, Math.round((d.value / maxVal) * 100));
          const barColor = d.color || accentColor;
          return (
            <div key={idx} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 21, fontWeight: 700, color: "#e2e8f0" }}>
                <span>{d.label}</span>
                <span style={{ color: barColor }}>{d.displayValue ?? d.value}</span>
              </div>
              <div style={{ height: 22, background: "rgba(255,255,255,0.08)", borderRadius: 999, overflow: "hidden" }}>
                <div
                  style={{
                    width: `${pct}%`,
                    height: "100%",
                    background: barColor,
                    borderRadius: 999,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const GraphicDonutChart: React.FC<{
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
  segments: Array<{ label: string; value: number; color: string }>;
}> = ({ size = 240, thickness = 34, centerLabel, centerValue, segments }) => {
  const total = Math.max(1, segments.reduce((acc, s) => acc + Math.max(0, s.value), 0));
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offsetAcc = 0;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
      <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={thickness}
          />
          {segments.map((seg, idx) => {
            const frac = Math.max(0, seg.value) / total;
            const dash = frac * c;
            const el = (
              <circle
                key={idx}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth={thickness}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offsetAcc}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
            offsetAcc += dash;
            return el;
          })}
        </svg>
        {(centerValue || centerLabel) && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
            }}
          >
            {centerValue && <div style={{ fontSize: 40, fontWeight: 900, color: "#fff", lineHeight: 1 }}>{centerValue}</div>}
            {centerLabel && <div style={{ fontSize: 16, fontWeight: 600, color: "rgba(226,232,240,0.8)", marginTop: 4 }}>{centerLabel}</div>}
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
        {segments.map((seg, idx) => (
          <div key={idx} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, fontSize: 21 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: seg.color, flexShrink: 0 }} />
              <span style={{ color: "#e2e8f0", fontWeight: 600 }}>{seg.label}</span>
            </div>
            <span style={{ color: "#ffffff", fontWeight: 800 }}>
              {Math.round((Math.max(0, seg.value) / total) * 100)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 8. CarouselSlide: Consistent multi-slide template for Instagram/LinkedIn
// ---------------------------------------------------------------------------
export const CarouselSlide: React.FC<{
  slideIndex: number; // 0-based
  totalSlides: number;
  brandName?: string;
  brandHandle?: string;
  brandLogoUrl?: string;
  accentColor?: string;
  background?: string;
  titleFont?: VideoFontName;
  bodyFont?: VideoFontName;
  ctaText?: string;
  children?: React.ReactNode;
}> = ({
  slideIndex,
  totalSlides,
  brandName,
  brandHandle,
  brandLogoUrl,
  accentColor = "#38bdf8",
  background = "linear-gradient(155deg, #0b1120 0%, #111c36 58%, #090e1c 100%)",
  titleFont = "PlusJakartaSans",
  bodyFont = "Inter",
  ctaText,
  children,
}) => {
  const headingFamily = loadVideoFont(titleFont);
  const bodyFamily = loadVideoFont(bodyFont);
  const isLast = slideIndex >= totalSlides - 1;
  const counterLabel = `${String(slideIndex + 1).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}`;

  return (
    <AbsoluteFill
      style={{
        background,
        color: "#f8fafc",
        fontFamily: bodyFamily,
        padding: 64,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {/* Top Progress & Header */}
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", gap: 8 }}>
          {Array.from({ length: totalSlides }).map((_, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: 6,
                borderRadius: 999,
                background: i <= slideIndex ? accentColor : "rgba(255,255,255,0.16)",
              }}
            />
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {brandLogoUrl && (
              <Img src={brandLogoUrl} style={{ width: 40, height: 40, objectFit: "contain", borderRadius: 8 }} />
            )}
            {brandName && (
              <span style={{ fontFamily: headingFamily, fontSize: 24, fontWeight: 800, color: "#ffffff" }}>
                {brandName}
              </span>
            )}
          </div>
          <span
            style={{
              fontSize: 20,
              fontWeight: 800,
              color: accentColor,
              background: `${accentColor}1c`,
              border: `1.5px solid ${accentColor}55`,
              padding: "4px 14px",
              borderRadius: 999,
            }}
          >
            {counterLabel}
          </span>
        </div>
      </div>

      {/* Main Slide Body */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 24, padding: "24px 0" }}>
        {children}
      </div>

      {/* Bottom Footer */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1.5px solid rgba(255,255,255,0.1)",
          paddingTop: 20,
        }}
      >
        <span style={{ fontSize: 22, fontWeight: 700, color: "rgba(226,232,240,0.78)" }}>
          {brandHandle || ""}
        </span>
        <span
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: isLast ? "#06101f" : accentColor,
            background: isLast ? accentColor : "transparent",
            padding: isLast ? "8px 20px" : 0,
            borderRadius: 999,
          }}
        >
          {ctaText || (isLast ? "Guarda y comparte ★" : "Desliza →")}
        </span>
      </div>
    </AbsoluteFill>
  );
};

export * from "./ThumbnailArchetypes";
export * from "./DesignBlocks";

