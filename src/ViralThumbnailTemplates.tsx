import React from "react";
import { AbsoluteFill, Img } from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";
import { fitSingleLineFontSize, FilmGrainOverlay, LightLeakOverlay } from "./ThumbnailArchetypes";

// ============================================================================
// SHARED STUDIO CURVED ARROW (Sleek tapered YouTube editorial arrow — NEVER Paint!)
// ============================================================================

export const StudioCurvedArrow: React.FC<{
  direction?: "right-to-left" | "left-to-right";
  color?: string;
  outlineColor?: string;
  width?: number;
  height?: number;
  rotateDeg?: number;
  style?: React.CSSProperties;
}> = ({
  direction = "left-to-right",
  color = "#ef233c",
  outlineColor = "#ffffff",
  width = 230,
  height = 130,
  rotateDeg = 0,
  style,
}) => {
  // Sleek tapered organic arc arrow pointing RIGHT by default; mirrored when right-to-left
  const flip = direction === "right-to-left";
  return (
    <svg
      data-layout-ignore="true"
      width={width}
      height={height}
      viewBox="0 0 260 150"
      style={{
        overflow: "visible",
        transform: `${flip ? "scaleX(-1) " : ""}rotate(${rotateDeg}deg)`,
        filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.68))",
        pointerEvents: "none",
        ...style,
      }}
    >
      {/* Clean outer white outline */}
      <path
        d="M 16 122 C 42 54, 118 28, 194 46 L 184 18 L 248 64 L 178 106 L 190 76 C 128 64, 68 78, 26 128 Z"
        fill={color}
        stroke={outlineColor}
        strokeWidth={10}
        strokeLinejoin="round"
        strokeLinecap="round"
        paintOrder="stroke fill"
      />
    </svg>
  );
};

// ============================================================================
// 1. EMPIRE ORIGIN DOCUMENTARY — Ref #1 ("¿CÓMO CREÓ SU IMPERIO?" · Arcor)
// ============================================================================

export const EmpireOriginDocumentary: React.FC<{
  headline: string; // e.g. "¿CÓMO CREÓ SU IMPERIO?"
  backgroundImage: string; // Real close-up photo of iconic brand products/context
  logoImage: string; // Official brand logo PNG (clean, NEVER fake CSS circle!)
  archivePhotoImage: string; // Historical B&W factory/origin/team photo
  subjectImage: string; // Founder cutout PNG (bottom-right)
  accentColor?: string; // Warm golden/brand glow behind logo
  arrowColor?: string;
  subjectScale?: number;
  subjectOffsetX?: number;
  subjectOffsetY?: number;
  backgroundBrightness?: number;
  backgroundBlur?: number;
  font?: VideoFontName;
}> = ({
  headline = "¿CÓMO CREÓ SU IMPERIO?",
  backgroundImage,
  logoImage,
  archivePhotoImage,
  subjectImage,
  accentColor = "#facc15",
  arrowColor = "#ef233c",
  subjectScale = 1,
  subjectOffsetX = 0,
  subjectOffsetY = 0,
  backgroundBrightness = 1,
  backgroundBlur = 2.5,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const titleSize = fitSingleLineFontSize(headline.toUpperCase(), fontFamily, 1180, 48, 86, 900);
  const safeScale = Math.max(0.75, Math.min(1.32, subjectScale));
  const subjH = Math.round(545 * safeScale);

  return (
    <AbsoluteFill style={{ background: "#090704", overflow: "hidden", fontFamily }}>
      {/* Real visible product/scene backdrop (warm moody grade, texture clearly visible!) */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scale(1.06)",
            filter: `${backgroundBlur > 0 ? `blur(${backgroundBlur}px) ` : ""}brightness(${(0.54 * backgroundBrightness).toFixed(2)}) contrast(1.14) saturate(1.08)`,
          }}
        />
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background:
              "linear-gradient(180deg, rgba(6,5,3,0.78) 0%, rgba(6,5,3,0.18) 28%, rgba(6,5,3,0.14) 72%, rgba(6,5,3,0.62) 100%)",
          }}
        />
        {/* Warm golden spotlight behind brand logo */}
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background: `radial-gradient(circle at 24% 58%, ${accentColor}58 0%, transparent 32%)`,
          }}
        />
      </AbsoluteFill>

      {/* Top Bold Clean Headline */}
      <div
        style={{
          position: "absolute",
          top: 26,
          left: 44,
          right: 44,
          display: "flex",
          justifyContent: "center",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.02em",
            lineHeight: 1.02,
            whiteSpace: "nowrap",
            textShadow: "0 6px 22px rgba(0,0,0,0.95), 0 2px 6px rgba(0,0,0,0.95)",
          }}
        >
          {headline}
        </span>
      </div>

      {/* Center Tilted Vintage B&W Archival Photo (mounted documentary print frame) */}
      <div
        data-layout-ignore="true"
        style={{
          position: "absolute",
          left: 510,
          top: 196,
          width: 470,
          height: 390,
          background: "#f1efe9",
          border: "8px solid #0e0e0e",
          boxShadow: "0 28px 60px rgba(0,0,0,0.88), inset 0 0 0 2px rgba(255,255,255,0.22)",
          transform: "rotate(1.6deg)",
          overflow: "hidden",
          zIndex: 4,
        }}
      >
        <Img
          src={archivePhotoImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "grayscale(1) contrast(1.12) brightness(1.0)",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            boxShadow: "inset 0 0 36px rgba(0,0,0,0.42)",
            pointerEvents: "none",
          }}
        />
      </div>

      {/* Left Prominent Official Brand Logo with Golden Aura */}
      <div
        style={{
          position: "absolute",
          left: 56,
          top: 236,
          width: 430,
          height: 310,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 7,
          filter: `drop-shadow(0 0 34px ${accentColor}88) drop-shadow(0 18px 34px rgba(0,0,0,0.88))`,
        }}
      >
        <Img
          src={logoImage}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
          }}
        />
      </div>

      {/* Sleek Curved Red Studio Arrow pointing from archival photo -> brand logo */}
      <StudioCurvedArrow
        direction="right-to-left"
        color={arrowColor}
        outlineColor="#ffffff"
        width={245}
        height={138}
        rotateDeg={18}
        style={{
          position: "absolute",
          left: 492,
          top: 342,
          zIndex: 9,
        }}
      />

      {/* Right Founder Cutout — grounded cleanly to bottom edge */}
      <div
        style={{
          position: "absolute",
          right: -28 - subjectOffsetX,
          bottom: -8 - subjectOffsetY,
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
          zIndex: 8,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "drop-shadow(-18px 12px 28px rgba(0,0,0,0.86))",
          }}
        />
      </div>

      <FilmGrainOverlay opacity={0.055} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 2. CONCEPT DIAGRAM BEHIND — Ref #2 ("STORYTELLING" · White Grid + 3-Act Graph)
// ============================================================================

export const ConceptDiagramBehind: React.FC<{
  headline: string; // 1 huge word e.g. "STORYTELLING"
  subjectImage: string; // Centered crisp portrait cutout
  actLeftTitle?: string; // e.g. "Primer Acto"
  actLeftSub?: string; // e.g. "(Preparación)"
  actRightTitle?: string; // e.g. "Tercer Acto"
  actRightSub?: string; // e.g. "(Resolución)"
  pointLabels?: string[]; // Up to 6 milestone labels along the arc
  accentColor?: string;
  subjectScale?: number;
  subjectOffsetY?: number;
  font?: VideoFontName;
}> = ({
  headline = "STORYTELLING",
  subjectImage,
  actLeftTitle = "Primer Acto",
  actLeftSub = "(Preparación)",
  actRightTitle = "Tercer Acto",
  actRightSub = "(Resolución)",
  pointLabels = ["Comienzo", "Incidente", "Clímax 1", "Obstáculo", "Clímax 2", "Resolución"],
  accentColor = "#0f172a",
  subjectScale = 1,
  subjectOffsetY = 0,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const titleSize = fitSingleLineFontSize(headline.toUpperCase(), fontFamily, 1230, 88, 178, 900);
  const safeScale = Math.max(0.75, Math.min(1.28, subjectScale));
  const subjH = Math.round(675 * safeScale);

  const l0 = pointLabels[0] || "Comienzo";
  const l1 = pointLabels[1] || "Incidente";
  const l2 = pointLabels[2] || "Clímax 1";
  const l3 = pointLabels[3] || "Obstáculo";
  const l4 = pointLabels[4] || "Clímax 2";
  const l5 = pointLabels[5] || "Resolución";

  return (
    <AbsoluteFill style={{ background: "#f7f8fa", overflow: "hidden", fontFamily }}>
      {/* Crisp Architectural Millimeter Grid Paper */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(15,23,42,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.14) 1px, transparent 1px)",
          backgroundSize: "52px 52px",
          zIndex: 1,
        }}
      />

      {/* MASSIVE Bold Black Headline BEHIND subject's crown */}
      <div
        style={{
          position: "absolute",
          top: 8,
          left: 16,
          right: 16,
          display: "flex",
          justifyContent: "center",
          zIndex: 2,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: "#090b10",
            textTransform: "uppercase",
            letterSpacing: "-0.035em",
            lineHeight: 0.92,
            whiteSpace: "nowrap",
          }}
        >
          {headline}
        </span>
      </div>

      {/* Sleek Structural 3-Act Narrative Diagram SVG passing BEHIND subject */}
      <svg
        data-layout-ignore="true"
        width={1280}
        height={720}
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 3, pointerEvents: "none" }}
      >
        {/* Baseline */}
        <line x1="54" y1="494" x2="1248" y2="494" stroke="#111827" strokeWidth="3.5" />
        {/* Act 1 & Act 2 vertical dividers — positioned cleanly outside centered subject shoulders */}
        <line x1="332" y1="306" x2="332" y2="584" stroke="#111827" strokeWidth="3.5" />
        <line x1="964" y1="244" x2="964" y2="584" stroke="#111827" strokeWidth="3.5" />
        {/* Rising Tension & Falling Resolution Bold Line */}
        <polyline
          points="54,482 332,424 964,306 1230,492"
          fill="none"
          stroke={accentColor}
          strokeWidth="15"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Milestone ticks (all placed in unobstructed left/right flanks) */}
        <line x1="54" y1="444" x2="54" y2="494" stroke="#111827" strokeWidth="3" />
        <line x1="184" y1="422" x2="184" y2="458" stroke="#111827" strokeWidth="3" />
        <line x1="852" y1="286" x2="852" y2="328" stroke="#111827" strokeWidth="3" />
        {/* Climax starburst nodes */}
        <circle cx="332" cy="424" r="12" fill="#ffffff" stroke="#111827" strokeWidth="5" />
        <circle cx="964" cy="306" r="14" fill="#ffffff" stroke="#111827" strokeWidth="5" />
        {/* Clean editorial diagram labels — ZERO overlap with subject head/shoulders */}
        <text x="68" y="432" textAnchor="middle" fill="#111827" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="20" fontWeight="700">{l0}</text>
        <text x="184" y="408" textAnchor="middle" fill="#111827" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="20" fontWeight="700">{l1}</text>
        <text x="332" y="286" textAnchor="middle" fill="#090b10" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="21" fontWeight="800">{l2}</text>
        <text x="852" y="270" textAnchor="middle" fill="#111827" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="20" fontWeight="700">{l3}</text>
        <text x="964" y="226" textAnchor="middle" fill="#090b10" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="22" fontWeight="800">{l4}</text>
        <text x="1186" y="424" textAnchor="middle" fill="#111827" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="20" fontWeight="700">{l5}</text>
        {/* Bottom Act captions safely tucked inside outer flanks */}
        <text x="188" y="544" textAnchor="middle" fill="#0f172a" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="32" fontWeight="800">{actLeftTitle}</text>
        <text x="188" y="580" textAnchor="middle" fill="#334155" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="24" fontWeight="600">{actLeftSub}</text>
        <text x="1110" y="544" textAnchor="middle" fill="#0f172a" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="32" fontWeight="800">{actRightTitle}</text>
        <text x="1110" y="580" textAnchor="middle" fill="#334155" fontFamily="DejaVu Sans, Arial, sans-serif" fontSize="24" fontWeight="600">{actRightSub}</text>
      </svg>

      {/* Centered Crisp Subject Cutout in Foreground */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: -10 - subjectOffsetY,
          transform: "translateX(-50%)",
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "drop-shadow(0 16px 32px rgba(0,0,0,0.34))",
          }}
        />
      </div>

      {/* Grounding dark vignette along very bottom edge */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 8,
          pointerEvents: "none",
          background: "linear-gradient(to top, rgba(4,6,10,0.92) 0%, rgba(4,6,10,0.36) 14%, transparent 32%)",
        }}
      />
    </AbsoluteFill>
  );
};

// ============================================================================
// 3. VINTAGE QUOTE SPLIT — Ref #3 ("TE FALTA DISCIPLINA? MIRA ESTO")
// ============================================================================

export const VintageQuoteSplit: React.FC<{
  backgroundImage: string; // Real vintage/lecture/mentor photo (positioned left)
  topLine: string; // e.g. "TE FALTA"
  mainLine: string; // e.g. "DISCIPLINA?"
  accentLine: string; // e.g. "MIRA ESTO"
  accentColor?: string; // default vivid crimson "#ef3b2d"
  tone?: "warm_sepia" | "noir" | "natural";
  backgroundPosition?: string;
  font?: VideoFontName;
}> = ({
  backgroundImage,
  topLine = "TE FALTA",
  mainLine = "DISCIPLINA?",
  accentLine = "MIRA ESTO",
  accentColor = "#ef3b2d",
  tone = "warm_sepia",
  backgroundPosition = "50% 24%",
  font = "Anton",
}) => {
  const fontFamily = loadVideoFont(font);
  const longest = [topLine, mainLine, accentLine].reduce((a, b) => (b.length > a.length ? b : a), "");
  const fontSize = fitSingleLineFontSize(longest.toUpperCase(), fontFamily, 580, 74, 142, 900);
  const imgFilter =
    tone === "warm_sepia"
      ? "sepia(0.38) grayscale(0.45) contrast(1.10) brightness(0.94)"
      : tone === "noir"
        ? "grayscale(1) contrast(1.18) brightness(0.90)"
        : "contrast(1.1) brightness(0.94)";

  return (
    <AbsoluteFill style={{ background: "#161715", overflow: "hidden", fontFamily }}>
      {/* Left Vintage/Editorial Photo framed in left 58% so speaker's face is NEVER half-eaten */}
      <div
        data-layout-role="background"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: "58%",
          zIndex: 1,
        }}
      >
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: backgroundPosition,
            filter: imgFilter,
          }}
        />
      </div>

      {/* Smooth seamless matte fade from photo edge into solid dark right panel */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          background:
            "linear-gradient(90deg, rgba(22,23,21,0.04) 0%, rgba(22,23,21,0.08) 40%, rgba(22,23,21,0.86) 54%, #161715 61%, #161715 100%)",
        }}
      />

      {/* Right Massive Italic Condensed Stacked Headline */}
      <div
        style={{
          position: "absolute",
          right: 42,
          top: 0,
          bottom: 0,
          width: 600,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          zIndex: 6,
          gap: 6,
        }}
      >
        {[topLine, mainLine].filter(Boolean).map((ln, i) => (
          <div
            key={i}
            style={{
              fontFamily,
              fontSize,
              fontWeight: 900,
              fontStyle: "italic",
              color: "#f8fafc",
              textTransform: "uppercase",
              lineHeight: 0.94,
              letterSpacing: "0.01em",
              textShadow: "0 8px 24px rgba(0,0,0,0.65)",
              whiteSpace: "nowrap",
            }}
          >
            {ln}
          </div>
        ))}
        <div
          style={{
            fontFamily,
            fontSize,
            fontWeight: 900,
            fontStyle: "italic",
            color: accentColor,
            textTransform: "uppercase",
            lineHeight: 0.94,
            letterSpacing: "0.01em",
            textShadow: "0 8px 24px rgba(0,0,0,0.65)",
            whiteSpace: "nowrap",
          }}
        >
          {accentLine}
        </div>
      </div>

      <FilmGrainOverlay opacity={0.07} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 4. CURVE STORY GRID — Ref #4 ("Addicting Storytelling" · White Grid + Wave + Brush Pill)
// ============================================================================

export const CurveStoryGrid: React.FC<{
  highlightWord: string; // e.g. "Addicting" (inside vibrant brush pill!)
  mainWord: string; // e.g. "Storytelling" (bold white underneath!)
  subjectImage: string; // Centered crisp cutout
  accentColor?: string; // Default electric blue "#0284c7"
  curveLabels?: string[]; // Up to 4 short handwritten curve labels
  subjectScale?: number;
  subjectOffsetY?: number;
  font?: VideoFontName;
}> = ({
  highlightWord = "Storytelling",
  mainWord = "Adictivo",
  subjectImage,
  accentColor = "#0ea5e9",
  curveLabels = ["el gancho", "el ritmo", "tensión", "clímax"],
  subjectScale = 1,
  subjectOffsetY = 0,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const pillSize = fitSingleLineFontSize(highlightWord, fontFamily, 680, 56, 98, 900);
  const mainSize = fitSingleLineFontSize(mainWord, fontFamily, 760, 62, 108, 900);
  const safeScale = Math.max(0.75, Math.min(1.25, subjectScale));
  const subjH = Math.round(700 * safeScale);

  return (
    <AbsoluteFill style={{ background: "#ffffff", overflow: "hidden", fontFamily }}>
      {/* Clean White Studio Grid */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(15,23,42,0.12) 1.5px, transparent 1.5px), linear-gradient(to bottom, rgba(15,23,42,0.12) 1.5px, transparent 1.5px)",
          backgroundSize: "74px 74px",
          zIndex: 1,
        }}
      />

      {/* Organic Narrative Wave Curve + Hand-drawn Marker Rings & Arrows */}
      <svg
        data-layout-ignore="true"
        width={1280}
        height={720}
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none" }}
      >
        <path
          d="M -10 475 C 80 320, 175 265, 255 340 C 335 415, 395 365, 510 295 C 660 210, 825 275, 955 110 C 1020 30, 1060 95, 1125 265 C 1170 380, 1235 385, 1300 375"
          fill="none"
          stroke="#0f172a"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {/* Accent hand-drawn rings on key tension inflection points */}
        <ellipse cx="18" cy="462" rx="28" ry="24" fill="none" stroke={accentColor} strokeWidth="10" transform="rotate(-14 18 462)" />
        <ellipse cx="362" cy="382" rx="30" ry="26" fill="none" stroke={accentColor} strokeWidth="10" transform="rotate(10 362 382)" />
        <ellipse cx="1018" cy="68" rx="36" ry="26" fill="none" stroke={accentColor} strokeWidth="11" transform="rotate(-8 1018 68)" />
        <ellipse cx="1224" cy="378" rx="34" ry="28" fill="none" stroke={accentColor} strokeWidth="11" transform="rotate(16 1224 378)" />
        {/* Accent directional arrows hugging curve */}
        <path d="M 150 278 Q 230 264 292 326" fill="none" stroke={accentColor} strokeWidth="10" strokeLinecap="round" />
        <polyline points="274,332 296,330 292,306" fill="none" stroke={accentColor} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M 1110 132 L 1168 262" fill="none" stroke={accentColor} strokeWidth="10" strokeLinecap="round" />
        <polyline points="1146,254 1170,266 1178,240" fill="none" stroke={accentColor} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
        {/* Editorial italic curve annotations — cleanly offset AWAY from the black curve */}
        <text x="110" y="492" fill="#1e293b" fontFamily="Georgia, serif" fontStyle="italic" fontSize="30" fontWeight="700">{curveLabels[0] || "el gancho"}</text>
        <text x="58" y="328" fill="#1e293b" fontFamily="Georgia, serif" fontStyle="italic" fontSize="30" fontWeight="700" transform="rotate(-30 58 328)">{curveLabels[1] || "el ritmo"}</text>
        <text x="822" y="168" fill="#1e293b" fontFamily="Georgia, serif" fontStyle="italic" fontSize="30" fontWeight="700" transform="rotate(-38 822 168)">{curveLabels[2] || "tensión"}</text>
        <text x="1044" y="232" fill="#1e293b" fontFamily="Georgia, serif" fontStyle="italic" fontSize="30" fontWeight="700" transform="rotate(68 1044 232)">{curveLabels[3] || "clímax"}</text>
      </svg>

      {/* Centered Speaker Portrait */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: -14 - subjectOffsetY,
          transform: "translateX(-50%)",
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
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
            filter: "drop-shadow(0 18px 34px rgba(0,0,0,0.34))",
          }}
        />
      </div>

      {/* Smooth Dark Bottom Scrim for Ultra-Legible Bottom Title */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 7,
          pointerEvents: "none",
          background:
            "linear-gradient(to top, rgba(4,7,12,0.96) 0%, rgba(4,7,12,0.72) 24%, rgba(4,7,12,0.14) 44%, transparent 56%)",
        }}
      />

      {/* Bottom Centered Headline with Accent Highlight Brush Pill */}
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          bottom: 24,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
          zIndex: 9,
        }}
      >
        <div
          style={{
            background: accentColor,
            padding: "4px 28px 8px",
            borderRadius: 20,
            boxShadow: "0 12px 28px rgba(0,0,0,0.5)",
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: pillSize,
              fontWeight: 900,
              color: "#04080f",
              letterSpacing: "-0.025em",
              lineHeight: 1.02,
              whiteSpace: "nowrap",
            }}
          >
            {highlightWord}
          </span>
        </div>
        <span
          style={{
            fontFamily,
            fontSize: mainSize,
            fontWeight: 900,
            color: "#ffffff",
            letterSpacing: "-0.03em",
            lineHeight: 0.98,
            whiteSpace: "nowrap",
            textShadow: "0 8px 24px rgba(0,0,0,0.9)",
          }}
        >
          {mainWord}
        </span>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// 5. WHITEBOARD MINDMAP — Ref #5 ("Storytelling Adictivo" · Host + Whiteboard)
// ============================================================================

export interface WhiteboardCluster {
  title: string;
  bullets: string[];
}

