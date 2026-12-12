import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type WebImageSourceFilter = "all" | "web" | "wikimedia" | "wikipedia";
export type WebImageOrientation = "landscape" | "portrait" | "square" | "any";

export interface WebImageItem {
  id: string;
  source: "wikimedia" | "wikipedia" | "duckduckgo" | "bing" | "direct-url" | "local";
  title: string;
  query?: string;
  width?: number;
  height?: number;
  orientation?: WebImageOrientation;
  domain?: string;
  license?: string;
  sourcePageUrl?: string;
  thumbnailUrl?: string;
  remoteUrl?: string;
  fileName?: string;
  localPath?: string;
  url?: string;
  sizeBytes?: number;
  mimeType?: string;
  cachedLocally: boolean;
}

const CATALOG_FILE = "catalog.json";
const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
export const WIKIMEDIA_UA =
  "NexusAgents-RemotionServer/1.7 (https://nexusagents.thisoftcore.com; media-bot@thisoftcore.com)";

export function isWikimediaUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return /(^|\.)(wikimedia|wikipedia)\.org$/.test(host);
  } catch {
    return false;
  }
}

function buildWikimediaFallbackUrls(rawUrl: string): string[] {
  const out: string[] = [];
  try {
    const u = new URL(rawUrl);
    if (!/(^|\.)(wikimedia|wikipedia)\.org$/i.test(u.hostname)) return out;
    const cleanPath = u.pathname;
    // Pattern: /wikipedia/<proj>/thumb/<h1/h2>/<Filename>/<N>px-<Filename>(.png)?
    const m = cleanPath.match(/^(\/wikipedia\/[^/]+)\/thumb\/([^/]+\/[^/]+\/([^/]+))\/[^/]+$/);
    if (m) {
      const [, projPrefix, origRel, fileName] = m;
      const isSvg = /\.svg$/i.test(fileName);
      if (!isSvg) {
        // Direct original bitmap on upload.wikimedia.org bypasses thumb.wikimedia.org 429 throttling!
        out.push(`https://upload.wikimedia.org${projPrefix}/${origRel}`);
      } else {
        // Wikimedia standard pre-cached raster widths for SVGs (960px & 500px avoid 400 on non-standard sizes like 1024px)
        out.push(`https://upload.wikimedia.org${projPrefix}/thumb/${origRel}/960px-${fileName}.png`);
        out.push(`https://upload.wikimedia.org${projPrefix}/thumb/${origRel}/500px-${fileName}.png`);
      }
    }
    // Also try clean upload.wikimedia.org without utm query params if host was thumb.wikimedia.org
    if (u.hostname === "thumb.wikimedia.org") {
      out.push(`https://upload.wikimedia.org${cleanPath}`);
    } else if (u.search) {
      out.push(`${u.origin}${cleanPath}`);
    }
  } catch {
    // Ignore malformed URLs
  }
  return Array.from(new Set(out)).filter((x) => x !== rawUrl);
}

/**
 * Resilient remote image fetcher used by download_web_image, enhance_subject, remove_background,
 * prepare_background, extract_palette and asset contact sheets.
 * - Uses Wikimedia's required identifying User-Agent on *.wikimedia.org / *.wikipedia.org
 * - Retries transient HTTP 429/503 with short backoff
 * - Automatically falls back from throttled thumb.wikimedia.org URLs to upload.wikimedia.org originals
 * - Retries 403 hotlink blocks once without Referer
 */
