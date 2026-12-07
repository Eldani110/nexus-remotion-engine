import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

export type AiBackgroundCategory =
  | "podcast_studio"
  | "rivalry_vs"
  | "wealth_luxury"
  | "tech_cyber"
  | "finance_market"
  | "history_vintage"
  | "dark_drama"
  | "studio_spotlight"
  | "abstract_energy"
  | "space_epic"
  | "mystery_crime"
  | "minimal_clean";

export interface AiBackgroundCategorySpec {
  id: AiBackgroundCategory;
  label: string;
  idealFor: string;
  pixabayQueries: string[];
  wallhavenQuery: string;
  defaultTint: string;
}

export const AI_BACKGROUND_CATEGORIES: AiBackgroundCategorySpec[] = [
  {
    id: "podcast_studio",
    label: "Estudio Podcast / Neón Azul-Cyan",
    idealFor: "Miniaturas estilo Dinstinto, entrevistas, podcasts de negocios y tecnología",
    pixabayQueries: [
      "ai generated neon studio lights dark blue background",
      "ai generated abstract blue sound waves dark background",
      "ai generated modern city night bokeh neon lights",
    ],
    wallhavenQuery: "neon blue dark studio abstract",
    defaultTint: "#1ec8ff",
  },
  {
    id: "rivalry_vs",
    label: "Arena VS / Duelo Fuego vs Hielo",
    idealFor: "Duelos de fundadores, comparativas dramáticas, rivalidades de marcas",
    pixabayQueries: [
      "ai generated smoke colorful fire blue energy background",
      "ai generated glowing abstract energy waves contrast",
      "ai generated dramatic lightning storm clouds dark",
    ],
    wallhavenQuery: "fire ice energy abstract background",
    defaultTint: "#facc15",
  },
  {
    id: "wealth_luxury",
    label: "Lujo, Riqueza y Bóvedas Doradas",
    idealFor: "Historias de millonarios, imperios empresariales, éxito financiero",
    pixabayQueries: [
      "ai generated gold bars bank vault luxury dark",
      "ai generated luxury gold marble texture dark background",
      "ai generated modern skyscraper luxury office night",
    ],
    wallhavenQuery: "gold black luxury abstract",
    defaultTint: "#f59e0b",
  },
  {
    id: "tech_cyber",
    label: "Tech / Silicon Valley / IA Futurista",
    idealFor: "Startups, IA, software, apps virales (Snapchat, Meta, OpenAI, Apple)",
    pixabayQueries: [
      "ai generated cyberpunk futuristic city neon night",
      "ai generated futuristic technology circuit glowing dark",
      "ai generated sci-fi digital grid neon blue",
    ],
    wallhavenQuery: "cyberpunk city neon futuristic",
    defaultTint: "#38bdf8",
  },
  {
    id: "finance_market",
    label: "Bolsa, Gráficas y Economía",
    idealFor: "Videos de inversión, caídas bursátiles, valoraciones millonarias ($3B)",
    pixabayQueries: [
      "ai generated stock market chart finance dark",
      "ai generated currency graph trading neon dark",
      "ai generated money growth financial trading",
    ],
    wallhavenQuery: "finance abstract digital blue",
    defaultTint: "#22c55e",
  },
  {
    id: "history_vintage",
    label: "Historia, Imperios y Arquitectura Épica",
    idealFor: "Documentales 'LA HISTORIA DE...', fundadores clásicos, arquitectura icónica",
    pixabayQueries: [
      "ai generated historic city golden sunset architecture",
      "ai generated vintage buildings golden hour dramatic sky",
      "ai generated classic cathedral architecture warm light",
    ],
    wallhavenQuery: "golden hour city architecture dramatic",
    defaultTint: "#d97706",
  },
  {
    id: "dark_drama",
    label: "Drama Cinematográfico / Escenario Oscuro",
    idealFor: "Estilo Netflix / MagnatesMedia, escándalos, caídas de empresas",
    pixabayQueries: [
      "ai generated podium stage dark spotlight ceremony",
      "ai generated dramatic dark smoke spotlight background",
      "ai generated dark moody corridor cinematic light",
    ],
    wallhavenQuery: "dark spotlight stage smoke minimal",
    defaultTint: "#ef4444",
  },
  {
    id: "studio_spotlight",
    label: "Ciclorama 3D / Foco de Estudio Limpio",
    idealFor: "Reviews de productos, lanzamientos tech, creadores de YouTube",
    pixabayQueries: [
      "ai generated 3d podium studio spotlight minimal",
      "ai generated clean studio backdrop glowing light",
      "ai generated smooth dark gradient spotlight texture",
    ],
    wallhavenQuery: "minimal 3d dark studio gradient",
    defaultTint: "#60a5fa",
  },
  {
    id: "abstract_energy",
    label: "Energía Abstracta, Humo y Partículas",
    idealFor: "Miniaturas de alto impacto visual con fondo vibrante sin distracciones",
    pixabayQueries: [
      "ai generated smoke colorful glowing abstract background",
      "ai generated neon light trails particles dark",
      "ai generated fluid waves glowing abstract 3d",
    ],
    wallhavenQuery: "abstract glowing waves particles",
    defaultTint: "#a855f7",
  },
  {
    id: "space_epic",
    label: "Espacio, Nebulosas y Ciencia Épica",
    idealFor: "Ciencia, futuro, astronomía, innovaciones disruptivas",
    pixabayQueries: [
      "ai generated cosmos nebulae stars epic space",
      "ai generated planet horizon glowing galaxy",
      "ai generated deep space futuristic light",
    ],
    wallhavenQuery: "space nebula stars epic",
    defaultTint: "#818cf8",
  },
  {
    id: "mystery_crime",
    label: "Misterio, Thriller e Investigación",
    idealFor: "Secretos ocultos, estafas, casos reales, crímenes corporativos",
    pixabayQueries: [
      "ai generated foggy dark street night mystery light",
      "ai generated eerie dark mist alley cinematic",
      "ai generated noir shadows dramatic rain night",
    ],
    wallhavenQuery: "dark fog night noir street",
    defaultTint: "#f43f5e",
  },
  {
    id: "minimal_clean",
    label: "Textura Premium Limpia / Editorial",
    idealFor: "Infografías, carruseles, portadas limpias tipo Apple / Vox",
    pixabayQueries: [
      "ai generated marble stone dark texture background",
      "ai generated watercolor abstract minimal texture",
      "ai generated geometric soft gradient 3d background",
    ],
    wallhavenQuery: "minimal abstract dark texture",
    defaultTint: "#94a3b8",
  },
];

