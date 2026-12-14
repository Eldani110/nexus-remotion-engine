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

export interface UpdateYouTubeSceneInput {
  id: string;
  action?: "update" | "replace" | "insert" | "delete" | "reorder" | "patch_project";
  sceneId?: string;
  sceneIndex?: number;
  patch?: Partial<YouTubeSceneSpec>;
  scene?: YouTubeSceneSpec;
  insertAt?: number;
  sceneOrder?: string[];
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

/**
 * Computes exact per-scene durations in frames, accounting for TransitionSeries overlaps,
 * explicit timestamps (startSec/endSec), explicit durationSec, or proportional targetDurationSec.
 */
export function normalizeAndComputeTimeline(input: BuildYouTubeProjectInput): {
  spec: YouTubeVideoSpec;
  aspectRatio: YouTubeAspectRatio;
  totalDurationInFrames: number;
  totalDurationSec: number;
  sceneMap: YouTubeSceneMapEntry[];
} {
  const fps = Math.max(24, Math.min(60, Math.round(input.fps || 30)));
  const dims = resolveDimensions(input.aspectRatio, input.width, input.height);
  const theme = resolveYouTubeTheme(input.theme);

  const rawScenes = Array.isArray(input.scenes) ? input.scenes : [];
  if (rawScenes.length === 0) {
    throw new Error("El proyecto de YouTube requiere al menos 1 escena en 'scenes'.");
  }

  // Derive target duration from explicit targetDurationSec or voiceSegments sum
  let inferredTargetSec =
    typeof input.targetDurationSec === "number" && input.targetDurationSec > 0
      ? input.targetDurationSec
      : 0;
  if (!inferredTargetSec && input.audio?.voiceSegments && input.audio.voiceSegments.length > 0) {
    let maxEnd = 0;
    let cursor = 0;
    for (const seg of input.audio.voiceSegments) {
      const start = typeof seg.startSec === "number" ? seg.startSec : cursor;
      const end = start + Math.max(0.5, seg.durationSec || 0);
      if (end > maxEnd) maxEnd = end;
      cursor = end;
    }
    inferredTargetSec = maxEnd;
  }

  // First pass: resolve explicit durations and track unweighted/auto scenes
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

  let remainingSec = inferredTargetSec > sumExplicitSec + 0.5 ? inferredTargetSec - sumExplicitSec : 0;
  const totalAutoWeight = autoIndices.reduce(
    (acc, idx) => acc + Math.max(0.25, rawScenes[idx].weight ?? 1),
    0,
  );

  // If no target duration, assign sensible default per scene type
  const defaultSecByType = (type: string): number => {
    if (type === "chapter_card") return 3.2;
    if (type === "hero_opening" || type === "outro_cta") return 5.0;
    return 6.0;
  };

  const normalizedScenes: YouTubeSceneSpec[] = rawScenes.map((scene, idx) => {
    const id = (scene.id || `scene_${idx + 1}`).trim();
    let sec = explicitSec[idx];
    if (sec === null) {
      if (remainingSec > 0 && totalAutoWeight > 0) {
        const w = Math.max(0.25, scene.weight ?? 1);
        sec = Math.max(2.0, (remainingSec * w) / totalAutoWeight);
      } else {
        sec = defaultSecByType(scene.type);
      }
    }

    const hasNext = idx < rawScenes.length - 1;
    const trStyle = scene.transition === "none" ? null : scene.transition || theme.defaultTransition;
    const trFrames =
      hasNext && trStyle
        ? Math.max(6, Math.min(24, Math.round(scene.transitionFrames ?? theme.transitionFrames)))
        : 0;

    // Compensate transition overlap so net visual duration matches the requested durationSec!
    const rawFrames = Math.max(24, Math.round(sec * fps));
    const compensatedFrames = rawFrames + (hasNext && trFrames > 0 ? trFrames : 0);

    return {
      ...scene,
      id,
      durationSec: Number(sec.toFixed(2)),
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
    sceneMap.push({
      index: i,
      id: s.id,
      type: s.type,
      title: s.title || s.personName || s.statLabel || s.eyebrow || s.id,
      startSec: Number((startFrame / fps).toFixed(2)),
      endSec: Number((endFrame / fps).toFixed(2)),
      durationSec: Number((durFrames / fps).toFixed(2)),
      durationInFrames: durFrames,
      transition: trStyle || "none",
    });

    cursorFrames = hasNext ? endFrame - trFrames : endFrame;
  }

  const totalDurationInFrames = Math.max(30, cursorFrames);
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
    totalDurationSec: Number((totalDurationInFrames / fps).toFixed(2)),
    sceneMap,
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
 * Applies a surgical scene/theme/audio/broll update to a saved YouTubeProjectRecord.
 */
export function applyYouTubeSceneMutation(
  existing: YouTubeProjectRecord,
  req: UpdateYouTubeSceneInput,
): { updatedInput: BuildYouTubeProjectInput; changeSummary: string } {
  const scenes = existing.spec.scenes.map((s) => ({ ...s }));
  const changes: string[] = [];

  const findSceneIdx = (): number => {
    if (req.sceneId) {
      const idx = scenes.findIndex((s) => s.id === req.sceneId);
      if (idx >= 0) return idx;
    }
    if (typeof req.sceneIndex === "number" && req.sceneIndex >= 0 && req.sceneIndex < scenes.length) {
      return req.sceneIndex;
    }
    return -1;
  };

  const action = req.action || (req.patch ? "update" : req.scene ? "insert" : "patch_project");

  if (action === "update") {
    const idx = findSceneIdx();
    if (idx < 0) {
      throw new Error(
        `No se encontró la escena a actualizar (sceneId=${req.sceneId ?? "N/A"}, sceneIndex=${req.sceneIndex ?? "N/A"}). Escenas disponibles: ${scenes.map((s, i) => `[${i}] ${s.id}`).join(", ")}`,
      );
    }
    // Clear computed durationInFrames if caller updates durationSec or startSec/endSec so timeline recomputes cleanly
    const patchObj: Partial<YouTubeSceneSpec> = { ...(req.patch || {}) };
    if (
      (typeof patchObj.durationSec === "number" ||
        (typeof patchObj.startSec === "number" && typeof patchObj.endSec === "number")) &&
      typeof patchObj.durationInFrames !== "number"
    ) {
      delete scenes[idx].durationInFrames;
    }
    scenes[idx] = { ...scenes[idx], ...patchObj };
    changes.push(`escena "${scenes[idx].id}" (#${idx}) actualizada`);
  } else if (action === "replace") {
    const idx = findSceneIdx();
    if (idx < 0 || !req.scene) {
      throw new Error("Para 'replace' debes indicar sceneId/sceneIndex válido y el objeto 'scene'.");
    }
    scenes[idx] = { ...req.scene, id: req.scene.id || scenes[idx].id };
    changes.push(`escena "${scenes[idx].id}" (#${idx}) reemplazada`);
  } else if (action === "insert") {
    if (!req.scene) {
      throw new Error("Para 'insert' debes enviar el objeto 'scene'.");
    }
    const insertIdx =
      typeof req.insertAt === "number"
        ? Math.max(0, Math.min(scenes.length, req.insertAt))
        : scenes.length;
    const newScene = { ...req.scene, id: req.scene.id || `scene_${Date.now().toString(36)}` };
    scenes.splice(insertIdx, 0, newScene);
    changes.push(`escena "${newScene.id}" insertada en posición #${insertIdx}`);
  } else if (action === "delete") {
    const idx = findSceneIdx();
    if (idx < 0) {
      throw new Error("No se encontró la escena a eliminar.");
    }
    if (scenes.length <= 1) {
      throw new Error("No se puede eliminar la única escena del video.");
    }
    const [removed] = scenes.splice(idx, 1);
    changes.push(`escena "${removed.id}" eliminada`);
  } else if (action === "reorder") {
    if (Array.isArray(req.sceneOrder) && req.sceneOrder.length > 0) {
      const byId = new Map(scenes.map((s) => [s.id, s]));
      const ordered: YouTubeSceneSpec[] = [];
      for (const id of req.sceneOrder) {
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
    changeSummary: changes.length > 0 ? changes.join("; ") : "proyecto recompilado",
  };
}
