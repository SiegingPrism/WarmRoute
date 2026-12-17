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
const tiles = L.tileLayer("/tiles/{z}/{x}/{y}.png", {
  attribution:
    "© <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap contributors</a>",
  minZoom: 10,
  maxZoom: 19,
}).addTo(map);
tiles.on("tileerror", () => {
  $("#tileNotice").hidden = false;
  $("#tileNotice").textContent = tr(
    "Some map tiles are unavailable. Routes still work.",
    "नक्शे के कुछ भाग उपलब्ध नहीं हैं। मार्ग देख सकते हैं।",
  );
});
tiles.on("loading", () => {
  $("#tileNotice").hidden = true;
});
L.control.zoom({ position: "bottomright" }).addTo(map);
const loc = (i) => [sites[i].x, sites[i].y];
function draw() {
  layer.clearLayers();
  markers.clear();
  if (demo) {
    spotlight = null;
    mapFilter = "all";
  }
  if (
    spotlight &&
    !pairs.some((p) => p.a === spotlight.a && p.b === spotlight.b)
  )
    spotlight = null;
  function pin(pt, t, txt, index) {
    if (hidden.has(t)) return;
    const marker = L.marker(pt, {
      title: sites[index]?.name || tr("In transit", "रास्ते में"),
      icon: L.divIcon({
        className: "",
        iconSize: [35, 35],
        html:
          '<div class="pin ' +
          (sites[index]?.urgent && sites[index]?.n ? "hot" : "") +
          '" style="--c:' +
          colors[t] +
          '">' +
          icon(icons[t]) +
          "</div>",
      }),
    })
      .addTo(layer)
      .bindPopup(txt);
    if (index != null) markers.set(index, marker);
  }
  sites.forEach((s, i) => {
    if (!visibleSite(s, i)) return;
    const best = pairs.findIndex((p) => p.a === i || p.b === i);
    const forecast = weather?.lows[i];
    const info =
      "<b>" +
      s.name +
      "</b><p>" +
      s.n +
      " " +
      s.item +
      " " +
      (s.type ? "needed" : "available") +
      (forecast != null ? " · " + forecast + "°C" : "") +
      "</p>";
    const actions = demo
      ? ""
      : '<div class="flex">' +
        (best >= 0
          ? btn(tr("Show route", "मार्ग देखें"), "previewPair(" + best + ")")
          : "") +
        (role === "coordinator" ? btn("Update", "edit(" + i + ")") : "") +
        "</div>";
    pin(loc(i), s.type, info + actions, i);
  });
  runs
    .filter(
      (r) =>
        r.stage === 1 &&
        !hidden.has(2) &&
        !spotlight &&
        (mapFilter === "all" ||
          mapFilter === sites[r.a].item ||
          (mapFilter === "urgent" && sites[r.b].urgent)),
    )
    .forEach((r) => {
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
  mapControls();
  paint();
}
function toggle(i) {
  spotlight = null;
  mapFilter = "all";
  hidden.has(i) ? hidden.delete(i) : hidden.add(i);
  draw();
}
function go(i) {
  if (document.body.classList.contains("wide-map")) expandMap();
  if (i) spotlight = null;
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
  $("nav").children[page].setAttribute("aria-current", "page");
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
  const sum = (a) => a.reduce((n, s) => n + (s.deliveredQty ?? s.n), 0);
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
          sum(
            runs.filter(
              (r) => r.stage === 2 && !r.transfer && r.deliveredQty !== 0,
            ),
          ),
        ][i] +
        "</b></div></article>",
    )
    .join("");
  pairs = [];
  sites.forEach((q, b) => {
    if (!q.type || !q.n || q.cooldownUntil > Date.now()) return;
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
      '<div class=pick data-pair="' +
      i +
      '" onclick="claim(' +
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
      '</div></div><button onclick="event.stopPropagation();claim(' +
      i +
      ')">Claim ' +
      icon("arrow-up-right") +
      '</button></div><div class=pickmeta><button class=trace onclick="event.stopPropagation();previewPair(' +
      i +
      ')">' +
      icon("map") +
      tr("Show route", "मार्ग देखें") +
      "</button><span>" +
      icon("clock-3") +
      (useRoads([a, b])
        ? Math.ceil(roads.durations[a][b] / 60) + " min"
        : tr("Direct estimate", "सीधी दूरी")) +
      "</span></div></div>",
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
        '<div class=line data-record="' +
        r.i +
        '"><b>' +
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
        cards
          .map((c, i) => "<article data-record=" + i + ">" + c + "</article>")
          .join("") +
        "</div>" +
        (cards.length ? "" : empty)
      : page === 3
        ? "<div class=cards>" +
          sites.map((s, i) => inventoryCard(s, i)).join("") +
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
  enhance();
  tick();
  if (!page && !$("#grid").hidden) {
    map.invalidateSize();
    draw();
  } else paint();
}
function modal(title, html, submit, fn) {
  form.innerHTML =
    '<h2 id="dialogTitle">' +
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
  box.scrollTop = 0;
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
      "<p>" +
      holdMessage() +
      "</p>" +
      "<b>" +
      sites[a].item +
      "</b>" +
      quantity(n, n) +
      "Volunteer · " +
      user,
    "Confirm pickup",
    () => send({ op: "claim", a, b, n: +$("#num").value, user }, 2),
  );
  journey([a, b]);
  $("#num").min = 1;
  const number = $("#num");
  number.insertAdjacentHTML(
    "beforebegin",
    '<div class="quantityRow">' +
      tr("Quantity", "मात्रा") +
      "<button type=button id=half>" +
      tr("Half", "आधा") +
      "</button><button type=button id=full>" +
      tr("All", "सभी") +
      "</button></div>",
  );
  number.insertAdjacentHTML(
    "afterend",
    "<p id=afterClaim aria-live=polite></p>",
  );
  function previewQuantity() {
    const amount = +number.value;
    $("#afterClaim").textContent = number.validity.valid
      ? tr(
          "After pickup · " +
            (sites[a].n - amount) +
            " available · " +
            (sites[b].n - amount) +
            " still needed",
          "पिकअप के बाद · " +
            (sites[a].n - amount) +
            " उपलब्ध · " +
            (sites[b].n - amount) +
            " अभी आवश्यक",
        )
      : "";
  }
  $("#half").onclick = () => {
    number.value = Math.ceil(n / 2);
    previewQuantity();
  };
  $("#full").onclick = () => {
    number.value = n;
    previewQuantity();
  };
  number.oninput = previewQuantity;
  previewQuantity();
}
const dashboardRoom = new URLSearchParams(location.search).get("room");
const roomHeaders = dashboardRoom ? { "x-demo": dashboardRoom } : {};
let holdMinutes = 30;
function holdMessage() {
  return tr(
    "Collect within " +
      holdMinutes +
      " minutes or the reservation will be released.",
    holdMinutes + " मिनट में सामान लें। इसके बाद आरक्षण स्वतः रद्द हो जाएगा।",
  );
}
let pinRequired = false;
function manage(id) {
  if (demo) return;
  const r = runs[id],
    data = { id, v: r.key };
  const canRedirect = !r.transfer && (role === "coordinator" || r.declined);
  const alternatives = canRedirect
    ? sites
        .map((s, b) => ({
          s,
          b,
          d: distance(r.stage ? r.b : r.a, b),
          urgent: s.urgent,
        }))
        .filter(
          ({ s, b }) =>
            s.type &&
            !(s.cooldownUntil > Date.now()) &&
            b !== r.b &&
            s.item === sites[r.a].item &&
            s.n > 0 &&
            (r.declined || s.n >= r.n),
        )
        .sort(compare)
    : [];
  const options = alternatives
    .map(
      ({ s, b }) =>
        '<option value="' +
        b +
        '">' +
        s.name +
        " · " +
        s.n +
        " " +
        tr("needed", "आवश्यक") +
        "</option>",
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
      (r.stage === 1 && !r.declined && !r.transfer
        ? handoff(r) +
          (pinRequired
            ? "<label>Warden PIN<input id=deliveryPin required inputmode=numeric></label>"
            : "")
        : "") +
      (!r.declined ? directions(r.stage ? [r.b] : [r.a, r.b]) : "") +
      (!canRedirect
        ? ""
        : options
          ? '<div class="reroute"><label>' +
            tr("New destination", "नया गंतव्य") +
            "<select id=dest>" +
            options +
            "</select></label><div id=redirectHint></div><button type=button id=redirect></button></div>"
          : "<p>" +
            tr(
              "No matching demand at another shelter.",
              "अन्य आश्रय में इस सामान की माँग नहीं है।",
            ) +
            "</p>") +
      (r.declined && r.stage === 1
        ? "<button type=button id=returnStock>" +
          tr("Return to collection point", "संग्रह केंद्र पर लौटाएँ") +
          "</button>"
        : "") +
      (!r.stage
        ? "<button type=button id=cancel>Release reservation</button>"
        : ""),
    r.stage ? "Mark delivered" : "Mark picked up",
    () => send({ ...data, op: "next", pin: $("#deliveryPin")?.value }),
  );
  if (r.declined) {
    form.querySelector(".primary").remove();
    form.onsubmit = (e) => e.preventDefault();
    form.querySelector("p").textContent +=
      " · Shelter declined this load. Delivery paused.";
  } else if (!r.transfer && role === "coordinator") {
    const refuse = document.createElement("button");
    refuse.type = "button";
    refuse.textContent = "Shelter no longer needs this load";
    refuse.onclick = () => send({ ...data, op: "decline" });
    form.append(refuse);
  }
  if (options) {
    function destination() {
      const b = +$("#dest").value;
      const n = Math.min(r.n, sites[b].n),
        left = r.n - n;
      const origin = r.stage ? r.b : r.a;
      $("#redirectHint").innerHTML =
        '<div id="journey"></div><p>' +
        sites[origin].name +
        " → " +
        sites[b].name +
        " · " +
        distance(origin, b).toFixed(1) +
        travel([origin, b]) +
        "</p><b>" +
        (left
          ? tr(
              left + " remain on hold with the volunteer",
              left + " वस्तुएँ स्वयंसेवक के पास रहेंगी",
            )
          : tr("Entire load", "पूरा सामान")) +
        "</b>";
      journey([origin, b]);
      $("#redirect").textContent = tr(
        "Redirect " + n + " items",
        n + " वस्तुएँ भेजें",
      );
      $("#redirect").onclick = () => send({ ...data, op: "redirect", b, n });
    }
    $("#dest").onchange = destination;
    destination();
  }
  if ($("#returnStock"))
    $("#returnStock").onclick = () =>
      modal(
        tr("Confirm physical return", "वापसी की पुष्टि करें"),
        "<p>" +
          r.n +
          " " +
          sites[r.a].item +
          " → " +
          sites[r.a].name +
          "</p><p>" +
          tr(
            "Confirm only after the hub receives these items. This restores available stock.",
            "केंद्र को सामान वापस मिलने के बाद ही पुष्टि करें। इससे भंडार बढ़ेगा।",
          ) +
          "</p>",
        tr("Confirm return", "वापसी पक्की करें"),
        () => send({ ...data, op: "return" }),
      );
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
              headers: roomHeaders,
              method: "POST",
              body: JSON.stringify({
                ...body,
                actor: { role, facility, name: user },
              }),
            }
          : { headers: roomHeaders },
      ),
      raw = await res.text();
    if (token !== seq) return;
    if (!res.ok && res.status !== 409) throw Error("Server error");
    const data = JSON.parse(raw);
    $("#live").textContent = "Live";
    $("#connection").hidden = true;
    $("#live").classList.remove("urgent");
    if (!body && box.open) return;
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
      if (res.ok && target) {
        page = target;
        filterPage = -1;
        if (document.body.classList.contains("wide-map")) expandMap();
        window.scrollTo(0, 0);
      }
    }
    if (last !== raw || body) {
      const added = sites.length < data.sites.length;
      if (
        !body &&
        last &&
        data.events?.[0] &&
        data.events[0].uid !== events[0]?.uid
      )
        notify(
          (actions[data.events[0].op] || data.events[0].op) +
            " · " +
            (data.events[0].site || "Operations"),
        );
      events = data.events || [];
      sites = data.sites;
      runs = data.runs;
      holdMinutes = data.settings?.staleMinutes || 30;
      pinRequired = !!data.settings?.requirePin;
      if (!last || added)
        map.fitBounds(
          sites.map((s, i) => loc(i)),
          { padding: [36, 36] },
        );
      render();
      last = raw;
      if (res.status === 409 && ["claim", "batch"].includes(body?.op))
        showAlternatives(body);
      if (res.ok && body?.op === "receive" && events[0]?.remaining)
        notify(
          tr(
            "Receipt saved. " +
              events[0].remaining +
              " items need redirection.",
            "प्राप्ति दर्ज हुई। " +
              events[0].remaining +
              " वस्तुओं के लिए नया गंतव्य चुनें।",
          ),
        );
    }
  } catch (e) {
    console.error(e);
    $("#live").textContent = "Offline";
    $("#live").classList.add("urgent");
    $("#connection").hidden = false;
    $("#connection").textContent = tr(
      "Connection lost. Showing the last update while we reconnect.",
      "कनेक्शन टूट गया। फिर से जुड़ने तक पिछला अपडेट दिख रहा है।",
    );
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
