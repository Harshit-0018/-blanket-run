import { createHash, randomInt, randomUUID } from "node:crypto";
import { readAsset } from "./assets.mjs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  QueryCommand,
  GetCommand,
  TransactWriteCommand,
  UpdateCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";

const table = process.env.SESSION_TABLE;
const db = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }),
);
const people = ["Coordinator", "Mira", "Dev"];
// Public demo personas, never credentials for the original drive.
const roles = new Map([["desk", people[0]], ["mira", people[1]], ["dev", people[2]]]);
const reply = (statusCode, value) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(value),
});
const error = (code, message) => reply(code, { message });

const hold = 15 * 60 * 1000;
const trialId = "demo-race";

async function readBoard({ workspace }) {
  let cursor,
    items = [];
  do {
    const page = await db.send(
      new QueryCommand({
        TableName: table,
        ConsistentRead: true,
        KeyConditionExpression: "#w = :w",
        ExpressionAttributeNames: { "#w": "workspace" },
        ExpressionAttributeValues: { ":w": workspace },
        ExclusiveStartKey: cursor,
      }),
    );
    items.push(...page.Items);
    cursor = page.LastEvaluatedKey;
  } while (cursor);

  return items;
}
const configId = "drive-capacity";
async function capacity(workspace) {
  const { Item } = await db.send(
    new GetCommand({
      TableName: table,
      Key: { workspace, id: configId },
      ConsistentRead: true,
    }),
  );
  return Item;
}
// A fresh, unguessable workspace key is issued only after all rows are written.
// Expiry is enforced on reads and writes independently of DynamoDB TTL cleanup.
async function openWorkspace(mode) {
  if (mode !== "sample" && mode !== "empty")
    return error(400, "Choose a sample or empty drive.");
  const now = Date.now();
  const scope = { workspace: randomUUID(), expiresAt: Math.floor(now / 1000) + 86400 };
  const ago = minutes => now - minutes * 60000;
  const items = [{
    id: configId, revision: 0, targets: [40, 30, 50], mode,
  }];
  if (mode === "sample") {
    items.push(
      { pickup: "Library steps", shelter: 2, qty: 12, state: "Ready", created: ago(2) },
      { pickup: "Student Centre", shelter: 0, qty: 16, state: "Claimed",
        volunteer: "Mira", created: ago(12), claimed: ago(4), holdQueue: "active", reservation: randomUUID() },
      { pickup: "West Gate", shelter: 1, qty: 18, state: "In transit",
        volunteer: "Dev", created: ago(30), claimed: ago(24), collected: ago(20),
        handoffCode: String(randomInt(10000000)).padStart(7, "0") },
      { pickup: "Hostel B courtyard", shelter: 1, qty: 24, state: "Delivered",
        volunteer: "Mira", created: ago(88), claimed: ago(80), collected: ago(74),
        delivered: ago(52) },
    );
  }
  items.push({id:configId, revision:0, targets:[15,12,18], mode, jacket:true});
  if (mode === "sample") items.push({pickup:"Student Centre", shelter:2, qty:8,
    state:"Ready", created:ago(5), jacket:true});
  const writes = items.map(({jacket, ...item}) => ({
    Put: { TableName: table, Item: { id: randomUUID(), ...item, ...scope, workspace:scope.workspace + (jacket ? ":jackets" : "") },
      ConditionExpression: "attribute_not_exists(id)" },
  }));
  if (localOnly) {
    for (const { Put } of writes) await db.send(new PutCommand(Put));
  } else {
    await db.send(new TransactWriteCommand({ TransactItems: writes }));
  }
  return reply(201, { ...scope, mode });
}
const localOnly = process.env.LOCAL_DYNALITE === "1" && !process.env.AWS_LAMBDA_FUNCTION_NAME;
const changed = () =>
  error(409, "The drive changed. Review current requests and assignments.");
const conflict = (e) =>
  [
    "ConditionalCheckFailedException",
    "TransactionCanceledException",
    "TransactionConflictException",
  ].includes(e.name);

