import React from "react";
import { AbsoluteFill, Img } from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";
import {
  ImpactText,
  CutoutSubject,
  AccentBadge,
  AnnotationCircle,
} from "./GraphicDesignKit";

// ============================================================================
// OVERLAYS DE ESTUDIO & ACABADOS FOTOGRÁFICOS (100% SVG/CSS, 0% IA generativa)
// ============================================================================

/** Subtle real-looking film grain overlay using SVG fractalNoise to unify composite layers. */
export const FilmGrainOverlay: React.FC<{ opacity?: number }> = ({ opacity = 0.085 }) => (
  <AbsoluteFill data-layout-ignore="true" style={{ pointerEvents: "none", opacity, mixBlendMode: "overlay" }}>
    <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <filter id="nexusFilmGrain">
        <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#nexusFilmGrain)" />
    </svg>
  </AbsoluteFill>
);

/** Subtle optical light leak / lens flare edge glow for cinematic documentaries & thumbnails. */
export const LightLeakOverlay: React.FC<{
  color?: string;
  secondaryColor?: string;
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center-right";
  opacity?: number;
}> = ({
  color = "rgba(251, 146, 60, 0.32)",
  secondaryColor = "rgba(250, 204, 21, 0.16)",
  position = "top-right",
  opacity = 0.9,
}) => {
  const posMap: Record<string, string> = {
    "top-left": "8% 10%",
    "top-right": "92% 12%",
    "bottom-left": "12% 88%",
    "bottom-right": "88% 85%",
    "center-right": "82% 48%",
  };
  const origin = posMap[position] || "92% 12%";
  return (
    <AbsoluteFill
      data-layout-ignore="true"
      style={{
        pointerEvents: "none",
        opacity,
        mixBlendMode: "screen",
        background: `radial-gradient(ellipse at ${origin}, ${color} 0%, ${secondaryColor} 28%, transparent 62%)`,
      }}
    />
  );
};

