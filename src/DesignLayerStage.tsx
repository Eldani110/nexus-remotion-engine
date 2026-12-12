import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, Img } from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";

export interface LayerTransformOverride {
  dx?: number; // Horizontal shift in px (additive — never clobbers template centering!)
  dy?: number; // Vertical shift in px (additive!)
  scale?: number; // Scale multiplier (e.g. 1.15, 0.88)
  flipX?: boolean; // Mirror horizontally (e.g. turn person's gaze toward text/rival!)
  rotateDeg?: number; // Additional rotation in degrees
  zIndex?: number; // Explicit stacking order (reorder behind/in front of any layer!)
  opacity?: number; // 0..1
  visible?: boolean; // false hides the layer cleanly
  brightness?: number; // 0.4..1.8 (independent per-layer exposure!)
  contrast?: number; // 0.6..1.8
  saturate?: number; // 0..2.0
  warmth?: number; // -1..1 (positive = warm sepia tint, negative = cool hue shift)
}

export interface ExtraDesignLayer {
  id: string;
  type: "image" | "text" | "glow" | "arrow";
  zIndex?: number;
  opacity?: number;
  visible?: boolean;
  // Common box / anchor coordinates in 1280x720 canvas space
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotateDeg?: number;
  flipX?: boolean;
  // Image layer props
  src?: string;
  shadow?: boolean;
  // Text layer props
  text?: string;
  font?: VideoFontName;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  bgColor?: string;
  paddingX?: number;
  paddingY?: number;
  borderRadius?: number;
  uppercase?: boolean;
  // Glow / scrim layer props
  radius?: number;
  // Arrow layer props (computed automatically by connect_arrow or passed directly!)
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
  curveBend?: number; // perpendicular bend in px
  strokeWidth?: number;
}

export interface DesignLayerStageProps {
  overrides?: Record<string, LayerTransformOverride>;
  extraLayers?: ExtraDesignLayer[];
  children: React.ReactNode;
}

const LAYER_ROLE_SELECTORS: Record<string, string[]> = {
  background: ['[data-layout-role="background"]'],
  subject: ['[data-layout-role="subject"]'],
  "subject-left": ['[data-layout-role="subject-left"]'],
  "subject-right": ['[data-layout-role="subject-right"]'],
  "subject-far-left": ['[data-layout-role="subject-far-left"]'],
  "subject-far-right": ['[data-layout-role="subject-far-right"]'],
  logo: ['[data-layout-role="logo"]'],
  product: ['[data-layout-role="product"]'],
  headline: [
    '[data-layout-role="headline"]',
    '.nexus-layer-stage > div > div:not([data-layout-role]):not([data-layout-ignore])',
  ],
};