// Read the revision BEFORE querying. Every change to assigned quantities or
// requests advances it in the same transaction as the affected bundle.
async function save(config, write) {
  const put = {
    TableName: table,
    Item: { ...config, revision: config.revision + 1 },
    ConditionExpression: "#v = :v",
    ExpressionAttributeNames: { "#v": "revision" },
    ExpressionAttributeValues: { ":v": config.revision },
  };

  if (localOnly) {
    // Single-process local emulator lacks transactions. Serialize capacity
    // mutations and check the same revision before the conditional bundle put.
    const run = localQueue.then(async () => {
      if ((await capacity(config.workspace)).revision !== config.revision)
        throw Object.assign(new Error(), {
          name: "ConditionalCheckFailedException",
        });
      if (write) await db.send(new PutCommand(write));
      await db.send(new PutCommand(put));
    });
    localQueue = run.catch(() => {});
    return run;
  }
  if (!write) return db.send(new PutCommand(put));
  return db.send(
    new TransactWriteCommand({ TransactItems: [{ Put: put }, { Put: write }] }),
  );
}
let localQueue = Promise.resolve();
const assignedTo = (items, i) =>
  items.reduce((n, b) => n + (b.shelter === i ? b.qty : 0), 0);
async function dispatch(config, { action, id, shelter, qty, revision, routeId }, time) {
  if (![0, 1, 2].includes(shelter)) return error(400, "Choose a shelter.");
  if (revision !== config.revision) return changed();
  if (action === "request") {
    if (!Number.isSafeInteger(qty) || qty < 0 || qty > 99999)
      return error(400, "Enter a total request from 0 to 99999.");
    config.targets[shelter] = qty;
    await save(config);
    return reply(200, { requestUpdated: true });
  }
  const items = await readBoard(config);
  const b = items.find((x) => x.id === id);
  if (
    !b ||
    b.state !== "In transit" ||
    b.shelter === shelter ||
    (b.routeId ?? null) !== (routeId ?? null)
  )
    return changed();
  const room = (i) => config.targets[i] - assignedTo(items, i);
  if (room(b.shelter) >= 0)
    return error(409, "The current shelter has room again.");
  if (room(shelter) < b.qty)
    return error(
      409,
      "The destination cannot accept the whole bundle. Review the available space.",
    );
  let code;
  do {
    code = String(randomInt(10000000)).padStart(7, "0");
  } while (code === b.handoffCode);
  const moved = {
    ...b,
    origin: b.origin ?? b.shelter,
    fromShelter: b.shelter,
    shelter,
    routeId: randomUUID(),
    rerouted: time,
    handoffCode: code,
  };
  delete moved.acknowledged;
  await save(config, {
    TableName: table,
    Item: moved,
    ConditionExpression: "#s = :moving AND handoffCode = :old",
    ExpressionAttributeNames: { "#s": "state" },
    ExpressionAttributeValues: {
      ":moving": "In transit",
      ":old": b.handoffCode,
    },
  });
  return reply(200, view(moved, people[0], time));
}
async function acknowledge(workspace, { id, routeId }, actor, time) {
  if (typeof routeId !== "string" || !routeId) return changed();
  const result = await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { workspace, id },
      ConditionExpression:
        "#s = :moving AND volunteer = :actor AND routeId = :route AND attribute_not_exists(acknowledged)",
      UpdateExpression: "SET acknowledged = :now",
      ExpressionAttributeNames: { "#s": "state" },
      ExpressionAttributeValues: {
        ":moving": "In transit",
        ":actor": actor,
        ":route": routeId,
        ":now": time,
      },
      ReturnValues: "ALL_NEW",
    }),
  );
  return reply(200, view(result.Attributes, actor, time));
}

