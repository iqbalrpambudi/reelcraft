// Validate projects/<slug>/storyboard.json before spending time or credits.
// Usage: pnpm validate <slug>
import { existsSync } from "node:fs";
import path from "node:path";
import { ELEMENT_SCHEMAS, THREE_D_ELEMENTS, type ElementType } from "../src/elements/schemas";
import { resolveProps, splitWords } from "../src/lib/resolve";
import { PRESETS } from "../src/styles/presets";
import { loadSfxManifest, loadStoryboard, loadTiming, PUBLIC, slugArg } from "./lib";

const slug = slugArg();
const sb = loadStoryboard(slug);
const errors: string[] = [];
const warnings: string[] = [];

if (!PRESETS[sb.style]) errors.push(`style "${sb.style}" does not exist. Available: ${Object.keys(PRESETS).join(", ")}`);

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
  });
  if (scene.mode === "3d" && !has3d) warnings.push(`[${scene.id}] mode is "3d" but it has no 3D element (diorama-3d / object-3d / city-3d).`);
  if (scene.mode === "3d" && scene.elements[0] && !THREE_D_ELEMENTS.includes(scene.elements[0].type as ElementType)) {
    warnings.push(`[${scene.id}] put the 3D element first so 2D elements render on top of it.`);
  }
}

if (sb.music && !existsSync(path.join(PUBLIC, sb.music.file))) errors.push(`music file public/${sb.music.file} not found`);

const { props, warnings: resolveWarnings } = resolveProps({ storyboard: sb, timing: loadTiming(slug), sfx: loadSfxManifest() });
warnings.push(...resolveWarnings.filter((w) => !w.includes("not generated yet")));
const missingSfx = resolveWarnings.filter((w) => w.includes("not generated yet")).length;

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
if (missingSfx) console.log(`${missingSfx} SFX cue(s) not generated yet (pnpm sfx ${slug}).`);

if (warnings.length) console.log(`\n⚠ ${warnings.length} warning(s):\n` + warnings.map((w) => `  • ${w}`).join("\n"));
if (errors.length) {
  console.error(`\n✖ ${errors.length} error(s):\n` + errors.map((e) => `  • ${e}`).join("\n") + "\n");
  process.exit(1);
}
console.log("\n✔ storyboard is valid\n");
