const $ = (s) => document.querySelector(s),
  box = $("dialog"),
  form = $("form");
let sites = [],
  runs = [],
  events = [],
  shifts = {},
  localEvents = [],
  settings = { staleMinutes: 30, requirePin: false },
  pairs = [],
  page = 0,
  user = sessionStorage.name || "Aarav Singh",
  role = sessionStorage.role || "Coordinator",
  activeRoom = new URLSearchParams(location.search).get("room") || "",
  shelterParam = new URLSearchParams(location.search).get("shelter"),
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
const isCoord = () => role === "Coordinator";
const isStale = (r) =>
  r.stage === 0 &&
  r.claimedAt > 0 &&
  Date.now() - r.claimedAt >= ((settings && settings.staleMinutes) || 30) * 60000;
const inCooldown = (s) => s.type && s.cooldownUntil > Date.now();
const qKey = () => "warmroute_q_" + (activeRoom || "main");
function getQueue() {
  try {
    return JSON.parse(localStorage.getItem(qKey()) || "[]");
  } catch {
    return [];
  }
}
function setQueue(q) {
  try {
    localStorage.setItem(qKey(), JSON.stringify(q));
  } catch {}
}
function addLocalEvent(op, text) {
  localEvents.unshift({ at: Date.now(), op, text });
  if (localEvents.length > 15) localEvents.length = 15;
}
function shareRoom() {
  if (!activeRoom) {
    activeRoom = crypto.randomUUID();
    history.replaceState(null, "", "?room=" + activeRoom);
    last = "";
    send();
  }
  const url = location.href;
  navigator.clipboard?.writeText(url).catch(() => {});
  notify("Room link copied — share to collaborate live.");
}
function copyWardenLink(id) {
  const u = new URL(location.href);
  if (activeRoom) u.searchParams.set("room", activeRoom);
  u.searchParams.set("shelter", id);
  navigator.clipboard?.writeText(u.toString()).catch(() => {});
  notify("Warden link copied for " + sites[id].name);
}
function exportReport(fmt) {
  const rows = runs.map((r) => ({
    from: sites[r.a]?.name,
    to: sites[r.b]?.name,
    item: sites[r.a]?.item,
    quantity: r.n,
    volunteer: r.user,
    status: r.declined ? "Declined" : ["Claimed", "In transit", "Delivered"][r.stage],
    verified: !!r.verified,
    transfer: !!r.transfer,
    note: r.note || "",
  }));
  const content =
    fmt === "json"
      ? JSON.stringify({ generatedAt: new Date().toISOString(), sites, runs: rows, events }, null, 2)
      : ["From,To,Item,Qty,Volunteer,Status,Verified,Transfer,Note"]
          .concat(
            rows.map((r) =>
              [r.from, r.to, r.item, r.quantity, r.volunteer, r.status, r.verified, r.transfer, r.note]
                .map((v) => '"' + String(v).replace(/"/g, '""') + '"')
                .join(","),
            ),
          )
          .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: fmt === "json" ? "application/json" : "text/csv" }));
  a.download = "warmroute-report." + fmt;
  a.click();
}
function toggleTheme() {
  const dark = document.body.classList.toggle("dark");
  localStorage.theme = dark ? "dark" : "light";
  $("#theme-btn").innerHTML = icon(dark ? "sun" : "moon");
  paint();
}
function toggleColdWave() {
  if (demo) return;
  if (!isCoord()) return notify("Switch to Coordinator role to toggle Cold Wave Mode.");
  send({ op: "settings", coldWave: !(settings && settings.coldWave) });
}
function toggleFullscreenMap() {
  const card = $("#map-card");
  const fs = card.classList.toggle("map-fullscreen");
  $("#fs-btn").innerHTML = icon(fs ? "minimize-2" : "maximize-2") + (fs ? " Exit" : " Full screen");
  setTimeout(() => map.invalidateSize(), 60);
  paint();
}
if (localStorage.theme === "dark") document.body.classList.add("dark");
setInterval(() => {
  const el = $("#clock");
  if (el)
    el.textContent =
      new Date().toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }) + " IST";
}, 1000);
box.addEventListener("close", () => {
  if (previewPath) {
    previewPath = null;
    if (!page) draw();
  }
});
const map = L.map("map", { zoomControl: false, scrollWheelZoom: false }),
  layer = L.layerGroup().addTo(map);
