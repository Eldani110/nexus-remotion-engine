import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type SfxCategory =
  | "whoosh"
  | "pop"
  | "boom"
  | "riser"
  | "ding"
  | "error"
  | "click"
  | "camera"
  | "stamp"
  | "cash";

export interface SfxCategorySpec {
  id: SfxCategory;
  label: string;
  idealFor: string;
  recommendedVolume: number;
  searchQueries: string[];
  keywords: string[];
  /** FFmpeg lavfi filtergraph to synthesize a clean, broadcast-ready starter SFX offline */
  synthFilter: string;
  synthDurationSec: number;
}

export const SFX_CATEGORIES_CATALOG: SfxCategorySpec[] = [
  {
    id: "whoosh",
    label: "Whoosh / Transición",
    idealFor: "Cambios de escena, textos entrando volando, cortes rápidos",
    recommendedVolume: 0.42,
    searchQueries: ["whoosh", "swoosh"],
    keywords: ["whoosh", "swoosh", "transicion", "viento", "deslizar", "slide", "wipe", "cambio"],
    synthDurationSec: 0.48,
    synthFilter:
      "anoisesrc=d=0.48:c=pink:r=48000,bandpass=f=850:width_type=q:w=1.2,aeval='val(0)*sin(PI*t/0.48)*sin(PI*t/0.48)':c=same,afade=t=in:st=0:d=0.06,afade=t=out:st=0.32:d=0.16,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "pop",
    label: "Pop / Burbuja UI",
    idealFor: "Aparición de iconos, badges, palabras clave, subtítulos destacados",
    recommendedVolume: 0.45,
    searchQueries: ["pop", "bubble"],
    keywords: ["pop", "burbuja", "badge", "icono", "aparecer", "bubble", "notificacion"],
    synthDurationSec: 0.14,
    synthFilter:
      "aevalsrc='0.75*sin(2*PI*(620*t-1400*t*t))*exp(-28*t)':s=48000:d=0.14,highpass=f=120,afade=t=out:st=0.09:d=0.05,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "boom",
    label: "Boom / Impacto Cinemático",
    idealFor: "Hook inicial, dato impactante, giro dramático, revelación",
    recommendedVolume: 0.5,
    searchQueries: ["boom", "impact"],
    keywords: ["boom", "impacto", "hit", "golpe", "dramatico", "hook", "revelacion", "drop"],
    synthDurationSec: 1.35,
    synthFilter:
      "aevalsrc='(0.85*sin(2*PI*(115*t-32*t*t))+0.35*sin(2*PI*55*t))*exp(-3.1*t)':s=48000:d=1.35,lowpass=f=240,afade=t=in:st=0:d=0.015,afade=t=out:st=0.95:d=0.40,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "riser",
    label: "Riser / Subida de Tensión",
    idealFor: "Antes de una revelación, pregunta clave o transición importante",
    recommendedVolume: 0.4,
    searchQueries: ["riser", "sweep"],
    keywords: ["riser", "subida", "tension", "suspenso", "crescendo", "sweep", "antes"],
    synthDurationSec: 1.5,
    synthFilter:
      "aevalsrc='0.45*sin(2*PI*(160*t+280*t*t))*(t/1.5)*(t/1.5)':s=48000:d=1.5,afade=t=in:st=0:d=0.35,afade=t=out:st=1.42:d=0.08,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "ding",
    label: "Ding / Campana Positiva",
    idealFor: "Check verde, dato correcto, tip clave, logro, solución",
    recommendedVolume: 0.42,
    searchQueries: ["bell chime", "ding"],
    keywords: ["ding", "campana", "chime", "correcto", "check", "exito", "tip", "positivo", "bien"],
    synthDurationSec: 0.72,
    synthFilter:
      "aevalsrc='(0.6*sin(2*PI*1046.5*t)+0.28*sin(2*PI*2093*t)+0.12*sin(2*PI*3139.5*t))*exp(-5.8*t)':s=48000:d=0.72,afade=t=in:st=0:d=0.008,afade=t=out:st=0.52:d=0.20,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "error",
    label: "Error / Alerta / Mito Falso",
    idealFor: "Tache rojo, mito desmentido, advertencia, prohibido",
    recommendedVolume: 0.4,
    searchQueries: ["buzzer", "error beep"],
    keywords: ["error", "alerta", "falso", "mal", "buzzer", "tache", "prohibido", "mito", "no"],
    synthDurationSec: 0.38,
    synthFilter:
      "aevalsrc='(lt(t,0.16)*(0.6*sin(2*PI*230*t)+0.25*sin(2*PI*460*t))*exp(-6*t))+(gt(t,0.18)*(0.6*sin(2*PI*175*t)+0.25*sin(2*PI*350*t))*exp(-7*(t-0.18)))':s=48000:d=0.38,lowpass=f=1200,afade=t=out:st=0.32:d=0.06,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "click",
    label: "Click / Tic de Interfaz",
    idealFor: "Contadores, listas paso a paso, teclado, citas en pantalla",
    recommendedVolume: 0.42,
    searchQueries: ["click", "typewriter"],
    keywords: ["click", "tic", "tick", "tecla", "lista", "contador", "boton", "ui"],
    synthDurationSec: 0.08,
    synthFilter:
      "aevalsrc='0.8*sin(2*PI*1450*t)*exp(-65*t)':s=48000:d=0.08,highpass=f=300,afade=t=out:st=0.05:d=0.03,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "camera",
    label: "Cámara / Captura de Pantalla",
    idealFor: "Evidencia, pantallazos, fotos, documentos mostrados",
    recommendedVolume: 0.44,
    searchQueries: ["camera shutter", "shutter"],
    keywords: ["camara", "camera", "foto", "captura", "evidencia", "pantallazo", "shutter"],
    synthDurationSec: 0.24,
    synthFilter:
      "anoisesrc=d=0.24:c=white:r=48000,bandpass=f=2600:width_type=q:w=1.5,aeval='val(0)*(exp(-90*t)+0.7*gt(t,0.09)*exp(-80*(t-0.09)))':c=same,afade=t=out:st=0.19:d=0.05,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "stamp",
    label: "Sello / Martillo Legal (Gavel)",
    idealFor: "Casos legales, sentencias, sellos de aprobado/rechazado, leyes",
    recommendedVolume: 0.48,
    searchQueries: ["gavel", "wood knock"],
    keywords: ["sello", "stamp", "martillo", "gavel", "juez", "sentencia", "fallo", "legal", "tutela"],
    synthDurationSec: 0.34,
    synthFilter:
      "aevalsrc='(0.75*sin(2*PI*(190*t-160*t*t))*exp(-14*t))+(0.35*sin(2*PI*540*t)*exp(-32*t))':s=48000:d=0.34,lowpass=f=950,afade=t=out:st=0.26:d=0.08,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
  {
    id: "cash",
    label: "Caja Registradora / Moneda",
    idealFor: "Precios, finanzas, millones, ahorros, ventas, ganancias",
    recommendedVolume: 0.42,
    searchQueries: ["cash register", "coin"],
    keywords: ["dinero", "plata", "moneda", "cash", "coin", "precio", "venta", "finanzas", "millones"],
    synthDurationSec: 0.56,
    synthFilter:
      "aevalsrc='(0.5*sin(2*PI*1568*t)*exp(-14*t))+(gt(t,0.09)*(0.55*sin(2*PI*2093*t)+0.25*sin(2*PI*4186*t))*exp(-7*(t-0.09)))':s=48000:d=0.56,afade=t=out:st=0.42:d=0.14,loudnorm=I=-16:TP=-1.5:LRA=7",
  },
];

export interface SfxEntry {
  id: string;
  title: string;
  category: SfxCategory;
  tags: string[];
  license: string;
  creator: string;
  source: "local-studio" | "openverse-cc0" | "wikimedia-cc0";
  sourceUrl?: string;
  remoteAudioUrl?: string;
  fileName?: string;
  localPath?: string;
  url?: string;
  sfxUrl?: string;
  durationSec?: number;
  sizeBytes?: number;
  /** Exact offset (seconds) from 0.000s to the maximum impact/whoosh peak after trimming leading silence */
  peakOffsetSec?: number;
  /** Exact offset in frames (30fps) to align the audio peak directly on a scene cut or animation beat */
  peakOffsetFrames?: number;
  /** True once leading silence has been stripped and multi-hit packs isolated to 1 clean event */
  trimmedLeadingSilence?: boolean;
  recommendedVolume: number;
  cachedLocally: boolean;
}

const SFX_CATALOG_FILE = "catalog.json";

export function getSfxDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "sfx");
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

