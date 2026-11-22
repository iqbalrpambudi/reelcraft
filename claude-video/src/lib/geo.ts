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
