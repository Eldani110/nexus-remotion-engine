import React from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Series,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { z } from "zod";
import { AnimatedIconBadge, type IconAnimationType } from "./IconLibrary";
import { AudioMix } from "./AudioMixLibrary";

export const captionSegmentSchema = z.object({
  text: z.string().min(1),
  startSec: z.number().min(0).optional(),
  endSec: z.number().min(0).optional(),
  highlightWord: z.string().optional(),
});

export const comparisonSideSchema = z.object({
  label: z.string().min(1),
  items: z.array(z.string().min(1)).min(1),
});

export const agentSceneSchema = z.object({
  layout: z
    .enum([
      "hero",
      "icon-focus",
      "stat",
      "bullets",
      "quote",
      "cta",
      "split",
      "comparison",
    ])
    .default("hero"),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  badge: z.string().optional(),
  highlightWord: z.string().optional(),
  ctaText: z.string().optional(),
  // Icons & SVG
  icon: z.string().optional(),
  iconEmoji: z.string().optional(),
  customSvgPath: z.union([z.string(), z.array(z.string())]).optional(),
  iconSize: z.number().min(48).max(320).optional(),
  iconAnimation: z
    .enum(["spring-pop", "pulse", "float", "spin-settle", "bounce"])
    .default("spring-pop"),
  iconGlow: z.boolean().default(true),
  // Data / structured visual content
  statValue: z.string().optional(),
  statLabel: z.string().optional(),
  statTrend: z.enum(["up", "down", "neutral"]).optional(),
  bullets: z.array(z.string().min(1)).optional(),
  comparisonLeft: comparisonSideSchema.optional(),
  comparisonRight: comparisonSideSchema.optional(),
  // Captions / Karaoke
  captions: z.union([z.array(captionSegmentSchema), z.array(z.string())]).optional(),
  narration: z.string().optional(),
  // Colors & Media
  backgroundColor: z.string().default("#0b1120"),
  accentColor: z.string().default("#38bdf8"),
  secondaryAccentColor: z.string().optional(),
  textColor: z.string().default("#f8fafc"),
  imageUrl: z.string().url().optional(),
  imageMode: z.enum(["background", "card", "top"]).default("background"),
  imageKenBurns: z.boolean().default(true),
  videoUrl: z.string().url().optional(),
  transition: z
    .enum(["fade", "slide-up", "slide-left", "zoom", "none"])
    .optional(),
  durationInSeconds: z.number().min(0.5).max(120).default(3),
});

export const agentVideoSchema = z.object({
  format: z.enum(["landscape", "reel", "vertical", "square"]).optional(),
  width: z.number().int().min(320).max(3840).default(1920),
  height: z.number().int().min(320).max(3840).default(1080),
  fps: z.number().int().min(15).max(60).default(30),
  safeZones: z.boolean().optional(),
  backgroundStyle: z
    .enum(["animated-mesh", "radial-orbs", "grid-glow", "particles", "solid"])
    .default("animated-mesh"),
  captionStyle: z
    .enum(["karaoke", "pill", "highlight", "minimal"])
    .default("karaoke"),
  transitionStyle: z
    .enum(["fade", "slide-up", "slide-left", "zoom", "none"])
    .default("fade"),
  fontFamily: z
    .enum(["inter", "poppins", "montserrat", "mono", "serif"])
    .default("inter"),
  showProgressBar: z.boolean().default(true),
  showSceneCounter: z.boolean().default(false),
  watermark: z.string().optional(),
  watermarkPosition: z
    .enum(["top-left", "top-right", "bottom-left", "bottom-right"])
    .default("top-right"),
  audioUrl: z.string().url().optional(),
  audioVolume: z.number().min(0).max(1.5).default(1),
  musicUrl: z.string().url().optional(),
  musicVolume: z.number().min(0).max(1).default(0.15),
  musicIdleVolume: z.number().min(0).max(1).optional(),
  speechSegments: z
    .array(
      z.object({
        startSec: z.number().min(0),
        endSec: z.number().min(0),
      }),
    )
    .optional(),
  scenes: z.array(agentSceneSchema).min(1),
});

export type AgentScene = z.infer<typeof agentSceneSchema>;
export type AgentVideoProps = z.infer<typeof agentVideoSchema>;

