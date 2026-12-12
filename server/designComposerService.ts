import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  getCustomDir,
  readCustomRegistry,
  restoreCustomState,
  snapshotCustomState,
  withCustomMutationLock,
  writeCustomRegistryAndIndex,
  type CustomCompositionMeta,
} from "./customCompositions";
import {
  analyzeCutoutSilhouette,
  auditDesignImage,
  enhanceSubjectPhoto,
  extractImagePalette,
  removeImageBackground,
  renderGraphicDesign,
  renderThumbnailVariants,
  type DesignAuditReport,
  type PortraitSilhouetteMetrics,
} from "./graphicDesignService";
import { selectAiBackground } from "./aiBackgroundBankService";
import { isWatermarkedDomain } from "./webImageService";
import {
  inspectDesignLayers,
  type SpatialLayerInspectionResult,
} from "./spatialLayerService";
import {
  buildBatchComparisonSheet,
  parseArchetypeJsxToDescriptor,
  renderLiveDesignFast,
} from "./hotPreviewService";
import type {
  ExtraDesignLayer,
  LayerTransformOverride,
} from "../src/DesignLayerStage";
import type { FreeCanvasLayer } from "../src/FreeCanvasStage";

export type DesignTemplateId =
  | "podcast_hero_quote"
  | "rivalry_dual"
  | "brand_history"
  | "editorial_collage"
  | "split_compare"
  | "empire_origin"
  | "concept_diagram_behind"
  | "curve_story_grid"
  | "monochrome_brand_drama"
  | "downfall_arrow_logo"
  | "podcast_faceoff_bold"
  | "origin_product_vintage"
  | "dark_studio_podcast"
  | "before_after_clean"
  | "intimate_glow_portrait"
  | "editorial_bw_highlight"
  | "mentor_keynote_waves"
  | "geopolitics_news_split"
  | "debate_hero_column"
  | "podcast_stacked_bars"
  | "narrator_bio_sepia"
  | "founder_tragedy_stone"
  | "documentary_epic_center"
  | "dual_world_empire_hook"
  | "brand_liquid_emblem"
  | "editorial_duotone_live"
  | "ensemble_ceo_lineup"
  | "editorial_split_question"
  | "podcast_guest_truth"
  | "creator_white_props"
  | "keynote_stage_gold"
  | "speaker_yellow_box"
  | "creator_arc_workflow"
  | "icon_swarm_banner"
  | "brand_crown_growth"
  | "luxury_product_split"
  | "free_canvas";

export interface DesignAssetInput {
  url?: string;
  localPath?: string;
  mediaFileName?: string;
  base64?: string;
  tone?: "natural" | "warm_sepia" | "cinematic_warm" | "noir";
  framing?: "bust" | "head_shoulders" | "full" | "original";
  rimColor?: string;
  rimSide?: "left" | "right" | "both" | "top";
  rimStrength?: number;
  removeBg?: boolean;
}

export type AssetInputOrString = string | DesignAssetInput;

export interface ComposeDesignRecipe {
  id: string;
  template: DesignTemplateId;
  width?: number;
  height?: number;
  // High-level copy slots (engine auto-fits typography, zero CSS needed!)
  prefixText?: string;
  brandName?: string;
  headline?: string;
  subtitle?: string;
  topLine?: string;
  mainStat?: string;
  highlightPill?: string;
  bottomHook?: string;
  brandBadge?: string;
  subBadge?: string;
  footerPrefix?: string;
  footerBrand?: string;
  statText?: string;
  trend?: "up" | "down";
  leftLabel?: string;
  rightLabel?: string;
  centerBadgeText?: string;
  // Extended slots for the 11 viral studio templates
  archivePhoto?: AssetInputOrString;
  headlineLeft?: string;
  headlineAccent?: string;
  mainLine?: string;
  accentLine?: string;
  highlightWord?: string;
  mainWord?: string;
  actLeftTitle?: string;
  actLeftSub?: string;
  actRightTitle?: string;
  actRightSub?: string;
  pointLabels?: string[];
  curveLabels?: string[];
  clusters?: Array<{ title: string; bullets: string[] }>;
  invertLogoToWhite?: boolean;
  arrowColor?: string;
  // Real photographic / pre-made AI Bank assets (URLs, base64 from chat attachmentIndex, or "ai:<category>" shortcut!)
  background?: AssetInputOrString;
  rightBackground?: AssetInputOrString;
  aiBackgroundCategory?: string;
  aiBackgroundQuery?: string;
  buildingImage?: AssetInputOrString;
  subject?: AssetInputOrString;
  leftSubject?: AssetInputOrString;
  rightSubject?: AssetInputOrString;
  farLeftSubject?: AssetInputOrString;
  farRightSubject?: AssetInputOrString;
  logo?: AssetInputOrString;
  productImage?: AssetInputOrString;
  propImage?: AssetInputOrString;
  propImages?: AssetInputOrString[];
  photos?: Array<{ src: string; caption?: string }>;
  // Visual style knobs (semantic, zero pixel math)
  accentColor?: string; // hex or "auto"
  highlightColor?: string;
  footerBrandColor?: string;
  leftColor?: string;
  rightColor?: string;
  tone?: "natural" | "warm_sepia" | "cinematic_warm" | "noir";
  font?: string;
  leftScale?: number;
  rightScale?: number;
  subjectScale?: number;
  leftOffsetX?: number;
  rightOffsetX?: number;
  leftOffsetY?: number;
  rightOffsetY?: number;
  subjectOffsetX?: number;
  subjectOffsetY?: number;
  textScale?: number;
  tintColor?: string;
  backgroundBrightness?: "brighter" | "normal" | "darker" | number;
  backgroundBlur?: number;
  variants?: boolean;
  imageFormat?: "png" | "jpeg" | "webp";
  // Universal Spatial Layer Overrides & Extra Layers (powered by DesignLayerStage v2.2.0)
  layerOverrides?: Record<string, LayerTransformOverride>;
  extraLayers?: ExtraDesignLayer[];
  // Mode 1: Free Canvas Declarative Layer Stack (template: "free_canvas" — 0% fixed template!)
  layers?: FreeCanvasLayer[];
  baseColor?: string;
  filmGrain?: boolean;
}

export const DESIGN_TEMPLATES_CATALOG = [
  {
    id: "podcast_hero_quote",
    label: "Podcast / Entrevista / Caso de Negocio (Estilo Dinstinto / The Wild Project)",
    bestFor: "2 protagonistas en extremos + frase central impactante + pill de color + firma inferior (3 carriles anti-colisión)",
    requiredFields: ["background", "leftSubject", "rightSubject", "topLine", "mainStat", "highlightPill"],
    optionalFields: ["brandBadge", "footerPrefix", "footerBrand", "accentColor", "footerBrandColor", "font"],
  },
  {
    id: "rivalry_dual",
    label: "Duelo de Fundadores / Historia de Marca con 2 Rivales (Estilo LA HISTORIA DE SNAPCHAT)",
    bestFor: "Banner grunge superior + 2 personas cara a cara alineadas 1:1 a sangre limpia (SIN barra inferior) + logo oficial real al centro + fondo fotográfico editorial",
    requiredFields: ["brandName", "background", "leftSubject", "rightSubject"],
    optionalFields: ["prefixText", "rightBackground", "logo", "centerBadgeText", "highlightColor"],
  },
  {
    id: "brand_history",
    label: "Historia de Marca / Fundador + Fachada Real (Estilo LA HISTORIA DE HEINEKEN / WALMART)",
    bestFor: "1 fundador histórico (en warm_sepia) a gran tamaño + fotografía real de edificio/tienda/fachada + banner grunge superior",
    requiredFields: ["brandName", "buildingImage", "subject"],
    optionalFields: ["prefixText", "highlightColor", "tone", "subjectScale"],
  },
  {
    id: "editorial_collage",
    label: "Collage Editorial / Periodismo Visual (Estilo Vox / Johnny Harris)",
    bestFor: "Papel editorial texturizado + fotos reales rasgadas con captions + titular subrayado con marcador",
    requiredFields: ["headline", "photos"],
    optionalFields: ["subBadge", "accentColor"],
  },
  {
    id: "split_compare",
    label: "Comparativa Antes vs Después / A vs B",
    bestFor: "Dos fotografías reales divididas con línea brillante + badge central VS + etiquetas superiores",
    requiredFields: ["background", "rightBackground", "leftLabel", "rightLabel"],
    optionalFields: ["centerBadgeText", "leftColor", "rightColor"],
  },
  {
    id: "empire_origin",
    label: "Documental de Imperio / Marca (Estilo '¿CÓMO CREÓ SU IMPERIO?' — Arcor)",
    bestFor: "Fondo oscuro real de productos de la marca + titular blanco ancho arriba + logo oficial grande con aura dorada a la izquierda + foto histórica B/N inclinada al centro + flecha roja curva limpia + fundador a la derecha",
    requiredFields: ["headline", "background", "logo", "archivePhoto", "subject"],
    optionalFields: ["accentColor", "arrowColor", "subjectScale", "backgroundBrightness", "backgroundBlur"],
  },
  {
    id: "concept_diagram_behind",
    label: "Educativo / Framework / Diagrama en Cuadrícula Blanca (Estilo 'STORYTELLING')",
    bestFor: "Hoja cuadriculada blanca limpia + 1 palabra gigante negra detrás de la cabeza + gráfica de 3 actos/framework pasando por detrás del protagonista centrado",
    requiredFields: ["headline", "subject"],
    optionalFields: ["actLeftTitle", "actLeftSub", "actRightTitle", "actRightSub", "pointLabels", "accentColor", "subjectScale"],
  },
  {
    id: "curve_story_grid",
    label: "Tutorial / Curva Narrativa con Pincelada (Estilo 'Addicting Storytelling')",
    bestFor: "Cuadrícula blanca + curva orgánica negra con círculos y flechas de marcador azul/acento + protagonista centrado + título inferior con pincelada de color en la palabra clave",
    requiredFields: ["highlightWord", "mainWord", "subject"],
    optionalFields: ["accentColor", "curveLabels", "subjectScale"],
  },
  {
    id: "monochrome_brand_drama",
    label: "Historia Dramática de Marca (Estilo 'LA HISTORIA DE NIKE')",
    bestFor: "Fondo rojo/marca texturizado grunge oscuro + titular blanco limpio arriba + retrato del fundador en blanco y negro de alto contraste a la izquierda + logo gigante blanco a la derecha",
    requiredFields: ["headline", "subject", "logo"],
    optionalFields: ["background", "accentColor", "invertLogoToWhite", "subjectScale"],
  },
  {
    id: "downfall_arrow_logo",
    label: "Caída / Error Fatal de Marca (Estilo 'EL ERROR QUE LOS MATÓ' — Kodak)",
    bestFor: "Oficina/escena B/N difuminada + fundador histórico B/N a la izquierda + flecha roja curva apuntando al logo gigante a la derecha + titular masivo blanco/amarillo abajo",
    requiredFields: ["headlineLeft", "headlineAccent", "background", "subject", "logo"],
    optionalFields: ["accentColor", "arrowColor", "subjectScale"],
  },
  {
    id: "podcast_faceoff_bold",
    label: "Podcast / Entrevista Primer Plano Impactante (Estilo 'ESDR #56 · ESTÁS ATRAPADO')",
    bestFor: "Fondo bokeh azul/estudio + badge de episodio arriba izquierda + 2 rostros grandes frente a frente + 1 palabra blanca enorme arriba de 1 bloque amarillo/negro al centro",
    requiredFields: ["topLine", "highlightPill", "background", "leftSubject", "rightSubject"],
    optionalFields: ["brandBadge", "accentColor", "leftScale", "rightScale"],
  },
  {
    id: "origin_product_vintage",
    label: "Origen Humilde + Producto Icónico (Estilo 'LA HISTORIA DE HERSHEY')",
    bestFor: "Pared vintage marrón/kraft texturizada + titular blanco grande arriba + protagonista histórico en B/N a la izquierda + foto real inclinada del producto icónico a la derecha",
    requiredFields: ["headline", "subject", "productImage"],
    optionalFields: ["background", "accentColor", "subjectScale"],
  },
  {
    id: "dark_studio_podcast",
    label: "Podcast Oscuro Minimalista (Estilo 'El emperador no tiene ropa')",
    bestFor: "Fondo negro puro con sutil luz azul lateral + 2 ponentes conversando a izquierda y derecha + frase geométrica limpia en minúsculas/oración al centro rematada en bloque amarillo",
    requiredFields: ["topLine", "mainStat", "highlightPill", "leftSubject", "rightSubject"],
    optionalFields: ["accentColor", "leftScale", "rightScale"],
  },
  {
    id: "before_after_clean",
    label: "Transformación Antes vs Después Limpia (Estilo 'ANTES / DESPUÉS')",
    bestFor: "División 50/50 ultra limpia sin adornos artificiales: foto opaca 'ANTES' a la izquierda vs foto luminosa cinematográfica 'DESPUÉS' a la derecha con 2 títulos blancos limpios arriba",
    requiredFields: ["background", "rightBackground"],
    optionalFields: ["leftLabel", "rightLabel"],
  },
  {
    id: "intimate_glow_portrait",
    label: "Retrato Íntimo Minimalista + Texto Luminoso (Estilo 'ROMPE EL CICLO')",
    bestFor: "Videos personales, mentalidad, hábitos, productividad o reflexión directa a cámara: fondo de estudio/oficina oscuro con bokeh suave + retrato en primer plano a la derecha + 2-3 palabras en mayúsculas blancas a la izquierda con halo luminoso cinematográfico (cero badges, cero flechas, cero cajas)",
    requiredFields: ["headline", "background"],
    optionalFields: ["subject", "accentColor", "subjectScale", "backgroundBrightness", "backgroundBlur"],
  },
  {
    id: "editorial_bw_highlight",
    label: "Video-Ensayo Blanco y Negro + Resaltado Amarillo (Estilo 'Nadie le escuchaba')",
    bestFor: "Video-ensayos, perfiles de personajes, análisis de comunicación/oratoria o casos de estudio: fondo estudio blanco-gris claro ultra limpio + titular en minúsculas/oración arriba con última palabra resaltada en marcador amarillo + 2 retratos grandes en B/N lado a lado + flecha curva dibujada a mano en tinta negra",
    requiredFields: ["headline", "leftSubject", "rightSubject"],
    optionalFields: ["highlightWord", "accentColor", "leftScale", "rightScale"],
  },
  {
    id: "mentor_keynote_waves",
    label: "Mentor / Conferencia + Ondas Acústicas (Estilo 'OBLÍGATE A HABLAR BIEN · BRIAN TRACY')",
    bestFor: "Charlas de desarrollo personal, ventas, liderazgo, oratoria, filosofía o resúmenes de mentores/autores: fondo oscuro minimalista con finas ondas topográficas/acústicas + ponente con autoridad a la izquierda + titular condensado gigante en 2 líneas (blanco arriba + color vibrante gigante abajo) + firma discreta del autor debajo",
    requiredFields: ["topLine", "mainStat", "subject"],
    optionalFields: ["subtitle", "accentColor", "subjectScale"],
  },
  {
    id: "geopolitics_news_split",
    label: "Geopolítica / Noticias / Análisis Profundo (Estilo 'POSIBLE GUERRA...')",
    bestFor: "Videos de noticias, geopolítica, economía, controversias o análisis de actualidad: titular masivo en 2 líneas arriba izquierda (blanco + amarillo dorado) + imagen dramática de contexto/evidencia fundida suavemente abajo a la izquierda (banderas, crisis, mapas, mercados) + retrato en primer plano intenso del analista/creador a la derecha",
    requiredFields: ["topLine", "mainStat", "background", "subject"],
    optionalFields: ["accentColor", "subjectScale"],
  },
  {
    id: "debate_hero_column",
    label: "Debate / Entrevista de Alto Impacto (Estilo 'LOS JÓVENES / ECHAN / A PEDRO SÁNCHEZ')",
    bestFor: "Entrevistas políticas, debates económicos, podcasts polémicos o noticias virales: 2 primeros planos grandes en los bordes exteriores + columna tipográfica central monumental en 3 niveles (línea blanca + palabra gigante 2x + barra roja sólida inferior) sobre fondo temático difuminado",
    requiredFields: ["topLine", "mainStat", "highlightPill", "background", "leftSubject", "rightSubject"],
    optionalFields: ["accentColor", "leftScale", "rightScale"],
  },
  {
    id: "podcast_stacked_bars",
    label: "Podcast Barras Negras Apiladas + Remate Naranja (Estilo '¡Olvida / tu logo y / céntrate / aquí!')",
    bestFor: "Podcasts de negocios, marketing, entrevistas intensas o frases gancho conversacionales: 2 primerísimos planos macro flanqueando los bordes + 3 barras negras individuales con texto blanco limpio en oración + 1 barra final de color vibrante (naranja/rojo) centradas en columna",
    requiredFields: ["topLine", "mainStat", "highlightPill", "background", "leftSubject", "rightSubject"],
    optionalFields: ["accentColor", "leftScale", "rightScale"],
  },
  {
    id: "narrator_bio_sepia",
    label: "Biografía Documental con Narrador + Fondo Sepia (Estilo 'LA HISTORIA DE LOUIS VUITTON')",
    bestFor: "Documentales biográficos e historias de marcas narradas por un creador: collage histórico sepia de fondo (1 o 2 fotos de archivo) + narrador moderno nítido en primer plano a la izquierda + personaje histórico integrado en tono cálido a la derecha + titular inferior blanco/dorado luminoso",
    requiredFields: ["brandName", "background", "leftSubject", "rightSubject"],
    optionalFields: ["prefixText", "rightBackground", "accentColor", "leftScale", "rightScale"],
  },
  {
    id: "founder_tragedy_stone",
    label: "Tragedia / Fundador Olvidado sobre Piedra Oscura (Estilo 'MURIÓ POBRE Y OLVIDADO · CHEVROLET')",
    bestFor: "Historias dramáticas de fundadores traicionados, arruinados u olvidados: muro de concreto/piedra oscura texturizado + titular gancho blanco de ancho completo arriba + retrato histórico B/N con contraluz dorada a la izquierda + logo oficial gigante a la derecha + nombre de marca espaciado luminoso debajo",
    requiredFields: ["headline", "subject", "logo"],
    optionalFields: ["brandName", "background", "accentColor", "subjectScale"],
  },
  {
    id: "documentary_epic_center",
    label: "Documental Épico Centrado + Barra Vertical (Estilo '| DOCUMENTAL COMPLETO' — Elon Musk)",
    bestFor: "Mega-documentales de biografías, multimillonarios, imperios tech o hazañas: protagonista imponente centrado de piso a techo + montaje escénico luminoso de fondo (con props opcionales izquierda/derecha) + barra vertical naranja/ámbar y 2 líneas blancas abajo a la izquierda",
    requiredFields: ["headline", "subject", "background"],
    optionalFields: ["topLine", "mainStat", "productImage", "archivePhoto", "accentColor", "subjectScale"],
  },
  {
    id: "dual_world_empire_hook",
    label: "Imperio 2 Mundos + Gancho Amarillo Inferior (Estilo 'ELON MUSK: ¿CÓMO SE HIZO TAN RICO?')",
    bestFor: "Documentales virales de fortuna, magnates o 2 negocios/mundos de un mismo personaje: 2 fotos de fondo fusionadas suavemente izquierda/derecha detrás de un protagonista centrado + círculo rojo dibujado a mano opcional + titular gancho centrado de 3 líneas (blanco arriba + amarillo eléctrico abajo)",
    requiredFields: ["topLine", "mainStat", "subject", "background"],
    optionalFields: ["rightBackground", "highlightPill", "accentColor", "subjectScale"],
  },
  {
    id: "brand_liquid_emblem",
    label: "Emblema de Marca en Pintura Líquida (Estilo 'LA HISTORIA DE SPOTIFY')",
    bestFor: "Historias de marcas, apps o empresas SIN rostro humano: remolino de pintura acrílica líquida marmolada del color de marca + logo oficial gigante emergiendo entre olas de pintura húmeda + titular blanco limpio de 2 líneas abajo al centro",
    requiredFields: ["brandName", "logo"],
    optionalFields: ["prefixText", "accentColor", "background", "subjectScale"],
  },
  {
    id: "editorial_duotone_live",
    label: "Editorial Corporativo / Educativo Duotono SIN Recorte (Estilo 'Platzi LIVE · Recesión económica')",
    bestFor: "Clases en vivo, finanzas, economía, tecnología, análisis corporativos o webinars SIN persona encima: foto simbólica pura en duotono del color de marca a sangre completa + marca y etiqueta 'LIVE' arriba izquierda + titular editorial en oración con 1 palabra resaltada en color vibrante sin caja",
    requiredFields: ["headline", "background"],
    optionalFields: ["highlightWord", "brandBadge", "subBadge", "accentColor", "tintColor"],
  },
  {
    id: "ensemble_ceo_lineup",
    label: "Pirámide de Líderes / Elenco de 3 o 5 CEOs (Estilo 'Así trabajan los CEOs')",
    bestFor: "Videos de liderazgo, rankings, hábitos de CEOs, equipos directivos, industrias, mesas redondas o análisis de varios protagonistas: pirámide cinematográfica en 3 planos de profundidad (1 protagonista central en primer plano + 2 figuras medias + 2 figuras exteriores opcionales) sobre rascacielos/ciudad oscura con neblina + logo minimalista opcional arriba izquierda + titular limpio en oración abajo izquierda",
    requiredFields: ["headline", "subject", "leftSubject", "rightSubject", "background"],
    optionalFields: ["farLeftSubject", "farRightSubject", "topLine", "bottomHook", "highlightWord", "logo", "invertLogoToWhite", "accentColor", "subjectScale", "backgroundBrightness"],
  },
  {
    id: "editorial_split_question",
    label: "Split 50/50 Editorial con Narrador al Centro + Pregunta Inferior (Estilo '¿Nuevo orden mundial?')",
    bestFor: "Análisis de geopolítica, economía, elecciones, dilemas sociales, ciencia o documentales periodísticos con presentador: 2 escenas contrastantes divididas 50/50 con línea vertical blanca detrás del narrador centrado + logo minimalista opcional arriba izquierda + titular limpio en oración de 1 sola línea abajo",
    requiredFields: ["headline", "subject", "background", "rightBackground"],
    optionalFields: ["highlightWord", "logo", "invertLogoToWhite", "accentColor", "subjectScale", "backgroundBrightness"],
  },
  {
    id: "podcast_guest_truth",
    label: "Entrevista Invitado Único + Verdad en 3 Niveles y Banda Sólida (Estilo 'LA DURA VERDAD / QUE NADIE / QUIERE ACEPTAR')",
    bestFor: "Entrevistas profundas o podcasts de 1 invitado experto en economía, política, negocios, salud o sociedad: fondo azul noche con imagen simbólica a la izquierda + titular masivo en 3 niveles (línea blanca + línea gigante 1.5x + banda rectangular azul/color sólida) + nombre del invitado subrayado debajo + primer plano del invitado a la derecha",
    requiredFields: ["topLine", "mainStat", "highlightPill", "background", "subject"],
    optionalFields: ["subtitle", "footerBrand", "logo", "invertLogoToWhite", "accentColor", "highlightColor", "subjectScale"],
  },
  {
    id: "creator_white_props",
    label: "Fondo Blanco Limpio + Palabra Gigante Detrás + 4 Objetos con Flechas (Estilo 'el arte de ser autodidacta')",
    bestFor: "Tutoriales, productividad, aprendizaje, herramientas IA, hábitos o sistemas de estudio: fondo blanco puro de alto contraste + línea negra en minúsculas + palabra gigante roja/color detrás de la cabeza del creador centrado + hasta 4 objetos/iconos flotantes en las esquinas señalados con finas flechas curvas",
    requiredFields: ["topLine", "mainWord", "subject"],
    optionalFields: ["propImages", "productImage", "propImage", "logo", "archivePhoto", "accentColor", "arrowColor", "subjectScale"],
  },
  {
    id: "keynote_stage_gold",
    label: "Conferencia TED / Escenario Negro + 3 Niveles Blanco y Dorado (Estilo 'MASTER / THE ART OF / STORYTELLING')",
    bestFor: "Charlas magistrales, conferencias, oratoria, storytelling, negocios, comunicación o liderazgo minimalista: escenario negro puro con sutil luz cálida a la izquierda + bloque tipográfico centrado en 3 niveles (palabra gigante blanca + puente blanco medio + tema en amarillo dorado vibrante) + ponente iluminado en escenario a la derecha",
    requiredFields: ["topLine", "highlightPill", "subject"],
    optionalFields: ["mainStat", "background", "accentColor", "subjectScale"],
  },
  {
    id: "speaker_yellow_box",
    label: "Ponente en Escenario + 2 Palabras Gigantes en Caja Amarilla (Estilo 'KILLER / INTROS')",
    bestFor: "Videos rápidos de alto CTR sobre comunicación, ventas, guiones, marketing, ganchos, oratoria o eventos en vivo: auditorio/escenario con bokeh cálido + halo ámbar detrás del ponente a la derecha + titular masivo de 2 palabras a la izquierda (palabra blanca gigante arriba + bloque rectangular amarillo eléctrico sólido con letras negras abajo)",
    requiredFields: ["topLine", "highlightPill", "subject"],
    optionalFields: ["background", "accentColor", "subjectScale"],
  },
  {
    id: "creator_arc_workflow",
    label: "Flujo en Arco de 4 Fichas 3D Blancas + Pincelada Inferior (Estilo 'STORYTELLING')",
    bestFor: "Frameworks paso a paso, métodos de 4 pilares, storytelling, sistemas, procesos de negocio o tutoriales estratégicos: cuadrícula oscura azul-petróleo con halo cian + creador centrado + arco de 4 fichas blancas 3D conectadas con flechas punteadas pasando detrás de la cabeza + titular blanco en pincelada azul vibrante abajo",
    requiredFields: ["headline", "subject"],
    optionalFields: ["propImages", "background", "accentColor", "subjectScale"],
  },
  {
    id: "icon_swarm_banner",
    label: "Banner Amarillo Superior + Lluvia 3D de Logos Bokeh + Fundador Centrado (Estilo 'STORYTELLING · Steve Jobs')",
    bestFor: "Casos de estudio icónicos de marcas, fundadores, marketing, presentaciones legendarias o liderazgo: escenario/auditorio dorado oscuro + barra amarilla eléctrica superior de ancho completo detrás de la cabeza del protagonista centrado + enjambre 3D de 6 logos flotando en profundidad de campo bokeh",
    requiredFields: ["headline", "subject", "logo"],
    optionalFields: ["background", "accentColor", "invertLogoToWhite", "subjectScale"],
  },
  {
    id: "brand_crown_growth",
    label: "Éxito de Marca con Corona Dorada + Flecha Verde Alcista (Estilo 'El Éxito de Discord')",
    bestFor: "Historias de éxito, crecimiento viral, startups, apps y casos de negocio SIN rostro obligatorio: foto real oscura del producto/usuario en uso + flecha verde zig-zag alcista cruzando por detrás del logo gigante centrado con halo dorado + corona dorada inclinada + titular limpio en 1 línea abajo con barra vertical de acento",
    requiredFields: ["headline", "logo", "background"],
    optionalFields: ["accentColor", "highlightColor", "subjectScale"],
  },
  {
    id: "luxury_product_split",
    label: "Lujo Minimalista Blanco + Logo + Pregunta + Producto Macro Derecha (Estilo 'ROLEX · ¿POR QUÉ TRIUNFARON?')",
    bestFor: "Historias de marcas de lujo, productos icónicos, diseño industrial, relojería, moda, autos o tecnología SIN rostro humano: fondo blanco-hielo limpio de estudio + logo oficial y nombre arriba izquierda + pregunta en 2 líneas negras abajo izquierda + producto icónico gigante recortado a la derecha",
    requiredFields: ["headline", "productImage"],
    optionalFields: ["logo", "brandName", "topLine", "bottomHook", "accentColor", "tintColor", "subjectScale"],
  },
  {
    id: "free_canvas",
    label: "Lienzo Libre por Capas desde Cero (Modo 1 — Sin Plantilla Fija)",
    bestFor: "Diseño 100% desde cero sin plantilla cuando el usuario pide diseñar sin plantilla / por capas: tú defines cada capa libre (background, subject, headline, text, logo, product, image, shape, glow, scrim, arrow) con total libertad y conservas recorte ONNX, auto-busto, Rayos X de capas reales, edit_layers y rollback",
    requiredFields: ["layers"],
    optionalFields: ["width", "height", "baseColor", "filmGrain", "accentColor"],
  },
] as const;

