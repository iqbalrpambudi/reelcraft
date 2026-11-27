// Fetch a real street map from OpenStreetMap (Overpass API, free, no key) and turn it into
// public/projects/<slug>/map.json for the city-3d element (`"map": "projects/<slug>/map.json"`).
// Roads keep their real shape; houses/shops/trees are placed procedurally in the gaps.
// Usage: pnpm map <slug> --point bukit=-6.3112,106.7222 --point jembatan=-6.3037,106.7238 [--radius 900] [--scale 20]
// Units: 1 unit = --scale metres (default 20). North is -z, east is +x. Prints the coordinates to use in the storyboard.
import path from "node:path";
import { random } from "remotion";
import { fail, flagValue, publicProjectDir, slugArg, writeJson } from "./lib";
import { pathLength, RAIL_HALF, ROAD_HALF, type CityMap, type MapLandmark, type MapRail, type MapRoad } from "../src/three/city";

const slug = slugArg();
const points: Record<string, [number, number]> = {};
process.argv.forEach((a, i) => {
  if (a !== "--point") return;
  const m = process.argv[i + 1]?.match(/^([\w-]+)=(-?[\d.]+),(-?[\d.]+)$/);
  if (!m) fail(`--point must look like name=lat,lon (got "${process.argv[i + 1]}")`);
  points[m![1]] = [Number(m![2]), Number(m![3])];
});
const ll = Object.values(points);
if (ll.length === 0) fail("Give at least one --point name=lat,lon (the map is centred on the points).");
const radius = Number(flagValue("radius") ?? 900);
const scale = Number(flagValue("scale") ?? 20);
const lat0 = ll.reduce((s, p) => s + p[0], 0) / ll.length;
const lon0 = ll.reduce((s, p) => s + p[1], 0) / ll.length;
const toXZ = (lat: number, lon: number): [number, number] => [
  +(((lon - lon0) * Math.cos((lat0 * Math.PI) / 180) * 111320) / scale).toFixed(2),
  +((-(lat - lat0) * 110540) / scale).toFixed(2),
];

const query = `[out:json][timeout:60];
(
  way(around:${radius},${lat0},${lon0})[highway];
  way(around:${radius},${lat0},${lon0})[waterway];
  way(around:${radius},${lat0},${lon0})["railway"~"^(rail|light_rail|subway|monorail)$"][!"service"];
  nwr(around:${radius},${lat0},${lon0})["amenity"~"place_of_worship|school|university|hospital"];
  nwr(around:${radius},${lat0},${lon0})["railway"="station"];
  nwr(around:${radius},${lat0},${lon0})["shop"="mall"];
);
out tags geom;`;
console.log(`⬇ OpenStreetMap: ${radius} m around ${lat0.toFixed(5)}, ${lon0.toFixed(5)} …`);
const endpoints = [
  "https://lz4.overpass-api.de/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
let res: Response | null = null;
for (const endpoint of endpoints) {
  try {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "User-Agent": "reelcraft-remotion/0.1 (papercut explainer)", "Content-Type": "application/x-www-form-urlencoded" },
      body: "data=" + encodeURIComponent(query),
    });
    if (r.ok) {
      res = r;
      break;
    }
    console.warn(`Endpoint ${endpoint} returned ${r.status}, trying next...`);
  } catch (e) {
    console.warn(`Endpoint ${endpoint} failed: ${(e as Error).message}, trying next...`);
  }
}
if (!res || !res.ok) fail(`Overpass failed on all endpoints.`);
const resOk = res!;
type OSMElement = {
  type: "node" | "way";
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
};
const elements = ((await resOk.json()) as { elements: OSMElement[] }).elements;
const ways = elements.filter((e) => e.type === "way");

// Extract Landmarks (stations, mosques, schools, universities, malls, hospitals)
const landmarkElements = elements.filter(
  (e) => e.tags && (e.tags.amenity || e.tags.railway === "station" || e.tags.shop === "mall")
);
const landmarks: MapLandmark[] = [];
for (const e of landmarkElements) {
  const tags = e.tags!;
  let lat = e.lat, lon = e.lon;
  if (!lat && e.geometry && e.geometry.length > 0) {
    lat = e.geometry.reduce((s, g) => s + g.lat, 0) / e.geometry.length;
    lon = e.geometry.reduce((s, g) => s + g.lon, 0) / e.geometry.length;
  }
  if (lat == null || lon == null) continue;

  let kind: MapLandmark["kind"] | null = null;
  const name = tags.name || "";
  if (tags.railway === "station" || /stasiun|station/i.test(name)) kind = "station";
  else if (tags.shop === "mall" || /mall|xchange|plaza/i.test(name)) kind = "mall";
  else if (tags.amenity === "place_of_worship" || /masjid|musholla|mosque/i.test(name)) kind = "mosque";
  else if (tags.amenity === "school" || tags.amenity === "university" || /sekolah|universitas|smp|sma|sd|kampus/i.test(name)) kind = "school";
  else if (tags.amenity === "hospital" || /rs|rumah sakit|hospital/i.test(name)) kind = "hospital";

  if (!kind) continue;
  const pt = toXZ(lat, lon);
  if (landmarks.some((lm) => Math.hypot(lm.pt[0] - pt[0], lm.pt[1] - pt[1]) < 3)) continue;
  landmarks.push({ name: name || kind, kind, pt });
}