export function inferSfxCategory(category?: string, queryOrHint?: string): SfxCategorySpec {
  const cleanCat = normalizeText(category || "");
  const exact = SFX_CATEGORIES_CATALOG.find((c) => c.id === cleanCat);
  if (exact) return exact;

  const combined = `${cleanCat} ${normalizeText(queryOrHint || "")}`.trim();
  if (combined) {
    let best: { def: SfxCategorySpec; score: number } | null = null;
    for (const def of SFX_CATEGORIES_CATALOG) {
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
  return SFX_CATEGORIES_CATALOG[0]; // whoosh default
}

function readSfxCatalog(sfxDir: string): Record<string, Partial<SfxEntry>> {
  const catalogPath = path.join(sfxDir, SFX_CATALOG_FILE);
  if (!fs.existsSync(catalogPath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(catalogPath, "utf-8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeSfxCatalog(sfxDir: string, map: Record<string, Partial<SfxEntry>>): void {
  fs.mkdirSync(sfxDir, { recursive: true });
  fs.writeFileSync(path.join(sfxDir, SFX_CATALOG_FILE), JSON.stringify(map, null, 2) + "\n", "utf-8");
}

async function probeSfxDuration(filePath: string): Promise<number | undefined> {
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

/**
 * Ensures all 10 essential studio SFX exist in media/sfx/ right out of the box (0ms availability offline).
 */
export async function ensureStarterSfxPack(mediaDir: string, baseUrl: string): Promise<number> {
  const sfxDir = getSfxDir(mediaDir);
  const catalog = readSfxCatalog(sfxDir);
  let createdCount = 0;

  for (const spec of SFX_CATEGORIES_CATALOG) {
    const fileName = `studio_${spec.id}.mp3`;
    const destPath = path.join(sfxDir, fileName);
    if (fs.existsSync(destPath) && fs.statSync(destPath).size > 500) {
      if (!catalog[fileName]) {
        catalog[fileName] = {
          id: `sfx_${spec.id}`,
          title: spec.label,
          category: spec.id,
          tags: [spec.id, ...spec.keywords.slice(0, 4)],
          license: "CC0 / Studio DSP (100% libre de derechos)",
          creator: "Remotion Studio SFX",
          source: "local-studio",
          durationSec: spec.synthDurationSec,
          recommendedVolume: spec.recommendedVolume,
        };
      }
      continue;
    }

    try {
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-f",
          "lavfi",
          "-i",
          spec.synthFilter,
          "-ar",
          "48000",
          "-ac",
          "2",
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          destPath,
        ],
        { timeout: 15_000 },
      );
      if (fs.existsSync(destPath) && fs.statSync(destPath).size > 500) {
        const dur = (await probeSfxDuration(destPath)) ?? spec.synthDurationSec;
        const url = `${baseUrl}/media/sfx/${encodeURIComponent(fileName)}`;
        catalog[fileName] = {
          id: `sfx_${spec.id}`,
          title: spec.label,
          category: spec.id,
          tags: [spec.id, ...spec.keywords.slice(0, 4)],
          license: "CC0 / Studio DSP (100% libre de derechos)",
          creator: "Remotion Studio SFX",
          source: "local-studio",
          fileName,
          localPath: destPath,
          url,
          sfxUrl: url,
          durationSec: dur,
          recommendedVolume: spec.recommendedVolume,
          cachedLocally: true,
        };
        createdCount++;
      }
    } catch (err) {
      console.warn(`[sfxService] Could not synthesize starter SFX "${spec.id}":`, err instanceof Error ? err.message : err);
    }
  }

  writeSfxCatalog(sfxDir, catalog);
  return createdCount;
}

export async function listLocalSfx(mediaDir: string, baseUrl: string): Promise<SfxEntry[]> {
  const sfxDir = getSfxDir(mediaDir);
  await ensureStarterSfxPack(mediaDir, baseUrl);
  const catalog = readSfxCatalog(sfxDir);
  const files = fs.readdirSync(sfxDir).filter((f) => /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(f));

  const items: SfxEntry[] = [];
  for (const fileName of files) {
    const fullPath = path.join(sfxDir, fileName);
    const st = fs.statSync(fullPath);
    if (!st.isFile() || st.size < 256) continue;
    const meta = catalog[fileName] || {};
    const inferred = inferSfxCategory(meta.category, fileName);
    const durationSec = meta.durationSec ?? (await probeSfxDuration(fullPath));
    const url = `${baseUrl}/media/sfx/${encodeURIComponent(fileName)}`;

    items.push({
      id: meta.id || `local_sfx_${fileName}`,
      title: meta.title || path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, " "),
      category: (meta.category as SfxCategory) || inferred.id,
      tags: Array.isArray(meta.tags) ? meta.tags : [inferred.id],
      license: meta.license || "CC0 / Libre de derechos",
      creator: meta.creator || "Bóveda Local SFX",
      source: meta.source || "local-studio",
      sourceUrl: meta.sourceUrl,
      fileName,
      localPath: fullPath,
      url,
      sfxUrl: url,
      durationSec,
      sizeBytes: st.size,
      recommendedVolume: meta.recommendedVolume ?? inferred.recommendedVolume,
      cachedLocally: true,
    });
  }
  return items;
}

export async function searchOpenverseSfx(params: {
  query: string;
  category?: SfxCategory;
  limit?: number;
}): Promise<SfxEntry[]> {
  const spec = inferSfxCategory(params.category, params.query);
  const cleanQuery = String(params.query || "").trim() || spec.searchQueries[0];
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
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const results = Array.isArray(data?.results) ? data.results : [];

    const filtered: SfxEntry[] = [];
    for (const item of results) {
      const audioUrl = String(item?.url || "").trim();
      if (!audioUrl || !/^https?:\/\//i.test(audioUrl)) continue;
      const durMs = Number(item?.duration || 0);
      const durSec = durMs > 0 ? Number((durMs / 1000).toFixed(2)) : undefined;
      // SFX should be short (< 12s) rather than long songs
      if (durSec !== undefined && durSec > 12) continue;
      const tags = Array.isArray(item?.tags)
        ? item.tags.map((t: any) => String(t?.name || "").trim()).filter(Boolean).slice(0, 6)
        : [];
      const licenseCode = String(item?.license || "cc0").toUpperCase();
      filtered.push({
        id: `ov_sfx_${String(item.id || Math.random().toString(36).slice(2, 10))}`,
        title: String(item.title || "Efecto de sonido CC0").trim(),
        category: spec.id,
        tags,
        license: `${licenseCode} (Dominio Público — 100% sin copyright)`,
        creator: String(item.creator || "CC0 Community").trim(),
        source: "openverse-cc0",
        sourceUrl: item.foreign_landing_url ? String(item.foreign_landing_url) : undefined,
        remoteAudioUrl: audioUrl,
        durationSec: durSec,
        recommendedVolume: spec.recommendedVolume,
        cachedLocally: false,
      });
      if (filtered.length >= limit) break;
    }
    return filtered;
  } catch {
    return [];
  }
}

export async function searchSfxBank(params: {
  mediaDir: string;
  baseUrl: string;
  category?: string;
  query?: string;
  source?: "all" | "local" | "openverse";
  limit?: number;
}) {
  const spec = inferSfxCategory(params.category, params.query);
  const localItems = await listLocalSfx(params.mediaDir, params.baseUrl);
  const cleanQ = normalizeText(params.query || "");

  const matchingLocal = localItems.filter((item) => {
    if (params.category && item.category === spec.id) return true;
    if (cleanQ) {
      const hay = normalizeText(`${item.title} ${item.category} ${item.tags.join(" ")}`);
      return cleanQ.split(/\s+/).some((w) => w.length >= 2 && hay.includes(w));
    }
    return true;
  });

  let remoteItems: SfxEntry[] = [];
  if (params.source !== "local") {
    remoteItems = await searchOpenverseSfx({
      query: params.query?.trim() || spec.searchQueries[0],
      category: spec.id,
      limit: params.limit ?? 6,
    });
  }

  return {
    inferredCategory: spec.id,
    categoryLabel: spec.label,
    recommendedVolume: spec.recommendedVolume,
    availableCategories: SFX_CATEGORIES_CATALOG.map((c) => ({
      id: c.id,
      label: c.label,
      idealFor: c.idealFor,
      recommendedVolume: c.recommendedVolume,
    })),
    localSfx: matchingLocal,
    openverseSfx: remoteItems,
  };
}

function getSfxMaxDurationCapSec(category: SfxCategory): number {
  switch (category) {
    case "pop":
    case "click":
    case "ding":
    case "stamp":
      return 1.25;
    case "whoosh":
    case "cash":
    case "camera":
    case "error":
      return 1.85;
    case "boom":
    case "impact":
      return 2.6;
    case "riser":
      return 3.5;
    default:
      return 2.4;
  }
}

/**
 * Measures the exact timestamp (in seconds & 30fps frames) of the maximum audio peak
 * using 8kHz mono PCM windows (10ms resolution, ~12ms CPU) so whooshes/risers/impacts
 * can align their climax directly on a scene cut or animation beat.
 */
async function measureAudioPeakOffset(audioPath: string): Promise<{ peakOffsetSec: number; peakOffsetFrames: number }> {
  try {
    const { stdout } = await execFileAsync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-i", audioPath, "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"],
      { encoding: "buffer" as any, maxBuffer: 4 * 1024 * 1024, timeout: 10_000 },
    );
    const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout as any);
    const sampleCount = Math.floor(buf.length / 2);
    if (sampleCount < 80) return { peakOffsetSec: 0, peakOffsetFrames: 0 };
    const winSamples = 80; // 10ms at 8kHz
    let bestEnergy = -1;
    let bestWinIdx = 0;
    const totalWins = Math.floor(sampleCount / winSamples);
    for (let w = 0; w < totalWins; w++) {
      let sumSq = 0;
      const base = w * winSamples * 2;
      for (let i = 0; i < winSamples; i++) {
        const s = buf.readInt16LE(base + i * 2);
        sumSq += s * s;
      }
      if (sumSq > bestEnergy) {
        bestEnergy = sumSq;
        bestWinIdx = w;
      }
    }
    const peakOffsetSec = Number((bestWinIdx * 0.01).toFixed(3));
    return {
      peakOffsetSec,
      peakOffsetFrames: Math.round(peakOffsetSec * 30),
    };
  } catch {
    return { peakOffsetSec: 0, peakOffsetFrames: 0 };
  }
}

/**
 * Trims leading silence (0.000s attack), isolates the first clean sound event from multi-hit CC0 packs,
 * caps length per category with a smooth 40ms tail fade, normalizes to -16 LUFS 48kHz MP3,
 * and measures exact peakOffsetSec / peakOffsetFrames.
 */
export async function trimNormalizeAndAnalyzeSfx(
  inputPath: string,
  outputPath: string,
  category: SfxCategory,
): Promise<{ durationSec: number; peakOffsetSec: number; peakOffsetFrames: number; trimmedLeadingSilence: boolean }> {
  const maxCap = getSfxMaxDurationCapSec(category);
  const stageTmp = `${outputPath}.stage_${Date.now()}.mp3`;
  const isSingleHit =
    category === "pop" ||
    category === "click" ||
    category === "ding" ||
    category === "stamp" ||
    category === "whoosh" ||
    category === "camera" ||
    category === "error" ||
    category === "cash";

  const runTrim = async (filterChain: string): Promise<number> => {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        inputPath,
        "-vn",
        "-af",
        filterChain,
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        stageTmp,
      ],
      { timeout: 25_000 },
    );
    return (await probeSfxDuration(stageTmp)) || 0;
  };

  let trimmed = false;
  let dur = 0;
  try {
    // Attempt 1: Strip leading silence + isolate first sound event on multi-hit packs
    const filter1 = isSingleHit
      ? `silenceremove=start_periods=1:start_threshold=-34dB:start_silence=0.004:stop_periods=1:stop_duration=0.18:stop_threshold=-38dB:detection=peak,atrim=0:${maxCap},aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=7`
      : `silenceremove=start_periods=1:start_threshold=-34dB:start_silence=0.004:detection=peak,atrim=0:${maxCap},aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=7`;
    dur = await runTrim(filter1);
    trimmed = dur >= 0.1;

    // Fallback if aggressive stop_periods cut too short (< 100ms)
    if (!trimmed) {
      const filter2 = `silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.004:detection=peak,atrim=0:${maxCap},aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=7`;
      dur = await runTrim(filter2);
      trimmed = dur >= 0.08;
    }

    if (trimmed) {
      // Apply a tiny 40ms tail fade-out so clipped pack sounds never click at the end
      const fadeStart = Math.max(0.04, Number((dur - 0.045).toFixed(3)));
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          stageTmp,
          "-af",
          `afade=t=out:st=${fadeStart}:d=0.045`,
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          outputPath,
        ],
        { timeout: 20_000 },
      );
      try { fs.unlinkSync(stageTmp); } catch {}
    } else {
      try { fs.unlinkSync(stageTmp); } catch {}
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          inputPath,
          "-vn",
          "-af",
          `atrim=0:${maxCap},aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=7`,
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          outputPath,
        ],
        { timeout: 25_000 },
      );
    }
  } catch {
    try { if (fs.existsSync(stageTmp)) fs.unlinkSync(stageTmp); } catch {}
    if (inputPath !== outputPath && fs.existsSync(inputPath)) {
      fs.copyFileSync(inputPath, outputPath);
    }
  }

  const finalDur = (await probeSfxDuration(outputPath)) || dur || 0.5;
  const peak = await measureAudioPeakOffset(outputPath);
  return {
    durationSec: Number(finalDur.toFixed(3)),
    peakOffsetSec: peak.peakOffsetSec,
    peakOffsetFrames: peak.peakOffsetFrames,
    trimmedLeadingSilence: trimmed,
  };
}

