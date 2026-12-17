import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { analyzeWav16kFile, type SpeechIsland } from "./waveformAnalyzer";

const execFileAsync = promisify(execFile);
const TRANSCRIPT_ALGO_VERSION = 6;

interface VadAudioChunk {
  index: number;
  wavPath: string;
  wavStartSec: number;
  wavEndSec: number;
  speechStartSec: number;
  speechEndSec: number;
}

function buildWav16kHeader(pcmByteLength: number): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcmByteLength, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(16000, 24); // sample rate
  header.writeUInt32LE(32000, 28); // byte rate = 16000 * 1 * 2
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcmByteLength, 40);
  return header;
}

/**
 * Splits an extracted 16kHz mono PCM WAV into balanced VAD speech blocks at major take pauses
 * (>= 1.15s) or max ~26s windows using zero-spawn Node.js Buffer slicing (< 2ms).
 * Keeps chunk count low (typically 2-8 chunks even on 3-minute multi-take clips) so Whisper stays
 * fast while making it impossible to collapse a failed take and a clean retake across a pause!
 */
function sliceWav16kIntoVadChunks(
  wavPath: string,
  speechIslands: SpeechIsland[],
  durationSec: number,
  tempDir: string,
): VadAudioChunk[] {
  if (!speechIslands || speechIslands.length === 0) return [];

  // Adaptive VAD chunking:
  // - Short clips (<= 180s, e.g. talking-head reels with retakes): split at >= 0.90s pauses or > 20s blocks
  //   so failed takes and clean retakes NEVER collapse together (typically 2-12 chunks).
  // - Long tracks (> 180s, e.g. 10-60 min YouTube documentaries/podcasts): split ONLY at major silences (>= 1.50s)
  //   or ~115s blocks (breaking at any silence >= 0.35s, hard cap 145s) so a 17-min track runs in ~9-11 chunks
  //   instead of reloading the 550MB model 100+ times!
  const isLongTrack = durationSec > 180;
  const majorPauseSec = isLongTrack ? 1.50 : 0.90;
  const targetBlockSec = isLongTrack ? 115 : 20;
  const hardMaxBlockSec = isLongTrack ? 145 : 26;
  const splitGapSec = isLongTrack ? 0.35 : 0.30;

  const rawGroups: Array<{ startSec: number; endSec: number }> = [];
  for (const isl of speechIslands) {
    const prev = rawGroups[rawGroups.length - 1];
    if (!prev) {
      rawGroups.push({ startSec: isl.startSec, endSec: isl.endSec });
      continue;
    }
    const gap = isl.startSec - prev.endSec;
    const wouldBeDur = isl.endSec - prev.startSec;
    const isMajorTakePause = gap >= majorPauseSec && prev.endSec - prev.startSec >= (isLongTrack ? 8.0 : 1.4);
    const isLongChunkSplit = wouldBeDur > targetBlockSec && gap >= splitGapSec;

    if (isMajorTakePause || isLongChunkSplit || wouldBeDur > hardMaxBlockSec) {
      rawGroups.push({ startSec: isl.startSec, endSec: isl.endSec });
    } else {
      prev.endSec = Math.max(prev.endSec, isl.endSec);
    }
  }

  // 2. Absorb tiny < 1.5s orphan blocks into nearest neighbor if total duration stays within cap
  //    (prevents wasting a full Whisper model reload on a 0.4s cough/interjection!)
  const meaningful: Array<{ startSec: number; endSec: number }> = [];
  for (const g of rawGroups) {
    const dur = g.endSec - g.startSec;
    const prev = meaningful[meaningful.length - 1];
    if (prev && dur < 1.5 && g.startSec - prev.endSec < 2.2 && g.endSec - prev.startSec <= hardMaxBlockSec + 6) {
      prev.endSec = Math.max(prev.endSec, g.endSec);
    } else if (dur >= 0.25 || rawGroups.length === 1) {
      meaningful.push({ ...g });
    }
  }
  if (meaningful.length <= 1) return [];

  const wavBuf = fs.readFileSync(wavPath);
  let dataOffset = 44;
  for (let i = 12; i < Math.min(wavBuf.length - 8, 256); i++) {
    if (
      wavBuf[i] === 0x64 &&
      wavBuf[i + 1] === 0x61 &&
      wavBuf[i + 2] === 0x74 &&
      wavBuf[i + 3] === 0x61
    ) {
      dataOffset = i + 8;
      break;
    }
  }
  const pcmData = wavBuf.subarray(dataOffset);
  const bytesPerSec = 16000 * 2;
  const maxDur = durationSec > 0 ? durationSec : pcmData.byteLength / bytesPerSec;

  fs.mkdirSync(tempDir, { recursive: true });
  const chunks: VadAudioChunk[] = [];

  for (let i = 0; i < meaningful.length; i++) {
    const g = meaningful[i];
    const prev = i > 0 ? meaningful[i - 1] : null;
    const next = i + 1 < meaningful.length ? meaningful[i + 1] : null;

    const minStart = prev ? (prev.endSec + g.startSec) / 2 : 0;
    const maxEnd = next ? (g.endSec + next.startSec) / 2 : maxDur;
    const wavStartSec = Number(Math.max(minStart, g.startSec - 0.14).toFixed(3));
    const wavEndSec = Number(Math.min(maxEnd, g.endSec + 0.18).toFixed(3));
    if (wavEndSec - wavStartSec < 0.2) continue;

    let startByte = Math.max(0, Math.floor(wavStartSec * bytesPerSec));
    let endByte = Math.min(pcmData.byteLength, Math.ceil(wavEndSec * bytesPerSec));
    // Align to 2-byte int16 sample boundary
    startByte -= startByte % 2;
    endByte -= endByte % 2;
    if (endByte <= startByte + 640) continue;

    const slice = pcmData.subarray(startByte, endByte);
    const chunkPath = path.join(tempDir, `chunk_${String(i).padStart(3, "0")}.wav`);
    fs.writeFileSync(chunkPath, Buffer.concat([buildWav16kHeader(slice.byteLength), slice]));

    chunks.push({
      index: i,
      wavPath: chunkPath,
      wavStartSec,
      wavEndSec,
      speechStartSec: g.startSec,
      speechEndSec: g.endSec,
    });
  }

  return chunks;
}

