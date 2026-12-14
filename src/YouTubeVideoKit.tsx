import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadVideoFont, type VideoFontName } from "./FontsLibrary";
import {
  AnimatedBarChart,
  AnimatedDonutChart,
  AnimatedLineChart,
  TimelineSteps,
  type BarChartItem,
  type DonutSegment,
  type LineChartPoint,
} from "./ChartsLibrary";
import {
  TransitionSeries,
  TransitionSfx,
  pickTransition,
  type StudioTransitionStyle,
} from "./TransitionsKit";

// ============================================================================
// LAYER 2: FREE ART DIRECTION — THEMES & CUSTOM PALETTE OVERRIDES
// ============================================================================

export type YouTubeThemeId =
  | "editorial_dark"
  | "vox_paper"
  | "apple_clean"
  | "finance_terminal"
  | "creator_vibrant"
  | "documentary_warm";

export interface YouTubeThemeTokens {
  id: YouTubeThemeId;
  bg: string;
  bgSecondary: string;
  surface: string;
  surfaceBorder: string;
  accent: string;
  accentSecondary: string;
  text: string;
  muted: string;
  highlightBg: string;
  highlightText: string;
  isLight: boolean;
  fontTitle: VideoFontName | string;
  fontBody: VideoFontName | string;
  fontMono: VideoFontName | string;
  vignette: number;
  grain: number;
  cutPaceSec: number;
  defaultTransition: StudioTransitionStyle;
  transitionFrames: number;
}

export type YouTubeThemeOverrides = Partial<Omit<YouTubeThemeTokens, "id">> & {
  preset?: YouTubeThemeId;
  id?: YouTubeThemeId;
};

export const YOUTUBE_THEME_PRESETS: Record<YouTubeThemeId, YouTubeThemeTokens> = {
  editorial_dark: {
    id: "editorial_dark",
    bg: "#090d16",
    bgSecondary: "#111827",
    surface: "rgba(17, 24, 39, 0.86)",
    surfaceBorder: "rgba(255, 255, 255, 0.14)",
    accent: "#f59e0b",
    accentSecondary: "#38bdf8",
    text: "#f8fafc",
    muted: "#94a3b8",
    highlightBg: "#facc15",
    highlightText: "#0f172a",
    isLight: false,
    fontTitle: "Montserrat",
    fontBody: "Inter",
    fontMono: "JetBrainsMono",
    vignette: 0.45,
    grain: 0.04,
    cutPaceSec: 4.0,
    defaultTransition: "blur-dissolve",
    transitionFrames: 14,
  },
  vox_paper: {
    id: "vox_paper",
    bg: "#f5f1e6",
    bgSecondary: "#ebe4d3",
    surface: "rgba(255, 253, 248, 0.94)",
    surfaceBorder: "rgba(15, 23, 42, 0.16)",
    accent: "#e11d48",
    accentSecondary: "#f59e0b",
    text: "#141413",
    muted: "#57534e",
    highlightBg: "#fde047",
    highlightText: "#141413",
    isLight: true,
    fontTitle: "DMSerifDisplay",
    fontBody: "PlusJakartaSans",
    fontMono: "JetBrainsMono",
    vignette: 0.12,
    grain: 0.06,
    cutPaceSec: 4.5,
    defaultTransition: "whip-left",
    transitionFrames: 12,
  },
  apple_clean: {
    id: "apple_clean",
    bg: "#f8fafc",
    bgSecondary: "#e2e8f0",
    surface: "rgba(255, 255, 255, 0.92)",
    surfaceBorder: "rgba(15, 23, 42, 0.1)",
    accent: "#2563eb",
    accentSecondary: "#06b6d4",
    text: "#0f172a",
    muted: "#475569",
    highlightBg: "#bfdbfe",
    highlightText: "#0f172a",
    isLight: true,
    fontTitle: "PlusJakartaSans",
    fontBody: "Inter",
    fontMono: "JetBrainsMono",
    vignette: 0.06,
    grain: 0.0,
    cutPaceSec: 4.0,
    defaultTransition: "blur-dissolve",
    transitionFrames: 14,
  },
  finance_terminal: {
    id: "finance_terminal",
    bg: "#050b14",
    bgSecondary: "#0c192c",
    surface: "rgba(12, 25, 44, 0.9)",
    surfaceBorder: "rgba(16, 185, 129, 0.28)",
    accent: "#10b981",
    accentSecondary: "#f59e0b",
    text: "#f1f5f9",
    muted: "#94a3b8",
    highlightBg: "#10b981",
    highlightText: "#022c22",
    isLight: false,
    fontTitle: "SpaceGrotesk",
    fontBody: "Inter",
    fontMono: "JetBrainsMono",
    vignette: 0.38,
    grain: 0.02,
    cutPaceSec: 3.8,
    defaultTransition: "shutter-left",
    transitionFrames: 12,
  },
  creator_vibrant: {
    id: "creator_vibrant",
    bg: "#0f0a1e",
    bgSecondary: "#1e1238",
    surface: "rgba(24, 16, 48, 0.88)",
    surfaceBorder: "rgba(168, 85, 247, 0.34)",
    accent: "#a855f7",
    accentSecondary: "#facc15",
    text: "#ffffff",
    muted: "#cbd5e1",
    highlightBg: "#facc15",
    highlightText: "#0f0a1e",
    isLight: false,
    fontTitle: "Outfit",
    fontBody: "Rubik",
    fontMono: "JetBrainsMono",
    vignette: 0.32,
    grain: 0.02,
    cutPaceSec: 2.8,
    defaultTransition: "whip-left",
    transitionFrames: 10,
  },
  documentary_warm: {
    id: "documentary_warm",
    bg: "#120e0b",
    bgSecondary: "#1f1813",
    surface: "rgba(28, 22, 17, 0.88)",
    surfaceBorder: "rgba(217, 119, 6, 0.28)",
    accent: "#d97706",
    accentSecondary: "#f59e0b",
    text: "#faf5ef",
    muted: "#c2b5a8",
    highlightBg: "#f59e0b",
    highlightText: "#1c140e",
    isLight: false,
    fontTitle: "PlayfairDisplay",
    fontBody: "Inter",
    fontMono: "JetBrainsMono",
    vignette: 0.55,
    grain: 0.06,
    cutPaceSec: 5.0,
    defaultTransition: "film-burn",
    transitionFrames: 18,
  },
};

export function resolveYouTubeTheme(overrides?: YouTubeThemeOverrides): YouTubeThemeTokens {
  const presetKey = (overrides?.preset || overrides?.id || "editorial_dark") as YouTubeThemeId;
  const base = YOUTUBE_THEME_PRESETS[presetKey] ?? YOUTUBE_THEME_PRESETS.editorial_dark;
  return {
    ...base,
    ...(overrides || {}),
    id: base.id,
  };
}

// ============================================================================
// LAYER 1 & LAYER 3: DATA CONTRACTS (DECLARATIVE VIDEO SPEC)
// ============================================================================

export type YouTubeSceneType =
  | "hero_opening"
  | "chapter_card"
  | "broll_editorial"
  | "portrait_card"
  | "stat_callout"
  | "quote_highlight"
  | "news_clipping"
  | "chart_reveal"
  | "timeline_bar"
  | "split_compare"
  | "ranking_list"
  | "media_callout"
  | "outro_cta"
  | "custom_tsx";

export interface YouTubeBrollItem {
  url: string;
  mediaType?: "video" | "image";
  tags?: string[];
  label?: string;
  playbackRate?: number;
  /** Real video duration measured via ffprobe by the server (prevents end-of-clip freezing!) */
  durationSec?: number;
}

export interface YouTubeVoiceSegment {
  url: string;
  durationSec: number;
  startSec?: number;
  volume?: number;
  label?: string;
}

export interface YouTubeAudioConfig {
  voiceUrl?: string;
  voiceVolume?: number;
  voiceSegments?: YouTubeVoiceSegment[];
  musicUrl?: string;
  musicVolume?: number;
  duckedMusicVolume?: number;
  sfxEnabled?: boolean;
  sfxVolume?: number;
  apiBaseUrl?: string;
}