function buildOverrideCss(overrides?: Record<string, LayerTransformOverride>): string {
  if (!overrides) return "";
  const rules: string[] = [];

  for (const [rawId, ov] of Object.entries(overrides)) {
    if (!ov || typeof ov !== "object") continue;
    const id = rawId.trim();
    if (!id) continue;

    const selectors = LAYER_ROLE_SELECTORS[id] || [
      `[data-layout-role="${id}"]`,
      `[data-layer-id="${id}"]`,
    ];

    const decls: string[] = [];
    const dx = typeof ov.dx === "number" && Number.isFinite(ov.dx) ? ov.dx : 0;
    const dy = typeof ov.dy === "number" && Number.isFinite(ov.dy) ? ov.dy : 0;
    if (dx !== 0 || dy !== 0) {
      decls.push(`translate: ${Math.round(dx)}px ${Math.round(dy)}px !important;`);
    }

    const scaleNum =
      typeof ov.scale === "number" && Number.isFinite(ov.scale)
        ? Math.max(0.25, Math.min(2.5, ov.scale))
        : 1;
    if (ov.flipX || scaleNum !== 1) {
      const sx = (ov.flipX ? -scaleNum : scaleNum).toFixed(3);
      const sy = scaleNum.toFixed(3);
      decls.push(`scale: ${sx} ${sy} !important;`);
    }

    if (typeof ov.rotateDeg === "number" && Number.isFinite(ov.rotateDeg) && ov.rotateDeg !== 0) {
      decls.push(`rotate: ${ov.rotateDeg.toFixed(1)}deg !important;`);
    }

    if (typeof ov.zIndex === "number" && Number.isFinite(ov.zIndex)) {
      decls.push(`z-index: ${Math.round(ov.zIndex)} !important;`);
    }

    if (typeof ov.opacity === "number" && Number.isFinite(ov.opacity)) {
      decls.push(`opacity: ${Math.max(0, Math.min(1, ov.opacity)).toFixed(2)} !important;`);
    }

    if (ov.visible === false) {
      decls.push(`visibility: hidden !important;`);
    }

    // Per-layer independent exposure / warmth / contrast lighting match!
    const filterParts: string[] = [];
    if (typeof ov.brightness === "number" && Number.isFinite(ov.brightness) && ov.brightness !== 1) {
      filterParts.push(`brightness(${Math.max(0.35, Math.min(1.85, ov.brightness)).toFixed(2)})`);
    }
    if (typeof ov.contrast === "number" && Number.isFinite(ov.contrast) && ov.contrast !== 1) {
      filterParts.push(`contrast(${Math.max(0.5, Math.min(1.85, ov.contrast)).toFixed(2)})`);
    }
    if (typeof ov.saturate === "number" && Number.isFinite(ov.saturate) && ov.saturate !== 1) {
      filterParts.push(`saturate(${Math.max(0, Math.min(2.2, ov.saturate)).toFixed(2)})`);
    }
    if (typeof ov.warmth === "number" && Number.isFinite(ov.warmth) && ov.warmth !== 0) {
      const w = Math.max(-1, Math.min(1, ov.warmth));
      if (w > 0) {
        filterParts.push(`sepia(${(w * 0.35).toFixed(2)}) saturate(${(1 + w * 0.18).toFixed(2)})`);
      } else {
        filterParts.push(`hue-rotate(${Math.round(w * 18)}deg) saturate(${(1 + w * 0.15).toFixed(2)})`);
      }
    }

    if (decls.length > 0) {
      const selStr = selectors.map((s) => (s.startsWith(".nexus-layer-stage") ? s : `.nexus-layer-stage ${s}`)).join(", ");
      rules.push(`${selStr} { ${decls.join(" ")} }`);
    }
    if (filterParts.length > 0) {
      // Apply lighting filter on the wrapper so we compose cleanly on top of any inner <img> drop-shadow!
      const selStr = selectors.map((s) => (s.startsWith(".nexus-layer-stage") ? s : `.nexus-layer-stage ${s}`)).join(", ");
      rules.push(`${selStr} { filter: ${filterParts.join(" ")} !important; }`);
    }
  }

  return rules.join("\n");
}

