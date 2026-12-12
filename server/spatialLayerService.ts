import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import sharp from "sharp";
import { openBrowser } from "@remotion/renderer";

export interface BoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PortraitLandmarks {
  headBox: BoxRect;
  faceDangerBox: BoxRect;
  eyeLineY: number;
  shoulderBox: BoxRect;
}

export type SpatialLayerKind =
  | "background"
  | "subject"
  | "headline"
  | "logo"
  | "product"
  | "arrow"
  | "extra";

export interface InspectedLayer {
  id: string;
  kind: SpatialLayerKind;
  zIndex: number;
  paintOrder: number;
  visible: boolean;
  domBox: BoxRect;
  visibleBox: BoxRect;
  center: { x: number; y: number };
  areaPct: number;
  textPreview?: string;
  imgSrc?: string;
  alphaTightened?: boolean;
  landmarks?: PortraitLandmarks;
}

export type SpatialIssueType =
  | "face_obstruction"
  | "intentional_depth"
  | "text_clipped_by_subject"
  | "subject_collision"
  | "layer_overlap"
  | "youtube_clock_collision"
  | "eye_line_mismatch"
  | "canvas_clipping";

export interface SpatialOverlapIssue {
  type: SpatialIssueType;
  severity: "error" | "warning" | "info";
  layerA: string;
  layerB?: string;
  inFront?: string;
  overlapBox?: BoxRect;
  overlapPct?: number;
  message: string;
  suggestedFix?: {
    targetLayer: string;
    dx?: number;
    dy?: number;
    zIndex?: number;
    semanticAction?: string;
  };
}

export interface FreeZoneRect extends BoxRect {
  centerX: number;
  centerY: number;
  areaPct: number;
  region: string;
}

export interface SpatialLayerInspectionResult {
  compositionId: string;
  canvas: { width: number; height: number };
  elapsedMs: number;
  layers: InspectedLayer[];
  overlaps: SpatialOverlapIssue[];
  freeZones: FreeZoneRect[];
  errorCount: number;
  warningCount: number;
  passedSpatialCheck: boolean;
  xrayImagePath?: string;
  xrayImageUrl?: string;
  summaryText: string;
}

export interface RawExtractedLayer {
  id: string;
  role: string;
  tag: string;
  zIndex: number;
  paintOrder: number;
  visible: boolean;
  domBox: BoxRect;
  rawBox: BoxRect;
  textPreview: string;
  imgSrc: string;
  imgBox?: BoxRect;
  imgObjectFit?: string;
  imgObjectPosition?: string;
  imgNaturalW?: number;
  imgNaturalH?: number;
  isFlippedX?: boolean;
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
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

const YOUTUBE_CLOCK_BOX: BoxRect = { x: 1110, y: 635, w: 170, h: 85 };

async function startLocalBundleServer(bundleDir: string): Promise<{ url: string; close: () => Promise<void> }> {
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
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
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
    throw new Error(
      resp.exceptionDetails.exception?.description ||
        resp.exceptionDetails.text ||
        "CDP Runtime.evaluate exception",
    );
  }
  return resp?.result?.value as T;
}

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
      // initializing
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  return false;
}

