import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { openBrowser } from "@remotion/renderer";
import type { VideoConfig } from "remotion";
import { getSafeAreaInsets, type SafeAreaInsets, type SafeZonePreset } from "../src/LayoutKit";

export type LayoutDefectType =
  | "canvas_overflow"
  | "safe_zone_violation"
  | "element_overlap"
  | "text_clipping"
  | "cramped_edge"
  | "vertical_imbalance"
  | "floating_subject"
  | "strike_overshoot"
  | "cramped_word_gap"
  | "empty_stage"
  | "row_misalignment";

export interface CanvasRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutDefect {
  type: LayoutDefectType;
  severity: "error" | "warning";
  message: string;
  fixHint: string;
  box?: CanvasRect;
  secondBox?: CanvasRect;
}

export interface TextBoxSnapshot extends CanvasRect {
  text: string;
  fontSize: number;
  textColor?: string;
  bgColor?: string;
  hasStroke?: boolean;
  imgSrc?: string;
}

export interface FrameLayoutAuditResult {
  frame: number;
  timeSec: number;
  timecode: string;
  passed: boolean;
  errorCount: number;
  warningCount: number;
  foregroundCount: number;
  detectedPreset: Exclude<SafeZonePreset, "auto">;
  safeInsets: SafeAreaInsets;
  contentBounds?: {
    x: number;
    y: number;
    w: number;
    h: number;
    fillHeightPct: number;
    topGapPct: number;
    bottomGapPct: number;
  };
  defects: LayoutDefect[];
  highlightBoxes: Array<CanvasRect & { severity: "error" | "warning" }>;
  textBoxes?: TextBoxSnapshot[];
  /** Compact coordinate map of foreground elements sorted top-to-bottom (for zero-guesswork surgical fixes) */
  spatialSummary?: string;
}

export interface CompositionLayoutAuditSummary {
  auditedFrames: number;
  passedLayoutCheck: boolean;
  totalErrors: number;
  totalWarnings: number;
  resolvedPreset: Exclude<SafeZonePreset, "auto">;
  safeInsets: SafeAreaInsets;
  elapsedMs: number;
  byFrame: Record<number, FrameLayoutAuditResult>;
  issues: string[];
  warnings: string[];
  /** Compact per-frame spatial coordinate maps for frames that had layout errors */
  spatialReports?: Array<{ frame: number; timecode: string; layoutMap: string }>;
}

const STATIC_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${tenths}`;
}

/**
 * Starts a tiny local HTTP static server for a bundled Remotion directory so Chromium
 * can load ES modules, fonts, and assets cleanly without CORS issues.
 */
async function startBundleStaticServer(bundleDir: string): Promise<{ url: string; close: () => Promise<void> }> {
  const rootAbs = path.resolve(bundleDir);
  const server = http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
      const candidate = path.resolve(rootAbs, rel);
      if (!candidate.startsWith(rootAbs) || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(candidate).toLowerCase();
      res.writeHead(200, {
        "Content-Type": STATIC_MIME[ext] || "application/octet-stream",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      });
      fs.createReadStream(candidate).pipe(res);
    } catch {
      res.writeHead(500);
      res.end("Error");
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}/index.html`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

interface RawDomNodeInfo {
  id: number;
  parentIdx: number;
  tag: string;
  role: string;
  text: string;
  hasDirectText: boolean;
  isCardOrBox: boolean;
  isMedia: boolean;
  isThinBar?: boolean;
  isRotated?: boolean;
  isAbsolute?: boolean;
  isExplicitStamp?: boolean;
  isHeaderSlot?: boolean;
  isCaptionCandidate: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  scrollW: number;
  scrollH: number;
  clientW: number;
  clientH: number;
  clipsX: boolean;
  clipsY: boolean;
  fontSize: number;
  zIndex: number;
  textColor?: string;
  bgColor?: string;
  hasStroke?: boolean;
  imgSrc?: string;
}

interface RawDomFrameSnapshot {
  detectedPreset: string | null;
  nodes: RawDomNodeInfo[];
}

