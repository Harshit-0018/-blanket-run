import dynalite from "dynalite";
import { createServer } from "node:http";
import { DynamoDBClient, CreateTableCommand } from "@aws-sdk/client-dynamodb";
export async function local(memory = false) {
  const server = dynalite({
    createTableMs: 0,
    ...(memory ? {} : { path: ".drive" }),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  Object.assign(process.env, {
    AWS_REGION: "ap-south-1",
    LOCAL_DYNALITE: "1",
    AWS_ACCESS_KEY_ID: "local",
    AWS_SECRET_ACCESS_KEY: "local",
    AWS_ENDPOINT_URL_DYNAMODB: "http://127.0.0.1:" + server.address().port,
    SESSION_TABLE: "Sessions",
  });
  try {
    await new DynamoDBClient().send(
      new CreateTableCommand({
        TableName: "Sessions",
        AttributeDefinitions: [{ AttributeName:"holdQueue", AttributeType:"S" }, { AttributeName:"claimed", AttributeType:"N" }, { AttributeName: "workspace", AttributeType: "S" }, { AttributeName: "id", AttributeType: "S" }],
        KeySchema: [{ AttributeName: "workspace", KeyType: "HASH" }, { AttributeName: "id", KeyType: "RANGE" }],
        GlobalSecondaryIndexes: [{
          IndexName:"DueHolds",
          KeySchema:[{AttributeName:"holdQueue",KeyType:"HASH"},{AttributeName:"claimed",KeyType:"RANGE"}],
          Projection:{ProjectionType:"INCLUDE",NonKeyAttributes:["reservation","volunteer","expiresAt"]},
          ProvisionedThroughput:{ReadCapacityUnits:5,WriteCapacityUnits:5},
        }],
        ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 },
      }),
    );
  } catch (e) {
    if (e.name !== "ResourceInUseException") throw e;
  }
  const { handler } = await import("./api.mjs");
  return { handler, server };
}
if (import.meta.main) {
  const { handler } = await local();
  createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const r = await handler({
      rawPath: req.url.split("?")[0],
      headers: req.headers,
      body,
      requestContext: { http: { method: req.method } },
    });
    res.writeHead(r.statusCode, r.headers);
    res.end(r.body);
  }).listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
}