const FONT_STACKS: Record<NonNullable<AgentVideoProps["fontFamily"]>, string> = {
  inter: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  poppins: "Poppins, Inter, ui-sans-serif, system-ui, sans-serif",
  montserrat: "Montserrat, Inter, ui-sans-serif, system-ui, sans-serif",
  mono: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace",
  serif: "Georgia, Cambria, 'Times New Roman', serif",
};

export function resolveFormatDimensions(props: Partial<AgentVideoProps>): {
  width: number;
  height: number;
} {
  if (props.format === "reel" || props.format === "vertical") {
    return { width: 1080, height: 1920 };
  }
  if (props.format === "square") {
    return { width: 1080, height: 1080 };
  }
  if (props.format === "landscape") {
    return { width: 1920, height: 1080 };
  }
  return {
    width: props.width ?? 1920,
    height: props.height ?? 1080,
  };
}

export const defaultAgentVideoProps: AgentVideoProps = {
  width: 1920,
  height: 1080,
  fps: 30,
  backgroundStyle: "animated-mesh",
  captionStyle: "karaoke",
  transitionStyle: "fade",
  fontFamily: "inter",
  showProgressBar: true,
  showSceneCounter: false,
  watermark: "Remotion API",
  watermarkPosition: "top-right",
  audioVolume: 1,
  musicVolume: 0.18,
  scenes: [
    {
      layout: "icon-focus",
      icon: "rocket",
      iconAnimation: "spring-pop",
      iconGlow: true,
      badge: "AGENT POWERED",
      title: "Video generado por API",
      highlightWord: "API",
      subtitle: "Iconos animados, karaoke, métricas y transiciones por JSON",
      backgroundColor: "#0b1120",
      accentColor: "#38bdf8",
      secondaryAccentColor: "#818cf8",
      textColor: "#f8fafc",
      imageMode: "background",
      imageKenBurns: true,
      durationInSeconds: 3,
    },
    {
      layout: "bullets",
      icon: "sparkles",
      iconAnimation: "pulse",
      iconGlow: true,
      badge: "CONTROL TOTAL",
      title: "100% personalizable por agentes",
      bullets: [
        "45+ iconos SVG animados o SVG custom",
        "Subtítulos karaoke sincronizados",
        "Vertical 1080x1920 con safe zones",
      ],
      backgroundColor: "#13102a",
      accentColor: "#a78bfa",
      secondaryAccentColor: "#f472b6",
      textColor: "#f8fafc",
      imageMode: "background",
      imageKenBurns: true,
      durationInSeconds: 3,
    },
  ],
};

export const defaultReelProProps: AgentVideoProps = {
  format: "reel",
  width: 1080,
  height: 1920,
  fps: 30,
  safeZones: true,
  backgroundStyle: "animated-mesh",
  captionStyle: "karaoke",
  transitionStyle: "slide-up",
  fontFamily: "inter",
  showProgressBar: true,
  showSceneCounter: true,
  watermark: "Nexus Studio",
  watermarkPosition: "top-right",
  audioVolume: 1,
  musicVolume: 0.18,
  scenes: [
    {
      layout: "icon-focus",
      icon: "question",
      iconAnimation: "pulse",
      iconGlow: true,
      badge: "HOOK",
      title: "¿Qué es realmente el dinero?",
      highlightWord: "dinero",
      subtitle: "La respuesta cambia cómo ves tu futuro financiero",
      narration: "La mayoría cree que el dinero es papel pero en realidad es confianza",
      backgroundColor: "#0a0f1e",
      accentColor: "#f59e0b",
      secondaryAccentColor: "#fb7185",
      textColor: "#f8fafc",
      imageMode: "background",
      imageKenBurns: true,
      durationInSeconds: 4,
    },
    {
      layout: "stat",
      icon: "chart-down",
      iconAnimation: "bounce",
      iconGlow: true,
      badge: "INFLACIÓN",
      title: "Tu efectivo pierde valor",
      statValue: "-45%",
      statLabel: "Poder adquisitivo en 10 años",
      statTrend: "down",
      captions: ["Cada año compras menos", "con el mismo billete"],
      backgroundColor: "#160d1f",
      accentColor: "#fb7185",
      secondaryAccentColor: "#f59e0b",
      textColor: "#f8fafc",
      imageMode: "background",
      imageKenBurns: true,
      durationInSeconds: 4,
    },
    {
      layout: "cta",
      icon: "rocket",
      iconAnimation: "float",
      iconGlow: true,
      badge: "ACCIÓN",
      title: "Aprende a proteger tu valor",
      highlightWord: "proteger",
      ctaText: "Guarda este Reel y síguenos",
      captions: ["Guarda este video", "y compártelo hoy"],
      backgroundColor: "#09191f",
      accentColor: "#34d399",
      secondaryAccentColor: "#38bdf8",
      textColor: "#f8fafc",
      imageMode: "background",
      imageKenBurns: true,
      durationInSeconds: 3,
    },
  ],
};

