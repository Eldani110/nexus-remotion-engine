import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { renderStill, selectComposition } from "@remotion/renderer";
import { removeBackground } from "@imgly/background-removal-node";
import { upscaleImageBufferWaifu2x } from "./upscaleImageService";
import { fetchRemoteImageWithRetry } from "./webImageService";
import {
  auditCompositionLayoutGeometry,
  type CanvasRect,
  type FrameLayoutAuditResult,
} from "./layoutAuditService";

export interface DesignPresetDefinition {
  id: string;
  label: string;
  width: number;
  height: number;
  aspectRatio: string;
  isThumbnail?: boolean;
}

export const SERVER_DESIGN_PRESETS: Record<string, DesignPresetDefinition> = {
  youtube_thumbnail: { id: "youtube_thumbnail", label: "Miniatura YouTube 720p", width: 1280, height: 720, aspectRatio: "16:9", isThumbnail: true },
  youtube_thumbnail_hd: { id: "youtube_thumbnail_hd", label: "Miniatura YouTube 1080p", width: 1920, height: 1080, aspectRatio: "16:9", isThumbnail: true },
  instagram_post: { id: "instagram_post", label: "Post Cuadrado 1:1", width: 1080, height: 1080, aspectRatio: "1:1" },
  instagram_portrait: { id: "instagram_portrait", label: "Post / Carrusel 4:5", width: 1080, height: 1350, aspectRatio: "4:5" },
  story_cover: { id: "story_cover", label: "Portada Reel / Story 9:16", width: 1080, height: 1920, aspectRatio: "9:16" },
  infographic_vertical: { id: "infographic_vertical", label: "Infografía Vertical", width: 1080, height: 2160, aspectRatio: "1:2" },
  infographic_tall: { id: "infographic_tall", label: "Infografía Larga", width: 1080, height: 3200, aspectRatio: "9:27" },
  twitter_card: { id: "twitter_card", label: "Card X / LinkedIn", width: 1600, height: 900, aspectRatio: "16:9" },
  flyer_a4: { id: "flyer_a4", label: "Flyer Vertical A4", width: 1240, height: 1754, aspectRatio: "1:1.414" },
};