export const WhiteboardMindmap: React.FC<{
  headlineTop: string; // e.g. "Storytelling"
  headlineBottom: string; // e.g. "Adictivo"
  subjectImage: string; // Host cutout on left
  accentColor?: string; // Studio wall & highlighter color (default "#facc15")
  clusters?: WhiteboardCluster[]; // Up to 5 radial mind-map nodes!
  subjectScale?: number;
  font?: VideoFontName;
}> = ({
  headlineTop = "Storytelling",
  headlineBottom = "Adictivo",
  subjectImage,
  accentColor = "#facc15",
  clusters = [
    { title: "ESTRUCTURA", bullets: ["Gancho", "Conflicto", "Clímax", "Resolución"] },
    { title: "PERSONAJES", bullets: ["Protagonista", "Objetivo", "Obstáculos"] },
    { title: "EMOCIÓN", bullets: ["Curiosidad", "Sorpresa", "Tensión", "Alivio"] },
    { title: "PRUEBAS", bullets: ["Casos reales", "Datos clave", "Ejemplos"] },
    { title: "CIERRE", bullets: ["Resumen", "Mensaje", "Llamado"] },
  ],
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.75, Math.min(1.18, subjectScale));
  const subjH = Math.round(595 * safeScale);
  const c0 = clusters[0] || { title: "CLAVE 1", bullets: ["Paso A", "Paso B"] };
  const c1 = clusters[1] || { title: "CLAVE 2", bullets: ["Paso A", "Paso B"] };
  const c2 = clusters[2] || { title: "CLAVE 3", bullets: ["Paso A", "Paso B"] };
  const c3 = clusters[3] || { title: "CLAVE 4", bullets: ["Paso A", "Paso B"] };
  const c4 = clusters[4] || { title: "CLAVE 5", bullets: ["Paso A", "Paso B"] };

  const renderNode = (c: WhiteboardCluster, pos: React.CSSProperties) => (
    <div style={{ position: "absolute", width: 224, ...pos }}>
      <div
        style={{
          fontFamily,
          fontSize: 21,
          fontWeight: 900,
          color: "#0f172a",
          textTransform: "uppercase",
          letterSpacing: "0.02em",
          borderBottom: `4px solid ${accentColor}`,
          display: "inline-block",
          paddingBottom: 2,
          marginBottom: 6,
        }}
      >
        {c.title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {c.bullets.slice(0, 4).map((b, i) => (
          <div
            key={i}
            style={{
              fontFamily,
              fontSize: 16.5,
              fontWeight: 700,
              color: "#1e293b",
              lineHeight: 1.24,
            }}
          >
            – {b}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(135deg, ${accentColor} 0%, #eab308 100%)`,
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* Framed Studio Aluminum Whiteboard on the Right — cleanly clear of the host portrait! */}
      <div
        style={{
          position: "absolute",
          left: 446,
          top: 22,
          right: -12,
          bottom: 34,
          background: "linear-gradient(160deg, #ffffff 0%, #f1f5f9 100%)",
          border: "12px solid #94a3b8",
          borderRadius: 12,
          boxShadow: "0 24px 60px rgba(0,0,0,0.42), inset 0 2px 14px rgba(0,0,0,0.08)",
          zIndex: 2,
          overflow: "hidden",
        }}
      >
        {/* Radial Mind-Map Connector Arrows + Authentic Dry-Erase Studio Micro-Doodles */}
        <svg
          data-layout-ignore="true"
          width={840}
          height={660}
          viewBox="0 0 840 660"
          style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        >
          {/* Top-left arrow */}
          <path d="M 294 242 L 218 196" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" />
          <polyline points="222,210 214,194 232,194" fill="none" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          {/* Top-center arrow */}
          <path d="M 426 224 L 426 170" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" />
          <polyline points="416,182 426,166 436,182" fill="none" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          {/* Top-right arrow */}
          <path d="M 564 242 L 636 196" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" />
          <polyline points="622,194 640,194 632,210" fill="none" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          {/* Bottom-left arrow */}
          <path d="M 384 412 L 362 452" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" />
          <polyline points="378,448 358,456 362,438" fill="none" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          {/* Bottom-right arrow */}
          <path d="M 544 412 L 606 452" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" />
          <polyline points="600,438 610,454 590,454" fill="none" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />

          {/* Doodle 1: Lightbulb (open pocket left of central title) */}
          <g transform="translate(132, 266)">
            <path d="M 28 16 C 14 16 6 26 6 38 C 6 48 13 54 17 62 L 39 62 C 43 54 50 48 50 38 C 50 26 42 16 28 16 Z" fill={accentColor} fillOpacity="0.45" stroke="#0f172a" strokeWidth="3.2" strokeLinejoin="round" />
            <line x1="19" y1="70" x2="37" y2="70" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="22" y1="77" x2="34" y2="77" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="28" y1="2" x2="28" y2="10" stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="4" y1="14" x2="10" y2="20" stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="52" y1="14" x2="46" y2="20" stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="-2" y1="38" x2="4" y2="38" stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="52" y1="38" x2="58" y2="38" stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
          </g>

          {/* Doodle 2: Heart (right of top-right cluster) */}
          <g transform="translate(740, 56)">
            <path d="M 26 46 C 26 46 4 32 4 17 C 4 8 11 3 18 3 C 22 3 25 6 26 9 C 27 6 30 3 34 3 C 41 3 48 8 48 17 C 48 32 26 46 26 46 Z" fill={accentColor} stroke="#0f172a" strokeWidth="3.2" strokeLinejoin="round" />
            <line x1="26" y1="-8" x2="26" y2="-2" stroke={accentColor} strokeWidth="3" strokeLinecap="round" />
            <line x1="50" y1="2" x2="56" y2="-2" stroke={accentColor} strokeWidth="3" strokeLinecap="round" />
            <line x1="2" y1="2" x2="-4" y2="-2" stroke={accentColor} strokeWidth="3" strokeLinecap="round" />
          </g>

          {/* Doodle 3: Mini Rising Bar Chart (open pocket between c3 and c4) */}
          <g transform="translate(494, 514)">
            <rect x="6" y="48" width="12" height="24" fill={accentColor} stroke="#0f172a" strokeWidth="2.8" />
            <rect x="24" y="34" width="12" height="38" fill={accentColor} stroke="#0f172a" strokeWidth="2.8" />
            <rect x="42" y="18" width="12" height="54" fill={accentColor} stroke="#0f172a" strokeWidth="2.8" />
            <line x1="0" y1="72" x2="64" y2="72" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M 8 34 Q 26 24 48 4" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
            <polyline points="38,5 49,3 48,14" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>

          {/* Doodle 4: Target / Bullseye (right of bottom-right cluster) */}
          <g transform="translate(744, 480)">
            <circle cx="28" cy="28" r="24" fill="#ffffff" stroke="#0f172a" strokeWidth="3" />
            <circle cx="28" cy="28" r="14" fill={accentColor} stroke="#0f172a" strokeWidth="2.8" />
            <circle cx="28" cy="28" r="5" fill="#0f172a" />
            <line x1="32" y1="24" x2="54" y2="2" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <polyline points="46,1 55,1 55,10" fill="none" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>

        {/* Central Highlighted Whiteboard Title */}
        <div
          style={{
            position: "absolute",
            left: 234,
            top: 238,
            width: 392,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            zIndex: 4,
          }}
        >
          <div
            style={{
              background: accentColor,
              padding: "6px 26px 8px",
              borderRadius: 12,
              transform: "rotate(-1deg)",
              boxShadow: "0 6px 14px rgba(0,0,0,0.08)",
            }}
          >
            <span
              style={{
                fontFamily,
                fontSize: fitSingleLineFontSize(headlineTop, fontFamily, 352, 36, 54, 900),
                fontWeight: 900,
                color: "#090b10",
                lineHeight: 1.02,
                whiteSpace: "nowrap",
              }}
            >
              {headlineTop}
            </span>
          </div>
          <div
            style={{
              marginTop: 4,
              fontFamily,
              fontSize: fitSingleLineFontSize(headlineBottom, fontFamily, 352, 40, 60, 900),
              fontWeight: 900,
              color: "#090b10",
              lineHeight: 1.02,
              whiteSpace: "nowrap",
            }}
          >
            {headlineBottom}
          </div>
        </div>

        {/* 5 Radial Mind-Map Clusters — 100% unobstructed inside the whiteboard (even for broad shoulders!) */}
        {renderNode(c0, { left: 72, top: 26 })}
        {renderNode(c1, { left: 314, top: 22 })}
        {renderNode(c2, { left: 544, top: 26 })}
        {renderNode(c3, { left: 304, top: 458 })}
        {renderNode(c4, { left: 576, top: 458 })}
      </div>

      {/* Realistic Aluminum Bottom Marker Tray + Dry-Erase Markers & Felt Eraser */}
      <div
        data-layout-ignore="true"
        style={{
          position: "absolute",
          left: 454,
          right: 0,
          bottom: 22,
          height: 16,
          background: "linear-gradient(180deg, #e2e8f0 0%, #94a3b8 55%, #64748b 100%)",
          boxShadow: "0 10px 20px rgba(0,0,0,0.42)",
          zIndex: 5,
        }}
      >
        {/* Black + Yellow-cap dry-erase marker */}
        <div
          style={{
            position: "absolute",
            left: 292,
            top: -12,
            width: 146,
            height: 14,
            borderRadius: 7,
            background: "linear-gradient(90deg, #0f172a 0%, #0f172a 24%, #ffffff 24%, #f8fafc 76%, #facc15 76%, #eab308 100%)",
            boxShadow: "0 4px 8px rgba(0,0,0,0.38)",
            border: "1px solid rgba(15,23,42,0.22)",
          }}
        />
        {/* Black rectangular felt whiteboard eraser */}
        <div
          style={{
            position: "absolute",
            right: 52,
            top: -26,
            width: 122,
            height: 28,
            borderRadius: 4,
            background: "linear-gradient(180deg, #334155 0%, #0f172a 65%, #020617 100%)",
            borderBottom: "4px solid #475569",
            boxShadow: "0 6px 14px rgba(0,0,0,0.45)",
          }}
        />
      </div>

      {/* Host Portrait cleanly framed on the left (NEVER covers whiteboard clusters!) */}
      <div
        data-layout-ignore="true"
        style={{
          position: "absolute",
          left: -58,
          bottom: -10,
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
          zIndex: 7,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "drop-shadow(18px 10px 28px rgba(0,0,0,0.48))",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// 6. MONOCHROME BRAND DRAMA — Ref #6 ("LA HISTORIA DE NIKE" · Crimson Wall + B&W Hero + Giant Logo)
// ============================================================================

export const MonochromeBrandDrama: React.FC<{
  headline: string; // e.g. "LA HISTORIA DE NIKE"
  subjectImage: string; // Founder cutout rendered in dramatic high-contrast B&W
  logoImage: string; // Official brand logo rendered crisp pure white on right
  backgroundImage?: string; // Optional grunge texture photo
  accentColor?: string; // Default deep dramatic crimson "#991b1b"
  invertLogoToWhite?: boolean;
  subjectScale?: number;
  font?: VideoFontName;
}> = ({
  headline = "LA HISTORIA DE LA MARCA",
  subjectImage,
  logoImage,
  backgroundImage,
  accentColor = "#991b1b",
  invertLogoToWhite = false,
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const titleSize = fitSingleLineFontSize(headline.toUpperCase(), fontFamily, 1080, 48, 88, 900);
  const safeScale = Math.max(0.75, Math.min(1.28, subjectScale));
  const subjH = Math.round(595 * safeScale);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: accentColor,
        backgroundImage: `radial-gradient(ellipse 72% 68% at 62% 52%, rgba(255,255,255,0.12) 0%, transparent 45%, rgba(0,0,0,0.62) 78%, rgba(0,0,0,0.92) 100%)`,
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* Procedural Organic Studio Grunge / Painted Plaster Texture (authentic Nike-reference drama even without a photo!) */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 1, opacity: 0.54, mixBlendMode: "multiply", pointerEvents: "none" }}
      >
        <defs>
          <filter id="monochromeGrungeTex" x="0%" y="0%" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.018" numOctaves="5" seed="17" result="clouds" />
            <feColorMatrix
              in="clouds"
              type="matrix"
              values="1.6 0 0 0 -0.28  0 1.6 0 0 -0.28  0 0 1.6 0 -0.28  0 0 0 1 0"
              result="contrastClouds"
            />
            <feTurbulence type="turbulence" baseFrequency="0.065" numOctaves="3" seed="41" result="grit" />
            <feBlend in="contrastClouds" in2="grit" mode="multiply" />
          </filter>
        </defs>
        <rect width="1280" height="720" filter="url(#monochromeGrungeTex)" />
      </svg>

      {/* Optional real textured backdrop blended cleanly with brand color */}
      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 2 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.44,
              mixBlendMode: "multiply",
              filter: "grayscale(1) contrast(1.42)",
            }}
          />
        </AbsoluteFill>
      )}
      {/* Deep dramatic studio lighting vignette + diagonal shadow slash */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 3,
          background:
            "linear-gradient(128deg, rgba(0,0,0,0.44) 0%, transparent 42%, rgba(0,0,0,0.52) 100%), radial-gradient(ellipse at 56% 48%, transparent 28%, rgba(0,0,0,0.74) 100%)",
        }}
      />

      {/* Top Crisp White Editorial Tracked Title */}
      <div
        style={{
          position: "absolute",
          top: 24,
          left: 40,
          right: 40,
          display: "flex",
          justifyContent: "center",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            lineHeight: 1.0,
            whiteSpace: "nowrap",
            textShadow: "0 8px 28px rgba(0,0,0,0.94), 0 2px 6px rgba(0,0,0,0.95)",
          }}
        >
          {headline}
        </span>
      </div>

      {/* Left Dramatic Leica-Grade B&W Founder Cutout (balanced contrast so highlights never blow out!) */}
      <div
        style={{
          position: "absolute",
          left: -18,
          bottom: -10,
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "grayscale(1) contrast(1.10) brightness(0.94) drop-shadow(0 0 26px rgba(0,0,0,0.95)) drop-shadow(18px 0 36px rgba(0,0,0,0.95))",
          }}
        />
      </div>

      {/* Right Giant Brand Logo */}
      <div
        style={{
          position: "absolute",
          right: 54,
          top: 210,
          width: 590,
          height: 410,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 7,
          filter: "drop-shadow(0 22px 38px rgba(0,0,0,0.9))",
        }}
      >
        <Img
          src={logoImage}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
            // Safe monochrome polish: NEVER turn a 2-color icon into a solid white blob with brightness(0) invert(1)!
            filter: invertLogoToWhite ? "grayscale(1) contrast(1.85) brightness(1.35)" : undefined,
          }}
        />
      </div>

      {/* Bottom grounding shadow */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 8,
          pointerEvents: "none",
          background: "linear-gradient(to top, rgba(0,0,0,0.68) 0%, transparent 20%)",
        }}
      />

      <FilmGrainOverlay opacity={0.12} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 7. DOWNFALL ARROW LOGO — Ref #7 ("EL ERROR QUE LOS MATÓ" · Kodak Style)
// ============================================================================

export const DownfallArrowLogo: React.FC<{
  headlineLeft: string; // e.g. "EL ERROR QUE"
  headlineAccent: string; // e.g. "LOS MATÓ"
  backgroundImage: string; // Moody dark office/scene photo
  subjectImage: string; // Historical founder portrait on left (B&W)
  logoImage: string; // Prominent brand logo on right
  accentColor?: string; // Highlight color for bottom accent text (default "#facc15")
  arrowColor?: string; // Default crimson "#ef233c"
  monochromeSubject?: boolean;
  subjectScale?: number;
  font?: VideoFontName;
}> = ({
  headlineLeft = "EL ERROR QUE",
  headlineAccent = "LOS MATÓ",
  backgroundImage,
  subjectImage,
  logoImage,
  accentColor = "#facc15",
  arrowColor = "#ef233c",
  monochromeSubject = true,
  subjectScale = 1,
  font = "Anton",
}) => {
  const fontFamily = loadVideoFont(font);
  const fullText = `${headlineLeft} ${headlineAccent}`.trim().toUpperCase();
  const titleSize = fitSingleLineFontSize(fullText, fontFamily, 1180, 66, 134, 900);
  const safeScale = Math.max(0.75, Math.min(1.22, subjectScale));
  const subjH = Math.round(645 * safeScale);

  return (
    <AbsoluteFill style={{ background: "#090a0d", overflow: "hidden", fontFamily }}>
      {/* Moody Blurred Monochrome Background */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scale(1.06)",
            filter: "grayscale(1) blur(3px) brightness(0.46) contrast(1.22)",
          }}
        />
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background: "linear-gradient(180deg, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0.22) 52%, rgba(0,0,0,0.95) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* Left Large Founder Portrait (shifted cleanly left so arrow NEVER touches eye/face!) */}
      <div
        style={{
          position: "absolute",
          left: -38,
          bottom: -10,
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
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
            filter: `${monochromeSubject ? "grayscale(1) contrast(1.10) brightness(0.95) " : ""}drop-shadow(18px 10px 30px rgba(0,0,0,0.88))`,
          }}
        />
      </div>

      {/* Subtle directional glow behind the brand logo */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 4,
          pointerEvents: "none",
          background: `radial-gradient(circle at 78% 38%, ${accentColor}30 0%, transparent 34%)`,
        }}
      />

      {/* Curved Red Studio Arrow Arching cleanly in the open gap from Founder -> Logo */}
      <StudioCurvedArrow
        direction="left-to-right"
        color={arrowColor}
        outlineColor="#ffffff"
        width={225}
        height={132}
        rotateDeg={-6}
        style={{
          position: "absolute",
          left: 534,
          top: 178,
          zIndex: 8,
        }}
      />

      {/* Right Dramatic Brand Logo */}
      <div
        style={{
          position: "absolute",
          right: 52,
          top: 66,
          width: 420,
          height: 390,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 6,
          filter: "drop-shadow(0 22px 42px rgba(0,0,0,0.92))",
        }}
      >
        <Img
          src={logoImage}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
          }}
        />
      </div>

      {/* Massive Bottom Full-Width Condensed Headline */}
      <div
        style={{
          position: "absolute",
          left: 36,
          right: 36,
          bottom: 24,
          display: "flex",
          justifyContent: "center",
          alignItems: "baseline",
          gap: 22,
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            lineHeight: 0.96,
            letterSpacing: "0.01em",
            whiteSpace: "nowrap",
            paintOrder: "stroke fill",
            WebkitTextStroke: "10px #000000",
            textShadow: "0 10px 26px rgba(0,0,0,0.95)",
          }}
        >
          {headlineLeft}
        </span>
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: accentColor,
            textTransform: "uppercase",
            lineHeight: 0.96,
            letterSpacing: "0.01em",
            whiteSpace: "nowrap",
            paintOrder: "stroke fill",
            WebkitTextStroke: "10px #000000",
            textShadow: "0 10px 26px rgba(0,0,0,0.95)",
          }}
        >
          {headlineAccent}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.075} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 8. PODCAST FACEOFF BOLD — Ref #8 ("ESDR #56 · ESTÁS ATRAPADO")
// ============================================================================

export const PodcastFaceoffBold: React.FC<{
  brandBadge?: string; // e.g. "ESDR #56"
  topLine: string; // e.g. "ESTÁS"
  highlightPill: string; // e.g. "ATRAPADO"
  backgroundImage: string; // Blurred deep blue/studio bokeh background
  leftSubjectImage: string;
  rightSubjectImage: string;
  accentColor?: string; // Default electric yellow "#facc15"
  leftScale?: number;
  rightScale?: number;
  font?: VideoFontName;
}> = ({
  brandBadge,
  topLine = "ESTÁS",
  highlightPill = "ATRAPADO",
  backgroundImage,
  leftSubjectImage,
  rightSubjectImage,
  accentColor = "#facc15",
  leftScale = 1,
  rightScale = 1,
  font = "Anton",
}) => {
  const fontFamily = loadVideoFont(font);
  const topSize = fitSingleLineFontSize(topLine.toUpperCase(), fontFamily, 350, 56, 118, 900);
  const pillSize = fitSingleLineFontSize(highlightPill.toUpperCase(), fontFamily, 336, 48, 94, 900);
  const safeL = Math.max(0.75, Math.min(1.22, leftScale));
  const safeR = Math.max(0.75, Math.min(1.22, rightScale));

  return (
    <AbsoluteFill style={{ background: "#030b1a", overflow: "hidden", fontFamily }}>
      {/* Rich Studio Blue Bokeh Backdrop */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scale(1.08)",
            filter: "blur(7px) brightness(0.54) saturate(1.26) contrast(1.16)",
          }}
        />
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background:
              "radial-gradient(ellipse 42% 65% at 50% 50%, rgba(2,6,14,0.82) 0%, rgba(3,11,26,0.44) 60%, rgba(2,5,12,0.78) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* Left Expressive Close-Up Subject pushed wide to outer third (opens clean central dark lane!) */}
      <div
        style={{
          position: "absolute",
          left: -118,
          bottom: -14,
          height: Math.round(648 * safeL),
          display: "flex",
          alignItems: "flex-end",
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
            filter: "contrast(1.06) drop-shadow(18px 10px 30px rgba(0,0,0,0.88))",
          }}
        />
      </div>

      {/* Right Expressive Close-Up Subject pushed wide to outer third (opens clean central dark lane!) */}
      <div
        style={{
          position: "absolute",
          right: -112,
          bottom: -14,
          height: Math.round(648 * safeR),
          display: "flex",
          alignItems: "flex-end",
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
            filter: "contrast(1.06) drop-shadow(-18px 10px 30px rgba(0,0,0,0.88))",
          }}
        />
      </div>

      {/* Subtle studio center-depth scrim behind mid-center text (keeps torsos/shoulders crisp below!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 7,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 26% 36% at 50% 53%, rgba(2,6,14,0.78) 0%, rgba(2,6,14,0.28) 60%, transparent 100%), linear-gradient(to top, rgba(2,6,14,0.68) 0%, transparent 16%)",
        }}
      />

      {/* Top-Left Clean Editorial Episode Mark */}
      {brandBadge && (
        <div
          style={{
            position: "absolute",
            left: 34,
            top: 26,
            display: "flex",
            alignItems: "center",
            gap: 10,
            zIndex: 10,
          }}
        >
          <div style={{ width: 5, height: 26, background: accentColor, borderRadius: 2 }} />
          <span
            style={{
              fontFamily: loadVideoFont("Montserrat"),
              fontSize: 26,
              fontWeight: 900,
              fontStyle: "italic",
              color: "#ffffff",
              letterSpacing: "0.04em",
              lineHeight: 1,
              textShadow: "0 4px 18px rgba(0,0,0,0.95)",
            }}
          >
            {brandBadge}
          </span>
        </div>
      )}

      {/* Mid-Center Bold Stacked White + Sharp Square Yellow Block (exact 'El emperador no tiene ropa' geometry!) */}
      <div
        style={{
          position: "absolute",
          left: 416,
          right: 416,
          top: "52%",
          transform: "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 6,
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: topSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            lineHeight: 0.92,
            whiteSpace: "nowrap",
            textShadow: "0 10px 28px rgba(0,0,0,0.96), 0 2px 8px rgba(0,0,0,0.95)",
          }}
        >
          {topLine}
        </span>
        <div
          style={{
            marginTop: 6,
            background: accentColor,
            padding: "5px 24px 8px",
            borderRadius: 0,
            boxShadow: "0 14px 36px rgba(0,0,0,0.85)",
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: pillSize,
              fontWeight: 900,
              color: "#05070c",
              textTransform: "uppercase",
              lineHeight: 0.94,
              whiteSpace: "nowrap",
            }}
          >
            {highlightPill}
          </span>
        </div>
      </div>

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 9. ORIGIN PRODUCT VINTAGE — Ref #9 ("LA HISTORIA DE HERSHEY" · Kraft Wall + B&W + Product)
// ============================================================================

export const OriginProductVintage: React.FC<{
  headline: string; // e.g. "LA HISTORIA DE HERSHEY"
  subjectImage: string; // Vintage B&W founder/origin cutout on left
  productImage: string; // Iconic tilted product/packaging cutout on right
  backgroundImage?: string; // Optional kraft/vintage paper texture
  accentColor?: string; // Default warm vintage chocolate-kraft "#6e4720"
  subjectScale?: number;
  font?: VideoFontName;
}> = ({
  headline = "LA HISTORIA DE LA MARCA",
  subjectImage,
  productImage,
  backgroundImage,
  accentColor = "#754c24",
  subjectScale = 1,
  font = "ArchivoBlack",
}) => {
  const fontFamily = loadVideoFont(font);
  const titleSize = fitSingleLineFontSize(headline.toUpperCase(), fontFamily, 1180, 48, 86, 900);
  const safeScale = Math.max(0.75, Math.min(1.2, subjectScale));
  const subjH = Math.round(625 * safeScale);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 80% 75% at 58% 52%, ${accentColor} 0%, #3d240f 75%, #211207 100%)`,
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* Procedural Organic Vintage Kraft/Parchment Wall Texture */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 1, opacity: 0.42, mixBlendMode: "multiply", pointerEvents: "none" }}
      >
        <defs>
          <filter id="kraftVintageTex" x="0%" y="0%" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="5" seed="29" result="paper" />
            <feColorMatrix in="paper" type="matrix" values="1.4 0 0 0 -0.2  0 1.4 0 0 -0.2  0 0 1.4 0 -0.2  0 0 0 1 0" />
          </filter>
        </defs>
        <rect width="1280" height="720" filter="url(#kraftVintageTex)" />
      </svg>

      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 2 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.45,
              mixBlendMode: "multiply",
              filter: "sepia(0.5) contrast(1.22)",
            }}
          />
        </AbsoluteFill>
      )}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 3,
          background: "linear-gradient(180deg, rgba(16,9,4,0.52) 0%, rgba(16,9,4,0.06) 24%, rgba(16,9,4,0.42) 100%)",
        }}
      />

      {/* Left Authentic Vintage B&W Cutout (cleanly left so product card NEVER touches face!) */}
      <div
        style={{
          position: "absolute",
          left: -38,
          bottom: -10,
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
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
            filter: "grayscale(1) contrast(1.10) brightness(0.95) drop-shadow(18px 12px 26px rgba(0,0,0,0.78))",
          }}
        />
      </div>

      {/* Right Iconic Product Shot (clean floating studio cutout/photo — ZERO awkward bright cream mat box!) */}
      <div
        style={{
          position: "absolute",
          right: 40,
          top: 152,
          width: 600,
          height: 500,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: "rotate(-3deg)",
          zIndex: 6,
        }}
      >
        <Img
          src={productImage}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
            borderRadius: 10,
            display: "block",
            filter: "contrast(1.08) saturate(1.08) drop-shadow(0 28px 46px rgba(0,0,0,0.88))",
          }}
        />
      </div>

      {/* Top Giant Bold White Headline */}
      <div
        style={{
          position: "absolute",
          top: 22,
          left: 38,
          right: 38,
          display: "flex",
          justifyContent: "center",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.02em",
            lineHeight: 1.0,
            whiteSpace: "nowrap",
            textShadow: "0 8px 24px rgba(0,0,0,0.94), 0 2px 6px rgba(0,0,0,0.95)",
          }}
        >
          {headline}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.1} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 10. DARK STUDIO PODCAST — Ref #10 ("El emperador no tiene ropa" · Pitch-Black 2-Host)
