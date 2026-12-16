const $ = (s) => document.querySelector(s),
  box = $("dialog"),
  form = $("form");
let sites = [],
  runs = [],
  pairs = [],
  page = 0,
  user = sessionStorage.name || "Aarav Singh",
  timer,
  last = "",
  seq = 0;
const tabs = ["Overview", "Pickups", "My runs", "Inventory"],
  colors = ["#ee601f", "#3475cc", "#8056cf", "#129970"],
  icons = ["package", "house", "truck", "circle-check"],
  labels = ["Collection points", "Shelters", "In transit"],
  hidden = new Set();
const icon = (n) => '<i data-lucide="' + n + '"></i>',
  btn = (name, action) =>
    '<button onclick="' + action + '">' + name + "</button>",
  paint = () => lucide.createIcons();
const map = L.map("map", { zoomControl: false, scrollWheelZoom: false }),
  layer = L.layerGroup().addTo(map);
L.tileLayer("/tiles/{z}/{x}/{y}.png", {
  attribution:
    "© <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap contributors</a>",
  minZoom: 10,
  maxZoom: 19,
}).addTo(map);
L.control.zoom({ position: "bottomright" }).addTo(map);
const loc = (i) => [sites[i].x, sites[i].y];
function draw() {
  layer.clearLayers();
  function pin(pt, t, txt) {
    if (hidden.has(t)) return;
    L.marker(pt, {
      icon: L.divIcon({
        className: "",
        iconSize: [35, 35],
        html:
          '<div class=pin style="--c:' +
          colors[t] +
          '">' +
          icon(icons[t]) +
          "</div>",
      }),
    })
      .addTo(layer)
      .bindPopup(txt);
  }
  sites.forEach((s, i) =>
    pin(
      loc(i),
      s.type,
      "<b>" +
        s.name +
        "</b><p>" +
        s.n +
        " " +
        s.item +
        " " +
        (s.type ? "needed" : "available") +
        "</p>" +
        (demo || role !== "coordinator"
          ? ""
          : btn("Update", "edit(" + i + ")")),
    ),
  );
  runs
    .filter((r) => r.stage === 1 && !hidden.has(2))
    .forEach((r) => {
      const a = loc(r.a),
        b = loc(r.b);
      const line = routeLine(
        layer,
        r.a,
        r.b,
        r.declined ? "#c34241" : colors[2],
        r.declined,
      );
      pin(
        line[Math.floor(line.length / 2)],
        2,
        r.user + " · " + r.n + " items · route marker",
      );
    });
  $("footer").innerHTML = labels
    .map(
      (l, i) =>
        '<button class="' +
        (hidden.has(i) ? "off" : "") +
        '" style="--c:' +
        colors[i] +
        '" onclick="toggle(' +
        i +
        ')">' +
        l +
        "</button>",
    )
    .join("");
  if (demo) {
    const end = step >= 4 ? 7 : 4;
    routeLine(layer, 0, end, step === 3 ? "#be3741" : "#e85517", step === 3);
  }
  paint();
}
function toggle(i) {
  hidden.has(i) ? hidden.delete(i) : hidden.add(i);
  draw();
}
function go(i) {
  page = i;
  render();
  window.scrollTo(0, 0);
}
function render() {
  $("#avatar").textContent = user
    .split(/\s+/)
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  $("nav").innerHTML = tabs
    .map((t, i) =>
      btn(
        icon(["layout-dashboard", "package-open", "truck", "boxes"][i]) + t,
        "go(" + i + ")",
      ),
    )
    .join("");
  $("nav").children[page].className = "selected";
  $("#heading").textContent = [
    "Relief overview",
    "Available pickups",
    "My runs",
    "Inventory & needs",
  ][page];
  $("#subtitle").textContent = [
    "Track supplies, shelter needs and deliveries across Delhi.",
    "Compare supply options for each open shelter request.",
    "Deliveries assigned to " + user,
    "Quantities exclude reserved supplies and covered requests.",
  ][page];
  $("#grid").hidden = $("#stats").hidden = !!page;
  const sum = (a) => a.reduce((n, s) => n + s.n, 0);
  $("#stats").innerHTML = [
    "Items available",
    "Items needed",
    "Active runs",
    "Items delivered",
  ]
    .map(
      (t, i) =>
        '<article class=stat style="--c:' +
        colors[i] +
        ";--bg:" +
        colors[i] +
        '18">' +
        icon(icons[i]) +
        "<div><span>" +
        t +
        "</span><b>" +
        [
          sum(sites.filter((s) => !s.type)),
          sum(sites.filter((s) => s.type)),
          runs.filter((r) => r.stage < 2).length,
          sum(runs.filter((r) => r.stage === 2)),
        ][i] +
        "</b></div></article>",
    )
    .join("");
  pairs = [];
  sites.forEach((q, b) => {
    if (!q.type || !q.n) return;
    sites.forEach((p, a) => {
      if (!p.type && p.n && p.item === q.item)
        pairs.push({
          a,
          b,
          d: distance(a, b),
          n: Math.min(p.n, q.n),
          urgent: q.urgent,
        });
    });
  });
  pairs.sort(demo ? (x, y) => y.urgent - x.urgent || x.d - y.d : compare);
  const cards = pairs.map(
    ({ a, b, d, n, urgent }, i) =>
      '<div class=pick onclick="claim(' +
      i +
      ')"><div class=row><b>' +
      n +
      " " +
      sites[a].item +
      "</b>" +
      (urgent ? "<small class=urgent>Urgent</small>" : "") +
      "<span>" +
      d.toFixed(1) +
      " km" +
      (useRoads([a, b]) ? "" : " direct") +
      "</span></div><div class=flex><div class=path><div>" +
      sites[a].name +
      "</div><div>" +
      sites[b].name +
      (!demo && weather?.lows[b] != null
        ? " · " + weather.lows[b] + "°C"
        : "") +
      "</div></div><button>Claim " +
      icon("arrow-up-right") +
      "</button></div></div>",
  );
  const empty = "<p>No matching pickups available.</p>";
  $("#matches").innerHTML =
    cards
      .filter((_, i) => pairs.findIndex((p) => p.b === pairs[i].b) === i)
      .slice(0, 3)
      .join("") || empty;
  const rows = runs
    .map((r, i) => ({ ...r, i }))
    .reverse()
    .filter((r) =>
      page === 2
        ? r.user === user
        : r.stage < 2 && (role !== "volunteer" || r.user === user),
    )
    .sort((x, y) => x.stage - y.stage)
    .map(
      (r) =>
        "<div class=line><b>" +
        sites[r.a].name +
        " → " +
        sites[r.b].name +
        "</b><span>" +
        r.n +
        " " +
        sites[r.a].item +
        deadline(r) +
        "</span>" +
        r.user +
        '<small class="' +
        (r.declined ? "urgent" : "") +
        '">' +
        (r.declined
          ? "Redirect needed"
          : r.verified
            ? "Receipt confirmed"
            : ["Claimed", "In transit", "Delivered"][r.stage]) +
        "</small>" +
        (r.stage < 2 ? btn("Manage", "manage(" + r.i + ")") : "") +
        "</div>",
    );
  $("#list").innerHTML =
    page === 1
      ? "<div class=cards>" +
        cards.map((c) => "<article>" + c + "</article>").join("") +
        "</div>" +
        (cards.length ? "" : empty)
      : page === 3
        ? "<div class=cards>" +
          sites
            .map(
              (s, i) =>
                "<article class=entry><h3>" +
                s.name +
                "</h3><p>" +
                s.n +
                " " +
                s.item +
                " " +
                (s.type ? "needed" : "available") +
                (s.urgent ? " · Urgent" : "") +
                "</p>" +
                (demo || role !== "coordinator"
                  ? ""
                  : btn("Update", "edit(" + i + ")")) +
                "</article>",
            )
            .join("") +
          "</div>"
        : "<article><div class=row><h2>" +
          (page ? "Run history" : "Active runs") +
          "</h2></div>" +
          (rows.join("") || "<div class=entry>No runs yet.</div>") +
          "</article>";
  if (page === 2) showRoutes();
  dispatchBar();
  if (demo) showDemo();
  roleView();
  community();
  tick();
  if (!page && !$("#grid").hidden) {
    map.invalidateSize();
    draw();
  } else paint();
}
function modal(title, html, submit, fn) {
  form.innerHTML =
    "<h2>" +
    title +
    "</h2>" +
    html +
    "<button class=primary>" +
    submit +
    "</button>";
  form.onsubmit = (e) => {
    e.preventDefault();
    fn();
  };
  box.showModal();
  tick();
}
function profile() {
  modal(
    "Demo volunteer",
    "Display name<input id=person required maxlength=40>",
    "Switch volunteer",
    () => {
      const name = $("#person").value.trim();
      if (!/^[\p{L}\p{M} .'-]+$/u.test(name))
        return $("#person").reportValidity();
      user = sessionStorage.name = name;
      box.close();
      render();
    },
  );
  $("#person").value = user;
  $("#person").oninput = (e) =>
    e.target.setCustomValidity(
      /^[\p{L}\p{M} .'-]+$/u.test(e.target.value.trim())
        ? ""
        : document.documentElement.lang === "hi"
          ? "नाम अक्षरों में लिखें।"
          : "Enter a name using letters.",
    );
}
function quantity(n, max) {
  return (
    "<input required id=num type=number min=0 max=" + max + " value=" + n + ">"
  );
}
function edit(a) {
  if (demo || role === "volunteer") return;
  const s = sites[a];
  modal(
    "Update supplies",
    "Location<select id=place " +
      (role === "coordinator" ? "" : "disabled") +
      ' onchange="edit(+this.value)">' +
      sites
        .map(
          (p, i) =>
            "<option value=" +
            i +
            (i === a ? " selected" : "") +
            ">" +
            p.name +
            "</option>",
        )
        .join("") +
      "</select>" +
      s.item +
      (s.type ? " still needed" : " available") +
      quantity(s.n, 9999) +
      (s.type
        ? "Priority<select id=priority><option>Standard</option><option " +
          (s.urgent ? "selected" : "") +
          ">Urgent</option></select>"
        : "") +
      "<p>Existing reservations stay in place. Manage the run to redirect a delivery.</p>",
    "Save changes",
    () =>
      send({
        op: "edit",
        a,
        v: s.v,
        n: +$("#num").value,
        urgent: $("#priority")?.selectedIndex === 1,
      }),
  );
}
function claim(i) {
  if (demo) return;
  const { a, b, n } = pairs[i];
  modal(
    "Claim pickup",
    "<p>" +
      sites[a].name +
      " → " +
      sites[b].name +
      (!demo && weather?.lows[b] != null
        ? " · " + weather.lows[b] + "°C"
        : "") +
      "</p><b>" +
      distance(a, b).toFixed(1) +
      travel([a, b]) +
      "</b>" +
      '<div id="journey"></div>' +
      directions([a, b]) +
      "<p>Collect within 30 minutes or the reservation will be released.</p>" +
      sites[a].item +
      quantity(n, n) +
      "Volunteer · " +
      user,
    "Confirm pickup",
    () => send({ op: "claim", a, b, n: +$("#num").value, user }, 2),
  );
  journey([a, b]);
  $("#num").min = 1;
}
function manage(id) {
  if (demo) return;
  const r = runs[id],
    data = { id, v: r.key };
  const canRedirect = role === "coordinator" || r.declined;
  const options = !canRedirect
    ? ""
    : sites
        .map((s, i) =>
          s.type && i !== r.b && s.n >= r.n && s.item === sites[r.a].item
            ? "<option value=" + i + ">" + s.name + "</option>"
            : "",
        )
        .join("");
  modal(
    r.n + " " + sites[r.a].item,
    "<p>" +
      r.user +
      " · " +
      sites[r.a].name +
      " → " +
      sites[r.b].name +
      "</p>" +
      deadline(r) +
      (r.stage === 1 && !r.declined ? handoff(r) : "") +
      (!r.declined ? directions(r.stage ? [r.b] : [r.a, r.b]) : "") +
      (!canRedirect
        ? ""
        : options
          ? "Redirect if the original shelter no longer needs these items. Its open request will stay unchanged.<select id=dest>" +
            options +
            "</select><button type=button id=redirect>Redirect entire delivery</button>"
          : "<p>No other shelter needs this full load.</p>") +
      (!r.stage
        ? "<button type=button id=cancel>Release reservation</button>"
        : ""),
    r.stage ? "Mark delivered" : "Mark picked up",
    () => send({ ...data, op: "next" }),
  );
  if (r.declined) {
    form.querySelector(".primary").remove();
    form.onsubmit = (e) => e.preventDefault();
    form.querySelector("p").textContent +=
      " · Shelter declined this load. Delivery paused.";
  } else if (role === "coordinator") {
    const refuse = document.createElement("button");
    refuse.type = "button";
    refuse.textContent = "Shelter no longer needs this load";
    refuse.onclick = () => send({ ...data, op: "decline" });
    form.append(refuse);
  }
  if (options)
    $("#redirect").onclick = () =>
      send({ ...data, op: "redirect", b: +$("#dest").value });
  if (!r.stage) $("#cancel").onclick = () => send({ ...data, op: "cancel" });
}
function notify(msg) {
  clearTimeout(timer);
  $("#toast").textContent = msg;
  $("#toast").hidden = false;
  timer = setTimeout(() => ($("#toast").hidden = true), 4000);
}
let saving = false;
async function send(body, target) {
  if (demo || saving || (!body && box.open)) return;
  const token = ++seq;
  if (body) saving = true;
  try {
    const res = await fetch(
        "/api",
        body
          ? {
              method: "POST",
              body: JSON.stringify({
                ...body,
                actor: { role, facility, name: user },
              }),
            }
          : {},
      ),
      raw = await res.text();
    if (token !== seq) return;
    if (!res.ok && res.status !== 409) throw Error("Server error");
    const data = JSON.parse(raw);
    $("#live").textContent = "Live";
    if (body?.op === "receive" && !res.ok && $("#error")) {
      $("#error").textContent = "Invalid or expired code. Check the delivery.";
      return;
    }
    if (body) {
      box.close();
      notify(
        res.ok
          ? "Changes saved"
          : "Availability changed. Review the latest quantities.",
      );
      if (res.ok && target) page = target;
    }
    if (last !== raw || body) {
      const added = sites.length < data.sites.length;
      if (
        !body &&
        last &&
        data.events?.[0] &&
        data.events[0].uid !== events[0]?.uid
      )
        notify(actions[data.events[0].op] + " · " + data.events[0].site);
      events = data.events || [];
      sites = data.sites;
      runs = data.runs;
      if (!last || added)
        map.fitBounds(
          sites.map((s, i) => loc(i)),
          { padding: [36, 36] },
        );
      render();
      last = raw;
    }
  } catch (e) {
    console.error(e);
    $("#live").textContent = "Offline";
    if (body) notify("Could not confirm update. Refresh to check.");
  } finally {
    if (body) saving = false;
  }
}
box.addEventListener("close", clearJourney);
send();
setInterval(() => send(), 2500);
refreshWeather();
setInterval(refreshWeather, 300000);
