import { test } from "node:test";
import assert from "node:assert/strict";
import { routes, parsePoint } from "./services";
test("routing recovers after an outage without substituting a route", async (t) => {
  const a = parsePoint("11,77"),
    b = parsePoint("10.5,77");
  assert.throws(() => parsePoint("91,78"));
  const stub = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 503 }),
  );
  await assert.rejects(() => routes(a, b), /unavailable/);
  stub.mock.mockImplementation(async () =>
    Response.json({
      routes: [
        {
          duration: 120,
          geometry: {
            coordinates: [
              [77, 11],
              [77, 10.5],
            ],
          },
        },
      ],
    }),
  );
  assert.deepEqual((await routes(a, b))[0].points, [a, b]);
});