// Join ways of the same road end-to-end so cars drive along long chains instead of short pieces.
const KIND: Record<string, MapRoad["kind"]> = {
  motorway: "major",
  motorway_link: "major",
  trunk: "major",
  trunk_link: "major",
  primary: "major",
  primary_link: "major",
  secondary: "major",
  secondary_link: "major",
  tertiary: "minor",
  construction: "construction",
};
const SKIP_HIGHWAY = new Set(["footway", "path", "cycleway", "steps", "pedestrian", "track"]);
const raw = ways
  .filter((w) => w.tags && w.tags.highway && !SKIP_HIGHWAY.has(w.tags.highway) && w.geometry && w.geometry.length >= 2)
  .map((w) => {
    const rawLanes = w.tags!.lanes ? parseInt(w.tags!.lanes, 10) : undefined;
    const kind = KIND[w.tags!.highway] ?? (w.tags!.highway === "living_street" ? "lane" : "local");
    const defaultLanes = kind === "major" ? (w.tags!.highway.startsWith("motorway") ? 3 : 2) : 1;
    return {
      name: w.tags!.name ?? "",
      kind,
      oneway: w.tags!.oneway === "yes",
      bridge: !!w.tags!.bridge || w.tags!.man_made === "bridge",
      lanes: rawLanes && !isNaN(rawLanes) ? rawLanes : defaultLanes,
      pts: w.geometry!.map((g) => toXZ(g.lat, g.lon)),
    };
  }) as MapRoad[];

const key = (p: [number, number]) => p.join(",");
const roads: MapRoad[] = [];
const used = new Set<number>();
raw.forEach((r, i) => {
  if (used.has(i)) return;
  used.add(i);
  const cur = { ...r, pts: [...r.pts] };
  for (let grew = true; grew; ) {
    grew = false;
    raw.forEach((o, j) => {
      if (used.has(j) || !cur.name || o.name !== cur.name || o.kind !== cur.kind || o.bridge || cur.bridge) return;
      if (key(o.pts[0]) === key(cur.pts[cur.pts.length - 1])) {
        cur.pts.push(...o.pts.slice(1));
        cur.lanes = Math.max(cur.lanes ?? 1, o.lanes ?? 1);
      } else if (!cur.oneway && key(o.pts[o.pts.length - 1]) === key(cur.pts[0])) {
        cur.pts.unshift(...o.pts.slice(0, -1));
        cur.lanes = Math.max(cur.lanes ?? 1, o.lanes ?? 1);
      } else return;
      used.add(j);
      grew = true;
    });
  }
  roads.push(cur);
});
const water = ways.filter((w) => w.tags && w.tags.waterway).map((w) => w.geometry!.map((g) => toXZ(g.lat, g.lon)));

// Railways: long viaducts (> 120 m) are elevated, short bridges (rivers) stay at grade. Ways are chained
// end-to-end (flipping direction when needed) so the train runs along one long line.
const rawRails: MapRail[] = ways
  .filter((w) => w.tags?.railway && w.geometry && w.geometry.length >= 2)
  .map((w) => {
    const pts = w.geometry!.map((g) => toXZ(g.lat, g.lon));
    return { name: w.tags!.name ?? "", elevated: !!w.tags!.bridge && pathLength(pts) > 6, pts };
  });
const rails: MapRail[] = [];
const usedRail = new Set<number>();
rawRails.forEach((r, i) => {
  if (usedRail.has(i)) return;
  usedRail.add(i);
  const cur = { ...r, pts: [...r.pts] };
  for (let grew = true; grew; ) {
    grew = false;
    rawRails.forEach((o, j) => {
      if (usedRail.has(j) || o.elevated !== cur.elevated) return;
      const [head, tail, oHead, oTail] = [cur.pts[0], cur.pts[cur.pts.length - 1], o.pts[0], o.pts[o.pts.length - 1]].map(key);
      if (oHead === tail) cur.pts.push(...o.pts.slice(1));
      else if (oTail === tail) cur.pts.push(...[...o.pts].reverse().slice(1));
      else if (oTail === head) cur.pts.unshift(...o.pts.slice(0, -1));
      else if (oHead === head) cur.pts.unshift(...[...o.pts].reverse().slice(0, -1));
      else return;
      cur.name ||= o.name;
      usedRail.add(j);
      grew = true;
    });
  }
  rails.push(cur);
});

