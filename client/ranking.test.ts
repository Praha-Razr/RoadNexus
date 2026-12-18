import { test } from "node:test";
import assert from "node:assert/strict";
import { readCache, snapshot, rank, voice } from "./ranking";
const route = {
  points: [
    { lat: 11, lon: 77 },
    { lat: 11.01, lon: 77 },
  ],
  name: "test",
  seconds: 120,
};
const h = {
  ...route.points[0],
  category: "Pothole",
  severity: 3,
  confidence: 1,
  active: true,
  id: 1,
};
test("cache excludes resolved, distant, expired, corrupted records", () => {
  assert.equal(readCache("{"), undefined);
  const data = snapshot(
    route,
    [
      h,
      { ...h, active: false },
      { ...h, lon: 78 },
      { ...h, expires: "2020-01-01" },
    ],
    1,
  );
  assert.equal(readCache(JSON.stringify(data)).hazards.length, 1);
});
test("rank and localized voice", () => {
  const [x, y] = rank(
    [
      route,
      {
        ...route,
        seconds: 90,
        points: route.points.map((p) => ({ ...p, lon: 78 })),
      },
    ],
    [h],
    false,
  );
  assert.ok(y.score < x.score && y.labels.includes("Fastest"));
  assert.match(voice("Pothole", "Tamil"), /பள்ளம்/);
});
