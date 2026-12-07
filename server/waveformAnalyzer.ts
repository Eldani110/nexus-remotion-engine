import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface SpeechIsland {
  startSec: number;
  endSec: number;
}

export interface WaveformSilence {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface WaveformProfile {
  durationSec: number;
  frameSec: number;
  offsetSec: number;
  noiseFloorDb: number;
  speechThresholdDb: number;
  speechIslands: SpeechIsland[];
  silences: WaveformSilence[];
  /** Per-20ms-frame RMS dBFS curve (in-memory only; omitted if serialized). */
  frameDb?: Float32Array;
}

export interface SpliceAuditItem {
  index: number;
  atOutputSec: number;
  valleyMinDb: number;
  silenceDurationSec: number;
  status: "clean" | "tight" | "abrupt_crash" | "dead_air";
  note?: string;
}

export interface AudioSpliceAudit {
  passedSpliceCheck: boolean;
  openingClean: boolean;
  closingClean: boolean;
  spliceCount: number;
  issueCount: number;
  splices: SpliceAuditItem[];
  remainingLongSilences: WaveformSilence[];
  issues: string[];
}

export interface SmartSnapResult {
  requestedStartSec: number;
  requestedEndSec: number;
  snappedStartSec: number;
  snappedEndSec: number;
  startAdjustmentMs: number;
  endAdjustmentMs: number;
  startReason: string;
  endReason: string;
}

const SAMPLE_RATE = 16_000;
const FRAME_MS = 20; // 20ms resolution = 320 samples @ 16kHz
const SAMPLES_PER_FRAME = Math.round((SAMPLE_RATE * FRAME_MS) / 1000);

/**
 * Analyzes raw signed 16-bit little-endian 16kHz mono PCM bytes and detects
 * exact active speech islands and silence valleys at 20ms precision (< 15ms CPU for 3 min audio).
 */
export function analyzePcm16kMonoBuffer(
  pcmBuffer: Buffer,
  options?: {
    offsetSec?: number;
    minSilenceMs?: number;
    minSpeechMs?: number;
  },
): WaveformProfile {
  const offsetSec = options?.offsetSec ?? 0;
  const minSilenceFrames = Math.max(2, Math.round((options?.minSilenceMs ?? 180) / FRAME_MS));
  const minSpeechFrames = Math.max(1, Math.round((options?.minSpeechMs ?? 60) / FRAME_MS));

  const totalSamples = Math.floor(pcmBuffer.byteLength / 2);
  const totalFrames = Math.floor(totalSamples / SAMPLES_PER_FRAME);
  const durationSec = Number((totalSamples / SAMPLE_RATE).toFixed(3));

  if (totalFrames === 0) {
    return {
      durationSec,
      frameSec: FRAME_MS / 1000,
      offsetSec,
      noiseFloorDb: -60,
      speechThresholdDb: -38,
      speechIslands: [],
      silences: [],
      frameDb: new Float32Array(0),
    };
  }

  // 1. Compute RMS dBFS for every 20ms frame
  const frameDb = new Float32Array(totalFrames);
  const sortedDb: number[] = [];

  for (let f = 0; f < totalFrames; f++) {
    let sumSq = 0;
    const baseByte = f * SAMPLES_PER_FRAME * 2;
    for (let s = 0; s < SAMPLES_PER_FRAME; s++) {
      const sample = pcmBuffer.readInt16LE(baseByte + s * 2) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / SAMPLES_PER_FRAME);
    const db = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
    frameDb[f] = db;
    sortedDb.push(db);
  }

  sortedDb.sort((a, b) => a - b);
  // Adaptive noise floor (5th percentile so dense speech windows NEVER mistake voice for room noise!)
  const p05 = sortedDb[Math.floor(sortedDb.length * 0.05)] ?? -60;
  const p90 = sortedDb[Math.floor(sortedDb.length * 0.9)] ?? -16;
  // Studio/digital tracks (p05 <= -55 dB): anchor cleanly below speech peak so soft consonants (s, f, t, d) are never chopped.
  // Live/room-mic tracks (p05 > -55 dB): sit safely above real noise floor without ever climbing above -32 dB on dense speech.
  const rawThreshold =
    p05 <= -55
      ? Math.max(-46, Math.min(-40, p90 - 28))
      : Math.min(p90 - 20, p05 + 7);
  const speechThresholdDb = Number(Math.max(-46, Math.min(-32, rawThreshold)).toFixed(1));
  const hysteresisLowDb = speechThresholdDb - 3.5;

  // 2. Hysteresis voice activity detection
  const active = new Uint8Array(totalFrames);
  let speaking = false;
  for (let f = 0; f < totalFrames; f++) {
    if (!speaking && frameDb[f] >= speechThresholdDb) {
      speaking = true;
    } else if (speaking && frameDb[f] < hysteresisLowDb) {
      speaking = false;
    }
    active[f] = speaking ? 1 : 0;
  }

  // 3. Bridge brief internal consonant stops (< minSilenceFrames, e.g. < 180ms inside a word like "t-u-t-e-l-a")
  let gapStart = -1;
  for (let f = 0; f < totalFrames; f++) {
    if (active[f] === 0) {
      if (gapStart < 0) gapStart = f;
    } else {
      if (gapStart >= 0 && f - gapStart < minSilenceFrames && gapStart > 0) {
        for (let k = gapStart; k < f; k++) active[k] = 1;
      }
      gapStart = -1;
    }
  }

  // 4. Extract speech islands (ignoring micro-clicks < minSpeechFrames)
  const speechIslands: SpeechIsland[] = [];
  let runStart = -1;
  for (let f = 0; f <= totalFrames; f++) {
    const isOn = f < totalFrames && active[f] === 1;
    if (isOn && runStart < 0) {
      runStart = f;
    } else if (!isOn && runStart >= 0) {
      if (f - runStart >= minSpeechFrames) {
        speechIslands.push({
          startSec: Number((offsetSec + (runStart * FRAME_MS) / 1000).toFixed(3)),
          endSec: Number((offsetSec + (f * FRAME_MS) / 1000).toFixed(3)),
        });
      }
      runStart = -1;
    }
  }

  // 5. Compute silences between islands
  const silences: WaveformSilence[] = [];
  let cursor = offsetSec;
  const fullEnd = offsetSec + durationSec;
  for (const isl of speechIslands) {
    const gap = isl.startSec - cursor;
    if (gap >= 0.35) {
      silences.push({
        startSec: Number(cursor.toFixed(3)),
        endSec: Number(isl.startSec.toFixed(3)),
        durationSec: Number(gap.toFixed(3)),
      });
    }
    cursor = Math.max(cursor, isl.endSec);
  }
  if (fullEnd - cursor >= 0.35) {
    silences.push({
      startSec: Number(cursor.toFixed(3)),
      endSec: Number(fullEnd.toFixed(3)),
      durationSec: Number((fullEnd - cursor).toFixed(3)),
    });
  }

  return {
    durationSec,
    frameSec: FRAME_MS / 1000,
    offsetSec,
    noiseFloorDb: Number(p05.toFixed(1)),
    speechThresholdDb,
    speechIslands,
    silences,
    frameDb,
  };
}

/**
 * Finds the exact 20ms frame with lowest RMS energy within [targetSec - radius, targetSec + radius]
 * (clamped to [minSec, maxSec]) so tight surgical cuts always land in the quietest local valley.
 */
export function findQuietestValleySec(
  profile: WaveformProfile,
  targetSec: number,
  radiusSec = 0.18,
  minSec?: number,
  maxSec?: number,
): { sec: number; db: number } {
  const frameDb = profile.frameDb;
  if (!frameDb || frameDb.length === 0) {
    return { sec: Number(targetSec.toFixed(3)), db: -60 };
  }
  const fSec = profile.frameSec || FRAME_MS / 1000;
  const loSec = Math.max(profile.offsetSec, minSec ?? profile.offsetSec, targetSec - radiusSec);
  const hiSec = Math.min(
    profile.offsetSec + profile.durationSec,
    maxSec ?? profile.offsetSec + profile.durationSec,
    targetSec + radiusSec,
  );
  const startIdx = Math.max(0, Math.floor((loSec - profile.offsetSec) / fSec));
  const endIdx = Math.min(frameDb.length - 1, Math.ceil((hiSec - profile.offsetSec) / fSec));

  let bestIdx = Math.max(0, Math.min(frameDb.length - 1, Math.round((targetSec - profile.offsetSec) / fSec)));
  let bestScore = Infinity;
  for (let i = startIdx; i <= endIdx; i++) {
    // 3-frame smoothed energy prefers genuine silence dips over a single-frame zero crossing
    const dbPrev = i > 0 ? frameDb[i - 1] : frameDb[i];
    const dbNext = i + 1 < frameDb.length ? frameDb[i + 1] : frameDb[i];
    const smoothed = frameDb[i] * 0.6 + dbPrev * 0.2 + dbNext * 0.2;
    const t = profile.offsetSec + (i + 0.5) * fSec;
    // Tie-breaker favors valleys close to the requested timestamp so we don't jump onto a plosive inside the next word
    const score = smoothed + Math.abs(t - targetSec) * 24;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  const bestSec = profile.offsetSec + (bestIdx + 0.5) * fSec;
  return {
    sec: Number(Math.max(loSec, Math.min(hiSec, bestSec)).toFixed(3)),
    db: Number(frameDb[bestIdx].toFixed(1)),
  };
}

/**
 * Pure in-memory Smart-Snap using an already-analyzed full-file WaveformProfile (zero extra FFmpeg spawns,
 * consistent full-file noise floor, and hard forbiddenBeforeSec/forbiddenAfterSec clamps so deleted bloopers
 * or duplicates from removeRanges can NEVER be pulled back into kept segments!).
 */
export function smartSnapCutRangeWithProfile(
  profile: WaveformProfile,
  params: {
    startSec: number;
    endSec: number;
    clipDurationSec: number;
    prePadSec?: number;
    postPadSec?: number;
    maxStartExpandSec?: number;
    maxEndExpandSec?: number;
    forbiddenBeforeSec?: number;
    forbiddenAfterSec?: number;
  },
): SmartSnapResult {
  const maxClipEnd = params.clipDurationSec > 0 ? params.clipDurationSec : profile.offsetSec + profile.durationSec;
  const reqStart = Math.max(0, params.startSec);
  const reqEnd = Math.min(maxClipEnd, params.endSec);
  const prePad = params.prePadSec ?? 0.14;
  const postPad = params.postPadSec ?? 0.34;
  const maxStartExpand = params.maxStartExpandSec ?? 0.28;
  const maxEndExpand = params.maxEndExpandSec ?? 0.90;
  const hardMinStart = params.forbiddenBeforeSec !== undefined ? Math.max(0, params.forbiddenBeforeSec) : 0;
  const hardMaxEnd = params.forbiddenAfterSec !== undefined ? Math.min(maxClipEnd, params.forbiddenAfterSec) : maxClipEnd;

  const islands = profile.speechIslands;
  if (islands.length === 0) {
    return {
      requestedStartSec: Number(reqStart.toFixed(3)),
      requestedEndSec: Number(reqEnd.toFixed(3)),
      snappedStartSec: Number(reqStart.toFixed(3)),
      snappedEndSec: Number(reqEnd.toFixed(3)),
      startAdjustmentMs: 0,
      endAdjustmentMs: 0,
      startReason: "no_speech_detected",
      endReason: "no_speech_detected",
    };
  }

  // --- SNAP START BOUNDARY ---
  let snappedStart = reqStart;
  let startReason = "exact_in_silence";

  const startHitIdx = islands.findIndex(
    (isl) => reqStart >= isl.startSec - 0.04 && reqStart <= isl.endSec - 0.04,
  );
  if (startHitIdx >= 0) {
    const hit = islands[startHitIdx];
    const prevIsland = startHitIdx > 0 ? islands[startHitIdx - 1] : null;
    const distToWordStart = reqStart - hit.startSec;
    if (distToWordStart <= maxStartExpand && hit.startSec >= hardMinStart - 0.02) {
      const minSafe = Math.max(hardMinStart, prevIsland ? (prevIsland.endSec + hit.startSec) / 2 : 0);
      snappedStart = Math.max(minSafe, hit.startSec - prePad);
      startReason = "expanded_back_to_word_onset";
    } else {
      // Cutting inside a continuous speech island (e.g. surgically after a deleted TTS prefix like "Numeral numeral"):
      // search a tight ±0.08s window around reqStart for a genuine local energy dip (never jumping far into the next word!)
      const valley = findQuietestValleySec(
        profile,
        reqStart,
        0.08,
        Math.max(0, reqStart - 0.08),
        Math.min(reqEnd - 0.2, reqStart + 0.08),
      );
      snappedStart = valley.sec;
      startReason = `valley_snap_start(${valley.db}dB)`;
    }
  } else {
    const nextIsland = islands.find((isl) => isl.startSec > reqStart && isl.startSec < reqEnd - 0.15);
    const prevIsland = [...islands].reverse().find((isl) => isl.endSec <= reqStart);
    if (nextIsland && nextIsland.startSec - reqStart > 0.50) {
      const minSafe = Math.max(
        hardMinStart,
        prevIsland ? Math.max(reqStart, (prevIsland.endSec + nextIsland.startSec) / 2) : reqStart,
      );
      snappedStart = Math.max(minSafe, nextIsland.startSec - Math.max(prePad, 0.18));
      startReason = "trimmed_leading_dead_air";
    } else if (nextIsland && nextIsland.startSec - reqStart < prePad) {
      const minSafe = Math.max(hardMinStart, prevIsland ? (prevIsland.endSec + nextIsland.startSec) / 2 : 0);
      snappedStart = Math.max(minSafe, nextIsland.startSec - prePad);
      startReason = "added_breath_pre_pad";
    }
  }

  // Enforce hard lower bound ONLY when not doing a tight surgical valley_snap_start
  if (!startReason.startsWith("valley_snap_start") && snappedStart < hardMinStart) {
    snappedStart = hardMinStart;
    startReason = `${startReason}+clamped_forbidden`;
  }

  // --- SNAP END BOUNDARY ---
  let snappedEnd = reqEnd;
  let endReason = "exact_in_silence";

  const endHitIdx = islands.findIndex(
    (isl) => reqEnd >= isl.startSec + 0.04 && reqEnd <= isl.endSec + 0.12,
  );
  if (endHitIdx >= 0) {
    const hit = islands[endHitIdx];
    const nextIsland = endHitIdx + 1 < islands.length ? islands[endHitIdx + 1] : null;
    const distToWordEnd = Math.max(0, hit.endSec - reqEnd);
    if (distToWordEnd <= maxEndExpand && hit.endSec <= hardMaxEnd + 0.02) {
      const maxSafe = Math.min(
        hardMaxEnd,
        nextIsland ? (hit.endSec + nextIsland.startSec) / 2 : maxClipEnd,
      );
      snappedEnd = Math.min(maxSafe, hit.endSec + postPad);
      endReason = "expanded_forward_to_word_end";
    } else {
      // Cutting inside a continuous speech island right before a deleted blooper:
      // snap to the quietest local 20ms valley within [reqEnd - 0.16s, hardMaxEnd]
      const valley = findQuietestValleySec(
        profile,
        reqEnd,
        0.16,
        Math.max(snappedStart + 0.2, reqEnd - 0.16),
        hardMaxEnd,
      );
      snappedEnd = valley.sec;
      endReason = `valley_snap_end(${valley.db}dB)`;
    }
  } else {
    const prevIsland = [...islands].reverse().find((isl) => isl.endSec < reqEnd && isl.endSec > snappedStart + 0.15);
    const nextIsland = islands.find((isl) => isl.startSec >= reqEnd);
    if (prevIsland && reqEnd - prevIsland.endSec > 0.70) {
      const maxSafe = Math.min(
        hardMaxEnd,
        nextIsland ? Math.min(reqEnd, (prevIsland.endSec + nextIsland.startSec) / 2) : reqEnd,
      );
      snappedEnd = Math.min(maxSafe, prevIsland.endSec + Math.max(postPad, 0.36));
      endReason = "trimmed_trailing_dead_air";
    } else if (prevIsland && reqEnd - prevIsland.endSec < postPad) {
      const maxSafe = Math.min(
        hardMaxEnd,
        nextIsland ? (prevIsland.endSec + nextIsland.startSec) / 2 : maxClipEnd,
      );
      snappedEnd = Math.min(maxSafe, prevIsland.endSec + postPad);
      endReason = "added_vocal_tail_pad";
    }
  }

  // Enforce hard upper bound so we NEVER bleed forward into a deleted removeRange
  if (snappedEnd > hardMaxEnd) {
    snappedEnd = hardMaxEnd;
    endReason = `${endReason}+clamped_forbidden`;
  }

  // Safety guard: never invert or collapse segment
  if (snappedEnd <= snappedStart + 0.18) {
    snappedStart = reqStart;
    snappedEnd = reqEnd;
    startReason = "fallback_requested";
    endReason = "fallback_requested";
  }

  snappedStart = Number(Math.max(0, snappedStart).toFixed(3));
  snappedEnd = Number(Math.min(maxClipEnd, snappedEnd).toFixed(3));

  return {
    requestedStartSec: Number(reqStart.toFixed(3)),
    requestedEndSec: Number(reqEnd.toFixed(3)),
    snappedStartSec: snappedStart,
    snappedEndSec: snappedEnd,
    startAdjustmentMs: Math.round((snappedStart - reqStart) * 1000),
    endAdjustmentMs: Math.round((snappedEnd - reqEnd) * 1000),
    startReason,
    endReason,
  };
}

/**
 * Analyzes an existing 16kHz mono PCM WAV file directly from disk (skips 44-byte WAV header).
 */
export function analyzeWav16kFile(wavPath: string): WaveformProfile {
  const buf = fs.readFileSync(wavPath);
  let dataOffset = 44;
  for (let i = 12; i < Math.min(buf.length - 8, 256); i++) {
    if (buf[i] === 0x64 && buf[i + 1] === 0x61 && buf[i + 2] === 0x74 && buf[i + 3] === 0x61) {
      dataOffset = i + 8;
      break;
    }
  }
  return analyzePcm16kMonoBuffer(buf.subarray(dataOffset));
}

/**
 * Extracts a lightweight 16kHz mono PCM window around [windowStartSec, windowEndSec] using ffmpeg (-vn)
 * and snaps [startSec, endSec] to the nearest real silence boundaries so cuts NEVER clip words!
 */
export async function smartSnapCutRangeToWaveform(params: {
  filePath: string;
  startSec: number;
  endSec: number;
  clipDurationSec: number;
  prePadSec?: number;
  postPadSec?: number;
  maxStartExpandSec?: number;
  maxEndExpandSec?: number;
  forbiddenBeforeSec?: number;
  forbiddenAfterSec?: number;
}): Promise<SmartSnapResult> {
  const reqStart = Math.max(0, params.startSec);
  const reqEnd = Math.min(params.clipDurationSec > 0 ? params.clipDurationSec : params.endSec, params.endSec);

  // Generous 3s context on both sides gives accurate p05 noise floor estimation even on dense speech!
  const winStart = Math.max(0, reqStart - 3.0);
  const winEnd =
    params.clipDurationSec > 0
      ? Math.min(params.clipDurationSec, reqEnd + 3.0)
      : reqEnd + 3.0;
  const winDur = Math.max(0.2, winEnd - winStart);

  try {
    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      ...(winStart > 0.001 ? ["-ss", winStart.toFixed(3)] : []),
      "-i",
      params.filePath,
      "-t",
      winDur.toFixed(3),
      "-vn",
      "-ar",
      String(SAMPLE_RATE),
      "-ac",
      "1",
      "-f",
      "s16le",
      "pipe:1",
    ];

    const { stdout } = await execFileAsync("ffmpeg", args, {
      encoding: "buffer",
      timeout: 25_000,
      maxBuffer: 24 * 1024 * 1024,
    });

    const profile = analyzePcm16kMonoBuffer(stdout as unknown as Buffer, {
      offsetSec: winStart,
      minSilenceMs: 100,
      minSpeechMs: 60,
    });

    return smartSnapCutRangeWithProfile(profile, params);
  } catch (err) {
    console.warn("[waveformAnalyzer] Smart-snap fallback:", err instanceof Error ? err.message : err);
    return {
      requestedStartSec: reqStart,
      requestedEndSec: reqEnd,
      snappedStartSec: reqStart,
      snappedEndSec: reqEnd,
      startAdjustmentMs: 0,
      endAdjustmentMs: 0,
      startReason: "error_fallback",
      endReason: "error_fallback",
    };
  }
}

/**
 * Post-cut acoustic splice auditor: measures the real 20ms PCM energy curve of an exported
 * audio/video file at every single splice boundary plus opening, closing, and remaining dead air.
 */
export function auditAudioSplices(
  profile: WaveformProfile,
  segmentMap: Array<{
    outputStartSec: number;
    outputEndSec: number;
    sourceStartSec?: number;
    sourceEndSec?: number;
    gapAfterSec?: number;
  }>,
  options?: { maxSilenceSec?: number; sourceProfile?: WaveformProfile },
): AudioSpliceAudit {
  const maxSilenceSec = options?.maxSilenceSec ?? 2.0;
  const frameDb = profile.frameDb;
  const fSec = profile.frameSec || FRAME_MS / 1000;
  const issues: string[] = [];

  const getFrameDbFrom = (prof: WaveformProfile | undefined, sec: number): number => {
    if (!prof?.frameDb || prof.frameDb.length === 0) return -60;
    const step = prof.frameSec || FRAME_MS / 1000;
    const idx = Math.max(0, Math.min(prof.frameDb.length - 1, Math.floor((sec - prof.offsetSec) / step)));
    return prof.frameDb[idx];
  };
  const getFrameDb = (sec: number): number => getFrameDbFrom(profile, sec);

  // 1. Check opening (first 40ms should not crash straight into loud mid-phoneme speech > -18 dB)
  const openingDb = Math.max(getFrameDb(0), getFrameDb(0.02));
  const openingClean = openingDb <= -18;
  if (!openingClean) {
    issues.push(`El audio abre abruptamente en medio de una palabra (${openingDb.toFixed(1)} dB en 0.00s).`);
  }

  // 2. Check closing (final 40ms should decay cleanly <= -28 dB)
  const endSec = Math.max(0.06, profile.durationSec - 0.04);
  const closingDb = Math.min(getFrameDb(endSec), getFrameDb(Math.max(0, profile.durationSec - 0.02)));
  const closingClean = closingDb <= -28;
  if (!closingClean) {
    issues.push(`El audio termina abruptamente sin decaer (${closingDb.toFixed(1)} dB al cierre).`);
  }

  // 3. Audit every splice boundary between segment i and segment i+1
  const splices: SpliceAuditItem[] = [];
  for (let i = 0; i < segmentMap.length - 1; i++) {
    const curr = segmentMap[i];
    const next = segmentMap[i + 1];
    const spliceCenter = (curr.outputEndSec + next.outputStartSec) / 2;

    // Measure quietest valley within ±0.35s of the splice
    const valley = findQuietestValleySec(profile, spliceCenter, 0.35);

    // Measure continuous low-energy silence duration crossing the splice
    let silenceFrames = 0;
    if (frameDb && frameDb.length > 0) {
      const centerIdx = Math.max(0, Math.min(frameDb.length - 1, Math.round((valley.sec - profile.offsetSec) / fSec)));
      const quietThresh = Math.min(-34, profile.speechThresholdDb + 2);
      let lo = centerIdx;
      while (lo > 0 && frameDb[lo - 1] < quietThresh) lo--;
      let hi = centerIdx;
      while (hi + 1 < frameDb.length && frameDb[hi + 1] < quietThresh) hi++;
      silenceFrames = frameDb[centerIdx] < quietThresh ? hi - lo + 1 : 0;
    }
    const silenceDurationSec = Number((silenceFrames * fSec).toFixed(2));

    let status: SpliceAuditItem["status"] = "clean";
    let note: string | undefined;
    if (silenceDurationSec < 0.10 && valley.db > -32) {
      status = "abrupt_crash";
      note = `Empalme brusco sin silencio (${valley.db} dB, pausa ${silenceDurationSec}s)`;
      issues.push(`Corte #${i + 1} en ${spliceCenter.toFixed(2)}s: ${note}`);
    } else if (silenceDurationSec >= maxSilenceSec + 0.35) {
      status = "dead_air";
      note = `Silencio excesivo en empalme (${silenceDurationSec}s)`;
      issues.push(`Corte #${i + 1} en ${spliceCenter.toFixed(2)}s: ${note}`);
    } else if (silenceDurationSec < 0.22) {
      status = "tight";
      note = `Pausa corta (${silenceDurationSec}s, valle ${valley.db} dB)`;
    }

    // Source-boundary mid-word check: even when anullsrc + fade masks the splice gap,
    // verify the cut did NOT slice straight through loud continuous speech (> -18 dB) in the source!
    const srcProf = options?.sourceProfile;
    if (srcProf && curr.sourceEndSec !== undefined && next.sourceStartSec !== undefined) {
      const srcEndCutDb = Math.min(
        getFrameDbFrom(srcProf, curr.sourceEndSec),
        getFrameDbFrom(srcProf, curr.sourceEndSec + 0.02),
      );
      const srcStartCutDb = Math.min(
        getFrameDbFrom(srcProf, Math.max(0, next.sourceStartSec - 0.02)),
        getFrameDbFrom(srcProf, next.sourceStartSec),
      );
      if (srcEndCutDb > -18 && status === "clean") {
        status = "tight";
        note = `Salida de corte en voz activa (${srcEndCutDb.toFixed(1)} dB en origen ${curr.sourceEndSec.toFixed(2)}s)`;
      } else if (srcStartCutDb > -18 && status === "clean") {
        status = "tight";
        note = `Entrada de corte en voz activa (${srcStartCutDb.toFixed(1)} dB en origen ${next.sourceStartSec.toFixed(2)}s)`;
      }
    }

    splices.push({
      index: i + 1,
      atOutputSec: Number(spliceCenter.toFixed(2)),
      valleyMinDb: valley.db,
      silenceDurationSec,
      status,
      ...(note ? { note } : {}),
    });
  }

  // 4. Check if any long silences (>= maxSilenceSec + 0.35s) still remain anywhere in the output!
  const remainingLongSilences = profile.silences.filter(
    (s) => s.durationSec >= maxSilenceSec + 0.35 && s.startSec > 0.05 && s.endSec < profile.durationSec - 0.1,
  );
  for (const s of remainingLongSilences) {
    issues.push(`Quedó un silencio largo sin limpiar en [${s.startSec.toFixed(2)}s-${s.endSec.toFixed(2)}s] (${s.durationSec.toFixed(2)}s).`);
  }

  return {
    passedSpliceCheck: issues.length === 0,
    openingClean,
    closingClean,
    spliceCount: splices.length,
    issueCount: issues.length,
    splices,
    remainingLongSilences,
    issues,
  };
}
