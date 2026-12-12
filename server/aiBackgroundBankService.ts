import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

export type AiBackgroundCategory =
  | "podcast_studio"
  | "rivalry_vs"
  | "wealth_luxury"
  | "tech_cyber"
  | "editorial_office"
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
  editorialQueries: string[];
  pixabayQueries: string[];
  wallhavenQuery: string;
  defaultTint: string;
}

export const AI_BACKGROUND_CATEGORIES: AiBackgroundCategorySpec[] = [
  {
    id: "podcast_studio",
    label: "Estudio Podcast / Bokeh Neón Azul",
    idealFor: "Miniaturas estilo Dinstinto, entrevistas, podcasts de negocios y tecnología",
    editorialQueries: [
      "dark blue studio bokeh lights background",
      "modern podcast studio dark moody lighting",
    ],
    pixabayQueries: [
      "ai generated neon studio lights dark blue background",
      "ai generated modern city night bokeh neon lights",
    ],
    wallhavenQuery: "neon blue dark studio bokeh",
    defaultTint: "#1ec8ff",
  },
  {
    id: "editorial_office",
    label: "Silicon Valley / Oficinas y Startups Reales",
    idealFor: "Historias de marcas tech (WhatsApp, Uber, Meta, Airbnb, Stripe), documentales de negocios modernos",
    editorialQueries: [
      "modern tech office glass architecture night dark",
      "corporate headquarters skyscraper night bokeh",
      "minimalist modern office interior moody lighting",
    ],
    pixabayQueries: [
      "ai generated modern glass skyscraper office night dark",
      "ai generated minimalist startup office moody studio",
    ],
    wallhavenQuery: "modern glass architecture night dark",
    defaultTint: "#22c55e",
  },
  {
    id: "rivalry_vs",
    label: "Duelo / Rivalidad de Marcas y Fundadores",
    idealFor: "Duelos de fundadores, rivalidades empresariales, comparativas dramáticas",
    editorialQueries: [
      "modern city skyline dusk dramatic sky architecture",
      "dark studio spotlight dramatic atmosphere empty",
    ],
    pixabayQueries: [
      "ai generated dramatic studio spotlight contrast dark background",
      "ai generated modern corporate skyline dramatic clouds",
    ],
    wallhavenQuery: "dramatic dark studio contrast atmosphere",
    defaultTint: "#facc15",
  },
  {
    id: "wealth_luxury",
    label: "Lujo, Riqueza y Arquitectura Corporativa",
    idealFor: "Historias de millonarios, imperios empresariales, éxito financiero",
    editorialQueries: [
      "luxury skyscraper skyline night golden lights",
      "dark gold marble architectural texture luxury",
    ],
    pixabayQueries: [
      "ai generated modern skyscraper luxury office night",
      "ai generated luxury gold marble texture dark background",
    ],
    wallhavenQuery: "gold black luxury architecture dark",
    defaultTint: "#f59e0b",
  },
  {
    id: "tech_cyber",
    label: "Tecnología Moderna / Innovación y Software",
    idealFor: "IA, software, apps virales, lanzamientos tecnológicos con estética limpia de estudio (sin clichés cyberpunk recargados)",
    editorialQueries: [
      "modern dark technology server glass bokeh lights",
      "minimalist silicon valley architecture dusk",
    ],
    pixabayQueries: [
      "ai generated clean dark tech bokeh abstract lights",
      "ai generated sleek dark digital studio atmosphere",
    ],
    wallhavenQuery: "minimal dark technology bokeh studio",
    defaultTint: "#38bdf8",
  },
  {
    id: "finance_market",
    label: "Bolsa, Wall Street y Economía",
    idealFor: "Videos de inversión, caídas bursátiles, valoraciones millonarias ($19B)",
    editorialQueries: [
      "wall street financial district night dark moody",
      "stock market dark screen blurred bokeh",
    ],
    pixabayQueries: [
      "ai generated stock market chart finance dark",
      "ai generated financial district night lights",
    ],
    wallhavenQuery: "finance city night dark architecture",
    defaultTint: "#22c55e",
  },
  {
    id: "history_vintage",
    label: "Historia, Imperios y Arquitectura Épica",
    idealFor: "Documentales 'LA HISTORIA DE...', fundadores clásicos, arquitectura icónica",
    editorialQueries: [
      "historic architecture golden hour dramatic sky",
      "vintage industrial factory building moody atmosphere",
    ],
    pixabayQueries: [
      "ai generated historic city golden sunset architecture",
      "ai generated vintage buildings golden hour dramatic sky",
    ],
    wallhavenQuery: "golden hour historic architecture dramatic",
    defaultTint: "#d97706",
  },
  {
    id: "dark_drama",
    label: "Drama Cinematográfico / Textura Grunge y Escenario",
    idealFor: "Estilo Netflix / MagnatesMedia, escándalos, caídas de empresas, paredes texturizadas",
    editorialQueries: [
      "dark grunge textured concrete wall moody lighting",
      "dramatic empty dark office corridor shadow",
    ],
    pixabayQueries: [
      "ai generated dark grunge texture wall dramatic light",
      "ai generated dramatic dark smoke spotlight background",
    ],
    wallhavenQuery: "dark grunge texture wall dramatic",
    defaultTint: "#ef4444",
  },
  {
    id: "studio_spotlight",
    label: "Ciclorama / Foco de Estudio Limpio",
    idealFor: "Reviews de productos, lanzamientos tech, creadores de YouTube",
    editorialQueries: [
      "dark studio spotlight backdrop gradient shadow",
      "minimal dark concrete studio background lighting",
    ],
    pixabayQueries: [
      "ai generated clean studio backdrop glowing light",
      "ai generated smooth dark gradient spotlight texture",
    ],
    wallhavenQuery: "minimal dark studio spotlight backdrop",
    defaultTint: "#60a5fa",
  },
  {
    id: "abstract_energy",
    label: "Energía Abstracta, Humo y Partículas",
    idealFor: "Miniaturas de alto impacto visual con fondo vibrante sin distracciones",
    editorialQueries: [
      "dark abstract smoke bokeh light rays background",
    ],
    pixabayQueries: [
      "ai generated smoke colorful glowing abstract background",
      "ai generated fluid waves glowing abstract 3d",
    ],
    wallhavenQuery: "abstract glowing waves dark",
    defaultTint: "#a855f7",
  },
  {
    id: "space_epic",
    label: "Espacio, Nebulosas y Ciencia Épica",
    idealFor: "Ciencia, futuro, astronomía, innovaciones disruptivas",
    editorialQueries: [
      "deep space night sky stars galaxy dark",
    ],
    pixabayQueries: [
      "ai generated cosmos nebulae stars epic space",
      "ai generated planet horizon glowing galaxy",
    ],
    wallhavenQuery: "space nebula stars epic",
    defaultTint: "#818cf8",
  },
  {
    id: "mystery_crime",
    label: "Misterio, Thriller e Investigación",
    idealFor: "Secretos ocultos, estafas, casos reales, crímenes corporativos",
    editorialQueries: [
      "foggy dark city street night noir moody",
      "rainy night window bokeh dark noir",
    ],
    pixabayQueries: [
      "ai generated foggy dark street night mystery light",
      "ai generated noir shadows dramatic rain night",
    ],
    wallhavenQuery: "dark fog night noir street",
    defaultTint: "#f43f5e",
  },
  {
    id: "minimal_clean",
    label: "Textura Premium Limpia / Editorial",
    idealFor: "Infografías, carruseles, portadas limpias tipo Apple / Vox",
    editorialQueries: [
      "dark slate stone texture minimal background",
      "minimalist paper plaster texture subtle lighting",
    ],
    pixabayQueries: [
      "ai generated marble stone dark texture background",
      "ai generated geometric soft gradient 3d background",
    ],
    wallhavenQuery: "minimal abstract dark texture",
    defaultTint: "#94a3b8",
  },
];

