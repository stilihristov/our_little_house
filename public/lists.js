export function visibleItems(items, room, filter) {
  return items
    .filter((item) => {
      if (item.room !== room) return false;
      // Entries from the old kitchen list are still stored but have no map marker.
      if (room === "food" && item.lat == null) return false;
      return filter === "all" || item.done === (filter === "done");
    })
    .sort((a, b) => Number(b.fav) - Number(a.fav) || b.ts - a.ts);
}

export function emptyMessage(room, filter) {
  if (room === "food") {
    return filter === "done"
      ? "No places visited yet."
      : "No pins yet. Search a place above, tap the map, or import your saved places.";
  }
  return filter === "done"
    ? "Nothing ticked off yet. Each one you finish adds a block to this room."
    : "Empty for now. Add the first one above.";
}

function action(className, symbol, label, onClick) {
  const button = document.createElement("button");
  button.className = className;
  button.textContent = symbol;
  button.setAttribute("aria-label", label);
  button.onclick = onClick;
  return button;
}

export function itemRow(item, { save, remove, showPlace }) {
  const row = document.createElement("li");
  row.classList.toggle("done", item.done);
  const check = action(
    "chk",
    item.done ? "✓" : "",
    item.done ? "Mark as not done" : "Mark as done",
    () => save(item.id, { done: !item.done }),
  );
  const title = document.createElement("span");
  title.className = "t";
  title.textContent = item.text;
  if (item.room === "food" && item.lat != null) showPlace(item, title);
  const favourite = action("heart", "♥", "Favourite", () => save(item.id, { fav: !item.fav }));
  favourite.classList.toggle("on", item.fav);
  favourite.setAttribute("aria-pressed", item.fav);
  const discard = action("del", "✕", "Remove", () => remove(item.id));
  row.append(check, title, favourite, discard);
  return row;
}