L.tileLayer("/tiles/{z}/{x}/{y}.png", {
  attribution: "© OpenStreetMap contributors © CARTO",
  minZoom: 10,
  maxZoom: 19,
}).addTo(map);
L.control.zoom({ position: "bottomright" }).addTo(map);
const loc = (i) => [sites[i].x, sites[i].y];
function draw() {
  layer.clearLayers();
  function pin(pt, t, txt, extra = "") {
    if (hidden.has(t)) return;
    L.marker(pt, {
      icon: L.divIcon({
        className: "",
        iconSize: [35, 35],
        html:
          '<div class="pin ' +
          extra +
          '" style="--c:' +
          colors[t] +
          '">' +
          icon(icons[t]) +
          "</div>",
      }),
    })
      .addTo(layer)
      .bindPopup(txt);
  }
  sites.forEach((s, i) => {
    const coldSnap = !demo && weather && s.type && s.n > 0 && weather.lows[i] <= 8;
    const cool = inCooldown(s);
    const pr = s.type ? scoreShelter(s, i, weather, settings?.coldWave) : null;
    if (!s.type && !hidden.has(0)) {
      L.circle(loc(i), {
        radius: 2200,
        color: colors[0],
        weight: 1,
        fillOpacity: 0.05,
        dashArray: "4 4",
      }).addTo(layer);
    }
    if (s.type && s.n > 0 && !hidden.has(1)) {
      const zoneColor = pr.total >= 75 ? "#e11d48" : pr.total >= 50 ? "#ea580c" : colors[1];
      L.circle(loc(i), {
        radius: 1050,
        color: zoneColor,
        weight: 1,
        fillColor: zoneColor,
        fillOpacity: settings?.coldWave ? 0.18 : 0.09,
      }).addTo(layer);
    }
    const occ = s.type && s.beds ? "<br>" + s.occupied + "/" + s.beds + " beds occupied" : "";
    const prTxt = pr
      ? "<br><b>" + pr.label + " · " + pr.total + "/100</b><br><small>" + pr.explanation + "</small>"
      : "";
    const pinTxt = s.type && isCoord() && s.pin ? "<br>Handoff PIN: <b>" + s.pin + "</b>" : "";
    const coolTxt = cool ? "<br><span class=urgent>Paused: " + (s.refusalReason || "Cooldown") + "</span>" : "";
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
        occ +
        prTxt +
        pinTxt +
        coolTxt +
        "</p>" +
        (demo || !isCoord() ? "" : btn("Update", "edit(" + i + ")")),
      (coldSnap ? "cold-pin " : "") + (cool ? "cool-pin" : ""),
    );
  });
  runs
    .filter((r) => r.stage === 1 && !hidden.has(2))
    .forEach((r) => {
      const a = loc(r.a),
        b = loc(r.b);
      const km = map.distance(a, b) / 1000;
      const eta = etaMinutes(km);
      const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      L.polyline([a, b], {
        color: colors[2],
        weight: 3,
        dashArray: "8 8",
        className: "animated-route",
      }).addTo(layer);
      L.marker(
        a.map((x, i) => (x + b[i]) / 2),
        {
          icon: L.divIcon({
            className: "",
            iconSize: [28, 28],
            html:
              '<div class="arrow-pin" style="transform:rotate(' +
              (angle - 90).toFixed(0) +
              'deg)">➤</div>',
          }),
        },
      )
        .addTo(layer)
        .bindPopup(
          "<b>" +
            r.user +
            "</b> · " +
            r.n +
            " " +
            sites[r.a].item +
            "<br>ETA ~" +
            eta +
            " min (" +
            km.toFixed(1) +
            " km)",
        );
    });
  if (previewPath && previewPath.length >= 2) {
    L.polyline(
      previewPath.map((i) => loc(i)),
      { color: "#203f60", weight: 4, dashArray: "8 6", className: "animated-route" },
    ).addTo(layer);
  }
  const legendCounts = [
    sites.filter((s) => !s.type).reduce((n, s) => n + s.n, 0),
    sites.filter((s) => s.type).reduce((n, s) => n + s.n, 0),
    runs.filter((r) => r.stage === 1).length,
  ];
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
        " (" +
        legendCounts[i] +
        ")</button>",
    )
    .join("");
  if (demo) {
    const end = step >= 4 ? 7 : 4;
    L.polyline([loc(0), loc(end)], {
      color: step === 3 ? "#be3741" : "#e85517",
      weight: 4,
      dashArray: "7 7",
    }).addTo(layer);
  }
  paint();
}
function toggle(i) {
  hidden.has(i) ? hidden.delete(i) : hidden.add(i);
  draw();
}
function go(i) {
  if (i === 3 && !isCoord()) i = 0;
  page = i;
  render();
  window.scrollTo(0, 0);
}
function render() {
  if (page === 3 && !isCoord()) page = 0;
  $("#avatar").textContent = user
    .split(/\s+/)
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  $("#update").hidden = !isCoord();
  const visibleTabs = isCoord() ? tabs : tabs.slice(0, 3);
  const navHtml = visibleTabs
    .map((t, i) =>
      btn(
        icon(["layout-dashboard", "package-open", "truck", "boxes"][i]) + "<span>" + t + "</span>",
        "go(" + i + ")",
      ),
    )
    .join("");
  $("#top-nav").innerHTML = navHtml;
  $("#bottom-nav").innerHTML = navHtml;
  $("#top-nav").children[page].className = "selected";
  $("#bottom-nav").children[page].className = "selected";
  document.body.classList.toggle("cold-wave", !!(settings && settings.coldWave) && !demo);
  $("#cold-btn").classList.toggle("active", !!(settings && settings.coldWave));
  $("#theme-btn").innerHTML = icon(document.body.classList.contains("dark") ? "sun" : "moon");
  $("#heading").textContent = [
    "Relief overview",
    "Available pickups",
    "My runs",
    "Inventory & needs",
  ][page];
  $("#subtitle").textContent = [
    "Track supplies, shelter needs and deliveries across Delhi." +
      (activeRoom ? " · Shared room" : ""),
    "Compare supply options for each open shelter request.",
    "Deliveries assigned to " + user + " (" + role + ")",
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
    if (!q.type || !q.n || inCooldown(q)) return;
    sites.forEach((p, a) => {
      if (!p.type && p.n && p.item === q.item)
        pairs.push({
          a,
          b,
          d: map.distance(loc(a), loc(b)) / 1000,
          n: Math.min(p.n, q.n),
          urgent: q.urgent,
        });
    });
  });
  pairs.sort(
    demo
      ? (x, y) => y.urgent - x.urgent || x.d - y.d
      : settings?.coldWave
        ? (x, y) =>
            scoreShelter(sites[y.b], y.b, weather, true).total -
              scoreShelter(sites[x.b], x.b, weather, true).total || x.d - y.d
        : compare,
  );
  const cards = pairs.map(({ a, b, d, n, urgent }, i) => {
    const q = sites[b];
    const occ = q.beds ? " · " + q.occupied + "/" + q.beds + " beds" : "";
    const surge = !demo && weather && weather.drops && weather.drops[b] >= 3;
    const pr = scoreShelter(q, b, weather, settings?.coldWave);
    const eta = etaMinutes(d);
    return (
      '<div class=pick onclick="claim(' +
      i +
      ')"><div class=row><b>' +
      n +
      " " +
      sites[a].item +
      "</b>" +
      '<small class="' +
      (pr.total >= 75 ? "urgent" : pr.total >= 50 ? "surge" : "") +
      '">' +
      pr.total +
      "/100</small>" +
      (urgent ? "<small class=urgent>Urgent</small>" : "") +
      (surge ? "<small class=surge>Surge</small>" : "") +
      "<span>" +
      d.toFixed(1) +
      " km · ~" +
      eta +
      "m</span></div><div class=flex><div class=path><div>" +
      sites[a].name +
      "</div><div>" +
      q.name +
      (!demo && weather ? " · " + weather.lows[b] + "°C" : "") +
      occ +
      "</div></div><button>Claim " +
      icon("arrow-up-right") +
      '</button></div><div class="explain">' +
      pr.label +
      " · " +
      pr.explanation +
      "</div></div>"
    );
  });
  const empty = "<p>No matching pickups available.</p>";
  $("#matches").innerHTML =
    cards
      .filter((_, i) => pairs.findIndex((p) => p.b === pairs[i].b) === i)
      .slice(0, 3)
      .join("") || empty;
  const staleCount = runs.filter(isStale).length;
  const rows = runs
    .map((r, i) => ({ ...r, i }))
    .reverse()
    .filter((r) => (page === 2 ? r.user === user : r.stage < 2))
    .sort((x, y) => x.stage - y.stage)
    .map((r) => {
      const stale = isStale(r);
      const badge = r.declined
        ? "Redirect needed"
        : stale
          ? "At risk (stale)"
          : (r.transfer ? "Hub transfer · " : "") +
            ["Claimed", "In transit", "Delivered"][r.stage] +
            (r.verified ? " · Verified" : "");
      return (
        "<div class=line><b>" +
        (r.trackingId ? "<span class=trk>" + r.trackingId + "</span> " : "") +
        sites[r.a].name +
        " → " +
        sites[r.b].name +
        "</b><span>" +
        (r.deliveredQty !== undefined && r.deliveredQty < r.n
          ? r.deliveredQty + "/" + r.n
          : r.n) +
        " " +
        sites[r.a].item +
        " (" +
        (r.n * itemWeight(sites[r.a].item)).toFixed(1) +
        " kg)</span>" +
        r.user +
        '<small class="' +
        (r.declined || stale ? "urgent" : "") +
        '">' +
        badge +
        "</small>" +
        '<div class="line-actions">' +
        (r.stage < 2
          ? '<a class="ext-link" href="' +
            mapsLink([r.a, r.b]) +
            '" target="_blank" rel="noopener">Maps ↗</a> ' +
            btn("Manage", "manage(" + r.i + ")")
          : btn("Receipt", "downloadReceipt(" + r.i + ")")) +
        "</div></div>"
      );
    });
  const feed = [...localEvents, ...events]
    .sort((a, b) => b.at - a.at)
    .slice(0, 12);
  const feedHtml =
    !page && !demo && feed.length
      ? "<article class=feed><div class=row><h2>Live activity</h2><small>" +
        feed.length +
        " recent</small></div>" +
        feed
          .map(
            (e) =>
              "<div class=feed-row><small class='" +
              (e.op === "409" || e.op === "decline" ? "urgent" : "") +
              "'>" +
              e.op +
              "</small><span>" +
              e.text +
              "</span><time>" +
              new Date(e.at).toLocaleTimeString("en-IN", {
                timeZone: "Asia/Kolkata",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              }) +
              "</time></div>",
          )
          .join("") +
        "</article>"
      : "";
  const conflicts = localEvents.filter((e) => e.op === "409").length;
  const redirected = runs.filter((r) => r.previous !== undefined).length;
  const timed = runs.filter((r) => r.stage === 2 && r.claimedAt > 0 && r.deliveredAt > r.claimedAt);
  const avgMin = timed.length
    ? Math.round(timed.reduce((s, r) => s + (r.deliveredAt - r.claimedAt), 0) / timed.length / 60000) + " min"
    : "—";
  const bedsCovered = sites.filter((s) => s.type && s.occupied).reduce((s, x) => s + x.occupied, 0);
  const shiftChips = Object.entries(shifts || {});
  const impactHtml =
    !page && !demo
      ? "<article class=impact><div class=row><h2>Shift impact & team</h2><div class=dispatch-actions>" +
        btn("Export CSV", "exportReport('csv')") +
        btn("Export JSON", "exportReport('json')") +
        "</div></div><div class=impact-grid>" +
        "<div><span>409s prevented</span><b>" + conflicts + "</b></div>" +
        "<div><span>Loads redirected</span><b>" + redirected + "</b></div>" +
        "<div><span>Avg delivery time</span><b>" + avgMin + "</b></div>" +
        "<div><span>Shelter beds occupied</span><b>" + bedsCovered + "</b></div>" +
        "</div>" +
        (shiftChips.length
          ? "<div class=shift-row>" +
            shiftChips.map(([u, st]) => "<small>" + u + " · " + st + "</small>").join("") +
            "</div>"
          : "") +
        "</article>"
      : "";
  const wId = shelterParam !== null ? Number(shelterParam) : -1;
  const wardenSite = Number.isInteger(wId) && sites[wId]?.type === 1 ? sites[wId] : null;
  const wardenHtml = wardenSite
    ? "<article class=warden><div class=row><div><h2>Warden check-in · " +
      wardenSite.name +
      "</h2><span>Handoff PIN for arriving drivers: <b class=pin-badge>" +
      wardenSite.pin +
      "</b></span></div>" +
      btn("Exit warden view", "location.search=activeRoom?'?room='+activeRoom:''") +
      "</div><div class=warden-controls><label>Items needed (" +
      wardenSite.item +
      ")<input id=w-need type=number min=0 max=9999 value=" +
      wardenSite.n +
      "></label><label>Beds occupied (/" +
      wardenSite.beds +
      ")<input id=w-occ type=number min=0 max=" +
      wardenSite.beds +
      " value=" +
      wardenSite.occupied +
      "></label><label class=chk><input id=w-urg type=checkbox " +
      (wardenSite.urgent ? "checked" : "") +
      "> Mark urgent</label><button class=primary onclick='saveWarden(" +
      wId +
      ")'>Update shelter status</button></div></article>"
    : "";
  $("#list").innerHTML =
    wardenHtml +
    (page === 1
      ? "<div class=cards>" +
        cards.map((c) => "<article>" + c + "</article>").join("") +
        "</div>" +
        (cards.length ? "" : empty)
      : page === 3
        ? "<div class=cards>" +
          sites
            .map((s, i) => {
              const cool = inCooldown(s);
              return (
                "<article class=entry><h3>" +
                s.name +
                "</h3><p>" +
                s.n +
                " " +
                s.item +
                " " +
                (s.type ? "needed" : "available") +
                (s.urgent ? " · Urgent" : "") +
                (s.type && s.beds
                  ? "<br>" + s.occupied + "/" + s.beds + " beds occupied"
                  : "") +
                (s.type && s.pin ? "<br>Handoff PIN: <b>" + s.pin + "</b>" : "") +
                (cool
                  ? "<br><small class=urgent>Paused: " +
                    (s.refusalReason || "Cooldown") +
                    "</small>"
                  : "") +
                "</p>" +
                (demo
                  ? ""
                  : btn("Update", "edit(" + i + ")") +
                    (s.type ? " " + btn("Warden link", "copyWardenLink(" + i + ")") : "") +
                    (cool ? " " + btn("Clear cooldown", "clearCool(" + i + ")") : "")) +
                "</article>"
              );
            })
            .join("") +
          "</div>"
        : "<article><div class=row><h2>" +
          (page ? "Run history" : "Active runs") +
          "</h2>" +
          (!page && staleCount && isCoord() && !demo
            ? btn("Auto-release " + staleCount + " stale", "sweepStale()")
            : "") +
          "</div>" +
          (rows.join("") || "<div class=entry>No runs yet.</div>") +
          "</article>" +
          impactHtml +
          feedHtml);
  if (page === 2) showRoutes();
  dispatchBar();
  if (demo) showDemo();
  if (!page) {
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
}
function profile() {
  const coordControls = isCoord()
    ? "<hr class=sep>Coordinator settings<label>Stale claim timeout (minutes)<input id=stale-min type=number min=5 max=240 value=" +
      ((settings && settings.staleMinutes) || 30) +
      "></label><label class=chk><input id=req-pin type=checkbox " +
      (settings && settings.requirePin ? "checked" : "") +
      "> Require 4-digit shelter PIN on delivery</label>"
    : "";
  modal(
    "Volunteer & role",
    "Display name<input id=person required maxlength=40>" +
      "Role<select id=role-sel><option>Coordinator</option><option>Volunteer</option></select>" +
      "Shift status<select id=shift-sel><option>Available</option><option>On route</option><option>Off shift</option></select>" +
      coordControls,
    "Save profile",
    async () => {
      const name = $("#person").value.trim();
      if (!/^[\p{L} .'-]+$/u.test(name)) return $("#person").reportValidity();
      user = sessionStorage.name = name;
      role = sessionStorage.role = $("#role-sel").value;
      const st = $("#shift-sel").value;
      if (!demo && st !== (shifts[user] || "Available")) {
        await send({ op: "shift", user, status: st });
      }
      if (isCoord() && $("#stale-min") && !demo) {
        const sm = +$("#stale-min").value;
        const rp = $("#req-pin").checked;
        if (
          sm !== settings.staleMinutes ||
          rp !== settings.requirePin
        ) {
          await send({ op: "settings", staleMinutes: sm, requirePin: rp });
          return;
        }
      }
      box.close();
      render();
    },
  );
  $("#person").value = user;
  $("#role-sel").value = role;
  $("#shift-sel").value = shifts[user] || "Available";
  $("#person").oninput = (e) =>
    e.target.setCustomValidity(
      /^[\p{L} .'-]+$/u.test(e.target.value.trim())
        ? ""
        : "Enter a name using letters.",
    );
}
function quantity(n, max) {
  return (
    "<input required id=num type=number min=0 max=" + max + " value=" + n + ">"
  );
}
function edit(a) {
  if (demo || !isCoord()) return;
  const s = sites[a];
  modal(
    "Update supplies",
    'Location<select id=place onchange="edit(+this.value)">' +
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
        ? "Beds occupied (max " +
          (s.beds || 100) +
          ")<input id=occ type=number min=0 max=" +
          (s.beds || 100) +
          " value=" +
          (s.occupied || 0) +
          ">" +
          "Priority<select id=priority><option>Standard</option><option " +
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
        urgent: $("#priority")?.value === "Urgent",
        ...(s.type ? { occupied: +$("#occ").value } : {}),
      }),
  );
}
function claim(i) {
  if (demo) return;
  const { a, b, n } = pairs[i];
  const w = itemWeight(sites[a].item);
  modal(
    "Claim pickup",
    "<p>" +
      sites[a].name +
      " → " +
      sites[b].name +
      (!demo && weather ? " · " + weather.lows[b] + "°C" : "") +
      "</p>" +
      sites[a].item +
      " (<span id=wt>" +
      (n * w).toFixed(1) +
      "</span> kg)" +
      quantity(n, n) +
      "Volunteer · " +
      user,
    "Confirm pickup",
    () => send({ op: "claim", a, b, n: +$("#num").value, user }, 2),
  );
  $("#num").min = 1;
  $("#num").oninput = () => {
    $("#wt").textContent = ((+$("#num").value || 0) * w).toFixed(1);
  };
}
function clearCool(a) {
  if (!isCoord() || demo) return;
  send({ op: "clearCooldown", a });
}
function sweepStale() {
  if (!isCoord() || demo) return;
  send({ op: "sweep" });
}
function saveWarden(id) {
  if (demo) return;
  const s = sites[id];
  send({
    op: "edit",
    a: id,
    v: s.v,
    n: +$("#w-need").value,
    occupied: +$("#w-occ").value,
    urgent: $("#w-urg").checked,
  });
}
function downloadReceipt(id) {
  const r = runs[id];
  if (!r) return;
  const lines = [
    "WARMROUTE DIGITAL DELIVERY RECEIPT",
    "==================================",
    "Tracking ID : " + (r.trackingId || "WR-" + (1001 + id)),
    "From Hub    : " + sites[r.a].name,
    "Destination : " + sites[r.b].name,
    "Volunteer   : " + r.user,
    "Item        : " + sites[r.a].item,
    "Dispatched  : " + r.n,
    "Delivered   : " + (r.deliveredQty !== undefined ? r.deliveredQty : r.n),
    "Damaged/Miss: " + (r.damaged || 0),
    "PIN Verified: " + (r.verified ? "Yes" : "No"),
    "Recipient   : " + (r.recipient || "Shelter Staff"),
    "Note        : " + (r.note || "-"),
    "",
    "Chain of Custody:",
    ...(r.history || []).map(
      (h) =>
        " - " +
        (h.at ? new Date(h.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Initial") +
        " | " +
        h.label,
    ),
  ].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines], { type: "text/plain" }));
  a.download = (r.trackingId || "receipt") + ".txt";
  a.click();
}
function openDonorPortal() {
  const trackable = runs.filter((r) => r.trackingId);
  modal(
    "Donor Transparency Portal",
    "Tracking ID<select id=donor-sel>" +
      trackable
        .map(
          (r, i) =>
            "<option value=" +
            i +
            ">" +
            r.trackingId +
            " · " +
            r.n +
            " " +
            sites[r.a]?.item +
            " (" +
            ["Reserved", "Out for delivery", "Delivered"][r.stage] +
            ")</option>",
        )
        .join("") +
      "</select><div id=donor-view></div>",
    "Close",
    () => box.close(),
  );
  form.querySelector(".primary").type = "button";
  form.querySelector(".primary").onclick = () => box.close();
  function renderDonor() {
    const r = trackable[+$("#donor-sel").value];
    if (!r) {
      $("#donor-view").innerHTML = "<p>No tracked contributions yet.</p>";
      return;
    }
    const steps = [
      ["Items received at " + sites[r.a].name, true],
      ["Quality & kit weight checked", true],
      ["Assigned to volunteer (" + r.user + ")", true],
      ["Out for delivery", r.stage >= 1],
      ["Delivered to " + sites[r.b].name + (r.verified ? " (PIN verified)" : ""), r.stage === 2],
    ];
    $("#donor-view").innerHTML =
      '<div class="custody">' +
      steps
        .map(
          ([txt, done]) =>
            '<div class="' + (done ? "done" : "") + '">' + (done ? "✓ " : "○ ") + txt + "</div>",
        )
        .join("") +
      "</div>" +
      (r.damaged
        ? "<p>Reconciliation: " + (r.deliveredQty ?? r.n) + "/" + r.n + " delivered (" + r.damaged + " damaged/missing)</p>"
        : "") +
      "<p>Anonymised impact: Supports " +
      (sites[r.b]?.occupied || "shelter") +
      " residents without exposing personal beneficiary data.</p>";
  }
  $("#donor-sel").onchange = renderDonor;
  renderDonor();
}
function manage(id) {
  if (demo) return;
  const r = runs[id],
    data = { id, v: r.key };
  const options = r.transfer
    ? ""
    : sites
        .map((s, i) =>
          s.type &&
          i !== r.b &&
          !inCooldown(s) &&
          s.n >= r.n &&
          s.item === sites[r.a].item
            ? "<option value=" + i + ">" + s.name + "</option>"
            : "",
        )
        .join("");
  const handoffFields =
    r.stage === 1 && !r.declined && !r.transfer
      ? "Shelter handoff PIN" +
        (settings.requirePin ? " (required)" : " (optional)") +
        "<input id=handoff-pin maxlength=4 pattern='\\d{4}' placeholder='4-digit PIN'" +
        (settings.requirePin ? " required" : "") +
        ">Recipient acknowledgement (optional)<input id=handoff-rec maxlength=40 placeholder='e.g. Night Warden'>" +
        "Damaged / missing items (0–" + r.n + ")<input id=handoff-dmg type=number min=0 max=" + r.n + " value=0>" +
        "Handoff note (optional)<input id=handoff-note maxlength=120 placeholder='e.g. Received at gate'>"
      : "";
  modal(
    r.n + " " + sites[r.a].item,
    "<p>" +
      r.user +
      " · " +
      sites[r.a].name +
      " → " +
      sites[r.b].name +
      '</p><p><a class="ext-link" href="' +
      mapsLink([r.a, r.b]) +
      '" target="_blank" rel="noopener">Open route in Google Maps ↗</a></p>' +
      handoffFields +
      (options
        ? "Redirect if the original shelter no longer needs these items. Its open request will stay unchanged.<select id=dest>" +
          options +
          "</select><button type=button id=redirect>Redirect entire delivery</button>"
        : "<p>No other eligible shelter needs this full load.</p>") +
      (!r.stage
        ? "<button type=button id=cancel>Release reservation</button>"
        : ""),
    r.stage ? "Mark delivered" : "Mark picked up",
    () =>
      send({
        ...data,
        op: "next",
        ...(r.stage === 1
          ? {
              pin: $("#handoff-pin")?.value.trim(),
              note: $("#handoff-note")?.value.trim(),
              recipient: $("#handoff-rec")?.value.trim(),
              damaged: $("#handoff-dmg") ? +$("#handoff-dmg").value : 0,
            }
          : {}),
      }),
  );
  if (r.declined) {
    form.querySelector(".primary").remove();
    form.onsubmit = (e) => e.preventDefault();
    form.querySelector("p").textContent +=
      " · Shelter declined (" + (r.reason || "Paused") + "). Delivery paused.";
  } else if (!r.transfer) {
    const boxDecline = document.createElement("div");
    boxDecline.innerHTML =
      "<select id=refuse-reason><option>Covered by neighbour</option><option>Closed / full</option><option>Access blocked</option><option>Other</option></select><button type=button id=refuse-btn>Shelter no longer needs this load</button>";
    form.append(boxDecline);
    $("#refuse-btn").onclick = () =>
      send({ ...data, op: "decline", reason: $("#refuse-reason").value });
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
async function flushQueue() {
  const q = getQueue();
  if (!q.length) return;
  const remaining = [];
  let conflicts = 0;
  for (let i = 0; i < q.length; i++) {
    try {
      const headers = activeRoom ? { "x-demo": activeRoom } : {};
      const res = await fetch("/api", {
        method: "POST",
        headers,
        body: JSON.stringify(q[i]),
      });
      if (res.status === 409) {
        conflicts++;
        addLocalEvent("409", "Offline update conflicted with newer state");
      } else if (!res.ok) {
        remaining.push(...q.slice(i));
        break;
      }
    } catch {
      remaining.push(...q.slice(i));
      break;
    }
  }
  setQueue(remaining);
  if (!remaining.length) {
    notify(
      conflicts
        ? "Synced offline queue (" + conflicts + " conflict)"
        : "Synced offline updates",
    );
  }
}
async function send(body, target) {
  if (demo || saving || (!body && box.open)) return;
  const token = ++seq;
  if (body) saving = true;
  try {
    if (!body && getQueue().length) await flushQueue();
    const headers = activeRoom ? { "x-demo": activeRoom } : {};
    const res = await fetch(
        "/api",
        body ? { method: "POST", headers, body: JSON.stringify(body) } : { headers },
      ),
      raw = await res.text();
    if (token !== seq) return;
    if (!res.ok && res.status !== 409) throw Error("Server error");
    const data = JSON.parse(raw);
    const pending = getQueue().length;
    $("#live").textContent = pending ? "Live · " + pending + " queued" : "Live";
    if (body) {
      box.close();
      if (res.status === 409) {
        addLocalEvent("409", user + " hit a 409 conflict on " + body.op);
      }
      notify(
        res.ok
          ? "Changes saved"
          : "Availability changed. Review the latest quantities.",
      );
      if (res.ok && target) page = target;
    }
    if (last !== raw || body) {
      sites = data.sites;
      runs = data.runs;
      events = data.events || [];
      shifts = data.shifts || {};
      settings = data.settings || { staleMinutes: 30, requirePin: false };
      if (!last)
        map.fitBounds(
          sites.map((s, i) => loc(i)),
          { padding: [36, 36] },
        );
      render();
      last = raw;
    }
  } catch (e) {
    console.error(e);
    if (body) {
      const q = getQueue();
      q.push(body);
      setQueue(q);
      box.close();
      notify("Offline — saved to sync queue (" + q.length + " pending)");
    }
    const pending = getQueue().length;
    $("#live").textContent = pending ? "Offline · " + pending + " queued" : "Offline";
  } finally {
    if (body) saving = false;
  }
}
send();
setInterval(() => send(), 2500);
refreshWeather();
setInterval(refreshWeather, 300000);
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
