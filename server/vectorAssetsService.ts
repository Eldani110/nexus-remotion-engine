import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

export type VectorStyleFilter = "all" | "color" | "duotone" | "logos" | "outline";

export interface VectorSearchItem {
  index: number;
  id: string; // e.g. "fluent-emoji-flat:high-voltage" or "solar:document-text-bold-duotone"
  prefix: string;
  name: string;
  style: string;
  previewSvgUrl: string;
}

const PREFIXES_BY_STYLE: Record<Exclude<VectorStyleFilter, "all">, string[]> = {
  color: [
    "fluent-emoji-flat",
    "fluent-emoji",
    "flat-color-icons",
    "noto",
    "twemoji",
    "meteocons",
    "vscode-icons",
    "circle-flags",
    "logos",
  ],
  duotone: ["solar", "ph", "iconamoon", "duo-icons", "uim"],
  logos: ["logos", "simple-icons", "skill-icons", "devicon"],
  outline: ["lucide", "tabler", "heroicons", "ri", "mdi"],
};

export function getVectorsDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "vectors");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getLottieDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "lottie");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sanitizeSlug(raw: string, maxLen = 48): string {
  const clean = String(raw || "asset")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen);
  return clean || "asset";
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function fetchIconifySearchIds(query: string, limit: number, prefixes?: string[]): Promise<string[]> {
  const params = new URLSearchParams({
    query: query.trim(),
    limit: String(Math.max(1, Math.min(48, limit))),
  });
  if (prefixes && prefixes.length > 0) {
    params.set("prefixes", prefixes.join(","));
  }
  const resp = await fetch(`https://api.iconify.design/search?${params.toString()}`, {
    headers: { Accept: "application/json", "User-Agent": "Nexus-Remotion-Engine/1.4.0" },
  });
  if (!resp.ok) {
    throw new Error(`Iconify search HTTP ${resp.status}`);
  }
  const data: any = await resp.json();
  return Array.isArray(data?.icons) ? data.icons.map(String) : [];
}

async function downloadIconifySvg(iconId: string, color?: string): Promise<string> {
  const clean = String(iconId || "").trim();
  const [prefix, ...rest] = clean.split(":");
  const name = rest.join(":");
  if (!prefix || !name) {
    throw new Error(`ID de vector inválido: "${iconId}". Debe tener formato "prefix:name" (ej. "solar:bolt-bold-duotone").`);
  }
  const url = new URL(`https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`);
  url.searchParams.set("height", "256");
  if (color && color.trim()) {
    url.searchParams.set("color", color.trim());
  }
  const resp = await fetch(url.toString(), {
    headers: { "User-Agent": "Nexus-Remotion-Engine/1.4.0" },
  });
  if (!resp.ok) {
    throw new Error(`No se pudo descargar SVG "${iconId}" (HTTP ${resp.status})`);
  }
  const svg = await resp.text();
  if (!svg.includes("<svg")) {
    throw new Error(`Respuesta inválida para vector "${iconId}"`);
  }
  return svg;
}

