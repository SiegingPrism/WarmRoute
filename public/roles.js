let role = sessionStorage.role || "coordinator",
  facility = Number(sessionStorage.facility || 4);
function switchRole(value) {
  role = sessionStorage.role = value;
  if (role === "hub" || role === "shelter") {
    facility = sites.findIndex((s) => s.type === Number(role === "shelter"));
    sessionStorage.facility = facility;
  }
  go(role === "volunteer" ? 1 : 0);
}
function distance(i, j) {
  return useRoads([i, j])
    ? roads.distances[i][j] / 1000
    : map.distance(loc(i), loc(j)) / 1000;
}
function useRoads(path = sites.map((_, i) => i)) {
  return (
    typeof roads !== "undefined" &&
    path.every(
      (i) =>
        roads.coords[i]?.[0] === sites[i].y &&
        roads.coords[i][1] === sites[i].x,
    )
  );
}
function travel(path) {
  if (!useRoads(path))
    return path.some((v, i) => i && useRoads([path[i - 1], v]))
      ? " km · road and straight-line estimates"
      : " km straight-line";
  return (
    " km by road · ~" +
    Math.ceil(
      path
        .slice(1)
        .reduce((sum, id, i) => sum + roads.durations[path[i]][id], 0) / 60,
    ) +
    " min"
  );
}
function directions(path) {
  const points = path.map((i) => loc(i).join(","));
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("travelmode", "driving");
  if (points.length > 1) url.searchParams.set("origin", points[0]);
  if (points.length > 2)
    url.searchParams.set("waypoints", points.slice(1, -1).join("|"));
  url.searchParams.set("destination", points.at(-1));
  return (
    '<a class="directions" target="_blank" rel="noopener noreferrer" href="' +
    url +
    '">Directions in Google Maps ↗</a>'
  );
}
function roleView() {
  const mode = demo ? "coordinator" : role;
  document.body.dataset.mode = mode;
  $("#role").value = mode;
  $("#rolebar").hidden = !!demo;
  const local = ["shelter", "hub"].includes(mode);
  const volunteer = mode === "volunteer";
  $("#location").hidden = !local;
  $("#update").hidden = volunteer || local;
  $("#launch").hidden = mode !== "coordinator";
  $("#source").innerHTML =
    "Demo data · " +
    (typeof roads !== "undefined"
      ? 'Driving estimates via OSRM · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · New locations use straight-line estimates · No live traffic'
      : "Straight-line distances") +
    " · Route markers are illustrative";
  if (mode === "coordinator") return;
  if (volunteer) {
    if (!page) $("#heading").textContent = "Volunteer overview";
    return;
  }
  $("#location").innerHTML = sites
    .map((s, i) =>
      s.type === Number(mode === "shelter")
        ? '<option value="' +
          i +
          '" ' +
          (i === facility ? "selected" : "") +
          ">" +
          s.name +
          "</option>"
        : "",
    )
    .join("");
  const shelter = mode === "shelter",
    site = sites[facility];
  $("#heading").textContent = site.name;
  $("#subtitle").textContent = shelter
    ? "Review incoming deliveries and adjust outstanding needs."
    : "Track stock and upcoming volunteer collections.";
  for (const id of ["#stats", "#grid", "#dispatch"]) $(id).hidden = true;
  const jobs = runs
    .map((r, id) => ({ ...r, id }))
    .filter((r) => (shelter ? r.b : r.a) === facility && r.stage < 2);
  const incoming = jobs
    .filter((r) => !r.declined && (shelter || !r.stage))
    .reduce((sum, r) => sum + r.n, 0);
  const action = shelter ? "Update request" : "Update stock";
  $("#list").innerHTML =
    '<div class="facility"><article class=entry><span>' +
    site.item +
    (shelter ? " still needed" : " available") +
    "</span><h1>" +
    site.n +
    "</h1>" +
    btn(action, "edit(" + facility + ")") +
    "</article><article class=entry><span>" +
    (shelter ? "Items expected" : "Items awaiting pickup") +
    "</span><h1>" +
    incoming +
    "</h1><p>" +
    (shelter
      ? site.urgent
        ? "Urgent request"
        : "Standard request"
      : "Reserved items excluded from stock") +
    "</p></article></div><article><div class=row><h2>" +
    (shelter ? "Incoming deliveries" : "Active collections") +
    "</h2></div>" +
    (jobs
      .map(
        (r) =>
          "<div class=line><b>" +
          sites[shelter ? r.a : r.b].name +
          "</b><span>" +
          r.n +
          " " +
          site.item +
          deadline(r) +
          "</span>" +
          r.user +
          '<small class="' +
          (r.declined ? "urgent" : "") +
          '">' +
          (r.declined ? "On hold" : r.stage ? "In transit" : "Claimed") +
          "</small>" +
          (shelter && !r.declined
            ? (r.stage === 1
                ? btn("Verify receipt", "verify(" + r.id + ")")
                : "") + btn("Decline load", "decline(" + r.id + ")")
            : "") +
          "</div>",
      )
      .join("") || "<p class=entry>No active runs for this location.</p>") +
    "</article>";
}
function decline(id) {
  const r = runs[id];
  modal(
    "Decline this load?",
    "<p>" +
      r.user +
      " will be asked to redirect " +
      r.n +
      " " +
      sites[r.a].item +
      ". Your open request stays unchanged.</p>",
    "Confirm decline",
    () => send({ op: "decline", id, v: r.key }),
  );
}
