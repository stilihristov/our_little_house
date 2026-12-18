/* ---- import: Google Takeout (Saved places .json, list .csv) and My Maps / other .kml ---- */
function csv(t) {
  const rows = [];
  let r = [],
    c = "",
    q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          c += '"';
          i++;
        } else q = false;
      } else c += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      r.push(c);
      c = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      r.push(c);
      c = "";
      if (r.length > 1 || r[0]) rows.push(r);
      r = [];
    } else c += ch;
  }
  if (c || r.length) {
    r.push(c);
    rows.push(r);
  }
  return rows;
}
function coordinatesFromUrl(url) {
  const match =
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(url) ??
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(url);
  return match ? [Number(match[1]), Number(match[2])] : [];
}

function coordinate(raw) {
  if (typeof raw === "number") return raw;
  return typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
}

function validPoint(lat, lng) {
  // Takeout uses the origin as a placeholder when no position is available.
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}
export function parsePlaces(name, text) {
  const out = [];
  let skipped = 0;
  if (/\.kml$/i.test(name) || /^\s*<\?xml|^\s*<kml/i.test(text)) {
    const d = new DOMParser().parseFromString(text, "text/xml");
    if (d.querySelector("parsererror")) return { out, skipped, bad: true };
    d.querySelectorAll("Placemark").forEach((p) => {
      const n = p.querySelector("name")?.textContent?.trim(),
        c = p.querySelector("Point coordinates")?.textContent?.trim();
      if (!n || !c) {
        skipped++;
        return;
      }
      const [ln, la] = c.split(",").map(coordinate);
      validPoint(la, ln) ? out.push({ text: n, lat: la, lng: ln }) : skipped++;
    });
  } else if (/^\s*[\[{]/.test(text)) {
    let j;
    try {
      j = JSON.parse(text);
    } catch (e) {
      return { out, skipped, bad: true };
    }
    if (!Array.isArray(j?.features)) return { out, skipped, bad: true };
    j.features.forEach((f) => {
      const p = f?.properties || {},
        g = f?.geometry?.coordinates,
        n = (p.Title || p.title || p.name || p.Name || p.location?.name || "").toString().trim();
      let la, ln;
      if (Array.isArray(g) && g.length >= 2) {
        ln = coordinate(g[0]);
        la = coordinate(g[1]);
      }
      if (!validPoint(la, ln)) {
        const u = p.google_maps_url || p["Google Maps URL"] || p.url || "";
        [la, ln] = coordinatesFromUrl(u);
      }
      n && validPoint(la, ln) ? out.push({ text: n, lat: la, lng: ln }) : skipped++;
    });
  } else {
    const rows = csv(text),
      h = (rows.shift() || []).map((x) => x.trim().toLowerCase()),
      ti = h.indexOf("title"),
      ui = h.indexOf("url");
    rows.forEach((r) => {
      const n = (r[ti >= 0 ? ti : 0] || "").trim(),
        u = r[ui >= 0 ? ui : 2] || "";
      const [lat, lng] = coordinatesFromUrl(u);
      if (n && validPoint(lat, lng)) out.push({ text: n, lat, lng });
      else skipped++;
    });
  }
  return { out, skipped };
}
