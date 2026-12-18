import { hashPin } from "../src/pin.js";
import { databasePath } from "./helpers.js";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../src/app.js";
import { readConfig } from "../src/config.js";
import { openStore } from "../src/store.js";

async function start(t, options = {}) {
  const env = { PIN: "123456", SESSION_SECRET: "s".repeat(32), ...options.env };
  const config = readConfig(env);
  const store = openStore(options.filename ?? ":memory:");
  const server = createApp({ config, store, search: options.search }).listen(0, "127.0.0.1");
  await once(server, "listening");
  async function close() {
    if (!server.listening) return;
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
  t.after(close);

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
  async function unlock(pin = env.PIN) {
    const response = await request("POST", "/api/unlock", { pin });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie");
  }
  return { request, unlock, close };
}

test("health and session metadata are public, lists and imports require a valid session", async (t) => {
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
  const valid = cookie.split(";")[0];
  const forged = valid.slice(0, -1) + (valid.endsWith("x") ? "y" : "x");
  assert.equal((await request("GET", "/api/state", undefined, { cookie: forged })).status, 401);
});

test("production cookies expire on PIN rotation even with the same signing secret", async (t) => {
  const filename = databasePath(t);
  const first = await start(t, { filename, env: { NODE_ENV: "production" } });
  const cookie = await first.unlock();
  assert.match(cookie, /^__Host-olh=/);
  const attributes = cookie.split("; ").slice(1);
  for (const flag of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"])
    assert.ok(attributes.includes(flag));
  assert.ok(!attributes.some((flag) => flag.startsWith("Domain=")));
  await first.close();
  const second = await start(t, { filename, env: { NODE_ENV: "production", PIN: "654321" } });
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

test("locking one device revokes its cookie without signing the other out", async (t) => {
  const { request, unlock } = await start(t);
  const first = (await unlock()).split(";")[0];
  const other = await request("POST", "/api/unlock", { pin: "123456" }, { cookie: "" });
  const second = other.headers.get("set-cookie").split(";")[0];
  assert.notEqual(first, second);
  const logout = await request("POST", "/api/logout", undefined, { cookie: first });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /Expires=Thu, 01 Jan 1970/);
  const state = (cookie) => request("GET", "/api/state", undefined, { cookie });
  assert.equal((await state(first)).status, 401);
  assert.equal((await state(second)).status, 200);
});

test("a restart preserves signed-in devices and the failed attempt limit", async (t) => {
  const filename = databasePath(t);
  const settings = { filename, env: { MAX_FAILS_PER_DAY: "1" } };
  const first = await start(t, settings);
  const cookie = (await first.unlock()).split(";")[0];
  await first.request("POST", "/api/unlock", { pin: "wrong" });
  await first.close();
  const second = await start(t, settings);
  assert.equal((await second.request("GET", "/api/state", undefined, { cookie })).status, 200);
  assert.equal((await second.request("POST", "/api/unlock", { pin: "123456" })).status, 429);
});

test("a salted PIN hash keeps numeric auto-submit and rejects an incorrect PIN", async (t) => {
  const PIN_HASH = await hashPin("012345");
  const { request, unlock } = await start(t, { env: { PIN: "", PIN_HASH } });
  const session = await request("GET", "/api/session");
  assert.deepEqual(await session.json(), { ok: false, pin: { numeric: true, length: 6 } });
  assert.equal((await request("POST", "/api/unlock", { pin: "654321" })).status, 401);
  await unlock("012345");
  assert.equal((await request("GET", "/api/state")).status, 200);
});

test("configuration fails closed for ambiguous or malformed credentials", () => {
  assert.throws(() => readConfig({ PIN: "123456", PIN_HASH: "bad" }), /only one/);
  assert.throws(() => readConfig({ PIN_HASH: "bad" }), /Invalid PIN_HASH/);
  assert.throws(() => readConfig({}), /PIN/);
});

test("passphrase metadata omits length and rotation of the signing key revokes sessions", async (t) => {
  const filename = databasePath(t);
  const env = { PIN: "an example long phrase" };
  const first = await start(t, { filename, env });
  const session = await first.request("GET", "/api/session");
  assert.deepEqual(await session.json(), { ok: false, pin: { numeric: false } });
  const cookie = (await first.unlock()).split(";")[0];
  await first.close();
  const second = await start(t, { filename, env: { ...env, SESSION_SECRET: "z".repeat(32) } });
  assert.equal((await second.request("GET", "/api/state", undefined, { cookie })).status, 401);
});

test("re-authentication rotates the cookie and cross-site logout is blocked", async (t) => {
  const { request, unlock } = await start(t);
  const old = (await unlock()).split(";")[0];
  const current = (await unlock()).split(";")[0];
  assert.notEqual(current, old);
  assert.equal((await request("GET", "/api/state", undefined, { cookie: old })).status, 401);
  const blocked = await request("POST", "/api/logout", undefined, {
    "Sec-Fetch-Site": "cross-site",
  });
  assert.equal(blocked.status, 403);
  assert.equal((await request("GET", "/api/state")).status, 200);
});

test("per-address limits persist independently of session key rotation", async (t) => {
  const filename = databasePath(t);
  const first = await start(t, { filename });
  for (let i = 0; i < 5; i++) {
    const attempt = await first.request("POST", "/api/unlock", { pin: "incorrect" });
    assert.equal(attempt.status, 401);
  }
  await first.close();
  const second = await start(t, { filename, env: { SESSION_SECRET: "b".repeat(32) } });
  const response = await second.request("POST", "/api/unlock", { pin: "123456" });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("Retry-After")) <= 900);
});
