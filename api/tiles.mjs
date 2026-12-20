export default async function handler(req, res) {
  const { z, x, y } = req.query || {};
  if (
    !/^1[0-9]$/.test(String(z || "")) ||
    !/^\d{1,6}$/.test(String(x || "")) ||
    !/^\d{1,6}$/.test(String(y || ""))
  ) {
    res.statusCode = 400;
    return res.end("Invalid tile");
  }
  try {
    const upstream = await fetch(
      `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
      {
        headers: { "User-Agent": "WarmRoute/1.0" },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!upstream.ok) {
      res.statusCode = upstream.status;
      return res.end();
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.statusCode = 200;
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=86400");
    return res.end(buf);
  } catch {
    res.statusCode = 502;
    return res.end();
  }
}
