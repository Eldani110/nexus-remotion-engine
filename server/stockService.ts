import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type StockMediaType = "image" | "video";
export type StockMediaFilter = "image" | "video" | "both";
export type StockOrientation = "landscape" | "portrait" | "square" | "any";
export type StockSourceFilter = "all" | "pexels" | "pixabay" | "openverse";

export interface StockMediaItem {
  id: string;
  mediaType: StockMediaType;
  source: "pexels" | "pixabay" | "openverse" | "local";
  title: string;
  query?: string;
  tags: string[];
  width?: number;
  height?: number;
  orientation?: StockOrientation;
  durationSec?: number;
  author: string;
  license: string;
  sourceUrl?: string;
  previewUrl?: string;
  remoteUrl?: string;
  fileName?: string;
  localPath?: string;
  url?: string;
  sizeBytes?: number;
  cachedLocally: boolean;
}

const STOCK_CATALOG_FILE = "catalog.json";

export function getStockDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "stock");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function readStockCatalog(stockDir: string): Record<string, Partial<StockMediaItem>> {
  const p = path.join(stockDir, STOCK_CATALOG_FILE);
  if (!fs.existsSync(p)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStockCatalog(stockDir: string, map: Record<string, Partial<StockMediaItem>>): void {
  fs.mkdirSync(stockDir, { recursive: true });
  fs.writeFileSync(path.join(stockDir, STOCK_CATALOG_FILE), JSON.stringify(map, null, 2) + "\n", "utf-8");
}

function inferOrientation(width?: number, height?: number): StockOrientation {
  if (!width || !height) return "any";
  const ratio = width / height;
  if (ratio > 1.15) return "landscape";
  if (ratio < 0.87) return "portrait";
  return "square";
}

function slugify(raw: string): string {
  return String(raw || "stock")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 44) || "stock";
}

export function getStockProvidersStatus() {
  return {
    pexels: Boolean(process.env.PEXELS_API_KEY?.trim()),
    pixabay: Boolean(process.env.PIXABAY_API_KEY?.trim()),
    openverse: true,
  };
}

export function listLocalStockMedia(
  mediaDir: string,
  baseUrl: string,
  mediaType?: StockMediaFilter,
): StockMediaItem[] {
  const stockDir = getStockDir(mediaDir);
  const catalog = readStockCatalog(stockDir);
  const files = fs
    .readdirSync(stockDir)
    .filter((f) => /\.(jpg|jpeg|png|webp|mp4|webm|mov)$/i.test(f));

  const items: StockMediaItem[] = [];
  for (const fileName of files) {
    const fullPath = path.join(stockDir, fileName);
    const st = fs.statSync(fullPath);
    if (!st.isFile() || st.size < 1024) continue;
    const isVideo = /\.(mp4|webm|mov)$/i.test(fileName);
    const detectedType: StockMediaType = isVideo ? "video" : "image";
    if (mediaType && mediaType !== "both" && detectedType !== mediaType) continue;

    const meta = catalog[fileName] || {};
    const url = `${baseUrl}/media/stock/${encodeURIComponent(fileName)}`;
    items.push({
      id: meta.id || `local_${fileName}`,
      mediaType: (meta.mediaType as StockMediaType) || detectedType,
      source: (meta.source as StockMediaItem["source"]) || "local",
      title: meta.title || path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, " "),
      query: meta.query,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      width: meta.width,
      height: meta.height,
      orientation: meta.orientation || inferOrientation(meta.width, meta.height),
      durationSec: meta.durationSec,
      author: meta.author || "Bóveda Local Stock",
      license: meta.license || "Libre de derechos (Stock Local)",
      sourceUrl: meta.sourceUrl,
      previewUrl: url,
      fileName,
      localPath: fullPath,
      url,
      sizeBytes: st.size,
      cachedLocally: true,
    });
  }
  return items;
}

/**
 * Search Pexels Photos API (https://api.pexels.com/v1/search)
 */
