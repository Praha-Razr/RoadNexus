import { Point, Route } from "./risk";
export function parsePoint(s: string) {
  const values = s.split(",");
  if (
    values.length !== 2 ||
    values.some((v) => !v.trim() || !Number.isFinite(+v))
  )
    throw Error("Enter latitude, longitude");
  const [lat, lon] = values.map(Number);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180)
    throw Error("Coordinates out of range");
  return { lat, lon };
}
async function json(url: string) {
  const c = new AbortController(),
    timer = setTimeout(() => c.abort(), 12000);
  try {
    const res = await fetch(url, { signal: c.signal });
    if (!res.ok) throw Error("Service unavailable. Retry later.");
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
export async function routes(a: Point, b: Point): Promise<Route[]> {
  const host =
    process.env.EXPO_PUBLIC_ROUTER || "https://router.project-osrm.org";
  const d = await json(
    host +
      "/route/v1/driving/" +
      a.lon +
      "," +
      a.lat +
      ";" +
      b.lon +
      "," +
      b.lat +
      "?overview=full&geometries=geojson&alternatives=3",
  );
  if (!d.routes?.length) throw Error("No driving route returned");
  return d.routes.map((r: any, i: number) => ({
    name: "Route " + (i + 1),
    seconds: r.duration,
    points: r.geometry.coordinates.map(([lon, lat]: number[]) => ({
      lat,
      lon,
    })),
  }));
}
export async function weather(p: Point) {
  const d = await json(
    "https://api.open-meteo.com/v1/forecast?latitude=" +
      p.lat.toFixed(2) +
      "&longitude=" +
      p.lon.toFixed(2) +
      "&current=temperature_2m,precipitation",
  );
  return {
    label:
      d.current.temperature_2m + " °C · " + d.current.precipitation + " mm",
    wet: d.current.precipitation > 0,
  };
}
