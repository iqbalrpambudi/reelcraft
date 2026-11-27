# Papercut visual direction + extending the library

## What makes it read as papercut
- **Layers with real shadows.** Everything is a sheet sitting above another (`Paper`, `PaperIcon`, `TornStrip` apply rough
  edges + a two-step drop shadow via `paperFilter`). Don't add flat, shadowless shapes.
- **Rough cut edges + grain.** The `#pc-paper` / `#pc-icon` SVG filters and the global grain overlay handle this. Don't
  use gradients, glows, or blur effects; flat colors only, from the palette.
- **Stop-motion timing.** All motion goes through the stepped scene frame (`useSteppedSceneFrame`, `stepFrame`), so it
  moves on twos (15 fps) by default. Springs (`usePop`) overshoot and settle, like a hand placing paper.
- **Boil.** Each element gets a tiny per-drawing jitter (`boil`) so nothing is ever perfectly still.
- **Crooked placement.** Cards and labels get a seeded tilt (`tilt(seed)`) of a few degrees.
- **3D = paper in space.** Extruded thin sheets (`SHEET` extrude settings), paper fibre material, one warm key light with
  shadows. Layers at different depths + camera moves give parallax.

## Composition rules for 9:16 shorts
- One focal element per scene; at most one supporting element (title + visual, or visual + label).
- Keep text ≥ 40 px (on 1080 wide) and inside x 60–1020.
- Never place content in the caption band (y ≈ 1370–1560) or below y ≈ 1600.
- Alternate visual density: busy scene → simple scene.

## Determinism (renders must be identical every time)
- Animation must depend only on the frame. Never use `Math.random()`, `Date.now()`, or r3f `useFrame`.
- Randomness: `random(seed)` from `remotion`, seeded by scene id + element index (`seed` prop passed to every element).

## Adding a new element type
1. **Schema**: add `"my-element": z.object({ … })` to `ELEMENT_SCHEMAS` in `src/elements/schemas.ts` with defaults.
   If it's 3D, add it to `THREE_D_ELEMENTS`.
2. **Component**: `React.FC<ElementComponentProps<ElementProps<"my-element">>>` receiving
   `{ p, t, box, el, seed }`. `p` = parsed props, `t` = stepped frames since it entered, `box` = slot size in px.
   Fill the box (`width/height: 100%`) and lay out inside it. Build from `Paper`, `PaperIcon`, `TornStrip`, `useType()`,
   `usePop()`, `tilt()`. For 3D use `Stage`, `IconMesh`, `Sheet` from `src/three/Stage.tsx`, and compute all motion from
   `t`/`useSteppedSceneFrame()` outside the canvas.
3. **Register** it in `COMPONENTS` in `src/elements/registry.tsx`.
4. **Document** it in `element-catalog.md` (props, when to use, example JSON).
5. **Verify**: add a scene using it to `projects/example-2d` (or `example-3d`), then `pnpm validate`, `pnpm props`,
   `pnpm stills <slug> --scene <id>`, and look at the stills. `pnpm typecheck` must pass.

## Adding an icon
Add an entry to `ICONS` in `src/paper/icons.ts`: a list of pieces in a 100x100 box (y down), drawn bottom to top.
Piece kinds: `circle`, `ellipse`, `rect` (optional `r` radius, `rot` degrees), `poly`. Color roles: `main` (overridable
via `color`), `accent`, `accent2`, `accent3`, `light`, `paper2`, `dark`. 3–6 pieces with contrasting roles look best.
It works in `PaperIcon` (2D) and `IconMesh` (3D) automatically. Check it in both with stills.

## Adding a transition
Add the name to `TRANSITIONS` (schema) and `TRANSITION_FRAMES` (`src/lib/resolve.ts`), then implement its enter/exit
styles in `src/transitions/SceneShell.tsx`. Transitions straddle the boundary (half in each scene) so they never
change total duration or narration sync.
