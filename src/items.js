export const MAX_ITEMS = 2000;
const ROOMS = new Set(["movies", "food", "dates", "trips"]);

export function validPosition(lat, lng) {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  );
}

function itemText(value) {
  return typeof value === "string" ? value.trim().slice(0, 200) : "";
}

export function parseItem(input) {
  const { room, lat, lng } = input ?? {};
  const text = itemText(input?.text);
  if (!ROOMS.has(room) || !text) return null;
  if ((lat !== undefined || lng !== undefined) && !validPosition(lat, lng)) return null;
  return { room, text, lat: lat ?? null, lng: lng ?? null };
}

export function parsePin(input) {
  if (!validPosition(input?.lat, input?.lng)) return null;
  return parseItem({ ...input, room: "food" });
}

export function parsePatch(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const patch = {};
  for (const key of ["done", "fav"]) {
    if (!(key in input)) continue;
    if (typeof input[key] !== "boolean") return null;
    patch[key] = input[key];
  }
  if ("text" in input) {
    patch.text = itemText(input.text);
    if (!patch.text) return null;
  }
  return Object.keys(patch).length ? patch : null;
}
