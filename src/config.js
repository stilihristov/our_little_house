import { randomBytes } from "node:crypto";
import path from "node:path";

function trustProxy(value) {
  if (!value || value === "false" || value === "0") return false;
  if (value === "true") {
    console.warn("TRUST_PROXY=true trusts every proxy. Prefer a hop count or an address range.");
    return true;
  }
  if (/^\d+$/.test(value)) return Number(value);
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function integer(env, key, fallback, max) {
  if (!env[key]) return fallback;
  const value = Number(env[key]);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${key} must be an integer between 1 and ${max}.`);
  }
  return value;
}

export function readConfig(env) {
  const production = env.NODE_ENV === "production";
  const pin = env.PIN?.trim() ?? "";
  if (pin.length < 4 || pin.length > 64) throw new Error("PIN must be 4 to 64 characters.");
  if ((production || env.SESSION_SECRET) && (env.SESSION_SECRET?.length ?? 0) < 32)
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  if (env.COOKIE_SECURE && !["true", "false"].includes(env.COOKIE_SECURE))
    throw new Error("COOKIE_SECURE must be true or false.");
  if (!env.SESSION_SECRET)
    console.warn("Using a temporary signing key. Sessions expire on restart.");
  if (pin.length < 6) console.warn("A PIN of at least six characters is recommended.");

  return {
    port: integer(env, "PORT", 3000, 65535),
    dbPath: env.DB_PATH || path.resolve(import.meta.dirname, "../data/house.db"),
    pin,
    secret: env.SESSION_SECRET || randomBytes(32).toString("hex"),
    secure: env.COOKIE_SECURE ? env.COOKIE_SECURE === "true" : production,
    sessionDays: integer(env, "SESSION_DAYS", 30, 365),
    dailyLimit: integer(env, "MAX_FAILS_PER_DAY", 20, 1000),
    trustProxy: trustProxy(env.TRUST_PROXY),
  };
}
