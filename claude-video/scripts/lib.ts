// Shared helpers for the pipeline scripts (run with tsx on Node).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Storyboard } from "../src/schema/storyboard";
import type { SfxManifest, TimingFile } from "../src/lib/resolve";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Load .env (Node >= 21) without overriding variables already set in the shell.
if (existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));
export const PUBLIC = path.join(ROOT, "public");
export const projectDir = (slug: string) => path.join(ROOT, "projects", slug);
export const publicProjectDir = (slug: string) => path.join(PUBLIC, "projects", slug);
export const SFX_DIR = path.join(PUBLIC, "assets", "sfx");
export const SFX_MANIFEST = path.join(SFX_DIR, "manifest.json");
export const OUT_DIR = path.join(ROOT, "out");

export const sha1 = (v: unknown) => createHash("sha1").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");

export const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
export const readJsonOr = <T>(file: string, fallback: T): T => (existsSync(file) ? readJson<T>(file) : fallback);
export const writeJson = (file: string, data: unknown) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
};

export const fail = (msg: string): never => {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
};

/** First positional CLI arg = slug. */
export const slugArg = () => {
  const slug = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!slug) fail(`Usage: ${path.basename(process.argv[1])} <slug> [flags]`);
  if (!existsSync(projectDir(slug!))) fail(`projects/${slug}/ does not exist.`);
  return slug!;
};

export const flag = (name: string) => process.argv.includes(`--${name}`);
export const flagValue = (name: string) => {
  const i = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  const a = process.argv[i];
  return a.includes("=") ? a.split("=").slice(1).join("=") : process.argv[i + 1];
};

export const loadStoryboard = (slug: string) => {
  const file = path.join(projectDir(slug), "storyboard.json");
  if (!existsSync(file)) fail(`projects/${slug}/storyboard.json not found.`);
  let raw: unknown;
  try {
    raw = readJson(file);
  } catch (e) {
    fail(`storyboard.json is not valid JSON: ${(e as Error).message}`);
  }
  const parsed = Storyboard.safeParse(raw);
  if (!parsed.success) {
    fail(
      `storyboard.json failed validation:\n` +
        parsed.error.issues.map((i) => `  • ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n"),
    );
  }
  if (parsed.data!.slug !== slug) fail(`storyboard.slug is "${parsed.data!.slug}" but the folder is "${slug}".`);
  return parsed.data!;
};

export const timingPath = (slug: string) => path.join(publicProjectDir(slug), "timing.json");
export const loadTiming = (slug: string) => readJsonOr<TimingFile | null>(timingPath(slug), null);
export const loadSfxManifest = () => readJsonOr<SfxManifest>(SFX_MANIFEST, { entries: {} });

export const env = (key: string, required = true) => {
  const v = process.env[key]?.trim();
  if (!v && required) fail(`${key} is not set. Copy .env.example to .env and fill it in.`);
  return v ?? "";
};

export const run = (cmd: string[], opts: { quiet?: boolean } = {}) =>
  new Promise<{ out: string; err: string }>((resolve) => {
    const p = spawn(cmd[0], cmd.slice(1), { stdio: ["ignore", opts.quiet ? "pipe" : "inherit", "pipe"] });
    let out = "";
    let err = "";
    p.stdout?.on("data", (d) => (out += d));
    p.stderr?.on("data", (d) => (err += d));
    p.on("close", (code) => {
      if (code !== 0) fail(`${cmd[0]} exited with ${code}\n${err.slice(-2000)}`);
      resolve({ out, err });
    });
  });

export const ffprobeDuration = async (file: string) => {
  const { out } = await run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { quiet: true });
  return Number(out.trim());
};
