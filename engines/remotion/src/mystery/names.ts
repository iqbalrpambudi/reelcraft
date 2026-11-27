// Choices of the dark-mystery elements. Pure (no React) so the element schemas and scripts can use them.
export const PLACE_NAMES = ["street", "room", "archive", "forest", "board"] as const;
export const WEATHERS = ["none", "rain", "fog", "dust", "snow", "embers"] as const;
export const CAMERA_MOVES = ["push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down", "drift", "handheld", "crash-zoom", "still"] as const;
export const FIGURE_KINDS = ["hood", "detective", "person"] as const;
export const FIGURE_POSES = ["stand", "point", "walk", "side", "back"] as const;
export const FIGURE_LOOKS = ["silhouette", "lit"] as const;
export const HAIR_STYLES = ["short", "long", "bun", "hijab", "bald"] as const;
export const EXPRESSIONS = ["neutral", "serious", "worried", "surprised", "smile"] as const;
export const MARK_KINDS = ["circle", "arrow", "cross"] as const;
export const CLUE_KINDS = ["note", "polaroid", "redacted", "magnifier", "stamp"] as const;
export const FX_KINDS = ["lightning", "shafts", "wet", "static", "glitch", "shadows"] as const;
export const PROP_MOTIONS = ["none", "swing", "sway", "bob", "pulse", "blink", "spin", "slide"] as const;

export type PlaceName = (typeof PLACE_NAMES)[number];
export type Weather = (typeof WEATHERS)[number];
export type CameraMove = (typeof CAMERA_MOVES)[number];
export type FigureKind = (typeof FIGURE_KINDS)[number];
export type FigurePose = (typeof FIGURE_POSES)[number];
export type FigureLook = (typeof FIGURE_LOOKS)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type Expression = (typeof EXPRESSIONS)[number];
export type FxKind = (typeof FX_KINDS)[number];
export type PropMotion = (typeof PROP_MOTIONS)[number];
