function routeLine(target, a, b, color, paused = false) {
  const points =
    useRoads([a, b]) && typeof paths !== "undefined" && paths[a + "-" + b];
  const line = points || [loc(a), loc(b)];
  const dashArray = paused || !points ? "6 7" : null;
  L.polyline(line, {
    weight: 8,
    color: "white",
    opacity: 0.82,
    dashArray,
    interactive: false,
  }).addTo(target);
  L.polyline(line, { weight: 4, color, dashArray, interactive: false }).addTo(
    target,
  );
  return line;
}
let inset;
function clearJourney() {
  inset?.remove();
  inset = null;
}
function journey(stops) {
  clearJourney();
  const el = $("#journey");
  if (!el || !stops) return;
  inset = L.map(el, {
    scrollWheelZoom: false,
    zoomControl: false,
    dragging: false,
    touchZoom: false,
    doubleClickZoom: false,
    boxZoom: false,
    keyboard: false,
    attributionControl: false,
  });
  L.tileLayer("/tiles/{z}/{x}/{y}.png", { minZoom: 10, maxZoom: 18 }).addTo(
    inset,
  );
  const points = [];
  stops.forEach((stop, i) => {
    if (i) points.push(...routeLine(inset, stops[i - 1], stop, "#1b657e"));
    L.marker(loc(stop), {
      interactive: false,
      icon: L.divIcon({
        className: "numbered",
        html:
          '<b style="background:' +
          colors[sites[stop].type] +
          '">' +
          (i + 1) +
          "</b>",
        iconSize: [26, 26],
      }),
    }).addTo(inset);
  });
  inset.fitBounds(points, { padding: [20, 20], maxZoom: 14 });
  L.control
    .attribution({ prefix: false })
    .addAttribution(
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    )
    .addTo(inset);
}
function deadline(r) {
  if (r.stage || !r.expiresAt) return "";
  return '<time class=deadline data-until="' + r.expiresAt + '"></time>';
}
function tick() {
  document.querySelectorAll(".deadline").forEach((el) => {
    const mins = Math.ceil((Number(el.dataset.until) - Date.now()) / 60000);
    const hi = document.documentElement.lang === "hi";
    const label =
      mins <= 0
        ? hi
          ? "समय समाप्त"
          : "Hold expired"
        : hi
          ? mins + " मिनट शेष"
          : mins + " min left";
    if (el.textContent !== label) el.textContent = label;
    el.classList.toggle("soon", mins <= 5);
    if (mins <= 0 && el.closest("dialog")) {
      const submit = form.querySelector(".primary");
      if (submit) submit.disabled = true;
    }
  });
}
setInterval(tick, 5000);