function clampRect(r: CanvasRect, width: number, height: number): CanvasRect {
  const x1 = Math.max(0, Math.min(width, Math.round(r.x)));
  const y1 = Math.max(0, Math.min(height, Math.round(r.y)));
  const x2 = Math.max(x1 + 2, Math.min(width, Math.round(r.x + r.w)));
  const y2 = Math.max(y1 + 2, Math.min(height, Math.round(r.y + r.h)));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function describeNode(n: RawDomNodeInfo): string {
  const clean = (n.text || "").replace(/\s+/g, " ").trim();
  if (clean) {
    const snippet = clean.length > 34 ? `${clean.slice(0, 33)}…` : clean;
    return `"${snippet}"`;
  }
  if (n.isMedia) return `<${n.tag}> visual`;
  if (n.role) return `[${n.role}]`;
  return `<${n.tag}> (${Math.round(n.w)}×${Math.round(n.h)})`;
}

function isAncestor(nodes: RawDomNodeInfo[], maybeAncestorIdx: number, childIdx: number): boolean {
  let cur = nodes[childIdx]?.parentIdx ?? -1;
  let guard = 0;
  while (cur >= 0 && guard < 64) {
    if (cur === maybeAncestorIdx) return true;
    cur = nodes[cur]?.parentIdx ?? -1;
    guard++;
  }
  return false;
}

function analyzeFrameDomGeometry(params: {
  snapshot: RawDomFrameSnapshot;
  width: number;
  height: number;
  frame: number;
  fps: number;
  requestedPreset: SafeZonePreset;
}): FrameLayoutAuditResult {
  const { snapshot, width, height, frame, fps, requestedPreset } = params;
  const timeSec = Number((frame / Math.max(1, fps)).toFixed(2));
  const timecode = formatTimecode(timeSec);

  const detectedPresetRaw =
    requestedPreset !== "auto"
      ? requestedPreset
      : (snapshot.detectedPreset as SafeZonePreset | null) || "auto";
  const { insets, resolvedPreset } = getSafeAreaInsets(width, height, detectedPresetRaw);

  const defects: LayoutDefect[] = [];
  const highlightBoxes: Array<CanvasRect & { severity: "error" | "warning" }> = [];
  const nodes = snapshot.nodes || [];

  const safeLeft = insets.left;
  const safeRight = width - insets.right;
  const safeTop = insets.top;
  const safeBottom = height - insets.bottom;

  const isVertical = height > width;
  const canvasArea = Math.max(1, width * height);

  // Filter to meaningful foreground visual nodes (text leaf/block, cards, images, SVGs)
  const foreground = nodes.filter((n) => {
    const area = n.w * n.h;
    if (area < 160 || n.w < 10 || n.h < 10) return false;
    // Full-canvas wrappers or giant ambient backgrounds are not foreground subjects
    if (!n.hasDirectText && area / canvasArea >= 0.72) return false;
    return n.hasDirectText || n.isCardOrBox || n.isMedia;
  });

  // 1. Canvas Overflow & Text Clipping checks
  const seenOverflowKeys = new Set<string>();
  const seenSafeKeys = new Set<string>();

  for (const n of foreground) {
    const right = n.x + n.w;
    const bottom = n.y + n.h;
    const rect: CanvasRect = { x: n.x, y: n.y, w: n.w, h: n.h };

    // A) Hard canvas boundary bleed (> 10px outside visible frame)
    const bleedLeft = Math.round(-n.x);
    const bleedTop = Math.round(-n.y);
    const bleedRight = Math.round(right - width);
    const bleedBottom = Math.round(bottom - height);
    const maxBleed = Math.max(bleedLeft, bleedTop, bleedRight, bleedBottom);

    // Only flag overflow for text or reasonably sized content blocks (not giant parallax full-bleed photos)
    const isLikelyIntentionalFullBleed = !n.hasDirectText && n.isMedia && (n.w >= width * 0.9 || n.h >= height * 0.9);
    if (maxBleed > 10 && !isLikelyIntentionalFullBleed) {
      const edgeName =
        bleedRight === maxBleed
          ? "derecho"
          : bleedLeft === maxBleed
            ? "izquierdo"
            : bleedBottom === maxBleed
              ? "inferior"
              : "superior";
      const key = `${edgeName}_${Math.round(n.x / 40)}_${Math.round(n.y / 40)}`;
      if (!seenOverflowKeys.has(key)) {
        seenOverflowKeys.add(key);
        const clamped = clampRect(rect, width, height);
        defects.push({
          type: "canvas_overflow",
          severity: "error",
          message: `Desborde fuera del borde ${edgeName} (${maxBleed}px): ${describeNode(n)} se corta en la pantalla.`,
          fixHint: n.hasDirectText
            ? "Usa <FitText maxWidth={...} /> o reduce ligeramente el tamaño/padding para que no se corte en el borde."
            : "Asegura maxWidth: '100%' y boxSizing: 'border-box' o reduce el ancho/scale durante la animación.",
          box: clamped,
        });
        highlightBoxes.push({ ...clamped, severity: "error" });
      }
    }

    // B) Text clipping inside overflow:hidden box
    if (n.hasDirectText && ((n.clipsY && n.scrollH > n.clientH + 8) || (n.clipsX && n.scrollW > n.clientW + 8))) {
      const clipDx = Math.max(0, Math.round(n.scrollW - n.clientW));
      const clipDy = Math.max(0, Math.round(n.scrollH - n.clientH));
      const clamped = clampRect(rect, width, height);
      defects.push({
        type: "text_clipping",
        severity: "error",
        message: `Texto recortado dentro de su contenedor (${clipDy > 0 ? `${clipDy}px vertical` : `${clipDx}px horizontal`}): ${describeNode(n)}.`,
        fixHint: "Usa <FitText maxLines={...} maxHeight={...} /> o amplía la caja / quita altura fija.",
        box: clamped,
      });
      highlightBoxes.push({ ...clamped, severity: "error" });
    }

    // C) Safe-zone violation (for readable text and prominent non-caption foreground cards)
    if (resolvedPreset !== "none" && (n.hasDirectText || (n.isCardOrBox && n.w * n.h < canvasArea * 0.55))) {
      // Captions in bottom caption slot are intentionally below main stage, only check they don't hit extreme bottom (< 70px from edge)
      if (n.isCaptionCandidate) {
        const bottomEdgeGap = Math.round(height - bottom);
        const minCaptionBottomMargin = isVertical ? Math.round(height * 0.085) : 34;
        if (bottomEdgeGap < minCaptionBottomMargin && bottomEdgeGap >= -10) {
          const key = `cap_bot_${Math.round(n.y / 30)}`;
          if (!seenSafeKeys.has(key)) {
            seenSafeKeys.add(key);
            const clamped = clampRect(rect, width, height);
            defects.push({
              type: "safe_zone_violation",
              severity: "warning",
              message: `Subtítulo demasiado pegado al borde inferior (solo ${Math.max(0, bottomEdgeGap)}px de margen): ${describeNode(n)}.`,
              fixHint: `Sube el bloque de subtítulos al menos ${minCaptionBottomMargin - Math.max(0, bottomEdgeGap)}px para que la UI de Reels/TikTok/YouTube no lo tape.`,
              box: clamped,
            });
            highlightBoxes.push({ ...clamped, severity: "warning" });
          }
        }
      } else {
        const invTop = Math.round(safeTop - n.y);
        const invBottom = Math.round(bottom - safeBottom);
        const invLeft = Math.round(safeLeft - n.x);
        const invRight = Math.round(right - safeRight);
        const maxInv = Math.max(invTop, invBottom, invLeft, invRight);

        // Allow 18px soft tolerance before warning; in vertical Reels (>26px on text/cards) or >42px on landscape text is an error
        if (maxInv > 18 && maxBleed <= 10) {
          const zoneName =
            invBottom === maxInv
              ? "inferior (zona subtítulos/UI)"
              : invTop === maxInv
                ? "superior (UI plataforma)"
                : invRight === maxInv
                  ? "derecha (barra de botones/margen)"
                  : "izquierda (margen lateral)";
          const key = `sz_${zoneName}_${Math.round(n.y / 50)}`;
          if (!seenSafeKeys.has(key)) {
            seenSafeKeys.add(key);
            const severity: "error" | "warning" =
              (isVertical && maxInv > 26 && (n.hasDirectText || n.isCardOrBox)) ||
              (n.hasDirectText && maxInv > 42)
                ? "error"
                : "warning";
            const clamped = clampRect(rect, width, height);
            defects.push({
              type: "safe_zone_violation",
              severity,
              message: `Invasión de Safe Zone ${zoneName} por ${maxInv}px: ${describeNode(n)}.`,
              fixHint: `Desplaza ${maxInv + 10}px hacia adentro desde el borde ${zoneName} (o envuelve en <SafeCanvas preset="reels_tiktok" justify="center" align="center">).`,
              box: clamped,
            });
            highlightBoxes.push({ ...clamped, severity });
          }
        }
      }
    }

    // D) Cramped horizontal edge (< 24px from canvas side on readable text)
    if (n.hasDirectText && width >= 900 && maxBleed <= 10) {
      const leftGap = Math.round(n.x);
      const rightGap = Math.round(width - right);
      if ((leftGap >= 0 && leftGap < 24) || (rightGap >= 0 && rightGap < 24)) {
        const clamped = clampRect(rect, width, height);
        defects.push({
          type: "cramped_edge",
          severity: "warning",
          message: `Texto casi tocando el borde lateral (${Math.min(leftGap, rightGap)}px): ${describeNode(n)}.`,
          fixHint: "Añade respiración lateral (mínimo ~56–72px en 1080p) para un encuadre editorial limpio.",
          box: clamped,
        });
        highlightBoxes.push({ ...clamped, severity: "warning" });
      }
    }
  }

  // 2. Real Pairwise Collision / Overlap Detection between independent foreground blocks
  // Candidate pool: direct text nodes + distinct cards/media (capped to keep O(N^2) tiny and fast)
  const collisionNodes = foreground
    .filter((n) => n.hasDirectText || (n.isCardOrBox && n.w * n.h < canvasArea * 0.48) || (n.isMedia && n.w * n.h < canvasArea * 0.45))
    .slice(0, 48);

  const reportedOverlapPairs = new Set<string>();
  for (let i = 0; i < collisionNodes.length; i++) {
    const a = collisionNodes[i];
    for (let j = i + 1; j < collisionNodes.length; j++) {
      const b = collisionNodes[j];

      // Skip parent-child / ancestor-descendant containment!
      if (isAncestor(nodes, a.id, b.id) || isAncestor(nodes, b.id, a.id)) continue;

      const ox1 = Math.max(a.x, b.x);
      const oy1 = Math.max(a.y, b.y);
      const ox2 = Math.min(a.x + a.w, b.x + b.w);
      const oy2 = Math.min(a.y + a.h, b.y + b.h);
      const ow = ox2 - ox1;
      const oh = oy2 - oy1;
      const involvesFlowRotationEarly = (a.isRotated && !a.isAbsolute) || (b.isRotated && !b.isAbsolute);
      const minOh = involvesFlowRotationEarly && ow >= 36 ? 6 : 14;
      if (ow < 18 || oh < minOh) continue;

      const overlapArea = ow * oh;
      const areaA = Math.max(1, a.w * a.h);
      const areaB = Math.max(1, b.w * b.h);
      const minArea = Math.min(areaA, areaB);
      const overlapRatio = overlapArea / minArea;

      // Require meaningful visual collision (>= 14% normally, or >= 5% when a rotated block in normal Flexbox flow
      // stabs its corner across a wide sibling card/headline!)
      const minOverlapRatio = involvesFlowRotationEarly && ow >= 36 && oh >= 6 ? 0.05 : 0.14;
      if (overlapRatio < minOverlapRatio) continue;

      // Avoid flagging subtle intentional badge or decorative tape/accent pinned on corner of a photo/card
      const oneIsPureMedia = (a.isMedia && !a.hasDirectText) || (b.isMedia && !b.hasDirectText);
      const neitherHasText = !a.hasDirectText && !b.hasDirectText;
      const smallerIsTinyOverlay = minArea < Math.max(areaA, areaB) * 0.16;
      if ((oneIsPureMedia || neitherHasText) && smallerIsTinyOverlay && !(a.hasDirectText && b.hasDirectText)) {
        continue;
      }

      // Allow intentional rotated editorial stamps / badges ONLY when explicitly overlaid with `position: absolute`
      // over a larger card/document (e.g. a stamp placed across the corner of a bill).
      // NEVER forgive a rotated block in normal Flexbox flow (`!isAbsolute`) stabbing into its sibling card above/below!
      const oneIsRotatedStamp = Boolean(a.isRotated || b.isRotated);
      const otherEl = a.isRotated ? b : a;
      const rotEl = a.isRotated ? a : b;
      const rotArea = Math.max(1, rotEl.w * rotEl.h);
      const otherArea = Math.max(1, otherEl.w * otherEl.h);
      if (
        oneIsRotatedStamp &&
        !(a.isRotated && b.isRotated) &&
        rotEl.isAbsolute &&
        rotArea <= otherArea * 0.48 &&
        (!otherEl.hasDirectText || otherEl.fontSize <= 26)
      ) {
        continue;
      }

      // Avoid duplicate reports in the exact same screen region
      const regionKey = `${Math.round(ox1 / 50)}_${Math.round(oy1 / 50)}`;
      if (reportedOverlapPairs.has(regionKey)) continue;
      reportedOverlapPairs.add(regionKey);

      const severity: "error" | "warning" =
        a.hasDirectText && b.hasDirectText
          ? "error"
          : a.isCaptionCandidate || b.isCaptionCandidate
            ? "error"
            : involvesFlowRotationEarly
              ? "error"
              : overlapRatio >= 0.28
                ? "error"
                : "warning";

      const interRect = clampRect({ x: ox1, y: oy1, w: ow, h: oh }, width, height);
      const boxA = clampRect({ x: a.x, y: a.y, w: a.w, h: a.h }, width, height);
      const boxB = clampRect({ x: b.x, y: b.y, w: b.w, h: b.h }, width, height);

      const pushPx = Math.round(oh + 24);
      const involvesFlowRotation = (a.isRotated && !a.isAbsolute) || (b.isRotated && !b.isAbsolute);
      defects.push({
        type: "element_overlap",
        severity,
        message: `Colisión real (${Math.round(ow)}×${Math.round(oh)}px, ${Math.round(overlapRatio * 100)}%): ${describeNode(a)} [y=${Math.round(a.y)}..${Math.round(a.y + a.h)}] se solapa con ${describeNode(b)} [y=${Math.round(b.y)}..${Math.round(b.y + b.h)}].`,
        fixHint:
          a.isCaptionCandidate || b.isCaptionCandidate
            ? `Sube el bloque superior al menos ${pushPx}px o coloca el subtítulo en <SafeCanvas caption={...} reserveCaptionHeight={210}>.`
            : involvesFlowRotation
              ? `Un bloque rotado en Flexbox no expande su caja CSS y sus esquinas pisan al vecino (${Math.round(oh)}px). Añade marginBlock: ${Math.max(28, pushPx)} al bloque rotado (o envuélvelo en <MotionItem rotateDeg={...}>) y sube el gap.`
              : `Separa ambos bloques al menos +${pushPx}px en Y (o reduce la altura del bloque superior en ${pushPx}px) usando <SafeStack gap={24}>.`,
        box: interRect,
        secondBox: boxB,
      });
      highlightBoxes.push({ ...boxA, severity });
      highlightBoxes.push({ ...boxB, severity });
    }
  }

  // 3. Visual Balance & Dead-Space Envelope Check (strictly for central stage elements: EXCLUDES header-slot & captions!)
  const headerTopLimitY = safeTop + (isVertical ? 175 : 120);
  const headerNodes = foreground.filter(
    (n) =>
      n.isHeaderSlot ||
      (!n.isCaptionCandidate && n.y + n.h <= headerTopLimitY && n.h <= 145 && n.w <= width * 0.72),
  );
  const captionNodes = foreground.filter((n) => n.isCaptionCandidate);
  const stageNodes = foreground.filter(
    (n) =>
      !n.isCaptionCandidate &&
      !n.isHeaderSlot &&
      !headerNodes.includes(n) &&
      n.w * n.h < canvasArea * 0.65,
  );
  let contentBounds: FrameLayoutAuditResult["contentBounds"];
  if (stageNodes.length > 0) {
    const minX = Math.max(0, Math.min(...stageNodes.map((n) => n.x)));
    const minY = Math.max(0, Math.min(...stageNodes.map((n) => n.y)));
    const maxX = Math.min(width, Math.max(...stageNodes.map((n) => n.x + n.w)));
    const maxY = Math.min(height, Math.max(...stageNodes.map((n) => n.y + n.h)));
    const envW = Math.max(0, maxX - minX);
    const envH = Math.max(0, maxY - minY);
    const safeW = Math.max(120, safeRight - safeLeft);

    // Measure balance inside the REAL available band between header bottom and caption top!
    const stageCeilingY =
      headerNodes.length > 0
        ? Math.min(safeTop + 260, Math.max(safeTop, Math.max(...headerNodes.map((h) => h.y + h.h)) + 16))
        : safeTop;
    const stageFloorY =
      captionNodes.length > 0
        ? Math.max(stageCeilingY + 260, Math.min(safeBottom, Math.min(...captionNodes.map((c) => c.y)) - 20))
        : safeBottom;
    const stageAvailH = Math.max(200, stageFloorY - stageCeilingY);

    const topGapPct = Number((Math.max(0, minY - stageCeilingY) / stageAvailH * 100).toFixed(1));
    const bottomGapPct = Number((Math.max(0, stageFloorY - maxY) / stageAvailH * 100).toFixed(1));
    const fillHeightPct = Number((Math.min(stageAvailH, envH) / stageAvailH * 100).toFixed(1));
    const fillWidthPct = Number((Math.min(safeW, envW) / safeW * 100).toFixed(1));

    contentBounds = {
      x: Math.round(minX),
      y: Math.round(minY),
      w: Math.round(envW),
      h: Math.round(envH),
      fillHeightPct,
      topGapPct,
      bottomGapPct,
    };

    // Flag severe vertical imbalance when central stage is pushed off-center between header & captions
    // (centered minimalist scenes where |topGapPct - bottomGapPct| <= 16 are clean design, NOT imbalance!)
    const asymmetryPct = Math.abs(topGapPct - bottomGapPct);
    const isTopCrammed = stageNodes.length >= 2 && asymmetryPct > (isVertical ? 22 : 28) && bottomGapPct > (isVertical ? 34 : 42) && topGapPct < 14;
    const isBottomCrammed = stageNodes.length >= 2 && asymmetryPct > (isVertical ? 22 : 28) && topGapPct > (isVertical ? 34 : 42) && bottomGapPct < 14;
    const isGeneralCornerCram = stageNodes.length >= 2 && asymmetryPct > 30 && fillHeightPct < 36 && (topGapPct > 48 || bottomGapPct > 48);
    if (isTopCrammed || isBottomCrammed || isGeneralCornerCram) {
      const pushedWhere = topGapPct > bottomGapPct ? "abajo" : "arriba";
      const emptyPct = Math.round(Math.max(topGapPct, bottomGapPct));
      const shiftPx = Math.round(((Math.abs(topGapPct - bottomGapPct) / 2) / 100) * stageAvailH);
      const severity: "error" | "warning" = emptyPct >= 36 ? "error" : "warning";
      const box = clampRect({ x: minX, y: minY, w: envW, h: envH }, width, height);
      defects.push({
        type: "vertical_imbalance",
        severity,
        message: `Desbalance vertical entre header y subtítulos: el bloque central queda caído hacia ${pushedWhere} (topGap=${topGapPct}%, bottomGap=${bottomGapPct}%) dejando ~${emptyPct}% de vacío en el lado opuesto.`,
        fixHint: `Desplaza el bloque ~${shiftPx}px hacia el centro óptico entre el header y los subtítulos (usa <SafeCanvas preset="reels_tiktok" justify="center" align="center"> sin alturas fijas desbordadas y deja que reserve automáticamente la zona de subtítulos).`,
        box,
      });
      highlightBoxes.push({ ...box, severity });
    } else if (isVertical && stageNodes.length >= 2 && fillHeightPct < 42 && fillWidthPct < 66) {
      const maxStageFont = Math.max(0, ...stageNodes.map((n) => n.fontSize || 0));
      if (maxStageFont < 155) {
        const severity: "error" | "warning" = fillHeightPct < 32 && fillWidthPct < 58 ? "error" : "warning";
        const box = clampRect({ x: minX, y: minY, w: envW, h: envH }, width, height);
        defects.push({
          type: "vertical_imbalance",
          severity,
          message: `Bloque central demasiado pequeño para el lienzo (ocupa solo ${fillWidthPct}% de ancho × ${fillHeightPct}% del alto entre header y subtítulos).`,
          fixHint: "Aprovecha el espacio disponible: escala tus gráficos/tarjetas al 70%–92% del ancho útil (650–860 px), sube titulares condensados (Bebas Neue) a 110–170 px (o usa <FitText>) y sube subtítulos/etiquetas a 26–32 px.",
          box,
        });
        if (severity === "error") highlightBoxes.push({ ...box, severity });
      }
    }

    // Horizontal alignment drift & per-row centering check (Reels 9:16, Square 1:1 & centered Motion Graphics 16:9)
    if (stageNodes.length >= 2) {
      const safeW = Math.max(120, safeRight - safeLeft);
      const safeCenterX = safeLeft + safeW / 2;
      const stageCenterX = (minX + maxX) / 2;
      const horizDriftPx = Math.round(stageCenterX - safeCenterX);
      const isPortraitOrSquare = isVertical || Math.abs(width - height) <= 120;
      if (isPortraitOrSquare && Math.abs(horizDriftPx) > Math.round(width * 0.11) && envW < safeW * 0.85) {
        const dir = horizDriftPx > 0 ? "la derecha" : "la izquierda";
        defects.push({
          type: "cramped_edge",
          severity: "warning",
          message: `Desalineación horizontal: el bloque principal está corrido ${Math.abs(horizDriftPx)}px hacia ${dir} respecto al eje seguro.`,
          fixHint: "Usa <SafeCanvas preset=\"auto\" align=\"center\"> con <SafeStack>/<SafeRow> para alinear al centro óptico de la Safe Zone.",
          box: clampRect({ x: minX, y: minY, w: envW, h: envH }, width, height),
        });
      }

      // Per-row horizontal centering check inside centered scenes (9:16, 1:1 & 16:9):
      // Catches a row of pills/cards left-aligned inside a 100%-wide flex row while the rest of the scene is centered.
      if (Math.abs(horizDriftPx) <= Math.round(width * 0.08)) {
        const cardsByParent = new Map<number, RawDomNodeInfo[]>();
        for (const n of stageNodes) {
          if (n.parentIdx < 0 || n.isCaptionCandidate) continue;
          if (!(n.isCardOrBox || (n.isMedia && n.w < safeW * 0.55))) continue;
          if (n.w < 55 || n.h < 28 || n.w > safeW * 0.52) continue;
          const arr = cardsByParent.get(n.parentIdx) || [];
          arr.push(n);
          cardsByParent.set(n.parentIdx, arr);
        }
        for (const [, rowItems] of cardsByParent) {
          if (rowItems.length < 2) continue;
          const rowMinY = Math.min(...rowItems.map((r) => r.y));
          const rowMaxY = Math.max(...rowItems.map((r) => r.y));
          if (rowMaxY - rowMinY > 42) continue; // not a single horizontal row
          const rowMinX = Math.min(...rowItems.map((r) => r.x));
          const rowMaxX = Math.max(...rowItems.map((r) => r.x + r.w));
          const rowW = rowMaxX - rowMinX;
          if (rowW >= safeW * 0.90) continue; // already fills the row evenly
          const rowCenterX = (rowMinX + rowMaxX) / 2;
          const rowDriftPx = Math.round(rowCenterX - safeCenterX);
          if (Math.abs(rowDriftPx) > (isVertical ? 55 : 75)) {
            const rowDir = rowDriftPx < 0 ? "la izquierda" : "la derecha";
            const rowMaxBottom = Math.max(...rowItems.map((r) => r.y + r.h));
            const box = clampRect({ x: rowMinX, y: rowMinY, w: rowW, h: rowMaxBottom - rowMinY }, width, height);
            defects.push({
              type: "row_misalignment",
              severity: "error",
              message: `Fila de ${rowItems.length} tarjetas/píldoras descentrada ${Math.abs(rowDriftPx)}px hacia ${rowDir} respecto al eje seguro (x=${Math.round(rowMinX)}..${Math.round(rowMaxX)}).`,
              fixHint: "Usa <SafeRow justify=\"center\"> (o justifyContent: 'center' en el contenedor flex) para centrar la fila sobre el eje óptico.",
              box,
            });
            highlightBoxes.push({ ...box, severity: "error" });
            break;
          }
        }
      }
    }
  }

  // 4. Floating Human Bust / Cutout Gap Detector (horizontal thumbnails 16:9):
  // If a human portrait cutout (/media/cutouts/, non-logo) ends >96px above the canvas bottom (floating in mid-air
  // instead of grounded to the bottom edge or a bottom ribbon bar at height - 82px), flag FLOATING_SUBJECT_GAP!
  if (!isVertical && width >= 1000 && height >= 560) {
    const nonPersonImgRe = /(logo|brand|icon|badge|product|prop|building|car|phone|arrow|stamp|sticker|vector|coin|chart)/i;
    for (const n of foreground) {
      if (n.tag !== "img" || !n.imgSrc) continue;
      if (!/\/media\/cutouts\//i.test(n.imgSrc)) continue;
      if (nonPersonImgRe.test(n.imgSrc)) continue;
      if (n.h < height * 0.34) continue; // ignore small thumbnails/badges
      const bottomY = n.y + n.h;
      const gapToFloor = height - bottomY;
      // Grounded cleanly if touching bottom (<= 16px) OR resting on a bottom hook bar (~74-96px from bottom)
      if (gapToFloor > 106 && bottomY > height * 0.45) {
        const box = clampRect({ x: n.x, y: n.y, w: n.w, h: n.h }, width, height);
        defects.push({
          type: "floating_subject",
          severity: "error",
          message: `Busto de persona flotando en el aire (${Math.round(gapToFloor)}px por encima del borde inferior): el corte del torso queda suspendido sin apoyarse en el piso ni en la barra inferior.`,
          fixHint: "Ancla el contenedor del retrato al borde inferior ('bottom: 0' o sobre el zócalo con 'alignItems: flex-end') o usa 'framing: \"bust\"' y una escala mayor para apoyar los hombros en la base.",
          box,
        });
        highlightBoxes.push({ ...box, severity: "error" });
      }
    }
  }

  // 5. Strike-through / Underline Overshoot Detector (`strike_overshoot`):
  // Catches thin horizontal bars (2-14px tall) placed over/under text inside a flex:1 wrapper
  // where width:'100%' stretches far past the actual text width into empty space.
  const seenStrikeParents = new Set<number>();
  for (const bar of nodes) {
    if (!bar.isThinBar || bar.parentIdx < 0 || seenStrikeParents.has(bar.parentIdx)) continue;
    const barCenterY = bar.y + bar.h / 2;
    const siblingTexts = nodes.filter(
      (t) =>
        t.hasDirectText &&
        t.parentIdx === bar.parentIdx &&
        t.text.trim().length >= 2 &&
        barCenterY >= t.y - 4 &&
        barCenterY <= t.y + t.h + 18,
    );
    if (siblingTexts.length === 0) continue;
    const minTextX = Math.min(...siblingTexts.map((t) => t.x));
    const maxTextRight = Math.max(...siblingTexts.map((t) => t.x + t.w));
    const textSpanW = Math.max(1, maxTextRight - minTextX);
    const overshootPx = Math.round(bar.w - textSpanW);
    if (overshootPx > 32 && bar.w > textSpanW * 1.25) {
      seenStrikeParents.add(bar.parentIdx);
      const box = clampRect({ x: bar.x, y: Math.min(bar.y, siblingTexts[0].y), w: bar.w, h: Math.max(bar.h + 12, siblingTexts[0].h) }, width, height);
      defects.push({
        type: "strike_overshoot",
        severity: "error",
        message: `Línea de tachado/subrayado (${Math.round(bar.w)}px) sobrepasa el texto ${describeNode(siblingTexts[0])} (${Math.round(textSpanW)}px) por ${overshootPx}px.`,
        fixHint: "Envuelve el <span> del texto en un contenedor con display: 'inline-block' y position: 'relative' (NO flex: 1) para que width: '100%' de la línea mida exactamente el texto.",
        box,
      });
      highlightBoxes.push({ ...box, severity: "error" });
    }
  }

  // 6. Cramped Word-Gap Detector (`cramped_word_gap`):
  // Catches flex-row word-by-word typography where `columnGap: '0.26em'` was placed on a flex <div>
  // WITHOUT fontSize (making 0.26em = 0.26 * 16px = 4px so words visually glue together like "LOFUNARON").
  const wordsByParent = new Map<number, RawDomNodeInfo[]>();
  for (const n of foreground) {
    if (!n.hasDirectText || n.parentIdx < 0 || n.fontSize < 24) continue;
    const trimmed = n.text.trim();
    if (!trimmed || trimmed.length > 28 || /\s/.test(trimmed)) continue;
    const arr = wordsByParent.get(n.parentIdx) || [];
    arr.push(n);
    wordsByParent.set(n.parentIdx, arr);
  }
  for (const [, wordNodes] of wordsByParent) {
    if (wordNodes.length < 2) continue;
    const sorted = [...wordNodes].sort((a, b) => a.y - b.y || a.x - b.x);
    let reportedParent = false;
    for (let i = 0; i < sorted.length - 1 && !reportedParent; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      const maxFs = Math.max(a.fontSize, b.fontSize);
      const minFs = Math.min(a.fontSize, b.fontSize);
      if (Math.abs(a.y - b.y) > maxFs * 0.45) continue;
      const gap = b.x - (a.x + a.w);
      const minExpectedGap = Math.max(6, Math.round(minFs * 0.14));
      if (gap >= -2 && gap < minExpectedGap) {
        reportedParent = true;
        const box = clampRect(
          {
            x: a.x,
            y: Math.min(a.y, b.y),
            w: Math.max(a.x + a.w, b.x + b.w) - a.x,
            h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y),
          },
          width,
          height,
        );
        const recGapPx = Math.max(12, Math.round(minFs * 0.28));
        defects.push({
          type: "cramped_word_gap",
          severity: "error",
          message: `Palabras pegadas sin espacio visible (${Math.round(gap)}px entre "${a.text.trim()}" y "${b.text.trim()}" a fontSize=${Math.round(minFs)}px).`,
          fixHint: `Usaste columnGap en 'em' sobre un <div> flex sin fontSize (donde 1em = 16px, dejando ~4px). Cambia a columnGap: ${recGapPx} (en píxeles) o declara fontSize: ${Math.round(minFs)} en el <div> flex padre.`,
          box,
        });
        highlightBoxes.push({ ...box, severity: "error" });
      }
    }
  }

  // 7. Empty Center Stage Detector (`empty_stage`) — works on Reels 9:16, Square 1:1 & Motion Graphics 16:9:
  // Catches scenes that render ONLY background + tiny header logo + bottom caption with ZERO central content
  // (e.g. an unhandled `beat.kind === "solid"` or stuck opacity: 0), leaving the main screen dark/empty.
  if (frame >= 15) {
    const topHeaderLimitY = safeTop + (isVertical ? 165 : 120);
    const centerStageNodes = foreground.filter((n) => {
      if (n.isCaptionCandidate || n.isHeaderSlot) return false;
      if (n.h <= 14) return false; // ignore progress bars / thin rules
      // Ignore small top header logo/badge pinned near safeTop
      const isSmallTopHeader = n.y + n.h <= topHeaderLimitY && n.h <= 140 && n.w <= 360;
      if (isSmallTopHeader) return false;
      // Ignore full-bleed background media
      if (!n.hasDirectText && n.isMedia && (n.w >= width * 0.85 || n.h >= height * 0.85)) return false;
      return n.w >= 36 && n.h >= 18;
    });
    if (centerStageNodes.length === 0) {
      const box = clampRect(
        {
          x: safeLeft + 40,
          y: safeTop + (isVertical ? 220 : 120),
          w: Math.max(200, safeRight - safeLeft - 80),
          h: Math.max(220, safeBottom - safeTop - (isVertical ? 480 : 240)),
        },
        width,
        height,
      );
      defects.push({
        type: "empty_stage",
        severity: "error",
        message: `Escenario central VACÍO en ${timecode}: no hay ningún titular, tarjeta ni gráfico visible en la zona central (solo fondo/logo/subtítulo).`,
        fixHint: "Verifica que el 'kind' o condición de esta escena esté renderizado en tu componente (ej. faltó 'beat.kind === \"solid\"') y que su opacidad/animación sea visible en este frame.",
        box,
      });
      highlightBoxes.push({ ...box, severity: "error" });
    }
  }

  // Cap defects per frame so output stays razor-focused and readable for the agent
  const sortedDefects = [
    ...defects.filter((d) => d.severity === "error"),
    ...defects.filter((d) => d.severity === "warning"),
  ].slice(0, 8);

  const errorCount = sortedDefects.filter((d) => d.severity === "error").length;
  const warningCount = sortedDefects.filter((d) => d.severity === "warning").length;

  const textBoxes: TextBoxSnapshot[] = foreground
    .filter((n) => n.hasDirectText && n.text.length >= 2 && n.w >= 20 && n.h >= 12)
    .slice(0, 24)
    .map((n) => ({
      ...clampRect({ x: n.x, y: n.y, w: n.w, h: n.h }, width, height),
      text: n.text,
      fontSize: Math.round(n.fontSize || 0),
      textColor: n.textColor,
      bgColor: n.bgColor,
      hasStroke: n.hasStroke,
    }));

  // Compact coordinate map for frames with defects so the agent fixes exact pixels in 1 round
  let spatialSummary: string | undefined;
  if (errorCount > 0 || warningCount > 0) {
    const ordered = [...foreground]
      .filter((n) => n.hasDirectText || n.isMedia || (n.isCardOrBox && n.w * n.h < canvasArea * 0.55))
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .slice(0, 10);
    const lines = ordered.map(
      (n) =>
        `[y=${Math.round(n.y)}..${Math.round(n.y + n.h)}, x=${Math.round(n.x)}..${Math.round(n.x + n.w)}, ${Math.round(n.w)}×${Math.round(n.h)}${n.fontSize ? `, fs=${Math.round(n.fontSize)}` : ""}${n.isCaptionCandidate ? ", CAPTION" : ""}] ${describeNode(n)}`,
    );
    spatialSummary = `SafeZone(${resolvedPreset}): x=${safeLeft}..${safeRight} (w=${safeRight - safeLeft}), y=${safeTop}..${safeBottom} (h=${safeBottom - safeTop}) | ${lines.join(" ; ")}`;
  }

  return {
    frame,
    timeSec,
    timecode,
    passed: errorCount === 0,
    errorCount,
    warningCount,
    foregroundCount: foreground.length,
    detectedPreset: resolvedPreset,
    safeInsets: insets,
    contentBounds,
    defects: sortedDefects,
    highlightBoxes: highlightBoxes.slice(0, 12),
    textBoxes,
    ...(spatialSummary ? { spatialSummary } : {}),
  };
}

async function cdpEvalExpr<T = any>(page: any, expression: string): Promise<T> {
  const client = typeof page._client === "function" ? page._client() : page.client;
  const ctxId = (await page.mainFrame().executionContext())?._contextId;
  const raw = await client.send("Runtime.evaluate", {
    expression,
    ...(ctxId !== undefined ? { contextId: ctxId } : {}),
    awaitPromise: true,
    returnByValue: true,
  });
  const resp = raw?.value ?? raw;
  if (resp?.exceptionDetails) {
    const desc =
      resp.exceptionDetails.exception?.description ||
      resp.exceptionDetails.text ||
      "CDP Runtime.evaluate exception";
    throw new Error(desc);
  }
  return resp?.result?.value as T;
}

const DOM_SNAPSHOT_IIFE = `(function(canvasW, canvasH) {
  var root = document.getElementById("root") || document.body;
  var presetEl = root.querySelector("[data-layout-preset]");
  var detectedPreset = presetEl ? presetEl.getAttribute("data-layout-preset") : null;
  var allEls = Array.from(root.querySelectorAll("*"));
  var keptEls = [];
  var elToIdx = new Map();
  var nodes = [];
  var skipTags = {
    script:1, style:1, link:1, meta:1, defs:1, path:1, circle:1, rect:1,
    line:1, polygon:1, polyline:1, g:1, lineargradient:1, radialgradient:1,
    stop:1, clippath:1, mask:1, filter:1, audio:1, source:1
  };
  function isIgnoredByAttr(el) {
    var cur = el;
    while (cur && cur !== root) {
      var role = cur.getAttribute("data-layout-role");
      if (
        cur.getAttribute("data-layout-ignore") === "true" ||
        cur.getAttribute("data-layout-overlay") === "true" ||
        cur.getAttribute("data-decorative") === "true" ||
        cur.getAttribute("aria-hidden") === "true" ||
        role === "background" ||
        role === "overlay" ||
        role === "decorative"
      ) return true;
      cur = cur.parentElement;
    }
    return false;
  }
  function isInsideCaptionSlot(el) {
    var cur = el;
    while (cur && cur !== root) {
      if (cur.getAttribute("data-layout-role") === "caption-slot") return true;
      cur = cur.parentElement;
    }
    return false;
  }
  function isInsideHeaderSlot(el) {
    var cur = el;
    while (cur && cur !== root) {
      if (cur.getAttribute("data-layout-role") === "header-slot") return true;
      cur = cur.parentElement;
    }
    return false;
  }
  function getEffectiveOpacity(el) {
    var cur = el;
    var acc = 1;
    while (cur && cur !== root) {
      var st = window.getComputedStyle(cur);
      if (st.display === "none" || st.visibility === "hidden") return 0;
      var op = parseFloat(st.opacity || "1");
      if (isFinite(op)) acc *= op;
      if (acc < 0.12) return 0;
      cur = cur.parentElement;
    }
    return acc;
  }
  for (var k = 0; k < allEls.length; k++) {
    if (nodes.length >= 160) break;
    var el = allEls[k];
    var tag = el.tagName.toLowerCase();
    if (skipTags[tag]) continue;
    if (isIgnoredByAttr(el)) continue;
    var effOp = getEffectiveOpacity(el);
    if (effOp < 0.12) continue;
    var style = window.getComputedStyle(el);
    var parsedFontSize = parseFloat(style.fontSize || "0") || 0;
    // Ignore faint decorative giant background watermarks (e.g. huge ghost words behind foreground cards)
    var colorAlpha = 1;
    var rgbaMatch = (style.color || "").match(/rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)/i);
    if (rgbaMatch) {
      var ca = parseFloat(rgbaMatch[1]);
      if (isFinite(ca)) colorAlpha = ca;
    }
    if (parsedFontSize >= 120 && effOp * colorAlpha <= 0.28) continue;
    var rect = el.getBoundingClientRect();
    var isThinBar =
      rect.width >= 36 &&
      rect.height >= 2 &&
      rect.height <= 14 &&
      rect.width / Math.max(1, rect.height) >= 5;
    if (!isThinBar && (rect.width < 10 || rect.height < 10)) continue;
    var directText = "";
    var children = el.childNodes;
    for (var c = 0; c < children.length; c++) {
      if (children[c].nodeType === 3) {
        var t = (children[c].textContent || "").trim();
        if (t) directText += (directText ? " " : "") + t;
      }
    }
    var hasDirectText = directText.length > 0;
    var isMedia = tag === "img" || tag === "video" || tag === "canvas" || tag === "svg";
    // Ignore purely decorative empty pointer-events:none absolute layers (textures, light sweeps, hairline side rules, glow backdrops)
    var isEmptyPointerNoneOverlay =
      !hasDirectText &&
      !isMedia &&
      (el.innerText || "").trim().length === 0 &&
      style.pointerEvents === "none" &&
      (style.position === "absolute" || style.position === "fixed");
    if (isEmptyPointerNoneOverlay) continue;
    // Ignore thin decorative vertical hairlines / side framing rules (width <= 6px, no text/media)
    if (!hasDirectText && !isMedia && rect.width <= 6 && rect.height >= 80) continue;
    // Detect intentional rotation (>= ~2.3 deg) for editorial stamps & stickers
    var isRotated = false;
    var tr = style.transform || "";
    if (tr && tr !== "none") {
      var m2d = tr.match(/matrix\(([^)]+)\)/);
      if (m2d) {
        var parts = m2d[1].split(",").map(function(v) { return parseFloat(v.trim()); });
        if (parts.length >= 4 && (Math.abs(parts[1]) > 0.04 || Math.abs(parts[2]) > 0.04)) {
          isRotated = true;
        }
      }
    }
    var bg = style.backgroundColor || "";
    var hasVisibleBg =
      (bg !== "" && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") ||
      (style.backgroundImage && style.backgroundImage !== "none");
    var hasVisibleBorder =
      parseFloat(style.borderTopWidth || "0") > 0 ||
      parseFloat(style.borderLeftWidth || "0") > 0;
    var isThinStrikeOrRule = isThinBar && !hasDirectText && !isMedia && (hasVisibleBg || hasVisibleBorder);
    var isCardOrBox =
      !isThinStrikeOrRule &&
      !hasDirectText &&
      !isMedia &&
      (hasVisibleBg || hasVisibleBorder) &&
      rect.width < canvasW * 0.94 &&
      rect.height < canvasH * 0.86;
    if (!hasDirectText && !isMedia && !isCardOrBox && !isThinStrikeOrRule) continue;
    var innerTxt = (el.innerText || "").trim();
    var centerX = rect.left + rect.width / 2;
    var centeredHoriz = Math.abs(centerX - canvasW / 2) < canvasW * 0.18;
    var inCaptionBand =
      canvasH > canvasW
        ? rect.top >= canvasH * 0.68 && rect.bottom <= canvasH * 0.96 && rect.height <= canvasH * 0.20
        : rect.top >= canvasH * 0.76 && rect.bottom <= canvasH * 0.97 && rect.height <= canvasH * 0.16;
    var isCaptionCandidate =
      isInsideCaptionSlot(el) ||
      ((hasDirectText || (isCardOrBox && innerTxt.length > 0 && innerTxt.length <= 90)) && centeredHoriz && inCaptionBand);
    var textPreview = (hasDirectText ? directText : innerTxt).slice(0, 60);
    var overflowX = style.overflowX || style.overflow || "";
    var overflowY = style.overflowY || style.overflow || "";
    var idx = nodes.length;
    elToIdx.set(el, idx);
    keptEls.push(el);
    nodes.push({
      id: idx,
      parentIdx: -1,
      tag: tag,
      role: el.getAttribute("data-layout-role") || "",
      text: textPreview,
      hasDirectText: hasDirectText,
      isCardOrBox: isCardOrBox,
      isMedia: isMedia,
      isThinBar: isThinStrikeOrRule,
      isRotated: isRotated,
      isAbsolute: style.position === "absolute" || style.position === "fixed",
      isExplicitStamp: el.getAttribute("data-stamp") === "true",
      isHeaderSlot: isInsideHeaderSlot(el),
      isCaptionCandidate: isCaptionCandidate,
      x: rect.left,
      y: rect.top,
      w: rect.width,
      h: rect.height,
      scrollW: el.scrollWidth,
      scrollH: el.scrollHeight,
      clientW: el.clientWidth,
      clientH: el.clientHeight,
      clipsX: overflowX === "hidden" || overflowX === "clip",
      clipsY: overflowY === "hidden" || overflowY === "clip",
      fontSize: parseFloat(style.fontSize || "0") || 0,
      zIndex: parseInt(style.zIndex || "0", 10) || 0,
      textColor: style.color || "",
      bgColor: (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") ? bg : "",
      hasStroke: parseFloat(style.webkitTextStrokeWidth || "0") >= 2 || (style.textShadow && style.textShadow !== "none" && style.textShadow.length > 25),
      imgSrc: tag === "img" ? String(el.getAttribute("src") || el.currentSrc || "").slice(0, 260) : ""
    });
  }
  for (var i = 0; i < keptEls.length; i++) {
    var p = keptEls[i].parentElement;
    while (p && p !== root) {
      var pIdx = elToIdx.get(p);
      if (pIdx !== undefined) {
        nodes[i].parentIdx = pIdx;
        break;
      }
      p = p.parentElement;
    }
  }
  return { detectedPreset: detectedPreset, nodes: nodes };
})`;

async function cdpEval<T = any>(page: any, fn: (...a: any[]) => T | Promise<T>, ...args: any[]): Promise<T> {
  const serializedArgs = args.map((a) => JSON.stringify(a)).join(", ");
  return cdpEvalExpr<T>(page, `(${fn.toString()})(${serializedArgs})`);
}

async function waitForExpr(page: any, jsExpr: string, timeoutMs = 15_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const client = typeof page._client === "function" ? page._client() : page.client;
      const ctxId = (await page.mainFrame().executionContext())?._contextId;
      const raw = await client.send("Runtime.evaluate", {
        expression: `Boolean(${jsExpr})`,
        ...(ctxId !== undefined ? { contextId: ctxId } : {}),
        returnByValue: true,
      });
      const resp = raw?.value ?? raw;
      if (resp?.result?.value === true) return true;
    } catch {
      // page navigating / initializing
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  return false;
}

/**
 * Inspects real live DOM geometry inside Remotion's Chromium across the requested frames
 * using a SINGLE tab (fast: ~80-150ms/frame) so the agent gets pixel-accurate collision,
 * overflow, safe-zone, clipping, and visual-balance telemetry without restricting design style!
 */
export async function auditCompositionLayoutGeometry(params: {
  serveUrl: string;
  composition: VideoConfig;
  inputProps?: Record<string, unknown>;
  frames: number[];
  safeZonePreset?: SafeZonePreset;
  puppeteerInstance?: Awaited<ReturnType<typeof openBrowser>>;
  maxFrames?: number;
}): Promise<CompositionLayoutAuditSummary> {
  const startedAt = Date.now();
  const { composition, serveUrl } = params;
  const requestedPreset: SafeZonePreset = params.safeZonePreset || "auto";
  const maxFrames = Math.max(1, Math.min(84, params.maxFrames ?? 20));

  const uniqueFrames = Array.from(
    new Set(
      (params.frames || [])
        .map((f) => Math.max(0, Math.min(composition.durationInFrames - 1, Math.round(f))))
        .filter((f) => Number.isFinite(f)),
    ),
  )
    .sort((a, b) => a - b)
    .slice(0, maxFrames);

  const fallbackMeta = getSafeAreaInsets(composition.width, composition.height, requestedPreset);
  if (uniqueFrames.length === 0) {
    return {
      auditedFrames: 0,
      passedLayoutCheck: true,
      totalErrors: 0,
      totalWarnings: 0,
      resolvedPreset: fallbackMeta.resolvedPreset,
      safeInsets: fallbackMeta.insets,
      elapsedMs: Date.now() - startedAt,
      byFrame: {},
      issues: [],
      warnings: [],
    };
  }

  let localServer: { url: string; close: () => Promise<void> } | null = null;
  let ownBrowser: Awaited<ReturnType<typeof openBrowser>> | null = null;
  let page: any = null;

  try {
    let targetUrl = serveUrl;
    if (!/^https?:\/\//i.test(serveUrl)) {
      localServer = await startBundleStaticServer(serveUrl);
      targetUrl = localServer.url;
    }

    const browser = params.puppeteerInstance || (ownBrowser = await openBrowser("chrome"));
    page = await (browser as any).newPage({
      context: () => null,
      logLevel: "error",
      indent: false,
      pageIndex: 99,
      onBrowserLog: undefined,
      onLog: undefined,
    });

    await page.setViewport({
      width: composition.width,
      height: composition.height,
      deviceScaleFactor: 1,
    });

    const mergedProps = {
      ...(composition.defaultProps && typeof composition.defaultProps === "object" ? composition.defaultProps : {}),
      ...(params.inputProps && typeof params.inputProps === "object" ? params.inputProps : {}),
    };
    const serializedProps = JSON.stringify({
      type: "payload",
      payload: JSON.stringify(mergedProps),
    });

    await page.evaluateOnNewDocument(
      (propsStr: string, firstFrame: number) => {
        const w = window as any;
        w.remotion_puppeteerTimeout = 15000;
        w.remotion_isMainTab = true;
        w.remotion_inputProps = propsStr;
        w.remotion_initialFrame = firstFrame;
        w.remotion_attempt = 1;
        w.remotion_audioEnabled = false;
        w.remotion_videoEnabled = true;
        w.remotion_logLevel = "error";
        w.remotion_sampleRate = 48000;
        w.remotion_broadcastChannel = new BroadcastChannel("remotion-video-frame-extraction");
        if (w.process === undefined) w.process = {};
        if (w.process.env === undefined) w.process.env = {};
        w.process.env.NODE_ENV = "production";
      },
      serializedProps,
      uniqueFrames[0],
    );

    await page.goto({ url: targetUrl, timeout: 20_000 });

    // Wait for Remotion bundle runtime to attach window.remotion_setBundleMode
    const hasBundleMode = await waitForExpr(page, "typeof window.remotion_setBundleMode === 'function'", 15_000);
    if (!hasBundleMode) {
      throw new Error("Timeout esperando window.remotion_setBundleMode en Chromium");
    }

    await cdpEval(
      page,
      (
        id: string,
        props: string,
        durationInFrames: number,
        fps: number,
        height: number,
        width: number,
      ) => {
        const w = window as any;
        w.remotion_setBundleMode({
          type: "composition",
          compositionName: id,
          serializedResolvedPropsWithSchema: props,
          compositionDurationInFrames: durationInFrames,
          compositionFps: fps,
          compositionHeight: height,
          compositionWidth: width,
          compositionDefaultCodec: "h264",
          compositionDefaultOutName: null,
          compositionDefaultVideoImageFormat: "jpeg",
          compositionDefaultPixelFormat: "yuv420p",
          compositionDefaultProResProfile: null,
          compositionDefaultSampleRate: 48000,
        });
      },
      composition.id,
      serializedProps,
      composition.durationInFrames,
      composition.fps,
      composition.height,
      composition.width,
    );

    // Wait for fonts & initial render ready
    await waitForExpr(
      page,
      "window.remotion_renderReady === true || window.remotion_cancelledError !== undefined",
      15_000,
    );

    const byFrame: Record<number, FrameLayoutAuditResult> = {};
    const issues: string[] = [];
    const warnings: string[] = [];
    let resolvedPreset = fallbackMeta.resolvedPreset;
    let resolvedInsets = fallbackMeta.insets;

    for (const frame of uniqueFrames) {
      try {
        await cdpEval(
          page,
          (f: number, compId: string) => {
            const w = window as any;
            if (typeof w.remotion_setMediaEnabled === "function") {
              w.remotion_setMediaEnabled(true, false);
            }
            if (typeof w.remotion_setFrame === "function") {
              w.remotion_setFrame(f, compId, 0);
            }
          },
          frame,
          composition.id,
        );

        await waitForExpr(
          page,
          "window.remotion_renderReady === true || window.remotion_cancelledError !== undefined",
          8_000,
        );

        // Wait 2 animation frames so React + Google Fonts layout settle completely
        await cdpEval(
          page,
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            }),
        );

        const snapshot: RawDomFrameSnapshot = await cdpEvalExpr<RawDomFrameSnapshot>(
          page,
          `${DOM_SNAPSHOT_IIFE}(${composition.width}, ${composition.height})`,
        );

        const frameReport = analyzeFrameDomGeometry({
          snapshot,
          width: composition.width,
          height: composition.height,
          frame,
          fps: composition.fps,
          requestedPreset,
        });

        byFrame[frame] = frameReport;
        resolvedPreset = frameReport.detectedPreset;
        resolvedInsets = frameReport.safeInsets;

        for (const d of frameReport.defects) {
          const line = `[${frameReport.timecode} / f${frame}] ${d.message} → ${d.fixHint}`;
          if (d.severity === "error") issues.push(line);
          else warnings.push(line);
        }
      } catch (frameErr) {
        // Non-fatal: keep auditing remaining frames cleanly
        warnings.push(
          `[f${frame}] No se pudo inspeccionar geometría DOM en este cuadro: ${
            frameErr instanceof Error ? frameErr.message.slice(0, 120) : String(frameErr)
          }`,
        );
      }
    }

    // Temporal Anti-Vibration Sensor (CAPTION_PUSHES_STAGE):
    // Probes up to 2 frames +18 frames later (~0.6s) inside the same Chromium tab to detect if
    // the exact same main headline jumps vertically (>= 14px) when captions appear/resize!
    if (composition.height > composition.width && uniqueFrames.length >= 2 && composition.durationInFrames > 45) {
      const candidateFrames = uniqueFrames
        .filter((f) => f >= 20 && f + 18 < composition.durationInFrames - 5)
        .filter((f) => {
          const rep = byFrame[f];
          return Boolean(rep?.textBoxes && rep.textBoxes.some((tb) => tb.fontSize >= 42 && tb.y < composition.height * 0.65));
        });
      const probeList =
        candidateFrames.length <= 2
          ? candidateFrames
          : [candidateFrames[0], candidateFrames[Math.floor(candidateFrames.length / 2)]];

      for (const f1 of probeList) {
        const f2 = f1 + 18;
        try {
          await cdpEval(
            page,
            (f: number, compId: string) => {
              const w = window as any;
              if (typeof w.remotion_setFrame === "function") w.remotion_setFrame(f, compId, 0);
            },
            f2,
            composition.id,
          );
          await waitForExpr(
            page,
            "window.remotion_renderReady === true || window.remotion_cancelledError !== undefined",
            4_000,
          );
          await cdpEval(
            page,
            () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
          );
          const snap2: RawDomFrameSnapshot = await cdpEvalExpr<RawDomFrameSnapshot>(
            page,
            `${DOM_SNAPSHOT_IIFE}(${composition.width}, ${composition.height})`,
          );
          const rep1 = byFrame[f1];
          const rep2 = analyzeFrameDomGeometry({
            snapshot: snap2,
            width: composition.width,
            height: composition.height,
            frame: f2,
            fps: composition.fps,
            requestedPreset,
          });
          for (const tb1 of rep1.textBoxes || []) {
            if (tb1.fontSize < 42 || tb1.y >= composition.height * 0.65) continue;
            const match2 = (rep2.textBoxes || []).find(
              (tb2) => tb2.text === tb1.text && Math.abs(tb2.fontSize - tb1.fontSize) <= 2,
            );
            if (!match2) continue;
            const dy = Math.round(Math.abs(match2.y - tb1.y));
            if (dy >= 14 && dy <= 140) {
              issues.push(
                `[${rep1.timecode} f${f1}→f${f2}] CAPTION_PUSHES_STAGE: el titular "${tb1.text.slice(0, 32)}" saltó ${dy}px en Y entre cuadros consecutivos (vibración vertical). → Coloca los subtítulos en <SafeCanvas caption={...} reserveCaptionHeight={190}> con altura fija y evita springs con rebote en subtítulos.`,
              );
              rep1.errorCount += 1;
              rep1.passed = false;
              break;
            }
          }
        } catch {
          // Non-fatal temporal probe
        }
      }
    }

    const allResults = Object.values(byFrame);
    const totalErrors = allResults.reduce((sum, r) => sum + r.errorCount, 0);
    const totalWarnings = allResults.reduce((sum, r) => sum + r.warningCount, 0);
    const spatialReports = allResults
      .filter((r) => r.errorCount > 0 && r.spatialSummary)
      .slice(0, 6)
      .map((r) => ({ frame: r.frame, timecode: r.timecode, layoutMap: r.spatialSummary! }));

    return {
      auditedFrames: allResults.length,
      passedLayoutCheck: totalErrors === 0,
      totalErrors,
      totalWarnings,
      resolvedPreset,
      safeInsets: resolvedInsets,
      elapsedMs: Date.now() - startedAt,
      byFrame,
      issues: issues.slice(0, 24),
      warnings: warnings.slice(0, 16),
      ...(spatialReports.length > 0 ? { spatialReports } : {}),
    };
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
    if (ownBrowser) {
      await ownBrowser.close({ silent: true }).catch(() => {});
    }
    if (localServer) {
      await localServer.close().catch(() => {});
    }
  }
}

