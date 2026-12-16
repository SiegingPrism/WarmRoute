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
