let weather = null;
let previewPath = null;
const ITEM_WEIGHTS = {
  Blankets: 1.5,
  Jackets: 1.0,
  "Thermal Mats": 2.0,
  "Meal Packs": 0.5,
};
function itemWeight(item) {
  return ITEM_WEIGHTS[item] || 1;
}
function etaMinutes(km) {
  return Math.max(4, Math.round((km / 22) * 60));
}
function scoreShelter(site, idx, weatherObj = weather, coldWave = false) {
  const temp =
    weatherObj && weatherObj.lows && weatherObj.lows[idx] !== undefined
      ? weatherObj.lows[idx]
      : null;
  const tempScore =
    temp !== null
      ? Math.max(0, Math.min(30, Math.round(((16 - temp) / 12) * 30)))
      : site.urgent
        ? 18
        : 9;
  const demandScore = Math.min(
    25,
    Math.round((site.n / 60) * 25) + (site.urgent ? 5 : 0),
  );
  const vulnScore = Math.min(
    20,
    Math.round(((site.elderly || 10) / 25) * 20),
  );
  const timeScore = Math.min(
    15,
    Math.round(((site.lastDeliveryHours ?? 12) / 36) * 15),
  );
  const accessScore = Math.min(
    10,
    Math.round(((site.accessScore ?? 8) / 10) * 10),
  );
  let total = tempScore + demandScore + vulnScore + timeScore + accessScore;
  if (coldWave && ((temp !== null && temp <= 8) || site.urgent)) {
    total = Math.min(100, total + 10);
  }
  const label =
    total >= 75
      ? "Critical priority"
      : total >= 50
        ? "High priority"
        : "Standard priority";
  const reasonParts = [
    temp !== null ? "Forecast low " + temp + "°C" : "Forecast pending",
    site.n + " " + site.item.toLowerCase() + " needed",
    (site.elderly || 10) + " vulnerable residents",
    (site.lastDeliveryHours ?? 12) + "h since last delivery",
  ];
  return {
    total,
    label,
    factors: {
      temp: tempScore,
      demand: demandScore,
      vulnerable: vulnScore,
      recency: timeScore,
      access: accessScore,
    },
    explanation: reasonParts.join(" · "),
  };
}
function cold(id) {
  return weather && weather.lows[id] <= 10 ? 11 - weather.lows[id] : 0;
}
function compare(x, y) {
  return (
    Number(y.urgent) - Number(x.urgent) || cold(y.b) - cold(x.b) || x.d - y.d
  );
}
function planTop(matches, stock, dist, capacity, limit = 3) {
  const candidates = [];
  for (const x of matches)
    for (const y of matches) {
      if (x.b === y.b || compare(x, y) > 0) continue;
      const first = Math.min(x.n, capacity);
      const second = Math.min(
        y.n,
        capacity - first,
        stock[y.a].n - (x.a === y.a ? first : 0),
      );
      if (second < 1) continue;
      const legs = [
        { a: x.a, b: x.b, n: first },
        { a: y.a, b: y.b, n: second },
      ];
      let bestForPair;
      for (const stops of [
        [x.a, y.a, x.b, y.b],
        [y.a, x.a, x.b, y.b],
        [x.a, x.b, y.a, y.b],
      ]) {
        const path = stops.filter((v, i) => v !== stops[i - 1]);
        const km = path
          .slice(1)
          .reduce((sum, id, i) => sum + dist(path[i], id), 0);
        const score = [
          +!!x.urgent + +!!y.urgent,
          cold(x.b) + cold(y.b),
          first + second,
          -km,
        ];
        const diff = bestForPair
          ? score.findIndex((v, i) => v !== bestForPair.score[i])
          : -1;
        if (
          !bestForPair ||
          (diff >= 0 && score[diff] > bestForPair.score[diff])
        )
          bestForPair = { path, legs, km, score };
      }
      if (bestForPair) candidates.push(bestForPair);
    }
  candidates.sort((a, b) => {
    for (let i = 0; i < a.score.length; i++) {
      if (b.score[i] !== a.score[i]) return b.score[i] - a.score[i];
    }
    return 0;
  });
  return candidates.slice(0, limit);
}
function plan(matches, stock, dist, capacity) {
  return planTop(matches, stock, dist, capacity, 1)[0];
}
function splitPlan(b, stock, dist, capacity) {
  const shelter = stock[b];
  if (!shelter || !shelter.type || !shelter.n || shelter.cooldownUntil > Date.now())
    return null;
  const hubs = stock
    .map((s, a) => ({ a, n: s.n, d: dist(a, b), s }))
    .filter((h) => !h.s.type && h.n > 0 && h.s.item === shelter.item)
    .sort((x, y) => x.d - y.d);
  if (hubs.length < 2) return null;
  let rem = Math.min(shelter.n, capacity);
  const legs = [];
  for (const h of hubs) {
    if (rem <= 0 || legs.length >= 4) break;
    const take = Math.min(h.n, rem);
    if (take > 0) {
      legs.push({ a: h.a, b, n: take });
      rem -= take;
    }
  }
  if (legs.length < 2) return null;
  const path = [...legs.map((l) => l.a), b];
  const km = path.slice(1).reduce((sum, id, i) => sum + dist(path[i], id), 0);
  const total = legs.reduce((s, l) => s + l.n, 0);
  return { legs, path, km, total };
}
function mapsLink(stops) {
  if (!stops || stops.length < 2) return "";
  const coord = (i) => sites[i].x + "," + sites[i].y;
  const origin = coord(stops[0]);
  const dest = coord(stops[stops.length - 1]);
  const wp = stops.slice(1, -1).map(coord).join("|");
  return (
    "https://www.google.com/maps/dir/?api=1&origin=" +
    encodeURIComponent(origin) +
    "&destination=" +
    encodeURIComponent(dest) +
    (wp ? "&waypoints=" + encodeURIComponent(wp) : "")
  );
}
function coldSnapInfo() {
  if (!weather) return null;
  const coldIds = sites
    .map((s, i) => (s.type && s.n > 0 && weather.lows[i] <= 8 ? i : -1))
    .filter((i) => i >= 0);
  const surgeIds = sites
    .map((s, i) =>
      s.type && s.n > 0 && weather.drops && weather.drops[i] >= 3 ? i : -1,
    )
    .filter((i) => i >= 0);
  if (!coldIds.length && !surgeIds.length) return null;
  const minTemp = coldIds.length
    ? Math.min(...coldIds.map((i) => weather.lows[i]))
    : Math.min(...Object.values(weather.lows));
  const surplus = sites
    .filter((s) => !s.type && s.n >= 50)
    .sort((a, b) => b.n - a.n)[0];
  return { coldIds, surgeIds, minTemp, surplus };
}
function rebalanceCandidate() {
  for (let a = 0; a < sites.length; a++) {
    if (sites[a].type || sites[a].n < 50) continue;
    for (let b = 0; b < sites.length; b++) {
      if (a !== b && !sites[b].type && sites[b].item === sites[a].item && sites[b].n <= 55)
        return { a, b, n: Math.min(20, Math.floor(sites[a].n / 2)) };
    }
  }
  return null;
}
function vehiclePresets(inputId, onPick) {
  return (
    '<div class="presets">' +
    [
      ["2-Wheeler · 20 kg", 13],
      ["Hatchback · 60 kg", 40],
      ["Van · 150 kg", 100],
    ]
      .map(
        ([label, cap]) =>
          '<button type=button onclick="document.querySelector(\'#' +
          inputId +
          "').value=" +
          cap +
          ";document.querySelector('#" +
          inputId +
          "').dispatchEvent(new Event('input'))\">" +
          label +
          "</button>",
      )
      .join("") +
    "</div>"
  );
}
function dispatchBar() {
  const bar = $("#dispatch");
  bar.hidden = demo || page > 1;
  if (bar.hidden) return;
  const time =
    weather &&
    new Date(weather.at).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
    });
  const snap = coldSnapInfo();
  const rebal = rebalanceCandidate();
  bar.innerHTML =
    "<div>" +
    icon(snap ? "triangle-alert" : "cloud-snow") +
    "<div><b>" +
    (weather
      ? (snap ? "Cold-snap / surge alert · " : "Delhi · ") +
        "12-hour low " +
        Math.min(...Object.values(weather.lows)) +
        "°C"
      : "Forecast unavailable") +
    "</b><div>" +
    (weather
      ? (snap
          ? (snap.coldIds.length
              ? snap.coldIds.map((i) => sites[i].name).join(", ") + " ≤ 8°C"
              : "") +
            (snap.surgeIds.length
              ? (snap.coldIds.length ? " · " : "") +
                "Surge risk (≥3°C drop): " +
                snap.surgeIds.map((i) => sites[i].name).join(", ")
              : "") +
            (snap.surplus
              ? " · Stage from " + snap.surplus.name + " (" + snap.surplus.n + ")"
              : "") +
            " · "
          : "Urgent first, then colder sites at 10°C or below · ") +
        '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · ' +
        time +
        " IST"
      : "Using urgency and distance only") +
    "</div></div></div>" +
    '<div class="dispatch-actions">' +
    btn(icon("route") + "Plan two deliveries", "planner()") +
    (sites.some((s, i) => s.type && s.n > 0 && splitPlan(i, sites, (x, y) => map.distance(loc(x), loc(y)) / 1000, 9999))
      ? btn(icon("git-branch") + "Multi-hub split", "splitPlanner()")
      : "") +
    (rebal ? btn(icon("arrow-left-right") + "Stage transfer", "transferPlanner()") : "") +
    "</div>";
  bar.classList.toggle("cold-alert", !!snap);
}
function planner() {
  let route,
    routes = [],
    pickedIdx = 0;
  modal(
    "Plan two deliveries",
    "Vehicle presets" +
      vehiclePresets("capacity") +
      "Vehicle capacity in items<input type=number id=capacity value=60 min=2 max=9999 required><div id=cmp-table></div><div id=itinerary></div>",
    "Reserve both for " + user,
    () => {
      if (route)
        send({ op: "batch", legs: route.legs, path: route.path, user }, 2);
    },
  );
  function showSelected() {
    route = routes[pickedIdx] || null;
    previewPath = route ? route.path : null;
    if (!page) draw();
    form.querySelector(".primary").disabled = !route;
    const totalKg = route
      ? route.legs.reduce((s, l) => s + l.n * itemWeight(sites[l.a].item), 0)
      : 0;
    $("#cmp-table").innerHTML =
      routes.length > 1
        ? '<table class="cmp"><tr><th>Route</th><th>Items</th><th>Dist / ETA</th><th>Urgent</th></tr>' +
          routes
            .map(
              (r, idx) =>
                '<tr class="' +
                (idx === pickedIdx ? "sel" : "") +
                '" onclick="window._pickRoute(' +
                idx +
                ')"><td>' +
                r.legs.map((l) => sites[l.b].name.split(" ")[0]).join(" + ") +
                "</td><td>" +
                r.score[2] +
                "</td><td>" +
                r.km.toFixed(1) +
                "km · " +
                etaMinutes(r.km) +
                "m</td><td>" +
                r.score[0] +
                "/2</td></tr>",
            )
            .join("") +
          "</table>"
        : "";
    $("#itinerary").innerHTML = route
      ? "<b>" +
        route.score[2] +
        " items (" +
        totalKg.toFixed(1) +
        " kg) · " +
        route.km.toFixed(1) +
        " km (~" +
        etaMinutes(route.km) +
        " min ETA)</b><ol>" +
        route.path
          .map(
            (i) =>
              "<li>" +
              sites[i].name +
              "<br><span>" +
              (sites[i].type ? "Deliver " : "Collect ") +
              route.legs
                .filter((l) => l.a === i || l.b === i)
                .reduce((s, l) => s + l.n, 0) +
              " " +
              sites[i].item +
              "</span></li>",
          )
          .join("") +
        '</ol><p><a class="ext-link" href="' +
        mapsLink(route.path) +
        '" target="_blank" rel="noopener">Open route in Google Maps ↗</a></p><p>Prioritises urgent requests, cold risk, then quantity and shorter distance. Travel to the first pickup is excluded.</p>'
      : "<p>Increase capacity or claim a single pickup. The first request is filled before adding another.</p>";
  }
  window._pickRoute = (idx) => {
    pickedIdx = idx;
    showSelected();
  };
  function update() {
    const cap = $("#capacity");
    routes = cap.validity.valid
      ? planTop(
          pairs,
          sites,
          (i, j) => map.distance(loc(i), loc(j)) / 1000,
          +cap.value,
          3,
        )
      : [];
    pickedIdx = 0;
    showSelected();
  }
  $("#capacity").oninput = update;
  update();
}
function splitPlanner(defaultB) {
  const candidates = sites
    .map((s, i) => ({ s, i }))
    .filter(
      ({ i }) =>
        splitPlan(i, sites, (x, y) => map.distance(loc(x), loc(y)) / 1000, 9999),
    );
  if (!candidates.length) return notify("No shelters currently need a multi-hub split.");
  let route;
  modal(
    "Multi-hub split",
    "Target shelter<select id=split-target>" +
      candidates
        .map(
          ({ s, i }) =>
            "<option value=" +
            i +
            (i === defaultB ? " selected" : "") +
            ">" +
            s.name +
            " (" +
            s.n +
            " " +
            s.item +
            " needed)</option>",
        )
        .join("") +
      "</select>Vehicle presets" +
      vehiclePresets("split-cap") +
      "Vehicle capacity in items<input type=number id=split-cap value=80 min=2 max=9999 required><div id=split-itinerary></div>",
    "Reserve split pickup for " + user,
    () => {
      if (route)
        send({ op: "split", legs: route.legs, path: route.path, user }, 2);
    },
  );
  function update() {
    const b = +$("#split-target").value;
    const cap = $("#split-cap");
    route =
      cap.validity.valid &&
      splitPlan(
        b,
        sites,
        (i, j) => map.distance(loc(i), loc(j)) / 1000,
        +cap.value,
      );
    previewPath = route ? route.path : null;
    if (!page) draw();
    form.querySelector(".primary").disabled = !route;
    const totalKg = route
      ? route.total * itemWeight(sites[b].item)
      : 0;
    $("#split-itinerary").innerHTML = route
      ? "<b>" +
        route.total +
        " " +
        sites[b].item +
        " (" +
        totalKg.toFixed(1) +
        " kg) · " +
        route.km.toFixed(1) +
        " km (~" +
        etaMinutes(route.km) +
        " min ETA)</b><ol>" +
        route.legs
          .map(
            (l) =>
              "<li>" +
              sites[l.a].name +
              "<br><span>Collect " +
              l.n +
              " " +
              sites[l.a].item +
              "</span></li>",
          )
          .join("") +
        "<li>" +
        sites[b].name +
        "<br><span>Deliver " +
        route.total +
        " " +
        sites[b].item +
        '</span></li></ol><p><a class="ext-link" href="' +
        mapsLink(route.path) +
        '" target="_blank" rel="noopener">Open route in Google Maps ↗</a></p>'
      : "<p>Increase capacity or select another shelter.</p>";
  }
  $("#split-target").onchange = update;
  $("#split-cap").oninput = update;
  update();
}
function transferPlanner() {
  const hubs = sites
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !s.type && s.n > 0);
  const cand = rebalanceCandidate() || { a: hubs[0]?.i, b: hubs[1]?.i, n: 10 };
  modal(
    "Stage hub-to-hub transfer",
    "From hub<select id=tr-a>" +
      hubs
        .map(
          ({ s, i }) =>
            "<option value=" +
            i +
            (i === cand.a ? " selected" : "") +
            ">" +
            s.name +
            " (" +
            s.n +
            " " +
            s.item +
            ")</option>",
        )
        .join("") +
      "</select>To hub<select id=tr-b>" +
      hubs
        .map(
          ({ s, i }) =>
            "<option value=" +
            i +
            (i === cand.b ? " selected" : "") +
            ">" +
            s.name +
            " (" +
            s.n +
            " " +
            s.item +
            ")</option>",
        )
        .join("") +
      "</select>Quantity<input id=tr-n type=number min=1 max=9999 value=" +
      cand.n +
      " required><p id=tr-msg></p>",
    "Start transfer for " + user,
    () =>
      send(
        {
          op: "transfer",
          a: +$("#tr-a").value,
          b: +$("#tr-b").value,
          n: +$("#tr-n").value,
          user,
        },
        2,
      ),
  );
  function validate() {
    const a = +$("#tr-a").value,
      b = +$("#tr-b").value,
      n = +$("#tr-n").value;
    const ok =
      a !== b &&
      sites[a].item === sites[b].item &&
      n >= 1 &&
      n <= sites[a].n;
    form.querySelector(".primary").disabled = !ok;
    $("#tr-msg").textContent = ok
      ? "Moves " +
        n +
        " " +
        sites[a].item +
        " (" +
        (n * itemWeight(sites[a].item)).toFixed(1) +
        " kg) to " +
        sites[b].name +
        " upon delivery."
      : "Select two different hubs with the same item and enough stock.";
    previewPath = ok ? [a, b] : null;
    if (!page) draw();
  }
  $("#tr-a").onchange = validate;
  $("#tr-b").onchange = validate;
  $("#tr-n").oninput = validate;
  validate();
}
async function refreshWeather() {
  try {
    weather = await (await fetch("/weather")).json();
  } catch {
    weather = null;
  }
  if (sites.length && !demo && !box.open) render();
}
function showRoutes() {
  const active = runs.filter((r) => r.group && r.user === user && r.stage < 2);
  for (const group of new Set(active.map((r) => r.group))) {
    const jobs = active.filter((r) => r.group === group);
    const stops = jobs[0].path.filter((i) =>
      jobs.some((r) => (r.stage === 0 && r.a === i) || r.b === i),
    );
    for (const r of jobs) if (!stops.includes(r.b)) stops.push(r.b);
    const line = jobs.some((r) => r.declined)
      ? "Delivery paused · Redirect the declined load before continuing."
      : stops.map((i) => sites[i].name).join(" → ") +
        (stops.length >= 2
          ? ' · <a class="ext-link" href="' +
            mapsLink(stops) +
            '" target="_blank" rel="noopener">Open in Maps ↗</a>'
          : "");
    $("#list").insertAdjacentHTML(
      "afterbegin",
      "<article class=entry><b>Remaining stops</b><p>" +
        line +
        "</p></article>",
    );
  }
}

