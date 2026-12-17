document
  .querySelector("#railart .city")
  .append(document.querySelector("#art svg").cloneNode(true));
// Dashboard controls use site indexes, which stay stable as the network grows.
let spotlight = null,
  mapFilter = "all",
  filterPage = -1;
const tr = (en, hi) => (document.documentElement.lang === "hi" ? hi : en);
function fitAll() {
  if (!$("#tileNotice").hidden) tiles.redraw();
  spotlight = null;
  hidden.clear();
  mapFilter = "all";
  map.closePopup();
  draw();
  map.fitBounds(
    sites.map((_, i) => loc(i)),
    { padding: [46, 48], maxZoom: 14, animate: false },
  );
}
function expandMap() {
  const active = document.body.classList.toggle("wide-map");
  const button = $("#expandMap");
  button.innerHTML = icon(active ? "minimize-2" : "maximize-2");
  button.setAttribute(
    "aria-label",
    active ? tr("Close map", "नक्शा बंद करें") : tr("Expand map", "नक्शा फैलाएँ"),
  );
  paint();
  map.invalidateSize();
  if (spotlight) zoomRoute();
  else if (active && mapFilter === "all")
    map.fitBounds(
      sites.map((_, i) => loc(i)),
      { padding: [60, 70], maxZoom: 15, animate: false },
    );
  else if (!active && mapFilter === "all")
    map.fitBounds(
      sites.map((_, i) => loc(i)),
      { padding: [42, 52], maxZoom: 14, animate: false },
    );
}
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !box.open &&
    document.body.classList.contains("wide-map")
  )
    expandMap();
});
function lens(mode) {
  mapFilter = mode;
  hidden.clear();
  spotlight = null;
  draw();
  const available = sites.flatMap((s, i) =>
    visibleSite(s, i) ? [loc(i)] : [],
  );
  if (available.length)
    map.fitBounds(available, { maxZoom: 14, padding: [50, 65] });
}
function visibleSite(site, i) {
  if (hidden.has(site.type)) return false;
  if (spotlight) return [spotlight.a, spotlight.b].includes(i);
  if (mapFilter === "urgent") return site.type && site.urgent && site.n > 0;
  return mapFilter === "all" || site.item === mapFilter;
}
function zoomRoute() {
  const { a, b } = spotlight;
  const pts = (useRoads([a, b]) &&
    typeof paths !== "undefined" &&
    paths[a + "-" + b]) || [loc(a), loc(b)];
  map.fitBounds(pts, {
    paddingTopLeft: [32, 60],
    paddingBottomRight: [42, 98],
    maxZoom: 15,
    animate: false,
  });
}
function previewPair(i) {
  if (demo) return;
  const { a, b } = pairs[i];
  spotlight = { a, b };
  hidden.clear();
  mapFilter = "all";
  if (page) go(0);
  else draw();
  zoomRoute();
  $("#grid>article").scrollIntoView({ block: "nearest" });
}
function focusSite(i) {
  box.close();
  hidden.clear();
  mapFilter = "all";
  spotlight = null;
  if (page) go(0);
  else draw();
  map.setView(loc(i), 15, { animate: false });
  markers.get(i)?.openPopup();
  $("#grid>article").scrollIntoView({ block: "nearest" });
}
const markers = new Map();
function mapControls() {
  $("#layers").hidden = !!demo || !!spotlight;
  $("#layers").innerHTML = ["all", "urgent", "Blankets", "Jackets"]
    .map(
      (k, i) =>
        '<button aria-pressed="' +
        (mapFilter === k) +
        '" onclick="lens(\'' +
        k +
        "')\">" +
        [tr("All sites", "सभी स्थान"), "Urgent", "Blankets", "Jackets"][i] +
        "</button>",
    )
    .join("");
  const focus = $("#focus");
  focus.hidden = !spotlight;
  if (spotlight) {
    const { a, b } = spotlight;
    const i = pairs.findIndex((p) => p.a === a && p.b === b);
    routeLine(layer, a, b, "#e9561a");
    focus.innerHTML =
      "<div><b>" +
      sites[a].name +
      " → " +
      sites[b].name +
      "</b><span>" +
      distance(a, b).toFixed(1) +
      travel([a, b]) +
      "</span></div>" +
      (i >= 0 ? btn("Claim", "claim(" + i + ")") : "") +
      '<button aria-label="Close" onclick="fitAll()">×</button>';
  }
  document.querySelectorAll("#matches .pick").forEach((el) => {
    const p = pairs[+el.dataset.pair];
    el.classList.toggle(
      "lit",
      !!spotlight && p?.a === spotlight.a && p?.b === spotlight.b,
    );
  });
}
function finder() {
  modal(
    tr("Find a location", "स्थान खोजें"),
    '<input id="query" type="search" placeholder="' +
      tr("Search by name or item", "नाम या सामान से खोजें") +
      '"><div id="results"></div>',
    "Close",
    () => box.close(),
  );
  const refresh = () => {
    const q = $("#query").value.trim().toLowerCase();
    $("#results").innerHTML =
      sites
        .map((s, i) =>
          matchText(s, q)
            ? '<button type="button" onclick="focusSite(' +
              i +
              ')">' +
              icon(icons[s.type]) +
              "<b>" +
              s.name +
              "</b><span>" +
              s.n +
              " " +
              s.item +
              "</span></button>"
            : "",
        )
        .join("") || "<p>" + tr("No sites found", "कोई स्थान नहीं मिला") + "</p>";
    paint();
  };
  $("#query").oninput = refresh;
  refresh();
}
function matchText(s, q) {
  return [s.name, s.item, hindi[s.item]].join(" ").toLowerCase().includes(q);
}
function openSection(i) {
  if (i === 2 && role === "volunteer") return go(2);
  if (i === 3) return impact();
  if (i === 2) {
    $("#list").scrollIntoView({ block: "start" });
    return;
  }
  if (role === "volunteer") return go(1);
  go(3);
  $("#scope").value = i === 0 ? "hub" : "shelter";
  applyFilters();
}
function buildFilters() {
  const el = $("#filters");
  el.hidden = demo || !page || !["coordinator", "volunteer"].includes(role);
  if (el.hidden) {
    filterPage = -1;
    return;
  }
  if (filterPage !== page) {
    filterPage = page;
    const scope =
      page === 3
        ? [
            ["hub", tr("Collection points", "संग्रह केंद्र")],
            ["shelter", tr("Shelters", "आश्रय")],
            ["urgent", tr("Urgent needs", "तत्काल माँग")],
            ["empty", tr("Zero balance", "शून्य मात्रा")],
          ]
        : page === 2
          ? [
              ["active", tr("Active", "चालू")],
              ["hold", tr("On hold", "रुका हुआ")],
              ["done", tr("Delivered", "पहुँचाया गया")],
            ]
          : [
              ["urgent", tr("Urgent only", "केवल तत्काल")],
              ["close", tr("Within 5 km", "5 किमी के अंदर")],
            ];
    el.innerHTML =
      "<label>" +
      icon("search") +
      '<input aria-label="Search" type=search id=filterText placeholder="' +
      tr("Search locations or items", "स्थान या सामान खोजें") +
      '"></label><select id=material aria-label="Item"><option value="">' +
      tr("All items", "सभी सामान") +
      '</option><option value="Blankets">Blankets</option><option value="Jackets">Jackets</option></select><select aria-label="Filter" id=scope><option value="">' +
      tr("All", "सभी") +
      "</option>" +
      scope
        .map(([v, l]) => '<option value="' + v + '">' + l + "</option>")
        .join("") +
      "</select>" +
      (page === 1
        ? '<select aria-label="Sort" id=sort><option value="rank">' +
          tr("Priority first", "प्राथमिकता पहले") +
          '</option><option value="km">' +
          tr("Nearest first", "निकटतम पहले") +
          '</option><option value="qty">' +
          tr("Largest first", "अधिक मात्रा पहले") +
          "</option></select>"
        : "") +
      btn(tr("Clear", "हटाएँ"), "clearFilters()") +
      '<span id="count"></span>';
    el.oninput = applyFilters;
  }
  applyFilters();
}
function clearFilters() {
  filterPage = -1;
  buildFilters();
  paint();
}
function applyFilters() {
  const scope = $("#scope").value,
    material = $("#material").value,
    q = $("#filterText").value.trim().toLowerCase();
  const els = [...document.querySelectorAll("#list [data-record]")];
  let n = 0;
  for (const el of els) {
    const i = +el.dataset.record;
    const r = page === 1 ? pairs[i] : page === 2 ? runs[i] : { a: i, b: i };
    const a = sites[r.a],
      b = sites[r.b];
    const ok =
      (!material || a.item === material) &&
      (matchText(a, q) || matchText(b, q)) &&
      (!scope ||
        {
          urgent: b.urgent && b.n > 0,
          close: r.d <= 5,
          hub: !a.type,
          shelter: a.type,
          empty: !a.n,
          active: r.stage < 2,
          hold: r.declined,
          done: r.stage === 2,
        }[scope]);
    el.hidden = !ok;
    if (ok) n++;
    if (page === 1)
      el.style.order =
        $("#sort").value === "km"
          ? Math.round(r.d * 1000)
          : $("#sort").value === "qty"
            ? -r.n
            : i;
  }
  $("#count").textContent = n + " / " + els.length;
  $("#nothing")?.remove();
  if (!n && els.length)
    $("#list").insertAdjacentHTML(
      "beforeend",
      "<article id=nothing class=entry>" +
        tr(
          "No matches. Try clearing the filters.",
          "कोई नतीजा नहीं। फ़िल्टर हटाकर देखें।",
        ) +
        "</article>",
    );
}
function enhance() {
  buildFilters();
  $("#avatar").title = user;
  const mine = role === "volunteer" && !demo;
  if (mine) {
    const myRuns = runs.filter((r) => r.user === user);
    const activeCard = document.querySelectorAll(".stat")[2];
    activeCard.querySelector("span").textContent = tr(
      "My active runs",
      "मेरी चालू डिलीवरी",
    );
    activeCard.querySelector("b").textContent = myRuns.filter(
      (r) => r.stage < 2,
    ).length;
  }
  const urgent = sites.filter((s) => s.urgent && s.n && s.type).length;
  const totals = [
    sites.filter((s) => !s.type && s.n).length +
      " " +
      tr("stocked hubs", "भरे केंद्र"),
    urgent + " " + tr("urgent shelters", "तत्काल आश्रय"),
    runs.filter((r) => r.stage === 1 && (!mine || r.user === user)).length +
      " " +
      tr("in transit", "रास्ते में"),
    new Set(
      runs
        .filter((r) => r.stage === 2 && !r.transfer && r.deliveredQty !== 0)
        .map((r) => r.b),
    ).size +
      " " +
      tr("served", "आश्रयों तक पहुँचे"),
  ];
  document.querySelectorAll(".stat").forEach((el, i) => {
    el.querySelector("div").insertAdjacentHTML(
      "beforeend",
      "<em>" + totals[i] + "</em>",
    );
    if (demo) return;
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.onclick = () => openSection(i);
    el.onkeydown = (e) => {
      if (["Enter", " "].includes(e.key)) {
        e.preventDefault();
        openSection(i);
      }
    };
  });
  if ($("#community") && !demo) {
    for (const [el, en, hi] of [
      ["#expandMap", "Expand map", "नक्शा फैलाएँ"],
      [".tools button", "Find location", "स्थान खोजें"],
      [".tools button:nth-child(2)", "Fit all sites", "सभी स्थान दिखाएँ"],
      ["#home", "Welcome", "स्वागत"],
    ]) {
      const item = $(el);
      if (item) {
        item.title = tr(en, hi);
        item.setAttribute("aria-label", item.title);
      }
    }
  }
  const pulse = $("#pulse");
  pulse.hidden = demo || page || role !== "coordinator" || !events.length;
  if (!pulse.hidden)
    pulse.innerHTML =
      "<article><div class=row><h2>" +
      tr("Recent activity", "हाल की गतिविधि") +
      "</h2>" +
      btn("View all", "activity()") +
      '</div><div class="timeline">' +
      events
        .slice(0, 3)
        .map(
          (e) =>
            "<div>" +
            icon(e.op === "expired" ? "timer" : "circle-check") +
            "<div><b>" +
            (actions[e.op] || e.op) +
            "</b><p>" +
            (e.site ?? "Operations") +
            " · " +
            (e.n ?? "") +
            " " +
            (e.item || "items") +
            "</p></div><time>" +
            new Date(e.at).toLocaleTimeString("en-IN", {
              timeZone: "Asia/Kolkata",
              hour: "2-digit",
              minute: "2-digit",
            }) +
            "</time></div>",
        )
        .join("") +
      "</div></article>";
}
function inventoryCard(s, i) {
  const active = runs.filter(
    (r) => r.stage < 2 && (s.type ? !r.declined && r.b === i : r.a === i),
  );
  const pending = active
    .filter((r) => s.type || !r.stage)
    .reduce((sum, r) => sum + r.n, 0);
  const total = pending + s.n;
  return (
    '<article class="entry stock" data-record="' +
    i +
    '"><div class=flex>' +
    icon(icons[s.type]) +
    "<span>" +
    (s.type ? "Shelter" : "Collection point") +
    "</span>" +
    (s.urgent && s.n ? "<small class=urgent>Urgent</small>" : "") +
    "</div><h3>" +
    s.name +
    "</h3><p><b>" +
    s.n +
    "</b> " +
    s.item +
    " " +
    (s.type ? "needed" : "available") +
    '</p><div class=meter><div style="width:' +
    (total ? (100 * pending) / total : 0) +
    '%"></div></div><p>' +
    pending +
    " " +
    (s.type ? tr("incoming", "आ रहे हैं") : tr("reserved", "आरक्षित")) +
    "</p><div class=flex>" +
    btn("Update", "edit(" + i + ")") +
    (!s.type ? btn("Donation", "donate(" + i + ")") : "") +
    btn(icon("map-pin") + tr("Map", "नक्शा"), "focusSite(" + i + ")") +
    "</div></article>"
  );
}
function showAlternatives(body) {
  const original = body.legs?.[0] || body;
  const choices = pairs
    .map((p, i) => ({ ...p, i }))
    .filter((p) => sites[p.a].item === sites[original.a]?.item)
    .sort((x, y) => Number(y.b === original.b) - Number(x.b === original.b))
    .slice(0, 3);
  modal(
    tr("Availability changed", "उपलब्धता बदल गई"),
    "<p>" +
      tr(
        "Nothing was reserved. Choose a current match to review.",
        "कोई आरक्षण नहीं हुआ। उपलब्ध विकल्प देखें।",
      ) +
      "</p>" +
      choices
        .map(
          (p) =>
            '<button class="alternative" type="button" onclick="claim(' +
            p.i +
            ')">' +
            sites[p.a].name +
            " → " +
            sites[p.b].name +
            " · " +
            p.n +
            " " +
            sites[p.a].item +
            "</button>",
        )
        .join(""),
    tr("Browse pickups", "पिकअप देखें"),
    () => {
      box.close();
      go(1);
    },
  );
}
function sitePicker() {
  clearJourney();
  inset = L.map("pinboard", {
    scrollWheelZoom: false,
    attributionControl: false,
    maxBounds: [
      [28.32, 76.7],
      [28.98, 77.5],
    ],
  }).setView([28.645, 77.208], 12);
  L.tileLayer("/tiles/{z}/{x}/{y}.png", { minZoom: 10, maxZoom: 18 }).addTo(
    inset,
  );
  L.control
    .attribution({ prefix: false })
    .addAttribution(
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    )
    .addTo(inset);
  const point = L.circleMarker([0, 0], {
    radius: 9,
    color: "white",
    weight: 3,
    fillColor: "#e9511b",
    fillOpacity: 1,
  }).addTo(inset);
  function reflect() {
    const lat = $("#lat"),
      lon = $("#lon");
    if (lat.validity.valid && lon.validity.valid) {
      const pos = [+lat.value, +lon.value];
      point.setLatLng(pos);
      if (!inset.getBounds().contains(pos)) inset.panTo(pos);
    } else point.setLatLng([0, 0]);
  }
  inset.on("click", ({ latlng }) => {
    $("#lat").value = latlng.lat.toFixed(5);
    $("#lon").value = latlng.lng.toFixed(5);
    reflect();
  });
  $("#lat").oninput = $("#lon").oninput = reflect;
}
function exportImpact() {
  const rows = [
    ["Completed (UTC)", "From", "To", "Item", "Quantity", "Confirmation"],
  ];
  for (const r of runs.filter(
    (r) => r.stage === 2 && !r.transfer && r.deliveredQty !== 0,
  ))
    rows.push([
      r.finishedAt ? new Date(r.finishedAt).toISOString() : "",
      sites[r.a].name,
      sites[r.b].name,
      sites[r.a].item,
      r.deliveredQty ?? r.n,
      r.verified ? "Shelter" : "Manual or sample",
    ]);
  const cell = (x) =>
    '"' +
    String(x)
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const csv = rows.map((row) => row.map(cell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "warmroute-deliveries.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
