import { Config } from "@remotion/cli/config";
import { existsSync } from "node:fs";
import path from "node:path";

Config.setEntryPoint("src/index.ts");
Config.setVideoImageFormat("jpeg");
// three.js needs a real GPU-backed GL context in headless Chrome on macOS.
Config.setChromiumOpenGlRenderer("angle");
Config.setOverwriteOutput(true);
// Studio has no slug: REELCRAFT_SLUG=<slug> pnpm studio loads that project's `custom` scenes (render: scripts/remotion.ts)
const scenes = path.resolve("projects", process.env.REELCRAFT_SLUG ?? "-", "scenes");
Config.overrideWebpackConfig((c) => ({
  ...c,
  resolve: { ...c.resolve, alias: { ...c.resolve?.alias, "@project-scenes": existsSync(scenes) ? scenes : path.resolve("src/custom/none") } },
}));