async function listBundle(
  config,
  {
    pickup,
    qty,
    shelter,
    requestId = randomUUID(),
    expectedAssigned,
    expectedTarget,
    confirmSurplus,
  },
  created,
) {
  if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/i.test(requestId))
    return error(400, "Invalid listing identifier.");
  const all = await readBoard(config);
  const rows = all.filter((b) => (b.origin ?? b.shelter) === shelter);
  const same = rows.find((b) => b.requestId === requestId);
  if (same) {
    if (same.qty !== qty || same.pickup !== pickup.trim())
      return error(
        409,
        "This listing was already saved with different details. Check the board.",
      );
    return reply(200, view(same, people[0], created));
  }
  if (expectedTarget !== undefined && expectedTarget !== config.targets[shelter])
    return changed();
  // No deletes or quantity edits. Each new bundle consumes one immutable sequence
  // slot per shelter. Concurrent desks compete for the same key, never two UUIDs.
  // Legacy UUID bundles count towards demand but occupy no new slots.
  const slots = rows
    .filter((b) => b.slot !== undefined)
    .map((b) => b.slot)
    .sort((a, b) => a - b);
  if (slots.some((x, i) => x !== i))
    return error(
      409,
      "Listings changed during review. Refresh before retrying.",
    );
  const assigned = assignedTo(all, shelter);
  if (expectedAssigned !== undefined && expectedAssigned !== assigned)
    return error(
      409,
      "Another listing changed this shelter’s request. Review the updated quantity.",
    );
  if (
    assigned + qty > config.targets[shelter] &&
    !(confirmSurplus === true && expectedAssigned === assigned)
  )
    return error(
      409,
      "This load exceeds the remaining request. Adjust it or confirm the surplus at the desk.",
    );
  const slot = slots.length;
  const id = createHash("sha256")
    .update(config.workspace + "/bundle/" + shelter + "/" + slot)
    .digest("hex")
    .slice(0, 32);
  const item = {
    workspace: config.workspace,
    expiresAt: config.expiresAt,
    id,
    slot,
    requestId,
    qty,
    pickup: pickup.trim(),
    shelter,
    created,
    state: "Ready",
  };
  try {
    await save(config, {
      TableName: table,
      Item: item,
      ConditionExpression: "attribute_not_exists(id)",
    });
    return reply(201, view(item, people[0], created));
  } catch (e) {
    if (!conflict(e)) throw e;
    const saved = (await readBoard(config)).find((b) => b.id === id);
    if (
      saved?.requestId === requestId &&
      saved.qty === qty &&
      saved.pickup === item.pickup
    )
      return reply(200, view(saved, people[0], created));
    return error(
      409,
      "Another listing reached this shelter first. Review its updated request.",
    );
  }
}
function view(item, actor, now) {
  const { workspace, expiresAt, holdQueue, handoffCode: pin, slot, requestId, ...b } = item;
  if (b.state === "Claimed") {
    if (b.claimed + hold <= now) {
      b.state = "Ready";
      b.expired = b.claimed + hold;
      b.previous = b.volunteer;
      delete b.volunteer;
    } else b.expires = b.claimed + hold;
  }
  if (actor === people[0] && b.state === "In transit") b.pin = pin;
  return b;
}
// Older holds have no nonce. Match their exact timestamp only while the
// nonce is absent. Every new claim gets a unique identity, even in the same ms.
function matchHold({ reservation, claimed }) {
  const legacy = reservation === undefined;
  if (legacy ? !Number.isSafeInteger(claimed) : typeof reservation !== "string")
    return null;
  return {
    condition: legacy
      ? "attribute_not_exists(reservation) AND claimed = :identity"
      : "reservation = :identity",
    identity: legacy ? claimed : reservation,
  };
}
async function release(workspace, { id }, actor, time, match) {
  const result = await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { workspace, id },
      ConditionExpression:
        "#s = :held AND volunteer = :actor AND claimed > :cutoff AND " +
        match.condition,
      UpdateExpression:
        "SET #s = :ready REMOVE volunteer, claimed, reservation, holdQueue",
      ExpressionAttributeNames: { "#s": "state" },
      ExpressionAttributeValues: {
        ":held": "Claimed",
        ":ready": "Ready",
        ":actor": actor,
        ":cutoff": time - hold,
        ":identity": match.identity,
      },
      ReturnValues: "ALL_NEW",
    }),
  );
  return reply(200, view(result.Attributes, actor, time));
}
async function transition(workspace, id, action, actor, time, pin, trial, routeId, match) {
  const claim = action === "claim",
    collect = action === "collect";
  const values = {
    ":actor": actor,
    ":now": time,
    ":from": claim ? "Ready" : collect ? "Claimed" : "In transit",
    ":to": claim ? "Claimed" : collect ? "In transit" : "Delivered",
  };
  let condition = "#s = :from AND volunteer = :actor";
  let update = "SET #s = :to, volunteer = :actor, #t = :now";
  if (claim || collect) values[":cutoff"] = time - hold;
  if (claim) {
    condition = "(#s = :from OR (#s = :to AND claimed <= :cutoff))";
    update += ", reservation = :nonce";
    values[":nonce"] = randomUUID();
    if (!trial) {
      update += ", holdQueue = :queue REMOVE expired, #prev";
      values[":queue"] = "active";
    }
    if (trial) {
      condition += " AND trial = :trial";
      values[":trial"] = trial;
    }
  } else if (collect) {
    condition += " AND claimed > :cutoff AND " + match.condition;
    values[":identity"] = match.identity;
    update += ", handoffCode = :pin REMOVE reservation, holdQueue";
    values[":pin"] = String(randomInt(10000000)).padStart(7, "0");
  } else {
    condition += " AND handoffCode = :pin";
    if (typeof routeId === "string") {
      condition += " AND routeId = :route AND attribute_exists(acknowledged)";
      values[":route"] = routeId;
    } else condition += " AND attribute_not_exists(routeId)";
    values[":pin"] = pin;
    update += " REMOVE handoffCode";
  }
  const result = await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { workspace, id },
      ConditionExpression: condition,
      UpdateExpression: update,
      ExpressionAttributeNames: {
        "#s": "state",
        ...(claim && !trial ? { "#prev": "previous" } : {}),
        "#t": claim ? "claimed" : collect ? "collected" : "delivered",
      },
      ExpressionAttributeValues: values,
      ReturnValues: "ALL_NEW",
      ...(trial && !localOnly ? {
        ReturnConsumedCapacity: "TOTAL",
        ReturnValuesOnConditionCheckFailure: "ALL_OLD",
      } : {}),
    }),
  );
  return trial ? result.ConsumedCapacity?.CapacityUnits : result.Attributes;
}
// Race only against a reserved record. A nonce prevents two demos mixing winners.
async function runRace({ workspace, expiresAt }) {
  const trial = randomUUID();
  await db.send(
    new PutCommand({
      TableName: table,
      Item: { workspace, expiresAt, id: trialId, state: "Ready", trial },
    }),
  );
  let snapshot, writeUnits;
  const results = await Promise.all(
    people.slice(1).map(async (name) => {
      const start = performance.now();
      let status = 200;
      try {
        writeUnits = await transition(workspace, trialId, "claim", name, Date.now(), null, trial);
      } catch (e) {
        if (e.name !== "ConditionalCheckFailedException") throw e;
        snapshot = e.Item;
        status = 409;
      }
      return { name, status, ms: Math.ceil(performance.now() - start) };
    }),
  );
  if (results.filter((r) => r.status === 200).length !== 1)
    return error(409, "Another trial overlapped. Run again.");
  const winner = results.find(r => r.status === 200).name;
  const evidence = localOnly ? {} : {
    region: process.env.AWS_REGION,
    writeUnits,
    confirmedWinner: confirmedHolder(snapshot, trial, winner),
  };
  return reply(200, { results, trial, ...evidence });
}
// A single reference city for the fictional campus. No visitor location or
// drive data is sent to the forecast provider.
let cachedForecast;
let nextAttempt = 0;
async function forecast(now) {
  if (now < nextAttempt && cachedForecast && now >= cachedForecast.fetchedAt)
    return reply(200, cachedForecast);
  if (now < nextAttempt) return error(503, "Forecast unavailable.");
  nextAttempt = now + 60000;
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: "28.6139", longitude: "77.2090", timezone: "Asia/Kolkata",
      current: "temperature_2m", hourly: "temperature_2m",
      forecast_days: "3", timeformat: "unixtime",
    });
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw Error();
    const {current, hourly} = await response.json();
    const ist = 19800000;
    const local = new Date(now + ist);
    const midnight = Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()) - ist;
    // At 00:00–05:59 only use the remainder of the current night.
    const start = Math.max(now, midnight + (local.getUTCHours() < 6 ? 0 : 18) * 3600000);
    const end = midnight + (local.getUTCHours() < 6 ? 6 : 30) * 3600000;
    const temps = hourly.time.flatMap((t,i) =>
      t*1000 >= start && t*1000 <= end ? [hourly.temperature_2m[i]] : []);
    if (temps.length !== Math.floor((end-start)/3600000)+1 ||
        ![current.temperature_2m, ...temps].every(Number.isFinite) ||
        !Number.isFinite(current.time) || Math.abs(now-current.time*1000)>3600000) throw Error();
    cachedForecast = { current: current.temperature_2m, low: Math.min(...temps),
      asOf: current.time*1000, fetchedAt: now, end };
    nextAttempt = Math.min(now + 900000, end);
    return reply(200, cachedForecast);
  } catch {
    cachedForecast = undefined;
    return error(503, "Forecast unavailable.");
  }
}