interface NormalizedCaption {
  text: string;
  startFrame: number;
  endFrame: number;
  highlightWord?: string;
}

function buildNormalizedCaptions(
  scene: AgentScene,
  fps: number,
  totalFrames: number,
): NormalizedCaption[] {
  const raw: Array<{ text: string; startSec?: number; endSec?: number; highlightWord?: string }> =
    [];

  if (Array.isArray(scene.captions) && scene.captions.length > 0) {
    for (const item of scene.captions) {
      if (typeof item === "string") {
        if (item.trim()) raw.push({ text: item.trim() });
      } else if (item && item.text.trim()) {
        raw.push({
          text: item.text.trim(),
          startSec: item.startSec,
          endSec: item.endSec,
          highlightWord: item.highlightWord,
        });
      }
    }
  } else if (scene.narration && scene.narration.trim()) {
    // Auto-chunk narration into punchy 2-4 word karaoke phrases
    const words = scene.narration.trim().split(/\s+/).filter(Boolean);
    const chunkSize = words.length <= 6 ? 3 : 4;
    for (let i = 0; i < words.length; i += chunkSize) {
      raw.push({ text: words.slice(i, i + chunkSize).join(" ") });
    }
  }

  if (raw.length === 0) return [];

  const sliceFrames = totalFrames / raw.length;
  return raw.map((seg, idx) => {
    const startFrame =
      seg.startSec !== undefined
        ? Math.max(0, Math.round(seg.startSec * fps))
        : Math.round(idx * sliceFrames);
    const endFrame =
      seg.endSec !== undefined
        ? Math.min(totalFrames, Math.round(seg.endSec * fps))
        : Math.min(totalFrames, Math.round((idx + 1) * sliceFrames));
    return {
      text: seg.text,
      startFrame,
      endFrame: Math.max(startFrame + 1, endFrame),
      highlightWord: seg.highlightWord,
    };
  });
}

function renderHighlightedTitle(
  text: string,
  highlightWord: string | undefined,
  accentColor: string,
): React.ReactNode {
  if (!highlightWord || !highlightWord.trim()) return text;
  const escaped = highlightWord.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <span
        key={idx}
        style={{
          color: accentColor,
          textShadow: `0 0 28px ${accentColor}55`,
        }}
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

const AnimatedBackdrop: React.FC<{
  styleType: AgentVideoProps["backgroundStyle"];
  backgroundColor: string;
  accentColor: string;
  secondaryAccentColor: string;
  frame: number;
  fps: number;
}> = ({
  styleType,
  backgroundColor,
  accentColor,
  secondaryAccentColor,
  frame,
  fps,
}) => {
  const t = frame / fps;
  const x1 = 22 + Math.sin(t * 0.75) * 14;
  const y1 = 24 + Math.cos(t * 0.55) * 12;
  const x2 = 78 + Math.cos(t * 0.65) * 14;
  const y2 = 76 + Math.sin(t * 0.8) * 12;

  if (styleType === "solid") {
    return <AbsoluteFill style={{ backgroundColor }} />;
  }

  return (
    <AbsoluteFill style={{ backgroundColor, overflow: "hidden" }}>
      {/* Dual moving sinusoidal radial gradients */}
      <AbsoluteFill
        style={{
          background:
            styleType === "radial-orbs"
              ? `radial-gradient(circle at ${x1}% ${y1}%, ${accentColor}40 0%, transparent 48%), radial-gradient(circle at ${x2}% ${y2}%, ${secondaryAccentColor}38 0%, transparent 52%)`
              : `radial-gradient(circle at ${x1}% ${y1}%, ${accentColor}30 0%, transparent 55%), radial-gradient(circle at ${x2}% ${y2}%, ${secondaryAccentColor}28 0%, transparent 55%)`,
        }}
      />

      {styleType === "grid-glow" ? (
        <AbsoluteFill
          style={{
            backgroundImage: `linear-gradient(${accentColor}14 1px, transparent 1px), linear-gradient(90deg, ${accentColor}14 1px, transparent 1px)`,
            backgroundSize: "72px 72px",
            transform: `translateY(${(frame * 0.45) % 72}px)`,
            opacity: 0.75,
          }}
        />
      ) : null}

      {styleType === "particles" || styleType === "animated-mesh" ? (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const px = ((i * 137 + 15) % 88) + 6 + Math.sin(t * (0.4 + i * 0.08) + i) * 4;
            const py = ((i * 73 + 12) % 84) + 8 + Math.cos(t * (0.35 + i * 0.07) + i * 2) * 5;
            const dotSize = styleType === "particles" ? 10 + (i % 4) * 5 : 6 + (i % 3) * 4;
            const dotOpacity =
              (styleType === "particles" ? 0.32 : 0.16) +
              (Math.sin(t * 1.4 + i) * 0.5 + 0.5) * 0.2;
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: `${px}%`,
                  top: `${py}%`,
                  width: dotSize,
                  height: dotSize,
                  borderRadius: "50%",
                  backgroundColor: i % 2 === 0 ? accentColor : secondaryAccentColor,
                  opacity: dotOpacity,
                  boxShadow: `0 0 ${dotSize * 2}px ${i % 2 === 0 ? accentColor : secondaryAccentColor}`,
                }}
              />
            );
          })}
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