/** Procedural paper / blueprint / dark-board texture for Johnny Harris & Vox style collages. */
export const PaperTextureOverlay: React.FC<{
  variant?: "kraft" | "dark_board" | "vintage_paper" | "blueprint";
}> = ({ variant = "dark_board" }) => {
  const styles: Record<string, React.CSSProperties> = {
    kraft: {
      background: "linear-gradient(135deg, #d6c5a9 0%, #c4af8c 55%, #b39b76 100%)",
    },
    vintage_paper: {
      background: "linear-gradient(160deg, #f3ead8 0%, #e6d7b9 60%, #d8c49e 100%)",
    },
    dark_board: {
      background: "linear-gradient(145deg, #0d121d 0%, #151e30 55%, #090d16 100%)",
    },
    blueprint: {
      background: "linear-gradient(145deg, #0a1f3c 0%, #103260 60%, #07172e 100%)",
    },
  };
  const gridColor =
    variant === "kraft" || variant === "vintage_paper"
      ? "rgba(40,30,15,0.08)"
      : variant === "blueprint"
        ? "rgba(125,211,252,0.14)"
        : "rgba(255,255,255,0.055)";

  return (
    <AbsoluteFill style={{ ...styles[variant], overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${gridColor} 1px, transparent 1px), linear-gradient(90deg, ${gridColor} 1px, transparent 1px)`,
          backgroundSize: "44px 44px",
        }}
      />
      <FilmGrainOverlay opacity={variant === "kraft" || variant === "vintage_paper" ? 0.14 : 0.08} />
    </AbsoluteFill>
  );
};

/** Hand-highlighted marker emphasis behind a word or phrase (editorial / documentary style). */
export const HighlighterText: React.FC<{
  children: React.ReactNode;
  highlightColor?: string;
  textColor?: string;
  font?: VideoFontName;
  size?: number;
  tiltDeg?: number;
  style?: React.CSSProperties;
}> = ({
  children,
  highlightColor = "#facc15",
  textColor = "#090d16",
  font = "Anton",
  size = 86,
  tiltDeg = -1.5,
  style,
}) => {
  const fontFamily = loadVideoFont(font);
  return (
    <span
      style={{
        display: "inline-block",
        position: "relative",
        padding: "4px 20px 8px 20px",
        background: highlightColor,
        color: textColor,
        fontFamily,
        fontSize: size,
        fontWeight: 900,
        lineHeight: 1,
        textTransform: "uppercase",
        transform: `rotate(${tiltDeg}deg)`,
        boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
        borderRadius: 6,
        ...style,
      }}
    >
      {children}
    </span>
  );
};

/** Torn-paper photo cutout frame (classic MagnatesMedia / Johnny Harris / Vox aesthetic). */
export const TornPaperPhoto: React.FC<{
  src: string;
  width: number;
  height: number;
  rotateDeg?: number;
  borderColor?: string;
  caption?: string;
  pinColor?: string;
  style?: React.CSSProperties;
}> = ({
  src,
  width,
  height,
  rotateDeg = -2.5,
  borderColor = "#f8f4e8",
  caption,
  pinColor = "#ef4444",
  style,
}) => (
  <div
    style={{
      position: "relative",
      width,
      padding: 12,
      paddingBottom: caption ? 42 : 12,
      background: borderColor,
      borderRadius: 4,
      transform: `rotate(${rotateDeg}deg)`,
      boxShadow: "0 22px 44px rgba(0,0,0,0.68), 0 4px 10px rgba(0,0,0,0.4)",
      ...style,
    }}
  >
    {/* Red push-pin */}
    <div
      style={{
        position: "absolute",
        top: -12,
        left: "50%",
        transform: "translateX(-50%)",
        width: 24,
        height: 24,
        borderRadius: 999,
        background: `radial-gradient(circle at 35% 30%, #ffffff 0%, ${pinColor} 38%, #7f1d1d 100%)`,
        boxShadow: "0 6px 12px rgba(0,0,0,0.55)",
        zIndex: 5,
      }}
    />
    <Img
      src={src}
      style={{
        width: "100%",
        height: height - (caption ? 54 : 24),
        objectFit: "cover",
        display: "block",
        filter: "contrast(1.08) saturate(1.05)",
      }}
    />
    {caption && (
      <div
        style={{
          position: "absolute",
          bottom: 8,
          left: 12,
          right: 12,
          textAlign: "center",
          fontFamily: loadVideoFont("JetBrainsMono"),
          fontSize: 18,
          fontWeight: 800,
          color: "#1e293b",
          textTransform: "uppercase",
          letterSpacing: "0.06em",
        }}
      >
        {caption}
      </div>
    )}
  </div>
);

// ============================================================================
// 6 ARQUETIPOS CERRADOS DE MINIATURAS YOUTUBE DE ALTO CTR (100% FOTO REAL)
// ============================================================================

/**
 * ARQUETIPO 1: DocumentaryPoster (estilo MagnatesMedia / Netflix / Historia de marcas)
 * Foto real cinematográfica + color grading + texto gigante (opcional detrás del sujeto) + rim-light + grano fílmico.
 */
export const DocumentaryPoster: React.FC<{
  backgroundImage: string;
  subjectImage?: string; // Cutout PNG from enhance_subject / remove_background
  logoImage?: string;
  headlineTop?: string;
  headlineMain: string; // MAX 2-4 words!
  accentColor?: string;
  headlineColor?: string;
  textBehindSubject?: boolean;
  subjectSide?: "right" | "center" | "left";
  subjectScale?: number;
  backgroundBrightness?: number;
  backgroundBlur?: number;
  tagText?: string;
  font?: VideoFontName;
}> = ({
  backgroundImage,
  subjectImage,
  logoImage,
  headlineTop,
  headlineMain,
  accentColor = "#facc15",
  headlineColor = "#ffffff",
  textBehindSubject = false,
  subjectSide = "right",
  subjectScale = 1,
  backgroundBrightness = 1,
  backgroundBlur = 0,
  tagText,
  font = "Anton",
}) => {
  const isLeftText = subjectSide !== "left";
  const textAlign = subjectSide === "center" ? "center" : isLeftText ? "left" : "right";
  const safeScale = Math.max(0.7, Math.min(1.65, subjectScale));
  const displayFont = loadVideoFont(font);
  const cleanFont = loadVideoFont("Montserrat");
  const pillTextColor = creatorContrastTextForBg(accentColor);

  const cleanMain = (headlineMain || "").trim();
  const mainFontSize =
    subjectSide === "center"
      ? cleanMain.length <= 12
        ? 162
        : 128
      : cleanMain.length <= 10
        ? 142
        : cleanMain.length <= 18
          ? 114
          : 92;

  return (
    <AbsoluteFill style={{ background: "#05070e", overflow: "hidden" }}>
      {/* 1. Background real photo with rich editorial depth */}
      <AbsoluteFill>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: `${backgroundBlur > 0 ? `blur(${backgroundBlur}px) ` : "blur(1.5px) "}contrast(1.16) saturate(1.06) brightness(${(0.72 * backgroundBrightness).toFixed(2)})`,
            transform: "scale(1.04)",
          }}
        />
        {/* Asymmetric cinematic scrim: crisp contrast on text half, atmospheric open depth on subject half */}
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background:
              subjectSide === "center"
                ? "linear-gradient(180deg, rgba(4,7,14,0.82) 0%, rgba(4,7,14,0.28) 46%, rgba(4,7,14,0.92) 100%)"
                : isLeftText
                  ? "linear-gradient(96deg, rgba(4,7,14,0.95) 0%, rgba(4,7,14,0.82) 40%, rgba(4,7,14,0.26) 68%, rgba(4,7,14,0.52) 100%)"
                  : "linear-gradient(264deg, rgba(4,7,14,0.95) 0%, rgba(4,7,14,0.82) 40%, rgba(4,7,14,0.26) 68%, rgba(4,7,14,0.52) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* 2. Atmospheric studio rim-light behind subject */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background: `radial-gradient(ellipse 40% 60% at ${subjectSide === "center" ? "50% 56%" : subjectSide === "left" ? "26% 50%" : "74% 50%"}, ${accentColor}48 0%, ${accentColor}12 44%, transparent 72%)`,
          pointerEvents: "none",
        }}
      />

      {/* 3. Subject Cutout in Foreground — photographic studio integration (no harsh sticker halo) */}
      {subjectImage && (
        <div
          style={{
            position: "absolute",
            bottom: -6,
            left: subjectSide === "left" ? 12 : subjectSide === "center" ? "50%" : undefined,
            right: subjectSide === "right" ? 12 : undefined,
            transform: `${subjectSide === "center" ? "translateX(-50%) " : ""}scale(${safeScale})`,
            transformOrigin: "bottom center",
            height: subjectSide === "center" ? "86%" : "96%",
            width: subjectSide === "center" ? "64%" : "55%",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            zIndex: 4,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              maxHeight: "100%",
              maxWidth: "100%",
              objectFit: "contain",
              objectPosition: "center bottom",
              display: "block",
              filter: `contrast(1.08) saturate(1.02) brightness(0.95) drop-shadow(${isLeftText ? "-16px" : "16px"} 22px 36px rgba(0,0,0,0.85)) drop-shadow(0 0 24px ${accentColor}3a)`,
            }}
          />
        </div>
      )}

      {/* 4. Bottom cinematic floor vignette so torso grounds naturally */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background:
            "linear-gradient(180deg, rgba(4,7,14,0.42) 0%, transparent 24%, transparent 70%, rgba(4,7,14,0.88) 100%)",
          zIndex: 5,
          pointerEvents: "none",
        }}
      />

      {/* 5. Sculptural Documentary Typography Block (Netflix / MagnatesMedia / Dieck Docs grade) */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: subjectSide === "center" ? 0 : isLeftText ? 0 : undefined,
          right: subjectSide === "center" ? 0 : !isLeftText ? 0 : undefined,
          width: subjectSide === "center" ? "100%" : "56%",
          padding: "56px 60px",
          display: "flex",
          flexDirection: "column",
          justifyContent: subjectSide === "center" ? "flex-start" : "center",
          alignItems: subjectSide === "center" ? "center" : isLeftText ? "flex-start" : "flex-end",
          gap: 14,
          zIndex: textBehindSubject && subjectSide === "center" ? 2 : 7,
        }}
      >
        {logoImage && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "10px 16px",
              borderRadius: 16,
              background: "rgba(10,16,28,0.72)",
              border: `1.5px solid rgba(255,255,255,0.18)`,
              boxShadow: `0 12px 28px rgba(0,0,0,0.55), 0 0 22px ${accentColor}28`,
              marginBottom: 4,
            }}
          >
            <Img src={logoImage} style={{ height: 52, maxWidth: 180, objectFit: "contain", display: "block" }} />
          </div>
        )}

        {headlineTop && (
          <div
            style={{
              fontFamily: cleanFont,
              fontSize: 34,
              fontWeight: 900,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: accentColor,
              textAlign,
              textShadow: "0 4px 16px rgba(0,0,0,0.9)",
              lineHeight: 1.05,
            }}
          >
            {headlineTop}
          </div>
        )}

        <div
          style={{
            filter: "drop-shadow(0 6px 0 rgba(0,0,0,0.82)) drop-shadow(0 18px 36px rgba(0,0,0,0.88))",
            maxWidth: "100%",
          }}
        >
          <div
            style={{
              fontFamily: displayFont,
              fontSize: mainFontSize,
              fontWeight: 900,
              lineHeight: 0.89,
              letterSpacing: "-0.015em",
              textTransform: "uppercase",
              textAlign,
              background:
                headlineColor === "#ffffff"
                  ? "linear-gradient(180deg, #ffffff 0%, #ffffff 58%, #d6e1ef 100%)"
                  : undefined,
              color: headlineColor === "#ffffff" ? undefined : headlineColor,
              WebkitBackgroundClip: headlineColor === "#ffffff" ? "text" : undefined,
              WebkitTextFillColor: headlineColor === "#ffffff" ? "transparent" : undefined,
              wordBreak: "break-word",
            }}
          >
            {cleanMain}
          </div>
        </div>

        {/* Sleek accent divider + integrated documentary tag pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            marginTop: 6,
            flexDirection: isLeftText || subjectSide === "center" ? "row" : "row-reverse",
          }}
        >
          {tagText ? (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 24px",
                borderRadius: 10,
                background: accentColor,
                color: pillTextColor,
                fontFamily: cleanFont,
                fontSize: 28,
                fontWeight: 900,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                boxShadow: `0 14px 32px rgba(0,0,0,0.68), 0 0 26px ${accentColor}44`,
              }}
            >
              {tagText}
            </div>
          ) : (
            <div
              style={{
                width: 148,
                height: 8,
                borderRadius: 999,
                background: accentColor,
                boxShadow: `0 0 22px ${accentColor}88`,
              }}
            />
          )}
        </div>
      </div>

      <LightLeakOverlay color={`${accentColor}38`} position={isLeftText ? "top-right" : "top-left"} opacity={0.72} />
      <FilmGrainOverlay opacity={0.075} />
    </AbsoluteFill>
  );
};

/**
 * ARQUETIPO 2: CreatorReaction (estilo YouTube Creator de estudio / Ali Abdaal / Colin & Samir / MagnatesMedia)
 * Fondo editorial con profundidad de campo + scrim asimétrico + protagonista integrado con rim-light de marca (sin sticker)
 * + titular de alto impacto con jerarquía + tarjeta de evidencia/prop conectada con flecha orgánica de estudio.
 */
function creatorContrastTextForBg(hex: string): string {
  const clean = (hex || "").replace("#", "").trim();
  if (clean.length !== 6) return "#090d16";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return "#090d16";
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.54 ? "#070b14" : "#ffffff";
}

function isLikelyLogoPropUrl(url: string): boolean {
  const low = (url || "").toLowerCase();
  if (!low) return false;
  if (low.endsWith(".svg") || low.includes("/vectors/") || low.includes("/logos/")) return true;
  if (/(^|[_\-/])(logo|icon|badge|emblem|brand)([_\-/.]|$)/.test(low)) return true;
  return false;
}

export const CreatorReaction: React.FC<{
  subjectImage: string;
  backgroundImage?: string;
  propImage?: string;
  headline: string;
  accentWord?: string;
  subBadge?: string;
  subtitle?: string;
  accentColor?: string;
  rimColor?: string;
  showArrow?: boolean;
  subjectSide?: "right" | "left";
  subjectScale?: number;
  backgroundBrightness?: number;
  font?: VideoFontName;
}> = ({
  subjectImage,
  backgroundImage,
  propImage,
  headline,
  accentWord,
  subBadge,
  subtitle,
  accentColor = "#facc15",
  rimColor,
  showArrow = true,
  subjectSide = "right",
  subjectScale = 1,
  backgroundBrightness = 1,
  font = "Anton",
}) => {
  const isRight = subjectSide === "right";
  const safeScale = Math.max(0.75, Math.min(1.65, subjectScale));
  const effectiveRim = (rimColor && rimColor.trim()) ? rimColor.trim() : accentColor;
  const pillTextColor = creatorContrastTextForBg(accentColor);
  const displayFont = loadVideoFont(font);
  const cleanFont = loadVideoFont("Montserrat");

  const cleanHeadline = (headline || "").trim();
  const headlineWords = cleanHeadline.split(/\s+/).filter(Boolean);
  const maxWordLen = headlineWords.reduce((m, w) => Math.max(m, w.length), 0);
  const computedHeadlineSize =
    cleanHeadline.length <= 9 && maxWordLen <= 9
      ? 150
      : cleanHeadline.length <= 16 && maxWordLen <= 11
        ? 122
        : cleanHeadline.length <= 26
          ? 98
          : 82;

  const isPropLogo = isLikelyLogoPropUrl(propImage || "");
  const shouldRenderArrow = Boolean(showArrow && propImage);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${isRight ? "74% 46%" : "26% 46%"}, #111b2e 0%, #070b14 62%, #03050a 100%)`,
        overflow: "hidden",
      }}
    >
      {/* 1. Real editorial background with natural depth-of-field bokeh */}
      {backgroundImage && (
        <AbsoluteFill>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: `blur(2.6px) brightness(${(0.62 * backgroundBrightness).toFixed(2)}) contrast(1.14) saturate(1.08)`,
              transform: "scale(1.05)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* 2. Directional editorial scrim: crisp contrast behind text column, open studio depth behind subject */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background: isRight
            ? "linear-gradient(100deg, rgba(5,9,16,0.93) 0%, rgba(5,9,16,0.80) 39%, rgba(5,9,16,0.24) 66%, rgba(5,9,16,0.48) 100%)"
            : "linear-gradient(260deg, rgba(5,9,16,0.93) 0%, rgba(5,9,16,0.80) 39%, rgba(5,9,16,0.24) 66%, rgba(5,9,16,0.48) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* 3. Subtle brand-matched studio backlight behind subject (no harsh cyan sticker halo) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background: `radial-gradient(ellipse 40% 60% at ${isRight ? "73% 46%" : "27% 46%"}, ${effectiveRim}50 0%, ${effectiveRim}1a 42%, transparent 72%)`,
          pointerEvents: "none",
        }}
      />

      {/* 4. Top-corner soft cinematic key-light flare */}
      <LightLeakOverlay
        color={`${effectiveRim}38`}
        secondaryColor="rgba(255,255,255,0.08)"
        position={isRight ? "top-right" : "top-left"}
        opacity={0.78}
      />

      {/* 5. Creator Cutout Subject — natural photographic integration (zero white sticker stroke) */}
      <div
        style={{
          position: "absolute",
          bottom: -4,
          right: isRight ? 8 : undefined,
          left: !isRight ? 8 : undefined,
          height: "97%",
          width: "55%",
          transform: `scale(${safeScale})`,
          transformOrigin: "bottom center",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          zIndex: 4,
          pointerEvents: "none",
        }}
      >
        <Img
          src={subjectImage}
          style={{
            maxHeight: "100%",
            maxWidth: "100%",
            objectFit: "contain",
            objectPosition: "center bottom",
            display: "block",
            filter: `contrast(1.06) saturate(1.04) brightness(0.95) drop-shadow(${isRight ? "-16px" : "16px"} 22px 34px rgba(0,0,0,0.84)) drop-shadow(0 0 24px ${effectiveRim}42)`,
          }}
        />
      </div>

      {/* 6. Soft bottom vignette to ground torso/shoulders naturally into the frame */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background:
            "linear-gradient(180deg, rgba(4,7,13,0.36) 0%, transparent 22%, transparent 72%, rgba(4,7,13,0.84) 100%)",
          zIndex: 5,
          pointerEvents: "none",
        }}
      />

      {/* 7. Left/Right Editorial Typography + Integrated Prop Card Column */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: isRight ? 0 : undefined,
          right: !isRight ? 0 : undefined,
          width: "54%",
          padding: "52px 54px 48px 56px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: isRight ? "flex-start" : "flex-end",
          gap: 18,
          zIndex: 7,
        }}
      >
        {subBadge && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 18px",
              borderRadius: 999,
              background: "rgba(9,14,24,0.82)",
              border: `2px solid ${accentColor}cc`,
              boxShadow: `0 10px 26px rgba(0,0,0,0.5), 0 0 18px ${accentColor}30`,
            }}
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: 999,
                background: accentColor,
                boxShadow: `0 0 10px ${accentColor}`,
              }}
            />
            <span
              style={{
                fontFamily: cleanFont,
                fontSize: 21,
                fontWeight: 800,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "#f8fafc",
                lineHeight: 1,
              }}
            >
              {subBadge}
            </span>
          </div>
        )}

        {/* Massive clean studio display headline (sculptural metallic white + deep drop shadow) */}
        <div
          style={{
            filter: "drop-shadow(0 6px 0 rgba(0,0,0,0.82)) drop-shadow(0 18px 34px rgba(0,0,0,0.85))",
            maxWidth: "100%",
          }}
        >
          <div
            style={{
              fontFamily: displayFont,
              fontSize: computedHeadlineSize,
              fontWeight: 900,
              lineHeight: 0.89,
              letterSpacing: "-0.015em",
              textTransform: "uppercase",
              textAlign: isRight ? "left" : "right",
              background: "linear-gradient(180deg, #ffffff 0%, #ffffff 58%, #d7e2f0 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              wordBreak: "break-word",
            }}
          >
            {cleanHeadline}
          </div>
        </div>

        {/* Accent power highlight OR sleek brand power bar */}
        {accentWord ? (
          <div
            style={{
              display: "inline-block",
              padding: "8px 24px 10px 24px",
              background: accentColor,
              color: pillTextColor,
              fontFamily: displayFont,
              fontSize: Math.min(88, Math.round(computedHeadlineSize * 0.72)),
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: "0.01em",
              textTransform: "uppercase",
              transform: `rotate(${isRight ? -1.8 : 1.8}deg)`,
              borderRadius: 10,
              boxShadow: `0 14px 32px rgba(0,0,0,0.62), 0 0 28px ${accentColor}45`,
            }}
          >
            {accentWord}
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexDirection: isRight ? "row" : "row-reverse" }}>
            <div
              style={{
                width: 164,
                height: 10,
                borderRadius: 999,
                background: `linear-gradient(90deg, ${accentColor} 0%, ${accentColor}99 100%)`,
                boxShadow: `0 0 24px ${accentColor}88`,
              }}
            />
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: 999,
                background: "#ffffff",
                boxShadow: `0 0 14px ${accentColor}`,
              }}
            />
          </div>
        )}

        {subtitle && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexDirection: isRight ? "row" : "row-reverse",
              maxWidth: "94%",
            }}
          >
            <div
              style={{
                width: 5,
                height: 30,
                borderRadius: 99,
                background: accentColor,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: cleanFont,
                fontSize: 27,
                fontWeight: 700,
                color: "#e2e8f0",
                lineHeight: 1.2,
                textAlign: isRight ? "left" : "right",
                textShadow: "0 4px 14px rgba(0,0,0,0.85)",
              }}
            >
              {subtitle}
            </span>
          </div>
        )}

        {/* Integrated Evidence / Prop Card cleanly placed in text column (never colliding with head) */}
        {propImage && (
          <div
            style={{
              position: "relative",
              marginTop: 12,
              transform: `rotate(${isRight ? -2.2 : 2.2}deg)`,
              borderRadius: 20,
              padding: isPropLogo ? 20 : 0,
              width: isPropLogo ? 210 : 316,
              height: isPropLogo ? 156 : 198,
              background: isPropLogo
                ? "linear-gradient(145deg, rgba(15,23,42,0.88) 0%, rgba(7,11,20,0.96) 100%)"
                : "#0b1120",
              border: "3px solid rgba(255,255,255,0.88)",
              boxShadow: `0 24px 52px rgba(0,0,0,0.82), 0 0 0 3px ${accentColor}55, 0 0 36px ${accentColor}38`,
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Img
              src={propImage}
              style={{
                width: "100%",
                height: "100%",
                objectFit: isPropLogo ? "contain" : "cover",
                objectPosition: "center center",
                display: "block",
                filter: isPropLogo ? "drop-shadow(0 6px 14px rgba(0,0,0,0.55))" : "contrast(1.08) saturate(1.08)",
              }}
            />
            {/* Subtle top glass specular highlight */}
            <div
              data-layout-ignore="true"
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(135deg, rgba(255,255,255,0.20) 0%, transparent 38%, rgba(0,0,0,0.16) 100%)",
                pointerEvents: "none",
              }}
            />
          </div>
        )}
      </div>

      {/* 8. Hand-crafted Tapered YouTube Studio Arrow connecting Prop Card -> Subject */}
      {shouldRenderArrow && (
        <svg
          data-layout-ignore="true"
          width="240"
          height="135"
          viewBox="0 0 240 135"
          fill="none"
          style={{
            position: "absolute",
            bottom: 146,
            left: isRight ? 386 : undefined,
            right: !isRight ? 386 : undefined,
            transform: isRight ? "none" : "scaleX(-1)",
            zIndex: 8,
            filter: `drop-shadow(0 10px 18px rgba(0,0,0,0.82)) drop-shadow(0 0 14px ${accentColor}60)`,
            pointerEvents: "none",
          }}
        >
          {/* Unified seamless tapered curved arrow */}
          <path
            d="M 10 105 C 68 110, 134 90, 184 44 L 194 64 L 218 18 L 166 25 L 176 36 C 126 74, 68 94, 12 96 Z"
            fill={accentColor}
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      )}

      <FilmGrainOverlay opacity={0.055} />
    </AbsoluteFill>
  );
};

