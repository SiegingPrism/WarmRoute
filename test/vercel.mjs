import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import apiHandler from "../api/api.mjs";
import copilotHandler from "../api/copilot.mjs";
import tilesHandler from "../api/tiles.mjs";

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    end(chunk = "") {
      this.body = chunk;
    },
  };
}

test("vercel.json is valid JSON with required rewrites", () => {
  const cfg = JSON.parse(readFileSync("vercel.json", "utf8"));
  assert.equal(cfg.outputDirectory, "public");
  const sources = cfg.rewrites.map((r) => r.source);
  assert.ok(sources.includes("/api"));
  assert.ok(sources.includes("/weather"));
  assert.ok(sources.includes("/copilot"));
  assert.ok(sources.includes("/tiles/:z/:x/:y.png"));
});

test("api handler serves state, prevents double-claims, and rejects invalid rooms", async () => {
  const roomId = crypto.randomUUID();
  const rBad = mockRes();
  await apiHandler({ method: "GET", headers: { "x-demo": "not-a-uuid" } }, rBad);
  assert.equal(rBad.statusCode, 400);

  const rGet = mockRes();
  await apiHandler({ method: "GET", headers: { "x-demo": roomId } }, rGet);
  assert.equal(rGet.statusCode, 200);
  const initial = JSON.parse(rGet.body);
  assert.equal(initial.sites.length, 9);

  const claimBody = { op: "claim", a: 0, b: 4, n: 32, user: "Asha" };
  const r1 = mockRes();
  const r2 = mockRes();
  await Promise.all([
    apiHandler(
      { method: "POST", headers: { "x-demo": roomId }, body: claimBody },
      r1,
    ),
    apiHandler(
      {
        method: "POST",
        headers: { "x-demo": roomId },
        body: { ...claimBody, user: "Dev" },
      },
      r2,
    ),
  ]);
  const codes = [r1.statusCode, r2.statusCode].sort();
  assert.deepEqual(codes, [200, 409]);
});

test("copilot handler returns local fallback response", async () => {
  const res = mockRes();
  await copilotHandler(
    {
      method: "POST",
      headers: {},
      body: { prompt: "Can we fulfil all requests with current inventory?" },
    },
    res,
  );
  assert.equal(res.statusCode, 200);
  const data = JSON.parse(res.body);
  assert.equal(data.source, "local");
  assert.ok(data.reply.includes("Blankets"));
});

test("tiles handler rejects invalid coordinates", async () => {
  const res = mockRes();
  await tilesHandler({ query: { z: "5", x: "abc", y: "1" } }, res);
  assert.equal(res.statusCode, 400);
});
