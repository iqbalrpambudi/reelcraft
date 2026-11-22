// Country shapes + flags (+ an optional flat satellite basemap) for the world-map and globe-map elements.
// Usage: pnpm geo <slug> --countries DNK,SWE,NOR [--bbox -26,34,49,72 --wide -45,5,75,84 --zoom 7]
//   --countries Natural Earth ADM0_A3 codes → public/projects/<slug>/countries.geojson (globe-map `map`).
//   --bbox west,south,east,north (degrees) also builds the flat world-map basemap at --zoom (web-map tile zoom 4–8;
//   7 ≈ 1 km/px) → basemap.jpg + geo.json; --wide a larger box drawn underneath at zoom-2 (needed when the camera
//   zooms out to a whole continent in 9:16).
// Flags go to public/assets/flags/{4x3,1x1}/<iso2>.svg.
// Sources, all free for commercial use: NASA Blue Marble shaded relief + bathymetry via GIBS (public domain), Natural Earth 10m
// admin-0 (public domain), flag-icons (MIT). Downloads are cached in .cache/.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GIBS_TILES, mercY, projector, type GeoCountry, type GeoMap } from "../src/lib/geo";
import { fail, flagValue, PUBLIC, publicProjectDir, ROOT, slugArg } from "./lib";

const slug = slugArg();
const ids = (flagValue("countries") ?? "").split(",").filter(Boolean).map((s) => s.trim().toUpperCase());
if (ids.length === 0) fail("Give --countries with Natural Earth ADM0_A3 codes, e.g. --countries DNK,CHE");
const bboxArg = flagValue("bbox")?.split(",").map(Number) as GeoMap["bbox"] | undefined;
if (bboxArg) {
  const [w, s, e, n] = bboxArg;
  if (bboxArg.length !== 4 || bboxArg.some(Number.isNaN)) fail("--bbox must be west,south,east,north in degrees, e.g. --bbox -26,34,49,72");
  if (!(w < e && s < n && w >= -180 && e <= 180 && s >= -80 && n <= 80)) fail("--bbox out of range (lat ±80, lon ±180).");
}
const wide = flagValue("wide")?.split(",").map(Number) as GeoMap["bbox"] | undefined;
if (wide && (!bboxArg || wide.length !== 4 || wide.some(Number.isNaN) || wide[0] > bboxArg[0] || wide[1] > bboxArg[1] || wide[2] < bboxArg[2] || wide[3] < bboxArg[3]))
  fail("--wide must be west,south,east,north and contain --bbox.");
const zoom = Number(flagValue("zoom") ?? 7);
if (!(Number.isInteger(zoom) && zoom >= 4 && zoom <= 8)) fail("--zoom must be 4–8 (7 ≈ 1 km/px, fits a country; 8 for small ones).");

const CACHE = path.join(ROOT, ".cache");
const download = async (url: string, file: string, quiet = false) => {
  if (existsSync(file)) return file;
  if (!quiet) console.log(`⬇ ${url}`);
  const r = await fetch(url);
  if (!r.ok) fail(`Download failed (${r.status}): ${url}`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file + ".part", Buffer.from(await r.arrayBuffer()));
  renameSync(file + ".part", file);
  return file;
};
const outDir = publicProjectDir(slug);
mkdirSync(outDir, { recursive: true });

// ── Basemap (world-map only): GIBS Web Mercator tiles (256 px), stitched with ffmpeg's tile filter and cropped to the bbox.
/** Builds <file> for box at zoom z; returns its size and its top-left corner in global pixels of zoom z. */
const basemap = async ([w, s, e, n]: GeoMap["bbox"], z: number, file: string) => {
  const worldPx = 256 * 2 ** z;
  const gx = (lon: number) => ((lon + 180) / 360) * worldPx;
  const gy = (lat: number) => ((1 - mercY(lat) / Math.PI) / 2) * worldPx;
  const [tx0, tx1] = [Math.floor(gx(w) / 256), Math.floor((gx(e) - 1e-6) / 256)];
  const [ty0, ty1] = [Math.floor(gy(n) / 256), Math.floor((gy(s) - 1e-6) / 256)];
  const seqDir = path.join(CACHE, "seq");
  rmSync(seqDir, { recursive: true, force: true });
  mkdirSync(seqDir, { recursive: true });
  console.log(`⬇ ${(tx1 - tx0 + 1) * (ty1 - ty0 + 1)} GIBS tiles (zoom ${z}) …`);
  let i = 0;
  for (let y = ty0; y <= ty1; y++) {
    const row = [];
    for (let x = tx0; x <= tx1; x++) {
      const url = GIBS_TILES.replace("{z}", `${z}`).replace("{y}", `${y}`).replace("{x}", `${x}`);
      row.push(download(url, path.join(CACHE, "gibs", `${z}`, `${y}`, `${x}.jpeg`), true));
    }
    for (const f of await Promise.all(row)) copyFileSync(f, path.join(seqDir, `${String(i++).padStart(5, "0")}.jpg`));
  }
  const [x0, y0] = [Math.round(gx(w)), Math.round(gy(n))];
  const [width, height] = [Math.round(gx(e)) - x0, Math.round(gy(s)) - y0];
  console.log(`🗺  ${path.basename(file)} ${width}x${height}`);
  const ff = spawnSync(
    "ffmpeg",
    [
      ...["-v", "error", "-y", "-framerate", "1", "-i", path.join(seqDir, "%05d.jpg")],
      ...["-vf", `tile=${tx1 - tx0 + 1}x${ty1 - ty0 + 1},crop=${width}:${height}:${x0 - tx0 * 256}:${y0 - ty0 * 256}`],
      ...["-frames:v", "1", "-q:v", "3", path.join(outDir, file)],
    ],
    { stdio: "inherit" },
  );
  if (ff.status !== 0) fail("ffmpeg failed building the basemap.");
  return { width, height, x0, y0 };
};

