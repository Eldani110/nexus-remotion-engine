import React from "react";
import { AbsoluteFill, Img } from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";

export type FreeCanvasLayerType =
  | "background"
  | "subject"
  | "headline"
  | "text"
  | "logo"
  | "product"
  | "image"
  | "shape"
  | "glow"
  | "scrim"
  | "arrow";

export interface FreeCanvasLayer {
  id: string;
  type: FreeCanvasLayerType;
  zIndex?: number;
  opacity?: number;
  visible?: boolean;
  // Spatial placement in canvas pixels (1280x720 default)
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotateDeg?: number;
  flipX?: boolean;
  // Media / Subject / Image / Logo / Product
  src?: string;
  objectFit?: "contain" | "cover";
  objectPosition?: string;
  alignBottom?: boolean;
  borderRadius?: number;
  border?: string;
  shadow?: boolean | string;
  invertToWhite?: boolean;
  // Background / Scrim / Shape styling
  color?: string;
  bgColor?: string;
  gradient?: string;
  tintColor?: string;
  blur?: number;
  vignette?: number;
  // Independent per-layer lighting / color grading
  brightness?: number;
  contrast?: number;
  saturate?: number;
  warmth?: number;
  // Headline / Text styling
  text?: string;
  font?: VideoFontName;
  fontSize?: number;
  fontWeight?: number;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: string;
  uppercase?: boolean;
  highlightWord?: string;
  highlightColor?: string;
  paddingX?: number;
  paddingY?: number;
  strokeColor?: string;
  strokeWidth?: number;
  textShadow?: string;
  // Glow styling
  radius?: number;
  // Arrow styling (quadratic Bézier)
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
  curveBend?: number;
}

export interface FreeCanvasStageProps {
  width?: number;
  height?: number;
  baseColor?: string;
  filmGrain?: boolean;
  layers: FreeCanvasLayer[];
}