// ============================================================================

export const DarkStudioPodcast: React.FC<{
  topLine: string; // e.g. "El"
  mainStat: string; // e.g. "emperador\nno tiene"
  highlightPill: string; // e.g. "ropa"
  leftSubjectImage: string;
  rightSubjectImage: string;
  accentColor?: string; // Default yellow "#facc15"
  rimColor?: string; // Cool blue studio rim "#3b82f6"
  leftScale?: number;
  rightScale?: number;
  font?: VideoFontName;
}> = ({
  topLine = "El",
  mainStat = "emperador\nno tiene",
  highlightPill = "ropa",
  leftSubjectImage,
  rightSubjectImage,
  accentColor = "#facc15",
  rimColor = "#2563eb",
  leftScale = 1,
  rightScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const middleLines = mainStat.split(/\n+/).filter(Boolean);
  const allWhite = [topLine, ...middleLines].filter(Boolean);
  const longest = allWhite.reduce((a, b) => (b.length > a.length ? b : a), "");
  const whiteSize = fitSingleLineFontSize(longest, fontFamily, 352, 38, 62, 900);
  const pillSize = fitSingleLineFontSize(highlightPill, fontFamily, 336, 46, 70, 900);
  const safeL = Math.max(0.75, Math.min(1.2, leftScale));
  const safeR = Math.max(0.75, Math.min(1.2, rightScale));

  return (
    <AbsoluteFill style={{ background: "#020306", overflow: "hidden", fontFamily }}>
      {/* Pure Pitch-Black Stage Backdrop with Subtle Cool Cobalt Side Rim Atmosphere */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 1,
          background: `radial-gradient(circle at 20% 42%, ${rimColor}22 0%, transparent 38%), radial-gradient(circle at 80% 42%, ${rimColor}20 0%, transparent 38%)`,
        }}
      />

      {/* Left Large Dramatic Host Cutout pushed wide to outer third (opens clean pitch-black central lane!) */}
      <div
        style={{
          position: "absolute",
          left: -118,
          bottom: -14,
          height: Math.round(648 * safeL),
          display: "flex",
          alignItems: "flex-end",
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
            filter: "contrast(1.06) drop-shadow(18px 10px 30px rgba(0,0,0,0.96))",
          }}
        />
      </div>

      {/* Right Large Dramatic Guest Cutout pushed wide to outer third (opens clean pitch-black central lane!) */}
      <div
        style={{
          position: "absolute",
          right: -112,
          bottom: -14,
          height: Math.round(644 * safeR),
          display: "flex",
          alignItems: "flex-end",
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
            filter: "contrast(1.06) drop-shadow(-18px 10px 30px rgba(0,0,0,0.96))",
          }}
        />
      </div>

      {/* Subtle mid-center depth shadow + light bottom grounding (keeps full shirts/torsos natural below!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 7,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 26% 38% at 50% 53%, rgba(2,3,6,0.72) 0%, transparent 100%), linear-gradient(to top, rgba(2,3,6,0.68) 0%, transparent 16%)",
        }}
      />

      {/* Mid-Center Geometric Editorial Quote Stack (exact 'El emperador no tiene ropa' placement & sharp square yellow block!) */}
      <div
        style={{
          position: "absolute",
          left: 412,
          right: 412,
          top: "53%",
          transform: "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 3,
          zIndex: 10,
        }}
      >
        {allWhite.map((ln, idx) => (
          <span
            key={idx}
            style={{
              fontFamily,
              fontSize: whiteSize,
              fontWeight: 900,
              color: "#ffffff",
              letterSpacing: "-0.03em",
              lineHeight: 1.05,
              whiteSpace: "nowrap",
              textShadow: "0 8px 26px rgba(0,0,0,0.98), 0 2px 8px rgba(0,0,0,0.95)",
            }}
          >
            {ln}
          </span>
        ))}
        <div
          style={{
            marginTop: 10,
            background: accentColor,
            padding: "4px 22px 9px",
            borderRadius: 0,
            boxShadow: "0 14px 36px rgba(0,0,0,0.88)",
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: pillSize,
              fontWeight: 900,
              color: "#05070c",
              letterSpacing: "-0.03em",
              lineHeight: 1,
              whiteSpace: "nowrap",
            }}
          >
            {highlightPill}
          </span>
        </div>
      </div>

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 11. BEFORE / AFTER CLEAN — Ref #11 ("ANTES / DESPUÉS" · Pure Minimalist 50/50)
// ============================================================================

export const BeforeAfterClean: React.FC<{
  backgroundImage: string; // Left "ANTES" photo
  rightBackgroundImage: string; // Right "DESPUÉS" photo
  leftLabel?: string; // Default "ANTES"
  rightLabel?: string; // Default "DESPUÉS"
  gradeBefore?: boolean; // Gently dulls left side for clear contrast
  gradeAfter?: boolean; // Enhances warmth/punch on right side
  font?: VideoFontName;
}> = ({
  backgroundImage,
  rightBackgroundImage,
  leftLabel = "ANTES",
  rightLabel = "DESPUÉS",
  gradeBefore = true,
  gradeAfter = true,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const leftSize = fitSingleLineFontSize(leftLabel.toUpperCase(), fontFamily, 515, 34, 82, 900);
  const rightSize = fitSingleLineFontSize(rightLabel.toUpperCase(), fontFamily, 515, 34, 82, 900);
  const sharedSize = Math.min(leftSize, rightSize);

  return (
    <AbsoluteFill style={{ background: "#090b10", overflow: "hidden", fontFamily, display: "flex", flexDirection: "row" }}>
      {/* Left 50% BEFORE */}
      <div style={{ position: "relative", width: "50%", height: "100%", overflow: "hidden" }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: gradeBefore ? "saturate(0.72) contrast(0.96) brightness(0.88)" : undefined,
          }}
        />
        <div
          data-layout-ignore="true"
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(0,0,0,0.42) 0%, transparent 28%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 26,
            left: 24,
            right: 24,
            display: "flex",
            justifyContent: "center",
            zIndex: 6,
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: sharedSize,
              fontWeight: 900,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "-0.02em",
              lineHeight: 1,
              whiteSpace: "nowrap",
              textShadow: "0 6px 20px rgba(0,0,0,0.88), 0 2px 6px rgba(0,0,0,0.9)",
            }}
          >
            {leftLabel}
          </span>
        </div>
      </div>

      {/* Right 50% AFTER */}
      <div style={{ position: "relative", width: "50%", height: "100%", overflow: "hidden" }}>
        <Img
          src={rightBackgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: gradeAfter ? "saturate(1.16) contrast(1.08) brightness(1.03)" : undefined,
          }}
        />
        <div
          data-layout-ignore="true"
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(0,0,0,0.42) 0%, transparent 28%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 26,
            left: 24,
            right: 24,
            display: "flex",
            justifyContent: "center",
            zIndex: 6,
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: sharedSize,
              fontWeight: 900,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "-0.02em",
              lineHeight: 1,
              whiteSpace: "nowrap",
              textShadow: "0 6px 20px rgba(0,0,0,0.88), 0 2px 6px rgba(0,0,0,0.9)",
            }}
          >
            {rightLabel}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// 12. INTIMATE GLOW PORTRAIT — Ref #12 ("ROMPE EL CICLO" · Cozy Dark Studio + Soft White Halation Typography + Close-Up Portrait)
// ============================================================================

export const IntimateGlowPortrait: React.FC<{
  headline: string; // e.g. "ROMPE\nEL CICLO" or "ROMPE EL CICLO" (auto-splits cleanly into 2 balanced stacked lines!)
  backgroundImage: string; // Moody home-studio / acoustic-slat / cozy dark office photo OR full-frame camera still
  subjectImage?: string; // Optional portrait cutout on the right third (omit to use a full-frame camera still as backgroundImage!)
  glowColor?: string; // Soft cinematic halation color (default pure luminous white "#ffffff")
  accentLineColor?: string; // Optional tint for the bottom line (default pure white "#ffffff" matching the minimalist reference!)
  subjectScale?: number; // 0.75..1.35 (default 1.0)
  subjectOffsetX?: number;
  subjectOffsetY?: number;
  backgroundBrightness?: number;
  backgroundBlur?: number; // Default 6px shallow DSLR depth when subjectImage is provided, 0px when full-frame
  font?: VideoFontName; // Default "Montserrat" (geometric bold uppercase, exact studio match)
}> = ({
  headline = "ROMPE\nEL CICLO",
  backgroundImage,
  subjectImage,
  glowColor = "#ffffff",
  accentLineColor,
  subjectScale = 1,
  subjectOffsetX = 0,
  subjectOffsetY = 0,
  backgroundBrightness = 1,
  backgroundBlur,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const raw = (headline || "ROMPE\nEL CICLO").trim();

  // Smart balanced 2-line split when caller passes a single line like "ROMPE EL CICLO"
  let lines: string[];
  if (raw.includes("\n")) {
    lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 3);
  } else {
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length <= 1) {
      lines = [raw];
    } else if (words.length === 2) {
      lines = [words[0], words[1]];
    } else if (words.length === 3) {
      // Balance character length so "ROMPE EL CICLO" -> ["ROMPE", "EL CICLO"]
      const opt1 = Math.max(words[0].length, `${words[1]} ${words[2]}`.length);
      const opt2 = Math.max(`${words[0]} ${words[1]}`.length, words[2].length);
      lines = opt1 <= opt2 ? [words[0], `${words[1]} ${words[2]}`] : [`${words[0]} ${words[1]}`, words[2]];
    } else {
      const mid = Math.ceil(words.length / 2);
      lines = [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
    }
  }

  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a), "");
  const fontSize = fitSingleLineFontSize(longest.toUpperCase(), fontFamily, 530, 64, 122, 700);
  const safeScale = Math.max(0.75, Math.min(1.35, subjectScale));
  const subjH = Math.round(690 * safeScale);
  const effectiveBlur = backgroundBlur !== undefined ? backgroundBlur : subjectImage ? 6 : 0;
  const effectiveBgBright = subjectImage ? 0.56 * backgroundBrightness : 0.92 * backgroundBrightness;

  return (
    <AbsoluteFill style={{ background: "#0b0a09", overflow: "hidden", fontFamily }}>
      {/* Warm Moody Home-Studio Backdrop (or full-frame DSLR still when subjectImage is omitted) */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: subjectImage ? "50% 42%" : "62% 35%",
            transform: effectiveBlur > 0 ? "scale(1.06)" : undefined,
            filter: `${effectiveBlur > 0 ? `blur(${effectiveBlur}px) ` : ""}brightness(${effectiveBgBright.toFixed(2)}) contrast(1.12) saturate(0.88)`,
          }}
        />
      </AbsoluteFill>

      {/* Directional Left Velvety Dark Scrim — lets glowing white text breathe on the left while keeping the face luminous on the right */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background:
            "linear-gradient(94deg, rgba(7,7,7,0.84) 0%, rgba(9,8,7,0.62) 38%, rgba(9,8,7,0.16) 62%, rgba(6,6,6,0.28) 100%)",
        }}
      />

      {/* Intimate Right-Third Portrait Cutout (natural warm cinema grade — ZERO white sticker stroke, ZERO colored halo!) */}
      {subjectImage && (
        <div
          style={{
            position: "absolute",
            right: Math.round(-16 + subjectOffsetX),
            bottom: Math.round(-22 + subjectOffsetY),
            height: subjH,
            display: "flex",
            alignItems: "flex-end",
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
              filter: "contrast(1.05) saturate(1.03) brightness(0.96) drop-shadow(-20px 10px 36px rgba(0,0,0,0.78))",
            }}
          />
        </div>
      )}

      {/* Subtle Soft Atmospheric Halation Mist Behind Left Typography (authentic Pro-Mist lens bloom!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 6,
          pointerEvents: "none",
          background: `radial-gradient(ellipse 42% 48% at 25% 51%, ${glowColor}1a 0%, ${glowColor}08 42%, transparent 72%)`,
        }}
      />

      {/* Left-Aligned Vertically Centered Luminous Minimalist Headline (ZERO boxes, ZERO arrows, ZERO clutter!) */}
      <div
        style={{
          position: "absolute",
          left: 62,
          top: "49%",
          transform: "translateY(-50%)",
          maxWidth: 550,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 8,
          zIndex: 9,
        }}
      >
        {lines.map((ln, idx) => {
          const isLast = idx === lines.length - 1;
          const fill = isLast && accentLineColor ? accentLineColor : "#ffffff";
          const bloom = isLast && accentLineColor ? accentLineColor : glowColor;
          return (
            <span
              key={idx}
              style={{
                fontFamily,
                fontSize,
                fontWeight: 700,
                color: fill,
                textTransform: "uppercase",
                letterSpacing: "-0.025em",
                lineHeight: 0.98,
                whiteSpace: "nowrap",
                textShadow: `0 0 14px ${bloom}d8, 0 0 36px ${bloom}82, 0 0 74px ${bloom}3e, 0 6px 22px rgba(0,0,0,0.72)`,
              }}
            >
              {ln}
            </span>
          );
        })}
      </div>

      {/* Subtle Cinema Corner Vignette + Organic 35mm Film Grain */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 10,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse at 60% 46%, transparent 50%, rgba(4,4,4,0.62) 100%), linear-gradient(to top, rgba(4,4,4,0.48) 0%, transparent 18%)",
        }}
      />
      <FilmGrainOverlay opacity={0.055} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 13. EDITORIAL B&W HIGHLIGHT — Ref #13 ("Nadie le escuchaba" · Clean Off-White Studio + Yellow Marker Highlight + 2 Large B&W Portraits + Hand-Drawn Arrow)
// ============================================================================

export const EditorialBwHighlight: React.FC<{
  headlineLeft: string; // e.g. "Nadie le" (respects sentence case!)
  highlightWord: string; // e.g. "escuchaba" (tight sharp yellow marker rectangle!)
  leftSubjectImage: string; // Foreground narrator/creator close-up cutout on left
  rightSubjectImage: string; // Subject/public-figure close-up cutout on right
  accentColor?: string; // Default vivid highlighter yellow "#fdee00"
  monochrome?: boolean; // Default true — unifies both portraits in crisp Leica-grade B&W!
  showArrow?: boolean; // Default true — organic hand-drawn black curved arrow pointing to right subject
  leftScale?: number; // 0.75..1.25 (default 1)
  rightScale?: number; // 0.75..1.25 (default 1)
  font?: VideoFontName; // Default "Montserrat" (clean bold geometric sans)
}> = ({
  headlineLeft = "Nadie le",
  highlightWord = "escuchaba",
  leftSubjectImage,
  rightSubjectImage,
  accentColor = "#fdee00",
  monochrome = true,
  showArrow = true,
  leftScale = 1,
  rightScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const fullPhrase = `${headlineLeft} ${highlightWord}`.trim();
  const titleSize = fitSingleLineFontSize(fullPhrase, fontFamily, 1080, 56, 108, 800);
  const safeL = Math.max(0.75, Math.min(1.25, leftScale));
  const safeR = Math.max(0.75, Math.min(1.25, rightScale));
  const bwFilter = monochrome ? "grayscale(1) contrast(1.16) brightness(1.02)" : "contrast(1.06) saturate(1.04)";

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse 76% 72% at 50% 46%, #ffffff 0%, #f1f3f6 56%, #d3d7de 100%)",
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* Subtle studio cyclorama edge vignette for soft photographic depth */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 1,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 80% 78% at 50% 44%, transparent 56%, rgba(15,23,42,0.14) 100%)",
        }}
      />

      {/* Right Subject (Public Figure / Case Study) — crisp B&W studio cutout */}
      <div
        style={{
          position: "absolute",
          right: -14,
          bottom: -16,
          height: Math.round(575 * safeR),
          display: "flex",
          alignItems: "flex-end",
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
            filter: `${bwFilter} drop-shadow(-10px 10px 22px rgba(0,0,0,0.18))`,
          }}
        />
      </div>

      {/* Left Subject (Narrator / Creator — slightly foreground plane matching the reference!) */}
      <div
        style={{
          position: "absolute",
          left: -18,
          bottom: -16,
          height: Math.round(585 * safeL),
          display: "flex",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        <Img
          src={leftSubjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: `${bwFilter} drop-shadow(14px 10px 24px rgba(0,0,0,0.22))`,
          }}
        />
      </div>

      {/* Top Centered Single-Line Sentence-Case Editorial Headline + Sharp Yellow Marker Highlight */}
      <div
        style={{
          position: "absolute",
          top: 22,
          left: 48,
          right: 48,
          display: "flex",
          justifyContent: "center",
          alignItems: "baseline",
          gap: 18,
          zIndex: 10,
        }}
      >
        {headlineLeft && (
          <span
            style={{
              fontFamily,
              fontSize: titleSize,
              fontWeight: 800,
              color: "#09090b",
              letterSpacing: "-0.03em",
              lineHeight: 1.04,
              whiteSpace: "nowrap",
            }}
          >
            {headlineLeft}
          </span>
        )}
        {highlightWord && (
          <span
            style={{
              fontFamily,
              fontSize: titleSize,
              fontWeight: 800,
              color: "#09090b",
              background: accentColor,
              padding: "2px 18px 6px",
              letterSpacing: "-0.03em",
              lineHeight: 1.04,
              whiteSpace: "nowrap",
              display: "inline-block",
            }}
          >
            {highlightWord}
          </span>
        )}
      </div>

      {/* Hand-Drawn Organic Black Curved Marker Arrow (Top-Right, pointing gracefully to the right subject!) */}
      {showArrow && (
        <svg
          data-layout-ignore="true"
          width="175"
          height="190"
          viewBox="0 0 175 190"
          style={{
            position: "absolute",
            right: 44,
            top: 156,
            zIndex: 9,
            pointerEvents: "none",
          }}
        >
          <path
            d="M 114 14 C 154 58, 150 128, 52 146"
            fill="none"
            stroke="#09090b"
            strokeWidth="8.5"
            strokeLinecap="round"
          />
          <path
            d="M 76 116 L 44 146 L 80 164"
            fill="none"
            stroke="#09090b"
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      <FilmGrainOverlay opacity={0.035} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 14. MENTOR KEYNOTE WAVES — Ref #14 ("OBLÍGATE A / HABLAR BIEN · BRIAN TRACY" · Dark Studio + Flowing Acoustic Contour Waves + Left Speaker + Condensed Stack)
// ============================================================================

export const MentorKeynoteWaves: React.FC<{
  topLine: string; // e.g. "OBLÍGATE A" (crisp white condensed uppercase)
  mainLine: string; // e.g. "HABLAR BIEN" (massive vivid accent condensed uppercase)
  speakerName?: string; // e.g. "BRIAN TRACY" (optional centered speaker/author credit underneath)
  subjectImage: string; // Authoritative mentor/speaker cutout on the left
  accentColor?: string; // Default electric keynote sky-blue "#38a7f8"
  subjectScale?: number; // 0.75..1.25 (default 1)
  subjectOffsetX?: number;
  font?: VideoFontName; // Default "Oswald" (exact tall condensed keynote proportion!)
}> = ({
  topLine = "OBLÍGATE A",
  mainLine = "HABLAR BIEN",
  speakerName,
  subjectImage,
  accentColor = "#38a7f8",
  subjectScale = 1,
  subjectOffsetX = 0,
  font = "Oswald",
}) => {
  const fontFamily = loadVideoFont(font);
  // Oswald/condensed glyphs are ~30% narrower than geometric sans, so we size them for bold monumental keynote punch!
  const isCondensed = font === "Oswald" || font === "BebasNeue" || font === "Anton" || font === "BarlowCondensed";
  const widthFactor = isCondensed ? 1.36 : 1.0;
  const topSize = fitSingleLineFontSize(topLine.toUpperCase(), fontFamily, Math.round(520 * widthFactor), 76, 126, 700);
  const mainSize = fitSingleLineFontSize(mainLine.toUpperCase(), fontFamily, Math.round(680 * widthFactor), 112, 182, 700);
  const safeScale = Math.max(0.75, Math.min(1.25, subjectScale));
  const subjH = Math.round(676 * safeScale);

  // Flowing silky topographic/acoustic wave ribbons (34 delicate sweeping vector contours!)
  const waveCurves = Array.from({ length: 34 }, (_, i) => {
    const t = i / 33;
    const yStart = 90 + i * 21;
    const c1x = 260 + Math.sin(t * Math.PI) * 140 + i * 7;
    const c1y = 20 + Math.sin(t * Math.PI * 1.25) * 130 + i * 16;
    const c2x = 780 - Math.cos(t * Math.PI) * 110 - i * 5;
    const c2y = 560 - Math.sin(t * Math.PI * 1.1) * 170 + i * 13;
    const yEnd = 220 + i * 25;
    const op = (0.14 + Math.sin(t * Math.PI) * 0.44).toFixed(2);
    return {
      d: `M -80 ${yStart} C ${c1x} ${c1y}, ${c2x} ${c2y}, 1360 ${yEnd}`,
      op,
    };
  });

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 68% 76% at 30% 52%, ${accentColor}30 0%, #11182c 44%, #090b12 78%, #050609 100%)`,
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* Subtle studio atmosphere vignette behind the silk wave mesh */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 1,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 58% 64% at 28% 52%, transparent 22%, rgba(4,5,9,0.62) 100%)",
        }}
      />

      {/* Delicate Flowing Acoustic / Topographic Silk Wave Ribbons (crisp & visible across the studio backdrop!) */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none" }}
      >
        <defs>
          <linearGradient id="mentorWaveStroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.22" />
            <stop offset="48%" stopColor={accentColor} stopOpacity="0.82" />
            <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.34" />
          </linearGradient>
        </defs>
        {waveCurves.map((w, idx) => (
          <path
            key={idx}
            d={w.d}
            fill="none"
            stroke="url(#mentorWaveStroke)"
            strokeWidth="1.45"
            opacity={w.op}
          />
        ))}
      </svg>

      {/* Left Authoritative Speaker / Mentor Cutout (clean natural studio lighting — ZERO white sticker stroke!) */}
      <div
        style={{
          position: "absolute",
          left: Math.round(-62 + subjectOffsetX),
          bottom: -14,
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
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
            filter: "contrast(1.06) saturate(1.04) drop-shadow(20px 10px 36px rgba(0,0,0,0.82))",
          }}
        />
      </div>

      {/* Right Centered Monumental Condensed Typographic Stack (ZERO boxes, ZERO pills, ZERO badges!) */}
      <div
        style={{
          position: "absolute",
          left: 486,
          right: 34,
          top: "52%",
          transform: "translateY(-50%)",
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
            fontSize: topSize,
            fontWeight: 700,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "0.01em",
            lineHeight: 0.94,
            whiteSpace: "nowrap",
            textShadow: "0 8px 26px rgba(0,0,0,0.92)",
          }}
        >
          {topLine}
        </span>

        <span
          style={{
            fontFamily,
            fontSize: mainSize,
            fontWeight: 700,
            color: accentColor,
            textTransform: "uppercase",
            letterSpacing: "-0.01em",
            lineHeight: 0.92,
            marginTop: 6,
            whiteSpace: "nowrap",
            textShadow: "0 12px 34px rgba(0,0,0,0.94)",
          }}
        >
          {mainLine}
        </span>

        {speakerName && (
          <span
            style={{
              fontFamily,
              fontSize: 34,
              fontWeight: 600,
              color: "rgba(255,255,255,0.94)",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              lineHeight: 1.1,
              marginTop: 18,
              whiteSpace: "nowrap",
              textShadow: "0 4px 16px rgba(0,0,0,0.95)",
            }}
          >
            {speakerName}
          </span>
        )}
      </div>

      {/* Subtle bottom floor grounding gradient */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 8,
          pointerEvents: "none",
          background: "linear-gradient(to top, rgba(5,6,9,0.72) 0%, transparent 16%)",
        }}
      />

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 15. GEOPOLITICS NEWS SPLIT — Ref #15 ("POSIBLE GUERRA..." · Giant White/Gold Left Headline + Feathered Evidence Visual + Intense Right Portrait)
// ============================================================================

export const GeopoliticsNewsSplit: React.FC<{
  topLine: string; // e.g. "POSIBLE" (giant bold white uppercase top-left)
  mainLine: string; // e.g. "GUERRA..." (giant bold golden-yellow uppercase right below)
  backgroundImage: string; // Dramatic bottom-left evidence/context photo (flags, map, crisis, economy, scene) — feathered organically!
  subjectImage: string; // Intense close-up commentator / host portrait on the right
  accentColor?: string; // Default vivid gold-yellow "#facc15"
  subjectScale?: number; // 0.75..1.3 (default 1)
  subjectOffsetX?: number;
  font?: VideoFontName; // Default "Montserrat" (exact ultra-bold geometric proportion!)
}> = ({
  topLine = "POSIBLE",
  mainLine = "GUERRA...",
  backgroundImage,
  subjectImage,
  accentColor = "#facc15",
  subjectScale = 1,
  subjectOffsetX = 0,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const topSize = fitSingleLineFontSize(topLine.toUpperCase(), fontFamily, 700, 74, 134, 900);
  const mainSize = fitSingleLineFontSize(mainLine.toUpperCase(), fontFamily, 730, 74, 134, 900);
  const sharedSize = Math.min(topSize, mainSize);
  const safeScale = Math.max(0.75, Math.min(1.3, subjectScale));
  const subjH = Math.round(694 * safeScale);
  const isDefaultGold = accentColor.toLowerCase() === "#facc15" || accentColor.toLowerCase() === "#fdee00";

  return (
    <AbsoluteFill style={{ background: "#0b0907", overflow: "hidden", fontFamily }}>
      {/* Warm Moody Studio Room Base Behind Portrait */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 1,
          background:
            "radial-gradient(ellipse 60% 72% at 78% 46%, #241b13 0%, #120d09 55%, #070504 100%)",
        }}
      />

      {/* Bottom-Left Feathered Dramatic Visual Evidence (flags, maps, crisis, scene — zero hard rectangle edges!) */}
      <div
        data-layout-role="background"
        style={{
          position: "absolute",
          left: 0,
          bottom: 0,
          width: "70%",
          height: "74%",
          zIndex: 2,
          overflow: "hidden",
          WebkitMaskImage:
            "linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.96) 58%, rgba(0,0,0,0.35) 82%, transparent 100%)",
          maskImage:
            "linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.96) 58%, rgba(0,0,0,0.35) 82%, transparent 100%)",
        }}
      >
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center center",
            filter: "contrast(1.14) saturate(1.18) brightness(0.92)",
          }}
        />
        {/* Smooth top fade so the top-left giant headline melts cleanly over the evidence visual */}
        <div
          data-layout-ignore="true"
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(11,9,7,0.98) 0%, rgba(11,9,7,0.72) 24%, rgba(11,9,7,0.12) 52%, transparent 72%)",
          }}
        />
      </div>

      {/* Subtle Dark Top-Left Scrim Guaranteeing Razor-Sharp Headline Readability */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 3,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 62% 46% at 28% 18%, rgba(8,6,4,0.88) 0%, rgba(8,6,4,0.45) 58%, transparent 100%)",
        }}
      />

      {/* Right Intense Close-Up Commentator / Analyst Portrait (ZERO sticker outline, ZERO neon halo!) */}
      <div
        style={{
          position: "absolute",
          right: Math.round(-36 + subjectOffsetX),
          bottom: -16,
          height: subjH,
          display: "flex",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "contrast(1.08) saturate(1.06) drop-shadow(-26px 10px 38px rgba(0,0,0,0.92))",
          }}
        />
      </div>

      {/* Top-Left Giant Two-Line Editorial Headline (White Top + Warm Sunlit Gold Bottom) */}
      <div
        style={{
          position: "absolute",
          left: 36,
          top: 24,
          maxWidth: 760,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: sharedSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.035em",
            lineHeight: 0.92,
            whiteSpace: "nowrap",
            textShadow: "0 10px 28px rgba(0,0,0,0.94), 0 3px 8px rgba(0,0,0,0.96)",
          }}
        >
          {topLine}
        </span>

        <span
          style={{
            fontFamily,
            fontSize: sharedSize,
            fontWeight: 900,
            textTransform: "uppercase",
            letterSpacing: "-0.035em",
            lineHeight: 0.94,
            marginTop: 2,
            whiteSpace: "nowrap",
            ...(isDefaultGold
              ? {
                  backgroundImage: "linear-gradient(180deg, #fef08a 0%, #facc15 48%, #eab308 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  filter: "drop-shadow(0 10px 24px rgba(0,0,0,0.95)) drop-shadow(0 3px 6px rgba(0,0,0,0.95))",
                }
              : {
                  color: accentColor,
                  textShadow: "0 10px 28px rgba(0,0,0,0.94), 0 3px 8px rgba(0,0,0,0.96)",
                }),
          }}
        >
          {mainLine}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.055} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 16. DEBATE HERO COLUMN — Ref #16 ("LOS JÓVENES / ECHAN / A PEDRO SÁNCHEZ" · 2 Giant Outer Portraits + Towering 3-Tier Central Stack + Solid Crimson Bar)