/**
 * ARQUETIPO 3: EditorialCollage (estilo Johnny Harris / Vox / Investigación)
 * Textura de papel/mapa/pizarra + 2 fotos reales con pines + resaltador + círculo/flecha SVG.
 */
export const EditorialCollage: React.FC<{
  photoA: string;
  photoB?: string;
  captionA?: string;
  captionB?: string;
  headline: string;
  highlightWord?: string;
  paperVariant?: "dark_board" | "vintage_paper" | "kraft" | "blueprint";
  accentColor?: string;
  circleOnPhotoA?: boolean;
  font?: VideoFontName;
}> = ({
  photoA,
  photoB,
  captionA,
  captionB,
  headline,
  highlightWord,
  paperVariant = "dark_board",
  accentColor = "#ef4444",
  circleOnPhotoA = true,
  font = "Anton",
}) => {
  const isLight = paperVariant === "kraft" || paperVariant === "vintage_paper";
  const displayFont = loadVideoFont(font);
  const pillText = creatorContrastTextForBg(accentColor);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <PaperTextureOverlay variant={paperVariant} />

      {/* Warm investigative desk spotlight vignette */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background: isLight
            ? "radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(60,40,15,0.28) 100%)"
            : "radial-gradient(ellipse at 58% 44%, rgba(255,255,255,0.05) 0%, transparent 52%, rgba(2,4,10,0.72) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Realistic investigative yarn/string connecting pin A -> pin B */}
      {photoB && (
        <svg
          data-layout-ignore="true"
          width="1280"
          height="720"
          viewBox="0 0 1280 720"
          style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 6 }}
        >
          <path
            d="M 736 44 Q 905 90 1058 370"
            fill="none"
            stroke={accentColor}
            strokeWidth="4.5"
            strokeDasharray="12 10"
            strokeLinecap="round"
            style={{ filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.65))" }}
          />
        </svg>
      )}

      {/* Photo A (primary evidence — cleanly separated so captionA is NEVER clipped by Photo B!) */}
      <div style={{ position: "absolute", top: 44, left: photoB ? 565 : 680, zIndex: 4 }}>
        <TornPaperPhoto
          src={photoA}
          width={photoB ? 344 : 470}
          height={photoB ? 356 : 460}
          rotateDeg={-3}
          caption={captionA}
          pinColor={accentColor}
        />
        {circleOnPhotoA && (
          <AnnotationCircle
            color={accentColor}
            width={154}
            height={154}
            strokeWidth={8}
            style={{ position: "absolute", top: 64, left: 90, zIndex: 8, filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.65))" }}
          />
        )}
      </div>

      {/* Photo B (secondary evidence — positioned bottom-right with zero overlap on captionA) */}
      {photoB && (
        <div style={{ position: "absolute", bottom: 32, right: 36, zIndex: 5 }}>
          <TornPaperPhoto
            src={photoB}
            width={326}
            height={316}
            rotateDeg={3.5}
            caption={captionB}
            pinColor="#facc15"
          />
        </div>
      )}

      {/* Editorial Headline on Left (clean studio typography — zero thick Paint stroke) */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: "44%",
          padding: "56px 40px 56px 56px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "flex-start",
          gap: 18,
          zIndex: 7,
        }}
      >
        <div
          style={{
            fontFamily: displayFont,
            fontSize: headline.length <= 16 ? 114 : 96,
            fontWeight: 900,
            lineHeight: 0.91,
            letterSpacing: "-0.015em",
            textTransform: "uppercase",
            color: isLight ? "#0f172a" : "#ffffff",
            textShadow: isLight
              ? "0 3px 0 rgba(255,255,255,0.6)"
              : "0 6px 0 rgba(0,0,0,0.78), 0 16px 32px rgba(0,0,0,0.82)",
            maxWidth: "100%",
          }}
        >
          {headline}
        </div>
        {highlightWord && (
          <div
            style={{
              display: "inline-block",
              padding: "8px 24px 10px 24px",
              background: accentColor,
              color: pillText,
              fontFamily: displayFont,
              fontSize: 82,
              fontWeight: 900,
              lineHeight: 1,
              textTransform: "uppercase",
              transform: "rotate(-1.8deg)",
              borderRadius: 8,
              boxShadow: `0 14px 30px rgba(0,0,0,0.58), 0 0 24px ${accentColor}38`,
            }}
          >
            {highlightWord}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/**
 * ARQUETIPO 4: SplitCompare (Antes vs. Después / Error vs. Acierto / A vs. B)
 * División vertical o diagonal de alto contraste: izquierda fría/desaturada vs. derecha vibrante.
 */
export const SplitCompare: React.FC<{
  leftImage: string;
  rightImage: string;
  leftLabel: string;
  rightLabel: string;
  centerBadge?: string;
  leftColor?: string;
  rightColor?: string;
  diagonal?: boolean;
  font?: VideoFontName;
}> = ({
  leftImage,
  rightImage,
  leftLabel,
  rightLabel,
  centerBadge = "VS",
  leftColor = "#ef4444",
  rightColor = "#22c55e",
  diagonal = true,
  font = "Anton",
}) => {
  const displayFont = loadVideoFont(font);
  const leftTextColor = creatorContrastTextForBg(leftColor);
  const rightTextColor = creatorContrastTextForBg(rightColor);
  return (
    <AbsoluteFill style={{ background: "#05070d", overflow: "hidden" }}>
      {/* Left side (desaturated / cold drama) */}
      <AbsoluteFill
        style={{
          clipPath: diagonal ? "polygon(0 0, 55% 0, 45% 100%, 0 100%)" : "polygon(0 0, 50% 0, 50% 100%, 0 100%)",
        }}
      >
        <Img
          src={leftImage}
          style={{ width: "100%", height: "100%", objectFit: "cover", filter: "saturate(0.32) contrast(1.16) brightness(0.74)" }}
        />
        <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(0,0,0,0.42) 0%, transparent 32%, ${leftColor}48 100%)` }} />
      </AbsoluteFill>

      {/* Right side (vibrant / crisp) */}
      <AbsoluteFill
        style={{
          clipPath: diagonal ? "polygon(55% 0, 100% 0, 100% 100%, 45% 100%)" : "polygon(50% 0, 100% 0, 100% 100%, 50% 100%)",
        }}
      >
        <Img
          src={rightImage}
          style={{ width: "100%", height: "100%", objectFit: "cover", filter: "saturate(1.2) contrast(1.14) brightness(0.95)" }}
        />
        <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(0,0,0,0.34) 0%, transparent 32%, ${rightColor}38 100%)` }} />
      </AbsoluteFill>

      {/* Crisp bright divider line with dramatic glow */}
      <svg data-layout-ignore="true" width="1280" height="720" viewBox="0 0 1280 720" style={{ position: "absolute", inset: 0, zIndex: 4 }}>
        <line
          x1={diagonal ? 704 : 640}
          y1={0}
          x2={diagonal ? 576 : 640}
          y2={720}
          stroke="#ffffff"
          strokeWidth="10"
          style={{ filter: "drop-shadow(0 0 18px rgba(0,0,0,0.95))" }}
        />
      </svg>

      {/* Center VS Medallion */}
      {centerBadge && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: 118,
            height: 118,
            borderRadius: 999,
            background: "radial-gradient(circle at 35% 30%, #1e293b 0%, #060913 100%)",
            border: "6px solid #ffffff",
            color: "#facc15",
            fontFamily: displayFont,
            fontSize: 54,
            fontWeight: 900,
            letterSpacing: "0.02em",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 20px 44px rgba(0,0,0,0.9), 0 0 28px rgba(250,204,21,0.35)",
            zIndex: 6,
          }}
        >
          {centerBadge}
        </div>
      )}

      {/* Left Label (sleek crisp pill) */}
      <div
        style={{
          position: "absolute",
          top: 38,
          left: 42,
          zIndex: 7,
          padding: "10px 26px",
          borderRadius: 12,
          background: leftColor,
          border: "2.5px solid rgba(255,255,255,0.82)",
          color: leftTextColor,
          fontFamily: displayFont,
          fontSize: 42,
          fontWeight: 900,
          letterSpacing: "0.03em",
          textTransform: "uppercase",
          lineHeight: 1,
          boxShadow: "0 14px 32px rgba(0,0,0,0.65)",
        }}
      >
        {leftLabel}
      </div>

      {/* Right Label (sleek crisp pill) */}
      <div
        style={{
          position: "absolute",
          top: 38,
          right: 42,
          zIndex: 7,
          padding: "10px 26px",
          borderRadius: 12,
          background: rightColor,
          border: "2.5px solid rgba(255,255,255,0.82)",
          color: rightTextColor,
          fontFamily: displayFont,
          fontSize: 42,
          fontWeight: 900,
          letterSpacing: "0.03em",
          textTransform: "uppercase",
          lineHeight: 1,
          boxShadow: "0 14px 32px rgba(0,0,0,0.65)",
        }}
      >
        {rightLabel}
      </div>

      <FilmGrainOverlay opacity={0.06} />
    </AbsoluteFill>
  );
};

