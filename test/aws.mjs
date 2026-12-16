import test from "node:test";
import assert from "node:assert/strict";
import dynalite from "dynalite";
import { DynamoDBClient, CreateTableCommand } from "@aws-sdk/client-dynamodb";
test("DynamoDB emulator • claim race, refusal, reroute, stale retry and isolation", async (t) => {
  const db = dynalite({ createTableMs: 0 });
  await new Promise((resolve) => db.listen(0, "127.0.0.1", resolve));
  t.after(() => db.close());
  Object.assign(process.env, {
    AWS_REGION: "us-east-1",
    AWS_ACCESS_KEY_ID: "local",
    AWS_SECRET_ACCESS_KEY: "local",
    AWS_ENDPOINT_URL_DYNAMODB: "http://127.0.0.1:" + db.address().port,
    TABLE: "Rooms",
    PASSWORD: "test",
  });
  const client = new DynamoDBClient({});
  await client.send(
    new CreateTableCommand({
      TableName: "Rooms",
      AttributeDefinitions: [{ AttributeName: "room", AttributeType: "S" }],
      KeySchema: [{ AttributeName: "room", KeyType: "HASH" }],
      ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 },
    }),
  );
  const { api, handler } = await import("../backend/lambda.mjs");
  assert.equal((await handler({})).statusCode, 401);
  const call = async (body) => api("race", JSON.stringify(body));
  const race = await Promise.all(
    ["Anya", "Sam"].map((user) =>
      call({ op: "claim", a: 0, b: 4, n: 20, user }),
    ),
  );
  // Both fit supply, but only one fits demand.
  assert.deepEqual(race.map((r) => r.statusCode).sort(), [200, 409]);
  let state = JSON.parse((await call()).body);
  assert.equal(state.sites[0].n, 44);
  async function step(op, code = 200, b = 7) {
    const req = { op, id: 3, b, v: state.runs[3].key };
    const res = await call(req);
    assert.equal(res.statusCode, code);
    state = JSON.parse(res.body);
    if (code === 200) assert.equal((await call(req)).statusCode, 409);
  }
  await step("next");
  await step("decline");
  await step("next", 409);
  await step("redirect", 409, 5);
  await step("redirect");
  await step("next");
  assert.equal(state.sites[7].n, 8);
  assert.equal(state.runs[3].stage, 2);
  assert.equal(JSON.parse((await api("main")).body).sites[0].n, 64);
});