export interface AiBackgroundCandidate {
  id: string;
  source: "local_vault" | "editorial_photo" | "pixabay_ai" | "wallhaven_ai";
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
  relevanceScore?: number;
}

interface LocalCatalogEntry {
  fileName: string;
  category: AiBackgroundCategory;
  title: string;
  tags: string;
  source: "local_vault" | "editorial_photo" | "pixabay_ai" | "wallhaven_ai";
  width: number;
  height: number;
  sourceUrl?: string;
  addedAt: string;
}

// Strict filter so backgrounds NEVER contain random people/animals/cartoons/text photobombing behind subjects!
const NON_BACKGROUND_SUBJECT_RX =
  /\b(woman|man|girl|boy|person|people|portrait|face|model|lady|female|male|human|child|couple|animal|dog|cat|bird|turtle|raccoon|horse|lion|wolf|anime|cartoon|skull|skeleton|monster|robot\s+face|sexy|bikini|lingerie|nude|bride|wedding|baby|crowd|selfie|hands|holding|sign|poster|text|typography|word|quote)\b/i;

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
  if (/office|oficina|startup|corporate|hq|sede|silicon_valley|empresa|negocio|whatsapp|meta|uber|airbnb/.test(clean)) return "editorial_office";
  if (/podcast|entrevista|dinstinto|studio_blue|neon_blue/.test(clean)) return "podcast_studio";
  if (/rival|vs|duel|versus|fuego|fire/.test(clean)) return "rivalry_vs";
  if (/wealth|lux|oro|gold|dinero|millon|rich/.test(clean)) return "wealth_luxury";
  if (/tech|cyber|silicon|ai|ia|futur|app|snapchat/.test(clean)) return "tech_cyber";
  if (/financ|bolsa|stock|market|chart|cripto|econ/.test(clean)) return "finance_market";
  if (/hist|vintag|antigu|clasic|imperio|edificio|city|ciudad/.test(clean)) return "history_vintage";
  if (/drama|netflix|escenario|stage|oscuro|dark|grunge|pared|wall/.test(clean)) return "dark_drama";
  if (/spot|ciclorama|product|review|3d/.test(clean)) return "studio_spotlight";
  if (/energ|humo|smoke|partic|abstract|vibr/.test(clean)) return "abstract_energy";
  if (/espacio|space|nebul|galax|cienc/.test(clean)) return "space_epic";
  if (/mister|crime|thriller|secret|estafa|noir/.test(clean)) return "mystery_crime";
  if (/minimal|clean|limpio|editorial|marmol/.test(clean)) return "minimal_clean";
  return "editorial_office";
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