/**
 * ARQUETIPO 5: BrutalStat (Cifra Gigante / Finanzas / Negocios / Shock — estilo Dineronauta / MagnatesMedia)
 * Foto oscura real + scrim editorial + número escultórico masivo + curva suave de área financiera con punto luminoso + protagonista integrado sin halo neón.
 */
export const BrutalStat: React.FC<{
  backgroundImage?: string;
  subjectImage?: string;
  statText: string; // e.g. "-84%", "$10M", "3X"
  headline: string; // MAX 2-4 words
  trend?: "up" | "down";
  accentColor?: string;
  subjectScale?: number;
  backgroundBrightness?: number;
  font?: VideoFontName;
}> = ({
  backgroundImage,
  subjectImage,
  statText,
  headline,
  trend = "up",
  accentColor = trend === "down" ? "#ef4444" : "#22c55e",
  subjectScale = 1,
  backgroundBrightness = 1,
  font = "Anton",
}) => {
  const displayFont = loadVideoFont(font);
  const cleanFont = loadVideoFont("Montserrat");
  const pillText = creatorContrastTextForBg(accentColor);
  const statLen = (statText || "").trim().length;
  const statSize = subjectImage
    ? statLen <= 4
      ? 210
      : statLen <= 7
        ? 166
        : 132
    : statLen <= 5
      ? 248
      : 184;

  return (
    <AbsoluteFill style={{ background: "#050811", overflow: "hidden" }}>
      {backgroundImage && (
        <AbsoluteFill>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: `blur(3px) saturate(0.65) brightness(${(0.40 * backgroundBrightness).toFixed(2)}) contrast(1.22)`,
              transform: "scale(1.06)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Editorial dark scrim so big stat & headline pop effortlessly */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background: subjectImage
            ? "linear-gradient(96deg, rgba(4,7,14,0.95) 0%, rgba(4,7,14,0.82) 44%, rgba(4,7,14,0.34) 72%, rgba(4,7,14,0.58) 100%)"
            : "radial-gradient(circle at 50% 45%, rgba(4,7,14,0.38) 0%, rgba(4,7,14,0.88) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Subtle financial grid lines */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          pointerEvents: "none",
        }}
      />

      {/* Smooth modern financial area curve in background (never cutting across text!) */}
      <svg data-layout-ignore="true" width="1280" height="720" viewBox="0 0 1280 720" style={{ position: "absolute", inset: 0, zIndex: 2 }}>
        <defs>
          <linearGradient id="statCurveFillPro" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.34" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        {trend === "up" ? (
          <>
            <path d="M 0 650 C 260 630, 440 580, 680 430 C 890 300, 1080 170, 1260 95 L 1280 720 L 0 720 Z" fill="url(#statCurveFillPro)" />
            <path
              d="M 0 650 C 260 630, 440 580, 680 430 C 890 300, 1080 170, 1260 95"
              fill="none"
              stroke={accentColor}
              strokeWidth="9"
              strokeLinecap="round"
              style={{ filter: `drop-shadow(0 0 16px ${accentColor})` }}
            />
            <circle cx="1220" cy="112" r="14" fill="#ffffff" stroke={accentColor} strokeWidth="7" style={{ filter: `drop-shadow(0 0 16px ${accentColor})` }} />
          </>
        ) : (
          <>
            <path d="M 0 130 C 260 155, 480 230, 720 390 C 920 520, 1080 600, 1260 655 L 1280 720 L 0 720 Z" fill="url(#statCurveFillPro)" />
            <path
              d="M 0 130 C 260 155, 480 230, 720 390 C 920 520, 1080 600, 1260 655"
              fill="none"
              stroke={accentColor}
              strokeWidth="9"
              strokeLinecap="round"
              style={{ filter: `drop-shadow(0 0 16px ${accentColor})` }}
            />
            <circle cx="1220" cy="642" r="14" fill="#ffffff" stroke={accentColor} strokeWidth="7" style={{ filter: `drop-shadow(0 0 16px ${accentColor})` }} />
          </>
        )}
      </svg>

      {/* Subtle brand studio backlight behind subject */}
      {subjectImage && (
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background: `radial-gradient(ellipse 38% 58% at 76% 52%, ${accentColor}3c 0%, transparent 68%)`,
            zIndex: 3,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Subject Cutout (photographic integration — zero neon green sticker aura!) */}
      {subjectImage && (
        <div
          style={{
            position: "absolute",
            bottom: -6,
            right: 12,
            height: "95%",
            width: "50%",
            transform: `scale(${Math.max(0.7, Math.min(1.65, subjectScale))})`,
            transformOrigin: "bottom center",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            zIndex: 4,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              maxHeight: "100%",
              maxWidth: "100%",
              objectFit: "contain",
              objectPosition: "center bottom",
              display: "block",
              filter: `contrast(1.07) saturate(1.03) brightness(0.95) drop-shadow(-16px 22px 34px rgba(0,0,0,0.85)) drop-shadow(0 0 22px ${accentColor}34)`,
            }}
          />
        </div>
      )}

      {/* Bottom floor vignette */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background: "linear-gradient(180deg, transparent 68%, rgba(4,7,14,0.85) 100%)",
          zIndex: 5,
          pointerEvents: "none",
        }}
      />

      {/* Sculptural Giant Stat + Clean High-Contrast Headline */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: subjectImage ? "56%" : "100%",
          padding: "56px 64px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: subjectImage ? "flex-start" : "center",
          gap: 16,
          zIndex: 7,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 16px",
            borderRadius: 999,
            background: `${accentColor}20`,
            border: `1.5px solid ${accentColor}aa`,
            fontFamily: cleanFont,
            fontSize: 20,
            fontWeight: 800,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: accentColor,
          }}
        >
          <span>{trend === "down" ? "▼ IMPACTO" : "▲ RÉCORD"}</span>
        </div>

        <div
          style={{
            fontFamily: displayFont,
            fontSize: statSize,
            fontWeight: 900,
            lineHeight: 0.85,
            letterSpacing: "-0.02em",
            color: accentColor,
            textAlign: subjectImage ? "left" : "center",
            textShadow: `0 8px 0 rgba(0,0,0,0.82), 0 22px 44px rgba(0,0,0,0.88), 0 0 36px ${accentColor}40`,
          }}
        >
          {statText}
        </div>

        <div
          style={{
            display: "inline-block",
            padding: "10px 24px",
            borderRadius: 10,
            background: "rgba(10,16,28,0.88)",
            borderLeft: `6px solid ${accentColor}`,
            boxShadow: "0 16px 34px rgba(0,0,0,0.72)",
            maxWidth: "100%",
          }}
        >
          <div
            style={{
              fontFamily: displayFont,
              fontSize: subjectImage ? 68 : 82,
              fontWeight: 900,
              lineHeight: 0.96,
              letterSpacing: "0.01em",
              textTransform: "uppercase",
              color: "#ffffff",
              textAlign: subjectImage ? "left" : "center",
            }}
          >
            {headline}
          </div>
        </div>
      </div>

      <FilmGrainOverlay opacity={0.06} />
    </AbsoluteFill>
  );
};

