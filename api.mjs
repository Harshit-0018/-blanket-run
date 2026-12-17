import { randomInt, randomUUID } from "node:crypto";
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
function view(item, actor, now) {
  const { handoffCode: pin, ...b } = item;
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
    if (trial) {
      condition += " AND trial = :trial";
      values[":trial"] = trial;
    }
  } else if (collect) {
    condition += " AND claimed > :cutoff";
    update += ", handoffCode = :pin";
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
      return reply(200, {
        actor,
        items: items
          .filter((b) => b.id !== trialId)
          .map((b) => view(b, actor, Date.now()))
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
      const Item = {
        id: randomUUID(),
        qty,
        pickup: pickup.trim(),
        shelter,
        created: time,
        state: "Ready",
      };
      await db.send(
        new PutCommand({
          TableName: table,
          Item,
          ConditionExpression: "attribute_not_exists(id)",
        }),
      );
      return reply(201, Item);
    }
    if (action === "race")
      return actor === people[0]
        ? await runRace()
        : error(403, "Coordinator only");
    if (actor === people[0]) return error(403, "Volunteer only");
    if (
      !["claim", "collect", "deliver"].includes(action) ||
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
          : action === "collect"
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
