import { forecast } from "../backend/weather.mjs";
import { sendJson } from "./_store.mjs";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed" });
  }
  try {
    return sendJson(res, 200, await forecast());
  } catch {
    return sendJson(res, 200, null);
  }
}
