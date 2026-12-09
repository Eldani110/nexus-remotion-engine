import fs from "node:fs";
import path from "node:path";

export interface CustomCompositionMeta {
  id: string;
  fileName: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  defaultProps: Record<string, unknown>;
  description?: string;
  updatedAt: string;
}

export interface CustomStateSnapshot {
  registryRaw: string | null;
  indexRaw: string | null;
  targetFilePath: string;
  targetFileRaw: string | null;
}

const RESERVED_IDS = new Set([
  "agentvideo",
  "reelpro",
  "squaresocial",
  "logo",
  "title",
  "helloworld",
  "index",
  "customcompositions",
]);

const SAFE_ID_REGEX = /^[A-Za-z][A-Za-z0-9_-]{1,63}$/;

const FORBIDDEN_CODE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\bfrom\s+["'](?:node:)?(?:fs|child_process|net|dgram|tls|http|https|os|vm|worker_threads|cluster|inspector|module|path|crypto)["']/,
    reason: "No se permiten módulos nativos de Node.js dentro de componentes React de Remotion.",
  },
  {
    pattern: /\brequire\s*\(\s*["'](?:node:)?(?:fs|child_process|net|dgram|tls|http|https|os|vm|worker_threads|cluster|inspector|module|path|crypto)["']\s*\)/,
    reason: "No se permite require() de módulos nativos de Node.js en composiciones React.",
  },
  {
    pattern: /\bprocess\.(?:exit|kill|env|binding|dlopen)\b/,
    reason: "No se permite acceder a APIs de proceso de Node.js en componentes React.",
  },
  {
    pattern: /\b(?:eval\s*\(|new\s+Function\s*\()/,
    reason: "No se permite eval() ni new Function() en composiciones React.",
  },
];

export function getCustomDir(projectRoot: string): string {
  return path.join(projectRoot, "src", "custom");
}

export function getRegistryPath(projectRoot: string): string {
  return path.join(getCustomDir(projectRoot), "registry.json");
}

export function getCustomIndexPath(projectRoot: string): string {
  return path.join(getCustomDir(projectRoot), "index.tsx");
}

export function validateCompositionId(rawId: string): { ok: true; id: string } | { ok: false; error: string } {
  const id = String(rawId || "").trim();
  if (!SAFE_ID_REGEX.test(id)) {
    return {
      ok: false,
      error: `ID de composición inválido "${id}". Debe empezar con letra y contener solo letras, números, "-" o "_" (2 a 64 caracteres).`,
    };
  }
  if (RESERVED_IDS.has(id.toLowerCase())) {
    return {
      ok: false,
      error: `El ID "${id}" está reservado para una composición integrada del sistema. Usa un nombre personalizado (ej. "ReelDineroV1", "AnimacionProducto").`,
    };
  }
  return { ok: true, id };
}

export function stripMarkdownCodeFences(rawCode: string): string {
  const trimmed = rawCode.trim();
  const fenceMatch = trimmed.match(/^```(?:tsx?|jsx?|typescript|javascript)?\s*\n([\s\S]*?)\n```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim() + "\n";
  }
  return trimmed + "\n";
}

export function validateAndNormalizeComponentCode(
  id: string,
  rawCode: string,
  meta?: { width?: number; height?: number; durationInFrames?: number },
): { ok: true; code: string } | { ok: false; error: string } {
  if (!rawCode || typeof rawCode !== "string" || !rawCode.trim()) {
    return { ok: false, error: "El campo 'code' (código TSX/React del componente) es obligatorio." };
  }
  if (rawCode.length > 250_000) {
    return { ok: false, error: "El código de la composición excede el límite máximo de 250 KB." };
  }

  let code = stripMarkdownCodeFences(rawCode);

  for (const rule of FORBIDDEN_CODE_PATTERNS) {
    if (rule.pattern.test(code)) {
      return { ok: false, error: `Código rechazado por seguridad: ${rule.reason}` };
    }
  }

  // Guardrail against manual voice/narration slicing in TSX (<Audio startFrom=... endAt=... />),
  // which causes double-cuts, clipped phonemes, and timeline desync when combined with edit_audio.
  const audioTagRegex = /<(?:Audio|Html5Audio)\b([\s\S]*?)\/?>/g;
  const isMusicOrSfxAudio = (attrs: string): boolean => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:\{([^}]+)\}|["']([^"']+)["'])/);
    const srcExpr = (srcMatch?.[1] || srcMatch?.[2] || "").trim();
    return /(?:\/media\/(?:music|sfx)\/|music|bgm|sfx|ambient|whoosh|riser|chime|pop|bed|soundeffect)/i.test(srcExpr);
  };
  const nonMusicSrcCounts = new Map<string, number>();
  let audioMatch: RegExpExecArray | null;
  while ((audioMatch = audioTagRegex.exec(code)) !== null) {
    const attrs = audioMatch[1] || "";
    if (isMusicOrSfxAudio(attrs)) continue;
    if (/\b(?:startFrom|endAt)\s*=/.test(attrs)) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO cortar pistas de voz/narración con <Audio startFrom=... / endAt=... /> dentro del TSX (produce doble corte, palabras mutiladas y desincronía). Usa 'edit_audio' (POST /audio/edit) para cortar en FFmpeg con Smart-Snap PCM y monta UN ÚNICO <Audio src={AUDIO} /> continuo SIN startFrom ni endAt. Si estás actualizando una composición existente, elimina primero los <Sequence><Audio startFrom=... endAt=... /></Sequence> antiguos.",
      };
    }
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:\{([^}]+)\}|["']([^"']+)["'])/);
    const srcKey = (srcMatch?.[1] || srcMatch?.[2] || "").replace(/\s+/g, "");
    if (srcKey) {
      nonMusicSrcCounts.set(srcKey, (nonMusicSrcCounts.get(srcKey) || 0) + 1);
    }
  }
  for (const [srcKey, count] of nonMusicSrcCounts.entries()) {
    if (count > 1) {
      return {
        ok: false,
        error: `⛔ PROHIBIDO montar la misma pista de voz (${srcKey}) ${count} veces en múltiples <Audio> dentro del TSX. Usa 'edit_audio' (POST /audio/edit) para unir los segmentos en un solo MP3 continuo y monta UN ÚNICO <Audio src={${srcKey}} />.`,
      };
    }
  }

  // Guardrail: prevent destructuring loadVideoFont() which returns a CSS string directly
  if (/(?:const|let|var)\s*\{\s*fontFamily\b[^}]*\}\s*=\s*loadVideoFont\s*\(/.test(code)) {
    return {
      ok: false,
      error:
        "⛔ Error de uso de 'loadVideoFont': loadVideoFont('Montserrat') devuelve directamente un string (CSS fontFamily), NO un objeto. Escribe: const FONT = loadVideoFont('Montserrat');",
    };
  }

  // HARD Quality Guardrails for static graphic designs & YouTube thumbnails (durationInFrames <= 20, no video/audio)
  const isStaticGraphic =
    (meta?.durationInFrames !== undefined ? meta.durationInFrames <= 20 : false) &&
    !/<(?:Audio|Html5Audio|OffthreadVideo|Video)\b/.test(code);
  const isLandscapeThumb =
    isStaticGraphic &&
    (meta?.width ?? 0) >= 1200 &&
    (meta?.height ?? 0) >= 680 &&
    (meta?.width ?? 0) > (meta?.height ?? 0) &&
    (meta?.durationInFrames ?? 99) <= 10;

  if (isStaticGraphic) {
    // 1. Reject manual zigzag/torn polygon banners generated by loops or clipPath polygon
    if (
      /\bclipPath\s*:\s*[^,\n}]*(?:torn|jagged|zigzag|polygon\()/i.test(code) ||
      /const\s+(?:tornBottom|tornTop|BANNER_PATH|teeth)\b/i.test(code) ||
      /for\s*\([^)]*\)\s*\{[\s\S]{0,260}(?:teeth|polygon\(|pts\.push)/i.test(code)
    ) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO dibujar banners rasgados en zigzag con clipPath: polygon(...) o bucles for. Importa <GrungeBrushBanner />, <BrandHistoryBanner /> o <RivalryDualPortrait /> desde '../ThumbnailArchetypes' (que usan brocha grunge real con desplazamiento fractal SVG).",
      };
    }

    // 2. Reject ANY maskImage / WebkitMaskImage usage in static graphics (even via constants like MASK_L / MASK_R!)
    if (/\b(?:WebkitMaskImage|maskImage)\s*:/i.test(code)) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO usar maskImage / WebkitMaskImage en diseños estáticos o miniaturas (ni directo ni guardado en constantes como MASK_L — produce recortes fantasmas amateur y desalineados). Usa retratos normalizados con 'enhance_subject' (framing: 'bust') y móntalos en <RivalryDualPortrait />, <PodcastHeroQuote />, <BrandHistoryBanner />, <CreatorReaction /> o <MultiSubjectRow />.",
      };
    }

    // 2b. Reject aspect-ratio distortion on <Img> (objectFit: 'fill' or explicit width+height without objectFit: cover/contain)
    if (/\bobjectFit\s*:\s*['"]fill['"]/i.test(code)) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO usar objectFit: 'fill' en imágenes (<Img>): aplasta o estira las proporciones de rostros y fotos. Usa SIEMPRE objectFit: 'contain' (para recortes/logos) o objectFit: 'cover' (para fondos fotográficos).",
      };
    }
    const imgTags = Array.from(code.matchAll(/<Img\b[\s\S]{0,650}?\/>/g)).map((m) => m[0]);
    for (const tag of imgTags) {
      const hasExplicitW = /\bwidth\s*:\s*(?:\d+|['"][^'"]+['"])/i.test(tag) && !/\bwidth\s*:\s*['"]auto['"]/i.test(tag);
      const hasExplicitH = /\bheight\s*:\s*(?:\d+|['"][^'"]+['"])/i.test(tag) && !/\bheight\s*:\s*['"]auto['"]/i.test(tag);
      const hasSafeFit = /\bobjectFit\s*:\s*['"](?:cover|contain|scale-down)['"]/i.test(tag);
      if (hasExplicitW && hasExplicitH && !hasSafeFit) {
        return {
          ok: false,
          error:
            "⛔ PROHIBIDO fijar width y height simultáneamente en un <Img /> sin especificar objectFit: 'cover' o 'contain' (deforma y aplasta la imagen). Usa los arquetipos de estudio o añade objectFit: 'contain' / 'cover'.",
        };
      }
      // Block blind manual CSS scale + translate hacks on portrait cutouts in thumbnails
      if (
        isLandscapeThumb &&
        /\btranslate\s*:/i.test(tag) &&
        /\bscale\s*:\s*1\.\d/i.test(tag)
      ) {
        return {
          ok: false,
          error:
            "⛔ PROHIBIDO posicionar retratos a ciegas con 'scale' + 'translate' manuales en <Img /> (causa cabezas desproporcionadas y texto encima de ojos). Normaliza tus retratos con 'enhance_subject' (framing: 'bust') y móntalos en <PodcastHeroQuote />, <RivalryDualPortrait />, <BrandHistoryBanner /> o <MultiSubjectRow />.",
        };
      }
    }

    // 2c. Reject baking fake YouTube video duration pills (e.g. "18:26", "14:25") into the thumbnail canvas
    if (isLandscapeThumb && />\s*\d{1,2}:\d{2}\s*</.test(code)) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO dibujar un reloj falso de duración de YouTube (ej. '18:26' o '14:25') dentro de la miniatura. YouTube agrega automáticamente su propia etiqueta de duración en la esquina inferior derecha.",
      };
    }

    // 3. Reject faking a brand logo with a lucide-react icon OR a hand-drawn inline <svg> icon on thumbnails!
    if (
      isLandscapeThumb &&
      (/\bimport\s*\{[^}]*\b(?:Ghost|Bird|Camera|Music|Play|Tv|Smartphone|ShoppingBag)\b[^}]*\}\s*from\s*['"]lucide-react['"]/.test(code) ||
        (!/@nexus-design-composer\b/.test(code) &&
          /<svg\b[^>]*viewBox=/i.test(code) &&
          /<(?:RivalryDualPortrait|BrandHistoryBanner|PodcastHeroQuote|DocumentaryPoster)\b/.test(code)))
    ) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO dibujar logos de marcas a mano con '<svg>' casero ni con íconos de 'lucide-react' (ej. fantasma tipo Pac-Man). Descarga SIEMPRE el logo oficial real con 'download_web_image' y pásalo en el campo 'logo' de 'compose_design' o 'refine_design' (el servidor le quita el fondo blanco automáticamente!).",
      };
    }

    // 4. Require declarative compose_design OR a closed Studio Archetype / full DesignBlocks layout on landscape thumbnails
    const isComposedByEngine = /@nexus-design-composer\b/.test(code);
    const usesClosedArchetype = /<(?:BrandHistoryBanner|RivalryDualPortrait|PodcastHeroQuote|DocumentaryPoster|CreatorReaction|EditorialCollage|SplitCompare|BrutalStat|ProductShowcase3D)\b/.test(code);
    const usesFullLegoBlocks = /<(?:MultiSubjectRow|FramedPhoto|MagazineMasthead|OfferBurstBadge|CensoredBar|MultiColumnBackdrop|GrungeBrushBanner)\b/.test(code);
    if (isLandscapeThumb && !isComposedByEngine && !usesClosedArchetype && !usesFullLegoBlocks) {
      return {
        ok: false,
        error:
          "⛔ NO ESCRIBAS MINIATURAS 1280×720 CON TSX/CSS A MANO: usa la herramienta declarativa 'compose_design' (POST /design/compose) pasando SOLO JSON de dirección creativa (template: 'podcast_hero_quote' | 'rivalry_dual' | 'brand_history' | 'documentary_poster' | 'creator_reaction' | 'editorial_collage' | 'split_compare' | 'brutal_stat' | 'product_3d', tus fotos reales y el copy). El servidor normaliza cabezas 1:1, alinea ojos, evita colisiones, crea 3 variantes A/B/C y genera la Vista Rayos X automáticamente. Luego ajusta con 'refine_design' sin escribir una línea de CSS!",
      };
    }

    // 5. Require a REAL photographic background on landscape thumbnails (reject flat/gradient empty backgrounds with only cutouts!)
    const hasRealScenePhoto =
      /\/media\/(?:web-images|stock|designs|ai-backgrounds|upscaled)\//i.test(code) ||
      /<(?:BrandHistoryBanner|DocumentaryPoster|RivalryDualPortrait|PodcastHeroQuote|SplitCompare|EditorialCollage|PhotoBackdrop|MultiColumnBackdrop|PaperTextureOverlay)\b/.test(code);
    if (isLandscapeThumb && !hasRealScenePhoto) {
      return {
        ok: false,
        error:
          "⛔ DISEÑO RECHAZADO: Tu miniatura no tiene fotografía real de fondo (solo recortes flotando sobre un fondo plano/gradiente vacío). Descarga una fotografía real de escenario/oficina/edificio/Silicon Valley/ciudad con 'download_web_image' o 'select_stock' y úsala como fondo en <RivalryDualPortrait />, <BrandHistoryBanner />, <DocumentaryPoster /> o <PhotoBackdrop />.",
      };
    }
  }

  // ANTI-STICK-FIGURE GUARDRAIL (Applies to ALL videos, Reels & motion graphics!):
  // Reject crude hand-drawn inline <svg> illustrations (e.g. stick houses, poles, people made from <line>/<rect>/<path>).
  if (!/@nexus-design-composer\b/.test(code)) {
    const svgBlocks = code.match(/<svg\b[\s\S]*?<\/svg>/gi) || [];
    for (const block of svgBlocks) {
      const openTag = block.match(/<svg\b[^>]*>/i)?.[0] || "";
      const wMatch = openTag.match(/\bwidth\s*=\s*(?:\{\s*(\d+)\s*\}|["'](\d+)(?:px)?["'])/i);
      const hMatch = openTag.match(/\bheight\s*=\s*(?:\{\s*(\d+)\s*\}|["'](\d+)(?:px)?["'])/i);
      const wNum = wMatch ? Number(wMatch[1] || wMatch[2]) : 0;
      const hNum = hMatch ? Number(hMatch[1] || hMatch[2]) : 0;
      const isTinyIcon = wNum > 0 && wNum <= 64 && hNum > 0 && hNum <= 64;
      const primitiveCount = (block.match(/<(?:line|rect|circle|ellipse|polygon|polyline|path)\b/gi) || []).length;
      if (!isTinyIcon && primitiveCount >= 4) {
        return {
          ok: false,
          error:
            "⛔ PROHIBIDO dibujar ilustraciones, objetos, casas o escenas a mano con '<svg>' primitivo (<line>/<rect>/<path> caseros se ven amateur). Usa SIEMPRE: (1) componentes cinematográficos de '../MotionGraphicsKit' (CinematicCamera, FilmAtmosphere, KineticHeadline, EditorialHighlightCard, DocumentStampCard, NotificationStack, HeroMetricCard, SplitCompareStage, CalloutStage, EditorialPhotoPin, ProcessFlowStrip, VectorShowcase, MotionLottie), (2) vectores profesionales multicolor/duotone de 200,000+ en Iconify con 'search_vectors' + 'select_vector' o ilustraciones con 'search_illustrations', o (3) fotos/videos B-roll reales.",
        };
      }
    }
  }

  // Ensure React is imported if JSX or React namespace is used without explicit import
  if (!/\bimport\s+(?:React\b|\*\s+as\s+React\b)/.test(code) && /\bReact\./.test(code)) {
    code = `import React from "react";\n${code}`;
  }

  // Ensure a default export exists so src/custom/index.tsx can always mount it cleanly
  if (!/\bexport\s+default\b/.test(code)) {
    const safeIdentifier = id.replace(/[^A-Za-z0-9_$]/g, "");
    const namedMatches = Array.from(
      code.matchAll(/\bexport\s+(?:const|let|function|class)\s+([A-Z][A-Za-z0-9_$]*)/g),
    ).map((m) => m[1]);

    const preferredExport =
      namedMatches.find((name) => name === safeIdentifier) ||
      namedMatches.find((name) => name.toLowerCase() === safeIdentifier.toLowerCase()) ||
      namedMatches[0];

    if (preferredExport) {
      code = `${code.trimEnd()}\n\nexport default ${preferredExport};\n`;
    } else {
      return {
        ok: false,
        error: `No se encontró un componente exportado en el código. Exporta tu componente con "export default ${safeIdentifier};" o "export const ${safeIdentifier}: React.FC = () => ...".`,
      };
    }
  }

  return { ok: true, code };
}

export function readCustomRegistry(projectRoot: string): CustomCompositionMeta[] {
  const regPath = getRegistryPath(projectRoot);
  if (!fs.existsSync(regPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(regPath, "utf-8"));
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item.id === "string" && /^[A-Za-z0-9-]+$/.test(item.id))
      : [];
  } catch {
    return [];
  }
}

export function generateCustomIndexSource(entries: CustomCompositionMeta[]): string {
  if (entries.length === 0) {
    return `import React from "react";\n\n// Auto-generated by server/index.ts\nexport const CUSTOM_COMPOSITION_MAP: Record<string, { component: React.ComponentType<any>; durationInFrames: number; fps: number; width: number; height: number; defaultProps: Record<string, any> }> = {};\nexport const CustomCompositions: React.FC = () => {\n  return null;\n};\n`;
  }

  const imports: string[] = [
    `import React from "react";`,
    `import { Composition, Folder } from "remotion";`,
  ];

  const compNodes: string[] = [];
  const mapEntries: string[] = [];

  entries.forEach((entry, idx) => {
    const varName = `CustomComp_${idx}`;
    const importBase = entry.fileName.replace(/\.tsx?$/i, "");
    imports.push(`import ${varName} from "./${importBase}";`);

    const defaultPropsJson = JSON.stringify(entry.defaultProps ?? {});
    mapEntries.push(
      `  ${JSON.stringify(entry.id)}: { component: ${varName} as React.ComponentType<any>, durationInFrames: ${entry.durationInFrames}, fps: ${entry.fps}, width: ${entry.width}, height: ${entry.height}, defaultProps: ${defaultPropsJson} },`,
    );
    compNodes.push(`      <Composition
        id=${JSON.stringify(entry.id)}
        component={${varName} as React.ComponentType<any>}
        durationInFrames={${entry.durationInFrames}}
        fps={${entry.fps}}
        width={${entry.width}}
        height={${entry.height}}
        defaultProps={${defaultPropsJson}}
        calculateMetadata={({ props }: { props: Record<string, any> }) => {
          const fps = typeof props?.fps === "number" && props.fps >= 15 && props.fps <= 60 ? props.fps : ${entry.fps};
          const durationInFrames =
            typeof props?.durationInFrames === "number" && props.durationInFrames >= 1
              ? Math.round(props.durationInFrames)
              : typeof props?.durationInSeconds === "number" && props.durationInSeconds > 0
                ? Math.max(1, Math.round(props.durationInSeconds * fps))
                : ${entry.durationInFrames};
          const width = typeof props?.width === "number" && props.width >= 320 && props.width <= 3840 ? Math.round(props.width) : ${entry.width};
          const height = typeof props?.height === "number" && props.height >= 320 && props.height <= 3840 ? Math.round(props.height) : ${entry.height};
          return { durationInFrames, fps, width, height };
        }}
      />`);
  });

  return `${imports.join("\n")}\n\n// Auto-generated by server/index.ts — do not edit manually\nexport const CUSTOM_COMPOSITION_MAP: Record<string, { component: React.ComponentType<any>; durationInFrames: number; fps: number; width: number; height: number; defaultProps: Record<string, any> }> = {\n${mapEntries.join("\n")}\n};\n\nexport const CustomCompositions: React.FC = () => {\n  return (\n    <Folder name="Custom">\n${compNodes.join("\n")}\n    </Folder>\n  );\n};\n`;
}

export function snapshotCustomState(projectRoot: string, fileName: string): CustomStateSnapshot {
  const customDir = getCustomDir(projectRoot);
  fs.mkdirSync(customDir, { recursive: true });
  const regPath = getRegistryPath(projectRoot);
  const idxPath = getCustomIndexPath(projectRoot);
  const targetFilePath = path.join(customDir, fileName);

  return {
    registryRaw: fs.existsSync(regPath) ? fs.readFileSync(regPath, "utf-8") : null,
    indexRaw: fs.existsSync(idxPath) ? fs.readFileSync(idxPath, "utf-8") : null,
    targetFilePath,
    targetFileRaw: fs.existsSync(targetFilePath) ? fs.readFileSync(targetFilePath, "utf-8") : null,
  };
}

export function restoreCustomState(projectRoot: string, snap: CustomStateSnapshot): void {
  const regPath = getRegistryPath(projectRoot);
  const idxPath = getCustomIndexPath(projectRoot);

  if (snap.targetFileRaw !== null) {
    fs.writeFileSync(snap.targetFilePath, snap.targetFileRaw, "utf-8");
  } else if (fs.existsSync(snap.targetFilePath)) {
    fs.unlinkSync(snap.targetFilePath);
  }

  if (snap.registryRaw !== null) {
    fs.writeFileSync(regPath, snap.registryRaw, "utf-8");
  } else if (fs.existsSync(regPath)) {
    fs.unlinkSync(regPath);
  }

  if (snap.indexRaw !== null) {
    fs.writeFileSync(idxPath, snap.indexRaw, "utf-8");
  }
}

export function writeCustomRegistryAndIndex(
  projectRoot: string,
  entries: CustomCompositionMeta[],
): void {
  const customDir = getCustomDir(projectRoot);
  fs.mkdirSync(customDir, { recursive: true });
  fs.writeFileSync(getRegistryPath(projectRoot), JSON.stringify(entries, null, 2) + "\n", "utf-8");
  fs.writeFileSync(getCustomIndexPath(projectRoot), generateCustomIndexSource(entries), "utf-8");
}

let mutationQueue: Promise<unknown> = Promise.resolve();

export function withCustomMutationLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = mutationQueue.then(fn, fn);
  mutationQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
