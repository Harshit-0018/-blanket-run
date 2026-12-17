import { createHash, randomInt, randomUUID } from "node:crypto";
import { readAsset } from "./assets.mjs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  ScanCommand,
  GetCommand,
  TransactWriteCommand,
  UpdateCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";

const table = process.env.DEMO_TABLE;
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

async function readBoard() {
  let cursor,
    items = [];
  do {
    const page = await db.send(
      new ScanCommand({
        TableName: table,
        ConsistentRead: true,
        ExclusiveStartKey: cursor,
      }),
    );
    items.push(...page.Items);
    cursor = page.LastEvaluatedKey;
  } while (cursor);

  return items;
}
const configId = "drive-capacity";
async function capacity() {
  const { Item } = await db.send(
    new GetCommand({
      TableName: table,
      Key: { id: configId },
      ConsistentRead: true,
    }),
  );
  return Item ?? { id: configId, revision: 0, targets: [40, 30, 50] };
}
const changed = () =>
  error(409, "The drive changed. Review current requests and assignments.");
const conflict = (e) =>
  [
    "ConditionalCheckFailedException",
    "TransactionCanceledException",
    "TransactionConflictException",
  ].includes(e.name);

// Read the revision BEFORE scanning. Every change to assigned quantities or
// requests advances it in the same transaction as the affected bundle.
async function save(config, write) {
  const put = {
    TableName: table,
    Item: { ...config, revision: config.revision + 1 },
    ConditionExpression: config.revision
      ? "#v = :v"
      : "attribute_not_exists(id)",
    ...(config.revision
      ? {
          ExpressionAttributeNames: { "#v": "revision" },
          ExpressionAttributeValues: { ":v": config.revision },
        }
      : {}),
  };

  if (
    process.env.LOCAL_DYNALITE === "1" &&
    !process.env.AWS_LAMBDA_FUNCTION_NAME
  ) {
    // Single-process local emulator lacks transactions. Serialize capacity
    // mutations and check the same revision before the conditional bundle put.
    const run = localQueue.then(async () => {
      if ((await capacity()).revision !== config.revision)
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
async function dispatch({ action, id, shelter, qty, revision, routeId }, time) {
  if (![0, 1, 2].includes(shelter)) return error(400, "Choose a shelter.");
  const config = await capacity();
  if (revision !== config.revision) return changed();
  if (action === "request") {
    if (!Number.isSafeInteger(qty) || qty < 0 || qty > 99999)
      return error(400, "Enter a total request from 0 to 99999.");
    config.targets[shelter] = qty;
    await save(config);
    return reply(200, { requestUpdated: true });
  }
  const items = await readBoard();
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
async function acknowledge({ id, routeId }, actor, time) {
  if (typeof routeId !== "string" || !routeId) return changed();
  const result = await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { id },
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
  const config = await capacity();
  const all = await readBoard();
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
    .update("bundle/" + shelter + "/" + slot)
    .digest("hex")
    .slice(0, 32);
  const item = {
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
    const saved = (await readBoard()).find((b) => b.id === id);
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
  const { handoffCode: pin, slot, requestId, ...b } = item;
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
async function release({ id }, actor, time, match) {
  const result = await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { id },
      ConditionExpression:
        "#s = :held AND volunteer = :actor AND claimed > :cutoff AND " +
        match.condition,
      UpdateExpression:
        "SET #s = :ready REMOVE volunteer, claimed, reservation",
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
async function transition(id, action, actor, time, pin, trial, routeId, match) {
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
    if (trial) {
      condition += " AND trial = :trial";
      values[":trial"] = trial;
    }
  } else if (collect) {
    condition += " AND claimed > :cutoff AND " + match.condition;
    values[":identity"] = match.identity;
    update += ", handoffCode = :pin REMOVE reservation";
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
      Key: { id },
      ConditionExpression: condition,
      UpdateExpression: update,
      ExpressionAttributeNames: {
        "#s": "state",
        "#t": claim ? "claimed" : collect ? "collected" : "delivered",
      },
      ExpressionAttributeValues: values,
      ReturnValues: "ALL_NEW",
    }),
  );
  return result.Attributes;
}
// Race only against a reserved record. A nonce prevents two demos mixing winners.
async function runRace() {
  const trial = randomUUID();
  await db.send(
    new PutCommand({
      TableName: table,
      Item: { id: trialId, state: "Ready", trial },
    }),
  );
  const results = await Promise.all(
    people.slice(1).map(async (name) => {
      const start = performance.now();
      let status = 200;
      try {
        await transition(trialId, "claim", name, Date.now(), null, trial);
      } catch (e) {
        if (e.name !== "ConditionalCheckFailedException") throw e;
        status = 409;
      }
      return { name, status, ms: Math.ceil(performance.now() - start) };
    }),
  );
  if (results.filter((r) => r.status === 200).length !== 1)
    return error(409, "Another trial overlapped. Run again.");
  return reply(200, { results, trial });
}
export async function handler(event) {
  const path = event.rawPath,
    method = event.requestContext.http.method;
  try {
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
            "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'",
        },
        body: await readAsset(name),
      };
    }
    if (!table) return error(503, "Demo storage is not configured.");
    const actor = roles.get(event.headers?.["x-demo-role"]);
    if (!actor) return error(401, "Choose a demo role.");
    if (method === "GET") {
      let config = await capacity();
      let items;
      // Retry a scan that crossed a listing, request change or reroute.
      for (let attempt = 0; ; attempt++) {
        items = await readBoard();
        const latest = await capacity();
        if (latest.revision === config.revision) break;
        if (attempt >= 2) return changed();
        config = latest;
      }
      const now = Date.now();
      return reply(200, {
        actor,
        serverTime: now,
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
      return await listBundle(input, time);
    }
    if (action === "request" || action === "reroute")
      return actor === people[0]
        ? await dispatch(input, time)
        : error(403, "Coordinator only");
    if (action === "race")
      return actor === people[0]
        ? await runRace()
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
    if (action === "ack") return await acknowledge(input, actor, time);
    try {
      const held = action === "release" || action === "collect";
      const match = held ? matchHold(input) : null;
      if (held && !match) return error(409, "Reservation changed. Check the board.");
      if (action === "release") return await release(input, actor, time, match);
      return reply(
        200,
        view(
          await transition(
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
