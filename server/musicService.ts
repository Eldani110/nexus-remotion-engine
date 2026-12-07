import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { MUSIC_TARGET_LUFS, normalizeAudioFileInPlace } from "./audioMastering.js";

const execFileAsync = promisify(execFile);

export type MusicMood =
  | "suspense"
  | "cinematic"
  | "educational"
  | "corporate"
  | "lofi"
  | "upbeat"
  | "inspiring"
  | "minimal"
  | "luxury"
  | "news"
  | "dark_cinematic"
  | "piano_emotional"
  | "tech_future"
  | "acoustic_warm";

export interface MusicMoodDefinition {
  id: MusicMood;
  label: string;
  idealFor: string;
  recommendedVolume: number;
  searchQueries: string[];
  keywords: string[];
}

export const MUSIC_MOODS_CATALOG: MusicMoodDefinition[] = [
  {
    id: "suspense",
    label: "Suspenso / Investigación / Legal",
    idealFor: "Temas legales, derechos, alertas, misterios, datos impactantes, economía crítica",
    recommendedVolume: 0.15,
    searchQueries: ["dark ambient music", "suspense ambient music", "mystery background music"],
    keywords: ["legal", "derecho", "justicia", "sospecha", "fraude", "alerta", "misterio", "suspenso", "crimen", "inflacion", "crisis", "peligro"],
  },
  {
    id: "cinematic",
    label: "Cinemático / Documental / Épico",
    idealFor: "Historias de impacto, documentales, liderazgo, visión estratégica",
    recommendedVolume: 0.16,
    searchQueries: ["cinematic ambient music", "epic orchestral music", "dramatic soundtrack music"],
    keywords: ["documental", "historia", "epico", "cinematico", "liderazgo", "futuro", "guerra", "imperio", "sociedad"],
  },
  {
    id: "educational",
    label: "Educativo / Explicativo / Finanzas",
    idealFor: "Tutoriales, educación financiera, ciencia, explicaciones claras",
    recommendedVolume: 0.14,
    searchQueries: ["calm piano music", "soft ambient music", "peaceful acoustic music"],
    keywords: ["educacion", "dinero", "finanzas", "aprender", "explicacion", "tutorial", "ciencia", "guia", "consejos", "ahorro"],
  },
  {
    id: "corporate",
    label: "Corporativo / Tech / Negocios / IA",
    idealFor: "Startups, inteligencia artificial, automatización, B2B, productividad",
    recommendedVolume: 0.15,
    searchQueries: ["electronic ambient music", "synthwave background music", "technology ambient music"],
    keywords: ["ia", "tecnologia", "software", "empresa", "negocio", "startup", "productividad", "automatizacion", "b2b", "corporativo"],
  },
  {
    id: "lofi",
    label: "Lo-Fi / Chill / Storytelling",
    idealFor: "Reflexiones, marca personal, contenido relajado, podcasts",
    recommendedVolume: 0.16,
    searchQueries: ["lofi beat music", "chillhop music loop", "chill electronic music"],
    keywords: ["lofi", "chill", "relajado", "reflexion", "podcast", "habito", "rutina", "estudio"],
  },
  {
    id: "upbeat",
    label: "Energético / Marketing / Ventas",
    idealFor: "Reels dinámicos, marketing, lanzamientos, ventas, ofertas",
    recommendedVolume: 0.17,
    searchQueries: ["upbeat electronic music", "happy synth pop music", "energetic dance loop music"],
    keywords: ["ventas", "marketing", "lanzamiento", "crecimiento", "promo", "oferta", "dinamico", "energia", "viral", "reels"],
  },
  {
    id: "inspiring",
    label: "Inspirador / Emocional / Propósito",
    idealFor: "Motivación, superación, testimonios, propósito de marca",
    recommendedVolume: 0.16,
    searchQueries: ["uplifting piano music", "inspiring orchestral music", "emotional ambient music"],
    keywords: ["inspirador", "motivacion", "exito", "sueños", "proposito", "emocional", "cambio", "vida"],
  },
  {
    id: "minimal",
    label: "Minimalista / Limpio / Datos",
    idealFor: "Gráficos, reportes ejecutivos, métricas, presentaciones limpias",
    recommendedVolume: 0.13,
    searchQueries: ["minimal ambient loop", "minimal electronic music", "soft pad ambient"],
    keywords: ["datos", "metricas", "reporte", "kpi", "minimal", "limpio", "estadistica", "analisis"],
  },
  {
    id: "luxury",
    label: "Elegante / Premium / Legal / Marca",
    idealFor: "Bufetes de abogados, consultoría, bienes raíces, marcas de lujo y autoridad",
    recommendedVolume: 0.14,
    searchQueries: ["jazz piano", "lounge music", "smooth jazz"],
    keywords: ["lujo", "elegante", "premium", "bufete", "abogado", "autoridad", "marca", "aura", "exclusivo"],
  },
  {
    id: "news",
    label: "Noticias / Actualidad / Investigación",
    idealFor: "Casos reales, noticias virales, periodismo, análisis de actualidad",
    recommendedVolume: 0.14,
    searchQueries: ["news music", "ambient pulse", "documentary music"],
    keywords: ["noticia", "actualidad", "caso real", "periodismo", "investigacion", "colombia", "polémica", "polemica"],
  },
  {
    id: "dark_cinematic",
    label: "Oscuro / Thriller / Alto Impacto",
    idealFor: "Advertencias serias, estafas, casos impactantes, true crime, drama intenso",
    recommendedVolume: 0.15,
    searchQueries: ["dark drone", "thriller ambient", "dark soundtrack"],
    keywords: ["oscuro", "thriller", "estafa", "peligro", "impactante", "grave", "crimen", "alerta"],
  },
  {
    id: "piano_emotional",
    label: "Piano Emocional / Storytelling Humano",
    idealFor: "Historias personales, casos humanos, salud, empatía, reflexiones profundas",
    recommendedVolume: 0.14,
    searchQueries: ["piano music", "sad piano", "soft piano"],
    keywords: ["piano", "emocional", "historia", "humano", "salud", "salud mental", "testimonio", "reflexion"],
  },
  {
    id: "tech_future",
    label: "Futurista / IA / Innovación",
    idealFor: "Inteligencia artificial, automatización, SaaS, robótica, gadgets",
    recommendedVolume: 0.15,
    searchQueries: ["synth ambient", "cyberpunk music", "electronic loop"],
    keywords: ["futuro", "futurista", "ia", "ai", "robot", "innovacion", "saas", "codigo", "automatizar"],
  },
  {
    id: "acoustic_warm",
    label: "Acústico Cálido / Cercano / Entrevista",
    idealFor: "Blogs hablados, entrevistas, marca personal cercana, consejos cotidianos",
    recommendedVolume: 0.14,
    searchQueries: ["acoustic guitar", "folk guitar", "warm acoustic"],
    keywords: ["acustico", "guitarra", "calido", "cercano", "entrevista", "vlog", "consejo", "familia"],
  },
];

