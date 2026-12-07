import * as InterFont from "@remotion/google-fonts/Inter";
import * as MontserratFont from "@remotion/google-fonts/Montserrat";
import * as PoppinsFont from "@remotion/google-fonts/Poppins";
import * as SpaceGroteskFont from "@remotion/google-fonts/SpaceGrotesk";
import * as PlusJakartaSansFont from "@remotion/google-fonts/PlusJakartaSans";
import * as OutfitFont from "@remotion/google-fonts/Outfit";
import * as BebasNeueFont from "@remotion/google-fonts/BebasNeue";
import * as PlayfairDisplayFont from "@remotion/google-fonts/PlayfairDisplay";
import * as JetBrainsMonoFont from "@remotion/google-fonts/JetBrainsMono";
import * as OswaldFont from "@remotion/google-fonts/Oswald";
import * as AntonFont from "@remotion/google-fonts/Anton";
import * as BangersFont from "@remotion/google-fonts/Bangers";
import * as SyneFont from "@remotion/google-fonts/Syne";
import * as BricolageGrotesqueFont from "@remotion/google-fonts/BricolageGrotesque";
import * as RubikFont from "@remotion/google-fonts/Rubik";
import * as DMSerifDisplayFont from "@remotion/google-fonts/DMSerifDisplay";
import * as ArchivoBlackFont from "@remotion/google-fonts/ArchivoBlack";
import * as BarlowCondensedFont from "@remotion/google-fonts/BarlowCondensed";

export type VideoFontName =
  | "Inter"
  | "Montserrat"
  | "Poppins"
  | "SpaceGrotesk"
  | "PlusJakartaSans"
  | "Outfit"
  | "BebasNeue"
  | "PlayfairDisplay"
  | "JetBrainsMono"
  | "Oswald"
  | "Anton"
  | "Bangers"
  | "Syne"
  | "BricolageGrotesque"
  | "Rubik"
  | "DMSerifDisplay"
  | "ArchivoBlack"
  | "BarlowCondensed";

export const AVAILABLE_GOOGLE_FONTS: VideoFontName[] = [
  "Inter",
  "Montserrat",
  "Poppins",
  "SpaceGrotesk",
  "PlusJakartaSans",
  "Outfit",
  "BebasNeue",
  "PlayfairDisplay",
  "JetBrainsMono",
  "Oswald",
  "Anton",
  "Bangers",
  "Syne",
  "BricolageGrotesque",
  "Rubik",
  "DMSerifDisplay",
  "ArchivoBlack",
  "BarlowCondensed",
];

const LOADERS: Record<VideoFontName, () => { fontFamily: string }> = {
  Inter: () => InterFont.loadFont("normal", { weights: ["400", "600", "700", "800", "900"], subsets: ["latin"] }),
  Montserrat: () => MontserratFont.loadFont("normal", { weights: ["400", "600", "700", "800", "900"], subsets: ["latin"] }),
  Poppins: () => PoppinsFont.loadFont("normal", { weights: ["400", "600", "700", "800", "900"], subsets: ["latin"] }),
  SpaceGrotesk: () => SpaceGroteskFont.loadFont("normal", { weights: ["400", "600", "700"], subsets: ["latin"] }),
  PlusJakartaSans: () => PlusJakartaSansFont.loadFont("normal", { weights: ["400", "600", "700", "800"], subsets: ["latin"] }),
  Outfit: () => OutfitFont.loadFont("normal", { weights: ["400", "600", "700", "800", "900"], subsets: ["latin"] }),
  BebasNeue: () => BebasNeueFont.loadFont("normal", { weights: ["400"], subsets: ["latin"] }),
  PlayfairDisplay: () => PlayfairDisplayFont.loadFont("normal", { weights: ["400", "600", "700", "800"], subsets: ["latin"] }),
  JetBrainsMono: () => JetBrainsMonoFont.loadFont("normal", { weights: ["400", "600", "700"], subsets: ["latin"] }),
  Oswald: () => OswaldFont.loadFont("normal", { weights: ["400", "600", "700"], subsets: ["latin"] }),
  Anton: () => AntonFont.loadFont("normal", { weights: ["400"], subsets: ["latin"] }),
  Bangers: () => BangersFont.loadFont("normal", { weights: ["400"], subsets: ["latin"] }),
  Syne: () => SyneFont.loadFont("normal", { weights: ["600", "700", "800"], subsets: ["latin"] }),
  BricolageGrotesque: () => BricolageGrotesqueFont.loadFont("normal", { weights: ["500", "700", "800"], subsets: ["latin"] }),
  Rubik: () => RubikFont.loadFont("normal", { weights: ["400", "600", "700", "800", "900"], subsets: ["latin"] }),
  DMSerifDisplay: () => DMSerifDisplayFont.loadFont("normal", { weights: ["400"], subsets: ["latin"] }),
  ArchivoBlack: () => ArchivoBlackFont.loadFont("normal", { weights: ["400"], subsets: ["latin"] }),
  BarlowCondensed: () => BarlowCondensedFont.loadFont("normal", { weights: ["600", "700", "800", "900"], subsets: ["latin"] }),
};

const loadedCache = new Map<string, string>();

/**
 * Loads a studio Google Font via @remotion/google-fonts and returns its CSS fontFamily.
 * Safe to call inside any custom Remotion composition (video, thumbnail, infographic, carousel).
 */
export function loadVideoFont(name: VideoFontName | string = "Inter"): string {
  const key = (AVAILABLE_GOOGLE_FONTS.find(
    (f) => f.toLowerCase() === String(name || "").replace(/\s+/g, "").toLowerCase(),
  ) || "Inter") as VideoFontName;

  if (loadedCache.has(key)) {
    return loadedCache.get(key)!;
  }

  try {
    const res = LOADERS[key]();
    loadedCache.set(key, res.fontFamily);
    return res.fontFamily;
  } catch {
    return "Inter, ui-sans-serif, system-ui, sans-serif";
  }
}
