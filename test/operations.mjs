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
  vm.runInContext(readFileSync("public/ops-dispatch.js", "utf8"), c);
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

test("multi-hub split commits atomically and rolls back on failure", () => {
  const s = structuredClone(seed);
  const req = {
    op: "split",
    user: "Asha",
    legs: [
      { a: 0, b: 4, n: 20 },
      { a: 3, b: 4, n: 12 },
    ],
    path: [0, 3, 4],
  };
  change(s, req);
  assert.equal(s.sites[4].n, 0);
  assert.equal(s.sites[0].n, 44);
  assert.equal(s.sites[3].n, 78);
  assert.ok(s.events.some((e) => e.op === "split"));

  const before = structuredClone(s);
  assert.throws(() =>
    change(s, {
      op: "split",
      user: "Dev",
      legs: [
        { a: 1, b: 6, n: 20 },
        { a: 2, b: 6, n: 999 },
      ],
      path: [1, 2, 6],
    }),
  );
  assert.deepEqual(s, before);
});

test("decline sets refusal reason and cooldown, clearCooldown restores", () => {
  const s = structuredClone(seed);
  const now = 1000000;
  change(s, { op: "claim", a: 0, b: 4, n: 10, user: "Asha", now });
  const id = s.runs.length - 1;
  const key = s.runs[id].key;
  change(s, { op: "decline", id, v: key, reason: "Closed / full", now });
  assert.equal(s.runs[id].declined, true);
  assert.equal(s.runs[id].reason, "Closed / full");
  assert.ok(s.sites[4].cooldownUntil > now);
  assert.throws(() =>
    change(s, { op: "claim", a: 0, b: 4, n: 5, user: "Dev", now: now + 1000 }),
  );
  change(s, { op: "clearCooldown", a: 4, now: now + 2000 });
  change(s, { op: "claim", a: 0, b: 4, n: 5, user: "Dev", now: now + 3000 });
  assert.equal(s.sites[4].n, 17);
});

test("sweep releases only stale stage-0 claims", () => {
  const s = structuredClone(seed);
  const t0 = 1000000;
  change(s, { op: "claim", a: 0, b: 4, n: 10, user: "Asha", now: t0 });
  change(s, {
    op: "claim",
    a: 0,
    b: 4,
    n: 5,
    user: "Dev",
    now: t0 + 25 * 60000,
  });
  const afterClaim = s.sites[0].n;
  change(s, { op: "sweep", now: t0 + 31 * 60000 });
  assert.equal(s.sites[0].n, afterClaim + 10);
  assert.ok(s.runs.some((r) => r.user === "Dev"));
  assert.ok(!s.runs.some((r) => r.user === "Asha"));
});

test("requirePin enforces shelter PIN and records handoff note", () => {
  const s = structuredClone(seed);
  change(s, { op: "settings", requirePin: true });
  change(s, { op: "claim", a: 0, b: 4, n: 10, user: "Asha" });
  const id = s.runs.length - 1;
  change(s, { op: "next", id, v: s.runs[id].key });
  assert.throws(() =>
    change(s, { op: "next", id, v: s.runs[id].key, pin: "0000" }),
  );
  change(s, {
    op: "next",
    id,
    v: s.runs[id].key,
    pin: s.sites[4].pin,
    note: "Night warden signed",
  });
  assert.equal(s.runs[id].stage, 2);
  assert.equal(s.runs[id].verified, true);
  assert.equal(s.runs[id].note, "Night warden signed");
});

test("splitPlan builds multi-hub itinerary in dispatch.js", () => {
  const c = vm.createContext({});
  vm.runInContext(readFileSync("public/ops-dispatch.js", "utf8"), c);
  const stock = [
    { type: 0, n: 15, item: "Blankets" },
    { type: 0, n: 20, item: "Blankets" },
    { type: 1, n: 30, item: "Blankets", cooldownUntil: 0 },
  ];
  const r = c.splitPlan(2, stock, (i, j) => Math.abs(i - j), 50);
  assert.equal(r.total, 30);
  assert.equal(r.legs.length, 2);
  assert.deepEqual([...r.path], [1, 0, 2]);
});

test("hub-to-hub transfer moves stock on delivery and records shift", () => {
  const s = structuredClone(seed);
  const startA = s.sites[0].n;
  const startB = s.sites[3].n;
  change(s, { op: "shift", user: "Aarav Singh", status: "On route" });
  assert.equal(s.shifts["Aarav Singh"], "On route");
  change(s, { op: "transfer", a: 0, b: 3, n: 15, user: "Aarav Singh" });
  assert.equal(s.sites[0].n, startA - 15);
  assert.equal(s.sites[3].n, startB);
  const id = s.runs.length - 1;
  assert.throws(() => change(s, { op: "decline", id, v: s.runs[id].key }));
  change(s, { op: "next", id, v: s.runs[id].key });
  change(s, { op: "next", id, v: s.runs[id].key });
  assert.equal(s.sites[3].n, startB + 15);
  assert.ok(s.runs[id].deliveredAt > 0);
});