export interface AiBackgroundCandidate {
  id: string;
  source: "local_vault" | "pixabay_ai" | "wallhaven_ai";
  category: AiBackgroundCategory;
  title: string;
  tags: string;
  width: number;
  height: number;
  previewUrl: string;
  downloadUrl: string;
  localFileName?: string;
  isAiGenerated: boolean;
  colors?: string[];
}

interface LocalCatalogEntry {
  fileName: string;
  category: AiBackgroundCategory;
  title: string;
  tags: string;
  source: "local_vault" | "pixabay_ai" | "wallhaven_ai";
  width: number;
  height: number;
  sourceUrl?: string;
  addedAt: string;
}

// Strict filter so AI backgrounds NEVER contain random AI people/animals/cartoons photobombing behind subjects!
const NON_BACKGROUND_SUBJECT_RX =
  /\b(woman|man|girl|boy|person|people|portrait|face|model|lady|female|male|human|child|couple|animal|dog|cat|bird|turtle|raccoon|horse|lion|wolf|anime|cartoon|skull|skeleton|monster|robot\s+face|sexy|bikini|lingerie|nude|bride|wedding|baby)\b/i;

export function getAiBackgroundsDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "ai-backgrounds");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getCatalogPath(aiBgDir: string): string {
  return path.join(aiBgDir, "catalog.json");
}

