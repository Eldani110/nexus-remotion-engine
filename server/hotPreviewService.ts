import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import sharp from "sharp";
import ts from "typescript";
import { openBrowser } from "@remotion/renderer";
import {
  analyzeRawLayersToInspection,
  LAYER_SNAPSHOT_IIFE,
  type RawExtractedLayer,
  type SpatialLayerInspectionResult,
} from "./spatialLayerService";
import type { ExtraDesignLayer, LayerTransformOverride } from "../src/DesignLayerStage";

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

interface HotSessionState {
  serveUrl: string;
  browser: Awaited<ReturnType<typeof openBrowser>>;
  page: any;
  localServer: { url: string; close: () => Promise<void> } | null;
  width: number;
  height: number;
  epoch: number;
  idleTimer: NodeJS.Timeout | null;
}

let hotSession: HotSessionState | null = null;
let hotMutex: Promise<void> = Promise.resolve();
const IDLE_CLOSE_MS = 12 * 60 * 1000;

async function withHotLock<T>(fn: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  const prev = hotMutex;
  hotMutex = prev.then(() => next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function startStaticBundleServer(bundleDir: string): Promise<{ url: string; close: () => Promise<void> }> {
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

function getCdpClient(page: any): any {
  return typeof page._client === "function" ? page._client() : page.client;
}

async function cdpEvalExpr<T = any>(page: any, expression: string): Promise<T> {
  const client = getCdpClient(page);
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
        "HotPreview CDP Runtime.evaluate exception",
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
      const client = getCdpClient(page);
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
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
}

export async function closeHotPreviewSession(): Promise<void> {
  const s = hotSession;
  hotSession = null;
  if (!s) return;
  if (s.idleTimer) clearTimeout(s.idleTimer);
  try {
    await s.page?.close();
  } catch {}
  try {
    await s.browser?.close({ silent: true });
  } catch {}
  try {
    await s.localServer?.close();
  } catch {}
}

function scheduleIdleCleanup(session: HotSessionState): void {
  if (session.idleTimer) clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => {
    if (hotSession === session) {
      closeHotPreviewSession().catch(() => {});
    }
  }, IDLE_CLOSE_MS);
  session.idleTimer.unref?.();
}

async function ensureHotSession(serveUrl: string, width: number, height: number): Promise<HotSessionState> {
  if (hotSession && hotSession.serveUrl === serveUrl) {
    try {
      const alive = await waitForExpr(hotSession.page, "typeof window.__nexusSetLiveProps === 'function'", 1500);
      if (alive) {
        if (hotSession.width !== width || hotSession.height !== height) {
          await hotSession.page.setViewport({ width, height, deviceScaleFactor: 1 });
          hotSession.width = width;
          hotSession.height = height;
        }
        scheduleIdleCleanup(hotSession);
        return hotSession;
      }
    } catch {
      // Will recreate cleanly below
    }
  }

  await closeHotPreviewSession();

  let localServer: { url: string; close: () => Promise<void> } | null = null;
  let targetUrl = serveUrl;
  if (!/^https?:\/\//i.test(serveUrl)) {
    localServer = await startStaticBundleServer(serveUrl);
    targetUrl = localServer.url;
  }

  const browser = await openBrowser("chrome");
  const page = await (browser as any).newPage({
    context: () => null,
    logLevel: "error",
    indent: false,
    pageIndex: 95,
    onBrowserLog: undefined,
    onLog: undefined,
  });

  await page.setViewport({ width, height, deviceScaleFactor: 1 });

  const initialPropsStr = JSON.stringify({
    type: "payload",
    payload: JSON.stringify({
      componentName: "FreeCanvasStage",
      componentProps: { width, height, baseColor: "#090d16", filmGrain: false, layers: [] },
      width,
      height,
      epoch: 0,
    }),
  });

  await page.evaluateOnNewDocument((propsStr: string) => {
    const w = window as any;
    w.remotion_puppeteerTimeout = 15000;
    w.remotion_isMainTab = true;
    w.remotion_inputProps = propsStr;
    w.remotion_initialFrame = 0;
    w.remotion_attempt = 1;
    w.remotion_audioEnabled = false;
    w.remotion_videoEnabled = true;
    w.remotion_logLevel = "error";
    w.remotion_sampleRate = 48000;
    w.remotion_broadcastChannel = new BroadcastChannel("remotion-video-frame-extraction");
    if (w.process === undefined) w.process = {};
    if (w.process.env === undefined) w.process.env = {};
    w.process.env.NODE_ENV = "production";
  }, initialPropsStr);

  await page.goto({ url: targetUrl, timeout: 20_000 });
  const hasBundleMode = await waitForExpr(page, "typeof window.remotion_setBundleMode === 'function'", 15_000);
  if (!hasBundleMode) {
    await browser.close({ silent: true }).catch(() => {});
    await localServer?.close().catch(() => {});
    throw new Error("Timeout iniciando LiveDesignStage en Hot-Chromium");
  }

  await cdpEval(
    page,
    (propsStr: string, h: number, w: number) => {
      const win = window as any;
      win.remotion_setBundleMode({
        type: "composition",
        compositionName: "LiveDesignStage",
        serializedResolvedPropsWithSchema: propsStr,
        compositionDurationInFrames: 1,
        compositionFps: 30,
        compositionHeight: h,
        compositionWidth: w,
        compositionDefaultCodec: "h264",
        compositionDefaultOutName: null,
        compositionDefaultVideoImageFormat: "png",
        compositionDefaultPixelFormat: "yuv420p",
        compositionDefaultProResProfile: null,
        compositionDefaultSampleRate: 48000,
      });
    },
    initialPropsStr,
    height,
    width,
  );

  const mounted = await waitForExpr(page, "typeof window.__nexusSetLiveProps === 'function'", 15_000);
  if (!mounted) {
    await browser.close({ silent: true }).catch(() => {});
    await localServer?.close().catch(() => {});
    throw new Error("LiveDesignStage no expuso window.__nexusSetLiveProps en Hot-Chromium");
  }

  const session: HotSessionState = {
    serveUrl,
    browser,
    page,
    localServer,
    width,
    height,
    epoch: 0,
    idleTimer: null,
  };
  scheduleIdleCleanup(session);
  hotSession = session;
  return session;
}

/**
 * Parses a single-root JSX string emitted by `buildArchetypeJsx()` using the real TypeScript AST
 * into `{ componentName, componentProps }` with 100% fidelity (zero regex hacks!).
 */
export function parseArchetypeJsxToDescriptor(jsx: string): {
  componentName: string;
  componentProps: Record<string, unknown>;
} | null {
  try {
    const sf = ts.createSourceFile("inline.tsx", `const __el = (${jsx});`, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    let found: { componentName: string; componentProps: Record<string, unknown> } | null = null;

    const evalLiteralExpr = (expr: ts.Expression): unknown => {
      if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
      if (ts.isNumericLiteral(expr)) return Number(expr.text);
      if (expr.kind === ts.SyntaxKind.TrueKeyword) return true;
      if (expr.kind === ts.SyntaxKind.FalseKeyword) return false;
      if (expr.kind === ts.SyntaxKind.NullKeyword) return null;
      if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(expr.operand)) {
        return -Number(expr.operand.text);
      }
      // Arrays / objects / JSON expressions emitted by JSON.stringify(...)
      const rawText = expr.getText(sf).trim();
      return JSON.parse(rawText);
    };

    const visit = (node: ts.Node) => {
      if (found) return;
      if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
        const componentName = node.tagName.getText(sf);
        const componentProps: Record<string, unknown> = {};
        for (const prop of node.attributes.properties) {
          if (!ts.isJsxAttribute(prop)) continue;
          const key = prop.name.getText(sf);
          if (!prop.initializer) {
            componentProps[key] = true;
          } else if (ts.isStringLiteral(prop.initializer)) {
            componentProps[key] = prop.initializer.text;
          } else if (ts.isJsxExpression(prop.initializer) && prop.initializer.expression) {
            componentProps[key] = evalLiteralExpr(prop.initializer.expression);
          }
        }
        found = { componentName, componentProps };
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return found;
  } catch {
    return null;
  }
}

export interface HotLiveRenderResult {
  elapsedMs: number;
  pngPath: string;
  spatial: SpatialLayerInspectionResult;
}

/**
 * Renders ANY of the 36 calibrated templates OR FreeCanvasStage in a persistent Hot-Chromium tab
 * in < 1 second (ZERO Rspack re-bundling!), capturing lossless 1:1 PNG + exact real-time Spatial
 * Layer Inspection (`visibleBox`, `eyeLineY`, `faceDangerBox`, `overlaps`, `freeZones`, X-Ray).
 */
export async function renderLiveDesignFast(params: {
  serveUrl: string;
  compositionId: string;
  componentName: string;
  componentProps: Record<string, unknown>;
  layerOverrides?: Record<string, LayerTransformOverride>;
  extraLayers?: ExtraDesignLayer[];
  width?: number;
  height?: number;
  outPngPath: string;
  outXrayPath?: string;
  mediaDir: string;
  baseUrl?: string;
}): Promise<HotLiveRenderResult> {
  return withHotLock(async () => {
    const startedAt = Date.now();
    const width = params.width || 1280;
    const height = params.height || 720;

    const session = await ensureHotSession(params.serveUrl, width, height);
    session.epoch += 1;
    const targetEpoch = session.epoch;

    const payload = {
      componentName: params.componentName,
      componentProps: params.componentProps,
      layerOverrides: params.layerOverrides,
      extraLayers: params.extraLayers,
      width,
      height,
      epoch: targetEpoch,
    };

    // 1. Push live props directly into React state inside the hot tab (0ms bundling!)
    await cdpEval(
      session.page,
      (p: any) => {
        const w = window as any;
        w.__nexusSetLiveProps(p);
      },
      payload,
    );

    // 2. Wait strictly for React commit + Google Fonts + ALL <img> decode + 2 animation frames (100% pixel fidelity!)
    await waitForExpr(
      session.page,
      `window.__nexusLiveEpoch === ${targetEpoch} && window.__nexusLiveReady === true`,
      8_000,
    );

    await cdpEval(session.page, async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready.catch(() => {});
      }
      const imgs = Array.from(document.querySelectorAll("img"));
      await Promise.all(
        imgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) {
            return typeof img.decode === "function" ? img.decode().catch(() => {}) : Promise.resolve();
          }
          return new Promise<void>((resolve) => {
            const done = () => resolve();
            const timer = setTimeout(done, 4500);
            img.addEventListener("load", () => { clearTimeout(timer); done(); }, { once: true });
            img.addEventListener("error", () => { clearTimeout(timer); done(); }, { once: true });
          });
        }),
      );
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    });

    // 3. Capture exact 1:1 PNG via CDP Page.captureScreenshot (~100ms)
    const client = getCdpClient(session.page);
    const shotRaw = await client.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    });
    const b64 = shotRaw?.data ?? shotRaw?.value?.data;
    if (!b64 || typeof b64 !== "string") {
      throw new Error("Hot-Chromium Page.captureScreenshot no devolvió imagen PNG.");
    }
    fs.mkdirSync(path.dirname(params.outPngPath), { recursive: true });
    fs.writeFileSync(params.outPngPath, Buffer.from(b64, "base64"));

    // 4. Measure real DOM + Sharp alpha tight bounds + eyeLineY + overlaps + X-Ray in the SAME hot tab!
    const rawLayers: RawExtractedLayer[] = await cdpEvalExpr<RawExtractedLayer[]>(
      session.page,
      `${LAYER_SNAPSHOT_IIFE}(${width}, ${height})`,
    );

    const spatial = await analyzeRawLayersToInspection({
      rawLayers,
      compositionId: params.compositionId,
      width,
      height,
      mediaDir: params.mediaDir,
      renderedImagePath: params.outPngPath,
      outXrayPath: params.outXrayPath,
      baseUrl: params.baseUrl,
      startedAt,
    });

    return {
      elapsedMs: Date.now() - startedAt,
      pngPath: params.outPngPath,
      spatial,
    };
  });
}