export const LAYER_SNAPSHOT_IIFE = `(function(canvasW, canvasH) {
  var root = document.querySelector(".nexus-layer-stage") || document.getElementById("root") || document.body;
  var out = [];
  var seenEls = new Set();
  var usedIds = new Map();
  var paintCounter = 0;

  function uniqueId(base) {
    var clean = String(base || "layer").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "layer";
    var count = usedIds.get(clean) || 0;
    usedIds.set(clean, count + 1);
    return count === 0 ? clean : (clean + "-" + (count + 1));
  }

  function effectiveZIndex(el) {
    var cur = el;
    var best = null;
    while (cur && cur !== root && cur !== document.body) {
      var st = window.getComputedStyle(cur);
      var z = st.zIndex;
      if (z && z !== "auto") {
        var n = parseInt(z, 10);
        if (!Number.isNaN(n)) {
          best = n;
        }
      }
      cur = cur.parentElement;
    }
    return best !== null ? best : 0;
  }

  function isIgnored(el) {
    var cur = el;
    while (cur && cur !== root && cur !== document.body) {
      if (
        cur.getAttribute("data-layout-ignore") === "true" ||
        cur.getAttribute("data-layout-overlay") === "true" ||
        cur.getAttribute("data-layout-role") === "overlay"
      ) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function clampBox(r) {
    var x1 = Math.max(0, Math.min(canvasW, Math.round(r.left)));
    var y1 = Math.max(0, Math.min(canvasH, Math.round(r.top)));
    var x2 = Math.max(x1, Math.min(canvasW, Math.round(r.right)));
    var y2 = Math.max(y1, Math.min(canvasH, Math.round(r.bottom)));
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  function extractFromElement(el, roleHint) {
    if (!el || seenEls.has(el)) return;
    if (isIgnored(el)) return;
    var st = window.getComputedStyle(el);
    if (st.display === "none") return;
    var visible = st.visibility !== "hidden" && parseFloat(st.opacity || "1") > 0.02;
    var rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;

    seenEls.add(el);
    paintCounter += 1;

    var imgEl = el.tagName.toLowerCase() === "img" ? el : el.querySelector("img");
    var imgBox = undefined;
    var imgSrc = "";
    var imgObjectFit = "";
    var imgObjectPosition = "";
    var imgNaturalW = 0;
    var imgNaturalH = 0;
    if (imgEl) {
      var ir = imgEl.getBoundingClientRect();
      var ist = window.getComputedStyle(imgEl);
      imgSrc = String(imgEl.getAttribute("src") || imgEl.currentSrc || "");
      imgObjectFit = ist.objectFit || "fill";
      imgObjectPosition = ist.objectPosition || "50% 50%";
      imgNaturalW = imgEl.naturalWidth || 0;
      imgNaturalH = imgEl.naturalHeight || 0;
      imgBox = {
        x: Math.round(ir.left),
        y: Math.round(ir.top),
        w: Math.round(ir.width),
        h: Math.round(ir.height)
      };
    }

    var textPreview = String(el.innerText || el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 72);
    var idAttr = el.getAttribute("data-layer-id") || el.getAttribute("data-layout-role") || roleHint || "layer";

    var isFlippedX = false;
    var chk = el;
    while (chk && chk !== root && chk !== document.body) {
      var cst = window.getComputedStyle(chk);
      if (cst.scale && cst.scale.trim().indexOf("-") === 0) isFlippedX = !isFlippedX;
      if (cst.transform && cst.transform.indexOf("matrix(-") === 0) isFlippedX = !isFlippedX;
      chk = chk.parentElement;
    }

    out.push({
      id: uniqueId(idAttr),
      role: String(el.getAttribute("data-layout-role") || roleHint || ""),
      tag: el.tagName.toLowerCase(),
      zIndex: effectiveZIndex(el),
      paintOrder: paintCounter,
      visible: visible,
      domBox: clampBox(rect),
      rawBox: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        w: Math.round(rect.width),
        h: Math.round(rect.height)
      },
      textPreview: textPreview,
      imgSrc: imgSrc,
      imgBox: imgBox,
      imgObjectFit: imgObjectFit,
      imgObjectPosition: imgObjectPosition,
      imgNaturalW: imgNaturalW,
      imgNaturalH: imgNaturalH,
      isFlippedX: isFlippedX
    });
  }

  // 1. Collect all explicit layer anchors (data-layout-role & data-layer-id) in DOM order
  var explicit = Array.from(root.querySelectorAll("[data-layout-role], [data-layer-id]"));
  for (var i = 0; i < explicit.length; i++) {
    var el = explicit[i];
    if (el.getAttribute("data-layout-ignore") === "true") continue;
    // Avoid double-capturing nested children if parent already captured the exact same layer
    var parentCaptured = false;
    var p = el.parentElement;
    while (p && p !== root) {
      if (seenEls.has(p) && p.getAttribute("data-layout-role") !== "background") {
        parentCaptured = true;
        break;
      }
      p = p.parentElement;
    }
    if (!parentCaptured) {
      extractFromElement(el, el.getAttribute("data-layout-role") || el.getAttribute("data-layer-id") || "layer");
    }
  }

  // 2. Capture template headline containers that do not explicitly carry data-layout-role
  var stageTemplateRoot = root.classList && root.classList.contains("nexus-layer-stage")
    ? root.querySelector(":scope > div")
    : root;

  if (stageTemplateRoot) {
    var directChildren = Array.from(stageTemplateRoot.children || []);
    for (var j = 0; j < directChildren.length; j++) {
      var child = directChildren[j];
      if (seenEls.has(child) || isIgnored(child)) continue;
      if (child.getAttribute("data-layout-role") || child.getAttribute("data-layer-id")) continue;
      if (child.tagName.toLowerCase() === "style" || child.tagName.toLowerCase() === "svg") continue;
      var txt = String(child.innerText || "").replace(/\\s+/g, " ").trim();
      var r = child.getBoundingClientRect();
      if (txt.length >= 2 && r.width >= 40 && r.height >= 24 && (r.width * r.height) < (canvasW * canvasH * 0.86)) {
        // Compute tight union rect of all visible text leaf nodes inside this headline container
        var walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT, null);
        var tMinX = Infinity, tMinY = Infinity, tMaxX = -Infinity, tMaxY = -Infinity;
        var tNode;
        while ((tNode = walker.nextNode())) {
          if (!tNode.nodeValue || !tNode.nodeValue.trim()) continue;
          var range = document.createRange();
          range.selectNodeContents(tNode);
          var tr = range.getBoundingClientRect();
          if (tr.width >= 4 && tr.height >= 8) {
            tMinX = Math.min(tMinX, tr.left);
            tMinY = Math.min(tMinY, tr.top);
            tMaxX = Math.max(tMaxX, tr.right);
            tMaxY = Math.max(tMaxY, tr.bottom);
          }
        }
        extractFromElement(child, "headline");
        if (Number.isFinite(tMinX) && out.length > 0) {
          var last = out[out.length - 1];
          // Use tighter of container box vs text glyph box when container spans full width/height
          var tightW = tMaxX - tMinX;
          var tightH = tMaxY - tMinY;
          if (tightW > 12 && tightH > 12 && (tightW * tightH) < (last.domBox.w * last.domBox.h * 0.78)) {
            last.domBox = clampBox({ left: tMinX - 8, top: tMinY - 6, right: tMaxX + 8, bottom: tMaxY + 6 });
          }
        }
      }
    }
  }

  // 3. Fallback for free TSX compositions (if no headline found yet, capture largest prominent text node)
  var hasHeadline = out.some(function(item) { return item.id.indexOf("headline") === 0 || item.role === "headline"; });
  if (!hasHeadline) {
    var allDivs = Array.from(root.querySelectorAll("div, h1, h2, p, span"));
    var bestTextEl = null;
    var bestScore = 0;
    for (var k = 0; k < allDivs.length; k++) {
      var cand = allDivs[k];
      if (seenEls.has(cand) || isIgnored(cand)) continue;
      var cst = window.getComputedStyle(cand);
      var fs = parseFloat(cst.fontSize || "0") || 0;
      var cr = cand.getBoundingClientRect();
      var ct = String(cand.innerText || "").replace(/\\s+/g, " ").trim();
      if (fs >= 32 && ct.length >= 2 && cr.width >= 40 && cr.height >= 24 && (cr.width * cr.height) < canvasW * canvasH * 0.75) {
        var sc = fs * Math.min(20, ct.length);
        if (sc > bestScore) {
          bestScore = sc;
          bestTextEl = cand;
        }
      }
    }
    if (bestTextEl) {
      extractFromElement(bestTextEl, "headline");
    }
  }

  return out;
})`;

function inferLayerKind(raw: RawExtractedLayer): SpatialLayerKind {
  const key = (raw.role || raw.id || "").toLowerCase();
  if (key === "background" || key.startsWith("background")) return "background";
  if (key.startsWith("subject")) return "subject";
  if (key.startsWith("headline") || key === "title" || key === "subtitle") return "headline";
  if (key.startsWith("logo") || key.startsWith("brand")) return "logo";
  if (key.startsWith("product")) return "product";
  if (key.startsWith("arrow") || raw.tag === "svg") return "arrow";
  return "extra";
}

