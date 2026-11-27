// Web Mercator helpers shared by scripts/geo.ts (writes geo.json) and the world-map element (reads it).
// World px = pixels of basemap.jpg: x grows east, y grows south.

export type GeoCountry = {
  name: string;
  /** ISO 3166-1 alpha-2, lowercase; flag file public/assets/flags/{4x3,1x1}/<iso2>.svg. */
  iso2: string;
  /** Outer rings only, in world px. */
  rings: [number, number][][];
  /** [x0, y0, x1, y1] in world px. */
  box: [number, number, number, number];
};

export type GeoMap = {
  /** Image under public/. */
  image: string;
  /** [west, south, east, north] in degrees. */
  bbox: [number, number, number, number];
  width: number;
  height: number;
  /** World px per degree of longitude. */
  res: number;
  /** Low-res image under the main one: top-left at (x, y) world px, `scale` world px per image px. */
  under?: { image: string; x: number; y: number; scale: number };
  countries: Record<string, GeoCountry>;
};

/** NASA Blue Marble shaded relief + bathymetry, Web Mercator 256 px tiles, zoom 0–8 (public domain). */
export const GIBS_TILES =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/2004-08-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg";

const RAD = Math.PI / 180;
export const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2));

/** lon/lat → world px of a map with this bbox and resolution. */
export const projector = (bbox: GeoMap["bbox"], res: number) => {
  const k = res / RAD; // px per radian
  const top = mercY(bbox[3]);
  return (lon: number, lat: number): [number, number] => [(lon - bbox[0]) * res, (top - mercY(lat)) * k];
};

/** places.json from `pnpm geo --places/--route`: coordinates looked up in OpenStreetMap, never typed in. */
export type Place = { lon: number; lat: number; label: string; source: string };
export type Route = { name: string; source: string; lengthKm: number; approximate: boolean; coordinates: [number, number][] };
export type PlacesFile = { places: Record<string, Place>; routes: Record<string, Route> };

/** Great-circle distance in km. */
export const haversine = ([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]) => {
  const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
};

/** The first `u` (0–1) of a line, by distance; the last point is interpolated so the line grows smoothly. */
export const lineUpTo = (coords: [number, number][], u: number): [number, number][] => {
  if (u >= 1) return coords;
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  const target = Math.max(0, u) * cum[cum.length - 1];
  const i = cum.findIndex((d) => d >= target);
  if (i <= 0) return [coords[0], coords[0]];
  const k = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  const [a, b] = [coords[i - 1], coords[i]];
  return [...coords.slice(0, i), [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]];
};
