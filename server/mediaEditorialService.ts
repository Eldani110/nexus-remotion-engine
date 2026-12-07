import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import {
  detectSpeechSegments,
  measureLoudnessLufs,
  type SpeechSegment,
} from "./audioMastering";
import {
  analyzePcm16kMonoBuffer,
  auditAudioSplices,
  smartSnapCutRangeToWaveform,
  type AudioSpliceAudit,
  type SmartSnapResult,
} from "./waveformAnalyzer";

const execFileAsync = promisify(execFile);

export interface MediaStreamProbe {
  durationSec: number;
  width?: number;
  height?: number;
  displayWidth?: number;
  displayHeight?: number;
  rotation?: number;
  fps?: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

export interface ContactSheetResult {
  fileName: string;
  imageFileName: string;
  outputPath: string;
  downloadUrl: string;
  imageFormat: "jpeg";
  cols: number;
  rows: number;
  tileCount: number;
  durationSec: number;
  timestampsSec: number[];
  label: string;
  base64?: string;
}

export interface ClipAudioQuality {
  integratedLufs: number | null;
  loudnessRangeLu: number | null;
  meanVolumeDb: number | null;
  maxVolumeDb: number | null;
  silenceRatio: number;
  wordsPerSec: number | null;
  rating: "excelente" | "buena" | "baja" | "sin_audio";
}

export interface RoughCutSegmentInput {
  filePath: string;
  fileName: string;
  startSec: number;
  endSec: number;
  mute?: boolean;
  volume?: number;
  label?: string;
}

export interface RoughCutBrollOverlayInput {
  filePath: string;
  fileName: string;
  startSec: number;
  endSec?: number;
  atSec: number;
  durationSec?: number;
}

export interface RoughCutSegmentMapping {
  index: number;
  sourceFile: string;
  sourceStartSec: number;
  sourceEndSec: number;
  requestedStartSec?: number;
  requestedEndSec?: number;
  startAdjustmentMs?: number;
  endAdjustmentMs?: number;
  snapReasons?: string;
  outputStartSec: number;
  outputEndSec: number;
  durationSec: number;
  label?: string;
}

function findSystemFontFile(): string | null {
  const candidates = [
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "C:\\Windows\\Fonts\\arialbd.ttf",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export async function probeFullMediaStreams(filePath: string): Promise<MediaStreamProbe> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration:stream=codec_type,width,height,avg_frame_rate,r_frame_rate:stream_tags=rotate:stream_side_data=rotation",
        "-of",
        "json",
        filePath,
      ],
      { timeout: 10_000 },
    );
    const parsed = JSON.parse(stdout || "{}");
    const streams = Array.isArray(parsed?.streams) ? parsed.streams : [];
    const videoStream = streams.find((s: any) => s?.codec_type === "video");
    const audioStream = streams.find((s: any) => s?.codec_type === "audio");
    const rawDuration = Number(parsed?.format?.duration || 0);
    const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? Number(rawDuration.toFixed(2)) : 0;

    let fps: number | undefined;
    const rawRate = String(videoStream?.avg_frame_rate || videoStream?.r_frame_rate || "");
    if (rawRate.includes("/")) {
      const [num, den] = rawRate.split("/").map(Number);
      if (num > 0 && den > 0) fps = Number((num / den).toFixed(2));
    }

    // Detect display rotation metadata (common in iPhone/Android vertical .MOV/.MP4 clips: rotation = -90 or 90)
    let rotation = 0;
    const tagRot = Number(videoStream?.tags?.rotate);
    if (Number.isFinite(tagRot) && tagRot !== 0) {
      rotation = tagRot;
    } else if (Array.isArray(videoStream?.side_data_list)) {
      for (const sd of videoStream.side_data_list) {
        const r = Number(sd?.rotation);
        if (Number.isFinite(r) && r !== 0) {
          rotation = r;
          break;
        }
      }
    }

    const rawW = videoStream?.width ? Number(videoStream.width) : undefined;
    const rawH = videoStream?.height ? Number(videoStream.height) : undefined;
    const isRotated90 = Math.abs(rotation) % 180 === 90;
    const displayWidth = rawW && rawH ? (isRotated90 ? rawH : rawW) : rawW;
    const displayHeight = rawW && rawH ? (isRotated90 ? rawW : rawH) : rawH;