export type WhisperModelId =
  | "tiny"
  | "base"
  | "small"
  | "large-v3-turbo-q5"
  | "medium"
  | "large-v3-turbo"
  | "large-v3";

export interface WhisperModelSpec {
  id: WhisperModelId;
  label: string;
  fileName: string;
  downloadUrl: string;
  mirrorUrl: string;
  sizeLabel: string;
  approxBytes: number;
  accuracy: "básica" | "buena" | "alta" | "muy alta" | "máxima";
  speedOnCpu: string;
  recommended?: boolean;
  notes: string;
}

export const WHISPER_MODELS_CATALOG: WhisperModelSpec[] = [
  {
    id: "tiny",
    label: "Tiny (~75 MB)",
    fileName: "ggml-tiny.bin",
    downloadUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
    mirrorUrl: "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
    sizeLabel: "~75 MB",
    approxBytes: 77_700_000,
    accuracy: "básica",
    speedOnCpu: "Ultrarrápido",
    notes: "Borradores rápidos; puede fallar tildes o tecnicismos en español.",
  },
  {
    id: "base",
    label: "Base (~140 MB)",
    fileName: "ggml-base.bin",
    downloadUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
    mirrorUrl: "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
    sizeLabel: "~140 MB",
    approxBytes: 147_950_000,
    accuracy: "básica",
    speedOnCpu: "Muy rápido",
    notes: "Ligero y veloz para pruebas rápidas.",
  },
  {
    id: "small",
    label: "Small (~465 MB — Recomendado: rápido + timestamps cada 5s)",
    fileName: "ggml-small.bin",
    downloadUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
    mirrorUrl: "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
    sizeLabel: "~465 MB",
    approxBytes: 487_600_000,
    accuracy: "alta",
    speedOnCpu: "Rápido (~3.8x tiempo real)",
    recommended: true,
    notes: "Óptimo para edición y cortes precisos: genera segmentos cada ~5s alineados a PCM 20ms y soporta videos largos de 15-60 min sin timeouts.",
  },
  {
    id: "large-v3-turbo-q5",
    label: "Large v3 Turbo Q5 (~575 MB — Solo clips cortos < 3 min)",
    fileName: "ggml-large-v3-turbo-q5_0.bin",
    downloadUrl:
      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
    mirrorUrl:
      "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
    sizeLabel: "~575 MB",
    approxBytes: 574_000_000,
    accuracy: "muy alta",
    speedOnCpu: "Lento (~0.5x tiempo real)",
    notes: "Muy alta calidad léxica en clips cortos, pero agrupa bloques de ~30s y tarda ~2x la duración del audio en CPU/GPU sin fp16.",
  },
  {
    id: "medium",
    label: "Medium (~1.5 GB)",
    fileName: "ggml-medium.bin",
    downloadUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin",
    mirrorUrl: "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin",
    sizeLabel: "~1.5 GB",
    approxBytes: 1_533_770_000,
    accuracy: "alta",
    speedOnCpu: "Moderado",
    notes: "Alta precisión en español técnico y acentos regionales.",
  },
  {
    id: "large-v3-turbo",
    label: "Large v3 Turbo (~1.6 GB)",
    fileName: "ggml-large-v3-turbo.bin",
    downloadUrl:
      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin",
    mirrorUrl:
      "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin",
    sizeLabel: "~1.6 GB",
    approxBytes: 1_624_000_000,
    accuracy: "muy alta",
    speedOnCpu: "Moderado",
    notes: "Versión completa sin cuantizar de Large v3 Turbo.",
  },
  {
    id: "large-v3",
    label: "Large v3 (~3.1 GB — Máxima precisión)",
    fileName: "ggml-large-v3.bin",
    downloadUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin",
    mirrorUrl: "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin",
    sizeLabel: "~3.1 GB",
    approxBytes: 3_095_000_000,
    accuracy: "máxima",
    speedOnCpu: "Lento en CPU",
    notes: "Máxima precisión absoluta disponible en Whisper.",
  },
];

