import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { local } from "./local.mjs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
const { handler, server } = await local(true);
after(() => server.close());
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const openDrive = async () => JSON.parse((await handler({
  rawPath: "/api/workspaces", body: JSON.stringify({ mode: "empty" }),
  requestContext: { http: { method: "POST" } },
})).body).workspace;
const TableName = "Sessions";
let workspace;
beforeEach(async () => { workspace = await openDrive(); });
async function send(key, data, status = 200) {
  const r = await handler({
    rawPath: "/api",
    headers: { "x-demo-role": key, "x-workspace": workspace },
    body: JSON.stringify(data),
    requestContext: { http: { method: data ? "POST" : "GET" } },
  });
  if (!status) return r.statusCode;
  assert.equal(r.statusCode, status, r.body);
  return JSON.parse(r.body);
}
const desk = (data, status) => send("desk", data, status);
const read = async (id) => (await desk()).items.find((x) => x.id === id);
const req = async (shelter, qty) =>
  desk({ action: "request", shelter, qty, revision: (await desk()).revision });
const listing = {
  action: "create",
  pickup: "Library steps",
  qty: 12,
  shelter: 1,
};
async function trip(fields = {}) {
  const { id } = await desk({ ...listing, ...fields }, 201);
  const { reservation } = await send("mira", { action: "claim", id });
  await send("mira", { action: "collect", id, reservation });
  return read(id);
}
const move = async (b, shelter) => ({
  action: "reroute",
  id: b.id,
  shelter,
  revision: (await desk()).revision,
  routeId: b.routeId,
});
const confirm = (b, action = "ack", pin = b.pin) => ({
  action,
  id: b.id,
  pin,
  routeId: b.routeId,
});
test("12 blankets move intact, rotate code, require owner acknowledgment and count once", async () => {
  const requestId = crypto.randomUUID();
  const old = await trip({ requestId });
  await req(1, 4);
  const cmd = await move(old, 0);
  await send("dev", cmd, 403);
  const b = await desk(cmd);
  assert.equal(b.volunteer, "Mira");
  assert.equal(b.fromShelter, 1);
  assert.equal(b.shelter, 0);
  assert.notEqual(b.pin, old.pin);
  assert.equal((await send("mira")).items[0].pin, undefined);
  await send("dev", confirm(b), 409);
  await send("mira", confirm(b, "deliver"), 409);
  await send("mira", confirm(b));
  assert.ok((await read(b.id)).acknowledged);
  await send("mira", confirm(b, "deliver", old.pin), 409);
  const deliveries = await Promise.all(
    [1, 2].map(() => send("mira", confirm(b, "deliver"), 0)),
  );
  assert.deepEqual(deliveries.sort(), [200, 409]);
  const board = await desk();
  assert.deepEqual(board.targets, [40, 4, 50]);
  assert.deepEqual(
    [0, 1, 2].map((i) =>
      board.items.reduce(
        (n, x) => n + (x.state === "Delivered" && x.shelter === i ? x.qty : 0),
        0,
      ),
    ),
    [12, 0, 0],
  );
  assert.equal((await desk({ ...listing, requestId })).id, b.id);
  await desk({ ...listing, qty: 4, expectedAssigned: 0 }, 201);
  await desk({ ...listing, shelter: 0, qty: 28, expectedAssigned: 12 }, 201);
  assert.equal((await desk()).items.length, 3);
});
test("new destination invalidates previous acknowledgment and stale commands", async () => {
  const b = await trip();
  await req(1, 4);
  const first = await desk(await move(b, 0));
  await send("mira", confirm(first));
  await req(0, 0);
  const second = await desk(await move(first, 2));
  assert.equal(second.acknowledged, undefined);
  await send("mira", confirm(first), 409);
  await send("mira", confirm(second, "deliver"), 409);
  await send("mira", confirm(second));
  await send("mira", confirm(first, "deliver"), 409);
  await send("mira", confirm(second, "deliver"));
});
test("reroute vs delivery has exactly one winner", async () => {
  const b = await trip();
  await req(1, 4);
  const cmd = await move(b, 0);
  const [m, d] = await Promise.all([
    desk(cmd, 0),
    send("mira", confirm(b, "deliver"), 0),
  ]);
  assert.deepEqual([m, d].sort(), [200, 409]);
  const current = await read(b.id);
  assert.equal(current.state, m === 200 ? "In transit" : "Delivered");
  assert.equal(current.shelter, m === 200 ? 0 : 1);
});
test("one remaining destination, competing moves and stale capacity", async () => {
  const a = await trip(),
    b = await trip();
  await req(1, 4);
  const stale = await move(a, 0);
  await req(0, 12);
  await desk(stale, 409);
  const cmds = await Promise.all([a, b].map((x) => move(x, 0)));
  assert.deepEqual(
    (await Promise.all(cmds.map((x) => desk(x, 0)))).sort(),
    [200, 409],
  );
  const other = (await desk()).items.find((x) => x.shelter === 1);
  await desk(await move(other, 0), 409);
  assert.equal((await desk()).items.filter((x) => x.shelter === 0).length, 1);
});
test("listing and move cannot consume the same space", async () => {
  const a = await trip();
  await req(1, 4);
  await req(0, 12);
  const [m, l] = await Promise.all([
    desk(await move(a, 0), 0),
    desk({ ...listing, shelter: 0, expectedAssigned: 0 }, 0),
  ]);
  assert.ok((m === 200 && l === 409) || (l === 201 && m === 409));
  assert.equal((await desk()).items.filter((x) => x.shelter === 0).length, 1);
});
test("no fit leaves destination, owner and code intact", async () => {
  const b = await trip();
  for (const i of [0, 1, 2]) await req(i, 4);
  for (const i of [0, 2]) await desk(await move(b, i), 409);
  assert.deepEqual(await read(b.id), b);
});
test("legacy UUID holds release by timestamp and legacy trips can move", async () => {
  const claimed = Date.now(),
    id = crypto.randomUUID();
  await db.send(
    new PutCommand({
      TableName,
      Item: {
        workspace, id,
        claimed,
        created: claimed,
        state: "Claimed",
        volunteer: "Mira",
        shelter: 1,
        pickup: "Library steps",
        qty: 12,
      },
    }),
  );
  await send("mira", { action: "collect", id, claimed: claimed - 1 }, 409);
  await send("mira", { action: "release", id, claimed });
  const { reservation } = await send("mira", { action: "claim", id });
  await send("mira", { action: "release", id, claimed }, 409);
  await send("mira", { action: "collect", id, claimed }, 409);
  await send("mira", { action: "collect", id, reservation });
  await req(1, 4);
  await desk(await move({ id }, 0));
  await desk({ ...listing, qty: 4 }, 201);
});
