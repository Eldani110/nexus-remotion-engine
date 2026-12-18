import React, { useEffect, useState } from "react";
import {
  AbsoluteFill,
  Img,
  continueRender,
  delayRender,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Lottie, type LottieAnimationData } from "@remotion/lottie";
import * as LucideIcons from "lucide-react";
import { loadVideoFont } from "./FontsLibrary";

const StudioIcon: React.FC<{ name?: string; size?: number; color?: string }> = ({
  name = "Sparkles",
  size = 32,
  color = "#ffffff",
}) => {
  const iconsMap = LucideIcons as unknown as Record<string, React.ComponentType<any>>;
  const IconComp = iconsMap[name] || iconsMap.Sparkles || iconsMap.Star;
  if (!IconComp) return null;
  return <IconComp size={size} color={color} strokeWidth={2.2} />;
};

/**
 * MotionGraphicsKit — Universal Studio-Grade Motion Graphics Library for Remotion
 *
 * Built for ANY video genre: documentaries, business/finance, tech/AI, news/legal,
 * brand stories, Reels/TikToks, YouTube explainers, podcasts & product launches.
 * Replaces crude hand-coded SVG stick drawings with real After Effects / Vox / Apple-level motion design.
 */

export type MotionThemeId =
  | "editorial_dark"
  | "vox_paper"
  | "apple_glass"
  | "cyber_neon"
  | "luxury_gold"
  | "documentary_warm";

export interface MotionThemePalette {
  bg: string;
  bgGradient: string;
  surface: string;
  surfaceBorder: string;
  text: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  secondary: string;
  highlightBg: string;
  highlightText: string;
  isLight: boolean;
}

export const MOTION_THEMES: Record<MotionThemeId, MotionThemePalette> = {
  editorial_dark: {
    bg: "#071016",
    bgGradient: "radial-gradient(circle at 22% 18%, #102a36 0%, #071016 58%, #04070b 100%)",
    surface: "rgba(13, 25, 34, 0.86)",
    surfaceBorder: "rgba(148, 210, 225, 0.22)",
    text: "#f8fafc",
    textMuted: "#94a3b8",
    accent: "#2dd4bf",
    accentSoft: "rgba(45, 212, 191, 0.16)",
    secondary: "#f59e0b",
    highlightBg: "#2dd4bf",
    highlightText: "#042f2e",
    isLight: false,
  },
  vox_paper: {
    bg: "#f4efe4",
    bgGradient: "radial-gradient(circle at 50% 20%, #faf6ec 0%, #efe7d6 65%, #e3d7c0 100%)",
    surface: "rgba(255, 253, 248, 0.96)",
    surfaceBorder: "rgba(15, 23, 42, 0.16)",
    text: "#111827",
    textMuted: "#4b5563",
    accent: "#eab308",
    accentSoft: "rgba(234, 179, 8, 0.22)",
    secondary: "#dc2626",
    highlightBg: "#fde047",
    highlightText: "#111827",
    isLight: true,
  },
  apple_glass: {
    bg: "#06080f",
    bgGradient: "radial-gradient(circle at 75% 15%, #1e293b 0%, #0a0f1e 52%, #04060c 100%)",
    surface: "rgba(24, 32, 52, 0.72)",
    surfaceBorder: "rgba(255, 255, 255, 0.18)",
    text: "#ffffff",
    textMuted: "#cbd5e1",
    accent: "#38bdf8",
    accentSoft: "rgba(56, 189, 248, 0.18)",
    secondary: "#a78bfa",
    highlightBg: "#38bdf8",
    highlightText: "#082f49",
    isLight: false,
  },
  cyber_neon: {
    bg: "#05030e",
    bgGradient: "radial-gradient(circle at 30% 25%, #241047 0%, #0b061d 55%, #04020a 100%)",
    surface: "rgba(18, 12, 38, 0.86)",
    surfaceBorder: "rgba(168, 85, 247, 0.34)",
    text: "#faf5ff",
    textMuted: "#c4b5fd",
    accent: "#22d3ee",
    accentSoft: "rgba(34, 211, 238, 0.18)",
    secondary: "#e879f9",
    highlightBg: "#22d3ee",
    highlightText: "#083344",
    isLight: false,
  },
  luxury_gold: {
    bg: "#0a0907",
    bgGradient: "radial-gradient(circle at 50% 15%, #2a2112 0%, #110e0a 58%, #060504 100%)",
    surface: "rgba(24, 20, 14, 0.88)",
    surfaceBorder: "rgba(217, 179, 98, 0.32)",
    text: "#fefce8",
    textMuted: "#d6cbb5",
    accent: "#eab308",
    accentSoft: "rgba(234, 179, 8, 0.18)",
    secondary: "#fb923c",
    highlightBg: "#facc15",
    highlightText: "#1c1917",
    isLight: false,
  },
  documentary_warm: {
    bg: "#120d0a",
    bgGradient: "radial-gradient(circle at 35% 22%, #352317 0%, #16100c 58%, #0a0705 100%)",
    surface: "rgba(30, 22, 17, 0.88)",
    surfaceBorder: "rgba(245, 194, 139, 0.24)",
    text: "#fdf8f1",
    textMuted: "#d6c5b3",
    accent: "#f59e0b",
    accentSoft: "rgba(245, 158, 11, 0.18)",
    secondary: "#ef4444",
    highlightBg: "#f59e0b",
    highlightText: "#1c1917",
    isLight: false,
  },
};

export function getMotionTheme(theme?: MotionThemeId, accentOverride?: string): MotionThemePalette {
  const base = MOTION_THEMES[theme || "editorial_dark"] || MOTION_THEMES.editorial_dark;
  if (!accentOverride) return base;
  return {
    ...base,
    accent: accentOverride,
    highlightBg: accentOverride,
  };
}

