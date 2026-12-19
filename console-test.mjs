import { test, after } from "node:test";
import { readFile, writeFile, rm, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { local } from "./local.mjs";
const yaml = await readFile("dist/BlanketRun-Mumbai.yaml", "utf8");
const code = yaml
  .split("InlineCode: |\n")[1]
  .split("\n      Runtime:")[0]
  .replace(/^        /gm, "");
await writeFile("dist/index.cjs", code);
const { server } = await local(true);
after(async () => {
  server.close();
  await rm("dist/index.cjs", { force: true });
});
const { handler } = await import("./dist/index.cjs");
const openDrive = async () => JSON.parse((await handler({
  rawPath: "/api/workspaces", body: JSON.stringify({ mode: "empty" }),
  requestContext: { http: { method: "POST" } },
})).body).workspace;
const workspace = await openDrive();
const request = (rawPath, key, body) =>
  handler({
    rawPath,
    headers: { "x-demo-role": key, "x-workspace": workspace },
    body: JSON.stringify(body),
    requestContext: { http: { method: body ? "POST" : "GET" } },
  });
test("the embedded Lambda serves every production asset byte-for-byte", async () => {
  for (const file of [
    "index.html",
    ...(await readdir("dist/assets")).map((x) => "assets/" + x),
  ]) {
    const result = await request(file === "index.html" ? "/" : "/" + file);
    assert.equal(result.statusCode, 200);
    assert.equal(result.body, await readFile("dist/" + file, "utf8"));
  }
  assert.equal((await request("/assets/missing.js")).statusCode, 404);
  assert.equal((await request("/api", "invalid")).statusCode, 401);
});
test("embedded handler: claim race, ownership, delivery and readback", async () => {
  const added = await request("/api", "desk", {
    action: "create",
    pickup: "Library steps",
    qty: 12,
    shelter: 1,
  });
  assert.equal(added.statusCode, 201);
  const { id } = JSON.parse(added.body);
  let pin, reservation;
  const send = (key, action) => request("/api", key, { id, action, pin, reservation });
  const keys = ["mira", "dev"];
  const results = await Promise.all(keys.map((key) => send(key, "claim")));
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 409]);
  const i = results.findIndex((r) => r.statusCode === 200);
  reservation = JSON.parse(results[i].body).reservation;
  assert.equal((await send(keys[1 - i], "collect")).statusCode, 409);
  assert.equal((await send(keys[i], "collect")).statusCode, 200);
  pin = JSON.parse((await request("/api", "desk")).body).items[0].pin;
  assert.equal((await send(keys[i], "deliver")).statusCode, 200);
  assert.equal(
    (await request("/api", "desk", { action: "race" })).statusCode,
    200,
  );
  assert.equal(
    JSON.parse((await request("/api", "desk")).body).items[0].state,
    "Delivered",
  );
});

test("console package captures both failure paths and monitors the same queue", () => {
  const infra = yaml.slice(yaml.indexOf("\n      Runtime:"));
  assert.match(infra, /Tracing: Active/);
  assert.match(infra, /DeadLetterConfig:\s+Arn: !GetAtt RecoveryQueue.Arn/);
  assert.match(infra, /OnFailure:\s+Destination: !GetAtt RecoveryQueue.Arn/);
  assert.match(infra, /aws:SourceArn: !GetAtt DriveCheckHolds.Arn/);
  assert.match(infra, /SqsManagedSseEnabled: true/);
  assert.equal(infra.match(/AlarmActions: \[!Ref MissedPickupTopic\]/g)?.length, 4);
  const widgets = JSON.parse(infra.split("DashboardBody: !Sub |")[1].split("\nOutputs:")[0]).widgets;
  const metrics = widgets.flatMap(w => w.properties.metrics ?? []);
  assert(metrics.some(m => m[1] === "ApproximateNumberOfMessagesVisible" && m[3] === "${RecoveryQueue.QueueName}"));
  assert(metrics.some(m => m[1] === "5xx" && m[3] === "${Gateway}"));
});