// Fill the gaps with buildings: dense kampung houses, shops along the main roads, a few green patches.
const segs = roads.flatMap((r) => r.pts.slice(1).map((p, i) => ({ a: r.pts[i], b: p, half: ROAD_HALF[r.kind], major: r.kind === "major" })));
segs.push(...water.flatMap((w) => w.slice(1).map((p, i) => ({ a: w[i], b: p, half: 0.5, major: false }))));
segs.push(...rails.flatMap((w) => w.pts.slice(1).map((p, i) => ({ a: w.pts[i], b: p, half: RAIL_HALF + 0.1, major: false }))));
const segDist = (x: number, z: number, a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
};
const R = radius / scale;
const buildings: CityMap["buildings"] = [];
const STEP = 0.8;
for (let x = -R; x <= R; x += STEP) {
  for (let z = -R; z <= R; z += STEP) {
    if (Math.hypot(x, z) > R) continue;
    // Skip if close to any landmark
    if (landmarks.some((lm) => Math.hypot(x - lm.pt[0], z - lm.pt[1]) < 2.5)) continue;
    const k = `${x.toFixed(1)},${z.toFixed(1)}`;
    const px = x + (random(`${k}x`) - 0.5) * 0.15;
    const pz = z + (random(`${k}z`) - 0.5) * 0.15;
    let clear = Infinity;
    let nearMajor = Infinity;
    for (const s of segs) {
      const d = segDist(px, pz, s.a, s.b) - s.half;
      if (d < clear) clear = d;
      if (s.major && d < nearMajor) nearMajor = d;
    }
    if (clear < 0.42) continue;
    const green = random(`g${Math.floor(x / 6)},${Math.floor(z / 6)}`) < 0.12;
    if (green || random(`${k}gap`) < 0.1) {
      if (random(`${k}t`) < (green ? 0.6 : 0.3)) buildings.push([+px.toFixed(2), +pz.toFixed(2), +(0.3 + random(`${k}r`) * 0.25).toFixed(2), 0, 0, 2]);
      continue;
    }
    const shop = nearMajor < 1.4;
    const s = shop ? 0.66 : 0.5 + random(`${k}s`) * 0.16;
    const h = shop ? 0.6 + random(`${k}h`) * 0.7 : 0.26 + random(`${k}h`) * 0.18;
    buildings.push([+px.toFixed(2), +pz.toFixed(2), +s.toFixed(2), +(s * (0.9 + random(`${k}d`) * 0.25)).toFixed(2), +h.toFixed(2), shop ? 1 : 0]);
  }
}

const map: CityMap = {
  center: [lat0, lon0],
  scale,
  radius: R,
  roads,
  water,
  rails,
  buildings,
  points: Object.fromEntries(Object.entries(points).map(([n, p]) => [n, toXZ(...p)])),
  landmarks,
};
const out = path.join(publicProjectDir(slug), "map.json");
writeJson(out, map);

console.log(`✔ ${path.relative(process.cwd(), out)} — ${roads.length} roads, ${water.length} waterways, ${rails.length} railways, ${buildings.length} buildings/trees, ${landmarks.length} landmarks (1 unit = ${scale} m)`);
console.log("\nPoints [x, z]:");
for (const [n, p] of Object.entries(map.points)) console.log(`  ${n.padEnd(16)} [${p.join(", ")}]`);
console.log("\nLandmarks [x, z]:");
for (const lm of landmarks) console.log(`  ${lm.name.padEnd(30)} [${lm.kind.padEnd(8)}] at [${lm.pt.join(", ")}]`);
if (rails.length) console.log("\nRailways (start → end [x, z]; the train runs on the longest):");
for (const r of rails) {
  console.log(`  ${((r.name || "(rel)") + (r.elevated ? " (elevated)" : "") + ` ${Math.round(pathLength(r.pts) * scale)} m`).padEnd(46)} [${r.pts[0].join(", ")}] → [${r.pts[r.pts.length - 1].join(", ")}]`);
}
console.log("\nNamed main roads (start → end [x, z]):");
for (const r of roads.filter((r) => r.name && (r.kind === "major" || r.kind === "minor" || r.kind === "construction"))) {
  console.log(`  ${(r.name + (r.kind === "construction" ? " (construction)" : r.oneway ? " (one-way)" : "") + ` (${r.lanes ?? 1} lanes)`).padEnd(46)} [${r.pts[0].join(", ")}] → [${r.pts[r.pts.length - 1].join(", ")}]`);
}