const KaraokeCaptionOverlay: React.FC<{
  captions: NormalizedCaption[];
  captionStyle: AgentVideoProps["captionStyle"];
  accentColor: string;
  textColor: string;
  isVertical: boolean;
  safeZones: boolean;
  frame: number;
  fps: number;
}> = ({
  captions,
  captionStyle,
  accentColor,
  textColor,
  isVertical,
  safeZones,
  frame,
  fps,
}) => {
  if (captions.length === 0) return null;

  const active = captions.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!active) return null;

  const localFrame = frame - active.startFrame;
  const segLen = Math.max(1, active.endFrame - active.startFrame);
  const pop = spring({
    frame: localFrame,
    fps,
    config: { damping: 14, stiffness: 180 },
  });

  const words = active.text.split(/\s+/).filter(Boolean);
  const wordIdx = Math.min(
    words.length - 1,
    Math.floor((localFrame / segLen) * words.length),
  );

  const bottomOffset = isVertical ? (safeZones ? 345 : 150) : 72;

  return (
    <div
      style={{
        position: "absolute",
        left: isVertical ? 54 : 120,
        right: isVertical ? (safeZones ? 110 : 54) : 120,
        bottom: bottomOffset,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: isVertical ? "8px 14px" : "6px 12px",
          padding:
            captionStyle === "minimal"
              ? "8px 16px"
              : isVertical
                ? "16px 28px"
                : "12px 24px",
          borderRadius: captionStyle === "pill" ? 999 : 22,
          backgroundColor:
            captionStyle === "minimal"
              ? "rgba(0,0,0,0.45)"
              : "rgba(9, 13, 24, 0.84)",
          border:
            captionStyle === "minimal"
              ? "none"
              : `2px solid ${accentColor}66`,
          boxShadow: "0 14px 36px rgba(0,0,0,0.45)",
          transform: `scale(${interpolate(pop, [0, 1], [0.86, 1])}) translateY(${interpolate(pop, [0, 1], [14, 0])}px)`,
          opacity: pop,
        }}
      >
        {words.map((word, i) => {
          const isCurrent = captionStyle === "karaoke" && i === wordIdx;
          const isPast = captionStyle === "karaoke" && i < wordIdx;
          const isExplicitHighlight =
            Boolean(active.highlightWord) &&
            word.toLowerCase().includes(active.highlightWord!.toLowerCase());
          const highlightNow =
            isCurrent || (captionStyle === "highlight" && isExplicitHighlight) || isExplicitHighlight;

          return (
            <span
              key={`${i}-${word}`}
              style={{
                fontSize: isVertical ? 44 : 36,
                fontWeight: 800,
                lineHeight: 1.2,
                color: highlightNow
                  ? "#0b1120"
                  : isPast
                    ? textColor
                    : `${textColor}dd`,
                backgroundColor: highlightNow ? accentColor : "transparent",
                padding: highlightNow ? "2px 12px" : "2px 2px",
                borderRadius: 10,
                transform: isCurrent ? "scale(1.08)" : "scale(1)",
                display: "inline-block",
              }}
            >
              {word}
            </span>
          );
        })}
      </div>
    </div>
  );
};

