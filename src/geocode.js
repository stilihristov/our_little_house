import { setTimeout as delay } from "node:timers/promises";
import { validPosition } from "./items.js";

export function createSearch(request = fetch) {
  let nextRequest = 0;
  return async function search(query) {
    // Reserve a slot before yielding so concurrent searches stay spaced out.
    const now = Date.now();
    const start = Math.max(now, nextRequest);
    nextRequest = start + 1100;
    if (start > now) await delay(start - now);

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams({ format: "jsonv2", limit: 5, q: query });
    const response = await request(url, {
      headers: {
        "User-Agent": "Shmuland/1.1 (https://github.com/stilihristov/our_little_house)",
        "Accept-Language": "en",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Place search failed");
    const rows = await response.json();
    return rows
      .slice(0, 5)
      .map((row) => ({
        name: String(row.display_name || row.name || "").slice(0, 160),
        short: String(row.name || row.display_name || query)
          .split(",")[0]
          .slice(0, 120),
        lat: Number(row.lat),
        lng: Number(row.lon),
      }))
      .filter((place) => validPosition(place.lat, place.lng));
  };
}