async function buildVectorContactSheet(
  items: VectorSearchItem[],
  svgMap: Map<string, string>,
  headerTitle: string,
): Promise<string | undefined> {
  if (items.length === 0) return undefined;
  const cols = Math.min(4, items.length);
  const rows = Math.ceil(items.length / cols);
  const cellW = 240;
  const cellH = 210;
  const pad = 14;
  const topBar = 44;
  const W = cols * cellW + (cols + 1) * pad;
  const H = topBar + rows * cellH + (rows + 1) * pad;

  const composites: sharp.OverlayOptions[] = [];

  // Header & card backgrounds SVG
  const bgCards: string[] = [
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#0b1020" />`,
    `<text x="${pad}" y="29" fill="#e2e8f0" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="700">${escapeXml(headerTitle)}</text>`,
  ];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + pad);
    const y = topBar + pad + row * (cellH + pad);
    const numLabel = `#${String(item.index).padStart(2, "0")}`;
    const shortId = item.id.length > 28 ? `${item.id.slice(0, 27)}…` : item.id;

    bgCards.push(
      `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="12" fill="#131c31" stroke="#253453" stroke-width="1.5" />`,
      `<rect x="${x + 10}" y="${y + 10}" width="44" height="22" rx="6" fill="#2563eb" />`,
      `<text x="${x + 32}" y="${y + 25}" text-anchor="middle" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="700">${numLabel}</text>`,
      `<text x="${x + cellW / 2}" y="${y + cellH - 14}" text-anchor="middle" fill="#cbd5e1" font-family="DejaVu Sans, Arial, sans-serif" font-size="11.5">${escapeXml(shortId)}</text>`,
    );

    const svgStr = svgMap.get(item.id);
    if (svgStr) {
      try {
        // Ensure monochrome currentColor renders brightly on dark preview sheet
        const previewSvg = svgStr.replace(/currentColor/g, "#38bdf8");
        const pngBuf = await sharp(Buffer.from(previewSvg, "utf-8"), { density: 180 })
          .resize(112, 112, { fit: "inside", withoutEnlargement: false })
          .png()
          .toBuffer();
        const meta = await sharp(pngBuf).metadata();
        const iw = meta.width || 112;
        const ih = meta.height || 112;
        composites.push({
          input: pngBuf,
          left: Math.round(x + (cellW - iw) / 2),
          top: Math.round(y + 42 + (128 - ih) / 2),
        });
      } catch {
        // Skip unrasterizable icon in preview
      }
    }
  }

  const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${bgCards.join("")}</svg>`;
  const sheetBuf = await sharp(Buffer.from(baseSvg, "utf-8"))
    .composite(composites)
    .jpeg({ quality: 84 })
    .toBuffer();

  return `data:image/jpeg;base64,${sheetBuf.toString("base64")}`;
}

/**
 * Searches 200,000+ professional SVG vectors on Iconify (color, duotone, logos, outline)
 * and renders a Visual Contact Sheet (#01..#12) for the agent's multimodal vision.
 */
export async function searchIconifyVectors(params: {
  query: string;
  style?: VectorStyleFilter;
  limit?: number;
  withPreviewSheet?: boolean;
}) {
  const query = String(params.query || "").trim();
  if (!query) {
    throw new Error("Debes proporcionar 'query' en inglés o español (preferible inglés, ej. 'house', 'electricity', 'contract', 'money', 'rocket').");
  }
  const style: VectorStyleFilter =
    params.style === "color" ||
    params.style === "duotone" ||
    params.style === "logos" ||
    params.style === "outline"
      ? params.style
      : "all";
  const limit = Math.max(1, Math.min(12, Number(params.limit || 12)));

  let iconIds: string[] = [];
  if (style === "all") {
    const [colorIds, duotoneIds] = await Promise.all([
      fetchIconifySearchIds(query, Math.ceil(limit * 0.65), PREFIXES_BY_STYLE.color).catch(() => []),
      fetchIconifySearchIds(query, Math.ceil(limit * 0.5), PREFIXES_BY_STYLE.duotone).catch(() => []),
    ]);
    iconIds = Array.from(new Set([...colorIds, ...duotoneIds])).slice(0, limit);
    if (iconIds.length < Math.min(6, limit)) {
      const broad = await fetchIconifySearchIds(query, limit).catch(() => []);
      iconIds = Array.from(new Set([...iconIds, ...broad])).slice(0, limit);
    }
  } else {
    iconIds = await fetchIconifySearchIds(query, limit, PREFIXES_BY_STYLE[style]);
    if (iconIds.length === 0) {
      iconIds = await fetchIconifySearchIds(query, limit);
    }
  }

  const items: VectorSearchItem[] = iconIds.map((id, idx) => {
    const [prefix, ...rest] = id.split(":");
    const name = rest.join(":");
    return {
      index: idx + 1,
      id,
      prefix,
      name,
      style: PREFIXES_BY_STYLE.color.includes(prefix)
        ? "color"
        : PREFIXES_BY_STYLE.duotone.includes(prefix)
          ? "duotone"
          : PREFIXES_BY_STYLE.logos.includes(prefix)
            ? "logo"
            : "outline",
      previewSvgUrl: `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg?height=256`,
    };
  });

  let contactSheetBase64: string | undefined;
  if (params.withPreviewSheet !== false && items.length > 0) {
    const svgMap = new Map<string, string>();
    await Promise.all(
      items.map(async (it) => {
        try {
          const svg = await downloadIconifySvg(it.id);
          svgMap.set(it.id, svg);
        } catch {}
      }),
    );
    contactSheetBase64 = await buildVectorContactSheet(
      items,
      svgMap,
      `Vectores Iconify ("${query}" · ${style}) — Elige con select_vector { id }`,
    );
  }

  return {
    ok: true,
    query,
    style,
    count: items.length,
    items,
    ...(contactSheetBase64
      ? {
          base64: contactSheetBase64,
          label: `Hoja Visual de Vectores Iconify ("${query}" · #01..#${String(items.length).padStart(2, "0")})`,
        }
      : {}),
  };
}