/**
 * Generates FFmpeg `drawbox` filters to overlay thin cyan Safe-Zone guides and
 * crisp red/amber X-Ray collision/overflow boxes onto a Contact Sheet tile.
 */
export function buildFfmpegXRayFilterParts(params: {
  tileW: number;
  tileH: number;
  canvasW: number;
  canvasH: number;
  safeInsets?: SafeAreaInsets;
  highlightBoxes?: Array<CanvasRect & { severity: "error" | "warning" }>;
  showSafeZoneGuide?: boolean;
}): string[] {
  const { tileW, tileH, canvasW, canvasH, safeInsets, highlightBoxes, showSafeZoneGuide = true } = params;
  const parts: string[] = [];

  // Mirror ffmpeg scale + pad math (`force_original_aspect_ratio=decrease` + centered pad)
  const scale = Math.min(tileW / Math.max(1, canvasW), tileH / Math.max(1, canvasH));
  const scaledW = canvasW * scale;
  const scaledH = canvasH * scale;
  const offsetX = (tileW - scaledW) / 2;
  const offsetY = (tileH - scaledH) / 2;

  const mapRect = (r: CanvasRect) => {
    const x = Math.max(0, Math.min(tileW - 2, Math.round(offsetX + r.x * scale)));
    const y = Math.max(0, Math.min(tileH - 2, Math.round(offsetY + r.y * scale)));
    const w = Math.max(4, Math.min(tileW - x, Math.round(r.w * scale)));
    const h = Math.max(4, Math.min(tileH - y, Math.round(r.h * scale)));
    return { x, y, w, h };
  };

  if (showSafeZoneGuide && safeInsets) {
    const sw = canvasW - safeInsets.left - safeInsets.right;
    const sh = canvasH - safeInsets.top - safeInsets.bottom;
    if (sw > 40 && sh > 40) {
      const sz = mapRect({ x: safeInsets.left, y: safeInsets.top, w: sw, h: sh });
      parts.push(`drawbox=x=${sz.x}:y=${sz.y}:w=${sz.w}:h=${sz.h}:color=cyan@0.42:t=1`);
    }
  }

  if (Array.isArray(highlightBoxes) && highlightBoxes.length > 0) {
    for (const hb of highlightBoxes.slice(0, 6)) {
      const box = mapRect(hb);
      const color = hb.severity === "error" ? "red@0.92" : "orange@0.85";
      parts.push(`drawbox=x=${box.x}:y=${box.y}:w=${box.w}:h=${box.h}:color=${color}:t=2`);
    }
  }

  return parts;
}