// The sparse index contains active reservations only. A stale index entry must
// still match the original nonce, time and owner at the instant of the write.
async function sweep(now) {
  const due = await db.send(new QueryCommand({
    TableName: table, IndexName: "DueHolds", Limit: 25,
    KeyConditionExpression: "holdQueue = :q AND claimed <= :cutoff",
    ExpressionAttributeValues: {":q":"active", ":cutoff": now - hold},
  }));
  let reopened = 0;
  await Promise.all(due.Items.map(async row => {
    try {
      await db.send(new UpdateCommand({
        TableName: table, Key: { workspace:row.workspace, id:row.id },
        ConditionExpression: "#s = :claimed AND reservation = :nonce AND claimed = :at AND volunteer = :owner",
        UpdateExpression: "SET #s = :ready, #prev = :owner, expired = :end REMOVE volunteer, reservation, holdQueue",
        ExpressionAttributeNames: {"#s":"state", "#prev":"previous"},
        ExpressionAttributeValues: {":nonce":row.reservation, ":at":row.claimed, ":owner":row.volunteer,
          ":claimed":"Claimed", ":ready":"Ready", ":end":row.claimed + hold},
      }));
      if (row.expiresAt * 1000 > now) { reopened++; await notify(row.workspace); }
    } catch (e) {
      if (e.name !== "ConditionalCheckFailedException") throw e;
    }
  }));
  if (reopened) metric("MissedPickups",reopened);
  return {reopened};
}