export async function fetchRemoteImageWithRetry(
  remoteUrl: string,
  timeoutMs = 22_000,
): Promise<Response> {
  const candidates = [remoteUrl, ...buildWikimediaFallbackUrls(remoteUrl)];
  let lastResp: Response | null = null;
  let lastErr: unknown = null;

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    const targetUrl = candidates[cIdx];
    const isWiki = isWikimediaUrl(targetUrl);
    const maxAttempts = isWiki ? 2 : 2;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const headers: Record<string, string> = {
        "User-Agent": isWiki ? WIKIMEDIA_UA : BROWSER_UA,
        Accept: "image/avif,image/webp,image/apng,image/png,image/jpeg,image/*,*/*;q=0.8",
      };
      if (!isWiki && attempt === 0) {
        try {
          headers.Referer = new URL(targetUrl).origin + "/";
        } catch {}
      }

      try {
        const resp = await fetch(targetUrl, {
          headers,
          redirect: "follow",
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (resp.ok) return resp;
        lastResp = resp;

        // On 429/503, pause briefly and either retry or move to next fallback (e.g. upload.wikimedia.org original)
        if (resp.status === 429 || resp.status === 503) {
          const retryAfterSec = Number(resp.headers.get("retry-after") || "0");
          const waitMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0 && retryAfterSec <= 3
              ? retryAfterSec * 1000
              : 650 + attempt * 700;
          await new Promise((r) => setTimeout(r, waitMs));
          // If Wikimedia thumb rate-limited, jump right to the upload.wikimedia.org original fallback!
          if (isWiki && cIdx === 0 && candidates.length > 1) break;
          continue;
        }

        // On 403 for non-Wikimedia, retry once without Referer (attempt 1 omits Referer)
        if (resp.status === 403 && !isWiki && attempt === 0) {
          continue;
        }

        // On 400/404 for Wikimedia thumb size (e.g. 1024px rejected by Varnish), jump to next fallback immediately
        if (isWiki && (resp.status === 400 || resp.status === 404 || resp.status === 403)) {
          break;
        }
        break;
      } catch (err) {
        lastErr = err;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }
  }

  if (lastResp) return lastResp;
  throw lastErr instanceof Error ? lastErr : new Error("Error de red descargando imagen remota.");
}

export function getWebImagesDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "web-images");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function readCatalog(dir: string): Record<string, Partial<WebImageItem>> {
  const p = path.join(dir, CATALOG_FILE);
  if (!fs.existsSync(p)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeCatalog(dir: string, map: Record<string, Partial<WebImageItem>>): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, CATALOG_FILE), JSON.stringify(map, null, 2) + "\n", "utf-8");
}

function slugify(raw: string): string {
  return (
    String(raw || "web_img")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "web_img"
  );
}

function inferOrientation(w?: number, h?: number): WebImageOrientation {
  if (!w || !h) return "any";
  const r = w / h;
  if (r > 1.15) return "landscape";
  if (r < 0.87) return "portrait";
  return "square";
}

function extractDomain(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return undefined;
  }
}

export function isWatermarkedDomain(url: string): boolean {
  return /(shutterstock|gettyimages|istockphoto|alamy|dreamstime|123rf|depositphotos|vecteezy|stock\.adobe|magnific|freepik|rawpixel|elements\.envato|envato|canva\.com|stockcake|pngwing|pngtree|pngegg|cleanpng|favpng|pngitem|kindpng|nicepng|seekpng|toppng|vhv\.rs|pngkey|pngfind|pngaaa|imgbin|kissclipart|pngmart|pngall|pngplay|pngguru|hiclipart|dlpng|watermark|mockup[-_]?template|preview[-_]?watermark)/i.test(
    url,
  );
}

export function listLocalWebImages(mediaDir: string, baseUrl: string): WebImageItem[] {
  const dir = getWebImagesDir(mediaDir);
  const catalog = readCatalog(dir);
  const files = fs
    .readdirSync(dir)
    .filter((f) => /\.(jpg|jpeg|png|webp|gif)$/i.test(f));

  const items: WebImageItem[] = [];
  for (const fileName of files) {
    const fullPath = path.join(dir, fileName);
    const st = fs.statSync(fullPath);
    if (!st.isFile() || st.size < 1024) continue;
    const meta = catalog[fileName] || {};
    const url = `${baseUrl}/media/web-images/${encodeURIComponent(fileName)}`;
    items.push({
      id: meta.id || `local_web_${fileName}`,
      source: (meta.source as WebImageItem["source"]) || "local",
      title: meta.title || path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, " "),
      query: meta.query,
      width: meta.width,
      height: meta.height,
      orientation: meta.orientation || inferOrientation(meta.width, meta.height),
      domain: meta.domain,
      license: meta.license,
      sourcePageUrl: meta.sourcePageUrl,
      thumbnailUrl: url,
      remoteUrl: meta.remoteUrl,
      fileName,
      localPath: fullPath,
      url,
      sizeBytes: st.size,
      mimeType: meta.mimeType,
      cachedLocally: true,
    });
  }
  return items;
}

/**
 * 1. Wikimedia Commons Image Search API — goldmine for historical photos, brands, people, places, architecture.
 */
