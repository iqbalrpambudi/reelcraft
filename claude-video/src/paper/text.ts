import { useStyle } from "../lib/context";
import { DISPLAY_WEIGHT, fontFamily } from "../styles/fonts";

/** Font families for the active style. */
export const useType = () => {
  const s = useStyle();
  return {
    display: fontFamily(s.fonts.display),
    displayWeight: DISPLAY_WEIGHT[s.fonts.display],
    body: fontFamily(s.fonts.body),
    bodyWeight: Math.min(DISPLAY_WEIGHT[s.fonts.body], 800),
  };
};

/** Shrink a font size so the longest word of `text` fits in `width` px (lines wrap between words). */
export const fitFont = (text: string, base: number, width: number, charW = 0.6) => {
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length), 1);
  return Math.max(28, Math.min(base, width / (longest * charW)));
};
