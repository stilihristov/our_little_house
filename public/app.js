import { visibleItems, emptyMessage, itemRow } from "./lists.js";
import { createHouse } from "./scene/house.js";
import { createMapRoom } from "./map.js";
import { setupPanel } from "./panel.js";
import { ROOMS } from "./rooms.js";

let online = false;
let items = [],
  currentRoom = null,
  filter = "todo",
  started = null;
const $ = (s) => document.querySelector(s);

const house = createHouse({
  openRoom,
  closeRoom,
  swipeSeen,
  unlocked: () => online,
  activeRoom: () => currentRoom,
});
const mapRoom = createMapRoom({
  getItems: () => items,
  api,
  render,
  paperTo: house.paperTo,
  status,
});
setupPanel({ closeRoom, resizeMap: mapRoom.resize });

function openRoom(id) {
  const r = ROOMS.find((x) => x.id === id);
  currentRoom = id;
  $("#pk").textContent = r.name;
  $("#pt").textContent = r.kind;
  $("#pd").textContent = r.hint;
  $("#newItem").placeholder = r.ph;
  $("#panel").inert = false;
  $("#panel").classList.add("open");
  document.body.classList.add("inroom");
  $("#panel").setAttribute("aria-hidden", "false");
  render();
  mapRoom.open(id === "food");
}
function closeRoom() {
  currentRoom = null;
  house.resetView();
  $("#scene").focus({ preventScroll: true });
  $("#panel").inert = true;
  $("#panel").classList.remove("open");
  document.body.classList.remove("inroom");
  mapRoom.open(false);
  $("#panel").setAttribute("aria-hidden", "true");
}
$("#close").onclick = () => closeRoom();
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && currentRoom) closeRoom();
});
document.querySelectorAll(".filters button").forEach(
  (b) =>
    (b.onclick = () => {
      filter = b.dataset.f;
      document
        .querySelectorAll(".filters button")
        .forEach((x) => x.setAttribute("aria-pressed", x === b));
      render();
    }),
);

function render() {
  house.updateGrowth(items, started);
  if (!currentRoom) return;

  const list = $("#list");
  let rows = visibleItems(items, currentRoom, filter);
  if (currentRoom === "food") {
    rows = mapRoom.order(rows);
    mapRoom.sync(rows);
  }
  if (!rows.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = emptyMessage(currentRoom, filter);
    list.replaceChildren(empty);
    return;
  }
  list.replaceChildren(
    ...rows.map((item) => itemRow(item, { save, remove, showPlace: mapRoom.row })),
  );
}

/* ---------- API ---------- */
async function api(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  if (r.status === 401 && url !== "/api/unlock") {
    if (online) returnToGate();
    throw Object.assign(new Error("locked"), { status: 401 });
  }
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Object.assign(new Error(d.error || r.statusText), {
      status: r.status,
      retryAfter: Number(r.headers.get("Retry-After")) || 0,
    });
  }
  return r.status === 204 ? null : r.json();
}
$("#f").addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = $("#newItem").value.trim();
  if (!v || !currentRoom || !online) return;
  if (currentRoom === "food") {
    mapRoom.add(v, $("#newItem"));
    return;
  }
  try {
    const it = await api("POST", "/api/items", { room: currentRoom, text: v });
    if ($("#newItem").value.trim() === v) $("#newItem").value = "";
    items.push(it);
    render();
  } catch (err) {
    status("Couldn't save that.");
  }
});
async function save(id, patch) {
  const i = items.find((x) => x.id === id);
  if (i) Object.assign(i, patch);
  render();
  try {
    const it = await api("PATCH", "/api/items/" + id, patch);
    Object.assign(items.find((x) => x.id === id) || {}, it);
    render();
  } catch (e) {
    status("Couldn't save that change.");
    refresh();
  }
}
async function remove(id) {
  items = items.filter((x) => x.id !== id);
  render();
  try {
    await api("DELETE", "/api/items/" + id);
  } catch (e) {
    status("Couldn't remove that.");
    refresh();
  }
}
let messageTimer;
function status(message) {
  const notice = $("#notice");
  notice.textContent = message;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {
    notice.textContent = "";
  }, 5000);
}
async function refresh() {
  try {
    const s = await api("GET", "/api/state");
    items = s.items;
    started = s.started;
    render();
  } catch (e) {
    if (online) status("Could not sync. Retrying…");
  }
}
// stay in sync with the other person: poll while the tab is visible
setInterval(() => {
  if (online && !document.hidden && !document.activeElement?.matches("#newItem")) refresh();
}, 5000);
addEventListener("visibilitychange", () => {
  if (online && !document.hidden) refresh();
});