async function searchWikimediaImages(params: {
  query: string;
  limit: number;
  minWidth: number;
}): Promise<WebImageItem[]> {
  const u = new URL("https://commons.wikimedia.org/w/api.php");
  u.searchParams.set("action", "query");
  u.searchParams.set("generator", "search");
  u.searchParams.set("gsrsearch", `filetype:bitmap ${params.query}`);
  u.searchParams.set("gsrnamespace", "6");
  u.searchParams.set("gsrlimit", String(Math.min(20, Math.max(8, params.limit * 2))));
  u.searchParams.set("prop", "imageinfo");
  u.searchParams.set("iiprop", "url|size|mime|extmetadata");
  u.searchParams.set("iiurlwidth", "1600");
  u.searchParams.set("format", "json");

  try {
    const resp = await fetch(u.toString(), {
      headers: {
        "User-Agent": "NexusAgents-RemotionServer/1.0 (https://nexusagents.thisoftcore.com)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const pages = Object.values(data?.query?.pages || {}) as any[];

    const out: WebImageItem[] = [];
    for (const p of pages) {
      const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
      if (!info) continue;
      const mime = String(info.mime || "").toLowerCase();
      if (!/^image\/(jpeg|jpg|png|webp)$/.test(mime)) continue;

      const origW = Number(info.width) || 0;
      const origH = Number(info.height) || 0;
      if (origW < params.minWidth && origH < params.minWidth) continue;

      // Prefer direct upload.wikimedia.org original up to 3400px (avoids thumb.wikimedia.org 429 rate limits)
      const downloadUrl =
        origW > 3400 && info.thumburl ? String(info.thumburl) : String(info.url || "");
      if (!downloadUrl) continue;

      const effectiveW = origW > 3400 && info.thumbwidth ? Number(info.thumbwidth) : origW;
      const effectiveH = origW > 3400 && info.thumbheight ? Number(info.thumbheight) : origH;
      const cleanTitle = String(p.title || "")
        .replace(/^File:/i, "")
        .replace(/\.[a-z0-9]+$/i, "")
        .replace(/_/g, " ")
        .trim();
      const lic = info?.extmetadata?.LicenseShortName?.value
        ? String(info.extmetadata.LicenseShortName.value)
        : "Wikimedia Commons";

      out.push({
        id: `wm_${p.pageid}`,
        source: "wikimedia",
        title: cleanTitle || params.query,
        query: params.query,
        width: effectiveW,
        height: effectiveH,
        orientation: inferOrientation(effectiveW, effectiveH),
        domain: "commons.wikimedia.org",
        license: lic,
        sourcePageUrl: info.descriptionurl ? String(info.descriptionurl) : undefined,
        thumbnailUrl: info.thumburl ? String(info.thumburl) : downloadUrl,
        remoteUrl: downloadUrl,
        mimeType: mime,
        cachedLocally: false,
      });
      if (out.length >= params.limit) break;
    }
    return out;
  } catch (err) {
    console.warn("[webImageService] Wikimedia search error:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * 2. Wikipedia Lead Images API (ES + EN) — catches iconic official photos for biographies, companies, cities, landmarks.
 */
async function searchWikipediaLeadImages(params: {
  query: string;
  limit: number;
  minWidth: number;
}): Promise<WebImageItem[]> {
  const fetchLang = async (lang: "es" | "en"): Promise<WebImageItem[]> => {
    const u = new URL(`https://${lang}.wikipedia.org/w/api.php`);
    u.searchParams.set("action", "query");
    u.searchParams.set("generator", "search");
    u.searchParams.set("gsrsearch", params.query);
    u.searchParams.set("gsrlimit", String(Math.min(8, Math.max(4, params.limit))));
    u.searchParams.set("prop", "pageimages|info");
    u.searchParams.set("piprop", "original|thumbnail");
    u.searchParams.set("pithumbsize", "1280");
    u.searchParams.set("inprop", "url");
    u.searchParams.set("format", "json");

    try {
      const resp = await fetch(u.toString(), {
        headers: {
          "User-Agent": "NexusAgents-RemotionServer/1.0 (https://nexusagents.thisoftcore.com)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8_000),
      });
      if (!resp.ok) return [];
      const data: any = await resp.json();
      const pages = Object.values(data?.query?.pages || {}) as any[];
      const items: WebImageItem[] = [];
      for (const p of pages) {
        const img = p?.thumbnail || p?.original;
        const orig = p?.original || p?.thumbnail;
        if (!img?.source) continue;
        const srcUrl = String(img.source);
        if (/\.svg(\.png)?$/i.test(orig?.source || "") && (img.width || 0) < 400) continue;
        const w = Number(img.width || orig?.width) || 0;
        const h = Number(img.height || orig?.height) || 0;
        if (w < Math.min(400, params.minWidth) && h < Math.min(400, params.minWidth)) continue;
        items.push({
          id: `wp_${lang}_${p.pageid}`,
          source: "wikipedia",
          title: `${String(p.title || params.query).trim()} (Wikipedia ${lang.toUpperCase()})`,
          query: params.query,
          width: w || undefined,
          height: h || undefined,
          orientation: inferOrientation(w, h),
          domain: `${lang}.wikipedia.org`,
          license: "Wikipedia / Wikimedia",
          sourcePageUrl: p.fullurl ? String(p.fullurl) : undefined,
          thumbnailUrl: srcUrl,
          remoteUrl: srcUrl,
          cachedLocally: false,
        });
      }
      return items;
    } catch {
      return [];
    }
  };

  const [esItems, enItems] = await Promise.all([fetchLang("es"), fetchLang("en")]);
  const seen = new Set<string>();
  const merged: WebImageItem[] = [];
  for (const it of [...enItems, ...esItems]) {
    const key = (it.remoteUrl || "").split("/").pop() || it.id;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(it);
    if (merged.length >= params.limit) break;
  }
  return merged;
}

/**
 * 3. Open Web Image Search via DuckDuckGo i.js (with Bing Images fallback) — finds ANY real photo across the open web!
 */
let lastOpenWebReqAt = 0;
async function paceOpenWebRequest(minGapMs = 650): Promise<void> {
  const now = Date.now();
  const waitMs = lastOpenWebReqAt + minGapMs - now;
  lastOpenWebReqAt = Math.max(now, lastOpenWebReqAt + minGapMs);
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 2500)));
  }
}

async function searchDuckDuckGoImages(params: {
  query: string;
  limit: number;
  minWidth: number;
}): Promise<WebImageItem[]> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await paceOpenWebRequest(attempt === 0 ? 500 : 1200);
      // Step A: acquire vqd token
      const tokenResp = await fetch(
        `https://duckduckgo.com/?q=${encodeURIComponent(params.query)}&iax=images&ia=images`,
        {
          headers: {
            "User-Agent": BROWSER_UA,
            Accept: "text/html,application/xhtml+xml",
            "Accept-Language": "en-US,en;q=0.9,es;q=0.8",
          },
          signal: AbortSignal.timeout(9_000),
        },
      );
      if (!tokenResp.ok) {
        if (attempt === 0) continue;
        return [];
      }
      const html = await tokenResp.text();
      const vqdMatch =
        html.match(/vqd=["']?([0-9-]+)["']?/i) ||
        html.match(/vqd%3D([0-9-]+)/i);
      if (!vqdMatch?.[1]) {
        if (attempt === 0) continue;
        return [];
      }
      const vqd = vqdMatch[1];

      // Step B: fetch JSON image results
      const u = new URL("https://duckduckgo.com/i.js");
      u.searchParams.set("l", "wt-wt");
      u.searchParams.set("o", "json");
      u.searchParams.set("q", params.query);
      u.searchParams.set("vqd", vqd);
      u.searchParams.set("f", ",,,");
      u.searchParams.set("p", "1"); // moderate safe search

      const imgResp = await fetch(u.toString(), {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "application/json, text/javascript, */*; q=0.01",
          Referer: "https://duckduckgo.com/",
        },
        signal: AbortSignal.timeout(9_000),
      });
      if (!imgResp.ok) {
        if (attempt === 0) continue;
        return [];
      }
      const data: any = await imgResp.json();
      const results = Array.isArray(data?.results) ? data.results : [];

      const out: WebImageItem[] = [];
      for (const r of results) {
        const imgUrl = String(r?.image || "").trim();
        if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) continue;
        if (isWatermarkedDomain(imgUrl)) continue;
        const w = Number(r.width) || 0;
        const h = Number(r.height) || 0;
        if ((w > 0 && w < params.minWidth) && (h > 0 && h < params.minWidth)) continue;

        const hash = crypto.createHash("sha1").update(imgUrl).digest("hex").slice(0, 10);
        out.push({
          id: `ddg_${hash}`,
          source: "duckduckgo",
          title: String(r.title || params.query).trim(),
          query: params.query,
          width: w || undefined,
          height: h || undefined,
          orientation: inferOrientation(w, h),
          domain: extractDomain(imgUrl),
          license: "Web Pública (revisar derechos editoriales/fair use)",
          sourcePageUrl: r.url ? String(r.url) : undefined,
          thumbnailUrl: r.thumbnail ? String(r.thumbnail) : imgUrl,
          remoteUrl: imgUrl,
          cachedLocally: false,
        });
        if (out.length >= params.limit) break;
      }
      if (out.length > 0 || attempt === 1) return out;
    } catch (err) {
      if (attempt === 1) {
        console.warn("[webImageService] DuckDuckGo images error:", err instanceof Error ? err.message : err);
        return [];
      }
    }
  }
  return [];
}