function readCatalog(aiBgDir: string): LocalCatalogEntry[] {
  const p = getCatalogPath(aiBgDir);
  if (!fs.existsSync(p)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCatalog(aiBgDir: string, entries: LocalCatalogEntry[]): void {
  fs.writeFileSync(getCatalogPath(aiBgDir), JSON.stringify(entries, null, 2), "utf8");
}

function sanitizeStem(raw: string, fallback: string): string {
  const cleaned = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return cleaned || fallback;
}

export function normalizeAiCategory(raw?: string): AiBackgroundCategory {
  const clean = String(raw || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const exact = AI_BACKGROUND_CATEGORIES.find((c) => c.id === clean);
  if (exact) return exact.id;
  if (/podcast|entrevista|dinstinto|studio_blue|neon_blue/.test(clean)) return "podcast_studio";
  if (/rival|vs|duel|versus|fuego|fire/.test(clean)) return "rivalry_vs";
  if (/wealth|lux|oro|gold|dinero|millon|rich/.test(clean)) return "wealth_luxury";
  if (/tech|cyber|silicon|ai|ia|futur|app|startup|snapchat|meta/.test(clean)) return "tech_cyber";
  if (/financ|bolsa|stock|market|chart|cripto|econ/.test(clean)) return "finance_market";
  if (/hist|vintag|antigu|clasic|imperio|edificio|city|ciudad/.test(clean)) return "history_vintage";
  if (/drama|netflix|escenario|stage|oscuro|dark/.test(clean)) return "dark_drama";
  if (/spot|ciclorama|product|review|3d/.test(clean)) return "studio_spotlight";
  if (/energ|humo|smoke|partic|abstract|vibr/.test(clean)) return "abstract_energy";
  if (/espacio|space|nebul|galax|cienc/.test(clean)) return "space_epic";
  if (/mister|crime|thriller|secret|estafa|noir/.test(clean)) return "mystery_crime";
  if (/minimal|clean|limpio|editorial|marmol/.test(clean)) return "minimal_clean";
  return "podcast_studio";
}

/**
 * Lists all locally cached & user-dropped pre-made AI backgrounds in media/ai-backgrounds/
 */
export async function listLocalAiBackgrounds(params: {
  mediaDir: string;
  baseUrl: string;
  category?: string;
}): Promise<AiBackgroundCandidate[]> {
  const aiBgDir = getAiBackgroundsDir(params.mediaDir);
  const catalog = readCatalog(aiBgDir);
  const byFile = new Map(catalog.map((e) => [e.fileName, e]));
  const filterCat = params.category ? normalizeAiCategory(params.category) : undefined;

  const results: AiBackgroundCandidate[] = [];
  const validExt = new Set([".jpg", ".jpeg", ".png", ".webp"]);

  // Scan root AND category subfolders so Daniel can drop his own Midjourney/Flux packs directly!
  const scanDir = async (dir: string, relPrefix: string, folderCat?: AiBackgroundCategory) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "catalog.json" || entry.name.endsWith("_sheet.jpg")) continue;
      if (entry.isDirectory()) {
        const subCat = AI_BACKGROUND_CATEGORIES.find((c) => c.id === entry.name)?.id || folderCat;
        await scanDir(path.join(dir, entry.name), relPrefix ? `${relPrefix}/${entry.name}` : entry.name, subCat);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!validExt.has(ext)) continue;
      const relFile = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const fullPath = path.join(dir, entry.name);
      const metaEntry = byFile.get(relFile) || byFile.get(entry.name);
      const cat: AiBackgroundCategory = metaEntry?.category || folderCat || "podcast_studio";
      if (filterCat && cat !== filterCat) continue;

      let w = metaEntry?.width || 1280;
      let h = metaEntry?.height || 720;
      if (!metaEntry) {
        try {
          const m = await sharp(fullPath).metadata();
          w = m.width || 1280;
          h = m.height || 720;
        } catch {}
      }
      const encodedRel = relFile.split("/").map(encodeURIComponent).join("/");
      const url = `${params.baseUrl}/media/ai-backgrounds/${encodedRel}`;
      results.push({
        id: `local_${sanitizeStem(relFile, "bg")}`,
        source: metaEntry?.source || "local_vault",
        category: cat,
        title: metaEntry?.title || entry.name.replace(ext, "").replace(/[_-]+/g, " "),
        tags: metaEntry?.tags || `${cat}, ai background, local vault`,
        width: w,
        height: h,
        previewUrl: url,
        downloadUrl: url,
        localFileName: relFile,
        isAiGenerated: true,
      });
    }
  };

  await scanDir(aiBgDir, "");
  return results;
}

