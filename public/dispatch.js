let weather = null;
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
  bar.innerHTML =
    "<div>" +
    icon("cloud-snow") +
    "<div><b>" +
    (weather
      ? "Delhi · 12-hour low " + Math.min(...Object.values(weather.lows)) + "°C"
      : "Forecast unavailable") +
    "</b><div>" +
    (weather
      ? 'Urgent first, then colder sites at 10°C or below · <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · ' +
        time +
        " IST"
      : "Using urgency and distance only") +
    "</div></div></div>" +
    btn(icon("route") + "Plan two deliveries", "planner()");
}
function planner() {
  let route;
  modal(
    "Plan two deliveries",
    "<p>Collect within 30 minutes or the reservation will be released.</p>Vehicle capacity in items<input type=number id=capacity value=60 min=2 max=9999 required><div id=itinerary></div>",
    "Reserve both for " + user,
    () => {
      if (route)
        send({ op: "batch", legs: route.legs, path: route.path, user }, 2);
    },
  );
  function update() {
    const cap = $("#capacity");
    route = cap.validity.valid && plan(pairs, sites, distance, +cap.value);
    form.querySelector(".primary").disabled = !route;
    $("#itinerary").innerHTML = route
      ? "<b>" +
        route.score[2] +
        " items · " +
        route.km.toFixed(1) +
        travel(route.path) +
        '</b><div id="journey"></div><ol>' +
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
        "</ol>" +
        directions(route.path) +
        "<p>Prioritises urgent requests, cold risk, then quantity and shorter distance. Travel to the first pickup is excluded.</p>"
      : "<p>Increase capacity or claim a single pickup. The first request is filled before adding another.</p>";
    journey(route?.path);
  }
  $("#capacity").oninput = update;
  update();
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
      : stops.map((i) => sites[i].name).join(" → ");
    $("#list").insertAdjacentHTML(
      "afterbegin",
      "<article class=entry><b>Remaining stops</b><p>" +
        line +
        "</p>" +
        (jobs.some((r) => r.declined) ? "" : directions(stops)) +
        "</article>",
    );
  }
}
