import test from "node:test";
import assert from "node:assert/strict";
import { change, seed, recover, HOLD_MS } from "../backend/domain.mjs";
const claim = { op: "claim", a: 0, b: 4, n: 12, user: "Ria" };
test("expiry restores both quantities once, invalidates stale actions and records activity", () => {
  const s = structuredClone(seed);
  s.runs[1].expiresAt = Date.now() + 2 * HOLD_MS;
  change(s, claim);
  const { key: v, expiresAt } = s.runs[3];
  assert.ok(Math.abs(expiresAt - Date.now() - HOLD_MS) < 100);
  assert.ok(s.runs[3].expiresAt);
  recover(s, expiresAt - 1);
  assert.equal(s.sites[0].n, 52);
  recover(s, expiresAt);
  assert.equal(s.sites[0].n, 64);
  assert.equal(s.sites[4].n, 32);
  assert.equal(s.events[0].op, "expired");
  assert.equal(recover(s, expiresAt + 1), false);
  assert.throws(() => change(s, { op: "next", id: 3, v }));
});
test("declined holds return stock only, in-transit items stay out of inventory", () => {
  const s = structuredClone(seed);
  change(s, claim);
  change(s, claim);
  change(s, { op: "decline", id: 3, v: s.runs[3].key });
  change(s, { op: "next", id: 4, v: s.runs[4].key });
  recover(s, Date.now() + HOLD_MS + 100);
  assert.equal(s.sites[0].n, 52);
  assert.equal(s.sites[4].n, 8);
  assert.equal(s.runs.at(-1).stage, 1);
});
test("batch legs expire independently", () => {
  const s = structuredClone(seed);
  change(s, {
    op: "batch",
    legs: [claim, { a: 1, b: 5, n: 5 }],
    path: [0, 4, 1, 5],
    user: "Ria",
  });
  change(s, { op: "next", id: 3, v: s.runs[3].key });
  recover(s, Date.now() + HOLD_MS + 100);
  assert.equal(s.sites[0].n, 52);
  assert.equal(s.sites[1].n, 80);
  assert.equal(s.sites[5].n, 24);
});
test("concurrent holds expire without double-counting seed stock", () => {
  const s = structuredClone(seed);
  recover(s);
  change(s, claim);
  change(s, claim);
  recover(s, Date.now() + HOLD_MS + 100);
  assert.equal(s.sites[0].n, 74);
  assert.equal(s.sites[4].n, 32);
  assert.equal(s.sites[8].n, 30);
  assert.equal(s.events.filter((e) => e.op === "expired").length, 3);
});
