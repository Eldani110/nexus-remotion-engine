import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import * as LucideIcons from "lucide-react";

export type IconAnimationType =
  | "spring-pop"
  | "pulse"
  | "float"
  | "spin-settle"
  | "bounce";

/**
 * Crisp 24x24 stroke-based SVG path library (zero external dependencies).
 * Agents can pick any key by name (case-insensitive, supports aliases) OR pass customSvgPath.
 */
const ICON_PATHS: Record<string, string[]> = {
  question: [
    "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3",
    "M12 17h.01",
    "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z",
  ],
  coin: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M12 6v12",
    "M15 9.5c0-1.38-1.34-2.5-3-2.5s-3 1.12-3 2.5 1.34 2.5 3 2.5 3 1.12 3 2.5-1.34 2.5-3 2.5-3-1.12-3-2.5",
  ],
  money: [
    "M2 6h20v12H2z",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M6 12h.01",
    "M18 12h.01",
  ],
  barter: [
    "M7 16l-4-4 4-4",
    "M3 12h14",
    "M17 8l4 4-4 4",
    "M21 12H7",
  ],
  arrows: [
    "M7 16l-4-4 4-4",
    "M3 12h18",
    "M17 8l4 4-4 4",
  ],
  link: [
    "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
    "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  ],
  chain: [
    "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
    "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  ],
  grid: [
    "M3 3h7v7H3z",
    "M14 3h7v7h-7z",
    "M14 14h7v7h-7z",
    "M3 14h7v7H3z",
  ],
  card: [
    "M2 5h20a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
    "M1 10h22",
    "M6 15h4",
  ],
  "credit-card": [
    "M2 5h20a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
    "M1 10h22",
    "M6 15h4",
  ],
  "chart-down": [
    "M22 17l-8.5-8.5-5 5L2 7",
    "M16 17h6v-6",
  ],
  "trending-down": [
    "M22 17l-8.5-8.5-5 5L2 7",
    "M16 17h6v-6",
  ],
  "chart-up": [
    "M22 7l-8.5 8.5-5-5L2 17",
    "M16 7h6v6",
  ],
  "trending-up": [
    "M22 7l-8.5 8.5-5-5L2 17",
    "M16 7h6v6",
  ],
  "bar-chart": [
    "M18 20V10",
    "M12 20V4",
    "M6 20v-6",
    "M2 20h20",
  ],
  marker: [
    "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z",
    "M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  ],
  pin: [
    "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z",
    "M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  ],
  bank: [
    "M3 21h18",
    "M3 10h18",
    "M5 6l7-3 7 3",
    "M4 10v11",
    "M20 10v11",
    "M8 14v3",
    "M12 14v3",
    "M16 14v3",
  ],
  wallet: [
    "M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2",
    "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4",
  ],
  gold: [
    "M6 19L3 13h18l-3 6H6z",
    "M8 13l2-5h4l2 5",
    "M12 3v2",
    "M5 6l1.5 1.5",
    "M19 6l-1.5 1.5",
  ],
  scale: [
    "M12 3v18",
    "M5 7h14",
    "M3 13l2-6 2 6a2 2 0 0 1-4 0z",
    "M17 13l2-6 2 6a2 2 0 0 1-4 0z",
    "M8 21h8",
  ],
  rocket: [
    "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z",
    "M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z",
    "M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0",
    "M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5",
  ],
  sparkles: [
    "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z",
    "M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z",
    "M5 3l.7 1.3L7 5l-1.3.7L5 7l-.7-1.3L3 5l1.3-.7L5 3z",
  ],
  brain: [
    "M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-1.54",
    "M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-1.54",
  ],
  robot: [
    "M12 8V4H8",
    "M4 8h16v12H4z",
    "M2 14h2",
    "M20 14h2",
    "M9 13v2",
    "M15 13v2",
  ],
  bot: [
    "M12 8V4H8",
    "M4 8h16v12H4z",
    "M2 14h2",
    "M20 14h2",
    "M9 13v2",
    "M15 13v2",
  ],
  lightning: ["M13 2L3 14h9l-1 8 10-12h-9l1-8z"],
  bolt: ["M13 2L3 14h9l-1 8 10-12h-9l1-8z"],
  fire: [
    "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z",
  ],
  clock: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M12 6v6l4 2",
  ],
  timer: [
    "M10 2h4",
    "M12 14l3-3",
    "M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z",
  ],
  check: [
    "M22 11.08V12a10 10 0 1 1-5.93-9.14",
    "M22 4L12 14.01l-3-3",
  ],
  warning: [
    "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
    "M12 9v4",
    "M12 17h.01",
  ],
  shield: [
    "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
    "M9 12l2 2 4-4",
  ],
  lock: [
    "M5 11h14v10H5z",
    "M7 11V7a5 5 0 0 1 10 0v4",
  ],
  globe: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M2 12h20",
    "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z",
  ],
  megaphone: [
    "M3 11l18-5v12L3 13v-2z",
    "M11.6 16.8a3 3 0 1 1-5.8-1.6",
  ],
  play: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M10 8l6 4-6 4V8z",
  ],
  video: [
    "M23 7l-7 5 7 5V7z",
    "M1 5h15a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H1V5z",
  ],
  music: [
    "M9 18V5l12-2v13",
    "M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  ],
  mic: [
    "M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z",
    "M19 10v2a7 7 0 0 1-14 0v-2",
    "M12 19v4",
    "M8 23h8",
  ],
  heart: [
    "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z",
  ],
  star: [
    "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  ],
  trophy: [
    "M6 9H4.5a2.5 2.5 0 0 1 0-5H6",
    "M18 9h1.5a2.5 2.5 0 0 0 0-5H18",
    "M4 22h16",
    "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22",
    "M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22",
    "M18 2H6v7a6 6 0 0 0 12 0V2z",
  ],
  target: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z",
    "M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  ],
  users: [
    "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2",
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M23 21v-2a4 4 0 0 0-3-3.87",
    "M16 3.13a4 4 0 0 1 0 7.75",
  ],
  building: [
    "M4 22h16",
    "M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18",
    "M10 6h4",
    "M10 10h4",
    "M10 14h4",
    "M10 22v-4h4v4",
  ],
  code: [
    "M16 18l6-6-6-6",
    "M8 6l-6 6 6 6",
    "M14.5 4l-5 16",
  ],
  layers: [
    "M12 2L2 7l10 5 10-5-10-5z",
    "M2 17l10 5 10-5",
    "M2 12l10 5 10-5",
  ],
  lightbulb: [
    "M9 18h6",
    "M10 22h4",
    "M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z",
  ],
  book: [
    "M4 19.5A2.5 2.5 0 0 1 6.5 17H20",
    "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z",
  ],
  calendar: [
    "M3 4h18v18H3z",
    "M16 2v4",
    "M8 2v4",
    "M3 10h18",
  ],
  flag: [
    "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z",
    "M4 22v-7",
  ],
  compass: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M16.24 7.76l-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z",
  ],
};

export const AVAILABLE_ICON_NAMES = Object.keys(ICON_PATHS);

const ICON_ALIASES: Record<string, string> = {
  interrogacion: "question",
  pregunta: "question",
  moneda: "coin",
  dinero: "money",
  billete: "money",
  trueque: "barter",
  flechas: "barter",
  eslabon: "link",
  cadena: "chain",
  cuadricula: "grid",
  tarjeta: "card",
  grafico: "chart-up",
  "grafico-caida": "chart-down",
  caida: "chart-down",
  inflacion: "chart-down",
  marcador: "marker",
  ubicacion: "pin",
  banco: "bank",
  billetera: "wallet",
  oro: "gold",
  balanza: "scale",
  cohete: "rocket",
  chispas: "sparkles",
  cerebro: "brain",
  ia: "brain",
  rayo: "lightning",
  fuego: "fire",
  reloj: "clock",
  tiempo: "timer",
  exito: "check",
  alerta: "warning",
  escudo: "shield",
  seguridad: "shield",
  candado: "lock",
  mundo: "globe",
  megafono: "megaphone",
  corazon: "heart",
  estrella: "star",
  trofeo: "trophy",
  meta: "target",
  objetivo: "target",
  personas: "users",
  equipo: "users",
  empresa: "building",
  codigo: "code",
  capas: "layers",
  idea: "lightbulb",
  bombilla: "lightbulb",
  libro: "book",
  calendario: "calendar",
  bandera: "flag",
  brujula: "compass",
};

export function resolveIconPaths(
  iconName?: string,
  customSvgPath?: string | string[],
): string[] | null {
  if (customSvgPath) {
    if (Array.isArray(customSvgPath)) {
      const cleaned = customSvgPath.map((s) => s.trim()).filter(Boolean);
      if (cleaned.length > 0) return cleaned;
    } else if (typeof customSvgPath === "string" && customSvgPath.trim()) {
      return [customSvgPath.trim()];
    }
  }
  if (!iconName) return null;
  const key = iconName
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-");
  if (ICON_PATHS[key]) return ICON_PATHS[key];
  if (ICON_ALIASES[key] && ICON_PATHS[ICON_ALIASES[key]]) {
    return ICON_PATHS[ICON_ALIASES[key]];
  }
  return null;
}

interface AnimatedIconBadgeProps {
  icon?: string;
  iconEmoji?: string;
  customSvgPath?: string | string[];
  accentColor: string;
  secondaryAccentColor?: string;
  size?: number;
  animation?: IconAnimationType;
  glow?: boolean;
  delayFrames?: number;
}

function resolveLucideIconComponent(iconName?: string): React.ComponentType<any> | null {
  if (!iconName) return null;
  const trimmed = iconName.trim();
  if (!trimmed) return null;
  const registry = LucideIcons as unknown as Record<string, any>;

  // Exact PascalCase match (e.g. "ShieldAlert", "Scale", "TrendingUp")
  if (typeof registry[trimmed] === "function" || (registry[trimmed] && typeof registry[trimmed] === "object" && "$$typeof" in registry[trimmed])) {
    return registry[trimmed];
  }

  // Convert kebab-case / snake_case / spaces -> PascalCase (e.g. "shield-alert" -> "ShieldAlert")
  const pascal = trimmed
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("");

  if (pascal && (typeof registry[pascal] === "function" || (registry[pascal] && typeof registry[pascal] === "object" && "$$typeof" in registry[pascal]))) {
    return registry[pascal];
  }
  return null;
}

export const AnimatedIconBadge: React.FC<AnimatedIconBadgeProps> = ({
  icon,
  iconEmoji,
  customSvgPath,
  accentColor,
  secondaryAccentColor,
  size = 132,
  animation = "spring-pop",
  glow = true,
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const paths = resolveIconPaths(icon, customSvgPath);
  const LucideComp = !paths ? resolveLucideIconComponent(icon) : null;
  const hasEmoji = Boolean(iconEmoji && iconEmoji.trim());
  if (!paths && !LucideComp && !hasEmoji) return null;

  const localFrame = Math.max(0, frame - delayFrames);

  // Smooth spring entrance (damping 14, stiffness 120)
  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 14, stiffness: 120 },
  });

  // Settling rotation from -18deg -> 0deg
  const settleRotation = interpolate(enter, [0, 1], [-18, 0]);

  // Continuous sinusoidal motion depending on chosen animation style
  const phase = (localFrame / fps) * Math.PI * 2;
  let continuousScale = 1;
  let continuousY = 0;
  let continuousRotate = 0;

  if (animation === "pulse") {
    continuousScale = 1 + Math.sin(phase * 0.9) * 0.065;
  } else if (animation === "float") {
    continuousY = Math.sin(phase * 0.75) * 9;
  } else if (animation === "spin-settle") {
    continuousRotate = Math.sin(phase * 0.5) * 6;
    continuousScale = 1 + Math.sin(phase * 0.8) * 0.04;
  } else if (animation === "bounce") {
    continuousY = -Math.abs(Math.sin(phase * 1.15)) * 12;
  } else {
    // spring-pop default: subtle living pulse + micro float
    continuousScale = 1 + Math.sin(phase * 0.7) * 0.04;
    continuousY = Math.sin(phase * 0.6) * 5;
  }

  const haloScale = 1 + Math.sin(phase * 0.85) * 0.14;
  const haloOpacity = 0.28 + (Math.sin(phase * 0.85) * 0.5 + 0.5) * 0.25;
  const secondary = secondaryAccentColor || accentColor;

  const svgSize = Math.round(size * 0.52);

  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: enter,
        transform: `translateY(${continuousY}px) scale(${enter * continuousScale}) rotate(${settleRotation + continuousRotate}deg)`,
      }}
    >
      {/* Dynamic glowing outer halo */}
      {glow ? (
        <div
          style={{
            position: "absolute",
            inset: -Math.round(size * 0.24),
            borderRadius: "50%",
            background: `radial-gradient(circle, ${accentColor}66 0%, ${secondary}22 45%, transparent 72%)`,
            transform: `scale(${haloScale})`,
            opacity: haloOpacity,
            pointerEvents: "none",
          }}
        />
      ) : null}

      {/* Outer subtle animated ring */}
      <div
        style={{
          position: "absolute",
          inset: -8,
          borderRadius: "50%",
          border: `2px solid ${accentColor}44`,
          transform: `scale(${1 + Math.sin(phase * 0.7) * 0.05})`,
          pointerEvents: "none",
        }}
      />

      {/* Frosted glass bubble */}
      <div
        style={{
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.28),
          background: `linear-gradient(145deg, ${accentColor}30 0%, ${secondary}16 100%)`,
          border: `2.5px solid ${accentColor}99`,
          boxShadow: glow
            ? `0 16px 44px ${accentColor}44, inset 0 1px 0 rgba(255,255,255,0.22)`
            : "0 12px 32px rgba(0,0,0,0.35)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {hasEmoji ? (
          <span style={{ fontSize: Math.round(size * 0.5), lineHeight: 1 }}>
            {iconEmoji}
          </span>
        ) : LucideComp ? (
          <LucideComp
            size={svgSize}
            color={accentColor}
            strokeWidth={2.1}
          />
        ) : (
          <svg
            width={svgSize}
            height={svgSize}
            viewBox="0 0 24 24"
            fill="none"
            stroke={accentColor}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {paths!.map((d, idx) => (
              <path key={idx} d={d} />
            ))}
          </svg>
        )}
      </div>
    </div>
  );
};
