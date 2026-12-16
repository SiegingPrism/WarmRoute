import test from "node:test";
import assert from "node:assert/strict";
import { change, seed } from "../backend/domain.mjs";
import { parse } from "../backend/weather.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";
test("stale second leg leaves first leg untouched", () => {
  const s = structuredClone(seed);
  const req = {
    op: "batch",
    user: "Ria",
    legs: [
      { a: 0, b: 4, n: 20 },
      { a: 1, b: 5, n: 24 },
    ],
    path: [0, 1, 4, 5],
  };
  change(s, { op: "claim", user: "Dev", a: 1, b: 5, n: 1 });
  const before = structuredClone(s);
  assert.throws(() => change(s, req));
  assert.deepEqual(s, before);
});
test("reject stale and incomplete weather", () => {
  const hourly = {
    time: Array.from({ length: 12 }, (_, i) => i * 3600),
    temperature_2m: Array(12).fill(7),
  };
  const data = Array(5).fill({ hourly });
  assert.equal(parse(data, 0).lows[4], 7);
  assert.throws(() => parse(data, 3600000));
  hourly.temperature_2m[4] = null;
  assert.throws(() => parse(data, 0));
});
test("cold priority and fallback, shared stock cap", () => {
  const c = vm.createContext({});
  vm.runInContext(readFileSync("public/dispatch.js", "utf8"), c);
  const x = { a: 0, b: 4, n: 10, urgent: false, d: 2 },
    y = { ...x, b: 7, d: 4 };
  assert.ok(c.compare(x, y) < 0);
  vm.runInContext("weather={lows:{4:12,7:5}}", c);
  assert.ok(c.compare(x, y) > 0);
  assert.ok(c.compare({ ...x, urgent: true }, y) < 0);
  const r = c.plan([x, y], [{ n: 14 }], () => 1, 20);
  assert.equal(r.legs[1].n, 4);
  assert.equal(r.legs[0].b, 7);
});

test("demo roles limit operations to assigned sites and volunteers", () => {
  const state = structuredClone(seed);
  const req = { id: 0, v: "one", op: "decline" };
  for (const actor of [
    { role: "hub", facility: 3 },
    { role: "shelter", facility: 4 },
    { role: "volunteer", name: "Dev" },
  ])
    assert.throws(() => change(state, { ...req, actor }));
  change(state, { ...req, actor: { role: "shelter", facility: 7 } });
  assert.ok(state.runs[0].declined);
});
test("driving estimates are directed and cover all sites", () => {
  const ctx = vm.createContext({ sites: seed.sites, sessionStorage: {} });
  vm.runInContext(
    readFileSync("public/roads.js", "utf8") +
      readFileSync("public/roles.js", "utf8"),
    ctx,
  );
  assert.ok(ctx.useRoads());
  assert.notEqual(ctx.distance(0, 4), ctx.distance(4, 0));
  assert.match(ctx.travel([0, 4]), /by road/);
});
test("receipts reject incorrect codes, redirects and replay", () => {
  const state = structuredClone(seed);
  const receive = {
    op: "receive",
    id: 0,
    v: "one",
    actor: { role: "shelter", facility: 7 },
    code: "INVALID",
  };
  assert.throws(() => change(state, receive));
  change(state, { op: "redirect", id: 0, b: 4, v: "one" });
  receive.code = "ONE";
  assert.throws(() => change(state, receive));
  receive.actor.facility = 4;
  receive.v = state.runs[0].key;
  assert.throws(() => change(state, receive));
  receive.code = receive.v.slice(0, 8).toUpperCase();
  change(state, receive);
  assert.equal(state.runs[0].verified, true);
  assert.throws(() => change(state, receive));
  assert.equal(state.events.length, 2);
});

test("small vehicles can opt into a shared load and choose a first pickup", () => {
  const c = vm.createContext({});
  vm.runInContext(readFileSync("public/dispatch.js", "utf8"), c);
  const pairs = [
    { a: 0, b: 2, n: 20, urgent: true, d: 1 },
    { a: 1, b: 3, n: 20, urgent: false, d: 2 },
  ];
  const stock = [{ n: 20 }, { n: 20 }];
  const trip = c.plan(pairs, stock, () => 1, 9, 1, true);
  assert.equal(trip.path[0], 1);
  assert.equal(trip.legs[0].n, 5);
  assert.equal(trip.legs[1].n, 4);
  assert.equal(
    c.plan(pairs, stock, () => 1, 9, 1, false),
    undefined,
  );
  assert.equal(
    c.plan(pairs, stock, () => 1, 9, 4, true),
    undefined,
  );
});