function resolveLocalMediaFile(imgSrc: string, mediaDir: string): string | null {
  if (!imgSrc) return null;
  try {
    let cleanPath = imgSrc;
    if (/^https?:\/\//i.test(cleanPath)) {
      const u = new URL(cleanPath);
      cleanPath = decodeURIComponent(u.pathname);
    } else {
      cleanPath = decodeURIComponent(cleanPath.split("?")[0]);
    }
    const relAfterMedia = cleanPath.replace(/^\/?media\//i, "").replace(/^\/+/, "");
    const basename = path.basename(cleanPath);
    if (!basename) return null;
    const candidates = [
      path.join(mediaDir, relAfterMedia),
      path.join(mediaDir, basename),
      path.join(mediaDir, "cutouts", basename),
      path.join(mediaDir, "vectors", basename),
      path.join(mediaDir, "web-images", basename),
      path.join(mediaDir, "ai-backgrounds", basename),
      path.join(mediaDir, "designs", basename),
      path.join(path.dirname(mediaDir), "public", "media", basename),
      path.join(path.dirname(mediaDir), "public", cleanPath.replace(/^\/+/, "")),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        return c;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function parseObjectPosition(posStr?: string): { px: number; py: number } {
  const tokens = (posStr || "50% 50%").trim().split(/\s+/);
  const parseAxis = (tok: string | undefined, def: number): number => {
    if (!tok) return def;
    if (tok === "left" || tok === "top") return 0;
    if (tok === "center") return 0.5;
    if (tok === "right" || tok === "bottom") return 1;
    if (tok.endsWith("%")) {
      const n = parseFloat(tok);
      return Number.isFinite(n) ? n / 100 : def;
    }
    return def;
  };
  return {
    px: parseAxis(tokens[0], 0.5),
    py: parseAxis(tokens[1], 0.5),
  };
}

/**
 * Computes exact painted pixel box of an <img> element accounting for object-fit (contain/cover/fill)
 * and tight alpha bounds (> 12 alpha) from Sharp, projected into 1280x720 canvas coordinates.
 */
async function computeTightAlphaProjection(params: {
  localPath: string;
  imgBox: BoxRect;
  objectFit?: string;
  objectPosition?: string;
  isFlippedX?: boolean;
  canvasW: number;
  canvasH: number;
  computePortraitLandmarks: boolean;
}): Promise<{ visibleBox: BoxRect; landmarks?: PortraitLandmarks } | null> {
  const { localPath, imgBox, objectFit, objectPosition, isFlippedX, canvasW, canvasH, computePortraitLandmarks } = params;
  if (imgBox.w <= 4 || imgBox.h <= 4) return null;

  try {
    const meta = await sharp(localPath).metadata();
    const natW = meta.width || 0;
    const natH = meta.height || 0;
    if (natW <= 0 || natH <= 0) return null;

    // Downsample to <= 320px for blazingly fast alpha scan (~12ms)
    const maxDim = 320;
    const scaleDown = Math.min(1, maxDim / Math.max(natW, natH));
    const sw = Math.max(16, Math.round(natW * scaleDown));
    const sh = Math.max(16, Math.round(natH * scaleDown));

    const { data, info } = await sharp(localPath)
      .resize(sw, sh, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    let opaqueCount = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = data[(y * w + x) * 4 + 3];
        if (a > 12) {
          opaqueCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (opaqueCount < 20 || maxX < minX || maxY < minY) {
      return null;
    }

    // Normalized opaque bounds inside the source image [0..1] (mirror horizontally when flipX is active!)
    const rawNMinX = minX / w;
    const rawNMaxX = (maxX + 1) / w;
    const nMinX = isFlippedX ? 1 - rawNMaxX : rawNMinX;
    const nMaxX = isFlippedX ? 1 - rawNMinX : rawNMaxX;
    const nMinY = minY / h;
    const nMaxY = (maxY + 1) / h;

    // Map source image [0..1] onto imgBox considering object-fit & object-position
    const fit = (objectFit || "fill").toLowerCase();
    const { px, py } = parseObjectPosition(objectPosition);
    let drawW = imgBox.w;
    let drawH = imgBox.h;
    if (fit === "contain") {
      const s = Math.min(imgBox.w / natW, imgBox.h / natH);
      drawW = natW * s;
      drawH = natH * s;
    } else if (fit === "cover") {
      const s = Math.max(imgBox.w / natW, imgBox.h / natH);
      drawW = natW * s;
      drawH = natH * s;
    }
    const drawX = imgBox.x + (imgBox.w - drawW) * px;
    const drawY = imgBox.y + (imgBox.h - drawH) * py;

    // Intersect painted opaque area with both imgBox (clip) and canvas [0..canvasW, 0..canvasH]
    const clipLeft = Math.max(0, imgBox.x);
    const clipTop = Math.max(0, imgBox.y);
    const clipRight = Math.min(canvasW, imgBox.x + imgBox.w);
    const clipBottom = Math.min(canvasH, imgBox.y + imgBox.h);

    const vx1 = Math.max(clipLeft, Math.min(clipRight, drawX + nMinX * drawW));
    const vy1 = Math.max(clipTop, Math.min(clipBottom, drawY + nMinY * drawH));
    const vx2 = Math.max(vx1, Math.min(clipRight, drawX + nMaxX * drawW));
    const vy2 = Math.max(vy1, Math.min(clipBottom, drawY + nMaxY * drawH));

    const visibleBox: BoxRect = {
      x: Math.round(vx1),
      y: Math.round(vy1),
      w: Math.max(2, Math.round(vx2 - vx1)),
      h: Math.max(2, Math.round(vy2 - vy1)),
    };

    let landmarks: PortraitLandmarks | undefined;
    if (computePortraitLandmarks && visibleBox.h >= 80) {
      // Find tighter head horizontal center from the top 30% of the visible silhouette in source pixels
      const headBandTop = Math.floor(minY + (maxY - minY) * 0.04);
      const headBandBot = Math.min(h - 1, Math.ceil(minY + (maxY - minY) * 0.34));
      let hMinX = w;
      let hMaxX = -1;
      for (let y = headBandTop; y <= headBandBot; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (data[(y * w + x) * 4 + 3] > 20) {
            if (x < hMinX) hMinX = x;
            if (x > hMaxX) hMaxX = x;
          }
        }
      }
      const rawHMinX = hMinX / w;
      const rawHMaxX = (hMaxX + 1) / w;
      const effHMinX = isFlippedX ? 1 - rawHMaxX : rawHMinX;
      const effHMaxX = isFlippedX ? 1 - rawHMinX : rawHMaxX;
      const headX1 =
        hMaxX > hMinX
          ? Math.max(clipLeft, Math.min(clipRight, drawX + effHMinX * drawW))
          : visibleBox.x + visibleBox.w * 0.22;
      const headX2 =
        hMaxX > hMinX
          ? Math.max(headX1 + 20, Math.min(clipRight, drawX + effHMaxX * drawW))
          : visibleBox.x + visibleBox.w * 0.78;
      const headH = Math.round(visibleBox.h * 0.36);

      const headBox: BoxRect = {
        x: Math.round(headX1),
        y: visibleBox.y,
        w: Math.max(24, Math.round(headX2 - headX1)),
        h: Math.max(24, headH),
      };
      const faceDangerBox: BoxRect = {
        x: Math.round(headBox.x + headBox.w * 0.08),
        y: Math.round(headBox.y + headBox.h * 0.22),
        w: Math.max(20, Math.round(headBox.w * 0.84)),
        h: Math.max(20, Math.round(headBox.h * 0.78)),
      };
      const eyeLineY = Math.round(headBox.y + headBox.h * 0.56);
      const shoulderBox: BoxRect = {
        x: visibleBox.x,
        y: Math.round(visibleBox.y + visibleBox.h * 0.42),
        w: visibleBox.w,
        h: Math.max(20, Math.round(visibleBox.h * 0.38)),
      };
      landmarks = { headBox, faceDangerBox, eyeLineY, shoulderBox };
    }

    return { visibleBox, landmarks };
  } catch {
    return null;
  }
}

function estimateFallbackPortraitLandmarks(box: BoxRect): PortraitLandmarks {
  const headW = Math.round(box.w * 0.52);
  const headH = Math.round(box.h * 0.36);
  const headBox: BoxRect = {
    x: Math.round(box.x + (box.w - headW) / 2),
    y: box.y,
    w: Math.max(24, headW),
    h: Math.max(24, headH),
  };
  const faceDangerBox: BoxRect = {
    x: Math.round(headBox.x + headBox.w * 0.08),
    y: Math.round(headBox.y + headBox.h * 0.22),
    w: Math.max(20, Math.round(headBox.w * 0.84)),
    h: Math.max(20, Math.round(headBox.h * 0.78)),
  };
  return {
    headBox,
    faceDangerBox,
    eyeLineY: Math.round(headBox.y + headBox.h * 0.56),
    shoulderBox: {
      x: box.x,
      y: Math.round(box.y + box.h * 0.42),
      w: box.w,
      h: Math.max(20, Math.round(box.h * 0.38)),
    },
  };
}

function intersectBoxes(a: BoxRect, b: BoxRect): BoxRect | null {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x1 || y2 <= y1) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function paintRank(layer: InspectedLayer): number {
  return layer.zIndex * 10000 + layer.paintOrder;
}

function analyzeSpatialOverlaps(layers: InspectedLayer[], canvasW: number, canvasH: number): SpatialOverlapIssue[] {
  const issues: SpatialOverlapIssue[] = [];
  const fg = layers.filter((l) => l.visible && l.kind !== "background" && l.kind !== "arrow");

  // 1. Pairwise overlap analysis
  for (let i = 0; i < fg.length; i++) {
    for (let j = i + 1; j < fg.length; j++) {
      const a = fg[i];
      const b = fg[j];
      const inter = intersectBoxes(a.visibleBox, b.visibleBox);
      if (!inter || inter.w < 12 || inter.h < 12) continue;
      const interArea = inter.w * inter.h;
      if (interArea < 350) continue;

      const aArea = Math.max(1, a.visibleBox.w * a.visibleBox.h);
      const bArea = Math.max(1, b.visibleBox.w * b.visibleBox.h);
      const aInFront = paintRank(a) >= paintRank(b);
      const front = aInFront ? a : b;
      const back = aInFront ? b : a;

      // Case A: Subject vs Text / Logo / Extra
      if (
        (a.kind === "subject" && (b.kind === "headline" || b.kind === "logo" || b.kind === "extra")) ||
        (b.kind === "subject" && (a.kind === "headline" || a.kind === "logo" || a.kind === "extra"))
      ) {
        const subj = a.kind === "subject" ? a : b;
        const other = a.kind === "subject" ? b : a;
        const otherArea = Math.max(1, other.visibleBox.w * other.visibleBox.h);
        const pctOfOther = Math.round((interArea / otherArea) * 100);
        const otherInFront = front.id === other.id;

        if (otherInFront && subj.landmarks) {
          const faceInter = intersectBoxes(other.visibleBox, subj.landmarks.faceDangerBox);
          if (faceInter && faceInter.w * faceInter.h >= 900) {
            const faceArea = Math.max(1, subj.landmarks.faceDangerBox.w * subj.landmarks.faceDangerBox.h);
            const facePct = Math.round(((faceInter.w * faceInter.h) / faceArea) * 100);
            if (facePct >= 8) {
              // Suggest moving the obstructing layer away from face horizontally or vertically
              const moveUp = subj.landmarks.faceDangerBox.y - (other.visibleBox.y + other.visibleBox.h) - 14;
              const moveDown = subj.landmarks.faceDangerBox.y + subj.landmarks.faceDangerBox.h - other.visibleBox.y + 14;
              const dy = Math.abs(moveUp) <= Math.abs(moveDown) && other.visibleBox.y + moveUp > 12 ? moveUp : moveDown;
              issues.push({
                type: "face_obstruction",
                severity: "error",
                layerA: other.id,
                layerB: subj.id,
                inFront: other.id,
                overlapBox: faceInter,
                overlapPct: facePct,
                message: `Capa "${other.id}" tapa el ${facePct}% del rostro de "${subj.id}".`,
                suggestedFix: { targetLayer: other.id, dy: Math.round(dy) },
              });
              continue;
            }
          }
        }

        if (!otherInFront && other.kind === "headline") {
          if (pctOfOther <= 32) {
            issues.push({
              type: "intentional_depth",
              severity: "info",
              layerA: other.id,
              layerB: subj.id,
              inFront: subj.id,
              overlapBox: inter,
              overlapPct: pctOfOther,
              message: `Profundidad válida: "${other.id}" pasa detrás de "${subj.id}" (${pctOfOther}% cubierto).`,
            });
          } else {
            issues.push({
              type: "text_clipped_by_subject",
              severity: pctOfOther >= 48 ? "error" : "warning",
              layerA: other.id,
              layerB: subj.id,
              inFront: subj.id,
              overlapBox: inter,
              overlapPct: pctOfOther,
              message: `"${subj.id}" oculta el ${pctOfOther}% del titular "${other.id}" (pérdida de legibilidad).`,
              suggestedFix: { targetLayer: other.id, zIndex: subj.zIndex + 3 },
            });
          }
          continue;
        }
      }

      // Case B: Subject vs Subject face collision
      if (a.kind === "subject" && b.kind === "subject" && a.landmarks && b.landmarks) {
        const faceInter = intersectBoxes(a.landmarks.faceDangerBox, b.landmarks.faceDangerBox);
        if (faceInter && faceInter.w * faceInter.h >= 900) {
          const push = Math.round(faceInter.w / 2 + 24);
          issues.push({
            type: "subject_collision",
            severity: "warning",
            layerA: a.id,
            layerB: b.id,
            inFront: front.id,
            overlapBox: faceInter,
            overlapPct: Math.round((interArea / Math.min(aArea, bArea)) * 100),
            message: `Los rostros de "${a.id}" y "${b.id}" colisionan (${faceInter.w}px de solape).`,
            suggestedFix: {
              targetLayer: a.center.x <= b.center.x ? a.id : b.id,
              dx: -push,
            },
          });
        }
        continue;
      }

      // Case C: Non-subject foreground overlap (logo vs headline, extra vs headline, etc.)
      const pctOfSmaller = Math.round((interArea / Math.min(aArea, bArea)) * 100);
      if (pctOfSmaller >= 18) {
        issues.push({
          type: "layer_overlap",
          severity: pctOfSmaller >= 35 ? "error" : "warning",
          layerA: front.id,
          layerB: back.id,
          inFront: front.id,
          overlapBox: inter,
          overlapPct: pctOfSmaller,
          message: `"${front.id}" solapa el ${pctOfSmaller}% de "${back.id}".`,
          suggestedFix: {
            targetLayer: front.id,
            dy: front.center.y <= back.center.y ? -Math.round(inter.h + 16) : Math.round(inter.h + 16),
          },
        });
      }
    }
  }

  // 2. YouTube duration clock collision check (1110..1280, 635..720)
  for (const l of fg) {
    if (l.kind === "subject") continue;
    const inter = intersectBoxes(l.visibleBox, YOUTUBE_CLOCK_BOX);
    if (inter && inter.w * inter.h >= 300) {
      issues.push({
        type: "youtube_clock_collision",
        severity: "error",
        layerA: l.id,
        overlapBox: inter,
        overlapPct: Math.round(((inter.w * inter.h) / Math.max(1, l.visibleBox.w * l.visibleBox.h)) * 100),
        message: `"${l.id}" invade la esquina del reloj de YouTube (14:25 en x:1110..1280, y:635..720).`,
        suggestedFix: {
          targetLayer: l.id,
          dy: -(inter.h + 24),
        },
      });
    }
  }

  // 3. Multi-subject eye-line alignment check
  const subjectsWithEyes = fg.filter((l) => l.kind === "subject" && l.landmarks);
  if (subjectsWithEyes.length >= 2) {
    // Compare left-most vs right-most (or first two primary subjects)
    const sorted = [...subjectsWithEyes].sort((x, y) => x.center.x - y.center.x);
    const s1 = sorted[0];
    const s2 = sorted[sorted.length - 1];
    const diffY = Math.round((s1.landmarks!.eyeLineY) - (s2.landmarks!.eyeLineY));
    if (Math.abs(diffY) > 42) {
      issues.push({
        type: "eye_line_mismatch",
        severity: "warning",
        layerA: s1.id,
        layerB: s2.id,
        message: `Desnivel de mirada entre "${s1.id}" (y=${s1.landmarks!.eyeLineY}) y "${s2.id}" (y=${s2.landmarks!.eyeLineY}): diferencia de ${Math.abs(diffY)}px.`,
        suggestedFix: {
          targetLayer: s2.id,
          dy: diffY,
          semanticAction: "align_eye_lines",
        },
      });
    }
  }

  // 4. Headline / logo safe margin check
  for (const l of fg) {
    if (l.kind !== "headline" && l.kind !== "logo") continue;
    const b = l.visibleBox;
    if (b.x < 10 || b.y < 10 || b.x + b.w > canvasW - 10 || b.y + b.h > canvasH - 10) {
      const dx = b.x < 10 ? 24 - b.x : b.x + b.w > canvasW - 10 ? canvasW - 24 - (b.x + b.w) : 0;
      const dy = b.y < 10 ? 22 - b.y : b.y + b.h > canvasH - 10 ? canvasH - 22 - (b.y + b.h) : 0;
      issues.push({
        type: "canvas_clipping",
        severity: "warning",
        layerA: l.id,
        message: `"${l.id}" roza o excede el margen seguro del lienzo (${b.x},${b.y} ${b.w}×${b.h}).`,
        suggestedFix: { targetLayer: l.id, ...(dx ? { dx } : {}), ...(dy ? { dy } : {}) },
      });
    }
  }

  return issues;
}

function classifyRegionName(cx: number, cy: number, canvasW: number, canvasH: number): string {
  const horiz = cx < canvasW * 0.36 ? "left" : cx > canvasW * 0.64 ? "right" : "center";
  const vert = cy < canvasH * 0.36 ? "top" : cy > canvasH * 0.64 ? "bottom" : "middle";
  return `${vert}-${horiz}`;
}

/**
 * Finds up to 4 distinct maximal empty rectangles in 1280x720 (excluding foreground visibleBoxes
 * and YouTube's bottom-right timestamp corner) using a 64x36 occupancy grid.
 */
function findFreeZones(layers: InspectedLayer[], canvasW: number, canvasH: number, maxZones = 4): FreeZoneRect[] {
  const cols = 64;
  const rows = 36;
  const cellW = canvasW / cols;
  const cellH = canvasH / rows;

  const blocked: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));

  const markRect = (r: BoxRect, pad = 10) => {
    const c1 = Math.max(0, Math.floor((r.x - pad) / cellW));
    const r1 = Math.max(0, Math.floor((r.y - pad) / cellH));
    const c2 = Math.min(cols - 1, Math.floor((r.x + r.w + pad) / cellW));
    const r2 = Math.min(rows - 1, Math.floor((r.y + r.h + pad) / cellH));
    for (let rr = r1; rr <= r2; rr++) {
      for (let cc = c1; cc <= c2; cc++) {
        blocked[rr][cc] = true;
      }
    }
  };

  // Block outer 1-cell border + YouTube duration badge
  for (let c = 0; c < cols; c++) {
    blocked[0][c] = true;
    blocked[rows - 1][c] = true;
  }
  for (let r = 0; r < rows; r++) {
    blocked[r][0] = true;
    blocked[r][cols - 1] = true;
  }
  markRect(YOUTUBE_CLOCK_BOX, 10);

  for (const l of layers) {
    if (!l.visible || l.kind === "background" || l.kind === "arrow") continue;
    markRect(l.visibleBox, 12);
  }

  const zones: FreeZoneRect[] = [];
  const totalCanvas = canvasW * canvasH;

  for (let z = 0; z < maxZones; z++) {
    const heights = Array(cols).fill(0);
    let bestArea = 0;
    let bestRect = { c1: 0, r1: 0, c2: 0, r2: 0 };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        heights[c] = blocked[r][c] ? 0 : heights[c] + 1;
      }
      // Largest rectangle in histogram
      const stack: number[] = [];
      for (let c = 0; c <= cols; c++) {
        const curH = c === cols ? 0 : heights[c];
        while (stack.length > 0 && heights[stack[stack.length - 1]] > curH) {
          const h = heights[stack.pop()!];
          const left = stack.length === 0 ? 0 : stack[stack.length - 1] + 1;
          const w = c - left;
          const area = w * h;
          if (area > bestArea && w >= 6 && h >= 4) {
            bestArea = area;
            bestRect = { c1: left, r1: r - h + 1, c2: c - 1, r2: r };
          }
        }
        stack.push(c);
      }
    }

    if (bestArea < 30) break;

    const x = Math.round(bestRect.c1 * cellW);
    const y = Math.round(bestRect.r1 * cellH);
    const w = Math.round((bestRect.c2 - bestRect.c1 + 1) * cellW);
    const h = Math.round((bestRect.r2 - bestRect.r1 + 1) * cellH);
    const areaPct = Number((((w * h) / totalCanvas) * 100).toFixed(1));
    if (areaPct < 2.5) break;

    const centerX = Math.round(x + w / 2);
    const centerY = Math.round(y + h / 2);
    zones.push({
      x,
      y,
      w,
      h,
      centerX,
      centerY,
      areaPct,
      region: classifyRegionName(centerX, centerY, canvasW, canvasH),
    });

    // Mark chosen rectangle blocked so next iteration finds a distinct empty zone
    for (let rr = bestRect.r1; rr <= bestRect.r2; rr++) {
      for (let cc = bestRect.c1; cc <= bestRect.c2; cc++) {
        blocked[rr][cc] = true;
      }
    }
  }

  return zones;
}

function escapeXml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renders a crystal-clear 1280x720 Spatial Layer X-Ray Blueprint over the actual rendered
 * design image, showing REAL measured visibleBoxes, z-index tags, portrait eyeLineY,
 * face danger zones, overlap alerts, free zones, and coordinate rulers.
 */
export async function renderSpatialXRayBlueprint(params: {
  renderedImagePath: string;
  outPath: string;
  layers: InspectedLayer[];
  overlaps: SpatialOverlapIssue[];
  freeZones: FreeZoneRect[];
  canvasW: number;
  canvasH: number;
}): Promise<boolean> {
  const { renderedImagePath, outPath, layers, overlaps, freeZones, canvasW, canvasH } = params;
  if (!fs.existsSync(renderedImagePath)) return false;

  const colorByKind: Record<SpatialLayerKind, string> = {
    background: "#64748b",
    subject: "#22c55e",
    headline: "#facc15",
    logo: "#38bdf8",
    product: "#38bdf8",
    arrow: "#e879f9",
    extra: "#f472b6",
  };

  const svgParts: string[] = [];

  // 1. Subtle 160px/120px coordinate grid & ruler labels
  for (let gx = 160; gx < canvasW; gx += 160) {
    svgParts.push(
      `<line x1="${gx}" y1="0" x2="${gx}" y2="${canvasH}" stroke="rgba(255,255,255,0.14)" stroke-width="1" stroke-dasharray="4,6"/>`,
      `<rect x="${gx - 18}" y="2" width="36" height="16" rx="3" fill="rgba(0,0,0,0.72)"/>`,
      `<text x="${gx}" y="14" fill="#cbd5e1" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">${gx}</text>`,
    );
  }
  for (let gy = 120; gy < canvasH; gy += 120) {
    svgParts.push(
      `<line x1="0" y1="${gy}" x2="${canvasW}" y2="${gy}" stroke="rgba(255,255,255,0.14)" stroke-width="1" stroke-dasharray="4,6"/>`,
      `<rect x="2" y="${gy - 8}" width="34" height="16" rx="3" fill="rgba(0,0,0,0.72)"/>`,
      `<text x="19" y="${gy + 4}" fill="#cbd5e1" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">${gy}</text>`,
    );
  }

  // 2. Top 2 free zones (dashed cyan-slate)
  freeZones.slice(0, 2).forEach((fz, idx) => {
    svgParts.push(
      `<rect x="${fz.x}" y="${fz.y}" width="${fz.w}" height="${fz.h}" fill="rgba(56,189,248,0.08)" stroke="#7dd3fc" stroke-width="2" stroke-dasharray="8,6" rx="6"/>`,
      `<rect x="${fz.x + 6}" y="${fz.y + 6}" width="114" height="20" rx="4" fill="rgba(15,23,42,0.85)"/>`,
      `<text x="${fz.x + 12}" y="${fz.y + 20}" fill="#7dd3fc" font-family="monospace" font-size="11" font-weight="700">FREE #${idx + 1} (${fz.areaPct}%)</text>`,
    );
  });

  // 3. YouTube duration badge danger zone
  svgParts.push(
    `<rect x="${YOUTUBE_CLOCK_BOX.x}" y="${YOUTUBE_CLOCK_BOX.y}" width="${YOUTUBE_CLOCK_BOX.w}" height="${YOUTUBE_CLOCK_BOX.h}" fill="rgba(239,68,68,0.22)" stroke="#ef4444" stroke-width="2" stroke-dasharray="6,4" rx="4"/>`,
    `<text x="${YOUTUBE_CLOCK_BOX.x + YOUTUBE_CLOCK_BOX.w / 2}" y="${YOUTUBE_CLOCK_BOX.y + 46}" fill="#fecaca" font-family="monospace" font-size="13" font-weight="800" text-anchor="middle">YT CLOCK 14:25</text>`,
  );

  // 4. Every visible foreground layer box + portrait eyeLineY + faceDangerBox
  for (const l of layers) {
    if (!l.visible || l.kind === "background" || l.kind === "arrow") continue;
    const c = colorByKind[l.kind] || "#ffffff";
    const b = l.visibleBox;
    svgParts.push(
      `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${c}" stroke-width="3" rx="4"/>`,
    );

    if (l.landmarks) {
      const f = l.landmarks.faceDangerBox;
      const ey = l.landmarks.eyeLineY;
      svgParts.push(
        `<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" fill="none" stroke="#fb923c" stroke-width="2" stroke-dasharray="5,4" rx="4"/>`,
        `<line x1="${Math.max(0, b.x - 14)}" y1="${ey}" x2="${Math.min(canvasW, b.x + b.w + 14)}" y2="${ey}" stroke="#22d3ee" stroke-width="2" stroke-dasharray="6,4"/>`,
        `<rect x="${Math.min(canvasW - 92, b.x + b.w - 86)}" y="${Math.max(4, ey - 18)}" width="84" height="17" rx="3" fill="rgba(8,51,68,0.88)"/>`,
        `<text x="${Math.min(canvasW - 50, b.x + b.w - 44)}" y="${Math.max(16, ey - 6)}" fill="#67e8f9" font-family="monospace" font-size="10" font-weight="700" text-anchor="middle">EYES y=${ey}</text>`,
      );
    }

    const label = `[z:${l.zIndex}] ${l.id} (${b.w}x${b.h})`;
    const pillW = Math.min(340, Math.max(118, label.length * 7.8 + 16));
    const pillX = Math.max(4, Math.min(canvasW - pillW - 4, b.x + 4));
    const pillY = Math.max(22, b.y + 4);
    svgParts.push(
      `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="22" rx="4" fill="rgba(9,13,22,0.9)" stroke="${c}" stroke-width="1.5"/>`,
      `<text x="${pillX + 8}" y="${pillY + 15}" fill="${c}" font-family="monospace" font-size="12" font-weight="800">${escapeXml(label)}</text>`,
    );
  }

  // 5. Overlap warning boxes
  for (const ov of overlaps) {
    if (ov.severity === "info" || !ov.overlapBox) continue;
    const ob = ov.overlapBox;
    const stroke = ov.severity === "error" ? "#ef4444" : "#f59e0b";
    svgParts.push(
      `<rect x="${ob.x}" y="${ob.y}" width="${ob.w}" height="${ob.h}" fill="${ov.severity === "error" ? "rgba(239,68,68,0.28)" : "rgba(245,158,11,0.24)"}" stroke="${stroke}" stroke-width="3"/>`,
      `<rect x="${ob.x}" y="${Math.max(4, ob.y - 20)}" width="124" height="18" rx="3" fill="${stroke}"/>`,
      `<text x="${ob.x + 62}" y="${Math.max(16, ob.y - 7)}" fill="#ffffff" font-family="monospace" font-size="11" font-weight="800" text-anchor="middle">${escapeXml(ov.type.toUpperCase().slice(0, 16))}</text>`,
    );
  }

  const svg = `<svg width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}" xmlns="http://www.w3.org/2000/svg">${svgParts.join("")}</svg>`;

  await sharp(renderedImagePath)
    .resize(canvasW, canvasH, { fit: "fill" })
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(outPath);

  return true;
}

/**
 * Real 1:1 Chromium + Sharp Spatial Layer Inspector for any Remotion design composition.
 * Measures exact DOM boxes, z-index stacking, Sharp alpha-tight visible pixels, portrait facial
 * landmarks (headBox, faceDangerBox, eyeLineY), pairwise overlaps, free zones, and renders a
 * real Spatial Layer X-Ray Blueprint.
 */
export async function inspectDesignLayers(params: {
  serveUrl: string;
  compositionId: string;
  inputProps?: Record<string, unknown>;
  frame?: number;
  width?: number;
  height?: number;
  mediaDir: string;
  renderedImagePath?: string;
  outXrayPath?: string;
  baseUrl?: string;
  puppeteerInstance?: Awaited<ReturnType<typeof openBrowser>>;
}): Promise<SpatialLayerInspectionResult> {
  const startedAt = Date.now();
  const { serveUrl, compositionId, mediaDir } = params;
  const frame = params.frame ?? 0;

  let localServer: { url: string; close: () => Promise<void> } | null = null;
  let ownBrowser: Awaited<ReturnType<typeof openBrowser>> | null = null;
  let page: any = null;

  try {
    let width = params.width || 1280;
    let height = params.height || 720;
    if (!params.width && !params.height && params.renderedImagePath && fs.existsSync(params.renderedImagePath)) {
      try {
        const meta = await sharp(params.renderedImagePath).metadata();
        if (meta.width && meta.height) {
          width = meta.width;
          height = meta.height;
        }
      } catch {
        // default 1280x720
      }
    }

    let targetUrl = serveUrl;
    if (!/^https?:\/\//i.test(serveUrl)) {
      localServer = await startLocalBundleServer(serveUrl);
      targetUrl = localServer.url;
    }

    const browser = params.puppeteerInstance || (ownBrowser = await openBrowser("chrome"));
    page = await (browser as any).newPage({
      context: () => null,
      logLevel: "error",
      indent: false,
      pageIndex: 98,
      onBrowserLog: undefined,
      onLog: undefined,
    });

    await page.setViewport({ width, height, deviceScaleFactor: 1 });

    const mergedProps = {
      ...(params.inputProps && typeof params.inputProps === "object" ? params.inputProps : {}),
    };
    const serializedProps = JSON.stringify({
      type: "payload",
      payload: JSON.stringify(mergedProps),
    });

    await page.evaluateOnNewDocument(
      (propsStr: string, initialFrame: number) => {
        const w = window as any;
        w.remotion_puppeteerTimeout = 15000;
        w.remotion_isMainTab = true;
        w.remotion_inputProps = propsStr;
        w.remotion_initialFrame = initialFrame;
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
      frame,
    );

    await page.goto({ url: targetUrl, timeout: 20_000 });
    const hasBundleMode = await waitForExpr(page, "typeof window.remotion_setBundleMode === 'function'", 15_000);
    if (!hasBundleMode) {
      throw new Error("Timeout esperando window.remotion_setBundleMode en SpatialLayerInspector");
    }

    await cdpEval(
      page,
      (id: string, props: string, dur: number, fps: number, h: number, w: number) => {
        const win = window as any;
        win.remotion_setBundleMode({
          type: "composition",
          compositionName: id,
          serializedResolvedPropsWithSchema: props,
          compositionDurationInFrames: dur,
          compositionFps: fps,
          compositionHeight: h,
          compositionWidth: w,
          compositionDefaultCodec: "h264",
          compositionDefaultOutName: null,
          compositionDefaultVideoImageFormat: "jpeg",
          compositionDefaultPixelFormat: "yuv420p",
          compositionDefaultProResProfile: null,
          compositionDefaultSampleRate: 48000,
        });
      },
      compositionId,
      serializedProps,
      Math.max(frame + 1, 3),
      30,
      height,
      width,
    );

    await waitForExpr(
      page,
      "window.remotion_renderReady === true || window.remotion_cancelledError !== undefined",
      15_000,
    );

    await cdpEval(
      page,
      (f: number, compId: string) => {
        const w = window as any;
        if (typeof w.remotion_setMediaEnabled === "function") w.remotion_setMediaEnabled(true, false);
        if (typeof w.remotion_setFrame === "function") w.remotion_setFrame(f, compId, 0);
      },
      frame,
      compositionId,
    );

    await waitForExpr(
      page,
      "window.remotion_renderReady === true || window.remotion_cancelledError !== undefined",
      8_000,
    );

    await cdpEval(
      page,
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );

    const rawLayers: RawExtractedLayer[] = await cdpEvalExpr<RawExtractedLayer[]>(
      page,
      `${LAYER_SNAPSHOT_IIFE}(${width}, ${height})`,
    );

    return await analyzeRawLayersToInspection({
      rawLayers,
      compositionId,
      width,
      height,
      mediaDir,
      renderedImagePath: params.renderedImagePath,
      outXrayPath: params.outXrayPath,
      baseUrl: params.baseUrl,
      startedAt,
    });
  } finally {
    try {
      if (page) await page.close();
    } catch {
      // ignore
    }
    try {
      if (ownBrowser) await ownBrowser.close({ silent: true });
    } catch {
      // ignore
    }
    try {
      if (localServer) await localServer.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Pure post-DOM spatial analyzer shared by both cold `inspectDesignLayers` and
 * sub-second Hot-Chromium `renderLiveDesignFast`!
 */
export async function analyzeRawLayersToInspection(params: {
  rawLayers: RawExtractedLayer[];
  compositionId: string;
  width: number;
  height: number;
  mediaDir: string;
  renderedImagePath?: string;
  outXrayPath?: string;
  baseUrl?: string;
  startedAt?: number;
}): Promise<SpatialLayerInspectionResult> {
  const startedAt = params.startedAt ?? Date.now();
  const { rawLayers, compositionId, width, height, mediaDir } = params;
  const canvasArea = Math.max(1, width * height);
  const layers: InspectedLayer[] = [];

  for (const raw of rawLayers || []) {
    const kind = inferLayerKind(raw);
    let visibleBox: BoxRect = { ...raw.domBox };
    let alphaTightened = false;
    let landmarks: PortraitLandmarks | undefined;

    if (raw.imgSrc && raw.imgBox && kind !== "background") {
      const localFile = resolveLocalMediaFile(raw.imgSrc, mediaDir);
      if (localFile) {
        const tight = await computeTightAlphaProjection({
          localPath: localFile,
          imgBox: raw.imgBox,
          objectFit: raw.imgObjectFit,
          objectPosition: raw.imgObjectPosition,
          isFlippedX: raw.isFlippedX,
          canvasW: width,
          canvasH: height,
          computePortraitLandmarks: kind === "subject",
        });
        if (tight) {
          visibleBox = tight.visibleBox;
          alphaTightened = true;
          landmarks = tight.landmarks;
        }
      }
    }

    if (kind === "subject" && !landmarks && visibleBox.h >= 80) {
      landmarks = estimateFallbackPortraitLandmarks(visibleBox);
    }

    const areaPct = Number((((visibleBox.w * visibleBox.h) / canvasArea) * 100).toFixed(1));
    layers.push({
      id: raw.id,
      kind,
      zIndex: raw.zIndex,
      paintOrder: raw.paintOrder,
      visible: raw.visible,
      domBox: raw.domBox,
      visibleBox,
      center: {
        x: Math.round(visibleBox.x + visibleBox.w / 2),
        y: Math.round(visibleBox.y + visibleBox.h / 2),
      },
      areaPct,
      ...(raw.textPreview ? { textPreview: raw.textPreview } : {}),
      ...(raw.imgSrc ? { imgSrc: raw.imgSrc } : {}),
      ...(alphaTightened ? { alphaTightened } : {}),
      ...(landmarks ? { landmarks } : {}),
    });
  }

  const overlaps = analyzeSpatialOverlaps(layers, width, height);
  const freeZones = findFreeZones(layers, width, height, 4);
  const errorCount = overlaps.filter((o) => o.severity === "error").length;
  const warningCount = overlaps.filter((o) => o.severity === "warning").length;

  let xrayImagePath: string | undefined;
  let xrayImageUrl: string | undefined;
  if (params.renderedImagePath && params.outXrayPath && fs.existsSync(params.renderedImagePath)) {
    const ok = await renderSpatialXRayBlueprint({
      renderedImagePath: params.renderedImagePath,
      outPath: params.outXrayPath,
      layers,
      overlaps,
      freeZones,
      canvasW: width,
      canvasH: height,
    });
    if (ok) {
      xrayImagePath = params.outXrayPath;
      if (params.baseUrl) {
        xrayImageUrl = `${params.baseUrl.replace(/\/$/, "")}/media/designs/${encodeURIComponent(path.basename(params.outXrayPath))}`;
      }
    }
  }

  const layerLines = layers
    .filter((l) => l.kind !== "background")
    .map(
      (l) =>
        `- [${l.id}] (${l.kind}, z:${l.zIndex}${l.visible ? "" : ", HIDDEN"}): box=(${l.visibleBox.x},${l.visibleBox.y} ${l.visibleBox.w}x${l.visibleBox.h})${
          l.landmarks ? ` eyesY=${l.landmarks.eyeLineY}` : ""
        }${l.textPreview ? ` text="${l.textPreview.slice(0, 32)}"` : ""}`,
    );
  const issueLines = overlaps
    .filter((o) => o.severity !== "info")
    .map((o) => `- [${o.severity.toUpperCase()}] ${o.message}`);
  const freeLines = freeZones
    .slice(0, 2)
    .map((fz, i) => `- Libre #${i + 1} (${fz.region}): x=${fz.x}, y=${fz.y}, ${fz.w}x${fz.h} (${fz.areaPct}%)`);

  const summaryText = [
    `Capas medidas (${layers.length} total, ${errorCount} errores, ${warningCount} alertas):`,
    ...layerLines,
    ...(issueLines.length > 0 ? ["Colisiones / Desalineaciones:", ...issueLines] : ["Sin colisiones espaciales críticas."]),
    ...(freeLines.length > 0 ? ["Espacios libres:", ...freeLines] : []),
  ].join("\n");

  return {
    compositionId,
    canvas: { width, height },
    elapsedMs: Date.now() - startedAt,
    layers,
    overlaps,
    freeZones,
    errorCount,
    warningCount,
    passedSpatialCheck: errorCount === 0,
    ...(xrayImagePath ? { xrayImagePath } : {}),
    ...(xrayImageUrl ? { xrayImageUrl } : {}),
    summaryText,
  };
}
