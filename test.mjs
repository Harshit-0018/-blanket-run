import { test, after } from "node:test";
import assert from "node:assert/strict";
import { local } from "./local.mjs";
const { handler, server } = await local(true);
after(() => server.close());
const call = (key, data) =>
  handler({
    rawPath: "/api",
    headers: { authorization: "Bearer " + key },
    body: JSON.stringify(data),
    requestContext: { http: { method: data ? "POST" : "GET" } },
  });
const bundle = {
  action: "create",
  pickup: "Library steps",
  shelter: 0,
  qty: 12,
};
test("access and validation", async () => {
  assert.equal((await call("wrong")).statusCode, 401);
  assert.equal((await call("dev", bundle)).statusCode, 403);
  for (const qty of [-1, 0, 201, 1.2, "1"])
    assert.equal((await call("desk", { ...bundle, qty })).statusCode, 400);
});
for (const n of [2, 10, 100])
  test(n + " racing claims and guarded delivery", async () => {
    const { id } = JSON.parse((await call("desk", bundle)).body);
    const run = (key, action) => call(key, { id, action });
    const results = await Promise.all(
      Array.from({ length: n }, (_, i) => run(i % 2 ? "mira" : "dev", "claim")),
    );
    assert.equal(results.filter((r) => r.statusCode === 409).length, n - 1);
    const winner = JSON.parse(
      results.find((r) => r.statusCode === 200).body,
    ).volunteer.toLowerCase();
    assert.equal((await run(winner, "deliver")).statusCode, 409);
    assert.equal((await run(winner, "collect")).statusCode, 200);
    assert.equal(
      (await run(winner === "dev" ? "mira" : "dev", "deliver")).statusCode,
      409,
    );
    assert.equal((await run(winner, "deliver")).statusCode, 200);
    assert.equal((await run(winner, "deliver")).statusCode, 409);
    assert.equal(
      JSON.parse((await call("desk")).body).items.find((x) => x.id === id)
        .state,
      "Delivered",
    );
  });
