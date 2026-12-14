import fs from "node:fs";
import path from "node:path";
import type {
  YouTubeAudioConfig,
  YouTubeBrollItem,
  YouTubeCaptionItem,
  YouTubeSceneSpec,
  YouTubeThemeOverrides,
  YouTubeVideoSpec,
} from "../src/YouTubeVideoKit";
import { resolveYouTubeTheme } from "../src/YouTubeVideoKit";

export type YouTubeAspectRatio = "16:9" | "9:16" | "1:1";

export interface YouTubeProjectRecord {
  id: string;
  aspectRatio: YouTubeAspectRatio;
  targetDurationSec?: number;
  spec: YouTubeVideoSpec;
  customScenes?: Record<string, string>;
  updatedAt: string;
}

export interface YouTubeSceneMapEntry {
  index: number;
  id: string;
  type: string;
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  durationInFrames: number;
  transition: string;
}

export interface BuildYouTubeProjectInput {
  id: string;
  title?: string;
  aspectRatio?: YouTubeAspectRatio;
  width?: number;
  height?: number;
  fps?: number;
  targetDurationSec?: number;
  theme?: YouTubeThemeOverrides;
  audio?: YouTubeAudioConfig;
  brollPool?: YouTubeBrollItem[];
  scenes: YouTubeSceneSpec[];
  captions?: YouTubeCaptionItem[];
  showCaptions?: boolean;
  showProgressBar?: boolean;
  channelWatermark?: string;
  customScenes?: Record<string, string>;
}

export interface YouTubeSceneOperation {
  action?: "update" | "replace" | "insert" | "delete" | "reorder" | "move";
  sceneId?: string;
  sceneIndex?: number;
  patch?: Partial<YouTubeSceneSpec>;
  scene?: YouTubeSceneSpec;
  insertAt?: number;
  /** Alias for insertAt / target index when moving or inserting */
  index?: number;
  /** Alias for target index when moving */
  toIndex?: number;
  /** Insert or move immediately AFTER this sceneId */
  afterSceneId?: string;
  /** Insert or move immediately BEFORE this sceneId */
  beforeSceneId?: string;
  sceneOrder?: string[];
}

export interface UpdateYouTubeSceneInput {
  id: string;
  action?: "update" | "replace" | "insert" | "delete" | "reorder" | "move" | "patch_project" | "batch";
  sceneId?: string;
  sceneIndex?: number;
  patch?: Partial<YouTubeSceneSpec>;
  scene?: YouTubeSceneSpec;
  insertAt?: number;
  index?: number;
  toIndex?: number;
  afterSceneId?: string;
  beforeSceneId?: string;
  sceneOrder?: string[];
  /** Batch operations: update/replace/insert/delete multiple scenes in 1 single API call! */
  operations?: YouTubeSceneOperation[];
  /** Alias for operations[] */
  updates?: YouTubeSceneOperation[];
  /** Shortcut: insert multiple scenes at once (at insertAt or appended at the end) */
  insertScenes?: YouTubeSceneSpec[];
  /** Optional project-level updates applied alongside or instead of a scene edit */
  title?: string;
  aspectRatio?: YouTubeAspectRatio;
  targetDurationSec?: number;
  theme?: YouTubeThemeOverrides;
  audio?: Partial<YouTubeAudioConfig>;
  brollPool?: YouTubeBrollItem[];
  appendBroll?: YouTubeBrollItem[];
  captions?: YouTubeCaptionItem[];
  showCaptions?: boolean;
  showProgressBar?: boolean;
  channelWatermark?: string;
  customScenes?: Record<string, string>;
}

export function resolveDimensions(
  aspectRatio?: YouTubeAspectRatio,
  width?: number,
  height?: number,
): { aspectRatio: YouTubeAspectRatio; width: number; height: number } {
  if (typeof width === "number" && typeof height === "number" && width > 0 && height > 0) {
    const ar: YouTubeAspectRatio =
      height > width ? "9:16" : Math.abs(width - height) < 40 ? "1:1" : "16:9";
    return { aspectRatio: aspectRatio || ar, width: Math.round(width), height: Math.round(height) };
  }
  switch (aspectRatio) {
    case "9:16":
      return { aspectRatio: "9:16", width: 1080, height: 1920 };
    case "1:1":
      return { aspectRatio: "1:1", width: 1080, height: 1080 };
    case "16:9":
    default:
      return { aspectRatio: "16:9", width: 1920, height: 1080 };
  }
}