/**
 * ARQUETIPO 6: ProductShowcase3D (Tech / Software / Review / Producto físico — estilo MKBHD / Mrwhosetheboss)
 * Escenario de estudio limpio + tarjeta/dispositivo 3D con bisel de cristal y reflejo + titular tipográfico editorial.
 */
export const ProductShowcase3D: React.FC<{
  productImage: string;
  backgroundImage?: string;
  headline: string;
  subBadge?: string;
  accentColor?: string;
  subjectScale?: number;
  backgroundBrightness?: number;
  font?: VideoFontName;
}> = ({
  productImage,
  backgroundImage,
  headline,
  subBadge,
  accentColor = "#38bdf8",
  subjectScale = 1,
  backgroundBrightness = 1,
  font = "Montserrat",
}) => {
  const displayFont = loadVideoFont(font);
  const cleanFont = loadVideoFont("Montserrat");
  const pillText = creatorContrastTextForBg(accentColor);
  const cleanHeadline = (headline || "").trim();
  const headSize = cleanHeadline.length <= 14 ? 98 : cleanHeadline.length <= 24 ? 82 : 68;

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(circle at 72% 48%, #102036 0%, #070b15 58%, #03050a 100%)",
        overflow: "hidden",
      }}
    >
      {backgroundImage && (
        <AbsoluteFill>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: `blur(10px) brightness(${(0.36 * backgroundBrightness).toFixed(2)}) contrast(1.15)`,
              transform: "scale(1.1)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Left-to-right clean tech scrim */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background:
            "linear-gradient(96deg, rgba(4,7,14,0.92) 0%, rgba(4,7,14,0.72) 44%, rgba(4,7,14,0.18) 76%, rgba(4,7,14,0.45) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Studio radial spotlight behind 3D showcase */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          background: `radial-gradient(ellipse 38% 54% at 72% 52%, ${accentColor}44 0%, ${accentColor}12 45%, transparent 72%)`,
          pointerEvents: "none",
        }}
      />

      {/* Left Editorial Tech Typography */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: "50%",
          padding: "56px 32px 56px 64px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "flex-start",
          gap: 20,
          zIndex: 6,
        }}
      >
        {subBadge && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 20px",
              borderRadius: 999,
              background: accentColor,
              color: pillText,
              fontFamily: cleanFont,
              fontSize: 22,
              fontWeight: 900,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              boxShadow: `0 12px 28px rgba(0,0,0,0.55), 0 0 24px ${accentColor}44`,
            }}
          >
            {subBadge}
          </div>
        )}

        <div
          style={{
            filter: "drop-shadow(0 6px 0 rgba(0,0,0,0.72)) drop-shadow(0 18px 34px rgba(0,0,0,0.82))",
            maxWidth: "100%",
          }}
        >
          <div
            style={{
              fontFamily: displayFont,
              fontSize: headSize,
              fontWeight: 900,
              lineHeight: 0.96,
              letterSpacing: "-0.025em",
              textTransform: "uppercase",
              background: "linear-gradient(180deg, #ffffff 0%, #ffffff 60%, #cfdbe9 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            {cleanHeadline}
          </div>
        </div>

        <div
          style={{
            width: 136,
            height: 8,
            borderRadius: 999,
            background: `linear-gradient(90deg, ${accentColor} 0%, ${accentColor}44 100%)`,
            boxShadow: `0 0 20px ${accentColor}77`,
          }}
        />
      </div>

      {/* Right 3D Studio Product Showcase Card (fills landscape glass bezel cleanly — zero cramped tall strip!) */}
      <div
        style={{
          position: "absolute",
          right: 54,
          top: "50%",
          transform: `translateY(-50%) scale(${Math.max(0.7, Math.min(1.45, subjectScale))}) perspective(1200px) rotateY(-12deg) rotateX(4deg)`,
          width: 540,
          height: 410,
          borderRadius: 28,
          background: "linear-gradient(145deg, rgba(255,255,255,0.16) 0%, rgba(15,23,42,0.82) 100%)",
          padding: 4,
          boxShadow: `0 36px 80px rgba(0,0,0,0.88), 0 0 56px ${accentColor}40`,
          zIndex: 5,
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: 24,
            overflow: "hidden",
            background: "#090f1d",
          }}
        >
          <Img
            src={productImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              display: "block",
              filter: "contrast(1.08) saturate(1.08)",
            }}
          />
          <div
            data-layout-ignore="true"
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(135deg, rgba(255,255,255,0.22) 0%, transparent 36%, rgba(0,0,0,0.22) 100%)",
              pointerEvents: "none",
            }}
          />
        </div>
      </div>

      {/* Subtle studio floor reflection oval */}
      <div
        data-layout-ignore="true"
        style={{
          position: "absolute",
          right: 92,
          bottom: 44,
          width: 460,
          height: 36,
          borderRadius: "50%",
          background: `radial-gradient(ellipse, ${accentColor}44 0%, transparent 72%)`,
          filter: "blur(10px)",
          zIndex: 3,
          pointerEvents: "none",
        }}
      />

      <LightLeakOverlay color={`${accentColor}30`} position="top-right" opacity={0.72} />
      <FilmGrainOverlay opacity={0.055} />
    </AbsoluteFill>
  );
};

