import { Config } from "@remotion/cli/config";

Config.setEntryPoint("src/index.ts");
Config.setVideoImageFormat("jpeg");
// three.js needs a real GPU-backed GL context in headless Chrome on macOS.
Config.setChromiumOpenGlRenderer("angle");
Config.setOverwriteOutput(true);
