import test from "node:test";
import assert from "node:assert/strict";
import { addressKey, createAttemptLimit } from "../src/attempts.js";

test("equivalent IPv4 forms and addresses in one IPv6 /64 share a limit", () => {
  assert.equal(addressKey("::ffff:192.0.2.1"), addressKey("192.0.2.1"));
  assert.equal(addressKey("2001:0db8:0:1::12"), addressKey("2001:db8:0:1::99"));
});

test("the address window expires independently of the global window", () => {
  const limit = createAttemptLimit(6);
  for (let i = 0; i < 5; i++) limit.fail("a", 0);
  assert.equal(limit.waitMs("a", 100), 900000 - 100);
  assert.equal(limit.waitMs("b", 100), 0);
  assert.equal(limit.waitMs("a", 900000), 0);
  limit.clearAddress("a");
  limit.fail("b", 900000);
  assert.ok(limit.waitMs("c", 900001) > 0);
  assert.equal(limit.waitMs("c", 86400000), 0);
});