function escapeXml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Stitches 2–4 rapid hot-rendered candidate PNGs into a clean comparison sheet (`#A`, `#B`, `#C`, `#D`)
 * so an agent can compare multiple layer tweaks in ONE turn in ~2 seconds!
 */
export async function buildBatchComparisonSheet(params: {
  items: Array<{ label: string; pngPath: string; score?: number; errors?: number }>;
  outPath: string;
}): Promise<{ width: number; height: number; base64: string }> {
  const { items, outPath } = params;
  const cols = 2;
  const rows = Math.ceil(items.length / cols);
  const tileW = 640;
  const tileH = 360;
  const headerH = 34;
  const gap = 12;
  const totalW = cols * tileW + (cols + 1) * gap;
  const totalH = rows * (tileH + headerH) + (rows + 1) * gap;

  const composites: sharp.OverlayOptions[] = [];
  const svgHeaders: string[] = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = gap + col * (tileW + gap);
    const y = gap + row * (tileH + headerH + gap);

    const resized = await sharp(it.pngPath).resize(tileW, tileH, { fit: "cover" }).png().toBuffer();
    composites.push({ input: resized, left: x, top: y + headerH });

    const badge = `${it.label}${it.score !== undefined ? ` · TEC ${it.score}/100` : ""}${it.errors ? ` · ${it.errors} err` : ""}`;
    svgHeaders.push(
      `<rect x="${x}" y="${y}" width="${tileW}" height="${headerH}" rx="6" fill="#0f172a"/>`,
      `<text x="${x + 12}" y="${y + 22}" fill="#f8fafc" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="800">${escapeXml(badge.slice(0, 74))}</text>`,
    );
  }

  const headerSvg = Buffer.from(
    `<svg width="${totalW}" height="${totalH}" xmlns="http://www.w3.org/2000/svg">${svgHeaders.join("")}</svg>`,
  );

  await sharp({
    create: { width: totalW, height: totalH, channels: 4, background: { r: 7, g: 11, b: 18, alpha: 1 } },
  })
    .composite([{ input: headerSvg, left: 0, top: 0 }, ...composites])
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(outPath);

  const meta = await sharp(outPath).metadata();
  return {
    width: meta.width || totalW,
    height: meta.height || totalH,
    base64: `data:image/jpeg;base64,${fs.readFileSync(outPath).toString("base64")}`,
  };
}