/* ---------- gate: the server checks the PIN ---------- */
const pin = $("#pin"),
  gf = $("#gf");
let pinLen = 0,
  checking = false,
  pauseTimer = 0;
function swipeSeen() {
  try {
    localStorage.setItem("swiped", "1");
  } catch (e) {}
  const h = $("#swipehint");
  if (h) h.classList.remove("on");
}
function swipeHint() {
  if (!matchMedia("(pointer:coarse)").matches) return;
  try {
    if (localStorage.getItem("swiped")) return;
  } catch (e) {}
  let h = $("#swipehint");
  if (!h) {
    h = document.createElement("div");
    h.id = "swipehint";
    h.textContent = "Swipe to turn the house";
    document.body.append(h);
  }
  setTimeout(() => h.classList.add("on"), 3200);
  setTimeout(() => h.classList.remove("on"), 9500);
}
function unlock() {
  online = true;
  swipeHint();
  pin.blur();
  pin.value = "";
  $("#gate").inert = true;
  refresh();
  $("#gate").classList.add("gone");
  document.body.classList.add("open");
  setTimeout(() => {
    if (online) document.querySelectorAll(".curt").forEach((c) => (c.style.display = "none"));
  }, 2700);
}
// Reload to discard all private UI state, including Leaflet layers and pending edits.
function returnToGate() {
  online = false;
  document.body.classList.remove("open");
  document.body.inert = true;
  document.body.style.visibility = "hidden";
  location.reload();
}

const tabs = "BroadcastChannel" in window ? new BroadcastChannel("house-session") : null;
tabs?.addEventListener("message", (event) => {
  if (event.data === "logout" && online) returnToGate();
});
$("#lockHouse").addEventListener("click", async () => {
  const button = $("#lockHouse");
  button.disabled = true;
  try {
    await api("POST", "/api/logout");
    tabs?.postMessage("logout");
    returnToGate();
  } catch {
    button.disabled = false;
    $("#lockError").textContent = "Couldn’t lock this device. Check your connection and retry.";
  }
});
function shake() {
  gf.classList.remove("no");
  void gf.offsetWidth;
  gf.classList.add("no");
  pin.value = "";
}
function pinShape() {
  pin.placeholder = pinLen ? "•".repeat(pinLen) : "••••";
  pin.style.setProperty("--n", pinLen || 6);
}
// too many wrong tries: the server says how long to wait
function pause(seconds) {
  pin.disabled = true;
  pin.placeholder = "wait";
  const duration = seconds < 60 ? seconds + " seconds" : Math.ceil(seconds / 60) + " min";
  $("#gateMessage").textContent = "Try again in " + duration + ".";
  clearTimeout(pauseTimer);
  pauseTimer = setTimeout(
    () => {
      $("#gateMessage").textContent = "";
      pin.disabled = false;
      pinShape();
      pin.focus();
    },
    Math.min(seconds, 86400) * 1000,
  );
}
gf.addEventListener("submit", (e) => {
  e.preventDefault();
  check();
});
pin.addEventListener("input", () => {
  if (pinLen && pin.value.length === pinLen) check();
});
async function check() {
  const v = pin.value;
  if (checking || !v || pin.disabled) return;
  checking = true;
  pin.readOnly = true;
  $("#gateMessage").textContent = "";
  try {
    await api("POST", "/api/unlock", { pin: v });
    unlock();
  } catch (e) {
    shake();
    if (e.status === 429) pause(e.retryAfter || 60);
    else
      $("#gateMessage").textContent =
        e.status === 401 ? "Incorrect PIN." : "Unable to sign in. Please retry.";
  } finally {
    pin.readOnly = false;
    checking = false;
  }
}
house.updateGrowth(items, started);
// a numeric PIN auto-submits once all digits are typed; anything else submits with Enter
fetch("/api/session")
  .then((r) => r.json())
  .then((s) => {
    if (s.pin && s.pin.numeric) {
      pinLen = s.pin.length;
      pin.inputMode = "numeric";
      pin.maxLength = pinLen;
    } else {
      pin.inputMode = "text";
      pin.maxLength = 64;
    }
    pinShape();
    if (s.ok) unlock();
  })
  .catch(() => {});
