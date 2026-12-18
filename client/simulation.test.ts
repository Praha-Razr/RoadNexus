import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, examples } from "./simulation";
import { line, match, evaluate, Alerts } from "./risk";
test("pause and approach both configured hazards then remove resolved", () => {
  const t = line(examples[0].points),
    h = [10.99, 10.988].map((lat, i) => ({
      id: i,
      category: i ? "Pothole" : "Speed breaker",
      lat,
      lon: 76.96,
      active: true,
      confidence: 1,
      severity: 3,
    }));
  assert.equal(advance(5, 50, 3, t.total, true), 5);
  for (const resolved of [false, true]) {
    h[1].active = !resolved;
    const items = match(t, h),
      gate = new Alerts(),
      seen = [];
    for (let sec = 0; sec < 40; sec++) {
      const fix = {
        ...t.sample(advance(0, 45, sec, t.total)),
        speed: 45,
        accuracy: 3,
      };
      const alert = gate.next(
        evaluate(t, items, fix, false, false).warnings,
        sec * 1000,
      );
      if (alert) seen.push(alert.id);
    }
    assert.deepEqual(seen, resolved ? [0] : [0, 1]);
  }
});