function metric(name, value = 1) {
  if (localOnly) return;
  console.log(JSON.stringify({
    _aws: {Timestamp:Date.now(),CloudWatchMetrics:[{
      Namespace:"BlanketRun",Dimensions:[["DriveFunction"]],Metrics:[{Name:name,Unit:"Count"}],
    }]},
    DriveFunction:process.env.AWS_LAMBDA_FUNCTION_NAME, [name]:value,
  }));
}


function partition(headers) {
  const key = headers?.["x-workspace"];
  const resource = headers?.["x-resource"] ?? "blankets";
  if (typeof key !== "string" || !/^[a-f0-9-]{36}$/.test(key) ||
    !["blankets","jackets"].includes(resource)) return null;
  return key + (resource === "jackets" ? ":jackets" : "");
}

// Subscriptions live outside board partitions. Only send invalidation signals.
// A reconnect fetches the latest role-filtered snapshot over HTTP.
export const localSockets = new Map();
async function signal(id, data) {
  if (localOnly) return localSockets.get(id)?.send(data);
  const {ApiGatewayManagementApiClient, PostToConnectionCommand} =
    await import("@aws-sdk/client-apigatewaymanagementapi");
  const client = new ApiGatewayManagementApiClient({
    endpoint:process.env.LIVE_URL.replace("wss:", "https:"), maxAttempts:1
  });
  await client.send(new PostToConnectionCommand({ConnectionId:id,Data:Buffer.from(data)}),
    {abortSignal:AbortSignal.timeout(1200)});
}
async function subscribe({requestContext:ctx,body}) {
  if (ctx.routeKey !== "$default") return reply(200,{});
  let input;
  try { input = JSON.parse(body); } catch { return error(400,"Invalid subscription"); }
  const workspace = partition(input);
  const config = workspace && await capacity(workspace);
  const now = Math.floor(Date.now()/1000);
  if (!config || config.expiresAt <= now) return error(403,"Inactive drive");
  const id = ctx.connectionId;
  await db.send(new PutCommand({TableName:table, Item:{
    workspace:"live:"+workspace, id, expiresAt:Math.min(config.expiresAt,now+7200)
  }}));
  await signal(id,"ready");
  return reply(200,{});
}
async function notify(workspace) {
  if (!process.env.LIVE_URL && !localSockets.size) return;
  try {
    const page = await db.send(new QueryCommand({TableName:table,ConsistentRead:true,
      KeyConditionExpression:"#w = :w",ExpressionAttributeNames:{"#w":"workspace"},
      ExpressionAttributeValues:{":w":"live:"+workspace}}));
    await Promise.allSettled(page.Items.filter(x=>x.expiresAt*1000>Date.now()).map(async row=>{
      try { await signal(row.id,"changed"); }
      catch(e) {
        if (e.name==="GoneException") {
          const {DeleteCommand}=await import("@aws-sdk/lib-dynamodb");
          await db.send(new DeleteCommand({TableName:table,Key:{workspace:row.workspace,id:row.id}}));
        } else metric("SignalFailures");
      }
    }));
  } catch { metric("SignalFailures"); }
}
export async function handler(event) {
  if (event.requestContext?.connectionId) return subscribe(event);
  if (!event.requestContext && event.task === "check-holds") return sweep(Date.now());
  const result = await serve(event);
  if (event.rawPath === "/api" && event.requestContext.http.method === "POST") {
    let action;
    try { action = JSON.parse(event.body)?.action; } catch { return result; }
    if (result.statusCode < 300 && action !== "race") await notify(partition(event.headers));
    if (action === "claim" && result.statusCode === 409) metric("ClaimConflicts");
    if (result.statusCode === 200) {
      if (action === "claim") metric("PickupsClaimed");
      if (action === "deliver") metric("Deliveries");
      if (action === "reroute") metric("Reroutes");
    }
  }
  return result;
}