// ============================================================================
// 1. CINEMATIC CAMERA (Push-in, Pull-out, Pan, Drift & Impact Camera Shake)
// ============================================================================
export const CinematicCamera: React.FC<{
  motion?: "push-in" | "pull-out" | "pan-left" | "pan-right" | "drift" | "static";
  intensity?: number; // 0.5 to 2.0
  shakeAtFrames?: number[];
  shakeMagnitude?: number;
  perspective?: number;
  children: React.ReactNode;
}> = ({
  motion = "push-in",
  intensity = 1,
  shakeAtFrames = [],
  shakeMagnitude = 14,
  perspective = 1200,
  children,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = interpolate(frame, [0, Math.max(1, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  let scale = 1;
  let tx = 0;
  let ty = 0;
  let rot = 0;

  if (motion === "push-in") {
    scale = 1 + 0.065 * intensity * p;
  } else if (motion === "pull-out") {
    scale = 1 + 0.07 * intensity * (1 - p);
  } else if (motion === "pan-left") {
    scale = 1.06;
    tx = interpolate(p, [0, 1], [24 * intensity, -24 * intensity]);
  } else if (motion === "pan-right") {
    scale = 1.06;
    tx = interpolate(p, [0, 1], [-24 * intensity, 24 * intensity]);
  } else if (motion === "drift") {
    scale = 1.04 + 0.025 * Math.sin(frame / 45);
    tx = Math.sin(frame / 38) * 10 * intensity;
    ty = Math.cos(frame / 52) * 7 * intensity;
    rot = Math.sin(frame / 65) * 0.45 * intensity;
  }

  // Impact camera shake around specified hit frames (e.g. stamp slam, headline drop)
  let shakeX = 0;
  let shakeY = 0;
  let shakeRot = 0;
  for (const hit of shakeAtFrames) {
    const dt = frame - hit;
    if (dt >= 0 && dt <= 14) {
      const decay = Math.exp(-dt * 0.28);
      shakeX += Math.sin(dt * 3.9) * shakeMagnitude * decay;
      shakeY += Math.cos(dt * 4.7) * (shakeMagnitude * 0.72) * decay;
      shakeRot += Math.sin(dt * 3.1) * 0.9 * decay;
    }
  }

  return (
    <AbsoluteFill style={{ perspective, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transform: `translate3d(${(tx + shakeX).toFixed(2)}px, ${(ty + shakeY).toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotate(${(rot + shakeRot).toFixed(2)}deg)`,
          transformOrigin: "center center",
          willChange: "transform",
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ============================================================================
// 2. FILM ATMOSPHERE (Backdrop/B-Roll Grading + Grain + Light Leak + HUD)
// ============================================================================
export const FilmAtmosphere: React.FC<{
  theme?: MotionThemeId;
  accentColor?: string;
  backgroundImageUrl?: string;
  backgroundDim?: number; // 0 to 0.92
  backgroundBlur?: number;
  showGrid?: boolean;
  gridOpacity?: number;
  showLightLeak?: boolean;
  showVignette?: boolean;
  showGrain?: boolean;
  hudFrame?: boolean;
  sceneTag?: string;
  sceneCounter?: string;
}> = ({
  theme = "editorial_dark",
  accentColor,
  backgroundImageUrl,
  backgroundDim = 0.62,
  backgroundBlur = 2,
  showGrid = true,
  gridOpacity = 0.08,
  showLightLeak = true,
  showVignette = true,
  showGrain = true,
  hudFrame = false,
  sceneTag,
  sceneCounter,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const pal = getMotionTheme(theme, accentColor);
  const fontMono = loadVideoFont("Inter");

  const leakX = interpolate(Math.sin(frame / 55), [-1, 1], [-12, 18]);
  const leakY = interpolate(Math.cos(frame / 68), [-1, 1], [-8, 12]);
  const grainShift = (frame % 6) * 19;

  return (
    <AbsoluteFill style={{ background: pal.bgGradient, overflow: "hidden" }}>
      {backgroundImageUrl && (
        <AbsoluteFill>
          <Img
            src={backgroundImageUrl}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              filter: `blur(${backgroundBlur}px) saturate(0.88) contrast(1.08)`,
              transform: "scale(1.05)",
            }}
          />
          <AbsoluteFill
            style={{
              background: pal.isLight
                ? `rgba(244, 239, 228, ${backgroundDim})`
                : `linear-gradient(180deg, rgba(4, 10, 16, ${Math.min(0.95, backgroundDim + 0.14)}) 0%, rgba(6, 14, 22, ${backgroundDim}) 48%, rgba(4, 9, 14, ${Math.min(0.96, backgroundDim + 0.2)}) 100%)`,
            }}
          />
        </AbsoluteFill>
      )}

      {/* Subtle architectural / broadcast grid */}
      {showGrid && (
        <AbsoluteFill
          style={{
            opacity: gridOpacity,
            backgroundImage: `linear-gradient(${pal.isLight ? "rgba(15,23,42,0.22)" : "rgba(255,255,255,0.22)"} 1px, transparent 1px), linear-gradient(90deg, ${pal.isLight ? "rgba(15,23,42,0.22)" : "rgba(255,255,255,0.22)"} 1px, transparent 1px)`,
            backgroundSize: "72px 72px",
            transform: `translate3d(0, ${((frame * 0.35) % 72).toFixed(1)}px, 0)`,
          }}
        />
      )}

      {/* Soft ambient studio light leak */}
      {showLightLeak && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background: `radial-gradient(circle at ${22 + leakX}% ${18 + leakY}%, ${pal.accentSoft} 0%, transparent 46%), radial-gradient(circle at ${82 - leakX}% ${82 - leakY}%, ${pal.secondary}22 0%, transparent 44%)`,
          }}
        />
      )}

      {/* Subtle organic film grain */}
      {showGrain && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: pal.isLight ? 0.045 : 0.055,
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.85) 0.7px, transparent 0.7px), radial-gradient(rgba(0,0,0,0.8) 0.7px, transparent 0.7px)",
            backgroundSize: "18px 18px",
            backgroundPosition: `${grainShift}px ${grainShift * 0.7}px, ${grainShift + 9}px ${grainShift + 9}px`,
          }}
        />
      )}

      {/* Optical lens vignette */}
      {showVignette && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background: pal.isLight
              ? "radial-gradient(ellipse at center, transparent 58%, rgba(40, 28, 12, 0.24) 100%)"
              : "radial-gradient(ellipse at center, transparent 48%, rgba(0, 0, 0, 0.68) 100%)",
          }}
        />
      )}

      {/* Optional broadcast viewfinder corners & scene pill */}
      {(hudFrame || sceneTag || sceneCounter) && (
        <AbsoluteFill style={{ pointerEvents: "none", padding: height > width ? "78px 66px" : "58px 88px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            {sceneTag ? (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 18px",
                  borderRadius: 999,
                  background: pal.isLight ? "rgba(17,24,39,0.08)" : "rgba(255,255,255,0.07)",
                  border: `1px solid ${pal.accent}66`,
                  fontFamily: fontMono,
                  fontSize: height > width ? 20 : 18,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: pal.accent,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: pal.accent,
                    boxShadow: `0 0 12px ${pal.accent}`,
                  }}
                />
                <span>{sceneTag}</span>
              </div>
            ) : (
              <div />
            )}

            {sceneCounter && (
              <div
                style={{
                  fontFamily: fontMono,
                  fontSize: height > width ? 22 : 19,
                  fontWeight: 700,
                  letterSpacing: "0.18em",
                  color: pal.textMuted,
                }}
              >
                {sceneCounter}
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

// ============================================================================
// 3. KINETIC HEADLINE (Word-by-Word Masked Spring Reveal + Marker Highlight)
// ============================================================================
export const KineticHeadline: React.FC<{
  text: string;
  highlightWords?: string[];
  theme?: MotionThemeId;
  accentColor?: string;
  font?: string;
  fontSize?: number;
  align?: "left" | "center" | "right";
  startFrame?: number;
  wordStagger?: number;
  highlightStyle?: "color" | "pill" | "underline";
  maxWidth?: number | string;
}> = ({
  text,
  highlightWords = [],
  theme = "editorial_dark",
  accentColor,
  font = "BricolageGrotesque",
  fontSize,
  align = "left",
  startFrame = 0,
  wordStagger = 3,
  highlightStyle = "color",
  maxWidth = "100%",
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const pal = getMotionTheme(theme, accentColor);
  const fontFamily = loadVideoFont(font as any);
  const resolvedSize = fontSize ?? (height > width ? 74 : 68);

  const normHighlights = new Set(
    highlightWords.map((w) =>
      w
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ""),
    ),
  );

  const words = String(text || "").split(/\s+/).filter(Boolean);

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
        gap: `${Math.round(resolvedSize * 0.16)}px ${Math.round(resolvedSize * 0.25)}px`,
        maxWidth,
        fontFamily,
        fontSize: resolvedSize,
        fontWeight: 800,
        lineHeight: 1.08,
        letterSpacing: "-0.025em",
      }}
    >
      {words.map((word, idx) => {
        const cleanW = word
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        const isHighlighted = normHighlights.has(cleanW);
        const f = Math.max(0, frame - (startFrame + idx * wordStagger));
        const prog = spring({
          frame: f,
          fps,
          config: { damping: 16, stiffness: 170, mass: 0.7 },
        });
        const y = interpolate(prog, [0, 1], [resolvedSize * 0.9, 0]);
        const op = interpolate(prog, [0, 0.45], [0, 1], { extrapolateRight: "clamp" });

        return (
          <span
            key={`${word}_${idx}`}
            style={{
              display: "inline-block",
              overflow: "hidden",
              paddingBottom: 6,
              marginBottom: -6,
            }}
          >
            <span
              style={{
                display: "inline-block",
                transform: `translate3d(0, ${y.toFixed(1)}px, 0)`,
                opacity: op,
                color:
                  isHighlighted && highlightStyle === "pill"
                    ? pal.highlightText
                    : isHighlighted
                      ? pal.accent
                      : pal.text,
                background:
                  isHighlighted && highlightStyle === "pill" ? pal.highlightBg : "transparent",
                padding: isHighlighted && highlightStyle === "pill" ? "2px 16px 6px" : "0",
                borderRadius: isHighlighted && highlightStyle === "pill" ? 14 : 0,
                borderBottom:
                  isHighlighted && highlightStyle === "underline"
                    ? `6px solid ${pal.accent}`
                    : "none",
                textShadow: pal.isLight ? "none" : "0 10px 28px rgba(0,0,0,0.5)",
              }}
            >
              {word}
            </span>
          </span>
        );
      })}
    </div>
  );
};