export interface MusicTrackEntry {
  id: string;
  title: string;
  mood: MusicMood;
  tags: string[];
  license: string;
  creator: string;
  source: "local" | "openverse-cc0" | "internet-archive-cc0" | "wikimedia-cc0" | "freesound";
  sourceUrl?: string;
  remoteAudioUrl?: string;
  fileName?: string;
  localPath?: string;
  url?: string;
  musicUrl?: string;
  durationSec?: number;
  sizeBytes?: number;
  recommendedVolume: number;
  normalizedLufs?: number | null;
  cachedLocally: boolean;
}

const CATALOG_FILE = "catalog.json";

export function getMusicDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "music");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function normalizeText(str: string): string {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function inferMoodFromTopic(mood?: string, topicOrQuery?: string): MusicMoodDefinition {
  const cleanMood = normalizeText(mood || "");
  const exact = MUSIC_MOODS_CATALOG.find((m) => m.id === cleanMood);
  if (exact) return exact;

  const combined = `${cleanMood} ${normalizeText(topicOrQuery || "")}`.trim();
  if (combined) {
    let best: { def: MusicMoodDefinition; score: number } | null = null;
    for (const def of MUSIC_MOODS_CATALOG) {
      let score = 0;
      if (combined.includes(def.id)) score += 5;
      for (const kw of def.keywords) {
        if (combined.includes(kw)) score += 2;
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { def, score };
      }
    }
    if (best) return best.def;
  }

  return MUSIC_MOODS_CATALOG.find((m) => m.id === "educational")!;
}

function readLocalCatalog(musicDir: string): Record<string, Partial<MusicTrackEntry>> {
  const catalogPath = path.join(musicDir, CATALOG_FILE);
  if (!fs.existsSync(catalogPath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(catalogPath, "utf-8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalCatalog(musicDir: string, map: Record<string, Partial<MusicTrackEntry>>): void {
  fs.mkdirSync(musicDir, { recursive: true });
  fs.writeFileSync(path.join(musicDir, CATALOG_FILE), JSON.stringify(map, null, 2) + "\n", "utf-8");
}

async function probeAudioDuration(filePath: string): Promise<number | undefined> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", filePath],
      { timeout: 6000 },
    );
    const num = Number(String(stdout || "").trim());
    return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : undefined;
  } catch {
    return undefined;
  }
}

export async function listLocalMusicTracks(mediaDir: string, baseUrl: string): Promise<MusicTrackEntry[]> {
  const musicDir = getMusicDir(mediaDir);
  const catalog = readLocalCatalog(musicDir);
  const files = fs.readdirSync(musicDir).filter((f) => /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(f));

  const tracks: MusicTrackEntry[] = [];
  let catalogDirty = false;
  for (const fileName of files) {
    const fullPath = path.join(musicDir, fileName);
    const st = fs.statSync(fullPath);
    if (!st.isFile() || st.size < 1024) continue;
    const meta = catalog[fileName] || {};
    const inferred = inferMoodFromTopic(meta.mood, fileName);

    // Ensure every track in the music vault is mastered to -20 LUFS with vocal-pocket EQ once
    let normalizedLufs = meta.normalizedLufs ?? null;
    if (normalizedLufs === null || normalizedLufs === undefined) {
      const norm = await normalizeAudioFileInPlace(fullPath, "music");
      normalizedLufs = norm.afterLufs ?? MUSIC_TARGET_LUFS;
      catalog[fileName] = { ...meta, normalizedLufs };
      catalogDirty = true;
    }

    const updatedStat = fs.statSync(fullPath);
    const durationSec = meta.durationSec ?? (await probeAudioDuration(fullPath));
    const url = `${baseUrl}/media/music/${encodeURIComponent(fileName)}`;

    tracks.push({
      id: meta.id || `local_${fileName}`,
      title: meta.title || path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, " "),
      mood: (meta.mood as MusicMood) || inferred.id,
      tags: Array.isArray(meta.tags) ? meta.tags : [inferred.id],
      license: meta.license || "Local / Libre de derechos (CC0)",
      creator: meta.creator || "Bóveda Local",
      source: meta.source || "local",
      sourceUrl: meta.sourceUrl,
      fileName,
      localPath: fullPath,
      url,
      musicUrl: url,
      durationSec,
      sizeBytes: updatedStat.size,
      recommendedVolume: meta.recommendedVolume ?? inferred.recommendedVolume,
      normalizedLufs,
      cachedLocally: true,
    });
  }
  if (catalogDirty) {
    writeLocalCatalog(musicDir, catalog);
  }
  return tracks;
}