export interface YouTubeCaptionItem {
  text: string;
  startSec: number;
  endSec: number;
  /** Optional chapter index: builder auto-adds voiceSegments[voiceSegmentIndex].startSec */
  voiceSegmentIndex?: number;
}

export interface YouTubeSceneSpec {
  id: string;
  type: YouTubeSceneType;
  /** Resolved duration in frames (computed by builder or derived from durationSec). */
  durationInFrames?: number;
  durationSec?: number;
  startSec?: number;
  endSec?: number;
  /** Optional chapter index (0-based) + chapter-local timestamp: builder auto-computes global startSec! */
  voiceSegmentIndex?: number;
  localStartSec?: number;
  weight?: number;
  /** Optional transition into the NEXT scene (or "none" for hard cut). */
  transition?: StudioTransitionStyle | "none";
  transitionFrames?: number;
  /** Shared editorial copy fields */
  eyebrow?: string;
  badge?: string;
  title?: string;
  subtitle?: string;
  body?: string;
  source?: string;
  dateLabel?: string;
  accentColor?: string;
  /** Background / B-roll controls */
  brollUrls?: string[];
  /** Auto-populated by youtubeVideoBuilder via ffprobe: real clip durations so short clips never freeze on their last frame! */
  brollClipDurationsSec?: Record<string, number>;
  brollTags?: string[];
  cutPaceSec?: number;
  overlayOpacity?: number;
  layout?: "lower_third" | "centered" | "split_left" | "split_right" | "clean";
  /** portrait_card */
  portraitUrl?: string;
  personName?: string;
  personRole?: string;
  quote?: string;
  portraitSide?: "left" | "right";
  /**
   * Controls how portraitUrl fills the portrait_card frame:
   * - "auto" (default): uses crisp full-bleed "cover" for normal photos (JPG & opaque PNG),
   *   and switches to "contain" + blurred backdrop ONLY for genuine transparent PNG cutouts.
   * - "cover": always fills the frame cleanly (zero top/bottom blur bars).
   * - "contain": always preserves full-body/cutout framing anchored to bottom with soft blurred backdrop.
   */
  portraitFit?: "cover" | "contain" | "auto";
  /** Optional CSS object-position when portrait_card renders in "cover" mode (default: "50% 18%") */
  portraitPosition?: string;
  /** Auto-populated by the server after inspecting local PNG alpha channel (true only for real transparent cutouts) */
  portraitHasAlpha?: boolean;
  bullets?: string[];
  /** stat_callout */
  statValue?: string;
  statNumber?: number;
  statPrefix?: string;
  statSuffix?: string;
  statLabel?: string;
  deltaLabel?: string;
  deltaPositive?: boolean;
  /** quote_highlight / news_clipping */
  highlightText?: string;
  author?: string;
  publication?: string;
  /** chart_reveal */
  chartType?: "bar" | "line" | "donut";
  barData?: BarChartItem[];
  lineData?: LineChartPoint[];
  donutData?: DonutSegment[];
  chartUnit?: string;
  donutCenterValue?: string;
  donutCenterLabel?: string;
  /** timeline_bar */
  steps?: Array<{ title: string; subtitle?: string; badge?: string }>;
  /** split_compare */
  leftTitle?: string;
  leftTag?: string;
  leftItems?: string[];
  leftColor?: string;
  rightTitle?: string;
  rightTag?: string;
  rightItems?: string[];
  rightColor?: string;
  /** ranking_list */
  items?: Array<{
    rank?: string | number;
    title: string;
    subtitle?: string;
    value?: string;
    highlight?: boolean;
  }>;
  /** media_callout */
  mediaUrl?: string;
  mediaCaption?: string;
  callouts?: Array<{ title: string; detail?: string; badge?: string }>;
  /** outro_cta */
  ctaText?: string;
  channelName?: string;
  /** custom_tsx escape hatch */
  customKey?: string;
  customProps?: Record<string, unknown>;
}

export interface YouTubeVideoSpec {
  id: string;
  title?: string;
  fps?: number;
  width?: number;
  height?: number;
  theme?: YouTubeThemeOverrides;
  audio?: YouTubeAudioConfig;
  brollPool?: YouTubeBrollItem[];
  scenes: YouTubeSceneSpec[];
  captions?: YouTubeCaptionItem[];
  showCaptions?: boolean;
  showProgressBar?: boolean;
  channelWatermark?: string;
}

export interface CustomSceneRendererProps {
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
}

export type CustomSceneRendererMap = Record<string, React.FC<CustomSceneRendererProps>>;

interface ResolvedFonts {
  title: string;
  body: string;
  mono: string;
}

// ============================================================================
// LAYER 1 INFRASTRUCTURE: MEDIA DETECTION, ANTI-REPEAT B-ROLL, KEN BURNS
// ============================================================================

const CLAMP = {
  extrapolateLeft: "clamp" as const,
  extrapolateRight: "clamp" as const,
};

function isVideoUrl(url: string, explicitType?: "video" | "image"): boolean {
  if (explicitType === "video") return true;
  if (explicitType === "image") return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url);
}

interface AllocatedShot {
  url: string;
  mediaType: "video" | "image";
  playbackRate: number;
  fromFrame: number;
  durationInFrames: number;
  kenBurnsDir: number;
  /** When a video clip is much shorter than the shot even at 0.62x slow-mo, wrap in <Loop> of this length so it NEVER freezes! */
  loopDurationInFrames?: number;
}

function hashSceneKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministic, scene-isolated anti-repetition B-roll allocator across the entire video.
 * - If a scene specifies explicit `brollUrls`, ONLY those URLs are used (in exact order starting at index 0),
 *   never mixed with `brollPool`, and never shifting the pool allocation of any other scene.
 * - If a scene relies on `brollPool` / `brollTags`, its starting slot is derived deterministically from its
 *   own `scene.id` hash (with anti-repetition against the previous shot), so editing or inserting one scene
 *   never reshuffles stock clips across the rest of the video.
 */
