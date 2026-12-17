export const ITEM_WEIGHTS = {
  Blankets: 1.5,
  Jackets: 1.0,
  "Thermal Mats": 2.0,
  "Meal Packs": 0.5,
};

export function itemWeight(item) {
  return ITEM_WEIGHTS[item] || 1;
}

const SHELTER_META = {
  4: { beds: 50, occupied: 46, pin: "4821", elderly: 23, lastDeliveryHours: 36, accessScore: 9 },
  5: { beds: 40, occupied: 38, pin: "1904", elderly: 18, lastDeliveryHours: 28, accessScore: 8 },
  6: { beds: 60, occupied: 34, pin: "7352", elderly: 12, lastDeliveryHours: 14, accessScore: 7 },
  7: { beds: 45, occupied: 28, pin: "6148", elderly: 15, lastDeliveryHours: 18, accessScore: 9 },
  8: { beds: 35, occupied: 22, pin: "9035", elderly: 9, lastDeliveryHours: 10, accessScore: 8 },
};

export const seed = {
  sites: [
    ["Karol Bagh Hub", 28.651, 77.19, 64, 0],
    ["Civil Lines Centre", 28.675, 77.224, 80, 0],
    ["Patel Nagar Hub", 28.647, 77.159, 52, 0],
    ["Mandi House Centre", 28.626, 77.233, 90, 0],
    ["Paharganj Shelter", 28.643, 77.215, 32, 1, true],
    ["Kashmere Gate Home", 28.664, 77.239, 24, 1, true],
    ["Rajendra Place Shelter", 28.638, 77.177, 40, 1, false],
    ["Daryaganj Shelter", 28.647, 77.243, 28, 1, false],
    ["Gole Market Home", 28.633, 77.203, 20, 1, false],
  ].map(([name, x, y, n, type, urgent], i) => ({
    name,
    x,
    y,
    n,
    type,
    urgent,
    item: [1, 2, 5, 6].includes(i) ? "Jackets" : "Blankets",
    v: 0,
    ...(type ? { ...SHELTER_META[i], cooldownUntil: 0, refusalReason: "" } : {}),
  })),
  runs: [
    { key: "one", trackingId: "WR-1001", a: 3, b: 7, n: 12, user: "Riya Shah", stage: 1, claimedAt: 0, history: [{ at: 0, label: "Claimed at Mandi House Centre" }, { at: 0, label: "Picked up for Daryaganj Shelter" }] },
    { key: "two", trackingId: "WR-1002", a: 0, b: 8, n: 10, user: "Kabir Rao", stage: 0, claimedAt: 0, history: [{ at: 0, label: "Claimed at Karol Bagh Hub" }] },
    { trackingId: "WR-1003", a: 1, b: 6, n: 36, user: "Neha Jain", stage: 2, claimedAt: 0, deliveredQty: 36, recipient: "Shelter Warden", history: [{ at: 0, label: "Claimed at Civil Lines Centre" }, { at: 0, label: "Picked up" }, { at: 0, label: "Delivered to Rajendra Place Shelter" }] },
  ],
  events: [],
  shifts: {},
  locations: {},
  settings: { staleMinutes: 30, requirePin: false, coldWave: false },
};

function logEvent(s, now, op, text) {
  if (!Array.isArray(s.events)) s.events = [];
  s.events.unshift({ at: now, op, text });
  if (s.events.length > 40) s.events.length = 40;
}