// ============================================================================

export const DebateHeroColumn: React.FC<{
  topLine: string; // e.g. "LOS JÓVENES" (tall bold white condensed)
  heroWord: string; // e.g. "ECHAN" (COLOSSAL 2x-height centerpiece word!)
  bottomRibbon: string; // e.g. "A PEDRO SÁNCHEZ" (crisp solid broadcast crimson bar underneath!)
  backgroundImage: string; // Moody blurred thematic backdrop (charts, flags, economy, city)
  leftSubjectImage: string; // Giant close-up left speaker pushed to outer left edge
  rightSubjectImage: string; // Giant close-up right speaker pushed to outer right edge
  accentColor?: string; // Default vivid broadcast crimson "#ef1d1d"
  leftScale?: number;
  rightScale?: number;
  font?: VideoFontName; // Default "Oswald" (exact tall condensed broadcast impact!)
}> = ({
  topLine = "LOS JÓVENES",
  heroWord = "ECHAN",
  bottomRibbon = "A PEDRO SÁNCHEZ",
  backgroundImage,
  leftSubjectImage,
  rightSubjectImage,
  accentColor = "#ef1d1d",
  leftScale = 1,
  rightScale = 1,
  font = "Oswald",
}) => {
  const fontFamily = loadVideoFont(font);
  const ribbonFont = loadVideoFont("Montserrat");
  const isCondensed = font === "Oswald" || font === "BebasNeue" || font === "Anton" || font === "BarlowCondensed";
  // Exact full-width 3-tier broadcast lockup (608px wide, x=336..944px): ALL 3 tiers align edge-to-edge and bridge cleanly over both inner shoulders!
  const wFactor = isCondensed ? 1.44 : 1.0;
  const topSize = fitSingleLineFontSize(topLine.toUpperCase(), fontFamily, Math.round(576 * wFactor), 66, 134, 700);
  const heroSize = fitSingleLineFontSize(heroWord.toUpperCase(), fontFamily, Math.round(584 * wFactor), 130, 268, 700);
  const ribbonSize = fitSingleLineFontSize(bottomRibbon.toUpperCase(), ribbonFont, 560, 30, 52, 900);
  const safeL = Math.max(0.75, Math.min(1.22, leftScale));
  const safeR = Math.max(0.75, Math.min(1.22, rightScale));

  // Auto contrast ink on the bottom ribbon bar (white on crimson/blue/dark, black on bright yellow/lime)
  const hex = accentColor.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 239;
  const g = parseInt(hex.slice(2, 4), 16) || 20;
  const b = parseInt(hex.slice(4, 6), 16) || 20;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const ribbonTextColor = lum > 0.64 ? "#090b10" : "#ffffff";

  return (
    <AbsoluteFill style={{ background: "#06080f", overflow: "hidden", fontFamily }}>
      {/* Moody Blurred Thematic Backdrop (markets, flags, newsroom, city) */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scale(1.08)",
            filter: "blur(5px) brightness(0.46) saturate(1.28) contrast(1.18)",
          }}
        />
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background:
              "radial-gradient(ellipse 46% 74% at 50% 42%, rgba(4,6,12,0.78) 0%, rgba(4,6,12,0.38) 62%, rgba(4,6,12,0.72) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* Left Giant Close-Up Portrait — fixed-center anchor locks head center at x=170px (13.3%) regardless of cutout aspect ratio, so eyes stay 100% clear while inner shoulder tucks cleanly behind the red ribbon! */}
      <div
        style={{
          position: "absolute",
          left: -240,
          width: 820,
          bottom: -24,
          height: Math.round(716 * safeL),
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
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
            filter: "contrast(1.07) saturate(1.06) drop-shadow(20px 10px 34px rgba(0,0,0,0.9))",
          }}
        />
      </div>

      {/* Right Giant Close-Up Portrait — exact mirrored fixed-center anchor locks head center at x=1110px (86.7%) regardless of aspect ratio! */}
      <div
        style={{
          position: "absolute",
          right: -240,
          width: 820,
          bottom: -24,
          height: Math.round(716 * safeR),
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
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
            filter: "contrast(1.07) saturate(1.06) drop-shadow(-20px 10px 34px rgba(0,0,0,0.9))",
          }}
        />
      </div>

      {/* Towering 3-Tier Edge-to-Edge Central Broadcast Stack (zIndex: 10 — bridges boldly OVER both speakers' inner shoulders!) */}
      <div
        style={{
          position: "absolute",
          left: 334,
          right: 334,
          top: 30,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: topSize,
            fontWeight: 700,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "0.005em",
            lineHeight: 0.92,
            whiteSpace: "nowrap",
            transform: "scaleY(1.08)",
            transformOrigin: "center top",
            textShadow: "0 10px 30px rgba(0,0,0,0.96), 0 3px 8px rgba(0,0,0,0.96)",
          }}
        >
          {topLine}
        </span>

        <span
          style={{
            fontFamily,
            fontSize: heroSize,
            fontWeight: 700,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.015em",
            lineHeight: 0.84,
            marginTop: 14,
            whiteSpace: "nowrap",
            transform: "scaleY(1.06)",
            transformOrigin: "center top",
            textShadow: "0 14px 36px rgba(0,0,0,0.98), 0 4px 10px rgba(0,0,0,0.96)",
          }}
        >
          {heroWord}
        </span>

        <div
          style={{
            marginTop: 28,
            width: "100%",
            background: accentColor,
            padding: "11px 20px 13px",
            borderRadius: 4,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            boxShadow: "0 14px 38px rgba(0,0,0,0.88)",
          }}
        >
          <span
            style={{
              fontFamily: ribbonFont,
              fontSize: ribbonSize,
              fontWeight: 900,
              color: ribbonTextColor,
              textTransform: "uppercase",
              letterSpacing: "-0.015em",
              lineHeight: 1,
              whiteSpace: "nowrap",
            }}
          >
            {bottomRibbon}
          </span>
        </div>
      </div>

      {/* Subtle bottom grounding gradient */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 8,
          pointerEvents: "none",
          background: "linear-gradient(to top, rgba(4,6,12,0.65) 0%, transparent 16%)",
        }}
      />

      <FilmGrainOverlay opacity={0.05} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 17. PODCAST STACKED BARS — Ref #17 ("¡Olvida / tu logo y / céntrate / aquí!" · 2 Macro Close-Ups + 4 Individual Black/Vermilion Label Bars)
// ============================================================================

export const PodcastStackedBars: React.FC<{
  lines: string[]; // 2–3 short sentence-case lines, each in its own razor-sharp black bar!
  accentLine: string; // Final punch bar in vivid vermilion/accent color (e.g. "aquí!")
  backgroundImage: string; // Blurred warm-dark studio bokeh backdrop
  leftSubjectImage: string; // Extreme close-up left speaker
  rightSubjectImage: string; // Extreme close-up right speaker
  accentColor?: string; // Default vivid vermilion-orange "#ef4423"
  leftScale?: number;
  rightScale?: number;
  font?: VideoFontName; // Default "Montserrat" (exact bold geometric sentence-case!)
}> = ({
  lines = ["¡Olvida", "tu logo y", "céntrate"],
  accentLine = "aquí!",
  backgroundImage,
  leftSubjectImage,
  rightSubjectImage,
  accentColor = "#ef4423",
  leftScale = 1,
  rightScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const cleanLines = (lines || []).map((l) => l.trim()).filter(Boolean).slice(0, 3);
  const allBarTexts = [...cleanLines, accentLine].filter(Boolean);
  const longest = allBarTexts.reduce((a, b) => (b.length > a.length ? b : a), "");

  // Shared crisp size so all 4 individual stacked label bars feel unified & bold across x=350..930px!
  const fontSize = fitSingleLineFontSize(longest, fontFamily, 495, 58, 92, 800);
  const safeL = Math.max(0.75, Math.min(1.22, leftScale));
  const safeR = Math.max(0.75, Math.min(1.22, rightScale));

  // Auto contrast ink on the bottom accent bar (white on vermilion/red/blue/dark, black on bright yellow/lime)
  const hex = accentColor.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 239;
  const g = parseInt(hex.slice(2, 4), 16) || 68;
  const b = parseInt(hex.slice(4, 6), 16) || 35;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const accentInk = lum > 0.64 ? "#090b10" : "#ffffff";

  return (
    <AbsoluteFill style={{ background: "#0b0d10", overflow: "hidden", fontFamily }}>
      {/* Softly Blurred Warm-Dark Studio Room Bokeh */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scale(1.08)",
            filter: "blur(8px) brightness(0.56) saturate(1.1) contrast(1.12)",
          }}
        />
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background:
              "radial-gradient(ellipse 68% 72% at 50% 50%, rgba(8,10,12,0.18) 0%, rgba(6,8,10,0.58) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* Left Extreme Close-Up Speaker — fixed-center anchor locks face at x=165px (12.9%) for dramatic macro presence! */}
      <div
        style={{
          position: "absolute",
          left: -255,
          width: 840,
          bottom: -36,
          height: Math.round(746 * safeL),
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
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
            filter: "contrast(1.08) saturate(1.06) drop-shadow(20px 10px 34px rgba(0,0,0,0.78))",
          }}
        />
      </div>

      {/* Right Extreme Close-Up Speaker — mirrored fixed-center anchor locks face at x=1115px (87.1%)! */}
      <div
        style={{
          position: "absolute",
          right: -255,
          width: 840,
          bottom: -36,
          height: Math.round(746 * safeR),
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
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
            filter: "contrast(1.08) saturate(1.06) drop-shadow(-20px 10px 34px rgba(0,0,0,0.78))",
          }}
        />
      </div>

      {/* Center Column of Individual Razor-Sharp Black Label Bars + Final Vermilion Punch Bar */}
      <div
        style={{
          position: "absolute",
          left: 340,
          right: 340,
          top: "50%",
          transform: "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
          zIndex: 10,
        }}
      >
        {cleanLines.map((ln, idx) => (
          <div
            key={idx}
            style={{
              background: "#000000",
              padding: "6px 26px 10px",
              borderRadius: 0,
              boxShadow: "0 12px 30px rgba(0,0,0,0.62)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontFamily,
                fontSize,
                fontWeight: 800,
                color: "#ffffff",
                letterSpacing: "-0.025em",
                lineHeight: 1.02,
                whiteSpace: "nowrap",
              }}
            >
              {ln}
            </span>
          </div>
        ))}

        {accentLine && (
          <div
            style={{
              background: accentColor,
              padding: "6px 28px 11px",
              borderRadius: 0,
              boxShadow: "0 14px 34px rgba(0,0,0,0.68)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontFamily,
                fontSize,
                fontWeight: 800,
                color: accentInk,
                letterSpacing: "-0.025em",
                lineHeight: 1.02,
                whiteSpace: "nowrap",
              }}
            >
              {accentLine}
            </span>
          </div>
        )}
      </div>

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 18. NARRATOR BIO SEPIA — Ref #18 ("LA HISTORIA DE / LOUIS VUITTON" · Sepia Archival Collage + Modern Left Host + Vintage Right Subject + Bottom Gold Title)
// ============================================================================

export const NarratorBioSepia: React.FC<{
  prefixText?: string; // Default "LA HISTORIA DE" (crisp white uppercase)
  brandName: string; // e.g. "LOUIS VUITTON" (luminous champagne-gold uppercase with soft bloom!)
  leftSubjectImage: string; // Modern sharp foreground narrator / host on the left
  rightSubjectImage: string; // Historical / biographical protagonist woven into center-right
  backgroundImage: string; // Archival historical backdrop photo (sepia collage)
  rightBackgroundImage?: string; // Optional 2nd archival photo seamlessly feathered on the right
  accentColor?: string; // Default luminous champagne-gold "#fde047"
  leftScale?: number;
  rightScale?: number;
  font?: VideoFontName; // Default "Montserrat" (exact bold documentary geometric uppercase!)
}> = ({
  prefixText = "LA HISTORIA DE",
  brandName = "LOUIS VUITTON",
  leftSubjectImage,
  rightSubjectImage,
  backgroundImage,
  rightBackgroundImage,
  accentColor = "#fde047",
  leftScale = 1,
  rightScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const prefixSize = fitSingleLineFontSize(prefixText.toUpperCase(), fontFamily, 780, 42, 62, 900);
  const brandSize = fitSingleLineFontSize(brandName.toUpperCase(), fontFamily, 870, 62, 102, 900);
  const safeL = Math.max(0.75, Math.min(1.22, leftScale));
  const safeR = Math.max(0.75, Math.min(1.22, rightScale));
  const isGold =
    accentColor.toLowerCase() === "#fde047" ||
    accentColor.toLowerCase() === "#facc15" ||
    accentColor.toLowerCase() === "#fdee00";

  return (
    <AbsoluteFill style={{ background: "#14100a", overflow: "hidden", fontFamily }}>
      {/* Warm Aged Sepia Archival Backdrop (supports 1 or 2 seamlessly blended historical photos!) */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: rightBackgroundImage ? "64%" : "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 32%",
            filter: "sepia(0.82) brightness(0.48) contrast(1.14) saturate(0.85)",
          }}
        />
        {rightBackgroundImage && (
          <div
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              width: "58%",
              height: "100%",
              overflow: "hidden",
              WebkitMaskImage: "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.95) 26%, rgba(0,0,0,1) 100%)",
              maskImage: "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.95) 26%, rgba(0,0,0,1) 100%)",
            }}
          >
            <Img
              src={rightBackgroundImage}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 32%",
                filter: "sepia(0.82) brightness(0.46) contrast(1.16) saturate(0.85)",
              }}
            />
          </div>
        )}
        {/* Warm sepia atmosphere & deep dark edges */}
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background:
              "linear-gradient(96deg, rgba(16,12,7,0.78) 0%, rgba(42,30,14,0.28) 38%, rgba(36,26,12,0.34) 72%, rgba(14,10,6,0.76) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* Center-Right Biographical / Historical Subject — warmly integrated into the sepia past (midground zIndex: 5) */}
      <div
        style={{
          position: "absolute",
          left: 420,
          width: 780,
          bottom: -14,
          height: Math.round(672 * safeR),
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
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
            filter:
              "sepia(0.28) contrast(1.10) brightness(0.88) saturate(0.92) drop-shadow(0 14px 36px rgba(0,0,0,0.82))",
          }}
        />
      </div>

      {/* Smooth Bottom Dark Documentary Scrim — melts the lower torso smoothly behind the luminous gold title! */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 6,
          pointerEvents: "none",
          background:
            "linear-gradient(to top, rgba(12,9,5,0.96) 0%, rgba(14,10,6,0.72) 24%, rgba(14,10,6,0.18) 44%, transparent 62%)",
        }}
      />

      {/* Left Foreground Modern Narrator / Host — sharp, crisp, full-color presence (foreground zIndex: 7) */}
      <div
        style={{
          position: "absolute",
          left: -176,
          width: 820,
          bottom: -14,
          height: Math.round(690 * safeL),
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
          zIndex: 7,
        }}
      >
        <Img
          src={leftSubjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "contrast(1.06) saturate(1.04) drop-shadow(20px 10px 32px rgba(0,0,0,0.85))",
          }}
        />
      </div>

      {/* Bottom-Right Prestigious 2-Line Documentary Title (White Prefix + Luminous Champagne-Gold Brand Name!) */}
      <div
        style={{
          position: "absolute",
          left: 344,
          right: 36,
          bottom: 24,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          zIndex: 10,
        }}
      >
        {prefixText && (
          <span
            style={{
              fontFamily,
              fontSize: prefixSize,
              fontWeight: 900,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "0.02em",
              lineHeight: 0.98,
              whiteSpace: "nowrap",
              textShadow: "0 6px 22px rgba(0,0,0,0.96), 0 2px 6px rgba(0,0,0,0.95)",
            }}
          >
            {prefixText}
          </span>
        )}

        <span
          style={{
            fontFamily,
            fontSize: brandSize,
            fontWeight: 900,
            textTransform: "uppercase",
            letterSpacing: "-0.015em",
            lineHeight: 0.96,
            marginTop: 2,
            whiteSpace: "nowrap",
            ...(isGold
              ? {
                  backgroundImage: "linear-gradient(180deg, #fffbeb 0%, #fef08a 42%, #facc15 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  filter:
                    "drop-shadow(0 0 26px rgba(250,204,21,0.48)) drop-shadow(0 8px 24px rgba(0,0,0,0.96))",
                }
              : {
                  color: accentColor,
                  textShadow: `0 0 26px ${accentColor}77, 0 8px 24px rgba(0,0,0,0.96)`,
                }),
          }}
        >
          {brandName}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.07} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 19. FOUNDER TRAGEDY STONE — Ref #19 ("MURIÓ POBRE Y OLVIDADO · CHEVROLET" · Dark Stone Grunge + B&W Golden-Backlit Founder + Giant Logo + Glowing Brand Wordmark)
// ============================================================================

