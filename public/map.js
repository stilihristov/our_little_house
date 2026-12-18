import { parsePlaces } from "./places.js";

// Map pins keep the original food room identifier for database compatibility.
export function createMapRoom({ getItems, api, render, paperTo, status }) {
  const $ = (selector) => document.querySelector(selector);
  const ROOM = "food",
    NEAR_KM = 1.5;
  let map = null,
    layer = null,
    meMark = null,
    meRing = null,
    pickMark = null,
    picked = null,
    mePos = null,
    markers = new Map(),
    sig = "",
    fitted = false,
    wrap = null,
    note = null,
    geo = null,
    pop = null;

  const el = (t, c, x) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (x != null) e.textContent = x;
    return e;
  };
  const gmaps = (lat, lng) => "https://www.google.com/maps/search/?api=1&query=" + lat + "," + lng;
  function km(a, b) {
    const R = 6371,
      r = Math.PI / 180,
      dLa = (b.lat - a.lat) * r,
      dLo = (b.lng - a.lng) * r,
      h =
        Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const fmt = (d) =>
    d < 1
      ? Math.round((d * 1000) / 10) * 10 + " m"
      : (d < 10 ? d.toFixed(1) : Math.round(d)) + " km";

  function build() {
    wrap = el("div", "mapwrap");
    wrap.id = "mapwrap";
    const box = el("div");
    box.id = "map";
    const tools = el("div", "mtools");
    const near = el("button", "mbtn", "Near me");
    near.type = "button";
    near.onclick = () => locate(true);
    const imp = el("label", "mbtn", "Import");
    const file = el("input");
    file.type = "file";
    file.accept = ".json,.geojson,.kml,.csv,.txt";
    file.hidden = true;
    imp.append(file);
    file.onchange = () => {
      if (file.files[0]) importFile(file.files[0]);
      file.value = "";
    };
    note = el("span", "mnote");
    tools.append(near, imp, note);
    geo = el("div", "geo");
    wrap.append(box, tools, geo);
    $("#f").before(wrap);
    map = L.map(box, { zoomControl: true, attributionControl: true, worldCopyJump: true }).setView(
      [42.7, 25.3],
      6,
    );
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      referrerPolicy: "strict-origin-when-cross-origin",
    }).addTo(map);
    layer = L.layerGroup().addTo(map);
    map.on("click", (e) => pick(e.latlng.lat, e.latlng.lng));
    map.on("move", () => paper(false));
  }
  function pick(lat, lng) {
    picked = { lat, lng };
    if (pickMark) pickMark.remove();
    pickMark = L.marker([lat, lng], {
      icon: L.divIcon({ className: "pin pick", iconSize: [18, 18] }),
    }).addTo(map);
    geo.replaceChildren(el("span", "ghint", "Spot chosen — type a name below and press Add."));
    $("#newItem").focus();
  }
  function clearPick() {
    picked = null;
    if (pickMark) {
      pickMark.remove();
      pickMark = null;
    }
    geo.replaceChildren();
  }

  // the paper map on the table follows this map: same panning, same zoom feel
  function paper(kick) {
    if (!map) return;
    const p = map.project(map.getCenter(), map.getZoom());
    paperTo(p.x / 700, -p.y / 700, kick);
  }
  const mapResize = () => {
    if (map && !wrap.hidden) map.invalidateSize();
  };
  const mapOpen = (on) => {
    if (!on) {
      if (wrap) {
        wrap.hidden = true;
        clearPick();
      }
      return;
    }
    if (typeof L === "undefined") return;
    if (!map) build();
    wrap.hidden = false;
    fitted = false;
    sig = null;
    render();
    paper(true);
    setTimeout(() => {
      map.invalidateSize();
      syncFit();
    }, 520); // the panel is still sliding in
    if (navigator.permissions)
      navigator.permissions
        .query({ name: "geolocation" })
        .then((p) => {
          if (p.state === "granted") locate(false);
        })
        .catch(() => {});
  };

  function locate(user) {
    if (!navigator.geolocation) {
      note.textContent = "No location on this device";
      return;
    }
    note.textContent = "Locating…";
    navigator.geolocation.getCurrentPosition(
      (p) => {
        sig = null;
        mePos = { lat: p.coords.latitude, lng: p.coords.longitude };
        if (meMark) meMark.remove();
        if (meRing) meRing.remove();
        meMark = L.marker([mePos.lat, mePos.lng], {
          icon: L.divIcon({ className: "pin me", iconSize: [16, 16] }),
          interactive: false,
          zIndexOffset: 900,
        }).addTo(map);
        meRing = L.circle([mePos.lat, mePos.lng], {
          radius: NEAR_KM * 1000,
          color: "#e8e8e8",
          weight: 1,
          fillOpacity: 0.04,
          interactive: false,
        }).addTo(map);
        if (user) map.flyTo([mePos.lat, mePos.lng], 14, { duration: 1.2 });
        render();
        summary();
      },
      () => {
        note.textContent = user ? "Allow location to see what is near you" : "";
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }

  function pins() {
    return getItems().filter((i) => i.room === ROOM && i.lat != null && !i.done);
  }
  function summary() {
    if (!note) return;
    if (!mePos) {
      note.textContent = "";
      return;
    }
    const n = pins().filter((i) => km(mePos, i) <= NEAR_KM).length;
    note.textContent = n
      ? n + (n > 1 ? " places" : " place") + " within " + NEAR_KM + " km"
      : "Nothing within " + NEAR_KM + " km";
  }

  // called by render() with the rows of this room that are on screen
  const mapSync = (rows) => {
    if (!map || !rows) return;
    const s = rows.map((r) => r.id + (r.done ? 1 : 0) + (r.fav ? 1 : 0) + r.text).join("|");
    if (s === sig) {
      summary();
      return;
    }
    sig = s;
    layer.clearLayers();
    markers.clear();
    rows.forEach((i) => {
      const near = mePos && km(mePos, i) <= NEAR_KM;
      const m = L.marker([i.lat, i.lng], {
        icon: L.divIcon({
          className:
            "pin" + (i.done ? " seen" : "") + (near ? " near" : "") + (i.fav ? " fav" : ""),
          iconSize: [16, 16],
        }),
      }).addTo(layer);
      m.on("click", () => {
        map.flyTo([i.lat, i.lng], Math.max(map.getZoom(), 15), { duration: 0.8 });
        popup(i, m);
      });
      markers.set(i.id, m);
    });
    summary();
    if (!fitted) syncFit();
  };
  function syncFit() {
    if (!map) return;
    map.invalidateSize();
    const r = pins();
    if (!r.length || fitted) return;
    fitted = true;
    if (mePos) return;
    map.fitBounds(L.latLngBounds(r.map((i) => [i.lat, i.lng])), { padding: [30, 30], maxZoom: 15 });
  }
  function popup(i, m) {
    const d = el("div", "mpop");
    d.append(el("b", null, i.text));
    if (mePos) d.append(el("div", "mdist", fmt(km(mePos, i)) + " from you"));
    const a = el("a", null, "Open in Google Maps ↗");
    a.href = gmaps(i.lat, i.lng);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    d.append(a);
    m.bindPopup(d, { closeButton: false }).openPopup();
  }

  // list rows: the name flies to the pin, with the distance and a link out
  const mapRow = (i, t) => {
    t.classList.add("link");
    t.onclick = () => {
      if (!map) return;
      map.flyTo([i.lat, i.lng], Math.max(map.getZoom(), 15), { duration: 0.8 });
      const m = markers.get(i.id);
      if (m) popup(i, m);
    };
    if (mePos) t.append(el("small", "dist", fmt(km(mePos, i))));
    const a = el("a", "out", "↗");
    a.href = gmaps(i.lat, i.lng);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = "Open in Google Maps";
    a.setAttribute("aria-label", "Open in Google Maps");
    a.onclick = (e) => e.stopPropagation();
    t.append(a);
  };
  const mapOrder = (rows) =>
    mePos ? rows.slice().sort((a, b) => km(mePos, a) - km(mePos, b)) : rows;

  // the Add box: names a spot you tapped, or searches an address / place name
  const mapAdd = async (v, input) => {
    if (picked) {
      if (!(await create(v, picked.lat, picked.lng))) return;
      input.value = "";
      clearPick();
      return;
    }
    geo.replaceChildren(el("span", "ghint", "Searching…"));
    try {
      const r = await api("GET", "/api/geocode?q=" + encodeURIComponent(v));
      if (!r.length) {
        geo.replaceChildren(
          el(
            "span",
            "ghint",
            "Nothing found. Try another spelling, or tap the map and name the spot.",
          ),
        );
        return;
      }
      geo.replaceChildren();
      r.forEach((p) => {
        const b = el("button", "gres", p.name);
        b.type = "button";
        b.onclick = async () => {
          if (!(await create(p.short || v, p.lat, p.lng))) return;
          input.value = "";
          geo.replaceChildren();
        };
        geo.append(b);
      });
    } catch (e) {
      geo.replaceChildren(el("span", "ghint", "Search isn't available right now."));
    }
  };
  async function create(text, lat, lng) {
    try {
      const it = await api("POST", "/api/items", { room: ROOM, text, lat, lng });
      getItems().push(it);
      render();
      map.flyTo([lat, lng], 15, { duration: 1 });
      return true;
    } catch (e) {
      status("Couldn't save that.");
      return false;
    }
  }

  async function importFile(f) {
    if (f.size > 3e6) {
      note.textContent = "That file is too big";
      return;
    }
    note.textContent = "Reading…";
    const { out, skipped, bad } = parsePlaces(f.name, await f.text());
    if (bad || !out.length) {
      note.textContent = bad
        ? "Couldn't read that file"
        : "No places with coordinates found" + (skipped ? " (" + skipped + " without)" : "");
      return;
    }
    let added = 0;
    try {
      for (let i = 0; i < out.length; i += 150) {
        const r = await api("POST", "/api/pins/import", {
          pins: out
            .slice(i, i + 150)
            .map((p) => ({ text: p.text.slice(0, 200), lat: p.lat, lng: p.lng })),
        });
        r.items.forEach((x) => getItems().push(x));
        added += r.items.length;
      }
    } catch (e) {
      note.textContent = "Import stopped — " + added + " added";
      render();
      return;
    }
    fitted = false;
    render();
    note.textContent =
      added +
      " added" +
      (out.length - added ? ", " + (out.length - added) + " already there" : "") +
      (skipped ? ", " + skipped + " without coordinates" : "");
  }

  return {
    resize: mapResize,
    open: mapOpen,
    sync: mapSync,
    row: mapRow,
    order: mapOrder,
    add: mapAdd,
  };
}