function sanitizeStem(raw: string, fallback: string): string {
  const cleaned = String(raw || "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

async function encodeForVisionPreview(filePath: string, maxSide = 1280): Promise<string> {
  const buf = await sharp(filePath)
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

/**
 * Generates a realistic 240px-wide mobile YouTube feed thumbnail legibility check image
 * framed on a dark mobile card so the AI agent can visually verify small-screen readability.
 */
async function buildThumbnailLegibilityCheck(sourcePngPath: string, outputPath: string): Promise<string> {
  const thumbW = 240;
  const thumbH = 135;
  const resizedThumb = await sharp(sourcePngPath)
    .resize(thumbW, thumbH, { fit: "cover" })
    .png()
    .toBuffer();

  const cardW = 360;
  const cardH = 220;
  const frameSvg = Buffer.from(
    `<svg width="${cardW}" height="${cardH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${cardW}" height="${cardH}" rx="14" fill="#0f0f0f"/>
      <text x="16" y="24" fill="#a3a3a3" font-family="DejaVu Sans, Arial, sans-serif" font-size="11" font-weight="700">TEST LEGIBILIDAD MÓVIL (240px ancho real)</text>
      <rect x="16" y="34" width="${thumbW}" height="${thumbH}" rx="8" fill="#1e293b"/>
      <rect x="${16 + thumbW - 44}" y="${34 + thumbH - 22}" width="38" height="16" rx="4" fill="rgba(0,0,0,0.85)"/>
      <text x="${16 + thumbW - 25}" y="${34 + thumbH - 10}" text-anchor="middle" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="10" font-weight="700">12:34</text>
      <circle cx="30" cy="190" r="12" fill="#334155"/>
      <rect x="50" y="180" width="190" height="9" rx="4" fill="#e5e5e5"/>
      <rect x="50" y="195" width="130" height="7" rx="3" fill="#737373"/>
      <text x="270" y="88" fill="#facc15" font-family="DejaVu Sans, Arial, sans-serif" font-size="11" font-weight="700">¿Se lee bien</text>
      <text x="270" y="104" fill="#facc15" font-family="DejaVu Sans, Arial, sans-serif" font-size="11" font-weight="700">el título?</text>
      <text x="270" y="124" fill="#94a3b8" font-family="DejaVu Sans, Arial, sans-serif" font-size="10">¿Alto contraste?</text>
      <text x="270" y="140" fill="#94a3b8" font-family="DejaVu Sans, Arial, sans-serif" font-size="10">¿Sujeto claro?</text>
    </svg>`,
  );

  await sharp(frameSvg)
    .composite([{ input: resizedThumb, left: 16, top: 34 }])
    .jpeg({ quality: 90 })
    .toFile(outputPath);

  return `data:image/jpeg;base64,${fs.readFileSync(outputPath).toString("base64")}`;
}

export interface VisualBalanceMetrics {
  leftWeightPct: number;
  rightWeightPct: number;
  topWeightPct: number;
  bottomWeightPct: number;
  quadrants: {
    topLeftPct: number;
    topRightPct: number;
    bottomLeftPct: number;
    bottomRightPct: number;
  };
  deadVoidPct: number;
  focalQuadrant: "top-left" | "top-right" | "bottom-left" | "bottom-right";
}

export interface DesignAuditIssue {
  code: string;
  severity: "error" | "warning";
  message: string;
  fix: string;
}

export interface DesignAuditReport {
  score: number; // 0..100
  pass: boolean;
  metrics: {
    width: number;
    height: number;
    darkPixelPct: number;
    brightPixelPct: number;
    contrastSpread: number;
    topBannerDeadMarginPct: number;
    bottomRightEdgeScore: number;
    portraitBalanceRatio?: number;
    visualBalance?: VisualBalanceMetrics;
  };
  issues: DesignAuditIssue[];
}

function computeVisualBalanceFromLums(lums: Uint8Array, w: number, h: number): VisualBalanceMetrics {
  const halfW = Math.floor(w / 2);
  const halfH = Math.floor(h / 2);
  let tl = 0;
  let tr = 0;
  let bl = 0;
  let br = 0;

  // 8x6 coarse grid for dead-void measurement
  const cols = 8;
  const rows = 6;
  const cellEnergy = new Float64Array(cols * rows);
  const cellCount = new Uint32Array(cols * rows);

  for (let y = 1; y < h - 1; y++) {
    const rowOff = y * w;
    const gr = Math.min(rows - 1, Math.floor((y / h) * rows));
    for (let x = 1; x < w - 1; x++) {
      const c = lums[rowOff + x];
      const gx = Math.abs(lums[rowOff + (x + 1)] - lums[rowOff + (x - 1)]);
      const gy = Math.abs(lums[rowOff + w + x] - lums[rowOff - w + x]);
      // Edge energy + gentle luminance lift so bright focal zones also register weight
      const e = gx + gy + (c > 165 ? 8 : 0);
      if (y < halfH) {
        if (x < halfW) tl += e;
        else tr += e;
      } else {
        if (x < halfW) bl += e;
        else br += e;
      }
      const gc = Math.min(cols - 1, Math.floor((x / w) * cols));
      const ci = gr * cols + gc;
      cellEnergy[ci] += gx + gy;
      cellCount[ci]++;
    }
  }

  const totalE = Math.max(1, tl + tr + bl + br);
  const topLeftPct = Number(((tl / totalE) * 100).toFixed(1));
  const topRightPct = Number(((tr / totalE) * 100).toFixed(1));
  const bottomLeftPct = Number(((bl / totalE) * 100).toFixed(1));
  const bottomRightPct = Number(((br / totalE) * 100).toFixed(1));

  const leftWeightPct = Number((topLeftPct + bottomLeftPct).toFixed(1));
  const rightWeightPct = Number((100 - leftWeightPct).toFixed(1));
  const topWeightPct = Number((topLeftPct + topRightPct).toFixed(1));
  const bottomWeightPct = Number((100 - topWeightPct).toFixed(1));

  let deadCells = 0;
  for (let i = 0; i < cols * rows; i++) {
    const avg = cellEnergy[i] / Math.max(1, cellCount[i]);
    if (avg < 5.5) deadCells++;
  }
  const deadVoidPct = Number(((deadCells / (cols * rows)) * 100).toFixed(1));

  const qPairs: Array<["top-left" | "top-right" | "bottom-left" | "bottom-right", number]> = [
    ["top-left", topLeftPct],
    ["top-right", topRightPct],
    ["bottom-left", bottomLeftPct],
    ["bottom-right", bottomRightPct],
  ];
  qPairs.sort((a, b) => b[1] - a[1]);

  return {
    leftWeightPct,
    rightWeightPct,
    topWeightPct,
    bottomWeightPct,
    quadrants: { topLeftPct, topRightPct, bottomLeftPct, bottomRightPct },
    deadVoidPct,
    focalQuadrant: qPairs[0][0],
  };
}

function srgbChannelToLinear(c: number): number {
  const s = Math.max(0, Math.min(255, c)) / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbChannelToLinear(r) + 0.7152 * srgbChannelToLinear(g) + 0.0722 * srgbChannelToLinear(b);
}

function parseCssRgb(raw?: string): [number, number, number] | null {
  if (!raw) return null;
  const m = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Automatic mathematical + static TSX quality gate for any rendered graphic design or thumbnail.
 * Measures real pixel darkness, luminance contrast, top-banner width utilization, YouTube 14:25 zone,
 * and flags known amateur TSX anti-patterns (ghost shoulder masks, zigzag manual banners, tiny fonts, fake CSS logos).
 */
export async function auditDesignImage(params: {
  imagePath: string;
  tsxSourcePath?: string;
  isThumbnail?: boolean;
}): Promise<DesignAuditReport> {
  const { imagePath, tsxSourcePath, isThumbnail = false } = params;
  const origMeta = await sharp(imagePath).metadata();
  const sampleW = 320;
  const sampleH = Math.max(120, Math.round(sampleW * ((origMeta.height || 720) / Math.max(1, origMeta.width || 1280))));

  const { data, info } = await sharp(imagePath)
    .resize(sampleW, sampleH, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPx = info.width * info.height;
  const lums = new Uint8Array(totalPx);
  let darkCount = 0;
  let brightCount = 0;
  for (let i = 0; i < totalPx; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    lums[i] = lum;
    if (lum < 28) darkCount++;
    if (lum > 215) brightCount++;
  }

  const sortedLums = Array.from(lums).sort((a, b) => a - b);
  const p10 = sortedLums[Math.floor(totalPx * 0.1)] || 0;
  const p95 = sortedLums[Math.floor(totalPx * 0.95)] || 0;
  const contrastSpread = p95 - p10;
  const darkPixelPct = Number(((darkCount / Math.max(1, totalPx)) * 100).toFixed(1));
  const brightPixelPct = Number(((brightCount / Math.max(1, totalPx)) * 100).toFixed(1));

  // Check if top banner has large empty dark margins left/right (tiny narrow headline centered in black bar)
  const topBandH = Math.max(10, Math.round(info.height * 0.13));
  const sideW = Math.max(10, Math.round(info.width * 0.18));
  let sideDark = 0;
  let sideTotal = 0;
  let centerBright = 0;
  let centerTotal = 0;
  for (let y = 0; y < topBandH; y++) {
    for (let x = 0; x < info.width; x++) {
      const lum = lums[y * info.width + x];
      if (x < sideW || x >= info.width - sideW) {
        sideTotal++;
        if (lum < 24) sideDark++;
      } else if (x >= Math.round(info.width * 0.28) && x <= Math.round(info.width * 0.72)) {
        centerTotal++;
        if (lum > 140) centerBright++;
      }
    }
  }
  const topBannerDeadMarginPct = Number(((sideDark / Math.max(1, sideTotal)) * 100).toFixed(1));
  const centerHasHeadline = centerBright / Math.max(1, centerTotal) > 0.08;

  // Check bottom-right YouTube 14:25 duration zone edge/contrast activity
  const brX0 = Math.floor(info.width * 0.82);
  const brY0 = Math.floor(info.height * 0.84);
  let brEdgeSum = 0;
  let brCount = 0;
  for (let y = brY0; y < info.height - 1; y++) {
    for (let x = brX0; x < info.width - 1; x++) {
      const c = lums[y * info.width + x];
      const dx = Math.abs(c - lums[y * info.width + (x + 1)]);
      const dy = Math.abs(c - lums[(y + 1) * info.width + x]);
      brEdgeSum += dx + dy;
      brCount++;
    }
  }
  const bottomRightEdgeScore = Number((brEdgeSum / Math.max(1, brCount)).toFixed(1));
  const visualBalance = computeVisualBalanceFromLums(lums, info.width, info.height);

  const issues: DesignAuditIssue[] = [];
  let score = 100;

  if (Math.max(visualBalance.leftWeightPct, visualBalance.rightWeightPct) > 78) {
    const heavySide = visualBalance.leftWeightPct > visualBalance.rightWeightPct ? "izquierda" : "derecha";
    score -= 10;
    issues.push({
      code: "SPATIAL_IMBALANCE",
      severity: "warning",
      message: `Peso visual muy recargado hacia la ${heavySide} (IZQ ${visualBalance.leftWeightPct}% vs DER ${visualBalance.rightWeightPct}%).`,
      fix: "Equilibra la composición usando useDesignGrid() (12 columnas / tercios) con un contrapeso visual en el lado opuesto (titular, badge, dato o segundo plano).",
    });
  }

  if (visualBalance.deadVoidPct > 50) {
    score -= 10;
    issues.push({
      code: "EXCESSIVE_DEAD_VOID",
      severity: "warning",
      message: `${visualBalance.deadVoidPct}% del lienzo son zonas vacías sin detalle ni contraste (huecos muertos).`,
      fix: "Acércate más al sujeto (<SmartPortrait targetHeadPct={30}/>), amplía el titular (<BalancedHeadline/>) o añade textura/profundidad con <StudioAtmosphere/>.",
    });
  }

  if (darkPixelPct > 62) {
    score -= 25;
    issues.push({
      code: "EXCESSIVE_DARKNESS",
      severity: "error",
      message: `${darkPixelPct}% del diseño es casi negro (<28/255 luminancia). En el feed oscuro de YouTube se hundirá y perderá CTR.`,
      fix: "Usa una fotografía real luminosa (fachada/escena/cielo cálido) con PhotoBackdrop o BrandHistoryBanner en lugar de un fondo negro oscuro.",
    });
  } else if (darkPixelPct > 48) {
    score -= 10;
    issues.push({
      code: "DARK_HEAVY_CANVAS",
      severity: "warning",
      message: `${darkPixelPct}% del diseño es muy oscuro.`,
      fix: "Añade luz ambiental cálida, glow de contraste o sube el brillo de la foto de fondo.",
    });
  }

  if (contrastSpread < 115) {
    score -= 16;
    issues.push({
      code: "LOW_CONTRAST",
      severity: "warning",
      message: `Bajo rango de contraste (p95 - p10 = ${contrastSpread}). El diseño puede verse plano o lavado.`,
      fix: "Aumenta el contraste de la foto de fondo, usa titular blanco/vibrante con contorno y refuerza el punto focal.",
    });
  }

  if (isThumbnail && centerHasHeadline && topBannerDeadMarginPct > 84) {
    score -= 18;
    issues.push({
      code: "DEAD_TOP_MARGINS",
      severity: "warning",
      message: `El banner superior tiene ${topBannerDeadMarginPct}% de espacio negro vacío a izquierda y derecha: el titular quedó demasiado angosto o pequeño.`,
      fix: "Usa GrungeBrushBanner o AutoFitText (con fuente ancha como ArchivoBlack) para llenar ~90% del ancho superior.",
    });
  }

  if (isThumbnail && bottomRightEdgeScore > 36) {
    score -= 8;
    issues.push({
      code: "YOUTUBE_TIMER_ZONE_BUSY",
      severity: "warning",
      message: `Alta densidad visual en la esquina inferior derecha (score ${bottomRightEdgeScore}) donde YouTube coloca el reloj '14:25'.`,
      fix: "Despeja texto, logos o elementos clave de la esquina inferior derecha.",
    });
  }

  // Static TSX + Real Cutout Proportion Balance Gate when source code is available
  let portraitBalanceRatio: number | undefined;
  if (tsxSourcePath && fs.existsSync(tsxSourcePath)) {
    const src = fs.readFileSync(tsxSourcePath, "utf8");
    const usesCalibratedThumbnailTemplate = /<(?:BrandHistoryBanner|RivalryDualPortrait|PodcastHeroQuote|EditorialCollage|SplitCompare|EmpireOriginDocumentary|ConceptDiagramBehind|CurveStoryGrid|MonochromeBrandDrama|DownfallArrowLogo|PodcastFaceoffBold|OriginProductVintage|DarkStudioPodcast|BeforeAfterClean|IntimateGlowPortrait|EditorialBwHighlight|MentorKeynoteWaves|GeopoliticsNewsSplit|DebateHeroColumn|PodcastStackedBars|NarratorBioSepia|FounderTragedyStone|DocumentaryEpicCenter|DualWorldEmpireHook|BrandLiquidEmblem|EditorialDuotoneLive|EnsembleCeoLineup|EditorialSplitQuestion|PodcastGuestTruth|CreatorWhiteProps|KeynoteStageGold|SpeakerYellowBox|CreatorArcWorkflow|IconSwarmBanner|BrandCrownGrowth|LuxuryProductSplit)\b/.test(src);
    const usesStudioKit = usesCalibratedThumbnailTemplate || /(?:PhotoBackdrop|MultiColumnBackdrop|StudioStageBackdrop|MultiSubjectRow|GrungeBrushBanner|AutoFitText|CutoutSubject|TornPaperPhoto|ImpactText|HighlighterText|FramedPhoto|EditorialHighlightCard|DocumentStampCard|HeroMetricCard|ProcessFlowStrip|SplitCompareStage|CalloutStage|EditorialPhotoPin|VectorShowcase|SafeCanvas|FitText|SmartPortrait|StudioAtmosphere|BalancedHeadline|useDesignGrid)/.test(src);

    // HARD LOCK FOR YOUTUBE THUMBNAILS:
    // Hand-coded TSX thumbnails without one of the 20 studio-calibrated viral templates consistently degrade into flat PowerPoint/banner slides.
    // Free TSX remains 100% unlocked for infographics, carousels, posts, flyers and fine patches ON TOP of a calibrated template!
    if (isThumbnail && !usesCalibratedThumbnailTemplate) {
      score -= 45;
      issues.push({
        code: "THUMBNAIL_MUST_USE_CALIBRATED_TEMPLATE",
        severity: "error",
        message: "⛔ BLOQUEO OBLIGATORIO DE MINIATURA YOUTUBE — Diseñaste esta miniatura a mano en TSX libre sin usar ninguna de las 20 Plantillas Virales Calibradas de 'compose_design'.",
        fix: "PROHIBIDO crear miniaturas de YouTube desde cero con 'create_composition'. Llama OBLIGATORIAMENTE a 'compose_design' eligiendo la mejor de las 36 plantillas virales calibradas ('rivalry_dual', 'empire_origin', 'downfall_arrow_logo', 'monochrome_brand_drama', 'origin_product_vintage', 'narrator_bio_sepia', 'founder_tragedy_stone', 'documentary_epic_center', 'dual_world_empire_hook', 'brand_liquid_emblem', 'editorial_duotone_live', 'ensemble_ceo_lineup', 'editorial_split_question', 'podcast_guest_truth', 'creator_white_props', 'keynote_stage_gold', 'speaker_yellow_box', 'creator_arc_workflow', 'icon_swarm_banner', 'brand_crown_growth', 'luxury_product_split', 'intimate_glow_portrait', 'editorial_bw_highlight', 'mentor_keynote_waves', 'geopolitics_news_split', 'debate_hero_column', 'podcast_stacked_bars', 'concept_diagram_behind', 'curve_story_grid', 'podcast_faceoff_bold', 'dark_studio_podcast', 'before_after_clean', 'podcast_hero_quote', 'brand_history', 'editorial_collage', 'split_compare') con fondos del Banco IA ('search_ai_backgrounds') y logos oficiales de Iconify ('search_vectors' style:'logos').",
      });

      if (!/\/media\/(?:ai-backgrounds|stock|web-images)\//i.test(src)) {
        score -= 40;
        issues.push({
          code: "CSS_GRADIENT_BG_FORBIDDEN_IN_THUMBNAIL",
          severity: "error",
          message: "⛔ FONDO CSS PLANO PROHIBIDO EN MINIATURA YOUTUBE — Usaste degradados/colores CSS en lugar de un fondo cinematográfico del Banco de Fondos IA ('search_ai_backgrounds') o fotografía real.",
          fix: "Llama a 'search_ai_backgrounds' -> 'select_ai_background' y pasa ese fondo real en 'compose_design'.",
        });
      }

      if (!/loadVideoFont\b/.test(src) && /(?:Arial|Helvetica|sans-serif)/i.test(src)) {
        score -= 25;
        issues.push({
          code: "SYSTEM_FONT_IN_THUMBNAIL",
          severity: "error",
          message: "⛔ FUENTE GENÉRICA DEL SISTEMA (Arial/Helvetica) detectada en miniatura YouTube sin cargar tipografía de estudio ('loadVideoFont').",
          fix: "Usa 'compose_design' (carga automáticamente ArchivoBlack, Anton, Montserrat, Oswald, BebasNeue, etc.).",
        });
      }
    }

    if (/\b(?:WebkitMaskImage|maskImage)\s*:/i.test(src)) {
      score -= 25;
      issues.push({
        code: "GHOST_SHOULDER_MASK",
        severity: "error",
        message: "Se detectó 'maskImage / WebkitMaskImage' borrando artificialmente el borde del sujeto.",
        fix: "Elimina ese maskImage fantasma y monta los retratos en <PodcastHeroQuote />, <RivalryDualPortrait />, <BrandHistoryBanner /> o <MultiSubjectRow />.",
      });
    }

    if (/\bobjectFit\s*:\s*['"]fill['"]/i.test(src)) {
      score -= 30;
      issues.push({
        code: "STRETCHED_IMAGE_FILL",
        severity: "error",
        message: "Se detectó objectFit: 'fill' deformando la relación de aspecto de una imagen.",
        fix: "Cambia objectFit a 'contain' (para recortes/logos) o 'cover' (para fondos fotográficos).",
      });
    }

    // Real silhouette proportion & MANDATORY VISIBLE SHOULDERS audit across portrait cutouts referenced in this design!
    // Quality Rule: ANY person image (especially close-up/zoomed face portraits) MUST show visible shoulders — NEVER a floating head!
    const cutoutMatches = Array.from(new Set(Array.from(src.matchAll(/\/media\/cutouts\/([A-Za-z0-9._%-]+\.png)/gi)).map((m) => decodeURIComponent(m[1]))));
    if (cutoutMatches.length >= 1) {
      const projectRoot = path.resolve(path.dirname(tsxSourcePath), "..", "..");
      const cutoutsBase = path.join(projectRoot, "media", "cutouts");
      const portraitStats: Array<{ file: string; m: PortraitSilhouetteMetrics }> = [];
      const nonPersonFileRe = /(?:^|[_\-\s])(logo|brand|icon|badge|product|prop|building|car|phone|arrow|stamp|sticker|vector|coin|chart)(?:[_\-\s.]|$)/i;

      for (const fname of cutoutMatches.slice(0, 6)) {
        const fullCutoutPath = path.join(cutoutsBase, fname);
        if (fs.existsSync(fullCutoutPath)) {
          try {
            const m = await analyzeCutoutSilhouette(fullCutoutPath);
            const isExplicitNonPerson = nonPersonFileRe.test(fname);
            const isPersonCandidate = !isExplicitNonPerson && (m.isLikelyPortrait || m.isFloatingHeadNoShoulders);

            if (isPersonCandidate && !m.hasVisibleShoulders) {
              score -= 32;
              issues.push({
                code: "PORTRAIT_MISSING_SHOULDERS",
                severity: "error",
                message: `⛔ CRITERIO DE CALIDAD VIOLADO — Persona sin hombros visibles en "${fname}" (cabeza ${m.headHeightPct}%, hombros ${m.shouldersHeightPct}%, expansión ${m.shoulderExpansion}x, base ${m.bottomWidthRatio}x). Las imágenes ampliadas al rostro NUNCA deben verse sin hombros.`,
                fix: "REGLA OBLIGATORIA: Toda imagen donde aparezca una persona (especialmente ampliada al rostro o en primer plano) DEBE mostrar sus hombros visibles (plano busto/pecho). Reemplaza esta foto por un retrato con hombros completos visibles y vuelve a componer/renderizar.",
              });
            }

            // Side-edge guillotine shoulder cut detector:
            // Detect whether this cutout's EXPOSED inner shoulder edge (facing the center of the canvas)
            // has a razor-straight vertical crop from the original source photo!
            if (isPersonCandidate && !m.hasCleanShoulderEdges) {
              const escapedFname = fname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
              const encodedFname = encodeURIComponent(fname).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
              const namePat = `(?:${escapedFname}|${encodedFname})`;
              const isLeftProp = new RegExp(`leftSubjectImage\\s*=\\s*["'\`][^"'\`]*${namePat}`, "i").test(src);
              const isRightProp = new RegExp(`rightSubjectImage\\s*=\\s*["'\`][^"'\`]*${namePat}`, "i").test(src);
              const isSubjectProp = new RegExp(`subjectImage\\s*=\\s*["'\`][^"'\`]*${namePat}`, "i").test(src);

              let placement: "left" | "right" | "center" = "center";
              if (isLeftProp && !isRightProp) {
                placement = "left";
              } else if (isRightProp && !isLeftProp) {
                placement = "right";
              } else if (isSubjectProp) {
                if (
                  /<(?:BrandHistoryBanner|MonochromeBrandDrama|DownfallArrowLogo|OriginProductVintage|WhiteboardMindmap)\b/.test(src) ||
                  /subjectSide\s*=\s*["']left["']/.test(src)
                ) {
                  placement = "left";
                } else if (
                  /<(?:ConceptDiagramBehind|CurveStoryGrid)\b/.test(src) ||
                  /subjectSide\s*=\s*["']center["']/.test(src)
                ) {
                  placement = "center";
                } else if (
                  /<(?:DocumentaryPoster|CreatorReaction|BrutalStat|EmpireOriginDocumentary)\b/.test(src) ||
                  /subjectSide\s*=\s*["']right["']/.test(src)
                ) {
                  placement = "right";
                }
              }

              const bothSidesClipped = m.isLeftShoulderClipped && m.isRightShoulderClipped;
              const innerEdgeClipped =
                (placement === "left" && m.isRightShoulderClipped) ||
                (placement === "right" && m.isLeftShoulderClipped) ||
                (placement === "center" && (m.isLeftShoulderClipped || m.isRightShoulderClipped));

              if (innerEdgeClipped || bothSidesClipped) {
                const sideDesc = bothSidesClipped
                  ? `AMBOS lados (izq ${m.leftEdgeClippedPct}%, der ${m.rightEdgeClippedPct}%)`
                  : placement === "left"
                    ? `borde DERECHO expuesto al centro (${m.rightEdgeClippedPct}% de altura en corte vertical recto)`
                    : placement === "right"
                      ? `borde IZQUIERDO expuesto al centro (${m.leftEdgeClippedPct}% de altura en corte vertical recto)`
                      : `borde ${m.isLeftShoulderClipped ? `IZQUIERDO (${m.leftEdgeClippedPct}%)` : `DERECHO (${m.rightEdgeClippedPct}%)`}`;
                score -= 32;
                issues.push({
                  code: "PORTRAIT_CLIPPED_SHOULDER_EDGE",
                  severity: "error",
                  message: `⛔ CRITERIO DE CALIDAD VIOLADO — Hombro cortado en línea recta (guillotina lateral) en "${fname}" [${placement.toUpperCase()}]: ${sideDesc}. La foto original ya venía recortada por el hombro y al colocarla en el lienzo se ve un corte vertical artificial flotando.`,
                  fix: `REGLA OBLIGATORIA: Descarta "${fname}" y busca una fotografía con plano más abierto donde AMBOS hombros estén completos y redondeados dentro del encuadre (sin tocar los bordes izquierdo/derecho de la foto original), o intercambia la posición solo si el lado limpio mira hacia el centro.`,
                });
              }
            }

            if (m.isLikelyPortrait) {
              portraitStats.push({ file: fname, m });
            }
          } catch {}
        }
      }

      if (isThumbnail && portraitStats.length >= 2) {
        const headPcts = portraitStats.map((p) => p.m.headHeightPct);
        const ratios = portraitStats.map((p) => p.m.aspectRatio);
        const minHead = Math.min(...headPcts);
        const maxHead = Math.max(...headPcts);
        const minAr = Math.min(...ratios);
        const maxAr = Math.max(...ratios);
        portraitBalanceRatio = Number((maxHead / Math.max(1, minHead)).toFixed(2));
        const arMismatch = maxAr / Math.max(0.1, minAr);

        if (portraitBalanceRatio > 1.38 || arMismatch > 1.68) {
          score -= 28;
          const summary = portraitStats
            .map((p) => `${p.file} (cabeza ${p.m.headHeightPct}%, hombros ${p.m.shouldersHeightPct}%, ratio ${p.m.aspectRatio})`)
            .join(" vs ");
          issues.push({
            code: "PORTRAIT_PROPORTION_MISMATCH",
            severity: "error",
            message: `Desbalance severo de proporción entre los retratos (${portraitBalanceRatio}x en escala de cabeza): ${summary}. Uno se verá angosto/pequeño y el otro gigante.`,
            fix: "Pasa AMBOS retratos por 'enhance_subject' con framing: 'bust' (recorta excesos de cintura conservando hombros completos). Si uno es un primer plano extremo (cabeza > 65%), descarga una foto con hombros visibles o ajusta leftScale/rightScale.",
          });
        }
      }
    }

    // Guardrail against excessive scale/zoom on portraits in TSX that pushes shoulders out of the frame
    const scaleMatches = Array.from(src.matchAll(/(?:subjectScale|leftScale|rightScale)\s*=\s*\{\s*([0-9]+(?:\.[0-9]+)?)\s*\}/g));
    const maxSubjectScale = scaleMatches.reduce((mx, m) => Math.max(mx, Number(m[1]) || 0), 0);
    if (maxSubjectScale > 1.42) {
      score -= 18;
      issues.push({
        code: "PORTRAIT_OVERZOOM_CUTS_SHOULDERS",
        severity: maxSubjectScale >= 1.6 ? "error" : "warning",
        message: `Zoom excesivo sobre retrato (scale=${maxSubjectScale}): ampliar demasiado al rostro expulsa los hombros fuera del cuadro.`,
        fix: "Mantén subjectScale/leftScale/rightScale <= 1.32 para ampliar el rostro SIN cortar ni esconder los hombros de la persona.",
      });
    }

    if (/for\s*\([^)]*\)\s*\{[\s\S]{0,240}teeth|BANNER_PATH[\s\S]{0,120}%/i.test(src)) {
      score -= 20;
      issues.push({
        code: "ZIGZAG_MANUAL_BANNER",
        severity: "error",
        message: "Se detectó un banner rasgado improvisado con dientes de sierra manuales en un bucle for.",
        fix: "Reemplázalo por <GrungeBrushBanner /> o <BrandHistoryBanner /> de '../ThumbnailArchetypes'.",
      });
    }

    if (!usesStudioKit && /rotate\([^)]+\)[\s\S]{0,220}linear-gradient\(/i.test(src) && !/<Img\b/i.test(src.split("return")[1] || src)) {
      score -= 22;
      issues.push({
        code: "FAKE_CSS_LOGO_BOX",
        severity: "error",
        message: "Se detectó una caja rotada con gradiente CSS fingiendo un cartel/logo en lugar de una fotografía real.",
        fix: "Descarga una fotografía real de la fachada/edificio/producto con 'download_web_image' y móntala con <PhotoBackdrop /> o <BrandHistoryBanner />.",
      });
    }

    if (!usesStudioKit && isThumbnail) {
      const fontSizes = Array.from(src.matchAll(/fontSize\s*:\s*(\d+)/g)).map((m) => Number(m[1]));
      const maxFs = fontSizes.length > 0 ? Math.max(...fontSizes) : 0;
      if (maxFs > 0 && maxFs < 68) {
        score -= 15;
        issues.push({
          code: "TINY_HEADLINE_FONT",
          severity: "warning",
          message: `El tamaño máximo de fuente detectado (${maxFs}px) es demasiado pequeño para una miniatura 1280×720.`,
          fix: "Usa <AutoFitText /> o tamaños de 84–140px con fuente ancha (ArchivoBlack / Anton / Montserrat 900).",
        });
      }
    }

    if (isThumbnail && !/<Img\b/i.test(src) && !usesStudioKit) {
      score -= 30;
      issues.push({
        code: "NO_REAL_PHOTOS",
        severity: "error",
        message: "La miniatura no incluye ninguna fotografía real (<Img />) ni componentes de estudio.",
        fix: "Descarga fotos reales de alta resolución con 'search_web_images'/'download_web_image' o 'search_ai_backgrounds' antes de componer.",
      });
    }
  }

  score = Math.max(0, Math.min(100, score));
  const hasHardError = issues.some((i) => i.severity === "error");

  return {
    score,
    pass: score >= 75 && !hasHardError,
    metrics: {
      width: origMeta.width || 0,
      height: origMeta.height || 0,
      darkPixelPct,
      brightPixelPct,
      contrastSpread,
      topBannerDeadMarginPct,
      bottomRightEdgeScore,
      visualBalance,
      ...(portraitBalanceRatio !== undefined ? { portraitBalanceRatio } : {}),
    },
    issues,
  };
}

/**
 * Renders a universal Chromium DOM X-Ray Blueprint QA Sheet for ANY free TSX graphic design
 * (YouTube thumbnail, Instagram post/carousel, vertical infographic, flyer, Twitter card).
 * Stamps top telemetry HUD, Rule-of-Thirds grid, YouTube 14:25 corner (for thumbnails),
 * RED/AMBER boxes directly around real Chromium DOM collisions/overflows/clipped text,
 * and a bottom defect banner so the agent sees exact spatial geometry with zero blind spots.
 */
async function buildFreeDesignXRaySheet(params: {
  imagePath: string;
  outPath: string;
  compositionId: string;
  canvasW: number;
  canvasH: number;
  isThumbnail: boolean;
  audit: DesignAuditReport;
  domAudit?: FrameLayoutAuditResult;
}): Promise<{ base64: string; width: number; height: number }> {
  const { imagePath, outPath, compositionId, canvasW, canvasH, isThumbnail, audit, domAudit } = params;
  const maxRenderW = 1080;
  const maxRenderH = 1440;
  const scale = Math.min(1, maxRenderW / Math.max(1, canvasW), maxRenderH / Math.max(1, canvasH));
  const W = Math.max(360, Math.round(canvasW * scale));
  const H = Math.max(240, Math.round(canvasH * scale));
  const hudH = 42;
  const totalH = H + hudH;

  const baseImg = await sharp(imagePath).resize(W, H, { fit: "fill" }).png().toBuffer();

  const passColor = audit.pass ? "#22c55e" : "#ef4444";
  const passLabel = audit.pass ? "TÉCNICO OK (EVALÚA ESTÉTICA)" : "FAIL TÉCNICO — CORREGIR";
  const missingShoulders = audit.issues.some((i) => i.code === "PORTRAIT_MISSING_SHOULDERS" || i.code === "PORTRAIT_OVERZOOM_CUTS_SHOULDERS");
  const clippedShoulder = audit.issues.some((i) => i.code === "PORTRAIT_CLIPPED_SHOULDER_EDGE");
  const shoulderTag = missingShoulders
    ? "SIN HOMBROS"
    : clippedShoulder
      ? "HOMBRO CORTADO"
      : "HOMBROS:OK";
  const domErrs = domAudit ? domAudit.errorCount : 0;
  const domWarns = domAudit ? domAudit.warningCount : 0;
  const hudText = `X-RAY DOM QA [${compositionId}] · ${passLabel} · TEC ${audit.score}/100 · ${shoulderTag} · DOM:${domErrs}E/${domWarns}W · DARK ${audit.metrics.darkPixelPct}%`;

  const domBoxesSvg = (domAudit?.highlightBoxes || [])
    .slice(0, 10)
    .map((hb) => {
      const rx = Math.max(0, Math.round(hb.x * scale));
      const ry = Math.max(0, Math.round(hb.y * scale));
      const rw = Math.max(6, Math.min(W - rx, Math.round(hb.w * scale)));
      const rh = Math.max(6, Math.min(H - ry, Math.round(hb.h * scale)));
      const stroke = hb.severity === "error" ? "#ef4444" : "#f59e0b";
      const fill = hb.severity === "error" ? "rgba(239,68,68,0.18)" : "rgba(245,158,11,0.14)";
      return `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-dasharray="8 4"/>`;
    })
    .join("\n");

  const ytTimerSvg = isThumbnail
    ? `<rect x="${W - Math.round(196 * scale)}" y="${H - Math.round(72 * scale)}" width="${Math.round(184 * scale)}" height="${Math.round(60 * scale)}" rx="6" fill="rgba(239,68,68,0.22)" stroke="#ef4444" stroke-width="2.5" stroke-dasharray="6 4"/>
       <text x="${W - Math.round(104 * scale)}" y="${H - Math.round(37 * scale)}" text-anchor="middle" fill="#fecaca" font-family="DejaVu Sans, Arial, sans-serif" font-size="${Math.max(10, Math.round(13 * scale))}" font-weight="800">YT 14:25</text>`
    : "";

  const issueBanner =
    audit.issues.length > 0
      ? `<rect x="0" y="${H - 34}" width="${W}" height="34" fill="rgba(185,28,28,0.92)"/>
         <text x="14" y="${H - 12}" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="700">⚠ ${audit.issues.map((i) => `[${i.code}] ${i.message}`).join(" | ").slice(0, 140).replace(/[<>&]/g, "")}</text>`
      : "";

  const safeMarginX = Math.round(W * 0.04);
  const safeMarginY = Math.round(H * 0.04);

  const overlaySvg = Buffer.from(
    `<svg width="${W}" height="${totalH}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${W}" height="${hudH}" fill="#0b1120"/>
      <rect x="0" y="0" width="9" height="${hudH}" fill="${passColor}"/>
      <text x="20" y="27" fill="#f8fafc" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="800">${hudText.replace(/[<>&]/g, "")}</text>
      <g transform="translate(0, ${hudH})">
        <line x1="${Math.round(W / 3)}" y1="0" x2="${Math.round(W / 3)}" y2="${H}" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.28"/>
        <line x1="${Math.round((W * 2) / 3)}" y1="0" x2="${Math.round((W * 2) / 3)}" y2="${H}" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.28"/>
        <line x1="0" y1="${Math.round(H / 3)}" x2="${W}" y2="${Math.round(H / 3)}" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.26"/>
        <line x1="0" y1="${Math.round((H * 2) / 3)}" x2="${W}" y2="${Math.round((H * 2) / 3)}" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.26"/>
        <rect x="${safeMarginX}" y="${safeMarginY}" width="${W - safeMarginX * 2}" height="${H - safeMarginY * 2}" fill="none" stroke="#22d3ee" stroke-width="1.5" stroke-dasharray="8 6" opacity="0.55"/>
        ${domBoxesSvg}
        ${ytTimerSvg}
        ${issueBanner}
      </g>
    </svg>`,
  );

  const overlayBuf = await sharp(overlaySvg).resize(W, totalH, { fit: "fill" }).png().toBuffer();

  await sharp({
    create: { width: W, height: totalH, channels: 4, background: { r: 11, g: 17, b: 32, alpha: 1 } },
  })
    .composite([
      { input: baseImg, left: 0, top: hudH },
      { input: overlayBuf, left: 0, top: 0 },
    ])
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(outPath);

  return {
    base64: `data:image/jpeg;base64,${fs.readFileSync(outPath).toString("base64")}`,
    width: W,
    height: totalH,
  };
}

export async function renderGraphicDesign(params: {
  serveUrl: string;
  compositionId: string;
  tsxSourcePath?: string;
  inputProps?: Record<string, unknown>;
  frame?: number;
  imageFormat?: "png" | "jpeg" | "webp";
  jpegQuality?: number;
  scale?: number;
  fileName?: string;
  preset?: string;
  thumbnailLegibilityCheck?: boolean;
  returnBase64?: boolean;
  runDomAudit?: boolean;
  includeXRaySheet?: boolean;
  designsDir: string;
  baseUrl: string;
}) {
  const {
    serveUrl,
    compositionId,
    inputProps = {},
    frame = 0,
    imageFormat = "png",
    jpegQuality = 94,
    scale = 1,
    fileName,
    preset,
    returnBase64 = true,
    designsDir,
    baseUrl,
  } = params;

  fs.mkdirSync(designsDir, { recursive: true });
  const composition = await selectComposition({
    serveUrl,
    id: compositionId,
    inputProps,
  });

  const clampedFrame = Math.min(Math.max(0, Math.round(frame)), Math.max(0, composition.durationInFrames - 1));
  const remotionFormat: "png" | "jpeg" = imageFormat === "jpeg" ? "jpeg" : "png";
  const ext = imageFormat === "jpeg" ? "jpg" : imageFormat === "webp" ? "webp" : "png";
  const stem = sanitizeStem(fileName || compositionId, "design");
  const uniqueName = `${stem}_${Date.now()}_${crypto.randomBytes(2).toString("hex")}.${ext}`;
  const outputPath = path.join(designsDir, uniqueName);
  const tempRenderPath = imageFormat === "webp" ? `${outputPath}.tmp.png` : outputPath;

  await renderStill({
    composition,
    serveUrl,
    output: tempRenderPath,
    frame: clampedFrame,
    imageFormat: remotionFormat,
    scale,
    jpegQuality: remotionFormat === "jpeg" ? jpegQuality : undefined,
    inputProps,
  });

  if (imageFormat === "webp") {
    await sharp(tempRenderPath).webp({ quality: jpegQuality }).toFile(outputPath);
    try { fs.unlinkSync(tempRenderPath); } catch {}
  }

  const stat = fs.statSync(outputPath);
  const outWidth = Math.round(composition.width * scale);
  const outHeight = Math.round(composition.height * scale);
  const downloadUrl = `${baseUrl}/media/designs/${encodeURIComponent(uniqueName)}`;

  const isThumb =
    params.thumbnailLegibilityCheck === true ||
    Boolean(preset && preset.toLowerCase().includes("thumbnail")) ||
    (params.thumbnailLegibilityCheck !== false &&
      outWidth >= 1200 &&
      outWidth <= 1920 &&
      Math.abs(outWidth / Math.max(1, outHeight) - 16 / 9) < 0.08 &&
      /thumb|miniatura|portada|yt/i.test(`${compositionId} ${fileName || ""}`));

  const stills: Array<Record<string, unknown>> = [];
  if (returnBase64) {
    const mainB64 = await encodeForVisionPreview(outputPath, 1280);
    stills.push({
      label: `Diseño gráfico "${compositionId}" (${outWidth}×${outHeight} ${ext.toUpperCase()})`,
      compositionId,
      frame: clampedFrame,
      width: outWidth,
      height: outHeight,
      imageFormat: ext,
      downloadUrl,
      base64: mainB64,
    });
  }

  // Mobile 240px preview check intentionally disabled per studio preference (clean full-res + X-Ray only)
  const legibilityCheckUrl: string | undefined = undefined;

  const designAudit = await auditDesignImage({
    imagePath: outputPath,
    tsxSourcePath: params.tsxSourcePath,
    isThumbnail: isThumb,
  });

  // Real Chromium 1:1 DOM Geometry Audit for free TSX graphic designs, thumbnails & infographics!
  // Detects clipped text, colliding text/cards, text running off-canvas, and severe vertical imbalance,
  // while permitting intentional layered photography (e.g. full-bleed portraits & text-behind-subject).
  let domFrameAudit: FrameLayoutAuditResult | undefined;
  let domHighlightBoxes: Array<CanvasRect & { severity: "error" | "warning" }> = [];
  if (params.runDomAudit !== false) {
    try {
      const layoutSummary = await auditCompositionLayoutGeometry({
        composition,
        serveUrl,
        inputProps,
        frames: [clampedFrame],
        safeZonePreset: "editorial_clean",
        maxFrames: 1,
      });
      domFrameAudit = layoutSummary.byFrame[clampedFrame];
      if (domFrameAudit) {
        const filteredBoxes: Array<CanvasRect & { severity: "error" | "warning" }> = [];
        const filteredDefects: typeof domFrameAudit.defects = [];
        for (const d of domFrameAudit.defects) {
          // Skip video-platform Safe Zone warnings on static graphic designs (thumbnails have YT 14:25 check instead)
          if (d.type === "safe_zone_violation") continue;
          // Intentional full-bleed portrait/photo <Img> bleeding off canvas edge is normal in studio thumbnails!
          const mentionsPureMedia = /\b(?:img|svg|imagen|foto)\b/i.test(d.message) && !/"[^"]{2,}"/.test(d.message);
          if (d.type === "canvas_overflow" && mentionsPureMedia) continue;

          if (d.type === "text_clipping") {
            filteredDefects.push(d);
            designAudit.score = Math.max(0, designAudit.score - 24);
            designAudit.issues.push({
              code: "DOM_TEXT_CLIPPING",
              severity: "error",
              message: `Texto recortado en Chromium: ${d.message}`,
              fix: d.fixHint || "Usa <FitText> o reduce fontSize / amplía el contenedor sin overflow: hidden.",
            });
            if (d.box) filteredBoxes.push({ ...d.box, severity: "error" });
          } else if (d.type === "canvas_overflow") {
            filteredDefects.push(d);
            designAudit.score = Math.max(0, designAudit.score - 22);
            designAudit.issues.push({
              code: "DOM_CANVAS_OVERFLOW",
              severity: "error",
              message: `Elemento desbordado fuera del lienzo: ${d.message}`,
              fix: d.fixHint || "Ajusta posición/padding o envuelve en <SafeCanvas> para que ningún texto o tarjeta se salga del borde.",
            });
            if (d.box) filteredBoxes.push({ ...d.box, severity: "error" });
          } else if (d.type === "element_overlap") {
            // Two text elements colliding is ALWAYS an error; text overlapping a background photo/cutout is a visual warning (could be intentional text-behind-subject depth!)
            const textOnPhotoOnly = /<img\b|imagen\s*\(/i.test(d.message) && !/se solapa con\s+"/.test(d.message);
            const sev: "error" | "warning" = textOnPhotoOnly ? "warning" : d.severity;
            filteredDefects.push({ ...d, severity: sev });
            designAudit.score = Math.max(0, designAudit.score - (sev === "error" ? 20 : 6));
            designAudit.issues.push({
              code: "DOM_ELEMENT_OVERLAP",
              severity: sev,
              message: d.message,
              fix: d.fixHint || "Separa ambos bloques con flexbox (<SafeStack>/<SafeRow> + gap) o ajusta sus carriles.",
            });
            if (d.box) filteredBoxes.push({ ...d.box, severity: sev });
            if (d.secondBox) filteredBoxes.push({ ...d.secondBox, severity: sev });
          } else if (d.type === "floating_subject") {
            filteredDefects.push(d);
            designAudit.score = Math.max(0, designAudit.score - 28);
            designAudit.issues.push({
              code: "FLOATING_SUBJECT_GAP",
              severity: "error",
              message: `⛔ RETRATO FLOTANDO EN EL AIRE: ${d.message}`,
              fix: d.fixHint || "Ancla la persona al borde inferior o a la barra inferior ('alignItems: flex-end', 'bottom: 0') y aumenta su escala para que el busto repose físicamente sobre la base.",
            });
            if (d.box) filteredBoxes.push({ ...d.box, severity: "error" });
          } else if (d.type === "vertical_imbalance") {
            filteredDefects.push(d);
            designAudit.score = Math.max(0, designAudit.score - 8);
            designAudit.issues.push({
              code: "DOM_VERTICAL_IMBALANCE",
              severity: "warning",
              message: d.message,
              fix: d.fixHint,
            });
            if (d.box) filteredBoxes.push({ ...d.box, severity: "warning" });
          }
        }
        // Real Local WCAG Text Contrast Auditor:
        // Samples the immediate border pixels around each Chromium text box on the rendered PNG
        // and verifies readable contrast against the text's real foreground RGB color!
        const textBoxes = (domFrameAudit.textBoxes || []).filter((tb) => tb.fontSize >= 20 && tb.w >= 28 && tb.h >= 16);
        if (textBoxes.length > 0) {
          try {
            const { data: pngData, info: pngInfo } = await sharp(outputPath)
              .removeAlpha()
              .raw()
              .toBuffer({ resolveWithObject: true });
            const scaleX = pngInfo.width / Math.max(1, composition.width);
            const scaleY = pngInfo.height / Math.max(1, composition.height);
            let lowContrastReported = 0;

            for (const tb of textBoxes) {
              if (lowContrastReported >= 3) break;
              const fgRgb = parseCssRgb(tb.textColor);
              if (!fgRgb) continue;
              const fgLum = relativeLuminance(fgRgb[0], fgRgb[1], fgRgb[2]);

              // If the text element itself has a solid pill/badge backgroundColor, measure fg vs that exact pill bgColor!
              let bgLum: number | null = null;
              const ownBgRgb = parseCssRgb(tb.bgColor);
              if (ownBgRgb) {
                const alphaMatch = tb.bgColor?.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\s*\)/i);
                const ownAlpha = alphaMatch ? Number(alphaMatch[1]) : 1;
                if (ownAlpha >= 0.72) {
                  bgLum = relativeLuminance(ownBgRgb[0], ownBgRgb[1], ownBgRgb[2]);
                }
              }

              if (bgLum === null) {
                const x0 = Math.max(0, Math.round(tb.x * scaleX));
                const y0 = Math.max(0, Math.round(tb.y * scaleY));
                const x1 = Math.min(pngInfo.width - 1, Math.round((tb.x + tb.w) * scaleX));
                const y1 = Math.min(pngInfo.height - 1, Math.round((tb.y + tb.h) * scaleY));
                const pad = Math.max(3, Math.round(6 * scaleX));

                // Sample perimeter ring just outside the text glyph box to estimate real local background luminance
                let bgLumSum = 0;
                let bgSamples = 0;
                const samplePx = (px: number, py: number) => {
                  if (px < 0 || px >= pngInfo.width || py < 0 || py >= pngInfo.height) return;
                  const off = (py * pngInfo.width + px) * 3;
                  bgLumSum += relativeLuminance(pngData[off], pngData[off + 1], pngData[off + 2]);
                  bgSamples++;
                };
                const stepX = Math.max(2, Math.floor((x1 - x0) / 18));
                const stepY = Math.max(2, Math.floor((y1 - y0) / 10));
                for (let x = x0; x <= x1; x += stepX) {
                  samplePx(x, Math.max(0, y0 - pad));
                  samplePx(x, Math.min(pngInfo.height - 1, y1 + pad));
                }
                for (let y = y0; y <= y1; y += stepY) {
                  samplePx(Math.max(0, x0 - pad), y);
                  samplePx(Math.min(pngInfo.width - 1, x1 + pad), y);
                }
                if (bgSamples < 6) continue;
                bgLum = bgLumSum / bgSamples;
              }

              const contrastRatio = (Math.max(fgLum, bgLum) + 0.05) / (Math.min(fgLum, bgLum) + 0.05);
              // Text with thick protective stroke/shadow has higher perceived contrast; unstroked text needs >= 3.0:1
              const minAcceptable = tb.hasStroke ? 1.85 : 3.0;
              if (contrastRatio < minAcceptable) {
                lowContrastReported++;
                const sev: "error" | "warning" = contrastRatio < 1.8 ? "error" : "warning";
                designAudit.score = Math.max(0, designAudit.score - (sev === "error" ? 18 : 9));
                designAudit.issues.push({
                  code: "LOW_LOCAL_TEXT_CONTRAST",
                  severity: sev,
                  message: `Contraste local bajo (${contrastRatio.toFixed(1)}:1) detrás del texto "${tb.text.slice(0, 32)}": en móvil 240px costará leerlo.`,
                  fix: "Añade <StudioAtmosphere layer='behind' scrimZone='...' /> o backingGlow={true} + strokeWidth={6} en <BalancedHeadline /> para separar limpiamente las letras del fondo.",
                });
                filteredBoxes.push({ x: tb.x, y: tb.y, w: tb.w, h: tb.h, severity: sev });
              }
            }
          } catch {}
        }

        domHighlightBoxes = filteredBoxes.slice(0, 10);
        const domErrCnt = filteredDefects.filter((d) => d.severity === "error").length;
        const domWarnCnt = filteredDefects.filter((d) => d.severity === "warning").length;
        domFrameAudit = {
          ...domFrameAudit,
          defects: filteredDefects,
          errorCount: domErrCnt,
          warningCount: domWarnCnt,
          passed: domErrCnt === 0,
          highlightBoxes: domHighlightBoxes,
        };
        const hasHardErr = designAudit.issues.some((i) => i.severity === "error");
        designAudit.pass = designAudit.score >= 75 && !hasHardErr;
      }
    } catch {
      // Non-fatal: keep pixel & silhouette audit intact
    }
  }

  let xRayUrl: string | undefined;
  if (params.includeXRaySheet !== false) {
    try {
      const xrayName = `${stem}_dom_xray_${Date.now()}.jpg`;
      const xrayPath = path.join(designsDir, xrayName);
      const xrayRes = await buildFreeDesignXRaySheet({
        imagePath: outputPath,
        outPath: xrayPath,
        compositionId,
        canvasW: composition.width,
        canvasH: composition.height,
        isThumbnail: isThumb,
        audit: designAudit,
        domAudit: domFrameAudit
          ? { ...domFrameAudit, highlightBoxes: domHighlightBoxes }
          : undefined,
      });
      xRayUrl = `${baseUrl}/media/designs/${encodeURIComponent(xrayName)}`;
      if (returnBase64) {
        stills.push({
          label: `Diseño gráfico — Rayos X DOM de Director de Arte ("${compositionId}" · ${designAudit.score}/100 · ${designAudit.pass ? "PASS" : "CORREGIR"})`,
          compositionId,
          frame: clampedFrame,
          width: xrayRes.width,
          height: xrayRes.height,
          imageFormat: "jpeg",
          downloadUrl: xRayUrl,
          base64: xrayRes.base64,
        });
      }
    } catch {}
  }

  return {
    ok: true,
    kind: "graphic_design",
    compositionId,
    preset: preset || undefined,
    frame: clampedFrame,
    width: outWidth,
    height: outHeight,
    imageFormat: ext,
    fileSizeBytes: stat.size,
    fileName: uniqueName,
    downloadUrl,
    url: downloadUrl,
    legibilityCheckUrl,
    xRayUrl,
    studioUrl: `${baseUrl}/studio/${encodeURIComponent(compositionId)}`,
    designAudit,
    layoutAudit: domFrameAudit
      ? {
          passed: domFrameAudit.errorCount === 0,
          errorCount: domFrameAudit.errorCount,
          warningCount: domFrameAudit.warningCount,
          foregroundCount: domFrameAudit.foregroundCount,
          contentBounds: domFrameAudit.contentBounds,
          highlightBoxes: domHighlightBoxes,
          defects: domFrameAudit.defects,
        }
      : undefined,
    howToRefine: `Para pulir quirúrgicamente cualquier detalle visual (tipografía, iluminación, capas, encuadre, colores o reemplazo de foto) edita el TSX de '${compositionId}' con 'patch_composition' y vuelve a renderizar con 'render_design' (~2s).`,
    stills,
  };
}

export async function renderGraphicCarousel(params: {
  serveUrl: string;
  compositionId: string;
  inputProps?: Record<string, unknown>;
  frames?: number[];
  slideCount?: number;
  imageFormat?: "png" | "jpeg" | "webp";
  jpegQuality?: number;
  scale?: number;
  filePrefix?: string;
  returnBase64?: boolean;
  designsDir: string;
  baseUrl: string;
}) {
  const {
    serveUrl,
    compositionId,
    inputProps = {},
    imageFormat = "png",
    jpegQuality = 94,
    scale = 1,
    filePrefix,
    returnBase64 = true,
    designsDir,
    baseUrl,
  } = params;

  fs.mkdirSync(designsDir, { recursive: true });
  const composition = await selectComposition({
    serveUrl,
    id: compositionId,
    inputProps,
  });

  const maxFrame = Math.max(0, composition.durationInFrames - 1);
  let targetFrames: number[];
  if (Array.isArray(params.frames) && params.frames.length > 0) {
    targetFrames = params.frames
      .slice(0, 20)
      .map((f) => Math.min(Math.max(0, Math.round(Number(f) || 0)), maxFrame));
  } else {
    const count = Math.min(20, Math.max(1, Math.round(params.slideCount || composition.durationInFrames)));
    targetFrames = Array.from({ length: count }, (_, i) => Math.min(i, maxFrame));
  }

  const stem = sanitizeStem(filePrefix || compositionId, "carousel");
  const batchTs = Date.now();
  const remotionFormat: "png" | "jpeg" = imageFormat === "jpeg" ? "jpeg" : "png";
  const ext = imageFormat === "jpeg" ? "jpg" : imageFormat === "webp" ? "webp" : "png";

  const slides: Array<{
    slideNumber: number;
    frame: number;
    fileName: string;
    downloadUrl: string;
    width: number;
    height: number;
    fileSizeBytes: number;
    outputPath: string;
  }> = [];

  for (let i = 0; i < targetFrames.length; i++) {
    const fr = targetFrames[i];
    const numStr = String(i + 1).padStart(2, "0");
    const slideFileName = `${stem}_slide_${numStr}_${batchTs}.${ext}`;
    const outPath = path.join(designsDir, slideFileName);
    const tmpPath = imageFormat === "webp" ? `${outPath}.tmp.png` : outPath;

    await renderStill({
      composition,
      serveUrl,
      output: tmpPath,
      frame: fr,
      imageFormat: remotionFormat,
      scale,
      jpegQuality: remotionFormat === "jpeg" ? jpegQuality : undefined,
      inputProps,
    });

    if (imageFormat === "webp") {
      await sharp(tmpPath).webp({ quality: jpegQuality }).toFile(outPath);
      try { fs.unlinkSync(tmpPath); } catch {}
    }

    const stat = fs.statSync(outPath);
    slides.push({
      slideNumber: i + 1,
      frame: fr,
      fileName: slideFileName,
      downloadUrl: `${baseUrl}/media/designs/${encodeURIComponent(slideFileName)}`,
      width: Math.round(composition.width * scale),
      height: Math.round(composition.height * scale),
      fileSizeBytes: stat.size,
      outputPath: outPath,
    });
  }

  // Build a crisp QA contact sheet of all carousel slides so the agent inspects every slide at once
  const cols = Math.min(4, slides.length);
  const rows = Math.ceil(slides.length / cols);
  const cellW = 340;
  const aspect = composition.height / Math.max(1, composition.width);
  const cellH = Math.min(540, Math.max(200, Math.round(cellW * aspect)));
  const gap = 14;
  const headerH = 44;
  const sheetW = cols * cellW + (cols + 1) * gap;
  const sheetH = headerH + rows * cellH + (rows + 1) * gap;

  const composites: sharp.OverlayOptions[] = [];
  for (let i = 0; i < slides.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = gap + col * (cellW + gap);
    const top = headerH + gap + row * (cellH + gap);
    const thumbBuf = await sharp(slides[i].outputPath)
      .resize(cellW, cellH, { fit: "contain", background: { r: 15, g: 23, b: 42, alpha: 1 } })
      .png()
      .toBuffer();
    composites.push({ input: thumbBuf, left, top });

    const badgeSvg = Buffer.from(
      `<svg width="110" height="28" xmlns="http://www.w3.org/2000/svg">
        <rect width="110" height="28" rx="6" fill="rgba(2,6,23,0.88)" stroke="#38bdf8" stroke-width="1.5"/>
        <text x="55" y="19" text-anchor="middle" fill="#f8fafc" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="700">Lámina #${String(i + 1).padStart(2, "0")}</text>
      </svg>`,
    );
    composites.push({ input: badgeSvg, left: left + 8, top: top + 8 });
  }

  const sheetBgSvg = Buffer.from(
    `<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${sheetW}" height="${sheetH}" fill="#020617"/>
      <text x="${gap}" y="28" fill="#e2e8f0" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="700">HOJA VISUAL DE CARRUSEL · ${compositionId} (${slides.length} láminas)</text>
    </svg>`,
  );

  const sheetFileName = `${stem}_carousel_sheet_${batchTs}.jpg`;
  const sheetPath = path.join(designsDir, sheetFileName);
  await sharp(sheetBgSvg)
    .composite(composites)
    .jpeg({ quality: 88 })
    .toFile(sheetPath);

  const contactSheetUrl = `${baseUrl}/media/designs/${encodeURIComponent(sheetFileName)}`;
  const stills = returnBase64
    ? [
        {
          label: `Diseño gráfico — Hoja Visual de Carrusel "${compositionId}" (${slides.length} láminas)`,
          compositionId,
          width: sheetW,
          height: sheetH,
          imageFormat: "jpeg",
          downloadUrl: contactSheetUrl,
          base64: `data:image/jpeg;base64,${fs.readFileSync(sheetPath).toString("base64")}`,
        },
      ]
    : [];

  return {
    ok: true,
    kind: "graphic_carousel",
    compositionId,
    count: slides.length,
    contactSheetUrl,
    studioUrl: `${baseUrl}/studio/${encodeURIComponent(compositionId)}`,
    slides: slides.map(({ outputPath: _drop, ...rest }) => rest),
    stills,
  };
}

/**
 * Removes background from an image (provided as base64/dataUrl, URL, localPath, or mediaFileName)
 * using local ONNX @imgly/background-removal-node and outputs a lossless transparent PNG.
 */
export async function removeImageBackground(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  fileName?: string;
  trimTransparent?: boolean;
  returnBase64?: boolean;
  mediaDir: string;
  cutoutsDir: string;
  baseUrl: string;
}) {
  const {
    base64,
    url,
    localPath,
    mediaFileName,
    fileName,
    trimTransparent = true,
    returnBase64 = true,
    mediaDir,
    cutoutsDir,
    baseUrl,
  } = params;

  fs.mkdirSync(cutoutsDir, { recursive: true });

  let inputBuffer: Buffer | null = null;
  let sourceLabel = fileName || "cutout";

  if (base64 && typeof base64 === "string" && base64.trim().length > 32) {
    const clean = base64.includes(",") ? base64.split(",")[1] : base64;
    inputBuffer = Buffer.from(clean, "base64");
  } else if (localPath && fs.existsSync(localPath) && fs.statSync(localPath).isFile()) {
    inputBuffer = fs.readFileSync(localPath);
    sourceLabel = fileName || path.basename(localPath, path.extname(localPath));
  } else if (mediaFileName) {
    const safeBase = path.basename(mediaFileName);
    const candidates = [
      path.join(mediaDir, safeBase),
      path.join(mediaDir, "web-images", safeBase),
      path.join(mediaDir, "stock", safeBase),
      path.join(mediaDir, "designs", safeBase),
    ];
    const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (found) {
      inputBuffer = fs.readFileSync(found);
      sourceLabel = fileName || path.basename(found, path.extname(found));
    }
  } else if (url && typeof url === "string") {
    // Resolve local Remotion URLs directly from disk to avoid HTTP self-loop overhead
    const localMediaMatch = url.match(/\/media\/(?:(web-images|stock|designs|cutouts)\/)?([^/?#]+)$/i);
    if (localMediaMatch) {
      const sub = localMediaMatch[1] || "";
      const decoded = path.basename(decodeURIComponent(localMediaMatch[2]));
      const diskCandidate = sub ? path.join(mediaDir, sub, decoded) : path.join(mediaDir, decoded);
      if (fs.existsSync(diskCandidate) && fs.statSync(diskCandidate).isFile()) {
        inputBuffer = fs.readFileSync(diskCandidate);
        sourceLabel = fileName || path.basename(decoded, path.extname(decoded));
      }
    }
    if (!inputBuffer) {
      const resp = await fetchRemoteImageWithRetry(url, 45_000);
      if (!resp.ok) {
        throw new Error(`No se pudo descargar la imagen desde URL (${resp.status})`);
      }
      inputBuffer = Buffer.from(await resp.arrayBuffer());
      sourceLabel = fileName || path.basename(new URL(url).pathname).replace(/\.[^.]+$/, "") || "cutout";
    }
  }

  if (!inputBuffer || inputBuffer.length < 32) {
    throw new Error("Debes proporcionar 'base64', 'url', 'localPath' o 'mediaFileName' (o 'attachmentIndex' desde el chat) para quitar el fondo.");
  }

  // Normalize input image to PNG via sharp (handles webp/avif/heic/exif rotation automatically)
  const normalizedPng = await sharp(inputBuffer)
    .rotate()
    .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();

  const inputBlob = new Blob([new Uint8Array(normalizedPng)], { type: "image/png" });
  const resultBlob = await removeBackground(inputBlob, {
    output: { format: "image/png", quality: 1 },
  });
  let cutoutBuf: Buffer = Buffer.from(await resultBlob.arrayBuffer());

  if (trimTransparent) {
    try {
      cutoutBuf = await sharp(cutoutBuf).trim({ threshold: 4 }).png().toBuffer();
    } catch {
      // Keep untrimmed if image is empty or uniform
    }
  }

  const meta = await sharp(cutoutBuf).metadata();
  const stem = sanitizeStem(sourceLabel, "cutout");
  const outName = `${stem}_cutout_${Date.now()}.png`;
  const outPath = path.join(cutoutsDir, outName);
  fs.writeFileSync(outPath, cutoutBuf);

  const downloadUrl = `${baseUrl}/media/cutouts/${encodeURIComponent(outName)}`;

  // Build checkerboard QA preview so the agent can visually verify clean alpha cutout edges
  let stills: Array<Record<string, unknown>> = [];
  if (returnBase64) {
    const prevW = Math.min(720, meta.width || 720);
    const prevH = Math.min(720, meta.height || 720);
    const resizedCutout = await sharp(cutoutBuf)
      .resize({ width: prevW, height: prevH, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const rMeta = await sharp(resizedCutout).metadata();
    const w = rMeta.width || prevW;
    const h = rMeta.height || prevH;
    const checkerSvg = Buffer.from(
      `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="chk" width="24" height="24" patternUnits="userSpaceOnUse">
            <rect width="12" height="12" fill="#334155"/>
            <rect x="12" y="12" width="12" height="12" fill="#334155"/>
            <rect x="12" width="12" height="12" fill="#1e293b"/>
            <rect y="12" width="12" height="12" fill="#1e293b"/>
          </pattern>
        </defs>
        <rect width="${w}" height="${h}" fill="url(#chk)"/>
      </svg>`,
    );
    const qaBuf = await sharp(checkerSvg)
      .composite([{ input: resizedCutout, left: 0, top: 0 }])
      .jpeg({ quality: 86 })
      .toBuffer();
    stills = [
      {
        label: `Diseño gráfico — Recorte PNG transparente (${meta.width}×${meta.height}, vista QA sobre fondo ajedrezado)`,
        width: meta.width,
        height: meta.height,
        imageFormat: "png",
        downloadUrl,
        base64: `data:image/jpeg;base64,${qaBuf.toString("base64")}`,
      },
    ];
  }

  return {
    ok: true,
    kind: "cutout",
    fileName: outName,
    url: downloadUrl,
    downloadUrl,
    width: meta.width,
    height: meta.height,
    fileSizeBytes: cutoutBuf.length,
    stills,
  };
}

// ============================================================================
// PHOTO STUDIO ENGINE (100% LOCAL SHARP COMPOSITING — ZERO GENERATIVE AI)
// ============================================================================

async function resolveInputImageBuffer(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  fileName?: string;
  mediaDir: string;
}): Promise<{ buffer: Buffer; sourceLabel: string }> {
  const { base64, url, localPath, mediaFileName, fileName, mediaDir } = params;
  let inputBuffer: Buffer | null = null;
  let sourceLabel = fileName || "photo";

  if (base64 && typeof base64 === "string" && base64.trim().length > 32) {
    const clean = base64.includes(",") ? base64.split(",")[1] : base64;
    inputBuffer = Buffer.from(clean, "base64");
  } else if (localPath && fs.existsSync(localPath) && fs.statSync(localPath).isFile()) {
    inputBuffer = fs.readFileSync(localPath);
    sourceLabel = fileName || path.basename(localPath, path.extname(localPath));
  } else if (mediaFileName) {
    const safeBase = path.basename(mediaFileName);
    const candidates = [
      path.join(mediaDir, safeBase),
      path.join(mediaDir, "web-images", safeBase),
      path.join(mediaDir, "stock", safeBase),
      path.join(mediaDir, "designs", safeBase),
      path.join(mediaDir, "cutouts", safeBase),
    ];
    const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (found) {
      inputBuffer = fs.readFileSync(found);
      sourceLabel = fileName || path.basename(found, path.extname(found));
    }
  } else if (url && typeof url === "string") {
    const localMediaMatch = url.match(/\/media\/(?:(web-images|stock|designs|cutouts)\/)?([^/?#]+)$/i);
    if (localMediaMatch) {
      const sub = localMediaMatch[1] || "";
      const decoded = path.basename(decodeURIComponent(localMediaMatch[2]));
      const diskCandidate = sub ? path.join(mediaDir, sub, decoded) : path.join(mediaDir, decoded);
      if (fs.existsSync(diskCandidate) && fs.statSync(diskCandidate).isFile()) {
        inputBuffer = fs.readFileSync(diskCandidate);
        sourceLabel = fileName || path.basename(decoded, path.extname(decoded));
      }
    }
    if (!inputBuffer) {
      const resp = await fetchRemoteImageWithRetry(url, 45_000);
      if (!resp.ok) throw new Error(`No se pudo descargar la imagen (${resp.status})`);
      inputBuffer = Buffer.from(await resp.arrayBuffer());
      sourceLabel = fileName || path.basename(new URL(url).pathname).replace(/\.[^.]+$/, "") || "photo";
    }
  }

  if (!inputBuffer || inputBuffer.length < 32) {
    throw new Error("Debes proporcionar 'base64', 'url', 'localPath', 'mediaFileName' o 'attachmentIndex' para procesar la foto.");
  }
  return { buffer: inputBuffer, sourceLabel };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = String(hex || "#38bdf8").replace(/^#/, "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return { r: 56, g: 189, b: 248 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

/**
 * Extracts harmonious real colors from a brand logo or real photo so backgrounds, rim-lights & accents match mathematically.
 */
export async function extractImagePalette(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  mediaDir: string;
}) {
  const { buffer } = await resolveInputImageBuffer(params);
  const { data, info } = await sharp(buffer)
    .rotate()
    .resize(48, 48, { fit: "cover" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const buckets = new Map<string, { r: number; g: number; b: number; count: number; sat: number; lum: number }>();
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = info.channels >= 4 ? data[i + 3] : 255;
    if (a < 120) continue;
    const qr = Math.round(r / 24) * 24;
    const qg = Math.round(g / 24) * 24;
    const qb = Math.round(b / 24) * 24;
    const key = `${qr},${qg},${qb}`;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const prev = buckets.get(key);
    if (prev) {
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.count++;
    } else {
      buckets.set(key, { r, g, b, count: 1, sat, lum });
    }
  }

  const swatches = Array.from(buckets.values())
    .map((b) => {
      const r = b.r / b.count;
      const g = b.g / b.count;
      const bVal = b.b / b.count;
      const maxC = Math.max(r, g, bVal);
      const minC = Math.min(r, g, bVal);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      const lum = (0.299 * r + 0.587 * g + 0.114 * bVal) / 255;
      return { hex: rgbToHex(r, g, bVal), r, g, b: bVal, count: b.count, sat, lum };
    })
    .sort((a, b) => b.count - a.count);

  const vibrant =
    [...swatches]
      .filter((s) => s.sat >= 0.35 && s.lum >= 0.2 && s.lum <= 0.85)
      .sort((a, b) => b.sat * Math.sqrt(b.count) - a.sat * Math.sqrt(a.count))[0] ||
    swatches[0] || { hex: "#facc15", r: 250, g: 204, b: 21 };

  const darkBg =
    [...swatches].filter((s) => s.lum <= 0.25).sort((a, b) => b.count - a.count)[0]?.hex ||
    rgbToHex(vibrant.r * 0.14, vibrant.g * 0.14, vibrant.b * 0.18);

  const rimColor = rgbToHex(
    Math.min(255, vibrant.r * 1.15 + 30),
    Math.min(255, vibrant.g * 1.15 + 30),
    Math.min(255, vibrant.b * 1.15 + 30),
  );

  return {
    ok: true,
    dominantColors: swatches.slice(0, 6).map((s) => s.hex),
    recommendedPalette: {
      accentColor: vibrant.hex,
      darkBackground: darkBg,
      rimGlowColor: rimColor,
      headlineColor: "#ffffff",
      badgeTextColor: vibrant.lum > 0.62 ? "#090d16" : "#ffffff",
    },
  };
}

export type PhotoGradePreset =
  | "clean_cinema"
  | "teal_orange"
  | "dark_emerald"
  | "crimson_drama"
  | "noir_gold"
  | "cyber_blue"
  | "vintage_doc"
  | "cold_desaturated";

/**
 * Prepares a real photo as a pro YouTube thumbnail background:
 * smart attention crop + optical blur + cinematic color grading + vignette + text-safe protection gradient.
 */
export async function preparePhotoBackground(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  fileName?: string;
  width?: number;
  height?: number;
  blurPx?: number;
  grade?: PhotoGradePreset;
  tintColor?: string;
  textSafeSide?: "left" | "right" | "bottom" | "top" | "none";
  darkness?: number; // 0..0.85
  returnBase64?: boolean;
  mediaDir: string;
  designsDir: string;
  baseUrl: string;
}) {
  const {
    width = 1280,
    height = 720,
    blurPx = 3,
    grade = "clean_cinema",
    tintColor,
    textSafeSide = "left",
    darkness = 0.42,
    returnBase64 = true,
    designsDir,
    baseUrl,
  } = params;

  fs.mkdirSync(designsDir, { recursive: true });
  const { buffer, sourceLabel } = await resolveInputImageBuffer(params);

  let pipeline = sharp(buffer)
    .rotate()
    .resize(width, height, { fit: "cover", position: "attention" });

  // Apply cinematic color grading without generative AI
  if (grade === "cold_desaturated") {
    pipeline = pipeline.modulate({ saturation: 0.35, brightness: 0.84 }).linear(1.16, -12);
  } else if (grade === "vintage_doc") {
    pipeline = pipeline.modulate({ saturation: 0.72, brightness: 0.92 }).tint({ r: 224, g: 196, b: 148 }).linear(1.14, -10);
  } else if (grade === "dark_emerald") {
    pipeline = pipeline.modulate({ saturation: 0.9, brightness: 0.82 }).tint({ r: 34, g: 148, b: 102 }).linear(1.18, -14);
  } else if (grade === "crimson_drama") {
    pipeline = pipeline.modulate({ saturation: 0.95, brightness: 0.8 }).tint({ r: 196, g: 48, b: 58 }).linear(1.2, -16);
  } else if (grade === "noir_gold") {
    pipeline = pipeline.modulate({ saturation: 0.42, brightness: 0.78 }).tint({ r: 210, g: 175, b: 102 }).linear(1.22, -18);
  } else if (grade === "cyber_blue") {
    pipeline = pipeline.modulate({ saturation: 1.08, brightness: 0.84 }).tint({ r: 46, g: 126, b: 224 }).linear(1.18, -14);
  } else if (grade === "teal_orange") {
    pipeline = pipeline.modulate({ saturation: 1.16, brightness: 0.9 }).linear(1.16, -12);
  } else {
    pipeline = pipeline.modulate({ saturation: 1.1, brightness: 0.92 }).linear(1.12, -10);
  }

  if (tintColor) {
    pipeline = pipeline.tint(hexToRgb(tintColor));
  }
  if (blurPx > 0.3) {
    pipeline = pipeline.blur(Math.min(25, blurPx));
  }

  const clampedDark = Math.max(0, Math.min(0.85, darkness));
  const safeGradSvg = (() => {
    if (textSafeSide === "none") return "";
    const coords =
      textSafeSide === "left"
        ? `x1="0%" y1="0%" x2="100%" y2="0%"`
        : textSafeSide === "right"
          ? `x1="100%" y1="0%" x2="0%" y2="0%"`
          : textSafeSide === "bottom"
            ? `x1="0%" y1="100%" x2="0%" y2="0%"`
            : `x1="0%" y1="0%" x2="0%" y2="100%"`;
    return `
      <linearGradient id="txtProtect" ${coords}>
        <stop offset="0%" stop-color="#040710" stop-opacity="${Math.min(0.95, clampedDark + 0.45)}"/>
        <stop offset="52%" stop-color="#040710" stop-opacity="${clampedDark}"/>
        <stop offset="100%" stop-color="#040710" stop-opacity="0.06"/>
      </linearGradient>
      <rect width="${width}" height="${height}" fill="url(#txtProtect)"/>
    `;
  })();

  const tealOrangeWash =
    grade === "teal_orange"
      ? `<linearGradient id="toWash" x1="0%" y1="0%" x2="100%" y2="100%">
           <stop offset="0%" stop-color="#0f766e" stop-opacity="0.34"/>
           <stop offset="100%" stop-color="#ea580c" stop-opacity="0.28"/>
         </linearGradient>
         <rect width="${width}" height="${height}" fill="url(#toWash)"/>`
      : "";

  const overlaySvg = Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="vig" cx="50%" cy="50%" r="68%">
          <stop offset="45%" stop-color="#000000" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.68"/>
        </radialGradient>
      </defs>
      ${tealOrangeWash}
      ${safeGradSvg}
      <rect width="${width}" height="${height}" fill="url(#vig)"/>
    </svg>`,
  );

  const stem = sanitizeStem(sourceLabel, "bg");
  const outName = `${stem}_bg_${grade}_${Date.now()}.jpg`;
  const outPath = path.join(designsDir, outName);

  await pipeline
    .composite([{ input: overlaySvg, blend: "over" }])
    .jpeg({ quality: 92, mozjpeg: true })
    .toFile(outPath);

  const downloadUrl = `${baseUrl}/media/designs/${encodeURIComponent(outName)}`;
  const stills = returnBase64
    ? [
        {
          label: `Diseño gráfico — Fondo fotográfico procesado (${grade}, ${width}×${height})`,
          width,
          height,
          imageFormat: "jpeg",
          downloadUrl,
          base64: await encodeForVisionPreview(outPath, 1024),
        },
      ]
    : [];

  return {
    ok: true,
    kind: "prepared_background",
    fileName: outName,
    url: downloadUrl,
    downloadUrl,
    width,
    height,
    grade,
    stills,
  };
}

export interface PortraitSilhouetteMetrics {
  width: number;
  height: number;
  aspectRatio: number;
  isLikelyPortrait: boolean;
  topY: number;
  headPeakW: number;
  headPeakY: number;
  neckY: number;
  headHeightPx: number;
  headHeightPct: number;
  eyeLinePct: number;
  headCenterXPct: number;
  /** Ratio of widest shoulder/torso row below neck vs headPeakW (real bust >= 1.24; floating head <= 1.15) */
  shoulderExpansion: number;
  /** Percentage of cutout height below neck occupied by shoulders/upper torso (real bust >= 22%) */
  shouldersHeightPct: number;
  /** Average opaque width of bottom 12% of cutout vs headPeakW (widens at shoulders >= 1.15; narrows at chin/neck < 1.05) */
  bottomWidthRatio: number;
  /** True only when the portrait has clearly visible shoulders/upper torso below the neck */
  hasVisibleShoulders: boolean;
  /** True when the silhouette looks like a cropped floating head/face without shoulders */
  isFloatingHeadNoShoulders: boolean;
  /** Longest contiguous opaque vertical run along the left PNG edge (x=0..2) as % of height (>=9% = flat guillotine shoulder cut) */
  leftEdgeClippedPct: number;
  /** Longest contiguous opaque vertical run along the right PNG edge (x=w-3..w-1) as % of height (>=9% = flat guillotine shoulder cut) */
  rightEdgeClippedPct: number;
  /** True when the left shoulder/torso is chopped off by a straight vertical border in the source photo */
  isLeftShoulderClipped: boolean;
  /** True when the right shoulder/torso is chopped off by a straight vertical border in the source photo */
  isRightShoulderClipped: boolean;
  /** Which sides have a flat vertical guillotine shoulder crop */
  clippedShoulderSides: Array<"left" | "right">;
  /** True when neither left nor right shoulder has a flat guillotine border cut */
  hasCleanShoulderEdges: boolean;
}

/**
 * Deterministic silhouette geometry analyzer for transparent PNG cutouts (ZERO AI models).
 * Measures crown position, head width/height, neck/shoulder transition & eye-line percentage
 * so side-by-side portraits always match head scale, width balance and eye alignment.
 */
export async function analyzeCutoutSilhouette(input: Buffer | string): Promise<PortraitSilhouetteMetrics> {
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .extractChannel(3)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const aspectRatio = Number((w / Math.max(1, h)).toFixed(3));

  const rowW = new Float32Array(h);
  const rowCx = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let minX = w;
    let maxX = -1;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      if (data[rowOff + x] > 80) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    if (maxX >= minX) {
      rowW[y] = maxX - minX + 1;
      rowCx[y] = (minX + maxX) / 2;
    }
  }

  // Find crown (first opaque row >= 8% of total width)
  let topY = 0;
  for (let y = 0; y < h; y++) {
    if (rowW[y] >= w * 0.08) {
      topY = y;
      break;
    }
  }

  // 9-row moving average to smooth hair/collar noise
  const smooth = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    let cnt = 0;
    for (let k = -4; k <= 4; k++) {
      const yy = y + k;
      if (yy >= 0 && yy < h) {
        sum += rowW[yy];
        cnt++;
      }
    }
    smooth[y] = sum / Math.max(1, cnt);
  }

  let headPeakW = 0;
  let headPeakY = topY;
  let neckY = -1;
  for (let y = topY; y < Math.floor(h * 0.85); y++) {
    const rw = smooth[y];
    const dy = y - topY;
    if (dy < Math.max(h * 0.12, headPeakW * 0.7) || rw <= headPeakW * 1.15) {
      if (rw > headPeakW && neckY === -1) {
        headPeakW = rw;
        headPeakY = y;
      }
    }
    if (dy > Math.max(h * 0.14, headPeakW * 0.65)) {
      if (rw < headPeakW * 0.86) {
        neckY = y;
      } else if (neckY !== -1 && rw > headPeakW * 1.15) {
        break;
      } else if (rw > headPeakW * 1.32 && dy > headPeakW * 0.75) {
        neckY = y;
        break;
      }
    }
  }

  let maxShoulderW = 0;
  const shoulderStart = neckY > topY ? neckY : Math.min(h - 1, topY + Math.round(headPeakW * 1.25));
  for (let y = shoulderStart; y < h; y++) {
    if (smooth[y] > maxShoulderW) maxShoulderW = smooth[y];
  }

  // Average width across bottom 12% rows: portraits with shoulders stay wide at the bottom,
  // whereas floating heads cropped at chin/neck taper inward at the bottom!
  const bottomStart = Math.max(topY, Math.floor(h * 0.88));
  let bottomSum = 0;
  let bottomCnt = 0;
  for (let y = bottomStart; y < h; y++) {
    if (smooth[y] > 0) {
      bottomSum += smooth[y];
      bottomCnt++;
    }
  }
  const bottomAvgW = bottomCnt > 0 ? bottomSum / bottomCnt : 0;

  // Crown tapering check (top 12% of head is narrower than headPeakW — distinguishes real oval heads from flat rectangles/banners)
  const crownRowY = Math.min(h - 1, topY + Math.max(2, Math.round(h * 0.04)));
  const crownRatio = smooth[crownRowY] / Math.max(1, headPeakW);

  const headWidthRatio = headPeakW / Math.max(1, w);
  const shoulderExpansion = Number((maxShoulderW / Math.max(1, headPeakW)).toFixed(2));
  const bottomWidthRatio = Number((bottomAvgW / Math.max(1, headPeakW)).toFixed(2));

  const isLikelyPortrait =
    neckY > topY &&
    headWidthRatio >= 0.16 &&
    headWidthRatio <= 0.78 &&
    shoulderExpansion >= 1.24 &&
    (neckY - topY) >= h * 0.14 &&
    (neckY - topY) <= h * 0.82;

  const headHeightPx = Math.round(
    neckY > topY ? neckY - topY : Math.min(h * 0.68, Math.max(headPeakW * 1.3, h * 0.25)),
  );
  const headHeightPct = Number(((headHeightPx / Math.max(1, h)) * 100).toFixed(1));
  const shouldersHeightPct =
    neckY > topY
      ? Number((Math.max(0, h - neckY) / Math.max(1, h) * 100).toFixed(1))
      : 0;
  const eyeLineY = topY + headHeightPx * 0.48;
  const eyeLinePct = Number(((eyeLineY / Math.max(1, h)) * 100).toFixed(1));
  const headCenterXPct = Number(((rowCx[Math.min(h - 1, Math.round(headPeakY))] / Math.max(1, w)) * 100).toFixed(1));

  // Mandatory Shoulder Quality Rule:
  // A valid portrait/close-up MUST have visible shoulders: clear neck-to-shoulder widening (>= 1.22x),
  // >= 22% of frame height below neck for shoulders/chest, bottom doesn't taper into a floating chin/neck (>= 1.12x),
  // and head alone doesn't consume > 68% of vertical height.
  const hasVisibleShoulders =
    neckY > topY &&
    shoulderExpansion >= 1.22 &&
    shouldersHeightPct >= 22 &&
    bottomWidthRatio >= 1.12 &&
    headHeightPct <= 68;

  // Floating-head detector (catches close-up faces cropped at chin/neck where isLikelyPortrait would otherwise be false!)
  const hasHeadLikeOvalShape =
    aspectRatio >= 0.56 &&
    aspectRatio <= 1.18 &&
    crownRatio <= 0.82 &&
    headPeakY <= topY + h * 0.6 &&
    headWidthRatio >= 0.52;
  const isFloatingHeadNoShoulders =
    !hasVisibleShoulders &&
    (
      // Case 1: Portrait detected with neck, but cropped way too tight (head > 68% or tiny shoulders < 22% or narrow bottom)
      (isLikelyPortrait && (headHeightPct > 68 || shouldersHeightPct < 22 || bottomWidthRatio < 1.12)) ||
      // Case 2: Oval head silhouette with NO shoulder expansion at all (cropped at chin/neck)
      (hasHeadLikeOvalShape && (shoulderExpansion < 1.22 || bottomWidthRatio < 1.06))
    );

  // Side-edge guillotine shoulder-cut detection:
  // A natural uncropped portrait has rounded shoulders that fall inside the PNG frame (0..5% edge touch).
  // A tightly cropped photo where the camera frame sliced off a shoulder creates a flat vertical opaque wall
  // hugging x=0..2 or x=w-3..w-1 for >= 9% of the image height!
  let leftMaxRun = 0;
  let curLeftRun = 0;
  let rightMaxRun = 0;
  let curRightRun = 0;
  const edgeProbeX = Math.min(2, Math.max(0, w - 1));
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let isLeftOpaque = false;
    let isRightOpaque = false;
    for (let dx = 0; dx <= edgeProbeX; dx++) {
      if (data[rowOff + dx] > 80) isLeftOpaque = true;
      if (data[rowOff + (w - 1 - dx)] > 80) isRightOpaque = true;
    }
    if (isLeftOpaque) {
      curLeftRun++;
      if (curLeftRun > leftMaxRun) leftMaxRun = curLeftRun;
    } else {
      curLeftRun = 0;
    }
    if (isRightOpaque) {
      curRightRun++;
      if (curRightRun > rightMaxRun) rightMaxRun = curRightRun;
    } else {
      curRightRun = 0;
    }
  }
  const leftEdgeClippedPct = Number(((leftMaxRun / Math.max(1, h)) * 100).toFixed(1));
  const rightEdgeClippedPct = Number(((rightMaxRun / Math.max(1, h)) * 100).toFixed(1));
  const isLeftShoulderClipped = leftEdgeClippedPct >= 9;
  const isRightShoulderClipped = rightEdgeClippedPct >= 9;
  const clippedShoulderSides: Array<"left" | "right"> = [];
  if (isLeftShoulderClipped) clippedShoulderSides.push("left");
  if (isRightShoulderClipped) clippedShoulderSides.push("right");
  const hasCleanShoulderEdges = !isLeftShoulderClipped && !isRightShoulderClipped;

  return {
    width: w,
    height: h,
    aspectRatio,
    isLikelyPortrait,
    topY,
    headPeakW: Math.round(headPeakW),
    headPeakY,
    neckY,
    headHeightPx,
    headHeightPct,
    eyeLinePct,
    headCenterXPct,
    shoulderExpansion,
    shouldersHeightPct,
    bottomWidthRatio,
    hasVisibleShoulders,
    isFloatingHeadNoShoulders,
    leftEdgeClippedPct,
    rightEdgeClippedPct,
    isLeftShoulderClipped,
    isRightShoulderClipped,
    clippedShoulderSides,
    hasCleanShoulderEdges,
  };
}

/**
 * Studio subject enhancer (ZERO generative AI):
 * 1) Optional local ONNX background removal
 * 2) Automatic Portrait Bust Normalization (framing: "bust" | "head_shoulders" | "full") so tall/narrow photos match close-up busts in head scale & eye alignment!
 * 3) Camera-Raw / Clarity punch (selective contrast, saturation & sharpness)
 * 4) Real directional Light Wrap / Rim-Light painted ONLY on alpha edges so the cutout blends naturally into any background!
 */
/**
 * Connected-component alpha island cleaner for portrait cutouts.
 * Removes disconnected floating artifacts left behind by background removal (e.g. a stray logo behind a shoulder,
 * mic stand fragment, or background scrap) while keeping the main person body intact.
 */
async function cleanDisconnectedCutoutIslands(pngBuffer: Buffer): Promise<{ buffer: Buffer; removedIslands: number }> {
  try {
    const { data: fullData, info: fullInfo } = await sharp(pngBuffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const fullW = fullInfo.width;
    const fullH = fullInfo.height;
    if (fullW < 32 || fullH < 32) return { buffer: pngBuffer, removedIslands: 0 };

    const gridW = Math.min(240, fullW);
    const gridH = Math.max(24, Math.round((fullH / fullW) * gridW));
    const small = await sharp(pngBuffer)
      .ensureAlpha()
      .resize(gridW, gridH, { fit: "fill", kernel: "nearest" })
      .raw()
      .toBuffer();

    const n = gridW * gridH;
    const labels = new Int32Array(n);
    const compAreas: number[] = [0];
    const compBoxes: Array<{ minX: number; maxX: number; minY: number; maxY: number }> = [
      { minX: 0, maxX: 0, minY: 0, maxY: 0 },
    ];
    const queue = new Int32Array(n);
    let nextLabel = 0;

    for (let idx = 0; idx < n; idx++) {
      if (labels[idx] !== 0) continue;
      if (small[idx * 4 + 3] < 28) continue;
      nextLabel++;
      let head = 0;
      let tail = 0;
      queue[tail++] = idx;
      labels[idx] = nextLabel;
      let area = 0;
      let minX = gridW;
      let maxX = 0;
      let minY = gridH;
      let maxY = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % gridW;
        const cy = (cur - cx) / gridW;
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        // 4-connected neighbors
        if (cx > 0) {
          const nb = cur - 1;
          if (labels[nb] === 0 && small[nb * 4 + 3] >= 28) {
            labels[nb] = nextLabel;
            queue[tail++] = nb;
          }
        }
        if (cx + 1 < gridW) {
          const nb = cur + 1;
          if (labels[nb] === 0 && small[nb * 4 + 3] >= 28) {
            labels[nb] = nextLabel;
            queue[tail++] = nb;
          }
        }
        if (cy > 0) {
          const nb = cur - gridW;
          if (labels[nb] === 0 && small[nb * 4 + 3] >= 28) {
            labels[nb] = nextLabel;
            queue[tail++] = nb;
          }
        }
        if (cy + 1 < gridH) {
          const nb = cur + gridW;
          if (labels[nb] === 0 && small[nb * 4 + 3] >= 28) {
            labels[nb] = nextLabel;
            queue[tail++] = nb;
          }
        }
      }
      compAreas.push(area);
      compBoxes.push({ minX, maxX, minY, maxY });
    }

    if (nextLabel <= 1) return { buffer: pngBuffer, removedIslands: 0 };

    // Identify largest connected component (main person torso+head)
    let mainLabel = 1;
    for (let l = 2; l <= nextLabel; l++) {
      if (compAreas[l] > compAreas[mainLabel]) mainLabel = l;
    }
    const mainArea = compAreas[mainLabel];
    const mainBox = compBoxes[mainLabel];
    const padX = Math.max(3, Math.round(gridW * 0.025));
    const padY = Math.max(3, Math.round(gridH * 0.025));

    const keep = new Uint8Array(nextLabel + 1);
    keep[mainLabel] = 1;
    let removedIslands = 0;

    for (let l = 1; l <= nextLabel; l++) {
      if (l === mainLabel) continue;
      const b = compBoxes[l];
      const touchesMainBox =
        b.maxX >= mainBox.minX - padX &&
        b.minX <= mainBox.maxX + padX &&
        b.maxY >= mainBox.minY - padY &&
        b.minY <= mainBox.maxY + padY;
      // Keep only genuinely large secondary parts (>= 22% of main body, e.g. a second person in a group)
      // OR tiny fragments tightly hugging the main body silhouette (hair locks / ears);
      // Erase disconnected floating logos, badges, or background scraps!
      if (compAreas[l] >= mainArea * 0.22 || (touchesMainBox && compAreas[l] < mainArea * 0.025)) {
        keep[l] = 1;
      } else {
        removedIslands++;
      }
    }

    if (removedIslands === 0) return { buffer: pngBuffer, removedIslands: 0 };

    // Zero alpha of removed islands on full-resolution buffer
    const outRaw = Buffer.from(fullData);
    for (let y = 0; y < fullH; y++) {
      const gy = Math.min(gridH - 1, Math.floor((y / fullH) * gridH));
      for (let x = 0; x < fullW; x++) {
        const gx = Math.min(gridW - 1, Math.floor((x / fullW) * gridW));
        const lbl = labels[gy * gridW + gx];
        if (lbl > 0 && !keep[lbl]) {
          outRaw[(y * fullW + x) * 4 + 3] = 0;
        }
      }
    }

    const cleanedPng = await sharp(outRaw, {
      raw: { width: fullW, height: fullH, channels: 4 },
    })
      .png()
      .toBuffer();

    return { buffer: cleanedPng, removedIslands };
  } catch {
    return { buffer: pngBuffer, removedIslands: 0 };
  }
}

export async function enhanceSubjectPhoto(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  fileName?: string;
  removeBg?: boolean;
  autoUpscale?: boolean; // default true: automatically runs Waifu2x 2x (alpha-safe) if cutout < 950px!
  framing?: "bust" | "head_shoulders" | "full" | "original";
  clarity?: number; // 0..1.5 (default 0.7)
  tone?: "natural" | "warm_sepia" | "cinematic_warm" | "noir";
  rimColor?: string; // e.g. "#38bdf8" or "#facc15"
  rimSide?: "left" | "right" | "both" | "top";
  rimStrength?: number; // 0..1 (default 0.45)
  /** Optional target background URL/path to auto-match ambient color temperature & rim-light! */
  matchBackgroundUrl?: string;
  /** Optional explicit hex ambient tint color (e.g. "#22c55e") blended 8-14% into cutout shadows/edges */
  ambientTintColor?: string;
  /** Ambient color-match blend strength 0..0.35 (default 0.12 when matchBackgroundUrl/ambientTintColor is provided) */
  ambientStrength?: number;
  returnBase64?: boolean;
  mediaDir: string;
  cutoutsDir: string;
  baseUrl: string;
}) {
  const {
    removeBg = true,
    framing = "bust",
    clarity = 0.7,
    tone = "natural",
    rimSide = "both",
    rimStrength = 0.45,
    matchBackgroundUrl,
    ambientTintColor,
    ambientStrength = 0.12,
    returnBase64 = true,
    cutoutsDir,
    baseUrl,
  } = params;
  let effectiveRimColor = params.rimColor || "#facc15";
  let matchedAmbientHex: string | undefined = ambientTintColor;

  // Automatic Background Color-Match (Photoshop optical color harmonization!)
  if (matchBackgroundUrl && !matchedAmbientHex) {
    try {
      const bgPal = await extractImagePalette({ url: matchBackgroundUrl, mediaDir: params.mediaDir });
      const detectedAccent = bgPal.recommendedPalette?.rimGlowColor || bgPal.recommendedPalette?.accentColor;
      if (detectedAccent) {
        matchedAmbientHex = detectedAccent;
        if (!params.rimColor || params.rimColor === "auto") {
          effectiveRimColor = detectedAccent;
        }
      }
    } catch {}
  } else if (matchedAmbientHex && (!params.rimColor || params.rimColor === "auto")) {
    effectiveRimColor = matchedAmbientHex;
  }

  fs.mkdirSync(cutoutsDir, { recursive: true });
  const { buffer, sourceLabel } = await resolveInputImageBuffer(params);

  let workingPng = await sharp(buffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .png()
    .toBuffer();

  // Check if image already has substantial transparency; otherwise run local ONNX background removal
  let needsBgRemoval = removeBg;
  if (needsBgRemoval) {
    const sample = await sharp(workingPng).resize(64, 64, { fit: "fill" }).ensureAlpha().raw().toBuffer();
    let transparentPx = 0;
    const totalPx = sample.length / 4;
    for (let i = 3; i < sample.length; i += 4) {
      if (sample[i] < 20) transparentPx++;
    }
    if (transparentPx / Math.max(1, totalPx) > 0.15) {
      needsBgRemoval = false;
    }
  }

  if (needsBgRemoval) {
    const inputBlob = new Blob([new Uint8Array(workingPng)], { type: "image/png" });
    const resultBlob = await removeBackground(inputBlob, {
      output: { format: "image/png", quality: 1 },
    });
    workingPng = Buffer.from(await resultBlob.arrayBuffer());
  }

  // Auto-clean disconnected floating islands (stray logos/badges/background scraps next to a portrait)
  const isLikelyLogoOrIconFile = /(logo|brand|icon|badge|text|wordmark|vector|stamp|product)/i.test(sourceLabel);
  if (!isLikelyLogoOrIconFile && framing !== "original") {
    const islandClean = await cleanDisconnectedCutoutIslands(workingPng);
    workingPng = islandClean.buffer;
  }

  try {
    workingPng = await sharp(workingPng).trim({ threshold: 5 }).png().toBuffer();
  } catch {}

  // Automatic Portrait Bust / Head-Shoulders Normalization (prevents narrow/zoomed-out portraits next to close-ups!)
  let preMetrics = await analyzeCutoutSilhouette(workingPng);
  let framingApplied: string = "none";
  if ((framing === "bust" || framing === "head_shoulders") && preMetrics.isLikelyPortrait) {
    // Preserve generous visible shoulders & upper chest (head <= 48-54% so shoulders NEVER get cropped out!)
    const targetHeadPct = framing === "head_shoulders" ? 54 : 48;
    if (preMetrics.headHeightPct < targetHeadPct - 3.5) {
      // Tall/narrow torso or full-body photo: trim excess lower waist/legs cleanly to standardized chest-up bust with full shoulders!
      const desiredH = Math.round((preMetrics.headHeightPx / targetHeadPct) * 100);
      const minShouldersH = preMetrics.neckY > preMetrics.topY ? Math.round(preMetrics.neckY + preMetrics.headHeightPx * 0.72) : desiredH;
      const minSensibleH = Math.round(preMetrics.width * 0.78);
      const cropH = Math.min(preMetrics.height, Math.max(minSensibleH, desiredH, minShouldersH));
      if (cropH < preMetrics.height - 16) {
        workingPng = await sharp(workingPng)
          .extract({ left: 0, top: 0, width: preMetrics.width, height: cropH })
          .png()
          .toBuffer();
        try {
          workingPng = await sharp(workingPng).trim({ threshold: 5 }).png().toBuffer();
        } catch {}
        framingApplied = `${framing}_cropped_bottom`;
      }
    } else {
      framingApplied = `${framing}_already_balanced`;
    }
  } else if (framing === "full" || framing === "original") {
    framingApplied = "original_preserved";
  } else {
    framingApplied = "none_non_portrait";
  }
  const finalMetrics = await analyzeCutoutSilhouette(workingPng);

  // Automatic Waifu2x 2x Super-Resolution (alpha-safe!) when cutout is small (< 950px) so zoomed portraits stay razor-sharp!
  let autoUpscaled = false;
  if (params.autoUpscale !== false && Math.max(finalMetrics.width, finalMetrics.height) < 950) {
    try {
      const modelsDir = path.resolve(params.mediaDir, "..", "models", "waifu2x");
      const up = await upscaleImageBufferWaifu2x({
        inputBuffer: workingPng,
        scale: 2,
        mode: finalMetrics.isLikelyPortrait ? "photo" : "auto",
        noise: 1,
        sharpen: 0.15,
        preserveAlpha: true,
        modelsDir,
      });
      workingPng = up.buffer;
      autoUpscaled = true;
    } catch {}
  }

  const recommendedScaleForDualPortrait =
    finalMetrics.isLikelyPortrait && finalMetrics.headHeightPct > 60
      ? Number(Math.max(0.68, Math.min(1, 50 / finalMetrics.headHeightPct)).toFixed(2))
      : 1;
  const shoulderQualityPass = !(
    finalMetrics.isFloatingHeadNoShoulders ||
    (finalMetrics.isLikelyPortrait && !finalMetrics.hasVisibleShoulders) ||
    (finalMetrics.isLikelyPortrait && finalMetrics.isLeftShoulderClipped && finalMetrics.isRightShoulderClipped)
  );
  const clippedSidesLabel = finalMetrics.clippedShoulderSides
    .map((s) => (s === "left" ? `IZQUIERDO (${finalMetrics.leftEdgeClippedPct}%)` : `DERECHO (${finalMetrics.rightEdgeClippedPct}%)`))
    .join(" y ");
  const proportionWarning = !shoulderQualityPass
    ? finalMetrics.isLeftShoulderClipped && finalMetrics.isRightShoulderClipped
      ? `⛔ CRITERIO DE CALIDAD VIOLADO — HOMBROS CORTADOS EN LÍNEA RECTA en AMBOS bordes (${clippedSidesLabel}). La foto original recorta verticalmente los hombros; al colocarla en una miniatura se verá un corte recto artificial flotando. Descarta esta foto y elige un retrato más abierto con hombros completos sin recortar.`
      : `⛔ CRITERIO DE CALIDAD VIOLADO — PERSONA SIN HOMBROS VISIBLES (cabeza ${finalMetrics.headHeightPct}%, hombros ${finalMetrics.shouldersHeightPct}%, expansión ${finalMetrics.shoulderExpansion}x). REGLA OBLIGATORIA: Nunca uses una imagen ampliada al rostro donde la persona quede sin hombros (cabeza flotante). Descarta esta foto y elige otra con plano busto/hombros completos visibles.`
    : finalMetrics.isLikelyPortrait && !finalMetrics.hasCleanShoulderEdges
      ? `⛔ ALERTA DE CORTE LATERAL DE HOMBRO — El borde ${clippedSidesLabel} viene cortado en línea recta desde la foto original. Si colocas a esta persona de modo que ese lado quede mirando hacia el centro del diseño (ej. borde derecho cortado en leftSubject o borde izquierdo cortado en rightSubject), el validador RECHAZARÁ el diseño con PORTRAIT_CLIPPED_SHOULDER_EDGE. Busca una foto con ambos hombros completos redondeados.`
      : finalMetrics.isLikelyPortrait && finalMetrics.headHeightPct > 62
        ? `⚠️ Primer plano cerrado (cabeza ${finalMetrics.headHeightPct}%, hombros ${finalMetrics.shouldersHeightPct}%). Asegúrate de que los hombros sigan completamente visibles en el encuadre final (en miniatura dual usa scale=${recommendedScaleForDualPortrait}).`
        : undefined;

  // Studio Camera Raw / Clarity enhancement with Highlight Roll-Off (preserves skin detail & prevents blown-out foreheads!)
  const cFactor = Math.max(0, Math.min(1.2, clarity));
  let enhancePipe = sharp(workingPng)
    .ensureAlpha()
    .modulate({
      saturation: tone === "noir" ? 0.06 : tone === "warm_sepia" ? 0.45 : 1 + 0.1 * cFactor,
      brightness: 1.0,
    })
    .linear(1 + 0.055 * cFactor, -3.5 * cFactor);

  if (tone === "warm_sepia") {
    enhancePipe = enhancePipe.tint({ r: 226, g: 192, b: 144 });
  } else if (tone === "cinematic_warm") {
    enhancePipe = enhancePipe.tint({ r: 245, g: 224, b: 196 });
  }

  if (cFactor > 0.15) {
    enhancePipe = enhancePipe.sharpen({ sigma: 0.85, m1: 0.65, m2: 0.95 * cFactor });
  }

  let enhancedBuf: Buffer = await enhancePipe.png().toBuffer();

  // Extract exact dimensions from raw buffer metadata (prevents ANY stride/channel mismatch stripes!)
  const alphaOut = await sharp(enhancedBuf)
    .ensureAlpha()
    .extractChannel(3)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = alphaOut.info.width;
  const h = alphaOut.info.height;
  const alphaRaw = alphaOut.data;

  // Filmic Highlight Roll-Off + Automatic Overexposure Balancing (prevents flash-clipped white foreheads & matches dual portraits!)
  if (w > 8 && h > 8) {
    try {
      const { data: rgbaRaw } = await sharp(enhancedBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const outRgba = Buffer.from(rgbaRaw);
      // Sample opaque luminance distribution (stride 4 for speed) to detect overexposed flash photos
      const lums: number[] = [];
      for (let i = 0; i < w * h; i += 4) {
        const p = i * 4;
        if (outRgba[p + 3] < 40) continue;
        lums.push(0.299 * outRgba[p] + 0.587 * outRgba[p + 1] + 0.114 * outRgba[p + 2]);
      }
      let overexposureGain = 1.0;
      if (lums.length > 64) {
        lums.sort((a, b) => a - b);
        const p90 = lums[Math.floor(lums.length * 0.9)];
        if (p90 > 218) {
          // Gently pull down hot flash portraits so skin highlights keep rich photographic tone
          overexposureGain = Math.max(0.84, 214 / p90);
        }
      }
      // Build 256-entry filmic highlight shoulder LUT (linear below 194, smooth shoulder above 194 capping cleanly ~238)
      const lut = new Uint8Array(256);
      const knee = 194;
      const ceiling = 240;
      const span = 255 - knee;
      const outSpan = ceiling - knee;
      for (let v = 0; v < 256; v++) {
        const scaled = v * overexposureGain;
        if (scaled <= knee) {
          lut[v] = Math.max(0, Math.min(255, Math.round(scaled)));
        } else {
          const t = Math.min(1, (scaled - knee) / span);
          // Smooth quadratic shoulder roll-off
          const eased = t * (2 - t);
          lut[v] = Math.max(0, Math.min(ceiling, Math.round(knee + eased * outSpan)));
        }
      }
      for (let i = 0; i < w * h; i++) {
        const p = i * 4;
        if (outRgba[p + 3] < 10) continue;
        outRgba[p] = lut[outRgba[p]];
        outRgba[p + 1] = lut[outRgba[p + 1]];
        outRgba[p + 2] = lut[outRgba[p + 2]];
      }
      enhancedBuf = await sharp(outRgba, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    } catch {}
  }

  // Subtle Photoshop Ambient Color Harmonization (blends 8-14% of background ambient light into cutout shadows/midtones)
  if (matchedAmbientHex && ambientStrength > 0.01 && w > 8 && h > 8) {
    try {
      const ambRgb = hexToRgb(matchedAmbientHex);
      const ambFactor = Math.max(0.03, Math.min(0.28, ambientStrength));
      const { data: rgbaRaw } = await sharp(enhancedBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const outRgba = Buffer.from(rgbaRaw);
      for (let i = 0; i < w * h; i++) {
        const p = i * 4;
        const a = outRgba[p + 3];
        if (a < 20) continue;
        // Weight ambient wash slightly stronger in shadows/midtones than specular skin highlights
        const lum = (0.299 * outRgba[p] + 0.587 * outRgba[p + 1] + 0.114 * outRgba[p + 2]) / 255;
        const wMix = ambFactor * (1.15 - lum * 0.55);
        outRgba[p] = Math.min(255, Math.round(outRgba[p] * (1 - wMix) + ambRgb.r * wMix));
        outRgba[p + 1] = Math.min(255, Math.round(outRgba[p + 1] * (1 - wMix) + ambRgb.g * wMix));
        outRgba[p + 2] = Math.min(255, Math.round(outRgba[p + 2] * (1 - wMix) + ambRgb.b * wMix));
      }
      enhancedBuf = await sharp(outRgba, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    } catch {}
  }

  // Real Optical Light Wrap / Directional Rim-Light painted cleanly ONLY on the outer alpha edge
  if (effectiveRimColor && rimStrength > 0.05 && w > 8 && h > 8) {
    const rgb = hexToRgb(effectiveRimColor);
    const blurSigma = Math.max(3, Math.min(16, Math.round(Math.min(w, h) * 0.012)));
    const blurredOut = await sharp(alphaRaw, { raw: { width: w, height: h, channels: 1 } })
      .blur(blurSigma)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const blurredAlpha = blurredOut.data;
    const bCh = blurredOut.info.channels;

    const rimRgba = Buffer.alloc(w * h * 4);
    const strength = Math.max(0.05, Math.min(0.85, rimStrength));
    for (let y = 0; y < h; y++) {
      const yFrac = y / Math.max(1, h - 1);
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const a = alphaRaw[idx];
        if (a < 40) continue;
        const bVal = blurredAlpha[idx * bCh];
        // Strictly restrict light wrap to true silhouette perimeter (never paint interior horizontal bands!)
        const edge = Math.max(0, (a - bVal) / 255);
        if (edge <= 0.06) continue;
        const xFrac = x / Math.max(1, w - 1);
        let dirWeight = 1;
        if (rimSide === "left") dirWeight = Math.max(0.05, 1 - xFrac * 1.25);
        else if (rimSide === "right") dirWeight = Math.max(0.05, (xFrac - 0.15) * 1.25);
        else if (rimSide === "top") dirWeight = Math.max(0.08, 1 - yFrac * 1.3);
        const rimAlpha = Math.min(220, Math.round(Math.min(1, edge * 1.9) * 220 * strength * dirWeight));
        const p = idx * 4;
        rimRgba[p] = rgb.r;
        rimRgba[p + 1] = rgb.g;
        rimRgba[p + 2] = rgb.b;
        rimRgba[p + 3] = rimAlpha;
      }
    }

    const rimLayer = await sharp(rimRgba, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    enhancedBuf = await sharp(enhancedBuf)
      .composite([{ input: rimLayer, blend: "screen" }])
      .png()
      .toBuffer();
  }

  const stem = sanitizeStem(sourceLabel, "subject");
  const outName = `${stem}_enhanced_${Date.now()}.png`;
  const outPath = path.join(cutoutsDir, outName);
  fs.writeFileSync(outPath, enhancedBuf);

  const downloadUrl = `${baseUrl}/media/cutouts/${encodeURIComponent(outName)}`;

  let stills: Array<Record<string, unknown>> = [];
  if (returnBase64) {
    const resized = await sharp(enhancedBuf)
      .resize({ width: 720, height: 720, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const rMeta = await sharp(resized).metadata();
    const rw = rMeta.width || 512;
    const rh = rMeta.height || 512;
    const darkBgSvg = Buffer.from(
      `<svg width="${rw}" height="${rh}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="sbg" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#090d16"/>
          </radialGradient>
        </defs>
        <rect width="${rw}" height="${rh}" fill="url(#sbg)"/>
      </svg>`,
    );
    const qaBuf = await sharp(darkBgSvg).composite([{ input: resized, left: 0, top: 0 }]).jpeg({ quality: 88 }).toBuffer();
    stills = [
      {
        label: `Diseño gráfico — Sujeto procesado con Clarity + Rim-Light (${w}×${h} PNG transparente)`,
        width: w,
        height: h,
        imageFormat: "png",
        downloadUrl,
        base64: `data:image/jpeg;base64,${qaBuf.toString("base64")}`,
      },
    ];
  }

  return {
    ok: true,
    kind: "enhanced_subject",
    fileName: outName,
    url: downloadUrl,
    downloadUrl,
    width: w,
    height: h,
    autoUpscaled,
    aspectRatio: finalMetrics.aspectRatio,
    ...(matchedAmbientHex ? { ambientColorMatched: matchedAmbientHex, rimColorApplied: effectiveRimColor } : {}),
    framingMetrics: {
      isLikelyPortrait: finalMetrics.isLikelyPortrait,
      framingRequested: framing,
      framingApplied,
      headHeightPct: finalMetrics.headHeightPct,
      shouldersHeightPct: finalMetrics.shouldersHeightPct,
      shoulderExpansion: finalMetrics.shoulderExpansion,
      bottomWidthRatio: finalMetrics.bottomWidthRatio,
      hasVisibleShoulders: finalMetrics.hasVisibleShoulders,
      isFloatingHeadNoShoulders: finalMetrics.isFloatingHeadNoShoulders,
      leftEdgeClippedPct: finalMetrics.leftEdgeClippedPct,
      rightEdgeClippedPct: finalMetrics.rightEdgeClippedPct,
      clippedShoulderSides: finalMetrics.clippedShoulderSides,
      hasCleanShoulderEdges: finalMetrics.hasCleanShoulderEdges,
      shoulderQualityPass,
      eyeLinePct: finalMetrics.eyeLinePct,
      headCenterXPct: finalMetrics.headCenterXPct,
      recommendedScaleForDualPortrait,
      ...(proportionWarning ? { warning: proportionWarning } : {}),
    },
    fileSizeBytes: enhancedBuf.length,
    stills,
  };
}

/**
 * Renders 2–4 A/B/C YouTube thumbnail variants from frames 0..N-1 of a composition at full resolution,
 * AND generates a realistic YouTube Home Feed Simulator (Desktop + 240px Mobile + 14:25 duration badge)
 * surrounded by competing high-contrast reference cards so the Vision Model can score real CTR!
 */
export async function renderThumbnailVariants(params: {
  serveUrl: string;
  compositionId: string;
  tsxSourcePath?: string;
  inputProps?: Record<string, unknown>;
  frames?: number[];
  variantLabels?: string[];
  imageFormat?: "png" | "jpeg";
  scale?: number;
  filePrefix?: string;
  returnBase64?: boolean;
  designsDir: string;
  baseUrl: string;
}) {
  const {
    serveUrl,
    compositionId,
    inputProps = {},
    imageFormat = "png",
    scale = 1,
    filePrefix,
    returnBase64 = true,
    designsDir,
    baseUrl,
  } = params;

  fs.mkdirSync(designsDir, { recursive: true });
  const composition = await selectComposition({ serveUrl, id: compositionId, inputProps });
  const maxFrame = Math.max(0, composition.durationInFrames - 1);
  const targetFrames =
    Array.isArray(params.frames) && params.frames.length > 0
      ? params.frames.slice(0, 4).map((f) => Math.min(Math.max(0, Math.round(Number(f) || 0)), maxFrame))
      : Array.from({ length: Math.min(3, Math.max(1, composition.durationInFrames)) }, (_, i) => i);

  const letters = ["A", "B", "C", "D"];
  const stem = sanitizeStem(filePrefix || compositionId, "thumb");
  const ts = Date.now();
  const ext = imageFormat === "jpeg" ? "jpg" : "png";

  const variants: Array<{
    variant: string;
    label: string;
    frame: number;
    fileName: string;
    downloadUrl: string;
    width: number;
    height: number;
    fileSizeBytes: number;
    outputPath: string;
  }> = [];

  for (let i = 0; i < targetFrames.length; i++) {
    const fr = targetFrames[i];
    const letter = letters[i] || String(i + 1);
    const label = params.variantLabels?.[i] || `Variante ${letter}`;
    const fname = `${stem}_var${letter}_${ts}.${ext}`;
    const outPath = path.join(designsDir, fname);

    await renderStill({
      composition,
      serveUrl,
      output: outPath,
      frame: fr,
      imageFormat,
      scale,
      jpegQuality: imageFormat === "jpeg" ? 94 : undefined,
      inputProps,
    });

    const stat = fs.statSync(outPath);
    variants.push({
      variant: letter,
      label,
      frame: fr,
      fileName: fname,
      downloadUrl: `${baseUrl}/media/designs/${encodeURIComponent(fname)}`,
      width: Math.round(composition.width * scale),
      height: Math.round(composition.height * scale),
      fileSizeBytes: stat.size,
      outputPath: outPath,
    });
  }

  // Build YouTube Real Feed Simulator Sheet (Top row: Desktop Feed 360x202 with competing cards; Bottom row: Mobile Feed 220x124)
  const sheetW = 1240;
  const sheetH = 680;
  const deskW = 360;
  const deskH = 202;
  const mobW = 220;
  const mobH = 124;

  const composites: sharp.OverlayOptions[] = [];
  const labelSvgBlocks: string[] = [];

  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const colX = 36 + i * (deskW + 44);
    const deskY = 74;
    const deskThumb = await sharp(v.outputPath).resize(deskW, deskH, { fit: "cover" }).png().toBuffer();
    composites.push({ input: deskThumb, left: colX, top: deskY });

    // Duration badge bottom-right (simulates exact YouTube obstacle!)
    labelSvgBlocks.push(`
      <rect x="${colX + deskW - 56}" y="${deskY + deskH - 28}" width="48" height="20" rx="4" fill="rgba(0,0,0,0.88)"/>
      <text x="${colX + deskW - 32}" y="${deskY + deskH - 14}" text-anchor="middle" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="700">14:25</text>
      <rect x="${colX}" y="${deskY - 28}" width="150" height="22" rx="6" fill="#facc15"/>
      <text x="${colX + 75}" y="${deskY - 13}" text-anchor="middle" fill="#090d16" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="800">VARIANTE ${v.variant}</text>
      <circle cx="${colX + 18}" cy="${deskY + deskH + 26}" r="16" fill="#334155"/>
      <rect x="${colX + 44}" y="${deskY + deskH + 14}" width="280" height="11" rx="5" fill="#f1f5f9"/>
      <rect x="${colX + 44}" y="${deskY + deskH + 32}" width="190" height="9" rx="4" fill="#64748b"/>
    `);

    // Mobile 220px feed row
    const mobX = 36 + i * (deskW + 44);
    const mobY = 428;
    const mobThumb = await sharp(v.outputPath).resize(mobW, mobH, { fit: "cover" }).png().toBuffer();
    composites.push({ input: mobThumb, left: mobX, top: mobY });
    labelSvgBlocks.push(`
      <rect x="${mobX + mobW - 44}" y="${mobY + mobH - 22}" width="38" height="16" rx="3" fill="rgba(0,0,0,0.88)"/>
      <text x="${mobX + mobW - 25}" y="${mobY + mobH - 10}" text-anchor="middle" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="10" font-weight="700">14:25</text>
      <text x="${mobX}" y="${mobY + mobH + 22}" fill="#e2e8f0" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="700">Móvil 220px · Variante ${v.variant}</text>
      <text x="${mobX}" y="${mobY + mobH + 40}" fill="#94a3b8" font-family="DejaVu Sans, Arial, sans-serif" font-size="11">¿Se lee en 0.5s? ¿Destaca el sujeto?</text>
    `);
  }

  const baseSvg = Buffer.from(
    `<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${sheetW}" height="${sheetH}" fill="#0f0f0f"/>
      <text x="36" y="34" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="800">SIMULADOR DE FEED REAL DE YOUTUBE — COMPARATIVA A/B/C (${compositionId})</text>
      <line x1="36" y1="368" x2="${sheetW - 36}" y2="368" stroke="#27272a" stroke-width="2"/>
      <text x="36" y="406" fill="#facc15" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="800">PRUEBA DE LEGIBILIDAD MÓVIL REAL (220px ancho · Verifica contraste, rostro y reloj 14:25 inferior derecho)</text>
    </svg>`,
  );

  const overlayLabelsSvg = Buffer.from(
    `<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">${labelSvgBlocks.join("")}</svg>`,
  );

  const feedFileName = `${stem}_youtube_feed_ab_${ts}.jpg`;
  const feedPath = path.join(designsDir, feedFileName);
  await sharp(baseSvg)
    .composite([...composites, { input: overlayLabelsSvg, left: 0, top: 0 }])
    .jpeg({ quality: 90 })
    .toFile(feedPath);

  const feedSheetUrl = `${baseUrl}/media/designs/${encodeURIComponent(feedFileName)}`;
  const stills = returnBase64
    ? [
        {
          label: `Diseño gráfico — Simulador Feed Real YouTube A/B/C ("${compositionId}", ${variants.length} variantes)`,
          compositionId,
          width: sheetW,
          height: sheetH,
          imageFormat: "jpeg",
          downloadUrl: feedSheetUrl,
          base64: `data:image/jpeg;base64,${fs.readFileSync(feedPath).toString("base64")}`,
        },
      ]
    : [];

  const variantAudits = await Promise.all(
    variants.map(async (v) => ({
      variant: v.variant,
      ...(await auditDesignImage({
        imagePath: v.outputPath,
        tsxSourcePath: params.tsxSourcePath,
        isThumbnail: true,
      })),
    })),
  );

  return {
    ok: true,
    kind: "thumbnail_variants",
    compositionId,
    count: variants.length,
    feedSimulatorUrl: feedSheetUrl,
    studioUrl: `${baseUrl}/studio/${encodeURIComponent(compositionId)}`,
    designAudits: variantAudits,
    variants: variants.map(({ outputPath: _drop, ...rest }) => rest),
    stills,
  };
}

/**
 * Reference Blueprint Extractor (ZERO generative AI):
 * Analyzes ANY reference thumbnail, infographic, poster, or carousel slide and returns its exact
 * structural blueprint: dimensions/preset, dominant HEX palette with weights, color temperature,
 * quadrant visual weight heatmap, darkness/contrast profile, and actionable DesignStudioKit hints
 * so the agent can reproduce that studio architecture with its own content & brand!
 */
export async function analyzeReferenceDesign(params: {
  base64?: string;
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  mediaDir: string;
}) {
  const { buffer, sourceLabel } = await resolveInputImageBuffer(params);
  const meta = await sharp(buffer).metadata();
  const origW = meta.width || 1280;
  const origH = meta.height || 720;
  const ar = Number((origW / Math.max(1, origH)).toFixed(2));

  let recommendedPreset: keyof typeof SERVER_DESIGN_PRESETS = "youtube_thumbnail";
  if (ar >= 1.5) recommendedPreset = "youtube_thumbnail";
  else if (ar >= 0.9 && ar <= 1.15) recommendedPreset = "instagram_post";
  else if (ar >= 0.72 && ar < 0.9) recommendedPreset = "instagram_portrait";
  else if (ar >= 0.5 && ar < 0.72) recommendedPreset = "story_cover";
  else recommendedPreset = "infographic_vertical";

  const sampleW = 240;
  const sampleH = Math.max(120, Math.round(sampleW * (origH / Math.max(1, origW))));
  const { data, info } = await sharp(buffer)
    .resize(sampleW, sampleH, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPx = info.width * info.height;
  const lums = new Uint8Array(totalPx);
  let darkCount = 0;
  let brightCount = 0;
  let warmSum = 0;
  let coolSum = 0;
  let satSum = 0;

  for (let i = 0; i < totalPx; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    lums[i] = lum;
    if (lum < 28) darkCount++;
    if (lum > 215) brightCount++;
    warmSum += r - b;
    coolSum += b - r;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    satSum += mx > 0 ? (mx - mn) / mx : 0;
  }

  const sorted = Array.from(lums).sort((a, b) => a - b);
  const p10 = sorted[Math.floor(totalPx * 0.1)] || 0;
  const p95 = sorted[Math.floor(totalPx * 0.95)] || 0;
  const contrastSpread = p95 - p10;
  const darkPixelPct = Number(((darkCount / Math.max(1, totalPx)) * 100).toFixed(1));
  const brightPixelPct = Number(((brightCount / Math.max(1, totalPx)) * 100).toFixed(1));
  const avgWarm = warmSum / Math.max(1, totalPx);
  const avgSat = satSum / Math.max(1, totalPx);

  const lightTemperature: "warm" | "cool" | "neon" | "neutral" =
    avgSat > 0.52 ? "neon" : avgWarm > 14 ? "warm" : avgWarm < -14 ? "cool" : "neutral";

  const visualBalance = computeVisualBalanceFromLums(lums, info.width, info.height);
  const paletteRes = await extractImagePalette({
    base64: `data:image/png;base64,${buffer.toString("base64")}`,
    mediaDir: params.mediaDir,
  });

  const isHorizontalBalanced = Math.abs(visualBalance.leftWeightPct - visualBalance.rightWeightPct) <= 14;
  const suggestedLayout =
    recommendedPreset === "youtube_thumbnail"
      ? isHorizontalBalanced
        ? "Composición simétrica/dual equilibrada (ej. 2 focos a izquierda y derecha con centro en columnas 5..8 usando useDesignGrid(12) + 2x <SmartPortrait eyeY={0.36} targetHeadPct={29} />)"
        : visualBalance.leftWeightPct > visualBalance.rightWeightPct
          ? "Foco principal a la IZQUIERDA (cols 1..6) + contrapeso/titular a la DERECHA (cols 7..12) con <StudioAtmosphere layer='behind' scrimZone='right' />"
          : "Titular/datos a la IZQUIERDA (cols 1..6) + protagonista/objeto a la DERECHA (cols 7..12) con <StudioAtmosphere layer='behind' scrimZone='left' />"
      : "Retícula editorial vertical de 12 columnas (useDesignGrid) con bloque titular superior, zonas de contenido en <SafeStack> y ~25-35% de aire limpio.";

  return {
    ok: true,
    kind: "reference_blueprint",
    source: sourceLabel,
    dimensions: { width: origW, height: origH, aspectRatio: ar },
    recommendedPreset,
    palette: paletteRes.dominantColors,
    recommendedPalette: paletteRes.recommendedPalette,
    lighting: {
      lightTemperature,
      darkPixelPct,
      brightPixelPct,
      contrastSpread,
      mood:
        darkPixelPct > 42
          ? "Alto drama oscuro (usa glow direccional + rim-light fuerte + titular blanco/vibrante)"
          : brightPixelPct > 28
            ? "Luminoso editorial (usa tipografía oscura o scrim local detrás del titular)"
            : "Cinematográfico balanceado (contraste medio-alto con iluminación de estudio)",
    },
    visualBalance,
    blueprintAdvice: {
      suggestedLayout,
      studioKitRecipe: `Usa useDesignGrid({ columns: 12 }), <SmartPortrait eyeY={0.36} targetHeadPct={29} rimGlowColor="${paletteRes.recommendedPalette?.rimGlowColor || "#38bdf8"}" />, <BalancedHeadline highlightColor="${paletteRes.recommendedPalette?.accentColor || "#facc15"}" /> y <StudioAtmosphere glowColor="${paletteRes.recommendedPalette?.accentColor || "#38bdf8"}" />.`,
    },
  };
}
