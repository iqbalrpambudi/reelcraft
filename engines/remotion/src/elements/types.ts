import type { ResolvedElement } from "../lib/resolve";

export type ElementComponentProps<P> = {
  /** Parsed props (schema defaults applied). */
  p: P;
  /** Stepped frames since this element entered (0 on its first frame). */
  t: number;
  /** Pixel size of the slot the element was placed in. */
  box: { w: number; h: number };
  el: ResolvedElement;
  /** Stable seed string for random tilt/jitter. */
  seed: string;
};
