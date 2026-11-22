import { loadFont as archivoBlack } from "@remotion/google-fonts/ArchivoBlack";
import { loadFont as baloo2 } from "@remotion/google-fonts/Baloo2";
import { loadFont as bungee } from "@remotion/google-fonts/Bungee";
import { loadFont as caveat } from "@remotion/google-fonts/Caveat";
import { loadFont as dmSerif } from "@remotion/google-fonts/DMSerifDisplay";
import { loadFont as fredoka } from "@remotion/google-fonts/Fredoka";
import { loadFont as nunito } from "@remotion/google-fonts/Nunito";
import { loadFont as outfit } from "@remotion/google-fonts/Outfit";
import { loadFont as patrickHand } from "@remotion/google-fonts/PatrickHand";
import { loadFont as plusJakarta } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as spaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as specialElite } from "@remotion/google-fonts/SpecialElite";
import type { FontKey } from "./presets";

// Only latin subsets and the weights we use, to keep loading fast. Indonesian needs latin only.
const LOADERS: Record<FontKey, () => { fontFamily: string }> = {
  Fredoka: () => fredoka("normal", { weights: ["500", "600", "700"], subsets: ["latin"] }),
  Baloo2: () => baloo2("normal", { weights: ["500", "700", "800"], subsets: ["latin"] }),
  Nunito: () => nunito("normal", { weights: ["600", "800"], subsets: ["latin"] }),
  ArchivoBlack: () => archivoBlack("normal", { weights: ["400"], subsets: ["latin"] }),
  SpaceGrotesk: () => spaceGrotesk("normal", { weights: ["500", "700"], subsets: ["latin"] }),
  PatrickHand: () => patrickHand("normal", { weights: ["400"], subsets: ["latin"] }),
  Caveat: () => caveat("normal", { weights: ["600", "700"], subsets: ["latin"] }),
  DMSerifDisplay: () => dmSerif("normal", { weights: ["400"], subsets: ["latin"] }),
  Bungee: () => bungee("normal", { weights: ["400"], subsets: ["latin"] }),
  Outfit: () => outfit("normal", { weights: ["500", "700", "800"], subsets: ["latin"] }),
  PlusJakartaSans: () => plusJakarta("normal", { weights: ["600", "800"], subsets: ["latin"] }),
  SpecialElite: () => specialElite("normal", { weights: ["400"], subsets: ["latin"] }),
};

const loaded = new Map<FontKey, string>();

/** Loads a font once and returns its CSS font-family. */
export const fontFamily = (key: FontKey): string => {
  let fam = loaded.get(key);
  if (!fam) {
    fam = LOADERS[key]().fontFamily;
    loaded.set(key, fam);
  }
  return fam;
};

/** Heaviest weight available for display text. */
export const DISPLAY_WEIGHT: Record<FontKey, number> = {
  Fredoka: 700,
  Baloo2: 800,
  Nunito: 800,
  ArchivoBlack: 400,
  SpaceGrotesk: 700,
  PatrickHand: 400,
  Caveat: 700,
  DMSerifDisplay: 400,
  Bungee: 400,
  Outfit: 800,
  PlusJakartaSans: 800,
  SpecialElite: 400,
};