/** Exact Canvas 2D text width measurer so headlines NEVER overflow into faces or leave dead margins. */
export function fitSingleLineFontSize(
  text: string,
  fontFamily: string,
  maxWidthPx: number,
  minSize: number,
  maxSize: number,
  fontWeight: number = 900,
): number {
  const clean = text.trim();
  if (!clean) return maxSize;
  const measure = (fs: number): number => {
    if (typeof document !== "undefined") {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.font = `${fontWeight} ${fs}px ${fontFamily}`;
          return ctx.measureText(clean).width;
        }
      } catch {}
    }
    return clean.length * fs * 0.62;
  };
  let lo = minSize;
  let hi = maxSize;
  let best = minSize;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (measure(mid) <= maxWidthPx) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * Authentic distressed dry-brush banner (Photoshop grunge brush aesthetic using SVG fractal displacement).
 * Zero repetitive zigzag teeth — real rough paint strokes on all 4 edges!
 */
export const GrungeBrushBanner: React.FC<{
  prefixText: string; // e.g. "LA HISTORIA DE"
  highlightText: string; // e.g. "HEINEKEN"
  highlightColor?: string;
  brushColor?: string;
  font?: VideoFontName;
  top?: number;
}> = ({
  prefixText,
  highlightText,
  highlightColor = "#facc15",
  brushColor = "#0d0f14",
  font = "ArchivoBlack",
  top = 12,
}) => {
  const fontFamily = loadVideoFont(font);
  const fullUpper = `${prefixText} ${highlightText}`.trim().toUpperCase();
  // Auto-size exact massive wide typography to fill ~89% of the 1280px thumbnail width cleanly
  const fontSize = fitSingleLineFontSize(fullUpper, fontFamily, 1130, 52, 108, 900);

  return (
    <div
      style={{
        position: "absolute",
        top,
        left: 0,
        width: "100%",
        height: 136,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10,
        pointerEvents: "none",
      }}
    >
      {/* Distressed Dry-Brush SVG Stroke */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="148"
        viewBox="0 0 1280 148"
        style={{ position: "absolute", inset: -6, filter: "drop-shadow(0 10px 22px rgba(0,0,0,0.65))" }}
      >
        <defs>
          <filter id="nexusDryBrush" x="-5%" y="-20%" width="110%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.028 0.16" numOctaves="4" seed="11" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="26" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
        <g filter="url(#nexusDryBrush)">
          <rect x="34" y="24" width="1212" height="96" rx="10" fill={brushColor} opacity="0.97" />
          <rect x="18" y="38" width="1244" height="26" rx="6" fill={brushColor} opacity="0.88" />
          <rect x="24" y="82" width="1232" height="24" rx="6" fill={brushColor} opacity="0.85" />
          <rect x="12" y="60" width="1256" height="16" rx="4" fill={brushColor} opacity="0.72" />
        </g>
      </svg>

      {/* Massive Wide Bold Typography */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
          padding: "0 48px",
          whiteSpace: "nowrap",
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize,
            fontWeight: 900,
            color: "#ffffff",
            letterSpacing: "-0.02em",
            lineHeight: 1,
            textTransform: "uppercase",
            textShadow: "0 6px 18px rgba(0,0,0,0.85)",
          }}
        >
          {prefixText}
        </span>
        <span
          style={{
            fontFamily,
            fontSize,
            fontWeight: 900,
            color: highlightColor,
            letterSpacing: "-0.02em",
            lineHeight: 1,
            textTransform: "uppercase",
            textShadow: `0 6px 18px rgba(0,0,0,0.85), 0 0 28px ${highlightColor}55`,
          }}
        >
          {highlightText}
        </span>
      </div>
    </div>
  );
};

/**
 * ARQUETIPO 7: BrandHistoryBanner (Estilo documental viral "LA HISTORIA DE WALMART / HEINEKEN / COCA-COLA")
 * - Pincelada grunge real superior con tipografía masiva ancha ocupando ~90% del ancho.
 * - Cielo cálido/dramático contrastante + FOTOGRAFÍA REAL de la fachada/edificio/tienda de la marca (NUNCA un rectángulo CSS falso!).
 * - Retrato histórico recortado a gran tamaño en el tercio izquierdo con sombra proyectada limpia y cero cortes difuminados.
 */
export const BrandHistoryBanner: React.FC<{
  prefixText?: string; // default "LA HISTORIA DE"
  brandName: string; // e.g. "HEINEKEN"
  highlightColor?: string; // e.g. "#22c55e" or "#facc15"
  buildingImage: string; // REAL photograph of brand building / facade / brewery / store!
  subjectImage: string; // Enhanced cutout PNG of founder/hero (use enhance_subject with tone="warm_sepia")
  buildingPosition?: string; // CSS objectPosition for building crop, default "58% 42%"
  buildingScale?: number; // slight zoom on facade/signage, default 1.06
  buildingBlurPx?: number; // subtle DSLR depth separation between foreground subject & building, default 1.0
  backgroundBrightness?: number;
  skyGradient?: string; // contrasting warm sky behind top/left
  subjectScale?: number; // 0.7..1.8 (real Photoshop-style scaling!)
  subjectOffsetX?: number;
  subjectOffsetY?: number;
  font?: VideoFontName;
}> = ({
  prefixText = "LA HISTORIA DE",
  brandName,
  highlightColor = "#facc15",
  buildingImage,
  subjectImage,
  buildingPosition = "62% 38%",
  buildingScale = 1.08,
  buildingBlurPx = 1.0,
  backgroundBrightness = 1,
  skyGradient = "linear-gradient(165deg, #c67d28 0%, #8f4e12 44%, #2a180a 100%)",
  subjectScale = 1,
  subjectOffsetX = -18,
  subjectOffsetY = 0,
  font = "ArchivoBlack",
}) => {
  const safeScale = Math.max(0.65, Math.min(1.85, subjectScale));
  const scaledHeight = Math.round(574 * safeScale);
  const topPos = Math.max(138, Math.round(154 - (safeScale - 1) * 30)) + subjectOffsetY;

  return (
  <AbsoluteFill style={{ background: skyGradient, overflow: "hidden" }}>
    {/* Real Brand Architecture / Facade Photograph (bright, sharp, real architectural presence!) */}
    <AbsoluteFill style={{ zIndex: 2 }}>
      <Img
        src={buildingImage}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: buildingPosition,
          transform: `scale(${buildingScale})`,
          filter: `${buildingBlurPx > 0 ? `blur(${buildingBlurPx}px) ` : ""}contrast(1.12) saturate(1.16) brightness(${(1.02 * backgroundBrightness).toFixed(2)})`,
        }}
      />
      {/* Warm golden sky wash at the top-left to unify with historical founder portrait without darkening the scene! */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(115deg, rgba(168,94,22,0.58) 0%, rgba(168,94,22,0.18) 38%, rgba(0,0,0,0) 64%)",
          mixBlendMode: "multiply",
        }}
      />
      {/* Subtle warm top glow so the grunge brush banner pops with contrast */}
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, rgba(186,112,30,0.42) 0%, rgba(0,0,0,0) 28%)",
        }}
      />
    </AbsoluteFill>

    {/* Giant Historical Subject Cutout on Left — real top-anchored Photoshop scale so torso bleeds cleanly off bottom without clipping crown! */}
    <div
      style={{
        position: "absolute",
        left: subjectOffsetX - Math.round(Math.max(0, safeScale - 1) * 40),
        top: topPos,
        height: scaledHeight,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "flex-start",
        zIndex: 5,
      }}
    >
      <Img
        src={subjectImage}
        style={{
          height: "100%",
          width: "auto",
          maxWidth: "none",
          display: "block",
          filter: "drop-shadow(22px 14px 26px rgba(0,0,0,0.72))",
        }}
      />
    </div>

    {/* Authentic Distressed Dry-Brush Top Banner */}
    <GrungeBrushBanner
      prefixText={prefixText}
      highlightText={brandName}
      highlightColor={highlightColor}
      font={font}
      top={10}
    />

    {/* Subtle unifying film grain + mild edge vignette (never crushes brightness!) */}
    <FilmGrainOverlay opacity={0.065} />
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        zIndex: 12,
        background: "radial-gradient(ellipse at 56% 54%, transparent 58%, rgba(0,0,0,0.36) 100%)",
      }}
    />
  </AbsoluteFill>
  );
};

/**
 * ARQUETIPO 8: RivalryDualPortrait (Estilo documental viral de 2 fundadores/rivales:
 * ej. "LA HISTORIA DE SNAPCHAT" — Evan Spiegel vs Mark Zuckerberg + Logo oficial real + Fondo fotográfico real dividido o cinematográfico!)
 */