async function serve(event) {
  const path = event.rawPath,
    method = event.requestContext.http.method;
  try {
    if (path === "/api/forecast" && method === "GET") return await forecast(Date.now());
    if (path === "/api/workspaces" && method === "POST") {
      if (!table) return error(503, "Demo storage is not configured.");
      let mode;
      try { mode = JSON.parse(event.body)?.mode; }
      catch { return error(400, "Invalid JSON"); }
      return await openWorkspace(mode);
    }
    if (path != "/api") {
      const name = path === "/" ? "index.html" : path.slice(1);
      if (
        method !== "GET" ||
        !/^(index\.html|assets\/[\w-]+\.(js|css))$/.test(name)
      )
        return error(404, "Unknown resource");
      const mime = name.endsWith("js")
        ? "text/javascript"
        : name.endsWith("css")
          ? "text/css"
          : "text/html";
      return {
        statusCode: 200,
        headers: {
          "content-type": mime,
          "content-security-policy":
            `default-src 'self'; connect-src 'self' ${process.env.LIVE_URL || "ws://127.0.0.1:4173 ws://localhost:4173"}; img-src data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'`,
        },
        body: await readAsset(name),
      };
    }
    if (!table) return error(503, "Demo storage is not configured.");
    const actor = roles.get(event.headers?.["x-demo-role"]);
    if (!actor) return error(401, "Choose a demo role.");
    const workspace = partition(event.headers);
    if (!workspace)
      return error(401, "Open a demo drive first.");
    let config = await capacity(workspace);
    // Upgrade still-active drives created before multiple supplies were available.
    if (!config && workspace.endsWith(":jackets") && method === "GET") {
      const original = await capacity(event.headers["x-workspace"]);
      if (original && original.expiresAt > Math.floor(Date.now()/1000)) {
        try {
          await db.send(new PutCommand({TableName:table,ConditionExpression:"attribute_not_exists(id)",
            Item:{workspace,id:configId,revision:0,targets:[15,12,18],mode:original.mode,expiresAt:original.expiresAt}}));
        } catch(e) { if (!conflict(e)) throw e; }
        config=await capacity(workspace);
      }
    }
    if (!config || config.expiresAt <= Math.floor(Date.now() / 1000))
      return error(410, "This demo ended. Choose a new drive.");
    if (method === "GET") {
      let items;
      // Retry a query that crossed a listing, request change or reroute.
      for (let attempt = 0; ; attempt++) {
        items = await readBoard(config);
        const latest = await capacity(workspace);
        if (!latest) return error(410, "This demo ended. Choose a new drive.");
        if (latest.revision === config.revision) break;
        if (attempt >= 2) return changed();
        config = latest;
      }
      const now = Date.now();
      return reply(200, {
        actor,
        socket: process.env.LIVE_URL || (localOnly ? "/live" : null),
        serverTime: now,
        // Count persisted recoveries only. view() can also project expiry before a sweep.
        operations: {
          region: localOnly ? null : process.env.AWS_REGION,
          reopened: items.filter(b => b.state === "Ready" && b.expired).length,
        },
        targets: config.targets,
        revision: config.revision,
        items: items
          .filter((b) => b.id !== trialId && b.id !== configId)
          .map((b) => view(b, actor, now))
          .sort((a, b) => b.created - a.created),
      });
    }
    if (method !== "POST") return error(405, "Unsupported method");
    let input;
    try {
      input = JSON.parse(event.body);
    } catch {
      return error(400, "Invalid JSON");
    }
    const { action, id, qty, pickup, shelter } = input || {};
    const time = Date.now();
    if (action === "create") {
      if (actor !== people[0]) return error(403, "Coordinator only");
      if (
        !Number.isInteger(qty) ||
        qty < 1 ||
        qty > 200 ||
        typeof pickup !== "string" ||
        pickup.trim().length < 2 ||
        pickup.length > 60 ||
        ![0, 1, 2].includes(shelter)
      )
        return error(400, "Check pickup, shelter and quantity (1–200).");
      return await listBundle(config, input, time);
    }
    if (action === "request" || action === "reroute")
      return actor === people[0]
        ? await dispatch(config, input, time)
        : error(403, "Coordinator only");
    if (action === "race")
      return actor === people[0]
        ? await runRace(config)
        : error(403, "Coordinator only");
    if (actor === people[0]) return error(403, "Volunteer only");
    if (
      !["claim", "release", "ack", "collect", "deliver"].includes(action) ||
      typeof id !== "string" ||
      !id ||
      id === trialId
    )
      return error(400, "Invalid transition");
    if (
      action === "deliver" &&
      (typeof input.pin !== "string" || !/^\d{7}$/.test(input.pin))
    )
      return error(400, "Enter the seven-digit handover code.");
    if (action === "ack") return await acknowledge(workspace, input, actor, time);
    try {
      const held = action === "release" || action === "collect";
      const match = held ? matchHold(input) : null;
      if (held && !match) return error(409, "Reservation changed. Check the board.");
      if (action === "release") return await release(workspace, input, actor, time, match);
      return reply(
        200,
        view(
          await transition(
            workspace,
            id,
            action,
            actor,
            time,
            input.pin,
            undefined,
            input.routeId,
            match,
          ),
          actor,
          time,
        ),
      );
    } catch (e) {
      if (e.name !== "ConditionalCheckFailedException") throw e;
      return error(
        409,
        action === "deliver"
          ? "Check the handover code, owner and delivery status."
          : action === "collect" || action === "release"
            ? "Reservation expired or changed. Check the board."
            : "Already claimed or updated. Check the board for another pickup.",
      );
    }
  } catch (e) {
    if (conflict(e)) return changed();
    if (e.code === "ENOENT") return error(404, "Missing file");
    console.error(e.name);
    return error(
      500,
      "Could not complete the request. Refresh before retrying.",
    );
  }
}

// Accept both raw SDK and document values. Never forward the failure item.
export function confirmedHolder(item, trial, winner) {
  const value = key => item?.[key]?.S ?? item?.[key];
  if (value("trial") === trial && value("state") === "Claimed" &&
      value("volunteer") === winner && people.slice(1).includes(winner)) return winner;
}
