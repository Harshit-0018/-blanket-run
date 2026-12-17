import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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
        body: await readFile(
          new URL("./dist/" + name, import.meta.url),
          "utf8",
        ),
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
        items: items.sort((a, b) => b.created - a.created),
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
    if (actor === people[0]) return error(403, "Volunteer only");
    const step = {
      claim: ["Ready", "Claimed", "claimed"],
      collect: ["Claimed", "In transit", "collected"],
      deliver: ["In transit", "Delivered", "delivered"],
    };
    if (!Object.hasOwn(step, action) || typeof id !== "string" || !id)
      return error(400, "Invalid transition");
    const [from, to, stamp] = step[action];
    // DynamoDB evaluates both state and ownership in the same write.
    const result = await db.send(
      new UpdateCommand({
        TableName: table,
        Key: { id },
        ConditionExpression:
          "#s = :from" + (action === "claim" ? "" : " AND volunteer = :actor"),
        UpdateExpression: "SET #s = :to, volunteer = :actor, #t = :now",
        ExpressionAttributeNames: { "#s": "state", "#t": stamp },
        ExpressionAttributeValues: {
          ":from": from,
          ":to": to,
          ":actor": actor,
          ":now": time,
        },
        ReturnValues: "ALL_NEW",
      }),
    );
    return reply(200, result.Attributes);
  } catch (e) {
    if (e.name === "ConditionalCheckFailedException")
      return error(
        409,
        "Already claimed or updated. Check the board for another pickup.",
      );
    if (e.code === "ENOENT") return error(404, "Missing file");
    console.error(e.name);
    return error(
      500,
      "Could not complete the request. Refresh before retrying.",
    );
  }
}