export interface TranscriptWord {
  word: string;
  startSec: number;
  endSec: number;
}

export interface TranscriptSegment {
  text: string;
  startSec: number;
  endSec: number;
}

export interface TranscriptCaption {
  text: string;
  startSec: number;
  endSec: number;
}

export interface DetectedSilence {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface TranscriptionResult {
  ok: true;
  algoVersion?: number;
  fileName: string;
  model: string;
  language: string;
  engine: "local-whisper-cpp" | "external-whisper-http";
  usedGpu?: boolean;
  cached: boolean;
  durationMs: number;
  text: string;
  segments: TranscriptSegment[];
  words: TranscriptWord[];
  captions: TranscriptCaption[];
  silences: DetectedSilence[];
}

const activeDownloads = new Map<string, Promise<string>>();

export function getWhisperModelsDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.WHISPER_MODELS_DIR?.trim()) {
    dirs.push(process.env.WHISPER_MODELS_DIR.trim());
  }
  dirs.push(path.join(os.homedir(), ".nexus-bubble", "whisper-models"));
  dirs.push(path.join(os.homedir(), ".config", "Nexus Bubble", "whisper-models"));
  return Array.from(new Set(dirs));
}

export function getPrimaryWhisperModelsDir(): string {
  const dir = getWhisperModelsDirs()[0];
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveModelSpec(rawModel?: string): WhisperModelSpec {
  const clean = String(rawModel || process.env.WHISPER_MODEL || "small")
    .trim()
    .toLowerCase()
    .replace(/^ggml-/, "")
    .replace(/\.bin$/, "");

  const exact = WHISPER_MODELS_CATALOG.find((m) => m.id === clean);
  if (exact) return exact;
  if (clean === "large" || clean === "large-v3-full") {
    return WHISPER_MODELS_CATALOG.find((m) => m.id === "large-v3")!;
  }
  if (clean === "turbo" || clean === "large-turbo") {
    return WHISPER_MODELS_CATALOG.find((m) => m.id === "large-v3-turbo")!;
  }
  if (clean === "turbo-q5" || clean === "large-v3-turbo-q5_0") {
    return WHISPER_MODELS_CATALOG.find((m) => m.id === "large-v3-turbo-q5")!;
  }
  return WHISPER_MODELS_CATALOG.find((m) => m.id === "small")!;
}

export function findInstalledModelPath(spec: WhisperModelSpec): string | null {
  const minValidBytes = Math.round(spec.approxBytes * 0.85);
  for (const dir of getWhisperModelsDirs()) {
    const candidate = path.join(dir, spec.fileName);
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).size >= minValidBytes) {
        return candidate;
      }
    } catch {}
  }
  return null;
}

export function listWhisperModelsStatus() {
  const defaultSpec = resolveModelSpec(process.env.WHISPER_MODEL);
  const modelsDir = getPrimaryWhisperModelsDir();
  return {
    modelsDir,
    defaultModel: defaultSpec.id,
    externalWhisperUrl: process.env.WHISPER_API_URL?.trim() || null,
    models: WHISPER_MODELS_CATALOG.map((spec) => {
      const installedPath = findInstalledModelPath(spec);
      return {
        ...spec,
        installed: Boolean(installedPath),
        installedPath,
        downloading: activeDownloads.has(spec.id),
      };
    }),
  };
}

