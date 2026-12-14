import React, { useMemo } from "react";
import { Audio, useVideoConfig } from "remotion";

export interface SpeechIntervalLike {
  startSec?: number;
  endSec?: number;
  start?: number;
  end?: number;
}

export interface NormalizedSpeechInterval {
  startSec: number;
  endSec: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/**
 * Normalizes and merges speech intervals (from ffmpeg silencedetect, Whisper words, or captions)
 * so ducking transitions smoothly without rapid volume pumping between consecutive words.
 */
export function normalizeSpeechIntervals(
  segments?: SpeechIntervalLike[] | null,
  mergeGapSec = 0.45,
): NormalizedSpeechInterval[] {
  if (!Array.isArray(segments) || segments.length === 0) return [];
  const parsed: NormalizedSpeechInterval[] = [];
  for (const s of segments) {
    if (!s || typeof s !== "object") continue;
    const startSec = typeof s.startSec === "number" ? s.startSec : typeof s.start === "number" ? s.start : NaN;
    const endSec = typeof s.endSec === "number" ? s.endSec : typeof s.end === "number" ? s.end : NaN;
    if (Number.isFinite(startSec) && Number.isFinite(endSec) && endSec > startSec) {
      parsed.push({ startSec: Math.max(0, startSec), endSec });
    }
  }
  if (parsed.length === 0) return [];
  parsed.sort((a, b) => a.startSec - b.startSec);

  const merged: NormalizedSpeechInterval[] = [{ ...parsed[0] }];
  for (let i = 1; i < parsed.length; i++) {
    const cur = parsed[i];
    const prev = merged[merged.length - 1];
    if (cur.startSec <= prev.endSec + mergeGapSec) {
      prev.endSec = Math.max(prev.endSec, cur.endSec);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Computes a frame-accurate ducking factor in [0, 1] where:
 *   1.0 = full ducking (narrator is speaking -> keep music tucked low)
 *   0.0 = idle (silence / pause / intro / outro -> let music breathe higher)
 */
export function computeDuckAmountAtSec(
  timeSec: number,
  intervals: NormalizedSpeechInterval[],
  attackSec = 0.18,
  releaseSec = 0.65,
): number {
  let maxDuck = 0;
  const safeAttack = Math.max(0.02, attackSec);
  const safeRelease = Math.max(0.05, releaseSec);

  for (const seg of intervals) {
    if (timeSec >= seg.startSec && timeSec <= seg.endSec) {
      return 1;
    }
    // Pre-duck ramp just before speech starts (attack)
    if (timeSec < seg.startSec && timeSec >= seg.startSec - safeAttack) {
      const t = (timeSec - (seg.startSec - safeAttack)) / safeAttack;
      maxDuck = Math.max(maxDuck, smoothstep(t));
    }
    // Smooth recovery after speech ends (release)
    if (timeSec > seg.endSec && timeSec <= seg.endSec + safeRelease) {
      const t = 1 - (timeSec - seg.endSec) / safeRelease;
      maxDuck = Math.max(maxDuck, smoothstep(t));
    }
  }
  return clamp01(maxDuck);
}

export interface SmartBackgroundMusicProps {
  /** URL of the background music track (ideally from select_music, mastered at -20 LUFS). */
  src: string;
  /** Whether a voiceover / narration track is playing in this video (default: true). */
  voiceActive?: boolean;
  /** Optional speech intervals (from import_media speechSegments, Whisper words, or captions) for dynamic auto-ducking. */
  speechSegments?: SpeechIntervalLike[];
  /** Music volume while the narrator is speaking (default: 0.15 => ~22 dB below -14 LUFS voice). */
  duckedVolume?: number;
  /** Music volume during intros, pauses, or videos without voiceover (default: 0.38 with voice, 0.55 without voice). */
  idleVolume?: number;
  /** Smooth fade-in duration in seconds (default: 0.7). */
  fadeInSec?: number;
  /** Smooth fade-out duration in seconds (default: 1.2). */
  fadeOutSec?: number;
  /** How quickly music ducks down before speech begins, in seconds (default: 0.18). */
  duckAttackSec?: number;
  /** How smoothly music swells back up during pauses, in seconds (default: 0.65). */
  duckReleaseSec?: number;
  /** Optional: set true ONLY if you explicitly want dynamic volume pumping when narrator speaks (default: false — steady constant background bed). */
  enableDucking?: boolean;
  /** Loop music across the entire composition (default: true). */
  loop?: boolean;
  /** Optional start offset in frames. */
  startFrom?: number;
}

/**
 * Drop-in background music component with broadcast-safe steady volume
 * and smooth fade-in / fade-out envelopes (no jarring voice ducking by default).
 */
export const SmartBackgroundMusic: React.FC<SmartBackgroundMusicProps> = ({
  src,
  voiceActive = true,
  speechSegments,
  duckedVolume = 0.15,
  idleVolume,
  fadeInSec = 0.7,
  fadeOutSec = 1.2,
  duckAttackSec = 0.18,
  duckReleaseSec = 0.65,
  enableDucking = false,
  loop = true,
  startFrom,
}) => {
  const { fps, durationInFrames } = useVideoConfig();
  const normalizedIntervals = useMemo(
    () => (enableDucking ? normalizeSpeechIntervals(speechSegments) : []),
    [enableDucking, speechSegments],
  );

  const resolvedIdleVolume = idleVolume ?? (voiceActive ? 0.16 : 0.45);
  const resolvedDuckedVolume = Math.max(0.02, Math.min(1, duckedVolume));
  const totalSec = durationInFrames / Math.max(1, fps);

  return (
    <Audio
      src={src}
      loop={loop}
      startFrom={startFrom}
      volume={(frame) => {
        const timeSec = frame / Math.max(1, fps);

        // Edge fades (intro & outro)
        const fadeInFactor = fadeInSec > 0 ? smoothstep(timeSec / fadeInSec) : 1;
        const remainingSec = Math.max(0, totalSec - timeSec);
        const fadeOutFactor = fadeOutSec > 0 ? smoothstep(remainingSec / fadeOutSec) : 1;
        const edgeEnv = Math.min(fadeInFactor, fadeOutFactor);

        // Steady constant background bed by default (dynamic ducking only if explicitly opted-in via enableDucking: true)
        let targetVol: number;
        if (!voiceActive) {
          targetVol = resolvedIdleVolume;
        } else if (enableDucking && normalizedIntervals.length > 0) {
          const duck = computeDuckAmountAtSec(
            timeSec,
            normalizedIntervals,
            duckAttackSec,
            duckReleaseSec,
          );
          targetVol = resolvedIdleVolume + (resolvedDuckedVolume - resolvedIdleVolume) * duck;
        } else {
          targetVol = resolvedDuckedVolume;
        }

        return Math.max(0, Math.min(1, targetVol * edgeEnv));
      }}
    />
  );
};

export interface VoiceTrackProps {
  /** URL of the voice narration track (ideally from import_media, mastered at -14 LUFS). */
  src: string;
  /** Playback volume (default: 1.0). */
  volume?: number;
  /** Micro fade-in in seconds to eliminate start pops (default: 0.04). */
  fadeInSec?: number;
  /** Micro fade-out in seconds to eliminate end clicks (default: 0.12). */
  fadeOutSec?: number;
  /** Optional start offset in frames. */
  startFrom?: number;
}

export const VoiceTrack: React.FC<VoiceTrackProps> = ({
  src,
  volume = 1,
  fadeInSec = 0.04,
  fadeOutSec = 0.12,
  startFrom,
}) => {
  const { fps, durationInFrames } = useVideoConfig();
  const totalSec = durationInFrames / Math.max(1, fps);
  const safeVol = Math.max(0, Math.min(1.5, volume));

  return (
    <Audio
      src={src}
      startFrom={startFrom}
      volume={(frame) => {
        const timeSec = frame / Math.max(1, fps);
        const fadeInFactor = fadeInSec > 0 ? smoothstep(timeSec / fadeInSec) : 1;
        const remainingSec = Math.max(0, totalSec - timeSec);
        const fadeOutFactor = fadeOutSec > 0 ? smoothstep(remainingSec / fadeOutSec) : 1;
        return safeVol * Math.min(fadeInFactor, fadeOutFactor);
      }}
    />
  );
};

export interface AudioMixProps {
  voiceSrc?: string;
  musicSrc?: string;
  voiceVolume?: number;
  speechSegments?: SpeechIntervalLike[];
  duckedVolume?: number;
  idleVolume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  musicLoop?: boolean;
}

/**
 * One-line studio audio mixer combining VoiceTrack + SmartBackgroundMusic with auto-ducking.
 */
export const AudioMix: React.FC<AudioMixProps> = ({
  voiceSrc,
  musicSrc,
  voiceVolume = 1,
  speechSegments,
  duckedVolume = 0.15,
  idleVolume,
  fadeInSec = 0.7,
  fadeOutSec = 1.2,
  musicLoop = true,
}) => {
  return (
    <>
      {voiceSrc ? <VoiceTrack src={voiceSrc} volume={voiceVolume} /> : null}
      {musicSrc ? (
        <SmartBackgroundMusic
          src={musicSrc}
          voiceActive={Boolean(voiceSrc)}
          speechSegments={speechSegments}
          duckedVolume={duckedVolume}
          idleVolume={idleVolume}
          fadeInSec={fadeInSec}
          fadeOutSec={fadeOutSec}
          loop={musicLoop}
        />
      ) : null}
    </>
  );
};
