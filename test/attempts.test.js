import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../src/store.js";
import { addressKey } from "../src/attempts.js";

test("equivalent IPv4 forms and addresses in one IPv6 /64 share a limit", () => {
  assert.equal(addressKey("::ffff:192.0.2.1"), addressKey("192.0.2.1"));
  assert.equal(addressKey("2001:0db8:0:1::12"), addressKey("2001:db8:0:1::99"));
});

test("the address window expires independently of the global window", (t) => {
  const store = openStore(":memory:");
  t.after(() => store.close());
  const { reserve } = store.auth;
  for (let i = 0; i < 5; i++) assert.ok(reserve("a", 6, 0).id);
  assert.equal(reserve("a", 6, 100).waitMs, 900000 - 100);
  const pending = reserve("b", 6, 100);
  assert.ok(pending.id);
  assert.ok(reserve("c", 6, 100).waitMs > 0);
  store.auth.success("b", pending.id);
  assert.ok(reserve("a", 6, 900000).id);
  assert.ok(reserve("c", 6, 900001).waitMs > 0);
  assert.ok(reserve("c", 6, 86400000).id);
});

test("expired sessions are rejected even before cleanup", (t) => {
  const store = openStore(":memory:");
  t.after(() => store.close());
  store.auth.createSession("digest", 1000, null, 0);
  assert.ok(store.auth.isActive("digest", 999));
  assert.equal(store.auth.isActive("digest", 1000), false);
});
