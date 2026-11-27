// Validate projects/<slug>/storyboard.json before spending time or credits.
// Usage: pnpm validate <slug>
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ELEMENT_SCHEMAS, THREE_D_ELEMENTS, type ElementType } from "../src/elements/schemas";
import { resolveProps, sfxId, splitWords } from "../src/lib/resolve";
import { checkSvgGuard } from "../src/mystery/svg";

checkSvgGuard(); // the guard on AI-drawn props must hold before any storyboard is trusted with it
import { PRESETS } from "../src/styles/presets";
import { loadSfxManifest, loadStoryboard, loadTiming, projectDir, PUBLIC, ROOT, slugArg } from "./lib";

const slug = slugArg();
const sb = loadStoryboard(slug);
const errors: string[] = [];
const warnings: string[] = [];

if (!PRESETS[sb.style]) errors.push(`style "${sb.style}" does not exist. Available: ${Object.keys(PRESETS).join(", ")}`);

// Micro-detail rules: things a reviewer notices that are easy to get wrong scene by scene.
/** Whole-globe shots (`center` + `zoom`) below this zoom leave the globe under ~80% of the frame width (2.6 ≈ 87%). */
const GLOBE_MIN_ZOOM = 2.5;
/** Paper sounds belong to the papercut look, not to a satellite map. */
const PAPER_SFX = /paper|cardboard|tear/i;
const library = loadSfxManifest();
const headlineSizes = new Set<string>();
let routeShown = false;
let customScenes = false;

const ids = new Set<string>();
for (const scene of sb.scenes) {
  if (ids.has(scene.id)) errors.push(`duplicate scene id "${scene.id}"`);
  ids.add(scene.id);

  const words = splitWords(scene.narration).length;
  if (words > 24) warnings.push(`[${scene.id}] ${words} words — long for one scene (≈${Math.round(words / 2.4)}s). Consider splitting.`);
  if (scene.elements.length === 0) warnings.push(`[${scene.id}] has no elements.`);

  let has3d = false;
  scene.elements.forEach((el, i) => {
    const where = `[${scene.id}] elements[${i}] (${el.type})`;
    const schema = ELEMENT_SCHEMAS[el.type as ElementType];
    if (!schema) {
      errors.push(`${where}: unknown type. Available: ${Object.keys(ELEMENT_SCHEMAS).join(", ")}`);
      return;
    }
    const r = schema.safeParse(el.props);
    if (!r.success) {
      r.error.issues.forEach((iss) => errors.push(`${where}: props.${iss.path.join(".")}: ${iss.message}`));
      return;
    }
    if (THREE_D_ELEMENTS.includes(el.type as ElementType)) has3d = true;
    if (el.type === "sticker") {
      const src = (r.data as { src: string }).src;
      if (!existsSync(path.join(PUBLIC, src))) errors.push(`${where}: public/${src} not found`);
    }
    if (el.type === "world-map" || el.type === "globe-map") {
      const map = (r.data as { map: string }).map;
      if (!existsSync(path.join(PUBLIC, map))) errors.push(`${where}: public/${map} not found — run \`pnpm geo <slug> --countries …\``);
    }
    if (el.type === "custom") {
      const scene = (r.data as { scene: string }).scene;
      if (!existsSync(path.join(projectDir(slug), "scenes", `${scene}.tsx`))) errors.push(`${where}: projects/${slug}/scenes/${scene}.tsx not found`);
      else customScenes = true;
    }
    if (el.type === "headline") headlineSizes.add((r.data as { size: string }).size);
    if (el.type === "globe-map") {
      const g = r.data as { routes: unknown[]; from: Record<string, unknown>; to?: Record<string, unknown> };
      if (g.routes.length > 0) routeShown = true;
      for (const [key, v] of [["from", g.from], ["to", g.to]] as const) {
        if (!v || !("center" in v)) continue;
        // `from` may carry the hook's whole-globe view over; where the camera goes must be framed on the subject.
        if (scene !== sb.scenes[0] && key === "to")
          errors.push(`${where}: props.${key} uses center + zoom; after the hook, frame what the scene is about with "fit": [country, "place:<name>", "route:<id>"].`);
        else if (scene === sb.scenes[0] && (v.zoom as number) < GLOBE_MIN_ZOOM) errors.push(`${where}: props.${key}.zoom ${v.zoom} leaves the globe small; use ≥ ${GLOBE_MIN_ZOOM} so it fills the frame.`);
      }
    }
  });
  if (scene.sfx.length > 1) errors.push(`[${scene.id}] ${scene.sfx.length} SFX — at most 1 per scene; more of them clutter the voice.`);
  for (const cue of scene.sfx) {
    if (!library.entries[sfxId(cue.cue, cue.duration)])
      errors.push(`[${scene.id}] SFX "${cue.cue}" is not in the library. Use one of: ${Object.values(library.entries).map((e) => `"${e.prompt}"`).join(", ")}`);
    if ((sb.style === "geo-map") && PAPER_SFX.test(cue.cue)) errors.push(`[${scene.id}] SFX "${cue.cue}" is a paper sound; style ${sb.style} uses "soft air whoosh" / "soft tick" / the bell.`);
  }
  if (scene.mode === "3d" && !has3d) warnings.push(`[${scene.id}] mode is "3d" but it has no 3D element (diorama-3d / object-3d / city-3d).`);
  if (scene.mode === "3d" && scene.elements[0] && !THREE_D_ELEMENTS.includes(scene.elements[0].type as ElementType)) {
    warnings.push(`[${scene.id}] put the 3D element first so 2D elements render on top of it.`);
  }
}

