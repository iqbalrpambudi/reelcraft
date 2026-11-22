// Final render: Remotion → H.264 MP4, then loudness-normalise to -14 LUFS and verify with ffprobe.
// Output: out/<slug>.mp4
//
// Usage: pnpm render <slug> [--draft]   (--draft = half resolution, fast, no loudnorm)
import { renderMedia } from "@remotion/renderer";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import type { VideoProps } from "../src/lib/resolve";
import { flag, OUT_DIR, publicProjectDir, readJson, run, slugArg } from "./lib";
import { chromiumOptions, prepare } from "./remotion";

const slug = slugArg();
const draft = flag("draft");
const props = readJson<VideoProps>(path.join(publicProjectDir(slug), "props.json"));
if (props.estimated && !draft) {
  console.warn("⚠ props.json uses estimated timing (no voice yet / stale voice). Run `pnpm tts` + `pnpm props` first, or use --draft.");
}
mkdirSync(OUT_DIR, { recursive: true });
const raw = path.join(OUT_DIR, `${slug}${draft ? ".draft" : ".raw"}.mp4`);
const final = path.join(OUT_DIR, `${slug}.mp4`);

const { serveUrl, browser, inputProps, composition } = await prepare(slug);
let last = -1;
const t0 = Date.now();
await renderMedia({
  composition,
  serveUrl,
  inputProps,
  codec: "h264",
  crf: draft ? 26 : 17,
  scale: draft ? 0.5 : 1,
  audioBitrate: "320k",
  outputLocation: raw,
  puppeteerInstance: browser,
  chromiumOptions,
  onProgress: ({ progress }) => {
    const pct = Math.floor(progress * 10) * 10;
    if (pct !== last) {
      last = pct;
      process.stdout.write(`🎬 ${pct}% `);
    }
  },
});
await browser.close({ silent: true });
console.log(`\nrendered in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

if (draft) {
  console.log(`✔ draft: ${path.relative(process.cwd(), raw)}`);
  process.exit(0);
}

const hasAudio = props.scenes.some((s) => s.audio) || props.music || props.scenes.some((s) => s.sfx.length);
if (hasAudio) {
  await run(
    ["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-movflags", "+faststart", final],
    { quiet: true },
  );
  rmSync(raw);
} else {
  await run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-c", "copy", "-movflags", "+faststart", final], { quiet: true });
  rmSync(raw);
}

// Verify.
const { out } = await run(
  ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", final],
  { quiet: true },
);
const probe = JSON.parse(out) as { streams: { codec_type: string; width?: number; height?: number; r_frame_rate?: string }[]; format: { duration: string } };
const v = probe.streams.find((s) => s.codec_type === "video");
const a = probe.streams.find((s) => s.codec_type === "audio");
let lufs = "n/a";
if (a) {
  const { err } = await run(["ffmpeg", "-hide_banner", "-nostats", "-i", final, "-af", "ebur128", "-f", "null", "-"], { quiet: true });
  lufs = err.match(/I:\s+(-?[\d.]+) LUFS/g)?.pop()?.replace(/I:\s+/, "") ?? "n/a";
}
console.log(`\n✔ ${path.relative(process.cwd(), final)}`);
console.log(`  ${v?.width}x${v?.height} @ ${v?.r_frame_rate}, ${Number(probe.format.duration).toFixed(2)}s, audio: ${a ? "yes" : "NO"}, loudness: ${lufs}`);