function openCopilot() {
  let pendingAction = null;
  modal(
    "WarmRoute Copilot",
    "<p>Ask about live inventory, shelter priorities, motorcycle routing, or 4°C scenarios.</p>" +
      '<div class="presets">' +
      [
        "Which shelters need blankets most urgently tonight?",
        "Can we fulfil all requests with current inventory?",
        "Plan deliveries for 3 motorcycles",
        "Generate tonight's operations summary",
        "अगर तापमान 4°C तक गिर जाए तो क्या होगा?",
      ]
        .map(
          (q) =>
            '<button type=button class="cp-q" data-q="' +
            q.replace(/"/g, "&quot;") +
            '">' +
            q +
            "</button>",
        )
        .join("") +
      "</div>" +
      '<input id=cp-in placeholder="Ask WarmRoute Copilot...">' +
      '<div id=cp-out class="copilot-log"></div>' +
      '<div id=cp-confirm hidden><button type=button id=cp-exec class="primary"></button></div>',
    "Ask Copilot",
    () => ask($("#cp-in").value),
  );
  function ask(q) {
    const text = (q || "").trim();
    if (!text) return;
    $("#cp-in").value = text;
    pendingAction = null;
    $("#cp-confirm").hidden = true;
    const low = text.toLowerCase();
    const shelters = sites
      .map((s, i) => ({
        s,
        i,
        pr: s.type ? scoreShelter(s, i, weather, settings?.coldWave) : null,
      }))
      .filter((x) => x.s.type && x.s.n > 0)
      .sort((a, b) => b.pr.total - a.pr.total);
    let reply = "";
    if (low.includes("4°c") || low.includes("तापमान")) {
      const simW = {
        lows: Object.fromEntries(sites.map((_, i) => [i, 4])),
      };
      const simTop = sites
        .map((s, i) => ({ s, pr: s.type ? scoreShelter(s, i, simW, true) : null }))
        .filter((x) => x.s.type && x.s.n > 0)
        .sort((a, b) => b.pr.total - a.pr.total)
        .slice(0, 3);
      reply =
        "यदि तापमान 4°C तक गिरता है (Cold Wave Mode सक्रिय होने पर), तो शीर्ष प्राथमिकता वाले आश्रय होंगे:\n" +
        simTop
          .map((x) => `• ${x.s.name}: ${x.pr.total}/100 (${x.s.n} ${x.s.item})`)
          .join("\n") +
        "\n\nConfirm below to activate Cold Wave Mode now.";
      pendingAction = {
        label: "Confirm: Activate Cold Wave Mode",
        run: () => send({ op: "settings", coldWave: true }),
      };
    } else if (low.includes("motorcycle") || low.includes("3 ") || low.includes("three")) {
      const motoLegs = pairs
        .filter((_, idx) => pairs.findIndex((p) => p.b === pairs[idx].b) === idx)
        .slice(0, 3)
        .map((p) => ({ a: p.a, b: p.b, n: Math.min(p.n, 13) }));
      reply = motoLegs.length
        ? "Recommended 3-motorcycle dispatch (20 kg / 13 items max each):\n" +
          motoLegs
            .map(
              (l, idx) =>
                `${idx + 1}. ${sites[l.a].name} → ${sites[l.b].name}: ${l.n} ${sites[l.a].item}`,
            )
            .join("\n")
        : "No open pairs available for motorcycle dispatch.";
      if (motoLegs.length) {
        pendingAction = {
          label: "Confirm: Reserve first motorcycle leg (" + motoLegs[0].n + " items)",
          run: () => send({ op: "claim", ...motoLegs[0], user }, 2),
        };
      }
    } else if (low.includes("fulfil") || low.includes("inventory") || low.includes("current")) {
      const items = [...new Set(sites.map((s) => s.item))];
      reply = items
        .map((it) => {
          const sup = sites.filter((s) => !s.type && s.item === it).reduce((a, b) => a + b.n, 0);
          const dem = sites.filter((s) => s.type && s.item === it).reduce((a, b) => a + b.n, 0);
          return `• ${it}: ${sup} available vs ${dem} needed (${sup >= dem ? "Sufficient, +" + (sup - dem) : "Shortage of " + (dem - sup)})`;
        })
        .join("\n");
    } else if (low.includes("summary") || low.includes("tonight")) {
      const avail = sites.filter((s) => !s.type).reduce((a, b) => a + b.n, 0);
      const need = sites.filter((s) => s.type).reduce((a, b) => a + b.n, 0);
      const active = runs.filter((r) => r.stage < 2).length;
      const done = runs.filter((r) => r.stage === 2).reduce((a, b) => a + (b.deliveredQty ?? b.n), 0);
      reply =
        `Tonight's Operations Summary:\n` +
        `• Stock available: ${avail} items | Open demand: ${need} items\n` +
        `• Active runs: ${active} | Delivered: ${done} items\n` +
        `• Top priority: ${shelters[0] ? shelters[0].s.name + " (" + shelters[0].pr.total + "/100)" : "All shelters covered"}`;
    } else {
      const blankets = shelters.filter((x) => x.s.item === "Blankets");
      const list = (blankets.length ? blankets : shelters).slice(0, 3);
      reply = list.length
        ? "Highest-priority shelters right now:\n" +
          list
            .map(
              (x) =>
                `• ${x.s.name} — ${x.pr.label} (${x.pr.total}/100)\n  ${x.pr.explanation}`,
            )
            .join("\n")
        : "All shelter requests are currently fulfilled.";
    }
    $("#cp-out").textContent = reply;
    if (pendingAction && !demo) {
      $("#cp-confirm").hidden = false;
      $("#cp-exec").textContent = pendingAction.label;
      $("#cp-exec").onclick = () => pendingAction.run();
    }
    fetch("/copilot", {
      method: "POST",
      headers: activeRoom ? { "x-demo": activeRoom } : {},
      body: JSON.stringify({ prompt: text }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.source === "bedrock" && d.reply && $("#cp-out"))
          $("#cp-out").textContent = d.reply + "\n\n(Powered by Amazon Bedrock)";
      })
      .catch(() => {});
  }
  form.querySelectorAll(".cp-q").forEach((b) => {
    b.onclick = () => ask(b.dataset.q);
  });
  ask("Which shelters need blankets most urgently tonight?");
}