// ── Countries: Natural Earth admin-0.
type Ring = number[][];
type Feature = { properties: Record<string, string | number>; geometry: { type: string; coordinates: Ring[] | Ring[][] } };
const neFile = await download(
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson",
  path.join(CACHE, "ne_10m_admin_0_countries.geojson"),
);
const features = (JSON.parse(readFileSync(neFile, "utf8")) as { features: Feature[] }).features;
const ringArea = (r: Ring) => Math.abs(r.reduce((a, [x, y], i) => a + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0)) / 2;
/** Rounded to 0.01° (~1 km), enough for country-level views and ~10x smaller. */
const simplify = (r: Ring) => {
  const out: Ring = [];
  for (const [lon, lat] of r) {
    const p = [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
};

const project = bboxArg && projector(bboxArg, (256 * 2 ** zoom) / 360);
const countries: Record<string, GeoCountry> = {};
const globeFeatures: object[] = [];
for (const id of ids) {
  const f = features.find((x) => x.properties.ADM0_A3 === id) ?? features.find((x) => x.properties.ISO_A3 === id);
  if (!f) fail(`Country "${id}" not in Natural Earth (use ADM0_A3 codes, e.g. DNK, GBR, CHE).`);
  const props = f!.properties;
  const polys = (f!.geometry.type === "Polygon" ? [f!.geometry.coordinates] : f!.geometry.coordinates) as Ring[][];
  const iso2 = String(props.ISO_A2_EH ?? props.ISO_A2).toLowerCase();

  // globe-map: all polygons; the camera frames only the big ones (skips overseas islands and antimeridian slivers).
  const largest = Math.max(...polys.map((p) => ringArea(p[0])));
  const main = polys.filter((p) => ringArea(p[0]) >= largest * 0.05).flatMap((p) => p[0]);
  const lons = main.map((p) => p[0]);
  const lats = main.map((p) => p[1]);
  const polygons = polys.map((p) => p.map(simplify).filter((r) => r.length > 3)).filter((p) => p.length > 0);
  globeFeatures.push({
    type: "Feature",
    properties: {
      id,
      name: props.NAME,
      iso2,
      bounds: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
      label: [props.LABEL_X, props.LABEL_Y],
    },
    geometry: { type: "MultiPolygon", coordinates: polygons },
  });

  // world-map: outer rings of the polygons that touch the bbox, in world px.
  if (bboxArg && project) {
    const [west, south, east, north] = bboxArg;
    const rings: [number, number][][] = [];
    for (const [outer] of polys) {
      if (!outer.some(([lon, lat]) => lon >= west && lon <= east && lat >= south && lat <= north)) continue; // e.g. Svalbard
      const ring: [number, number][] = [];
      for (const [lon, lat] of outer) {
        const [x, y] = project(lon, lat).map((v) => Math.round(v * 2) / 2) as [number, number];
        const last = ring[ring.length - 1];
        if (!last || last[0] !== x || last[1] !== y) ring.push([x, y]);
      }
      if (ring.length > 2) rings.push(ring);
    }
    if (rings.length === 0) fail(`${id} has no land inside --bbox.`);
    const xs = rings.flat().map((p) => p[0]);
    const ys = rings.flat().map((p) => p[1]);
    countries[id] = { name: String(props.NAME), iso2, rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  }

  for (const shape of ["4x3", "1x1"]) {
    const file = await download(`https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/${shape}/${iso2}.svg`, path.join(PUBLIC, "assets", "flags", shape, `${iso2}.svg`));
    // The 4x3 flag is stretched over the whole country; an SVG keeps its own aspect ratio unless told not to.
    const svg = readFileSync(file, "utf8");
    if (shape === "4x3" && !svg.includes("preserveAspectRatio")) writeFileSync(file, svg.replace("<svg ", '<svg preserveAspectRatio="none" '));
  }
  console.log(`  ${id}  ${props.NAME} (${iso2}), ${polys.length} polygon(s)`);
}
writeFileSync(path.join(outDir, "countries.geojson"), JSON.stringify({ type: "FeatureCollection", features: globeFeatures }));
console.log(`\n✔ public/projects/${slug}/countries.geojson — "map" for globe-map.`);

if (bboxArg) {
  const detail = await basemap(bboxArg, zoom, "basemap.jpg");
  // Low-res layer under the detail one, so zoomed-out 9:16 views never run off the image.
  let under: GeoMap["under"];
  if (wide) {
    const scale = 4; // two zoom levels down
    const u = await basemap(wide, zoom - 2, "basemap-wide.jpg");
    under = { image: `projects/${slug}/basemap-wide.jpg`, x: u.x0 * scale - detail.x0, y: u.y0 * scale - detail.y0, scale };
  }
  const geo: GeoMap = { image: `projects/${slug}/basemap.jpg`, bbox: bboxArg, width: detail.width, height: detail.height, res: (256 * 2 ** zoom) / 360, under, countries };
  writeFileSync(path.join(outDir, "geo.json"), JSON.stringify(geo)); // compact: rings are thousands of points
  console.log(`✔ public/projects/${slug}/geo.json — "map" for world-map.`);
}
