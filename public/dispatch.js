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
function cold(id) {
  return weather && weather.lows[id] <= 10 ? 11 - weather.lows[id] : 0;
}
function compare(x, y) {
  return (
    Number(y.urgent) - Number(x.urgent) || cold(y.b) - cold(x.b) || x.d - y.d
  );
}
function plan(matches, stock, dist, capacity) {
  let best;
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
        const diff = best ? score.findIndex((v, i) => v !== best.score[i]) : -1;
        if (!best || (diff >= 0 && score[diff] > best.score[diff]))
          best = { path, legs, km, score };
      }
    }
  return best;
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
  let route;
  modal(
    "Plan two deliveries",
    "Vehicle presets" +
      vehiclePresets("capacity") +
      "Vehicle capacity in items<input type=number id=capacity value=60 min=2 max=9999 required><div id=itinerary></div>",
    "Reserve both for " + user,
    () => {
      if (route)
        send({ op: "batch", legs: route.legs, path: route.path, user }, 2);
    },
  );
  function update() {
    const cap = $("#capacity");
    route =
      cap.validity.valid &&
      plan(
        pairs,
        sites,
        (i, j) => map.distance(loc(i), loc(j)) / 1000,
        +cap.value,
      );
    previewPath = route ? route.path : null;
    if (!page) draw();
    form.querySelector(".primary").disabled = !route;
    const totalKg = route
      ? route.legs.reduce((s, l) => s + l.n * itemWeight(sites[l.a].item), 0)
      : 0;
    $("#itinerary").innerHTML = route
      ? "<b>" +
        route.score[2] +
        " items (" +
        totalKg.toFixed(1) +
        " kg) · " +
        route.km.toFixed(1) +
        " km straight-line</b><ol>" +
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
        " km</b><ol>" +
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
