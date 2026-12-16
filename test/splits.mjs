import test from "node:test";
import assert from "node:assert/strict";
import { change, seed, recover } from "../backend/domain.mjs";
const receive = {
  id: 0,
  v: "one",
  op: "receive",
  code: "ONE",
  actor: { role: "shelter", facility: 7 },
  n: 5,
};
test("partial receipt, partial redirect and physical return conserve all 12 blankets", () => {
  const s = structuredClone(seed);
  for (const n of [0, 1.5, -1, 13])
    assert.throws(() => change(s, { ...receive, n }));
  assert.deepEqual(s, seed);
  change(s, receive);
  assert.equal(s.runs[0].n, 5);
  assert.equal(s.runs[0].verified, true);
  assert.equal(s.events[0].remaining, 7);
  assert.equal(s.runs[3].declined, true);
  assert.throws(() => change(s, receive));
  const v = s.runs[3].key;
  assert.throws(() => change(s, { op: "next", id: 3, v }));
  change(s, { op: "redirect", id: 3, v, b: 4, n: 4 });
  assert.equal(s.sites[4].n, 28);
  assert.equal(s.runs[3].declined, false);
  assert.equal(s.runs[4].n, 3);
  assert.equal(s.runs[4].declined, true);
  assert.equal(s.sites[3].n, 90);
  const back = {
    op: "return",
    id: 4,
    v: s.runs[4].key,
    actor: { role: "volunteer", name: "Riya Shah" },
  };
  assert.throws(() =>
    change(s, { ...back, actor: { role: "volunteer", name: "Not Riya" } }),
  );
  change(s, back);
  assert.throws(() => change(s, back));
  assert.equal(s.sites[3].n, 93);
  assert.equal(s.sites[7].n, 28);
  assert.equal(s.runs[0].n + s.runs[3].n + s.sites[3].n - 90, 12);
});
test("a split reservation expires against the new shelter only", () => {
  const s = structuredClone(seed);
  change(s, { op: "decline", id: 1, v: "two" });
  change(s, { op: "redirect", id: 1, v: s.runs[1].key, b: 4, n: 6 });
  assert.equal(s.sites[4].n, 26);
  recover(s);
  recover(s, Date.now() + 3600000);
  assert.equal(s.sites[4].n, 32);
  assert.equal(s.sites[8].n, 20);
  assert.equal(s.sites[0].n, 74);
});