// dark-mystery: the picture tells the beat, not cards and screens in every scene
if (sb.style === "dark-mystery") {
  const clues = sb.scenes.flatMap((sc) => sc.elements.filter((e) => e.type === "clue").map(() => sc.id));
  if (clues.length > 3) errors.push(`${clues.length} clue popups (${clues.join(", ")}): at most 3 per video; draw the other clues in the set.`);
  const screens = sb.scenes.map((sc) =>
    sc.elements.some((e) => {
      const p = e.props as { place?: string; set?: { hero?: { surface?: string } } };
      return e.type === "mystery-set" && (p.place === "room" || p.set?.hero?.surface === "screen");
    }),
  );
  if (screens.filter(Boolean).length > 2) errors.push(`${screens.filter(Boolean).length} scenes on a screen: at most 2 per video.`);
  screens.forEach((on, i) => on && screens[i - 1] && errors.push(`[${sb.scenes[i].id}] a screen again right after [${sb.scenes[i - 1].id}]: change the place.`));
  for (const sc of sb.scenes)
    for (const e of sc.elements) {
      const figs = e.type === "mystery-set" ? ((e.props as { figures?: { x: number; pose?: string }[] }).figures ?? []) : [];
      figs.forEach((fig, i) => {
        if (fig.pose !== "walk" && (fig.x < 12 || fig.x > 88)) errors.push(`[${sc.id}] figures[${i}] x ${fig.x}: cut by the frame edge; keep 12–88.`);
      });
    }
}

if (headlineSizes.size > 1) errors.push(`headline sizes differ between scenes (${[...headlineSizes].join(", ")}): use one size for the whole video.`);
const routeWords = /\b(jalur|rute|route|rel|kereta|railway|train|penerbangan|flight|pelayaran|perjalanan)\b/i;
if (sb.scenes.some((s) => s.elements.some((e) => e.type === "globe-map")) && !routeShown && sb.scenes.some((s) => routeWords.test(s.narration)))
  warnings.push("the narration talks about a route but no globe-map draws one: add `routes` (pnpm geo --route …).");

// The agent's own scenes must compile, or stills and render fail to bundle; only this project's scenes are checked
if (customScenes) {
  // under node_modules so @types still resolve
  const config = path.join(ROOT, "node_modules/.cache/scenes", `${slug}.tsconfig.json`);
  mkdirSync(path.dirname(config), { recursive: true });
  const include = [path.join(projectDir(slug), "scenes"), path.join(ROOT, "src/custom")];
  writeFileSync(config, JSON.stringify({ extends: path.join(ROOT, "tsconfig.json"), include }));
  const tsc = spawnSync(path.join(ROOT, "node_modules/.bin/tsc"), ["-p", config], { cwd: ROOT, encoding: "utf8" });
  if (tsc.status !== 0) errors.push(...`${tsc.stdout}${tsc.stderr}`.trim().split("\n").map((l) => `typecheck: ${l}`));
}

if (sb.music && !existsSync(path.join(PUBLIC, sb.music.file))) errors.push(`music file public/${sb.music.file} not found`);

const { props, warnings: resolveWarnings } = resolveProps({ storyboard: sb, timing: loadTiming(slug), sfx: loadSfxManifest() });
warnings.push(...resolveWarnings.filter((w) => !w.includes("not generated yet")));

const secs = props.durationInFrames / props.fps;
if (secs > 60) warnings.push(`total ≈ ${secs.toFixed(1)}s — over 60s; most short platforms favour 20–45s.`);

console.log(`\n${sb.title}  (${slug}, ${sb.language}, style ${sb.style})\n`);
console.log("scene        mode  words   sec  elements                         → transition");
for (const s of props.scenes) {
  const els = s.elements.map((e) => e.type).join(", ");
  console.log(
    `${s.id.padEnd(12)} ${s.mode.padEnd(4)} ${String(splitWords(s.narration).length).padStart(5)} ${(s.durationInFrames / 30).toFixed(1).padStart(5)}  ${els.slice(0, 32).padEnd(32)} → ${s.transitionOut}${s.estimated ? "" : "  🔊"}`,
  );
}
console.log(`\ntotal ${secs.toFixed(1)}s${props.estimated ? " (estimated — no voice yet)" : ""}`);

if (warnings.length) console.log(`\n⚠ ${warnings.length} warning(s):\n` + warnings.map((w) => `  • ${w}`).join("\n"));
if (errors.length) {
  console.error(`\n✖ ${errors.length} error(s):\n` + errors.map((e) => `  • ${e}`).join("\n") + "\n");
  process.exit(1);
}
console.log("\n✔ storyboard is valid\n");
