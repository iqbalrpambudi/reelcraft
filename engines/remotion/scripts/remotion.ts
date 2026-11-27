// Bundle the Remotion project once and open a browser, shared by stills.ts and render.ts.
import { bundle } from "@remotion/bundler";
import { openBrowser, selectComposition, type ChromiumOptions } from "@remotion/renderer";
import { existsSync } from "node:fs";
import path from "node:path";
import { fail, projectDir, publicProjectDir, ROOT } from "./lib";

export const chromiumOptions: ChromiumOptions = { gl: "angle" };

/** The folder the `custom` element loads scenes from: this project's scenes/, or an empty one. */
export const scenesDir = (slug?: string) => {
  const dir = slug && path.join(projectDir(slug), "scenes");
  return dir && existsSync(dir) ? dir : path.join(ROOT, "src/custom/none");
};

export const prepare = async (slug: string) => {
  if (!existsSync(path.join(publicProjectDir(slug), "props.json"))) fail(`No props.json for ${slug}. Run: pnpm props ${slug}`);
  process.stdout.write("📦 bundling… ");
  const serveUrl = await bundle({
    entryPoint: path.join(ROOT, "src/index.ts"),
    publicDir: path.join(ROOT, "public"),
    webpackOverride: (c) => ({ ...c, resolve: { ...c.resolve, alias: { ...c.resolve?.alias, "@project-scenes": scenesDir(slug) } } }),
  });
  console.log("done");
  const browser = await openBrowser("chrome", { chromiumOptions });
  const inputProps = { slug };
  const composition = await selectComposition({ serveUrl, id: "PapercutShort", inputProps, puppeteerInstance: browser, chromiumOptions });
  return { serveUrl, browser, inputProps, composition };
};