const SceneView: React.FC<{
  scene: AgentScene;
  totalFrames: number;
  sceneIndex: number;
  totalScenes: number;
  backgroundStyle: AgentVideoProps["backgroundStyle"];
  captionStyle: AgentVideoProps["captionStyle"];
  defaultTransition: AgentVideoProps["transitionStyle"];
  fontFamily: string;
  safeZones: boolean;
  showSceneCounter: boolean;
}> = ({
  scene,
  totalFrames,
  sceneIndex,
  totalScenes,
  backgroundStyle,
  captionStyle,
  defaultTransition,
  fontFamily,
  safeZones,
  showSceneCounter,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const isSquare = Math.abs(width - height) < 40;
  const secondaryAccent = scene.secondaryAccentColor || scene.accentColor;

  const transition = scene.transition || defaultTransition || "fade";

  const entrance = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 125 },
  });

  const subtitleEntrance = spring({
    frame: Math.max(0, frame - 7),
    fps,
    config: { damping: 18, stiffness: 115 },
  });

  const fadeOut =
    transition === "none"
      ? 1
      : interpolate(
          frame,
          [Math.max(0, totalFrames - 9), totalFrames],
          [1, 0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        );

  let containerTransform = "none";
  if (transition === "slide-up") {
    containerTransform = `translateY(${interpolate(entrance, [0, 1], [54, 0])}px)`;
  } else if (transition === "slide-left") {
    containerTransform = `translateX(${interpolate(entrance, [0, 1], [72, 0])}px)`;
  } else if (transition === "zoom") {
    containerTransform = `scale(${interpolate(entrance, [0, 1], [0.9, 1])})`;
  }

  const translateY = interpolate(entrance, [0, 1], [34, 0]);
  const subtitleY = interpolate(subtitleEntrance, [0, 1], [22, 0]);
  const barWidth = interpolate(entrance, [0, 1], [0, isVertical ? 140 : 120]);
  const kenBurnsScale = scene.imageKenBurns
    ? interpolate(frame, [0, totalFrames], [1.0, 1.1], {
        extrapolateRight: "clamp",
      })
    : 1;

  const captions = buildNormalizedCaptions(scene, fps, totalFrames);
  const hasCaptions = captions.length > 0;

  // Respect Instagram/TikTok safe zones on vertical Reels (240px top, 340px bottom, 110px right)
  const padTop = isVertical ? (safeZones ? 245 : 110) : 84;
  const padBottom = isVertical
    ? hasCaptions
      ? safeZones
        ? 470
        : 280
      : safeZones
        ? 340
        : 120
    : hasCaptions
      ? 175
      : 84;
  const padLeft = isVertical ? 64 : 128;
  const padRight = isVertical ? (safeZones ? 116 : 64) : 128;

  const hasIcon = Boolean(scene.icon || scene.iconEmoji || scene.customSvgPath);
  const resolvedIconSize =
    scene.iconSize ??
    (scene.layout === "icon-focus"
      ? isVertical
        ? 168
        : 148
      : isVertical
        ? 124
        : 108);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: scene.backgroundColor,
        color: scene.textColor,
        fontFamily,
        opacity: transition === "none" ? 1 : Math.min(1, entrance * 1.4) * fadeOut,
      }}
    >
      {/* Animated Backdrop */}
      <AnimatedBackdrop
        styleType={backgroundStyle}
        backgroundColor={scene.backgroundColor}
        accentColor={scene.accentColor}
        secondaryAccentColor={secondaryAccent}
        frame={frame}
        fps={fps}
      />

      {/* Optional background video B-roll */}
      {scene.videoUrl ? (
        <>
          <OffthreadVideo
            src={scene.videoUrl}
            muted
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.35,
            }}
          />
          <AbsoluteFill
            style={{
              background: `linear-gradient(180deg, ${scene.backgroundColor}bb 0%, ${scene.backgroundColor}ee 100%)`,
            }}
          />
        </>
      ) : null}

      {/* Optional background image with Ken Burns */}
      {scene.imageUrl && scene.imageMode === "background" ? (
        <>
          <Img
            src={scene.imageUrl}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.34,
              transform: `scale(${kenBurnsScale})`,
            }}
          />
          <AbsoluteFill
            style={{
              background: `linear-gradient(180deg, ${scene.backgroundColor}aa 0%, ${scene.backgroundColor}f0 100%)`,
            }}
          />
        </>
      ) : null}

      {/* Optional scene counter pill */}
      {showSceneCounter ? (
        <div
          style={{
            position: "absolute",
            top: isVertical ? (safeZones ? 175 : 46) : 34,
            left: isVertical ? 54 : 52,
            padding: "6px 16px",
            borderRadius: 999,
            backgroundColor: "rgba(255,255,255,0.08)",
            border: `1px solid ${scene.accentColor}55`,
            fontSize: isVertical ? 22 : 18,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: `${scene.textColor}cc`,
          }}
        >
          {String(sceneIndex + 1).padStart(2, "0")} / {String(totalScenes).padStart(2, "0")}
        </div>
      ) : null}

      {/* Main Content Stage */}
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          paddingTop: padTop,
          paddingBottom: padBottom,
          paddingLeft: padLeft,
          paddingRight: padRight,
          textAlign: "center",
          transform: containerTransform,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: "100%",
            maxWidth: isVertical ? "100%" : isSquare ? "92%" : "86%",
            gap: isVertical ? 26 : 22,
          }}
        >
          {/* Optional top image card */}
          {scene.imageUrl && (scene.imageMode === "top" || scene.imageMode === "card") ? (
            <div
              style={{
                width: isVertical ? "88%" : "60%",
                height: isVertical ? 360 : 300,
                borderRadius: 28,
                overflow: "hidden",
                border: `2px solid ${scene.accentColor}66`,
                boxShadow: `0 20px 50px rgba(0,0,0,0.45)`,
                opacity: entrance,
                transform: `scale(${interpolate(entrance, [0, 1], [0.92, 1])})`,
              }}
            >
              <Img
                src={scene.imageUrl}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: `scale(${kenBurnsScale})`,
                }}
              />
            </div>
          ) : null}

          {/* Animated SVG / Emoji Icon Badge */}
          {hasIcon ? (
            <AnimatedIconBadge
              icon={scene.icon}
              iconEmoji={scene.iconEmoji}
              customSvgPath={scene.customSvgPath}
              accentColor={scene.accentColor}
              secondaryAccentColor={secondaryAccent}
              size={resolvedIconSize}
              animation={scene.iconAnimation as IconAnimationType}
              glow={scene.iconGlow}
            />
          ) : null}

          {/* Badge pill */}
          {scene.badge ? (
            <div
              style={{
                opacity: entrance,
                transform: `translateY(${translateY * 0.4}px)`,
                padding: isVertical ? "10px 26px" : "8px 22px",
                borderRadius: 999,
                border: `2px solid ${scene.accentColor}`,
                backgroundColor: `${scene.accentColor}22`,
                color: scene.accentColor,
                fontSize: isVertical ? 26 : 21,
                fontWeight: 800,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
              }}
            >
              {scene.badge}
            </div>
          ) : null}

          {/* Stat layout big number */}
          {scene.layout === "stat" && scene.statValue ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
                opacity: entrance,
                transform: `scale(${interpolate(entrance, [0, 1], [0.75, 1])})`,
              }}
            >
              <div
                style={{
                  fontSize: isVertical ? 148 : 132,
                  fontWeight: 900,
                  lineHeight: 1,
                  letterSpacing: "-0.04em",
                  color:
                    scene.statTrend === "down"
                      ? "#fb7185"
                      : scene.statTrend === "up"
                        ? "#34d399"
                        : scene.accentColor,
                  textShadow: `0 0 42px ${scene.accentColor}55`,
                }}
              >
                {scene.statValue}
              </div>
              {scene.statLabel ? (
                <div
                  style={{
                    fontSize: isVertical ? 34 : 28,
                    fontWeight: 600,
                    color: `${scene.textColor}cc`,
                  }}
                >
                  {scene.statLabel}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Main Title / Quote */}
          <h1
            style={{
              margin: 0,
              opacity: entrance,
              transform: `translateY(${translateY}px)`,
              fontSize:
                scene.layout === "stat"
                  ? isVertical
                    ? 60
                    : 58
                  : scene.layout === "quote"
                    ? isVertical
                      ? 62
                      : 64
                    : isVertical
                      ? 76
                      : 80,
              lineHeight: 1.12,
              fontWeight: scene.layout === "quote" ? 700 : 800,
              fontStyle: scene.layout === "quote" ? "italic" : "normal",
              letterSpacing: "-0.025em",
            }}
          >
            {scene.layout === "quote" ? "“" : ""}
            {renderHighlightedTitle(scene.title, scene.highlightWord, scene.accentColor)}
            {scene.layout === "quote" ? "”" : ""}
          </h1>

          {/* Accent divider bar */}
          <div
            style={{
              height: 6,
              width: barWidth,
              borderRadius: 999,
              background: `linear-gradient(90deg, ${scene.accentColor}, ${secondaryAccent})`,
            }}
          />

          {/* Subtitle */}
          {scene.subtitle ? (
            <p
              style={{
                margin: 0,
                opacity: subtitleEntrance * 0.92,
                transform: `translateY(${subtitleY}px)`,
                fontSize: isVertical ? 38 : 34,
                lineHeight: 1.38,
                fontWeight: 400,
                maxWidth: isVertical ? "96%" : "84%",
                color: `${scene.textColor}e0`,
              }}
            >
              {scene.subtitle}
            </p>
          ) : null}

          {/* Staggered animated bullets */}
          {Array.isArray(scene.bullets) && scene.bullets.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: isVertical ? 18 : 14,
                width: "100%",
                maxWidth: isVertical ? "94%" : "78%",
                marginTop: 6,
              }}
            >
              {scene.bullets.map((bullet, idx) => {
                const itemSpring = spring({
                  frame: Math.max(0, frame - (10 + idx * 7)),
                  fps,
                  config: { damping: 16, stiffness: 130 },
                });
                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 18,
                      textAlign: "left",
                      padding: isVertical ? "18px 24px" : "14px 22px",
                      borderRadius: 18,
                      backgroundColor: "rgba(255,255,255,0.06)",
                      border: `1.5px solid ${scene.accentColor}44`,
                      opacity: itemSpring,
                      transform: `translateX(${interpolate(itemSpring, [0, 1], [-36, 0])}px)`,
                    }}
                  >
                    <div
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: "50%",
                        backgroundColor: scene.accentColor,
                        boxShadow: `0 0 14px ${scene.accentColor}`,
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: isVertical ? 34 : 28,
                        fontWeight: 600,
                        lineHeight: 1.3,
                      }}
                    >
                      {bullet}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Comparison 2-column cards */}
          {scene.layout === "comparison" &&
          scene.comparisonLeft &&
          scene.comparisonRight ? (
            <div
              style={{
                display: "flex",
                flexDirection: isVertical ? "column" : "row",
                gap: 20,
                width: "100%",
                marginTop: 8,
              }}
            >
              {[
                { side: scene.comparisonLeft, color: "#fb7185" },
                { side: scene.comparisonRight, color: "#34d399" },
              ].map(({ side, color }, colIdx) => {
                const cardSpring = spring({
                  frame: Math.max(0, frame - (8 + colIdx * 8)),
                  fps,
                  config: { damping: 16, stiffness: 120 },
                });
                return (
                  <div
                    key={colIdx}
                    style={{
                      flex: 1,
                      padding: isVertical ? "22px 24px" : "24px 28px",
                      borderRadius: 22,
                      backgroundColor: "rgba(255,255,255,0.05)",
                      border: `2px solid ${color}66`,
                      textAlign: "left",
                      opacity: cardSpring,
                      transform: `translateY(${interpolate(cardSpring, [0, 1], [28, 0])}px)`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: isVertical ? 28 : 24,
                        fontWeight: 800,
                        color,
                        marginBottom: 12,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                      }}
                    >
                      {side.label}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {side.items.map((it, i) => (
                        <div
                          key={i}
                          style={{
                            fontSize: isVertical ? 28 : 24,
                            lineHeight: 1.3,
                            color: `${scene.textColor}e8`,
                          }}
                        >
                          • {it}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* CTA Pill Button */}
          {scene.ctaText ? (
            <div
              style={{
                marginTop: 10,
                padding: isVertical ? "20px 44px" : "18px 40px",
                borderRadius: 999,
                background: `linear-gradient(135deg, ${scene.accentColor}, ${secondaryAccent})`,
                color: "#090d18",
                fontSize: isVertical ? 34 : 28,
                fontWeight: 900,
                boxShadow: `0 14px 40px ${scene.accentColor}66`,
                opacity: subtitleEntrance,
                transform: `scale(${interpolate(subtitleEntrance, [0, 1], [0.85, 1]) * (1 + Math.sin((frame / fps) * Math.PI * 2) * 0.025)})`,
              }}
            >
              {scene.ctaText}
            </div>
          ) : null}
        </div>
      </AbsoluteFill>

      {/* Karaoke / Synced Captions */}
      <KaraokeCaptionOverlay
        captions={captions}
        captionStyle={captionStyle}
        accentColor={scene.accentColor}
        textColor={scene.textColor}
        isVertical={isVertical}
        safeZones={safeZones}
        frame={frame}
        fps={fps}
      />
    </AbsoluteFill>
  );
};

export const AgentVideo: React.FC<AgentVideoProps> = ({
  scenes,
  watermark,
  watermarkPosition = "top-right",
  audioUrl,
  audioVolume = 1,
  musicUrl,
  musicVolume = 0.15,
  musicIdleVolume,
  speechSegments,
  backgroundStyle = "animated-mesh",
  captionStyle = "karaoke",
  transitionStyle = "fade",
  fontFamily = "inter",
  safeZones,
  showProgressBar = true,
  showSceneCounter = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  const effectiveSafeZones = safeZones ?? isVertical;
  const fontStack = FONT_STACKS[fontFamily] || FONT_STACKS.inter;

  const progressPct = Math.min(100, Math.max(0, (frame / Math.max(1, durationInFrames - 1)) * 100));
  const firstAccent = scenes[0]?.accentColor || "#38bdf8";

  const watermarkStyle: React.CSSProperties = {
    position: "absolute",
    fontSize: isVertical ? 24 : 20,
    fontWeight: 700,
    color: "rgba(255,255,255,0.62)",
    fontFamily: fontStack,
    letterSpacing: "0.05em",
    pointerEvents: "none",
  };
  if (watermarkPosition === "top-left") {
    watermarkStyle.top = isVertical ? (effectiveSafeZones ? 178 : 48) : 34;
    watermarkStyle.left = isVertical ? 54 : 48;
  } else if (watermarkPosition === "top-right") {
    watermarkStyle.top = isVertical ? (effectiveSafeZones ? 178 : 48) : 34;
    watermarkStyle.right = isVertical ? 54 : 48;
  } else if (watermarkPosition === "bottom-left") {
    watermarkStyle.bottom = isVertical ? (effectiveSafeZones ? 270 : 48) : 32;
    watermarkStyle.left = isVertical ? 54 : 48;
  } else {
    watermarkStyle.bottom = isVertical ? (effectiveSafeZones ? 270 : 48) : 32;
    watermarkStyle.right = isVertical ? (effectiveSafeZones ? 110 : 54) : 48;
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000" }}>
      <AudioMix
        voiceSrc={audioUrl}
        voiceVolume={audioVolume}
        musicSrc={musicUrl}
        duckedVolume={musicVolume}
        idleVolume={musicIdleVolume}
        speechSegments={speechSegments}
      />

      <Series>
        {scenes.map((scene, index) => {
          const sceneFrames = Math.max(
            1,
            Math.round((scene.durationInSeconds ?? 3) * fps),
          );
          return (
            <Series.Sequence
              key={`${index}-${scene.title}`}
              durationInFrames={sceneFrames}
            >
              <SceneView
                scene={scene}
                totalFrames={sceneFrames}
                sceneIndex={index}
                totalScenes={scenes.length}
                backgroundStyle={backgroundStyle}
                captionStyle={captionStyle}
                defaultTransition={transitionStyle}
                fontFamily={fontStack}
                safeZones={effectiveSafeZones}
                showSceneCounter={showSceneCounter}
              />
            </Series.Sequence>
          );
        })}
      </Series>

      {/* Global Top Progress Bar */}
      {showProgressBar ? (
        <div
          style={{
            position: "absolute",
            top: isVertical ? (effectiveSafeZones ? 148 : 18) : 0,
            left: isVertical ? 54 : 0,
            right: isVertical ? 54 : 0,
            height: isVertical ? 8 : 6,
            borderRadius: isVertical ? 999 : 0,
            backgroundColor: "rgba(255,255,255,0.14)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${progressPct}%`,
              backgroundColor: firstAccent,
              boxShadow: `0 0 14px ${firstAccent}`,
            }}
          />
        </div>
      ) : null}

      {watermark ? <div style={watermarkStyle}>{watermark}</div> : null}
    </AbsoluteFill>
  );
};