function sanitizeId(raw: string): string {
  // Remotion composition IDs only allow [A-Za-z0-9-] AND JS export names only allow [A-Za-z0-9]
  // Using pure alphanumeric PascalCase guarantees 100% compatibility with BOTH Remotion & TypeScript!
  const cleaned = String(raw || "")
    .replace(/[^A-Za-z0-9]+/g, "")
    .replace(/^[^A-Za-z]+/, "");
  if (!cleaned) return `StudioDesign${Date.now().toString().slice(-4)}`;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function escapeJsStr(val: unknown): string {
  return JSON.stringify(String(val ?? ""));
}

function normalizeAssetObj(input?: AssetInputOrString): DesignAssetInput | undefined {
  if (!input) return undefined;
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith("data:image/")) return { base64: trimmed };
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return { url: trimmed };
    if (trimmed.startsWith("/")) return { localPath: trimmed };
    return { mediaFileName: trimmed };
  }
  if (typeof input === "object") {
    return input;
  }
  return undefined;
}

function resolveLocalPathFromUrl(urlStr: string, mediaDir: string): string | undefined {
  const m = urlStr.match(/\/media\/(cutouts|web-images|stock|designs|ai-backgrounds|upscaled)\/([^?#]+)/i);
  if (!m) return undefined;
  const sub = m[1];
  const file = decodeURIComponent(m[2]);
  const full = path.join(mediaDir, sub, file);
  return fs.existsSync(full) ? full : undefined;
}

async function importRawImageIfBase64(params: {
  asset: DesignAssetInput;
  label: string;
  mediaDir: string;
  baseUrl: string;
}): Promise<string> {
  const { asset, label, mediaDir, baseUrl } = params;
  if (asset.url) return asset.url;
  if (asset.localPath && fs.existsSync(asset.localPath)) {
    const rel = path.relative(mediaDir, asset.localPath);
    if (!rel.startsWith("..")) {
      return `${baseUrl}/media/${rel.split(path.sep).map(encodeURIComponent).join("/")}`;
    }
    const webDir = path.join(mediaDir, "web-images");
    fs.mkdirSync(webDir, { recursive: true });
    const ext = path.extname(asset.localPath) || ".png";
    const fname = `${label}_${Date.now()}${ext}`;
    fs.copyFileSync(asset.localPath, path.join(webDir, fname));
    return `${baseUrl}/media/web-images/${encodeURIComponent(fname)}`;
  }
  if (asset.mediaFileName) {
    const candidates = [
      path.join(mediaDir, asset.mediaFileName),
      path.join(mediaDir, "web-images", asset.mediaFileName),
      path.join(mediaDir, "stock", asset.mediaFileName),
      path.join(mediaDir, "cutouts", asset.mediaFileName),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        const rel = path.relative(mediaDir, c);
        return `${baseUrl}/media/${rel.split(path.sep).map(encodeURIComponent).join("/")}`;
      }
    }
  }
  if (asset.base64) {
    const webDir = path.join(mediaDir, "web-images");
    fs.mkdirSync(webDir, { recursive: true });
    const raw = asset.base64.includes(",") ? asset.base64.split(",")[1] : asset.base64;
    const buf = Buffer.from(raw, "base64");
    const fname = `${label}_upload_${Date.now()}.png`;
    await sharp(buf).png().toFile(path.join(webDir, fname));
    return `${baseUrl}/media/web-images/${encodeURIComponent(fname)}`;
  }
  throw new Error(`No se pudo resolver el recurso gráfico '${label}'. Proporciona una URL válida o attachmentIndex.`);
}

async function prepareSubjectAsset(params: {
  asset?: AssetInputOrString;
  label: string;
  defaultTone: "natural" | "warm_sepia" | "cinematic_warm" | "noir";
  defaultRimColor: string;
  defaultRimSide: "left" | "right" | "both" | "top";
  mediaDir: string;
  cutoutsDir: string;
  baseUrl: string;
}): Promise<{ url: string; metrics?: PortraitSilhouetteMetrics; enhanced: boolean } | undefined> {
  const norm = normalizeAssetObj(params.asset);
  if (!norm) return undefined;

  // Fast path: if already an enhanced cutout on disk AND already bust-balanced, reuse instantly!
  if (norm.url && norm.url.includes("/media/cutouts/") && norm.url.includes("_enhanced_")) {
    const diskPath = resolveLocalPathFromUrl(norm.url, params.mediaDir);
    if (diskPath) {
      try {
        const m = await analyzeCutoutSilhouette(diskPath);
        if (!m.isLikelyPortrait || m.headHeightPct >= 47) {
          return { url: norm.url, metrics: m, enhanced: false };
        }
      } catch {}
    }
  }

  const res = await enhanceSubjectPhoto({
    base64: norm.base64,
    url: norm.url,
    localPath: norm.localPath,
    mediaFileName: norm.mediaFileName,
    fileName: params.label,
    removeBg: norm.removeBg !== false,
    framing: norm.framing || "bust",
    clarity: 0.65,
    tone: norm.tone || params.defaultTone,
    rimColor: norm.rimColor || params.defaultRimColor,
    rimSide: norm.rimSide || params.defaultRimSide,
    rimStrength: norm.rimStrength ?? 0.34,
    returnBase64: false,
    mediaDir: params.mediaDir,
    cutoutsDir: params.cutoutsDir,
    baseUrl: params.baseUrl,
  });

  const diskPath = path.join(params.cutoutsDir, res.fileName);
  let metrics: PortraitSilhouetteMetrics | undefined;
  try {
    metrics = await analyzeCutoutSilhouette(diskPath);
  } catch {}
  return { url: res.url, metrics, enhanced: true };
}

async function prepareLogoAsset(params: {
  asset?: AssetInputOrString;
  mediaDir: string;
  cutoutsDir: string;
  baseUrl: string;
}): Promise<string | undefined> {
  const norm = normalizeAssetObj(params.asset);
  if (!norm) return undefined;
  const resolvedUrl = await importRawImageIfBase64({
    asset: norm,
    label: "logo",
    mediaDir: params.mediaDir,
    baseUrl: params.baseUrl,
  });

  // If logo is a JPG or lacks alpha transparency, auto-strip background cleanly
  const diskPath = resolveLocalPathFromUrl(resolvedUrl, params.mediaDir);
  if (diskPath) {
    try {
      const sample = await sharp(diskPath).resize(48, 48, { fit: "fill" }).ensureAlpha().raw().toBuffer();
      let transparentPx = 0;
      for (let i = 3; i < sample.length; i += 4) {
        if (sample[i] < 24) transparentPx++;
      }
      if (transparentPx / (sample.length / 4) < 0.08) {
        const cleaned = await removeImageBackground({
          localPath: diskPath,
          fileName: "brand_logo",
          trimTransparent: true,
          returnBase64: false,
          mediaDir: params.mediaDir,
          cutoutsDir: params.cutoutsDir,
          baseUrl: params.baseUrl,
        });
        return cleaned.url;
      }
    } catch {}
  }
  return resolvedUrl;
}

/**
 * Generates an X-Ray Blueprint QA Sheet (the graphic-design equivalent of video's audit_timeline!):
 * Stamps live HUD metrics, rule-of-thirds grid, subject/eye-line safe lanes, headline safe lane,
 * and the YouTube 14:25 danger corner directly over a copy of the rendered thumbnail so the LLM
 * sees exact spatial layout with ZERO blind spots!
 */
export async function buildDesignXRaySheet(params: {
  imagePath: string;
  outPath: string;
  template: DesignTemplateId;
  audit: DesignAuditReport;
  leftHeadPct?: number;
  rightHeadPct?: number;
}): Promise<{ base64: string; width: number; height: number }> {
  const { imagePath, outPath, template, audit, leftHeadPct, rightHeadPct } = params;
  const W = 1280;
  const H = 720;
  const hudH = 44;
  const totalH = H + hudH;

  const baseImg = await sharp(imagePath).resize(W, H, { fit: "cover" }).png().toBuffer();

  const passColor = audit.pass ? "#22c55e" : "#ef4444";
  const passLabel = audit.pass ? "TÉCNICO OK (EVALÚA ESTÉTICA)" : "FAIL TÉCNICO — CORREGIR";
  const balText = audit.metrics.portraitBalanceRatio ? `BAL:${audit.metrics.portraitBalanceRatio}x` : "BAL:N/A";
  const missingShoulders = audit.issues.some((i) => i.code === "PORTRAIT_MISSING_SHOULDERS" || i.code === "PORTRAIT_OVERZOOM_CUTS_SHOULDERS");
  const clippedShoulder = audit.issues.some((i) => i.code === "PORTRAIT_CLIPPED_SHOULDER_EDGE");
  const shoulderTag = missingShoulders
    ? "⛔ SIN HOMBROS"
    : clippedShoulder
      ? "⛔ HOMBRO CORTADO"
      : "HOMBROS:OK";
  const hudText = `X-RAY QA [${template.toUpperCase()}] · ${passLabel} · TEC ${audit.score}/100 · ${shoulderTag} · ${balText} · DARK ${audit.metrics.darkPixelPct}% · ISSUES: ${audit.issues.length}`;

  // Template-specific lane annotations
  let laneOverlays = "";
  if (template === "podcast_hero_quote" || template === "podcast_faceoff_bold" || template === "dark_studio_podcast" || template === "debate_hero_column" || template === "podcast_stacked_bars") {
    laneOverlays = `
      <rect x="14" y="138" width="376" height="572" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-dasharray="10 6"/>
      <text x="24" y="160" fill="#4ade80" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700">CARRIL IZQ ${leftHeadPct ? `(cabeza ${leftHeadPct}%)` : ""}</text>
      <rect x="890" y="138" width="376" height="572" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-dasharray="10 6"/>
      <text x="900" y="160" fill="#4ade80" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700">CARRIL DER ${rightHeadPct ? `(cabeza ${rightHeadPct}%)` : ""}</text>
      <line x1="14" y1="292" x2="1266" y2="292" stroke="#facc15" stroke-width="2" stroke-dasharray="6 6" opacity="0.85"/>
      <text x="640" y="284" text-anchor="middle" fill="#fde047" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="700">LÍNEA DE OJOS ALINEADA</text>
      <rect x="396" y="128" width="488" height="310" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="8 5"/>
      <text x="406" y="120" fill="#38bdf8" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="700">CARRIL TITULAR EXCLUSIVO (CERO COLISIÓN)</text>
    `;
  } else if (template === "rivalry_dual" || template === "editorial_bw_highlight") {
    laneOverlays = `
      <rect x="16" y="10" width="1248" height="136" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="8 5"/>
      <text x="28" y="30" fill="#38bdf8" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="700">BANNER SUPERIOR (SAFE LINE y=146px)</text>
      <rect x="16" y="154" width="464" height="492" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-dasharray="10 6"/>
      <text x="26" y="176" fill="#4ade80" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700">SUJETO IZQ ${leftHeadPct ? `(${leftHeadPct}%)` : ""}</text>
      <rect x="800" y="154" width="464" height="492" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-dasharray="10 6"/>
      <text x="810" y="176" fill="#4ade80" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700">SUJETO DER ${rightHeadPct ? `(${rightHeadPct}%)` : ""}</text>
      <line x1="16" y1="286" x2="1264" y2="286" stroke="#facc15" stroke-width="2" stroke-dasharray="6 6" opacity="0.85"/>
    `;
  } else if (template === "brand_history") {
    laneOverlays = `
      <rect x="16" y="10" width="1248" height="136" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="8 5"/>
      <rect x="12" y="154" width="600" height="560" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-dasharray="10 6"/>
      <text x="24" y="176" fill="#4ade80" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700">FUNDADOR (SAFE LINE y=154px)</text>
    `;
  }

  const issueBanner =
    audit.issues.length > 0
      ? `<rect x="0" y="${H - 36}" width="${W}" height="36" fill="rgba(185,28,28,0.92)"/>
         <text x="16" y="${H - 13}" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="700">⚠ ${audit.issues.map((i) => `[${i.code}] ${i.message}`).join(" | ").slice(0, 145).replace(/[<>&]/g, "")}</text>`
      : "";

  const overlaySvg = Buffer.from(
    `<svg width="${W}" height="${totalH}" xmlns="http://www.w3.org/2000/svg">
      <!-- Top Telemetry HUD Bar -->
      <rect x="0" y="0" width="${W}" height="${hudH}" fill="#0b1120"/>
      <rect x="0" y="0" width="10" height="${hudH}" fill="${passColor}"/>
      <text x="22" y="28" fill="#f8fafc" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="800">${hudText.replace(/[<>&]/g, "")}</text>

      <!-- Rule of Thirds & Center Guides on image area (offset +hudH) -->
      <g transform="translate(0, ${hudH})">
        <line x1="427" y1="0" x2="427" y2="${H}" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.32"/>
        <line x1="640" y1="0" x2="640" y2="${H}" stroke="#ffffff" stroke-width="1" stroke-dasharray="2 8" opacity="0.28"/>
        <line x1="853" y1="0" x2="853" y2="${H}" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.32"/>
        <line x1="0" y1="240" x2="${W}" y2="240" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.28"/>
        <line x1="0" y1="480" x2="${W}" y2="480" stroke="#ffffff" stroke-width="1" stroke-dasharray="4 6" opacity="0.28"/>

        ${laneOverlays}

        <!-- YouTube 14:25 Danger Zone -->
        <rect x="${W - 196}" y="${H - 72}" width="184" height="60" rx="8" fill="rgba(239,68,68,0.22)" stroke="#ef4444" stroke-width="2.5" stroke-dasharray="6 4"/>
        <text x="${W - 104}" y="${H - 37}" text-anchor="middle" fill="#fecaca" font-family="DejaVu Sans, Arial, sans-serif" font-size="13" font-weight="800">YT 14:25 ZONE</text>

        ${issueBanner}
      </g>
    </svg>`,
  );

  const overlayBuf = await sharp(overlaySvg).resize(W, totalH, { fit: "fill" }).png().toBuffer();

  const composedBuf = await sharp({
    create: { width: W, height: totalH, channels: 4, background: { r: 11, g: 17, b: 32, alpha: 1 } },
  })
    .composite([
      { input: baseImg, left: 0, top: hudH },
      { input: overlayBuf, left: 0, top: 0 },
    ])
    .png()
    .toBuffer();

  await sharp(composedBuf)
    .resize({ width: 1024, withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(outPath);

  const meta = await sharp(outPath).metadata();
  return {
    base64: `data:image/jpeg;base64,${fs.readFileSync(outPath).toString("base64")}`,
    width: meta.width || 1024,
    height: meta.height || 612,
  };
}

function buildArchetypeJsx(params: {
  template: DesignTemplateId;
  recipe: ComposeDesignRecipe;
  resolvedBg?: string;
  resolvedRightBg?: string;
  resolvedBuilding?: string;
  resolvedSubject?: string;
  resolvedLeft?: string;
  resolvedRight?: string;
  resolvedFarLeft?: string;
  resolvedFarRight?: string;
  resolvedLogo?: string;
  resolvedProduct?: string;
  resolvedProp?: string;
  resolvedProps?: string[];
  resolvedArchivePhoto?: string;
  accentColor: string;
  highlightColor: string;
  leftScale: number;
  rightScale: number;
  variantOverride?: number;
  resolvedFreeLayers?: FreeCanvasLayer[];
}): { imports: string[]; jsx: string } {
  const {
    template,
    recipe,
    resolvedBg,
    resolvedRightBg,
    resolvedBuilding,
    resolvedSubject,
    resolvedLeft,
    resolvedRight,
    resolvedFarLeft,
    resolvedFarRight,
    resolvedLogo,
    resolvedProduct,
    resolvedProp,
    resolvedProps,
    resolvedArchivePhoto,
    accentColor,
    highlightColor,
    leftScale,
    rightScale,
    variantOverride,
  } = params;

  const fontProp = recipe.font ? ` font=${escapeJsStr(recipe.font)}` : "";
  const effectiveAccent = variantOverride === 2 ? "#facc15" : accentColor;
  const effectiveHighlight = variantOverride === 2 ? "#22d3ee" : highlightColor;
  const bgBrightNum =
    typeof recipe.backgroundBrightness === "number" && Number.isFinite(recipe.backgroundBrightness)
      ? Math.max(0.45, Math.min(1.8, recipe.backgroundBrightness))
      : recipe.backgroundBrightness === "brighter"
        ? 1.28
        : recipe.backgroundBrightness === "darker"
          ? 0.72
          : 1;
  const bgBlurNum =
    typeof recipe.backgroundBlur === "number" && Number.isFinite(recipe.backgroundBlur)
      ? Math.max(0, Math.min(12, recipe.backgroundBlur))
      : undefined;
  const singleSubjectScale = recipe.subjectScale ?? leftScale ?? 1;

  if (template === "free_canvas") {
    const w = recipe.width || 1280;
    const h = recipe.height || 720;
    return {
      imports: ["FreeCanvasStage"],
      jsx: `<FreeCanvasStage
        width={${w}}
        height={${h}}
        baseColor=${escapeJsStr(recipe.baseColor || "#090d16")}
        filmGrain={${recipe.filmGrain !== false}}
        layers={${JSON.stringify(params.resolvedFreeLayers || [])}}
      />`,
    };
  }

  if (template === "empire_origin") {
    return {
      imports: ["EmpireOriginDocumentary"],
      jsx: `<EmpireOriginDocumentary
        headline=${escapeJsStr(recipe.headline || "¿CÓMO CREÓ SU IMPERIO?")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        logoImage=${escapeJsStr(resolvedLogo || "")}
        archivePhotoImage=${escapeJsStr(resolvedArchivePhoto || resolvedBuilding || resolvedRightBg || resolvedBg || "")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedRight || resolvedLeft || "")}
        accentColor=${escapeJsStr(effectiveAccent)}
        ${recipe.arrowColor ? `arrowColor=${escapeJsStr(recipe.arrowColor)}` : ""}
        subjectScale={${singleSubjectScale}}
        ${recipe.subjectOffsetX !== undefined ? `subjectOffsetX={${recipe.subjectOffsetX}}` : ""}
        ${recipe.subjectOffsetY !== undefined ? `subjectOffsetY={${recipe.subjectOffsetY}}` : ""}
        backgroundBrightness={${bgBrightNum}}
        ${bgBlurNum !== undefined ? `backgroundBlur={${bgBlurNum}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "concept_diagram_behind") {
    return {
      imports: ["ConceptDiagramBehind"],
      jsx: `<ConceptDiagramBehind
        headline=${escapeJsStr(recipe.headline || recipe.brandName || "STORYTELLING")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        ${recipe.actLeftTitle ? `actLeftTitle=${escapeJsStr(recipe.actLeftTitle)}` : ""}
        ${recipe.actLeftSub ? `actLeftSub=${escapeJsStr(recipe.actLeftSub)}` : ""}
        ${recipe.actRightTitle ? `actRightTitle=${escapeJsStr(recipe.actRightTitle)}` : ""}
        ${recipe.actRightSub ? `actRightSub=${escapeJsStr(recipe.actRightSub)}` : ""}
        ${Array.isArray(recipe.pointLabels) && recipe.pointLabels.length > 0 ? `pointLabels={${JSON.stringify(recipe.pointLabels)}}` : ""}
        ${recipe.accentColor && recipe.accentColor !== "auto" ? `accentColor=${escapeJsStr(effectiveAccent)}` : ""}
        subjectScale={${singleSubjectScale}}
        ${recipe.subjectOffsetY !== undefined ? `subjectOffsetY={${recipe.subjectOffsetY}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "curve_story_grid") {
    return {
      imports: ["CurveStoryGrid"],
      jsx: `<CurveStoryGrid
        highlightWord=${escapeJsStr(recipe.highlightWord || recipe.highlightPill || recipe.topLine || "Storytelling")}
        mainWord=${escapeJsStr(recipe.mainWord || recipe.headline || recipe.mainLine || "Adictivo")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#0ea5e9")}
        ${Array.isArray(recipe.curveLabels) && recipe.curveLabels.length > 0 ? `curveLabels={${JSON.stringify(recipe.curveLabels)}}` : ""}
        subjectScale={${singleSubjectScale}}
        ${recipe.subjectOffsetY !== undefined ? `subjectOffsetY={${recipe.subjectOffsetY}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "monochrome_brand_drama") {
    return {
      imports: ["MonochromeBrandDrama"],
      jsx: `<MonochromeBrandDrama
        headline=${escapeJsStr(recipe.headline || (recipe.brandName ? `LA HISTORIA DE ${recipe.brandName}` : "LA HISTORIA DE LA MARCA"))}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        logoImage=${escapeJsStr(resolvedLogo || "")}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#991b1b")}
        ${recipe.invertLogoToWhite !== undefined ? `invertLogoToWhite={${Boolean(recipe.invertLogoToWhite)}}` : ""}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "downfall_arrow_logo") {
    return {
      imports: ["DownfallArrowLogo"],
      jsx: `<DownfallArrowLogo
        headlineLeft=${escapeJsStr(recipe.headlineLeft || recipe.topLine || "EL ERROR QUE")}
        headlineAccent=${escapeJsStr(recipe.headlineAccent || recipe.highlightPill || "LOS MATÓ")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        logoImage=${escapeJsStr(resolvedLogo || resolvedProduct || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#facc15")}
        ${recipe.arrowColor ? `arrowColor=${escapeJsStr(recipe.arrowColor)}` : ""}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "podcast_faceoff_bold") {
    return {
      imports: ["PodcastFaceoffBold"],
      jsx: `<PodcastFaceoffBold
        ${recipe.brandBadge ? `brandBadge=${escapeJsStr(recipe.brandBadge)}` : ""}
        topLine=${escapeJsStr(recipe.topLine || recipe.headline || "ESTÁS")}
        highlightPill=${escapeJsStr(recipe.highlightPill || recipe.accentLine || "ATRAPADO")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#facc15")}
        leftScale={${leftScale}}
        rightScale={${rightScale}}${fontProp}
      />`,
    };
  }

  if (template === "origin_product_vintage") {
    return {
      imports: ["OriginProductVintage"],
      jsx: `<OriginProductVintage
        headline=${escapeJsStr(recipe.headline || (recipe.brandName ? `LA HISTORIA DE ${recipe.brandName}` : "LA HISTORIA DE LA MARCA"))}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        productImage=${escapeJsStr(resolvedProduct || resolvedLogo || resolvedProp || "")}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#754c24")}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "dark_studio_podcast") {
    return {
      imports: ["DarkStudioPodcast"],
      jsx: `<DarkStudioPodcast
        topLine=${escapeJsStr(recipe.topLine || "El")}
        mainStat=${escapeJsStr(recipe.mainStat || recipe.headline || "emperador\nno tiene")}
        highlightPill=${escapeJsStr(recipe.highlightPill || "ropa")}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#facc15")}
        leftScale={${leftScale}}
        rightScale={${rightScale}}${fontProp}
      />`,
    };
  }

  if (template === "before_after_clean") {
    return {
      imports: ["BeforeAfterClean"],
      jsx: `<BeforeAfterClean
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        rightBackgroundImage=${escapeJsStr(resolvedRightBg || resolvedBg || "")}
        leftLabel=${escapeJsStr(recipe.leftLabel || "ANTES")}
        rightLabel=${escapeJsStr(recipe.rightLabel || "DESPUÉS")}${fontProp}
      />`,
    };
  }

  if (template === "intimate_glow_portrait") {
    const rawGlow =
      recipe.accentColor && recipe.accentColor !== "auto" && recipe.accentColor.toLowerCase() !== "#facc15"
        ? recipe.accentColor
        : "#ffffff";
    return {
      imports: ["IntimateGlowPortrait"],
      jsx: `<IntimateGlowPortrait
        headline=${escapeJsStr(recipe.headline || (recipe.topLine && recipe.mainStat ? `${recipe.topLine}\n${recipe.mainStat}` : "ROMPE\nEL CICLO"))}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        ${resolvedSubject ? `subjectImage=${escapeJsStr(resolvedSubject)}` : ""}
        glowColor=${escapeJsStr(rawGlow)}
        subjectScale={${singleSubjectScale}}
        ${recipe.subjectOffsetX ? `subjectOffsetX={${recipe.subjectOffsetX}}` : ""}
        ${recipe.subjectOffsetY ? `subjectOffsetY={${recipe.subjectOffsetY}}` : ""}
        backgroundBrightness={${bgBrightNum}}
        ${bgBlurNum !== undefined ? `backgroundBlur={${bgBlurNum}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "editorial_bw_highlight") {
    const explicitHighlight = (recipe.highlightWord || recipe.highlightPill || "").trim();
    const rawHead = (recipe.headline || recipe.topLine || "Nadie le escuchaba").trim();
    let hLeft = rawHead;
    let hWord = explicitHighlight;
    if (!hWord) {
      const words = rawHead.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        hWord = words.pop()!;
        hLeft = words.join(" ");
      } else {
        hWord = rawHead;
        hLeft = "";
      }
    } else if (hLeft.toLowerCase().endsWith(hWord.toLowerCase()) && hLeft.length > hWord.length) {
      hLeft = hLeft.slice(0, hLeft.length - hWord.length).trim();
    }
    return {
      imports: ["EditorialBwHighlight"],
      jsx: `<EditorialBwHighlight
        headlineLeft=${escapeJsStr(hLeft)}
        highlightWord=${escapeJsStr(hWord)}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#fdee00")}
        leftScale={${leftScale}}
        rightScale={${rightScale}}${fontProp}
      />`,
    };
  }

  if (template === "mentor_keynote_waves") {
    let tLine = (recipe.topLine || "").trim();
    let mLine = (recipe.mainStat || recipe.highlightPill || "").trim();
    if (!tLine || !mLine) {
      const raw = (recipe.headline || "OBLÍGATE A\nHABLAR BIEN").trim();
      if (raw.includes("\n")) {
        const parts = raw.split(/\n+/).map((p) => p.trim()).filter(Boolean);
        tLine = tLine || parts[0] || "OBLÍGATE A";
        mLine = mLine || parts.slice(1).join(" ") || "HABLAR BIEN";
      } else {
        const words = raw.split(/\s+/).filter(Boolean);
        const mid = Math.max(1, Math.floor(words.length / 2));
        tLine = tLine || words.slice(0, mid).join(" ") || "OBLÍGATE A";
        mLine = mLine || words.slice(mid).join(" ") || "HABLAR BIEN";
      }
    }
    const speaker = (recipe.subtitle || recipe.footerBrand || recipe.brandBadge || "").trim();
    return {
      imports: ["MentorKeynoteWaves"],
      jsx: `<MentorKeynoteWaves
        topLine=${escapeJsStr(tLine)}
        mainLine=${escapeJsStr(mLine)}
        ${speaker ? `speakerName=${escapeJsStr(speaker)}` : ""}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#38a7f8")}
        subjectScale={${singleSubjectScale}}
        ${recipe.subjectOffsetX ? `subjectOffsetX={${recipe.subjectOffsetX}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "geopolitics_news_split") {
    let tLine = (recipe.topLine || "").trim();
    let mLine = (recipe.mainStat || recipe.highlightPill || "").trim();
    if (!tLine || !mLine) {
      const raw = (recipe.headline || "POSIBLE\nGUERRA...").trim();
      if (raw.includes("\n")) {
        const parts = raw.split(/\n+/).map((p) => p.trim()).filter(Boolean);
        tLine = tLine || parts[0] || "POSIBLE";
        mLine = mLine || parts.slice(1).join(" ") || "GUERRA...";
      } else {
        const words = raw.split(/\s+/).filter(Boolean);
        const mid = Math.max(1, Math.floor(words.length / 2));
        tLine = tLine || words.slice(0, mid).join(" ") || "POSIBLE";
        mLine = mLine || words.slice(mid).join(" ") || "GUERRA...";
      }
    }
    return {
      imports: ["GeopoliticsNewsSplit"],
      jsx: `<GeopoliticsNewsSplit
        topLine=${escapeJsStr(tLine)}
        mainLine=${escapeJsStr(mLine)}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedRight || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#facc15")}
        subjectScale={${singleSubjectScale}}
        ${recipe.subjectOffsetX ? `subjectOffsetX={${recipe.subjectOffsetX}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "debate_hero_column") {
    return {
      imports: ["DebateHeroColumn"],
      jsx: `<DebateHeroColumn
        topLine=${escapeJsStr(recipe.topLine || "LOS JÓVENES")}
        heroWord=${escapeJsStr(recipe.mainStat || recipe.headline || "ECHAN")}
        bottomRibbon=${escapeJsStr(recipe.highlightPill || recipe.subtitle || "LA VERDAD")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#ef1d1d")}
        leftScale={${leftScale}}
        rightScale={${rightScale}}${fontProp}
      />`,
    };
  }

  if (template === "podcast_stacked_bars") {
    const rawBlackParts: string[] = [];
    if (recipe.topLine) rawBlackParts.push(...recipe.topLine.split(/\n+/));
    if (recipe.mainStat) rawBlackParts.push(...recipe.mainStat.split(/\n+/));
    if (rawBlackParts.length === 0 && recipe.headline) {
      const words = recipe.headline.trim().split(/\s+/).filter(Boolean);
      for (let i = 0; i < words.length && rawBlackParts.length < 3; i += 2) {
        rawBlackParts.push(words.slice(i, i + 2).join(" "));
      }
    }
    const cleanBars = rawBlackParts.map((s) => s.trim()).filter(Boolean).slice(0, 3);
    const finalAccent = (recipe.highlightPill || recipe.subtitle || "aquí!").trim();
    return {
      imports: ["PodcastStackedBars"],
      jsx: `<PodcastStackedBars
        lines={${JSON.stringify(cleanBars.length > 0 ? cleanBars : ["¡Olvida", "tu logo y", "céntrate"])}}
        accentLine=${escapeJsStr(finalAccent)}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#ef4423")}
        leftScale={${leftScale}}
        rightScale={${rightScale}}${fontProp}
      />`,
    };
  }

  if (template === "narrator_bio_sepia") {
    return {
      imports: ["NarratorBioSepia"],
      jsx: `<NarratorBioSepia
        prefixText=${escapeJsStr(recipe.prefixText || recipe.topLine || "LA HISTORIA DE")}
        brandName=${escapeJsStr(recipe.brandName || recipe.headline || recipe.mainStat || "LOUIS VUITTON")}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        backgroundImage=${escapeJsStr(resolvedBg || resolvedArchivePhoto || "")}
        ${resolvedRightBg || resolvedArchivePhoto ? `rightBackgroundImage=${escapeJsStr(resolvedRightBg || resolvedArchivePhoto || "")}` : ""}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#fde047")}
        leftScale={${leftScale}}
        rightScale={${rightScale}}${fontProp}
      />`,
    };
  }

  if (template === "founder_tragedy_stone") {
    return {
      imports: ["FounderTragedyStone"],
      jsx: `<FounderTragedyStone
        headline=${escapeJsStr(recipe.headline || recipe.topLine || "MURIÓ POBRE Y OLVIDADO")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        logoImage=${escapeJsStr(resolvedLogo || "")}
        ${recipe.brandName ? `brandName=${escapeJsStr(recipe.brandName)}` : ""}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#facc15")}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "documentary_epic_center") {
    let tLine = (recipe.topLine || "").trim();
    let bLine = (recipe.mainStat || recipe.highlightPill || "").trim();
    if (!tLine || !bLine) {
      const raw = (recipe.headline || "DOCUMENTAL\nCOMPLETO").trim();
      if (raw.includes("\n")) {
        const parts = raw.split(/\n+/).map((p) => p.trim()).filter(Boolean);
        tLine = tLine || parts[0] || "DOCUMENTAL";
        bLine = bLine || parts.slice(1).join(" ") || "COMPLETO";
      } else {
        const words = raw.split(/\s+/).filter(Boolean);
        const mid = Math.max(1, Math.ceil(words.length / 2));
        tLine = tLine || words.slice(0, mid).join(" ") || "DOCUMENTAL";
        bLine = bLine || words.slice(mid).join(" ") || "COMPLETO";
      }
    }
    const rightProp = resolvedProduct || resolvedProp || "";
    const leftProp = resolvedArchivePhoto || resolvedRightBg || "";
    return {
      imports: ["DocumentaryEpicCenter"],
      jsx: `<DocumentaryEpicCenter
        topLine=${escapeJsStr(tLine)}
        bottomLine=${escapeJsStr(bLine)}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        ${rightProp ? `rightPropImage=${escapeJsStr(rightProp)}` : ""}
        ${leftProp ? `leftPropImage=${escapeJsStr(leftProp)}` : ""}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#f59e0b")}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "dual_world_empire_hook") {
    const topL = (recipe.topLine || (recipe.brandName ? `${recipe.brandName}:` : "ELON MUSK:")).trim();
    const rawBottom = (recipe.mainStat || recipe.headline || "¿CÓMO SE HIZO TAN\nMULTIMILLONARIO?").trim();
    let b1 = rawBottom;
    let b2 = (recipe.highlightPill || "").trim();
    if (!b2) {
      if (rawBottom.includes("\n")) {
        const parts = rawBottom.split(/\n+/).map((p) => p.trim()).filter(Boolean);
        b1 = parts[0] || rawBottom;
        b2 = parts.slice(1).join(" ");
      } else {
        const words = rawBottom.split(/\s+/).filter(Boolean);
        if (words.length >= 4) {
          const mid = Math.ceil(words.length / 2);
          b1 = words.slice(0, mid).join(" ");
          b2 = words.slice(mid).join(" ");
        }
      }
    }
    const rightWorld = resolvedRightBg || resolvedArchivePhoto || "";
    return {
      imports: ["DualWorldEmpireHook"],
      jsx: `<DualWorldEmpireHook
        topLine=${escapeJsStr(topL)}
        bottomLine1=${escapeJsStr(b1)}
        ${b2 ? `bottomLine2=${escapeJsStr(b2)}` : ""}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        ${rightWorld ? `rightBackgroundImage=${escapeJsStr(rightWorld)}` : ""}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#fdee00")}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "brand_liquid_emblem") {
    return {
      imports: ["BrandLiquidEmblem"],
      jsx: `<BrandLiquidEmblem
        prefixText=${escapeJsStr(recipe.prefixText || recipe.topLine || "LA HISTORIA DE")}
        brandName=${escapeJsStr(recipe.brandName || recipe.headline || recipe.mainStat || "SPOTIFY")}
        logoImage=${escapeJsStr(resolvedLogo || "")}
        accentColor=${escapeJsStr(recipe.accentColor && recipe.accentColor !== "auto" ? effectiveAccent : "#16c64f")}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        logoScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "editorial_duotone_live") {
    const hlWord = (recipe.highlightWord || recipe.highlightPill || "").trim();
    const baseC = (recipe.tintColor && recipe.tintColor.startsWith("#") ? recipe.tintColor : "#13522b");
    const accC =
      recipe.accentColor && recipe.accentColor !== "auto" && recipe.accentColor.toLowerCase() !== "#facc15"
        ? effectiveAccent
        : "#d9eb1e";
    return {
      imports: ["EditorialDuotoneLive"],
      jsx: `<EditorialDuotoneLive
        headline=${escapeJsStr(recipe.headline || "Cómo prepararte ante una recesión económica")}
        ${hlWord ? `highlightWord=${escapeJsStr(hlWord)}` : ""}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        ${recipe.brandBadge ? `brandBadge=${escapeJsStr(recipe.brandBadge)}` : ""}
        ${recipe.subBadge ? `tagText=${escapeJsStr(recipe.subBadge)}` : ""}
        baseColor=${escapeJsStr(baseC)}
        accentColor=${escapeJsStr(accC)}${fontProp}
      />`,
    };
  }

  if (template === "ensemble_ceo_lineup") {
    const hlWord = (recipe.highlightWord || "").trim();
    const bottomL = (recipe.bottomHook || recipe.mainStat || "").trim();
    return {
      imports: ["EnsembleCeoLineup"],
      jsx: `<EnsembleCeoLineup
        headline=${escapeJsStr(recipe.headline || "Así trabajan los CEOs")}
        ${recipe.topLine ? `topLine=${escapeJsStr(recipe.topLine)}` : ""}
        ${bottomL ? `bottomLine=${escapeJsStr(bottomL)}` : ""}
        ${hlWord ? `highlightWord=${escapeJsStr(hlWord)}` : ""}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        subjectImage=${escapeJsStr(resolvedSubject || "")}
        ${resolvedLeft ? `leftSubjectImage=${escapeJsStr(resolvedLeft)}` : ""}
        ${resolvedRight ? `rightSubjectImage=${escapeJsStr(resolvedRight)}` : ""}
        ${resolvedFarLeft ? `farLeftSubjectImage=${escapeJsStr(resolvedFarLeft)}` : ""}
        ${resolvedFarRight ? `farRightSubjectImage=${escapeJsStr(resolvedFarRight)}` : ""}
        ${resolvedLogo ? `logoImage=${escapeJsStr(resolvedLogo)}` : ""}
        ${recipe.invertLogoToWhite !== undefined ? `invertLogoToWhite={${Boolean(recipe.invertLogoToWhite)}}` : ""}
        accentColor=${escapeJsStr(effectiveAccent)}
        subjectScale={${singleSubjectScale}}
        backgroundBrightness={${bgBrightNum}}${fontProp}
      />`,
    };
  }

  if (template === "editorial_split_question") {
    const hlWord = (recipe.highlightWord || "").trim();
    const rightWorld = resolvedRightBg || resolvedArchivePhoto || "";
    return {
      imports: ["EditorialSplitQuestion"],
      jsx: `<EditorialSplitQuestion
        headline=${escapeJsStr(recipe.headline || "¿Nuevo orden mundial?")}
        ${hlWord ? `highlightWord=${escapeJsStr(hlWord)}` : ""}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        ${rightWorld ? `rightBackgroundImage=${escapeJsStr(rightWorld)}` : ""}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        ${resolvedLogo ? `logoImage=${escapeJsStr(resolvedLogo)}` : ""}
        ${recipe.invertLogoToWhite !== undefined ? `invertLogoToWhite={${Boolean(recipe.invertLogoToWhite)}}` : ""}
        accentColor=${escapeJsStr(effectiveAccent)}
        subjectScale={${singleSubjectScale}}
        backgroundBrightness={${bgBrightNum}}${fontProp}
      />`,
    };
  }

  if (template === "podcast_guest_truth") {
    const speaker = (recipe.subtitle || recipe.footerBrand || recipe.brandBadge || "").trim();
    const ribbonColor =
      recipe.accentColor && recipe.accentColor !== "auto" && recipe.accentColor.toLowerCase() !== "#facc15"
        ? effectiveAccent
        : "#1432d9";
    const lineAccent =
      recipe.highlightColor && recipe.highlightColor !== "auto" && recipe.highlightColor !== ribbonColor
        ? effectiveHighlight
        : "#d9e86a";
    return {
      imports: ["PodcastGuestTruth"],
      jsx: `<PodcastGuestTruth
        topLine=${escapeJsStr(recipe.topLine || "LA DURA VERDAD")}
        mainLine=${escapeJsStr(recipe.mainStat || recipe.headline || "QUE NADIE")}
        bottomRibbon=${escapeJsStr(recipe.highlightPill || recipe.bottomHook || "QUIERE ACEPTAR")}
        ${speaker ? `speakerName=${escapeJsStr(speaker)}` : ""}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedRight || resolvedLeft || "")}
        ${resolvedLogo ? `logoImage=${escapeJsStr(resolvedLogo)}` : ""}
        ${recipe.invertLogoToWhite !== undefined ? `invertLogoToWhite={${Boolean(recipe.invertLogoToWhite)}}` : ""}
        accentColor=${escapeJsStr(ribbonColor)}
        underlineColor=${escapeJsStr(lineAccent)}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "creator_white_props") {
    const fallbackProps = [resolvedProduct, resolvedProp, resolvedLogo, resolvedArchivePhoto].filter(
      (u): u is string => Boolean(u),
    );
    const propsList = resolvedProps && resolvedProps.length > 0 ? resolvedProps : fallbackProps;
    const redOrBrand =
      recipe.accentColor && recipe.accentColor !== "auto" && recipe.accentColor.toLowerCase() !== "#facc15"
        ? effectiveAccent
        : "#df1212";
    return {
      imports: ["CreatorWhiteProps"],
      jsx: `<CreatorWhiteProps
        topLine=${escapeJsStr(recipe.topLine || recipe.prefixText || "el arte de ser")}
        mainWord=${escapeJsStr(recipe.mainWord || recipe.mainStat || recipe.headline || "autodidacta")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || resolvedRight || "")}
        ${propsList[0] ? `propTopLeft=${escapeJsStr(propsList[0])}` : ""}
        ${propsList[1] ? `propBottomLeft=${escapeJsStr(propsList[1])}` : ""}
        ${propsList[2] ? `propTopRight=${escapeJsStr(propsList[2])}` : ""}
        ${propsList[3] ? `propBottomRight=${escapeJsStr(propsList[3])}` : ""}
        accentColor=${escapeJsStr(redOrBrand)}
        ${recipe.arrowColor ? `arrowColor=${escapeJsStr(recipe.arrowColor)}` : ""}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "keynote_stage_gold") {
    const tLine = (recipe.topLine || "DOMINA").trim();
    const mLine = (recipe.mainStat || recipe.prefixText || "").trim();
    const bWord = (recipe.highlightPill || recipe.mainWord || recipe.headline || "EL STORYTELLING").trim();
    const goldColor =
      recipe.accentColor && recipe.accentColor !== "auto"
        ? effectiveAccent
        : "#f7c90e";
    return {
      imports: ["KeynoteStageGold"],
      jsx: `<KeynoteStageGold
        topLine=${escapeJsStr(tLine)}
        ${mLine ? `middleLine=${escapeJsStr(mLine)}` : ""}
        bottomWord=${escapeJsStr(bWord)}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedRight || resolvedLeft || "")}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        accentColor=${escapeJsStr(goldColor)}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "speaker_yellow_box") {
    const tLine = (recipe.topLine || recipe.prefixText || "KILLER").trim();
    const boxWord = (recipe.highlightPill || recipe.mainWord || recipe.mainStat || recipe.headline || "INTROS").trim();
    const yellowColor =
      recipe.accentColor && recipe.accentColor !== "auto"
        ? effectiveAccent
        : "#f5df0a";
    return {
      imports: ["SpeakerYellowBox"],
      jsx: `<SpeakerYellowBox
        topLine=${escapeJsStr(tLine)}
        highlightBox=${escapeJsStr(boxWord)}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedRight || resolvedLeft || "")}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        accentColor=${escapeJsStr(yellowColor)}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "creator_arc_workflow") {
    const fallbackIcons = [resolvedProduct, resolvedProp, resolvedLogo, resolvedArchivePhoto].filter(
      (u): u is string => Boolean(u),
    );
    const icons = resolvedProps && resolvedProps.length > 0 ? resolvedProps : fallbackIcons;
    const brushColor =
      recipe.accentColor && recipe.accentColor !== "auto" && recipe.accentColor.toLowerCase() !== "#facc15"
        ? effectiveAccent
        : "#1394e6";
    return {
      imports: ["CreatorArcWorkflow"],
      jsx: `<CreatorArcWorkflow
        headline=${escapeJsStr(recipe.headline || recipe.mainWord || recipe.brandName || "STORYTELLING")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || resolvedRight || "")}
        ${icons[0] ? `icon1=${escapeJsStr(icons[0])}` : ""}
        ${icons[1] ? `icon2=${escapeJsStr(icons[1])}` : ""}
        ${icons[2] ? `icon3=${escapeJsStr(icons[2])}` : ""}
        ${icons[3] ? `icon4=${escapeJsStr(icons[3])}` : ""}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        accentColor=${escapeJsStr(brushColor)}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "icon_swarm_banner") {
    const bannerColor =
      recipe.accentColor && recipe.accentColor !== "auto"
        ? effectiveAccent
        : "#f7e80c";
    return {
      imports: ["IconSwarmBanner"],
      jsx: `<IconSwarmBanner
        headline=${escapeJsStr(recipe.headline || recipe.mainWord || recipe.brandName || "STORYTELLING")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || resolvedRight || "")}
        logoImage=${escapeJsStr(resolvedLogo || "")}
        ${resolvedBg ? `backgroundImage=${escapeJsStr(resolvedBg)}` : ""}
        accentColor=${escapeJsStr(bannerColor)}
        ${recipe.invertLogoToWhite !== undefined ? `invertLogoToWhite={${Boolean(recipe.invertLogoToWhite)}}` : ""}
        subjectScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "brand_crown_growth") {
    const barColor =
      recipe.accentColor && recipe.accentColor !== "auto" && recipe.accentColor.toLowerCase() !== "#facc15"
        ? effectiveAccent
        : "#2563eb";
    return {
      imports: ["BrandCrownGrowth"],
      jsx: `<BrandCrownGrowth
        headline=${escapeJsStr(recipe.headline || (recipe.brandName ? `El Éxito de ${recipe.brandName}` : "El Éxito de Discord"))}
        logoImage=${escapeJsStr(resolvedLogo || "")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        accentColor=${escapeJsStr(barColor)}
        logoScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "luxury_product_split") {
    const brandColor =
      recipe.accentColor && recipe.accentColor !== "auto" && recipe.accentColor.toLowerCase() !== "#facc15"
        ? effectiveAccent
        : "#0d6b38";
    const sweepColor = recipe.tintColor && recipe.tintColor.startsWith("#") ? recipe.tintColor : "#f2fafb";
    const prodUrl = resolvedProduct || resolvedProp || resolvedSubject || resolvedRightBg || resolvedBg || "";
    const bLine = (recipe.bottomHook || recipe.mainStat || "").trim();
    return {
      imports: ["LuxuryProductSplit"],
      jsx: `<LuxuryProductSplit
        headline=${escapeJsStr(recipe.headline || "¿POR QUÉ TRIUNFARON?")}
        ${recipe.topLine ? `topLine=${escapeJsStr(recipe.topLine)}` : ""}
        ${bLine ? `bottomLine=${escapeJsStr(bLine)}` : ""}
        ${recipe.brandName ? `brandName=${escapeJsStr(recipe.brandName)}` : ""}
        ${resolvedLogo ? `logoImage=${escapeJsStr(resolvedLogo)}` : ""}
        productImage=${escapeJsStr(prodUrl)}
        accentColor=${escapeJsStr(brandColor)}
        bgColor=${escapeJsStr(sweepColor)}
        productScale={${singleSubjectScale}}${fontProp}
      />`,
    };
  }

  if (template === "podcast_hero_quote") {
    const tint =
      recipe.tintColor !== undefined
        ? recipe.tintColor
        : recipe.backgroundBrightness === "brighter" || bgBrightNum > 1.1
          ? "rgba(6, 10, 18, 0.18)"
          : recipe.backgroundBrightness === "darker" || bgBrightNum < 0.85
            ? "rgba(4, 8, 16, 0.56)"
            : "rgba(6, 10, 18, 0.30)";
    return {
      imports: ["PodcastHeroQuote"],
      jsx: `<PodcastHeroQuote
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        ${recipe.brandBadge ? `brandBadge=${escapeJsStr(recipe.brandBadge)}` : ""}
        topLine=${escapeJsStr(recipe.topLine || recipe.prefixText || "La historia de")}
        mainStat=${escapeJsStr(recipe.mainStat || recipe.headline || recipe.brandName || "3.000 millones")}
        highlightPill=${escapeJsStr(recipe.highlightPill || recipe.bottomHook || "y dijo NO")}
        ${recipe.footerPrefix ? `footerPrefix=${escapeJsStr(recipe.footerPrefix)}` : ""}
        ${recipe.footerBrand ? `footerBrand=${escapeJsStr(recipe.footerBrand)}` : ""}
        accentColor=${escapeJsStr(effectiveAccent)}
        footerBrandColor=${escapeJsStr(recipe.footerBrandColor || "#FFFC00")}
        tintColor=${escapeJsStr(tint)}
        backgroundBrightness={${bgBrightNum}}
        ${bgBlurNum !== undefined ? `backgroundBlur={${bgBlurNum}}` : ""}
        leftScale={${leftScale}}
        rightScale={${rightScale}}
        ${recipe.leftOffsetX ? `leftOffsetX={${recipe.leftOffsetX}}` : ""}
        ${recipe.rightOffsetX ? `rightOffsetX={${recipe.rightOffsetX}}` : ""}
        ${recipe.leftOffsetY ? `leftOffsetY={${recipe.leftOffsetY}}` : ""}
        ${recipe.rightOffsetY ? `rightOffsetY={${recipe.rightOffsetY}}` : ""}
        ${recipe.textScale ? `textScale={${recipe.textScale}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "rivalry_dual") {
    return {
      imports: ["RivalryDualPortrait"],
      jsx: `<RivalryDualPortrait
        prefixText=${escapeJsStr(recipe.prefixText || "LA HISTORIA DE")}
        brandName=${escapeJsStr(recipe.brandName || recipe.headline || "LA MARCA")}
        highlightColor=${escapeJsStr(effectiveHighlight)}
        leftSubjectImage=${escapeJsStr(resolvedLeft || resolvedSubject || "")}
        rightSubjectImage=${escapeJsStr(resolvedRight || resolvedSubject || "")}
        backgroundImage=${escapeJsStr(resolvedBg || "")}
        ${resolvedRightBg ? `rightBackgroundImage=${escapeJsStr(resolvedRightBg)}` : ""}
        ${resolvedLogo ? `logoImage=${escapeJsStr(resolvedLogo)}` : ""}
        ${!resolvedLogo && recipe.centerBadgeText ? `centerBadgeText=${escapeJsStr(recipe.centerBadgeText)}` : ""}
        backgroundBrightness={${bgBrightNum}}
        ${bgBlurNum !== undefined ? `backgroundBlur={${bgBlurNum}}` : ""}
        leftScale={${leftScale}}
        rightScale={${rightScale}}
        ${recipe.leftOffsetX ? `leftOffsetX={${recipe.leftOffsetX}}` : ""}
        ${recipe.rightOffsetX ? `rightOffsetX={${recipe.rightOffsetX}}` : ""}
        ${recipe.leftOffsetY ? `leftOffsetY={${recipe.leftOffsetY}}` : ""}
        ${recipe.rightOffsetY ? `rightOffsetY={${recipe.rightOffsetY}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "brand_history") {
    return {
      imports: ["BrandHistoryBanner"],
      jsx: `<BrandHistoryBanner
        prefixText=${escapeJsStr(recipe.prefixText || "LA HISTORIA DE")}
        brandName=${escapeJsStr(recipe.brandName || recipe.headline || "LA MARCA")}
        highlightColor=${escapeJsStr(effectiveHighlight)}
        buildingImage=${escapeJsStr(resolvedBuilding || resolvedBg || "")}
        subjectImage=${escapeJsStr(resolvedSubject || resolvedLeft || "")}
        backgroundBrightness={${bgBrightNum}}
        ${bgBlurNum !== undefined ? `buildingBlurPx={${bgBlurNum}}` : ""}
        subjectScale={${singleSubjectScale}}
        ${recipe.subjectOffsetX !== undefined ? `subjectOffsetX={${recipe.subjectOffsetX}}` : ""}
        ${recipe.subjectOffsetY !== undefined ? `subjectOffsetY={${recipe.subjectOffsetY}}` : ""}${fontProp}
      />`,
    };
  }

  if (template === "editorial_collage") {
    const photos =
      Array.isArray(recipe.photos) && recipe.photos.length > 0
        ? recipe.photos
        : [
            ...(resolvedBg ? [{ src: resolvedBg, caption: recipe.leftLabel || "" }] : []),
            ...(resolvedRightBg ? [{ src: resolvedRightBg, caption: recipe.rightLabel || "" }] : []),
          ];
    const pA = photos[0];
    const pB = photos[1];
    return {
      imports: ["EditorialCollage"],
      jsx: `<EditorialCollage
        photoA=${escapeJsStr(pA?.src || resolvedBg || resolvedSubject || "")}
        ${pB?.src ? `photoB=${escapeJsStr(pB.src)}` : ""}
        ${pA?.caption ? `captionA=${escapeJsStr(pA.caption)}` : ""}
        ${pB?.caption ? `captionB=${escapeJsStr(pB.caption)}` : ""}
        headline=${escapeJsStr(recipe.headline || recipe.brandName || "LA VERDAD")}
        ${recipe.highlightPill || recipe.subBadge ? `highlightWord=${escapeJsStr(recipe.highlightPill || recipe.subBadge)}` : ""}
        accentColor=${escapeJsStr(effectiveAccent)}${fontProp}
      />`,
    };
  }

  // split_compare (final fallback)
  return {
    imports: ["SplitCompare"],
    jsx: `<SplitCompare
      leftImage=${escapeJsStr(resolvedBg || resolvedLeft || "")}
      rightImage=${escapeJsStr(resolvedRightBg || resolvedRight || resolvedBg || "")}
      leftLabel=${escapeJsStr(recipe.leftLabel || "ANTES")}
      rightLabel=${escapeJsStr(recipe.rightLabel || "DESPUÉS")}
      centerBadge=${escapeJsStr(recipe.centerBadgeText || "VS")}
      ${recipe.leftColor ? `leftColor=${escapeJsStr(recipe.leftColor)}` : ""}
      ${recipe.rightColor ? `rightColor=${escapeJsStr(recipe.rightColor)}` : ""}${fontProp}
    />`,
  };
}

/**
 * Declarative Graphic Design Studio Composer (ZERO manual CSS/TSX from the LLM!).
 * Automatically:
 *  1) Normalizes portrait subjects to bust framing & balances head scales 1:1
 *  2) Strips opaque logo backgrounds
 *  3) Extracts authentic brand accent color when accentColor === "auto"
 *  4) Emits spotless Remotion Studio TSX + saves JSON recipe for semantic `refine_design`
 *  5) Renders full-res PNG (+ optional 3 A/B/C YouTube Feed Simulator variants)
 *  6) Generates the X-Ray Blueprint QA Sheet so the Vision Model sees exact layout geometry!
 */
export async function composeDesign(params: {
  recipe: ComposeDesignRecipe;
  projectRoot: string;
  mediaDir: string;
  cutoutsDir: string;
  designsDir: string;
  baseUrl: string;
  ensureBundle: (force?: boolean) => Promise<string>;
}) {
  const { recipe, projectRoot, mediaDir, cutoutsDir, designsDir, baseUrl, ensureBundle } = params;
  fs.mkdirSync(designsDir, { recursive: true });
  fs.mkdirSync(cutoutsDir, { recursive: true });

  const id = sanitizeId(recipe.id || `${recipe.template}_${Date.now().toString().slice(-4)}`);
  const width = recipe.width || 1280;
  const height = recipe.height || 720;
  const template = recipe.template;

  const allowedIds = DESIGN_TEMPLATES_CATALOG.map((t) => t.id) as string[];
  if (!allowedIds.includes(template)) {
    throw new Error(
      `Plantilla "${template}" no disponible o retirada. Elige una de las ${allowedIds.length} plantillas activas: ${allowedIds.join(", ")}`,
    );
  }

  // 1. Resolve raw backgrounds & building photo (supports "ai:<category>" shortcut or aiBackgroundCategory!)
  const resolveBackgroundOrAiBank = async (
    rawAsset: AssetInputOrString | undefined,
    fallbackCategory?: string,
    fallbackQuery?: string,
    label = `${id}_bg`,
    pickIndex = 1,
  ): Promise<string | undefined> => {
    if (typeof rawAsset === "string" && rawAsset.trim().toLowerCase().startsWith("ai:")) {
      const cat = rawAsset.trim().slice(3).trim();
      const picked = await selectAiBackground({
        category: cat || fallbackCategory || "podcast_studio",
        query: fallbackQuery,
        pickIndex,
        mediaDir,
        baseUrl,
        returnBase64: false,
      });
      return picked.url;
    }
    const obj = normalizeAssetObj(rawAsset);
    if (obj) {
      return importRawImageIfBase64({ asset: obj, label, mediaDir, baseUrl });
    }
    if (fallbackCategory) {
      try {
        const picked = await selectAiBackground({
          category: fallbackCategory,
          query: fallbackQuery,
          pickIndex,
          mediaDir,
          baseUrl,
          returnBase64: false,
        });
        return picked.url;
      } catch {}
    }
    return undefined;
  };

  const defaultAiCatByTemplate: Record<DesignTemplateId, string> = {
    podcast_hero_quote: "podcast_studio",
    rivalry_dual: "tech_cyber",
    brand_history: "history_vintage",
    editorial_collage: "minimal_clean",
    split_compare: "rivalry_vs",
    empire_origin: "dark_drama",
    concept_diagram_behind: "minimal_clean",
    curve_story_grid: "minimal_clean",
    monochrome_brand_drama: "dark_drama",
    downfall_arrow_logo: "dark_drama",
    podcast_faceoff_bold: "podcast_studio",
    origin_product_vintage: "history_vintage",
    dark_studio_podcast: "podcast_studio",
    before_after_clean: "studio_spotlight",
    intimate_glow_portrait: "editorial_office",
    editorial_bw_highlight: "minimal_clean",
    mentor_keynote_waves: "dark_drama",
    geopolitics_news_split: "dark_drama",
    debate_hero_column: "finance_market",
    podcast_stacked_bars: "podcast_studio",
    narrator_bio_sepia: "history_vintage",
    founder_tragedy_stone: "dark_drama",
    documentary_epic_center: "wealth_luxury",
    dual_world_empire_hook: "wealth_luxury",
    brand_liquid_emblem: "minimal_clean",
    editorial_duotone_live: "finance_market",
    ensemble_ceo_lineup: "dark_drama",
    editorial_split_question: "dark_drama",
    podcast_guest_truth: "dark_drama",
    creator_white_props: "minimal_clean",
    keynote_stage_gold: "dark_drama",
    speaker_yellow_box: "studio_spotlight",
    creator_arc_workflow: "tech_cyber",
    icon_swarm_banner: "studio_spotlight",
    brand_crown_growth: "editorial_office",
    luxury_product_split: "minimal_clean",
    free_canvas: "editorial_office",
  };

  const buildingObj = normalizeAssetObj(recipe.buildingImage);
  const productObj = normalizeAssetObj(recipe.productImage);
  const propObj = normalizeAssetObj(recipe.propImage);
  const archivePhotoObj = normalizeAssetObj(recipe.archivePhoto);

  const needsAutoBg =
    !recipe.background &&
    ![
      "brand_history",
      "concept_diagram_behind",
      "curve_story_grid",
      "monochrome_brand_drama",
      "origin_product_vintage",
      "dark_studio_podcast",
      "editorial_bw_highlight",
      "mentor_keynote_waves",
      "founder_tragedy_stone",
      "brand_liquid_emblem",
      "creator_white_props",
      "keynote_stage_gold",
      "creator_arc_workflow",
      "luxury_product_split",
      "free_canvas",
    ].includes(template);

  // ANTI-BLIND-BACKGROUND GATE:
  // Forbid passing blind shortcuts ("ai:editorial_office") or omitting background on templates that need a real photo!
  const rawBgStr = typeof recipe.background === "string" ? recipe.background.trim() : "";
  if (rawBgStr.toLowerCase().startsWith("ai:") || (needsAutoBg && !recipe.background)) {
    throw new Error(
      `⛔ PROHIBIDO ELEGIR FONDO A CIEGAS (BLIND_BACKGROUND_FORBIDDEN) en '${template}'. ` +
        `No uses '${rawBgStr || "background vacío"}' para agarrar automáticamente el #1 del banco sin verlo. ` +
        `Llama PRIMERO a 'search_ai_backgrounds' (category: "${defaultAiCatByTemplate[template]}", q: "DESCRIPCION_TEMATICA_EN_INGLES", limit: 12), ` +
        `inspecciona visualmente las 12 opciones (#01..#12), descarga la mejor con 'select_ai_background' (pasando su 'url' exacta) y pasa esa URL en 'background'.`,
    );
  }

  const resolvedBg = await resolveBackgroundOrAiBank(
    recipe.background,
    recipe.aiBackgroundCategory || (needsAutoBg ? defaultAiCatByTemplate[template] : undefined),
    recipe.aiBackgroundQuery,
    `${id}_bg`,
    1,
  );
  const resolvedRightBg = await resolveBackgroundOrAiBank(
    recipe.rightBackground,
    undefined,
    recipe.aiBackgroundQuery,
    `${id}_bg2`,
    2,
  );
  const resolvedBuilding = buildingObj
    ? await importRawImageIfBase64({ asset: buildingObj, label: `${id}_building`, mediaDir, baseUrl })
    : undefined;
  const resolvedProduct = productObj
    ? template === "luxury_product_split"
      ? await prepareLogoAsset({ asset: recipe.productImage, mediaDir, cutoutsDir, baseUrl })
      : await importRawImageIfBase64({ asset: productObj, label: `${id}_product`, mediaDir, baseUrl })
    : undefined;
  const resolvedProp = propObj
    ? await importRawImageIfBase64({ asset: propObj, label: `${id}_prop`, mediaDir, baseUrl })
    : undefined;
  const resolvedArchivePhoto = archivePhotoObj
    ? await importRawImageIfBase64({ asset: archivePhotoObj, label: `${id}_archive`, mediaDir, baseUrl })
    : undefined;
  const resolvedProps: string[] = Array.isArray(recipe.propImages)
    ? (
        await Promise.all(
          recipe.propImages.slice(0, 4).map(async (item, idx) => {
            const obj = normalizeAssetObj(item);
            if (!obj) return undefined;
            return importRawImageIfBase64({ asset: obj, label: `${id}_prop_${idx + 1}`, mediaDir, baseUrl });
          }),
        )
      ).filter((u): u is string => Boolean(u))
    : [];

  // 2. Resolve & clean official brand logo
  const resolvedLogo = await prepareLogoAsset({
    asset: recipe.logo,
    mediaDir,
    cutoutsDir,
    baseUrl,
  });

  // 3. Extract brand accent palette automatically if requested or omitted
  let accentColor = recipe.accentColor && recipe.accentColor !== "auto" ? recipe.accentColor : "";
  if (!accentColor) {
    const paletteSource = resolvedLogo || resolvedBuilding || resolvedBg;
    if (paletteSource) {
      try {
        const pal = await extractImagePalette({ url: paletteSource, mediaDir });
        accentColor = pal.recommendedPalette?.accentColor || "#1ec8ff";
      } catch {
        accentColor = "#1ec8ff";
      }
    } else {
      accentColor = "#1ec8ff";
    }
  }
  const highlightColor = recipe.highlightColor && recipe.highlightColor !== "auto" ? recipe.highlightColor : accentColor;

  // 4. Prepare & bust-normalize subjects in parallel
  const defaultTone = recipe.tone || (template === "brand_history" ? "warm_sepia" : "natural");
  const [subjRes, leftRes, rightRes, farLeftRes, farRightRes] = await Promise.all([
    prepareSubjectAsset({
      asset: recipe.subject,
      label: `${id}_subject`,
      defaultTone,
      defaultRimColor: highlightColor,
      defaultRimSide: "right",
      mediaDir,
      cutoutsDir,
      baseUrl,
    }),
    prepareSubjectAsset({
      asset: recipe.leftSubject,
      label: `${id}_left`,
      defaultTone,
      defaultRimColor: highlightColor,
      defaultRimSide: "right",
      mediaDir,
      cutoutsDir,
      baseUrl,
    }),
    prepareSubjectAsset({
      asset: recipe.rightSubject,
      label: `${id}_right`,
      defaultTone,
      defaultRimColor: accentColor,
      defaultRimSide: "left",
      mediaDir,
      cutoutsDir,
      baseUrl,
    }),
    prepareSubjectAsset({
      asset: recipe.farLeftSubject,
      label: `${id}_far_left`,
      defaultTone,
      defaultRimColor: highlightColor,
      defaultRimSide: "right",
      mediaDir,
      cutoutsDir,
      baseUrl,
    }),
    prepareSubjectAsset({
      asset: recipe.farRightSubject,
      label: `${id}_far_right`,
      defaultTone,
      defaultRimColor: accentColor,
      defaultRimSide: "left",
      mediaDir,
      cutoutsDir,
      baseUrl,
    }),
  ]);

  // 5. Apply explicit subjectScale to both sides (capped to prevent over-zooming shoulders out of frame!)
  //    AND auto-balance dual portrait head scales mathematically!
  const rawBaseScale = recipe.subjectScale !== undefined ? Number(recipe.subjectScale) : 1;
  const baseScale = Number(Math.max(0.65, Math.min(1.32, Number.isFinite(rawBaseScale) ? rawBaseScale : 1)).toFixed(2));
  let leftScale = recipe.leftScale !== undefined ? Number(Math.max(0.65, Math.min(1.32, Number(recipe.leftScale))).toFixed(2)) : baseScale;
  let rightScale = recipe.rightScale !== undefined ? Number(Math.max(0.65, Math.min(1.32, Number(recipe.rightScale))).toFixed(2)) : baseScale;
  if (
    recipe.leftScale === undefined &&
    recipe.rightScale === undefined &&
    leftRes?.metrics?.isLikelyPortrait &&
    rightRes?.metrics?.isLikelyPortrait
  ) {
    const lHead = leftRes.metrics.headHeightPct;
    const rHead = rightRes.metrics.headHeightPct;
    if (lHead > 0 && rHead > 0) {
      const ratio = lHead / rHead;
      if (ratio > 1.12) {
        leftScale = Number(Math.max(0.7, baseScale * (rHead / lHead)).toFixed(2));
      } else if (ratio < 0.89) {
        rightScale = Number(Math.max(0.7, baseScale * (lHead / rHead)).toFixed(2));
      }
    }
  }

  // 5b. Resolve Mode 1 Free Canvas layers (`template === "free_canvas"`) with full ONNX cutout,
  // auto-bust framing, Clarity, Rim-Light, Color Match, and anti-blind background protection!
  let resolvedFreeLayers: FreeCanvasLayer[] | undefined;
  if (template === "free_canvas") {
    const rawLayers = Array.isArray(recipe.layers) ? recipe.layers : [];
    if (rawLayers.length === 0) {
      throw new Error(
        `En 'template: "free_canvas"' (Modo 1 — Lienzo Libre por Capas desde Cero) debes pasar un arreglo 'layers: [...]' con tus capas (ej. background, subject, headline, logo, glow, arrow).`,
      );
    }

    // First pass: resolve background layer(s) so subjects can color-match against the real backdrop!
    let freeCanvasBgUrl: string | undefined = resolvedBg;
    const pass1: FreeCanvasLayer[] = [];
    for (let i = 0; i < rawLayers.length; i++) {
      const raw = rawLayers[i] as any;
      if (!raw || typeof raw !== "object" || !raw.type) continue;
      const layerId = String(raw.id || `${raw.type}_${i + 1}`).trim();
      if (raw.type === "background") {
        const rawSrc = raw.base64 || raw.src || raw.url;
        if (typeof rawSrc === "string" && rawSrc.trim().toLowerCase().startsWith("ai:")) {
          throw new Error(
            `⛔ PROHIBIDO ELEGIR FONDO A CIEGAS (BLIND_BACKGROUND_FORBIDDEN) en capa '${layerId}' de 'free_canvas'. ` +
              `Usa 'search_ai_backgrounds' (limit: 12) -> 'select_ai_background' con la URL exacta elegida.`,
          );
        }
        const obj = normalizeAssetObj(rawSrc);
        const bgUrl = obj
          ? await importRawImageIfBase64({ asset: obj, label: `${id}_fc_bg_${i + 1}`, mediaDir, baseUrl })
          : undefined;
        if (bgUrl && !freeCanvasBgUrl) freeCanvasBgUrl = bgUrl;
        const { base64: _b, url: _u, removeBg: _r, framing: _f, tone: _t, rimColor: _rc, rimSide: _rs, rimStrength: _rst, ...rest } = raw;
        pass1.push({ ...rest, id: layerId, ...(bgUrl ? { src: bgUrl } : {}) });
      } else {
        pass1.push({ ...raw, id: layerId });
      }
    }

    // Second pass: auto-process subject/logo/product/image layers
    resolvedFreeLayers = [];
    for (let i = 0; i < pass1.length; i++) {
      const raw = pass1[i] as any;
      const layerId = raw.id;
      if (raw.type === "background") {
        resolvedFreeLayers.push(raw);
        continue;
      }
      if (raw.type === "subject") {
        const rawSrc = raw.base64 || raw.src || raw.url;
        const obj = normalizeAssetObj(rawSrc);
        let finalSrc = raw.src;
        if (obj) {
          if (raw.removeBg === false) {
            finalSrc = await importRawImageIfBase64({ asset: obj, label: `${id}_fc_subj_${i + 1}`, mediaDir, baseUrl });
          } else {
            const enhanced = await enhanceSubjectPhoto({
              ...obj,
              fileName: `${id}_fc_${layerId}`,
              removeBg: true,
              framing: raw.framing || "bust",
              clarity: 0.65,
              tone: raw.tone || recipe.tone || "natural",
              matchBackgroundUrl: freeCanvasBgUrl,
              rimColor: raw.rimColor || accentColor || "auto",
              rimSide: raw.rimSide || "both",
              rimStrength: typeof raw.rimStrength === "number" ? raw.rimStrength : 0.38,
              mediaDir,
              cutoutsDir,
              baseUrl,
            });
            finalSrc = enhanced.url;
          }
        }
        const { base64: _b, url: _u, removeBg: _r, framing: _f, tone: _t, rimColor: _rc, rimSide: _rs, rimStrength: _rst, ...clean } = raw;
        resolvedFreeLayers.push({ ...clean, id: layerId, src: finalSrc });
        continue;
      }
      if (raw.type === "logo" || raw.type === "product" || raw.type === "image") {
        const rawSrc = raw.base64 || raw.src || raw.url;
        const obj = normalizeAssetObj(rawSrc);
        let finalSrc = raw.src;
        if (obj) {
          const wantsBgStrip = raw.type === "logo" ? raw.removeBg !== false : raw.removeBg === true;
          finalSrc = wantsBgStrip
            ? await prepareLogoAsset({ asset: obj, mediaDir, cutoutsDir, baseUrl })
            : await importRawImageIfBase64({ asset: obj, label: `${id}_fc_img_${i + 1}`, mediaDir, baseUrl });
        }
        const { base64: _b, url: _u, removeBg: _r, ...clean } = raw;
        resolvedFreeLayers.push({ ...clean, id: layerId, src: finalSrc });
        continue;
      }
      resolvedFreeLayers.push(raw);
    }
  }

  // 5c. Normalize optional extraLayers (resolve base64/remote image srcs cleanly into mediaDir!)
  const normalizedExtraLayers: ExtraDesignLayer[] = [];
  if (Array.isArray(recipe.extraLayers)) {
    for (let i = 0; i < recipe.extraLayers.length; i++) {
      const layer = recipe.extraLayers[i];
      if (!layer || typeof layer !== "object" || !layer.id || !layer.type) continue;
      if (layer.type === "image") {
        const rawSrc = (layer as any).base64 || layer.src;
        const obj = normalizeAssetObj(rawSrc);
        const resolvedSrc = obj
          ? await importRawImageIfBase64({
              asset: obj,
              label: `${id}_extra_${i + 1}`,
              mediaDir,
              baseUrl,
            })
          : layer.src;
        const { base64: _dropB64, ...cleanLayer } = layer as any;
        normalizedExtraLayers.push({ ...cleanLayer, src: resolvedSrc });
      } else {
        normalizedExtraLayers.push({ ...layer });
      }
    }
  }
  const normalizedOverrides: Record<string, LayerTransformOverride> | undefined =
    recipe.layerOverrides && Object.keys(recipe.layerOverrides).length > 0
      ? recipe.layerOverrides
      : undefined;

  const wrapWithLayerStage = (innerJsx: string): string => {
    const propsParts: string[] = [];
    if (normalizedOverrides) {
      propsParts.push(`overrides={${JSON.stringify(normalizedOverrides)}}`);
    }
    if (normalizedExtraLayers.length > 0) {
      propsParts.push(`extraLayers={${JSON.stringify(normalizedExtraLayers)}}`);
    }
    const openTag = propsParts.length > 0 ? `<DesignLayerStage ${propsParts.join(" ")}>` : `<DesignLayerStage>`;
    return `${openTag}\n    ${innerJsx}\n  </DesignLayerStage>`;
  };

  // 6. Emit clean declarative Remotion Studio TSX (single frame OR 3 A/B/C variants!)
  const wantsVariants = Boolean(recipe.variants);
  const primaryBuilt = buildArchetypeJsx({
    template,
    recipe,
    resolvedBg,
    resolvedRightBg,
    resolvedBuilding,
    resolvedSubject: subjRes?.url,
    resolvedLeft: leftRes?.url,
    resolvedRight: rightRes?.url,
    resolvedFarLeft: farLeftRes?.url,
    resolvedFarRight: farRightRes?.url,
    resolvedLogo,
    resolvedProduct,
    resolvedProp,
    resolvedProps,
    resolvedArchivePhoto,
    accentColor,
    highlightColor,
    leftScale,
    rightScale,
    resolvedFreeLayers,
  });

  let tsxCode = "";
  let durationInFrames = 1;
  let variantLabels: string[] = ["Principal"];

  if (wantsVariants) {
    durationInFrames = 3;
    // Variant B: complementary dual/style variation; Variant C: alternative high-contrast accent
    const altTemplate: DesignTemplateId =
      template === "podcast_hero_quote"
        ? "rivalry_dual"
        : template === "rivalry_dual"
          ? "podcast_hero_quote"
          : template === "podcast_faceoff_bold"
            ? "dark_studio_podcast"
            : template === "dark_studio_podcast"
              ? "podcast_faceoff_bold"
              : template === "empire_origin"
                ? "downfall_arrow_logo"
                : template === "concept_diagram_behind"
                  ? "curve_story_grid"
                  : template === "intimate_glow_portrait"
                    ? "mentor_keynote_waves"
                    : template;
    const builtB = buildArchetypeJsx({
      template: altTemplate,
      recipe,
      resolvedBg,
      resolvedRightBg,
      resolvedBuilding,
      resolvedSubject: subjRes?.url,
      resolvedLeft: leftRes?.url,
      resolvedRight: rightRes?.url,
      resolvedFarLeft: farLeftRes?.url,
      resolvedFarRight: farRightRes?.url,
      resolvedLogo,
      resolvedProduct,
      resolvedProp,
      resolvedProps,
      resolvedArchivePhoto,
      accentColor,
      highlightColor,
      leftScale,
      rightScale,
      variantOverride: 1,
    });
    const builtC = buildArchetypeJsx({
      template,
      recipe,
      resolvedBg,
      resolvedRightBg,
      resolvedBuilding,
      resolvedSubject: subjRes?.url,
      resolvedLeft: leftRes?.url,
      resolvedRight: rightRes?.url,
      resolvedFarLeft: farLeftRes?.url,
      resolvedFarRight: farRightRes?.url,
      resolvedLogo,
      resolvedProduct,
      resolvedProp,
      resolvedProps,
      resolvedArchivePhoto,
      accentColor,
      highlightColor,
      leftScale,
      rightScale,
      variantOverride: 2,
    });
    const allImports = Array.from(
      new Set(["DesignLayerStage", ...primaryBuilt.imports, ...builtB.imports, ...builtC.imports]),
    );
    variantLabels = [
      `A · ${template}`,
      altTemplate !== template ? `B · ${altTemplate}` : `B · Limpia`,
      `C · Alto Contraste`,
    ];
    tsxCode = `/* @nexus-design-composer template="${template}" */
import React from "react";
import { useCurrentFrame } from "remotion";
import { ${allImports.join(", ")} } from "../ThumbnailArchetypes";

export const ${id}: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame === 1) {
    return (
      ${wrapWithLayerStage(builtB.jsx)}
    );
  }
  if (frame === 2) {
    return (
      ${wrapWithLayerStage(builtC.jsx)}
    );
  }
  return (
    ${wrapWithLayerStage(primaryBuilt.jsx)}
  );
};

export default ${id};
`;
  } else {
    const singleImports = Array.from(new Set(["DesignLayerStage", ...primaryBuilt.imports]));
    tsxCode = `/* @nexus-design-composer template="${template}" */
import React from "react";
import { ${singleImports.join(", ")} } from "../ThumbnailArchetypes";

export const ${id}: React.FC = () => (
  ${wrapWithLayerStage(primaryBuilt.jsx)}
);

export default ${id};
`;
  }

  // Persist normalized recipe so `refine_design`, `edit_layers`, and `rollback_design` work cleanly!
  const persistedRecipe: ComposeDesignRecipe = {
    ...recipe,
    id,
    width,
    height,
    accentColor,
    highlightColor,
    leftScale,
    rightScale,
    background: resolvedBg ?? recipe.background,
    rightBackground: resolvedRightBg ?? recipe.rightBackground,
    buildingImage: resolvedBuilding ?? recipe.buildingImage,
    subject: subjRes?.url ?? recipe.subject,
    leftSubject: leftRes?.url ?? recipe.leftSubject,
    rightSubject: rightRes?.url ?? recipe.rightSubject,
    farLeftSubject: farLeftRes?.url ?? recipe.farLeftSubject,
    farRightSubject: farRightRes?.url ?? recipe.farRightSubject,
    logo: resolvedLogo ?? recipe.logo,
    productImage: resolvedProduct ?? recipe.productImage,
    propImage: resolvedProp ?? recipe.propImage,
    propImages: resolvedProps ?? recipe.propImages,
    archivePhoto: resolvedArchivePhoto ?? recipe.archivePhoto,
    layerOverrides: normalizedOverrides,
    extraLayers: normalizedExtraLayers.length > 0 ? normalizedExtraLayers : undefined,
    layers: resolvedFreeLayers ?? recipe.layers,
  };
  const recipePath = path.join(designsDir, `${id}.design.json`);
  fs.writeFileSync(recipePath, JSON.stringify(persistedRecipe, null, 2), "utf8");

  // Parse live props descriptor for sub-second Hot-Chromium rendering (0ms re-bundling!)
  const liveDescriptor = !wantsVariants ? parseArchetypeJsxToDescriptor(primaryBuilt.jsx) : null;
  const liveMetaPath = path.join(designsDir, `${id}.live.json`);
  if (liveDescriptor) {
    fs.writeFileSync(
      liveMetaPath,
      JSON.stringify(
        {
          id,
          template,
          width,
          height,
          componentName: liveDescriptor.componentName,
          componentProps: liveDescriptor.componentProps,
          layerOverrides: normalizedOverrides,
          extraLayers: normalizedExtraLayers.length > 0 ? normalizedExtraLayers : undefined,
        },
        null,
        2,
      ),
      "utf8",
    );
  }

  // Save TSX composition cleanly inside custom mutation lock!
  // When using Hot-Chromium Live-Props (`!wantsVariants && liveDescriptor`), we write the exact .tsx & registry
  // for Remotion Studio WITHOUT triggering a slow 12s Rspack rebuild — we reuse the cached bundle (`ensureBundle(false)`)
  // that already contains `LiveDesignStage`!
  const nowIso = new Date().toISOString();
  const fileName = `${id}.tsx`;
  const useHotFastPath = Boolean(!wantsVariants && liveDescriptor);
  let serveUrl: string;
  try {
    serveUrl = await withCustomMutationLock(async () => {
      const snap = snapshotCustomState(projectRoot, fileName);
      try {
        const customDir = getCustomDir(projectRoot);
        fs.mkdirSync(customDir, { recursive: true });
        fs.writeFileSync(path.join(customDir, fileName), tsxCode, "utf-8");
        const existing = readCustomRegistry(projectRoot);
        const prevMeta = existing.find((e) => e.id === id);
        const compMeta: CustomCompositionMeta = {
          id,
          fileName,
          exportName: id,
          width,
          height,
          fps: 30,
          durationInFrames,
          description: `Diseño declarativo Studio (${template}) generado por compose_design`,
          createdAt: prevMeta?.createdAt || nowIso,
          updatedAt: nowIso,
        };
        const nextEntries = [...existing.filter((e) => e.id !== id), compMeta];
        writeCustomRegistryAndIndex(projectRoot, nextEntries);
        return await ensureBundle(!useHotFastPath);
      } catch (bundleErr) {
        restoreCustomState(projectRoot, snap);
        throw bundleErr;
      }
    });
  } catch (err) {
    throw err;
  }
  const tsxSourcePath = path.join(projectRoot, "src", "custom", `${id}.tsx`);

  // 6b. Hard Automated Anti-Bad-Input Quality Gates (runs on BOTH single renders and A/B/C variants!)
  // Ensures bad assets (duplicated images, non-person icons in portrait slots, watermarked/text backgrounds,
  // or stray non-bust framing mismatches) ALWAYS fail technical audit instead of slipping through!
  const PERSON_REQUIRED_TEMPLATES = new Set<DesignTemplateId>([
    "rivalry_dual",
    "empire_origin",
    "monochrome_brand_drama",
    "downfall_arrow_logo",
    "origin_product_vintage",
    "podcast_hero_quote",
    "podcast_faceoff_bold",
    "dark_studio_podcast",
    "editorial_bw_highlight",
    "mentor_keynote_waves",
    "geopolitics_news_split",
    "debate_hero_column",
    "podcast_stacked_bars",
    "narrator_bio_sepia",
    "founder_tragedy_stone",
    "documentary_epic_center",
    "dual_world_empire_hook",
    "concept_diagram_behind",
    "curve_story_grid",
    "brand_history",
  ]);
  const normalizeSlotAssetKey = (raw?: string): string => {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      const u = new URL(trimmed);
      return decodeURIComponent(path.basename(u.pathname)).toLowerCase();
    } catch {
      return decodeURIComponent(path.basename(trimmed.split("?")[0])).toLowerCase();
    }
  };
  const applyAssetIntegrityGates = (audit?: DesignAuditReport) => {
    if (!audit) return;

    // Gate 1: DUPLICATE_ASSET_ACROSS_SLOTS (same file/URL reused across 2+ distinct visual slots!)
    const rawSlotEntries: Array<[string, string | undefined]> = [
      ["background", resolvedBg],
      ["archivePhoto", resolvedArchivePhoto],
      ["buildingImage", resolvedBuilding],
      ["subject", typeof recipe.subject === "string" ? recipe.subject : (recipe.subject as any)?.url || subjRes?.url],
      ["leftSubject", typeof recipe.leftSubject === "string" ? recipe.leftSubject : (recipe.leftSubject as any)?.url || leftRes?.url],
      ["rightSubject", typeof recipe.rightSubject === "string" ? recipe.rightSubject : (recipe.rightSubject as any)?.url || rightRes?.url],
      ["logo", typeof recipe.logo === "string" ? recipe.logo : (recipe.logo as any)?.url || resolvedLogo],
      ["productImage", typeof recipe.productImage === "string" ? recipe.productImage : (recipe.productImage as any)?.url || resolvedProduct],
      ["propImage", typeof recipe.propImage === "string" ? recipe.propImage : (recipe.propImage as any)?.url || resolvedProp],
    ];
    const seenAssets = new Map<string, string>();
    const dupPairs: string[] = [];
    for (const [slotName, val] of rawSlotEntries) {
      const key = normalizeSlotAssetKey(val);
      if (!key) continue;
      const prevSlot = seenAssets.get(key);
      if (prevSlot) {
        dupPairs.push(`${prevSlot} y ${slotName} ("${key}")`);
      } else {
        seenAssets.set(key, slotName);
      }
    }
    if (dupPairs.length > 0) {
      audit.score = Math.max(0, audit.score - 35);
      audit.issues.push({
        code: "DUPLICATE_ASSET_ACROSS_SLOTS",
        severity: "error",
        message: `⛔ INSUMO REPETIDO EN MÚLTIPLES SLOTS: usaste el mismo archivo en ${dupPairs.join("; ")}. Cada slot visual debe tener un activo distinto y específico.`,
        fix: "Descarga un fondo limpio del Banco de Fondos IA ('search_ai_backgrounds'), el logo oficial desde Iconify ('search_vectors' con style:'logos') y una foto real diferente para cada persona o foto histórica.",
      });
    }

    // Gate 1b: EMPIRE_MISSING_DISTINCT_ARCHIVE_PHOTO (empire_origin MUST have its own distinct archival/historical photo in the center frame!)
    if (template === "empire_origin") {
      const effectiveCenterPhoto = resolvedArchivePhoto || resolvedBuilding || resolvedRightBg;
      const bgKey = normalizeSlotAssetKey(resolvedBg);
      const centerKey = normalizeSlotAssetKey(effectiveCenterPhoto);
      if (!centerKey || (bgKey && centerKey === bgKey)) {
        audit.score = Math.max(0, audit.score - 28);
        audit.issues.push({
          code: "EMPIRE_MISSING_DISTINCT_ARCHIVE_PHOTO",
          severity: "error",
          message: "⛔ FALTA FOTO HISTÓRICA DISTINTA EN 'empire_origin': omitiste 'archivePhoto' (o repetiste el mismo fondo), haciendo que el cuadro B&N central muestre exactamente la misma imagen que el fondo.",
          fix: "Descarga una fotografía histórica/documental real distinta (ej. oficinas originales, equipo fundador o versión antigua del producto) y pásala en 'archivePhoto' dentro de 'compose_design' / 'refine_design'.",
        });
      }
    }

    // Gate 2: SUBJECT_NOT_PORTRAIT_IN_PERSON_SLOT (non-person icon/phone/object shoved into a human portrait slot!)
    // Refined so real humans gesturing/raising a hand do NOT trigger false positives while icons/logos/phones ALWAYS fail.
    if (PERSON_REQUIRED_TEMPLATES.has(template)) {
      const nonPersonSlotRe = /(logo|icon|badge|vector|symbol|phone|product|brand|vec_|wa_icon)/i;
      const portraitChecks: Array<[string, PortraitSilhouetteMetrics | undefined, string | undefined]> = [
        ["subject", subjRes?.metrics, typeof recipe.subject === "string" ? recipe.subject : (recipe.subject as any)?.url || subjRes?.url],
        ["leftSubject", leftRes?.metrics, typeof recipe.leftSubject === "string" ? recipe.leftSubject : (recipe.leftSubject as any)?.url || leftRes?.url],
        ["rightSubject", rightRes?.metrics, typeof recipe.rightSubject === "string" ? recipe.rightSubject : (recipe.rightSubject as any)?.url || rightRes?.url],
      ];
      for (const [slotName, m, slotUrl] of portraitChecks) {
        if (!m) continue;
        const looksLikeIconByName = Boolean(slotUrl && nonPersonSlotRe.test(slotUrl));
        const topWidthRatio = m.headPeakW / Math.max(1, m.width);
        const looksLikeBoxOrIconShape =
          m.aspectRatio >= 0.90 &&
          m.aspectRatio <= 1.12 &&
          topWidthRatio >= 0.78 &&
          m.shoulderExpansion < 1.12 &&
          m.bottomWidthRatio < 1.08;
        if (looksLikeIconByName || (!m.isLikelyPortrait && !m.isFloatingHeadNoShoulders && looksLikeBoxOrIconShape)) {
          audit.score = Math.max(0, audit.score - 32);
          audit.issues.push({
            code: "SUBJECT_NOT_PORTRAIT_IN_PERSON_SLOT",
            severity: "error",
            message: `⛔ INSUMO INCORRECTO EN SLOT DE PERSONA ('${slotName}'): la imagen colocada en la plantilla '${template}' parece un ícono, logo u objeto cuadrado en lugar de un retrato humano real.`,
            fix: "Busca una fotografía REAL de la persona protagonista con 'search_web_images' (o 'source: \"web\"') en plano busto limpio (sin botellas ni objetos delante), procésala con 'enhance_subject' y reemplaza ese slot.",
          });
        }
      }
    }

    // Gate 3: SUSPECT_WATERMARK_OR_TEXT_BG (background URL/filename looks like a watermarked stock or text-cluttered wallpaper!)
    const bgSuspectRe = /(magnific|freepik|shutterstock|getty|alamy|istock|dreamstime|123rf|vecteezy|watermark|mockup|message[_ -]?bubbles|text[_ -]?bubbles|pattern[_ -]?wall|canva|template[_ -]?preview)/i;
    for (const [bgSlot, bgUrl] of [
      ["background", resolvedBg],
      ["rightBackground", resolvedRightBg],
      ["archivePhoto", resolvedArchivePhoto],
    ] as Array<[string, string | undefined]>) {
      if (!bgUrl) continue;
      if (isWatermarkedDomain(bgUrl) || bgSuspectRe.test(bgUrl)) {
        audit.score = Math.max(0, audit.score - 30);
        audit.issues.push({
          code: "SUSPECT_WATERMARK_OR_TEXT_BG",
          severity: "error",
          message: `⛔ FONDO CON POSIBLE MARCA DE AGUA O TEXTO PARÁSITO en '${bgSlot}' ("${normalizeSlotAssetKey(bgUrl)}").`,
          fix: "OBLIGATORIO: reemplaza este fondo usando el Banco de Fondos IA calibrado ('search_ai_backgrounds' -> 'select_ai_background'), que garantiza 0 % marcas de agua, 0 % texto basura e iluminación cinematográfica de estudio.",
        });
      }
    }

    // Recompute pass/grade cleanly after hard gates!
    const hasError = audit.issues.some((i) => i.severity === "error");
    audit.pass = !hasError && audit.score >= 76;
    audit.grade =
      audit.score >= 92 ? "S" : audit.score >= 84 ? "A" : audit.score >= 74 ? "B" : audit.score >= 60 ? "C" : "F";
  };

  // Helper: record version history snapshot for safe `rollback_design`
  const recordHistorySnapshot = (score: number, renderUrl?: string, note = "compose_design"): number => {
    const histPath = path.join(designsDir, `${id}.history.json`);
    let history: DesignVersionSnapshot[] = [];
    if (fs.existsSync(histPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(histPath, "utf8"));
        if (Array.isArray(parsed)) history = parsed;
      } catch {
        history = [];
      }
    }
    const nextVersion = history.length > 0 ? (history[history.length - 1].version || history.length) + 1 : 1;
    history.push({
      version: nextVersion,
      timestamp: new Date().toISOString(),
      note,
      score,
      renderUrl,
      recipe: persistedRecipe,
    });
    if (history.length > 10) {
      history = history.slice(history.length - 10);
    }
    fs.writeFileSync(histPath, JSON.stringify(history, null, 2), "utf8");
    return nextVersion;
  };

  // Helper: run Real Spatial Layer Inspection & build Dynamic Real Layer X-Ray Blueprint (falls back to static X-Ray if needed)
  const buildRealSpatialXRay = async (renderedDiskPath: string, audit: DesignAuditReport): Promise<{
    xRayUrl: string;
    xrayBase64: string;
    xrayWidth: number;
    xrayHeight: number;
    spatial?: SpatialLayerInspectionResult;
  }> => {
    const xrayName = `${id}_xray_${Date.now()}.jpg`;
    const xrayPath = path.join(designsDir, xrayName);
    const xRayUrl = `${baseUrl}/media/designs/${encodeURIComponent(xrayName)}`;
    try {
      const spatial = await inspectDesignLayers({
        serveUrl,
        compositionId: id,
        frame: 0,
        mediaDir,
        renderedImagePath: renderedDiskPath,
        outXrayPath: xrayPath,
        baseUrl,
      });
      if (spatial.xrayImagePath && fs.existsSync(spatial.xrayImagePath)) {
        const resizedBuf = await sharp(spatial.xrayImagePath)
          .resize({ width: 1024, withoutEnlargement: true })
          .jpeg({ quality: 86, mozjpeg: true })
          .toBuffer();
        const meta = await sharp(resizedBuf).metadata();
        spatial.xrayImageUrl = xRayUrl;
        return {
          xRayUrl,
          xrayBase64: `data:image/jpeg;base64,${resizedBuf.toString("base64")}`,
          xrayWidth: meta.width || 1024,
          xrayHeight: meta.height || 576,
          spatial,
        };
      }
    } catch {
      // Fall back cleanly to legacy template X-Ray sheet
    }
    const fallback = await buildDesignXRaySheet({
      imagePath: renderedDiskPath,
      outPath: xrayPath,
      template,
      audit,
      leftHeadPct: leftRes?.metrics?.headHeightPct,
      rightHeadPct: rightRes?.metrics?.headHeightPct,
    });
    return {
      xRayUrl,
      xrayBase64: fallback.base64,
      xrayWidth: fallback.width,
      xrayHeight: fallback.height,
    };
  };

  const spatialRefinementHint = `Puedes inspeccionar capas reales con 'inspect_layers' ({ "designId": "${id}" }), mover/escalar/voltear/iluminar/reordenar capas o trazar flechas con 'edit_layers' ({ "designId": "${id}", "layerUpdates": {...}, "semanticActions": [...] }), revertir cambios con 'rollback_design' ({ "designId": "${id}" }) o cambiar textos/activos con 'refine_design'.`;

  // 7. Render single design OR 3 A/B/C YouTube Feed Simulator variants
  if (wantsVariants) {
    const varRes = await renderThumbnailVariants({
      serveUrl,
      compositionId: id,
      tsxSourcePath,
      frames: [0, 1, 2],
      variantLabels,
      imageFormat: recipe.imageFormat === "jpeg" ? "jpeg" : "png",
      filePrefix: id,
      returnBase64: true,
      designsDir,
      baseUrl,
    });
    if (Array.isArray(varRes.designAudits)) {
      for (const da of varRes.designAudits) applyAssetIntegrityGates(da);
    }

    const primaryVariant = varRes.variants[0];
    const primaryAudit = varRes.designAudits?.[0];
    let xRayUrl: string | undefined;
    let spatial: SpatialLayerInspectionResult | undefined;
    if (primaryVariant && primaryAudit) {
      const xrayRes = await buildRealSpatialXRay(path.join(designsDir, primaryVariant.fileName), primaryAudit);
      xRayUrl = xrayRes.xRayUrl;
      spatial = xrayRes.spatial;
      varRes.stills.push({
        label: `Diseño gráfico — Rayos X de Capas Reales (Variante A · ${primaryAudit.score}/100)`,
        compositionId: id,
        width: xrayRes.xrayWidth,
        height: xrayRes.xrayHeight,
        imageFormat: "jpeg",
        downloadUrl: xRayUrl,
        base64: xrayRes.xrayBase64,
      });
    }
    const version = recordHistorySnapshot(primaryAudit?.score ?? 80, primaryVariant?.downloadUrl, `variants:${template}`);

    return {
      ...varRes,
      kind: "composed_design_variants",
      designId: id,
      template,
      version,
      xRayUrl,
      spatialLayers: spatial
        ? {
            passedSpatialCheck: spatial.passedSpatialCheck,
            errorCount: spatial.errorCount,
            warningCount: spatial.warningCount,
            layers: spatial.layers.map((l) => ({
              id: l.id,
              kind: l.kind,
              zIndex: l.zIndex,
              visible: l.visible,
              visibleBox: l.visibleBox,
              eyeLineY: l.landmarks?.eyeLineY,
              textPreview: l.textPreview,
            })),
            overlaps: spatial.overlaps,
            freeZones: spatial.freeZones,
            summaryText: spatial.summaryText,
          }
        : undefined,
      appliedPalette: { accentColor, highlightColor },
      portraitMetrics: {
        subject: subjRes?.metrics ? { headHeightPct: subjRes.metrics.headHeightPct, shouldersHeightPct: subjRes.metrics.shouldersHeightPct, hasVisibleShoulders: subjRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: subjRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: subjRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: subjRes.metrics.rightEdgeClippedPct, eyeLinePct: subjRes.metrics.eyeLinePct, scaleApplied: baseScale } : undefined,
        left: leftRes?.metrics ? { headHeightPct: leftRes.metrics.headHeightPct, shouldersHeightPct: leftRes.metrics.shouldersHeightPct, hasVisibleShoulders: leftRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: leftRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: leftRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: leftRes.metrics.rightEdgeClippedPct, eyeLinePct: leftRes.metrics.eyeLinePct, scaleApplied: leftScale } : undefined,
        right: rightRes?.metrics ? { headHeightPct: rightRes.metrics.headHeightPct, shouldersHeightPct: rightRes.metrics.shouldersHeightPct, hasVisibleShoulders: rightRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: rightRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: rightRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: rightRes.metrics.rightEdgeClippedPct, eyeLinePct: rightRes.metrics.eyeLinePct, scaleApplied: rightScale } : undefined,
      },
      howToRefine: spatialRefinementHint,
    };
  }

  // 7b. SUB-SECOND HOT-CHROMIUM LIVE-PROPS FAST-PATH (< 1s, 0ms re-bundling, 100% pixel-identical!)
  if (useHotFastPath && liveDescriptor) {
    try {
      const stamp = Date.now();
      const rand = Math.random().toString(16).slice(2, 6);
      const outFileName = `${id}_${stamp}_${rand}.png`;
      const outPngPath = path.join(designsDir, outFileName);
      const xrayName = `${id}_xray_${stamp}.jpg`;
      const xrayPath = path.join(designsDir, xrayName);

      const hotRes = await renderLiveDesignFast({
        serveUrl,
        compositionId: id,
        componentName: liveDescriptor.componentName,
        componentProps: liveDescriptor.componentProps,
        layerOverrides: normalizedOverrides,
        extraLayers: normalizedExtraLayers.length > 0 ? normalizedExtraLayers : undefined,
        width,
        height,
        outPngPath,
        outXrayPath: xrayPath,
        mediaDir,
        baseUrl,
      });

      const designAudit = await auditDesignImage({
        imagePath: outPngPath,
        tsxSourcePath,
        isThumbnail: Math.abs(width / Math.max(1, height) - 16 / 9) < 0.12,
      });
      applyAssetIntegrityGates(designAudit);

      const downloadUrl = `${baseUrl}/media/designs/${encodeURIComponent(outFileName)}`;
      const xRayUrl = `${baseUrl}/media/designs/${encodeURIComponent(xrayName)}`;
      const stat = fs.statSync(outPngPath);

      const mainPreviewBuf = await sharp(outPngPath)
        .resize({ width: 1280, withoutEnlargement: true })
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer();
      const xrayPreviewBuf = fs.existsSync(xrayPath)
        ? await sharp(xrayPath)
            .resize({ width: 1024, withoutEnlargement: true })
            .jpeg({ quality: 86, mozjpeg: true })
            .toBuffer()
        : null;
      const xrayMeta = xrayPreviewBuf ? await sharp(xrayPreviewBuf).metadata() : null;

      const stills: Array<Record<string, unknown>> = [
        {
          label: `Diseño gráfico "${id}" (${width}×${height} PNG · Live ${hotRes.elapsedMs}ms)`,
          compositionId: id,
          frame: 0,
          width,
          height,
          imageFormat: "png",
          downloadUrl,
          base64: `data:image/jpeg;base64,${mainPreviewBuf.toString("base64")}`,
        },
      ];
      if (xrayPreviewBuf) {
        stills.push({
          label: `Diseño gráfico — Rayos X de Capas Reales ("${id}" · ${designAudit.score}/100)`,
          compositionId: id,
          width: xrayMeta?.width || 1024,
          height: xrayMeta?.height || 576,
          imageFormat: "jpeg",
          downloadUrl: xRayUrl,
          base64: `data:image/jpeg;base64,${xrayPreviewBuf.toString("base64")}`,
        });
      }

      const version = recordHistorySnapshot(designAudit.score, downloadUrl, `hot:${template}`);
      const spatial = hotRes.spatial;
      return {
        ok: true,
        kind: "composed_design",
        renderMode: "hot_live",
        renderElapsedMs: hotRes.elapsedMs,
        designId: id,
        compositionId: id,
        template,
        version,
        width,
        height,
        imageFormat: "png",
        fileSizeBytes: stat.size,
        fileName: outFileName,
        downloadUrl,
        xRayUrl,
        studioUrl: `${baseUrl.replace(/\/$/, "")}/studio/${encodeURIComponent(id)}`,
        stills,
        designAudit,
        spatialLayers: {
          passedSpatialCheck: spatial.passedSpatialCheck,
          errorCount: spatial.errorCount,
          warningCount: spatial.warningCount,
          layers: spatial.layers.map((l) => ({
            id: l.id,
            kind: l.kind,
            zIndex: l.zIndex,
            visible: l.visible,
            visibleBox: l.visibleBox,
            eyeLineY: l.landmarks?.eyeLineY,
            textPreview: l.textPreview,
          })),
          overlaps: spatial.overlaps,
          freeZones: spatial.freeZones,
          summaryText: spatial.summaryText,
        },
        appliedPalette: { accentColor, highlightColor },
        portraitMetrics: {
          subject: subjRes?.metrics ? { headHeightPct: subjRes.metrics.headHeightPct, shouldersHeightPct: subjRes.metrics.shouldersHeightPct, hasVisibleShoulders: subjRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: subjRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: subjRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: subjRes.metrics.rightEdgeClippedPct, eyeLinePct: subjRes.metrics.eyeLinePct, scaleApplied: baseScale } : undefined,
          left: leftRes?.metrics ? { headHeightPct: leftRes.metrics.headHeightPct, shouldersHeightPct: leftRes.metrics.shouldersHeightPct, hasVisibleShoulders: leftRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: leftRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: leftRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: leftRes.metrics.rightEdgeClippedPct, eyeLinePct: leftRes.metrics.eyeLinePct, scaleApplied: leftScale } : undefined,
          right: rightRes?.metrics ? { headHeightPct: rightRes.metrics.headHeightPct, shouldersHeightPct: rightRes.metrics.shouldersHeightPct, hasVisibleShoulders: rightRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: rightRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: rightRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: rightRes.metrics.rightEdgeClippedPct, eyeLinePct: rightRes.metrics.eyeLinePct, scaleApplied: rightScale } : undefined,
        },
        howToRefine: spatialRefinementHint,
      };
    } catch (hotErr) {
      console.warn(`[composeDesign] Hot-Chromium fast-path fallback to classic bundle render:`, hotErr instanceof Error ? hotErr.message : hotErr);
      serveUrl = await ensureBundle(true);
    }
  }

  const singleRes = await renderGraphicDesign({
    serveUrl,
    compositionId: id,
    tsxSourcePath,
    imageFormat: recipe.imageFormat || "png",
    preset: "youtube_thumbnail",
    thumbnailLegibilityCheck: true,
    returnBase64: true,
    runDomAudit: true,
    includeXRaySheet: false,
    designsDir,
    baseUrl,
  });
  applyAssetIntegrityGates(singleRes.designAudit);

  const renderedDiskPath = path.join(designsDir, singleRes.fileName);
  const xrayRes = await buildRealSpatialXRay(renderedDiskPath, singleRes.designAudit);
  const xRayUrl = xrayRes.xRayUrl;
  const spatial = xrayRes.spatial;
  singleRes.stills.push({
    label: `Diseño gráfico — Rayos X de Capas Reales ("${id}" · ${singleRes.designAudit.score}/100)`,
    compositionId: id,
    width: xrayRes.xrayWidth,
    height: xrayRes.xrayHeight,
    imageFormat: "jpeg",
    downloadUrl: xRayUrl,
    base64: xrayRes.xrayBase64,
  });
  const version = recordHistorySnapshot(singleRes.designAudit.score, singleRes.downloadUrl, `render:${template}`);

  return {
    ...singleRes,
    kind: "composed_design",
    designId: id,
    template,
    version,
    xRayUrl,
    spatialLayers: spatial
      ? {
          passedSpatialCheck: spatial.passedSpatialCheck,
          errorCount: spatial.errorCount,
          warningCount: spatial.warningCount,
          layers: spatial.layers.map((l) => ({
            id: l.id,
            kind: l.kind,
            zIndex: l.zIndex,
            visible: l.visible,
            visibleBox: l.visibleBox,
            eyeLineY: l.landmarks?.eyeLineY,
            textPreview: l.textPreview,
          })),
          overlaps: spatial.overlaps,
          freeZones: spatial.freeZones,
          summaryText: spatial.summaryText,
        }
      : undefined,
    appliedPalette: { accentColor, highlightColor },
    portraitMetrics: {
      subject: subjRes?.metrics ? { headHeightPct: subjRes.metrics.headHeightPct, shouldersHeightPct: subjRes.metrics.shouldersHeightPct, hasVisibleShoulders: subjRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: subjRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: subjRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: subjRes.metrics.rightEdgeClippedPct, eyeLinePct: subjRes.metrics.eyeLinePct, scaleApplied: baseScale } : undefined,
      left: leftRes?.metrics ? { headHeightPct: leftRes.metrics.headHeightPct, shouldersHeightPct: leftRes.metrics.shouldersHeightPct, hasVisibleShoulders: leftRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: leftRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: leftRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: leftRes.metrics.rightEdgeClippedPct, eyeLinePct: leftRes.metrics.eyeLinePct, scaleApplied: leftScale } : undefined,
      right: rightRes?.metrics ? { headHeightPct: rightRes.metrics.headHeightPct, shouldersHeightPct: rightRes.metrics.shouldersHeightPct, hasVisibleShoulders: rightRes.metrics.hasVisibleShoulders, hasCleanShoulderEdges: rightRes.metrics.hasCleanShoulderEdges, leftEdgeClippedPct: rightRes.metrics.leftEdgeClippedPct, rightEdgeClippedPct: rightRes.metrics.rightEdgeClippedPct, eyeLinePct: rightRes.metrics.eyeLinePct, scaleApplied: rightScale } : undefined,
    },
    howToRefine: spatialRefinementHint,
  };
}

export interface DesignVersionSnapshot {
  version: number;
  timestamp: string;
  note: string;
  score: number;
  renderUrl?: string;
  recipe: ComposeDesignRecipe;
}

export interface SemanticLayerAction {
  type:
    | "align_eye_lines"
    | "fix_overlaps"
    | "put_text_behind_subject"
    | "put_text_in_front"
    | "connect_arrow";
  fromLayer?: string;
  toLayer?: string;
  arrowId?: string;
  color?: string;
  strokeWidth?: number;
  curveBend?: number;
  textLayer?: string;
  subjectLayer?: string;
}

/**
 * Semantic Creative Director refinement on an existing composed design (ZERO CSS editing!).
 */
export async function refineDesign(params: {
  designId: string;
  changes: Partial<ComposeDesignRecipe> & { swapSubjects?: boolean };
  projectRoot: string;
  mediaDir: string;
  cutoutsDir: string;
  designsDir: string;
  baseUrl: string;
  ensureBundle: (force?: boolean) => Promise<string>;
}) {
  const id = sanitizeId(params.designId);
  const recipePath = path.join(params.designsDir, `${id}.design.json`);
  if (!fs.existsSync(recipePath)) {
    throw new Error(
      `No se encontró la receta declarativa '${id}.design.json'. Crea primero el diseño con 'compose_design' antes de usar 'refine_design'.`,
    );
  }

  const prev: ComposeDesignRecipe = JSON.parse(fs.readFileSync(recipePath, "utf8"));
  const { swapSubjects, ...rawUpdates } = params.changes || {};
  const fieldUpdates: Partial<ComposeDesignRecipe> = { ...rawUpdates };

  // Propagate subjectScale (or zoom) to BOTH leftScale and rightScale unless side-specific scales were sent in this refine call!
  const anyChanges = rawUpdates as Record<string, unknown>;
  const requestedUnifiedScale =
    fieldUpdates.subjectScale !== undefined
      ? Number(fieldUpdates.subjectScale)
      : anyChanges.zoom !== undefined
        ? Number(anyChanges.zoom)
        : undefined;
  if (requestedUnifiedScale !== undefined && Number.isFinite(requestedUnifiedScale)) {
    fieldUpdates.subjectScale = requestedUnifiedScale;
    if (fieldUpdates.leftScale === undefined) fieldUpdates.leftScale = requestedUnifiedScale;
    if (fieldUpdates.rightScale === undefined) fieldUpdates.rightScale = requestedUnifiedScale;
  }

  // Targeted refinements default to a single clean final render unless caller explicitly asks for variants: true!
  const nextVariants =
    fieldUpdates.variants !== undefined ? Boolean(fieldUpdates.variants) : false;

  const merged: ComposeDesignRecipe = {
    ...prev,
    ...fieldUpdates,
    variants: nextVariants,
    id,
  };

  if (swapSubjects) {
    const oldL = merged.leftSubject;
    const oldR = merged.rightSubject;
    merged.leftSubject = oldR;
    merged.rightSubject = oldL;
    const oldLs = merged.leftScale;
    merged.leftScale = merged.rightScale;
    merged.rightScale = oldLs;
  }

  return composeDesign({
    recipe: merged,
    projectRoot: params.projectRoot,
    mediaDir: params.mediaDir,
    cutoutsDir: params.cutoutsDir,
    designsDir: params.designsDir,
    baseUrl: params.baseUrl,
    ensureBundle: params.ensureBundle,
  });
}

/**
 * Direct Layer Manipulation + Semantic Spatial Solvers (`edit_layers`):
 * Move/scale/flip/rotate/re-order/re-light ANY layer by ID, add/remove extra layers
 * (images, text badges, radial glows, curved arrows), or run semantic solvers
 * (`align_eye_lines`, `fix_overlaps`, `put_text_behind_subject`, `put_text_in_front`, `connect_arrow`)
 * computed from live 1:1 Chromium + Sharp visible-pixel measurements!
 */
export async function editDesignLayers(params: {
  designId: string;
  layerUpdates?: Record<string, LayerTransformOverride | null>;
  semanticActions?: SemanticLayerAction[];
  addLayers?: ExtraDesignLayer[];
  removeExtraLayers?: string[];
  resetAllOverrides?: boolean;
  projectRoot: string;
  mediaDir: string;
  cutoutsDir: string;
  designsDir: string;
  baseUrl: string;
  ensureBundle: (force?: boolean) => Promise<string>;
}) {
  const id = sanitizeId(params.designId);
  const recipePath = path.join(params.designsDir, `${id}.design.json`);
  if (!fs.existsSync(recipePath)) {
    throw new Error(
      `No se encontró la receta '${id}.design.json'. Primero genera el diseño con 'compose_design' antes de usar 'edit_layers'.`,
    );
  }

  const prev: ComposeDesignRecipe = JSON.parse(fs.readFileSync(recipePath, "utf8"));
  const nextOverrides: Record<string, LayerTransformOverride> = params.resetAllOverrides
    ? {}
    : { ...(prev.layerOverrides || {}) };
  let nextExtraLayers: ExtraDesignLayer[] = Array.isArray(prev.extraLayers)
    ? prev.extraLayers.map((l) => ({ ...l }))
    : [];

  const appliedActions: string[] = [];

  // 1. Apply semantic spatial solvers first using REAL live Hot-Chromium+Sharp layer boxes (~350ms!)
  const actions = Array.isArray(params.semanticActions) ? params.semanticActions : [];
  if (actions.length > 0) {
    const serveUrl = await params.ensureBundle(false);
    const inspection = await inspectDesignLayersFast({
      serveUrl,
      designId: id,
      designsDir: params.designsDir,
      mediaDir: params.mediaDir,
      baseUrl: params.baseUrl,
    });

    const mergeOverride = (layerId: string, patch: Partial<LayerTransformOverride>, additiveDelta = false) => {
      const cur = nextOverrides[layerId] || {};
      const next: LayerTransformOverride = { ...cur, ...patch };
      if (additiveDelta) {
        if (typeof patch.dx === "number") next.dx = Math.round((cur.dx || 0) + patch.dx);
        if (typeof patch.dy === "number") next.dy = Math.round((cur.dy || 0) + patch.dy);
      }
      nextOverrides[layerId] = next;
    };

    for (const act of actions) {
      if (!act || !act.type) continue;

      if (act.type === "align_eye_lines") {
        const subjects = inspection.layers.filter((l) => l.visible && l.kind === "subject" && l.landmarks);
        if (subjects.length >= 2) {
          const avgEyeY = Math.round(
            subjects.reduce((acc, s) => acc + (s.landmarks?.eyeLineY ?? 260), 0) / subjects.length,
          );
          for (const s of subjects) {
            const deltaY = Math.max(-110, Math.min(110, avgEyeY - s.landmarks!.eyeLineY));
            if (Math.abs(deltaY) >= 4) {
              mergeOverride(s.id, { dy: deltaY }, true);
              appliedActions.push(`align_eye_lines: ${s.id} dy=${deltaY >= 0 ? "+" : ""}${deltaY}px (meta y=${avgEyeY})`);
            }
          }
        }
      } else if (act.type === "fix_overlaps") {
        for (const ov of inspection.overlaps) {
          if (ov.severity === "info" || !ov.suggestedFix) continue;
          const fix = ov.suggestedFix;
          if (fix.semanticAction === "align_eye_lines") continue;
          const patch: Partial<LayerTransformOverride> = {};
          if (typeof fix.dx === "number" && fix.dx !== 0) patch.dx = Math.max(-180, Math.min(180, fix.dx));
          if (typeof fix.dy === "number" && fix.dy !== 0) patch.dy = Math.max(-160, Math.min(160, fix.dy));
          if (typeof fix.zIndex === "number") patch.zIndex = fix.zIndex;
          if (Object.keys(patch).length > 0) {
            mergeOverride(fix.targetLayer, patch, true);
            appliedActions.push(`fix_overlaps (${ov.type}): ${fix.targetLayer} ${JSON.stringify(patch)}`);
          }
        }
      } else if (act.type === "put_text_behind_subject") {
        const textId =
          act.textLayer || inspection.layers.find((l) => l.kind === "headline")?.id || "headline";
        const subjLayers = act.subjectLayer
          ? inspection.layers.filter((l) => l.id === act.subjectLayer)
          : inspection.layers.filter((l) => l.kind === "subject");
        const targetTextZ = 4;
        const targetSubjZ = 10;
        mergeOverride(textId, { zIndex: targetTextZ });
        for (const s of subjLayers) {
          mergeOverride(s.id, { zIndex: Math.max(targetSubjZ, s.zIndex) });
        }
        appliedActions.push(`put_text_behind_subject: ${textId} (z:${targetTextZ}) detrás de sujetos (z:${targetSubjZ})`);
      } else if (act.type === "put_text_in_front") {
        const textId =
          act.textLayer || inspection.layers.find((l) => l.kind === "headline")?.id || "headline";
        const maxZ = inspection.layers.reduce((m, l) => Math.max(m, l.zIndex), 10);
        mergeOverride(textId, { zIndex: Math.max(25, maxZ + 6) });
        appliedActions.push(`put_text_in_front: ${textId} -> z:${Math.max(25, maxZ + 6)}`);
      } else if (act.type === "connect_arrow" && act.fromLayer && act.toLayer) {
        const fromL = inspection.layers.find((l) => l.id === act.fromLayer);
        const toL = inspection.layers.find((l) => l.id === act.toLayer);
        if (fromL && toL) {
          const fb = fromL.visibleBox;
          const tb = toL.visibleBox;
          const fcx = fb.x + fb.w / 2;
          const fcy = fb.y + fb.h / 2;
          const tcx = tb.x + tb.w / 2;
          const tcy = tb.y + tb.h / 2;
          const horizDominant = Math.abs(tcx - fcx) >= Math.abs(tcy - fcy);
          let fromX: number;
          let fromY: number;
          let toX: number;
          let toY: number;
          if (horizDominant) {
            const goingRight = tcx >= fcx;
            fromX = goingRight ? fb.x + fb.w + 14 : fb.x - 14;
            fromY = Math.round(fb.y + fb.h * 0.42);
            toX = goingRight ? tb.x - 14 : tb.x + tb.w + 14;
            toY = Math.round(tb.y + tb.h * 0.42);
          } else {
            const goingDown = tcy >= fcy;
            fromX = Math.round(fcx);
            fromY = goingDown ? fb.y + fb.h + 14 : fb.y - 14;
            toX = Math.round(tcx);
            toY = goingDown ? tb.y - 14 : tb.y + tb.h + 14;
          }
          const arrowId = (act.arrowId || `arrow_${fromL.id}_to_${toL.id}`).replace(/[^a-zA-Z0-9_-]/g, "_");
          const arrowLayer: ExtraDesignLayer = {
            id: arrowId,
            type: "arrow",
            fromX: Math.max(20, Math.min(1260, Math.round(fromX))),
            fromY: Math.max(20, Math.min(700, Math.round(fromY))),
            toX: Math.max(20, Math.min(1260, Math.round(toX))),
            toY: Math.max(20, Math.min(700, Math.round(toY))),
            color: act.color || "#ef233c",
            strokeWidth: act.strokeWidth ?? 10,
            curveBend: act.curveBend ?? -58,
            zIndex: 28,
          };
          nextExtraLayers = [...nextExtraLayers.filter((l) => l.id !== arrowId), arrowLayer];
          appliedActions.push(
            `connect_arrow (${arrowId}): (${arrowLayer.fromX},${arrowLayer.fromY}) -> (${arrowLayer.toX},${arrowLayer.toY})`,
          );
        }
      }
    }
  }

  // 2. Apply explicit per-layer overrides (`null` resets that layer!)
  if (params.layerUpdates && typeof params.layerUpdates === "object") {
    for (const [layerId, ov] of Object.entries(params.layerUpdates)) {
      const cleanId = layerId.trim();
      if (!cleanId) continue;
      if (ov === null) {
        delete nextOverrides[cleanId];
        appliedActions.push(`reset layer "${cleanId}"`);
      } else if (typeof ov === "object") {
        nextOverrides[cleanId] = { ...(nextOverrides[cleanId] || {}), ...ov };
        appliedActions.push(`update "${cleanId}": ${JSON.stringify(ov)}`);
      }
    }
  }

  // 3. Remove extra layers by id (or "*" to clear all)
  if (Array.isArray(params.removeExtraLayers) && params.removeExtraLayers.length > 0) {
    if (params.removeExtraLayers.includes("*")) {
      nextExtraLayers = [];
      appliedActions.push("cleared all extraLayers");
    } else {
      const toRemove = new Set(params.removeExtraLayers);
      nextExtraLayers = nextExtraLayers.filter((l) => !toRemove.has(l.id));
      appliedActions.push(`removed extraLayers: ${params.removeExtraLayers.join(", ")}`);
    }
  }

  // 4. Add/upsert extra layers (resolve any base64/remote image srcs cleanly into mediaDir!)
  if (Array.isArray(params.addLayers) && params.addLayers.length > 0) {
    for (let i = 0; i < params.addLayers.length; i++) {
      const rawLayer = params.addLayers[i] as any;
      if (!rawLayer || typeof rawLayer !== "object" || !rawLayer.type) continue;
      const layerId = String(rawLayer.id || `extra_${rawLayer.type}_${Date.now().toString().slice(-4)}`).trim();
      if (rawLayer.type === "image") {
        const rawSrc = rawLayer.base64 || rawLayer.src;
        const obj = normalizeAssetObj(rawSrc);
        const resolvedSrc = obj
          ? await importRawImageIfBase64({
              asset: obj,
              label: `${id}_extra_${i + 1}`,
              mediaDir: params.mediaDir,
              baseUrl: params.baseUrl,
            })
          : rawLayer.src;
        const { base64: _dropB64, ...cleanLayer } = rawLayer;
        nextExtraLayers = [...nextExtraLayers.filter((l) => l.id !== layerId), { ...cleanLayer, id: layerId, src: resolvedSrc }];
      } else {
        const layerCopy: ExtraDesignLayer = { ...rawLayer, id: layerId };
        nextExtraLayers = [...nextExtraLayers.filter((l) => l.id !== layerId), layerCopy];
      }
      appliedActions.push(`upsert extraLayer "${layerId}" (${rawLayer.type})`);
    }
  }

  const merged: ComposeDesignRecipe = {
    ...prev,
    id,
    variants: false,
    layerOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
    extraLayers: nextExtraLayers.length > 0 ? nextExtraLayers : undefined,
  };

  // ULTRA-FAST HOT-CHROMIUM PATH (< 0.8s): reuse cached enhanced assets in `<id>.live.json`,
  // skipping portrait re-processing AND Rspack re-bundling completely!
  const liveMetaPath = path.join(params.designsDir, `${id}.live.json`);
  if (fs.existsSync(liveMetaPath)) {
    try {
      const liveMeta = JSON.parse(fs.readFileSync(liveMetaPath, "utf8"));
      if (liveMeta?.componentName && liveMeta?.componentProps) {
        const serveUrl = await params.ensureBundle(false);
        const width = liveMeta.width || prev.width || 1280;
        const height = liveMeta.height || prev.height || 720;
        const stamp = Date.now();
        const rand = Math.random().toString(16).slice(2, 6);
        const outFileName = `${id}_${stamp}_${rand}.png`;
        const outPngPath = path.join(params.designsDir, outFileName);
        const xrayName = `${id}_xray_${stamp}.jpg`;
        const xrayPath = path.join(params.designsDir, xrayName);

        const hotRes = await renderLiveDesignFast({
          serveUrl,
          compositionId: id,
          componentName: liveMeta.componentName,
          componentProps: liveMeta.componentProps,
          layerOverrides: merged.layerOverrides,
          extraLayers: merged.extraLayers,
          width,
          height,
          outPngPath,
          outXrayPath: xrayPath,
          mediaDir: params.mediaDir,
          baseUrl: params.baseUrl,
        });

        // Persist updated recipe, live.json, and history snapshot
        fs.writeFileSync(recipePath, JSON.stringify(merged, null, 2), "utf8");
        fs.writeFileSync(
          liveMetaPath,
          JSON.stringify(
            {
              ...liveMeta,
              layerOverrides: merged.layerOverrides,
              extraLayers: merged.extraLayers,
            },
            null,
            2,
          ),
          "utf8",
        );

        const tsxSourcePath = path.join(params.projectRoot, "src", "custom", `${id}.tsx`);
        const designAudit = await auditDesignImage({
          imagePath: outPngPath,
          tsxSourcePath: fs.existsSync(tsxSourcePath) ? tsxSourcePath : undefined,
          isThumbnail: Math.abs(width / Math.max(1, height) - 16 / 9) < 0.12,
        });
        const downloadUrl = `${params.baseUrl}/media/designs/${encodeURIComponent(outFileName)}`;
        const xRayUrl = `${params.baseUrl}/media/designs/${encodeURIComponent(xrayName)}`;
        const stat = fs.statSync(outPngPath);

        // Append version history snapshot
        const histPath = path.join(params.designsDir, `${id}.history.json`);
        let history: DesignVersionSnapshot[] = [];
        if (fs.existsSync(histPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(histPath, "utf8"));
            if (Array.isArray(parsed)) history = parsed;
          } catch {}
        }
        const version = history.length > 0 ? (history[history.length - 1].version || history.length) + 1 : 1;
        history.push({
          version,
          timestamp: new Date().toISOString(),
          note: `edit_layers:${appliedActions.slice(0, 3).join("; ")}`,
          score: designAudit.score,
          renderUrl: downloadUrl,
          recipe: merged,
        });
        if (history.length > 10) history = history.slice(history.length - 10);
        fs.writeFileSync(histPath, JSON.stringify(history, null, 2), "utf8");

        const mainPreviewBuf = await sharp(outPngPath)
          .resize({ width: 1280, withoutEnlargement: true })
          .jpeg({ quality: 88, mozjpeg: true })
          .toBuffer();
        const xrayPreviewBuf = fs.existsSync(xrayPath)
          ? await sharp(xrayPath)
              .resize({ width: 1024, withoutEnlargement: true })
              .jpeg({ quality: 86, mozjpeg: true })
              .toBuffer()
          : null;
        const xrayMeta = xrayPreviewBuf ? await sharp(xrayPreviewBuf).metadata() : null;
        const stills: Array<Record<string, unknown>> = [
          {
            label: `Diseño gráfico "${id}" (${width}×${height} PNG · Hot-Live ${hotRes.elapsedMs}ms)`,
            compositionId: id,
            frame: 0,
            width,
            height,
            imageFormat: "png",
            downloadUrl,
            base64: `data:image/jpeg;base64,${mainPreviewBuf.toString("base64")}`,
          },
        ];
        if (xrayPreviewBuf) {
          stills.push({
            label: `Diseño gráfico — Rayos X de Capas Reales ("${id}" · ${designAudit.score}/100)`,
            compositionId: id,
            width: xrayMeta?.width || 1024,
            height: xrayMeta?.height || 576,
            imageFormat: "jpeg",
            downloadUrl: xRayUrl,
            base64: `data:image/jpeg;base64,${xrayPreviewBuf.toString("base64")}`,
          });
        }

        const spatial = hotRes.spatial;
        return {
          ok: true,
          kind: "composed_design",
          renderMode: "hot_live",
          renderElapsedMs: hotRes.elapsedMs,
          designId: id,
          compositionId: id,
          template: prev.template,
          version,
          width,
          height,
          imageFormat: "png",
          fileSizeBytes: stat.size,
          fileName: outFileName,
          downloadUrl,
          xRayUrl,
          studioUrl: `${params.baseUrl.replace(/\/$/, "")}/studio/${encodeURIComponent(id)}`,
          stills,
          designAudit,
          spatialLayers: {
            passedSpatialCheck: spatial.passedSpatialCheck,
            errorCount: spatial.errorCount,
            warningCount: spatial.warningCount,
            layers: spatial.layers.map((l) => ({
              id: l.id,
              kind: l.kind,
              zIndex: l.zIndex,
              visible: l.visible,
              visibleBox: l.visibleBox,
              eyeLineY: l.landmarks?.eyeLineY,
              textPreview: l.textPreview,
            })),
            overlaps: spatial.overlaps,
            freeZones: spatial.freeZones,
            summaryText: spatial.summaryText,
          },
          appliedLayerActions: appliedActions,
          howToRefine: `Ajuste aplicado en ${hotRes.elapsedMs}ms (Hot-Chromium Live). Puedes seguir ajustando con 'edit_layers', probar 2-4 variantes a la vez con 'preview_layer_variants', o deshacer con 'rollback_design'.`,
        };
      }
    } catch (hotEditErr) {
      console.warn(`[editDesignLayers] Hot-Chromium fast-path fallback:`, hotEditErr instanceof Error ? hotEditErr.message : hotEditErr);
    }
  }

  const rendered = await composeDesign({
    recipe: merged,
    projectRoot: params.projectRoot,
    mediaDir: params.mediaDir,
    cutoutsDir: params.cutoutsDir,
    designsDir: params.designsDir,
    baseUrl: params.baseUrl,
    ensureBundle: params.ensureBundle,
  });

  return {
    ...rendered,
    appliedLayerActions: appliedActions,
  };
}

/**
 * Fast Spatial Layer Inspector: uses the persistent Hot-Chromium tab (~350ms) when `<id>.live.json`
 * exists, or falls back to cold `inspectDesignLayers` for arbitrary custom TSX compositions.
 */
export async function inspectDesignLayersFast(params: {
  serveUrl: string;
  designId: string;
  designsDir: string;
  mediaDir: string;
  baseUrl?: string;
  outXrayPath?: string;
  frame?: number;
  renderedImagePath?: string;
}): Promise<SpatialLayerInspectionResult> {
  const id = sanitizeId(params.designId);
  const liveMetaPath = path.join(params.designsDir, `${id}.live.json`);
  if (fs.existsSync(liveMetaPath)) {
    try {
      const liveMeta = JSON.parse(fs.readFileSync(liveMetaPath, "utf8"));
      if (liveMeta?.componentName && liveMeta?.componentProps) {
        const tmpPng =
          params.renderedImagePath ||
          path.join(params.designsDir, `${id}_hotinspect_${Date.now()}.png`);
        const hotRes = await renderLiveDesignFast({
          serveUrl: params.serveUrl,
          compositionId: id,
          componentName: liveMeta.componentName,
          componentProps: liveMeta.componentProps,
          layerOverrides: liveMeta.layerOverrides,
          extraLayers: liveMeta.extraLayers,
          width: liveMeta.width || 1280,
          height: liveMeta.height || 720,
          outPngPath: tmpPng,
          outXrayPath: params.outXrayPath,
          mediaDir: params.mediaDir,
          baseUrl: params.baseUrl,
        });
        if (!params.renderedImagePath && fs.existsSync(tmpPng)) {
          try { fs.unlinkSync(tmpPng); } catch {}
        }
        return hotRes.spatial;
      }
    } catch {
      // fall back cleanly
    }
  }
  return inspectDesignLayers({
    serveUrl: params.serveUrl,
    compositionId: params.designId,
    frame: params.frame ?? 0,
    mediaDir: params.mediaDir,
    renderedImagePath: params.renderedImagePath,
    outXrayPath: params.outXrayPath,
    baseUrl: params.baseUrl,
  });
}

export interface BatchLayerCandidateInput {
  label?: string;
  layerUpdates?: Record<string, LayerTransformOverride | null>;
  addLayers?: ExtraDesignLayer[];
  removeExtraLayers?: string[];
  resetAllOverrides?: boolean;
}

/**
 * Rapid Multi-Candidate Batch Preview (`preview_layer_variants`):
 * Tests 2–4 layer variations on the persistent Hot-Chromium tab in ~1.5–2.5 seconds TOTAL
 * without modifying the saved design state, returning a single HD comparison sheet (#A, #B, #C, #D)
 * so the agent can pick the exact winning micro-adjustment in ONE turn!
 */
export async function previewLayerVariants(params: {
  designId: string;
  candidates: BatchLayerCandidateInput[];
  designsDir: string;
  mediaDir: string;
  baseUrl: string;
  ensureBundle: (force?: boolean) => Promise<string>;
}) {
  const startedAt = Date.now();
  const id = sanitizeId(params.designId);
  const liveMetaPath = path.join(params.designsDir, `${id}.live.json`);
  if (!fs.existsSync(liveMetaPath)) {
    throw new Error(
      `No se encontró estado Live-Props '${id}.live.json'. Primero genera el diseño con 'compose_design' antes de usar 'preview_layer_variants'.`,
    );
  }
  const liveMeta = JSON.parse(fs.readFileSync(liveMetaPath, "utf8"));
  const rawCands = Array.isArray(params.candidates) ? params.candidates.slice(0, 4) : [];
  if (rawCands.length === 0) {
    throw new Error("Debes enviar entre 2 y 4 candidatos en 'candidates: [{ label, layerUpdates, ... }]'.");
  }

  const serveUrl = await params.ensureBundle(false);
  const width = liveMeta.width || 1280;
  const height = liveMeta.height || 720;
  const letters = ["A", "B", "C", "D"];
  const sheetItems: Array<{ label: string; pngPath: string; score?: number; errors?: number }> = [];
  const results: Array<Record<string, unknown>> = [];
  const tempFiles: string[] = [];

  try {
    for (let i = 0; i < rawCands.length; i++) {
      const c = rawCands[i];
      const tag = `#${letters[i]}`;
      const label = c.label ? `${tag} · ${c.label}` : `${tag} · Variante ${i + 1}`;

      const nextOverrides: Record<string, LayerTransformOverride> = c.resetAllOverrides
        ? {}
        : { ...(liveMeta.layerOverrides || {}) };
      if (c.layerUpdates && typeof c.layerUpdates === "object") {
        for (const [k, v] of Object.entries(c.layerUpdates)) {
          if (v === null) delete nextOverrides[k];
          else if (typeof v === "object") nextOverrides[k] = { ...(nextOverrides[k] || {}), ...v };
        }
      }
      let nextExtra: ExtraDesignLayer[] = Array.isArray(liveMeta.extraLayers)
        ? liveMeta.extraLayers.map((l: ExtraDesignLayer) => ({ ...l }))
        : [];
      if (Array.isArray(c.removeExtraLayers) && c.removeExtraLayers.length > 0) {
        if (c.removeExtraLayers.includes("*")) nextExtra = [];
        else {
          const rm = new Set(c.removeExtraLayers);
          nextExtra = nextExtra.filter((l) => !rm.has(l.id));
        }
      }
      if (Array.isArray(c.addLayers)) {
        for (const add of c.addLayers) {
          if (!add || !add.type) continue;
          const lid = (add.id || `cand_${i}_${add.type}`).trim();
          nextExtra = [...nextExtra.filter((l) => l.id !== lid), { ...add, id: lid }];
        }
      }

      const candPng = path.join(params.designsDir, `${id}_batch_${i}_${Date.now()}.png`);
      tempFiles.push(candPng);

      const hotRes = await renderLiveDesignFast({
        serveUrl,
        compositionId: id,
        componentName: liveMeta.componentName,
        componentProps: liveMeta.componentProps,
        layerOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
        extraLayers: nextExtra.length > 0 ? nextExtra : undefined,
        width,
        height,
        outPngPath: candPng,
        mediaDir: params.mediaDir,
        baseUrl: params.baseUrl,
      });

      const audit = await auditDesignImage({
        imagePath: candPng,
        isThumbnail: Math.abs(width / Math.max(1, height) - 16 / 9) < 0.12,
      });

      sheetItems.push({
        label,
        pngPath: candPng,
        score: audit.score,
        errors: hotRes.spatial.errorCount,
      });
      results.push({
        tag,
        label,
        elapsedMs: hotRes.elapsedMs,
        score: audit.score,
        spatialErrors: hotRes.spatial.errorCount,
        spatialWarnings: hotRes.spatial.warningCount,
        layerUpdates: c.layerUpdates,
        overlaps: hotRes.spatial.overlaps.filter((o) => o.severity !== "info").map((o) => o.message),
      });
    }

    const sheetName = `${id}_batch_sheet_${Date.now()}.jpg`;
    const sheetPath = path.join(params.designsDir, sheetName);
    const sheet = await buildBatchComparisonSheet({ items: sheetItems, outPath: sheetPath });
    const sheetUrl = `${params.baseUrl}/media/designs/${encodeURIComponent(sheetName)}`;

    return {
      ok: true,
      kind: "layer_batch_preview",
      designId: id,
      totalElapsedMs: Date.now() - startedAt,
      candidates: results,
      sheetUrl,
      stills: [
        {
          label: `Comparativa Rápida de Capas (${results.length} variantes en ${Date.now() - startedAt}ms · "${id}")`,
          compositionId: id,
          width: sheet.width,
          height: sheet.height,
          imageFormat: "jpeg",
          downloadUrl: sheetUrl,
          base64: sheet.base64,
        },
      ],
      howToApply: `Elige la variante ganadora (#A..#${letters[results.length - 1]}) y aplícala definitivamente con 'edit_layers' ({ "designId": "${id}", "layerUpdates": ... }).`,
    };
  } finally {
    for (const f of tempFiles) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
    }
  }
}

/**
 * Restores a previous version snapshot of a composed design from `<id>.history.json`!
 * If `version` is omitted, automatically reverts to the immediately preceding version (undo).
 */
export async function rollbackDesign(params: {
  designId: string;
  version?: number;
  projectRoot: string;
  mediaDir: string;
  cutoutsDir: string;
  designsDir: string;
  baseUrl: string;
  ensureBundle: (force?: boolean) => Promise<string>;
}) {
  const id = sanitizeId(params.designId);
  const histPath = path.join(params.designsDir, `${id}.history.json`);
  if (!fs.existsSync(histPath)) {
    throw new Error(`No existe historial de versiones para '${id}'.`);
  }
  const history: DesignVersionSnapshot[] = JSON.parse(fs.readFileSync(histPath, "utf8"));
  if (!Array.isArray(history) || history.length === 0) {
    throw new Error(`El historial de '${id}' está vacío.`);
  }

  let target: DesignVersionSnapshot | undefined;
  if (typeof params.version === "number" && Number.isFinite(params.version)) {
    target = history.find((h) => h.version === params.version);
    if (!target) {
      const avail = history.map((h) => h.version).join(", ");
      throw new Error(`Versión v${params.version} no encontrada para '${id}'. Versiones disponibles: ${avail}.`);
    }
  } else {
    // Default undo: restore the second-to-last version (or the only one if length === 1)
    target = history.length >= 2 ? history[history.length - 2] : history[0];
  }

  const rendered = await composeDesign({
    recipe: { ...target.recipe, id, variants: false },
    projectRoot: params.projectRoot,
    mediaDir: params.mediaDir,
    cutoutsDir: params.cutoutsDir,
    designsDir: params.designsDir,
    baseUrl: params.baseUrl,
    ensureBundle: params.ensureBundle,
  });

  return {
    ...rendered,
    rolledBackToVersion: target.version,
    availableVersions: history.map((h) => ({
      version: h.version,
      timestamp: h.timestamp,
      note: h.note,
      score: h.score,
    })),
  };
}