export function buildGlobalShotPlan(
  scenes: YouTubeSceneSpec[],
  pool: YouTubeBrollItem[],
  defaultCutPaceSec: number,
  fps: number,
): Map<string, AllocatedShot[]> {
  const result = new Map<string, AllocatedShot[]>();
  let lastUsedUrl = "";

  for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
    const scene = scenes[sIdx];
    const sceneKey = scene.id || `scene_${sIdx}`;
    const totalFrames = Math.max(15, Math.round(scene.durationInFrames ?? (scene.durationSec ?? 5) * fps));
    const paceSec = Math.max(1.5, scene.cutPaceSec ?? defaultCutPaceSec);
    const paceFrames = Math.max(30, Math.round(paceSec * fps));

    // 1) Explicit per-scene brollUrls are 100% isolated from brollPool!
    const explicitItems: YouTubeBrollItem[] = (scene.brollUrls || [])
      .filter(Boolean)
      .map((url) => ({ url, mediaType: isVideoUrl(url) ? "video" : "image" }));
    const isExplicit = explicitItems.length > 0;

    let candidatePool: YouTubeBrollItem[];
    if (isExplicit) {
      candidatePool = explicitItems;
    } else {
      const sceneTags = (scene.brollTags || []).map((t) => t.toLowerCase().trim()).filter(Boolean);
      const matchedPool =
        sceneTags.length > 0
          ? pool.filter((item) =>
              (item.tags || []).some((tag) =>
                sceneTags.some((st) => tag.toLowerCase().includes(st) || st.includes(tag.toLowerCase())),
              ),
            )
          : [];
      candidatePool = matchedPool.length > 0 ? [...matchedPool, ...pool] : [...pool];
    }

    // Deduplicate preserving priority order
    const seen = new Set<string>();
    const candidates: YouTubeBrollItem[] = [];
    for (const item of candidatePool) {
      if (!item?.url || seen.has(item.url)) continue;
      seen.add(item.url);
      candidates.push(item);
    }

    if (candidates.length === 0) {
      result.set(sceneKey, []);
      continue;
    }

    // CRITICAL: If this scene only has 1 available video/image candidate, NEVER slice it into multiple
    // <Sequence> chunks — play that single clip smoothly for the entire scene without restarting at 0:00!
    const rawNumShots =
      candidates.length <= 1 ? 1 : Math.max(1, Math.ceil(totalFrames / paceFrames));
    const minTailFrames = Math.round(1.5 * fps);
    const shots: AllocatedShot[] = [];
    let offset = 0;

    // Explicit brollUrls ALWAYS start at index 0 in exact order; pool scenes use their own scene.id hash
    // so changing or inserting one scene never causes a domino reshuffle across later scenes!
    const sceneHash = hashSceneKey(sceneKey);
    const baseOffset = isExplicit ? 0 : sceneHash % candidates.length;

    for (let k = 0; k < rawNumShots; k++) {
      const remaining = totalFrames - offset;
      if (remaining <= 0) break;
      const isLast = k === rawNumShots - 1 || remaining - paceFrames < minTailFrames;
      const shotDur = isLast ? remaining : Math.min(paceFrames, remaining);

      let chosen = candidates[(baseOffset + k) % candidates.length];
      if (!isExplicit && candidates.length > 1 && chosen.url === lastUsedUrl) {
        chosen = candidates[(baseOffset + k + 1) % candidates.length];
      } else if (isExplicit && k > 0 && candidates.length > 1 && chosen.url === lastUsedUrl) {
        chosen = candidates[(baseOffset + k + 1) % candidates.length];
      }
      lastUsedUrl = chosen.url;

      const shotMediaType = isVideoUrl(chosen.url, chosen.mediaType) ? "video" : "image";
      let resolvedRate = chosen.playbackRate ?? 1;
      let loopDurationInFrames: number | undefined;

      // ANTI-FREEZE B-ROLL DURATION MATCHER:
      // <OffthreadVideo> freezes on its final frame if the clip ends before `shotDur`.
      // Using real ffprobe clip duration:
      // 1) Up to ~38% shorter -> silky cinematic slow-motion (0.62x..0.99x) reaching the exact last frame with 0 freeze & 0 jump!
      // 2) Much shorter (<0.62x) -> gentle 0.78x slow-mo wrapped in <Loop> so it NEVER freezes!
      if (shotMediaType === "video") {
        const clipDurSec = scene.brollClipDurationsSec?.[chosen.url] ?? chosen.durationSec;
        const shotDurSec = shotDur / Math.max(1, fps);
        if (typeof clipDurSec === "number" && Number.isFinite(clipDurSec) && clipDurSec > 0.4) {
          const usableClipSec = Math.max(0.35, clipDurSec - 0.12);
          if (usableClipSec / resolvedRate < shotDurSec) {
            const neededRate = usableClipSec / shotDurSec;
            if (neededRate >= 0.62) {
              resolvedRate = Number(Math.max(0.62, Math.min(1, neededRate)).toFixed(3));
            } else {
              resolvedRate = 0.78;
              const loopFrames = Math.max(24, Math.floor((usableClipSec / resolvedRate) * fps));
              if (loopFrames < shotDur) {
                loopDurationInFrames = loopFrames;
              }
            }
          }
        }
      }

      shots.push({
        url: chosen.url,
        mediaType: shotMediaType,
        playbackRate: resolvedRate,
        fromFrame: offset,
        durationInFrames: shotDur,
        kenBurnsDir: (sceneHash + k) % 4,
        ...(loopDurationInFrames ? { loopDurationInFrames } : {}),
      });
      offset += shotDur;
      if (isLast) break;
    }

    result.set(sceneKey, shots);
  }

  return result;
}

const AtmosphericBackdrop: React.FC<{
  theme: YouTubeThemeTokens;
  accent?: string;
  shots?: AllocatedShot[];
  overlayOpacity?: number;
}> = ({ theme, accent, shots = [], overlayOpacity }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const ac = accent || theme.accent;
  const dim = overlayOpacity ?? (theme.isLight ? 0.82 : 0.62);

  return (
    <AbsoluteFill data-layout-ignore="true" style={{ backgroundColor: theme.bg, overflow: "hidden" }}>
      {/* Subtle animated atmospheric gradient base */}
      <AbsoluteFill
        style={{
          background: theme.isLight
            ? `radial-gradient(circle at 20% 20%, ${ac}1a 0%, transparent 55%), linear-gradient(145deg, ${theme.bg} 0%, ${theme.bgSecondary} 100%)`
            : `radial-gradient(circle at 18% 22%, ${ac}28 0%, transparent 50%), radial-gradient(circle at 85% 80%, ${theme.accentSecondary}22 0%, transparent 52%), linear-gradient(155deg, ${theme.bg} 0%, ${theme.bgSecondary} 100%)`,
        }}
      />

      {/* Auto-rotated B-roll video/photo sequence */}
      {shots.map((shot, idx) => (
        <Sequence
          key={`${idx}-${shot.url}`}
          from={shot.fromFrame}
          durationInFrames={shot.durationInFrames}
          layout="none"
        >
          <BrollShotLayer shot={shot} />
        </Sequence>
      ))}

      {/* Readability gradient veil over B-roll */}
      {shots.length > 0 && (
        <AbsoluteFill
          style={{
            background: theme.isLight
              ? `linear-gradient(180deg, rgba(248,250,252,${Math.min(0.92, dim)}) 0%, rgba(245,241,230,${Math.min(0.95, dim + 0.08)}) 100%)`
              : `linear-gradient(180deg, rgba(7,10,18,${Math.max(0.22, dim - 0.14)}) 0%, rgba(7,10,18,${Math.min(0.92, dim + 0.14)}) 100%)`,
          }}
        />
      )}

      {/* Subtle cinematic vignette */}
      {theme.vignette > 0 && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse at center, transparent 48%, rgba(0,0,0,${theme.vignette}) 100%)`,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Subtle animated scan/light drift */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.06,
          background: `linear-gradient(${interpolate(frame, [0, Math.max(1, durationInFrames)], [110, 145], CLAMP)}deg, transparent 35%, ${ac} 50%, transparent 65%)`,
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

const BrollShotLayer: React.FC<{ shot: AllocatedShot }> = ({ shot }) => {
  const frame = useCurrentFrame();
  const dur = Math.max(1, shot.durationInFrames);
  const progress = interpolate(frame, [0, dur], [0, 1], {
    ...CLAMP,
    easing: Easing.inOut(Easing.sin),
  });

  const scale =
    shot.kenBurnsDir % 2 === 0
      ? interpolate(progress, [0, 1], [1.02, 1.11], CLAMP)
      : interpolate(progress, [0, 1], [1.11, 1.02], CLAMP);
  const tx =
    shot.kenBurnsDir === 0
      ? interpolate(progress, [0, 1], [-12, 12], CLAMP)
      : shot.kenBurnsDir === 1
        ? interpolate(progress, [0, 1], [12, -12], CLAMP)
        : 0;
  const ty =
    shot.kenBurnsDir === 2
      ? interpolate(progress, [0, 1], [-10, 10], CLAMP)
      : shot.kenBurnsDir === 3
        ? interpolate(progress, [0, 1], [10, -10], CLAMP)
        : 0;

  if (shot.mediaType === "video") {
    const videoEl = (
      <OffthreadVideo
        src={shot.url}
        muted
        playbackRate={shot.playbackRate}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${1 + (scale - 1) * 0.45})`,
        }}
      />
    );
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        {shot.loopDurationInFrames && shot.loopDurationInFrames < shot.durationInFrames ? (
          <Loop durationInFrames={shot.loopDurationInFrames} layout="none">
            {videoEl}
          </Loop>
        ) : (
          videoEl
        )}
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img
        src={shot.url}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
        }}
      />
    </AbsoluteFill>
  );
};

// ============================================================================
// SHARED UI BUILDING BLOCKS
// ============================================================================

const EyebrowPill: React.FC<{
  label?: string;
  accent: string;
  fonts: ResolvedFonts;
  isLight: boolean;
}> = ({ label, accent, fonts, isLight }) => {
  if (!label) return null;
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 22px",
        borderRadius: 999,
        backgroundColor: isLight ? `${accent}18` : `${accent}24`,
        border: `1.5px solid ${accent}88`,
        color: isLight ? accent : "#ffffff",
        fontFamily: fonts.mono,
        fontSize: 20,
        fontWeight: 700,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        alignSelf: "flex-start",
      }}
    >
      <span
        style={{
          width: 9,
          height: 9,
          borderRadius: 999,
          backgroundColor: accent,
          display: "inline-block",
        }}
      />
      <span>{label}</span>
    </div>
  );
};

