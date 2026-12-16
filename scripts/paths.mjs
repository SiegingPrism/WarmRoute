import { seed } from "../backend/domain.mjs";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
// Traverse each directed edge once, allowing reversals at each waypoint.
const sites = seed.sites;
const edges = sites.map((_, i) =>
  sites.map((_, j) => j).filter((j) => i !== j),
);
const tour = [];
function visit(i) {
  while (edges[i].length) visit(edges[i].pop());
  tour.push(i);
}
visit(0);
tour.reverse();
const coords = tour.map((i) => [sites[i].y, sites[i].x]).join(";");
const url =
  "https://router.project-osrm.org/route/v1/driving/" +
  coords +
  "?steps=true&overview=false&geometries=geojson&continue_straight=false";
const data = JSON.parse(
  execFileSync("curl", ["-fsS", "--max-time", "45", url], { maxBuffer: 20e6 }),
);
const paths = {};
data.routes[0].legs.forEach((leg, i) => {
  const points = leg.steps.flatMap((s) =>
    s.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
  );
  paths[tour[i] + "-" + tour[i + 1]] = points.filter(
    (p, j) => !j || p.join() !== points[j - 1].join(),
  );
});
if (Object.keys(paths).length !== sites.length * (sites.length - 1))
  throw Error("Missing route");
writeFileSync(
  "public/paths.js",
  "// OSRM routes from OpenStreetMap contributors. See scripts/paths.mjs\nconst paths=" +
    JSON.stringify(paths) +
    ";\n",
);