/**
 * 3b. Open Web Image Search Fallback via Bing Images metadata extraction (with retry on rate-limit)
 */
async function searchBingImages(params: {
  query: string;
  limit: number;
  minWidth: number;
}): Promise<WebImageItem[]> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await paceOpenWebRequest(attempt === 0 ? 500 : 1200);
      const u = new URL("https://www.bing.com/images/search");
      u.searchParams.set("q", params.query);
      u.searchParams.set("form", "HDRSC3");
      u.searchParams.set("first", "1");

      const resp = await fetch(u.toString(), {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9,es;q=0.8",
        },
        signal: AbortSignal.timeout(9_000),
      });
      if (!resp.ok) {
        if (attempt === 0) continue;
        return [];
      }
      const html = await resp.text();

      // Bing embeds clean JSON metadata inside m="{&quot;murl&quot;:...}" attributes on each tile
      const out: WebImageItem[] = [];
      const seen = new Set<string>();
      const attrRegex = /m="(\{&quot;[^"]+&quot;\})"/g;
      let match: RegExpExecArray | null;
      while ((match = attrRegex.exec(html)) !== null) {
        try {
          const decoded = match[1]
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, "&")
            .replace(/&#39;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">");
          const meta = JSON.parse(decoded);
          const imgUrl = String(meta?.murl || "").trim();
          if (!imgUrl || !/^https?:\/\//i.test(imgUrl) || seen.has(imgUrl)) continue;
          if (isWatermarkedDomain(imgUrl)) continue;
          seen.add(imgUrl);

          const hash = crypto.createHash("sha1").update(imgUrl).digest("hex").slice(0, 10);
          out.push({
            id: `bing_${hash}`,
            source: "bing",
            title: String(meta?.t || params.query).trim(),
            query: params.query,
            domain: extractDomain(imgUrl),
            license: "Web Pública (revisar derechos editoriales/fair use)",
            sourcePageUrl: meta?.purl ? String(meta.purl) : undefined,
            thumbnailUrl: meta?.turl ? String(meta.turl) : imgUrl,
            remoteUrl: imgUrl,
            cachedLocally: false,
          });
          if (out.length >= params.limit) break;
        } catch {
          // skip malformed tile
        }
      }
      if (out.length > 0 || attempt === 1) return out;
    } catch (err) {
      if (attempt === 1) {
        console.warn("[webImageService] Bing images error:", err instanceof Error ? err.message : err);
        return [];
      }
    }
  }
  return [];
}