export const RivalryDualPortrait: React.FC<{
  prefixText?: string; // e.g. "LA HISTORIA DE"
  brandName: string; // e.g. "SNAPCHAT"
  highlightColor?: string; // e.g. "#FFFC00"
  leftSubjectImage: string; // Enhanced cutout PNG (left protagonist)
  rightSubjectImage: string; // Enhanced cutout PNG (right rival/protagonist)
  backgroundImage: string; // REAL photograph of Silicon Valley / HQ / office / city!
  rightBackgroundImage?: string; // Optional 2nd real photograph for dramatic split backdrop!
  logoImage?: string; // REAL official brand logo PNG (NEVER a lucide-react icon!)
  centerBadgeText?: string; // Optional short badge if no logo (e.g. "VS" or "$3B")
  leftTintColor?: string; // Optional explicit left atmospheric wash (defaults harmonically to brand highlightColor)
  rightTintColor?: string; // Optional explicit right atmospheric wash (defaults to deep studio slate/navy)
  bottomHook?: string; // Deprecated in original studio layout — intentionally omitted so portraits bleed full-height!
  leftScale?: number;
  rightScale?: number;
  leftOffsetX?: number;
  rightOffsetX?: number;
  leftOffsetY?: number;
  rightOffsetY?: number;
  backgroundBrightness?: number;
  backgroundBlur?: number;
  font?: VideoFontName;
}> = ({
  prefixText = "LA HISTORIA DE",
  brandName,
  highlightColor = "#facc15",
  leftSubjectImage,
  rightSubjectImage,
  backgroundImage,
  rightBackgroundImage,
  logoImage,
  centerBadgeText,
  leftTintColor,
  rightTintColor,
  leftScale = 1,
  rightScale = 1,
  leftOffsetX = 0,
  rightOffsetX = 0,
  leftOffsetY = 0,
  rightOffsetY = 0,
  backgroundBrightness = 1,
  backgroundBlur = 2.0,
  font = "ArchivoBlack",
}) => {
  const safeLeftScale = Math.max(0.65, Math.min(1.85, leftScale));
  const safeRightScale = Math.max(0.65, Math.min(1.85, rightScale));
  // Original studio design has NO bottom subtitle bar — both founders bleed full-height for maximum facial impact!
  const baseBandH = 598;
  const leftImgH = Math.min(645, Math.round(baseBandH * safeLeftScale));
  const rightImgH = Math.min(645, Math.round(baseBandH * safeRightScale));
  const floorBottom = -10;
  const leftBottom = floorBottom - leftOffsetY;
  const rightBottom = floorBottom - rightOffsetY;

  // Harmonious brand-matched atmospheric washes (never force yellow Snapchat tint onto green/red/blue brands!)
  const resolvedLeftTint = leftTintColor || `${highlightColor}2e`;
  const resolvedRightTint = rightTintColor || "rgba(15, 23, 42, 0.44)";

  return (
  <AbsoluteFill style={{ background: "#070b12", overflow: "hidden" }}>
    {/* Real Photographic Backdrop (single full-bleed OR cinematic split with 2 real photos) */}
    {rightBackgroundImage ? (
      <>
        <AbsoluteFill style={{ clipPath: "polygon(0 0, 53% 0, 47% 100%, 0 100%)", zIndex: 1 }}>
          <Img
            src={backgroundImage}
            style={{ width: "100%", height: "100%", objectFit: "cover", filter: `${backgroundBlur > 0 ? `blur(${backgroundBlur}px) ` : ""}contrast(1.12) brightness(${(0.84 * backgroundBrightness).toFixed(2)})`, transform: "scale(1.06)" }}
          />
          <AbsoluteFill style={{ background: resolvedLeftTint, mixBlendMode: "color" }} />
          <AbsoluteFill style={{ background: `linear-gradient(135deg, ${resolvedLeftTint} 0%, rgba(6,9,18,0.45) 100%)` }} />
        </AbsoluteFill>
        <AbsoluteFill style={{ clipPath: "polygon(53% 0, 100% 0, 100% 100%, 47% 100%)", zIndex: 1 }}>
          <Img
            src={rightBackgroundImage}
            style={{ width: "100%", height: "100%", objectFit: "cover", filter: `${backgroundBlur > 0 ? `blur(${backgroundBlur}px) ` : ""}contrast(1.12) brightness(${(0.82 * backgroundBrightness).toFixed(2)})`, transform: "scale(1.06)" }}
          />
          <AbsoluteFill style={{ background: resolvedRightTint, mixBlendMode: "color" }} />
          <AbsoluteFill style={{ background: `linear-gradient(225deg, ${resolvedRightTint} 0%, rgba(6,9,18,0.48) 100%)` }} />
        </AbsoluteFill>
      </>
    ) : (
      <AbsoluteFill style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{ width: "100%", height: "100%", objectFit: "cover", filter: `${backgroundBlur > 0 ? `blur(${backgroundBlur}px) ` : ""}contrast(1.12) saturate(1.08) brightness(${(0.82 * backgroundBrightness).toFixed(2)})`, transform: "scale(1.06)" }}
        />
        <AbsoluteFill
          style={{
            background: `linear-gradient(90deg, ${resolvedLeftTint} 0%, rgba(6,10,18,0.36) 50%, ${resolvedRightTint} 100%)`,
          }}
        />
      </AbsoluteFill>
    )}

    {/* Subtle dramatic studio glow behind the center logo */}
    <AbsoluteFill
      style={{
        zIndex: 2,
        background: `radial-gradient(circle at 50% 56%, ${highlightColor}52 0%, transparent 36%)`,
        pointerEvents: "none",
      }}
    />

    {/* HUGE Left Protagonist Cutout — grounded full-bleed cleanly to bottom edge */}
    <div
      style={{
        position: "absolute",
        left: -46 - Math.round(Math.max(0, safeLeftScale - 1) * 60) + leftOffsetX,
        bottom: leftBottom,
        height: leftImgH,
        width: 550,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        zIndex: 5,
      }}
    >
      <Img
        src={leftSubjectImage}
        style={{
          height: "100%",
          width: "auto",
          maxWidth: "none",
          display: "block",
          filter: `drop-shadow(18px 14px 30px rgba(0,0,0,0.86)) drop-shadow(0 0 24px ${highlightColor}33)`,
        }}
      />
    </div>

    {/* HUGE Right Protagonist / Rival Cutout — mirrored full-bleed cleanly to bottom edge */}
    <div
      style={{
        position: "absolute",
        right: -46 - Math.round(Math.max(0, safeRightScale - 1) * 60) - rightOffsetX,
        bottom: rightBottom,
        height: rightImgH,
        width: 550,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        zIndex: 5,
      }}
    >
      <Img
        src={rightSubjectImage}
        style={{
          height: "100%",
          width: "auto",
          maxWidth: "none",
          display: "block",
          filter: `drop-shadow(-18px 14px 30px rgba(0,0,0,0.86)) drop-shadow(0 0 24px ${highlightColor}2b)`,
        }}
      />
    </div>

    {/* REAL Official Brand Logo in Center (or crisp VS/Dollar medallion) */}
    {logoImage ? (
      <div
        style={{
          position: "absolute",
          top: "56%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 265,
          height: 265,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 8,
          filter: `drop-shadow(0 22px 44px rgba(0,0,0,0.88)) drop-shadow(0 0 42px ${highlightColor}66)`,
        }}
      >
        <Img src={logoImage} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 34 }} />
      </div>
    ) : centerBadgeText ? (
      <div
        style={{
          position: "absolute",
          top: "56%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          padding: "16px 34px",
          borderRadius: 24,
          background: "#090d16",
          border: `6px solid ${highlightColor}`,
          color: highlightColor,
          fontFamily: loadVideoFont(font),
          fontSize: 64,
          fontWeight: 900,
          boxShadow: `0 20px 48px rgba(0,0,0,0.88), 0 0 36px ${highlightColor}55`,
          zIndex: 8,
        }}
      >
        {centerBadgeText}
      </div>
    ) : null}

    {/* Authentic Distressed Grunge Brush Banner on Top */}
    <GrungeBrushBanner
      prefixText={prefixText}
      highlightText={brandName}
      highlightColor={highlightColor}
      font={font}
      top={10}
    />

    {/* Subtle cinematic bottom grounding shadow (anchors shoulders naturally with ZERO subtitle bar!) */}
    <AbsoluteFill
      data-layout-ignore="true"
      style={{
        pointerEvents: "none",
        zIndex: 9,
        background: "linear-gradient(to top, rgba(4,7,14,0.78) 0%, rgba(4,7,14,0.22) 12%, transparent 26%)",
      }}
    />

    <LightLeakOverlay color={`${highlightColor}26`} position="top-left" />
    <FilmGrainOverlay opacity={0.065} />
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        zIndex: 12,
        background: "radial-gradient(ellipse at 50% 52%, transparent 56%, rgba(0,0,0,0.44) 100%)",
      }}
    />
  </AbsoluteFill>
  );
};

/**
 * ARQUETIPO 9: PodcastHeroQuote (Estilo viral Podcast / Entrevista / Negocios — ej. Dinstinto, The Wild Project, Roberto Mtz)
 * - 3 carriles geométricos estrictamente separados y anti-colisión (Izquierda | Titular Central | Derecha).
 * - Zoom real estilo Photoshop (`leftScale` / `rightScale` 0.7..1.85): la coronilla se mantiene debajo del badge mientras las caras crecen +35-60% reales y los hombros sangran limpiamente por los bordes inferiores/laterales.
 * - Respeta los colores auténticos de fondos IA (mármol negro, oro, neón, etc.) sin forzar un velo azul encima!
 */
