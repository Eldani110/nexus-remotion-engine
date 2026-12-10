import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import {
  analyzePcm16kMonoBuffer,
  auditAudioSplices,
  smartSnapCutRangeToWaveform,
  smartSnapCutRangeWithProfile,
  type AudioSpliceAudit,
  type WaveformProfile,
} from "./waveformAnalyzer";

const execFileAsync = promisify(execFile);

export interface SpeechSegment {
  startSec: number;
  endSec: number;
}

export interface LoudnessStats {
  integratedLufs: number | null;
  loudnessRangeLu: number | null;
}

export type AudioMasteringProfile = "voice" | "voice_ai" | "music";

export interface NormalizeAudioResult {
  normalized: boolean;
  targetLufs: number;
  beforeLufs: number | null;
  afterLufs: number | null;
  profile: AudioMasteringProfile;
  mode?: "2pass-linear" | "1pass-fallback" | "skipped-already-optimal" | "failed";
}

export const VOICE_TARGET_LUFS = -14;
export const MUSIC_TARGET_LUFS = -20;

const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac", ".opus"]);

export function isAudioFileName(fileName: string): boolean {
  return AUDIO_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

/**
 * Measures integrated EBU R128 loudness (LUFS) of an audio or video file using ffmpeg.
 */
export async function measureLoudnessLufs(filePath: string): Promise<LoudnessStats> {
  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      ["-hide_banner", "-nostats", "-i", filePath, "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"],
      { timeout: 120_000, maxBuffer: 12 * 1024 * 1024 },
    );
    const text = String(stderr || "");
    const summaryIdx = text.lastIndexOf("Summary:");
    const slice = summaryIdx >= 0 ? text.slice(summaryIdx) : text;
    const iMatch = slice.match(/\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
    const lraMatch = slice.match(/\bLRA:\s*(-?\d+(?:\.\d+)?)\s*LU/i);
    return {
      integratedLufs: iMatch ? Number(iMatch[1]) : null,
      loudnessRangeLu: lraMatch ? Number(lraMatch[1]) : null,
    };
  } catch {
    return { integratedLufs: null, loudnessRangeLu: null };
  }
}

/**
 * Detects speech/active-audio intervals (the inverse of silences) using ffmpeg silencedetect.
 * Useful for automatic background music ducking even before/without Whisper transcription.
 */
