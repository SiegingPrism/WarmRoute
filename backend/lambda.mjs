import { forecast } from "./weather.mjs";
import { askCopilot } from "./copilot.mjs";
import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";
import { seed, change, room } from "./domain.mjs";
import { readFileSync } from "node:fs";
const client = new DynamoDBClient({});
const TableName = process.env.TABLE;
const json = (statusCode, s) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(s),
});
export async function api(key, body) {
  const Key = { room: { S: key } };
  async function read() {
    const { Item } = await client.send(
      new GetItemCommand({ TableName, Key, ConsistentRead: true }),
    );
    return {
      rev: Number(Item?.rev.N || 0),
      state: Item ? JSON.parse(Item.data.S) : structuredClone(seed),
    };
  }
  const { rev, state } = await read();
  if (body === undefined) return json(200, state);
  if (typeof body !== "string" || body.length > 24576) return json(400, {});
  try {
    change(state, JSON.parse(body));
  } catch {
    return json(409, (await read()).state);
  }
  const data = JSON.stringify(state);
  if (Buffer.byteLength(data) > 390000) return json(413, {});
  const Item = { ...Key, data: { S: data }, rev: { N: String(rev + 1) } };
  if (key !== "main")
    Item.expires = { N: String(Math.floor(Date.now() / 1000) + 3600) };
  try {
    await client.send(
      new PutItemCommand({
        TableName,
        Item,
        ConditionExpression: "attribute_not_exists(rev) OR rev = :old",
        ExpressionAttributeValues: { ":old": { N: String(rev) } },
      }),
    );
  } catch (e) {
    if (e.name === "ConditionalCheckFailedException")
      return json(409, (await read()).state);
    throw e;
  }
  return json(200, state);
}
export async function handler(event) {
  const auth = event.headers?.authorization;
  if (
    !process.env.PASSWORD ||
    auth !==
      "Basic " + Buffer.from("demo:" + process.env.PASSWORD).toString("base64")
  )
    return {
      statusCode: 401,
      headers: { "www-authenticate": 'Basic realm="WarmRoute"' },
    };
  const path = event.rawPath;
  if (path === "/weather") return json(200, await forecast());
  if (path === "/copilot" && event.requestContext.http.method === "POST") {
    let key;
    try {
      key = room(event.headers["x-demo"]);
    } catch {
      return json(400, {});
    }
    const { Item } = await client.send(
      new GetItemCommand({
        TableName,
        Key: { room: { S: key } },
        ConsistentRead: true,
      }),
    );
    const state = Item ? JSON.parse(Item.data.S) : structuredClone(seed);
    const { prompt } = JSON.parse(event.body || "{}");
    return json(200, await askCopilot(prompt, state));
  }
  if (path === "/api") {
    let key;
    try {
      key = room(event.headers["x-demo"]);
    } catch {
      return json(400, {});
    }
    return api(
      key,
      event.requestContext.http.method === "POST"
        ? event.body || ""
        : undefined,
    );
  }
  const f = path === "/" ? "index.html" : path.slice(1);
  if (!/^[\w.-]+\.(js|css|html|woff2|webmanifest)$/.test(f))
    return { statusCode: 404 };
  try {
    const type = {
      js: "text/javascript",
      html: "text/html",
      css: "text/css",
      woff2: "font/woff2",
      webmanifest: "application/manifest+json",
    }[f.split(".").pop()];
    return {
      statusCode: 200,
      headers: { "content-type": type },
      isBase64Encoded: true,
      body: readFileSync("public/" + f).toString("base64"),
    };
  } catch {
    return { statusCode: 404 };
  }
}
