import test from "node:test";
import assert from "node:assert/strict";
import { seed, change, recover, submit } from "../backend/domain.mjs";

for (const damaged of [2, 12])
  test(
    "Reopen demand for " +
      damaged +
      " damaged blankets and age the last successful handoff",
    () => {
      const s = structuredClone(seed),
        now = Date.now();
      recover(s, now);
      const target = s.sites[7],
        old = target.lastDeliveryHours;
      change(s, { op: "next", id: 0, v: "one", damaged, now });
      assert.equal(s.sites[7].n, target.n + damaged);
      assert.equal(s.events[0].n, 12 - damaged);
      assert.match(
        s.events[0].text,
        new RegExp("delivered " + (12 - damaged) + " Blankets"),
      );
      recover(s, now + 7200000);
      assert.equal(s.sites[7].lastDeliveryHours, damaged === 12 ? old + 2 : 2);
    },
  );
test("A lost response can be retried without creating a second reservation", () => {
  const s = structuredClone(seed);
  const body = JSON.stringify({
    op: "claim",
    a: 0,
    b: 4,
    n: 5,
    user: "Asha",
    now: 1,
    requestId: crypto.randomUUID(),
  });
  submit(s, body);
  submit(s, body);
  assert.equal(s.runs.length, 4);
  assert.ok(s.runs.at(-1).expiresAt > Date.now());
});
test("Photo bytes stay outside room snapshots", () => {
  const s = structuredClone(seed);
  const photo = "data:image/jpeg;base64,/9j/" + "A".repeat(12000);
  const proof = submit(
    s,
    JSON.stringify({ op: "next", id: 0, v: "one", photo }),
  );
  assert.equal(proof.data, photo.split(",")[1]);
  assert.equal(s.runs[0].photo, proof.path);
  assert.equal(JSON.stringify(s).includes(proof.data), false);
});
test("Rejected PIN cannot partially mutate the delivery", () => {
  const s = structuredClone(seed);
  s.settings.requirePin = true;
  const before = structuredClone(s);
  assert.throws(() =>
    change(s, { op: "next", id: 0, v: "one", damaged: 4, pin: "bad" }),
  );
  assert.deepEqual(s, before);
});
