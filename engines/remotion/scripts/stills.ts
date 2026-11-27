// Render key frames + a contact sheet so Claude (and you) can review the video without rendering it.
// Output: public/projects/<slug>/stills/{<scene>-<n>.png, contact-sheet.png}
//
// Usage: pnpm stills <slug> [--dense] [--scene <id>] [--frames 12,240] [--scale 0.5]
import { renderStill } from "@remotion/renderer";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import type { VideoProps } from "../src/lib/resolve";
import { flag, flagValue, publicProjectDir, readJson, run, slugArg } from "./lib";
import { chromiumOptions, prepare } from "./remotion";

const slug = slugArg();
const props = readJson<VideoProps>(path.join(publicProjectDir(slug), "props.json"));
const outDir = path.join(publicProjectDir(slug), "stills");
const scale = Number(flagValue("scale") ?? 0.5);
const onlyScene = flagValue("scene");
const dense = flag("dense") || Boolean(onlyScene);

type Shot = { name: string; frame: number };
const shots: Shot[] = [];
const explicit = flagValue("frames");
if (explicit) {
  explicit.split(",").forEach((f) => shots.push({ name: `f${f.padStart(5, "0")}`, frame: Number(f) }));
} else {
  for (const s of props.scenes) {
    if (onlyScene && s.id !== onlyScene) continue;
    const lastEnter = Math.max(0, ...s.elements.map((e) => e.enterFrame));
    // Default: one frame after the last element has landed. Dense: beginning, middle, end.
    const pts = dense ? [0.12, 0.5, 0.88] : [Math.min(0.85, Math.max(0.55, (lastEnter + 24) / s.durationInFrames))];
    pts.forEach((p, i) => {
      const frame = Math.min(s.from + s.durationInFrames - Math.ceil(s.outFrames / 2) - 1, s.from + Math.round(s.durationInFrames * p));
      shots.push({ name: `${String(s.index + 1).padStart(2, "0")}-${s.id}-${i + 1}`, frame });
    });
  }
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const { serveUrl, browser, inputProps, composition } = await prepare(slug);
const files: string[] = [];
for (const [i, shot] of shots.entries()) {
  const output = path.join(outDir, `${shot.name}.png`);
  await renderStill({ composition, serveUrl, inputProps, frame: shot.frame, output, imageFormat: "png", scale, puppeteerInstance: browser, chromiumOptions });
  files.push(output);
  console.log(`🖼  ${i + 1}/${shots.length} ${shot.name} (frame ${shot.frame})`);
}
await browser.close({ silent: true });

// Contact sheet: thumbnails in a grid, in scene order.
const cols = Math.min(files.length, dense ? 3 : 4);
const rows = Math.ceil(files.length / cols);
const thumbW = 270;
const thumbH = 480;
const sheet = path.join(outDir, "contact-sheet.png");
const inputs = files.flatMap((f) => ["-i", f]);
const scaled = files.map((_, i) => `[${i}:v]scale=${thumbW}:${thumbH}[t${i}]`).join(";");
const layout = files.map((_, i) => `${(i % cols) * (thumbW + 12)}_${Math.floor(i / cols) * (thumbH + 12)}`).join("|");
const filter = files.length === 1 ? `[0:v]scale=${thumbW}:${thumbH}` : `${scaled};${files.map((_, i) => `[t${i}]`).join("")}xstack=inputs=${files.length}:layout=${layout}:fill=0x222222`;
await run(["ffmpeg", "-y", "-loglevel", "error", ...inputs, "-filter_complex", filter, "-frames:v", "1", sheet], { quiet: true });

console.log(`\n✔ ${files.length} stills → ${path.relative(process.cwd(), outDir)}/`);
console.log(`  contact sheet (${cols}x${rows}): ${path.relative(process.cwd(), sheet)}`);