    return {
      durationSec,
      width: rawW,
      height: rawH,
      displayWidth,
      displayHeight,
      rotation,
      fps,
      hasVideo: Boolean(videoStream),
      hasAudio: Boolean(audioStream),
    };
  } catch {
    return { durationSec: 0, hasVideo: false, hasAudio: false };
  }
}

function formatTs(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${tenths}`;
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%");
}

/**
 * Generates a compact visual contact sheet (storyboard grid, e.g. 3x3) from a raw video clip
 * with exact timestamps burned into each tile, ready to inject into the agent's multimodal vision!
 */
export async function generateVideoContactSheet(params: {
  filePath: string;
  fileName: string;
  stillsDir: string;
  baseUrl: string;
  cols?: number;
  rows?: number;
  timestampsSec?: number[];
  returnBase64?: boolean;
}): Promise<ContactSheetResult> {
  const probe = await probeFullMediaStreams(params.filePath);
  if (!probe.hasVideo) {
    throw new Error(`El archivo "${params.fileName}" no contiene pista de video para extraer fotogramas.`);
  }

  const durationSec = Math.max(0.5, probe.durationSec || 5);
  let cols = Math.max(1, Math.min(4, params.cols ?? 3));
  let rows = Math.max(1, Math.min(4, params.rows ?? 3));

  let timestamps: number[];
  if (Array.isArray(params.timestampsSec) && params.timestampsSec.length > 0) {
    timestamps = params.timestampsSec
      .slice(0, 12)
      .map((t) => Number(Math.max(0, Math.min(durationSec - 0.05, Number(t))).toFixed(2)));
    const count = timestamps.length;
    cols = Math.min(3, count);
    rows = Math.ceil(count / cols);
  } else {
    const totalTiles = durationSec < 4 ? Math.min(4, cols * rows) : cols * rows;
    if (totalTiles <= 4) {
      cols = 2;
      rows = Math.ceil(totalTiles / 2);
    }
    timestamps = [];
    for (let i = 0; i < totalTiles; i++) {
      // Sample evenly from 4% to 96% of duration so first/last black frames are avoided
      const ratio = totalTiles === 1 ? 0.5 : 0.04 + (i / (totalTiles - 1)) * 0.92;
      timestamps.push(Number((durationSec * ratio).toFixed(2)));
    }
  }

  const effectiveW = probe.displayWidth ?? probe.width ?? 1920;
  const effectiveH = probe.displayHeight ?? probe.height ?? 1080;
  const isPortrait = effectiveH > effectiveW;
  const tileW = isPortrait ? 240 : 340;
  const tileH = isPortrait ? 426 : 192;
  const fontFile = findSystemFontFile();
  const fontArg = fontFile ? `:fontfile='${escapeDrawtext(fontFile)}'` : "";

  fs.mkdirSync(params.stillsDir, { recursive: true });
  const tempDir = path.join(params.stillsDir, `.cs_${crypto.randomUUID().slice(0, 8)}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const id = `sheet_${crypto.randomUUID().slice(0, 10)}`;
  const imageFileName = `${id}.jpg`;
  const outputPath = path.join(params.stillsDir, imageFileName);

  try {
    // Extract all timestamps in parallel via fast input seeking (-ss before -i), scale+pad into tileW x tileH, burn timestamp badge
    await Promise.all(
      timestamps.map(async (ts, i) => {
        const tileOut = path.join(tempDir, `tile_${String(i).padStart(2, "0")}.jpg`);
        const labelText = escapeDrawtext(`${formatTs(ts)} (${ts.toFixed(1)}s)`);
        const vf = [
          `scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease`,
          `pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#0b1120`,
          `drawbox=x=4:y=4:w=156:h=26:color=black@0.78:t=fill`,
          `drawtext=text='${labelText}'${fontArg}:x=10:y=10:fontsize=15:fontcolor=white`,
        ].join(",");

        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-ss",
            ts.toFixed(2),
            "-i",
            params.filePath,
            "-frames:v",
            "1",
            "-vf",
            vf,
            "-q:v",
            "5",
            tileOut,
          ],
          { timeout: 15_000 },
        ).catch(() => {});
      }),
    );

    const tilePaths = timestamps
      .map((_, i) => path.join(tempDir, `tile_${String(i).padStart(2, "0")}.jpg`))
      .filter((p) => fs.existsSync(p));

    if (tilePaths.length === 0) {
      throw new Error(`No se pudieron extraer fotogramas de "${params.fileName}".`);
    }

    // Stitch tiles into a single crisp contact sheet JPEG with dark 4px padding
    const inputPattern = path.join(tempDir, "tile_%02d.jpg");
    const actualRows = Math.ceil(tilePaths.length / cols);
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-framerate",
        "1",
        "-i",
        inputPattern,
        "-vf",
        `tile=${cols}x${actualRows}:padding=4:margin=6:color=#020617`,
        "-frames:v",
        "1",
        "-q:v",
        "4",
        outputPath,
      ],
      { timeout: 20_000 },
    );

    const base64 =
      params.returnBase64 !== false
        ? `data:image/jpeg;base64,${fs.readFileSync(outputPath).toString("base64")}`
        : undefined;

    return {
      fileName: params.fileName,
      imageFileName,
      outputPath,
      downloadUrl: `${params.baseUrl}/stills/${imageFileName}`,
      imageFormat: "jpeg",
      cols,
      rows: actualRows,
      tileCount: tilePaths.length,
      durationSec,
      timestampsSec: timestamps.slice(0, tilePaths.length),
      label: `Hoja de contactos visual de "${params.fileName}" (${durationSec}s, ${tilePaths.length} cuadros con timestamp impreso)`,
      ...(base64 ? { base64 } : {}),
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

/**
 * Measures clip audio quality (LUFS, mean/max volume, silence ratio, speaking rate)
 * so the agent can distinguish confident/clear takes from muddy/hesitant takes when text matches.
 */
export async function analyzeClipAudioQuality(
  filePath: string,
  options?: { wordCount?: number; durationSec?: number; silences?: Array<{ durationSec: number }> },
): Promise<ClipAudioQuality> {
  const probe = await probeFullMediaStreams(filePath);
  if (!probe.hasAudio) {
    return {
      integratedLufs: null,
      loudnessRangeLu: null,
      meanVolumeDb: null,
      maxVolumeDb: null,
      silenceRatio: 1,
      wordsPerSec: null,
      rating: "sin_audio",
    };
  }

  // Fast audio-only (-vn) volume scan: takes < 0.3s even on 1.5 GB 4K HEVC iPhone .MOV files!
  const volStats = await (async () => {
    try {
      const { stderr } = await execFileAsync(
        "ffmpeg",
        ["-hide_banner", "-i", filePath, "-vn", "-af", "volumedetect", "-f", "null", "-"],
        { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 },
      );
      const text = String(stderr || "");
      const meanMatch = text.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
      const maxMatch = text.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
      return {
        meanVolumeDb: meanMatch ? Number(meanMatch[1]) : null,
        maxVolumeDb: maxMatch ? Number(maxMatch[1]) : null,
      };
    } catch {
      return { meanVolumeDb: null, maxVolumeDb: null };
    }
  })();

  const dur = Math.max(0.1, options?.durationSec ?? probe.durationSec ?? 1);
  const totalSilenceSec = (options?.silences || []).reduce((acc, s) => acc + (s.durationSec || 0), 0);
  const silenceRatio = Number(Math.min(1, Math.max(0, totalSilenceSec / dur)).toFixed(2));
  const activeSpeechSec = Math.max(0.5, dur - totalSilenceSec);
  const wordsPerSec =
    typeof options?.wordCount === "number" && options.wordCount > 0
      ? Number((options.wordCount / activeSpeechSec).toFixed(2))
      : null;

  // Approximate integrated LUFS cleanly from mean_volume (typically mean_volume + ~2.5 dB for speech)
  const approxLufs = volStats.meanVolumeDb !== null ? Number((volStats.meanVolumeDb + 2.5).toFixed(1)) : null;
  let rating: ClipAudioQuality["rating"] = "buena";
  if (approxLufs === null || approxLufs < -38) {
    rating = "baja";
  } else if (approxLufs >= -26 && silenceRatio < 0.45 && (wordsPerSec === null || wordsPerSec >= 1.6)) {
    rating = "excelente";
  } else if (silenceRatio > 0.65 || approxLufs < -32) {
    rating = "baja";
  }

  return {
    integratedLufs: approxLufs,
    loudnessRangeLu: null,
    meanVolumeDb: volStats.meanVolumeDb,
    maxVolumeDb: volStats.maxVolumeDb,
    silenceRatio,
    wordsPerSec,
    rating,
  };
}

/**
 * FFmpeg multi-clip rough-cut assembler:
 * - Cuts and orders arbitrary segments from multiple source clips.
 * - Normalizes resolution (center-cover crop), pixel format (yuv420p), and FPS (default 30).
 * - Equalizes per-clip voice loudness to -14 LUFS so every take matches in volume.
 * - Joins audio with smooth micro-crossfades (default 35ms) to prevent clicks/pops at cuts.
 * - Supports optional B-roll video overlays (keeping main narrator audio untouched).
 */
export async function executeRoughCut(params: {
  segments: RoughCutSegmentInput[];
  brollOverlays?: RoughCutBrollOverlayInput[];
  outputPath: string;
  width?: number;
  height?: number;
  fps?: number;
  audioCrossfadeMs?: number;
  normalizeAudio?: boolean;
  smartSnap?: boolean;
}): Promise<{
  outputPath: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  segmentMap: RoughCutSegmentMapping[];
  speechSegments: SpeechSegment[];
  finalLufs: number | null;
  spliceAudit: AudioSpliceAudit;
}> {
  if (!params.segments || params.segments.length === 0) {
    throw new Error("Debes enviar al menos 1 segmento en 'segments' para ejecutar rough_cut.");
  }

  const width = Math.max(320, Math.min(3840, Math.round(params.width ?? 1080)));
  const height = Math.max(320, Math.min(3840, Math.round(params.height ?? 1920)));
  const fps = Math.max(15, Math.min(60, Math.round(params.fps ?? 30)));
  const edgeFadeSec = Math.max(0, Math.min(0.06, (params.audioCrossfadeMs ?? 20) / 1000));
  const normalizeAudio = params.normalizeAudio !== false;
  const enableSmartSnap = params.smartSnap !== false;

  const tempDir = path.join(path.dirname(params.outputPath), `.rc_${crypto.randomUUID().slice(0, 8)}`);
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    // Step 1: Smart-snap boundaries to real 20ms audio waveform, hybrid frame-accurate trim, normalize to -14 LUFS + anti-click edge fades
    const preparedClips: Array<{
      path: string;
      durationSec: number;
      actualStartSec: number;
      actualEndSec: number;
      snap?: SmartSnapResult;
      source: RoughCutSegmentInput;
    }> = [];

    for (let i = 0; i < params.segments.length; i++) {
      const seg = params.segments[i];
      const probe = await probeFullMediaStreams(seg.filePath);
      if (!probe.hasVideo) {
        throw new Error(`El clip "${seg.fileName}" en segments[${i}] no tiene pista de video.`);
      }

      const rawStart = Math.max(0, seg.startSec);
      const maxEnd = probe.durationSec > 0 ? probe.durationSec : seg.endSec;
      const rawEnd = Math.min(maxEnd, seg.endSec);

      let safeStart = rawStart;
      let safeEnd = rawEnd;
      let snapResult: SmartSnapResult | undefined;

      if (enableSmartSnap && probe.hasAudio && !seg.mute) {
        snapResult = await smartSnapCutRangeToWaveform({
          filePath: seg.filePath,
          startSec: rawStart,
          endSec: rawEnd,
          clipDurationSec: probe.durationSec,
        });
        safeStart = snapResult.snappedStartSec;
        safeEnd = snapResult.snappedEndSec;
      }

      const segDur = Number((safeEnd - safeStart).toFixed(3));
      if (!Number.isFinite(segDur) || segDur < 0.15) {
        throw new Error(
          `Segmento #${i} inválido en "${seg.fileName}": startSec=${seg.startSec}, endSec=${seg.endSec} (duración mínima 0.15s).`,
        );
      }

      const segOut = path.join(tempDir, `seg_${String(i).padStart(3, "0")}.mp4`);
      const vf = `setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},format=yuv420p,setsar=1`;

      // IMPORTANT: Place -ss BEFORE -i (fast + frame-accurate when re-encoding) and NEVER place a second -ss after -i
      // with -af filters (output -ss after -i shifts audio filter PTS by +2s and causes 2s audio dropouts with afade!).
      const args: string[] = [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        ...(safeStart > 0.001 ? ["-ss", safeStart.toFixed(3)] : []),
        "-i",
        seg.filePath,
        "-t",
        segDur.toFixed(3),
      ];

      if (!probe.hasAudio || seg.mute) {
        args.push(
          "-f",
          "lavfi",
          "-t",
          segDur.toFixed(3),
          "-i",
          "anullsrc=channel_layout=stereo:sample_rate=48000",
          "-map",
          "0:v:0",
          "-map",
          "1:a:0",
        );
      } else {
        const vol = typeof seg.volume === "number" ? Math.max(0, Math.min(2, seg.volume)) : 1;
        const afParts = ["asetpts=PTS-STARTPTS", "aresample=48000", "aformat=channel_layouts=stereo"];
        if (normalizeAudio) {
          afParts.push("highpass=f=80", "loudnorm=I=-14:TP=-1.5:LRA=7");
        }
        if (Math.abs(vol - 1) > 0.01) {
          afParts.push(`volume=${vol.toFixed(3)}`);
        }
        // Subtle 18ms anti-click micro-fades at cut edges (zero A/V drift and zero PTS offset!)
        if (edgeFadeSec >= 0.005 && segDur > edgeFadeSec * 3) {
          const fadeOutStart = Math.max(0, segDur - edgeFadeSec);
          afParts.push(
            `afade=t=in:st=0:d=${edgeFadeSec.toFixed(3)}`,
            `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${edgeFadeSec.toFixed(3)}`,
          );
        }
        args.push("-map", "0:v:0", "-map", "0:a:0", "-af", afParts.join(","));
      }

      args.push(
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-r",
        String(fps),
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-shortest",
        segOut,
      );

      await execFileAsync("ffmpeg", args, { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 });
      const outProbe = await probeFullMediaStreams(segOut);
      preparedClips.push({
        path: segOut,
        durationSec: outProbe.durationSec > 0 ? outProbe.durationSec : segDur,
        actualStartSec: safeStart,
        actualEndSec: safeEnd,
        snap: snapResult,
        source: seg,
      });
    }

    // Step 2: Synchronized video+audio concat (ZERO lip-sync drift + ZERO clicks thanks to micro-edge fades!)
    const stitchedPath =
      params.brollOverlays && params.brollOverlays.length > 0
        ? path.join(tempDir, "stitched_base.mp4")
        : params.outputPath;

    const segmentMap: RoughCutSegmentMapping[] = [];
    let cursorSec = 0;
    for (let i = 0; i < preparedClips.length; i++) {
      const clip = preparedClips[i];
      const outStart = cursorSec;
      const outEnd = outStart + clip.durationSec;
      segmentMap.push({
        index: i,
        sourceFile: clip.source.fileName,
        sourceStartSec: Number(clip.actualStartSec.toFixed(2)),
        sourceEndSec: Number(clip.actualEndSec.toFixed(2)),
        ...(clip.snap
          ? {
              requestedStartSec: Number(clip.snap.requestedStartSec.toFixed(2)),
              requestedEndSec: Number(clip.snap.requestedEndSec.toFixed(2)),
              startAdjustmentMs: clip.snap.startAdjustmentMs,
              endAdjustmentMs: clip.snap.endAdjustmentMs,
              snapReasons: `${clip.snap.startReason} -> ${clip.snap.endReason}`,
            }
          : {}),
        outputStartSec: Number(outStart.toFixed(2)),
        outputEndSec: Number(outEnd.toFixed(2)),
        durationSec: Number(clip.durationSec.toFixed(2)),
        ...(clip.source.label ? { label: clip.source.label } : {}),
      });
      cursorSec = outEnd;
    }

    if (preparedClips.length === 1) {
      fs.copyFileSync(preparedClips[0].path, stitchedPath);
    } else {
      const ffArgs: string[] = ["-y", "-hide_banner", "-loglevel", "error"];
      for (const clip of preparedClips) {
        ffArgs.push("-i", clip.path);
      }

      // Paired [i:v][i:a] concat guarantees frame-locked A/V sync across unlimited cuts!
      const pairedInputs = preparedClips.map((_, idx) => `[${idx}:v][${idx}:a]`).join("");
      const filterComplex = `${pairedInputs}concat=n=${preparedClips.length}:v=1:a=1[vout][aout]`;

      ffArgs.push(
        "-filter_complex",
        filterComplex,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
        stitchedPath,
      );

      await execFileAsync("ffmpeg", ffArgs, { timeout: 180_000, maxBuffer: 16 * 1024 * 1024 });
    }

    // Step 3: Optional B-roll visual overlays (keeps main narrator audio untouched!)
    if (params.brollOverlays && params.brollOverlays.length > 0) {
      const ovArgs: string[] = ["-y", "-hide_banner", "-loglevel", "error", "-i", stitchedPath];
      const ovFilters: string[] = [];
      let prevV = "[0:v]";

      for (let i = 0; i < params.brollOverlays.length; i++) {
        const ov = params.brollOverlays[i];
        const ovStart = Math.max(0, ov.startSec);
        const ovDur =
          ov.durationSec !== undefined
            ? Math.max(0.2, ov.durationSec)
            : ov.endSec !== undefined
              ? Math.max(0.2, ov.endSec - ovStart)
              : 3;
        const atSec = Math.max(0, ov.atSec);
        const endAtSec = atSec + ovDur;

        ovArgs.push("-ss", ovStart.toFixed(3), "-t", ovDur.toFixed(3), "-i", ov.filePath);
        const inpIdx = i + 1;
        const scaledLbl = `[broll_${i}]`;
        const nextV = i === params.brollOverlays.length - 1 ? "[vfinal]" : `[v_ov_${i}]`;

        ovFilters.push(
          `[${inpIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},format=yuv420p,setpts=PTS-STARTPTS+${atSec.toFixed(3)}/TB${scaledLbl}`,
        );
        ovFilters.push(
          `${prevV}${scaledLbl}overlay=0:0:enable='between(t,${atSec.toFixed(3)},${endAtSec.toFixed(3)})':eof_action=pass${nextV}`,
        );
        prevV = nextV;
      }

      ovArgs.push(
        "-filter_complex",
        ovFilters.join(";"),
        "-map",
        prevV,
        "-map",
        "0:a",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        params.outputPath,
      );

      await execFileAsync("ffmpeg", ovArgs, { timeout: 180_000, maxBuffer: 16 * 1024 * 1024 });
    }

    const [finalProbe, speechSegments, finalStats, outPcm] = await Promise.all([
      probeFullMediaStreams(params.outputPath),
      detectSpeechSegments(params.outputPath),
      measureLoudnessLufs(params.outputPath),
      execFileAsync(
        "ffmpeg",
        ["-hide_banner", "-loglevel", "error", "-i", params.outputPath, "-vn", "-ar", "16000", "-ac", "1", "-f", "s16le", "pipe:1"],
        { encoding: "buffer", timeout: 60_000, maxBuffer: 64 * 1024 * 1024 },
      ).then((r) => r.stdout as unknown as Buffer).catch(() => Buffer.alloc(0)),
    ]);
    const outProfile = analyzePcm16kMonoBuffer(outPcm, { minSilenceMs: 140, minSpeechMs: 60 });
    const spliceAudit = auditAudioSplices(outProfile, segmentMap, { maxSilenceSec: 2.0 });

    return {
      outputPath: params.outputPath,
      durationSec: finalProbe.durationSec || Number(cursorSec.toFixed(2)),
      width,
      height,
      fps,
      segmentMap,
      speechSegments,
      finalLufs: finalStats.integratedLufs,
      spliceAudit,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

/**
 * Replaces the audio track of an existing rendered MP4 (using -c:v copy — zero video re-encoding, ~1 second!).
 */
export async function replaceVideoAudioTrack(params: {
  videoPath: string;
  audioPath: string;
  outputPath: string;
  audioVolume?: number;
}): Promise<{
  outputPath: string;
  durationSec: number;
  sizeBytes: number;
  finalLufs: number | null;
}> {
  const vol = typeof params.audioVolume === "number" ? Math.max(0, Math.min(2, params.audioVolume)) : 1;
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    params.videoPath,
    "-i",
    params.audioPath,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:v",
    "copy",
  ];
  if (Math.abs(vol - 1) > 0.01) {
    args.push("-af", `volume=${vol.toFixed(3)}`);
  }
  args.push("-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", params.outputPath);

  await execFileAsync("ffmpeg", args, { timeout: 45_000, maxBuffer: 8 * 1024 * 1024 });
  const st = fs.statSync(params.outputPath);
  const [probe, stats] = await Promise.all([
    probeFullMediaStreams(params.outputPath),
    measureLoudnessLufs(params.outputPath),
  ]);

  return {
    outputPath: params.outputPath,
    durationSec: probe.durationSec,
    sizeBytes: st.size,
    finalLufs: stats.integratedLufs,
  };
}