async function searchEditorialPhotoBackgrounds(params: {
  category: AiBackgroundCategory;
  query?: string;
  limit: number;
}): Promise<AiBackgroundCandidate[]> {
  const catSpec = AI_BACKGROUND_CATEGORIES.find((c) => c.id === params.category) || AI_BACKGROUND_CATEGORIES[0];
  const queries = params.query?.trim()
    ? [
        `${params.query.trim()} background`,
        `${params.query.trim()} architecture interior dark`,
        ...catSpec.editorialQueries.slice(0, 1),
      ]
    : catSpec.editorialQueries;

  const pexelsKey = process.env.PEXELS_API_KEY?.trim();
  const pixabayKey = process.env.PIXABAY_API_KEY?.trim();
  const seen = new Set<string>();
  const out: AiBackgroundCandidate[] = [];

  // 1) Pexels real editorial photography (16:9 landscape, crisp photography!)
  if (pexelsKey) {
    for (const q of queries) {
      if (out.length >= params.limit) break;
      try {
        const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=landscape&size=large&per_page=18`;
        const resp = await fetch(url, {
          headers: { Authorization: pexelsKey, "User-Agent": "NexusAgents-Studio/1.0" },
          signal: AbortSignal.timeout(7000),
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as { photos?: Array<Record<string, any>> };
        for (const p of json.photos || []) {
          const alt = String(p.alt || "");
          if (NON_BACKGROUND_SUBJECT_RX.test(alt)) continue;
          const w = Number(p.width || 0);
          const hh = Number(p.height || 0);
          if (w < 1200 || hh < 650 || w / Math.max(1, hh) < 1.25) continue;
          const dlUrl = String(p.src?.large2x || p.src?.large || p.src?.original || "").trim();
          const prevUrl = String(p.src?.medium || p.src?.large || dlUrl).trim();
          if (!dlUrl || seen.has(`px_${p.id}`)) continue;
          seen.add(`px_${p.id}`);
          out.push({
            id: `editorial_pexels_${p.id}`,
            source: "editorial_photo",
            category: params.category,
            title: alt.slice(0, 56) || `Editorial Photo · ${q}`,
            tags: `${params.category}, editorial photo, ${q}, ${alt}`,
            width: w,
            height: hh,
            previewUrl: prevUrl,
            downloadUrl: dlUrl,
            isAiGenerated: false,
            colors: p.avg_color ? [String(p.avg_color)] : undefined,
          });
          if (out.length >= params.limit) break;
        }
      } catch {}
    }
  }

  // 2) Pixabay real editorial photography (non-AI photos for authentic documentary backdrops)
  if (pixabayKey && out.length < params.limit) {
    for (const q of queries) {
      if (out.length >= params.limit) break;
      try {
        const url = `https://pixabay.com/api/?key=${encodeURIComponent(pixabayKey)}&q=${encodeURIComponent(q)}&image_type=photo&orientation=horizontal&safesearch=true&per_page=25&min_width=1280`;
        const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
        if (!resp.ok) continue;
        const json = (await resp.json()) as { hits?: Array<Record<string, any>> };
        for (const h of json.hits || []) {
          if (h.isAiGenerated === true) continue;
          const tags = String(h.tags || "");
          if (NON_BACKGROUND_SUBJECT_RX.test(tags)) continue;
          const w = Number(h.imageWidth || 0);
          const hh = Number(h.imageHeight || 0);
          if (w < 1200 || hh < 650 || w / Math.max(1, hh) < 1.25) continue;
          const dlUrl = String(h.largeImageURL || h.webformatURL || "").trim();
          if (!dlUrl || seen.has(`pbp_${h.id}`)) continue;
          seen.add(`pbp_${h.id}`);
          out.push({
            id: `editorial_pixabay_${h.id}`,
            source: "editorial_photo",
            category: params.category,
            title: tags.split(",").slice(0, 4).join(", ").trim() || `Editorial Photo · ${q}`,
            tags: `${params.category}, editorial photo, ${tags}`,
            width: w,
            height: hh,
            previewUrl: String(h.webformatURL || dlUrl),
            downloadUrl: dlUrl,
            isAiGenerated: false,
          });
          if (out.length >= params.limit) break;
        }
      } catch {}
    }
  }

  return out;
}