export async function selectAndCacheSfx(params: {
  mediaDir: string;
  baseUrl: string;
  category?: string;
  query?: string;
  url?: string;
  title?: string;
  forceDownload?: boolean;
}): Promise<SfxEntry> {
  const sfxDir = getSfxDir(params.mediaDir);
  const spec = inferSfxCategory(params.category, params.query);
  const localItems = await listLocalSfx(params.mediaDir, params.baseUrl);

  // Instant return from local SFX vault — auto-heal legacy untrimmed cached SFX in place once!
  if (!params.url && !params.forceDownload && !params.query) {
    const match = localItems.find((i) => i.category === spec.id);
    if (match) {
      if (!match.trimmedLeadingSilence && match.localPath && fs.existsSync(match.localPath)) {
        const tmpIn = `${match.localPath}.pretrim_${Date.now()}.mp3`;
        try {
          fs.copyFileSync(match.localPath, tmpIn);
          const analyzed = await trimNormalizeAndAnalyzeSfx(tmpIn, match.localPath, spec.id);
          try { fs.unlinkSync(tmpIn); } catch {}
          match.durationSec = analyzed.durationSec;
          match.peakOffsetSec = analyzed.peakOffsetSec;
          match.peakOffsetFrames = analyzed.peakOffsetFrames;
          match.trimmedLeadingSilence = true;
          match.sizeBytes = fs.statSync(match.localPath).size;
          const catMap = readCatalogMap(sfxDir);
          if (match.fileName) {
            catMap[match.fileName] = { ...match };
            writeCatalogMap(sfxDir, catMap);
          }
        } catch {
          try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {}
        }
      }
      return match;
    }
  }

  let chosenUrl = params.url?.trim() || "";
  let chosenTitle = params.title?.trim() || "";
  let chosenCreator = "CC0 Community";
  let chosenLicense = "CC0 (Dominio Público — 100% sin copyright)";
  let chosenSourceUrl: string | undefined;
  let chosenTags = [spec.id];

  if (!chosenUrl) {
    const found = await searchOpenverseSfx({
      query: params.query?.trim() || spec.searchQueries[0],
      category: spec.id,
      limit: 5,
    });
    if (found.length > 0) {
      const pick = found[0];
      chosenUrl = pick.remoteAudioUrl || "";
      chosenTitle = chosenTitle || pick.title;
      chosenCreator = pick.creator;
      chosenLicense = pick.license;
      chosenSourceUrl = pick.sourceUrl;
      chosenTags = Array.from(new Set([spec.id, ...pick.tags]));
    }
  }

  if (!chosenUrl) {
    const fallback = localItems.find((i) => i.category === spec.id) || localItems[0];
    if (fallback) return fallback;
    throw new Error(`No se encontró un efecto de sonido para "${params.query || spec.id}".`);
  }

  const safeStem =
    (chosenTitle || spec.id)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 42) || spec.id;
  const fileName = `${spec.id}_${safeStem}_${Date.now().toString(36)}.mp3`;
  const rawTmp = path.join(sfxDir, `.raw_${fileName}`);
  const destPath = path.join(sfxDir, fileName);

  const resp = await fetch(chosenUrl, {
    redirect: "follow",
    headers: { "User-Agent": "NexusAgents-RemotionServer/1.0" },
    signal: AbortSignal.timeout(45_000),
  });
  if (!resp.ok || !resp.body) {
    const fallback = localItems.find((i) => i.category === spec.id);
    if (fallback) return fallback;
    throw new Error(`No se pudo descargar el SFX (${resp.status}) desde ${chosenUrl}`);
  }
  await pipeline(Readable.fromWeb(resp.body as any), fs.createWriteStream(rawTmp));

  // Trim leading silence (0.000s attack), isolate 1 clean event, normalize -16 LUFS & measure exact peak offset
  const analyzed = await trimNormalizeAndAnalyzeSfx(rawTmp, destPath, spec.id);
  try {
    if (fs.existsSync(rawTmp)) fs.unlinkSync(rawTmp);
  } catch {}

  const st = fs.statSync(destPath);
  const durationSec = analyzed.durationSec;
  const finalUrl = `${params.baseUrl}/media/sfx/${encodeURIComponent(fileName)}`;
  const entry: SfxEntry = {
    id: `sfx_${fileName}`,
    title: chosenTitle || `${spec.label} (CC0)`,
    category: spec.id,
    tags: chosenTags,
    license: chosenLicense,
    creator: chosenCreator,
    source: "openverse-cc0",
    sourceUrl: chosenSourceUrl,
    remoteAudioUrl: chosenUrl,
    fileName,
    localPath: destPath,
    url: finalUrl,
    sfxUrl: finalUrl,
    durationSec,
    peakOffsetSec: analyzed.peakOffsetSec,
    peakOffsetFrames: analyzed.peakOffsetFrames,
    trimmedLeadingSilence: analyzed.trimmedLeadingSilence,
    sizeBytes: st.size,
    recommendedVolume: spec.recommendedVolume,
    cachedLocally: true,
  };

  const catalog = readSfxCatalog(sfxDir);
  catalog[fileName] = entry;
  writeSfxCatalog(sfxDir, catalog);
  return entry;
}