/**
 * Downloads an Iconify SVG vector, optionally tints monochrome icons, rasterizes a crisp 512px transparent PNG,
 * and saves both SVG and PNG in MEDIA_DIR/vectors/ for instant use in Remotion.
 */
export async function selectIconifyVector(params: {
  id: string;
  color?: string;
  size?: number;
  mediaDir: string;
  baseUrl: string;
}) {
  const iconId = String(params.id || "").trim();
  const color = typeof params.color === "string" && params.color.trim() ? params.color.trim() : undefined;
  const size = Math.max(128, Math.min(1024, Number(params.size || 512)));
  const svgContent = await downloadIconifySvg(iconId, color);

  const vecDir = getVectorsDir(params.mediaDir);
  const colorTag = color ? `_${sanitizeSlug(color, 12)}` : "";
  const stem = `vec_${sanitizeSlug(iconId, 52)}${colorTag}`;
  const svgFileName = `${stem}.svg`;
  const pngFileName = `${stem}.png`;
  const svgPath = path.join(vecDir, svgFileName);
  const pngPath = path.join(vecDir, pngFileName);

  const finalSvg = color ? svgContent.replace(/currentColor/g, color) : svgContent;
  fs.writeFileSync(svgPath, finalSvg, "utf-8");

  await sharp(Buffer.from(finalSvg, "utf-8"), { density: 300 })
    .resize(size, size, { fit: "inside", withoutEnlargement: false })
    .png()
    .toFile(pngPath);

  const svgUrl = `${params.baseUrl}/media/vectors/${encodeURIComponent(svgFileName)}`;
  const pngUrl = `${params.baseUrl}/media/vectors/${encodeURIComponent(pngFileName)}`;

  return {
    ok: true,
    id: iconId,
    svgFileName,
    pngFileName,
    relativePath: `vectors/${pngFileName}`,
    url: pngUrl,
    pngUrl,
    svgUrl,
    size,
    note: "Vector profesional descargado con fondo transparente. Úsalo con <Img src={url} /> o <VectorShowcase src={url} /> en MotionGraphicsKit.",
  };
}

/**
 * Searches transparent vector illustrations on Pixabay (image_type=vector|illustration) + local vectors vault.
 */
