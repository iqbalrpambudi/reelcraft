// Generate narration per scene with ElevenLabs (text-to-speech/with-timestamps) and
// write word timings to public/projects/<slug>/timing.json.
// Scenes whose text/voice/model/settings did not change are reused from cache (no credits spent).
//
// Usage: pnpm tts <slug> [--dry] [--force] [--scene <id>]
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { TimingFile } from "../src/lib/resolve";
import { env, fail, ffprobeDuration, flag, flagValue, loadStoryboard, loadTiming, PUBLIC, publicProjectDir, sha1, slugArg, timingPath, writeJson } from "./lib";

const API = "https://api.elevenlabs.io/v1";

type Alignment = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
type TtsResponse = { audio_base64: string; alignment: Alignment | null; normalized_alignment: Alignment | null };

const slug = slugArg();
const sb = loadStoryboard(slug);
const dry = flag("dry");
const force = flag("force");
const onlyScene = flagValue("scene");

// --dry only counts characters, so it works before .env is filled in.
const modelId = env("ELEVENLABS_MODEL_ID", !dry) || "(unset)";
const voiceId = sb.voiceId ?? (env("ELEVENLABS_VOICE_ID", !dry) || "(unset)");
const apiKey = dry ? "" : env("ELEVENLABS_API_KEY");

const timing: TimingFile = loadTiming(slug) ?? { scenes: {} };
const audioDir = path.join(publicProjectDir(slug), "audio");
mkdirSync(audioDir, { recursive: true });

/** Character alignment → words with start/end seconds. */
const toWords = (a: Alignment) => {
  const words: { text: string; start: number; end: number }[] = [];
  let cur = "";
  let start = 0;
  let end = 0;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) words.push({ text: cur, start, end });
      cur = "";
      return;
    }
    if (!cur) start = a.character_start_times_seconds[i];
    cur += ch;
    end = a.character_end_times_seconds[i];
  });
  if (cur) words.push({ text: cur, start, end });
  return words;
};

const callTts = async (body: Record<string, unknown>): Promise<TtsResponse> => {
  const res = await fetch(`${API}/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`ElevenLabs ${res.status}: ${text.slice(0, 500)}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as TtsResponse;
};

let chars = 0;
let generated = 0;
let reused = 0;

for (let i = 0; i < sb.scenes.length; i++) {
  const scene = sb.scenes[i];
  const text = scene.narration.trim();
  const hash = sha1({ text, voiceId, modelId, settings: sb.voiceSettings, lang: sb.language });
  const prev = timing.scenes[scene.id];
  const cached = prev && prev.hash === hash && existsSync(path.join(PUBLIC, prev.file));
  const forced = force || onlyScene === scene.id;

  if (cached && !forced) {
    reused++;
    continue;
  }
  if (onlyScene && onlyScene !== scene.id) continue;

  chars += text.length;
  if (dry) {
    console.log(`would generate ${scene.id} (${text.length} chars)`);
    continue;
  }

  const base: Record<string, unknown> = {
    text,
    model_id: modelId,
    voice_settings: Object.keys(sb.voiceSettings).length ? sb.voiceSettings : undefined,
    seed: parseInt(hash.slice(0, 8), 16),
  };
  const full = {
    ...base,
    language_code: sb.language,
    previous_text: sb.scenes[i - 1]?.narration,
    next_text: sb.scenes[i + 1]?.narration,
  };

  process.stdout.write(`🎙  ${scene.id}: generating (${text.length} chars)… `);
  let data: TtsResponse | undefined;
  try {
    data = await callTts(full);
  } catch (e) {
    const err = e as Error & { status?: number };
    if (err.status === 401) fail(`ElevenLabs rejected the API key (401). Check ELEVENLABS_API_KEY.\n${err.message}`);
    if (err.status === 400 || err.status === 422) {
      // Some models don't accept language_code / previous_text / next_text — retry with the minimal body.
      process.stdout.write("retrying without language/context… ");
      try {
        data = await callTts(base);
      } catch (e2) {
        fail((e2 as Error).message);
      }
    } else {
      fail(err.message);
    }
  }

  const alignment = data!.alignment ?? data!.normalized_alignment;
  if (!alignment) fail(`No alignment returned for ${scene.id}.`);

  // Remove older takes of this scene.
  for (const f of readdirSync(audioDir)) if (f.startsWith(`${scene.id}-`)) rmSync(path.join(audioDir, f));
  const fileName = `${scene.id}-${hash.slice(0, 8)}.mp3`;
  const abs = path.join(audioDir, fileName);
  writeFileSync(abs, Buffer.from(data!.audio_base64, "base64"));
  const duration = await ffprobeDuration(abs);

  let words = toWords(alignment!);
  // Keep the storyboard's spelling for captions when the word count matches.
  const sbWords = text.split(/\s+/).filter(Boolean);
  if (sbWords.length === words.length) words = words.map((w, j) => ({ ...w, text: sbWords[j] }));

  timing.scenes[scene.id] = { text: scene.narration, hash, file: `projects/${slug}/audio/${fileName}`, duration, words };
  writeJson(timingPath(slug), timing);
  generated++;
  console.log(`${duration.toFixed(2)}s, ${words.length} words`);
}

// Drop timing entries for scenes that no longer exist.
for (const id of Object.keys(timing.scenes)) if (!sb.scenes.some((s) => s.id === id)) delete timing.scenes[id];
if (!dry) writeJson(timingPath(slug), timing);

console.log(
  dry
    ? `\nDry run: ${chars} characters would be sent to ElevenLabs (${reused} scene(s) cached).`
    : `\n✔ voice: ${generated} generated (${chars} chars), ${reused} reused from cache. Next: pnpm props ${slug}`,
);