export const FounderTragedyStone: React.FC<{
  headline: string; // e.g. "MURIÓ POBRE Y OLVIDADO" (massive full-width white curiosity headline)
  subjectImage: string; // Archival B&W founder portrait on the left with warm golden rim backlight
  logoImage: string; // Giant official brand logo on the right
  brandName?: string; // Optional wide-tracked glowing wordmark under the logo (e.g. "CHEVROLET")
  backgroundImage?: string; // Optional custom stone/grunge texture
  accentColor?: string; // Default warm golden rim & wordmark glow "#facc15"
  subjectScale?: number;
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "MURIÓ POBRE Y OLVIDADO",
  subjectImage,
  logoImage,
  brandName,
  backgroundImage,
  accentColor = "#facc15",
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const titleSize = fitSingleLineFontSize(headline.toUpperCase(), fontFamily, 1180, 48, 92, 900);
  const wordmarkSize = brandName
    ? fitSingleLineFontSize(brandName.toUpperCase(), fontFamily, 560, 42, 74, 900)
    : 0;
  const safeScale = Math.max(0.75, Math.min(1.22, subjectScale));
  const subjH = Math.round(615 * safeScale);

  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse 74% 72% at 54% 52%, #343942 0%, #1d2026 52%, #0a0b0e 88%, #040507 100%)",
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* Procedural Rough Dark Stone / Concrete Grunge Wall Texture */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 1, opacity: 0.62, mixBlendMode: "overlay", pointerEvents: "none" }}
      >
        <defs>
          <filter id="stoneConcreteGrunge" x="0%" y="0%" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="5" seed="23" result="rock" />
            <feColorMatrix in="rock" type="saturate" values="0" result="rockGray" />
            <feColorMatrix
              in="rockGray"
              type="matrix"
              values="2.1 0 0 0 -0.48  0 2.1 0 0 -0.48  0 0 2.1 0 -0.48  0 0 0 1 0"
              result="rockHi"
            />
            <feTurbulence type="turbulence" baseFrequency="0.14" numOctaves="3" seed="61" result="speckleRaw" />
            <feColorMatrix in="speckleRaw" type="saturate" values="0" result="speckle" />
            <feBlend in="rockHi" in2="speckle" mode="multiply" />
          </filter>
        </defs>
        <rect width="1280" height="720" filter="url(#stoneConcreteGrunge)" />
      </svg>

      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 2 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.34,
              mixBlendMode: "multiply",
              filter: "grayscale(1) contrast(1.45)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Deep Perimeter Stone Vignette + Top Scrim Behind Headline */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 3,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 68% 66% at 54% 52%, transparent 32%, rgba(4,5,7,0.82) 100%), linear-gradient(180deg, rgba(4,5,7,0.72) 0%, transparent 24%)",
        }}
      />

      {/* Left Archival B&W Founder Cutout with Warm Golden Rim Backlight (exact Louis Chevrolet style!) */}
      <div
        style={{
          position: "absolute",
          left: -176,
          width: 800,
          bottom: -14,
          height: subjH,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: `grayscale(1) contrast(1.22) brightness(1.02) drop-shadow(0 0 14px ${accentColor}cc) drop-shadow(0 0 34px ${accentColor}58) drop-shadow(14px 10px 26px rgba(0,0,0,0.88))`,
          }}
        />
      </div>

      {/* Right Giant Illuminated Brand Logo + Wide Tracked Glowing Wordmark Underneath */}
      <div
        style={{
          position: "absolute",
          left: 486,
          right: 44,
          top: 176,
          bottom: 52,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 24,
          zIndex: 7,
        }}
      >
        <div
          style={{
            width: "100%",
            height: brandName ? 310 : 410,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            filter: `drop-shadow(0 0 28px ${accentColor}66) drop-shadow(0 18px 34px rgba(0,0,0,0.88))`,
          }}
        >
          <Img
            src={logoImage}
            style={{
              maxWidth: "92%",
              maxHeight: "100%",
              objectFit: "contain",
              display: "block",
            }}
          />
        </div>

        {brandName && (
          <span
            style={{
              fontFamily,
              fontSize: wordmarkSize,
              fontWeight: 900,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "0.14em",
              lineHeight: 1,
              whiteSpace: "nowrap",
              textShadow: `0 0 14px ${accentColor}dd, 0 0 34px ${accentColor}78, 0 6px 20px rgba(0,0,0,0.95)`,
            }}
          >
            {brandName}
          </span>
        )}
      </div>

      {/* Top Full-Width Massive Crisp White Curiosity Headline */}
      <div
        style={{
          position: "absolute",
          top: 22,
          left: 32,
          right: 32,
          display: "flex",
          justifyContent: "center",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.025em",
            lineHeight: 0.98,
            whiteSpace: "nowrap",
            textShadow: "0 8px 26px rgba(0,0,0,0.96), 0 2px 6px rgba(0,0,0,0.96)",
          }}
        >
          {headline}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.085} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 20. DOCUMENTARY EPIC CENTER — Ref #20 ("| DOCUMENTAL COMPLETO" · Centered Towering Hero + Epic Scenic/Prop Montage + Bottom-Left Orange Bar Lockup)
// ============================================================================

export const DocumentaryEpicCenter: React.FC<{
  topLine: string; // e.g. "DOCUMENTAL" (bold white uppercase, left-aligned)
  bottomLine: string; // e.g. "COMPLETO" (second bold white uppercase line)
  subjectImage: string; // Towering centered protagonist portrait (head near top, full shoulders at bottom)
  backgroundImage: string; // Vibrant epic backdrop (sky, gold, empire, city, nature)
  rightPropImage?: string; // Optional right-side iconic prop/vehicle/product cutout or photo
  leftPropImage?: string; // Optional left-side secondary scene/landmark smoothly feathered
  accentColor?: string; // Default vivid documentary amber-orange "#f59e0b"
  subjectScale?: number;
  font?: VideoFontName; // Default "Montserrat" (exact bold documentary geometric uppercase!)
}> = ({
  topLine = "DOCUMENTAL",
  bottomLine = "COMPLETO",
  subjectImage,
  backgroundImage,
  rightPropImage,
  leftPropImage,
  accentColor = "#f59e0b",
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const longest = topLine.length >= bottomLine.length ? topLine : bottomLine;
  const titleSize = fitSingleLineFontSize(longest.toUpperCase(), fontFamily, 690, 58, 94, 900);
  const safeScale = Math.max(0.75, Math.min(1.25, subjectScale));
  const subjH = Math.round(706 * safeScale);

  return (
    <AbsoluteFill style={{ background: "#0b1320", overflow: "hidden", fontFamily }}>
      {/* Vibrant Epic Scenic / Empire Backdrop (keeps sky & details bright and cinematic!) */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center center",
            filter: "contrast(1.10) saturate(1.18) brightness(0.96)",
          }}
        />
      </AbsoluteFill>

      {/* Optional Left Secondary Landmark / Scene feathered organically into the left third */}
      {leftPropImage && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "44%",
            height: "88%",
            zIndex: 2,
            overflow: "hidden",
            WebkitMaskImage:
              "linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 55%, transparent 100%)",
            maskImage:
              "linear-gradient(to right, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 55%, transparent 100%)",
          }}
        >
          <Img
            src={leftPropImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              filter: "contrast(1.12) saturate(1.16)",
            }}
          />
        </div>
      )}

      {/* Optional Right Midground Iconic Prop / Vehicle / Landmark (tucks cleanly behind hero's right shoulder!) */}
      {rightPropImage && (
        <div
          style={{
            position: "absolute",
            right: -12,
            bottom: 84,
            width: 500,
            height: 340,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "flex-end",
            zIndex: 4,
            filter: "drop-shadow(-14px 18px 28px rgba(0,0,0,0.72))",
          }}
        >
          <Img
            src={rightPropImage}
            style={{
              maxWidth: "100%",
              maxHeight: "100%",
              objectFit: "contain",
              borderRadius: 10,
              display: "block",
              filter: "contrast(1.10) saturate(1.08)",
            }}
          />
        </div>
      )}

      {/* Towering Centered Hero Protagonist Portrait (fills the visual heart of the frame!) */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
          bottom: -16,
          height: subjH,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "contrast(1.08) saturate(1.06) drop-shadow(0 18px 38px rgba(0,0,0,0.76))",
          }}
        />
      </div>

      {/* Targeted Bottom-Left & Bottom Grounding Scrim (keeps sky bright while making bottom-left title razor-sharp!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 7,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 56% 42% at 24% 86%, rgba(6,8,12,0.88) 0%, rgba(6,8,12,0.45) 56%, transparent 100%), linear-gradient(to top, rgba(6,8,12,0.82) 0%, rgba(6,8,12,0.22) 22%, transparent 40%)",
        }}
      />

      {/* Signature Bottom-Left Vertical Amber Accent Bar + Bold 2-Line Documentary Title */}
      <div
        style={{
          position: "absolute",
          left: 52,
          bottom: 44,
          display: "flex",
          flexDirection: "row",
          alignItems: "stretch",
          gap: 24,
          zIndex: 10,
        }}
      >
        {/* Crisp Vertical Accent Bar matching exact 2-line height */}
        <div
          style={{
            width: 24,
            background: accentColor,
            borderRadius: 2,
            boxShadow: "0 8px 26px rgba(0,0,0,0.82)",
            flexShrink: 0,
          }}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: titleSize,
              fontWeight: 900,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "-0.02em",
              lineHeight: 0.94,
              whiteSpace: "nowrap",
              textShadow: "0 8px 26px rgba(0,0,0,0.95), 0 2px 6px rgba(0,0,0,0.95)",
            }}
          >
            {topLine}
          </span>
          {bottomLine && (
            <span
              style={{
                fontFamily,
                fontSize: titleSize,
                fontWeight: 900,
                color: "#ffffff",
                textTransform: "uppercase",
                letterSpacing: "-0.02em",
                lineHeight: 0.96,
                marginTop: 2,
                whiteSpace: "nowrap",
                textShadow: "0 8px 26px rgba(0,0,0,0.95), 0 2px 6px rgba(0,0,0,0.95)",
              }}
            >
              {bottomLine}
            </span>
          )}
        </div>
      </div>

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 21. DUAL WORLD EMPIRE HOOK — Ref #21 ("ELON MUSK: / ¿CÓMO SE HIZO TAN / J*DIDAMENTE RICO?" · 2 Colliding Worlds + Centered Hero + Hand-Drawn Red Circle + 3-Line White/Yellow Hook)
// ============================================================================

export const DualWorldEmpireHook: React.FC<{
  topLine: string; // e.g. "ELON MUSK:" (chunky bold white uppercase)
  bottomLine1: string; // e.g. "¿CÓMO SE HIZO TAN" (chunky bold vivid yellow uppercase)
  bottomLine2?: string; // e.g. "J*DIDAMENTE RICO?" (optional 2nd vivid yellow line)
  subjectImage: string; // Centered hero portrait (head near top, shoulders anchored at bottom)
  backgroundImage: string; // Left world / empire scene (e.g. Tesla / showroom / office)
  rightBackgroundImage?: string; // Right world / empire scene (e.g. SpaceX / rocket / second venture)
  accentColor?: string; // Default vivid electric yellow "#fdee00"
  showRedCircle?: boolean; // Default true — organic hand-drawn red curiosity circle on right third!
  subjectScale?: number;
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  topLine = "ELON MUSK:",
  bottomLine1 = "¿CÓMO SE HIZO TAN",
  bottomLine2 = "MULTIMILLONARIO?",
  subjectImage,
  backgroundImage,
  rightBackgroundImage,
  accentColor = "#fdee00",
  showRedCircle = true,
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const yellowLines = [bottomLine1, bottomLine2].filter((s): s is string => Boolean(s && s.trim()));
  const longestYellow = yellowLines.reduce((a, b) => (b.length > a.length ? b : a), "");

  const topSize = fitSingleLineFontSize(topLine.toUpperCase(), fontFamily, 820, 56, 82, 900);
  const yellowSize = fitSingleLineFontSize(longestYellow.toUpperCase(), fontFamily, 1080, 52, 82, 900);
  const safeScale = Math.max(0.75, Math.min(1.25, subjectScale));
  const subjH = Math.round(692 * safeScale);

  return (
    <AbsoluteFill style={{ background: "#07090d", overflow: "hidden", fontFamily }}>
      {/* Dual-World Seamless Split Backdrop (Left Empire + Right Empire colliding behind the centered hero!) */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        <Img
          src={backgroundImage}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: rightBackgroundImage ? "58%" : "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center center",
            filter: "contrast(1.12) saturate(1.18) brightness(0.92)",
          }}
        />

        {rightBackgroundImage && (
          <div
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              width: "58%",
              height: "100%",
              overflow: "hidden",
              WebkitMaskImage:
                "linear-gradient(to right, transparent 0%, rgba(0,0,0,1) 20%, rgba(0,0,0,1) 100%)",
              maskImage:
                "linear-gradient(to right, transparent 0%, rgba(0,0,0,1) 20%, rgba(0,0,0,1) 100%)",
            }}
          >
            <Img
              src={rightBackgroundImage}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center center",
                filter: "contrast(1.14) saturate(1.20) brightness(0.94)",
              }}
            />
          </div>
        )}
      </AbsoluteFill>

      {/* Organic Hand-Drawn Vivid Red Curiosity Circle on Right Focal Zone (optional!) */}
      {showRedCircle && (
        <svg
          data-layout-ignore="true"
          width="270"
          height="335"
          viewBox="0 0 270 335"
          style={{
            position: "absolute",
            right: 26,
            top: 66,
            zIndex: 4,
            pointerEvents: "none",
            filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.72))",
          }}
        >
          <path
            d="M 152 18 C 228 24, 258 106, 248 188 C 238 274, 182 322, 114 316 C 42 310, 14 232, 22 146 C 30 62, 92 14, 174 26"
            fill="none"
            stroke="#e11d1d"
            strokeWidth="12"
            strokeLinecap="round"
          />
        </svg>
      )}

      {/* Centered Dominant Hero Portrait */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
          bottom: -14,
          height: subjH,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        <Img
          src={subjectImage}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            display: "block",
            filter: "contrast(1.07) saturate(1.06) drop-shadow(0 18px 40px rgba(0,0,0,0.88))",
          }}
        />
      </div>

      {/* Smooth Lower Dark Scrim Guaranteeing 100% Crisp Legibility on the 3-Line Curiosity Hook */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 7,
          pointerEvents: "none",
          background:
            "linear-gradient(to top, rgba(4,5,8,0.96) 0%, rgba(4,5,8,0.78) 28%, rgba(4,5,8,0.22) 48%, transparent 62%)",
        }}
      />

      {/* Centered Bottom 3-Line High-CTR Curiosity Hook (White Top + Vivid Electric Yellow Bottom!) */}
      <div
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          bottom: 22,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: topSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.025em",
            lineHeight: 0.96,
            whiteSpace: "nowrap",
            paintOrder: "stroke fill",
            WebkitTextStroke: "8px rgba(0,0,0,0.92)",
            textShadow: "0 8px 24px rgba(0,0,0,0.96)",
          }}
        >
          {topLine}
        </span>

        {yellowLines.map((ln, idx) => (
          <span
            key={idx}
            style={{
              fontFamily,
              fontSize: yellowSize,
              fontWeight: 900,
              color: accentColor,
              textTransform: "uppercase",
              letterSpacing: "-0.025em",
              lineHeight: 0.96,
              marginTop: idx === 0 ? 4 : 2,
              whiteSpace: "nowrap",
              paintOrder: "stroke fill",
              WebkitTextStroke: "8px rgba(0,0,0,0.94)",
              textShadow: "0 8px 26px rgba(0,0,0,0.98)",
            }}
          >
            {ln}
          </span>
        ))}
      </div>

      <FilmGrainOverlay opacity={0.05} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 22. BRAND LIQUID EMBLEM — Ref #22 ("LA HISTORIA DE / SPOTIFY" · Marbled Liquid Acrylic Paint Swirl + Giant Centered Emblem Emerging Through Wet Paint + Clean Bottom White Title)
// ============================================================================

export const BrandLiquidEmblem: React.FC<{
  prefixText?: string; // Default "LA HISTORIA DE" (sleek white uppercase)
  brandName: string; // e.g. "SPOTIFY" / "WHATSAPP" (massive bold white uppercase)
  logoImage: string; // Official brand emblem PNG emerging through the liquid paint!
  accentColor?: string; // Vibrant brand paint color (default vivid emerald "#16c64f")
  backgroundImage?: string; // Optional custom liquid texture blended into brand paint
  logoScale?: number; // 0.75..1.35 (default 1)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  prefixText = "LA HISTORIA DE",
  brandName = "SPOTIFY",
  logoImage,
  accentColor = "#16c64f",
  backgroundImage,
  logoScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const prefixSize = fitSingleLineFontSize(prefixText.toUpperCase(), fontFamily, 820, 40, 62, 700);
  const brandSize = fitSingleLineFontSize(brandName.toUpperCase(), fontFamily, 1020, 74, 138, 900);
  const safeLogoScale = Math.max(0.75, Math.min(1.35, logoScale));
  const emblemBox = Math.round(545 * safeLogoScale);

  // Derive rich luminous & deep emerald/brand liquid acrylic paint tones from accentColor
  const hex = accentColor.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 22;
  const g = parseInt(hex.slice(2, 4), 16) || 198;
  const b = parseInt(hex.slice(4, 6), 16) || 79;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const deepPaint = `rgb(${clamp(r * 0.24)}, ${clamp(g * 0.24)}, ${clamp(b * 0.24)})`;
  const darkPaint = `rgb(${clamp(r * 0.52)}, ${clamp(g * 0.52)}, ${clamp(b * 0.52)})`;
  const midPaint = `rgb(${clamp(r * 0.78)}, ${clamp(g * 0.78)}, ${clamp(b * 0.78)})`;
  const brightPaint = `rgb(${clamp(r + (255 - r) * 0.26)}, ${clamp(g + (255 - g) * 0.26)}, ${clamp(b + (255 - b) * 0.26)})`;
  const highlightPaint = `rgb(${clamp(r + (255 - r) * 0.44)}, ${clamp(g + (255 - g) * 0.44)}, ${clamp(b + (255 - b) * 0.44)})`;

  return (
    <AbsoluteFill
      style={{
        background: midPaint,
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* LAYER 1: Silky Glossy Liquid Acrylic Swirl Backdrop (smooth continuous gradients + low-octave fluid warp = ZERO camo edges!) */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 1, pointerEvents: "none" }}
      >
        <defs>
          <filter id="liquidAcrylicMarbleBg" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.0042 0.0068" numOctaves="2" seed="14" result="flow" />
            <feDisplacementMap in="SourceGraphic" in2="flow" scale="250" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <linearGradient id="silkyAcrylicBands" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={brightPaint} />
            <stop offset="10%" stopColor={darkPaint} />
            <stop offset="19%" stopColor={accentColor} />
            <stop offset="28%" stopColor={highlightPaint} />
            <stop offset="37%" stopColor={deepPaint} />
            <stop offset="47%" stopColor={accentColor} />
            <stop offset="56%" stopColor={brightPaint} />
            <stop offset="65%" stopColor={darkPaint} />
            <stop offset="75%" stopColor={accentColor} />
            <stop offset="84%" stopColor={highlightPaint} />
            <stop offset="93%" stopColor={deepPaint} />
            <stop offset="100%" stopColor={midPaint} />
          </linearGradient>
        </defs>
        <g filter="url(#liquidAcrylicMarbleBg)">
          <rect x="-260" y="-260" width="1800" height="1240" fill="url(#silkyAcrylicBands)" />
        </g>
      </svg>

      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 2 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.28,
              mixBlendMode: "overlay",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Subtle recessed dark cavity halo directly behind the giant emblem */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 3,
          pointerEvents: "none",
          background:
            "radial-gradient(circle 330px at 50% 34%, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.16) 64%, transparent 100%)",
        }}
      />

      {/* Giant Centered Brand Emblem Emerging Dramatically From the Top-Center */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: -32,
          transform: "translateX(-50%) rotate(-5deg)",
          width: emblemBox,
          height: emblemBox,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 5,
          filter: "drop-shadow(0 30px 44px rgba(0,0,0,0.68))",
        }}
      >
        <Img
          src={logoImage}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
            display: "block",
          }}
        />
      </div>

      {/* LAYER 2: 100% OPAQUE Foreground Marbled Paint Waves Overlapping Left & Lower-Right Rim (physically submerges the emblem in wet acrylic paint!) */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{ position: "absolute", inset: 0, zIndex: 7, pointerEvents: "none" }}
      >
        <defs>
          <filter id="liquidAcrylicMarbleFg" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.0046 0.0072" numOctaves="2" seed="29" result="flowFg" />
            <feDisplacementMap in="SourceGraphic" in2="flowFg" scale="230" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <linearGradient id="silkyAcrylicBandsFg" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor={highlightPaint} />
            <stop offset="14%" stopColor={accentColor} />
            <stop offset="28%" stopColor={darkPaint} />
            <stop offset="42%" stopColor={brightPaint} />
            <stop offset="56%" stopColor={deepPaint} />
            <stop offset="70%" stopColor={accentColor} />
            <stop offset="84%" stopColor={brightPaint} />
            <stop offset="100%" stopColor={darkPaint} />
          </linearGradient>
          <filter id="paintCrestDropShadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="10" dy="14" stdDeviation="16" floodColor="#000000" floodOpacity="0.54" />
          </filter>
          <clipPath id="leftPaintWaveClip">
            <path d="M -20 -20 L 448 -20 C 480 62, 464 150, 404 226 C 344 302, 332 384, 384 474 C 420 536, 356 648, 286 740 L -20 740 Z" />
          </clipPath>
          <clipPath id="rightPaintWaveClip">
            <path d="M 1300 -20 L 1300 740 L 820 740 C 804 590, 846 472, 916 376 C 986 280, 1018 190, 990 -20 Z" />
          </clipPath>
        </defs>

        {/* Left 100% opaque glossy liquid silk wave casting crisp shadow over left edge of logo */}
        <g filter="url(#paintCrestDropShadow)">
          <g clipPath="url(#leftPaintWaveClip)">
            <g filter="url(#liquidAcrylicMarbleFg)">
              <rect x="-260" y="-260" width="1100" height="1240" fill="url(#silkyAcrylicBandsFg)" />
            </g>
            {/* Subtle glossy bright specular crest along the liquid wave lip */}
            <path
              d="M 448 -20 C 480 62, 464 150, 404 226 C 344 302, 332 384, 384 474"
              fill="none"
              stroke={highlightPaint}
              strokeWidth="10"
              opacity="0.6"
            />
          </g>
        </g>

        {/* Right 100% opaque glossy liquid silk wave framing the right side of the emblem */}
        <g filter="url(#paintCrestDropShadow)">
          <g clipPath="url(#rightPaintWaveClip)">
            <g filter="url(#liquidAcrylicMarbleFg)">
              <rect x="520" y="-260" width="1040" height="1240" fill="url(#silkyAcrylicBandsFg)" />
            </g>
          </g>
        </g>
      </svg>

      {/* Smooth Lower Tinted Depth Gradient Behind Bottom Title (razor-crisp contrast on bright emerald!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 8,
          pointerEvents: "none",
          background: `linear-gradient(to top, ${deepPaint}f0 0%, ${darkPaint}a8 22%, transparent 46%)`,
        }}
      />

      {/* Clean Minimalist Centered 2-Line Editorial Brand Title */}
      <div
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          bottom: 22,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          zIndex: 10,
        }}
      >
        {prefixText && (
          <span
            style={{
              fontFamily,
              fontSize: prefixSize,
              fontWeight: 700,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              lineHeight: 1.0,
              whiteSpace: "nowrap",
              textShadow: "0 6px 22px rgba(0,0,0,0.68)",
            }}
          >
            {prefixText}
          </span>
        )}
        <span
          style={{
            fontFamily,
            fontSize: brandSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.02em",
            lineHeight: 0.9,
            marginTop: 4,
            whiteSpace: "nowrap",
            textShadow: "0 10px 30px rgba(0,0,0,0.72)",
          }}
        >
          {brandName}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.035} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 23. EDITORIAL DUOTONE LIVE — Ref #23 ("Platzi LIVE · Cómo prepararte ante una recesión económica" · Duotone Symbolic Photo + Clean Left Brand Mark + Sentence-Case Headline with Inline Colored Word)
// ============================================================================