export async function searchVectorIllustrations(params: {
  query: string;
  limit?: number;
  mediaDir: string;
  baseUrl: string;
}) {
  const query = String(params.query || "").trim();
  if (!query) {
    throw new Error("Debes proporcionar 'query' para buscar ilustraciones vectoriales.");
  }
  const limit = Math.max(1, Math.min(9, Number(params.limit || 9)));
  const pixabayKey = String(process.env.PIXABAY_API_KEY || "").trim();

  const candidates: Array<{
    index: number;
    source: string;
    title: string;
    previewUrl: string;
    downloadUrl: string;
    width?: number;
    height?: number;
  }> = [];

  if (pixabayKey) {
    const qs = new URLSearchParams({
      key: pixabayKey,
      q: query,
      image_type: "vector",
      safesearch: "true",
      per_page: String(Math.min(20, limit * 2)),
    });
    try {
      const resp = await fetch(`https://pixabay.com/api/?${qs.toString()}`);
      if (resp.ok) {
        const data: any = await resp.json();
        const hits = Array.isArray(data?.hits) ? data.hits : [];
        for (const h of hits.slice(0, limit)) {
          candidates.push({
            index: candidates.length + 1,
            source: "pixabay_vector",
            title: String(h.tags || query),
            previewUrl: String(h.webformatURL || h.previewURL || ""),
            downloadUrl: String(h.largeImageURL || h.webformatURL || ""),
            width: Number(h.imageWidth) || undefined,
            height: Number(h.imageHeight) || undefined,
          });
        }
      }
    } catch {}
  }

  // Fallback to Iconify color vectors if Pixabay key is missing or returned 0
  if (candidates.length === 0) {
    const iconifyFallback = await searchIconifyVectors({
      query,
      style: "color",
      limit,
      withPreviewSheet: true,
    });
    return {
      ...iconifyFallback,
      fallbackUsed: "iconify_color",
      note: pixabayKey
        ? "Sin resultados en Pixabay Vectors para esa búsqueda; mostrando vectores multicolor de Iconify."
        : "PIXABAY_API_KEY no configurada; mostrando vectores multicolor de Iconify (200k+ gratis sin API key).",
    };
  }

  // Build visual contact sheet from Pixabay vector previews
  const cols = Math.min(3, candidates.length);
  const rows = Math.ceil(candidates.length / cols);
  const cellW = 280;
  const cellH = 220;
  const pad = 14;
  const topBar = 44;
  const W = cols * cellW + (cols + 1) * pad;
  const H = topBar + rows * cellH + (rows + 1) * pad;

  const bgCards: string[] = [
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#0b1020" />`,
    `<text x="${pad}" y="29" fill="#e2e8f0" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="700">Ilustraciones Vectoriales ("${escapeXml(query)}")</text>`,
  ];
  const composites: sharp.OverlayOptions[] = [];

  await Promise.all(
    candidates.map(async (item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = pad + col * (cellW + pad);
      const y = topBar + pad + row * (cellH + pad);
      const numLabel = `#${String(item.index).padStart(2, "0")}`;
      const shortTitle = item.title.length > 32 ? `${item.title.slice(0, 31)}…` : item.title;

      bgCards.push(
        `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="12" fill="#131c31" stroke="#253453" stroke-width="1.5" />`,
        `<rect x="${x + 10}" y="${y + 10}" width="44" height="22" rx="6" fill="#10b981" />`,
        `<text x="${x + 32}" y="${y + 25}" text-anchor="middle" fill="#052e16" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="700">${numLabel}</text>`,
        `<text x="${x + cellW / 2}" y="${y + cellH - 12}" text-anchor="middle" fill="#cbd5e1" font-family="DejaVu Sans, Arial, sans-serif" font-size="11">${escapeXml(shortTitle)}</text>`,
      );

      try {
        const imgResp = await fetch(item.previewUrl);
        if (!imgResp.ok) return;
        const buf = Buffer.from(await imgResp.arrayBuffer());
        const thumb = await sharp(buf)
          .resize(cellW - 28, cellH - 64, { fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer();
        const meta = await sharp(thumb).metadata();
        composites.push({
          input: thumb,
          left: Math.round(x + (cellW - (meta.width || 120)) / 2),
          top: Math.round(y + 38 + (cellH - 64 - (meta.height || 100)) / 2),
        });
      } catch {}
    }),
  );

  const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${bgCards.join("")}</svg>`;
  const sheetBuf = await sharp(Buffer.from(baseSvg, "utf-8"))
    .composite(composites)
    .jpeg({ quality: 84 })
    .toBuffer();

  return {
    ok: true,
    query,
    count: candidates.length,
    items: candidates,
    base64: `data:image/jpeg;base64,${sheetBuf.toString("base64")}`,
    label: `Hoja Visual de Ilustraciones Vectoriales ("${query}")`,
  };
}

/**
 * Downloads a vector illustration image URL into MEDIA_DIR/vectors/ for fast local use in Remotion.
 */
export async function downloadVectorIllustration(params: {
  url: string;
  name?: string;
  mediaDir: string;
  baseUrl: string;
}) {
  const url = String(params.url || "").trim();
  if (!/^https?:\/\//i.test(url)) {
    throw new Error("Debes proporcionar una URL HTTP/HTTPS válida de ilustración.");
  }
  const resp = await fetch(url, { headers: { "User-Agent": "Nexus-Remotion-Engine/1.4.0" } });
  if (!resp.ok) {
    throw new Error(`No se pudo descargar la ilustración (HTTP ${resp.status}).`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  const vecDir = getVectorsDir(params.mediaDir);
  const fileName = `illus_${sanitizeSlug(params.name || "vector", 38)}_${Date.now()}.png`;
  const outPath = path.join(vecDir, fileName);

  const meta = await sharp(buf).png().toFile(outPath);
  const publicUrl = `${params.baseUrl}/media/vectors/${encodeURIComponent(fileName)}`;

  return {
    ok: true,
    fileName,
    relativePath: `vectors/${fileName}`,
    url: publicUrl,
    width: meta.width,
    height: meta.height,
    sizeBytes: meta.size,
  };
}

/**
 * Imports and validates a Lottie JSON animation (After Effects Bodymovin JSON) into MEDIA_DIR/lottie/.
 */
export async function importLottieAnimation(params: {
  url?: string;
  json?: Record<string, unknown> | string;
  name?: string;
  mediaDir: string;
  baseUrl: string;
}) {
  let rawJsonStr = "";
  if (params.url && /^https?:\/\//i.test(params.url.trim())) {
    const resp = await fetch(params.url.trim(), {
      headers: { Accept: "application/json", "User-Agent": "Nexus-Remotion-Engine/1.4.0" },
    });
    if (!resp.ok) {
      throw new Error(`No se pudo descargar el archivo Lottie JSON (HTTP ${resp.status}).`);
    }
    rawJsonStr = await resp.text();
  } else if (typeof params.json === "string") {
    rawJsonStr = params.json;
  } else if (params.json && typeof params.json === "object") {
    rawJsonStr = JSON.stringify(params.json);
  } else {
    throw new Error("Debes proporcionar 'url' de un Lottie .json o el objeto 'json'.");
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawJsonStr);
  } catch {
    throw new Error("El archivo proporcionado no es un JSON válido de Lottie.");
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.layers) || parsed.fr === undefined) {
    throw new Error("El JSON no corresponde a una animación Lottie válida (faltan campos 'layers' o 'fr').");
  }

  const lottieDir = getLottieDir(params.mediaDir);
  const stem = sanitizeSlug(params.name || parsed.nm || "lottie_anim", 44);
  const fileName = `${stem}_${Date.now()}.json`;
  const outPath = path.join(lottieDir, fileName);
  fs.writeFileSync(outPath, JSON.stringify(parsed), "utf-8");

  const fps = Number(parsed.fr) || 30;
  const ip = Number(parsed.ip) || 0;
  const op = Number(parsed.op) || fps * 3;
  const durationSec = Number(((op - ip) / fps).toFixed(2));

  return {
    ok: true,
    fileName,
    relativePath: `lottie/${fileName}`,
    url: `${params.baseUrl}/media/lottie/${encodeURIComponent(fileName)}`,
    width: Number(parsed.w) || 512,
    height: Number(parsed.h) || 512,
    fps,
    durationSec,
    layersCount: parsed.layers.length,
    note: "Animación Lottie importada. Úsala en tu composición con <MotionLottie src={url} /> desde '../MotionGraphicsKit'.",
  };
}

export function listLocalLottieAnimations(mediaDir: string, baseUrl: string) {
  const dir = getLottieDir(mediaDir);
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && !f.startsWith("."))
    .map((fileName) => {
      const fullPath = path.join(dir, fileName);
      const stat = fs.statSync(fullPath);
      return {
        fileName,
        relativePath: `lottie/${fileName}`,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        url: `${baseUrl}/media/lottie/${encodeURIComponent(fileName)}`,
      };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));

  return {
    ok: true,
    directory: dir,
    count: files.length,
    files,
  };
}
