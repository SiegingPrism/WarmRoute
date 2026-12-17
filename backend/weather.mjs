import { seed } from "./domain.mjs";
const shelters = seed.sites.filter((s) => s.type);
const url =
  "https://api.open-meteo.com/v1/forecast?latitude=" +
  shelters.map((s) => s.x) +
  "&longitude=" +
  shelters.map((s) => s.y) +
  "&hourly=temperature_2m&forecast_hours=12&timeformat=unixtime";
let cache,
  until = 0;
export function parse(data, now) {
  const lows = {},
    drops = {};
  if (data.length !== shelters.length) throw Error();
  data.forEach(({ hourly }, i) => {
    const { time, temperature_2m: t } = hourly;
    if (
      time.length !== 12 ||
      t.length !== 12 ||
      !t.every(Number.isFinite) ||
      time.some((x, j) => x !== Math.floor(now / 3600000) * 3600 + 3600 * j)
    )
      throw Error();
    const idx = seed.sites.indexOf(shelters[i]);
    const minT = Math.min(...t);
    lows[idx] = minT;
    drops[idx] = +(t[0] - minT).toFixed(1);
  });
  return { lows, drops, at: now };
}
export async function forecast(
  load = async (url) =>
    (await fetch(url, { signal: AbortSignal.timeout(4500) })).json(),
) {
  if (Date.now() < until) return cache;
  until = Math.min(
    Date.now() + 900000,
    (Math.floor(Date.now() / 3600000) + 1) * 3600000,
  );
  cache = load(url)
    .then((data) => parse(data, Date.now()))
    .catch(() => {
      until = Date.now() + 60000;
      return null;
    });
  return cache;
}