export const EditorialDuotoneLive: React.FC<{
  headline: string; // e.g. "Cómo prepararte ante una recesión económica" (sentence-case editorial typography!)
  highlightWord?: string; // e.g. "recesión" (colored inline word — ZERO box!)
  backgroundImage: string; // Symbolic photo rendered in crisp cohesive duotone across the right (NO person overlay!)
  brandBadge?: string; // Optional channel/brand name above headline (e.g. "Platzi")
  tagText?: string; // Optional tight tag beside brandBadge (e.g. "LIVE")
  baseColor?: string; // Deep editorial duotone color (default Platzi forest-emerald "#13522b")
  accentColor?: string; // Vivid inline highlight word ink (default luminous acid-lime "#d9eb1e")
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "Cómo prepararte ante una recesión económica",
  highlightWord = "recesión",
  backgroundImage,
  brandBadge,
  tagText,
  baseColor = "#13522b",
  accentColor = "#d9eb1e",
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const cleanHead = (headline || "").trim();
  const charLen = cleanHead.length;
  const fontSize = charLen <= 22 ? 84 : charLen <= 34 ? 76 : charLen <= 46 ? 68 : 60;

  // Derive deep shadow and bright duotone tones from baseColor
  const hex = baseColor.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 19;
  const g = parseInt(hex.slice(2, 4), 16) || 82;
  const b = parseInt(hex.slice(4, 6), 16) || 43;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const deepBase = `rgb(${clamp(r * 0.62)}, ${clamp(g * 0.62)}, ${clamp(b * 0.62)})`;
  const vividBase = `rgb(${clamp(r * 1.45)}, ${clamp(g * 1.45)}, ${clamp(b * 1.45)})`;
  const tagGreen = `rgb(${clamp(r * 1.85)}, ${clamp(g * 1.85)}, ${clamp(b * 1.85)})`;

  // Split headline tokens so highlightWord renders inline in vivid accentColor
  const targetNorm = (highlightWord || "").trim().toLowerCase();
  const words = cleanHead.split(/\s+/).filter(Boolean);

  return (
    <AbsoluteFill style={{ background: deepBase, overflow: "hidden", fontFamily }}>
      {/* Right-Weighted Cohesive Duotone Photographic Background (authentic Economist / Platzi print look!) */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1, background: vividBase }}>
        <Img
          src={backgroundImage}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "76% 48%",
            filter: "grayscale(1) contrast(1.22) brightness(0.95)",
            mixBlendMode: "multiply",
            opacity: 0.92,
          }}
        />
        {/* Subtle luminous brand wash to enrich duotone midtones */}
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            background: `linear-gradient(120deg, ${deepBase} 0%, ${baseColor}cc 36%, ${vividBase}44 74%, ${deepBase}66 100%)`,
          }}
        />
      </AbsoluteFill>

      {/* Smooth Left-to-Right Editorial Reading Zone Scrim (keeps left 54% ultra-clean while full duotone photo shines on right — ZERO person overlay!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background: `linear-gradient(90deg, ${deepBase} 0%, ${deepBase}f2 24%, ${deepBase}c4 44%, ${deepBase}28 66%, transparent 86%)`,
        }}
      />

      {/* Left-Aligned Vertically Centered Editorial Lockup (Optional Brand+Tag Mark + Clean Sentence-Case Headline) */}
      <div
        style={{
          position: "absolute",
          left: 72,
          top: "50%",
          transform: "translateY(-50%)",
          width: 720,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          zIndex: 10,
        }}
      >
        {(brandBadge || tagText) && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              marginBottom: 28,
            }}
          >
            {brandBadge && (
              <span
                style={{
                  fontFamily,
                  fontSize: 42,
                  fontWeight: 700,
                  color: "#ffffff",
                  letterSpacing: "-0.02em",
                  lineHeight: 1,
                }}
              >
                {brandBadge}
              </span>
            )}
            {tagText && (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <div
                  style={{
                    background: tagGreen,
                    padding: "6px 14px",
                    borderRadius: 2,
                    boxShadow: "0 6px 18px rgba(0,0,0,0.32)",
                  }}
                >
                  <span
                    style={{
                      fontFamily,
                      fontSize: 32,
                      fontWeight: 900,
                      color: "#ffffff",
                      letterSpacing: "0.04em",
                      lineHeight: 1,
                      textTransform: "uppercase",
                    }}
                  >
                    {tagText}
                  </span>
                </div>
                {/* Signature tiny editorial geometric pixel accents */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginLeft: 2 }}>
                  <div style={{ width: 14, height: 14, background: accentColor, opacity: 0.92 }} />
                  <div style={{ width: 10, height: 10, background: accentColor, marginLeft: 12, opacity: 0.78 }} />
                </div>
              </div>
            )}
          </div>
        )}

        <div
          style={{
            fontFamily,
            fontSize,
            fontWeight: 800,
            color: "#ffffff",
            lineHeight: 1.08,
            letterSpacing: "-0.025em",
            textShadow: "0 6px 24px rgba(0,0,0,0.45)",
          }}
        >
          {words.map((w, idx) => {
            const cleanToken = w.replace(/[¿?¡!.,;:]/g, "").toLowerCase();
            const isMatch = Boolean(targetNorm) && (cleanToken === targetNorm || targetNorm.split(/\s+/).includes(cleanToken));
            return (
              <React.Fragment key={idx}>
                <span style={{ color: isMatch ? accentColor : "#ffffff" }}>{w}</span>
                {idx < words.length - 1 ? " " : ""}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 24. ENSEMBLE CEO LINEUP — Ref #24 ("Así trabajan los CEOs" · 5-Person / 3-Person Cinematic Depth Pyramid + Dark Architectural Backdrop + Minimalist Top-Left Mark + Clean Sentence-Case Bottom-Left Headline)
// ============================================================================

export const EnsembleCeoLineup: React.FC<{
  headline?: string; // e.g. "Así trabajan los CEOs" (sentence-case editorial typography, auto-balanced to 2 crisp lines!)
  topLine?: string; // Optional explicit line 1 (e.g. "Así trabajan")
  bottomLine?: string; // Optional explicit line 2 (e.g. "los CEOs")
  highlightWord?: string; // Optional accent word tint (defaults to pure white like the reference)
  backgroundImage: string; // Moody dark skyscrapers / corporate skyline / architectural scene
  subjectImage: string; // Center frontmost hero (Layer 3 — largest, sharpest, front-and-center!)
  leftSubjectImage?: string; // Inner-left figure (Layer 2 — mid depth, tucked behind center hero's left shoulder)
  rightSubjectImage?: string; // Inner-right figure (Layer 2 — mid depth, tucked behind center hero's right shoulder)
  farLeftSubjectImage?: string; // Outer far-left figure (Layer 1 — deepest back-left edge)
  farRightSubjectImage?: string; // Outer far-right figure (Layer 1 — deepest back-right edge)
  logoImage?: string; // Optional minimalist top-left brand icon/emblem
  invertLogoToWhite?: boolean; // Default true for crisp white editorial corner mark
  accentColor?: string; // Optional highlight word color (only applied if highlightWord is set)
  subjectScale?: number; // Unified subtle scale multiplier across the ensemble (0.8..1.18)
  backgroundBrightness?: number; // Default 1 (multiplies base moody 0.38 brightness)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "Así trabajan los CEOs",
  topLine,
  bottomLine,
  highlightWord,
  backgroundImage,
  subjectImage,
  leftSubjectImage,
  rightSubjectImage,
  farLeftSubjectImage,
  farRightSubjectImage,
  logoImage,
  invertLogoToWhite = false,
  accentColor = "#98ca3f",
  subjectScale = 1,
  backgroundBrightness = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.18, subjectScale));
  const bgBright = Math.max(0.18, Math.min(0.75, 0.38 * backgroundBrightness));

  // Resolve crisp 2-line editorial sentence-case headline (preserving exact capitalization!)
  let line1 = (topLine || "").trim();
  let line2 = (bottomLine || "").trim();
  if (!line1) {
    const clean = (headline || "Así trabajan los CEOs").trim();
    if (clean.includes("\n")) {
      const parts = clean.split(/\n+/).map((p) => p.trim()).filter(Boolean);
      line1 = parts[0] || clean;
      line2 = parts.slice(1).join(" ");
    } else {
      const tokens = clean.split(/\s+/).filter(Boolean);
      if (tokens.length >= 3) {
        const splitIdx = Math.ceil(tokens.length / 2);
        line1 = tokens.slice(0, splitIdx).join(" ");
        line2 = tokens.slice(splitIdx).join(" ");
      } else {
        line1 = clean;
      }
    }
  }
  const longestLine = line2.length > line1.length ? line2 : line1;
  const titleSize = fitSingleLineFontSize(longestLine, fontFamily, 430, 48, 70, 800);
  const targetNorm = (highlightWord || "").trim().toLowerCase();

  const renderLineTokens = (text: string) => {
    const words = text.split(/\s+/).filter(Boolean);
    return words.map((w, idx) => {
      const cleanToken = w.replace(/[¿?¡!.,;:]/g, "").toLowerCase();
      const isMatch = Boolean(targetNorm) && (cleanToken === targetNorm || targetNorm.split(/\s+/).includes(cleanToken));
      return (
        <React.Fragment key={idx}>
          <span style={{ color: isMatch ? accentColor : "#ffffff" }}>{w}</span>
          {idx < words.length - 1 ? " " : ""}
        </React.Fragment>
      );
    });
  };

  // Detect 5-person vs 3-person pyramid so horizontal rhythm stays balanced either way!
  const hasOuterPair = Boolean(farLeftSubjectImage || farRightSubjectImage);
  const farLeftH = Math.round(552 * safeScale);
  const farRightH = Math.round(548 * safeScale);
  const innerLeftH = Math.round((hasOuterPair ? 580 : 604) * safeScale);
  const innerRightH = Math.round((hasOuterPair ? 576 : 600) * safeScale);
  const centerH = Math.round(644 * safeScale);

  const innerLeftCenterX = hasOuterPair ? 378 : 288;
  const innerRightCenterX = hasOuterPair ? 902 : 992;

  // Helper to anchor each portrait by exact face horizontal center regardless of cutout aspect ratio
  const renderAnchoredPerson = (opts: {
    src: string;
    centerX: number;
    height: number;
    bottom: number;
    zIndex: number;
    filter: string;
    role: string;
  }) => {
    const boxW = 640;
    return (
      <div
        data-layout-role={opts.role}
        style={{
          position: "absolute",
          left: Math.round(opts.centerX - boxW / 2),
          bottom: opts.bottom,
          width: boxW,
          height: opts.height,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
          zIndex: opts.zIndex,
          pointerEvents: "none",
        }}
      >
        <Img
          src={opts.src}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "none",
            objectFit: "contain",
            objectPosition: "bottom center",
            filter: opts.filter,
          }}
        />
      </div>
    );
  };

  return (
    <AbsoluteFill style={{ background: "#080b0f", overflow: "hidden", fontFamily }}>
      {/* Moody Dark Architectural / City Skyline Backdrop */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        {backgroundImage && (
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "50% 40%",
              filter: `grayscale(0.72) contrast(1.22) brightness(${bgBright.toFixed(2)}) blur(1.4px)`,
            }}
          />
        )}
      </AbsoluteFill>

      {/* Atmospheric Mist + Subtle Top-Center Studio Rim Backlight behind the pyramid */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 68% 56% at 50% 26%, rgba(108,118,130,0.28) 0%, rgba(44,52,60,0.14) 48%, rgba(5,7,10,0.78) 100%), linear-gradient(90deg, rgba(4,6,9,0.68) 0%, transparent 18%, transparent 82%, rgba(4,6,9,0.68) 100%)",
        }}
      />

      {/* Layer 1 (Back Row): Outer Far-Left & Far-Right Figures */}
      {farLeftSubjectImage &&
        renderAnchoredPerson({
          src: farLeftSubjectImage,
          centerX: 146,
          height: farLeftH,
          bottom: -14,
          zIndex: 3,
          filter: "brightness(0.76) contrast(1.06) saturate(0.80) drop-shadow(10px 8px 22px rgba(0,0,0,0.80))",
          role: "subject-far-left",
        })}
      {farRightSubjectImage &&
        renderAnchoredPerson({
          src: farRightSubjectImage,
          centerX: 1136,
          height: farRightH,
          bottom: -14,
          zIndex: 3,
          filter: "brightness(0.76) contrast(1.06) saturate(0.80) drop-shadow(-10px 8px 22px rgba(0,0,0,0.80))",
          role: "subject-far-right",
        })}

      {/* Layer 2 (Mid Row): Inner-Left & Inner-Right Figures tucked behind center hero */}
      {leftSubjectImage &&
        renderAnchoredPerson({
          src: leftSubjectImage,
          centerX: innerLeftCenterX,
          height: innerLeftH,
          bottom: -14,
          zIndex: 4,
          filter: "brightness(0.88) contrast(1.07) saturate(0.90) drop-shadow(12px 10px 26px rgba(0,0,0,0.86))",
          role: "subject-left",
        })}
      {rightSubjectImage &&
        renderAnchoredPerson({
          src: rightSubjectImage,
          centerX: innerRightCenterX,
          height: innerRightH,
          bottom: -14,
          zIndex: 4,
          filter: "brightness(0.88) contrast(1.07) saturate(0.90) drop-shadow(-12px 10px 26px rgba(0,0,0,0.86))",
          role: "subject-right",
        })}

      {/* Layer 3 (Frontmost Star): Center Hero anchoring the V-Pyramid */}
      {subjectImage &&
        renderAnchoredPerson({
          src: subjectImage,
          centerX: 640,
          height: centerH,
          bottom: -16,
          zIndex: 6,
          filter: "brightness(1.04) contrast(1.07) saturate(1.05) drop-shadow(0 16px 38px rgba(0,0,0,0.95))",
          role: "subject",
        })}

      {/* Targeted Bottom-Left & Lower-Edge Editorial Shadow Scrim (guarantees razor-sharp white text over any outfit) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 8,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 46% 38% at 18% 86%, rgba(4,6,10,0.90) 0%, rgba(4,6,10,0.58) 54%, transparent 100%), linear-gradient(to top, rgba(4,6,10,0.80) 0%, rgba(4,6,10,0.24) 18%, transparent 34%)",
        }}
      />

      {/* Optional Minimalist Top-Left Brand Emblem */}
      {logoImage && (
        <div
          style={{
            position: "absolute",
            top: 44,
            left: 78,
            zIndex: 10,
            display: "flex",
            alignItems: "center",
          }}
        >
          <Img
            src={logoImage}
            style={{
              height: 60,
              width: "auto",
              maxWidth: 112,
              objectFit: "contain",
              filter: invertLogoToWhite
                ? "brightness(0) invert(1) drop-shadow(0 4px 14px rgba(0,0,0,0.72))"
                : "drop-shadow(0 4px 14px rgba(0,0,0,0.72))",
            }}
          />
        </div>
      )}

      {/* Clean Bottom-Left Editorial Sentence-Case Headline (Overlaps Left Blazers Naturally) */}
      <div
        style={{
          position: "absolute",
          left: 76,
          bottom: 54,
          maxWidth: 580,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 800,
            color: "#ffffff",
            lineHeight: 1.06,
            letterSpacing: "-0.025em",
            whiteSpace: "nowrap",
            textShadow: "0 8px 26px rgba(0,0,0,0.90), 0 2px 6px rgba(0,0,0,0.95)",
          }}
        >
          {renderLineTokens(line1)}
        </span>
        {line2 && (
          <span
            style={{
              fontFamily,
              fontSize: titleSize,
              fontWeight: 800,
              color: "#ffffff",
              lineHeight: 1.06,
              letterSpacing: "-0.025em",
              whiteSpace: "nowrap",
              marginTop: 2,
              textShadow: "0 8px 26px rgba(0,0,0,0.90), 0 2px 6px rgba(0,0,0,0.95)",
            }}
          >
            {renderLineTokens(line2)}
          </span>
        )}
      </div>

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 25. EDITORIAL SPLIT QUESTION — Ref #25 ("¿Nuevo orden mundial?" · Crisp 50/50 Vertical White-Divider Split Backdrop + Centered Expressive Presenter + Minimalist Top-Left Mark + Single-Line Sentence-Case Bottom Headline)
// ============================================================================

export const EditorialSplitQuestion: React.FC<{
  headline: string; // e.g. "¿Nuevo orden mundial?" (single crisp horizontal sentence-case line across lower third!)
  highlightWord?: string; // Optional accent word tint (defaults to pure crisp white like the reference)
  backgroundImage: string; // Left half scene (0%..50%, cool/dramatic crisis or thesis world)
  rightBackgroundImage?: string; // Right half scene (50%..100%, contrasting/warm real-world or antithesis scene)
  subjectImage: string; // Centered narrator/presenter bridging the exact 50/50 split seam
  logoImage?: string; // Optional minimalist top-left brand emblem
  invertLogoToWhite?: boolean; // Default false so logos keep internal contrast; set true for monochrome dark icons
  dividerColor?: string; // Crisp vertical center divider behind the presenter (default pure editorial white "#f5f7fa")
  accentColor?: string; // Optional highlightWord color
  subjectScale?: number; // Default 1 (0.78..1.20)
  backgroundBrightness?: number; // Default 1
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "¿Nuevo orden mundial?",
  highlightWord,
  backgroundImage,
  rightBackgroundImage,
  subjectImage,
  logoImage,
  invertLogoToWhite = false,
  dividerColor = "#f5f7fa",
  accentColor = "#facc15",
  subjectScale = 1,
  backgroundBrightness = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.2, subjectScale));
  const leftBright = Math.max(0.55, Math.min(1.3, 0.92 * backgroundBrightness));
  const rightBright = Math.max(0.55, Math.min(1.3, 0.88 * backgroundBrightness));
  const subjH = Math.round(672 * safeScale);

  const cleanHead = (headline || "¿Nuevo orden mundial?").replace(/\n+/g, " ").trim();
  const titleSize = fitSingleLineFontSize(cleanHead, fontFamily, 1020, 56, 86, 800);
  const targetNorm = (highlightWord || "").trim().toLowerCase();
  const words = cleanHead.split(/\s+/).filter(Boolean);

  return (
    <AbsoluteFill style={{ background: "#080b10", overflow: "hidden", fontFamily }}>
      {/* Crisp 50/50 Split Dual-Scene Background */}
      <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
        {/* Left World (0% .. 50%) — Cool editorial documentary grade */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: rightBackgroundImage ? "50%" : "100%",
            height: "100%",
            overflow: "hidden",
          }}
        >
          {backgroundImage && (
            <Img
              src={backgroundImage}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center center",
                filter: `contrast(1.10) saturate(0.76) brightness(${leftBright.toFixed(2)})`,
              }}
            />
          )}
          <AbsoluteFill
            data-layout-ignore="true"
            style={{
              background:
                "linear-gradient(180deg, rgba(16,38,54,0.18) 0%, rgba(8,20,30,0.26) 100%)",
            }}
          />
        </div>

        {/* Right World (50% .. 100%) — Warm contrasting real-world documentary grade */}
        {rightBackgroundImage && (
          <div
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              width: "50%",
              height: "100%",
              overflow: "hidden",
            }}
          >
            <Img
              src={rightBackgroundImage}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center center",
                filter: `contrast(1.08) saturate(1.06) brightness(${rightBright.toFixed(2)})`,
              }}
            />
            <AbsoluteFill
              data-layout-ignore="true"
              style={{
                background:
                  "linear-gradient(180deg, rgba(14,10,6,0.24) 0%, rgba(10,8,6,0.14) 55%, rgba(6,8,12,0.34) 100%)",
              }}
            />
          </div>
        )}
      </AbsoluteFill>

      {/* Signature Crisp Vertical White Split Divider (sits BEHIND centered presenter!) */}
      {rightBackgroundImage && (
        <div
          data-layout-ignore="true"
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: 14,
            transform: "translateX(-50%)",
            background: dividerColor,
            boxShadow: "0 0 18px rgba(0,0,0,0.45)",
            zIndex: 3,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Subtle Outer Cinema Vignette keeping edges refined */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 4,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 84% 82% at 50% 48%, transparent 56%, rgba(4,6,10,0.48) 100%)",
        }}
      />

      {/* Centered Expressive Narrator / Presenter Bridging Both Halves */}
      {subjectImage && (
        <div
          data-layout-role="subject"
          style={{
            position: "absolute",
            left: 640 - 420,
            bottom: -14,
            width: 840,
            height: subjH,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 6,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              height: "100%",
              width: "auto",
              maxWidth: "none",
              objectFit: "contain",
              objectPosition: "bottom center",
              filter:
                "contrast(1.05) saturate(1.04) drop-shadow(0 16px 36px rgba(0,0,0,0.72))",
            }}
          />
        </div>
      )}

      {/* Focused Bottom Editorial Readability Scrim (keeps faces & scenes bright while making single-line title pop!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 8,
          pointerEvents: "none",
          background:
            "linear-gradient(to top, rgba(4,6,10,0.84) 0%, rgba(4,6,10,0.46) 17%, rgba(4,6,10,0.12) 28%, transparent 40%)",
        }}
      />

      {/* Optional Minimalist Top-Left Brand Emblem */}
      {logoImage && (
        <div
          style={{
            position: "absolute",
            top: 44,
            left: 76,
            zIndex: 10,
            display: "flex",
            alignItems: "center",
          }}
        >
          <Img
            src={logoImage}
            style={{
              height: 60,
              width: "auto",
              maxWidth: 112,
              objectFit: "contain",
              filter: invertLogoToWhite
                ? "brightness(0) invert(1) drop-shadow(0 4px 14px rgba(0,0,0,0.58))"
                : "drop-shadow(0 4px 14px rgba(0,0,0,0.58))",
            }}
          />
        </div>
      )}

      {/* Clean Single-Line Editorial Sentence-Case Question / Statement Across Lower Third */}
      <div
        style={{
          position: "absolute",
          left: 72,
          bottom: 50,
          maxWidth: 1040,
          display: "flex",
          alignItems: "center",
          zIndex: 10,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 800,
            color: "#ffffff",
            lineHeight: 1.04,
            letterSpacing: "-0.025em",
            whiteSpace: "nowrap",
            textShadow: "0 6px 26px rgba(0,0,0,0.92), 0 2px 6px rgba(0,0,0,0.95)",
          }}
        >
          {words.map((w, idx) => {
            const cleanToken = w.replace(/[¿?¡!.,;:]/g, "").toLowerCase();
            const isMatch =
              Boolean(targetNorm) &&
              (cleanToken === targetNorm || targetNorm.split(/\s+/).includes(cleanToken));
            return (
              <React.Fragment key={idx}>
                <span style={{ color: isMatch ? accentColor : "#ffffff" }}>{w}</span>
                {idx < words.length - 1 ? " " : ""}
              </React.Fragment>
            );
          })}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.04} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 26. PODCAST GUEST TRUTH — Ref #26 ("LA DURA VERDAD / QUE NADIE / QUIERE ACEPTAR · Iván Espinosa" · Midnight Studio + Left Symbolic Prop/Scene + 3-Tier Stacked Typography with Sharp Color Ribbon + Guest Name Underline + Macro Right Guest Portrait)
// ============================================================================

