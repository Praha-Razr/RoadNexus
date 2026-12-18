export type Point = { lat: number; lon: number };
export type Route = {
  name: string;
  points: Point[];
  seconds: number;
  simulation?: boolean;
};
export type Hazard = Point & {
  id: number | string;
  category: string;
  severity: number;
  active: boolean;
  direction?: number | null;
  expires?: string;
  confidence: number;
  radius?: number;
  description?: string;
};
export type Fix = Point & {
  speed: number;
  heading: number | null;
  accuracy: number;
};
export const config = {
  corridor: 22,
  headingTolerance: 65,
  maxError: 45,
  cooldown: 45000,
  turns: [15, 38, 75, 143],
  reactionSeconds: 8,
};
const rad = Math.PI / 180;
function diff(a: Point, b: Point) {
  return [
    (b.lon - a.lon) * 111195 * Math.cos(a.lat * rad),
    (b.lat - a.lat) * 111195,
  ];
}
export const distance = (a: Point, b: Point) => Math.hypot(...diff(a, b));
function bearing(a: Point, b: Point) {
  const [x, y] = diff(a, b);
  return (Math.atan2(x, y) / rad + 360) % 360;
}
const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
export function line(points: Point[]) {
  let total = 0;
  const segments = points
    .slice(1)
    .map((b, i) => {
      let a = points[i],
        len = distance(a, b),
        start = total;
      total += len;
      return { a, b, len, start, heading: bearing(a, b) };
    })
    .filter((s) => s.len > 0);
  if (!segments.length) throw Error("Choose two distinct route points");
  function sample(m: number) {
    const s =
        segments.find((x) => x.start + x.len >= m) ||
        segments[segments.length - 1],
      k = Math.min(1, Math.max(0, (m - s.start) / s.len));
    return {
      lat: s.a.lat + (s.b.lat - s.a.lat) * k,
      lon: s.a.lon + (s.b.lon - s.a.lon) * k,
      heading: s.heading,
    };
  }
  function project(p: Point, dir?: number | null) {
    let gap = Infinity,
      m = 0,
      heading = 0;
    for (const s of segments) {
      if (dir != null && angle(s.heading, dir) > config.headingTolerance)
        continue;
      const [x, y] = diff(s.a, p),
        [dx, dy] = diff(s.a, s.b),
        k = Math.max(0, Math.min(1, (x * dx + y * dy) / s.len ** 2)),
        d = Math.hypot(x - k * dx, y - k * dy);
      if (d < gap) {
        gap = d;
        m = s.start + s.len * k;
        heading = s.heading;
      }
    }
    return { gap, m, heading };
  }
  const curves: Hazard[] = [];
  for (let i = 1; i < segments.length; i++) {
    const s = segments[i],
      turn = angle(segments[i - 1].heading, s.heading),
      severity = config.turns.filter((n) => turn >= n).length;
    if (severity)
      curves.push({
        ...s.a,
        id: "curve" + i,
        category: [
          "",
          "Gentle curve",
          "Moderate curve",
          "Sharp curve",
          "Hairpin bend",
        ][severity],
        severity,
        confidence: 0.65,
        active: true,
      });
  }
  return { total, project, sample, curves };
}
export type Track = ReturnType<typeof line>;
export function valid(h: Hazard, now = Date.now()) {
  return (
    h.active &&
    (!h.expires || Date.parse(h.expires.replace(/Z$/, "") + "Z") > now)
  );
}
export function match(track: Track, hazards: Hazard[]) {
  return [...hazards, ...track.curves]
    .filter((h) => valid(h))
    .map((h) => ({ ...h, ...track.project(h, h.direction) }))
    .filter((h) => h.gap <= (h.radius || config.corridor))
    .sort((a, b) => a.m - b.m);
}
export function evaluate(
  track: Track,
  items: ReturnType<typeof match>,
  fix: Fix,
  wet: boolean,
  night: boolean,
) {
  const pos = track.project(fix, fix.heading);
  const unreliable =
    pos.gap > config.corridor + Math.min(fix.accuracy, 15) ||
    fix.accuracy > config.maxError;
  const warnings = unreliable
    ? []
    : items
        .filter(
          (h) => valid(h) && h.m + (h.radius || 0) >= pos.m && h.severity >= 1,
        )
        .map((h) => {
          const meters = Math.max(0, h.m - pos.m - (h.radius || 0)),
            lead =
              30 +
              (fix.speed / 3.6) *
                (config.reactionSeconds +
                  h.severity +
                  (wet ? 4 : 0) +
                  (night ? 2 : 0)) +
              fix.accuracy;
          const level = Math.min(
            4,
            Math.max(
              1,
              h.severity +
                Number(wet) +
                Number(fix.speed > 60) +
                Number(meters < lead * 0.3) -
                Number(h.confidence < 0.75),
            ),
          );
          return {
            ...h,
            meters,
            lead,
            level,
            risk: ["", "LOW", "MODERATE", "HIGH", "CRITICAL"][level],
            reason: [
              h.category,
              "severity " + h.severity,
              Math.round(h.confidence * 100) + "% confidence",
              wet ? "precipitation" : "",
              night ? "night" : "",
              Math.round(fix.speed) + " km/h",
            ]
              .filter(Boolean)
              .join(" · "),
          };
        })
        .filter(
          (h) =>
            h.meters <= h.lead &&
            (!String(h.id).startsWith("curve") || h.severity >= 2),
        )
        .sort((a, b) => b.level - a.level || a.meters - b.meters);
  return { unreliable, progress: pos.m, warnings };
}
export class Alerts {
  last = new Map<string, number>();
  previous = -Infinity;
  next(items: ReturnType<typeof evaluate>["warnings"], time = Date.now()) {
    if (time - this.previous < 5500) return;
    for (const h of items) {
      const key = h.category + ":" + Math.round(h.m / 35);
      if (time - (this.last.get(key) ?? -Infinity) < config.cooldown) continue;
      this.last.set(key, time);
      this.previous = time;
      return h;
    }
  }
}
