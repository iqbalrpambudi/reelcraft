// Merge storyboard + voice timing + SFX library into public/projects/<slug>/props.json,
// which the Remotion composition loads. Run after every storyboard/audio change.
// Usage: pnpm props <slug> [--estimate]
import path from "node:path";
import { resolveProps } from "../src/lib/resolve";
import { flag, loadSfxManifest, loadStoryboard, loadTiming, publicProjectDir, slugArg, writeJson } from "./lib";

const slug = slugArg();
const sb = loadStoryboard(slug);
const { props, warnings } = resolveProps({
  storyboard: sb,
  timing: loadTiming(slug),
  sfx: loadSfxManifest(),
  forceEstimate: flag("estimate"),
});
const out = path.join(publicProjectDir(slug), "props.json");
writeJson(out, props);

const missingSfx = warnings.filter((w) => w.includes("not generated yet"));
warnings.filter((w) => !missingSfx.includes(w)).forEach((w) => console.warn(`⚠ ${w}`));
if (missingSfx.length) console.warn(`⚠ ${missingSfx.length} SFX cue(s) not generated yet — they are skipped. Run: pnpm sfx ${slug}`);
console.log(
  `✔ ${path.relative(process.cwd(), out)} — ${props.scenes.length} scenes, ${(props.durationInFrames / props.fps).toFixed(1)}s` +
    (props.estimated ? " (estimated timing)" : " (voice timing)"),
);