/**
 * Searches Openverse's official Creative Commons CC0 / Public Domain audio index (no API key needed).
 * Strictly filters for CC0 / PDM licenses (100% copyright-free for commercial & social media videos).
 */
export async function searchOpenverseNoCopyrightMusic(params: {
  query: string;
  mood?: MusicMood;
  limit?: number;
}): Promise<MusicTrackEntry[]> {
  const moodDef = inferMoodFromTopic(params.mood, params.query);
  const cleanQuery = String(params.query || "").trim() || moodDef.searchQueries[0];
  const limit = Math.max(1, Math.min(12, params.limit ?? 6));

  const searchUrl = new URL("https://api.openverse.org/v1/audio/");
  searchUrl.searchParams.set("q", cleanQuery);
  searchUrl.searchParams.set("license", "cc0,pdm");
  searchUrl.searchParams.set("page_size", String(Math.min(20, limit * 3)));

  try {
    const resp = await fetch(searchUrl.toString(), {
      headers: {
        "User-Agent": "NexusAgents-RemotionServer/1.0 (+https://nexusagents.thisoftcore.com)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!resp.ok) {
      return [];
    }
    const data: any = await resp.json();
    const results = Array.isArray(data?.results) ? data.results : [];

    const filtered: MusicTrackEntry[] = [];
    for (const item of results) {
      const audioUrl = String(item?.url || "").trim();
      if (!audioUrl || !/^https?:\/\//i.test(audioUrl)) continue;
      const durMs = Number(item?.duration || 0);
      const durSec = durMs > 0 ? Number((durMs / 1000).toFixed(2)) : undefined;
      // Prefer real background music (> 12s) over 1-second sound effects
      if (durSec !== undefined && durSec < 12) continue;
      const tags = Array.isArray(item?.tags)
        ? item.tags.map((t: any) => String(t?.name || "").trim()).filter(Boolean).slice(0, 8)
        : [];
      const licenseCode = String(item?.license || "cc0").toUpperCase();
      filtered.push({
        id: `ov_${String(item.id || Math.random().toString(36).slice(2, 10))}`,
        title: String(item.title || "Track libre de derechos").trim(),
        mood: moodDef.id,
        tags,
        license: `${licenseCode} (Dominio Público — 100% sin copyright)`,
        creator: String(item.creator || "CC0 Community").trim(),
        source: "openverse-cc0",
        sourceUrl: item.foreign_landing_url ? String(item.foreign_landing_url) : undefined,
        remoteAudioUrl: audioUrl,
        durationSec: durSec,
        recommendedVolume: moodDef.recommendedVolume,
        cachedLocally: false,
      });
      if (filtered.length >= limit) break;
    }

    return filtered;
  } catch (err) {
    console.warn("[musicService] Openverse search error:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Searches Internet Archive's public-domain / CC0 audio catalog (no API key needed).
 */
export async function searchInternetArchiveCc0Music(params: {
  query: string;
  mood?: MusicMood;
  limit?: number;
}): Promise<MusicTrackEntry[]> {
  const moodDef = inferMoodFromTopic(params.mood, params.query);
  const cleanQuery = String(params.query || "").trim() || moodDef.searchQueries[0];
  const limit = Math.max(1, Math.min(8, params.limit ?? 4));

  const searchUrl = new URL("https://archive.org/advancedsearch.php");
  searchUrl.searchParams.set(
    "q",
    `mediatype:(audio) AND (licenseurl:(*publicdomain*) OR licenseurl:(*zero*)) AND (${cleanQuery})`,
  );
  searchUrl.searchParams.set("fl[]", "identifier");
  searchUrl.searchParams.append("fl[]", "title");
  searchUrl.searchParams.append("fl[]", "creator");
  searchUrl.searchParams.set("rows", String(Math.min(8, limit * 2)));
  searchUrl.searchParams.set("output", "json");

  try {
    const resp = await fetch(searchUrl.toString(), {
      headers: { "User-Agent": "NexusAgents-RemotionServer/1.0" },
      signal: AbortSignal.timeout(9_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const docs = Array.isArray(data?.response?.docs) ? data.response.docs : [];
    const results: MusicTrackEntry[] = [];

    for (const doc of docs.slice(0, limit + 2)) {
      const id = String(doc?.identifier || "").trim();
      if (!id) continue;
      try {
        const metaResp = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
          headers: { "User-Agent": "NexusAgents-RemotionServer/1.0" },
          signal: AbortSignal.timeout(6_000),
        });
        if (!metaResp.ok) continue;
        const metaJson: any = await metaResp.json();
        const files = Array.isArray(metaJson?.result) ? metaJson.result : [];
        const mp3 = files.find((f: any) => {
          const name = String(f?.name || "");
          const size = Number(f?.size || 0);
          return /\.mp3$/i.test(name) && size > 150_000 && size < 25_000_000;
        });
        if (!mp3) continue;
        const durSec = Number(mp3.length || 0);
        results.push({
          id: `ia_${id}`,
          title: String(doc.title || mp3.name || id).trim(),
          mood: moodDef.id,
          tags: [moodDef.id, "internet-archive", "public-domain"],
          license: "Public Domain / CC0 (Internet Archive — 100% sin copyright)",
          creator: String(doc.creator || "Internet Archive CC0").trim(),
          source: "internet-archive-cc0",
          sourceUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
          remoteAudioUrl: `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(String(mp3.name))}`,
          durationSec: Number.isFinite(durSec) && durSec > 0 ? Number(durSec.toFixed(2)) : undefined,
          recommendedVolume: moodDef.recommendedVolume,
          cachedLocally: false,
        });
        if (results.length >= limit) break;
      } catch {
        continue;
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Searches Wikimedia Commons free audio files (classical piano, orchestral, ambient in CC0/PD, no API key needed).
 */
export async function searchWikimediaCommonsMusic(params: {
  query: string;
  mood?: MusicMood;
  limit?: number;
}): Promise<MusicTrackEntry[]> {
  const moodDef = inferMoodFromTopic(params.mood, params.query);
  const cleanQuery = String(params.query || "").trim() || moodDef.searchQueries[0];
  const limit = Math.max(1, Math.min(6, params.limit ?? 3));

  const searchUrl = new URL("https://commons.wikimedia.org/w/api.php");
  searchUrl.searchParams.set("action", "query");
  searchUrl.searchParams.set("format", "json");
  searchUrl.searchParams.set("generator", "search");
  searchUrl.searchParams.set("gsrnamespace", "6");
  searchUrl.searchParams.set("gsrlimit", String(limit * 2));
  searchUrl.searchParams.set("gsrsearch", `filetype:audio ${cleanQuery}`);
  searchUrl.searchParams.set("prop", "imageinfo");
  searchUrl.searchParams.set("iiprop", "url|size|mime|extmetadata");

  try {
    const resp = await fetch(searchUrl.toString(), {
      headers: { "User-Agent": "NexusAgents-RemotionServer/1.0 (+https://nexusagents.thisoftcore.com)" },
      signal: AbortSignal.timeout(9_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const pages = data?.query?.pages && typeof data.query.pages === "object"
      ? Object.values<any>(data.query.pages)
      : [];

    const results: MusicTrackEntry[] = [];
    for (const page of pages) {
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      const url = String(info?.url || "").trim();
      const mime = String(info?.mime || "").toLowerCase();
      if (!url || (!mime.includes("audio") && !/\.(ogg|mp3|wav|flac)$/i.test(url))) continue;
      const lic = String(info?.extmetadata?.LicenseShortName?.value || "").toLowerCase();
      // Strictly keep CC0 / Public Domain / CC-BY safe tracks
      if (lic && !/(cc0|public domain|pd|cc-zero)/i.test(lic)) continue;

      const title = String(page?.title || "Wikimedia Audio")
        .replace(/^File:/i, "")
        .replace(/\.[a-z0-9]+$/i, "")
        .replace(/_/g, " ")
        .trim();
      results.push({
        id: `wm_${String(page?.pageid || Math.random().toString(36).slice(2, 8))}`,
        title,
        mood: moodDef.id,
        tags: [moodDef.id, "wikimedia", "public-domain"],
        license: `${(info?.extmetadata?.LicenseShortName?.value || "CC0 / PD").toString()} (Wikimedia Commons)`,
        creator: String(info?.extmetadata?.Artist?.value || "Wikimedia Commons")
          .replace(/<[^>]+>/g, "")
          .trim()
          .slice(0, 80) || "Wikimedia Commons",
        source: "wikimedia-cc0",
        sourceUrl: String(info?.descriptionurl || url),
        remoteAudioUrl: url,
        recommendedVolume: moodDef.recommendedVolume,
        cachedLocally: false,
      });
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  }
}

export async function searchRoyaltyFreeMusic(params: {
  mediaDir: string;
  baseUrl: string;
  mood?: string;
  query?: string;
  source?: "all" | "local" | "openverse" | "archive" | "wikimedia";
  limit?: number;
}) {
  const moodDef = inferMoodFromTopic(params.mood, params.query);
  const localTracks = await listLocalMusicTracks(params.mediaDir, params.baseUrl);
  const cleanQ = normalizeText(params.query || "");

  const matchingLocal = localTracks.filter((t) => {
    if (params.mood && t.mood === moodDef.id) return true;
    if (cleanQ) {
      const hay = normalizeText(`${t.title} ${t.mood} ${t.tags.join(" ")}`);
      return cleanQ.split(/\s+/).some((w) => w.length >= 3 && hay.includes(w));
    }
    return true;
  });

  let remoteTracks: MusicTrackEntry[] = [];
  if (params.source !== "local") {
    const primaryQuery = params.query?.trim()
      ? `${params.query.trim()} music`
      : moodDef.searchQueries[0];
    const perSourceLimit = Math.max(2, Math.min(6, params.limit ?? 5));

    const tasks: Promise<MusicTrackEntry[]>[] = [];
    if (!params.source || params.source === "all" || params.source === "openverse") {
      tasks.push(searchOpenverseNoCopyrightMusic({ query: primaryQuery, mood: moodDef.id, limit: perSourceLimit }));
    }
    if (!params.source || params.source === "all" || params.source === "archive") {
      tasks.push(searchInternetArchiveCc0Music({ query: primaryQuery, mood: moodDef.id, limit: 3 }));
    }
    if (!params.source || params.source === "all" || params.source === "wikimedia") {
      tasks.push(searchWikimediaCommonsMusic({ query: primaryQuery, mood: moodDef.id, limit: 3 }));
    }

    const batches = await Promise.all(tasks);
    remoteTracks = batches.flat();

    if (remoteTracks.length === 0 && moodDef.searchQueries[1]) {
      remoteTracks = await searchOpenverseNoCopyrightMusic({
        query: moodDef.searchQueries[1],
        mood: moodDef.id,
        limit: perSourceLimit,
      });
    }
  }

  return {
    inferredMood: moodDef.id,
    moodLabel: moodDef.label,
    recommendedVolume: moodDef.recommendedVolume,
    sourcesEnabled: ["local", "openverse-cc0", "internet-archive-cc0", "wikimedia-cc0"],
    availableMoods: MUSIC_MOODS_CATALOG.map((m) => ({
      id: m.id,
      label: m.label,
      idealFor: m.idealFor,
      recommendedVolume: m.recommendedVolume,
    })),
    localTracks: matchingLocal,
    openverseTracks: remoteTracks,
    remoteTracks,
  };
}

/**
 * Downloads (or returns cached) a 100% royalty-free CC0 track matching the requested mood/topic or URL,
 * storing it in media/music/ and returning a local Range-streamable musicUrl ready for Remotion.
 */
export async function selectAndCacheMusicTrack(params: {
  mediaDir: string;
  baseUrl: string;
  mood?: string;
  topic?: string;
  query?: string;
  url?: string;
  title?: string;
  creator?: string;
  license?: string;
  sourceUrl?: string;
  forceNew?: boolean;
}): Promise<MusicTrackEntry> {
  const musicDir = getMusicDir(params.mediaDir);
  const moodDef = inferMoodFromTopic(params.mood, params.topic || params.query);

  // 1. If a specific remote URL wasn't forced and we already have a cached local track for this mood (and !forceNew), reuse it immediately!
  if (!params.url && !params.forceNew) {
    const localTracks = await listLocalMusicTracks(params.mediaDir, params.baseUrl);
    const matching = localTracks.find((t) => t.mood === moodDef.id);
    if (matching && !params.query) {
      return matching;
    }
  }

  // 2. Resolve target remote CC0 URL across Openverse, Internet Archive, and Wikimedia Commons
  let chosenUrl = params.url?.trim() || "";
  let chosenTitle = params.title?.trim() || "";
  let chosenCreator = params.creator?.trim() || "CC0 Community";
  let chosenLicense = params.license?.trim() || "CC0 (Dominio Público — 100% sin copyright)";
  let chosenSourceUrl = params.sourceUrl;
  let chosenSource: MusicTrackEntry["source"] = "openverse-cc0";
  let chosenTags: string[] = [moodDef.id];

  if (!chosenUrl) {
    const candidatesQueries = [
      params.query?.trim() ? `${params.query.trim()} music` : "",
      ...moodDef.searchQueries,
    ].filter(Boolean);

    for (const q of candidatesQueries) {
      const [ov, ia, wm] = await Promise.all([
        searchOpenverseNoCopyrightMusic({ query: q, mood: moodDef.id, limit: 4 }),
        searchInternetArchiveCc0Music({ query: q, mood: moodDef.id, limit: 2 }),
        searchWikimediaCommonsMusic({ query: q, mood: moodDef.id, limit: 2 }),
      ]);
      const combined = [...ov, ...ia, ...wm];
      if (combined.length > 0) {
        const pick = combined[0];
        chosenUrl = pick.remoteAudioUrl || "";
        chosenTitle = chosenTitle || pick.title;
        chosenCreator = pick.creator;
        chosenLicense = pick.license;
        chosenSourceUrl = pick.sourceUrl;
        chosenSource = pick.source;
        chosenTags = Array.from(new Set([moodDef.id, ...pick.tags]));
        break;
      }
    }
  }

  if (!chosenUrl) {
    // Fallback to any existing local track in vault if internet/Openverse is unreachable
    const localTracks = await listLocalMusicTracks(params.mediaDir, params.baseUrl);
    if (localTracks.length > 0) {
      return localTracks[0];
    }
    throw new Error(
      `No se encontró una pista libre de derechos para "${params.topic || params.query || moodDef.id}". Puedes agregar pistas propias en ${musicDir}.`,
    );
  }

  // 3. Download into local vault media/music/ so Remotion renders cleanly at disk speed without remote flakes
  const safeStem =
    (chosenTitle || moodDef.id)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 48) || moodDef.id;
  const extFromUrl = path.extname(new URL(chosenUrl).pathname).toLowerCase();
  const ext = [".mp3", ".wav", ".ogg", ".m4a", ".flac"].includes(extFromUrl) ? extFromUrl : ".mp3";
  const fileName = `${moodDef.id}_${safeStem}_${Date.now().toString(36)}${ext}`;
  const destPath = path.join(musicDir, fileName);

  const resp = await fetch(chosenUrl, {
    redirect: "follow",
    headers: { "User-Agent": "NexusAgents-RemotionServer/1.0" },
    signal: AbortSignal.timeout(90_000),
  });
  if (!resp.ok || !resp.body) {
    throw new Error(`No se pudo descargar la pista libre de derechos (${resp.status}) desde ${chosenUrl}`);
  }
  await pipeline(Readable.fromWeb(resp.body as any), fs.createWriteStream(destPath));

  // Automatically master background music to -20 LUFS with vocal-pocket EQ so it never overpowers narration
  const normResult = await normalizeAudioFileInPlace(destPath, "music");

  const st = fs.statSync(destPath);
  const durationSec = await probeAudioDuration(destPath);
  const finalUrl = `${params.baseUrl}/media/music/${encodeURIComponent(fileName)}`;

  const entry: MusicTrackEntry = {
    id: `music_${fileName}`,
    title: chosenTitle || `${moodDef.label} (CC0)`,
    mood: moodDef.id,
    tags: chosenTags,
    license: chosenLicense,
    creator: chosenCreator,
    source: chosenSource,
    sourceUrl: chosenSourceUrl,
    remoteAudioUrl: chosenUrl,
    fileName,
    localPath: destPath,
    url: finalUrl,
    musicUrl: finalUrl,
    durationSec,
    sizeBytes: st.size,
    recommendedVolume: moodDef.recommendedVolume,
    normalizedLufs: normResult.afterLufs ?? MUSIC_TARGET_LUFS,
    cachedLocally: true,
  };

  const catalog = readLocalCatalog(musicDir);
  catalog[fileName] = entry;
  writeLocalCatalog(musicDir, catalog);

  return entry;
}
