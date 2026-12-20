import { room } from "../backend/domain.mjs";
import { askCopilot } from "../backend/copilot.mjs";
import { getState, readBody, sendJson } from "./_store.mjs";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed" });
  }
  let key;
  try {
    key = room(req.headers["x-demo"]);
  } catch {
    return sendJson(res, 400, { error: "Invalid room" });
  }
  try {
    const raw = await readBody(req, 4096);
    const { prompt } = JSON.parse(raw || "{}");
    const state = await getState(key);
    return sendJson(res, 200, await askCopilot(prompt, state));
  } catch {
    return sendJson(res, 400, { error: "Invalid request" });
  }
}