async function searchPixabayAiBackgrounds(params: {
  category: AiBackgroundCategory;
  query?: string;
  limit: number;
}): Promise<AiBackgroundCandidate[]> {
  const apiKey = process.env.PIXABAY_API_KEY?.trim();
  if (!apiKey) return [];

  const catSpec = AI_BACKGROUND_CATEGORIES.find((c) => c.id === params.category) || AI_BACKGROUND_CATEGORIES[0];
  const queries = params.query?.trim()
    ? [`ai generated ${params.query.trim()} background`, `${params.query.trim()} abstract background`, catSpec.pixabayQueries[0]]
    : catSpec.pixabayQueries;

  const seen = new Set<string>();
  const out: AiBackgroundCandidate[] = [];

  for (const q of queries) {
    if (out.length >= params.limit) break;
    try {
      const url = `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q)}&orientation=horizontal&safesearch=true&per_page=40&min_width=1280`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!resp.ok) continue;
      const json = (await resp.json()) as { hits?: Array<Record<string, any>> };
      const hits = Array.isArray(json.hits) ? json.hits : [];
      for (const h of hits) {
        if (h.isAiGenerated !== true) continue;
        const tags = String(h.tags || "");
        if (NON_BACKGROUND_SUBJECT_RX.test(tags)) continue;
        const w = Number(h.imageWidth || 0);
        const hh = Number(h.imageHeight || 0);
        if (w < 1200 || hh < 650 || w / Math.max(1, hh) < 1.25) continue;
        const dlUrl = String(h.largeImageURL || h.webformatURL || "").trim();
        if (!dlUrl || seen.has(String(h.id))) continue;
        seen.add(String(h.id));
        out.push({
          id: `pixabay_ai_${h.id}`,
          source: "pixabay_ai",
          category: params.category,
          title: tags.split(",").slice(0, 4).join(", ").trim() || `AI Background ${params.category}`,
          tags,
          width: w,
          height: hh,
          previewUrl: String(h.webformatURL || dlUrl),
          downloadUrl: dlUrl,
          isAiGenerated: true,
        });
        if (out.length >= params.limit) break;
      }
    } catch {}
  }
  return out;
}