test("weather parse computes temperature drops", () => {
  const hourly = {
    time: Array.from({ length: 12 }, (_, i) => i * 3600),
    temperature_2m: [11, 10, 9, 8, 7, 6.5, 7, 8, 9, 10, 11, 12],
  };
  const parsed = parse(Array(5).fill({ hourly }), 0);
  assert.equal(parsed.lows[4], 6.5);
  assert.equal(parsed.drops[4], 4.5);
});

test("scoreShelter computes 5-factor explainable priority and Cold Wave boost", () => {
  const c = vm.createContext({});
  vm.runInContext(readFileSync("public/ops-dispatch.js", "utf8"), c);
  const site = {
    name: "Paharganj Shelter",
    n: 60,
    item: "Blankets",
    urgent: true,
    elderly: 23,
    lastDeliveryHours: 36,
    accessScore: 9,
  };
  const w = { lows: { 4: 4 } };
  const normal = c.scoreShelter(site, 4, w, false);
  const coldWave = c.scoreShelter(site, 4, w, true);
  assert.equal(normal.total, 97);
  assert.equal(normal.label, "Critical priority");
  assert.equal(coldWave.total, 100);
  assert.ok(normal.explanation.includes("Forecast low 4°C"));
  assert.equal(c.etaMinutes(11), 30);
});

test("coldWave setting toggles and delivery resets lastDeliveryHours", () => {
  const s = structuredClone(seed);
  change(s, { op: "settings", coldWave: true });
  assert.equal(s.settings.coldWave, true);
  change(s, { op: "claim", a: 0, b: 4, n: 10, user: "Asha" });
  const id = s.runs.length - 1;
  change(s, { op: "next", id, v: s.runs[id].key });
  change(s, { op: "next", id, v: s.runs[id].key });
  assert.equal(s.sites[4].lastDeliveryHours, 0);
});

test("trackingId, custody history, and damaged item reconciliation", () => {
  const s = structuredClone(seed);
  change(s, { op: "claim", a: 0, b: 4, n: 10, user: "Asha" });
  const id = s.runs.length - 1;
  assert.ok(s.runs[id].trackingId.startsWith("WR-"));
  assert.equal(s.runs[id].history.length, 1);
  change(s, { op: "next", id, v: s.runs[id].key });
  change(s, {
    op: "next",
    id,
    v: s.runs[id].key,
    damaged: 2,
    recipient: "Night Warden",
  });
  assert.equal(s.runs[id].damaged, 2);
  assert.equal(s.runs[id].deliveredQty, 8);
  assert.equal(s.runs[id].recipient, "Night Warden");
  assert.equal(s.runs[id].history.length, 3);
});

test("gps sharing, photo proof, and planTop route comparison", async () => {
  const s = structuredClone(seed);
  change(s, { op: "gps", user: "Asha", x: 28.65, y: 77.21 });
  assert.equal(s.locations.Asha.x, 28.65);
  change(s, { op: "gps", user: "Asha", off: true });
  assert.equal(s.locations.Asha, undefined);

  change(s, { op: "claim", a: 0, b: 4, n: 5, user: "Asha" });
  const id = s.runs.length - 1;
  change(s, { op: "next", id, v: s.runs[id].key });
  change(s, {
    op: "next",
    id,
    v: s.runs[id].key,
    photo: "data:image/jpeg;base64,/9j/4AAQ",
  });
  assert.ok(s.runs[id].photo.startsWith("data:image/"));

  const c = vm.createContext({});
  vm.runInContext(readFileSync("public/ops-dispatch.js", "utf8"), c);
  const top = c.planTop(
    [
      { a: 0, b: 4, n: 10, urgent: true, d: 2 },
      { a: 0, b: 7, n: 10, urgent: false, d: 3 },
      { a: 3, b: 8, n: 10, urgent: false, d: 4 },
    ],
    [{ n: 50 }, { n: 50 }, { n: 50 }, { n: 50 }],
    () => 1,
    30,
    3,
  );
  assert.ok(top.length >= 2);

  const { askCopilot } = await import("../backend/copilot.mjs");
  const ans = await askCopilot("Can we fulfil all requests with current inventory?", s);
  assert.equal(ans.source, "local");
  assert.ok(ans.reply.includes("Blankets"));
});
