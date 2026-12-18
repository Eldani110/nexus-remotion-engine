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

// Remotion <Composition id="..."> only allows [A-Za-z0-9-] (underscores fail silently at registration!)
const SAFE_ID_REGEX = /^[A-Za-z][A-Za-z0-9-]{1,63}$/;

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
  // Auto-sanitize underscores and spaces into hyphens so Remotion <Composition id> never rejects e.g. "CostoDelNo_V1"
  const id = String(rawId || "")
    .trim()
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!SAFE_ID_REGEX.test(id)) {
    return {
      ok: false,
      error: `ID de composición inválido "${rawId}". Debe empezar con letra y contener solo letras, números o "-" (2 a 64 caracteres, sin espacios ni símbolos especiales).`,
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
    // 1. Reject manual zigzag/teeth banner loops (while ALLOWING clean diagonal/geometric clipPath: polygon(...) splits!)
    if (
      /\bclipPath\s*:\s*[^,\n}]*(?:torn|jagged|zigzag)/i.test(code) ||
      /const\s+(?:tornBottom|tornTop|BANNER_PATH|teeth)\b/i.test(code) ||
      /for\s*\([^)]*\)\s*\{[\s\S]{0,260}(?:teeth|pts\.push)/i.test(code)
    ) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO dibujar banners rasgados en zigzag con bucles for de dientes manuales. Importa <GrungeBrushBanner /> desde '../ThumbnailArchetypes' (que usa brocha grunge real con desplazamiento fractal SVG).",
      };
    }

    // 2. Reject ANY maskImage / WebkitMaskImage usage in static graphics (even via constants like MASK_L / MASK_R!)
    if (/\b(?:WebkitMaskImage|maskImage)\s*:/i.test(code)) {
      return {
        ok: false,
        error:
          "⛔ PROHIBIDO usar maskImage / WebkitMaskImage en diseños estáticos o miniaturas (produce recortes fantasmas borrosos en hombros). Usa retratos limpios normalizados con 'enhance_subject' (framing: 'bust') y ancla su base al borde inferior del lienzo.",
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
            "⛔ PROHIBIDO fijar width y height simultáneamente en un <Img /> sin especificar objectFit: 'cover' o 'contain' (deforma y aplasta la imagen). Añade objectFit: 'contain' / 'cover' o usa height + width: 'auto'.",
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
          "⛔ PROHIBIDO dibujar logos de marcas a mano con '<svg>' casero ni con íconos de 'lucide-react' (ej. fantasma tipo Pac-Man). Descarga SIEMPRE el logo oficial real con 'download_web_image' y úsalo en <Img />.",
      };
    }

    // 4. Require a REAL photographic background/asset on landscape thumbnails (reject flat/gradient empty backgrounds with zero real photos!)
    const hasRealScenePhoto =
      /\/media\/(?:web-images|stock|designs|ai-backgrounds|upscaled|cutouts)\//i.test(code) ||
      /<(?:BrandHistoryBanner|DocumentaryPoster|RivalryDualPortrait|PodcastHeroQuote|SplitCompare|EditorialCollage|PhotoBackdrop|MultiColumnBackdrop|StudioStageBackdrop|PaperTextureOverlay)\b/.test(code);
    if (isLandscapeThumb && !hasRealScenePhoto) {
      return {
        ok: false,
        error:
          "⛔ DISEÑO RECHAZADO: Tu miniatura no tiene fotografía real de fondo (solo texto sobre fondo vacío). Descarga una fotografía real con 'download_web_image', 'select_stock' o 'select_ai_background' y móntala como fondo en tu composición TSX.",
      };
    }
  }

  // MOTION GRAPHICS & REELS STRUCTURAL ALIGNMENT GUARDRAIL (9:16, 16:9 & 1:1):
  // Prevents freeform videos from stacking cards/text with raw `position: "absolute"` coordinates
  // calculated by eye (which causes off-center misalignment, dead space, and safe-zone bleed).
  const isMotionGraphicsVideo =
    (meta?.durationInFrames ?? 0) > 20 &&
    !/@nexus-youtube-modular\b/.test(code) &&
    !/@nexus-design-composer\b/.test(code);
  const isVerticalCanvas = (meta?.height ?? 0) > (meta?.width ?? 0);
  const isSquareCanvas =
    meta?.width && meta?.height ? Math.abs(meta.width - meta.height) <= 120 : false;
  const recommendedSafePreset = isVerticalCanvas
    ? "reels_tiktok"
    : isSquareCanvas
      ? "square"
      : "youtube";

  if (isMotionGraphicsVideo) {
    const usesSafeCanvas =
      /<SafeCanvas\b/.test(code) ||
      /\buseSafeArea\s*\(/.test(code) ||
      /<(?:SplitCompareStage|CalloutStage|HeroMetricCard|EditorialHighlightCard|DocumentStampCard|ProcessFlowStrip)\b/.test(code);
    const absPosCount = (code.match(/\bposition\s*:\s*['"]absolute['"]/g) || []).length;
    if (!usesSafeCanvas && absPosCount >= 4) {
      return {
        ok: false,
        error: `⛔ MAQUETACIÓN RECHAZADA (SIN <SafeCanvas>): Detectamos múltiples elementos con \`position: 'absolute'\` calculados a ojo en un video de Motion Graphics sin usar \`<SafeCanvas>\` (esto produce desalineación, invasión de Safe Zones y grandes vacíos). Importa \`{ SafeCanvas, SafeStack, SafeRow, FitText, MotionScene, MotionItem }\` desde \`'../MotionGraphicsKit'\` (o \`'../LayoutKit'\`) y envuelve cada escena en \`<SafeCanvas preset="${recommendedSafePreset}" justify="center" align="center" gap={28} background={...}>\`.`,
      };
    }
    // Reject wrapping <SafeCanvas> inside a cropped <AbsoluteFill style={{ top: ..., height: ... }}>
    if (/<AbsoluteFill\s+style=\{\{[^}]*\btop\s*:\s*\d+[^}]*\bheight\s*:\s*\d+[^}]*\}\}>\s*<SafeCanvas\b/.test(code)) {
      return {
        ok: false,
        error: `⛔ <SafeCanvas> MAL ANIDADO: Metiste \`<SafeCanvas>\` dentro de \`<AbsoluteFill style={{ top, height }}>\`, lo que aplica doble margen y provoca falsos errores de desbalance. Usa \`<SafeCanvas preset="${recommendedSafePreset}" background={...} overlay={...} caption={...}>\` directamente a pantalla completa sin recortarlo con \`top\`/\`height\`.`,
      };
    }
    // Reject oversized fixed-height children (height: 1200..1600 + flexShrink: 0) inside <SafeCanvas> which break Flexbox centering
    if (/<SafeCanvas\b[\s\S]{0,300}\bheight\s*:\s*(?:1[2-9]\d{2})\b[\s\S]{0,120}\bflexShrink\s*:\s*0\b/.test(code)) {
      return {
        ok: false,
        error:
          "⛔ ALTURA FIJA DESBORDADA DENTRO DE <SafeCanvas>: Pusiste un hijo con `height: 1200+` y `flexShrink: 0` dentro de `<SafeCanvas>`, lo que desborda el stage y rompe el centrado vertical. Quita esa altura fija (usa `width: '100%'` o deja que `<SafeCanvas justify=\"center\" align=\"center\">` centre el contenido automáticamente; ya reserva 210px abajo para subtítulos en Reels 9:16).",
      };
    }
    // Reject importing SmartCaptions and then replacing it with a manual hand-sliced CAPS.find() caption component!
    const importedSmartCaptions = /\bimport\s*\{[^}]*\bSmartCaptions\b[^}]*\}\s*from\s*['"][^'"]*(?:LayoutKit|MotionGraphicsKit)['"]/.test(code);
    const renderedSmartCaptions = /<SmartCaptions\b/.test(code);
    const hasManualCapsFind = /\bCAPS\s*\.find\s*\(/.test(code);
    if (importedSmartCaptions && !renderedSmartCaptions && hasManualCapsFind) {
      return {
        ok: false,
        error:
          "⛔ SUBTÍTULOS MANUALES RECHAZADOS (IMPORTASTE <SmartCaptions> PERO NO LO USASTE): Importaste `SmartCaptions` pero escribiste un `<Caps />` casero con `CAPS.find(...)` que corta palabras sueltas y desincroniza del audio real. Reemplaza tu `<Caps />` manual por `<SmartCaptions audioUrl={AUDIO} wordsPerLine={4} animation=\"pop\" position=\"bottom\" />` montado UNA SOLA VEZ en la raíz FUERA de `<Sequence>`.",
      };
    }
    // Reject using <MotionScene> with ZERO <MotionItem> (MotionScene only coordinates child MotionItems!)
    if (/<MotionScene\b/.test(code) && !/<MotionItem\b/.test(code)) {
      return {
        ok: false,
        error:
          "⛔ <MotionScene> SIN <MotionItem>: Colocaste `<MotionScene>` pero NO envolviste tus titulares/tarjetas con `<MotionItem enter=\"slide-up\" delay={...}>` (por sí solo `<MotionScene>` es el proveedor de contexto y no anima los elementos hijos). Pon `<Bg />` en `background={<Bg />}` de `<SafeCanvas>` (o en la raíz) y dentro de `<SafeCanvas>` envuelve cada bloque con `<MotionScene durationInFrames={...} feel=\"snappy\" exit=\"fade\"><MotionItem enter=\"slide-up\" delay={0}>...</MotionItem></MotionScene>` para lograr física real a 30fps con entradas y salidas coordinadas.",
      };
    }
  }

  // STATIC INTEGRITY GUARDS (0.01s before Chromium): catch blank scenes, undefined asset refs & non-sequential timelines!
  if (!/@nexus-youtube-modular\b/.test(code) && !/@nexus-design-composer\b/.test(code)) {
    // 0. NON_SEQUENTIAL_TIMELINE: reject switching scenes/video clips via `BEATS.find(t >= b.s && t < b.e)` without
    //    mounting scenes in <Sequence> / <Series.Sequence> / <TransitionSeries.Sequence> (breaks Studio timeline & premountFor!)
    if ((meta?.durationInFrames ?? 0) > 20) {
      const usesTimeFindForScenes =
        /\b(?:BEATS|SCENES|SHOTS|CLIPS|ACTS|SLIDES)\s*\.find\s*\(/.test(code) ||
        /\.find\s*\(\s*\([^)]*\)\s*=>\s*[^)]*(?:t|sec|time|frame)\s*>=/.test(code);
      const mountsScenesInSeries = /<(?:TransitionSeries|Series)\.Sequence\b/.test(code);
      const hasVisualSequence = /<Sequence\b[^>]*>(?:\s*(?:<(?!Audio\b)|\{))/.test(code);
      if (usesTimeFindForScenes && !mountsScenesInSeries && !hasVisualSequence) {
        return {
          ok: false,
          error:
            "⛔ LÍNEA DE TIEMPO NO SECUENCIAL RECHAZADA: Estás cambiando escenas/clips con '.find(...)' en un solo componente global en vez de montar cada escena en su propio '<Sequence name={...} from={startF} durationInFrames={endF - startF} premountFor={30}>' (o '<Series.Sequence>'). Eso rompe la línea de tiempo secuencial en Remotion Studio y causa flashes negros al cambiar de video porque anula 'premountFor'. Mapea tus escenas con 'BEATS.map((b, i) => <Sequence key={i} name={`Escena ${i + 1}`} from={Math.round(b.s * FPS)} durationInFrames={Math.max(1, Math.round(b.e * FPS) - Math.round(b.s * FPS))} premountFor={30}>...</Sequence>)' (o '<Series>').",
        };
      }
    }

    // 0B. LOCAL_FRAME_CAPTION_INSIDE_SEQUENCE: catch custom Caption component reading local useCurrentFrame()
    //     with NO scene offset while mounted inside <SafeCanvas caption={<MyCaption />} /> inside <Sequence>!
    if ((meta?.durationInFrames ?? 0) > 20 && !/<SmartCaptions\b/.test(code)) {
      const capPropMatch = code.match(/\bcaption\s*=\s*\{\s*<([A-Z][A-Za-z0-9_]*)\s*\/>\s*\}/);
      const usesSceneSequences = /<(?:Series\.)?Sequence\b/.test(code);
      if (capPropMatch && usesSceneSequences) {
        const capCompName = capPropMatch[1];
        const compDefRe = new RegExp(
          `const\\s+${capCompName}(?:\\s*:\\s*React\\.FC(?:<[^>]*>)?)?\\s*=\\s*\\(\\s*\\)\\s*=>`,
        );
        if (compDefRe.test(code)) {
          return {
            ok: false,
            error: `⛔ SUBTÍTULOS DESINCRONIZADOS (<${capCompName} /> SIN OFFSET DENTRO DE <Sequence>): Montaste '<${capCompName} />' (sin recibir el segundo inicial de la escena) dentro de '<SafeCanvas caption={...}>' adentro de un '<Sequence>'. En Remotion, 'useCurrentFrame()' se reinicia a 0 en cada '<Sequence>', así que tus subtítulos volverían a 00:00 en cada escena! Usa el componente oficial '<SmartCaptions words={...} segments={...} />' importado de '../LayoutKit' y móntalo UNA SOLA VEZ en la raíz del video (FUERA de los '<Sequence>').`,
          };
        }
      }
    }

    // 1. UNDEFINED_ASSET_KEY: detect `const A = { ... "/media/..." }` referenced via a nonexistent key (e.g. `A.camera` -> undefined)
    const assetDictRe = /\bconst\s+(A|ASSETS|MEDIA|SFX|V|VIDEOS|IMG|IMAGES)\s*(?::[^=]+)?=\s*\{([\s\S]*?)\};/g;
    let dm: RegExpExecArray | null;
    while ((dm = assetDictRe.exec(code)) !== null) {
      const objName = dm[1];
      const body = dm[2];
      if (!/\/media\/|https?:\/\//i.test(body)) continue;
      const definedKeys = new Set<string>();
      const keyRe = /(?:^|[\n,{])\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*:/g;
      let km: RegExpExecArray | null;
      while ((km = keyRe.exec(body)) !== null) {
        definedKeys.add(km[1]);
      }
      if (definedKeys.size === 0) continue;
      const refRe = new RegExp(`\\b${objName}\\.([A-Za-z_$][A-Za-z0-9_$]*)\\b`, "g");
      let rm: RegExpExecArray | null;
      while ((rm = refRe.exec(code)) !== null) {
        const prop = rm[1];
        if (!definedKeys.has(prop)) {
          return {
            ok: false,
            error: `⛔ ASSET INEXISTENTE (${objName}.${prop}): Referenciaste '${objName}.${prop}' pero '${prop}' NO está definido en 'const ${objName} = { ... }' (evaluará a undefined y romperá <Audio>/<Img>/<OffthreadVideo> con !ERROR). Claves válidas en ${objName}: ${Array.from(definedKeys).join(", ")}.`,
          };
        }
      }
    }

    // 2. UNHANDLED_BEAT_KIND: detect `kind: "solid"` in BEATS/SCENES arrays that is NEVER handled by `kind === "solid"` or `case "solid":`
    const kindDeclRe = /\bkind\s*:\s*["']([A-Za-z0-9_-]+)["']/g;
    const declaredKinds = new Set<string>();
    let gm: RegExpExecArray | null;
    while ((gm = kindDeclRe.exec(code)) !== null) {
      declaredKinds.add(gm[1]);
    }
    const usesExplicitKindBranches = /\.\s*kind\s*===\s*["']/.test(code);
    if (declaredKinds.size >= 2 && usesExplicitKindBranches) {
      const missingKinds: string[] = [];
      for (const k of declaredKinds) {
        const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const handledRe = new RegExp(
          `(?:===|!==)\\s*["']${escaped}["']|\\bcase\\s+["']${escaped}["']\\s*:|\\b${escaped}\\s*:\\s*(?:\\(|<|[A-Z])`,
        );
        if (!handledRe.test(code)) {
          missingKinds.push(k);
        }
      }
      // Only reject if there isn't a clear catch-all return after if-returns (i.e. ternary chain `{beat.kind === ... ? ... : null}`)
      const hasTernaryKindChain = /\{\s*[A-Za-z_$][A-Za-z0-9_$]*\.kind\s*===\s*["']/.test(code);
      if (missingKinds.length > 0 && hasTernaryKindChain) {
        return {
          ok: false,
          error: `⛔ ESCENA VACÍA / SIN RENDERIZAR (kind: ${missingKinds.map((x) => `"${x}"`).join(", ")}): Definiste escenas con kind ${missingKinds.map((x) => `"${x}"`).join(", ")} pero tu componente de escena nunca las renderiza (saldrían en NEGRO/VACÍO en el video). Añade el caso correspondiente (ej. beat.kind === "hero" || beat.kind === "${missingKinds[0]}") antes de compilar.`,
        };
      }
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

  // ZERO-GAP FRAME ARITHMETIC & ZERO-FLASH PREMOUNT NORMALIZER (Reels & Motion Graphics):
  // 1. Replace `Math.round((endExpr - startExpr) * fpsExpr)` with `(Math.round((endExpr) * fpsExpr) - Math.round((startExpr) * fpsExpr))`
  //    so consecutive <Sequence from={Math.round(b.s * FPS)} durationInFrames={...}> NEVER leave 1-frame black gaps (33ms)!
  // 2. Auto-inject `premountFor={30}` on visual <Sequence> / <Series.Sequence> blocks (skipping audio-only & layout="none")
  //    so <OffthreadVideo> and <Img> decode 1s ahead with 0ms black flash in live playback & Studio!
  if (!/@nexus-youtube-modular\b/.test(code) && !/@nexus-design-composer\b/.test(code)) {
    code = code.replace(
      /Math\.round\(\s*\(\s*([A-Za-z_$][A-Za-z0-9_$.]*)\s*-\s*([A-Za-z_$][A-Za-z0-9_$.]*)\s*\)\s*\*\s*([A-Za-z0-9_$.]+)\s*\)/g,
      "(Math.round(($1) * $3) - Math.round(($2) * $3))",
    );
    code = code.replace(
      /<((?:Series\.)?Sequence)\b([^>]*?)>(\s*(?:<(?!Audio\b)|\{))/g,
      (full, tagName: string, attrs: string, nextStart: string) => {
        if (/\bpremountFor\b/.test(attrs) || /\blayout\s*=\s*(?:["']none["']|\{\s*["']none["']\s*\})/.test(attrs)) {
          return full;
        }
        return `<${tagName}${attrs} premountFor={30}>${nextStart}`;
      },
    );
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

const MAX_ACTIVE_CUSTOM_COMPOSITIONS = 25;

export function writeCustomRegistryAndIndex(
  projectRoot: string,
  entries: CustomCompositionMeta[],
): void {
  const customDir = getCustomDir(projectRoot);
  fs.mkdirSync(customDir, { recursive: true });

  // Auto-archive oldest custom compositions when active count exceeds MAX_ACTIVE_CUSTOM_COMPOSITIONS
  // so Rspack/Webpack & Remotion Studio stay ultra-fast (< 500MB RAM instead of 4.4GB RAM / 300+ files!).
  let activeEntries = entries;
  if (entries.length > MAX_ACTIVE_CUSTOM_COMPOSITIONS) {
    const sorted = [...entries].sort((a, b) => {
      const ta = Date.parse(a.updatedAt || "") || 0;
      const tb = Date.parse(b.updatedAt || "") || 0;
      return tb - ta;
    });
    activeEntries = sorted.slice(0, MAX_ACTIVE_CUSTOM_COMPOSITIONS);
    const activeFileNames = new Set(activeEntries.map((c) => c.fileName));
    const overflow = sorted.slice(MAX_ACTIVE_CUSTOM_COMPOSITIONS);
    const archiveDir = path.join(projectRoot, "src", "custom-archive");
    try {
      fs.mkdirSync(archiveDir, { recursive: true });
      for (const old of overflow) {
        if (!old.fileName || activeFileNames.has(old.fileName)) continue;
        const srcFile = path.join(customDir, old.fileName);
        const dstFile = path.join(archiveDir, old.fileName);
        if (fs.existsSync(srcFile)) {
          fs.renameSync(srcFile, dstFile);
        }
      }
    } catch (archErr) {
      console.warn("[customCompositions] Auto-archive warning:", archErr);
    }
  }

  // Guarantee index.tsx NEVER imports a missing .tsx file on disk
  activeEntries = activeEntries.filter((c) => c.fileName && fs.existsSync(path.join(customDir, c.fileName)));

  fs.writeFileSync(getRegistryPath(projectRoot), JSON.stringify(activeEntries, null, 2) + "\n", "utf-8");
  fs.writeFileSync(getCustomIndexPath(projectRoot), generateCustomIndexSource(activeEntries), "utf-8");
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