export async function detectSpeechSegments(
  filePath: string,
  options?: { noiseDb?: number; minSilenceSec?: number; padSec?: number; totalDurationSec?: number },
): Promise<SpeechSegment[]> {
  const noiseDb = options?.noiseDb ?? -32;
  const minSilenceSec = options?.minSilenceSec ?? 0.35;
  const padSec = options?.padSec ?? 0.12;

  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      [
        "-hide_banner",
        "-i",
        filePath,
        "-vn",
        "-af",
        `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
        "-f",
        "null",
        "-",
      ],
      { timeout: 120_000, maxBuffer: 12 * 1024 * 1024 },
    );

    const log = String(stderr || "");
    let durationSec = options?.totalDurationSec ?? 0;
    if (!durationSec) {
      const durMatch = log.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (durMatch) {
        durationSec = Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
      }
    }

    const silences: Array<{ start: number; end: number }> = [];
    let currentStart: number | null = null;
    for (const line of log.split(/\r?\n/)) {
      const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (startMatch) {
        currentStart = Number(startMatch[1]);
        continue;
      }
      const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (endMatch) {
        const end = Number(endMatch[1]);
        silences.push({ start: currentStart ?? 0, end });
        currentStart = null;
      }
    }
    if (currentStart !== null && durationSec > currentStart) {
      silences.push({ start: currentStart, end: durationSec });
    }

    if (!durationSec || durationSec <= 0) {
      return [];
    }

    // Invert silences into speech segments
    const rawSpeech: SpeechSegment[] = [];
    let cursor = 0;
    for (const s of silences) {
      if (s.start > cursor + 0.08) {
        rawSpeech.push({
          startSec: Number(Math.max(0, cursor - padSec).toFixed(2)),
          endSec: Number(Math.min(durationSec, s.start + padSec).toFixed(2)),
        });
      }
      cursor = Math.max(cursor, s.end);
    }
    if (durationSec > cursor + 0.08) {
      rawSpeech.push({
        startSec: Number(Math.max(0, cursor - padSec).toFixed(2)),
        endSec: Number(durationSec.toFixed(2)),
      });
    }

    // Merge adjacent/overlapping segments separated by < 0.25s so ducking never pumps rapidly
    const merged: SpeechSegment[] = [];
    for (const seg of rawSpeech) {
      const prev = merged[merged.length - 1];
      if (prev && seg.startSec <= prev.endSec + 0.25) {
        prev.endSec = Math.max(prev.endSec, seg.endSec);
      } else {
        merged.push({ ...seg });
      }
    }
    return merged;
  } catch {
    return [];
  }
}

function getCodecArgsForExt(ext: string): string[] {
  const lower = ext.toLowerCase();
  if (lower === ".wav") return ["-c:a", "pcm_s16le", "-ar", "48000"];
  if (lower === ".flac") return ["-c:a", "flac", "-ar", "48000"];
  if (lower === ".ogg" || lower === ".opus") return ["-c:a", "libopus", "-b:a", "192k", "-ar", "48000"];
  if (lower === ".m4a" || lower === ".aac") return ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"];
  return ["-c:a", "libmp3lame", "-b:a", "192k", "-ar", "48000"];
}

interface LoudnormMeasurement {
  input_i: number;
  input_tp: number;
  input_lra: number;
  input_thresh: number;
  target_offset: number;
}

async function measureLoudnormPass1(
  filePath: string,
  preFilters: string[],
  targetI: number,
  targetTp: number,
  targetLra: number,
): Promise<LoudnormMeasurement | null> {
  try {
    const chain = [...preFilters, `loudnorm=I=${targetI}:TP=${targetTp}:LRA=${targetLra}:print_format=json`].join(",");
    const { stderr } = await execFileAsync(
      "ffmpeg",
      ["-hide_banner", "-nostats", "-i", filePath, "-vn", "-af", chain, "-f", "null", "-"],
      { timeout: 120_000, maxBuffer: 12 * 1024 * 1024 },
    );
    const text = String(stderr || "");
    const jsonStart = text.lastIndexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    if (jsonStart < 0 || jsonEnd <= jsonStart) return null;
    const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
    const input_i = Number(parsed.input_i);
    const input_tp = Number(parsed.input_tp);
    const input_lra = Number(parsed.input_lra);
    const input_thresh = Number(parsed.input_thresh);
    const target_offset = Number(parsed.target_offset);
    if (
      !Number.isFinite(input_i) ||
      !Number.isFinite(input_tp) ||
      !Number.isFinite(input_lra) ||
      !Number.isFinite(input_thresh) ||
      !Number.isFinite(target_offset)
    ) {
      return null;
    }
    return { input_i, input_tp, input_lra, input_thresh, target_offset };
  } catch {
    return null;
  }
}

/**
 * Normalizes an audio file in-place (atomic temp file swap) using studio 2-pass linear EBU R128 loudnorm:
 * - profile "voice_ai": transparent -14 LUFS 2-pass linear gain with ZERO EQ coloration (preserves Fish Audio /
 *   ElevenLabs studio timbre without harsh 3kHz boost or 1-pass dynamic pumping; skips re-encoding if already optimal).
 * - profile "voice": -14 LUFS 2-pass linear + gentle 75Hz rumble highpass for raw microphone recordings.
 * - profile "music": -20 LUFS 2-pass linear + gentle -3.5dB vocal-pocket dip at 1.8kHz so speech cuts through cleanly.
 */
export async function normalizeAudioFileInPlace(
  filePath: string,
  profile: AudioMasteringProfile,
): Promise<NormalizeAudioResult> {
  const targetLufs = profile === "music" ? MUSIC_TARGET_LUFS : VOICE_TARGET_LUFS;
  const targetTp = profile === "music" ? -2.0 : -1.5;
  const targetLra = profile === "voice_ai" ? 11 : 9;

  const preFilters =
    profile === "voice_ai"
      ? []
      : profile === "voice"
        ? ["highpass=f=75"]
        : ["equalizer=f=1800:width_type=o:width=1.8:g=-3.5"];

  const ext = path.extname(filePath).toLowerCase() || ".wav";
  const dir = path.dirname(filePath);
  const base = path.basename(filePath, ext);
  const tempPath = path.join(dir, `.${base}_norm_${Date.now()}${ext}`);

  const pass1 = await measureLoudnormPass1(filePath, preFilters, targetLufs, targetTp, targetLra);
  const beforeLufs = pass1 ? Number(pass1.input_i.toFixed(2)) : (await measureLoudnessLufs(filePath)).integratedLufs;

  // For already-mastered AI voices, avoid unnecessary re-encoding if loudness & true peak are already right on target
  if (
    profile === "voice_ai" &&
    pass1 &&
    Math.abs(pass1.input_i - targetLufs) <= 1.0 &&
    pass1.input_tp <= -1.0
  ) {
    return {
      normalized: true,
      targetLufs,
      beforeLufs,
      afterLufs: beforeLufs,
      profile,
      mode: "skipped-already-optimal",
    };
  }

  const loudnormFilter = pass1
    ? `loudnorm=I=${targetLufs}:TP=${targetTp}:LRA=${targetLra}:measured_I=${pass1.input_i}:measured_TP=${pass1.input_tp}:measured_LRA=${pass1.input_lra}:measured_thresh=${pass1.input_thresh}:offset=${pass1.target_offset}:linear=true`
    : `loudnorm=I=${targetLufs}:TP=${targetTp}:LRA=${targetLra}`;
  const filterChain = [...preFilters, loudnormFilter].join(",");

  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        filePath,
        "-vn",
        "-af",
        filterChain,
        ...getCodecArgsForExt(ext),
        tempPath,
      ],
      { timeout: 300_000, maxBuffer: 12 * 1024 * 1024 },
    );

    if (!fs.existsSync(tempPath) || fs.statSync(tempPath).size < 512) {
      throw new Error("Normalized audio output was empty");
    }

    fs.renameSync(tempPath, filePath);
    const afterStats = await measureLoudnessLufs(filePath);

    return {
      normalized: true,
      targetLufs,
      beforeLufs,
      afterLufs: afterStats.integratedLufs,
      profile,
      mode: pass1 ? "2pass-linear" : "1pass-fallback",
    };
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup error
    }
    console.warn(`[audioMastering] Failed to normalize ${path.basename(filePath)} (${profile}):`, err instanceof Error ? err.message : err);
    return {
      normalized: false,
      targetLufs,
      beforeLufs,
      afterLufs: beforeLufs,
      profile,
      mode: "failed",
    };
  }
}

/**
 * Creates a studio-mastered mixed audio track combining voice (-14 LUFS) + background music
 * with real FFmpeg sidechain compression (auto-ducking whenever the narrator speaks) + fade-in/out.
 */
export async function renderStudioAudioMix(params: {
  voicePath: string;
  musicPath: string;
  outputPath: string;
  musicBaseVolume?: number;
  duckRatio?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  totalDurationSec?: number;
}): Promise<{
  outputPath: string;
  durationSec: number;
  finalLufs: number | null;
}> {
  const musicBaseVolume = Math.max(0.03, Math.min(0.8, params.musicBaseVolume ?? 0.34));
  const duckRatio = Math.max(2, Math.min(20, params.duckRatio ?? 9));
  const fadeInSec = Math.max(0, Math.min(5, params.fadeInSec ?? 0.7));
  const fadeOutSec = Math.max(0, Math.min(8, params.fadeOutSec ?? 1.4));

  // Probe voice duration if totalDurationSec wasn't provided
  let targetDuration = params.totalDurationSec ?? 0;
  if (!targetDuration) {
    try {
      const { stdout } = await execFileAsync(
        "ffprobe",
        ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", params.voicePath],
        { timeout: 6000 },
      );
      const parsed = Number(String(stdout || "").trim());
      if (Number.isFinite(parsed) && parsed > 0) targetDuration = parsed;
    } catch {
      targetDuration = 30;
    }
  }
  const fadeOutStart = Math.max(0, targetDuration - fadeOutSec);

  // Filter graph:
  // [0:a] Voice: clean highpass + clarity + normalize to -14 LUFS, split into [v_mix] and [v_sc] (sidechain trigger)
  // [1:a] Music: loop infinitely, trim to targetDuration, carve vocal pocket at 1.8kHz, normalize to -20 LUFS,
  //       apply musicBaseVolume, apply smooth fade-in & fade-out, then sidechaincompress triggered by [v_sc]!
  // Finally amix [v_mix] + [m_ducked] with normalize=0 (preserves exact -14 LUFS voice without halving volume!) + limiter.
  const filterComplex = [
    `[0:a]aresample=48000,highpass=f=80,equalizer=f=3000:width_type=o:width=1.5:g=1.8,loudnorm=I=-14:TP=-1.5:LRA=7,asplit=2[v_mix][v_sc]`,
    `[1:a]aresample=48000,aloop=loop=-1:size=2e+09,atrim=0:${targetDuration.toFixed(3)},equalizer=f=1800:width_type=o:width=1.8:g=-3.5,loudnorm=I=-20:TP=-2.0:LRA=9,volume=${musicBaseVolume.toFixed(3)},afade=t=in:st=0:d=${fadeInSec.toFixed(2)},afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutSec.toFixed(2)}[m_bed]`,
    `[m_bed][v_sc]sidechaincompress=threshold=0.015:ratio=${duckRatio}:attack=25:release=380:makeup=1[m_ducked]`,
    `[v_mix][m_ducked]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95[outa]`,
  ].join(";");

  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      params.voicePath,
      "-i",
      params.musicPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[outa]",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      params.outputPath,
    ],
    { timeout: 300_000, maxBuffer: 12 * 1024 * 1024 },
  );

  const stats = await measureLoudnessLufs(params.outputPath);
  return {
    outputPath: params.outputPath,
    durationSec: Number(targetDuration.toFixed(2)),
    finalLufs: stats.integratedLufs,
  };
}

export interface AudioEditSegmentInput {
  filePath: string;
  fileName: string;
  startSec: number;
  endSec: number;
  label?: string;
}

export interface AudioEditSegmentMapping {
  index: number;
  sourceFile: string;
  sourceStartSec: number;
  sourceEndSec: number;
  outputStartSec: number;
  outputEndSec: number;
  durationSec: number;
  gapAfterSec: number;
  label?: string;
  snapReasons?: string;
}

/**
 * Studio-grade FFmpeg audio-only editor (for voiceovers, YouTube narrations, podcasts):
 * - Supports explicit `segments` OR automatic cleaning of a single source track using
 *   `removeLongSilences: true` (compresses every real 20ms PCM silence >= maxSilenceSec down to keepSilenceSec)
 *   + optional `removeRanges: [{ startSec, endSec }]` (cuts out duplicate takes/bloopers).
 * - Applies 20ms PCM Waveform Smart-Snap to every cut so phrases ALWAYS finish cleanly with natural breath!
 * - Outputs a single CBR 192k 48kHz stereo MP3 mastered to -14 LUFS (ZERO VBR seek drift in Remotion!).
 */
export async function executeAudioEdit(params: {
  sourcePath?: string;
  sourceFileName?: string;
  segments?: AudioEditSegmentInput[];
  removeRanges?: Array<{ startSec: number; endSec: number; reason?: string }>;
  removeLongSilences?: boolean;
  maxSilenceSec?: number;
  keepSilenceSec?: number;
  trimEdges?: boolean;
  gapBetweenCutsSec?: number;
  normalizeAudio?: boolean;
  smartSnap?: boolean;
  outputPath: string;
}): Promise<{
  outputPath: string;
  durationSec: number;
  sourceDurationSec: number;
  removedSec: number;
  segmentMap: AudioEditSegmentMapping[];
  speechSegments: SpeechSegment[];
  finalLufs: number | null;
  spliceAudit: AudioSpliceAudit;
}> {
  const normalizeAudio = params.normalizeAudio !== false;
  const enableSmartSnap = params.smartSnap !== false;
  const maxSilenceSec = Math.max(0.8, Math.min(15, params.maxSilenceSec ?? 1.8));
  const keepSilenceSec = Math.max(0.15, Math.min(2.5, params.keepSilenceSec ?? 0.65));
  const trimEdges = params.trimEdges !== false;

  const decodePcm16k = (fp: string): Promise<Buffer> =>
    new Promise<Buffer>((resolve, reject) => {
      execFile(
        "ffmpeg",
        ["-hide_banner", "-loglevel", "error", "-i", fp, "-vn", "-ar", "16000", "-ac", "1", "-f", "s16le", "pipe:1"],
        { encoding: "buffer", timeout: 120_000, maxBuffer: 128 * 1024 * 1024 },
        (err, stdout) => {
          if (err) reject(err);
          else resolve(stdout as unknown as Buffer);
        },
      );
    });

  const probeDuration = async (fp: string): Promise<number> => {
    try {
      const { stdout } = await execFileAsync(
        "ffprobe",
        ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", fp],
        { timeout: 10_000 },
      );
      const n = Number(String(stdout || "").trim());
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch {
      return 0;
    }
  };

  let rawSegments: Array<{
    filePath: string;
    fileName: string;
    startSec: number;
    endSec: number;
    gapAfterSec: number;
    label?: string;
    forbiddenBeforeSec?: number;
    forbiddenAfterSec?: number;
  }> = [];

  let sourceDurationSec = 0;
  const profileCache = new Map<string, WaveformProfile>();

  if (Array.isArray(params.segments) && params.segments.length > 0) {
    const gap = Math.max(0, Math.min(2.0, params.gapBetweenCutsSec ?? 0.35));
    rawSegments = params.segments.map((s, idx) => ({
      filePath: s.filePath,
      fileName: s.fileName,
      startSec: Math.max(0, s.startSec),
      endSec: Math.max(0, s.endSec),
      gapAfterSec: idx < params.segments!.length - 1 ? gap : 0,
      label: s.label,
    }));
    sourceDurationSec = await probeDuration(params.segments[0].filePath);
  } else if (params.sourcePath) {
    // Decode full audio once to 16kHz PCM (< 1s even for a 20-min MP3) for exact 20ms silence curves
    const pcm = await decodePcm16k(params.sourcePath);
    const profile = analyzePcm16kMonoBuffer(pcm, { minSilenceMs: 140, minSpeechMs: 60 });
    profileCache.set(params.sourcePath, profile);
    sourceDurationSec = profile.durationSec || (await probeDuration(params.sourcePath));

    // Build list of cut-out ranges: explicit removeRanges + long silences (>= maxSilenceSec) + leading/trailing dead air
    const cutOuts: Array<{ start: number; end: number; replaceGap: number; isExplicitRemoval: boolean }> = [];

    if (Array.isArray(params.removeRanges)) {
      for (const r of params.removeRanges) {
        let s = Math.max(0, Number(r.startSec));
        let e = Math.min(sourceDurationSec, Number(r.endSec));
        if (Number.isFinite(s) && Number.isFinite(e) && e > s + 0.1) {
          // If a Whisper removeRange edge is within 0.45s of a REAL waveform silence (>= 0.25s),
          // snap that cut edge cleanly INSIDE the silence so Whisper timestamp drift NEVER bites an adjacent clean word!
          const nearStartSil = profile.silences.find(
            (sil) => sil.durationSec >= 0.25 && Math.abs(s - sil.endSec) <= 0.45 && sil.endSec <= e - 0.15,
          );
          if (nearStartSil) {
            s = Math.min(nearStartSil.endSec - 0.06, nearStartSil.startSec + Math.min(0.32, nearStartSil.durationSec * 0.55));
          }
          const nearEndSil = profile.silences.find(
            (sil) => sil.durationSec >= 0.25 && Math.abs(e - sil.startSec) <= 0.45 && sil.startSec >= s + 0.15,
          ) || profile.silences.find(
            (sil) => sil.durationSec >= 0.25 && Math.abs(e - sil.endSec) <= 0.45 && sil.endSec >= s + 0.15,
          );
          if (nearEndSil) {
            // Stop removing inside the silence, leaving 140ms natural breath lead-in before the next spoken word!
            e = Math.max(nearEndSil.startSec + 0.06, nearEndSil.endSec - Math.min(0.14, nearEndSil.durationSec * 0.45));
          }
          if (e > s + 0.1) {
            cutOuts.push({
              start: s,
              end: e,
              replaceGap: params.gapBetweenCutsSec ?? 0.38,
              isExplicitRemoval: true,
            });
          }
        }
      }
    }

    if (params.removeLongSilences !== false) {
      for (const sil of profile.silences) {
        const isLeading = sil.startSec <= 0.05;
        const isTrailing = sil.endSec >= sourceDurationSec - 0.1;
        if (isLeading && trimEdges && sil.durationSec > 0.35) {
          cutOuts.push({ start: 0, end: Math.max(0, sil.endSec - 0.14), replaceGap: 0, isExplicitRemoval: false });
        } else if (isTrailing && trimEdges && sil.durationSec > 0.65) {
          cutOuts.push({
            start: Math.min(sourceDurationSec, sil.startSec + 0.45),
            end: sourceDurationSec,
            replaceGap: 0,
            isExplicitRemoval: false,
          });
        } else if (!isLeading && !isTrailing && sil.durationSec >= maxSilenceSec) {
          // Leave clean speech tail (+0.28s) and breath lead-in (-0.14s); bridge with smooth keepSilenceSec!
          const cutStart = sil.startSec + 0.28;
          const cutEnd = sil.endSec - 0.14;
          if (cutEnd > cutStart + 0.2) {
            cutOuts.push({
              start: cutStart,
              end: cutEnd,
              replaceGap: Math.max(0.15, keepSilenceSec - 0.42),
              isExplicitRemoval: false,
            });
          }
        }
      }
    }

    // Merge overlapping cutOuts (preserving explicit-removal flags on edges so Smart-Snap NEVER pulls a deleted blooper back!)
    cutOuts.sort((a, b) => a.start - b.start);
    const mergedCuts: Array<{
      start: number;
      end: number;
      replaceGap: number;
      explicitStart: boolean;
      explicitEnd: boolean;
    }> = [];
    for (const c of cutOuts) {
      const prev = mergedCuts[mergedCuts.length - 1];
      if (prev && c.start <= prev.end + 0.15) {
        if (c.end >= prev.end) {
          prev.end = c.end;
          prev.explicitEnd = c.isExplicitRemoval;
        }
        prev.replaceGap = Math.max(prev.replaceGap, c.replaceGap);
      } else {
        mergedCuts.push({
          start: c.start,
          end: c.end,
          replaceGap: c.replaceGap,
          explicitStart: c.isExplicitRemoval,
          explicitEnd: c.isExplicitRemoval,
        });
      }
    }

    // Invert mergedCuts into kept segments with hard forbidden bounds around explicit removeRanges
    // Skip pure-silence slivers (segments containing ZERO real speech islands in sourceProfile!)
    const hasSpeechInRange = (a: number, b: number) =>
      profile.speechIslands.some((isl) => isl.endSec > a + 0.06 && isl.startSec < b - 0.06);

    let cursor = 0;
    let prevCutWasExplicitEnd = false;
    const srcName = params.sourceFileName || path.basename(params.sourcePath);
    for (let i = 0; i < mergedCuts.length; i++) {
      const c = mergedCuts[i];
      if (c.start > cursor + 0.25 && hasSpeechInRange(cursor, c.start)) {
        rawSegments.push({
          filePath: params.sourcePath,
          fileName: srcName,
          startSec: Number(cursor.toFixed(3)),
          endSec: Number(c.start.toFixed(3)),
          gapAfterSec: c.replaceGap,
          label: `Bloque ${rawSegments.length + 1}`,
          ...(prevCutWasExplicitEnd ? { forbiddenBeforeSec: cursor } : {}),
          ...(c.explicitStart ? { forbiddenAfterSec: c.start } : {}),
        });
      } else if (rawSegments.length > 0 && c.replaceGap > rawSegments[rawSegments.length - 1].gapAfterSec) {
        rawSegments[rawSegments.length - 1].gapAfterSec = c.replaceGap;
      }
      cursor = Math.max(cursor, c.end);
      prevCutWasExplicitEnd = c.explicitEnd;
    }
    if (sourceDurationSec > cursor + 0.25 && hasSpeechInRange(cursor, sourceDurationSec)) {
      rawSegments.push({
        filePath: params.sourcePath,
        fileName: srcName,
        startSec: Number(cursor.toFixed(3)),
        endSec: Number(sourceDurationSec.toFixed(3)),
        gapAfterSec: 0,
        label: `Bloque ${rawSegments.length + 1}`,
        ...(prevCutWasExplicitEnd ? { forbiddenBeforeSec: cursor } : {}),
      });
    }
    if (rawSegments.length > 0) {
      rawSegments[rawSegments.length - 1].gapAfterSec = 0;
    }
  } else {
    throw new Error("Debes enviar 'fileName'/'url' (para limpieza automática) o 'segments' en POST /audio/edit.");
  }

  if (rawSegments.length === 0) {
    throw new Error("No quedaron segmentos de audio válidos tras aplicar los cortes.");
  }

  // Apply 20ms PCM Smart-Snap using the consistent full-track profile (zero drift, respects forbidden removeRange bounds!)
  const snappedSegments: Array<{
    filePath: string;
    fileName: string;
    startSec: number;
    endSec: number;
    gapAfterSec: number;
    label?: string;
    snapReasons?: string;
  }> = [];

  const durationCache = new Map<string, number>();
  for (const seg of rawSegments) {
    let dur = durationCache.get(seg.filePath);
    if (dur === undefined) {
      const cachedProf = profileCache.get(seg.filePath);
      dur = cachedProf?.durationSec || (await probeDuration(seg.filePath));
      durationCache.set(seg.filePath, dur);
    }
    let s = Math.max(0, seg.startSec);
    let e = dur > 0 ? Math.min(dur, seg.endSec) : seg.endSec;
    let snapReasons: string | undefined;

    if (enableSmartSnap && e - s > 0.25) {
      const cachedProf = profileCache.get(seg.filePath);
      const snapped = cachedProf
        ? smartSnapCutRangeWithProfile(cachedProf, {
            startSec: s,
            endSec: e,
            clipDurationSec: dur,
            forbiddenBeforeSec: seg.forbiddenBeforeSec,
            forbiddenAfterSec: seg.forbiddenAfterSec,
          })
        : await smartSnapCutRangeToWaveform({
            filePath: seg.filePath,
            startSec: s,
            endSec: e,
            clipDurationSec: dur,
            forbiddenBeforeSec: seg.forbiddenBeforeSec,
            forbiddenAfterSec: seg.forbiddenAfterSec,
          });
      s = snapped.snappedStartSec;
      e = snapped.snappedEndSec;
      snapReasons = `${snapped.startReason} -> ${snapped.endReason}`;
    }

    if (e - s >= 0.18) {
      snappedSegments.push({
        ...seg,
        startSec: Number(s.toFixed(3)),
        endSec: Number(e.toFixed(3)),
        snapReasons,
      });
    }
  }

  // Build single-pass FFmpeg filter_complex with unique input files, smooth 25ms edge fades, and clean breathing gaps
  const uniqueFiles: string[] = [];
  const fileIndexMap = new Map<string, number>();
  for (const seg of snappedSegments) {
    if (!fileIndexMap.has(seg.filePath)) {
      fileIndexMap.set(seg.filePath, uniqueFiles.length);
      uniqueFiles.push(seg.filePath);
    }
  }

  const ffArgs: string[] = ["-y", "-hide_banner", "-loglevel", "error"];
  for (const fp of uniqueFiles) {
    ffArgs.push("-i", fp);
  }

  const filterParts: string[] = [];
  const concatInputs: string[] = [];
  const segmentMap: AudioEditSegmentMapping[] = [];
  let cursorOut = 0;

  for (let i = 0; i < snappedSegments.length; i++) {
    const seg = snappedSegments[i];
    const inIdx = fileIndexMap.get(seg.filePath)!;
    const segDur = Number((seg.endSec - seg.startSec).toFixed(3));
    const fadeSec = Math.min(0.025, segDur / 6);
    const fadeOutStart = Math.max(0, segDur - fadeSec);
    const lbl = `[a_${i}]`;

    filterParts.push(
      `[${inIdx}:a]atrim=start=${seg.startSec.toFixed(3)}:end=${seg.endSec.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,afade=t=in:st=0:d=${fadeSec.toFixed(3)},afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeSec.toFixed(3)}${lbl}`,
    );
    concatInputs.push(lbl);

    const outStart = cursorOut;
    const outEnd = outStart + segDur;
    segmentMap.push({
      index: i,
      sourceFile: seg.fileName,
      sourceStartSec: Number(seg.startSec.toFixed(2)),
      sourceEndSec: Number(seg.endSec.toFixed(2)),
      outputStartSec: Number(outStart.toFixed(2)),
      outputEndSec: Number(outEnd.toFixed(2)),
      durationSec: Number(segDur.toFixed(2)),
      gapAfterSec: Number(seg.gapAfterSec.toFixed(2)),
      ...(seg.label ? { label: seg.label } : {}),
      ...(seg.snapReasons ? { snapReasons: seg.snapReasons } : {}),
    });
    cursorOut = outEnd;

    if (seg.gapAfterSec >= 0.05 && i < snappedSegments.length - 1) {
      const gapLbl = `[gap_${i}]`;
      filterParts.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${seg.gapAfterSec.toFixed(3)},asetpts=PTS-STARTPTS${gapLbl}`,
      );
      concatInputs.push(gapLbl);
      cursorOut += seg.gapAfterSec;
    }
  }

  const masterPost = normalizeAudio
    ? ",highpass=f=80,equalizer=f=3000:width_type=o:width=1.5:g=1.8,loudnorm=I=-14:TP=-1.5:LRA=7"
    : "";
  filterParts.push(
    `${concatInputs.join("")}concat=n=${concatInputs.length}:v=0:a=1${masterPost}[aout]`,
  );

  ffArgs.push(
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[aout]",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "192k",
    "-ar",
    "48000",
    "-ac",
    "2",
    params.outputPath,
  );

  await execFileAsync("ffmpeg", ffArgs, { timeout: 300_000, maxBuffer: 16 * 1024 * 1024 });

  const finalDurationSec = (await probeDuration(params.outputPath)) || Number(cursorOut.toFixed(2));
  const [speechSegments, stats, outPcm] = await Promise.all([
    detectSpeechSegments(params.outputPath, { totalDurationSec: finalDurationSec }),
    measureLoudnessLufs(params.outputPath),
    decodePcm16k(params.outputPath),
  ]);
  const outProfile = analyzePcm16kMonoBuffer(outPcm, { minSilenceMs: 140, minSpeechMs: 60 });
  const sourceProfile = params.sourcePath ? profileCache.get(params.sourcePath) : undefined;
  const spliceAudit = auditAudioSplices(outProfile, segmentMap, { maxSilenceSec, sourceProfile });

  return {
    outputPath: params.outputPath,
    durationSec: Number(finalDurationSec.toFixed(2)),
    sourceDurationSec: Number(sourceDurationSec.toFixed(2)),
    removedSec: Number(Math.max(0, sourceDurationSec - finalDurationSec).toFixed(2)),
    segmentMap,
    speechSegments,
    finalLufs: stats.integratedLufs,
    spliceAudit,
  };
}