async function searchWallhavenAiBackgrounds(params: {
  category: AiBackgroundCategory;
  query?: string;
  limit: number;
}): Promise<AiBackgroundCandidate[]> {
  const catSpec = AI_BACKGROUND_CATEGORIES.find((c) => c.id === params.category) || AI_BACKGROUND_CATEGORIES[0];
  const q = params.query?.trim() || catSpec.wallhavenQuery;
  try {
    // categories=100 (General ONLY — zero Anime, zero People!), purity=100 (strict SFW!), ai_art_filter=0 (include AI art!), ratios=16x9
    const url = `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&categories=100&purity=100&ai_art_filter=0&atleast=1280x720&ratios=16x9&sorting=favorites`;
    const resp = await fetch(url, {
      headers: { "User-Agent": "NexusAgents-Studio/1.0" },
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { data?: Array<Record<string, any>> };
    const items = Array.isArray(json.data) ? json.data : [];
    const out: AiBackgroundCandidate[] = [];
    for (const d of items) {
      if (!d.path || d.purity !== "sfw") continue;
      out.push({
        id: `wallhaven_ai_${d.id}`,
        source: "wallhaven_ai",
        category: params.category,
        title: `Wallhaven AI 16:9 (${d.resolution || "HD"}) · ${q}`,
        tags: `${params.category}, 16:9, wallhaven, ai art, ${q}`,
        width: Number(d.dimension_x || 1920),
        height: Number(d.dimension_y || 1080),
        previewUrl: String(d.thumbs?.large || d.thumbs?.original || d.path),
        downloadUrl: String(d.path),
        isAiGenerated: true,
        colors: Array.isArray(d.colors) ? d.colors.slice(0, 4) : undefined,
      });
      if (out.length >= params.limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Generates a 3x2 / 3x3 numbered Visual Contact Sheet (#01..#N) of AI background candidates
 * so the agent's Vision Model sees every background with its own eyes before selecting!
 */
async function buildAiBackgroundContactSheet(params: {
  candidates: AiBackgroundCandidate[];
  title: string;
  outPath: string;
  mediaDir: string;
}): Promise<{ base64: string; width: number; height: number } | undefined> {
  const slice = params.candidates.slice(0, 9);
  if (slice.length === 0) return undefined;

  const cols = 3;
  const rows = Math.ceil(slice.length / cols);
  const cellW = 360;
  const cellH = 202;
  const pad = 16;
  const headerH = 44;
  const sheetW = cols * cellW + (cols + 1) * pad;
  const sheetH = headerH + rows * (cellH + 34) + pad;

  const composites: sharp.OverlayOptions[] = [];
  const labelSvgs: string[] = [];

  const fetched = await Promise.all(
    slice.map(async (c) => {
      try {
        if (c.localFileName) {
          const full = path.join(getAiBackgroundsDir(params.mediaDir), c.localFileName);
          if (fs.existsSync(full)) {
            return await sharp(full).resize(cellW, cellH, { fit: "cover" }).png().toBuffer();
          }
        }
        const resp = await fetch(c.previewUrl, {
          headers: { "User-Agent": "NexusAgents-Studio/1.0" },
          signal: AbortSignal.timeout(6000),
        });
        if (!resp.ok) return null;
        const buf = Buffer.from(await resp.arrayBuffer());
        return await sharp(buf).resize(cellW, cellH, { fit: "cover" }).png().toBuffer();
      } catch {
        return null;
      }
    }),
  );

  for (let i = 0; i < slice.length; i++) {
    const buf = fetched[i];
    if (!buf) continue;
    const c = slice[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + pad);
    const y = headerH + row * (cellH + 34);
    composites.push({ input: buf, left: x, top: y });

    const num = `#${String(i + 1).padStart(2, "0")}`;
    const srcTag = c.source === "local_vault" ? "BÓVEDA" : c.source === "pixabay_ai" ? "PIXABAY AI" : "WALLHAVEN AI";
    const safeTitle = `${c.title}`.slice(0, 42).replace(/[<>&]/g, "");
    labelSvgs.push(`
      <rect x="${x + 8}" y="${y + 8}" width="142" height="24" rx="5" fill="rgba(9,13,22,0.88)"/>
      <text x="${x + 16}" y="${y + 24}" fill="#38bdf8" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="800">${num} · ${srcTag}</text>
      <text x="${x + 4}" y="${y + cellH + 18}" fill="#e2e8f0" font-family="DejaVu Sans, Arial, sans-serif" font-size="11" font-weight="700">${safeTitle}</text>
    `);
  }

  if (composites.length === 0) return undefined;

  const overlaySvg = Buffer.from(
    `<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">
      <text x="${pad}" y="29" fill="#f8fafc" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="800">${params.title.replace(/[<>&]/g, "")}</text>
      ${labelSvgs.join("")}
    </svg>`,
  );
  const overlayBuf = await sharp(overlaySvg).resize(sheetW, sheetH, { fit: "fill" }).png().toBuffer();

  const composed = await sharp({
    create: { width: sheetW, height: sheetH, channels: 4, background: { r: 11, g: 15, b: 25, alpha: 1 } },
  })
    .composite([...composites, { input: overlayBuf, left: 0, top: 0 }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();

  fs.writeFileSync(params.outPath, composed);
  return {
    base64: `data:image/jpeg;base64,${composed.toString("base64")}`,
    width: sheetW,
    height: sheetH,
  };
}

/**
 * Search across ALL 3 pre-made AI Background Banks in parallel (ZERO AI image generation!):
 *  1) Local curated vault (media/ai-backgrounds/)
 *  2) Pixabay Native AI-generated bank (isAiGenerated: true)
 *  3) Wallhaven 16:9 SFW AI-art bank (categories=100, purity=100)
 */
export async function searchAiBackgroundBank(params: {
  category?: string;
  query?: string;
  source?: "all" | "local_vault" | "pixabay_ai" | "wallhaven_ai";
  limit?: number;
  mediaDir: string;
  baseUrl: string;
  returnContactSheet?: boolean;
}) {
  const category = normalizeAiCategory(params.category || params.query);
  const source = params.source || "all";
  const limit = Math.max(3, Math.min(18, params.limit || 9));
  const aiBgDir = getAiBackgroundsDir(params.mediaDir);

  const [localList, pixList, whList] = await Promise.all([
    source === "all" || source === "local_vault"
      ? listLocalAiBackgrounds({ mediaDir: params.mediaDir, baseUrl: params.baseUrl, category: params.category })
      : Promise.resolve([]),
    source === "all" || source === "pixabay_ai"
      ? searchPixabayAiBackgrounds({ category, query: params.query, limit })
      : Promise.resolve([]),
    source === "all" || source === "wallhaven_ai"
      ? searchWallhavenAiBackgrounds({ category, query: params.query, limit: Math.ceil(limit / 2) })
      : Promise.resolve([]),
  ]);

  // Interleave local vault first, then Pixabay AI + Wallhaven AI so the user gets variety!
  const combined: AiBackgroundCandidate[] = [];
  const seen = new Set<string>();
  const pushUnique = (item: AiBackgroundCandidate) => {
    if (seen.has(item.downloadUrl) || combined.length >= limit) return;
    seen.add(item.downloadUrl);
    combined.push(item);
  };

  for (const item of localList.slice(0, 3)) pushUnique(item);
  const maxOnline = Math.max(pixList.length, whList.length);
  for (let i = 0; i < maxOnline && combined.length < limit; i++) {
    if (pixList[i]) pushUnique(pixList[i]);
    if (whList[i]) pushUnique(whList[i]);
  }
  for (const item of localList.slice(3)) pushUnique(item);

  const stills: Array<Record<string, unknown>> = [];
  let contactSheetUrl: string | undefined;
  if (params.returnContactSheet !== false && combined.length > 0) {
    const sheetName = `ai_bg_${category}_${Date.now()}_sheet.jpg`;
    const sheetPath = path.join(aiBgDir, sheetName);
    const sheet = await buildAiBackgroundContactSheet({
      candidates: combined,
      title: `BANCO DE FONDOS HECHOS CON IA — CATEGORÍA: ${category.toUpperCase()} (${combined.length} resultados · CERO GENERACIÓN)`,
      outPath: sheetPath,
      mediaDir: params.mediaDir,
    });
    if (sheet) {
      contactSheetUrl = `${params.baseUrl}/media/ai-backgrounds/${encodeURIComponent(sheetName)}`;
      stills.push({
        label: `Banco de Fondos IA — Hoja Visual (${category}, ${combined.length} fondos pre-hechos)`,
        width: sheet.width,
        height: sheet.height,
        imageFormat: "jpeg",
        downloadUrl: contactSheetUrl,
        base64: sheet.base64,
      });
    }
  }

  return {
    ok: true,
    kind: "ai_background_search",
    category,
    query: params.query || "",
    count: combined.length,
    contactSheetUrl,
    results: combined.map((c, idx) => ({
      index: idx + 1,
      ...c,
    })),
    stills,
  };
}

/**
 * Selects & caches a pre-made AI background locally in media/ai-backgrounds/ (standardized to crisp 1920x1080 JPG)
 * ready for instant use in `compose_design`, `refine_design`, or `<PhotoBackdrop />`.
 */
export async function selectAiBackground(params: {
  category?: string;
  query?: string;
  url?: string;
  source?: "all" | "local_vault" | "pixabay_ai" | "wallhaven_ai";
  pickIndex?: number;
  mediaDir: string;
  baseUrl: string;
  returnBase64?: boolean;
}) {
  const aiBgDir = getAiBackgroundsDir(params.mediaDir);
  const category = normalizeAiCategory(params.category || params.query);

  let chosenUrl = params.url?.trim() || "";
  let chosenSource: "local_vault" | "pixabay_ai" | "wallhaven_ai" = "pixabay_ai";
  let chosenTitle = params.query?.trim() || `AI Background ${category}`;
  let chosenTags = `${category}, ai background`;

  // If already pointing to local /media/ai-backgrounds/, return immediately!
  if (chosenUrl && chosenUrl.includes("/media/ai-backgrounds/")) {
    const filePart = decodeURIComponent(chosenUrl.split("/media/ai-backgrounds/")[1].split("?")[0]);
    const full = path.join(aiBgDir, filePart);
    if (fs.existsSync(full)) {
      const m = await sharp(full).metadata();
      const stills =
        params.returnBase64 !== false
          ? [
              {
                label: `Fondo IA seleccionado (Bóveda local · ${category})`,
                width: m.width || 1280,
                height: m.height || 720,
                imageFormat: "jpeg",
                downloadUrl: chosenUrl,
                base64: `data:image/jpeg;base64,${(await sharp(full).resize({ width: 960, withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer()).toString("base64")}`,
              },
            ]
          : [];
      return {
        ok: true,
        kind: "ai_background_selected",
        cached: true,
        category,
        fileName: filePart,
        url: chosenUrl,
        downloadUrl: chosenUrl,
        width: m.width || 1280,
        height: m.height || 720,
        source: "local_vault",
        stills,
      };
    }
  }

  if (!chosenUrl) {
    const found = await searchAiBackgroundBank({
      category,
      query: params.query,
      source: params.source || "all",
      limit: 9,
      mediaDir: params.mediaDir,
      baseUrl: params.baseUrl,
      returnContactSheet: false,
    });
    if (found.results.length === 0) {
      throw new Error(`No se encontraron fondos IA para la categoría '${category}'${params.query ? ` ("${params.query}")` : ""}.`);
    }
    const idx = Math.max(0, Math.min(found.results.length - 1, (params.pickIndex ?? 1) - 1));
    const pick = found.results[idx];
    if (pick.source === "local_vault" && pick.localFileName) {
      return selectAiBackground({
        category,
        url: pick.downloadUrl,
        mediaDir: params.mediaDir,
        baseUrl: params.baseUrl,
        returnBase64: params.returnBase64,
      });
    }
    chosenUrl = pick.downloadUrl;
    chosenSource = pick.source;
    chosenTitle = pick.title;
    chosenTags = pick.tags;
  }

  // Download & cache locally at crisp 16:9 HD (max 1920x1080)
  const hash = crypto.createHash("sha1").update(chosenUrl).digest("hex").slice(0, 10);
  const fileName = `aibg_${category}_${sanitizeStem(chosenTitle, "scene").slice(0, 26)}_${hash}.jpg`;
  const outPath = path.join(aiBgDir, fileName);

  if (!fs.existsSync(outPath)) {
    const resp = await fetch(chosenUrl, {
      headers: { "User-Agent": "NexusAgents-Studio/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) {
      throw new Error(`No se pudo descargar el fondo IA (${resp.status}) desde ${chosenUrl}`);
    }
    const rawBuf = Buffer.from(await resp.arrayBuffer());
    await sharp(rawBuf)
      .rotate()
      .resize(1920, 1080, { fit: "cover", position: "centre", withoutEnlargement: true })
      .jpeg({ quality: 92, mozjpeg: true })
      .toFile(outPath);

    const meta = await sharp(outPath).metadata();
    const catEntries = readCatalog(aiBgDir).filter((e) => e.fileName !== fileName);
    catEntries.unshift({
      fileName,
      category,
      title: chosenTitle,
      tags: chosenTags,
      source: chosenSource,
      width: meta.width || 1920,
      height: meta.height || 1080,
      sourceUrl: chosenUrl,
      addedAt: new Date().toISOString(),
    });
    writeCatalog(aiBgDir, catEntries);
  }

  const finalMeta = await sharp(outPath).metadata();
  const localUrl = `${params.baseUrl}/media/ai-backgrounds/${encodeURIComponent(fileName)}`;
  const stills =
    params.returnBase64 !== false
      ? [
          {
            label: `Fondo IA listo para miniatura (${category} · ${finalMeta.width}×${finalMeta.height})`,
            width: finalMeta.width || 1920,
            height: finalMeta.height || 1080,
            imageFormat: "jpeg",
            downloadUrl: localUrl,
            base64: `data:image/jpeg;base64,${(await sharp(outPath).resize({ width: 960, withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer()).toString("base64")}`,
          },
        ]
      : [];

  return {
    ok: true,
    kind: "ai_background_selected",
    cached: true,
    category,
    fileName,
    url: localUrl,
    downloadUrl: localUrl,
    width: finalMeta.width || 1920,
    height: finalMeta.height || 1080,
    source: chosenSource,
    title: chosenTitle,
    stills,
  };
}

/**
 * Imports a user-provided pre-made AI background (Midjourney, Flux, Leonardo, Freepik Pikaso, etc.)
 * from chat attachment (base64), URL, or localPath straight into the persistent local AI Background Vault!
 */
export async function importAiBackgroundToVault(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  category?: string;
  title?: string;
  tags?: string;
  mediaDir: string;
  baseUrl: string;
}) {
  const aiBgDir = getAiBackgroundsDir(params.mediaDir);
  const category = normalizeAiCategory(params.category || params.title);

  let rawBuf: Buffer;
  if (params.base64) {
    const clean = params.base64.includes(",") ? params.base64.split(",")[1] : params.base64;
    rawBuf = Buffer.from(clean, "base64");
  } else if (params.localPath && fs.existsSync(params.localPath)) {
    rawBuf = fs.readFileSync(params.localPath);
  } else if (params.url) {
    const resp = await fetch(params.url, {
      headers: { "User-Agent": "NexusAgents-Studio/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) throw new Error(`No se pudo descargar el fondo IA (${resp.status}).`);
    rawBuf = Buffer.from(await resp.arrayBuffer());
  } else {
    throw new Error("Debes enviar 'base64' (o attachmentIndex), 'url' o 'localPath' para importar un fondo IA a la bóveda.");
  }

  const stem = sanitizeStem(params.title || category, "custom_ai_bg");
  const fileName = `vault_${category}_${stem}_${Date.now().toString().slice(-5)}.jpg`;
  const outPath = path.join(aiBgDir, fileName);

  await sharp(rawBuf)
    .rotate()
    .resize(1920, 1080, { fit: "cover", position: "centre", withoutEnlargement: true })
    .jpeg({ quality: 92, mozjpeg: true })
    .toFile(outPath);

  const meta = await sharp(outPath).metadata();
  const entries = readCatalog(aiBgDir);
  entries.unshift({
    fileName,
    category,
    title: params.title || `${category} custom AI background`,
    tags: params.tags || `${category}, custom, ai background`,
    source: "local_vault",
    width: meta.width || 1920,
    height: meta.height || 1080,
    sourceUrl: params.url,
    addedAt: new Date().toISOString(),
  });
  writeCatalog(aiBgDir, entries);

  const localUrl = `${params.baseUrl}/media/ai-backgrounds/${encodeURIComponent(fileName)}`;
  return {
    ok: true,
    kind: "ai_background_imported",
    category,
    fileName,
    url: localUrl,
    downloadUrl: localUrl,
    width: meta.width || 1920,
    height: meta.height || 1080,
  };
}