export const PodcastGuestTruth: React.FC<{
  topLine: string; // e.g. "LA DURA VERDAD" (bold uppercase white)
  mainLine: string; // e.g. "QUE NADIE" (MASSIVE 1.5x uppercase white)
  bottomRibbon: string; // e.g. "QUIERE ACEPTAR" (uppercase white inside razor-sharp solid cobalt/color ribbon!)
  speakerName?: string; // Optional guest name below ribbon (e.g. "Iván Espinosa") with signature thin accent underline!
  backgroundImage: string; // Symbolic visual placed on left 60% behind the text (e.g. hourglass, map, crisis scene, symbol)
  subjectImage: string; // Authoritative close-up guest portrait on right 42%
  logoImage?: string; // Optional minimalist top-right channel emblem
  invertLogoToWhite?: boolean; // Default false
  accentColor?: string; // Solid ribbon fill color (default electric cobalt blue "#1432d9")
  underlineColor?: string; // Signature thin underline & subtle outer border accent (default luminous lime-yellow "#d9e86a")
  showFrameBorder?: boolean; // Default true — crisp 4px studio accent border like the reference
  subjectScale?: number; // Default 1 (0.78..1.20)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  topLine = "LA DURA VERDAD",
  mainLine = "QUE NADIE",
  bottomRibbon = "QUIERE ACEPTAR",
  speakerName,
  backgroundImage,
  subjectImage,
  logoImage,
  invertLogoToWhite = false,
  accentColor = "#1432d9",
  underlineColor = "#d9e86a",
  showFrameBorder = true,
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.2, subjectScale));
  const subjH = Math.round(712 * safeScale);

  const topClean = (topLine || "LA DURA VERDAD").trim().toUpperCase();
  const mainClean = (mainLine || "QUE NADIE").trim().toUpperCase();
  const ribbonClean = (bottomRibbon || "QUIERE ACEPTAR").trim().toUpperCase();

  // Calibrated 3-tier hierarchy: Line 2 is monumentally bigger (~1.5x) than Line 1 & Line 3!
  const topSize = fitSingleLineFontSize(topClean, fontFamily, 725, 48, 78, 900);
  const mainSize = fitSingleLineFontSize(mainClean, fontFamily, 725, 72, 130, 900);
  const ribbonSize = fitSingleLineFontSize(ribbonClean, fontFamily, 685, 44, 72, 900);

  return (
    <AbsoluteFill style={{ background: "#050c17", overflow: "hidden", fontFamily }}>
      {/* Deep Midnight Navy Studio Atmosphere with Subtle Backlight */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 0,
          background:
            "radial-gradient(ellipse 66% 74% at 62% 42%, #0e2442 0%, #071426 52%, #030811 100%)",
        }}
      />

      {/* Left-Weighted Symbolic Photo / Metaphor Visual (feathered cleanly into dark studio on the right!) */}
      {backgroundImage && (
        <div
          data-layout-role="background"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "66%",
            height: "100%",
            zIndex: 1,
            overflow: "hidden",
            WebkitMaskImage:
              "linear-gradient(90deg, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.90) 62%, rgba(0,0,0,0.35) 84%, transparent 100%)",
            maskImage:
              "linear-gradient(90deg, rgba(0,0,0,0.96) 0%, rgba(0,0,0,0.90) 62%, rgba(0,0,0,0.35) 84%, transparent 100%)",
          }}
        >
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              filter: "contrast(1.12) brightness(0.76) saturate(1.06)",
            }}
          />
        </div>
      )}

      {/* Targeted Mid-Left Text Contrast Cushion (keeps top & bottom of symbolic image clearly visible!) */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 56% 42% at 32% 52%, rgba(3,8,18,0.68) 0%, rgba(3,8,18,0.28) 60%, transparent 100%)",
        }}
      />

      {/* Subtle Cool Studio Rim Glow Behind Right Guest Silhouette */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 3,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse 36% 64% at 78% 42%, rgba(32,92,168,0.32) 0%, transparent 72%)",
        }}
      />

      {/* Right-Side Authoritative Macro Guest Portrait (fixed center anchor on right 38%) */}
      {subjectImage && (
        <div
          data-layout-role="subject"
          style={{
            position: "absolute",
            left: 1015 - 380,
            bottom: -14,
            width: 760,
            height: subjH,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 5,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              height: "100%",
              width: "auto",
              maxWidth: "none",
              objectFit: "contain",
              objectPosition: "bottom center",
              filter:
                "contrast(1.06) saturate(1.04) drop-shadow(-14px 8px 30px rgba(0,0,0,0.82))",
            }}
          />
        </div>
      )}

      {/* Left Monumental 3-Tier Headline Stack + Sharp Ribbon + Optional Guest Name & Underline */}
      <div
        style={{
          position: "absolute",
          left: 56,
          top: "54%",
          transform: "translateY(-50%)",
          maxWidth: 748,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          zIndex: 10,
        }}
      >
        {/* Tier 1: Bold White Uppercase Lead-In */}
        <span
          style={{
            fontFamily,
            fontSize: topSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.02em",
            lineHeight: 0.96,
            whiteSpace: "nowrap",
            textShadow: "0 6px 24px rgba(0,0,0,0.92), 0 2px 6px rgba(0,0,0,0.95)",
          }}
        >
          {topClean}
        </span>

        {/* Tier 2: MASSIVE Punchline Words */}
        <span
          style={{
            fontFamily,
            fontSize: mainSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.025em",
            lineHeight: 0.92,
            marginTop: 4,
            whiteSpace: "nowrap",
            textShadow: "0 8px 28px rgba(0,0,0,0.94), 0 2px 6px rgba(0,0,0,0.96)",
          }}
        >
          {mainClean}
        </span>

        {/* Tier 3: Razor-Sharp Solid Color Ribbon (ZERO pill rounding!) */}
        <div
          style={{
            marginTop: 10,
            marginLeft: -8,
            background: accentColor,
            padding: "8px 22px 10px 18px",
            borderRadius: 0,
            boxShadow: "0 10px 28px rgba(0,0,0,0.72)",
            display: "inline-flex",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: ribbonSize,
              fontWeight: 900,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "-0.015em",
              lineHeight: 0.98,
              whiteSpace: "nowrap",
            }}
          >
            {ribbonClean}
          </span>
        </div>

        {/* Optional Guest Name + Signature Thin Luminous Accent Underline */}
        {speakerName && speakerName.trim() && (
          <div
            style={{
              marginTop: 26,
              display: "inline-flex",
              flexDirection: "column",
              alignItems: "flex-start",
            }}
          >
            <span
              style={{
                fontFamily,
                fontSize: 44,
                fontWeight: 700,
                color: "#ffffff",
                letterSpacing: "-0.015em",
                lineHeight: 1.08,
                whiteSpace: "nowrap",
                textShadow: "0 5px 18px rgba(0,0,0,0.95)",
              }}
            >
              {speakerName.trim()}
            </span>
            <div
              style={{
                marginTop: 7,
                width: "100%",
                height: 8,
                borderRadius: 4,
                background: underlineColor,
                boxShadow: "0 3px 14px rgba(0,0,0,0.72)",
              }}
            />
          </div>
        )}
      </div>

      {/* Optional Minimalist Top-Right Channel Mark */}
      {logoImage && (
        <div
          style={{
            position: "absolute",
            top: 42,
            right: 52,
            zIndex: 11,
            display: "flex",
            alignItems: "center",
          }}
        >
          <Img
            src={logoImage}
            style={{
              height: 58,
              width: "auto",
              maxWidth: 104,
              objectFit: "contain",
              filter: invertLogoToWhite
                ? "brightness(0) invert(1) drop-shadow(0 4px 14px rgba(0,0,0,0.75))"
                : "drop-shadow(0 4px 14px rgba(0,0,0,0.75))",
            }}
          />
        </div>
      )}

      {/* Optional Signature Crisp 4px Outer Accent Border */}
      {showFrameBorder && (
        <AbsoluteFill
          data-layout-ignore="true"
          style={{
            zIndex: 12,
            pointerEvents: "none",
            border: `4px solid ${underlineColor}`,
            boxSizing: "border-box",
          }}
        />
      )}

      <FilmGrainOverlay opacity={0.04} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 27. CREATOR WHITE PROPS — Ref #27 ("el arte de ser / autodidacta" · Pure White Studio Canvas + 2-Tier Monumental Black/Red Typography Behind Creator's Head + Centered Creator + Up to 4 Floating Cutout Props with Delicate Curved Arrows)
// ============================================================================

export const CreatorWhiteProps: React.FC<{
  topLine: string; // e.g. "el arte de ser" (clean lowercase/sentence-case bold ink black)
  mainWord: string; // e.g. "autodidacta" (MASSIVE edge-to-edge crimson/brand-colored word behind creator's head!)
  subjectImage: string; // Centered creator portrait overlapping the bottom ~20% of mainWord
  propTopLeft?: string; // Optional floating cutout/app/object in upper-left quadrant
  propBottomLeft?: string; // Optional floating cutout/app/object in lower-left quadrant
  propTopRight?: string; // Optional floating cutout/app/object in upper-right quadrant
  propBottomRight?: string; // Optional floating cutout/app/object in lower-right quadrant
  accentColor?: string; // Huge mainWord + delicate arrows ink (default vivid crimson red "#df1212")
  arrowColor?: string; // Optional override for delicate curved arrows (defaults to accentColor)
  subjectScale?: number; // Default 1 (0.78..1.20)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  topLine = "el arte de ser",
  mainWord = "autodidacta",
  subjectImage,
  propTopLeft,
  propBottomLeft,
  propTopRight,
  propBottomRight,
  accentColor = "#df1212",
  arrowColor,
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.2, subjectScale));
  const subjH = Math.round(528 * safeScale);
  const effectiveArrowColor = arrowColor || accentColor;

  const topClean = (topLine || "el arte de ser").trim();
  const mainClean = (mainWord || "autodidacta").trim();

  const topSize = fitSingleLineFontSize(topClean, fontFamily, 780, 48, 72, 800);
  const mainSize = fitSingleLineFontSize(mainClean, fontFamily, 1100, 96, 174, 900);

  const renderProp = (src: string | undefined, opts: { left: number; top: number; w: number; h: number }) => {
    if (!src) return null;
    return (
      <div
        style={{
          position: "absolute",
          left: opts.left,
          top: opts.top,
          width: opts.w,
          height: opts.h,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 4,
          pointerEvents: "none",
        }}
      >
        <Img
          src={src}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            width: "auto",
            height: "auto",
            objectFit: "contain",
            filter: "drop-shadow(0 12px 22px rgba(10,14,22,0.18))",
          }}
        />
      </div>
    );
  };

  return (
    <AbsoluteFill style={{ background: "#ffffff", overflow: "hidden", fontFamily }}>
      {/* Monumental 2-Tier Top Headline (zIndex: 2 so the centered creator's crown overlaps its lower edge for 3D magazine depth!) */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 20,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          zIndex: 2,
          pointerEvents: "none",
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: topSize,
            fontWeight: 800,
            color: "#0b0b0c",
            letterSpacing: "-0.035em",
            lineHeight: 1.0,
            whiteSpace: "nowrap",
          }}
        >
          {topClean}
        </span>
        <span
          style={{
            fontFamily,
            fontSize: mainSize,
            fontWeight: 900,
            color: accentColor,
            letterSpacing: "-0.045em",
            lineHeight: 0.9,
            marginTop: 2,
            whiteSpace: "nowrap",
          }}
        >
          {mainClean}
        </span>
      </div>

      {/* Up to 4 Floating Cutout Props / Icons in Symmetric Outer Quadrants */}
      {renderProp(propTopLeft, { left: 108, top: 288, w: 220, h: 175 })}
      {renderProp(propBottomLeft, { left: 118, top: 492, w: 200, h: 172 })}
      {renderProp(propTopRight, { left: 952, top: 288, w: 215, h: 175 })}
      {renderProp(propBottomRight, { left: 938, top: 492, w: 205, h: 168 })}

      {/* Delicate Hand-Drawn Curved Arrows Radiating Outward from Creator to Active Props */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 4,
          pointerEvents: "none",
        }}
      >
        {/* Top-Left Curved Arrow */}
        {propTopLeft && (
          <g fill="none" stroke={effectiveArrowColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 438 408 Q 406 364 352 352" />
            <path d="M 374 342 L 350 352 L 368 369" />
          </g>
        )}
        {/* Bottom-Left Curved Arrow */}
        {propBottomLeft && (
          <g fill="none" stroke={effectiveArrowColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 382 504 Q 338 508 296 538" />
            <path d="M 304 516 L 294 539 L 318 538" />
          </g>
        )}
        {/* Top-Right Curved Arrow */}
        {propTopRight && (
          <g fill="none" stroke={effectiveArrowColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 826 406 Q 858 362 914 352" />
            <path d="M 892 341 L 916 352 L 898 369" />
          </g>
        )}
        {/* Bottom-Right Curved Arrow */}
        {propBottomRight && (
          <g fill="none" stroke={effectiveArrowColor} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 874 504 Q 914 508 948 538" />
            <path d="M 942 516 L 950 539 L 926 537" />
          </g>
        )}
      </svg>

      {/* Centered Creator Portrait (zIndex: 5 so head subtly overlaps the lower edge of the huge red word!) */}
      {subjectImage && (
        <div
          data-layout-role="subject"
          style={{
            position: "absolute",
            left: 640 - 360,
            bottom: -10,
            width: 720,
            height: subjH,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 5,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              height: "100%",
              width: "auto",
              maxWidth: "none",
              objectFit: "contain",
              objectPosition: "bottom center",
              filter: "contrast(1.04) saturate(1.04) drop-shadow(0 10px 24px rgba(10,14,22,0.16))",
            }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
};

// ============================================================================
// 28. KEYNOTE STAGE GOLD — Ref #28 ("MASTER / THE ART OF / STORYTELLING" · Pure Black TED/Keynote Theater Stage + Subtle Far-Left Warm Curtain Flare + Monumental 3-Tier Centered-Left Lockup [Giant White / Medium White / Vivid Gold] + Right Stage-Lit Speaker)
// ============================================================================

export const KeynoteStageGold: React.FC<{
  topLine: string; // e.g. "MASTER" (MASSIVE uppercase bold white)
  middleLine?: string; // e.g. "THE ART OF" (medium uppercase bold white connector)
  bottomWord: string; // e.g. "STORYTELLING" (wide bold vibrant gold/yellow uppercase)
  subjectImage: string; // Stage-lit speaker portrait on the right 40%
  backgroundImage?: string; // Optional heavily darkened stage/auditorium background (defaults to pure theater black!)
  accentColor?: string; // Bottom punch word ink (default TED/masterclass gold-yellow "#f7c90e")
  stageGlowColor?: string; // Subtle far-left stage curtain flare (default deep warm crimson "rgba(92,18,24,0.44)")
  subjectScale?: number; // Default 1 (0.78..1.20)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  topLine = "MASTER",
  middleLine = "THE ART OF",
  bottomWord = "STORYTELLING",
  subjectImage,
  backgroundImage,
  accentColor = "#f7c90e",
  stageGlowColor = "rgba(92, 18, 24, 0.44)",
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.2, subjectScale));
  const subjH = Math.round(672 * safeScale);

  const topClean = (topLine || "MASTER").trim().toUpperCase();
  const midClean = (middleLine || "").trim().toUpperCase();
  const botClean = (bottomWord || "STORYTELLING").trim().toUpperCase();

  // Calibrated TED/Keynote 3-tier typographic lockup: Giant Top + Medium Bridge + Bold Wide Gold Bottom
  const topSize = fitSingleLineFontSize(topClean, fontFamily, 680, 84, 156, 900);
  const midSize = midClean
    ? fitSingleLineFontSize(midClean, fontFamily, 590, 44, Math.min(80, Math.round(topSize * 0.56)), 900)
    : 0;
  const botSize = fitSingleLineFontSize(botClean, fontFamily, 685, 54, 98, 900);

  return (
    <AbsoluteFill style={{ background: "#050506", overflow: "hidden", fontFamily }}>
      {/* Optional Heavily Darkened Stage / Auditorium Texture */}
      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              filter: "brightness(0.20) contrast(1.25) saturate(0.45) blur(3px)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Signature Subtle Far-Left Warm Stage Curtain Light Flare + Deep Theater Vignette */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background: `linear-gradient(90deg, ${stageGlowColor} 0%, rgba(44,10,14,0.18) 12%, transparent 26%), radial-gradient(ellipse 46% 64% at 79% 46%, rgba(255,232,204,0.06) 0%, transparent 70%)`,
        }}
      />

      {/* Monumental 3-Tier Centered-Column Typographic Lockup on Left 58% */}
      <div
        style={{
          position: "absolute",
          left: 42,
          top: "46%",
          transform: "translateY(-50%)",
          width: 690,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 4,
        }}
      >
        {/* Tier 1: MASSIVE Bold White Word */}
        <span
          style={{
            fontFamily,
            fontSize: topSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.03em",
            lineHeight: 0.9,
            whiteSpace: "nowrap",
            textShadow: "0 8px 28px rgba(0,0,0,0.85)",
          }}
        >
          {topClean}
        </span>

        {/* Tier 2: Medium White Bridge Line */}
        {midClean && (
          <span
            style={{
              fontFamily,
              fontSize: midSize,
              fontWeight: 900,
              color: "#ffffff",
              textTransform: "uppercase",
              letterSpacing: "-0.02em",
              lineHeight: 0.96,
              marginTop: 10,
              whiteSpace: "nowrap",
              textShadow: "0 6px 22px rgba(0,0,0,0.85)",
            }}
          >
            {midClean}
          </span>
        )}

        {/* Tier 3: Bold Wide Vivid Gold Keynote Topic */}
        <span
          style={{
            fontFamily,
            fontSize: botSize,
            fontWeight: 900,
            color: accentColor,
            textTransform: "uppercase",
            letterSpacing: "-0.025em",
            lineHeight: 0.96,
            marginTop: 6,
            whiteSpace: "nowrap",
            textShadow: "0 8px 26px rgba(0,0,0,0.88)",
          }}
        >
          {botClean}
        </span>
      </div>

      {/* Right-Side Stage-Lit Speaker Portrait (zIndex: 6, cleanly spaced clear of the last letter!) */}
      {subjectImage && (
        <div
          data-layout-role="subject"
          style={{
            position: "absolute",
            left: 1028 - 360,
            bottom: -12,
            width: 720,
            height: subjH,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 6,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              height: "100%",
              width: "auto",
              maxWidth: "none",
              objectFit: "contain",
              objectPosition: "bottom center",
              filter:
                "contrast(1.06) saturate(1.04) drop-shadow(-14px 10px 30px rgba(0,0,0,0.88))",
            }}
          />
        </div>
      )}

      <FilmGrainOverlay opacity={0.035} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 29. SPEAKER YELLOW BOX — Ref #29 ("KILLER / INTROS" · Dark Auditorium Stage Bokeh + Diagonal Spotlight + Warm Amber Speaker Halo + Massive 2-Word Left Lockup [White + Sharp Electric Yellow Block with Black Ink] + Right Speaker)
// ============================================================================

export const SpeakerYellowBox: React.FC<{
  topLine: string; // e.g. "KILLER" (MASSIVE bold uppercase white)
  highlightBox: string; // e.g. "INTROS" (MASSIVE bold black uppercase inside sharp square electric yellow block!)
  subjectImage: string; // Expressive speaker portrait on right 42% backlit by warm amber stage glow
  backgroundImage?: string; // Optional dark auditorium / crowd bokeh / studio stage photo
  accentColor?: string; // Solid sharp-cornered highlight block fill (default electric yellow "#f5df0a")
  haloColor?: string; // Warm stage backlight glow behind speaker (default golden amber "rgba(245,176,38,0.44)")
  subjectScale?: number; // Default 1 (0.78..1.20)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  topLine = "KILLER",
  highlightBox = "INTROS",
  subjectImage,
  backgroundImage,
  accentColor = "#f5df0a",
  haloColor = "rgba(245, 176, 38, 0.44)",
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.2, subjectScale));
  const subjH = Math.round(702 * safeScale);

  const topClean = (topLine || "KILLER").trim().toUpperCase();
  const boxClean = (highlightBox || "INTROS").trim().toUpperCase();

  const topSize = fitSingleLineFontSize(topClean, fontFamily, 620, 88, 154, 900);
  const boxSize = fitSingleLineFontSize(boxClean, fontFamily, 580, 82, 142, 900);

  return (
    <AbsoluteFill style={{ background: "#07080b", overflow: "hidden", fontFamily }}>
      {/* Dark Auditorium / Stage Bokeh Photographic Backdrop */}
      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center bottom",
              filter: "contrast(1.16) brightness(0.54) saturate(1.14) blur(2px)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Upper-Left Dark Contrast Cushion + Diagonal Cool Stage Beam + Warm Golden-Amber Halo Behind Speaker */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background: [
            `radial-gradient(ellipse 36% 48% at 76% 42%, ${haloColor} 0%, rgba(196,114,16,0.20) 48%, transparent 76%)`,
            "linear-gradient(126deg, transparent 16%, rgba(116,168,255,0.16) 24%, rgba(116,168,255,0.05) 33%, transparent 45%)",
            "radial-gradient(ellipse 64% 62% at 24% 34%, rgba(4,6,10,0.82) 0%, rgba(4,6,10,0.46) 56%, transparent 100%)",
          ].join(", "),
        }}
      />

      {/* Massive 2-Word Left Lockup (Upper-Mid Left so glowing crowd/bokeh breathes cleanly below!) */}
      <div
        style={{
          position: "absolute",
          left: 48,
          top: 86,
          width: 650,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          zIndex: 5,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: topSize,
            fontWeight: 900,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "-0.03em",
            lineHeight: 0.9,
            marginLeft: 14,
            whiteSpace: "nowrap",
            textShadow: "0 8px 28px rgba(0,0,0,0.88), 0 2px 6px rgba(0,0,0,0.92)",
          }}
        >
          {topClean}
        </span>

        {/* Razor-Sharp Square-Cornered Electric Yellow Solid Block with Bold Black Ink */}
        <div
          style={{
            marginTop: 14,
            background: accentColor,
            padding: "10px 26px 12px 26px",
            borderRadius: 0,
            boxShadow: "0 14px 36px rgba(0,0,0,0.78)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: boxSize,
              fontWeight: 900,
              color: "#08090c",
              textTransform: "uppercase",
              letterSpacing: "-0.03em",
              lineHeight: 0.92,
              whiteSpace: "nowrap",
            }}
          >
            {boxClean}
          </span>
        </div>
      </div>

      {/* Right-Side Expressive Speaker Portrait Backlit by Warm Golden Stage Glow */}
      {subjectImage && (
        <div
          data-layout-role="subject"
          style={{
            position: "absolute",
            left: 985 - 370,
            bottom: -14,
            width: 740,
            height: subjH,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 6,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              height: "100%",
              width: "auto",
              maxWidth: "none",
              objectFit: "contain",
              objectPosition: "bottom center",
              filter:
                "contrast(1.06) saturate(1.06) drop-shadow(-14px 10px 30px rgba(0,0,0,0.82))",
            }}
          />
        </div>
      )}

      <FilmGrainOverlay opacity={0.04} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 30. CREATOR ARC WORKFLOW — Ref #30 ("STORYTELLING" · Dark Teal Grid + Cyan Backlight Halo + Centered Creator + 4 Floating 3D-Tilted Glossy White Icon Tiles Connected by Curved Dashed White Arrows + Bottom Vivid Dry-Brush Stroke Headline)
// ============================================================================

