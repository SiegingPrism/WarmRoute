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
  })),
  runs: [
    { key: "one", a: 3, b: 7, n: 12, user: "Riya Shah", stage: 1 },
    { key: "two", a: 0, b: 8, n: 10, user: "Kabir Rao", stage: 0 },
    { a: 1, b: 6, n: 36, user: "Neha Jain", stage: 2 },
  ],
};
function apply(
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
    actor,
    name,
    item,
    x,
    y,
    code,
  },
) {
  const r = s.runs[id],
    p = s.sites[a],
    q = s.sites[b];
  function check(ok) {
    if (!ok) throw Error("Availability changed. Review the latest quantities.");
  }
  check([a, b, id].every((i) => i === undefined || Number.isSafeInteger(i)));
  // Demo personas are self-selected. These checks prevent workflow mistakes only.
  if (actor && actor.role !== "coordinator") {
    if (actor.role === "volunteer") {
      check(
        ["claim", "batch"].includes(op)
          ? user === actor.name
          : ["cancel", "next", "redirect", "return"].includes(op) &&
              r?.user === actor.name &&
              (op !== "redirect" || r.declined),
      );
    } else {
      check(
        ["hub", "shelter"].includes(actor.role) &&
          s.sites[actor.facility]?.type === Number(actor.role === "shelter"),
      );
      check(
        (["edit", "donate"].includes(op) && a === actor.facility) ||
          (["decline", "receive"].includes(op) &&
            actor.role === "shelter" &&
            r?.b === actor.facility),
      );
    }
  }
  if (op === "donate") {
    check(
      p?.type === 0 &&
        Number.isInteger(n) &&
        n > 0 &&
        p.n + n <= 9999 &&
        v === p.v,
    );
    p.n += n;
    p.v++;
    return;
  }
  if (op === "register") {
    check(
      typeof name === "string" &&
        /^[\p{L}\p{M}0-9 .'-]{2,55}$/u.test(name) &&
        name === name.trim() &&
        !s.sites.some((t) => t.name.toLowerCase() === name.toLowerCase()),
    );
    check(
      Number.isFinite(x) &&
        Number.isFinite(y) &&
        x >= 28.4 &&
        x <= 28.9 &&
        y >= 76.8 &&
        y <= 77.4,
    );
    check(
      ["Jackets", "Blankets"].includes(item) &&
        Number.isInteger(n) &&
        n > 0 &&
        n <= 9999,
    );
    s.sites.push({ name, x, y, n, type: 1, item, urgent: !!urgent, v: 0 });
    return;
  }
  if (op === "batch") {
    check(Array.isArray(legs) && legs.length === 2 && legs[0].b !== legs[1].b);
    check(
      Array.isArray(path) &&
        path.length <= 4 &&
        new Set(path).size === path.length &&
        path.every((i) => legs.some((l) => l.a === i || l.b === i)) &&
        legs.every(
          (l) => path.includes(l.a) && path.indexOf(l.a) < path.indexOf(l.b),
        ),
    );
    const copy = structuredClone(s);
    const group = crypto.randomUUID();
    for (const { a, b, n } of legs) {
      apply(copy, { op: "claim", a, b, n, user });
      Object.assign(copy.runs.at(-1), { group, path });
    }
    Object.assign(s, copy);
    return;
  }
  if (op === "edit") {
    check(p && p.v === v && Number.isInteger(n) && n >= 0 && n <= 9999);
    Object.assign(p, { n, urgent: !!urgent, v: v + 1 });
  } else if (op === "claim") {
    check(
      p?.type === 0 &&
        q?.type === 1 &&
        p.item === q.item &&
        Number.isInteger(n) &&
        n > 0 &&
        p.n >= n &&
        q.n >= n &&
        typeof user === "string" &&
        /^[\p{L}\p{M} .'-]{1,40}$/u.test(user) &&
        user.trim(),
    );
    p.n -= n;
    q.n -= n;
    p.v++;
    q.v++;
    s.runs.push({
      a,
      b,
      n,
      user,
      expiresAt: Date.now() + HOLD_MS,
      stage: 0,
      key: crypto.randomUUID(),
    });
  } else {
    check(
      r &&
        r.stage < 2 &&
        r.key === v &&
        !(r.stage === 0 && r.expiresAt <= Date.now()),
    );
    if (op === "receive") {
      check(
        r.stage === 1 &&
          !r.declined &&
          actor?.role === "shelter" &&
          actor.facility === r.b &&
          code === receipt(r),
      );
      const accepted = n === undefined ? r.n : n;
      check(Number.isInteger(accepted) && accepted > 0 && accepted <= r.n);
      if (accepted < r.n) {
        // The unaccepted balance never returns to warehouse stock until physically returned.
        s.runs.push({
          ...r,
          n: r.n - accepted,
          declined: true,
          key: crypto.randomUUID(),
        });
        r.n = accepted;
      }
      r.stage = 2;
      r.verified = true;
      r.finishedAt = Date.now();
    } else if (op === "next") {
      check(!r.declined);
      r.stage++;
      if (r.stage === 2) r.finishedAt = Date.now();
      else r.pickedAt = Date.now();
      delete r.expiresAt;
    } else if (op === "decline") {
      check(!r.declined);
      r.declined = true;
    } else if (op === "return") {
      check(r.stage === 1 && r.declined);
      const hub = s.sites[r.a];
      hub.n += r.n;
      hub.v++;
      s.runs.splice(id, 1);
    } else if (op === "redirect") {
      const moved = n === undefined ? r.n : n;
      check(Number.isInteger(moved) && moved > 0 && moved <= r.n);
      check(moved === r.n || r.declined);
      check(
        q?.type === 1 &&
          q.item === s.sites[r.a].item &&
          b !== r.b &&
          q.n >= moved,
      );
      if (moved < r.n) {
        s.runs.push({ ...r, n: r.n - moved, key: crypto.randomUUID() });
        r.n = moved;
      }
      q.n -= r.n;
      q.v++;
      r.previous = r.b;
      r.b = b;
      r.declined = false;
    } else if (op === "cancel" && r.stage === 0) {
      for (const i of r.declined ? [r.a] : [r.a, r.b]) {
        s.sites[i].n += r.n;
        s.sites[i].v++;
      }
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

function receipt(r) {
  return r.key.replaceAll("-", "").slice(0, 8).toUpperCase();
}
export function change(s, request) {
  const { op, a, b, id, n, legs } = request;
  const current = s.runs[id];
  const before = current?.stage;
  const priorQuantity = current?.n;
  apply(s, request);
  const event = {
    uid: crypto.randomUUID(),
    at: Date.now(),
    op: op === "next" ? (before === 0 ? "pickup" : "delivery") : op,
  };
  if (op === "return") {
    event.n = priorQuantity;
    event.site = s.sites[current.a].name;
    event.item = s.sites[current.a].item;
  } else if (op === "batch") {
    event.n = legs[0].n + legs[1].n;
    event.site = legs.map((l) => s.sites[l.b].name).join(" + ");
  } else {
    const site =
      op === "register" ? s.sites.at(-1) : s.sites[current?.b ?? b ?? a];
    event.n = current?.n ?? n;
    event.site = site.name;
    event.item = site.item;
  }
  if (["receive", "redirect"].includes(op) && priorQuantity > current.n) {
    event.remaining = priorQuantity - current.n;
    s.events = [
      {
        uid: crypto.randomUUID(),
        at: event.at,
        op: "decline",
        site: s.sites[s.runs.at(-1).b].name,
        n: event.remaining,
        item: event.item,
      },
      ...(s.events || []),
    ];
  }
  s.events = [event, ...(s.events || [])].slice(0, 100);
}

export const HOLD_MS = 30 * 60 * 1000;
// Upgrade legacy claims at their first persisted read. Only uncollected loads can expire.
export function recover(s, now = Date.now()) {
  let changed = false;
  for (let id = s.runs.length - 1; id >= 0; id--) {
    const r = s.runs[id];
    if (r.stage !== 0) continue;
    if (!r.expiresAt) {
      r.expiresAt = now + HOLD_MS;
      changed = true;
      continue;
    }
    if (r.expiresAt > now) continue;
    for (const i of r.declined ? [r.a] : [r.a, r.b]) {
      s.sites[i].n += r.n;
      s.sites[i].v++;
    }
    s.runs.splice(id, 1);
    s.events = [
      {
        uid: crypto.randomUUID(),
        at: now,
        op: "expired",
        n: r.n,
        site: s.sites[r.a].name,
        item: s.sites[r.a].item,
      },
      ...(s.events || []),
    ].slice(0, 100);
    changed = true;
  }
  return changed;
}