function extractQueryTokens(raw?: string): string[] {
  const stop = new Set(["the", "and", "for", "with", "from", "background", "fondo", "para", "con", "del", "una", "los", "las", "generated", "ai"]);
  return String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !stop.has(t));
}

function scoreBackgroundCandidate(c: AiBackgroundCandidate, queryTokens: string[], requestedCategory: AiBackgroundCategory): number {
  const hay = `${c.title} ${c.tags} ${c.localFileName || ""}`.toLowerCase();
  let score = 0;

  // 1) Thematic token match (most important!)
  if (queryTokens.length > 0) {
    let hits = 0;
    for (const tok of queryTokens) {
      if (hay.includes(tok)) hits++;
    }
    score += hits * 28;
    // Penalize generic cyberpunk clichés unless user explicitly asked for cyberpunk/neon/sci-fi
    const wantsCyber = queryTokens.some((t) => /cyber|neon|scifi|futur/.test(t));
    if (!wantsCyber && /\b(cyberpunk|sci-?fi|synthwave|vaporwave)\b/.test(hay)) {
      score -= 32;
    }
  } else {
    // Even without explicit query, discourage repetitive generic cyberpunk over clean editorial/studio looks
    if (requestedCategory !== "abstract_energy" && /\b(cyberpunk|synthwave)\b/.test(hay)) {
      score -= 18;
    }
  }

  // 2) Authentic editorial photo bonus for documentary/brand/office categories
  const editorialPreferred = new Set<AiBackgroundCategory>([
    "editorial_office",
    "history_vintage",
    "wealth_luxury",
    "finance_market",
    "dark_drama",
    "rivalry_vs",
    "tech_cyber",
    "minimal_clean",
  ]);
  if (c.source === "editorial_photo" && editorialPreferred.has(requestedCategory)) {
    score += 18;
  } else if (c.source === "pixabay_ai") {
    score += 10;
  } else if (c.source === "wallhaven_ai") {
    score += 8;
  }

  // 3) 16:9 aspect ratio & resolution quality
  const ratio = c.width / Math.max(1, c.height);
  if (ratio >= 1.55 && ratio <= 1.9) score += 10;
  if (c.width >= 1600) score += 6;

  // 4) Local vault files only earn a bonus when they genuinely match query tokens (prevents stale recycling!)
  if (c.source === "local_vault") {
    score -= queryTokens.length > 0 ? 12 : 16;
  }

  return score;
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
  const slice = params.candidates.slice(0, 12);
  if (slice.length === 0) return undefined;

  const cols = slice.length > 9 ? 4 : 3;
  const rows = Math.ceil(slice.length / cols);
  const cellW = cols === 4 ? 320 : 360;
  const cellH = cols === 4 ? 180 : 202;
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
    const srcTag =
      c.source === "editorial_photo"
        ? "EDITORIAL HD"
        : c.source === "local_vault"
          ? "BÓVEDA"
          : c.source === "pixabay_ai"
            ? "PIXABAY AI"
            : "WALLHAVEN";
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
  source?: "all" | "editorial_photo" | "local_vault" | "pixabay_ai" | "wallhaven_ai";
  limit?: number;
  mediaDir: string;
  baseUrl: string;
  returnContactSheet?: boolean;
}) {
  const category = normalizeAiCategory(params.category || params.query);
  const source = params.source || "all";
  const limit = Math.max(3, Math.min(18, params.limit || 12));
  const aiBgDir = getAiBackgroundsDir(params.mediaDir);
  const queryTokens = extractQueryTokens(params.query);

  const [editorialList, pixList, whList, rawLocalList] = await Promise.all([
    source === "all" || source === "editorial_photo"
      ? searchEditorialPhotoBackgrounds({ category, query: params.query, limit: Math.max(5, Math.ceil(limit * 0.65)) })
      : Promise.resolve([]),
    source === "all" || source === "pixabay_ai"
      ? searchPixabayAiBackgrounds({ category, query: params.query, limit })
      : Promise.resolve([]),
    source === "all" || source === "wallhaven_ai"
      ? searchWallhavenAiBackgrounds({ category, query: params.query, limit: Math.ceil(limit / 2) })
      : Promise.resolve([]),
    source === "all" || source === "local_vault"
      ? listLocalAiBackgrounds({ mediaDir: params.mediaDir, baseUrl: params.baseUrl, category: params.category })
      : Promise.resolve([]),
  ]);

  // CRITICAL FIX: Never let stale/unrelated cached vault files hijack #01-#03 when the user asks for a specific theme!
  const filteredLocalList =
    source === "local_vault"
      ? rawLocalList
      : queryTokens.length > 0
        ? rawLocalList.filter((item) => {
            const hay = `${item.title} ${item.tags} ${item.localFileName || ""}`.toLowerCase();
            return queryTokens.some((tok) => hay.includes(tok));
          })
        : rawLocalList.filter((item) => !/\bcyberpunk\b/i.test(`${item.title} ${item.tags} ${item.localFileName || ""}`)).slice(0, 1);

  // Score every candidate by thematic relevance + editorial authenticity + 16:9 quality
  const scoredPool = [...editorialList, ...pixList, ...whList, ...filteredLocalList].map((item) => ({
    ...item,
    relevanceScore: scoreBackgroundCandidate(item, queryTokens, category),
  }));

  // Group by source, sort each group by relevanceScore desc, then interleave (Editorial -> Pixabay AI -> Wallhaven -> Vault)
  const bySource = {
    editorial_photo: scoredPool.filter((c) => c.source === "editorial_photo").sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0)),
    pixabay_ai: scoredPool.filter((c) => c.source === "pixabay_ai").sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0)),
    wallhaven_ai: scoredPool.filter((c) => c.source === "wallhaven_ai").sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0)),
    local_vault: scoredPool.filter((c) => c.source === "local_vault").sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0)),
  };

  const combined: AiBackgroundCandidate[] = [];
  const seen = new Set<string>();
  const pushUnique = (item?: AiBackgroundCandidate) => {
    if (!item || seen.has(item.downloadUrl) || combined.length >= limit) return;
    seen.add(item.downloadUrl);
    combined.push(item);
  };

  // Prioritize fresh thematic Editorial + Studio AI candidates FIRST so #01-#09 are genuinely diverse & relevant!
  const maxLen = Math.max(
    bySource.editorial_photo.length,
    bySource.pixabay_ai.length,
    bySource.wallhaven_ai.length,
    bySource.local_vault.length,
  );
  for (let i = 0; i < maxLen && combined.length < limit; i++) {
    pushUnique(bySource.editorial_photo[i]);
    if (i < 2) pushUnique(bySource.editorial_photo[i + maxLen]); // noop guard
    pushUnique(bySource.pixabay_ai[i]);
    pushUnique(bySource.wallhaven_ai[i]);
    if (i === 0) pushUnique(bySource.local_vault[0]);
  }
  // Fill any remaining slots with best scored leftovers
  for (const item of scoredPool.sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0))) {
    pushUnique(item);
  }

  const stills: Array<Record<string, unknown>> = [];
  let contactSheetUrl: string | undefined;
  if (params.returnContactSheet !== false && combined.length > 0) {
    const sheetName = `ai_bg_${category}_${Date.now()}_sheet.jpg`;
    const sheetPath = path.join(aiBgDir, sheetName);
    const sheet = await buildAiBackgroundContactSheet({
      candidates: combined,
      title: `FONDOS TEMÁTICOS (EDITORIAL + ESTUDIO) — ${category.toUpperCase()}${params.query ? ` · "${params.query.slice(0, 36)}"` : ""} (${combined.length} opciones)`,
      outPath: sheetPath,
      mediaDir: params.mediaDir,
    });
    if (sheet) {
      contactSheetUrl = `${params.baseUrl}/media/ai-backgrounds/${encodeURIComponent(sheetName)}`;
      stills.push({
        label: `Hoja Visual de Fondos (${category}, ${combined.length} opciones — INSPECCIONA Y ELIGE POR ESTÉTICA Y TEMA)`,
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
    selectionRule:
      "INSPECCIONA la hoja visual adjunta (#01..#09) y elige el fondo que mejor encaje en atmósfera, paleta de color y narrativa del video (prioriza EDITORIAL HD para historias reales/marcas). Luego llama a select_ai_background pasando su 'url' exacta. NO elijas #01 a ciegas ni uses ciudades cyberpunk genéricas para historias de empresas reales.",
    results: combined.map((c, idx) => ({
      index: idx + 1,
      ...c,
    })),
    stills,
  };
}

/**
 * Selects & caches a pre-made AI / Editorial background locally in media/ai-backgrounds/ (standardized to crisp 1920x1080 JPG)
 * ready for instant use in `compose_design`, `refine_design`, or `<PhotoBackdrop />`.
 */
export async function selectAiBackground(params: {
  category?: string;
  query?: string;
  url?: string;
  source?: "all" | "editorial_photo" | "local_vault" | "pixabay_ai" | "wallhaven_ai";
  pickIndex?: number;
  mediaDir: string;
  baseUrl: string;
  returnBase64?: boolean;
}) {
  const aiBgDir = getAiBackgroundsDir(params.mediaDir);
  const category = normalizeAiCategory(params.category || params.query);

  let chosenUrl = params.url?.trim() || "";
  let chosenSource: "local_vault" | "editorial_photo" | "pixabay_ai" | "wallhaven_ai" = "editorial_photo";
  let chosenTitle = params.query?.trim() || `Background ${category}`;
  let chosenTags = `${category}, background`;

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