function useEnterSpring(delayFrames = 0): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 18, stiffness: 120, mass: 0.9 },
  });
}

// ============================================================================
// LAYER 3: 12 UNIVERSAL MODULAR SCENE RENDERERS + CUSTOM_TSX
// ============================================================================

const HeroOpeningScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(2);
  const s2 = useEnterSpring(10);
  const s3 = useEnterSpring(18);
  const padX = isVertical ? 72 : 120;

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.66} />
      <AbsoluteFill
        style={{
          padding: `${isVertical ? 140 : 96}px ${padX}px`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "flex-start",
          gap: 26,
        }}
      >
        <div style={{ opacity: s1, transform: `translateY(${interpolate(s1, [0, 1], [24, 0])}px)` }}>
          <EyebrowPill label={scene.eyebrow || scene.badge} accent={ac} fonts={fonts} isLight={theme.isLight} />
        </div>

        {scene.statValue ? (
          <div
            style={{
              fontFamily: fonts.title,
              fontSize: isVertical ? 124 : 152,
              fontWeight: 900,
              lineHeight: 0.95,
              color: ac,
              letterSpacing: "-0.03em",
              opacity: s1,
              transform: `scale(${interpolate(s1, [0, 1], [0.9, 1])})`,
              transformOrigin: "left center",
            }}
          >
            {scene.statValue}
          </div>
        ) : null}

        <div
          style={{
            fontFamily: fonts.title,
            fontSize: isVertical ? 74 : 88,
            fontWeight: 900,
            lineHeight: 1.06,
            color: theme.text,
            maxWidth: isVertical ? "100%" : "82%",
            letterSpacing: "-0.02em",
            opacity: s2,
            transform: `translateY(${interpolate(s2, [0, 1], [32, 0])}px)`,
          }}
        >
          {scene.title || "Título Principal"}
        </div>

        <div
          style={{
            width: `${interpolate(s2, [0, 1], [0, 160])}px`,
            height: 6,
            borderRadius: 99,
            backgroundColor: ac,
          }}
        />

        {scene.subtitle ? (
          <div
            style={{
              fontFamily: fonts.body,
              fontSize: isVertical ? 34 : 36,
              fontWeight: 500,
              lineHeight: 1.38,
              color: theme.muted,
              maxWidth: isVertical ? "100%" : "72%",
              opacity: s3,
              transform: `translateY(${interpolate(s3, [0, 1], [24, 0])}px)`,
            }}
          >
            {scene.subtitle}
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const ChapterCardScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(2);
  const s2 = useEnterSpring(10);

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.78} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "120px 68px" : "96px 140px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 28,
        }}
      >
        {(scene.badge || scene.eyebrow) && (
          <div
            style={{
              padding: "12px 28px",
              borderRadius: 999,
              backgroundColor: ac,
              color: theme.isLight ? "#ffffff" : "#090d16",
              fontFamily: fonts.mono,
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              opacity: s1,
              transform: `scale(${interpolate(s1, [0, 1], [0.85, 1])})`,
            }}
          >
            {scene.badge || scene.eyebrow}
          </div>
        )}

        <div
          style={{
            fontFamily: fonts.title,
            fontSize: isVertical ? 76 : 92,
            fontWeight: 900,
            lineHeight: 1.08,
            color: theme.text,
            maxWidth: "88%",
            letterSpacing: "-0.02em",
            opacity: s2,
            transform: `translateY(${interpolate(s2, [0, 1], [34, 0])}px)`,
          }}
        >
          {scene.title || "Capítulo"}
        </div>

        <div
          style={{
            width: `${interpolate(s2, [0, 1], [0, 220])}px`,
            height: 5,
            borderRadius: 99,
            backgroundColor: ac,
          }}
        />

        {scene.subtitle && (
          <div
            style={{
              fontFamily: fonts.body,
              fontSize: isVertical ? 32 : 34,
              lineHeight: 1.42,
              color: theme.muted,
              maxWidth: "74%",
              opacity: s2,
            }}
          >
            {scene.subtitle}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const BrollEditorialScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const layout = scene.layout || (scene.title ? "lower_third" : "clean");
  const s1 = useEnterSpring(4);

  const hasText = Boolean(scene.title || scene.subtitle || scene.eyebrow);

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop
        theme={theme}
        accent={ac}
        shots={shots}
        overlayOpacity={scene.overlayOpacity ?? (layout === "clean" ? 0.16 : 0.42)}
      />

      {hasText && layout !== "clean" && (
        <AbsoluteFill
          style={{
            padding: isVertical ? "120px 64px 180px" : "96px 120px 118px",
            display: "flex",
            flexDirection: "column",
            justifyContent: layout === "centered" ? "center" : "flex-end",
            alignItems: layout === "centered" ? "center" : "flex-start",
            textAlign: layout === "centered" ? "center" : "left",
          }}
        >
          <div
            style={{
              maxWidth: layout === "centered" ? "84%" : isVertical ? "100%" : "68%",
              padding: "30px 38px",
              borderRadius: 24,
              backgroundColor: theme.surface,
              border: `1.5px solid ${theme.surfaceBorder}`,
              borderLeft: layout === "centered" ? `1.5px solid ${theme.surfaceBorder}` : `7px solid ${ac}`,
              boxShadow: "0 24px 60px rgba(0,0,0,0.38)",
              display: "flex",
              flexDirection: "column",
              gap: 14,
              opacity: s1,
              transform: `translateY(${interpolate(s1, [0, 1], [34, 0])}px)`,
            }}
          >
            {(scene.eyebrow || scene.badge) && (
              <div
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 19,
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: ac,
                }}
              >
                {scene.eyebrow || scene.badge}
              </div>
            )}
            {scene.title && (
              <div
                style={{
                  fontFamily: fonts.title,
                  fontSize: isVertical ? 52 : 56,
                  fontWeight: 800,
                  lineHeight: 1.12,
                  color: theme.text,
                }}
              >
                {scene.title}
              </div>
            )}
            {scene.subtitle && (
              <div
                style={{
                  fontFamily: fonts.body,
                  fontSize: isVertical ? 28 : 28,
                  lineHeight: 1.38,
                  color: theme.muted,
                }}
              >
                {scene.subtitle}
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

/**
 * Portrait Card with smart framing:
 * - Normal photos (JPG & opaque PNG) or portraitFit: "cover" -> full-bleed objectFit: "cover" (zero blurred bars).
 * - Genuine transparent PNG cutouts (portraitHasAlpha or /media/cutouts/) or portraitFit: "contain"
 *   -> full-shoulders objectFit: "contain" anchored to bottom + blurred atmospheric backdrop.
 */
const PortraitCardScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const side = scene.portraitSide || "left";
  const s1 = useEnterSpring(2);
  const s2 = useEnterSpring(5);
  const looksLikeCutoutUrl = Boolean(
    scene.portraitUrl &&
      /\.png(\?.*)?$/i.test(scene.portraitUrl) &&
      (/\/media\/cutouts\//i.test(scene.portraitUrl) ||
        /(?:^|[/_-])(cutout|nobg|rembg|transparent|isolated|matte|alpha)[._-]/i.test(scene.portraitUrl)),
  );
  const useContainBackdrop =
    scene.portraitFit === "contain" ||
    (scene.portraitFit !== "cover" &&
      (scene.portraitHasAlpha === true || (scene.portraitHasAlpha !== false && looksLikeCutoutUrl)));

  const portraitBlock = (
    <div
      style={{
        flex: isVertical ? "0 0 46%" : "0 0 44%",
        height: isVertical ? 600 : useContainBackdrop ? "100%" : 640,
        alignSelf: "center",
        borderRadius: 26,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        backgroundColor: theme.bgSecondary,
        border: `2px solid ${ac}66`,
        boxShadow: "0 28px 65px rgba(0,0,0,0.45)",
        opacity: s1,
        transform: `scale(${interpolate(s1, [0, 1], [0.94, 1])})`,
      }}
    >
      <div
        style={{
          flex: 1,
          minHeight: 0,
          position: "relative",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {scene.portraitUrl ? (
          useContainBackdrop ? (
            <>
              <Img
                data-layout-ignore="true"
                src={scene.portraitUrl}
                style={{
                  position: "absolute",
                  inset: -24,
                  width: "calc(100% + 48px)",
                  height: "calc(100% + 48px)",
                  objectFit: "cover",
                  filter: "blur(26px) brightness(0.45) saturate(1.15)",
                }}
              />
              <Img
                src={scene.portraitUrl}
                style={{
                  position: "relative",
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  objectPosition: "center bottom",
                }}
              />
            </>
          ) : (
            <Img
              src={scene.portraitUrl}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: scene.portraitPosition || "50% 18%",
              }}
            />
          )
        ) : (
          <div
            style={{
              fontFamily: fonts.title,
              fontSize: 72,
              fontWeight: 900,
              color: ac,
            }}
          >
            {(scene.personName || scene.title || "P").slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>

      {/* Name bar in clean flex flow below portrait (zero overlap!) */}
      {scene.personName && (
        <div
          style={{
            padding: "16px 24px",
            backgroundColor: "rgba(9, 13, 22, 0.92)",
            borderTop: `1.5px solid ${ac}55`,
            display: "flex",
            flexDirection: "column",
            gap: 4,
            flexShrink: 0,
          }}
        >
          <div style={{ fontFamily: fonts.title, fontSize: 28, fontWeight: 800, color: "#ffffff" }}>
            {scene.personName}
          </div>
          {scene.personRole && (
            <div style={{ fontFamily: fonts.mono, fontSize: 17, fontWeight: 600, color: ac }}>
              {scene.personRole}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const textBlock = (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 24,
        minWidth: 0,
        opacity: s2,
        transform: `translateY(${interpolate(s2, [0, 1], [28, 0])}px)`,
      }}
    >
      <EyebrowPill label={scene.eyebrow || scene.badge} accent={ac} fonts={fonts} isLight={theme.isLight} />
      {scene.title && (
        <div
          style={{
            fontFamily: fonts.title,
            fontSize: isVertical ? 54 : 62,
            fontWeight: 900,
            lineHeight: 1.08,
            color: theme.text,
          }}
        >
          {scene.title}
        </div>
      )}
      {scene.quote && (
        <div
          style={{
            padding: "24px 28px",
            borderRadius: 20,
            backgroundColor: theme.surface,
            borderLeft: `6px solid ${ac}`,
            fontFamily: fonts.body,
            fontSize: isVertical ? 30 : 32,
            fontStyle: "italic",
            lineHeight: 1.4,
            color: theme.text,
          }}
        >
          “{scene.quote}”
        </div>
      )}
      {scene.subtitle && !scene.quote && (
        <div style={{ fontFamily: fonts.body, fontSize: 30, lineHeight: 1.42, color: theme.muted }}>
          {scene.subtitle}
        </div>
      )}
      {scene.bullets && scene.bullets.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {scene.bullets.slice(0, 4).map((b, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 14,
                fontFamily: fonts.body,
                fontSize: 26,
                lineHeight: 1.35,
                color: theme.text,
              }}
            >
              <span
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 999,
                  backgroundColor: ac,
                  marginTop: 12,
                  flexShrink: 0,
                }}
              />
              <span>{b}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.78} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "120px 60px 150px" : "98px 116px 104px",
          display: "flex",
          flexDirection: isVertical ? "column" : side === "right" ? "row-reverse" : "row",
          alignItems: "stretch",
          gap: isVertical ? 36 : 56,
        }}
      >
        {portraitBlock}
        {textBlock}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const StatCalloutScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(4);
  const s2 = useEnterSpring(14);

  const countProgress = interpolate(frame, [6, Math.max(24, Math.round(fps * 1.1))], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const displayStat =
    typeof scene.statNumber === "number"
      ? `${scene.statPrefix || ""}${Math.round(scene.statNumber * countProgress).toLocaleString("en-US")}${scene.statSuffix || ""}`
      : scene.statValue || "100%";

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.72} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "120px 56px" : "88px 120px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: isVertical ? 960 : 1260,
            padding: isVertical ? "56px 42px" : "64px 76px",
            borderRadius: 34,
            backgroundColor: theme.surface,
            border: `2px solid ${ac}66`,
            boxShadow: "0 30px 80px rgba(0,0,0,0.46)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 24,
            opacity: s1,
            transform: `scale(${interpolate(s1, [0, 1], [0.92, 1])})`,
          }}
        >
          {(scene.eyebrow || scene.badge) && (
            <div
              style={{
                fontFamily: fonts.mono,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: ac,
              }}
            >
              {scene.eyebrow || scene.badge}
            </div>
          )}

          <div
            style={{
              fontFamily: fonts.title,
              fontSize: isVertical ? 124 : 164,
              fontWeight: 900,
              lineHeight: 0.96,
              color: ac,
              letterSpacing: "-0.03em",
            }}
          >
            {displayStat}
          </div>

          {scene.deltaLabel && (
            <div
              style={{
                padding: "10px 24px",
                borderRadius: 999,
                backgroundColor: scene.deltaPositive === false ? "rgba(239,68,68,0.18)" : "rgba(16,185,129,0.18)",
                border: `1.5px solid ${scene.deltaPositive === false ? "#ef4444" : "#10b981"}`,
                color: scene.deltaPositive === false ? "#f87171" : "#34d399",
                fontFamily: fonts.mono,
                fontSize: 24,
                fontWeight: 800,
                opacity: s2,
              }}
            >
              {scene.deltaLabel}
            </div>
          )}

          <div
            style={{
              fontFamily: fonts.title,
              fontSize: isVertical ? 46 : 52,
              fontWeight: 800,
              lineHeight: 1.15,
              color: theme.text,
              maxWidth: "88%",
              opacity: s2,
            }}
          >
            {scene.statLabel || scene.title}
          </div>

          {scene.subtitle && (
            <div
              style={{
                fontFamily: fonts.body,
                fontSize: 28,
                lineHeight: 1.4,
                color: theme.muted,
                maxWidth: "82%",
                opacity: s2,
              }}
            >
              {scene.subtitle}
            </div>
          )}

          {scene.source && (
            <div style={{ fontFamily: fonts.mono, fontSize: 18, color: theme.muted, marginTop: 8 }}>
              Fuente: {scene.source}
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const QuoteOrNewsScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(4);
  const highlightSweep = interpolate(frame, [16, Math.max(36, Math.round(fps * 1.2))], [0, 100], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  const mainText = scene.quote || scene.body || scene.title || "";
  const hl = scene.highlightText?.trim();
  const isNews = scene.type === "news_clipping";

  const renderHighlightedText = () => {
    if (!hl || !mainText.toLowerCase().includes(hl.toLowerCase())) {
      return <span>{mainText}</span>;
    }
    const idx = mainText.toLowerCase().indexOf(hl.toLowerCase());
    const before = mainText.slice(0, idx);
    const match = mainText.slice(idx, idx + hl.length);
    const after = mainText.slice(idx + hl.length);
    return (
      <>
        <span>{before}</span>
        <span
          style={{
            backgroundImage: `linear-gradient(90deg, ${theme.highlightBg} ${highlightSweep}%, transparent ${highlightSweep}%)`,
            color: highlightSweep > 35 ? theme.highlightText : isNews ? "#141413" : theme.text,
            padding: "2px 10px",
            borderRadius: 6,
            boxDecorationBreak: "clone",
          }}
        >
          {match}
        </span>
        <span>{after}</span>
      </>
    );
  };

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.74} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "120px 52px" : "88px 130px",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: isVertical ? 960 : 1360,
            padding: isVertical ? "48px 40px" : "56px 72px",
            borderRadius: isNews ? 14 : 30,
            backgroundColor: isNews ? "#faf6ed" : theme.surface,
            color: isNews ? "#18181b" : theme.text,
            border: isNews ? "2px solid #d6cbb8" : `2px solid ${ac}55`,
            boxShadow: "0 32px 80px rgba(0,0,0,0.48)",
            display: "flex",
            flexDirection: "column",
            gap: 24,
            opacity: s1,
            transform: `translateY(${interpolate(s1, [0, 1], [36, 0])}px) rotate(${isNews ? interpolate(s1, [0, 1], [-1.8, -0.6]) : 0}deg)`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: `2px solid ${isNews ? "#18181b22" : theme.surfaceBorder}`,
              paddingBottom: 16,
              gap: 16,
            }}
          >
            <div
              style={{
                fontFamily: fonts.mono,
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: isNews ? "#b91c1c" : ac,
              }}
            >
              {scene.publication || scene.source || scene.eyebrow || (isNews ? "ARCHIVO DE PRENSA" : "CITA DESTACADA")}
            </div>
            {scene.dateLabel && (
              <div style={{ fontFamily: fonts.mono, fontSize: 20, color: isNews ? "#52525b" : theme.muted }}>
                {scene.dateLabel}
              </div>
            )}
          </div>

          {isNews && scene.title && scene.body && (
            <div
              style={{
                fontFamily: fonts.title,
                fontSize: isVertical ? 46 : 54,
                fontWeight: 900,
                lineHeight: 1.12,
                color: "#111827",
              }}
            >
              {scene.title}
            </div>
          )}

          <div
            style={{
              fontFamily: isNews ? fonts.body : fonts.title,
              fontSize: isVertical ? 38 : isNews ? 38 : 48,
              fontWeight: isNews ? 600 : 700,
              lineHeight: 1.38,
              color: isNews ? "#1f2937" : theme.text,
            }}
          >
            {renderHighlightedText()}
          </div>

          {(scene.author || scene.subtitle) && (
            <div
              style={{
                fontFamily: fonts.body,
                fontSize: 24,
                fontWeight: 600,
                color: isNews ? "#52525b" : theme.muted,
                marginTop: 4,
              }}
            >
              — {scene.author || scene.subtitle}
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const ChartRevealScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(4);
  const chartType = scene.chartType || (scene.lineData ? "line" : scene.donutData ? "donut" : "bar");
  const chartW = isVertical ? 900 : 1240;
  const chartH = isVertical ? 560 : 480;

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.82} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "110px 56px 140px" : "76px 110px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: 28,
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: chartW,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            opacity: s1,
          }}
        >
          <EyebrowPill label={scene.eyebrow || scene.badge} accent={ac} fonts={fonts} isLight={theme.isLight} />
          {scene.title && (
            <div
              style={{
                fontFamily: fonts.title,
                fontSize: isVertical ? 52 : 58,
                fontWeight: 900,
                lineHeight: 1.1,
                color: theme.text,
              }}
            >
              {scene.title}
            </div>
          )}
          {scene.subtitle && (
            <div style={{ fontFamily: fonts.body, fontSize: 26, color: theme.muted }}>{scene.subtitle}</div>
          )}
        </div>

        <div style={{ opacity: s1, transform: `scale(${interpolate(s1, [0, 1], [0.95, 1])})` }}>
          {chartType === "line" && scene.lineData && scene.lineData.length > 0 ? (
            <AnimatedLineChart
              data={scene.lineData}
              width={chartW}
              height={chartH}
              accentColor={ac}
              textColor="#f8fafc"
              unit={scene.chartUnit || ""}
              delayFrames={8}
            />
          ) : chartType === "donut" && scene.donutData && scene.donutData.length > 0 ? (
            <div
              style={{
                width: chartW,
                padding: "36px 48px",
                borderRadius: 28,
                backgroundColor: "rgba(15, 23, 42, 0.78)",
                border: `1.5px solid ${ac}44`,
                display: "flex",
                flexDirection: isVertical ? "column" : "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 56,
              }}
            >
              <AnimatedDonutChart
                data={scene.donutData}
                size={isVertical ? 360 : 380}
                centerValue={scene.donutCenterValue}
                centerLabel={scene.donutCenterLabel}
                textColor="#f8fafc"
                delayFrames={8}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                {scene.donutData.map((seg, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 6,
                        backgroundColor: seg.color,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontFamily: fonts.body, fontSize: 26, fontWeight: 700, color: "#f8fafc" }}>
                      {seg.label}
                    </span>
                    <span style={{ fontFamily: fonts.mono, fontSize: 24, color: "#94a3b8" }}>
                      {seg.value}
                      {scene.chartUnit || ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <AnimatedBarChart
              data={
                scene.barData && scene.barData.length > 0
                  ? scene.barData
                  : [
                      { label: "A", value: 40 },
                      { label: "B", value: 75, highlight: true },
                      { label: "C", value: 95 },
                    ]
              }
              width={chartW}
              height={chartH}
              accentColor={ac}
              textColor="#f8fafc"
              unit={scene.chartUnit || ""}
              delayFrames={8}
            />
          )}
        </div>

        {scene.source && (
          <div style={{ fontFamily: fonts.mono, fontSize: 18, color: theme.muted }}>
            Fuente: {scene.source}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const TimelineBarScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(4);
  const steps = scene.steps || [];

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.8} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "110px 56px 140px" : "80px 110px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: 32,
        }}
      >
        <div style={{ width: "100%", maxWidth: 1240, display: "flex", flexDirection: "column", gap: 12, opacity: s1 }}>
          <EyebrowPill label={scene.eyebrow || scene.badge} accent={ac} fonts={fonts} isLight={theme.isLight} />
          {scene.title && (
            <div style={{ fontFamily: fonts.title, fontSize: isVertical ? 52 : 60, fontWeight: 900, color: theme.text }}>
              {scene.title}
            </div>
          )}
        </div>

        <div
          style={{
            width: "100%",
            maxWidth: 1240,
            padding: "28px 34px",
            borderRadius: 28,
            backgroundColor: theme.isLight ? "rgba(15, 23, 42, 0.9)" : theme.surface,
            border: `1.5px solid ${ac}44`,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <TimelineSteps steps={steps.slice(0, 5)} accentColor={ac} textColor="#f8fafc" delayFrames={8} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const SplitCompareScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const leftColor = scene.leftColor || "#ef4444";
  const rightColor = scene.rightColor || "#10b981";
  const s1 = useEnterSpring(4);
  const s2 = useEnterSpring(12);

  const renderCard = (
    title: string,
    tag: string | undefined,
    items: string[],
    color: string,
    anim: number,
  ) => (
    <div
      style={{
        flex: 1,
        padding: isVertical ? "34px 32px" : "42px 44px",
        borderRadius: 28,
        backgroundColor: theme.surface,
        border: `2px solid ${color}77`,
        boxShadow: "0 24px 60px rgba(0,0,0,0.36)",
        display: "flex",
        flexDirection: "column",
        gap: 20,
        opacity: anim,
        transform: `translateY(${interpolate(anim, [0, 1], [32, 0])}px)`,
      }}
    >
      {tag && (
        <div
          style={{
            fontFamily: fonts.mono,
            fontSize: 19,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color,
          }}
        >
          {tag}
        </div>
      )}
      <div style={{ fontFamily: fonts.title, fontSize: isVertical ? 42 : 46, fontWeight: 900, color: theme.text }}>
        {title}
      </div>
      <div style={{ width: 72, height: 5, borderRadius: 99, backgroundColor: color }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {items.slice(0, 5).map((item, idx) => (
          <div
            key={idx}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 14,
              fontFamily: fonts.body,
              fontSize: isVertical ? 26 : 27,
              lineHeight: 1.36,
              color: theme.text,
            }}
          >
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: 999,
                backgroundColor: color,
                marginTop: 12,
                flexShrink: 0,
              }}
            />
            <span>{item}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.8} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "100px 52px 130px" : "76px 96px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 32,
        }}
      >
        {scene.title && (
          <div
            style={{
              fontFamily: fonts.title,
              fontSize: isVertical ? 52 : 58,
              fontWeight: 900,
              color: theme.text,
              textAlign: "center",
              opacity: s1,
            }}
          >
            {scene.title}
          </div>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: isVertical ? "column" : "row",
            gap: 32,
            alignItems: "stretch",
          }}
        >
          {renderCard(scene.leftTitle || "Antes", scene.leftTag, scene.leftItems || [], leftColor, s1)}
          {renderCard(scene.rightTitle || "Después", scene.rightTag, scene.rightItems || [], rightColor, s2)}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const RankingListScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const items = scene.items || [];

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.8} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "105px 54px 130px" : "74px 116px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 24,
        }}
      >
        <EyebrowPill label={scene.eyebrow || scene.badge} accent={ac} fonts={fonts} isLight={theme.isLight} />
        {scene.title && (
          <div style={{ fontFamily: fonts.title, fontSize: isVertical ? 52 : 58, fontWeight: 900, color: theme.text }}>
            {scene.title}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {items.slice(0, 6).map((item, idx) => {
            const s = spring({
              frame: Math.max(0, frame - 6 - idx * 6),
              fps,
              config: { damping: 16, stiffness: 125 },
            });
            return (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 22,
                  padding: "20px 28px",
                  borderRadius: 20,
                  backgroundColor: item.highlight ? `${ac}26` : theme.surface,
                  border: `1.5px solid ${item.highlight ? ac : theme.surfaceBorder}`,
                  opacity: s,
                  transform: `translateX(${interpolate(s, [0, 1], [-36, 0])}px)`,
                }}
              >
                <div
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: 14,
                    backgroundColor: item.highlight ? ac : `${ac}26`,
                    color: item.highlight ? (theme.isLight ? "#ffffff" : "#090d16") : ac,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: fonts.mono,
                    fontSize: 26,
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  {item.rank ?? idx + 1}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: fonts.title, fontSize: 30, fontWeight: 800, color: theme.text }}>
                    {item.title}
                  </div>
                  {item.subtitle && (
                    <div style={{ fontFamily: fonts.body, fontSize: 22, color: theme.muted, marginTop: 4 }}>
                      {item.subtitle}
                    </div>
                  )}
                </div>
                {item.value && (
                  <div
                    style={{
                      fontFamily: fonts.mono,
                      fontSize: 28,
                      fontWeight: 800,
                      color: ac,
                      flexShrink: 0,
                    }}
                  >
                    {item.value}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const MediaCalloutScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(4);
  const s2 = useEnterSpring(12);
  const callouts = scene.callouts || [];

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.82} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "105px 52px 130px" : "74px 96px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 26,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10, opacity: s1 }}>
          <EyebrowPill label={scene.eyebrow || scene.badge} accent={ac} fonts={fonts} isLight={theme.isLight} />
          {scene.title && (
            <div style={{ fontFamily: fonts.title, fontSize: isVertical ? 48 : 54, fontWeight: 900, color: theme.text }}>
              {scene.title}
            </div>
          )}
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: isVertical ? "column" : "row",
            gap: 36,
            alignItems: "stretch",
          }}
        >
          {/* Media frame: objectFit contain so screenshots/products/diagrams are never cropped */}
          <div
            style={{
              flex: callouts.length > 0 ? 1.35 : 1,
              borderRadius: 24,
              backgroundColor: theme.surface,
              border: `2px solid ${theme.surfaceBorder}`,
              padding: 20,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              overflow: "hidden",
              opacity: s1,
              transform: `scale(${interpolate(s1, [0, 1], [0.95, 1])})`,
            }}
          >
            {scene.mediaUrl ? (
              <Img
                src={scene.mediaUrl}
                style={{
                  width: "100%",
                  height: "100%",
                  maxHeight: isVertical ? 680 : 660,
                  objectFit: "contain",
                  borderRadius: 14,
                }}
              />
            ) : (
              <div style={{ fontFamily: fonts.mono, fontSize: 24, color: theme.muted }}>Sin imagen asignada</div>
            )}
            {scene.mediaCaption && (
              <div style={{ fontFamily: fonts.mono, fontSize: 18, color: theme.muted, marginTop: 12 }}>
                {scene.mediaCaption}
              </div>
            )}
          </div>

          {callouts.length > 0 && (
            <div
              style={{
                flex: 0.9,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: 18,
                opacity: s2,
              }}
            >
              {callouts.slice(0, 4).map((c, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: "20px 24px",
                    borderRadius: 20,
                    backgroundColor: theme.surface,
                    borderLeft: `5px solid ${ac}`,
                    border: `1.5px solid ${theme.surfaceBorder}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ fontFamily: fonts.mono, fontSize: 16, fontWeight: 800, color: ac }}>
                    {c.badge || `PUNTO 0${idx + 1}`}
                  </div>
                  <div style={{ fontFamily: fonts.title, fontSize: 26, fontWeight: 800, color: theme.text }}>
                    {c.title}
                  </div>
                  {c.detail && (
                    <div style={{ fontFamily: fonts.body, fontSize: 21, lineHeight: 1.36, color: theme.muted }}>
                      {c.detail}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const OutroCtaScene: React.FC<{
  scene: YouTubeSceneSpec;
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
  shots: AllocatedShot[];
}> = ({ scene, theme, fonts, shots }) => {
  const { width, height } = useVideoConfig();
  const isVertical = height > width;
  const ac = scene.accentColor || theme.accent;
  const s1 = useEnterSpring(4);
  const s2 = useEnterSpring(14);

  return (
    <AbsoluteFill>
      <AtmosphericBackdrop theme={theme} accent={ac} shots={shots} overlayOpacity={scene.overlayOpacity ?? 0.78} />
      <AbsoluteFill
        style={{
          padding: isVertical ? "120px 60px" : "96px 140px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 30,
        }}
      >
        {scene.channelName && (
          <div
            style={{
              fontFamily: fonts.mono,
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: ac,
              opacity: s1,
            }}
          >
            {scene.channelName}
          </div>
        )}
        <div
          style={{
            fontFamily: fonts.title,
            fontSize: isVertical ? 68 : 82,
            fontWeight: 900,
            lineHeight: 1.08,
            color: theme.text,
            maxWidth: "85%",
            opacity: s1,
          }}
        >
          {scene.title || "Gracias por ver"}
        </div>
        {scene.subtitle && (
          <div
            style={{
              fontFamily: fonts.body,
              fontSize: 32,
              lineHeight: 1.4,
              color: theme.muted,
              maxWidth: "74%",
              opacity: s1,
            }}
          >
            {scene.subtitle}
          </div>
        )}
        {scene.ctaText && (
          <div
            style={{
              marginTop: 12,
              padding: "20px 44px",
              borderRadius: 999,
              backgroundColor: ac,
              color: theme.isLight ? "#ffffff" : "#090d16",
              fontFamily: fonts.title,
              fontSize: 30,
              fontWeight: 900,
              boxShadow: `0 18px 46px ${ac}55`,
              opacity: s2,
              transform: `scale(${interpolate(s2, [0, 1], [0.88, 1])})`,
            }}
          >
            {scene.ctaText}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ============================================================================
// CAPTION OVERLAY & CONTINUOUS AUDIO PIPELINE
// ============================================================================

const EditorialCaptionsOverlay: React.FC<{
  captions: YouTubeCaptionItem[];
  theme: YouTubeThemeTokens;
  fonts: ResolvedFonts;
}> = ({ captions, theme, fonts }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;
  const nowSec = frame / fps;

  const active = captions.find((c) => nowSec >= c.startSec && nowSec <= c.endSec);
  if (!active || !active.text?.trim()) return null;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: isVertical ? 140 : 54,
        paddingLeft: 64,
        paddingRight: 64,
      }}
    >
      <div
        style={{
          maxWidth: isVertical ? "92%" : "76%",
          padding: "14px 28px",
          borderRadius: 16,
          backgroundColor: "rgba(7, 10, 18, 0.84)",
          border: `1.5px solid ${theme.accent}66`,
          fontFamily: fonts.body,
          fontSize: isVertical ? 34 : 32,
          fontWeight: 700,
          lineHeight: 1.32,
          color: "#ffffff",
          textAlign: "center",
          boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
        }}
      >
        {active.text}
      </div>
    </AbsoluteFill>
  );
};

const MasterAudioTrack: React.FC<{ audio?: YouTubeAudioConfig }> = ({ audio }) => {
  const { fps, durationInFrames } = useVideoConfig();
  if (!audio) return null;

  const voiceVol = audio.voiceVolume ?? 1.0;
  // Steady constant background music bed (no jarring volume ducking/pumping when narrator speaks)
  const steadyMusicVol = audio.musicVolume ?? 0.15;

  // Precompute voice segment start/end frames using cumulative floating-point seconds
  // (EXACT same boundary math as normalizeAndComputeTimeline -> 0-frame cumulative drift across 20+ chapters!)
  const resolvedVoiceSegments: Array<{ url: string; from: number; dur: number; volume: number }> = [];
  if (audio.voiceSegments && audio.voiceSegments.length > 0) {
    let cursorSec = 0;
    for (const seg of audio.voiceSegments) {
      if (!seg?.url) continue;
      const startSec = typeof seg.startSec === "number" && Number.isFinite(seg.startSec) ? Math.max(0, seg.startSec) : cursorSec;
      const endSec = startSec + Math.max(0.1, seg.durationSec || 1);
      const from = Math.round(startSec * fps);
      const to = Math.round(endSec * fps);
      const dur = Math.max(1, to - from);
      resolvedVoiceSegments.push({
        url: seg.url,
        from,
        dur,
        volume: seg.volume ?? voiceVol,
      });
      cursorSec = endSec;
    }
  }

  return (
    <>
      {/* Continuous single voice track (never sliced with startFrom/endAt) */}
      {audio.voiceUrl ? <Audio src={audio.voiceUrl} volume={voiceVol} /> : null}

      {/* Sequential distinct voiceover files (e.g., from generate_voiceover_batch) */}
      {resolvedVoiceSegments.map((seg, idx) => (
        <Sequence key={`${idx}-${seg.url}`} from={seg.from} durationInFrames={seg.dur} layout="none">
          <Audio src={seg.url} volume={seg.volume} />
        </Sequence>
      ))}

      {/* Background music at a steady constant volume with smooth fade-in and fade-out */}
      {audio.musicUrl ? (
        <Audio
          src={audio.musicUrl}
          loop
          volume={(f) => {
            const fadeIn = interpolate(f, [0, Math.min(fps * 1.5, durationInFrames / 4)], [0, 1], CLAMP);
            const fadeOut = interpolate(
              f,
              [Math.max(1, durationInFrames - fps * 2), durationInFrames],
              [1, 0],
              CLAMP,
            );
            return steadyMusicVol * fadeIn * fadeOut;
          }}
        />
      ) : null}
    </>
  );
};

// ============================================================================
// MAIN MODULAR PLAYER: <YouTubeVideoPlayer />
// ============================================================================

export const YouTubeVideoPlayer: React.FC<{
  spec: YouTubeVideoSpec;
  customSceneRenderers?: CustomSceneRendererMap;
}> = ({ spec, customSceneRenderers }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const theme = useMemo(() => resolveYouTubeTheme(spec.theme), [spec.theme]);
  const fonts = useMemo<ResolvedFonts>(
    () => ({
      title: loadVideoFont(theme.fontTitle),
      body: loadVideoFont(theme.fontBody),
      mono: loadVideoFont(theme.fontMono),
    }),
    [theme.fontTitle, theme.fontBody, theme.fontMono],
  );

  const scenes = spec.scenes || [];
  const shotPlan = useMemo(
    () => buildGlobalShotPlan(scenes, spec.brollPool || [], theme.cutPaceSec, fps),
    [scenes, spec.brollPool, theme.cutPaceSec, fps],
  );

  const renderScene = (scene: YouTubeSceneSpec, idx: number, durFrames: number) => {
    const shots = shotPlan.get(scene.id || `scene_${idx}`) || [];

    if (scene.type === "custom_tsx") {
      const CustomComp = customSceneRenderers?.[scene.customKey || scene.id];
      if (CustomComp) {
        return (
          <CustomComp
            scene={scene}
            theme={theme}
            fonts={fonts}
            width={width}
            height={height}
            fps={fps}
            durationInFrames={durFrames}
          />
        );
      }
      return <BrollEditorialScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
    }

    switch (scene.type) {
      case "hero_opening":
        return <HeroOpeningScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "chapter_card":
        return <ChapterCardScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "broll_editorial":
        return <BrollEditorialScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "portrait_card":
        return <PortraitCardScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "stat_callout":
        return <StatCalloutScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "quote_highlight":
      case "news_clipping":
        return <QuoteOrNewsScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "chart_reveal":
        return <ChartRevealScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "timeline_bar":
        return <TimelineBarScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "split_compare":
        return <SplitCompareScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "ranking_list":
        return <RankingListScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "media_callout":
        return <MediaCalloutScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      case "outro_cta":
        return <OutroCtaScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
      default:
        return <BrollEditorialScene scene={scene} theme={theme} fonts={fonts} shots={shots} />;
    }
  };

  // Precompute transition cut frames for optional SFX overlays
  const sfxCuts: Array<{ frame: number; preset: StudioTransitionStyle }> = [];
  let cursor = 0;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: fonts.body }}>
      <TransitionSeries>
        {scenes.map((scene, idx) => {
          const durFrames = Math.max(
            18,
            Math.round(scene.durationInFrames ?? (scene.durationSec ?? 5) * fps),
          );
          const hasNext = idx < scenes.length - 1;
          const trStyle =
            scene.transition === "none"
              ? null
              : (scene.transition || theme.defaultTransition);
          const trFrames = trStyle
            ? Math.min(Math.floor(durFrames / 3), Math.max(6, scene.transitionFrames ?? theme.transitionFrames))
            : 0;

          if (hasNext && trStyle && trFrames > 0) {
            const cutFrame = cursor + durFrames - Math.floor(trFrames / 2);
            sfxCuts.push({ frame: Math.max(0, cutFrame - 3), preset: trStyle });
          }
          cursor += durFrames - (hasNext && trStyle ? trFrames : 0);

          const picked = trStyle
            ? pickTransition(trStyle, {
                durationInFrames: trFrames,
                accentColor: scene.accentColor || theme.accent,
                secondaryColor: theme.accentSecondary,
              })
            : null;

          return (
            <React.Fragment key={scene.id || `scene_${idx}`}>
              <TransitionSeries.Sequence durationInFrames={durFrames}>
                {renderScene(scene, idx, durFrames)}
              </TransitionSeries.Sequence>
              {hasNext && picked ? (
                <TransitionSeries.Transition
                  presentation={picked.presentation}
                  timing={picked.timing}
                />
              ) : null}
            </React.Fragment>
          );
        })}
      </TransitionSeries>

      {/* Mastered continuous voice + ducked music */}
      <MasterAudioTrack audio={spec.audio} />

      {/* Optional studio transition SFX */}
      {spec.audio?.sfxEnabled
        ? sfxCuts.map((cut, i) => (
            <Sequence key={`sfx_${i}_${cut.frame}`} from={cut.frame} durationInFrames={20} layout="none">
              <TransitionSfx
                preset={cut.preset}
                volume={spec.audio?.sfxVolume}
                apiBaseUrl={spec.audio?.apiBaseUrl || "http://127.0.0.1:3030"}
              />
            </Sequence>
          ))
        : null}

      {/* Optional editorial captions */}
      {spec.showCaptions !== false && spec.captions && spec.captions.length > 0 ? (
        <EditorialCaptionsOverlay captions={spec.captions} theme={theme} fonts={fonts} />
      ) : null}

      {/* Optional subtle watermark */}
      {spec.channelWatermark ? (
        <div
          data-layout-ignore="true"
          style={{
            position: "absolute",
            top: 64,
            right: 108,
            fontFamily: fonts.mono,
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: theme.text,
            opacity: 0.45,
            pointerEvents: "none",
          }}
        >
          {spec.channelWatermark}
        </div>
      ) : null}

      {/* Subtle reading progress bar at very bottom */}
      {spec.showProgressBar !== false ? (
        <div
          data-layout-ignore="true"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 5,
            backgroundColor: "rgba(255,255,255,0.08)",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              width: `${interpolate(frame, [0, Math.max(1, durationInFrames)], [0, 100], CLAMP)}%`,
              height: "100%",
              backgroundColor: theme.accent,
            }}
          />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
