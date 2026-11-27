// Country shapes + flags (+ an optional flat satellite basemap) for the world-map and globe-map elements.
// Usage: pnpm geo <slug> --countries DNK,SWE,NOR [--bbox -26,34,49,72 --wide -45,5,75,84 --zoom 7]
//          [--places "Moskow=Moscow, Russia;Vladivostok"] [--route trans-siberia=wikidata:Q58767 --route …]
//   --countries Natural Earth ADM0_A3 codes → public/projects/<slug>/countries.geojson (globe-map `map`).
//   --bbox west,south,east,north (degrees) also builds the flat world-map basemap at --zoom (web-map tile zoom 4–8;
//   7 ≈ 1 km/px) → basemap.jpg + geo.json; --wide a larger box drawn underneath at zoom-2 (needed when the camera
//   zooms out to a whole continent in 9:16).
// Flags go to public/assets/flags/{4x3,1x1}/<iso2>.svg.
//   --places name=query;… geocodes each place with Nominatim (OpenStreetMap) → places.json, for labels/fit `place:<name>`.
//   --route id=<source> (repeatable) → places.json routes, for globe-map `routes`. Sources, best first:
//     wikidata:Q58767   the OSM relation Wikidata links (P402): the real track
//     relation:4224465  an OSM route relation id
//     via:Yiwu;Dostyk;Madrid  stops geocoded with Nominatim, joined by great circles (approximate: name the source of
//                       the stop list in the brief)
// Sources, all free for commercial use: NASA Blue Marble shaded relief + bathymetry via GIBS (public domain), Natural Earth 10m
// admin-0 (public domain), flag-icons (MIT). Downloads are cached in .cache/.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GIBS_TILES, haversine, mercY, projector, type GeoCountry, type GeoMap, type PlacesFile } from "../src/lib/geo";
import { fail, flagValue, PUBLIC, publicProjectDir, readJson, ROOT, sha1, slugArg } from "./lib";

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