export interface DetectedDomScanScene {
  sceneIndex: number;
  name: string;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
}

export interface SceneDomScanReport {
  sceneIndex: number;
  name: string;
  startSec: number;
  endSec: number;
  status: "ok" | "error" | "warning";
  sampledTimestampsSec: number[];
  errorCount: number;
  warningCount: number;
  defects: Array<{
    timecode: string;
    timeSec: number;
    frame: number;
    type: LayoutDefectType;
    severity: "error" | "warning";
    message: string;
    fixHint: string;
  }>;
  spatialMap?: string;
}

export interface CompositionDomScanSummary {
  kind: "dom_layout_scan";
  compositionId: string;
  passedLayoutCheck: boolean;
  totalScenes: number;
  scenesOk: number;
  scenesWithErrors: number;
  scenesWithWarnings: number;
  totalFramesScanned: number;
  totalErrors: number;
  totalWarnings: number;
  resolvedPreset: Exclude<SafeZonePreset, "auto">;
  safeInsets: SafeAreaInsets;
  elapsedMs: number;
  issues: string[];
  warnings: string[];
  failedTimestampsSec: number[];
  sceneReports: SceneDomScanReport[];
  hint: string;
}

/**
 * Parses scene intervals from a composition's TSX source (supporting <Sequence>, <Series.Sequence>,
 * BEATS/SCENES arrays, and numeric frame/time maps) with automatic uniform fallback.
 */
