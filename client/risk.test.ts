import { test } from "node:test";
import assert from "node:assert/strict";
import { line, match, evaluate, Alerts } from "./risk";
const start = { lat: 11, lon: 77 },
  track = line([start, { ...start, lat: 11.02 }]),
  h = {
    ...track.sample(150),
    id: 1,
    active: true,
    category: "Pothole",
    severity: 3,
    confidence: 1,
  };
const fix = { ...start, heading: 0, accuracy: 4, speed: 55 };
test("corridor, direction, state, expiry and progress", () => {
  const items = match(track, [
    h,
    { ...h, lon: 77.01 },
    { ...h, direction: 180 },
    { ...h, active: false },
    { ...h, expires: "2020-01-01" },
  ]);
  assert.equal(items.length, 1);
  assert.equal(
    evaluate(track, items, { ...fix, ...track.sample(200) }, false, false)
      .warnings.length,
    0,
  );
  assert.ok(
    evaluate(track, items, { ...fix, heading: 180 }, false, false).unreliable,
  );
  assert.ok(
    evaluate(track, items, { ...fix, accuracy: 80 }, false, false).unreliable,
  );
});
test("adaptive alert and cooldown", () => {
  const run = (speed: number, wet = false) =>
    evaluate(track, match(track, [h]), { ...fix, speed }, wet, false).warnings;
  assert.equal(run(30).length, 0);
  assert.equal(run(30, true).length, 1);
  const a = new Alerts();
  assert.ok(a.next(run(55), 0));
  assert.ok(!a.next(run(55), 6000));
  assert.ok(a.next(run(55), 50000));
});
test("geometric bend", () =>
  assert.equal(
    line([start, { lat: 11.01, lon: 77 }, { lat: 11.01, lon: 77.01 }]).curves[0]
      .category,
    "Sharp curve",
  ));