/**
 * 3c. Open Web Public API Fallback via Openverse (used when both DDG and Bing rate-limit)
 */
async function searchOpenverseImages(params: {
  query: string;
  limit: number;
  minWidth: number;
}): Promise<WebImageItem[]> {
  try {
    const cleanQ = params.query.replace(/\b(?:png|transparent|sin fondo|no watermark|free download)\b/gi, " ").replace(/\s+/g, " ").trim() || params.query;
    const u = new URL("https://api.openverse.org/v1/images/");
    u.searchParams.set("q", cleanQ);
    u.searchParams.set("page_size", String(Math.max(8, params.limit * 2)));

    const resp = await fetch(u.toString(), {
      headers: { "User-Agent": "NexusRemotion/2.4", Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    const out: WebImageItem[] = [];
    for (const r of results) {
      const imgUrl = String(r?.url || "").trim();
      if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) continue;
      if (isWatermarkedDomain(imgUrl)) continue;
      const w = Number(r.width) || 0;
      const h = Number(r.height) || 0;
      if ((w > 0 && w < params.minWidth) && (h > 0 && h < params.minWidth)) continue;
      const hash = crypto.createHash("sha1").update(imgUrl).digest("hex").slice(0, 10);
      out.push({
        id: `ov_${hash}`,
        source: "duckduckgo",
        title: String(r.title || params.query).trim(),
        query: params.query,
        width: w || undefined,
        height: h || undefined,
        orientation: inferOrientation(w, h),
        domain: extractDomain(imgUrl),
        license: r.license ? `Openverse (${String(r.license).toUpperCase()})` : "Openverse CC",
        sourcePageUrl: r.foreign_landing_url ? String(r.foreign_landing_url) : undefined,
        thumbnailUrl: r.thumbnail ? String(r.thumbnail) : imgUrl,
        remoteUrl: imgUrl,
        cachedLocally: false,
      });
      if (out.length >= params.limit) break;
    }
    return out;
  } catch (err) {
    console.warn("[webImageService] Openverse images error:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Unified Multi-Source Real Internet Image Search!
 */
export async function searchInternetImages(params: {
  query: string;
  source?: WebImageSourceFilter;
  orientation?: WebImageOrientation;
  minWidth?: number;
  limit?: number;
}): Promise<{
  query: string;
  source: WebImageSourceFilter;
  orientation: WebImageOrientation;
  sourcesQueried: string[];
  results: WebImageItem[];
}> {
  const query = String(params.query || "").trim();
  const source: WebImageSourceFilter =
    params.source === "web" || params.source === "wikimedia" || params.source === "wikipedia"
      ? params.source
      : "all";
  const orientation: WebImageOrientation =
    params.orientation === "landscape" ||
    params.orientation === "portrait" ||
    params.orientation === "square"
      ? params.orientation
      : "any";
  const minWidth = Math.max(200, Math.min(2000, Number(params.minWidth) || 550));
  const limit = Math.max(1, Math.min(20, Number(params.limit) || 10));

  if (!query) {
    return { query: "", source, orientation, sourcesQueried: [], results: [] };
  }

  const wantWiki = source === "all" || source === "wikimedia";
  const wantWikipedia = source === "all" || source === "wikipedia";
  const wantOpenWeb = source === "all" || source === "web";

  const sourcesQueried: string[] = [];
  if (wantWiki) sourcesQueried.push("wikimedia-commons");
  if (wantWikipedia) sourcesQueried.push("wikipedia");
  if (wantOpenWeb) sourcesQueried.push("open-web");

  const perLimit = Math.max(5, Math.ceil(limit * 0.75));
  const [wmItems, wpItems, ddgItems, bingItems] = await Promise.all([
    wantWiki ? searchWikimediaImages({ query, limit: perLimit, minWidth }) : Promise.resolve([]),
    wantWikipedia ? searchWikipediaLeadImages({ query, limit: Math.min(6, perLimit), minWidth }) : Promise.resolve([]),
    wantOpenWeb ? searchDuckDuckGoImages({ query, limit: perLimit, minWidth }) : Promise.resolve([]),
    wantOpenWeb ? searchBingImages({ query, limit: perLimit, minWidth }) : Promise.resolve([]),
  ]);

  let openWebItems = ddgItems.length > 0 ? ddgItems : bingItems;
  if (wantOpenWeb && openWebItems.length === 0) {
    openWebItems = await searchOpenverseImages({ query, limit: perLimit, minWidth });
  }

  // Interleave Wikimedia + Open Web + Wikipedia for the richest, highest-accuracy documentary results
  const combined: WebImageItem[] = [];
  const seenUrls = new Set<string>();
  const maxLen = Math.max(wmItems.length, openWebItems.length, wpItems.length, bingItems.length);

  const pushUnique = (item?: WebImageItem) => {
    if (!item?.remoteUrl) return;
    if (seenUrls.has(item.remoteUrl)) return;
    seenUrls.add(item.remoteUrl);
    combined.push(item);
  };

  for (let i = 0; i < maxLen; i++) {
    pushUnique(wpItems[i]);
    pushUnique(openWebItems[i]);
    pushUnique(wmItems[i]);
    if (ddgItems.length > 0) pushUnique(bingItems[i]);
  }

  // Soft-prioritize requested orientation when dimensions are known
  let ordered = combined;
  if (orientation !== "any") {
    const exact = combined.filter((x) => x.orientation === orientation);
    const unknown = combined.filter((x) => !x.orientation || x.orientation === "any");
    const others = combined.filter((x) => x.orientation && x.orientation !== "any" && x.orientation !== orientation);
    ordered = [...exact, ...unknown, ...others];
  }

  return {
    query,
    source,
    orientation,
    sourcesQueried,
    results: ordered.slice(0, limit),
  };
}

async function probeImageDimensions(filePath: string): Promise<{ width?: number; height?: number }> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height",
        "-of",
        "csv=p=0:s=x",
        filePath,
      ],
      { timeout: 6_000 },
    );
    const [wStr, hStr] = String(stdout || "").trim().split("x");
    const w = Number(wStr);
    const h = Number(hStr);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { width: w, height: h };
    }
  } catch {}
  return {};
}