// ── Places and routes: coordinates from OpenStreetMap (via Nominatim, Wikidata, the OSM API), never typed in.
const placesArg = flagValue("places");
const routeArgs = process.argv.flatMap((a, i) => (a === "--route" ? [process.argv[i + 1]] : []));
if (placesArg || routeArgs.length > 0) {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  /** Cached GET; Nominatim's policy is at most one request a second, so every network call waits. */
  const getJson = async <T>(url: string): Promise<T> => {
    const file = path.join(CACHE, "osm", `${sha1(url)}.json`);
    if (existsSync(file)) return readJson<T>(file);
    for (let attempt = 1; ; attempt++) {
      const r = await fetch(url, { headers: { "User-Agent": "reelcraft-remotion/0.1 (papercut explainer)" } });
      await sleep(1100);
      if (r.ok) {
        const data = await r.text();
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, data);
        return JSON.parse(data) as T;
      }
      if (attempt >= 3 || r.status === 404) fail(`${r.status} from ${url}`);
      await sleep(3000 * attempt);
    }
  };
  type Hit = { lat: string; lon: string; osm_type: string; osm_id: number; display_name: string; extratags?: { wikidata?: string } };
  type Entity = { entities: Record<string, { claims: Record<string, { mainsnak: { datavalue?: { value: unknown } } }[]> }> };
  const claim = async (q: string, prop: string) =>
    Object.values((await getJson<Entity>(`https://www.wikidata.org/wiki/Special:EntityData/${q}.json`)).entities)[0].claims[prop]?.[0]?.mainsnak.datavalue?.value;
  const geocode = async (query: string) => {
    const [hit] = await getJson<Hit[]>(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&extratags=1&accept-language=en&q=${encodeURIComponent(query)}`);
    if (!hit) fail(`Nominatim found nothing for "${query}". Make the query more specific ("Brest, Belarus").`);
    const source = `OSM ${hit.osm_type} ${hit.osm_id} (Nominatim)`;
    // A city boundary's centroid can sit far from the centre (Moscow: 14 km south); Wikidata's coordinate is the centre.
    const q = hit.extratags?.wikidata;
    const c = q ? ((await claim(q, "P625")) as { latitude: number; longitude: number } | undefined) : undefined;
    if (c) return { lon: c.longitude, lat: c.latitude, label: hit.display_name, source: `Wikidata ${q} P625, found via ${source}` };
    return { lon: Number(hit.lon), lat: Number(hit.lat), label: hit.display_name, source };
  };
  const out: PlacesFile = { places: {}, routes: {} };

  for (const item of (placesArg ?? "").split(";").map((x) => x.trim()).filter(Boolean)) {
    const [name, query] = item.includes("=") ? item.split("=", 2).map((x) => x.trim()) : [item.split(",")[0].trim(), item];
    out.places[name] = await geocode(query);
    console.log(`📍 ${name}: ${out.places[name].lat.toFixed(3)}, ${out.places[name].lon.toFixed(3)}  ${out.places[name].label}`);
  }

  type OsmEl = { type: string; id: number; lon?: number; lat?: number; nodes?: number[]; members?: { type: string; ref: number; role: string }[]; tags?: Record<string, string> };
  /** The relation's ways in member order, each flipped to continue from the previous one. */
  const relationLine = async (id: number) => {
    console.log(`⬇ OSM relation ${id} …`);
    const els = (await getJson<{ elements: OsmEl[] }>(`https://api.openstreetmap.org/api/0.6/relation/${id}/full.json`)).elements;
    const nodes = new Map(els.filter((e) => e.type === "node").map((e) => [e.id, [e.lon!, e.lat!] as [number, number]]));
    const ways = new Map(els.filter((e) => e.type === "way").map((e) => [e.id, e.nodes!]));
    const rel = els.find((e) => e.type === "relation" && e.id === id)!;
    const line: [number, number][] = [];
    let gaps = 0;
    for (const m of rel.members!.filter((m) => m.type === "way" && ways.has(m.ref) && m.role === "")) {
      let pts = ways.get(m.ref)!.map((n) => nodes.get(n)!);
      if (line.length === 0) {
        line.push(...pts);
        continue;
      }
      const end = line[line.length - 1];
      // The first way may point away from the second: flip it once that is clear.
      if (line.length === pts.length && Math.min(haversine(line[0], pts[0]), haversine(line[0], pts[pts.length - 1])) < Math.min(haversine(end, pts[0]), haversine(end, pts[pts.length - 1]))) line.reverse();
      const tail = line[line.length - 1];
      if (haversine(tail, pts[pts.length - 1]) < haversine(tail, pts[0])) pts = pts.reverse();
      if (haversine(tail, pts[0]) > 5) gaps++;
      line.push(...pts);
    }
    if (line.length < 2) fail(`OSM relation ${id} has no track ways. Use another relation or via:.`);
    return { line, gaps, name: rel.tags?.["name:en"] ?? rel.tags?.name ?? `relation ${id}` };
  };
  /** Douglas–Peucker in degrees; iterative, routes have ~100k points. */
  const simplify = (pts: [number, number][], eps: number) => {
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack: [number, number][] = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop()!;
      const [[x1, y1], [x2, y2]] = [pts[a], pts[b]];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1e-12;
      let [far, dmax] = [-1, eps];
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((x2 - x1) * (y1 - pts[i][1]) - (x1 - pts[i][0]) * (y2 - y1)) / len;
        if (d > dmax) [far, dmax] = [i, d];
      }
      if (far > 0) {
        keep[far] = 1;
        stack.push([a, far], [far, b]);
      }
    }
    return pts.filter((_, i) => keep[i]);
  };
  /** Points every ~50 km along the great circle a → b, so the line curves with the globe. */
  const arc = (a: [number, number], b: [number, number]): [number, number][] => {
    const n = Math.max(1, Math.ceil(haversine(a, b) / 50));
    const v = ([lon, lat]: [number, number]) => [Math.cos((lat * Math.PI) / 180) * Math.cos((lon * Math.PI) / 180), Math.cos((lat * Math.PI) / 180) * Math.sin((lon * Math.PI) / 180), Math.sin((lat * Math.PI) / 180)];
    const [p, q] = [v(a), v(b)];
    const w = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]));
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const [ka, kb] = w < 1e-9 ? [1 - t, t] : [Math.sin((1 - t) * w) / Math.sin(w), Math.sin(t * w) / Math.sin(w)];
      const [x, y, z] = [0, 1, 2].map((j) => ka * p[j] + kb * q[j]);
      return [(Math.atan2(y, x) * 180) / Math.PI, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI] as [number, number];
    });
  };
  const length = (pts: [number, number][]) => pts.slice(1).reduce((km, p, i) => km + haversine(pts[i], p), 0);

  for (const arg of routeArgs) {
    const m = /^([a-z0-9-]+)=(wikidata|relation|via):(.+)$/.exec(arg ?? "");
    if (!m) fail(`--route must be id=wikidata:Q…, id=relation:<osm id> or id=via:Stop A;Stop B (got "${arg}")`);
    const [, id, kind, value] = m!;
    if (kind === "via") {
      const stops = value.split(";").map((x) => x.trim()).filter(Boolean);
      if (stops.length < 2) fail(`--route ${id}: via needs at least two stops.`);
      const pts: [number, number][] = [];
      for (const stop of stops) {
        const p = await geocode(stop);
        out.places[stop.split(",")[0].trim()] ??= p;
        pts.push([p.lon, p.lat]);
      }
      const coordinates = pts.slice(1).flatMap((p, i) => arc(pts[i], p).slice(i ? 1 : 0));
      out.routes[id] = { name: stops.join(" → "), source: `stops geocoded with Nominatim: ${stops.join("; ")}`, lengthKm: Math.round(length(coordinates)), approximate: true, coordinates };
    } else {
      let relation = Number(value);
      if (kind === "wikidata") {
        relation = Number(await claim(value, "P402"));
        if (!relation) fail(`Wikidata ${value} has no OpenStreetMap relation (P402). Use relation:<id> or via:… with a cited stop list.`);
      }
      const { line, gaps, name } = await relationLine(relation);
      if (gaps > 0) console.warn(`⚠ ${id}: ${gaps} gap(s) over 5 km between ways; the OSM relation may be incomplete — check lengthKm.`);
      out.routes[id] = { name, source: `OSM relation ${relation}${kind === "wikidata" ? ` (Wikidata ${value} P402)` : ""}`, lengthKm: Math.round(length(line)), approximate: false, coordinates: simplify(line, 0.01) };
    }
    const r = out.routes[id];
    console.log(`🛤  ${id}: ${r.name}, ${r.lengthKm} km, ${r.coordinates.length} points — ${r.source}`);
  }
  writeFileSync(path.join(outDir, "places.json"), JSON.stringify(out));
  console.log(`✔ public/projects/${slug}/places.json — labels/fit "place:<name>", routes "<id>". Write the sources in the brief.`);
}