export function change(
  s,
  {
    op,
    a,
    b,
    n,
    user,
    id,
    v,
    urgent,
    legs,
    path,
    reason,
    pin,
    note,
    damaged,
    recipient,
    photo,
    occupied,
    staleMinutes,
    requirePin,
    coldWave,
    status,
    window: shiftWindow,
    x,
    y,
    off,
    now = Date.now(),
    _quiet = false,
  },
) {
  const r = s.runs[id],
    p = s.sites[a],
    q = s.sites[b];
  function check(ok) {
    if (!ok) throw Error("Availability changed. Review the latest quantities.");
  }
  check([a, b, id].every((i) => i === undefined || Number.isSafeInteger(i)));

  if (op === "batch" || op === "split") {
    const isBatch = op === "batch";
    check(
      Array.isArray(legs) &&
        legs.length >= 2 &&
        legs.length <= 4 &&
        (isBatch
          ? legs.length === 2 && legs[0].b !== legs[1].b
          : legs.every((l) => l.b === legs[0].b) &&
            new Set(legs.map((l) => l.a)).size === legs.length),
    );
    check(
      Array.isArray(path) &&
        path.length <= 5 &&
        new Set(path).size === path.length &&
        path.every((i) => legs.some((l) => l.a === i || l.b === i)) &&
        legs.every(
          (l) => path.includes(l.a) && path.indexOf(l.a) < path.indexOf(l.b),
        ),
    );
    const copy = structuredClone(s);
    const group = crypto.randomUUID();
    for (const leg of legs) {
      change(copy, {
        op: "claim",
        a: leg.a,
        b: leg.b,
        n: leg.n,
        user,
        now,
        _quiet: true,
      });
      Object.assign(copy.runs.at(-1), { group, path });
    }
    if (!_quiet) {
      const total = legs.reduce((sum, l) => sum + l.n, 0);
      const dests = [...new Set(legs.map((l) => copy.sites[l.b].name))].join(
        " & ",
      );
      logEvent(
        copy,
        now,
        op,
        `${user} reserved ${total} ${copy.sites[legs[0].a].item} (${isBatch ? "2-stop" : "multi-hub"} → ${dests})`,
      );
    }
    Object.assign(s, copy);
    return;
  }

  if (op === "settings") {
    if (!s.settings)
      s.settings = { staleMinutes: 30, requirePin: false, coldWave: false };
    if (staleMinutes !== undefined) {
      check(
        Number.isInteger(staleMinutes) &&
          staleMinutes >= 5 &&
          staleMinutes <= 240,
      );
      s.settings.staleMinutes = staleMinutes;
    }
    if (requirePin !== undefined) s.settings.requirePin = !!requirePin;
    if (coldWave !== undefined) s.settings.coldWave = !!coldWave;
    if (!_quiet)
      logEvent(
        s,
        now,
        "settings",
        `Cold Wave ${s.settings.coldWave ? "ON" : "OFF"} · stale ${s.settings.staleMinutes}m · PIN ${s.settings.requirePin ? "required" : "optional"}`,
      );
    return;
  }

  if (op === "gps") {
    check(typeof user === "string" && /^[\p{L} .'-]{1,40}$/u.test(user));
    if (!s.locations) s.locations = {};
    if (off) {
      delete s.locations[user];
    } else {
      check(
        Number.isFinite(x) &&
          Number.isFinite(y) &&
          x >= 28 &&
          x <= 29 &&
          y >= 76.5 &&
          y <= 78,
      );
      s.locations[user] = { x: +x.toFixed(5), y: +y.toFixed(5), at: now };
    }
    return;
  }

  if (op === "shift") {
    check(
      typeof user === "string" &&
        /^[\p{L} .'-]{1,40}$/u.test(user) &&
        ["Available", "On route", "Off shift"].includes(status),
    );
    if (!s.shifts) s.shifts = {};
    const label = shiftWindow ? `${status} (${String(shiftWindow).slice(0, 24)})` : status;
    s.shifts[user] = label;
    if (!_quiet) logEvent(s, now, "shift", `${user} is now ${label}`);
    return;
  }

  if (op === "transfer") {
    check(
      p?.type === 0 &&
        q?.type === 0 &&
        a !== b &&
        p.item === q.item &&
        Number.isInteger(n) &&
        n > 0 &&
        p.n >= n &&
        typeof user === "string" &&
        /^[\p{L} .'-]{1,40}$/u.test(user) &&
        user.trim(),
    );
    p.n -= n;
    p.v++;
    s.runs.push({
      trackingId: "WR-" + (1001 + s.runs.length),
      a,
      b,
      n,
      user,
      stage: 0,
      transfer: true,
      claimedAt: now,
      history: [{ at: now, label: `Transfer claimed (${p.name} → ${q.name})` }],
      key: crypto.randomUUID(),
    });
    if (!_quiet)
      logEvent(
        s,
        now,
        "transfer",
        `${user} started hub transfer: ${n} ${p.item} (${p.name} → ${q.name})`,
      );
    return;
  }

  if (op === "sweep") {
    const ttlMs = ((s.settings && s.settings.staleMinutes) || 30) * 60000;
    let released = 0;
    for (let i = s.runs.length - 1; i >= 0; i--) {
      const run = s.runs[i];
      if (run.stage === 0 && run.claimedAt && now - run.claimedAt >= ttlMs) {
        for (const idx of run.declined || run.transfer ? [run.a] : [run.a, run.b]) {
          s.sites[idx].n += run.n;
          s.sites[idx].v++;
        }
        s.runs.splice(i, 1);
        released++;
      }
    }
    check(released > 0);
    if (!_quiet)
      logEvent(
        s,
        now,
        "sweep",
        `Auto-released ${released} stale reservation${released > 1 ? "s" : ""}`,
      );
    return;
  }

  if (op === "clearCooldown") {
    check(p?.type === 1);
    p.cooldownUntil = 0;
    p.refusalReason = "";
    p.v++;
    if (!_quiet)
      logEvent(s, now, "clearCooldown", `Cleared cooldown for ${p.name}`);
    return;
  }

  if (op === "edit") {
    check(p && p.v === v && Number.isInteger(n) && n >= 0 && n <= 9999);
    const patch = { n, urgent: !!urgent, v: v + 1 };
    if (p.type && occupied !== undefined) {
      check(
        Number.isInteger(occupied) &&
          occupied >= 0 &&
          occupied <= (p.beds || 100),
      );
      patch.occupied = occupied;
    }
    Object.assign(p, patch);
    if (!_quiet)
      logEvent(
        s,
        now,
        "edit",
        `${p.name} updated to ${n} ${p.item}${p.urgent ? " (Urgent)" : ""}`,
      );
  } else if (op === "claim") {
    check(
      p?.type === 0 &&
        q?.type === 1 &&
        p.item === q.item &&
        !(q.cooldownUntil > now) &&
        Number.isInteger(n) &&
        n > 0 &&
        p.n >= n &&
        q.n >= n &&
        typeof user === "string" &&
        /^[\p{L} .'-]{1,40}$/u.test(user) &&
        user.trim(),
    );
    p.n -= n;
    q.n -= n;
    p.v++;
    q.v++;
    s.runs.push({
      trackingId: "WR-" + (1001 + s.runs.length),
      a,
      b,
      n,
      user,
      stage: 0,
      claimedAt: now,
      history: [{ at: now, label: `Claimed ${n} ${p.item} at ${p.name}` }],
      key: crypto.randomUUID(),
    });
    if (!_quiet)
      logEvent(
        s,
        now,
        "claim",
        `${user} claimed ${n} ${p.item} (${p.name} → ${q.name})`,
      );
  } else {
    check(r && r.stage < 2 && r.key === v);
    if (op === "next") {
      check(!r.declined);
      if (!Array.isArray(r.history)) r.history = [];
      if (r.stage === 1) {
        const target = s.sites[r.b];
        const dmg = damaged !== undefined ? Number(damaged) : 0;
        check(Number.isInteger(dmg) && dmg >= 0 && dmg <= r.n);
        if (dmg > 0) r.damaged = dmg;
        r.deliveredQty = r.n - dmg;
        if (typeof recipient === "string" && recipient.trim()) {
          check(recipient.trim().length <= 40);
          r.recipient = recipient.trim();
        }
        if (r.transfer) {
          target.n += r.deliveredQty;
          target.v++;
        } else {
          const cleanPin = typeof pin === "string" ? pin.trim() : "";
          if (s.settings?.requirePin) check(cleanPin === target.pin);
          if (cleanPin && cleanPin === target.pin) r.verified = true;
          target.lastDeliveryHours = 0;
        }
        if (typeof note === "string" && note.trim()) {
          check(note.trim().length <= 120);
          r.note = note.trim();
        }
        if (typeof photo === "string" && photo.startsWith("data:image/")) {
          check(photo.length <= 16000);
          r.photo = photo;
        }
        r.deliveredAt = now;
        r.history.push({
          at: now,
          label: `Delivered ${r.deliveredQty}/${r.n} to ${target.name}${r.verified ? " (PIN verified)" : ""}`,
        });
      } else {
        r.history.push({ at: now, label: `Picked up at ${s.sites[r.a].name}` });
      }
      r.stage++;
      if (!_quiet)
        logEvent(
          s,
          now,
          "next",
          `${r.user} ${r.stage === 1 ? "picked up" : "delivered"} ${r.n} ${s.sites[r.a].item} (${r.stage === 1 ? s.sites[r.a].name : s.sites[r.b].name})${r.verified ? " [PIN verified]" : ""}`,
        );
    } else if (op === "decline") {
      check(!r.declined && !r.transfer);
      const cleanReason =
        typeof reason === "string" && reason.trim()
          ? reason.trim().slice(0, 60)
          : "Declined at shelter";
      r.declined = true;
      r.reason = cleanReason;
      const target = s.sites[r.b];
      target.cooldownUntil = now + 30 * 60000;
      target.refusalReason = cleanReason;
      target.v++;
      if (!Array.isArray(r.history)) r.history = [];
      r.history.push({ at: now, label: `Declined at ${target.name} (${cleanReason})` });
      if (!_quiet)
        logEvent(
          s,
          now,
          "decline",
          `${target.name} declined ${r.n} ${s.sites[r.a].item} (${cleanReason})`,
        );
    } else if (op === "redirect") {
      check(
        !r.transfer &&
          q?.type === 1 &&
          q.item === s.sites[r.a].item &&
          !(q.cooldownUntil > now) &&
          b !== r.b &&
          q.n >= r.n,
      );
      q.n -= r.n;
      q.v++;
      r.previous = r.b;
      r.b = b;
      r.declined = false;
      delete r.reason;
      if (!Array.isArray(r.history)) r.history = [];
      r.history.push({ at: now, label: `Redirected to ${q.name}` });
      if (!_quiet)
        logEvent(
          s,
          now,
          "redirect",
          `${r.user} redirected ${r.n} ${s.sites[r.a].item} → ${q.name}`,
        );
    } else if (op === "cancel" && r.stage === 0) {
      for (const i of r.declined || r.transfer ? [r.a] : [r.a, r.b]) {
        s.sites[i].n += r.n;
        s.sites[i].v++;
      }
      if (!_quiet)
        logEvent(
          s,
          now,
          "cancel",
          `${r.user} released ${r.n} ${s.sites[r.a].item} (${s.sites[r.a].name})`,
        );
      s.runs.splice(id, 1);
    } else check(false);
    r.key = crypto.randomUUID();
  }
}

export function room(key) {
  if (!key) return "main";
  if (!/^[0-9a-f-]{36}$/.test(key)) throw Error("Invalid room");
  return key;
}