/**
 * Downloads a real web image URL into media/web-images/, validates it is a genuine non-corrupt image,
 * converts exotic formats (.webp/.avif/.gif/.bmp) to Chromium/Remotion-safe JPG/PNG if needed, and caches locally!
 */
export async function downloadAndCacheWebImage(params: {
  url: string;
  mediaDir: string;
  baseUrl: string;
  title?: string;
  query?: string;
  fileName?: string;
  source?: WebImageItem["source"];
  sourcePageUrl?: string;
  license?: string;
  id?: string;
}): Promise<WebImageItem> {
  const remoteUrl = String(params.url || "").trim();
  if (!remoteUrl || !/^https?:\/\//i.test(remoteUrl)) {
    throw new Error("URL de imagen inválida (debe empezar con http:// o https://).");
  }

  const dir = getWebImagesDir(params.mediaDir);
  const catalog = readCatalog(dir);
  const urlHash = crypto.createHash("sha1").update(remoteUrl).digest("hex").slice(0, 12);

  // Instant cache hit if this exact URL was already downloaded cleanly
  for (const [existingFile, meta] of Object.entries(catalog)) {
    if (meta?.remoteUrl === remoteUrl || (params.id && meta?.id === params.id)) {
      const existingPath = path.join(dir, existingFile);
      if (fs.existsSync(existingPath) && fs.statSync(existingPath).size > 2048) {
        const localUrl = `${params.baseUrl}/media/web-images/${encodeURIComponent(existingFile)}`;
        return {
          id: meta.id || `web_${urlHash}`,
          source: (meta.source as WebImageItem["source"]) || params.source || "direct-url",
          title: meta.title || params.title || existingFile,
          query: meta.query || params.query,
          width: meta.width,
          height: meta.height,
          orientation: meta.orientation || inferOrientation(meta.width, meta.height),
          domain: meta.domain || extractDomain(remoteUrl),
          license: meta.license || params.license,
          sourcePageUrl: meta.sourcePageUrl || params.sourcePageUrl,
          thumbnailUrl: localUrl,
          remoteUrl,
          fileName: existingFile,
          localPath: existingPath,
          url: localUrl,
          sizeBytes: fs.statSync(existingPath).size,
          mimeType: meta.mimeType,
          cachedLocally: true,
        };
      }
    }
  }

  const resp = await fetchRemoteImageWithRetry(remoteUrl, 22_000);

  if (!resp.ok) {
    throw new Error(`El servidor remoto rechazó la descarga de imagen (HTTP ${resp.status}).`);
  }

  const ct = String(resp.headers.get("content-type") || "").toLowerCase();
  if (ct && !ct.startsWith("image/") && !ct.includes("octet-stream")) {
    throw new Error(`La URL no devolvió una imagen válida (Content-Type: ${ct}).`);
  }

  const rawBuf = Buffer.from(await resp.arrayBuffer());
  if (rawBuf.byteLength < 2500) {
    throw new Error(`Archivo demasiado pequeño (${rawBuf.byteLength} bytes); probablemente un ícono o pixel vacío.`);
  }
  if (rawBuf.byteLength > 25 * 1024 * 1024) {
    throw new Error("Imagen demasiado pesada (> 25 MB).");
  }

  // Detect real image format from magic bytes
  const isJpeg = rawBuf[0] === 0xff && rawBuf[1] === 0xd8;
  const isPng =
    rawBuf[0] === 0x89 && rawBuf[1] === 0x50 && rawBuf[2] === 0x4e && rawBuf[3] === 0x47;
  const isWebp =
    rawBuf.subarray(0, 4).toString("ascii") === "RIFF" &&
    rawBuf.subarray(8, 12).toString("ascii") === "WEBP";
  const isGif = rawBuf.subarray(0, 3).toString("ascii") === "GIF";
  const headText = rawBuf.subarray(0, 120).toString("utf-8").trim().toLowerCase();
  if (headText.startsWith("<!doctype") || headText.startsWith("<html")) {
    throw new Error("La URL devolvió HTML en lugar de una imagen (bloqueo anti-hotlink).");
  }

  const stem = params.fileName
    ? slugify(path.basename(params.fileName, path.extname(params.fileName)))
    : slugify(params.query || params.title || "web_img");

  let finalExt = isPng ? ".png" : isJpeg ? ".jpg" : isWebp ? ".webp" : isGif ? ".gif" : ".jpg";
  let finalMime = isPng
    ? "image/png"
    : isJpeg
      ? "image/jpeg"
      : isWebp
        ? "image/webp"
        : "image/jpeg";

  const tempPath = path.join(dir, `.tmp_${urlHash}${finalExt}`);
  fs.writeFileSync(tempPath, rawBuf);

  let finalFileName = `web_${stem}_${urlHash}${isPng ? ".png" : ".jpg"}`;
  let finalPath = path.join(dir, finalFileName);

  try {
    if (isJpeg || isPng) {
      fs.renameSync(tempPath, finalPath);
    } else {
      // Preserve alpha transparency when converting WebP/GIF or PNG-named URLs (prevents destroying transparent product PNGs!)
      const wantsAlphaPng = isWebp || isGif || /\.png(?:$|[?#])/i.test(remoteUrl);
      finalFileName = `web_${stem}_${urlHash}${wantsAlphaPng ? ".png" : ".jpg"}`;
      finalPath = path.join(dir, finalFileName);
      finalMime = wantsAlphaPng ? "image/png" : "image/jpeg";
      await execFileAsync(
        "ffmpeg",
        wantsAlphaPng
          ? ["-y", "-hide_banner", "-loglevel", "error", "-i", tempPath, "-frames:v", "1", finalPath]
          : ["-y", "-hide_banner", "-loglevel", "error", "-i", tempPath, "-frames:v", "1", "-q:v", "2", finalPath],
        { timeout: 15_000 },
      );
      try {
        fs.unlinkSync(tempPath);
      } catch {}
    }
  } catch (convErr) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
    } catch {}
    throw new Error(
      `La imagen descargada no pudo decodificarse correctamente: ${convErr instanceof Error ? convErr.message : String(convErr)}`,
    );
  }

  const dims = await probeImageDimensions(finalPath);
  if (dims.width && dims.height && dims.width < 180 && dims.height < 180) {
    try {
      fs.unlinkSync(finalPath);
    } catch {}
    throw new Error(`Imagen descartada por resolución demasiado baja (${dims.width}x${dims.height}).`);
  }

  const st = fs.statSync(finalPath);
  const localUrl = `${params.baseUrl}/media/web-images/${encodeURIComponent(finalFileName)}`;
  const entry: WebImageItem = {
    id: params.id || `web_${urlHash}`,
    source: params.source || "direct-url",
    title: params.title || params.query || finalFileName,
    query: params.query,
    width: dims.width,
    height: dims.height,
    orientation: inferOrientation(dims.width, dims.height),
    domain: extractDomain(remoteUrl),
    license: params.license || "Web Pública",
    sourcePageUrl: params.sourcePageUrl,
    thumbnailUrl: localUrl,
    remoteUrl,
    fileName: finalFileName,
    localPath: finalPath,
    url: localUrl,
    sizeBytes: st.size,
    mimeType: finalMime,
    cachedLocally: true,
  };

  catalog[finalFileName] = entry;
  writeCatalog(dir, catalog);
  return entry;
}

