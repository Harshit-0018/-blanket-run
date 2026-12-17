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
    let pin = "0000000";
    const run = (key, action) => call(key, { id, action, pin });
    const results = await Promise.all(
      Array.from({ length: n }, (_, i) => run(i % 2 ? "mira" : "dev", "claim")),
    );
    assert.equal(results.filter((r) => r.statusCode === 409).length, n - 1);
    const winner = JSON.parse(
      results.find((r) => r.statusCode === 200).body,
    ).volunteer.toLowerCase();
    assert.equal((await run(winner, "deliver")).statusCode, 409);
    assert.equal((await run(winner, "collect")).statusCode, 200);
    pin = JSON.parse((await call("desk")).body).items.find(
      (x) => x.id === id,
    ).pin;
    assert.match(pin, /^\d{7}$/);
    assert.equal((await call(winner)).body.includes('"pin"'), false);
    assert.equal(
      (
        await call(winner, {
          id,
          action: "deliver",
          pin: pin === "1234567" ? "7654321" : "1234567",
        })
      ).statusCode,
      409,
    );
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
test("reserved trial uses real conditional writes without changing drive totals", async () => {
  const before = await call("desk");
  assert.equal((await call("dev", { action: "race" })).statusCode, 403);
  const r = await call("desk", { action: "race" });
  assert.deepEqual(
    JSON.parse(r.body)
      .results.map((x) => x.status)
      .sort(),
    [200, 409],
  );
  assert.deepEqual(
    JSON.parse((await call("desk")).body).items,
    JSON.parse(before.body).items,
  );
  assert.equal(
    (await call("dev", { action: "claim", id: "demo-race" })).statusCode,
    400,
  );
});
test("expired holds reopen atomically, collected bundles never expire", async (t) => {
  const { id } = JSON.parse(
    (await call("desk", { ...bundle, shelter: 2 })).body,
  );
  const act = (key, action) => call(key, { id, action });
  const start = Date.now();
  const clock = t.mock.method(Date, "now", () => start);
  assert.equal((await act("mira", "claim")).statusCode, 200);
  clock.mock.mockImplementation(() => start + 899999);
  assert.equal((await act("dev", "claim")).statusCode, 409);
  clock.mock.mockImplementation(() => start + 900000);
  assert.equal((await act("mira", "collect")).statusCode, 409);
  assert.equal(
    JSON.parse((await call("dev")).body).items.find((x) => x.id === id).state,
    "Ready",
  );
  const race = await Promise.all(["mira", "dev"].map((k) => act(k, "claim")));
  assert.deepEqual(race.map((r) => r.statusCode).sort(), [200, 409]);
  const owner = JSON.parse(
    race.find((r) => r.statusCode === 200).body,
  ).volunteer.toLowerCase();
  const collected = await act(owner, "collect");
  assert.equal(collected.statusCode, 200);
  assert.doesNotMatch(collected.body, /handoffCode|"pin"/);
  clock.mock.mockImplementation(() => start + 3600000);
  assert.equal((await act("mira", "claim")).statusCode, 409);
});
test("lost create reply and concurrent retries yield one listing", async () => {
  const payload = {
    ...bundle,
    shelter: 1,
    requestId: crypto.randomUUID(),
    expectedAssigned: 0,
  };
  const results = await Promise.all(
    Array.from({ length: 8 }, () => call("desk", payload)),
  );
  assert.equal(results.filter((r) => r.statusCode === 201).length, 1);
  assert.equal(results.filter((r) => r.statusCode === 200).length, 7);
  const ids = results.map((r) => JSON.parse(r.body).id);
  assert.equal(new Set(ids).size, 1);
  assert.equal(
    (await call("dev", { id: ids[0], action: "claim" })).statusCode,
    200,
  );
  const retry = await call("desk", payload);
  assert.equal(JSON.parse(retry.body).state, "Claimed");
  assert.equal((await call("desk", { ...payload, qty: 5 })).statusCode, 409);
});
test("competing desks cannot silently exceed the remaining request", async () => {
  const assigned = async () =>
    JSON.parse((await call("desk")).body)
      .items.filter((x) => x.shelter === 2)
      .reduce((n, x) => n + x.qty, 0);
  const before = await assigned();
  const payload = {
    ...bundle,
    shelter: 2,
    qty: 50 - before,
    expectedAssigned: before,
  };
  assert.ok(payload.qty > 0);
  const results = await Promise.all([
    call("desk", payload),
    call("desk", payload),
  ]);
  assert.deepEqual(results.map((x) => x.statusCode).sort(), [201, 409]);
  assert.equal(await assigned(), 50);
  assert.equal(
    (await call("desk", { ...payload, confirmSurplus: true })).statusCode,
    409,
  );
  assert.equal(
    (await call("desk", { ...payload, expectedAssigned: 50, qty: 1 }))
      .statusCode,
    409,
  );
  assert.equal(
    (
      await call("desk", {
        ...payload,
        expectedAssigned: 50,
        qty: 1,
        confirmSurplus: true,
      })
    ).statusCode,
    201,
  );
});

async function holdFixture() {
  const { id } = JSON.parse(
    (await call("desk", { ...bundle, qty: 1, shelter: 1 })).body,
  );
  const act = (action, key = "mira", fields = {}) =>
    call(key, { action, id, ...fields });
  const first = JSON.parse((await act("claim")).body);
  assert.ok(first.reservation);
  return {
    act,
    release: (key) =>
      act("release", key, {
        reservation: first.reservation,
        claimed: first.claimed,
      }),
    read: async () =>
      JSON.parse((await call("desk")).body).items.find((x) => x.id === id),
  };
}
test("release is owner-only and frees a pickup for Dev", async () => {
  const { act, release, read } = await holdFixture();
  assert.equal((await release("dev")).statusCode, 409);
  assert.equal((await release()).statusCode, 200);
  const b = await read();
  assert.equal(b.state, "Ready");
  for (const k of ["claimed", "volunteer", "reservation"]) assert.ok(!(k in b));
  assert.equal((await act("claim", "dev")).statusCode, 200);
});
test("same millisecond reclaim rejects stale release and collection ends release rights", async (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { act, release, read } = await holdFixture();
  await release();
  await act("claim");
  assert.equal((await release()).statusCode, 409);
  const b = await read();
  assert.equal(b.volunteer, "Mira");
  await act("collect");
  assert.equal(
    (await act("release", "mira", { reservation: b.reservation })).statusCode,
    409,
  );
});
test("expired reservation cannot be released", async (t) => {
  const { release } = await holdFixture();
  const later = Date.now() + 900000;
  t.mock.method(Date, "now", () => later);
  assert.equal((await release()).statusCode, 409);
});
test("release and collection have a single winner", async () => {
  const { act, release, read } = await holdFixture();
  const [r, c] = await Promise.all([release(), act("collect")]);
  assert.deepEqual([r.statusCode, c.statusCode].sort(), [200, 409]);
  assert.equal(
    (await read()).state,
    r.statusCode === 200 ? "Ready" : "In transit",
  );
});
