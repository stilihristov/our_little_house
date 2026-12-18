import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../src/app.js";
import { readConfig } from "../src/config.js";
import { openStore } from "../src/store.js";

async function start(t, options = {}) {
  const config = readConfig({ PIN: "123456", SESSION_SECRET: "s".repeat(32), ...options.env });
  const store = openStore(":memory:");
  const server = createApp({ config, store, search: options.search }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });

  let cookie = "";
  async function request(method, path, body, headers = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: { "Content-Type": "application/json", cookie, ...headers },
      body: JSON.stringify(body),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    return response;
  }
  async function unlock() {
    const response = await request("POST", "/api/unlock", { pin: config.pin });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie");
  }
  return { request, unlock };
}

test("health and session metadata are public, lists and imports require a signed cookie", async (t) => {
  const { request, unlock } = await start(t);
  assert.equal(await (await request("GET", "/healthz")).text(), "ok");
  const session = await request("GET", "/api/session");
  assert.equal(session.headers.get("cache-control"), "no-store");
  assert.deepEqual(await session.json(), { ok: false, pin: { numeric: true, length: 6 } });
  assert.equal((await request("GET", "/api/state")).status, 401);
  assert.equal((await request("POST", "/api/pins/import", { pins: [] })).status, 401);
  const cookie = await unlock();
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.equal((await request("GET", "/api/state")).status, 200);
  const forged = cookie.split(";")[0] + "x";
  assert.equal((await request("GET", "/api/state", undefined, { cookie: forged })).status, 401);
});

test("production cookies expire on PIN rotation even with the same signing secret", async (t) => {
  const first = await start(t, { env: { NODE_ENV: "production" } });
  const cookie = await first.unlock();
  assert.match(cookie, /^__Host-olh=.*; Secure$/);
  const second = await start(t, { env: { NODE_ENV: "production", PIN: "654321" } });
  const response = await second.request("GET", "/api/state", undefined, {
    cookie: cookie.split(";")[0],
  });
  assert.equal(response.status, 401);
});

test("cross-site, compressed and oversized writes are refused", async (t) => {
  const { request } = await start(t);
  const attempt = (headers, pin = "123456") => request("POST", "/api/unlock", { pin }, headers);
  assert.equal((await attempt({ "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await attempt({ Origin: "https://other.example" })).status, 403);
  assert.equal((await attempt({ "Content-Encoding": "gzip" })).status, 415);
  assert.equal((await attempt({}, "a".repeat(11000))).status, 413);
});

test("daily lockout returns a retry time and keeps existing sessions valid", async (t) => {
  const { request, unlock } = await start(t, { env: { MAX_FAILS_PER_DAY: "1" } });
  await unlock();
  assert.equal((await request("POST", "/api/unlock", { pin: "wrong" })).status, 401);
  const blocked = await request("POST", "/api/unlock", { pin: "123456" });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
  assert.equal((await request("GET", "/api/state")).status, 200);
});

test("a completed item keeps its timestamp through edits and clears it when reopened", async (t) => {
  const { request, unlock } = await start(t);
  await unlock();
  const response = await request("POST", "/api/items", { room: "dates", text: "  Picnic  " });
  assert.equal(response.status, 201);
  const item = await response.json();
  assert.equal(item.text, "Picnic");
  const path = "/api/items/" + item.id;
  const patch = async (body) => (await request("PATCH", path, body)).json();
  const completed = await patch({ done: true });
  assert.ok(completed.doneAt);
  const changed = await patch({ fav: true, text: "Picnic in the park" });
  assert.equal(changed.doneAt, completed.doneAt);
  assert.equal(changed.fav, true);
  assert.equal((await patch({ done: false })).doneAt, null);
  assert.equal((await request("PATCH", path, { done: 1 })).status, 400);
  assert.equal((await request("DELETE", path)).status, 204);
  assert.equal((await request("PATCH", path, { done: true })).status, 404);
});

test("bad rooms, blank names and incomplete coordinates are rejected", async (t) => {
  const { request, unlock } = await start(t);
  await unlock();
  for (const fields of [
    { room: "other" },
    { text: "  " },
    { lat: 10 },
    { lat: 91, lng: 0 },
    { lat: 0, lng: "0" },
  ]) {
    const response = await request("POST", "/api/items", { room: "food", text: "Cafe", ...fields });
    assert.equal(response.status, 400);
  }
});

test("pin import ignores invalid entries and duplicates within and across batches", async (t) => {
  const { request, unlock } = await start(t);
  await unlock();
  const pin = { text: "Park", lat: 42, lng: 23 };
  const pins = [null, pin, { ...pin, lat: 42.00001 }, { ...pin, lng: 181 }, { ...pin, lng: 24 }];
  const send = async () => (await request("POST", "/api/pins/import", { pins })).json();
  const { items } = await send();
  assert.equal(items.length, 2);
  assert.ok(items.every((item) => item.room === "food"));
  assert.deepEqual(await send(), { items: [] });
});

test("search stays behind the gate and handles upstream failures", async (t) => {
  const { request, unlock } = await start(t, {
    search: async () => {
      throw new Error("offline");
    },
  });
  const path = "/api/geocode?q=park";
  assert.equal((await request("GET", path)).status, 401);
  await unlock();
  assert.equal((await request("GET", "/api/geocode")).status, 400);
  assert.equal((await request("GET", path)).status, 502);
});