const ExtraLayerNode: React.FC<{ layer: ExtraDesignLayer }> = ({ layer }) => {
  if (layer.visible === false) return null;
  const zIndex = layer.zIndex ?? 12;
  const opacity = layer.opacity ?? 1;

  if (layer.type === "glow") {
    const cx = layer.x ?? 640;
    const cy = layer.y ?? 360;
    const r = layer.radius ?? 260;
    const color = layer.color || "rgba(0,0,0,0.68)";
    return (
      <div
        data-layer-id={layer.id}
        data-layout-ignore="true"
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

  if (layer.type === "image" && layer.src) {
    const w = layer.width ?? 220;
    const h = layer.height ?? 220;
    const rot = layer.rotateDeg ?? 0;
    const scaleX = layer.flipX ? -1 : 1;
    return (
      <div
        data-layer-id={layer.id}
        data-layout-role={layer.id}
        style={{
          position: "absolute",
          left: layer.x ?? 80,
          top: layer.y ?? 80,
          width: w,
          height: h,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity,
          zIndex,
          transform: `rotate(${rot}deg) scaleX(${scaleX})`,
          pointerEvents: "none",
        }}
      >
        <Img
          src={layer.src}
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            width: "auto",
            height: "auto",
            objectFit: "contain",
            filter: layer.shadow !== false ? "drop-shadow(0 12px 24px rgba(0,0,0,0.65))" : undefined,
          }}
        />
      </div>
    );
  }

  if (layer.type === "text" && layer.text) {
    const fontFamily = loadVideoFont(layer.font || "Montserrat");
    const rot = layer.rotateDeg ?? 0;
    return (
      <div
        data-layer-id={layer.id}
        data-layout-role={layer.id}
        style={{
          position: "absolute",
          left: layer.x ?? 80,
          top: layer.y ?? 80,
          background: layer.bgColor || "transparent",
          padding: layer.bgColor ? `${layer.paddingY ?? 10}px ${layer.paddingX ?? 22}px` : 0,
          borderRadius: layer.borderRadius ?? 6,
          opacity,
          zIndex,
          transform: rot ? `rotate(${rot}deg)` : undefined,
          boxShadow: layer.bgColor ? "0 10px 26px rgba(0,0,0,0.58)" : undefined,
          pointerEvents: "none",
        }}
      >
        <span
          style={{
            fontFamily,
            fontSize: layer.fontSize ?? 52,
            fontWeight: layer.fontWeight ?? 900,
            color: layer.color || "#ffffff",
            textTransform: layer.uppercase ? "uppercase" : "none",
            letterSpacing: "-0.02em",
            lineHeight: 1.05,
            whiteSpace: "nowrap",
            textShadow: layer.bgColor ? undefined : "0 6px 20px rgba(0,0,0,0.88)",
          }}
        >
          {layer.text}
        </span>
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

    // Tangent at end point (x2, y2) of quadratic Bézier is (x2 - cx, y2 - cy)
    const tx = x2 - cx;
    const ty = y2 - cy;
    const tLen = Math.max(1, Math.hypot(tx, ty));
    const ux = tx / tLen;
    const uy = ty / tLen;
    const px = -uy;
    const py = ux;
    const headLen = Math.max(22, (layer.strokeWidth ?? 10) * 2.5);
    const headW = headLen * 0.62;
    const baseX = x2 - ux * headLen;
    const baseY = y2 - uy * headLen;
    const p1x = baseX + px * headW;
    const p1y = baseY + py * headW;
    const p2x = baseX - px * headW;
    const p2y = baseY - py * headW;
    const color = layer.color || "#ef233c";
    const sw = layer.strokeWidth ?? 10;

    return (
      <svg
        data-layer-id={layer.id}
        data-layout-role={layer.id}
        width="1280"
        height="720"
        viewBox="0 0 1280 720"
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
 * Auto-tags untagged foreground <img> wrappers and headline containers inside ANY of the 36
 * studio templates synchronously before paint so BOTH CSS overrides (`edit_layers`) and the
 * Chromium Spatial Inspector (`inspect_layers`) can address every subject, logo, and headline
 * by deterministic semantic ID (`subject`, `subject-left`, `subject-right`, `logo`, `headline`).
 */
function autoTagTemplateLayers(stageEl: HTMLElement): void {
  const isIgnored = (el: Element): boolean => {
    let cur: Element | null = el;
    while (cur && cur !== stageEl) {
      const role = cur.getAttribute("data-layout-role");
      if (
        cur.getAttribute("data-layout-ignore") === "true" ||
        cur.getAttribute("data-layout-overlay") === "true" ||
        role === "background" ||
        role === "overlay"
      ) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  };

  const hasExplicitRoleAncestor = (el: Element): boolean => {
    let cur: Element | null = el;
    while (cur && cur !== stageEl) {
      if (cur.getAttribute("data-layout-role") || cur.getAttribute("data-layer-id")) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  };

  // Find direct child wrapper of template root for an <img>
  const templateRoot = stageEl.querySelector(":scope > div") || stageEl;
  const stageRect = stageEl.getBoundingClientRect();
  const canvasW = stageRect.width || 1280;
  const canvasH = stageRect.height || 720;

  const imgs = Array.from(templateRoot.querySelectorAll("img"));
  const untaggedPortraitWrappers: Array<{ el: HTMLElement; cx: number; area: number; w: number; h: number }> = [];
  const untaggedLogoWrappers: Array<{ el: HTMLElement; cx: number }> = [];
  const seenWrappers = new Set<Element>();

  for (const img of imgs) {
    if (isIgnored(img) || hasExplicitRoleAncestor(img)) continue;

    // Walk up to the positioned layer wrapper (direct child of templateRoot, or nearest positioned div)
    // Measure the WRAPPER (not <img>, which can be 0x0 before image decode on mount!)
    let wrapper: HTMLElement = img.parentElement || (img as HTMLElement);
    let cur: HTMLElement | null = img.parentElement;
    while (cur && cur !== templateRoot && cur !== stageEl) {
      const st = window.getComputedStyle(cur);
      const cr = cur.getBoundingClientRect();
      if (cr.width * cr.height >= canvasW * canvasH * 0.72) {
        // Parent is full-bleed backdrop — if img is directly inside a full-bleed background wrapper, skip!
        if (cur === img.parentElement) {
          wrapper = cur;
        }
        break;
      }
      if (st.position === "absolute" || cur.parentElement === templateRoot) {
        wrapper = cur;
        if (cur.parentElement === templateRoot) break;
      }
      cur = cur.parentElement;
    }

    const wRect = wrapper.getBoundingClientRect();
    if (wRect.width < 16 || wRect.height < 16) continue;
    // Skip full-bleed background wrappers (>= 72% of canvas area)
    if (wRect.width * wRect.height >= canvasW * canvasH * 0.72) continue;
    if (seenWrappers.has(wrapper) || hasExplicitRoleAncestor(wrapper)) continue;
    seenWrappers.add(wrapper);

    const src = String(img.getAttribute("src") || "").toLowerCase();
    const looksLikeLogo =
      /(logo|icon|vec_|brand|badge|crown|emblem)/i.test(src) ||
      (wRect.height < canvasH * 0.34 && wRect.width < canvasW * 0.34);

    if (looksLikeLogo) {
      untaggedLogoWrappers.push({ el: wrapper, cx: wRect.left + wRect.width / 2 });
    } else {
      untaggedPortraitWrappers.push({
        el: wrapper,
        cx: wRect.left + wRect.width / 2,
        area: wRect.width * wRect.height,
        w: wRect.width,
        h: wRect.height,
      });
    }
  }

  // Assign deterministic semantic IDs to untagged portraits sorted left-to-right!
  // Only re-sort by pixel cx when stage already has real layout width (>= 300px); otherwise preserve natural DOM order (left -> right).
  if (stageRect.width >= 300) {
    untaggedPortraitWrappers.sort((a, b) => a.cx - b.cx);
  }
  if (untaggedPortraitWrappers.length === 1) {
    untaggedPortraitWrappers[0].el.setAttribute("data-layout-role", "subject");
  } else if (untaggedPortraitWrappers.length === 2) {
    untaggedPortraitWrappers[0].el.setAttribute("data-layout-role", "subject-left");
    untaggedPortraitWrappers[1].el.setAttribute("data-layout-role", "subject-right");
  } else if (untaggedPortraitWrappers.length >= 3) {
    const names =
      untaggedPortraitWrappers.length === 3
        ? ["subject-left", "subject", "subject-right"]
        : ["subject-far-left", "subject-left", "subject", "subject-right", "subject-far-right"];
    untaggedPortraitWrappers.forEach((item, idx) => {
      item.el.setAttribute("data-layout-role", names[idx] || `subject-${idx + 1}`);
    });
  }

  // Assign semantic IDs to untagged logos/props
  untaggedLogoWrappers.forEach((item, idx) => {
    item.el.setAttribute("data-layout-role", idx === 0 ? "logo" : `logo-${idx + 1}`);
  });
}

/**
 * Universal Layer Runtime Stage wrapping any of the 36 calibrated studio templates.
 * Applies additive CSS individual transforms (translate/scale/rotate), z-index reordering,
 * independent lighting match, visibility toggles, and extra overlay layers cleanly without
 * breaking any template's internal centering transforms.
 */
export const DesignLayerStage: React.FC<DesignLayerStageProps> = ({
  overrides,
  extraLayers,
  children,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const css = buildOverrideCss(overrides);

  useLayoutEffect(() => {
    if (stageRef.current) {
      autoTagTemplateLayers(stageRef.current);
    }
  });

  return (
    <AbsoluteFill ref={stageRef} className="nexus-layer-stage" style={{ overflow: "hidden" }}>
      {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
      {children}
      {Array.isArray(extraLayers) &&
        extraLayers.map((layer) => <ExtraLayerNode key={layer.id} layer={layer} />)}
    </AbsoluteFill>
  );
};
