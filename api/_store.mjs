import { seed, change } from "../backend/domain.mjs";

const memory = new Map();
const MAX_DEMO_ROOMS = 200;
const DEMO_TTL_MS = 3600000;

function kvConfig() {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token =
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    "";
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function kvCmd(cfg, cmd) {
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(cmd),
  });
  if (!res.ok) throw Error("KV request failed");
  return res.json();
}

function pruneMemory() {
  const now = Date.now();
  for (const [k, v] of memory) {
    if (k !== "main" && v.expires && v.expires < now) memory.delete(k);
  }
  while (memory.size > MAX_DEMO_ROOMS) {
    const oldest = [...memory.keys()].find((k) => k !== "main");
    if (!oldest) break;
    memory.delete(oldest);
  }
}

export async function getState(key) {
  const cfg = kvConfig();
  if (cfg) {
    const { result } = await kvCmd(cfg, ["GET", `warmroute:${key}`]);
    return result ? JSON.parse(result) : structuredClone(seed);
  }
  pruneMemory();
  const entry = memory.get(key);
  return entry ? structuredClone(entry.state) : structuredClone(seed);
}

export async function mutateState(key, payload) {
  const cfg = kvConfig();
  if (cfg) {
    const redisKey = `warmroute:${key}`;
    const { result } = await kvCmd(cfg, ["GET", redisKey]);
    const current = result ? JSON.parse(result) : structuredClone(seed);
    try {
      change(current, payload);
    } catch {
      const latest = await getState(key);
      return { status: 409, state: latest };
    }
    const serialized = JSON.stringify(current);
    if (Buffer.byteLength(serialized) > 390000) {
      return { status: 413, state: {} };
    }
    const cmd =
      key !== "main"
        ? ["SET", redisKey, serialized, "EX", "3600"]
        : ["SET", redisKey, serialized];
    await kvCmd(cfg, cmd);
    return { status: 200, state: current };
  }

  pruneMemory();
  const entry = memory.get(key);
  const current = entry ? structuredClone(entry.state) : structuredClone(seed);
  try {
    change(current, payload);
  } catch {
    const latest = memory.get(key);
    return {
      status: 409,
      state: latest ? structuredClone(latest.state) : structuredClone(seed),
    };
  }
  const serialized = JSON.stringify(current);
  if (Buffer.byteLength(serialized) > 390000) {
    return { status: 413, state: {} };
  }
  memory.set(key, {
    state: current,
    expires: key !== "main" ? Date.now() + DEMO_TTL_MS : 0,
  });
  return { status: 200, state: structuredClone(current) };
}

export async function readBody(req, maxLen = 24576) {
  if (typeof req.body === "string") {
    if (req.body.length > maxLen) throw Error("Body too large");
    return req.body;
  }
  if (req.body && typeof req.body === "object") {
    const s = JSON.stringify(req.body);
    if (s.length > maxLen) throw Error("Body too large");
    return s;
  }
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > maxLen) throw Error("Body too large");
  }
  return body;
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}