async function searchPexelsPhotos(params: {
  query: string;
  orientation?: StockOrientation;
  limit: number;
}): Promise<StockMediaItem[]> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) return [];

  const u = new URL("https://api.pexels.com/v1/search");
  u.searchParams.set("query", params.query);
  u.searchParams.set("per_page", String(Math.max(1, Math.min(20, params.limit))));
  if (params.orientation && params.orientation !== "any") {
    u.searchParams.set("orientation", params.orientation);
  }

  try {
    const resp = await fetch(u.toString(), {
      headers: { Authorization: apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const photos = Array.isArray(data?.photos) ? data.photos : [];
    return photos
      .map((p: any): StockMediaItem | null => {
        const remoteUrl = p?.src?.large2x || p?.src?.large || p?.src?.original;
        if (!remoteUrl) return null;
        const w = Number(p.width) || undefined;
        const h = Number(p.height) || undefined;
        return {
          id: `pexels_img_${p.id}`,
          mediaType: "image",
          source: "pexels",
          title: String(p.alt || params.query || `Pexels Photo ${p.id}`).trim(),
          query: params.query,
          tags: [params.query, "pexels", "photo"],
          width: w,
          height: h,
          orientation: inferOrientation(w, h),
          author: String(p.photographer || "Pexels").trim(),
          license: "Pexels License (Gratis para uso comercial, sin atribución obligatoria)",
          sourceUrl: p.url ? String(p.url) : undefined,
          previewUrl: p?.src?.medium || remoteUrl,
          remoteUrl,
          cachedLocally: false,
        };
      })
      .filter((x: StockMediaItem | null): x is StockMediaItem => Boolean(x));
  } catch (err) {
    console.warn("[stockService] Pexels photos error:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Extracts the real human description from a Pexels video URL slug, e.g.
 * "https://www.pexels.com/video/close-up-video-of-a-person-typing-on-a-smartphone-3209828/"
 * -> "Close up video of a person typing on a smartphone"
 * Prevents echoing back the agent's own query as a fake title!
 */
function extractPexelsVideoTitle(sourceUrl: string | undefined, fallbackQuery: string, videoId: string | number): {
  title: string;
  slugTags: string[];
} {
  if (sourceUrl) {
    try {
      const m = String(sourceUrl).match(/\/video\/([^/?#]+?)(?:-\d+)?\/?$/i);
      if (m && m[1]) {
        const words = m[1]
          .split("-")
          .map((w) => w.trim())
          .filter((w) => w.length > 0 && !/^\d+$/.test(w));
        if (words.length >= 2) {
          const phrase = words.join(" ");
          const nice = phrase.charAt(0).toUpperCase() + phrase.slice(1);
          const stop = new Set(["a", "an", "the", "of", "in", "on", "at", "to", "for", "with", "and", "video", "footage"]);
          const slugTags = words.map((w) => w.toLowerCase()).filter((w) => w.length > 2 && !stop.has(w)).slice(0, 8);
          return { title: nice, slugTags };
        }
      }
    } catch {}
  }
  return { title: `${fallbackQuery} (Pexels #${videoId})`, slugTags: [fallbackQuery] };
}

/**
 * Search Pexels Videos API (https://api.pexels.com/videos/search)
 * Picks optimal HD 1080p/720p MP4 stream, extracts REAL video descriptions from Pexels slugs,
 * uses mid-clip preview frames from `video_pictures[]`, and supports `minDurationSec` filtering.
 */
async function searchPexelsVideos(params: {
  query: string;
  orientation?: StockOrientation;
  limit: number;
  minDurationSec?: number;
}): Promise<StockMediaItem[]> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) return [];

  const wantMinDur = typeof params.minDurationSec === "number" && params.minDurationSec > 0 ? params.minDurationSec : 0;
  const fetchCount = Math.max(1, Math.min(25, wantMinDur > 0 ? params.limit * 2 + 4 : params.limit));

  const u = new URL("https://api.pexels.com/videos/search");
  u.searchParams.set("query", params.query);
  u.searchParams.set("per_page", String(fetchCount));
  if (params.orientation && params.orientation !== "any") {
    u.searchParams.set("orientation", params.orientation);
  }

  try {
    const resp = await fetch(u.toString(), {
      headers: { Authorization: apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const videos = Array.isArray(data?.videos) ? data.videos : [];
    const mapped = videos
      .map((v: any): StockMediaItem | null => {
        const files: any[] = Array.isArray(v?.video_files) ? v.video_files : [];
        const mp4s = files.filter((f) => String(f?.file_type || "").includes("mp4") && f?.link);
        if (mp4s.length === 0) return null;

        // Prefer HD (max side between 960 and 1920) over ultra-heavy 4K or tiny 360p
        const scored = mp4s
          .map((f) => {
            const maxDim = Math.max(Number(f.width || 0), Number(f.height || 0));
            const distFrom1080 = Math.abs(maxDim - 1920);
            const penalty = maxDim > 2200 ? 1500 : maxDim < 720 ? 1200 : 0;
            return { f, score: distFrom1080 + penalty };
          })
          .sort((a, b) => a.score - b.score);
        const best = scored[0].f;
        const w = Number(best.width || v.width) || undefined;
        const h = Number(best.height || v.height) || undefined;

        const { title: realTitle, slugTags } = extractPexelsVideoTitle(v.url, params.query, v.id);
        // Use mid-clip frame from video_pictures[] (~45% into the clip) instead of frame 0 (often black/blurry!)
        const pics: any[] = Array.isArray(v?.video_pictures) ? v.video_pictures : [];
        const midPic =
          pics.length >= 3
            ? pics[Math.floor(pics.length * 0.45)]?.picture
            : pics[0]?.picture;

        return {
          id: `pexels_vid_${v.id}`,
          mediaType: "video",
          source: "pexels",
          title: realTitle,
          query: params.query,
          tags: Array.from(new Set([...slugTags, "pexels", "video", "b-roll"])),
          width: w,
          height: h,
          orientation: inferOrientation(w, h),
          durationSec: Number(v.duration) || undefined,
          author: String(v?.user?.name || "Pexels").trim(),
          license: "Pexels License (Gratis para uso comercial, sin atribución obligatoria)",
          sourceUrl: v.url ? String(v.url) : undefined,
          previewUrl: midPic ? String(midPic) : v.image ? String(v.image) : undefined,
          remoteUrl: String(best.link),
          cachedLocally: false,
        };
      })
      .filter((x: StockMediaItem | null): x is StockMediaItem => Boolean(x));

    if (wantMinDur > 0) {
      const longEnough = mapped.filter((x) => (x.durationSec ?? 0) >= wantMinDur);
      if (longEnough.length >= Math.min(2, params.limit)) {
        return longEnough.slice(0, params.limit);
      }
      // Prioritize longer clips first if not enough met strict threshold
      return [...mapped].sort((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0)).slice(0, params.limit);
    }
    return mapped.slice(0, params.limit);
  } catch (err) {
    console.warn("[stockService] Pexels videos error:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Search Pixabay Photos API (https://pixabay.com/api/)
 */
async function searchPixabayPhotos(params: {
  query: string;
  orientation?: StockOrientation;
  limit: number;
}): Promise<StockMediaItem[]> {
  const apiKey = process.env.PIXABAY_API_KEY?.trim();
  if (!apiKey) return [];

  const u = new URL("https://pixabay.com/api/");
  u.searchParams.set("key", apiKey);
  u.searchParams.set("q", params.query);
  u.searchParams.set("image_type", "photo");
  u.searchParams.set("safesearch", "true");
  u.searchParams.set("per_page", String(Math.max(3, Math.min(20, params.limit))));
  if (params.orientation === "landscape") u.searchParams.set("orientation", "horizontal");
  else if (params.orientation === "portrait") u.searchParams.set("orientation", "vertical");

  try {
    const resp = await fetch(u.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const hits = Array.isArray(data?.hits) ? data.hits : [];
    return hits
      .slice(0, params.limit)
      .map((h: any): StockMediaItem | null => {
        const remoteUrl = h.largeImageURL || h.webformatURL;
        if (!remoteUrl) return null;
        const w = Number(h.imageWidth || h.webformatWidth) || undefined;
        const hPx = Number(h.imageHeight || h.webformatHeight) || undefined;
        const tags = String(h.tags || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        return {
          id: `pixabay_img_${h.id}`,
          mediaType: "image",
          source: "pixabay",
          title: tags.slice(0, 4).join(", ") || params.query,
          query: params.query,
          tags,
          width: w,
          height: hPx,
          orientation: inferOrientation(w, hPx),
          author: String(h.user || "Pixabay").trim(),
          license: "Pixabay Content License (Gratis para uso comercial)",
          sourceUrl: h.pageURL ? String(h.pageURL) : undefined,
          previewUrl: h.webformatURL || h.previewURL || remoteUrl,
          remoteUrl,
          cachedLocally: false,
        };
      })
      .filter((x: StockMediaItem | null): x is StockMediaItem => Boolean(x));
  } catch (err) {
    console.warn("[stockService] Pixabay photos error:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Search Pixabay Videos API (https://pixabay.com/api/videos/)
 */
async function searchPixabayVideos(params: {
  query: string;
  orientation?: StockOrientation;
  limit: number;
  minDurationSec?: number;
}): Promise<StockMediaItem[]> {
  const apiKey = process.env.PIXABAY_API_KEY?.trim();
  if (!apiKey) return [];

  const wantMinDur = typeof params.minDurationSec === "number" && params.minDurationSec > 0 ? params.minDurationSec : 0;
  const u = new URL("https://pixabay.com/api/videos/");
  u.searchParams.set("key", apiKey);
  u.searchParams.set("q", params.query);
  u.searchParams.set("safesearch", "true");
  u.searchParams.set("per_page", String(Math.max(3, Math.min(25, wantMinDur > 0 ? params.limit * 2 + 4 : params.limit))));

  try {
    const resp = await fetch(u.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const hits = Array.isArray(data?.hits) ? data.hits : [];
    const parsed = hits
      .map((h: any): StockMediaItem | null => {
        const vids = h?.videos || {};
        // Prefer medium (720p/1080p) or large (1080p) — crisp & fast to render
        const chosen = vids.medium?.url ? vids.medium : vids.large?.url ? vids.large : vids.small;
        if (!chosen?.url) return null;
        const w = Number(chosen.width) || undefined;
        const hPx = Number(chosen.height) || undefined;
        const orient = inferOrientation(w, hPx);
        const tags = String(h.tags || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        return {
          id: `pixabay_vid_${h.id}`,
          mediaType: "video",
          source: "pixabay",
          title: tags.slice(0, 4).join(", ") || `${params.query} (Pixabay Video)`,
          query: params.query,
          tags,
          width: w,
          height: hPx,
          orientation: orient,
          durationSec: Number(h.duration) || undefined,
          author: String(h.user || "Pixabay").trim(),
          license: "Pixabay Content License (Gratis para uso comercial)",
          sourceUrl: h.pageURL ? String(h.pageURL) : undefined,
          previewUrl: chosen.thumbnail || undefined,
          remoteUrl: String(chosen.url),
          cachedLocally: false,
        };
      })
      .filter((x: StockMediaItem | null): x is StockMediaItem => Boolean(x));

    // Soft-prefer requested orientation & minDurationSec if Pixabay returned mixed clips
    let pool = parsed;
    if (params.orientation && params.orientation !== "any") {
      const exact = pool.filter((x) => x.orientation === params.orientation);
      if (exact.length > 0) pool = exact;
    }
    if (wantMinDur > 0) {
      const longEnough = pool.filter((x) => (x.durationSec ?? 0) >= wantMinDur);
      if (longEnough.length >= Math.min(2, params.limit)) {
        return longEnough.slice(0, params.limit);
      }
      return [...pool].sort((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0)).slice(0, params.limit);
    }
    return pool.slice(0, params.limit);
  } catch (err) {
    console.warn("[stockService] Pixabay videos error:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Fallback Openverse CC0/PDM Images (zero API key required)
 */
async function searchOpenverseImages(params: {
  query: string;
  orientation?: StockOrientation;
  limit: number;
}): Promise<StockMediaItem[]> {
  const u = new URL("https://api.openverse.org/v1/images/");
  u.searchParams.set("q", params.query);
  u.searchParams.set("license", "cc0,pdm");
  u.searchParams.set("page_size", String(Math.max(2, Math.min(12, params.limit))));
  if (params.orientation === "landscape") u.searchParams.set("aspect_ratio", "wide");
  else if (params.orientation === "portrait") u.searchParams.set("aspect_ratio", "tall");
  else if (params.orientation === "square") u.searchParams.set("aspect_ratio", "square");

  try {
    const resp = await fetch(u.toString(), {
      headers: {
        "User-Agent": "NexusAgents-RemotionServer/1.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(9_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    return results
      .slice(0, params.limit)
      .map((item: any): StockMediaItem | null => {
        if (!item?.url || !/^https?:\/\//i.test(String(item.url))) return null;
        const w = Number(item.width) || undefined;
        const h = Number(item.height) || undefined;
        return {
          id: `ov_img_${item.id}`,
          mediaType: "image",
          source: "openverse",
          title: String(item.title || params.query).trim(),
          query: params.query,
          tags: [params.query, "openverse", "cc0"],
          width: w,
          height: h,
          orientation: inferOrientation(w, h),
          author: String(item.creator || "CC0 Community").trim(),
          license: `${String(item.license || "cc0").toUpperCase()} (Dominio Público)`,
          sourceUrl: item.foreign_landing_url ? String(item.foreign_landing_url) : undefined,
          previewUrl: item.thumbnail || item.url,
          remoteUrl: String(item.url),
          cachedLocally: false,
        };
      })
      .filter((x: StockMediaItem | null): x is StockMediaItem => Boolean(x));
  } catch {
    return [];
  }
}

/**
 * Unified multi-source stock search supporting strict `image`, strict `video`, or balanced `both`!
 */
export async function searchStockMedia(params: {
  query: string;
  mediaType?: StockMediaFilter;
  orientation?: StockOrientation;
  source?: StockSourceFilter;
  limit?: number;
  minDurationSec?: number;
}): Promise<{
  query: string;
  mediaType: StockMediaFilter;
  orientation: StockOrientation;
  providersActive: { pexels: boolean; pixabay: boolean; openverse: boolean };
  images: StockMediaItem[];
  videos: StockMediaItem[];
  results: StockMediaItem[];
}> {
  const query = String(params.query || "").trim();
  const mediaType: StockMediaFilter =
    params.mediaType === "image" || params.mediaType === "video" || params.mediaType === "both"
      ? params.mediaType
      : "both";
  const orientation: StockOrientation =
    params.orientation === "landscape" ||
    params.orientation === "portrait" ||
    params.orientation === "square"
      ? params.orientation
      : "any";
  const source: StockSourceFilter =
    params.source === "pexels" || params.source === "pixabay" || params.source === "openverse"
      ? params.source
      : "all";
  const limit = Math.max(1, Math.min(20, Number(params.limit) || 8));
  const minDurationSec =
    typeof params.minDurationSec === "number" && Number.isFinite(params.minDurationSec) && params.minDurationSec > 0
      ? params.minDurationSec
      : undefined;

  const providersActive = getStockProvidersStatus();
  if (!query) {
    return { query: "", mediaType, orientation, providersActive, images: [], videos: [], results: [] };
  }

  const wantImages = mediaType === "image" || mediaType === "both";
  const wantVideos = mediaType === "video" || mediaType === "both";
  const perSourceLimit = Math.max(3, Math.ceil(limit / 2) + 1);

  const allowPexels = source === "all" || source === "pexels";
  const allowPixabay = source === "all" || source === "pixabay";
  const allowOpenverse = source === "all" || source === "openverse";

  const [pxImgs, pbImgs, ovImgs, pxVids, pbVids] = await Promise.all([
    wantImages && allowPexels ? searchPexelsPhotos({ query, orientation, limit: perSourceLimit }) : Promise.resolve([]),
    wantImages && allowPixabay ? searchPixabayPhotos({ query, orientation, limit: perSourceLimit }) : Promise.resolve([]),
    wantImages && allowOpenverse && (!providersActive.pexels || !providersActive.pixabay || source === "openverse")
      ? searchOpenverseImages({ query, orientation, limit: perSourceLimit })
      : Promise.resolve([]),
    wantVideos && allowPexels ? searchPexelsVideos({ query, orientation, limit: perSourceLimit, minDurationSec }) : Promise.resolve([]),
    wantVideos && allowPixabay ? searchPixabayVideos({ query, orientation, limit: perSourceLimit, minDurationSec }) : Promise.resolve([]),
  ]);

  // Interleave Pexels & Pixabay cleanly for diversity
  const interleave = (a: StockMediaItem[], b: StockMediaItem[], c: StockMediaItem[] = []) => {
    const out: StockMediaItem[] = [];
    const maxLen = Math.max(a.length, b.length, c.length);
    for (let i = 0; i < maxLen; i++) {
      if (a[i]) out.push(a[i]);
      if (b[i]) out.push(b[i]);
      if (c[i]) out.push(c[i]);
    }
    return out;
  };

  const images = interleave(pxImgs, pbImgs, ovImgs).slice(0, mediaType === "both" ? Math.ceil(limit / 2) : limit);
  const videos = interleave(pxVids, pbVids).slice(0, mediaType === "both" ? Math.ceil(limit / 2) : limit);

  let results: StockMediaItem[];
  if (mediaType === "image") {
    results = images.slice(0, limit);
  } else if (mediaType === "video") {
    results = videos.slice(0, limit);
  } else {
    // Balanced mix: alternate video & image so the agent gets a true combination!
    results = interleave(videos, images).slice(0, limit);
  }

  return {
    query,
    mediaType,
    orientation,
    providersActive,
    images,
    videos,
    results,
  };
}

/**
 * Downloads a remote stock image or HD video into media/stock/ with catalog caching
 * so Remotion renders locally at full speed with ZERO 403 / timeout risk!
 */
export async function cacheStockItemLocally(params: {
  item: StockMediaItem;
  mediaDir: string;
  baseUrl: string;
}): Promise<StockMediaItem> {
  const { item, mediaDir, baseUrl } = params;
  const stockDir = getStockDir(mediaDir);
  const catalog = readStockCatalog(stockDir);

  // Check if this exact stock ID is already cached on disk
  for (const [existingFile, meta] of Object.entries(catalog)) {
    if (meta?.id === item.id) {
      const existingPath = path.join(stockDir, existingFile);
      if (fs.existsSync(existingPath) && fs.statSync(existingPath).size > 1024) {
        const url = `${baseUrl}/media/stock/${encodeURIComponent(existingFile)}`;
        return {
          ...item,
          fileName: existingFile,
          localPath: existingPath,
          url,
          previewUrl: url,
          sizeBytes: fs.statSync(existingPath).size,
          cachedLocally: true,
        };
      }
    }
  }

  const remoteUrl = item.remoteUrl;
  if (!remoteUrl || !/^https?:\/\//i.test(remoteUrl)) {
    throw new Error(`El recurso de stock "${item.title}" no tiene URL de descarga válida.`);
  }

  const resp = await fetch(remoteUrl, {
    headers: {
      "User-Agent": "NexusAgents-RemotionServer/1.0",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(45_000),
  });
  if (!resp.ok || !resp.body) {
    throw new Error(`No se pudo descargar el recurso de stock (${resp.status}) desde ${item.source}.`);
  }

  const ct = String(resp.headers.get("content-type") || "").toLowerCase();
  let ext = item.mediaType === "video" ? ".mp4" : ".jpg";
  if (ct.includes("png")) ext = ".png";
  else if (ct.includes("webp")) ext = ".webp";
  else if (ct.includes("webm")) ext = ".webm";
  else if (ct.includes("jpeg") || ct.includes("jpg")) ext = ".jpg";

  // Name saved file after its REAL visual title (so filenames remain truthful even after visual sheets are pruned!)
  const safeFile = `${item.mediaType}_${item.source}_${slugify(item.title || item.query)}_${item.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(-10)}${ext}`;
  const destPath = path.join(stockDir, safeFile);

  await pipeline(Readable.fromWeb(resp.body as any), fs.createWriteStream(destPath));
  const st = fs.statSync(destPath);
  if (st.size < 1024) {
    try { fs.unlinkSync(destPath); } catch {}
    throw new Error(`El archivo descargado desde ${item.source} quedó vacío.`);
  }

  const localUrl = `${baseUrl}/media/stock/${encodeURIComponent(safeFile)}`;
  const cachedEntry: StockMediaItem = {
    ...item,
    fileName: safeFile,
    localPath: destPath,
    url: localUrl,
    previewUrl: localUrl,
    sizeBytes: st.size,
    cachedLocally: true,
  };

  catalog[safeFile] = cachedEntry;
  writeStockCatalog(stockDir, catalog);
  return cachedEntry;
}

/**
 * Selects and downloads 1..N stock items for a single query (or a batch of scene requests!)
 * strictly honoring `image`, `video`, or `both` (balanced mix).
 */
export async function selectAndCacheStockMedia(params: {
  mediaDir: string;
  baseUrl: string;
  query?: string;
  mediaType?: StockMediaFilter;
  orientation?: StockOrientation;
  source?: StockSourceFilter;
  count?: number;
  remoteUrl?: string;
  itemId?: string;
  title?: string;
}): Promise<{
  mediaType: StockMediaFilter;
  items: StockMediaItem[];
  primary: StockMediaItem | null;
}> {
  const mediaType: StockMediaFilter =
    params.mediaType === "image" || params.mediaType === "video" || params.mediaType === "both"
      ? params.mediaType
      : "both";
  const count = Math.max(1, Math.min(8, Number(params.count) || (mediaType === "both" ? 2 : 1)));

  // Direct URL download if agent picked a specific item from search_stock
  if (params.remoteUrl && /^https?:\/\//i.test(params.remoteUrl)) {
    const inferredType: StockMediaType =
      mediaType === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(params.remoteUrl)
        ? "video"
        : "image";
    const cached = await cacheStockItemLocally({
      item: {
        id: params.itemId || `direct_${Date.now()}`,
        mediaType: inferredType,
        source: params.remoteUrl.includes("pexels")
          ? "pexels"
          : params.remoteUrl.includes("pixabay")
            ? "pixabay"
            : "openverse",
        title: params.title || params.query || "Recurso de stock",
        query: params.query,
        tags: params.query ? [params.query] : [],
        author: "Stock Library",
        license: "Libre de derechos",
        remoteUrl: params.remoteUrl,
        cachedLocally: false,
      },
      mediaDir: params.mediaDir,
      baseUrl: params.baseUrl,
    });
    return { mediaType: inferredType, items: [cached], primary: cached };
  }

  const query = String(params.query || "").trim();
  if (!query) {
    throw new Error("Debes proporcionar 'query' (o 'remoteUrl') para seleccionar stock.");
  }

  const search = await searchStockMedia({
    query,
    mediaType,
    orientation: params.orientation,
    source: params.source,
    limit: Math.max(6, count * 3),
  });

  // Pick candidates respecting `both` (guarantee at least 1 video + 1 image when count >= 2!)
  const candidates: StockMediaItem[] = [];
  if (mediaType === "both" && count >= 2) {
    const halfVids = Math.ceil(count / 2);
    const halfImgs = count - halfVids;
    candidates.push(...search.videos.slice(0, halfVids + 2), ...search.images.slice(0, halfImgs + 2));
  } else {
    candidates.push(...search.results);
  }

  const downloaded: StockMediaItem[] = [];
  const targetVids = mediaType === "video" ? count : mediaType === "both" ? Math.ceil(count / 2) : 0;
  const targetImgs = mediaType === "image" ? count : mediaType === "both" ? count - targetVids : 0;
  let gotVids = 0;
  let gotImgs = 0;

  for (const cand of candidates) {
    if (downloaded.length >= count) break;
    if (mediaType === "both") {
      if (cand.mediaType === "video" && gotVids >= targetVids && search.images.length > gotImgs) continue;
      if (cand.mediaType === "image" && gotImgs >= targetImgs && search.videos.length > gotVids) continue;
    }
    try {
      const cached = await cacheStockItemLocally({
        item: cand,
        mediaDir: params.mediaDir,
        baseUrl: params.baseUrl,
      });
      downloaded.push(cached);
      if (cached.mediaType === "video") gotVids++;
      else gotImgs++;
    } catch (err) {
      console.warn(`[stockService] Skipping failed download (${cand.id}):`, err instanceof Error ? err.message : err);
    }
  }

  if (downloaded.length === 0) {
    throw new Error(
      `No se encontraron recursos de stock descargables para "${query}" (mediaType=${mediaType}). Prueba con términos más generales en inglés.`,
    );
  }

  return {
    mediaType,
    items: downloaded,
    primary: downloaded[0] || null,
  };
}
