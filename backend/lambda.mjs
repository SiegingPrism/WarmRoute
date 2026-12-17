import { askCopilot } from "./copilot.mjs";
import { forecast } from "./weather.mjs";
import {
  DynamoDBClient,
  GetItemCommand,
  TransactWriteItemsCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";
import { seed, submit, room, recover } from "./domain.mjs";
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
  const refreshed = rev > 0 && recover(state);
  if (body === undefined && !refreshed) return json(200, state);
  let proof,
    status = 200;
  if (body !== undefined) {
    if (typeof body !== "string" || body.length > 24576) return json(400, {});
    try {
      proof = submit(state, body);
    } catch {
      if (!refreshed) return json(409, state);
      status = 409;
    }
  }
  const data = JSON.stringify(state);
  if (Buffer.byteLength(data) > 390000) return json(413, {});
  const Item = { ...Key, data: { S: data }, rev: { N: String(rev + 1) } };
  if (key !== "main")
    Item.expires = { N: String(Math.floor(Date.now() / 1000) + 3600) };
  try {
    const put = {
      TableName,
      Item,
      ConditionExpression: "attribute_not_exists(rev) OR rev = :old",
      ExpressionAttributeValues: { ":old": { N: String(rev) } },
    };
    await client.send(
      proof
        ? new TransactWriteItemsCommand({
            TransactItems: [
              { Put: put },
              {
                Put: {
                  TableName,
                  Item: {
                    room: { S: proof.path },
                    data: { S: proof.data },
                    expires: Item.expires,
                  },
                },
              },
            ],
          })
        : new PutItemCommand(put),
    );
  } catch (e) {
    if (
      e.name === "ConditionalCheckFailedException" ||
      e.CancellationReasons?.[0]?.Code === "ConditionalCheckFailed"
    )
      return json(409, (await read()).state);
    throw e;
  }
  return json(status, state);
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
  if (/^\/proof\/[a-f0-9-]{36}$/.test(path)) {
    const { Item } = await client.send(
      new GetItemCommand({
        TableName,
        Key: { room: { S: path } },
        ConsistentRead: true,
      }),
    );
    if (!Item || Number(Item.expires?.N) * 1000 <= Date.now())
      return { statusCode: 404 };
    return {
      statusCode: 200,
      headers: { "content-type": "image/jpeg", "cache-control": "no-store" },
      body: Item.data.S,
      isBase64Encoded: true,
    };
  }
  const f = path === "/" ? "index.html" : path.slice(1);
  if (!/^[\w.-]+\.(js|css|html|woff2|webmanifest)$/.test(f))
    return { statusCode: 404 };
  try {
    const type = {
      js: "text/javascript",
      html: "text/html",
      css: "text/css",
      webmanifest: "application/manifest+json",
      woff2: "font/woff2",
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
