import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
// Version the cost parameters so future changes won't silently break existing hashes.
const cost = { N: 2 ** 16, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };
const encoding = /^scrypt-v1:(0|[4-9]|[1-5]\d|6[0-4]):([\w-]{22}):([\w-]{43})$/;

function validatePin(pin) {
  if (pin.length < 4 || pin.length > 64) throw new Error("PIN must be 4 to 64 characters.");
  if (pin.length < 6) console.warn("A PIN of at least six characters is recommended.");
  return /^\d+$/.test(pin) ? pin.length : 0;
}

export async function hashPin(pin) {
  const digits = validatePin(pin);
  const salt = randomBytes(16);
  const hash = await derive(pin, salt, 32, cost);
  return ["scrypt-v1", digits, salt.toString("base64url"), hash.toString("base64url")].join(":");
}

export function readCredential(env) {
  const pin = env.PIN?.trim() || "";
  const encoded = env.PIN_HASH?.trim();
  if (encoded && pin) throw new Error("Set only one of PIN and PIN_HASH.");
  if (!encoded) return { digits: validatePin(pin), value: pin, hashed: false };
  const match = encoding.exec(encoded);
  if (!match) throw new Error("Invalid PIN_HASH. Generate it with npm run hash-pin.");
  return { digits: Number(match[1]), value: encoded, hashed: true };
}

export async function matchesPin(credential, candidate) {
  if (!credential.hashed) {
    // Compare fixed-length buffers even for existing deployments configured with PIN.
    const digest = (value) => createHash("sha256").update(value).digest();
    return timingSafeEqual(digest(candidate), digest(credential.value));
  }
  const [, , salt, expected] = credential.value.split(":");
  const actual = await derive(candidate, Buffer.from(salt, "base64url"), 32, cost);
  return timingSafeEqual(actual, Buffer.from(expected, "base64url"));
}
