import { test } from "node:test";
import assert from "node:assert/strict";
import { allocate, summarize, total, locate } from "./relief.ts";
test("conserves every blanket across shortages, surplus, and capacity limits", () => {
  for (const stock of [0, 1, 18, 40, 90, 200])
    for (const cap of [1, 7, 25, 100])
      for (const needs of [
        [0, 0, 0],
        [3, 25, 60],
        [50, 50, 50],
      ]) {
        const { trips, left } = allocate(
          needs,
          [0, 2, 1],
          [0, 0, 0],
          2,
          stock,
          cap,
        );
        assert.equal(total(trips.map((t) => t.qty)) + left, stock);
        assert.equal(left, Math.max(0, stock - total(needs)));
        assert.ok(trips.every((t) => t.qty > 0 && t.qty <= cap));
        needs.forEach((n, i) =>
          assert.ok(
            total(trips.filter((t) => t.i === i).map((t) => t.qty)) <= n,
          ),
        );
      }
  assert.throws(() => allocate([1, 2, 3], [0, 0, 0], [0, 0, 0], 0, 3, 0));
});
test("priority, proximity and time waiting affect assignment", () => {
  const first = (p, w, fifo = false) =>
    allocate([25, 25, 25], p, w, 0, 10, 10, fifo).trips[0].i;
  const zero = [0, 0, 0];
  assert.equal(first(zero, zero), 0);
  assert.equal(first(zero, [0, 20, 0]), 1);
  assert.equal(first([0, 0, 2], [0, 24, 0]), 2);
  assert.equal(first([0, 0, 2], zero, true), 0);
});
test("coverage ignores surplus and pending stock; custom pickups have no invented distance", () => {
  const item = {
    shelter: 0,
    qty: 60,
    created: 1,
    pickup: "Other",
    state: "Delivered",
    delivered: 60001,
  };
  const r = summarize([
    item,
    { ...item, shelter: 1, qty: 10, state: "Ready", delivered: undefined },
  ]);
  assert.equal(r.covered, 40);
  assert.equal(r.minutes, 1);
  assert.equal(r.mapped, 0);
  assert.equal(r.rows[1].need, 20);
  assert.equal(locate(" LIBRARY STEPS "), 0);
  assert.equal(summarize([]).minutes, null);
});

test("overnight suggestions never assign covered shelters and weigh cold and exposure", async () => {
  const {suggestPriority} = await import("./relief.ts");
  assert.equal(suggestPriority(4,0,24,100),0);
  assert.equal(suggestPriority(14,5,4,0),0);
  assert.equal(suggestPriority(10,20,4,0),1);
  assert.equal(suggestPriority(5,19,13,2),2);
  assert.equal(suggestPriority(5,19,13,0),1);
});
