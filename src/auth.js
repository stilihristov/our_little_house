import { createHmac, randomBytes } from "node:crypto";
import { addressKey } from "./attempts.js";
import { matchesPin } from "./pin.js";

const mac = (key, value) => createHmac("sha256", key).update(value).digest("base64url");

function readToken(req, name) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const cookie = part.trim();
    if (cookie.startsWith(name + "=")) return cookie.slice(name.length + 1);
  }
  return "";
}

export function registerAuth(api, config, store) {
  const { credential, secure, secret, sessionDays, dailyLimit } = config;
  const name = secure ? "__Host-olh" : "olh";
  const cookieOptions = { httpOnly: true, secure, sameSite: "strict", path: "/" };
  const lifetime = sessionDays * 86_400_000;
  // Rotation invalidates old devices even if the previous credential is later restored.
  const key = mac(secret, JSON.stringify([credential.hashed, credential.value]));
  store.initialize(mac(key, "binding"), Date.now());

  function sessionDigest(req) {
    const token = readToken(req, name);
    return /^[\w-]{43}$/.test(token) ? mac(key, "session:" + token) : null;
  }
  function loggedIn(req) {
    const digest = sessionDigest(req);
    return digest !== null && store.isActive(digest, Date.now());
  }

  api.get("/session", (req, res) => {
    const pin = credential.digits
      ? { numeric: true, length: credential.digits }
      : { numeric: false };
    res.json({ ok: loggedIn(req), pin });
  });

  // Bound memory use for simultaneous scrypt checks on small hosts.
  let pending = 0;
  api.post("/unlock", async (req, res, next) => {
    const pin = req.body?.pin;
    if (typeof pin !== "string" || !pin || pin.length > 64)
      return res.status(400).json({ error: "Enter the PIN" });
    if (pending >= 2)
      return res.set("Retry-After", "2").status(429).json({ error: "Try again shortly." });
    const address = mac(store.addressSalt, addressKey(req.ip));
    pending++;
    try {
      const attempt = store.reserve(address, dailyLimit, Date.now());
      if (attempt.waitMs) {
        res.set("Retry-After", String(Math.ceil(attempt.waitMs / 1000)));
        return res.status(429).json({ error: "Too many attempts. Try again later." });
      }
      if (!(await matchesPin(credential, pin))) return res.status(401).json({ error: "Wrong PIN" });
      store.success(address, attempt.id);
      const token = randomBytes(32).toString("base64url");
      const now = Date.now();
      store.createSession(mac(key, "session:" + token), now + lifetime, sessionDigest(req), now);
      res.cookie(name, token, { ...cookieOptions, maxAge: lifetime });
      res.json({ ok: true });
    } catch (error) {
      next(error);
    } finally {
      pending--;
    }
  });

  api.post("/logout", (req, res) => {
    const digest = sessionDigest(req);
    if (digest) store.revoke(digest);
    res.clearCookie(name, cookieOptions);
    res.status(204).end();
  });

  api.use((req, res, next) => (loggedIn(req) ? next() : res.status(401).json({ error: "Locked" })));
}