export async function ensureWhisperModelDownloaded(rawModel?: string): Promise<{
  spec: WhisperModelSpec;
  modelPath: string;
  downloadedNow: boolean;
}> {
  const spec = resolveModelSpec(rawModel);
  const existing = findInstalledModelPath(spec);
  if (existing) {
    return { spec, modelPath: existing, downloadedNow: false };
  }

  const inflight = activeDownloads.get(spec.id);
  if (inflight) {
    const modelPath = await inflight;
    return { spec, modelPath, downloadedNow: true };
  }

  const downloadPromise = (async () => {
    const targetDir = getPrimaryWhisperModelsDir();
    const targetPath = path.join(targetDir, spec.fileName);
    const tmpPath = `${targetPath}.downloading`;

    const urls = [spec.downloadUrl, spec.mirrorUrl];
    let lastErr: any = null;

    for (const url of urls) {
      try {
        console.log(`[whisper] Descargando modelo ${spec.id} (${spec.sizeLabel}) desde ${url}...`);
        const resp = await fetch(url, {
          redirect: "follow",
          signal: AbortSignal.timeout(15 * 60_000),
        });
        if (!resp.ok || !resp.body) {
          throw new Error(`HTTP ${resp.status} descargando ${spec.fileName}`);
        }
        const nodeReadable = Readable.fromWeb(resp.body as any);
        await pipeline(nodeReadable, fs.createWriteStream(tmpPath));
        const st = fs.statSync(tmpPath);
        if (st.size < Math.round(spec.approxBytes * 0.85)) {
          fs.unlinkSync(tmpPath);
          throw new Error(`Descarga incompleta de ${spec.fileName} (${st.size} bytes).`);
        }
        fs.renameSync(tmpPath, targetPath);
        console.log(`[whisper] Modelo ${spec.id} listo en ${targetPath}`);
        return targetPath;
      } catch (err) {
        lastErr = err;
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {}
      }
    }

    throw new Error(
      `No se pudo descargar el modelo Whisper "${spec.id}": ${lastErr?.message || String(lastErr)}`,
    );
  })();

  activeDownloads.set(spec.id, downloadPromise);
  try {
    const modelPath = await downloadPromise;
    return { spec, modelPath, downloadedNow: true };
  } finally {
    activeDownloads.delete(spec.id);
  }
}

function parseWhisperTimestampToSec(raw: string | number): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Number(raw.toFixed(3));
  }
  const s = String(raw || "").trim().replace(",", ".");
  // Matches "00:01:23.450" or "01:23.450"
  const parts = s.split(":").map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return Number((parts[0] * 3600 + parts[1] * 60 + parts[2]).toFixed(3));
  }
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
    return Number((parts[0] * 60 + parts[1]).toFixed(3));
  }
  const num = Number(s);
  return Number.isFinite(num) ? Number(num.toFixed(3)) : 0;
}