export const PodcastHeroQuote: React.FC<{
  backgroundImage: string; // REAL city / office / studio / AI Bank photo
  leftSubjectImage: string; // Enhanced bust-normalized PNG cutout (use enhance_subject framing="bust")
  rightSubjectImage: string; // Enhanced bust-normalized PNG cutout (use enhance_subject framing="bust")
  brandBadge?: string; // e.g. "DINSTINTO" or "LA HISTORIA DE"
  topLine: string; // e.g. "Le ofrecieron"
  mainStat: string; // e.g. "3.000 millones" or "$3,000M"
  highlightPill: string; // e.g. "y dijo NO"
  footerPrefix?: string; // e.g. "Fundador"
  footerBrand?: string; // e.g. "Snapchat"
  accentColor?: string; // e.g. "#0ea5e9" or "#E8B84B"
  footerBrandColor?: string; // e.g. "#FFFC00"
  tintColor?: string; // optional top scrim tint or "none" to preserve true marble/gold AI backdrop!
  backgroundBrightness?: number; // 0.6..1.6 (default 1)
  backgroundBlur?: number; // 0..8 px (default 1.5)
  leftScale?: number; // 0.65..1.85 (REAL Photoshop-style zoom!)
  rightScale?: number; // 0.65..1.85 (REAL Photoshop-style zoom!)
  leftOffsetX?: number; // fine horizontal nudge px
  rightOffsetX?: number; // fine horizontal nudge px
  leftOffsetY?: number; // fine vertical nudge px
  rightOffsetY?: number; // fine vertical nudge px
  textScale?: number; // 0.75..1.35 scale multiplier on central headline
  font?: VideoFontName;
}> = ({
  backgroundImage,
  leftSubjectImage,
  rightSubjectImage,
  brandBadge,
  topLine,
  mainStat,
  highlightPill,
  footerPrefix,
  footerBrand,
  accentColor = "#1ec8ff",
  footerBrandColor = "#FFFC00",
  tintColor = "rgba(6, 10, 18, 0.34)",
  backgroundBrightness = 1,
  backgroundBlur = 1.5,
  leftScale = 1,
  rightScale = 1,
  leftOffsetX = 0,
  rightOffsetX = 0,
  leftOffsetY = 0,
  rightOffsetY = 0,
  textScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeTextScale = Math.max(0.75, Math.min(1.3, textScale));
  const laneMaxW = Math.round(424 * Math.min(1.12, safeTextScale));
  const topLineSize = Math.round(fitSingleLineFontSize(topLine, fontFamily, laneMaxW, 30, 56, 800) * safeTextScale);
  const mainStatSize = Math.round(fitSingleLineFontSize(mainStat, fontFamily, laneMaxW, 40, 82, 900) * safeTextScale);
  const pillTextSize = Math.round(fitSingleLineFontSize(highlightPill, fontFamily, Math.round(392 * Math.min(1.12, safeTextScale)), 34, 68, 900) * safeTextScale);

  const safeLeftScale = Math.max(0.65, Math.min(1.85, leftScale));
  const safeRightScale = Math.max(0.65, Math.min(1.85, rightScale));
  const leftImgH = Math.round(594 * safeLeftScale);
  const rightImgH = Math.round(594 * safeRightScale);
  // Keep crown safely below the top badge (y=22..66px) while allowing REAL +40-85% face growth downward & outward!
  const leftTop = Math.max(76, Math.round(134 - (safeLeftScale - 1) * 95)) + leftOffsetY;
  const rightTop = Math.max(76, Math.round(134 - (safeRightScale - 1) * 95)) + rightOffsetY;
  const leftX = -64 - Math.round(Math.max(0, safeLeftScale - 1) * 72) + leftOffsetX;
  const rightX = -64 - Math.round(Math.max(0, safeRightScale - 1) * 72) - rightOffsetX;

  return (
    <AbsoluteFill style={{ background: "#060910", overflow: "hidden", fontFamily }}>
      {/* Real Photographic / AI-Bank Background (preserves true marble/gold/neon colors!) */}
      <AbsoluteFill style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scale(1.06)",
            filter: `${backgroundBlur > 0 ? `blur(${backgroundBlur}px) ` : ""}contrast(1.12) saturate(1.15) brightness(${(0.98 * backgroundBrightness).toFixed(2)})`,
          }}
        />
        {tintColor !== "none" && (
          <AbsoluteFill
            style={{
              background: `linear-gradient(180deg, ${tintColor} 0%, rgba(6,10,18,0.16) 48%, rgba(4,7,14,0.62) 100%)`,
            }}
          />
        )}
        {/* Studio spotlight halo right behind center typography */}
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse 52% 62% at 50% 48%, ${accentColor}38 0%, transparent 72%)`,
          }}
        />
      </AbsoluteFill>

      {/* Top-Left Brand Badge in dedicated safe strip (y=22..66px, ALWAYS above portrait crowns!) */}
      {brandBadge && (
        <div
          style={{
            position: "absolute",
            left: 28,
            top: 22,
            background: accentColor,
            padding: "8px 18px 9px",
            borderRadius: 6,
            boxShadow: "0 10px 26px rgba(0,0,0,0.62)",
            zIndex: 10,
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: 20,
              fontWeight: 900,
              color: "#04141f",
              letterSpacing: 1.4,
              lineHeight: 1,
              textTransform: "uppercase",
            }}
          >
            {brandBadge}
          </span>
        </div>
      )}

      {/* LEFT PROTAGONIST — REAL Photoshop-style top-anchored scale (faces grow genuinely +35-85%, shoulders bleed off bottom/left!) */}
      <div
        style={{
          position: "absolute",
          left: leftX,
          top: leftTop,
          height: leftImgH,
          width: 520,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          zIndex: 5,
        }}
      >
        <Img
          src={leftSubjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: `drop-shadow(16px 12px 26px rgba(0,0,0,0.82)) drop-shadow(0 0 22px ${accentColor}44)`,
          }}
        />
      </div>

      {/* RIGHT PROTAGONIST — Exact mirrored REAL Photoshop-style scale (1:1 identical head size & eye-line!) */}
      <div
        style={{
          position: "absolute",
          right: rightX,
          top: rightTop,
          height: rightImgH,
          width: 520,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          zIndex: 5,
        }}
      >
        <Img
          src={rightSubjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: `drop-shadow(-16px 12px 26px rgba(0,0,0,0.82)) drop-shadow(0 0 22px ${accentColor}44)`,
          }}
        />
      </div>

      {/* Subtle grounding dark gradient along very bottom edge (unifies torsos cleanly, ZERO side ghost masks!) */}
      <AbsoluteFill
        style={{
          zIndex: 6,
          pointerEvents: "none",
          background:
            "linear-gradient(to top, rgba(4,12,24,0.92) 0%, rgba(4,12,24,0.45) 14%, transparent 30%)",
        }}
      />

      {/* CENTER HEADLINE LANE (x=396..884px — mathematically guaranteed ZERO overlap with faces!) */}
      <div
        style={{
          position: "absolute",
          left: 396,
          width: 488,
          top: 138,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          zIndex: 9,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: topLineSize,
            fontWeight: 800,
            color: "#ffffff",
            letterSpacing: "-0.025em",
            lineHeight: 1.08,
            whiteSpace: "nowrap",
            textShadow: "0 8px 28px rgba(0,0,0,0.94)",
          }}
        >
          {topLine}
        </span>

        <span
          style={{
            fontFamily,
            fontSize: mainStatSize,
            fontWeight: 900,
            color: "#ffffff",
            letterSpacing: "-0.035em",
            lineHeight: 1.02,
            marginTop: 6,
            whiteSpace: "nowrap",
            textShadow: "0 10px 34px rgba(0,0,0,0.96)",
          }}
        >
          {mainStat}
        </span>

        <div
          style={{
            background: accentColor,
            padding: "6px 24px 10px",
            borderRadius: 6,
            marginTop: 18,
            boxShadow: "0 16px 36px rgba(0,0,0,0.58)",
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: pillTextSize,
              fontWeight: 900,
              color: "#ffffff",
              letterSpacing: "-0.025em",
              lineHeight: 1.06,
              whiteSpace: "nowrap",
              textShadow: "0 3px 10px rgba(0,0,0,0.35)",
            }}
          >
            {highlightPill}
          </span>
        </div>
      </div>

      {/* CLEAN FOOTER SIGNATURE (centered safely at bottom, clear of YouTube 14:25 corner) */}
      {(footerPrefix || footerBrand) && (
        <div
          style={{
            position: "absolute",
            left: 396,
            width: 488,
            bottom: 52,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            zIndex: 9,
          }}
        >
          <div style={{ width: 320, height: 2, background: "rgba(255,255,255,0.55)" }} />
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 12 }}>
            {footerPrefix && (
              <span
                style={{
                  fontFamily,
                  fontSize: 26,
                  fontWeight: 700,
                  color: "#ffffff",
                  letterSpacing: "0.02em",
                  textShadow: "0 3px 14px rgba(0,0,0,0.95)",
                }}
              >
                {footerPrefix}
              </span>
            )}
            {footerBrand && (
              <span
                style={{
                  fontFamily,
                  fontSize: 34,
                  fontWeight: 900,
                  fontStyle: "italic",
                  color: footerBrandColor,
                  letterSpacing: "-0.02em",
                  textShadow: "0 4px 18px rgba(0,0,0,0.95)",
                }}
              >
                {footerBrand}
              </span>
            )}
          </div>
        </div>
      )}

      <FilmGrainOverlay opacity={0.06} />
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          zIndex: 12,
          background: "radial-gradient(ellipse at 50% 48%, transparent 56%, rgba(3,8,15,0.48) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

// Re-export the 11 viral YouTube studio templates & reusable StudioCurvedArrow
export {
  StudioCurvedArrow,
  EmpireOriginDocumentary,
  ConceptDiagramBehind,
  VintageQuoteSplit,
  CurveStoryGrid,
  WhiteboardMindmap,
  MonochromeBrandDrama,
  DownfallArrowLogo,
  PodcastFaceoffBold,
  OriginProductVintage,
  DarkStudioPodcast,
  BeforeAfterClean,
  type WhiteboardCluster,
} from "./ViralThumbnailTemplates";