export function extractScenesForDomScan(params: {
  tsxCode?: string;
  fps: number;
  durationInFrames: number;
}): DetectedDomScanScene[] {
  const fps = Math.max(1, params.fps || 30);
  const totalFrames = Math.max(1, params.durationInFrames || 30);
  const totalSec = totalFrames / fps;
  const src = params.tsxCode || "";

  // Collect simple numeric constant maps like `const F = { s1: 0, s2: 93, ... }` for evaluating expressions
  const constNums = new Map<string, number>();
  const numMapRe = /\bconst\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*\{([\s\S]{0,1600}?)\};/g;
  let mm: RegExpExecArray | null;
  while ((mm = numMapRe.exec(src)) !== null) {
    const mapName = mm[1];
    const body = mm[2];
    const kvRe = /([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*(\d+(?:\.\d+)?)/g;
    let km: RegExpExecArray | null;
    while ((km = kvRe.exec(body)) !== null) {
      constNums.set(`${mapName}.${km[1]}`, Number(km[2]));
    }
  }
  const scalarConstRe = /\bconst\s+(FPS|[A-Z_][A-Z0-9_]{1,24})\s*=\s*(\d+(?:\.\d+)?)\s*;/g;
  while ((mm = scalarConstRe.exec(src)) !== null) {
    constNums.set(mm[1], Number(mm[2]));
  }
  if (!constNums.has("FPS")) constNums.set("FPS", fps);

  const evalSimpleFrameExpr = (expr: string): number | null => {
    const cleaned = expr.trim();
    if (/^\d+(?:\.\d+)?$/.test(cleaned)) return Math.round(Number(cleaned));
    if (constNums.has(cleaned)) return Math.round(constNums.get(cleaned)!);
    const subMatch = cleaned.match(/^([A-Za-z0-9_$.]+)\s*-\s*([A-Za-z0-9_$.]+)$/);
    if (subMatch) {
      const a = evalSimpleFrameExpr(subMatch[1]);
      const b = evalSimpleFrameExpr(subMatch[2]);
      if (a !== null && b !== null) return a - b;
    }
    const roundMul = cleaned.match(/^Math\.round\(\s*(\d+(?:\.\d+)?)\s*\*\s*([A-Za-z0-9_$]+)\s*\)$/);
    if (roundMul) {
      const mult = /^\d+$/.test(roundMul[2]) ? Number(roundMul[2]) : constNums.get(roundMul[2]) ?? fps;
      return Math.round(Number(roundMul[1]) * mult);
    }
    return null;
  };

  const raw: Array<{ name: string; startF: number; endF: number }> = [];
  let m: RegExpExecArray | null;

  // 1. Visual <Sequence name="..." from={...} durationInFrames={...}> (skip Audio/Sfx-only sequences via non-consuming lookahead!)
  const seqTagRe = /<Sequence\b([^>]*)>(?=(\s*<(?:Audio|Html5Audio)\b)?)/g;
  while ((m = seqTagRe.exec(src)) !== null) {
    const attrs = m[1] || "";
    const isDirectAudio = Boolean(m[2]);
    if (isDirectAudio) continue;
    const nameMatch = attrs.match(/\bname\s*=\s*(?:["']([^"']+)["']|\{\s*["'`]([^"'`]+)["'`]\s*\})/);
    const name = (nameMatch?.[1] || nameMatch?.[2] || "").trim();
    if (/^sfx\b|\bsfx\b/i.test(name)) continue;
    const fromMatch = attrs.match(/\bfrom\s*=\s*\{([^}]+)\}/);
    const durMatch = attrs.match(/\bdurationInFrames\s*=\s*\{([^}]+)\}/);
    if (!fromMatch || !durMatch) continue;
    const startF = evalSimpleFrameExpr(fromMatch[1]);
    const durF = evalSimpleFrameExpr(durMatch[1]);
    if (startF !== null && durF !== null && durF >= 12 && startF >= 0 && startF < totalFrames) {
      raw.push({ name: name || `Escena ${raw.length + 1}`, startF, endF: Math.min(totalFrames, startF + durF) });
    }
  }

  // 2. Frame beat objects `{ k/name, f/from: N, d/dur: M }`
  if (raw.length < 2) {
    const beatFrameRe = /\{\s*[^}]*\b(?:f|from)\s*:\s*(\d+)\s*,\s*(?:d|dur|durationInFrames)\s*:\s*(\d+)\b/g;
    while ((m = beatFrameRe.exec(src)) !== null) {
      const startF = Number(m[1]);
      const durF = Number(m[2]);
      if (Number.isFinite(startF) && Number.isFinite(durF) && durF >= 15 && startF < totalFrames) {
        raw.push({ name: `Escena ${raw.length + 1}`, startF, endF: Math.min(totalFrames, startF + durF) });
      }
    }
  }

  // 3. Time-based `{ s, e }` beat arrays (skipping caption arrays if we already have >=2 scenes)
  if (raw.length < 2) {
    const timeObjRe = /\{\s*(?:[^}]*\b(?:id|label|kind|title)\s*:\s*["']([^"']+)["'][^}]*)?(?:s|startSec|start)\s*:\s*(\d+(?:\.\d+)?)\s*,\s*(?:e|endSec|end)\s*:\s*(\d+(?:\.\d+)?)\b/g;
    while ((m = timeObjRe.exec(src)) !== null) {
      const startSec = Number(m[2]);
      const endSec = Number(m[3]);
      if (Number.isFinite(startSec) && Number.isFinite(endSec) && endSec - startSec >= 1.2 && startSec < totalSec) {
        raw.push({
          name: m[1] || `Escena ${raw.length + 1}`,
          startF: Math.round(startSec * fps),
          endF: Math.min(totalFrames, Math.round(endSec * fps)),
        });
      }
    }
  }

  // 4. <Series.Sequence durationInFrames={N}> / <TransitionSeries.Sequence durationInFrames={N}>
  if (raw.length < 2) {
    const seriesRe = /<(?:TransitionSeries|Series)\.Sequence\b[^>]*\bdurationInFrames\s*=\s*\{([^}]+)\}/g;
    let cursor = 0;
    while ((m = seriesRe.exec(src)) !== null) {
      const durF = evalSimpleFrameExpr(m[1]);
      if (durF !== null && durF >= 12 && cursor < totalFrames) {
        raw.push({ name: `Escena ${raw.length + 1}`, startF: cursor, endF: Math.min(totalFrames, cursor + durF) });
        cursor += durF;
      }
    }
  }

  // Deduplicate overlapping identical starts
  raw.sort((a, b) => a.startF - b.startF || b.endF - a.endF);
  const deduped: Array<{ name: string; startF: number; endF: number }> = [];
  for (const sc of raw) {
    if (deduped.length === 0 || sc.startF - deduped[deduped.length - 1].startF >= Math.round(fps * 0.4)) {
      deduped.push(sc);
    }
  }

  // Fallback: uniform 3.5s scene slices across the entire composition
  if (deduped.length === 0) {
    const sliceCount = Math.max(1, Math.min(18, Math.ceil(totalSec / 3.8)));
    const sliceFrames = Math.max(1, Math.floor(totalFrames / sliceCount));
    for (let i = 0; i < sliceCount; i++) {
      const startF = i * sliceFrames;
      const endF = i === sliceCount - 1 ? totalFrames : Math.min(totalFrames, (i + 1) * sliceFrames);
      deduped.push({ name: `Tramo ${i + 1}`, startF, endF });
    }
  }

  return deduped.map((sc, idx) => ({
    sceneIndex: idx + 1,
    name: sc.name,
    startFrame: sc.startF,
    endFrame: sc.endF,
    startSec: Number((sc.startF / fps).toFixed(2)),
    endSec: Number((sc.endF / fps).toFixed(2)),
  }));
}

/**
 * Zero-Screenshot Full-Scene DOM Scanner (`scan_layout`):
 * Loads the composition in a single hidden Chromium tab (ZERO screenshots, ZERO disk images, ZERO vision tokens)
 * and sweeps 3 phases (`[30%, 65%, 86%]`) of EVERY detected scene (~40-50ms/frame, ~1.5-2.5s total)
 * to catch late-entrance collisions, rotated Flexbox overlaps, safe-zone bleeds, empty stages, and tiny blocks.
 */
export async function scanCompositionScenesDom(params: {
  serveUrl: string;
  composition: VideoConfig;
  inputProps?: Record<string, unknown>;
  tsxCode?: string;
  safeZonePreset?: SafeZonePreset;
  phases?: number[];
  maxFrames?: number;
  puppeteerInstance?: Awaited<ReturnType<typeof openBrowser>>;
}): Promise<CompositionDomScanSummary> {
  const startedAt = Date.now();
  const { composition } = params;
  const fps = Math.max(1, composition.fps || 30);
  const totalFrames = Math.max(1, composition.durationInFrames || 30);
  const phases =
    Array.isArray(params.phases) && params.phases.length > 0
      ? params.phases.map((p) => Math.max(0.05, Math.min(0.95, Number(p) || 0.5)))
      : [0.30, 0.65, 0.86];

  const scenes = extractScenesForDomScan({
    tsxCode: params.tsxCode,
    fps,
    durationInFrames: totalFrames,
  });

  // Cap total frames cleanly (default 60 frames = up to 20 scenes x 3 phases in ~2.5s)
  const maxFrames = Math.max(6, Math.min(84, Math.round(params.maxFrames ?? 60)));
  const effectivePhases =
    scenes.length * phases.length <= maxFrames
      ? phases
      : scenes.length * 2 <= maxFrames
        ? [0.40, 0.84]
        : [0.78];

  const frameToSceneIdx = new Map<number, number>();
  const sampledFrames: number[] = [];

  for (const sc of scenes) {
    const span = Math.max(1, sc.endFrame - sc.startFrame);
    for (const ph of effectivePhases) {
      const f = Math.max(0, Math.min(totalFrames - 1, Math.round(sc.startFrame + span * ph)));
      if (!frameToSceneIdx.has(f)) {
        frameToSceneIdx.set(f, sc.sceneIndex);
        sampledFrames.push(f);
      }
    }
  }

  const rawAudit = await auditCompositionLayoutGeometry({
    serveUrl: params.serveUrl,
    composition,
    inputProps: params.inputProps,
    frames: sampledFrames,
    safeZonePreset: params.safeZonePreset || "auto",
    maxFrames,
    puppeteerInstance: params.puppeteerInstance,
  });

  const sceneReports: SceneDomScanReport[] = [];
  const allIssues: string[] = [];
  const allWarnings: string[] = [];
  const failedTimestampsSet = new Set<number>();

  for (const sc of scenes) {
    const scFrames = sampledFrames.filter((f) => frameToSceneIdx.get(f) === sc.sceneIndex);
    const seenDefectKeys = new Set<string>();
    const defects: SceneDomScanReport["defects"] = [];
    let bestSpatialMap: string | undefined;

    for (const f of scFrames) {
      const fr = rawAudit.byFrame[f];
      if (!fr) continue;
      if (fr.spatialSummary && (!bestSpatialMap || fr.errorCount > 0)) {
        bestSpatialMap = fr.spatialSummary;
      }
      for (const d of fr.defects) {
        // Deduplicate identical defect across phases of the SAME scene (keeping earliest occurrence)
        const key = `${d.type}::${d.message.slice(0, 48)}`;
        if (seenDefectKeys.has(key)) continue;
        seenDefectKeys.add(key);
        defects.push({
          timecode: fr.timecode,
          timeSec: fr.timeSec,
          frame: fr.frame,
          type: d.type,
          severity: d.severity,
          message: d.message,
          fixHint: d.fixHint,
        });
        const formatted = `[Escena ${sc.sceneIndex} "${sc.name}" @ ${fr.timecode} / f${fr.frame}] ${d.message} → ${d.fixHint}`;
        if (d.severity === "error") {
          allIssues.push(formatted);
          failedTimestampsSet.add(fr.timeSec);
        } else {
          allWarnings.push(formatted);
        }
      }
    }

    const errorCount = defects.filter((d) => d.severity === "error").length;
    const warningCount = defects.filter((d) => d.severity === "warning").length;
    sceneReports.push({
      sceneIndex: sc.sceneIndex,
      name: sc.name,
      startSec: sc.startSec,
      endSec: sc.endSec,
      status: errorCount > 0 ? "error" : warningCount > 0 ? "warning" : "ok",
      sampledTimestampsSec: scFrames.map((f) => Number((f / fps).toFixed(2))),
      errorCount,
      warningCount,
      defects,
      ...(errorCount > 0 && bestSpatialMap ? { spatialMap: bestSpatialMap } : {}),
    });
  }

  const scenesWithErrors = sceneReports.filter((s) => s.status === "error").length;
  const scenesWithWarnings = sceneReports.filter((s) => s.status === "warning").length;
  const scenesOk = sceneReports.length - scenesWithErrors - scenesWithWarnings;
  const totalErrors = allIssues.length;
  const totalWarnings = allWarnings.length;
  const failedTimestampsSec = Array.from(failedTimestampsSet).sort((a, b) => a - b);

  return {
    kind: "dom_layout_scan",
    compositionId: composition.id,
    passedLayoutCheck: totalErrors === 0,
    totalScenes: scenes.length,
    scenesOk,
    scenesWithErrors,
    scenesWithWarnings,
    totalFramesScanned: rawAudit.auditedFrames,
    totalErrors,
    totalWarnings,
    resolvedPreset: rawAudit.resolvedPreset,
    safeInsets: rawAudit.safeInsets,
    elapsedMs: Date.now() - startedAt,
    issues: allIssues.slice(0, 28),
    warnings: allWarnings.slice(0, 18),
    failedTimestampsSec,
    // Keep only non-OK scene reports in detail when there are many scenes so response stays compact
    sceneReports:
      sceneReports.length > 8
        ? sceneReports.filter((s) => s.status !== "ok")
        : sceneReports,
    hint:
      totalErrors === 0
        ? `✅ Escáner DOM sin capturas aprobado: ${scenes.length}/${scenes.length} escenas (${rawAudit.auditedFrames} frames en fases ${effectivePhases.map((p) => `${Math.round(p * 100)}%`).join("/")}) con 0 colisiones, 0 desbordes y 0 desalineaciones.`
        : `⛔ Escáner DOM sin capturas detectó ${totalErrors} error(es) en ${scenesWithErrors}/${scenes.length} escenas (fases ${effectivePhases.map((p) => `${Math.round(p * 100)}%`).join("/")}). Corrige todos en UN SOLO patch_composition usando las coordenadas exactas de sceneReports[] y vuelve a pasar scan_layout.`,
  };
}
