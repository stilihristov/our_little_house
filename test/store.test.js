import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { openStore } from "../src/store.js";

function databasePath(t) {
  const dir = mkdtempSync(join(tmpdir(), "house-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "house.db");
}

test("clearing all lists and reopening the database does not restore sample data", (t) => {
  const filename = databasePath(t);
  const first = openStore(filename);
  const { items, started } = first.state();
  assert.ok(items.length > 0);
  for (const item of items) first.remove(item.id);
  first.close();
  const next = openStore(filename);
  assert.deepEqual(next.state(), { items: [], started });
  next.close();
});

test("an earlier house database gains coordinates without losing lists or layout", (t) => {
  const filename = databasePath(t);
  const db = new Database(filename);
  db.exec(`
 CREATE TABLE items(id TEXT PRIMARY KEY,room TEXT,text TEXT,done INTEGER DEFAULT 0,fav INTEGER DEFAULT 0,ts INTEGER,done_at INTEGER);
 CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE layout(piece TEXT PRIMARY KEY,x REAL,z REAL,r REAL);
 INSERT INTO layout VALUES ('bed',1,2,3);
 INSERT INTO meta VALUES ('started','1234');
 INSERT INTO items VALUES ('old','food','Soup',1,0,10,20);
 `);
  db.close();
  const store = openStore(filename);
  const { items, started } = store.state();
  assert.equal(started, 1234);
  assert.deepEqual(items, [
    {
      id: "old",
      room: "food",
      text: "Soup",
      done: true,
      fav: false,
      ts: 10,
      doneAt: 20,
      lat: null,
      lng: null,
    },
  ]);
  store.close();
  const reopened = new Database(filename);
  assert.equal(reopened.prepare("SELECT piece FROM layout").get().piece, "bed");
  reopened.close();
});
