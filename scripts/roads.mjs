import { seed } from "../backend/domain.mjs";
import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
const coords = seed.sites.map((s) => [s.y, s.x]);
const url =
  "https://router.project-osrm.org/table/v1/driving/" +
  coords.join(";") +
  "?annotations=distance,duration";
const { distances, durations } = JSON.parse(
  process.argv[2]
    ? readFileSync(process.argv[2])
    : execFileSync("curl", ["-fsS", "--max-time", "20", url]),
);
for (const matrix of [distances, durations]) {
  if (
    matrix.length !== coords.length ||
    matrix.some(
      (row) =>
        row.length !== coords.length ||
        row.some((x) => !Number.isFinite(x) || x < 0),
    )
  )
    throw Error("Incomplete road matrix");
}
writeFileSync(
  "public/roads.js",
  "// Generated with scripts/roads.mjs from OSRM and OpenStreetMap.\nconst roads=" +
    JSON.stringify({ coords, distances, durations }) +
    ";\n",
);
