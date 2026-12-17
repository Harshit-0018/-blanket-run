import { createHash, randomInt, randomUUID } from "node:crypto";
import { readAsset } from "./assets.mjs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  ScanCommand,
  UpdateCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";

const table = process.env.TABLE || "Run";
const db = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: process.env.AWS_REGION || "ap-south-1" }),
);
const people = ["Coordinator", "Mira", "Dev"];
const codes = [
  process.env.ADMIN_CODE,
  process.env.MIRA_CODE,
  process.env.DEV_CODE,
];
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
const targets = [40, 30, 50];
async function listBundle(
  {
    pickup,
    qty,
    shelter,
    requestId = randomUUID(),
    expectedAssigned,
    confirmSurplus,
  },
  created,
) {
  if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/i.test(requestId))
    return error(400, "Invalid listing identifier.");
  const rows = (await readBoard()).filter((b) => b.shelter === shelter);
  const same = rows.find((b) => b.requestId === requestId);
  if (same) {
    if (same.qty !== qty || same.pickup !== pickup.trim())
      return error(
        409,
        "This listing was already saved with different details. Check the board.",
      );
    return reply(200, view(same, people[0], created));
  }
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
  const assigned = rows.reduce((n, b) => n + b.qty, 0);
  if (expectedAssigned !== undefined && expectedAssigned !== assigned)
    return error(
      409,
      "Another listing changed this shelter’s request. Review the updated quantity.",
    );
  if (
    assigned + qty > targets[shelter] &&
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
    await db.send(
      new PutCommand({
        TableName: table,
        Item: item,
        ConditionExpression: "attribute_not_exists(id)",
      }),
    );
    return reply(201, view(item, people[0], created));
  } catch (e) {
    if (e.name !== "ConditionalCheckFailedException") throw e;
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
async function release({ id, reservation, claimed }, actor, time) {
  const legacy = reservation === undefined;
  if (legacy ? !Number.isSafeInteger(claimed) : typeof reservation !== "string")
    return error(409, "Reservation changed. Check the board.");
  const result = await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { id },
      ConditionExpression:
        "#s = :held AND volunteer = :actor AND claimed > :cutoff AND " +
        (legacy
          ? "attribute_not_exists(reservation) AND claimed = :identity"
          : "reservation = :identity"),
      UpdateExpression:
        "SET #s = :ready REMOVE volunteer, claimed, reservation",
      ExpressionAttributeNames: { "#s": "state" },
      ExpressionAttributeValues: {
        ":held": "Claimed",
        ":ready": "Ready",
        ":actor": actor,
        ":cutoff": time - hold,
        ":identity": legacy ? claimed : reservation,
      },
      ReturnValues: "ALL_NEW",
    }),
  );
  return reply(200, view(result.Attributes, actor, time));
}
async function transition(id, action, actor, time, pin, trial) {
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
    condition += " AND claimed > :cutoff";
    update += ", handoffCode = :pin REMOVE reservation";
    values[":pin"] = String(randomInt(10000000)).padStart(7, "0");
  } else {
    condition += " AND handoffCode = :pin";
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
    const key = event.headers?.authorization?.match(/^Bearer (.+)$/)?.[1];
    const actor = key && people[codes.indexOf(key)];
    if (!actor) return error(401, "Enter a valid drive code.");
    if (method === "GET") {
      const items = await readBoard();
      const now = Date.now();
      return reply(200, {
        actor,
        serverTime: now,
        items: items
          .filter((b) => b.id !== trialId)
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
    if (action === "race")
      return actor === people[0]
        ? await runRace()
        : error(403, "Coordinator only");
    if (actor === people[0]) return error(403, "Volunteer only");
    if (
      !["claim", "release", "collect", "deliver"].includes(action) ||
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
    try {
      if (action === "release") return await release(input, actor, time);
      return reply(
        200,
        view(await transition(id, action, actor, time, input.pin), actor, time),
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
    if (e.code === "ENOENT") return error(404, "Missing file");
    console.error(e.name);
    return error(
      500,
      "Could not complete the request. Refresh before retrying.",
    );
  }
}
