import React, { useId, useMemo } from "react";
import { AbsoluteFill, Audio, Easing, interpolate, useVideoConfig } from "remotion";
import {
  TransitionSeries,
  linearTiming,
  springTiming,
  type TransitionPresentation,
  type TransitionPresentationComponentProps,
  type TransitionTiming,
} from "@remotion/transitions";

// Re-export core TransitionSeries primitives so compositions only need ONE import line
export { TransitionSeries, linearTiming, springTiming };
export type { TransitionPresentation, TransitionPresentationComponentProps, TransitionTiming };

const CLAMP = {
  extrapolateLeft: "clamp" as const,
  extrapolateRight: "clamp" as const,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** Bell curve: 0 at edges (0 & 1), 1 at midpoint (0.5). */
function bellCurve(progress: number, power = 1.6): number {
  const s = Math.sin(clamp01(progress) * Math.PI);
  return Math.pow(Math.max(0, s), power);
}

/** Deterministic pseudo-random in [0, 1] for glitch transitions (frame-safe, zero Math.random). */
function hash01(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// ============================================================================
// CURATED STUDIO TIMINGS
// ============================================================================

/** Snappy whip-pan / shutter speed-ramp timing (~0.45s at 30fps). */
export function whipTiming(durationInFrames = 14): TransitionTiming {
  return linearTiming({
    durationInFrames: Math.max(6, Math.round(durationInFrames)),
    easing: Easing.inOut(Easing.cubic),
  });
}

/** Ultra-punchy TikTok/Reels/Shorts cut timing (~0.36s at 30fps). */
export function snapTiming(durationInFrames = 11): TransitionTiming {
  return linearTiming({
    durationInFrames: Math.max(6, Math.round(durationInFrames)),
    easing: Easing.inOut(Easing.exp),
  });
}

/** Silky documentary / storytelling timing (~0.73s at 30fps). */
export function cinematicTiming(durationInFrames = 22): TransitionTiming {
  return linearTiming({
    durationInFrames: Math.max(10, Math.round(durationInFrames)),
    easing: Easing.inOut(Easing.quad),
  });
}

/** Physical spring impact timing with crisp settle (~0.53s at 30fps). */
export function impactSpringTiming(durationInFrames = 16): TransitionTiming {
  return springTiming({
    durationInFrames: Math.max(8, Math.round(durationInFrames)),
    config: {
      damping: 22,
      stiffness: 210,
      mass: 0.85,
    },
  });
}

// ============================================================================
// 1. WHIP PAN (Directional Motion Blur + Speed Stretch + Light Streak)
// ============================================================================

export type WhipPanDirection = "left" | "right" | "up" | "down";

export interface WhipPanProps extends Record<string, unknown> {
  /** Direction the incoming scene sweeps towards. Default: "left" (scene moves right-to-left). */
  direction?: WhipPanDirection;
  /** Peak directional motion blur in px. Default: 28. */
  blurPx?: number;
  /** Peak dynamic skew in degrees during swipe. Default: 4.5. */
  skewDeg?: number;
  /** Optional subtle light streak color at the seam. Default: "rgba(255,255,255,0.28)". */
  streakColor?: string;
}

const WhipPanComponent: React.FC<TransitionPresentationComponentProps<WhipPanProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const filterId = useId().replace(/:/g, "");
  const direction = passedProps.direction ?? "left";
  const maxBlur = passedProps.blurPx ?? 20;
  const maxSkew = passedProps.skewDeg ?? 4.0;
  const streakColor = passedProps.streakColor ?? "rgba(255,255,255,0.22)";

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.45);
  const blurVal = peak * maxBlur;
  const isHorizontal = direction === "left" || direction === "right";
  const sign = direction === "left" || direction === "up" ? -1 : 1;

  // Entering moves from (-sign * 100%) to 0%; exiting moves from 0% to (sign * 100%)
  const offsetPct =
    presentationDirection === "entering"
      ? (1 - p) * -sign * 100
      : p * sign * 100;

  const stretch = 1 + peak * 0.055;
  const safetyScale = 1 + peak * 0.03;
  const skew = peak * maxSkew * sign;

  const transform = isHorizontal
    ? `translate3d(${offsetPct}%, 0, 0) scale(${stretch * safetyScale}, ${safetyScale}) skewX(${skew}deg)`
    : `translate3d(0, ${offsetPct}%, 0) scale(${safetyScale}, ${stretch * safetyScale}) skewY(${skew * 0.6}deg)`;

  const brightness = 1 + peak * 0.14;
  const stdDev = isHorizontal ? `${blurVal.toFixed(1)} 0.6` : `0.6 ${blurVal.toFixed(1)}`;
  const useSvgBlur = blurVal > 0.6;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {useSvgBlur ? (
        <svg width="0" height="0" style={{ position: "absolute", pointerEvents: "none" }} aria-hidden>
          <defs>
            <filter id={`whip-${filterId}`} x="-12%" y="-12%" width="124%" height="124%">
              <feGaussianBlur in="SourceGraphic" stdDeviation={stdDev} />
            </filter>
          </defs>
        </svg>
      ) : null}

      <AbsoluteFill
        style={{
          transform,
          filter: useSvgBlur
            ? `url(#whip-${filterId}) brightness(${brightness.toFixed(3)})`
            : undefined,
          willChange: "transform, filter",
        }}
      >
        {children}
      </AbsoluteFill>

      {presentationDirection === "entering" && peak > 0.08 ? (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            mixBlendMode: "screen",
            opacity: peak * 0.72,
            background: isHorizontal
              ? `linear-gradient(90deg, transparent 10%, ${streakColor} 40%, rgba(255,255,255,0.34) 50%, ${streakColor} 60%, transparent 90%)`
              : `linear-gradient(180deg, transparent 10%, ${streakColor} 40%, rgba(255,255,255,0.34) 50%, ${streakColor} 60%, transparent 90%)`,
            transform: isHorizontal
              ? `translateX(${(0.5 - p) * sign * 120}%)`
              : `translateY(${(0.5 - p) * sign * 120}%)`,
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export function whipPan(props: WhipPanProps = {}): TransitionPresentation<WhipPanProps> {
  return {
    component: WhipPanComponent,
    props,
  };
}

// ============================================================================
// 2. ZOOM THROUGH (Hyper-Zoom Push-In / Pull-Out with Optical Blur & Bloom)
// ============================================================================

export interface ZoomThroughProps extends Record<string, unknown> {
  /** "in" pushes forward into the next scene; "out" pulls back. Default: "in". */
  direction?: "in" | "out";
  /** Peak optical blur in px at midpoint. Default: 18. */
  blurPx?: number;
  /** Subtle dynamic camera twist in degrees at midpoint. Default: 3.5. */
  rotateDeg?: number;
  /** Optional subtle center bloom color at cut peak. Default: "rgba(255,255,255,0.32)". */
  glowColor?: string;
}

const ZoomThroughComponent: React.FC<TransitionPresentationComponentProps<ZoomThroughProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const direction = passedProps.direction ?? "in";
  const maxBlur = passedProps.blurPx ?? 18;
  const maxRotate = passedProps.rotateDeg ?? 3.5;
  const glowColor = passedProps.glowColor ?? "rgba(255,255,255,0.32)";

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.5);
  const isEntering = presentationDirection === "entering";

  let scale = 1;
  let opacity = 1;
  let rotate = 0;

  if (direction === "in") {
    if (!isEntering) {
      scale = interpolate(p, [0, 0.65], [1, 2.35], { ...CLAMP, easing: Easing.in(Easing.cubic) });
      opacity = interpolate(p, [0.32, 0.58], [1, 0], CLAMP);
      rotate = interpolate(p, [0, 0.6], [0, maxRotate], CLAMP);
    } else {
      scale = interpolate(p, [0.3, 1], [0.58, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
      opacity = interpolate(p, [0.3, 0.52], [0, 1], CLAMP);
      rotate = interpolate(p, [0.3, 1], [-maxRotate, 0], { ...CLAMP, easing: Easing.out(Easing.cubic) });
    }
  } else {
    if (!isEntering) {
      scale = interpolate(p, [0, 0.65], [1, 0.55], { ...CLAMP, easing: Easing.in(Easing.cubic) });
      opacity = interpolate(p, [0.32, 0.58], [1, 0], CLAMP);
      rotate = interpolate(p, [0, 0.6], [0, -maxRotate], CLAMP);
    } else {
      scale = interpolate(p, [0.3, 1], [2.1, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
      opacity = interpolate(p, [0.3, 0.52], [0, 1], CLAMP);
      rotate = interpolate(p, [0.3, 1], [maxRotate, 0], { ...CLAMP, easing: Easing.out(Easing.cubic) });
    }
  }

  const blur = peak * maxBlur;
  const brightness = 1 + peak * 0.42;

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      <AbsoluteFill
        style={{
          transform: `scale(${scale.toFixed(4)}) rotate(${rotate.toFixed(2)}deg)`,
          filter:
            blur > 0.25
              ? `blur(${blur.toFixed(1)}px) brightness(${brightness.toFixed(3)}) saturate(${(1 + peak * 0.25).toFixed(2)})`
              : undefined,
          willChange: "transform, filter, opacity",
        }}
      >
        {children}
      </AbsoluteFill>

      {isEntering && peak > 0.05 ? (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            mixBlendMode: "screen",
            opacity: peak * 0.85,
            background: `radial-gradient(circle at 50% 50%, ${glowColor} 0%, transparent 68%)`,
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export function zoomThrough(props: ZoomThroughProps = {}): TransitionPresentation<ZoomThroughProps> {
  return {
    component: ZoomThroughComponent,
    props,
  };
}

// ============================================================================
// 3. FILM BURN (35mm Light Leak + Analog Overexposure + Cross-Dissolve)
// ============================================================================

export interface FilmBurnProps extends Record<string, unknown> {
  /** Primary light-leak hue. Default: "#ff6b1a" (warm 35mm tungsten). */
  color?: string;
  /** Secondary flare accent hue. Default: "#ffd166" (golden highlight). */
  secondaryColor?: string;
  /** Burn overexposure intensity (0.5–1.5). Default: 1.0. */
  intensity?: number;
}

const FilmBurnComponent: React.FC<TransitionPresentationComponentProps<FilmBurnProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const color = passedProps.color ?? "#ff6b1a";
  const secondaryColor = passedProps.secondaryColor ?? "#ffd166";
  const intensity = Math.max(0.4, Math.min(1.6, passedProps.intensity ?? 1.0));

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.35);
  const isEntering = presentationDirection === "entering";

  const opacity = isEntering
    ? interpolate(p, [0.24, 0.68], [0, 1], CLAMP)
    : interpolate(p, [0.32, 0.76], [1, 0], CLAMP);

  const driftScale = isEntering
    ? interpolate(p, [0, 1], [1.05, 1], CLAMP)
    : interpolate(p, [0, 1], [1, 1.04], CLAMP);

  const brightness = 1 + peak * 0.75 * intensity;
  const saturate = 1 + peak * 0.85 * intensity;
  const contrast = 1 + peak * 0.2 * intensity;
  const blur = peak * 3.5 * intensity;

  const leakX1 = interpolate(p, [0, 1], [18, 86], CLAMP);
  const leakY1 = interpolate(p, [0, 1], [78, 22], CLAMP);
  const leakX2 = interpolate(p, [0, 1], [84, 16], CLAMP);
  const leakY2 = interpolate(p, [0, 1], [20, 74], CLAMP);

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      <AbsoluteFill
        style={{
          transform: `scale(${driftScale.toFixed(4)})`,
          filter:
            peak > 0.02
              ? `brightness(${brightness.toFixed(3)}) saturate(${saturate.toFixed(3)}) contrast(${contrast.toFixed(3)}) blur(${blur.toFixed(1)}px)`
              : undefined,
        }}
      >
        {children}
      </AbsoluteFill>

      {isEntering && peak > 0.03 ? (
        <>
          {/* Multi-lobe organic light leak */}
          <AbsoluteFill
            style={{
              pointerEvents: "none",
              mixBlendMode: "screen",
              opacity: Math.min(1, peak * 0.95 * intensity),
              background: `
                radial-gradient(ellipse 68% 58% at ${leakX1}% ${leakY1}%, ${color} 0%, transparent 66%),
                radial-gradient(ellipse 56% 72% at ${leakX2}% ${leakY2}%, ${secondaryColor} 0%, transparent 62%),
                radial-gradient(circle at 50% 50%, rgba(255,248,230,${(peak * 0.72 * intensity).toFixed(3)}) 0%, transparent 58%)
              `,
            }}
          />
          {/* Horizontal anamorphic flare streak */}
          <AbsoluteFill
            style={{
              pointerEvents: "none",
              mixBlendMode: "screen",
              opacity: Math.min(1, peak * 0.78 * intensity),
              background: `linear-gradient(108deg, transparent 22%, ${color}55 44%, rgba(255,252,240,0.85) 50%, ${secondaryColor}66 56%, transparent 78%)`,
              transform: `translateX(${interpolate(p, [0, 1], [-22, 22], CLAMP)}%)`,
            }}
          />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

export function filmBurn(props: FilmBurnProps = {}): TransitionPresentation<FilmBurnProps> {
  return {
    component: FilmBurnComponent,
    props,
  };
}

// ============================================================================
// 4. FLASH EXPOSURE (High-Energy Camera Flash / Whiteout Cut)
// ============================================================================

export interface FlashExposureProps extends Record<string, unknown> {
  /** Flash color. Default: "#ffffff" (can also use "#fde68a" or "#7dd3fc"). */
  color?: string;
  /** Flash intensity (0.5–1.3). Default: 1.0. */
  intensity?: number;
  /** Cut point between outgoing and incoming scene (0.2–0.8). Default: 0.44. */
  cutPoint?: number;
}

const FlashExposureComponent: React.FC<TransitionPresentationComponentProps<FlashExposureProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const color = passedProps.color ?? "#ffffff";
  const intensity = Math.max(0.4, Math.min(1.3, passedProps.intensity ?? 1.0));
  const cutPoint = Math.max(0.2, Math.min(0.8, passedProps.cutPoint ?? 0.44));

  const p = clamp01(presentationProgress);
  const isEntering = presentationDirection === "entering";

  const visible = isEntering ? p >= cutPoint : p < cutPoint;

  // Sharp rise before cut, silky optical decay after cut
  const flashEnv =
    p < cutPoint
      ? Math.pow(p / cutPoint, 2.2)
      : Math.pow(1 - (p - cutPoint) / Math.max(0.01, 1 - cutPoint), 1.75);

  const scale = isEntering
    ? interpolate(p, [cutPoint, 1], [1.07, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) })
    : interpolate(p, [0, cutPoint], [1, 1.05], { ...CLAMP, easing: Easing.in(Easing.quad) });

  const brightness = 1 + flashEnv * 1.15 * intensity;

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity: visible ? 1 : 0 }}>
      <AbsoluteFill
        style={{
          transform: `scale(${scale.toFixed(4)})`,
          filter: flashEnv > 0.02 ? `brightness(${brightness.toFixed(3)})` : undefined,
        }}
      >
        {children}
      </AbsoluteFill>

      {flashEnv > 0.02 ? (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            backgroundColor: color,
            opacity: Math.min(0.96, flashEnv * 0.92 * intensity),
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export function flashExposure(props: FlashExposureProps = {}): TransitionPresentation<FlashExposureProps> {
  return {
    component: FlashExposureComponent,
    props,
  };
}

// ============================================================================
// 5. GLITCH SPLIT (Chromatic RGB Split + Deterministic Scanline Slices)
// ============================================================================

export interface GlitchSplitProps extends Record<string, unknown> {
  /** Glitch strength (0.5–1.6). Default: 1.0. */
  intensity?: number;
  /** Primary RGB channel accent. Default: "#00f0ff". */
  accentColor?: string;
  /** Secondary RGB channel accent. Default: "#ff0055". */
  secondaryColor?: string;
}

const GlitchSplitComponent: React.FC<TransitionPresentationComponentProps<GlitchSplitProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const intensity = Math.max(0.4, Math.min(1.8, passedProps.intensity ?? 1.0));
  const accentColor = passedProps.accentColor ?? "#00f0ff";
  const secondaryColor = passedProps.secondaryColor ?? "#ff0055";

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.15);
  const isEntering = presentationDirection === "entering";

  // Quantize into crisp digital glitch steps
  const step = Math.floor(p * 14);
  const cutThreshold = 0.48 + (hash01(step + 3) - 0.5) * 0.08;
  const visible = isEntering ? p >= cutThreshold : p < cutThreshold;

  const jitterX = (hash01(step * 1.7 + 1) - 0.5) * 44 * peak * intensity;
  const jitterY = (hash01(step * 2.3 + 7) - 0.5) * 14 * peak * intensity;
  const skewX = (hash01(step * 3.1 + 5) - 0.5) * 10 * peak * intensity;
  const rgbShift = (8 + hash01(step * 4.3 + 2) * 18) * peak * intensity;
  const hueDeg = (hash01(step * 5.7 + 9) - 0.5) * 32 * peak * intensity;

  const bands = useMemo(() => {
    return [0, 1, 2, 3, 4, 5, 6].map((idx) => {
      const top = hash01(step * 11 + idx * 7.3) * 92;
      const height = 0.8 + hash01(step * 13 + idx * 5.1) * 3.8;
      const left = hash01(step * 19 + idx * 4.7) * 28;
      const width = 42 + hash01(step * 23 + idx * 6.1) * 58;
      const shift = (hash01(step * 17 + idx * 3.7) - 0.5) * 65 * peak * intensity;
      const color = idx % 2 === 0 ? accentColor : secondaryColor;
      return { top, height, left, width, shift, color };
    });
  }, [step, peak, intensity, accentColor, secondaryColor]);

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity: visible ? 1 : 0 }}>
      <AbsoluteFill
        style={{
          transform: `translate3d(${jitterX.toFixed(1)}px, ${jitterY.toFixed(1)}px, 0) skewX(${skewX.toFixed(2)}deg) scale(${(1 + peak * 0.04).toFixed(3)})`,
          filter:
            peak > 0.05
              ? `contrast(${(1 + peak * 0.35 * intensity).toFixed(2)}) saturate(${(1 + peak * 0.65 * intensity).toFixed(2)}) hue-rotate(${hueDeg.toFixed(1)}deg)`
              : undefined,
        }}
      >
        {children}
      </AbsoluteFill>

      {/* Chromatic RGB micro-tear slices & scanline displacement */}
      {visible && peak > 0.12 ? (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          {bands.map((b, idx) => (
            <div
              key={idx}
              style={{
                position: "absolute",
                left: `${b.left.toFixed(1)}%`,
                width: `${b.width.toFixed(1)}%`,
                top: `${b.top.toFixed(1)}%`,
                height: `${b.height.toFixed(1)}%`,
                transform: `translateX(${b.shift.toFixed(1)}px)`,
                background: `linear-gradient(90deg, transparent 0%, ${b.color}66 25%, rgba(255,255,255,0.28) 50%, ${b.color}55 78%, transparent 100%)`,
                backdropFilter: idx % 2 === 0 ? "contrast(1.35) hue-rotate(30deg)" : "saturate(1.8)",
                mixBlendMode: "screen",
                opacity: Math.min(0.75, peak * 0.72),
              }}
            />
          ))}
          {/* Subtle CRT scanline texture during peak glitch */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 4px)",
              opacity: peak * 0.7,
            }}
          />
          {/* Lateral chromatic fringe */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              boxShadow: `inset ${rgbShift.toFixed(1)}px 0 18px ${accentColor}66, inset ${(-rgbShift).toFixed(1)}px 0 18px ${secondaryColor}66`,
              mixBlendMode: "screen",
              opacity: peak * 0.9,
            }}
          />
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

export function glitchSplit(props: GlitchSplitProps = {}): TransitionPresentation<GlitchSplitProps> {
  return {
    component: GlitchSplitComponent,
    props,
  };
}

// ============================================================================
// 6. DIAGONAL SHUTTER (Angled Broadcast Blade + Luminous Glowing Edge)
// ============================================================================

export interface DiagonalShutterProps extends Record<string, unknown> {
  /** Sweep direction. Default: "left-to-right". */
  direction?: "left-to-right" | "right-to-left";
  /** Diagonal slant percentage (10–35). Default: 22. */
  slantPct?: number;
  /** Leading glowing edge accent color. Default: "#38bdf8" (electric cyan). */
  glowColor?: string;
}

const DiagonalShutterComponent: React.FC<TransitionPresentationComponentProps<DiagonalShutterProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const direction = passedProps.direction ?? "left-to-right";
  const slant = Math.max(8, Math.min(36, passedProps.slantPct ?? 22));
  const glowColor = passedProps.glowColor ?? "#38bdf8";

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.1);
  const isEntering = presentationDirection === "entering";

  if (!isEntering) {
    const scale = interpolate(p, [0, 1], [1, 0.95], CLAMP);
    const brightness = interpolate(p, [0, 1], [1, 0.65], CLAMP);
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <AbsoluteFill
          style={{
            transform: `scale(${scale.toFixed(4)})`,
            filter: `brightness(${brightness.toFixed(3)})`,
          }}
        >
          {children}
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  // Sweep edge from -slant to 100 + slant so both top & bottom corners clear 100% cleanly
  const edge = interpolate(p, [0, 1], [-slant - 2, 100 + slant + 2], CLAMP);
  const topX = direction === "left-to-right" ? edge + slant * 0.5 : 100 - (edge - slant * 0.5);
  const botX = direction === "left-to-right" ? edge - slant * 0.5 : 100 - (edge + slant * 0.5);

  const clipPath =
    direction === "left-to-right"
      ? `polygon(0% 0%, ${topX.toFixed(2)}% 0%, ${botX.toFixed(2)}% 100%, 0% 100%)`
      : `polygon(${topX.toFixed(2)}% 0%, 100% 0%, 100% 100%, ${botX.toFixed(2)}% 100%)`;

  const enterScale = interpolate(p, [0, 1], [1.05, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });

  // Sleek glowing laser edge + soft atmospheric halo riding on the diagonal cut
  const coreW = 0.75;
  const haloW = 4.2;
  const coreClip = `polygon(${(topX - coreW).toFixed(2)}% 0%, ${(topX + coreW).toFixed(2)}% 0%, ${(botX + coreW).toFixed(2)}% 100%, ${(botX - coreW).toFixed(2)}% 100%)`;
  const haloClip = `polygon(${(topX - haloW).toFixed(2)}% 0%, ${(topX + haloW).toFixed(2)}% 0%, ${(botX + haloW).toFixed(2)}% 100%, ${(botX - haloW).toFixed(2)}% 100%)`;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ clipPath }}>
        <AbsoluteFill style={{ transform: `scale(${enterScale.toFixed(4)})` }}>
          {children}
        </AbsoluteFill>
      </AbsoluteFill>

      {peak > 0.03 ? (
        <>
          {/* Soft atmospheric glow aura (blur applied outside clipPath so glow feathers cleanly) */}
          <AbsoluteFill
            style={{
              pointerEvents: "none",
              filter: "blur(24px)",
              opacity: Math.min(0.92, peak * 0.92),
              mixBlendMode: "screen",
            }}
          >
            <AbsoluteFill
              style={{
                clipPath: haloClip,
                background: `linear-gradient(180deg, ${glowColor} 0%, #ffffff 50%, ${glowColor} 100%)`,
              }}
            />
          </AbsoluteFill>
          {/* Razor-sharp white-hot core blade */}
          <AbsoluteFill
            style={{
              pointerEvents: "none",
              clipPath: coreClip,
              background: `linear-gradient(180deg, ${glowColor} 0%, #ffffff 48%, ${glowColor} 100%)`,
              opacity: Math.min(1, peak * 1.05),
              mixBlendMode: "screen",
            }}
          />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

export function diagonalShutter(props: DiagonalShutterProps = {}): TransitionPresentation<DiagonalShutterProps> {
  return {
    component: DiagonalShutterComponent,
    props,
  };
}

// ============================================================================
// 7. IRIS REVEAL (Circular Aperture Mask + Glowing Ring)
// ============================================================================

export interface IrisRevealProps extends Record<string, unknown> {
  /** Horizontal center origin in % (0–100). Default: 50. */
  originX?: number;
  /** Vertical center origin in % (0–100). Default: 50. */
  originY?: number;
  /** Luminous aperture ring color. Default: "#f59e0b". */
  ringColor?: string;
}

const IrisRevealComponent: React.FC<TransitionPresentationComponentProps<IrisRevealProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const originX = passedProps.originX ?? 50;
  const originY = passedProps.originY ?? 50;
  const ringColor = passedProps.ringColor ?? "#f59e0b";

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.2);
  const isEntering = presentationDirection === "entering";

  if (!isEntering) {
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <AbsoluteFill
          style={{
            filter: `brightness(${interpolate(p, [0, 1], [1, 0.72], CLAMP).toFixed(3)}) blur(${(p * 6).toFixed(1)}px)`,
          }}
        >
          {children}
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  // 155% radius guarantees complete corner coverage on both 9:16 and 16:9 regardless of origin
  const radius = interpolate(p, [0, 1], [0, 155], CLAMP);
  const enterScale = interpolate(p, [0, 1], [1.08, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          clipPath: `circle(${radius.toFixed(2)}% at ${originX}% ${originY}%)`,
        }}
      >
        <AbsoluteFill style={{ transform: `scale(${enterScale.toFixed(4)})` }}>
          {children}
        </AbsoluteFill>
      </AbsoluteFill>

      {peak > 0.04 ? (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            mixBlendMode: "screen",
            opacity: peak * 0.9,
            background: `radial-gradient(circle at ${originX}% ${originY}%, transparent ${Math.max(0, radius - 3.2).toFixed(2)}%, ${ringColor} ${Math.max(0, radius - 0.6).toFixed(2)}%, rgba(255,255,255,0.92) ${radius.toFixed(2)}%, transparent ${(radius + 3.5).toFixed(2)}%)`,
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export function irisReveal(props: IrisRevealProps = {}): TransitionPresentation<IrisRevealProps> {
  return {
    component: IrisRevealComponent,
    props,
  };
}

// ============================================================================
// 8. PERSPECTIVE SWING (3D Stage Door Swing with Real Depth Shading)
// ============================================================================

export interface PerspectiveSwingProps extends Record<string, unknown> {
  /** Swing direction. Default: "left". */
  direction?: "left" | "right";
  /** 3D camera perspective distance in px. Default: 1800. */
  perspective?: number;
}

const PerspectiveSwingComponent: React.FC<TransitionPresentationComponentProps<PerspectiveSwingProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const direction = passedProps.direction ?? "left";
  const perspective = passedProps.perspective ?? 1800;

  const p = clamp01(presentationProgress);
  const isEntering = presentationDirection === "entering";
  const sign = direction === "left" ? -1 : 1;

  if (!isEntering) {
    const angle = interpolate(p, [0, 1], [0, sign * 78], CLAMP);
    const translateX = interpolate(p, [0, 1], [0, sign * 100], CLAMP);
    const translateZ = interpolate(p, [0, 1], [0, -180], CLAMP);
    const brightness = interpolate(p, [0, 1], [1, 0.35], CLAMP);
    const origin = direction === "left" ? "100% 50%" : "0% 50%";

    return (
      <AbsoluteFill style={{ perspective: `${perspective}px`, overflow: "hidden" }}>
        <AbsoluteFill
          style={{
            transformOrigin: origin,
            transform: `translate3d(${translateX.toFixed(2)}%, 0, ${translateZ.toFixed(1)}px) rotateY(${angle.toFixed(2)}deg)`,
            filter: `brightness(${brightness.toFixed(3)})`,
            backfaceVisibility: "hidden",
          }}
        >
          {children}
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  const angle = interpolate(p, [0, 1], [-sign * 78, 0], CLAMP);
  const translateX = interpolate(p, [0, 1], [-sign * 100, 0], CLAMP);
  const translateZ = interpolate(p, [0, 1], [-180, 0], CLAMP);
  const brightness = interpolate(p, [0, 1], [0.45, 1], CLAMP);
  const origin = direction === "left" ? "0% 50%" : "100% 50%";

  return (
    <AbsoluteFill style={{ perspective: `${perspective}px`, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transformOrigin: origin,
          transform: `translate3d(${translateX.toFixed(2)}%, 0, ${translateZ.toFixed(1)}px) rotateY(${angle.toFixed(2)}deg)`,
          filter: `brightness(${brightness.toFixed(3)})`,
          backfaceVisibility: "hidden",
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export function perspectiveSwing(props: PerspectiveSwingProps = {}): TransitionPresentation<PerspectiveSwingProps> {
  return {
    component: PerspectiveSwingComponent,
    props,
  };
}

// ============================================================================
// 9. BLUR DISSOLVE (Cinema Rack-Focus Cross-Blur Dissolve)
// ============================================================================

export interface BlurDissolveProps extends Record<string, unknown> {
  /** Peak optical rack-focus blur in px. Default: 22. */
  maxBlurPx?: number;
  /** Gentle zoom drift amount (0.0–0.12). Default: 0.055. */
  scaleAmount?: number;
}

const BlurDissolveComponent: React.FC<TransitionPresentationComponentProps<BlurDissolveProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const maxBlur = passedProps.maxBlurPx ?? 22;
  const scaleAmount = passedProps.scaleAmount ?? 0.055;

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.35);
  const isEntering = presentationDirection === "entering";

  const opacity = isEntering
    ? interpolate(p, [0.15, 0.85], [0, 1], CLAMP)
    : interpolate(p, [0.15, 0.85], [1, 0], CLAMP);

  const blur = isEntering
    ? interpolate(p, [0.1, 1], [maxBlur, 0], { ...CLAMP, easing: Easing.out(Easing.quad) })
    : interpolate(p, [0, 0.9], [0, maxBlur], { ...CLAMP, easing: Easing.in(Easing.quad) });

  const scale = isEntering
    ? interpolate(p, [0, 1], [1 - scaleAmount, 1], CLAMP)
    : interpolate(p, [0, 1], [1, 1 + scaleAmount], CLAMP);

  const brightness = 1 + peak * 0.14;

  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity }}>
      <AbsoluteFill
        style={{
          transform: `scale(${scale.toFixed(4)})`,
          filter:
            blur > 0.25
              ? `blur(${blur.toFixed(1)}px) brightness(${brightness.toFixed(3)})`
              : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export function blurDissolve(props: BlurDissolveProps = {}): TransitionPresentation<BlurDissolveProps> {
  return {
    component: BlurDissolveComponent,
    props,
  };
}

// ============================================================================
// 10. CURTAIN SPLIT (Center Split Reveal with Glowing Dual Seam)
// ============================================================================

export interface CurtainSplitProps extends Record<string, unknown> {
  /** "vertical" opens left/right from center; "horizontal" opens top/bottom. Default: "vertical". */
  orientation?: "vertical" | "horizontal";
  /** Glowing seam accent color. Default: "#a855f7". */
  glowColor?: string;
}

const CurtainSplitComponent: React.FC<TransitionPresentationComponentProps<CurtainSplitProps>> = ({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}) => {
  const orientation = passedProps.orientation ?? "vertical";
  const glowColor = passedProps.glowColor ?? "#a855f7";

  const p = clamp01(presentationProgress);
  const peak = bellCurve(p, 1.15);
  const isEntering = presentationDirection === "entering";

  if (!isEntering) {
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <AbsoluteFill
          style={{
            transform: `scale(${interpolate(p, [0, 1], [1, 0.95], CLAMP).toFixed(4)})`,
            filter: `brightness(${interpolate(p, [0, 1], [1, 0.68], CLAMP).toFixed(3)})`,
          }}
        >
          {children}
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }

  const insetPct = interpolate(p, [0, 1], [50, 0], CLAMP);
  const clipPath =
    orientation === "vertical"
      ? `inset(0% ${insetPct.toFixed(2)}% 0% ${insetPct.toFixed(2)}%)`
      : `inset(${insetPct.toFixed(2)}% 0% ${insetPct.toFixed(2)}% 0%)`;

  const enterScale = interpolate(p, [0, 1], [1.06, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ clipPath }}>
        <AbsoluteFill style={{ transform: `scale(${enterScale.toFixed(4)})` }}>
          {children}
        </AbsoluteFill>
      </AbsoluteFill>

      {peak > 0.04 ? (
        <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen", opacity: peak }}>
          {orientation === "vertical" ? (
            <>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${insetPct.toFixed(2)}%`,
                  width: 5,
                  transform: "translateX(-50%)",
                  background: `linear-gradient(180deg, ${glowColor}, #ffffff, ${glowColor})`,
                  boxShadow: `0 0 24px 4px ${glowColor}`,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  right: `${insetPct.toFixed(2)}%`,
                  width: 5,
                  transform: "translateX(50%)",
                  background: `linear-gradient(180deg, ${glowColor}, #ffffff, ${glowColor})`,
                  boxShadow: `0 0 24px 4px ${glowColor}`,
                }}
              />
            </>
          ) : (
            <>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: `${insetPct.toFixed(2)}%`,
                  height: 5,
                  transform: "translateY(-50%)",
                  background: `linear-gradient(90deg, ${glowColor}, #ffffff, ${glowColor})`,
                  boxShadow: `0 0 24px 4px ${glowColor}`,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: `${insetPct.toFixed(2)}%`,
                  height: 5,
                  transform: "translateY(50%)",
                  background: `linear-gradient(90deg, ${glowColor}, #ffffff, ${glowColor})`,
                  boxShadow: `0 0 24px 4px ${glowColor}`,
                }}
              />
            </>
          )}
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

export function curtainSplit(props: CurtainSplitProps = {}): TransitionPresentation<CurtainSplitProps> {
  return {
    component: CurtainSplitComponent,
    props,
  };
}

// ============================================================================
// ONE-LINE PRESET PICKER & SYNCHRONIZED TRANSITION SFX
// ============================================================================

export type StudioTransitionStyle =
  | "whip-left"
  | "whip-right"
  | "whip-up"
  | "whip-down"
  | "zoom-in"
  | "zoom-out"
  | "film-burn"
  | "flash"
  | "glitch"
  | "shutter-left"
  | "shutter-right"
  | "iris"
  | "swing-left"
  | "swing-right"
  | "blur-dissolve"
  | "curtain-vertical"
  | "curtain-horizontal";

export type TransitionSfxCategory = "whoosh" | "boom" | "camera" | "riser" | "error" | "pop";

export const TRANSITION_SFX_MAP: Record<
  StudioTransitionStyle,
  { category: TransitionSfxCategory; recommendedVolume: number; defaultFrames: number }
> = {
  "whip-left": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 14 },
  "whip-right": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 14 },
  "whip-up": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 14 },
  "whip-down": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 14 },
  "zoom-in": { category: "boom", recommendedVolume: 0.46, defaultFrames: 15 },
  "zoom-out": { category: "whoosh", recommendedVolume: 0.44, defaultFrames: 15 },
  "film-burn": { category: "riser", recommendedVolume: 0.34, defaultFrames: 22 },
  flash: { category: "camera", recommendedVolume: 0.44, defaultFrames: 11 },
  glitch: { category: "error", recommendedVolume: 0.34, defaultFrames: 12 },
  "shutter-left": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 14 },
  "shutter-right": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 14 },
  iris: { category: "pop", recommendedVolume: 0.4, defaultFrames: 16 },
  "swing-left": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 16 },
  "swing-right": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 16 },
  "blur-dissolve": { category: "whoosh", recommendedVolume: 0.28, defaultFrames: 20 },
  "curtain-vertical": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 15 },
  "curtain-horizontal": { category: "whoosh", recommendedVolume: 0.42, defaultFrames: 15 },
};

/**
 * Convenience helper returning both a studio presentation AND its matched timing in one call.
 * Example:
 *   const tr = pickTransition("whip-left", { accentColor: "#38bdf8" });
 *   <TransitionSeries.Transition presentation={tr.presentation} timing={tr.timing} />
 */
export function pickTransition(
  style: StudioTransitionStyle,
  options?: {
    durationInFrames?: number;
    accentColor?: string;
    secondaryColor?: string;
    intensity?: number;
  },
): {
  presentation: TransitionPresentation<Record<string, unknown>>;
  timing: TransitionTiming;
  sfxCategory: TransitionSfxCategory;
  recommendedVolume: number;
} {
  const meta = TRANSITION_SFX_MAP[style] ?? TRANSITION_SFX_MAP["whip-left"];
  const frames = options?.durationInFrames ?? meta.defaultFrames;
  const accent = options?.accentColor;
  const secondary = options?.secondaryColor;
  const intensity = options?.intensity;

  let presentation: TransitionPresentation<Record<string, unknown>>;
  let timing: TransitionTiming = whipTiming(frames);

  switch (style) {
    case "whip-left":
      presentation = whipPan({ direction: "left", streakColor: accent ? `${accent}55` : undefined });
      timing = whipTiming(frames);
      break;
    case "whip-right":
      presentation = whipPan({ direction: "right", streakColor: accent ? `${accent}55` : undefined });
      timing = whipTiming(frames);
      break;
    case "whip-up":
      presentation = whipPan({ direction: "up", streakColor: accent ? `${accent}55` : undefined });
      timing = whipTiming(frames);
      break;
    case "whip-down":
      presentation = whipPan({ direction: "down", streakColor: accent ? `${accent}55` : undefined });
      timing = whipTiming(frames);
      break;
    case "zoom-in":
      presentation = zoomThrough({ direction: "in", glowColor: accent ? `${accent}66` : undefined });
      timing = whipTiming(frames);
      break;
    case "zoom-out":
      presentation = zoomThrough({ direction: "out", glowColor: accent ? `${accent}66` : undefined });
      timing = whipTiming(frames);
      break;
    case "film-burn":
      presentation = filmBurn({ color: accent, secondaryColor: secondary, intensity });
      timing = cinematicTiming(frames);
      break;
    case "flash":
      presentation = flashExposure({ color: accent ?? "#ffffff", intensity });
      timing = snapTiming(frames);
      break;
    case "glitch":
      presentation = glitchSplit({ accentColor: accent, secondaryColor: secondary, intensity });
      timing = snapTiming(frames);
      break;
    case "shutter-left":
      presentation = diagonalShutter({ direction: "left-to-right", glowColor: accent });
      timing = whipTiming(frames);
      break;
    case "shutter-right":
      presentation = diagonalShutter({ direction: "right-to-left", glowColor: accent });
      timing = whipTiming(frames);
      break;
    case "iris":
      presentation = irisReveal({ ringColor: accent });
      timing = impactSpringTiming(frames);
      break;
    case "swing-left":
      presentation = perspectiveSwing({ direction: "left" });
      timing = impactSpringTiming(frames);
      break;
    case "swing-right":
      presentation = perspectiveSwing({ direction: "right" });
      timing = impactSpringTiming(frames);
      break;
    case "blur-dissolve":
      presentation = blurDissolve();
      timing = cinematicTiming(frames);
      break;
    case "curtain-vertical":
      presentation = curtainSplit({ orientation: "vertical", glowColor: accent });
      timing = whipTiming(frames);
      break;
    case "curtain-horizontal":
      presentation = curtainSplit({ orientation: "horizontal", glowColor: accent });
      timing = whipTiming(frames);
      break;
    default:
      presentation = whipPan({ direction: "left" });
      timing = whipTiming(frames);
      break;
  }

  return {
    presentation,
    timing,
    sfxCategory: meta.category,
    recommendedVolume: meta.recommendedVolume,
  };
}

export interface TransitionSfxProps {
  /** Direct SFX audio URL (e.g. returned by select_sfx / list_sfx). Recommended for portability. */
  src?: string;
  /** Auto-resolve built-in studio SFX category when src is not provided. */
  preset?: StudioTransitionStyle;
  /** Explicit built-in category override ("whoosh" | "boom" | "camera" | "riser" | "error" | "pop"). */
  category?: TransitionSfxCategory;
  /** Volume (0–1). Defaults to the preset's broadcast-safe level (~0.34–0.46). */
  volume?: number;
  /** Optional base URL for built-in studio SFX fallback (default: "http://127.0.0.1:3030"). */
  apiBaseUrl?: string;
}

/**
 * Drop-in transition sound effect. Place inside a <Sequence from={cutFrame - 4} durationInFrames={20}>
 * or inside <TransitionSeries.Overlay durationInFrames={18}> to add crisp studio cut audio.
 */
export const TransitionSfx: React.FC<TransitionSfxProps> = ({
  src,
  preset = "whip-left",
  category,
  volume,
  apiBaseUrl = "http://127.0.0.1:3030",
}) => {
  const { durationInFrames } = useVideoConfig();
  const meta = TRANSITION_SFX_MAP[preset] ?? TRANSITION_SFX_MAP["whip-left"];
  const resolvedCategory = category ?? meta.category;
  const resolvedVolume = Math.max(0, Math.min(1, volume ?? meta.recommendedVolume));
  const resolvedSrc = src || `${apiBaseUrl.replace(/\/+$/, "")}/media/sfx/studio_${resolvedCategory}.mp3`;

  return (
    <Audio
      src={resolvedSrc}
      volume={(frame) => {
        const fadeOut = interpolate(
          frame,
          [Math.max(1, durationInFrames - 4), durationInFrames],
          [1, 0],
          CLAMP,
        );
        return resolvedVolume * fadeOut;
      }}
    />
  );
};