/**
 * High-level helper: downloads either a direct URL or auto-searches & downloads 1..N verified real web images,
 * automatically skipping broken/403 URLs until `count` crisp local images are saved!
 */
export async function fetchAndCacheWebImages(params: {
  mediaDir: string;
  baseUrl: string;
  url?: string;
  query?: string;
  source?: WebImageSourceFilter;
  orientation?: WebImageOrientation;
  minWidth?: number;
  count?: number;
  title?: string;
  fileName?: string;
}): Promise<{
  items: WebImageItem[];
  primary: WebImageItem | null;
}> {
  if (params.url && /^https?:\/\//i.test(params.url)) {
    const saved = await downloadAndCacheWebImage({
      url: params.url,
      mediaDir: params.mediaDir,
      baseUrl: params.baseUrl,
      title: params.title || params.query,
      query: params.query,
      fileName: params.fileName,
      source: "direct-url",
    });
    return { items: [saved], primary: saved };
  }

  const query = String(params.query || "").trim();
  if (!query) {
    throw new Error("Debes proporcionar 'url' o 'query' para descargar imágenes de internet.");
  }

  const count = Math.max(1, Math.min(8, Number(params.count) || 1));
  const search = await searchInternetImages({
    query,
    source: params.source,
    orientation: params.orientation,
    minWidth: params.minWidth,
    limit: Math.max(10, count * 4),
  });

  const downloaded: WebImageItem[] = [];
  const errors: string[] = [];

  for (const cand of search.results) {
    if (downloaded.length >= count) break;
    if (!cand.remoteUrl) continue;
    try {
      const saved = await downloadAndCacheWebImage({
        url: cand.remoteUrl,
        mediaDir: params.mediaDir,
        baseUrl: params.baseUrl,
        title: cand.title,
        query,
        source: cand.source,
        sourcePageUrl: cand.sourcePageUrl,
        license: cand.license,
        id: cand.id,
      });
      downloaded.push(saved);
    } catch (err) {
      errors.push(`${cand.domain || cand.source}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (downloaded.length === 0) {
    throw new Error(
      `No se pudo descargar ninguna imagen válida para "${query}". Intentos fallidos: ${errors.slice(0, 3).join(" | ")}`,
    );
  }

  return {
    items: downloaded,
    primary: downloaded[0] || null,
  };
}
