import { askCopilot } from "./backend/copilot.mjs";
import { forecast } from "./backend/weather.mjs";
import { seed, submit, room, recover } from "./backend/domain.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.DB || "warmroute.db");
db.exec("CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY, data TEXT)");
db.prepare("INSERT OR IGNORE INTO state VALUES(1,?)").run(JSON.stringify(seed));
db.exec(
  "CREATE TABLE IF NOT EXISTS demos(room TEXT PRIMARY KEY,data TEXT,expires INTEGER)",
);
db.exec(
  "CREATE TABLE IF NOT EXISTS proofs(path TEXT PRIMARY KEY, data TEXT, expires INTEGER)",
);
function sweep(key = "main") {
  const main = key === "main";
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = main
      ? db.prepare("SELECT data FROM state WHERE id=1").get()
      : db.prepare("SELECT data FROM demos WHERE room=?").get(key);
    if (row) {
      const s = JSON.parse(row.data);
      if (recover(s)) {
        if (main)
          db.prepare("UPDATE state SET data=? WHERE id=1").run(
            JSON.stringify(s),
          );
        else
          db.prepare("UPDATE demos SET data=? WHERE room=?").run(
            JSON.stringify(s),
            key,
          );
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
setInterval(() => sweep(), 15000).unref();
const tiles = new Map();
createServer(async (req, res) => {
  try {
    const path = req.url.split("?")[0];
    if (/^\/tiles\/(1[0-9])\/\d{1,6}\/\d{1,6}\.png$/.test(path)) {
      if (!tiles.has(path)) {
        if (tiles.size >= 256) tiles.delete(tiles.keys().next().value);
        const pending = run(
          "curl",
          [
            "-fsS",
            "-A",
            "WarmRoute/1.0 (+https://github.com/SiegingPrism/WarmRoute)",
            "--max-time",
            "8",
            "https://tile.openstreetmap.org/" + path.slice(7),
          ],
          { encoding: "buffer" },
        ).catch((error) => {
          tiles.delete(path);
          throw error;
        });
        tiles.set(path, pending);
        setTimeout(() => {
          if (tiles.get(path) === pending) tiles.delete(path);
        }, 604800000).unref();
      }
      const { stdout } = await tiles.get(path);
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=604800",
      });
      res.end(stdout);
      return;
    }
    if (path === "/weather") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      res.end(
        JSON.stringify(
          await forecast(async (url) =>
            JSON.parse(
              (await run("curl", ["-fsS", "--max-time", "5", url])).stdout,
            ),
          ),
        ),
      );
      return;
    }
    if (path === "/copilot" && req.method === "POST") {
      let body = "";
      for await (const part of req) {
        body += part;
        if (body.length > 4096) throw Error();
      }
      const key = room(req.headers["x-demo"]);
      const row =
        key !== "main"
          ? db.prepare("SELECT data FROM demos WHERE room=?").get(key)
          : db.prepare("SELECT data FROM state WHERE id=1").get();
      const s = JSON.parse(row?.data || JSON.stringify(seed));
      const { prompt } = JSON.parse(body || "{}");
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(await askCopilot(prompt, s)));
      return;
    }
    if (path === "/api") {
      const key = room(req.headers["x-demo"]);
      const demo = key !== "main";
      const get = () =>
        JSON.parse(
          (demo
            ? db.prepare("SELECT data FROM demos WHERE room=?").get(key)
            : db.prepare("SELECT data FROM state WHERE id=1").get()
          )?.data || JSON.stringify(seed),
        );

      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      if (req.method === "POST") {
        let body = "";
        for await (const part of req) {
          body += part;
          if (body.length > 24576) throw Error();
        }
        sweep(key);
        db.exec("BEGIN IMMEDIATE");
        try {
          const s = get();
          const proof = submit(s, body);
          if (proof) {
            db.prepare("DELETE FROM proofs WHERE expires<?").run(Date.now());
            db.prepare("INSERT INTO proofs VALUES(?,?,?)").run(
              proof.path,
              proof.data,
              demo ? Date.now() + 3600000 : null,
            );
          }
          if (demo) {
            db.prepare("DELETE FROM demos WHERE expires<?").run(Date.now());
            db.prepare("INSERT OR REPLACE INTO demos VALUES(?,?,?)").run(
              key,
              JSON.stringify(s),
              Date.now() + 3600000,
            );
          } else db.prepare("UPDATE state SET data=?").run(JSON.stringify(s));
          db.exec("COMMIT");
        } catch {
          db.exec("ROLLBACK");
          res.statusCode = 409;
        }
      }
      if (req.method !== "POST") sweep(key);
      res.end(JSON.stringify(get()));
      return;
    }
    if (path.startsWith("/proof/")) {
      const row = db
        .prepare(
          "SELECT data FROM proofs WHERE path=? AND (expires IS NULL OR expires>?)",
        )
        .get(path, Date.now());
      if (!row) throw Error();
      res.writeHead(200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
      });
      return res.end(Buffer.from(row.data, "base64"));
    }
    const f = path === "/" ? "index.html" : path.slice(1);
    if (!/^[\w.-]+$/.test(f)) throw Error();
    res.setHeader(
      "Content-Type",
      {
        js: "text/javascript",
        css: "text/css",
        html: "text/html",
        webmanifest: "application/manifest+json",
        woff2: "font/woff2",
      }[f.split(".").pop()] || "application/octet-stream",
    );
    res.end(readFileSync("public/" + f));
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(process.env.PORT || 3000);