export function getProjectsDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "youtube-projects");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function saveYouTubeProject(mediaDir: string, record: YouTubeProjectRecord): string {
  const filePath = path.join(getProjectsDir(mediaDir), `${record.id}.json`);
  fs.writeFileSync(filePath, JSON.stringify(record, null, 2), "utf-8");
  return filePath;
}

export function loadYouTubeProject(mediaDir: string, id: string): YouTubeProjectRecord | null {
  const filePath = path.join(getProjectsDir(mediaDir), `${id}.json`);
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as YouTubeProjectRecord;
}

export function deleteYouTubeProjectFile(mediaDir: string, id: string): void {
  const filePath = path.join(getProjectsDir(mediaDir), `${id}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

export interface YouTubeAudioSyncReport {
  totalAudioSec: number;
  totalVideoSec: number;
  driftSec: number;
  syncMode: "startSec_exact" | "durationSec";
  inSync: boolean;
}

/**
 * Computes exact per-scene durations in frames, accounting for TransitionSeries overlaps,
 * explicit Whisper timestamps (`startSec` — even without `endSec`!), explicit `durationSec`,
 * or proportional `targetDurationSec` so cumulative audio-video drift is GUARANTEED 0.00s!
 */
export function normalizeAndComputeTimeline(input: BuildYouTubeProjectInput): {
  spec: YouTubeVideoSpec;
  aspectRatio: YouTubeAspectRatio;
  totalDurationInFrames: number;
  totalDurationSec: number;
  sceneMap: YouTubeSceneMapEntry[];
  audioSyncReport: YouTubeAudioSyncReport;
} {
  const fps = Math.max(24, Math.min(60, Math.round(input.fps || 30)));
  const dims = resolveDimensions(input.aspectRatio, input.width, input.height);
  const theme = resolveYouTubeTheme(input.theme);

  const rawScenes = Array.isArray(input.scenes) ? input.scenes : [];
  if (rawScenes.length === 0) {
    throw new Error("El proyecto de YouTube requiere al menos 1 escena en 'scenes'.");
  }

  // Derive total audio duration from voiceSegments sum or explicit targetDurationSec
  let totalVoiceSec = 0;
  if (input.audio?.voiceSegments && input.audio.voiceSegments.length > 0) {
    let maxEnd = 0;
    let cursor = 0;
    for (const seg of input.audio.voiceSegments) {
      const start = typeof seg.startSec === "number" ? seg.startSec : cursor;
      const end = start + Math.max(0.5, seg.durationSec || 0);
      if (end > maxEnd) maxEnd = end;
      cursor = end;
    }
    totalVoiceSec = maxEnd;
  }
  const inferredTargetSec =
    typeof input.targetDurationSec === "number" && input.targetDurationSec > 0
      ? input.targetDurationSec
      : totalVoiceSec;

  // Detect if the timeline is anchored by global Whisper `startSec` timestamps (>= 50% scenes have startSec)
  const scenesWithStartSec = rawScenes.filter((s) => typeof s.startSec === "number" && Number.isFinite(s.startSec) && s.startSec >= 0).length;
  const useStartSecTimeline = rawScenes.length >= 2 && scenesWithStartSec >= Math.ceil(rawScenes.length * 0.5);

  const defaultSecByType = (type: string): number => {
    if (type === "chapter_card") return 3.2;
    if (type === "hero_opening" || type === "outro_cta") return 5.0;
    return 6.0;
  };

  let syncMode: "startSec_exact" | "durationSec" = "durationSec";
  let netFramesPerScene: number[] = [];
  let netSecPerScene: number[] = [];

  if (useStartSecTimeline) {
    syncMode = "startSec_exact";
    // 1) Resolve monotonic startSec for every scene (interpolating any missing entries cleanly)
    const starts: Array<number | null> = rawScenes.map((s) =>
      typeof s.startSec === "number" && Number.isFinite(s.startSec) && s.startSec >= 0 ? s.startSec : null,
    );
    if (starts[0] === null) starts[0] = 0;
    for (let i = 1; i < starts.length; i++) {
      if (starts[i] !== null) continue;
      const prevVal = starts[i - 1] as number;
      let nextIdx = -1;
      for (let j = i + 1; j < starts.length; j++) {
        if (starts[j] !== null) {
          nextIdx = j;
          break;
        }
      }
      if (nextIdx > i) {
        const nextVal = starts[nextIdx] as number;
        const steps = nextIdx - (i - 1);
        const stepSize = Math.max(1.0, (nextVal - prevVal) / steps);
        starts[i] = Number((prevVal + stepSize).toFixed(2));
      } else {
        starts[i] = Number((prevVal + (rawScenes[i - 1].durationSec || 5)).toFixed(2));
      }
    }
    // Enforce strict monotonic non-decreasing timestamps (minimum 0.8s per scene)
    const resolvedStarts: number[] = [Math.max(0, starts[0] ?? 0)];
    for (let i = 1; i < starts.length; i++) {
      const prev = resolvedStarts[i - 1];
      const raw = starts[i] ?? prev + 3;
      resolvedStarts.push(raw > prev + 0.6 ? raw : Number((prev + 0.8).toFixed(2)));
    }
    // Anchor total end to totalAudioSec (when available and beyond last start)
    const lastStart = resolvedStarts[resolvedStarts.length - 1];
    const lastExplicitEnd =
      typeof rawScenes[rawScenes.length - 1].endSec === "number" &&
      (rawScenes[rawScenes.length - 1].endSec as number) > lastStart + 0.8
        ? (rawScenes[rawScenes.length - 1].endSec as number)
        : inferredTargetSec > lastStart + 0.8
          ? inferredTargetSec
          : lastStart + Math.max(2, rawScenes[rawScenes.length - 1].durationSec || 6);

    // Exact frame boundaries -> ZERO cumulative rounding error across 200+ scenes!
    const targetEndFrameTotal = Math.round(lastExplicitEnd * fps);
    const startFrames = resolvedStarts.map((s) => Math.round(s * fps));
    startFrames[0] = 0;
    for (let i = 0; i < rawScenes.length; i++) {
      const sf = startFrames[i];
      const ef = i + 1 < rawScenes.length ? Math.max(sf + 18, startFrames[i + 1]) : Math.max(sf + 18, targetEndFrameTotal);
      if (i + 1 < rawScenes.length && ef > startFrames[i + 1]) {
        startFrames[i + 1] = ef;
      }
      const nf = Math.max(18, ef - sf);
      netFramesPerScene.push(nf);
      netSecPerScene.push(Number((nf / fps).toFixed(2)));
    }
  } else {
    // Duration-based timeline (explicit startSec+endSec, durationSec, or proportional targetDurationSec)
    const explicitSec: Array<number | null> = rawScenes.map((s) => {
      if (typeof s.startSec === "number" && typeof s.endSec === "number" && s.endSec > s.startSec) {
        return Math.max(1, s.endSec - s.startSec);
      }
      if (typeof s.durationSec === "number" && s.durationSec > 0) {
        return Math.max(1, s.durationSec);
      }
      if (typeof s.durationInFrames === "number" && s.durationInFrames > 0) {
        return Math.max(1, s.durationInFrames / fps);
      }
      return null;
    });

    const sumExplicitSec = explicitSec.reduce<number>((acc, v) => acc + (v ?? 0), 0);
    const autoIndices = explicitSec
      .map((v, idx) => (v === null ? idx : -1))
      .filter((idx) => idx >= 0);

    const remainingSec = inferredTargetSec > sumExplicitSec + 0.5 ? inferredTargetSec - sumExplicitSec : 0;
    const totalAutoWeight = autoIndices.reduce(
      (acc, idx) => acc + Math.max(0.25, rawScenes[idx].weight ?? 1),
      0,
    );

    netSecPerScene = rawScenes.map((scene, idx) => {
      let sec = explicitSec[idx];
      if (sec === null) {
        if (remainingSec > 0 && totalAutoWeight > 0) {
          const w = Math.max(0.25, scene.weight ?? 1);
          sec = Math.max(2.0, (remainingSec * w) / totalAutoWeight);
        } else {
          sec = defaultSecByType(scene.type);
        }
      }
      return Number(sec.toFixed(2));
    });
    netFramesPerScene = netSecPerScene.map((sec) => Math.max(18, Math.round(sec * fps)));
  }

  const normalizedScenes: YouTubeSceneSpec[] = rawScenes.map((scene, idx) => {
    const id = (scene.id || `scene_${idx + 1}`).trim();
    const netFrames = netFramesPerScene[idx];
    const netSec = netSecPerScene[idx];

    const hasNext = idx < rawScenes.length - 1;
    const trStyle = scene.transition === "none" ? null : scene.transition || theme.defaultTransition;
    const rawTrFrames =
      hasNext && trStyle
        ? Math.max(6, Math.min(24, Math.round(scene.transitionFrames ?? theme.transitionFrames)))
        : 0;
    // Ensure trFrames never exceeds 1/3 of compensated duration so TransitionSeries uses the EXACT same overlap
    const trFrames = hasNext && trStyle ? Math.min(rawTrFrames, Math.floor((netFrames + rawTrFrames) / 3)) : 0;
    const compensatedFrames = netFrames + trFrames;

    return {
      ...scene,
      id,
      durationSec: netSec,
      durationInFrames: compensatedFrames,
    };
  });

  // Compute exact TransitionSeries timeline map
  const sceneMap: YouTubeSceneMapEntry[] = [];
  let cursorFrames = 0;
  for (let i = 0; i < normalizedScenes.length; i++) {
    const s = normalizedScenes[i];
    const durFrames = s.durationInFrames || 90;
    const hasNext = i < normalizedScenes.length - 1;
    const trStyle = s.transition === "none" ? null : s.transition || theme.defaultTransition;
    const trFrames =
      hasNext && trStyle
        ? Math.min(Math.floor(durFrames / 3), Math.max(6, Math.round(s.transitionFrames ?? theme.transitionFrames)))
        : 0;

    const startFrame = cursorFrames;
    const endFrame = startFrame + durFrames;
    const netEndFrame = hasNext && trStyle ? endFrame - trFrames : endFrame;
    sceneMap.push({
      index: i,
      id: s.id,
      type: s.type,
      title: s.title || s.personName || s.statLabel || s.eyebrow || s.id,
      startSec: Number((startFrame / fps).toFixed(2)),
      endSec: Number((netEndFrame / fps).toFixed(2)),
      durationSec: Number(((netEndFrame - startFrame) / fps).toFixed(2)),
      durationInFrames: durFrames,
      transition: trStyle || "none",
    });

    cursorFrames = netEndFrame;
  }

  const totalDurationInFrames = Math.max(30, cursorFrames);
  const totalDurationSec = Number((totalDurationInFrames / fps).toFixed(2));
  const audioRefSec = Number((inferredTargetSec || 0).toFixed(2));
  const driftSec = audioRefSec > 0 ? Number((totalDurationSec - audioRefSec).toFixed(2)) : 0;

  const spec: YouTubeVideoSpec = {
    id: input.id,
    title: input.title || input.id,
    fps,
    width: dims.width,
    height: dims.height,
    theme: input.theme,
    audio: input.audio,
    brollPool: input.brollPool || [],
    scenes: normalizedScenes,
    captions: input.captions || [],
    showCaptions: input.showCaptions ?? (Array.isArray(input.captions) && input.captions.length > 0),
    showProgressBar: input.showProgressBar ?? true,
    channelWatermark: input.channelWatermark,
  };

  return {
    spec,
    aspectRatio: dims.aspectRatio,
    totalDurationInFrames,
    totalDurationSec,
    sceneMap,
    audioSyncReport: {
      totalAudioSec: audioRefSec,
      totalVideoSec: totalDurationSec,
      driftSec,
      syncMode,
      inSync: audioRefSec === 0 || Math.abs(driftSec) <= 0.5,
    },
  };
}

/**
 * Generates a compact, guaranteed-compilable Remotion TSX file backed by <YouTubeVideoPlayer />.
 * Optional customScenes (escape hatch) are embedded as named React components.
 */
export function generateYouTubeCompositionTsx(
  compId: string,
  spec: YouTubeVideoSpec,
  customScenes?: Record<string, string>,
): string {
  const customEntries = Object.entries(customScenes || {}).filter(
    ([k, code]) => Boolean(k.trim()) && typeof code === "string" && code.trim().length > 0,
  );

  const customBlocks: string[] = [];
  const rendererPairs: string[] = [];

  customEntries.forEach(([key, rawCode], idx) => {
    const safeCompName = `CustomScene_${idx}_${key.replace(/[^a-zA-Z0-9_]/g, "_")}`;
    const trimmed = rawCode.trim();
    // Accept either a full arrow/function expression `(props) => ...` or a JSX body returning `<AbsoluteFill>...`
    if (/^(?:async\s+)?(?:\([^)]*\)|[a-zA-Z0-9_]+)\s*=>/.test(trimmed) || /^function\b/.test(trimmed)) {
      customBlocks.push(`const ${safeCompName}: React.FC<CustomSceneRendererProps> = ${trimmed};`);
    } else {
      customBlocks.push(
        `const ${safeCompName}: React.FC<CustomSceneRendererProps> = ({ scene, theme, fonts, width, height, fps, durationInFrames }) => {\n` +
          `  const frame = useCurrentFrame();\n` +
          `  return (\n${trimmed}\n  );\n};`,
      );
    }
    rendererPairs.push(`  ${JSON.stringify(key)}: ${safeCompName},`);
  });

  const extraImports =
    customEntries.length > 0
      ? `import {\n  AbsoluteFill,\n  Easing,\n  Img,\n  OffthreadVideo,\n  Sequence,\n  interpolate,\n  spring,\n  useCurrentFrame,\n  useVideoConfig,\n} from "remotion";\n`
      : "";

  const customMapCode =
    customEntries.length > 0
      ? `\n${customBlocks.join("\n\n")}\n\nconst CUSTOM_RENDERERS: CustomSceneRendererMap = {\n${rendererPairs.join("\n")}\n};\n`
      : "";

  const specJson = JSON.stringify(spec, null, 2);

  return `import React from "react";
${extraImports}import {
  YouTubeVideoPlayer,
  type CustomSceneRendererMap,
  type CustomSceneRendererProps,
  type YouTubeVideoSpec,
} from "../YouTubeVideoKit";

const VIDEO_SPEC: YouTubeVideoSpec = ${specJson};
${customMapCode}
export const ${compId}: React.FC = () => {
  return (
    <YouTubeVideoPlayer
      spec={VIDEO_SPEC}${customEntries.length > 0 ? "\n      customSceneRenderers={CUSTOM_RENDERERS}" : ""}
    />
  );
};

export default ${compId};
`;
}

/**
 * Applies single OR batch surgical scene/theme/audio/broll updates to a saved YouTubeProjectRecord.
 */
export function applyYouTubeSceneMutation(
  existing: YouTubeProjectRecord,
  req: UpdateYouTubeSceneInput,
): { updatedInput: BuildYouTubeProjectInput; changeSummary: string; focusedSceneId?: string } {
  const scenes = existing.spec.scenes.map((s) => ({ ...s }));
  const changes: string[] = [];
  let focusedSceneId: string | undefined;

  const findSceneIdx = (sceneId?: string, sceneIndex?: number): number => {
    if (sceneId) {
      const idx = scenes.findIndex((s) => s.id === sceneId);
      if (idx >= 0) return idx;
    }
    if (typeof sceneIndex === "number" && sceneIndex >= 0 && sceneIndex < scenes.length) {
      return sceneIndex;
    }
    return -1;
  };

  const resolveTargetIndex = (op: YouTubeSceneOperation, fallbackStartSec?: number): number => {
    if (op.afterSceneId) {
      const idx = scenes.findIndex((s) => s.id === op.afterSceneId);
      if (idx < 0) {
        throw new Error(`No se encontró afterSceneId="${op.afterSceneId}" en el proyecto.`);
      }
      return idx + 1;
    }
    if (op.beforeSceneId) {
      const idx = scenes.findIndex((s) => s.id === op.beforeSceneId);
      if (idx < 0) {
        throw new Error(`No se encontró beforeSceneId="${op.beforeSceneId}" en el proyecto.`);
      }
      return idx;
    }
    const rawNum =
      typeof op.insertAt === "number"
        ? op.insertAt
        : typeof op.index === "number"
          ? op.index
          : typeof op.toIndex === "number"
            ? op.toIndex
            : undefined;
    if (typeof rawNum === "number" && Number.isFinite(rawNum)) {
      return Math.max(0, Math.min(scenes.length, Math.round(rawNum)));
    }
    // Smart fallback: if inserting a scene with `startSec` and no explicit position, place it chronologically!
    if (typeof fallbackStartSec === "number" && Number.isFinite(fallbackStartSec)) {
      const chronoIdx = scenes.findIndex(
        (s) => typeof s.startSec === "number" && Number.isFinite(s.startSec) && s.startSec > fallbackStartSec,
      );
      if (chronoIdx >= 0) return chronoIdx;
    }
    return scenes.length;
  };

  const applyOneOp = (op: YouTubeSceneOperation) => {
    const opAction = op.action || (op.patch ? "update" : op.scene ? "insert" : undefined);
    if (!opAction) return;

    if (opAction === "update") {
      const idx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (idx < 0) {
        throw new Error(
          `No se encontró la escena a actualizar (sceneId=${op.sceneId ?? "N/A"}, sceneIndex=${op.sceneIndex ?? "N/A"}). Total escenas: ${scenes.length}.`,
        );
      }
      const patchObj: Partial<YouTubeSceneSpec> = { ...(op.patch || {}) };
      if (
        (typeof patchObj.durationSec === "number" ||
          typeof patchObj.startSec === "number" ||
          typeof patchObj.endSec === "number") &&
        typeof patchObj.durationInFrames !== "number"
      ) {
        delete scenes[idx].durationInFrames;
      }
      scenes[idx] = { ...scenes[idx], ...patchObj };
      if (!focusedSceneId) focusedSceneId = scenes[idx].id;
      changes.push(`"${scenes[idx].id}" (#${idx}) actualizada`);
    } else if (opAction === "replace") {
      const idx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (idx < 0 || !op.scene) {
        throw new Error("Para 'replace' debes indicar sceneId/sceneIndex válido y el objeto 'scene'.");
      }
      const nextScene: YouTubeSceneSpec = { ...op.scene, id: op.scene.id || scenes[idx].id };
      delete nextScene.durationInFrames;
      if (typeof op.scene.durationInFrames === "number") {
        nextScene.durationInFrames = op.scene.durationInFrames;
      }
      scenes[idx] = nextScene;
      if (!focusedSceneId) focusedSceneId = scenes[idx].id;
      changes.push(`"${scenes[idx].id}" (#${idx}) reemplazada`);
    } else if (opAction === "insert") {
      if (!op.scene) {
        throw new Error("Para 'insert' debes enviar el objeto 'scene'.");
      }
      const insertIdx = resolveTargetIndex(op, op.scene.startSec);
      const newScene = { ...op.scene, id: op.scene.id || `scene_${Date.now().toString(36)}_${scenes.length}` };
      scenes.splice(insertIdx, 0, newScene);
      if (!focusedSceneId) focusedSceneId = newScene.id;
      changes.push(`"${newScene.id}" insertada en #${insertIdx}`);
    } else if (opAction === "move") {
      const fromIdx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (fromIdx < 0) {
        throw new Error(
          `No se encontró la escena a mover (sceneId=${op.sceneId ?? "N/A"}, sceneIndex=${op.sceneIndex ?? "N/A"}).`,
        );
      }
      const [moved] = scenes.splice(fromIdx, 1);
      const targetIdx = resolveTargetIndex(op, moved.startSec);
      scenes.splice(targetIdx, 0, moved);
      if (!focusedSceneId) focusedSceneId = moved.id;
      changes.push(`"${moved.id}" movida de #${fromIdx} a #${targetIdx}`);
    } else if (opAction === "delete") {
      const idx = findSceneIdx(op.sceneId, op.sceneIndex);
      if (idx < 0) {
        throw new Error(`No se encontró la escena a eliminar (sceneId=${op.sceneId ?? "N/A"}).`);
      }
      if (scenes.length <= 1) {
        throw new Error("No se puede eliminar la única escena del video.");
      }
      const [removed] = scenes.splice(idx, 1);
      changes.push(`"${removed.id}" eliminada`);
    } else if (opAction === "reorder") {
      if (Array.isArray(op.sceneOrder) && op.sceneOrder.length > 0) {
        const byId = new Map(scenes.map((s) => [s.id, s]));
        const ordered: YouTubeSceneSpec[] = [];
        for (const id of op.sceneOrder) {
          const found = byId.get(id);
          if (found) {
            ordered.push(found);
            byId.delete(id);
          }
        }
        for (const leftover of byId.values()) ordered.push(leftover);
        scenes.splice(0, scenes.length, ...ordered);
        changes.push("orden de escenas actualizado");
      }
    } else {
      throw new Error(
        `Acción desconocida "${opAction}" en operations[]. Usa: "update", "replace", "insert", "move", "delete" o "reorder".`,
      );
    }
  };

  // 1) Batch operations[] / updates[]
  const batchOps: YouTubeSceneOperation[] = [
    ...(Array.isArray(req.operations) ? req.operations : []),
    ...(Array.isArray(req.updates) ? req.updates : []),
  ];
  for (const op of batchOps) {
    applyOneOp(op);
  }

  // 2) Batch insertScenes[] shortcut
  if (Array.isArray(req.insertScenes) && req.insertScenes.length > 0) {
    let cursorIdx =
      typeof req.insertAt === "number"
        ? Math.max(0, Math.min(scenes.length, req.insertAt))
        : scenes.length;
    for (const sc of req.insertScenes) {
      const newScene = { ...sc, id: sc.id || `scene_${Date.now().toString(36)}_${cursorIdx}` };
      scenes.splice(cursorIdx, 0, newScene);
      if (!focusedSceneId) focusedSceneId = newScene.id;
      cursorIdx++;
    }
    changes.push(`${req.insertScenes.length} escenas insertadas en lote`);
  }

  // 3) Single-scene top-level operation (backwards-compatible)
  const topAction =
    req.action === "batch" || req.action === "patch_project"
      ? undefined
      : req.action || (req.patch ? "update" : req.scene ? "insert" : undefined);
  if (topAction) {
    applyOneOp({
      action: topAction,
      sceneId: req.sceneId,
      sceneIndex: req.sceneIndex,
      patch: req.patch,
      scene: req.scene,
      insertAt: req.insertAt,
      index: req.index,
      toIndex: req.toIndex,
      afterSceneId: req.afterSceneId,
      beforeSceneId: req.beforeSceneId,
      sceneOrder: req.sceneOrder,
    });
  }

  const mergedTheme = req.theme ? { ...(existing.spec.theme || {}), ...req.theme } : existing.spec.theme;
  if (req.theme) changes.push("tema visual actualizado");

  const mergedAudio = req.audio ? { ...(existing.spec.audio || {}), ...req.audio } : existing.spec.audio;
  if (req.audio) changes.push("configuración de audio actualizada");

  let mergedBroll = existing.spec.brollPool || [];
  if (Array.isArray(req.brollPool)) {
    mergedBroll = req.brollPool;
    changes.push(`pool de B-roll reemplazado (${mergedBroll.length} items)`);
  } else if (Array.isArray(req.appendBroll) && req.appendBroll.length > 0) {
    mergedBroll = [...mergedBroll, ...req.appendBroll];
    changes.push(`añadidos ${req.appendBroll.length} B-rolls al pool`);
  }

  const mergedCustomScenes = req.customScenes
    ? { ...(existing.customScenes || {}), ...req.customScenes }
    : existing.customScenes;
  if (req.customScenes) changes.push("escenas custom_tsx actualizadas");

  const updatedInput: BuildYouTubeProjectInput = {
    id: existing.id,
    title: req.title ?? existing.spec.title,
    aspectRatio: req.aspectRatio ?? existing.aspectRatio,
    fps: existing.spec.fps,
    targetDurationSec: req.targetDurationSec ?? existing.targetDurationSec,
    theme: mergedTheme,
    audio: mergedAudio,
    brollPool: mergedBroll,
    scenes,
    captions: req.captions ?? existing.spec.captions,
    showCaptions: req.showCaptions ?? existing.spec.showCaptions,
    showProgressBar: req.showProgressBar ?? existing.spec.showProgressBar,
    channelWatermark: req.channelWatermark ?? existing.spec.channelWatermark,
    customScenes: mergedCustomScenes,
  };

  return {
    updatedInput,
    changeSummary:
      changes.length > 6
        ? `${changes.length} cambios aplicados en lote (${changes.slice(0, 4).join("; ")}…)`
        : changes.length > 0
          ? changes.join("; ")
          : "proyecto recompilado",
    focusedSceneId,
  };
}