function cleanSegmentText(raw: string): string {
  return String(raw || "")
    .replace(/\[BLANK_AUDIO\]/gi, "")
    .replace(/\[SILENCE\]/gi, "")
    .replace(/\[SILENCIO\]/gi, "")
    .replace(/\(blank audio\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSegmentsFromWhisperAddon(rawResult: any): TranscriptSegment[] {
  const list = rawResult?.transcription ?? rawResult?.result ?? rawResult;
  if (!Array.isArray(list)) return [];

  const segments: TranscriptSegment[] = [];
  for (const item of list) {
    let startSec = 0;
    let endSec = 0;
    let text = "";

    if (Array.isArray(item) && item.length >= 3) {
      startSec = parseWhisperTimestampToSec(item[0]);
      endSec = parseWhisperTimestampToSec(item[1]);
      text = cleanSegmentText(String(item[2] || ""));
    } else if (item && typeof item === "object") {
      startSec = parseWhisperTimestampToSec(item.start ?? item.from ?? item.t0 ?? 0);
      endSec = parseWhisperTimestampToSec(item.end ?? item.to ?? item.t1 ?? startSec);
      text = cleanSegmentText(String(item.text || ""));
    }

    if (!text) continue;
    segments.push({
      text,
      startSec: Number(Math.max(0, startSec).toFixed(3)),
      endSec: Number(Math.max(startSec + 0.05, endSec).toFixed(3)),
    });
  }
  return segments;
}

/**
 * Snaps coarse Whisper segment boundaries to actual 20ms PCM speech islands so:
 * 1. Leading/trailing dead air isn't lumped into a spoken segment.
 * 2. A slight Whisper overshoot (< 0.48s) across a real silence (>= 0.28s) NEVER bleeds into the next sentence's island!
 * 3. A sentence that starts slightly late after a silence pulls back cleanly to the real 20ms onset of its island!
 */
function alignSegmentsToWaveform(
  segments: TranscriptSegment[],
  islands: SpeechIsland[],
): TranscriptSegment[] {
  if (!islands || islands.length === 0) return segments;

  const aligned: TranscriptSegment[] = segments.map((seg) => {
    let overlapping = islands.filter(
      (isl) => isl.endSec > seg.startSec + 0.04 && isl.startSec < seg.endSec - 0.04,
    );
    if (overlapping.length === 0) return { ...seg };

    // Drop tiny tail bleed (< 0.48s) into a new island separated by a real silence (>= 0.28s)
    while (overlapping.length >= 2) {
      const last = overlapping[overlapping.length - 1];
      const prev = overlapping[overlapping.length - 2];
      const gap = last.startSec - prev.endSec;
      const tailOverlap = seg.endSec - last.startSec;
      if (gap >= 0.28 && tailOverlap < 0.48) {
        overlapping = overlapping.slice(0, -1);
      } else {
        break;
      }
    }

    // Drop tiny head bleed (< 0.40s) from the end of a previous island separated by a real silence (>= 0.28s)
    while (overlapping.length >= 2) {
      const first = overlapping[0];
      const next = overlapping[1];
      const gap = next.startSec - first.endSec;
      const headOverlap = first.endSec - seg.startSec;
      if (gap >= 0.28 && headOverlap < 0.40) {
        overlapping = overlapping.slice(1);
      } else {
        break;
      }
    }

    const first = overlapping[0];
    const last = overlapping[overlapping.length - 1];
    const snappedStart = Math.max(seg.startSec, Math.min(seg.endSec - 0.08, first.startSec));
    const snappedEnd = Math.min(seg.endSec, Math.max(snappedStart + 0.08, last.endSec));
    return {
      text: seg.text,
      startSec: Number(snappedStart.toFixed(3)),
      endSec: Number(snappedEnd.toFixed(3)),
    };
  });

  // Second pass: if seg[i] starts slightly inside an island (<= 0.48s after isl.startSec) while seg[i-1]
  // already ended BEFORE that island (across a real silence), pull seg[i].startSec back to isl.startSec
  // so Whisper's slight start-lag never chops the first syllable!
  for (let i = 0; i < aligned.length; i++) {
    const seg = aligned[i];
    const prevEnd = i > 0 ? aligned[i - 1].endSec : -1;
    const isl = islands.find((x) => seg.startSec > x.startSec && seg.startSec <= x.startSec + 0.48 && seg.startSec < x.endSec);
    if (isl && prevEnd <= isl.startSec - 0.20) {
      seg.startSec = Number(isl.startSec.toFixed(3));
    }
    const nextStart = i + 1 < aligned.length ? aligned[i + 1].startSec : Infinity;
    const endIsl = islands.find((x) => seg.endSec < x.endSec && x.endSec <= seg.endSec + 0.48 && seg.endSec > x.startSec);
    if (endIsl && nextStart >= endIsl.endSec + 0.20) {
      seg.endSec = Number(endIsl.endSec.toFixed(3));
    }
  }

  return aligned;
}

/**
 * Estimates spoken phonetic length of a token in Spanish/English so numbers and codes
 * (e.g. "224" -> "doscientas veinticuatro", "8.385" -> "ocho mil trescientos ochenta y cinco",
 * "T-356/21", "2021") receive their REAL spoken duration weight instead of 3-4 raw digits!
 */
function estimateNumberSpokenWeight(numStr: string): number {
  const digits = numStr.replace(/[^\d]/g, "");
  if (!digits) return 1;
  const n = Number(digits);
  if (!Number.isFinite(n)) return digits.length * 4;
  if (n <= 15) return Math.max(4, digits.length * 4);
  if (n < 30) return 9; // "veinticuatro"
  if (n < 100) return n % 10 === 0 ? 7 : 14; // "cuarenta y cinco"
  if (n < 1000) {
    const rem = n % 100;
    return 10 + (rem === 0 ? 0 : rem < 30 ? 11 : 15); // "doscientas veinticuatro" ~ 21-25
  }
  if (n < 10000) {
    const thousands = Math.floor(n / 1000);
    const rem = n % 1000;
    const thW = thousands === 1 ? 3 : 8; // "mil" vs "ocho mil"
    return thW + (rem === 0 ? 0 : estimateNumberSpokenWeight(String(rem)));
  }
  if (n < 1000000) {
    const thousands = Math.floor(n / 1000);
    const rem = n % 1000;
    return estimateNumberSpokenWeight(String(thousands)) + 4 + (rem === 0 ? 0 : estimateNumberSpokenWeight(String(rem)));
  }
  // Very long expedition/ID codes are read digit-by-digit or in pairs (~4.5 chars per digit)
  return Math.round(digits.length * 4.5);
}

function estimateSpokenCharWeight(token: string): number {
  const raw = String(token || "").trim();
  if (!raw) return 1;
  let weight = 0;
  // Split into numeric chunks vs letter chunks (handles "T-8.125.071", "8.385", "224", "T-356/21", "2021")
  const parts = raw.match(/\d+(?:[.,]\d+)*|[\p{L}]+/gu) || [];
  for (const part of parts) {
    if (/^\d/.test(part)) {
      weight += estimateNumberSpokenWeight(part);
    } else if (part.length === 1 && /^[A-ZÁÉÍÓÚÑ]$/u.test(part) && /[\d/-]/.test(raw)) {
      // Single letter prefix in legal codes like "T-356" ("te")
      weight += 3;
    } else {
      weight += part.length;
    }
  }
  // Natural speech micro-pause after punctuation
  if (/[.?!:;]$/.test(raw)) weight += 3.2;
  else if (/[,]$/.test(raw)) weight += 2.0;
  return Math.max(1.5, weight);
}

function buildWordsFromSegments(
  segments: TranscriptSegment[],
  islands?: SpeechIsland[],
): TranscriptWord[] {
  const words: TranscriptWord[] = [];
  for (const seg of segments) {
    const tokens = seg.text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    if (tokens.length === 1) {
      words.push({
        word: tokens[0],
        startSec: seg.startSec,
        endSec: seg.endSec,
      });
      continue;
    }

    // Build active speech sub-intervals within this segment so internal pauses aren't treated as spoken time
    const activeSpans: SpeechIsland[] = [];
    if (islands && islands.length > 0) {
      for (const isl of islands) {
        const s = Math.max(seg.startSec, isl.startSec);
        const e = Math.min(seg.endSec, isl.endSec);
        if (e - s >= 0.04) activeSpans.push({ startSec: s, endSec: e });
      }
    }
    const spans = activeSpans.length > 0 ? activeSpans : [{ startSec: seg.startSec, endSec: seg.endSec }];
    const totalActiveDur = spans.reduce((acc, sp) => acc + (sp.endSec - sp.startSec), 0);

    // Map cumulative active-time position [0..totalActiveDur] to real wall-clock seconds across active spans
    const mapActiveOffsetToSec = (activeOffset: number): number => {
      let rem = Math.max(0, Math.min(totalActiveDur, activeOffset));
      for (const sp of spans) {
        const len = sp.endSec - sp.startSec;
        if (rem <= len + 1e-6) {
          return Number((sp.startSec + Math.min(len, rem)).toFixed(3));
        }
        rem -= len;
      }
      return spans[spans.length - 1].endSec;
    };

    const weights = tokens.map(estimateSpokenCharWeight);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let activeCursor = 0;

    tokens.forEach((token, idx) => {
      const wDur = (weights[idx] / totalWeight) * Math.max(0.05, totalActiveDur);
      const wStart = mapActiveOffsetToSec(activeCursor);
      activeCursor += wDur;
      const wEnd =
        idx === tokens.length - 1
          ? spans[spans.length - 1].endSec
          : mapActiveOffsetToSec(activeCursor);
      words.push({ word: token, startSec: wStart, endSec: Math.max(wStart + 0.02, wEnd) });
    });
  }
  return words;
}

function buildKaraokeCaptions(words: TranscriptWord[], wordsPerCaption = 3): TranscriptCaption[] {
  if (words.length === 0) return [];
  const chunkSize = Math.max(1, Math.min(16, Math.round(wordsPerCaption)));
  const captions: TranscriptCaption[] = [];
  let bucket: TranscriptWord[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    captions.push({
      text: bucket.map((w) => w.word).join(" "),
      startSec: bucket[0].startSec,
      endSec: bucket[bucket.length - 1].endSec,
    });
    bucket = [];
  };

  for (const w of words) {
    // Always break phrases at real spoken pauses (> 0.42s) so separate takes never merge into one line
    if (bucket.length > 0 && w.startSec - bucket[bucket.length - 1].endSec > 0.42) {
      flush();
    }
    bucket.push(w);
    const endsSentence = /[.!?]$/.test(w.word);
    if (bucket.length >= chunkSize || endsSentence) {
      flush();
    }
  }
  flush();
  return captions;
}

function detectSilences(segments: TranscriptSegment[], minGapSec = 0.65): DetectedSilence[] {
  const silences: DetectedSilence[] = [];
  for (let i = 1; i < segments.length; i++) {
    const prevEnd = segments[i - 1].endSec;
    const nextStart = segments[i].startSec;
    const gap = Number((nextStart - prevEnd).toFixed(3));
    if (gap >= minGapSec) {
      silences.push({
        startSec: prevEnd,
        endSec: nextStart,
        durationSec: gap,
      });
    }
  }
  return silences;
}

export async function transcribeMediaFile(params: {
  filePath: string;
  fileName: string;
  mediaDir: string;
  workerScriptPath: string;
  model?: string;
  language?: string;
  wordsPerCaption?: number;
  prompt?: string;
  force?: boolean;
}): Promise<TranscriptionResult> {
  const startedAt = Date.now();
  const spec = resolveModelSpec(params.model);
  const language = String(params.language || "es").trim().toLowerCase() || "es";
  const prompt = typeof params.prompt === "string" ? params.prompt.trim() : "";
  const wordsPerCaption = Number.isFinite(Number(params.wordsPerCaption))
    ? Number(params.wordsPerCaption)
    : 3;

  // Check disk cache first so agents re-editing the same clip pay 0ms (auto-invalidate old broken-word caches).
  // If an agent requests a different model (e.g. `large-v3-turbo` when `small` is already cached) without `force: true`,
  // reuse the best existing cached transcript for this exact audio+language in ~2ms instead of re-running CPU Whisper!
  const cacheDir = path.join(params.mediaDir, ".transcripts");
  fs.mkdirSync(cacheDir, { recursive: true });
  const baseFileName = path.basename(params.fileName);
  const safeCacheKey = `${baseFileName}.${spec.id}.${language}.json`;
  const cachePath = path.join(cacheDir, safeCacheKey);

  if (!params.force && !prompt) {
    const candidateCachePaths: string[] = [];
    if (fs.existsSync(cachePath)) {
      candidateCachePaths.push(cachePath);
    } else {
      const modelPriority = ["large-v3", "large-v3-turbo", "large-v3-turbo-q5", "medium", "small", "base", "tiny"];
      for (const mid of modelPriority) {
        if (mid === spec.id) continue;
        const altPath = path.join(cacheDir, `${baseFileName}.${mid}.${language}.json`);
        if (fs.existsSync(altPath)) {
          candidateCachePaths.push(altPath);
        }
      }
    }
    for (const candPath of candidateCachePaths) {
      try {
        const cached = JSON.parse(fs.readFileSync(candPath, "utf-8"));
        if (cached && cached.ok && cached.algoVersion === TRANSCRIPT_ALGO_VERSION && Array.isArray(cached.words)) {
          return {
            ...cached,
            captions: buildKaraokeCaptions(cached.words, wordsPerCaption),
            cached: true,
            durationMs: Date.now() - startedAt,
          };
        }
      } catch {}
    }
  }

  // Extract 16kHz mono PCM WAV via ffmpeg (fast, deterministic for whisper.cpp)
  const tmpWavPath = path.join(
    os.tmpdir(),
    `remotion_whisper_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.wav`,
  );

  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        params.filePath,
        "-vn",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        tmpWavPath,
      ],
      { timeout: 120_000 },
    );

    // Optional external OpenAI-compatible local Whisper HTTP server if configured in .env
    const externalUrl = process.env.WHISPER_API_URL?.trim();
    if (externalUrl) {
      const wavBuf = fs.readFileSync(tmpWavPath);
      const form = new FormData();
      form.append("file", new Blob([wavBuf], { type: "audio/wav" }), "audio.wav");
      form.append("model", spec.id);
      if (language !== "auto") form.append("language", language);
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      form.append("timestamp_granularities[]", "segment");

      const endpoint = externalUrl.endsWith("/audio/transcriptions")
        ? externalUrl
        : `${externalUrl.replace(/\/+$/, "")}/v1/audio/transcriptions`;
      const resp = await fetch(endpoint, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(300_000),
      });
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => "");
        throw new Error(`Whisper HTTP (${resp.status}): ${errTxt.slice(0, 240)}`);
      }
      const data: any = await resp.json();
      const segments: TranscriptSegment[] = Array.isArray(data.segments)
        ? data.segments
            .map((s: any) => ({
              text: cleanSegmentText(s.text),
              startSec: Number(Number(s.start || 0).toFixed(3)),
              endSec: Number(Number(s.end || 0).toFixed(3)),
            }))
            .filter((s: TranscriptSegment) => Boolean(s.text))
        : [];
      const words: TranscriptWord[] =
        Array.isArray(data.words) && data.words.length > 0
          ? data.words
              .map((w: any) => ({
                word: String(w.word || "").trim(),
                startSec: Number(Number(w.start || 0).toFixed(3)),
                endSec: Number(Number(w.end || 0).toFixed(3)),
              }))
              .filter((w: TranscriptWord) => Boolean(w.word))
          : buildWordsFromSegments(segments);

      const finalResult: TranscriptionResult = {
        ok: true,
        fileName: params.fileName,
        model: spec.id,
        language,
        engine: "external-whisper-http",
        cached: false,
        durationMs: Date.now() - startedAt,
        text: cleanSegmentText(data.text || segments.map((s) => s.text).join(" ")),
        segments,
        words,
        captions: buildKaraokeCaptions(words, wordsPerCaption),
        silences: detectSilences(segments),
      };
      fs.writeFileSync(cachePath, JSON.stringify(finalResult, null, 2), "utf-8");
      return finalResult;
    }

    // Native local whisper.cpp via @kutalia/whisper-node-addon (isolated worker)
    // Run fast 20ms PCM speech-island analysis directly on the extracted 16kHz WAV (<15ms!)
    const waveform = analyzeWav16kFile(tmpWavPath);
    const chunkTempDir = path.join(
      os.tmpdir(),
      `remotion_vad_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    );
    const vadChunks = sliceWav16kIntoVadChunks(
      tmpWavPath,
      waveform.speechIslands,
      waveform.durationSec,
      chunkTempDir,
    );

    const { modelPath } = await ensureWhisperModelDownloaded(spec.id);
    const workerPayload = JSON.stringify({
      wavPath: tmpWavPath,
      modelPath,
      language,
      maxLen: 0,
      ...(vadChunks.length >= 2 ? { chunks: vadChunks } : {}),
      ...(prompt ? { prompt } : {}),
    });

    const projectRoot = path.resolve(path.dirname(params.workerScriptPath), "..");
    const nativeAddonDir = path.join(
      projectRoot,
      "node_modules",
      "@kutalia",
      "whisper-node-addon",
      "dist",
      `${process.platform}-${process.arch}`,
    );
    const workerEnv: NodeJS.ProcessEnv = { ...process.env };
    if (fs.existsSync(nativeAddonDir)) {
      if (process.platform === "linux") {
        workerEnv.LD_LIBRARY_PATH = workerEnv.LD_LIBRARY_PATH
          ? `${nativeAddonDir}:${workerEnv.LD_LIBRARY_PATH}`
          : nativeAddonDir;
      } else if (process.platform === "darwin") {
        workerEnv.DYLD_LIBRARY_PATH = workerEnv.DYLD_LIBRARY_PATH
          ? `${nativeAddonDir}:${workerEnv.DYLD_LIBRARY_PATH}`
          : nativeAddonDir;
      } else if (process.platform === "win32") {
        workerEnv.PATH = workerEnv.PATH
          ? `${nativeAddonDir};${workerEnv.PATH}`
          : nativeAddonDir;
      }
    }

    let stdout = "";
    try {
      const workerTimeoutMs = Math.max(10 * 60_000, Math.round((waveform.durationSec || 60) * 2500));
      const execRes = await execFileAsync(
        process.execPath,
        [params.workerScriptPath, workerPayload],
        {
          env: workerEnv,
          timeout: workerTimeoutMs,
          maxBuffer: 20 * 1024 * 1024,
        },
      );
      stdout = execRes.stdout;
    } finally {
      try {
        if (fs.existsSync(chunkTempDir)) {
          fs.rmSync(chunkTempDir, { recursive: true, force: true });
        }
      } catch {}
    }

    const marker = "__REMOTION_WHISPER_JSON__:";
    const markerIdx = stdout.lastIndexOf(marker);
    if (markerIdx < 0) {
      throw new Error(`Whisper worker no devolvió JSON válido. Salida: ${stdout.slice(-300)}`);
    }
    const parsed = JSON.parse(stdout.slice(markerIdx + marker.length).trim());
    if (!parsed?.ok) {
      throw new Error(parsed?.error || "Error ejecutando Whisper local.");
    }

    let rawSegments: TranscriptSegment[] = [];
    if (Array.isArray(parsed.chunkResults) && parsed.chunkResults.length > 0) {
      for (const cr of parsed.chunkResults) {
        const localSegs = normalizeSegmentsFromWhisperAddon(cr.rawResult);
        const offset = Number(cr.wavStartSec || 0);
        const maxEnd = Number(cr.wavEndSec || offset + 30);
        for (const ls of localSegs) {
          // Drop classic Whisper silence hallucinations on short isolated chunks
          const normCheck = ls.text.toLowerCase().trim();
          if (
            !normCheck ||
            /^(\[.*\]|\(.*\)|gracias\.?|subt[ií]tulos.*|amara\.org.*)$/i.test(normCheck)
          ) {
            continue;
          }
          const absStart = Number(Math.max(offset, Math.min(maxEnd - 0.05, offset + ls.startSec)).toFixed(3));
          const absEnd = Number(Math.max(absStart + 0.05, Math.min(maxEnd, offset + ls.endSec)).toFixed(3));
          rawSegments.push({
            text: ls.text,
            startSec: absStart,
            endSec: absEnd,
          });
        }
      }
      rawSegments.sort((a, b) => a.startSec - b.startSec);
    } else {
      rawSegments = normalizeSegmentsFromWhisperAddon(parsed.rawResult);
    }

    const segments = alignSegmentsToWaveform(rawSegments, waveform.speechIslands);
    const words = buildWordsFromSegments(segments, waveform.speechIslands);
    const fullText = segments.map((s) => s.text).join(" ").trim();
    const realSilences =
      waveform.silences.length > 0 ? waveform.silences : detectSilences(segments);

    const finalResult: TranscriptionResult = {
      ok: true,
      algoVersion: TRANSCRIPT_ALGO_VERSION,
      fileName: params.fileName,
      model: spec.id,
      language,
      engine: "local-whisper-cpp",
      usedGpu: Boolean(parsed.usedGpu),
      cached: false,
      durationMs: Date.now() - startedAt,
      text: fullText,
      segments,
      words,
      captions: buildKaraokeCaptions(words, wordsPerCaption),
      silences: realSilences,
    };

    fs.writeFileSync(cachePath, JSON.stringify(finalResult, null, 2), "utf-8");
    return finalResult;
  } finally {
    try {
      if (fs.existsSync(tmpWavPath)) fs.unlinkSync(tmpWavPath);
    } catch {}
  }
}
