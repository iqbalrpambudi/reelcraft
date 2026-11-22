// Generate any SFX cues used by the storyboard that are not in the shared library yet
// (public/assets/sfx/, keyed by prompt + duration). Each prompt is only paid for once, ever.
//
// Usage: pnpm sfx <slug> [--dry]
//        pnpm sfx --prompt "paper whoosh, quick" [--duration 1]   (add one cue to the library)
import { writeFileSync } from "node:fs";
import path from "node:path";
import { sfxId } from "../src/lib/resolve";
import { env, fail, flag, flagValue, loadSfxManifest, loadStoryboard, SFX_DIR, SFX_MANIFEST, slugArg, writeJson } from "./lib";

const manifest = loadSfxManifest();
const dry = flag("dry");

const wanted = new Map<string, { prompt: string; duration?: number }>();
const single = flagValue("prompt");
if (single) {
  const d = flagValue("duration");
  wanted.set(sfxId(single, d ? Number(d) : undefined), { prompt: single, duration: d ? Number(d) : undefined });
} else {
  const sb = loadStoryboard(slugArg());
  for (const scene of sb.scenes) for (const c of scene.sfx) wanted.set(sfxId(c.cue, c.duration), { prompt: c.cue, duration: c.duration });
}

const missing = [...wanted].filter(([id]) => !manifest.entries[id]);
if (missing.length === 0) {
  console.log(`✔ all ${wanted.size} SFX cue(s) already in the library.`);
  process.exit(0);
}
if (dry) {
  missing.forEach(([id, c]) => console.log(`would generate ${id}: "${c.prompt}"${c.duration ? ` (${c.duration}s)` : ""}`));
  process.exit(0);
}

const apiKey = env("ELEVENLABS_API_KEY");
for (const [id, c] of missing) {
  process.stdout.write(`🔊 ${id}… `);
  const res = await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128", {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ text: c.prompt, duration_seconds: c.duration, prompt_influence: 0.5 }),
  });
  if (!res.ok) fail(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const file = path.join(SFX_DIR, `${id}.mp3`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  manifest.entries[id] = { prompt: c.prompt, duration: c.duration, file: `assets/sfx/${id}.mp3`, createdAt: new Date().toISOString() };
  writeJson(SFX_MANIFEST, manifest);
  console.log("done");
}
console.log(`\n✔ ${missing.length} SFX generated. Next: pnpm props <slug>`);