export const CreatorArcWorkflow: React.FC<{
  headline: string; // e.g. "STORYTELLING" (bold clean white uppercase inside vivid bottom brush stroke)
  subjectImage: string; // Centered presenter portrait backlit by luminous cyan-teal halo
  icon1?: string; // Optional Iconify PNG/SVG for Step 1 (lower-left 3D white tile)
  icon2?: string; // Optional Iconify PNG/SVG for Step 2 (upper-left 3D white tile)
  icon3?: string; // Optional Iconify PNG/SVG for Step 3 (upper-right 3D white tile)
  icon4?: string; // Optional Iconify PNG/SVG for Step 4 (lower-right 3D white tile)
  backgroundImage?: string; // Optional darkened backdrop texture underneath the teal blueprint grid
  accentColor?: string; // Bottom dry-brush paint stroke & center aura color (default electric cyan-blue "#1394e6")
  subjectScale?: number; // Default 1 (0.78..1.20)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "STORYTELLING",
  subjectImage,
  icon1,
  icon2,
  icon3,
  icon4,
  backgroundImage,
  accentColor = "#1394e6",
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.2, subjectScale));
  const subjH = Math.round(688 * safeScale);

  const cleanHead = (headline || "STORYTELLING").trim().toUpperCase();
  const titleSize = fitSingleLineFontSize(cleanHead, fontFamily, 640, 52, 82, 800);

  // Built-in ultra-clean black fallback glyphs (hook, compass, magic wand, speaker) if any tile image is omitted
  const renderFallbackGlyph = (idx: number) => {
    if (idx === 0) {
      return (
        <svg width="88" height="88" viewBox="0 0 64 64" fill="none" stroke="#0b0c10" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="38" cy="14" r="6" />
          <path d="M 38 20 L 38 42 C 38 51, 22 52, 22 41 L 22 33" />
          <path d="M 16 39 L 22 31 L 28 38" />
        </svg>
      );
    }
    if (idx === 1) {
      return (
        <svg width="88" height="88" viewBox="0 0 64 64" fill="none" stroke="#0b0c10" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="22" />
          <polygon points="43,21 35,35 21,43 29,29" fill="#0b0c10" />
          <circle cx="32" cy="32" r="2.8" fill="#ffffff" stroke="none" />
        </svg>
      );
    }
    if (idx === 2) {
      return (
        <svg width="88" height="88" viewBox="0 0 64 64" fill="none" stroke="#0b0c10" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M 14 50 L 44 20" strokeWidth="7.5" />
          <path d="M 38 26 L 44 20" stroke="#ffffff" strokeWidth="3.5" />
          <path d="M 46 10 L 46 15 M 54 18 L 49 18 M 34 12 L 36 15 M 52 28 L 49 26" strokeWidth="3.2" />
        </svg>
      );
    }
    return (
      <svg width="88" height="88" viewBox="0 0 64 64" fill="#0b0c10">
        <circle cx="23" cy="17" r="6" />
        <path d="M 14 27 C 14 24, 29 24, 31 28 L 36 33 L 32 37 L 26 32 L 26 52 L 20 52 L 20 39 L 17 39 L 17 52 L 13 52 Z" />
        <path d="M 35 32 L 51 32 L 49 52 L 37 52 Z" />
        <path d="M 42 32 L 45 24 L 49 24" fill="none" stroke="#0b0c10" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  };

  const renderTile = (opts: {
    src?: string;
    fallbackIdx: number;
    left?: number;
    right?: number;
    top: number;
    rotateY: number;
    rotateZ: number;
  }) => (
    <div
      style={{
        position: "absolute",
        ...(opts.left !== undefined ? { left: opts.left } : {}),
        ...(opts.right !== undefined ? { right: opts.right } : {}),
        top: opts.top,
        width: 168,
        height: 168,
        borderRadius: 24,
        background: "linear-gradient(155deg, #ffffff 0%, #f1f5f9 55%, #cfd8e3 100%)",
        boxShadow:
          "0 20px 40px rgba(0,0,0,0.78), inset 0 2px 3px rgba(255,255,255,0.95), inset 0 -4px 8px rgba(15,23,42,0.16)",
        transform: `perspective(620px) rotateY(${opts.rotateY}deg) rotateZ(${opts.rotateZ}deg)`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 4,
        pointerEvents: "none",
      }}
    >
      {opts.src ? (
        <Img
          src={opts.src}
          style={{
            width: 96,
            height: 96,
            objectFit: "contain",
          }}
        />
      ) : (
        renderFallbackGlyph(opts.fallbackIdx)
      )}
    </div>
  );

  return (
    <AbsoluteFill style={{ background: "#03090d", overflow: "hidden", fontFamily }}>
      {/* Optional Heavily Darkened Backdrop Texture */}
      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 0 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: "brightness(0.22) contrast(1.2) saturate(0.5) blur(3px)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Subtle Dark Teal Blueprint Grid */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 1,
          backgroundImage:
            "linear-gradient(rgba(45, 212, 191, 0.095) 1px, transparent 1px), linear-gradient(90deg, rgba(45, 212, 191, 0.095) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />

      {/* Luminous Cyan-Teal Center Studio Backlight Halo + Deep Corner Vignette */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background: [
            `radial-gradient(ellipse 36% 58% at 50% 50%, ${accentColor}70 0%, rgba(10, 98, 134, 0.34) 44%, transparent 74%)`,
            "radial-gradient(ellipse 84% 82% at 50% 48%, transparent 48%, rgba(2, 5, 8, 0.86) 100%)",
          ].join(", "),
        }}
      />

      {/* Curved White Dashed Workflow Arc Connecting All 4 Tiles Behind the Creator's Head */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 3,
          pointerEvents: "none",
          filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.65))",
        }}
      >
        <g fill="none" stroke="#e2e8f0" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
          {/* Arc 1: Lower-Left Tile -> Upper-Left Tile */}
          <path d="M 154 276 Q 178 182 256 158" strokeDasharray="15 14" />
          <path d="M 240 148 L 260 157 L 245 174" />

          {/* Arc 2: Upper-Left Tile -> Behind Head -> Upper-Right Tile */}
          <path d="M 464 134 Q 640 108 812 134" strokeDasharray="16 14" />
          <path d="M 796 121 L 816 135 L 795 147" />

          {/* Arc 3: Upper-Right Tile -> Lower-Right Tile */}
          <path d="M 1018 160 Q 1094 184 1114 268" strokeDasharray="15 14" />
          <path d="M 1098 254 L 1115 272 L 1126 250" />
        </g>
      </svg>

      {/* 4 Floating 3D-Tilted Glossy White Icon Tiles */}
      {renderTile({ src: icon1, fallbackIdx: 0, left: 58, top: 292, rotateY: 22, rotateZ: -2 })}
      {renderTile({ src: icon2, fallbackIdx: 1, left: 280, top: 76, rotateY: 14, rotateZ: -1 })}
      {renderTile({ src: icon3, fallbackIdx: 2, right: 280, top: 76, rotateY: -14, rotateZ: 1 })}
      {renderTile({ src: icon4, fallbackIdx: 3, right: 58, top: 292, rotateY: -22, rotateZ: 2 })}

      {/* Centered Presenter Portrait Anchored to Bottom */}
      {subjectImage && (
        <div
          data-layout-role="subject"
          style={{
            position: "absolute",
            left: 640 - 380,
            bottom: -14,
            width: 760,
            height: subjH,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 5,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              height: "100%",
              width: "auto",
              maxWidth: "none",
              objectFit: "contain",
              objectPosition: "bottom center",
              filter:
                "contrast(1.06) saturate(1.04) drop-shadow(0 16px 36px rgba(0,0,0,0.85))",
            }}
          />
        </div>
      )}

      {/* Bottom Vibrant Organic Dry-Brush Paint Stroke + Bold White Headline */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: 30,
          transform: "translateX(-50%)",
          width: 760,
          height: 126,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 10,
        }}
      >
        {/* Organic Jagged Bristle Paint Brush SVG */}
        <svg
          data-layout-ignore="true"
          viewBox="0 0 760 126"
          width="760"
          height="126"
          style={{
            position: "absolute",
            inset: 0,
            filter: "drop-shadow(0 10px 24px rgba(0,0,0,0.72))",
          }}
        >
          <path
            d="M 44 24 L 118 16 L 236 18 L 390 14 L 548 18 L 694 14 L 742 22 L 722 30 L 752 40 L 728 52 L 748 64 L 724 78 L 740 94 L 708 104 L 598 110 L 420 108 L 248 112 L 88 108 L 26 102 L 48 88 L 12 74 L 38 60 L 18 46 L 46 34 Z"
            fill={accentColor}
          />
        </svg>

        <span
          style={{
            position: "relative",
            zIndex: 2,
            fontFamily,
            fontSize: titleSize,
            fontWeight: 800,
            color: "#ffffff",
            textTransform: "uppercase",
            letterSpacing: "0.025em",
            lineHeight: 1.0,
            whiteSpace: "nowrap",
            textShadow: "0 4px 16px rgba(0,0,0,0.42)",
          }}
        >
          {cleanHead}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.04} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 31. ICON SWARM BANNER — Ref #31 ("STORYTELLING · Steve Jobs" · Dark Gold Auditorium Stage + Full-Width Electric Yellow Top Banner Behind Founder's Crown + 3-Plane 3D Bokeh Floating Logo Swarm + Centered Iconic Portrait)
// ============================================================================

export const IconSwarmBanner: React.FC<{
  headline: string; // e.g. "STORYTELLING" (MASSIVE bold black uppercase inside full-width yellow banner behind head!)
  subjectImage: string; // Centered iconic founder/creator portrait overlapping lower edge of the yellow banner
  logoImage: string; // Brand logo/icon replicated across 3 cinematic depth-of-field bokeh planes (6 floating icons!)
  backgroundImage?: string; // Optional auditorium / crowd / stage scene graded dark warm gold
  accentColor?: string; // Full-width top banner fill + golden aura (default electric yellow "#f7e80c")
  invertLogoToWhite?: boolean; // Default true for crisp white bokeh icons (set false to preserve original logo colors!)
  subjectScale?: number; // Default 1 (0.78..1.20)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "STORYTELLING",
  subjectImage,
  logoImage,
  backgroundImage,
  accentColor = "#f7e80c",
  invertLogoToWhite = true,
  subjectScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.78, Math.min(1.2, subjectScale));
  const subjH = Math.round(668 * safeScale);

  const cleanHead = (headline || "STORYTELLING").trim().toUpperCase();
  const titleSize = fitSingleLineFontSize(cleanHead, fontFamily, 1080, 74, 128, 900);

  const whiteIconFilter = (blurPx: number) =>
    invertLogoToWhite
      ? `brightness(0) invert(1) blur(${blurPx}px) drop-shadow(0 12px 24px rgba(0,0,0,0.72))`
      : `blur(${blurPx}px) drop-shadow(0 12px 24px rgba(0,0,0,0.72))`;

  const deepGoldIconFilter = invertLogoToWhite
    ? "brightness(0) invert(1) sepia(1) saturate(3.4) hue-rotate(12deg) brightness(0.68) blur(0.8px)"
    : "sepia(0.6) brightness(0.68) blur(0.8px)";

  return (
    <AbsoluteFill style={{ background: "#050504", overflow: "hidden", fontFamily }}>
      {/* Dark Golden-Graded Auditorium / Stage Backdrop */}
      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              filter: "grayscale(0.68) sepia(0.38) contrast(1.24) brightness(0.42)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Golden Center Stage Backlight + Deep Theater Vignette */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background: [
            `radial-gradient(ellipse 42% 58% at 50% 62%, ${accentColor}48 0%, rgba(168,134,14,0.16) 46%, transparent 76%)`,
            "radial-gradient(ellipse 84% 82% at 50% 48%, transparent 44%, rgba(3,3,2,0.88) 100%)",
          ].join(", "),
        }}
      />

      {/* Full-Width Electric Yellow Top Banner with Heavy Black Uppercase Title (zIndex: 3, BEHIND centered crown!) */}
      <div
        style={{
          position: "absolute",
          top: 22,
          left: 64,
          right: 64,
          background: accentColor,
          padding: "6px 24px 8px 24px",
          borderRadius: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 14px 36px rgba(0,0,0,0.78)",
          zIndex: 3,
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 900,
            color: "#07080a",
            textTransform: "uppercase",
            letterSpacing: "-0.025em",
            lineHeight: 0.94,
            whiteSpace: "nowrap",
          }}
        >
          {cleanHead}
        </span>
      </div>

      {/* 3-Plane 3D Depth-of-Field Floating Logo Swarm */}
      {logoImage && (
        <>
          {/* Depth Plane 1 (Far Back — 2 small warm-gold icons tucked behind shoulders) */}
          <Img
            src={logoImage}
            style={{
              position: "absolute",
              left: 232,
              top: 204,
              width: 78,
              height: 78,
              objectFit: "contain",
              opacity: 0.68,
              filter: deepGoldIconFilter,
              zIndex: 3,
              pointerEvents: "none",
            }}
          />
          <Img
            src={logoImage}
            style={{
              position: "absolute",
              right: 232,
              top: 204,
              width: 78,
              height: 78,
              objectFit: "contain",
              opacity: 0.68,
              filter: deepGoldIconFilter,
              zIndex: 3,
              pointerEvents: "none",
            }}
          />

          {/* Depth Plane 2 (Mid-Field — 2 medium soft-blurred white icons) */}
          <Img
            src={logoImage}
            style={{
              position: "absolute",
              left: 74,
              top: 184,
              width: 132,
              height: 132,
              objectFit: "contain",
              opacity: 0.9,
              transform: "rotate(-8deg)",
              filter: whiteIconFilter(2.5),
              zIndex: 4,
              pointerEvents: "none",
            }}
          />
          <Img
            src={logoImage}
            style={{
              position: "absolute",
              right: 72,
              top: 180,
              width: 132,
              height: 132,
              objectFit: "contain",
              opacity: 0.9,
              transform: "rotate(8deg)",
              filter: whiteIconFilter(2.5),
              zIndex: 4,
              pointerEvents: "none",
            }}
          />
        </>
      )}

      {/* Centered Iconic Founder / Creator Portrait (zIndex: 5 — crown overlaps lower edge of yellow banner!) */}
      {subjectImage && (
        <div
          data-layout-role="subject"
          style={{
            position: "absolute",
            left: 640 - 380,
            bottom: -14,
            width: 760,
            height: subjH,
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            zIndex: 5,
            pointerEvents: "none",
          }}
        >
          <Img
            src={subjectImage}
            style={{
              height: "100%",
              width: "auto",
              maxWidth: "none",
              objectFit: "contain",
              objectPosition: "bottom center",
              filter: `contrast(1.08) saturate(1.02) drop-shadow(0 0 24px ${accentColor}44) drop-shadow(0 18px 36px rgba(0,0,0,0.92))`,
            }}
          />
        </div>
      )}

      {/* Depth Plane 3 (Foreground Macro — 2 large soft-bokeh icons flying forward in lower outer corners) */}
      {logoImage && (
        <>
          <Img
            src={logoImage}
            style={{
              position: "absolute",
              left: 28,
              bottom: 72,
              width: 214,
              height: 214,
              objectFit: "contain",
              opacity: 0.96,
              transform: "rotate(-11deg)",
              filter: whiteIconFilter(4.2),
              zIndex: 7,
              pointerEvents: "none",
            }}
          />
          <Img
            src={logoImage}
            style={{
              position: "absolute",
              right: 8,
              bottom: 78,
              width: 222,
              height: 222,
              objectFit: "contain",
              opacity: 0.96,
              transform: "rotate(10deg)",
              filter: whiteIconFilter(4.2),
              zIndex: 7,
              pointerEvents: "none",
            }}
          />
        </>
      )}

      <FilmGrainOverlay opacity={0.045} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 32. BRAND CROWN GROWTH — Ref #32 ("El Éxito de Discord" · Dark Contextual Product/User Backdrop + Rising Zig-Zag Neon Green Stock Arrow Behind Giant Centered Brand Emblem with Golden Halo + Tilted Golden Crown + Bottom Single-Line Title with Vertical Accent Bar)
// ============================================================================

export const BrandCrownGrowth: React.FC<{
  headline: string; // e.g. "El Éxito de Discord" (clean bold sentence-case white along bottom with left vertical bar!)
  logoImage: string; // Giant centered brand emblem/logo glowing with warm golden halo
  backgroundImage: string; // Dark moody real-world photo showing user/product/industry context
  accentColor?: string; // Vertical accent bar beside headline (default electric brand blue "#2563eb")
  trendColor?: string; // Rising zig-zag growth arrow color (default vibrant growth green "#16d416")
  haloColor?: string; // Luminous golden halo around centered logo (default "#facc15")
  showCrown?: boolean; // Default true — tilted golden 3D-shaded crown perched on upper-right rim of logo!
  logoScale?: number; // Default 1 (0.75..1.25)
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "El Éxito de Discord",
  logoImage,
  backgroundImage,
  accentColor = "#2563eb",
  trendColor = "#16d416",
  haloColor = "#facc15",
  showCrown = true,
  logoScale = 1,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const safeScale = Math.max(0.75, Math.min(1.25, logoScale));
  const logoSize = Math.round(424 * safeScale);

  const cleanHead = (headline || "El Éxito de Discord").replace(/\n+/g, " ").trim();
  const titleSize = fitSingleLineFontSize(cleanHead, fontFamily, 1000, 56, 94, 800);

  return (
    <AbsoluteFill style={{ background: "#06080c", overflow: "hidden", fontFamily }}>
      {/* Dark Moody Real-World Product / User Context Photo */}
      {backgroundImage && (
        <AbsoluteFill data-layout-role="background" style={{ zIndex: 1 }}>
          <Img
            src={backgroundImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              filter: "contrast(1.16) brightness(0.46) saturate(0.95) blur(1.6px)",
            }}
          />
        </AbsoluteFill>
      )}

      {/* Cinema Vignette + Bottom Grounding Scrim for Razor-Sharp Headline */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 2,
          pointerEvents: "none",
          background: [
            "radial-gradient(ellipse 84% 78% at 50% 44%, rgba(6,8,14,0.12) 0%, rgba(4,6,10,0.72) 100%)",
            "linear-gradient(to top, rgba(4,6,10,0.92) 0%, rgba(4,6,10,0.58) 18%, rgba(4,6,10,0.14) 32%, transparent 46%)",
          ].join(", "),
        }}
      />

      {/* Rising Zig-Zag Growth Chart Arrow Cutting Behind the Centered Logo */}
      <svg
        data-layout-ignore="true"
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 3,
          pointerEvents: "none",
          filter: `drop-shadow(0 0 18px ${trendColor}88) drop-shadow(0 6px 14px rgba(0,0,0,0.82))`,
        }}
      >
        <polyline
          points="-18,676 68,540 236,540 318,392 652,392 848,476 938,256 1082,138"
          fill="none"
          stroke={trendColor}
          strokeWidth="20"
          strokeLinecap="butt"
          strokeLinejoin="miter"
        />
        {/* Crisp Solid Arrowhead Pointing Upper-Right */}
        <polygon
          points="1116,110 1036,126 1088,188"
          fill={trendColor}
        />
      </svg>

      {/* Luminous Golden Radial Aura Behind the Centered Brand Emblem */}
      <AbsoluteFill
        data-layout-ignore="true"
        style={{
          zIndex: 4,
          pointerEvents: "none",
          background: `radial-gradient(circle 285px at 50% 40%, ${haloColor}78 0%, ${haloColor}32 48%, transparent 78%)`,
        }}
      />

      {/* Giant Centered Brand Emblem / Logo with Golden Rim Glow */}
      {logoImage && (
        <div
          data-layout-role="logo"
          style={{
            position: "absolute",
            left: "50%",
            top: "40%",
            transform: "translate(-50%, -50%)",
            width: logoSize,
            height: logoSize,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 5,
            pointerEvents: "none",
          }}
        >
          <Img
            src={logoImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              filter: `drop-shadow(0 0 22px ${haloColor}cc) drop-shadow(0 16px 36px rgba(0,0,0,0.88))`,
            }}
          />
        </div>
      )}

      {/* Signature Tilted Golden 3D-Shaded Crown Perched on Upper-Right Edge of the Logo */}
      {showCrown && (
        <svg
          data-layout-ignore="true"
          width="230"
          height="190"
          viewBox="0 0 230 190"
          style={{
            position: "absolute",
            left: `calc(50% + ${Math.round(logoSize * 0.06)}px)`,
            top: Math.max(4, Math.round(288 - logoSize * 0.64)),
            transform: "rotate(31deg)",
            zIndex: 6,
            pointerEvents: "none",
            filter: "drop-shadow(0 10px 22px rgba(0,0,0,0.72))",
          }}
        >
          <defs>
            <linearGradient id="nexusCrownGoldLeft" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="55%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#eab308" />
            </linearGradient>
            <linearGradient id="nexusCrownGoldRight" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="65%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          {/* Main Crown Body — Left Bright Facet */}
          <path
            d="M 38 142 L 24 58 L 76 92 L 115 34 L 115 142 Z"
            fill="url(#nexusCrownGoldLeft)"
          />
          {/* Main Crown Body — Right Deeper Amber Facet */}
          <path
            d="M 115 34 L 154 92 L 206 58 L 192 142 L 115 142 Z"
            fill="url(#nexusCrownGoldRight)"
          />
          {/* Bottom Rich Amber Rim Band */}
          <rect x="36" y="138" width="158" height="22" rx="6" fill="#ea8c0d" />
          <rect x="36" y="138" width="79" height="22" rx="6" fill="#f5a616" />
          {/* 3 Golden Tip Spheres */}
          <circle cx="24" cy="52" r="14" fill="#fde047" />
          <circle cx="115" cy="28" r="15" fill="#fef08a" />
          <circle cx="206" cy="52" r="14" fill="#f59e0b" />
        </svg>
      )}

      {/* Bottom Single-Line Editorial Title with Signature Vertical Brand-Color Accent Bar */}
      <div
        style={{
          position: "absolute",
          left: 96,
          bottom: 34,
          maxWidth: 1060,
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 20,
          zIndex: 10,
        }}
      >
        <div
          style={{
            width: 18,
            height: Math.round(titleSize * 1.02),
            background: accentColor,
            borderRadius: 2,
            flexShrink: 0,
            boxShadow: `0 6px 22px rgba(0,0,0,0.85), 0 0 14px ${accentColor}66`,
          }}
        />
        <span
          style={{
            fontFamily,
            fontSize: titleSize,
            fontWeight: 800,
            color: "#ffffff",
            letterSpacing: "-0.025em",
            lineHeight: 1.0,
            whiteSpace: "nowrap",
            textShadow: "0 8px 28px rgba(0,0,0,0.96), 0 2px 6px rgba(0,0,0,0.98)",
          }}
        >
          {cleanHead}
        </span>
      </div>

      <FilmGrainOverlay opacity={0.04} />
    </AbsoluteFill>
  );
};

// ============================================================================
// 33. LUXURY PRODUCT SPLIT — Ref #33 ("ROLEX · ¿POR QUÉ TRIUNFARON?" · Ultra-Clean Icy-White Studio Cyclorama + Left Full-Height Brand Lockup & Heavy 2-Line Dark Question + Right Full-Bleed Macro Hero Product Filling Entire Right Half)
// ============================================================================

export const LuxuryProductSplit: React.FC<{
  headline?: string; // e.g. "¿POR QUÉ TRIUNFARON?" (auto-balanced into 2 bold uppercase lines!)
  topLine?: string; // Optional explicit line 1 (e.g. "¿POR QUÉ")
  bottomLine?: string; // Optional explicit line 2 (e.g. "TRIUNFARON?")
  brandName?: string; // Optional luxury serif wordmark shown below an icon-only logo (omit if logoImage already contains the full wordmark!)
  logoImage?: string; // Official brand emblem or full brand lockup logo (centered top-left)
  productImage: string; // Giant macro hero product filling the ENTIRE right 50% bleeding off top/bottom/right edges!
  accentColor?: string; // Brand wordmark color if brandName is rendered (default Rolex forest green "#0d6b38")
  bgColor?: string; // Studio sweep base (default icy luxury daylight "#edf9fa")
  productScale?: number; // Default 1.12 (0.8..1.4)
  productRotateDeg?: number; // Default 12 (classic luxury diagonal watch/product macro angle!)
  blendWhiteBg?: boolean; // Set true for clean white-background studio product photos so white merges invisibly!
  font?: VideoFontName; // Default "Montserrat"
}> = ({
  headline = "¿POR QUÉ TRIUNFARON?",
  topLine,
  bottomLine,
  brandName,
  logoImage,
  productImage,
  accentColor = "#0d6b38",
  bgColor = "#edf9fa",
  productScale = 1.12,
  productRotateDeg = 12,
  blendWhiteBg = false,
  font = "Montserrat",
}) => {
  const fontFamily = loadVideoFont(font);
  const serifFamily = loadVideoFont("PlayfairDisplay");
  const safeScale = Math.max(0.8, Math.min(1.4, productScale));

  // Auto-balance question into 2 punchy uppercase lines
  let line1 = (topLine || "").trim().toUpperCase();
  let line2 = (bottomLine || "").trim().toUpperCase();
  if (!line1) {
    const clean = (headline || "¿POR QUÉ TRIUNFARON?").trim().toUpperCase();
    if (clean.includes("\n")) {
      const parts = clean.split(/\n+/).map((p) => p.trim()).filter(Boolean);
      line1 = parts[0] || clean;
      line2 = parts.slice(1).join(" ");
    } else {
      const words = clean.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        const splitIdx = Math.ceil(words.length / 2);
        line1 = words.slice(0, splitIdx).join(" ");
        line2 = words.slice(splitIdx).join(" ");
      } else {
        line1 = clean;
      }
    }
  }

  const longest = line2.length > line1.length ? line2 : line1;
  const qSize = fitSingleLineFontSize(longest, fontFamily, 598, 56, 94, 900);
  const brandClean = (brandName || "").trim().toUpperCase();
  const brandSize = brandClean ? fitSingleLineFontSize(brandClean, serifFamily, 588, 72, 134, 700) : 0;

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(108deg, ${bgColor} 0%, #f5fcfd 52%, #ffffff 100%)`,
        overflow: "hidden",
        fontFamily,
      }}
    >
      {/* Left Half (50%): Top-to-Bottom Balanced Luxury Brand Identity + Bold 2-Line Dark Question */}
      <div
        style={{
          position: "absolute",
          left: 28,
          top: 24,
          bottom: 36,
          width: 608,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          zIndex: 6,
        }}
      >
        {/* Top Brand Identity Zone (Full Lockup Logo OR Crown/Emblem + Huge Luxury Serif Wordmark) */}
        {(logoImage || brandClean) && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: "100%",
              flex: 1,
            }}
          >
            {logoImage && (
              <Img
                src={logoImage}
                style={{
                  maxWidth: brandClean ? 240 : 580,
                  maxHeight: brandClean ? 186 : 340,
                  width: "auto",
                  height: "auto",
                  objectFit: "contain",
                }}
              />
            )}
            {brandClean && (
              <span
                style={{
                  fontFamily: serifFamily,
                  fontSize: brandSize,
                  fontWeight: 700,
                  color: accentColor,
                  letterSpacing: "0.06em",
                  lineHeight: 0.94,
                  marginTop: logoImage ? 10 : 0,
                  whiteSpace: "nowrap",
                }}
              >
                {brandClean}
              </span>
            )}
          </div>
        )}

        {/* Bottom Heavy Charcoal 2-Line Question Filling Full Left Width */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            marginTop: 14,
            paddingBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily,
              fontSize: qSize,
              fontWeight: 900,
              color: "#17171a",
              textTransform: "uppercase",
              letterSpacing: "-0.025em",
              lineHeight: 1.02,
              whiteSpace: "nowrap",
            }}
          >
            {line1}
          </span>
          {line2 && (
            <span
              style={{
                fontFamily,
                fontSize: qSize,
                fontWeight: 900,
                color: "#17171a",
                textTransform: "uppercase",
                letterSpacing: "-0.025em",
                lineHeight: 1.02,
                marginTop: 4,
                whiteSpace: "nowrap",
              }}
            >
              {line2}
            </span>
          )}
        </div>
      </div>

      {/* Right Half (51%..100%): MASSIVE Full-Bleed Macro Hero Product Hugging the Right Half Edge-to-Edge */}
      {productImage && (
        <div
          data-layout-role="product"
          style={{
            position: "absolute",
            left: 652,
            right: -36,
            top: -54,
            bottom: -54,
            transform: `scale(${safeScale.toFixed(2)}) rotate(${productRotateDeg}deg)`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 4,
            pointerEvents: "none",
          }}
        >
          <Img
            src={productImage}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              objectPosition: "center center",
              mixBlendMode: blendWhiteBg ? "multiply" : "normal",
              filter: "contrast(1.05) saturate(1.05)",
            }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
};
