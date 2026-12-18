import { createAuthStore } from "./auth-store.js";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { MAX_ITEMS } from "./items.js";

function initialize(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY, room TEXT NOT NULL, text TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0, fav INTEGER NOT NULL DEFAULT 0,
      ts INTEGER NOT NULL, done_at INTEGER, lat REAL, lng REAL
    );
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  `);

  // Databases created before the map room have no coordinate columns.
  const columns = db.pragma("table_info(items)").map((column) => column.name);
  for (const name of ["lat", "lng"]) {
    if (!columns.includes(name)) db.exec(`ALTER TABLE items ADD COLUMN ${name} REAL`);
  }

  // An empty house can be intentional. Seed only on creation of the start date.
  const created = db
    .prepare("INSERT OR IGNORE INTO meta VALUES ('started', ?)")
    .run(String(Date.now()));
  if (!created.changes || db.prepare("SELECT 1 FROM items LIMIT 1").get()) return;
  const films = JSON.parse(readFileSync(new URL("../seed.json", import.meta.url), "utf8"));
  const insert = db.prepare(
    "INSERT INTO items (id,room,text,done,fav,ts) VALUES (@id,@room,@text,@done,@fav,@ts)",
  );
  for (const film of films) insert.run({ ...film, done: Number(film.done), fav: Number(film.fav) });
}

function toItem({ done, fav, done_at, ...fields }) {
  return { ...fields, done: Boolean(done), fav: Boolean(fav), doneAt: done_at };
}

function samePlace(a, b) {
  // Allow for small rounding differences between map export formats.
  return a.text === b.text && Math.abs(a.lat - b.lat) < 0.0001 && Math.abs(a.lng - b.lng) < 0.0001;
}

export function openStore(filename) {
  mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("journal_mode = WAL");
  db.transaction(initialize)(db);

  const ping = db.prepare("SELECT 1");
  const started = Number(db.prepare("SELECT value FROM meta WHERE key='started'").get().value);
  const list = db.prepare("SELECT * FROM items ORDER BY ts DESC, rowid DESC");
  const count = db.prepare("SELECT COUNT(*) AS total FROM items");
  const find = db.prepare("SELECT * FROM items WHERE id=?");
  const pins = db.prepare("SELECT text,lat,lng FROM items WHERE room='food' AND lat IS NOT NULL");
  const insert = db.prepare(`INSERT INTO items (id,room,text,ts,lat,lng)
    VALUES (@id,@room,@text,@ts,@lat,@lng) RETURNING *`);
  const update = db.prepare(`UPDATE items SET done=@done, fav=@fav, done_at=@doneAt, text=@text
    WHERE id=@id RETURNING *`);
  const remove = db.prepare("DELETE FROM items WHERE id=?");

  function add(item) {
    return toItem(insert.get({ ...item, id: randomUUID(), ts: Date.now() }));
  }

  function importPins(batch) {
    const available = MAX_ITEMS - count.get().total;
    const existing = pins.all();
    const added = [];
    for (const pin of batch) {
      if (added.length >= available) break;
      if (existing.some((other) => samePlace(pin, other))) continue;
      added.push(add(pin));
      existing.push(pin);
    }
    return added;
  }

  return {
    auth: createAuthStore(db),
    ping: () => ping.get(),
    close: () => db.close(),
    state: () => ({ items: list.all().map(toItem), started }),
    add: (item) => (count.get().total >= MAX_ITEMS ? null : add(item)),
    importPins: db.transaction(importPins),
    update(id, patch) {
      const row = find.get(id);
      if (!row) return null;
      const done = patch.done ?? Boolean(row.done);
      return toItem(
        update.get({
          id,
          done: Number(done),
          fav: Number(patch.fav ?? row.fav),
          doneAt: done ? (row.done_at ?? Date.now()) : null,
          text: patch.text ?? row.text,
        }),
      );
    },
    remove: (id) => remove.run(id),
  };
}
