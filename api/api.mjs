import { room } from "../backend/domain.mjs";
import { getState, mutateState, readBody, sendJson } from "./_store.mjs";

export default async function handler(req, res) {
  let key;
  try {
    key = room(req.headers["x-demo"]);
  } catch {
    return sendJson(res, 400, { error: "Invalid room" });
  }

  try {
    if (req.method === "POST") {
      let payload;
      try {
        const raw = await readBody(req, 24576);
        payload = JSON.parse(raw || "{}");
      } catch {
        return sendJson(res, 400, { error: "Invalid JSON body" });
      }
      const { status, state } = await mutateState(key, payload);
      return sendJson(res, status, state);
    }
    if (req.method === "GET") {
      return sendJson(res, 200, await getState(key));
    }
    return sendJson(res, 405, { error: "Method not allowed" });
  } catch {
    return sendJson(res, 500, { error: "Server error" });
  }
}