// ============================================================================
// 4. EDITORIAL HIGHLIGHT CARD (Vox / Johnny Harris 3D Article / Quote Clipping)
// ============================================================================
export const EditorialHighlightCard: React.FC<{
  source: string;
  date?: string;
  headline: string;
  excerpt: string;
  highlightPhrase?: string;
  theme?: MotionThemeId;
  accentColor?: string;
  startFrame?: number;
  highlightDelay?: number;
  tiltDeg?: number;
  width?: number | string;
}> = ({
  source,
  date,
  headline,
  excerpt,
  highlightPhrase,
  theme = "vox_paper",
  accentColor,
  startFrame = 0,
  highlightDelay = 16,
  tiltDeg = -1.6,
  width = 880,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = getMotionTheme(theme, accentColor);
  const serifFont = loadVideoFont("PlayfairDisplay");
  const sansFont = loadVideoFont("Inter");

  const enter = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 16, stiffness: 120, mass: 0.9 },
  });

  const hlProg = interpolate(
    frame,
    [startFrame + highlightDelay, startFrame + highlightDelay + 22],
    [0, 100],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const y = interpolate(enter, [0, 1], [90, 0]);
  const rotX = interpolate(enter, [0, 1], [18, 2]);
  const scale = interpolate(enter, [0, 1], [0.92, 1]);
  const opacity = interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: "clamp" });

  // Split excerpt around highlightPhrase if present
  const parts: Array<{ text: string; hit: boolean }> = [];
  if (highlightPhrase && excerpt.toLowerCase().includes(highlightPhrase.toLowerCase())) {
    const idx = excerpt.toLowerCase().indexOf(highlightPhrase.toLowerCase());
    if (idx > 0) parts.push({ text: excerpt.slice(0, idx), hit: false });
    parts.push({ text: excerpt.slice(idx, idx + highlightPhrase.length), hit: true });
    if (idx + highlightPhrase.length < excerpt.length) {
      parts.push({ text: excerpt.slice(idx + highlightPhrase.length), hit: false });
    }
  } else {
    parts.push({ text: excerpt, hit: false });
  }

  return (
    <div
      style={{
        width,
        maxWidth: "92%",
        background: pal.surface,
        border: `1.5px solid ${pal.surfaceBorder}`,
        borderRadius: 24,
        padding: "36px 42px",
        boxShadow: "0 34px 90px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.22)",
        transform: `translate3d(0, ${y.toFixed(1)}px, 0) rotate(${tiltDeg}deg) rotateX(${rotX.toFixed(1)}deg) scale(${scale.toFixed(3)})`,
        opacity,
        position: "relative",
      }}
    >
      {/* Top newspaper masthead bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: 16,
          marginBottom: 20,
          borderBottom: `2px solid ${pal.isLight ? "rgba(17,24,39,0.16)" : "rgba(255,255,255,0.14)"}`,
          fontFamily: sansFont,
        }}
      >
        <span
          style={{
            fontSize: 19,
            fontWeight: 800,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: pal.accent,
          }}
        >
          {source}
        </span>
        {date && (
          <span style={{ fontSize: 17, fontWeight: 600, color: pal.textMuted }}>{date}</span>
        )}
      </div>

      {/* Editorial headline */}
      <div
        style={{
          fontFamily: serifFont,
          fontSize: 40,
          fontWeight: 800,
          lineHeight: 1.15,
          color: pal.text,
          marginBottom: 22,
        }}
      >
        {headline}
      </div>

      {/* Excerpt with animated fluorescent highlighter sweep */}
      <div
        style={{
          fontFamily: sansFont,
          fontSize: 28,
          lineHeight: 1.5,
          color: pal.isLight ? "#1f2937" : "#e2e8f0",
          fontWeight: 500,
        }}
      >
        {parts.map((p, idx) =>
          p.hit ? (
            <span
              key={idx}
              style={{
                position: "relative",
                display: "inline",
                padding: "2px 8px",
                borderRadius: 6,
                fontWeight: 800,
                color: pal.highlightText,
                backgroundImage: `linear-gradient(90deg, ${pal.highlightBg} ${hlProg.toFixed(1)}%, transparent ${hlProg.toFixed(1)}%)`,
                boxDecorationBreak: "clone",
              }}
            >
              {p.text}
            </span>
          ) : (
            <span key={idx}>{p.text}</span>
          ),
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 5. DOCUMENT STAMP CARD (3D Contract / Invoice / Report / Case File + Stamp)
// ============================================================================
export const DocumentStampCard: React.FC<{
  category?: string;
  title: string;
  subtitle?: string;
  rows: Array<{ label: string; value: string; accent?: boolean }>;
  stampText?: string;
  stampColor?: string;
  stampFrame?: number;
  showScanLine?: boolean;
  iconUrl?: string;
  iconName?: string;
  theme?: MotionThemeId;
  accentColor?: string;
  startFrame?: number;
  width?: number | string;
}> = ({
  category = "DOCUMENTO OFICIAL",
  title,
  subtitle,
  rows,
  stampText,
  stampColor = "#ef4444",
  stampFrame = 26,
  showScanLine = true,
  iconUrl,
  iconName = "FileText",
  theme = "editorial_dark",
  accentColor,
  startFrame = 0,
  width = 860,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = getMotionTheme(theme, accentColor);
  const sansFont = loadVideoFont("Inter");
  const displayFont = loadVideoFont("BricolageGrotesque");

  const enter = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 16, stiffness: 135, mass: 0.85 },
  });

  const stampSpring = spring({
    frame: Math.max(0, frame - (startFrame + stampFrame)),
    fps,
    config: { damping: 11, stiffness: 220, mass: 0.65 },
  });

  const showStamp = Boolean(stampText) && frame >= startFrame + stampFrame;
  const stampScale = interpolate(stampSpring, [0, 1], [2.4, 1]);
  const stampOp = interpolate(stampSpring, [0, 0.3], [0, 1], { extrapolateRight: "clamp" });

  // Scan laser sweep
  const scanPct = interpolate((frame - startFrame) % 90, [0, 45, 90], [0, 100, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        width,
        maxWidth: "92%",
        background: pal.surface,
        border: `1.5px solid ${pal.surfaceBorder}`,
        borderRadius: 28,
        padding: stampText ? "36px 40px 108px" : "36px 40px",
        boxShadow: "0 36px 96px rgba(0,0,0,0.58), inset 0 1px 0 rgba(255,255,255,0.16)",
        transform: `translate3d(0, ${interpolate(enter, [0, 1], [75, 0]).toFixed(1)}px, 0) rotateY(${interpolate(enter, [0, 1], [-12, -2]).toFixed(1)}deg) scale(${interpolate(enter, [0, 1], [0.92, 1]).toFixed(3)})`,
        opacity: interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
        position: "relative",
        overflow: "hidden",
        fontFamily: sansFont,
      }}
    >
      {/* Animated laser scan bar */}
      {showScanLine && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: `${scanPct.toFixed(1)}%`,
            height: 3,
            background: `linear-gradient(90deg, transparent, ${pal.accent}, transparent)`,
            boxShadow: `0 0 22px ${pal.accent}`,
            opacity: 0.45,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 26 }}>
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: 20,
            background: pal.accentSoft,
            border: `1.5px solid ${pal.accent}55`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {iconUrl ? (
            <Img src={iconUrl} style={{ width: 46, height: 46, objectFit: "contain" }} />
          ) : (
            <StudioIcon name={iconName} size={36} color={pal.accent} />
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 16,
              fontWeight: 800,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: pal.accent,
              marginBottom: 4,
            }}
          >
            {category}
          </div>
          <div
            style={{
              fontFamily: displayFont,
              fontSize: 36,
              fontWeight: 800,
              color: pal.text,
              lineHeight: 1.12,
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div style={{ fontSize: 20, color: pal.textMuted, marginTop: 4 }}>{subtitle}</div>
          )}
        </div>
      </div>

      {/* Key/Value Data Rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {rows.map((row, i) => {
          const rowSpring = spring({
            frame: Math.max(0, frame - (startFrame + 6 + i * 4)),
            fps,
            config: { damping: 18, stiffness: 160 },
          });
          return (
            <div
              key={`${row.label}_${i}`}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 18,
                padding: "16px 22px",
                borderRadius: 16,
                background: row.accent
                  ? pal.accentSoft
                  : pal.isLight
                    ? "rgba(15,23,42,0.05)"
                    : "rgba(255,255,255,0.045)",
                border: `1px solid ${row.accent ? `${pal.accent}66` : "rgba(255,255,255,0.07)"}`,
                transform: `translate3d(${interpolate(rowSpring, [0, 1], [34, 0]).toFixed(1)}px, 0, 0)`,
                opacity: interpolate(rowSpring, [0, 0.45], [0, 1], { extrapolateRight: "clamp" }),
              }}
            >
              <span style={{ fontSize: 22, color: pal.textMuted, fontWeight: 600 }}>{row.label}</span>
              <span
                style={{
                  fontSize: 25,
                  color: row.accent ? pal.accent : pal.text,
                  fontWeight: 800,
                  textAlign: "right",
                }}
              >
                {row.value}
              </span>
            </div>
          );
        })}
      </div>

      {/* Spring-slammed rubber stamp (placed in reserved footer zone so it never covers data rows) */}
      {showStamp && (
        <div
          style={{
            position: "absolute",
            right: 36,
            bottom: 22,
            transform: `rotate(-5deg) scale(${stampScale.toFixed(3)})`,
            opacity: stampOp,
            padding: "10px 26px",
            borderRadius: 14,
            border: `4px solid ${stampColor}`,
            background: `${stampColor}24`,
            color: stampColor,
            fontFamily: displayFont,
            fontSize: 30,
            fontWeight: 900,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            boxShadow: `0 12px 38px ${stampColor}44`,
          }}
        >
          {stampText}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 6. NOTIFICATION STACK (Cascading Glassmorphism iOS / System / Alert Cards)
// ============================================================================
export const NotificationStack: React.FC<{
  items: Array<{
    app: string;
    title: string;
    body: string;
    time?: string;
    iconUrl?: string;
    iconName?: string;
    accentColor?: string;
    delayFrames?: number;
  }>;
  theme?: MotionThemeId;
  startFrame?: number;
  width?: number | string;
}> = ({ items, theme = "apple_glass", startFrame = 0, width = 820 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = getMotionTheme(theme);
  const sansFont = loadVideoFont("Inter");

  return (
    <div style={{ width, maxWidth: "92%", display: "flex", flexDirection: "column", gap: 18, fontFamily: sansFont }}>
      {items.map((item, idx) => {
        const delay = item.delayFrames ?? idx * 14;
        const f = Math.max(0, frame - (startFrame + delay));
        const sp = spring({ frame: f, fps, config: { damping: 14, stiffness: 165, mass: 0.75 } });
        const acc = item.accentColor || pal.accent;
        const visible = frame >= startFrame + delay;
        if (!visible) return null;

        return (
          <div
            key={`${item.title}_${idx}`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 20,
              padding: "22px 26px",
              borderRadius: 24,
              background: pal.surface,
              border: `1.5px solid ${acc}55`,
              boxShadow: "0 24px 60px rgba(0,0,0,0.48), inset 0 1px 0 rgba(255,255,255,0.18)",
              transform: `translate3d(0, ${interpolate(sp, [0, 1], [-48, 0]).toFixed(1)}px, 0) scale(${interpolate(sp, [0, 1], [0.9, 1]).toFixed(3)})`,
              opacity: interpolate(sp, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
            }}
          >
            <div
              style={{
                width: 66,
                height: 66,
                borderRadius: 18,
                background: `${acc}26`,
                border: `1.5px solid ${acc}66`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {item.iconUrl ? (
                <Img src={item.iconUrl} style={{ width: 42, height: 42, objectFit: "contain" }} />
              ) : (
                <StudioIcon name={item.iconName || "Bell"} size={32} color={acc} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <span
                  style={{
                    fontSize: 16,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: acc,
                  }}
                >
                  {item.app}
                </span>
                <span style={{ fontSize: 16, color: pal.textMuted, fontWeight: 600 }}>
                  {item.time || "ahora"}
                </span>
              </div>
              <div style={{ fontSize: 25, fontWeight: 800, color: pal.text, lineHeight: 1.2 }}>
                {item.title}
              </div>
              <div style={{ fontSize: 21, color: pal.textMuted, marginTop: 4, lineHeight: 1.35 }}>
                {item.body}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ============================================================================
// 7. HERO METRIC CARD (3D Glass Counter + Trend Delta + Animated Sparkline)
// ============================================================================
export const HeroMetricCard: React.FC<{
  label: string;
  from?: number;
  to?: number;
  /** Optional shorthand alias for `to` (accepts number or formatted string like "98.4%", "10X", "$3.2B"). */
  value?: number | string;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  delta?: string;
  /** Optional shorthand alias for `delta`. */
  trend?: string;
  deltaPositive?: boolean;
  caption?: string;
  sparkline?: number[];
  iconUrl?: string;
  theme?: MotionThemeId;
  accentColor?: string;
  startFrame?: number;
  countDurationFrames?: number;
  width?: number | string;
}> = ({
  label,
  from = 0,
  to,
  value,
  prefix = "",
  suffix = "",
  decimals,
  delta,
  trend,
  deltaPositive = true,
  caption,
  sparkline = [18, 26, 23, 38, 49, 44, 68, 86, 100],
  iconUrl,
  theme = "apple_glass",
  accentColor,
  startFrame = 0,
  countDurationFrames = 36,
  width = 780,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = getMotionTheme(theme, accentColor);
  const displayFont = loadVideoFont("BricolageGrotesque");
  const sansFont = loadVideoFont("Inter");

  const resolvedDelta = delta ?? trend;

  const enter = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 15, stiffness: 140 },
  });

  const countProg = interpolate(frame, [startFrame + 4, startFrame + 4 + countDurationFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const eased = 1 - Math.pow(1 - countProg, 3);

  // Gracefully resolve numeric target from either `to` or `value` (never render NaN)
  let resolvedPrefix = prefix;
  let resolvedSuffix = suffix;
  let numericTarget: number | null = typeof to === "number" && Number.isFinite(to) ? to : null;
  let autoDecimals = decimals ?? 0;
  let literalFallback: string | null = null;

  if (numericTarget === null && value !== undefined) {
    if (typeof value === "number" && Number.isFinite(value)) {
      numericTarget = value;
    } else if (typeof value === "string") {
      const m = value.trim().match(/^([^0-9+-]*)([+-]?\d+(?:[.,]\d+)?)(.*)$/);
      if (m) {
        const parsed = parseFloat(m[2].replace(",", "."));
        if (Number.isFinite(parsed)) {
          numericTarget = parsed;
          if (!resolvedPrefix && m[1]) resolvedPrefix = m[1];
          if (!resolvedSuffix && m[3]) resolvedSuffix = m[3];
          if (decimals === undefined && m[2].includes(".")) {
            autoDecimals = m[2].split(".")[1].length;
          }
        } else {
          literalFallback = value;
        }
      } else {
        literalFallback = value;
      }
    }
  }

  let formatted: string;
  if (numericTarget !== null) {
    const safeFrom = Number.isFinite(from) ? from : 0;
    const currentVal = safeFrom + (numericTarget - safeFrom) * eased;
    formatted = currentVal.toLocaleString("es-ES", {
      minimumFractionDigits: autoDecimals,
      maximumFractionDigits: autoDecimals,
    });
  } else {
    formatted = literalFallback ?? "0";
  }

  const sheenX = interpolate((frame - startFrame) % 110, [0, 60, 110], [-120, 160, 160]);

  // Build crisp sparkline path
  const sw = 680;
  const sh = 110;
  const minV = Math.min(...sparkline);
  const maxV = Math.max(...sparkline, minV + 1);
  const pts = sparkline.map((v, i) => {
    const px = (i / Math.max(1, sparkline.length - 1)) * sw;
    const py = sh - ((v - minV) / (maxV - minV)) * (sh - 20) - 10;
    return [px, py] as const;
  });
  const lineD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const areaD = `${lineD} L ${sw} ${sh} L 0 ${sh} Z`;

  return (
    <div
      style={{
        width,
        maxWidth: "92%",
        background: pal.surface,
        border: `1.5px solid ${pal.surfaceBorder}`,
        borderRadius: 30,
        padding: "38px 42px",
        boxShadow: "0 36px 96px rgba(0,0,0,0.58), inset 0 1px 0 rgba(255,255,255,0.22)",
        transform: `translate3d(0, ${interpolate(enter, [0, 1], [65, 0]).toFixed(1)}px, 0) scale(${interpolate(enter, [0, 1], [0.92, 1]).toFixed(3)})`,
        opacity: interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
        position: "relative",
        overflow: "hidden",
        fontFamily: sansFont,
      }}
    >
      {/* Specular light sweep */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          width: 140,
          left: `${sheenX}%`,
          background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.08), transparent)",
          transform: "skewX(-20deg)",
          pointerEvents: "none",
        }}
      />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {iconUrl && <Img src={iconUrl} style={{ width: 42, height: 42, objectFit: "contain" }} />}
          <span
            style={{
              fontSize: 21,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: pal.textMuted,
            }}
          >
            {label}
          </span>
        </div>

        {resolvedDelta && (
          <span
            style={{
              padding: "8px 16px",
              borderRadius: 999,
              fontSize: 20,
              fontWeight: 800,
              background: deltaPositive ? "rgba(16,185,129,0.2)" : "rgba(239,68,68,0.2)",
              border: `1px solid ${deltaPositive ? "#10b981" : "#ef4444"}`,
              color: deltaPositive ? "#34d399" : "#f87171",
            }}
          >
            {resolvedDelta}
          </span>
        )}
      </div>

      <div
        style={{
          fontFamily: displayFont,
          fontSize: 92,
          fontWeight: 900,
          letterSpacing: "-0.03em",
          lineHeight: 1.02,
          color: pal.text,
          marginBottom: caption ? 10 : 20,
        }}
      >
        <span style={{ color: pal.accent }}>{resolvedPrefix}</span>
        {formatted}
        <span style={{ color: pal.accent, fontSize: 64 }}>{resolvedSuffix}</span>
      </div>

      {caption && (
        <div style={{ fontSize: 22, color: pal.textMuted, marginBottom: 20, fontWeight: 500 }}>
          {caption}
        </div>
      )}

      {/* Animated SVG sparkline */}
      <div style={{ width: "100%", height: sh, overflow: "hidden" }}>
        <svg viewBox={`0 0 ${sw} ${sh}`} width="100%" height={sh} style={{ display: "block" }}>
          <defs>
            <linearGradient id="mgSparkGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={pal.accent} stopOpacity="0.42" />
              <stop offset="100%" stopColor={pal.accent} stopOpacity="0" />
            </linearGradient>
            <clipPath id="mgSparkReveal">
              <rect x="0" y="0" width={sw * eased} height={sh} />
            </clipPath>
          </defs>
          <g clipPath="url(#mgSparkReveal)">
            <path d={areaD} fill="url(#mgSparkGrad)" />
            <path d={lineD} fill="none" stroke={pal.accent} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>
      </div>
    </div>
  );
};

// ============================================================================
// 8. SPLIT COMPARE STAGE (Before/After, Myth/Fact, Brand A vs Brand B)
// ============================================================================
export const SplitCompareStage: React.FC<{
  left: { tag: string; title: string; points: string[]; accentColor?: string; imageUrl?: string; iconUrl?: string };
  right: { tag: string; title: string; points: string[]; accentColor?: string; imageUrl?: string; iconUrl?: string };
  centerBadge?: string;
  theme?: MotionThemeId;
  startFrame?: number;
}> = ({ left, right, centerBadge = "VS", theme = "editorial_dark", startFrame = 0 }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const pal = getMotionTheme(theme);
  const displayFont = loadVideoFont("BricolageGrotesque");
  const sansFont = loadVideoFont("Inter");

  const leftSp = spring({ frame: Math.max(0, frame - startFrame), fps, config: { damping: 16, stiffness: 140 } });
  const rightSp = spring({ frame: Math.max(0, frame - (startFrame + 8)), fps, config: { damping: 16, stiffness: 140 } });
  const badgeSp = spring({ frame: Math.max(0, frame - (startFrame + 14)), fps, config: { damping: 12, stiffness: 210 } });

  const renderPanel = (
    side: typeof left,
    sp: number,
    dir: -1 | 1,
    defaultAcc: string,
  ) => {
    const acc = side.accentColor || defaultAcc;
    return (
      <div
        style={{
          flex: 1,
          background: pal.surface,
          border: `2px solid ${acc}66`,
          borderRadius: 26,
          padding: isVertical ? "28px 30px" : "34px 36px",
          boxShadow: "0 28px 75px rgba(0,0,0,0.5)",
          transform: isVertical
            ? `translate3d(0, ${(dir * interpolate(sp, [0, 1], [60, 0])).toFixed(1)}px, 0)`
            : `translate3d(${(dir * interpolate(sp, [0, 1], [70, 0])).toFixed(1)}px, 0, 0)`,
          opacity: interpolate(sp, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
          display: "flex",
          flexDirection: "column",
          gap: 14,
          fontFamily: sansFont,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span
            style={{
              padding: "6px 14px",
              borderRadius: 999,
              background: `${acc}24`,
              border: `1px solid ${acc}66`,
              color: acc,
              fontSize: 16,
              fontWeight: 800,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
            }}
          >
            {side.tag}
          </span>
          {side.iconUrl && <Img src={side.iconUrl} style={{ width: 46, height: 46, objectFit: "contain" }} />}
        </div>

        <div style={{ fontFamily: displayFont, fontSize: isVertical ? 36 : 40, fontWeight: 800, color: pal.text, lineHeight: 1.1 }}>
          {side.title}
        </div>

        {side.imageUrl && (
          <div style={{ width: "100%", height: isVertical ? 190 : 220, borderRadius: 16, overflow: "hidden" }}>
            <Img src={side.imageUrl} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {side.points.map((pt, i) => (
            <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 12, fontSize: 22, color: pal.textMuted, lineHeight: 1.35 }}>
              <span style={{ color: acc, fontWeight: 900, fontSize: 22 }}>•</span>
              <span>{pt}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      style={{
        width: "92%",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        gap: isVertical ? 26 : 32,
        position: "relative",
        alignItems: "stretch",
      }}
    >
      {renderPanel(left, leftSp, -1, "#ef4444")}
      {renderPanel(right, rightSp, 1, "#10b981")}

      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: `translate(-50%, -50%) scale(${badgeSp.toFixed(3)})`,
          width: 82,
          height: 82,
          borderRadius: 999,
          background: pal.accent,
          color: pal.highlightText,
          fontFamily: displayFont,
          fontSize: 28,
          fontWeight: 900,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 12px 36px ${pal.accent}66, 0 0 0 8px ${pal.bg}`,
          zIndex: 10,
        }}
      >
        {centerBadge}
      </div>
    </div>
  );
};

// ============================================================================
// 9. CALLOUT STAGE (Real Photo/Map/Product Framed in 3D + Animated Callout Pins)
// ============================================================================
export const CalloutStage: React.FC<{
  imageUrl: string;
  caption?: string;
  pins: Array<{
    xPct: number; // 10 to 90
    yPct: number; // 10 to 90
    label: string;
    sublabel?: string;
    color?: string;
    delayFrames?: number;
  }>;
  theme?: MotionThemeId;
  accentColor?: string;
  startFrame?: number;
  width?: number | string;
  height?: number;
}> = ({
  imageUrl,
  caption,
  pins,
  theme = "editorial_dark",
  accentColor,
  startFrame = 0,
  width = 920,
  height = 600,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = getMotionTheme(theme, accentColor);
  const sansFont = loadVideoFont("Inter");

  const enter = spring({ frame: Math.max(0, frame - startFrame), fps, config: { damping: 16, stiffness: 130 } });

  return (
    <div
      style={{
        width,
        maxWidth: "92%",
        transform: `translate3d(0, ${interpolate(enter, [0, 1], [60, 0]).toFixed(1)}px, 0) scale(${interpolate(enter, [0, 1], [0.94, 1]).toFixed(3)})`,
        opacity: interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
        fontFamily: sansFont,
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height,
          borderRadius: 26,
          overflow: "hidden",
          border: `2px solid ${pal.surfaceBorder}`,
          boxShadow: "0 34px 90px rgba(0,0,0,0.6)",
        }}
      >
        <Img
          src={imageUrl}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
        <AbsoluteFill
          style={{
            background: "linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.38) 100%)",
          }}
        />

        {pins.map((pin, i) => {
          const delay = pin.delayFrames ?? 10 + i * 12;
          const sp = spring({
            frame: Math.max(0, frame - (startFrame + delay)),
            fps,
            config: { damping: 14, stiffness: 180 },
          });
          const pinColor = pin.color || pal.accent;
          const pulse = 1 + 0.45 * Math.abs(Math.sin((frame - startFrame) / 14 + i));
          const alignRight = pin.xPct > 55;

          return (
            <div
              key={`${pin.label}_${i}`}
              style={{
                position: "absolute",
                left: `${pin.xPct}%`,
                top: `${pin.yPct}%`,
                transform: `translate(-50%, -50%) scale(${sp.toFixed(3)})`,
                opacity: interpolate(sp, [0, 0.3], [0, 1], { extrapolateRight: "clamp" }),
                zIndex: 5 + i,
              }}
            >
              {/* Pulsing target ring */}
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: 34,
                  height: 34,
                  borderRadius: 999,
                  border: `3px solid ${pinColor}`,
                  transform: `translate(-50%, -50%) scale(${pulse.toFixed(2)})`,
                  opacity: 0.55,
                }}
              />
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 999,
                  background: pinColor,
                  border: "3px solid #ffffff",
                  boxShadow: `0 0 18px ${pinColor}`,
                }}
              />

              {/* Floating callout pill */}
              <div
                style={{
                  position: "absolute",
                  top: -16,
                  ...(alignRight ? { right: 28 } : { left: 28 }),
                  minWidth: 190,
                  maxWidth: 310,
                  padding: "12px 18px",
                  borderRadius: 14,
                  background: "rgba(9, 15, 26, 0.92)",
                  border: `1.5px solid ${pinColor}`,
                  boxShadow: "0 16px 40px rgba(0,0,0,0.55)",
                  whiteSpace: "nowrap",
                }}
              >
                <div style={{ fontSize: 20, fontWeight: 800, color: "#ffffff" }}>{pin.label}</div>
                {pin.sublabel && (
                  <div style={{ fontSize: 16, color: "#cbd5e1", marginTop: 2 }}>{pin.sublabel}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {caption && (
        <div
          style={{
            marginTop: 14,
            textAlign: "center",
            fontSize: 20,
            color: pal.textMuted,
            fontWeight: 600,
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 10. EDITORIAL PHOTO PIN (Polaroid / Archive Photo with Tape & Deep Shadow)
// ============================================================================
export const EditorialPhotoPin: React.FC<{
  imageUrl: string;
  caption?: string;
  yearTag?: string;
  tiltDeg?: number;
  startFrame?: number;
  width?: number;
  height?: number;
}> = ({
  imageUrl,
  caption,
  yearTag,
  tiltDeg = -2.4,
  startFrame = 0,
  width = 640,
  height = 460,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sansFont = loadVideoFont("Inter");

  const enter = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 14, stiffness: 130, mass: 0.85 },
  });

  return (
    <div
      style={{
        width,
        background: "#faf7f0",
        padding: "18px 18px 28px",
        borderRadius: 10,
        boxShadow: "0 36px 84px rgba(0,0,0,0.62)",
        transform: `translate3d(0, ${interpolate(enter, [0, 1], [80, 0]).toFixed(1)}px, 0) rotate(${tiltDeg}deg) scale(${interpolate(enter, [0, 1], [0.88, 1]).toFixed(3)})`,
        opacity: interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
        position: "relative",
        fontFamily: sansFont,
      }}
    >
      {/* Translucent top masking tape */}
      <div
        style={{
          position: "absolute",
          top: -18,
          left: "50%",
          transform: "translateX(-50%) rotate(-1.5deg)",
          width: 150,
          height: 36,
          background: "rgba(250, 232, 178, 0.72)",
          boxShadow: "0 4px 12px rgba(0,0,0,0.22)",
        }}
      />

      <div style={{ width: "100%", height, overflow: "hidden", borderRadius: 4, position: "relative" }}>
        <Img src={imageUrl} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        {yearTag && (
          <div
            style={{
              position: "absolute",
              top: 14,
              left: 14,
              padding: "6px 14px",
              borderRadius: 8,
              background: "rgba(15,23,42,0.85)",
              color: "#facc15",
              fontSize: 18,
              fontWeight: 800,
              letterSpacing: "0.08em",
            }}
          >
            {yearTag}
          </div>
        )}
      </div>

      {caption && (
        <div
          style={{
            marginTop: 18,
            fontSize: 23,
            fontWeight: 700,
            color: "#1f2937",
            textAlign: "center",
            lineHeight: 1.28,
          }}
        >
          {caption}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 11. PROCESS FLOW STRIP (Universal 2-5 Step Progressive Timeline / Pipeline)
// ============================================================================
export const ProcessFlowStrip: React.FC<{
  steps: Array<{
    title: string;
    detail?: string;
    iconUrl?: string;
    iconName?: string;
    accentColor?: string;
  }>;
  theme?: MotionThemeId;
  accentColor?: string;
  startFrame?: number;
  stepIntervalFrames?: number;
}> = ({
  steps,
  theme = "editorial_dark",
  accentColor,
  startFrame = 0,
  stepIntervalFrames = 14,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const pal = getMotionTheme(theme, accentColor);
  const sansFont = loadVideoFont("Inter");

  return (
    <div
      style={{
        width: "92%",
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        gap: isVertical ? 20 : 22,
        alignItems: "stretch",
        fontFamily: sansFont,
      }}
    >
      {steps.map((st, idx) => {
        const sp = spring({
          frame: Math.max(0, frame - (startFrame + idx * stepIntervalFrames)),
          fps,
          config: { damping: 16, stiffness: 150 },
        });
        const acc = st.accentColor || pal.accent;

        return (
          <div
            key={`${st.title}_${idx}`}
            style={{
              flex: 1,
              display: "flex",
              flexDirection: isVertical ? "row" : "column",
              alignItems: isVertical ? "center" : "flex-start",
              gap: 18,
              padding: "24px 26px",
              borderRadius: 22,
              background: pal.surface,
              border: `1.5px solid ${acc}55`,
              boxShadow: "0 22px 60px rgba(0,0,0,0.45)",
              transform: `translate3d(0, ${interpolate(sp, [0, 1], [44, 0]).toFixed(1)}px, 0) scale(${interpolate(sp, [0, 1], [0.94, 1]).toFixed(3)})`,
              opacity: interpolate(sp, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
            }}
          >
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 18,
                background: `${acc}22`,
                border: `1.5px solid ${acc}66`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                position: "relative",
              }}
            >
              {st.iconUrl ? (
                <Img src={st.iconUrl} style={{ width: 42, height: 42, objectFit: "contain" }} />
              ) : (
                <StudioIcon name={st.iconName || "Sparkles"} size={32} color={acc} />
              )}
              <span
                style={{
                  position: "absolute",
                  top: -10,
                  left: -10,
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  background: acc,
                  color: pal.highlightText,
                  fontSize: 14,
                  fontWeight: 900,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {idx + 1}
              </span>
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 25, fontWeight: 800, color: pal.text, lineHeight: 1.18 }}>
                {st.title}
              </div>
              {st.detail && (
                <div style={{ fontSize: 19, color: pal.textMuted, marginTop: 6, lineHeight: 1.35 }}>
                  {st.detail}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ============================================================================
// 12A. VECTOR SHOWCASE (Luminous 3D Pedestal for Iconify / Pixabay Vectors)
// ============================================================================
export const VectorShowcase: React.FC<{
  src: string;
  label?: string;
  sublabel?: string;
  size?: number;
  theme?: MotionThemeId;
  accentColor?: string;
  startFrame?: number;
  float?: boolean;
}> = ({
  src,
  label,
  sublabel,
  size = 240,
  theme = "editorial_dark",
  accentColor,
  startFrame = 0,
  float = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = getMotionTheme(theme, accentColor);
  const displayFont = loadVideoFont("BricolageGrotesque");
  const sansFont = loadVideoFont("Inter");

  const sp = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 13, stiffness: 150, mass: 0.8 },
  });
  const floatY = float ? Math.sin((frame - startFrame) / 18) * 9 : 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 20,
        transform: `translate3d(0, ${(interpolate(sp, [0, 1], [60, 0]) + floatY).toFixed(1)}px, 0) scale(${interpolate(sp, [0, 1], [0.78, 1]).toFixed(3)})`,
        opacity: interpolate(sp, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
      }}
    >
      <div
        style={{
          width: size + 84,
          height: size + 84,
          borderRadius: 48,
          background: `radial-gradient(circle at 30% 25%, ${pal.accent}30 0%, ${pal.surface} 68%)`,
          border: `2px solid ${pal.accent}66`,
          boxShadow: `0 32px 84px rgba(0,0,0,0.55), 0 0 60px ${pal.accent}26, inset 0 1px 0 rgba(255,255,255,0.22)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Img
          src={src}
          style={{
            width: size,
            height: size,
            objectFit: "contain",
            filter: "drop-shadow(0 18px 26px rgba(0,0,0,0.45))",
          }}
        />
      </div>

      {label && (
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: displayFont, fontSize: 34, fontWeight: 800, color: pal.text }}>
            {label}
          </div>
          {sublabel && (
            <div style={{ fontFamily: sansFont, fontSize: 21, color: pal.textMuted, marginTop: 4 }}>
              {sublabel}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 12B. MOTION LOTTIE (Frame-Accurate After Effects Lottie Player for Remotion)
// ============================================================================
export const MotionLottie: React.FC<{
  src: string;
  width?: number;
  height?: number;
  loop?: boolean;
  playbackRate?: number;
  style?: React.CSSProperties;
}> = ({ src, width = 360, height = 360, loop = true, playbackRate = 1, style }) => {
  const [animationData, setAnimationData] = useState<LottieAnimationData | null>(null);
  const [handle] = useState(() => delayRender(`Loading Lottie ${src}`));

  useEffect(() => {
    let cancelled = false;
    fetch(src)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) {
          setAnimationData(json as LottieAnimationData);
          continueRender(handle);
        }
      })
      .catch((err) => {
        console.warn("[MotionLottie] Failed to load:", src, err);
        if (!cancelled) continueRender(handle);
      });
    return () => {
      cancelled = true;
    };
  }, [src, handle]);

  if (!animationData) return null;

  return (
    <Lottie
      animationData={animationData}
      loop={loop}
      playbackRate={playbackRate}
      style={{ width, height, ...style }}
    />
  );
};

// Re-export full LayoutKit suite (invisible guardrails, FitText, SmartCaptions, MotionScene/MotionItem, SmartSfx & single-clock sync)
export {
  SafeCanvas,
  FitText,
  SafeStack,
  SafeRow,
  useSafeArea,
  getSafeAreaInsets,
  SmartCaptions,
  useAudioTranscript,
  syncBeatsToWords,
  MotionScene,
  MotionItem,
  SmartSfx,
  type SafeZonePreset,
  type SafeAreaInsets,
  type SafeAreaMetrics,
  type SmartCaptionWord,
  type SmartCaptionSegment,
  type SmartCaptionAnimation,
  type SmartCaptionPosition,
  type SmartCaptionBoxStyle,
  type SmartCaptionsProps,
  type LoadedAudioTranscript,
  type SyncedBeatResult,
  type MotionEnterPreset,
  type MotionExitPreset,
  type MotionFeel,
  type MotionIdlePreset,
  type MotionSceneProps,
  type MotionItemProps,
  type SmartSfxProps,
} from "./LayoutKit";

