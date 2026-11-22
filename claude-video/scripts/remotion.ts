// Bundle the Remotion project once and open a browser, shared by stills.ts and render.ts.
import { bundle } from "@remotion/bundler";
import { openBrowser, selectComposition, type ChromiumOptions } from "@remotion/renderer";
import { existsSync } from "node:fs";
import path from "node:path";
import { fail, publicProjectDir, ROOT } from "./lib";

export const chromiumOptions: ChromiumOptions = { gl: "angle" };

export const prepare = async (slug: string) => {
  if (!existsSync(path.join(publicProjectDir(slug), "props.json"))) fail(`No props.json for ${slug}. Run: pnpm props ${slug}`);
  process.stdout.write("📦 bundling… ");
  const serveUrl = await bundle({ entryPoint: path.join(ROOT, "src/index.ts"), publicDir: path.join(ROOT, "public") });
  console.log("done");
  const browser = await openBrowser("chrome", { chromiumOptions });
  const inputProps = { slug };
  const composition = await selectComposition({ serveUrl, id: "PapercutShort", inputProps, puppeteerInstance: browser, chromiumOptions });
  return { serveUrl, browser, inputProps, composition };
};