function buildFilterString(layer: FreeCanvasLayer, baseShadow?: string): string | undefined {
  const parts: string[] = [];
  if (typeof layer.blur === "number" && layer.blur > 0) {
    parts.push(`blur(${layer.blur.toFixed(1)}px)`);
  }
  if (typeof layer.brightness === "number" && layer.brightness !== 1) {
    parts.push(`brightness(${Math.max(0.35, Math.min(1.85, layer.brightness)).toFixed(2)})`);
  }
  if (typeof layer.contrast === "number" && layer.contrast !== 1) {
    parts.push(`contrast(${Math.max(0.5, Math.min(1.85, layer.contrast)).toFixed(2)})`);
  }
  if (typeof layer.saturate === "number" && layer.saturate !== 1) {
    parts.push(`saturate(${Math.max(0, Math.min(2.2, layer.saturate)).toFixed(2)})`);
  }
  if (typeof layer.warmth === "number" && layer.warmth !== 0) {
    const w = Math.max(-1, Math.min(1, layer.warmth));
    if (w > 0) {
      parts.push(`sepia(${(w * 0.35).toFixed(2)}) saturate(${(1 + w * 0.18).toFixed(2)})`);
    } else {
      parts.push(`hue-rotate(${Math.round(w * 18)}deg) saturate(${(1 + w * 0.15).toFixed(2)})`);
    }
  }
  if (layer.invertToWhite) {
    parts.push("brightness(0) invert(1)");
  }
  if (baseShadow) {
    parts.push(baseShadow);
  }
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function renderHighlightedText(text: string, highlightWord?: string, highlightColor?: string): React.ReactNode {
  if (!highlightWord || !highlightWord.trim() || !highlightColor) {
    return text;
  }
  const escaped = highlightWord.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === highlightWord.trim().toLowerCase() ? (
      <span key={idx} style={{ color: highlightColor }}>
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

const FreeCanvasNode: React.FC<{ layer: FreeCanvasLayer; canvasW: number; canvasH: number }> = ({
  layer,
  canvasW,
  canvasH,
}) => {
  if (layer.visible === false) return null;
  const zIndex = layer.zIndex ?? (layer.type === "background" ? 1 : layer.type === "scrim" || layer.type === "glow" ? 3 : 10);
  const opacity = layer.opacity ?? 1;
  const rot = layer.rotateDeg ?? 0;
  const sx = layer.flipX ? -1 : 1;
  const transform =
    rot !== 0 || sx !== 1
      ? `${rot !== 0 ? `rotate(${rot}deg)` : ""}${sx !== 1 ? ` scaleX(${sx})` : ""}`.trim()
      : undefined;

  if (layer.type === "background") {
    const filter = buildFilterString(layer);
    const vignetteStrength = typeof layer.vignette === "number" ? Math.max(0, Math.min(0.95, layer.vignette)) : 0.35;
    return (
      <AbsoluteFill
        data-layout-role="background"
        data-layer-id={layer.id}
        style={{
          zIndex,
          opacity,
          background: layer.gradient || layer.bgColor || layer.color || "#090d16",
          overflow: "hidden",
        }}
      >
        {layer.src ? (
          <Img
            src={layer.src}
            style={{
              width: "100%",
              height: "100%",
              objectFit: layer.objectFit || "cover",
              objectPosition: layer.objectPosition || "center center",
              filter,
              transform: layer.blur && layer.blur > 0 ? "scale(1.06)" : undefined,
            }}
          />
        ) : null}
        {layer.tintColor && layer.tintColor !== "none" ? (
          <AbsoluteFill
            data-layout-ignore="true"
            style={{ background: layer.tintColor, mixBlendMode: "multiply", opacity: 0.55 }}
          />
        ) : null}
        {vignetteStrength > 0 ? (
          <AbsoluteFill
            data-layout-ignore="true"
            style={{
              background: `radial-gradient(ellipse at 50% 48%, transparent 38%, rgba(0,0,0,${vignetteStrength.toFixed(2)}) 100%)`,
            }}
          />
        ) : null}
      </AbsoluteFill>
    );
  }

  if (layer.type === "scrim") {
    return (
      <div
        data-layout-ignore="true"
        data-layer-id={layer.id}
        style={{
          position: "absolute",
          left: layer.x ?? 0,
          top: layer.y ?? 0,
          width: layer.width ?? canvasW,
          height: layer.height ?? canvasH,
          background:
            layer.gradient ||
            layer.bgColor ||
            "linear-gradient(90deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.22) 55%, transparent 100%)",
          opacity,
          zIndex,
          pointerEvents: "none",
        }}
      />
    );
  }

  if (layer.type === "glow") {
    const cx = layer.x ?? Math.round(canvasW / 2);
    const cy = layer.y ?? Math.round(canvasH / 2);
    const r = layer.radius ?? 280;
    const color = layer.color || "rgba(250,204,21,0.38)";
    return (
      <div
        data-layout-ignore="true"
        data-layer-id={layer.id}
        style={{
          position: "absolute",
          left: cx - r,
          top: cy - r,
          width: r * 2,
          height: r * 2,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${color} 0%, transparent 72%)`,
          opacity,
          zIndex,
          pointerEvents: "none",
        }}
      />
    );
  }

  if (layer.type === "shape") {
    return (
      <div
        data-layer-id={layer.id}
        data-layout-role={layer.id}
        style={{
          position: "absolute",
          left: layer.x ?? 60,
          top: layer.y ?? 60,
          width: layer.width ?? 240,
          height: layer.height ?? 16,
          background: layer.gradient || layer.bgColor || layer.color || "#facc15",
          borderRadius: layer.borderRadius ?? 6,
          border: layer.border,
          boxShadow: typeof layer.shadow === "string" ? layer.shadow : layer.shadow ? "0 12px 28px rgba(0,0,0,0.55)" : undefined,
          opacity,
          zIndex,
          transform,
          pointerEvents: "none",
        }}
      />
    );
  }

  if (layer.type === "subject" && layer.src) {
    const w = layer.width ?? 520;
    const h = layer.height ?? 620;
    const defaultY = canvasH - h + 8;
    const shadow =
      layer.shadow === false
        ? undefined
        : typeof layer.shadow === "string"
          ? layer.shadow
          : "drop-shadow(0 18px 34px rgba(0,0,0,0.82))";
    const filter = buildFilterString(layer, shadow);
    // Semantic role starts with "subject" so spatialLayerService automatically computes eyeLineY & faceDangerBox!
    const roleName = layer.id.toLowerCase().startsWith("subject") ? layer.id : `subject-${layer.id}`;
    return (
      <div
        data-layer-id={layer.id}
        data-layout-role={roleName}
        style={{
          position: "absolute",
          left: layer.x ?? Math.round((canvasW - w) / 2),
          top: layer.y ?? defaultY,
          width: w,
          height: h,
          display: "flex",
          alignItems: layer.alignBottom !== false ? "flex-end" : "center",
          justifyContent: "center",
          opacity,
          zIndex,
          transform,
          pointerEvents: "none",
        }}
      >
        <Img
          src={layer.src}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            width: layer.objectFit === "cover" ? "100%" : "auto",
            height: layer.alignBottom !== false ? "100%" : "auto",
            objectFit: layer.objectFit || "contain",
            objectPosition: layer.objectPosition || "center bottom",
            display: "block",
            filter,
          }}
        />
      </div>
    );
  }

  if ((layer.type === "image" || layer.type === "logo" || layer.type === "product") && layer.src) {
    const w = layer.width ?? (layer.type === "logo" ? 190 : 320);
    const h = layer.height ?? (layer.type === "logo" ? 190 : 320);
    const shadow =
      layer.shadow === false
        ? undefined
        : typeof layer.shadow === "string"
          ? layer.shadow
          : "drop-shadow(0 14px 26px rgba(0,0,0,0.72))";
    const filter = buildFilterString(layer, shadow);
    const roleName =
      layer.type === "logo" && !layer.id.toLowerCase().startsWith("logo")
        ? "logo"
        : layer.type === "product" && !layer.id.toLowerCase().startsWith("product")
          ? "product"
          : layer.id;

    return (
      <div
        data-layer-id={layer.id}
        data-layout-role={roleName}
        style={{
          position: "absolute",
          left: layer.x ?? 80,
          top: layer.y ?? 80,
          width: w,
          height: h,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: layer.borderRadius,
          border: layer.border,
          overflow: layer.borderRadius ? "hidden" : "visible",
          opacity,
          zIndex,
          transform,
          pointerEvents: "none",
        }}
      >
        <Img
          src={layer.src}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            width: layer.objectFit === "cover" ? "100%" : "auto",
            height: layer.objectFit === "cover" ? "100%" : "auto",
            objectFit: layer.objectFit || "contain",
            objectPosition: layer.objectPosition || "center center",
            display: "block",
            filter,
          }}
        />
      </div>
    );
  }

  if ((layer.type === "headline" || layer.type === "text") && layer.text) {
    const fontFamily = loadVideoFont(layer.font || (layer.type === "headline" ? "ArchivoBlack" : "Montserrat"));
    const isHeadline = layer.type === "headline";
    const roleName =
      isHeadline && !layer.id.toLowerCase().startsWith("headline") ? "headline" : layer.id;
    const lines = String(layer.text).split("\n");
    const hasBg = Boolean(layer.bgColor && layer.bgColor !== "transparent");
    return (
      <div
        data-layer-id={layer.id}
        data-layout-role={roleName}
        style={{
          position: "absolute",
          left: layer.x ?? 56,
          top: layer.y ?? 48,
          width: layer.width,
          maxWidth: layer.width ?? canvasW - (layer.x ?? 56) - 40,
          background: hasBg ? layer.bgColor : "transparent",
          padding: hasBg ? `${layer.paddingY ?? 12}px ${layer.paddingX ?? 24}px` : 0,
          borderRadius: layer.borderRadius ?? (hasBg ? 8 : 0),
          boxShadow: hasBg ? "0 12px 30px rgba(0,0,0,0.62)" : undefined,
          textAlign: layer.align || "left",
          opacity,
          zIndex,
          transform,
          pointerEvents: "none",
        }}
      >
        {lines.map((line, i) => (
          <div
            key={i}
            style={{
              fontFamily,
              fontSize: layer.fontSize ?? (isHeadline ? 92 : 44),
              fontWeight: layer.fontWeight ?? 900,
              color: layer.color || "#ffffff",
              lineHeight: layer.lineHeight ?? 0.98,
              letterSpacing: layer.letterSpacing ?? "-0.025em",
              textTransform: layer.uppercase !== false && isHeadline ? "uppercase" : layer.uppercase ? "uppercase" : "none",
              WebkitTextStroke:
                layer.strokeWidth && layer.strokeWidth > 0
                  ? `${layer.strokeWidth}px ${layer.strokeColor || "#000000"}`
                  : undefined,
              paintOrder: layer.strokeWidth ? "stroke fill" : undefined,
              textShadow:
                layer.textShadow ??
                (hasBg
                  ? undefined
                  : "0 8px 26px rgba(0,0,0,0.92), 0 3px 8px rgba(0,0,0,0.95)"),
            }}
          >
            {renderHighlightedText(line, layer.highlightWord, layer.highlightColor)}
          </div>
        ))}
      </div>
    );
  }

  if (layer.type === "arrow") {
    const x1 = layer.fromX ?? 420;
    const y1 = layer.fromY ?? 360;
    const x2 = layer.toX ?? 860;
    const y2 = layer.toY ?? 280;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const bend = layer.curveBend ?? Math.min(95, Math.max(36, len * 0.22));
    const cx = (x1 + x2) / 2 + nx * bend;
    const cy = (y1 + y2) / 2 + ny * bend;
    const tx = x2 - cx;
    const ty = y2 - cy;
    const tLen = Math.max(1, Math.hypot(tx, ty));
    const ux = tx / tLen;
    const uy = ty / tLen;
    const px = -uy;
    const py = ux;
    const sw = layer.strokeWidth ?? 10;
    const headLen = Math.max(22, sw * 2.5);
    const headW = headLen * 0.62;
    const baseX = x2 - ux * headLen;
    const baseY = y2 - uy * headLen;
    const p1x = baseX + px * headW;
    const p1y = baseY + py * headW;
    const p2x = baseX - px * headW;
    const p2y = baseY - py * headW;
    const color = layer.color || "#ef233c";

    return (
      <svg
        data-layer-id={layer.id}
        data-layout-role={layer.id}
        width={canvasW}
        height={canvasH}
        viewBox={`0 0 ${canvasW} ${canvasH}`}
        style={{
          position: "absolute",
          inset: 0,
          zIndex,
          opacity,
          pointerEvents: "none",
          filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.68))",
        }}
      >
        <path
          d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${(baseX + ux * 6).toFixed(1)} ${(baseY + uy * 6).toFixed(1)}`}
          fill="none"
          stroke={color}
          strokeWidth={sw}
          strokeLinecap="round"
        />
        <polygon
          points={`${x2.toFixed(1)},${y2.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`}
          fill={color}
        />
      </svg>
    );
  }

  return null;
};

/**
 * Mode 1: Free Canvas Declarative Layer Composer (0% fixed template, 100% custom layer stack).
 * Built to run seamlessly inside <DesignLayerStage> so every single layer gets:
 *  - Automatic ONNX cutout + bust framing + Clarity + Rim-Light + Color Match
 *  - Real Chromium 1:1 + Sharp alpha Spatial Layer Inspection (`inspect_layers`)
 *  - Surgical transforms & semantic solvers (`edit_layers`) + instant `rollback_design`!
 */
export const FreeCanvasStage: React.FC<FreeCanvasStageProps> = ({
  width = 1280,
  height = 720,
  baseColor = "#090d16",
  filmGrain = true,
  layers,
}) => {
  return (
    <AbsoluteFill style={{ background: baseColor, overflow: "hidden" }}>
      {(layers || []).map((layer) => (
        <FreeCanvasNode key={layer.id} layer={layer} canvasW={width} canvasH={height} />
      ))}
      {filmGrain ? (
        <AbsoluteFill
          data-layout-ignore="true"
          style={{ pointerEvents: "none", opacity: 0.055, mixBlendMode: "overlay", zIndex: 99 }}
        >
          <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
            <filter id="nexusFreeCanvasGrain">
              <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch" />
              <feColorMatrix type="saturate" values="0" />
            </filter>
            <rect width="100%" height="100%" filter="url(#nexusFreeCanvasGrain)" />
          </svg>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
