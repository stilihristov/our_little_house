import crypto from "node:crypto";
import { addressKey, createAttemptLimit } from "./attempts.js";

export function registerAuth(
  api,
  { pin: PIN, secure: COOKIE_SECURE, secret: SECRET, sessionDays: SESSION_DAYS, dailyLimit },
) {
  const attempts = createAttemptLimit(dailyLimit);
  // The signing key mixes in the PIN, so changing the PIN (or SESSION_SECRET) logs every device out.
  const KEY = crypto
    .createHmac("sha256", SECRET)
    .update("pin\0" + PIN)
    .digest();
  const mac = (v) => crypto.createHmac("sha256", KEY).update(v).digest("base64url");
  const COOKIE = COOKIE_SECURE ? "__Host-olh" : "olh"; // __Host- can't be set or overwritten by sibling subdomains

  function newToken() {
    const exp = String(Date.now() + SESSION_DAYS * 864e5);
    return exp + "." + mac(exp);
  }
  function validToken(token) {
    const m = /^(\d{1,16})\.([\w-]{43})$/.exec(token || "");
    if (!m) return false;
    const given = Buffer.from(m[2]),
      want = Buffer.from(mac(m[1]));
    return (
      given.length === want.length &&
      crypto.timingSafeEqual(given, want) &&
      Number(m[1]) > Date.now()
    );
  }
  function readCookie(req) {
    for (const part of (req.headers.cookie || "").split(";")) {
      const i = part.indexOf("=");
      if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
    }
    return "";
  }
  const loggedIn = (req) => validToken(readCookie(req));

  // Compare fixed-length digests so the comparison takes the same time whatever was typed.
  const pinDigest = (p) => crypto.createHmac("sha256", SECRET).update(p).digest();
  const PIN_DIGEST = pinDigest(PIN);
  const pinMatches = (p) => crypto.timingSafeEqual(pinDigest(p), PIN_DIGEST);

  api.get("/session", (req, res) => {
    const numeric = /^\d+$/.test(PIN);
    res.json({ ok: loggedIn(req), pin: numeric ? { numeric, length: PIN.length } : { numeric } });
  });

  api.post("/unlock", (req, res) => {
    const addr = addressKey(req.ip);
    const wait = attempts.waitMs(addr);
    if (wait > 0) {
      res.set("Retry-After", String(Math.ceil(wait / 1000)));
      return res.status(429).json({ error: "Too many wrong tries. Try again later." });
    }
    const pin = req.body?.pin;
    if (typeof pin !== "string" || !pin || pin.length > 64)
      return res.status(400).json({ error: "Enter the PIN" });
    if (!pinMatches(pin)) {
      attempts.fail(addr);
      console.warn(`[unlock] Wrong PIN from ${addr}`);
      return res.status(401).json({ error: "Wrong PIN" });
    }
    attempts.clearAddress(addr);
    res.append(
      "Set-Cookie",
      `${COOKIE}=${newToken()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${COOKIE_SECURE ? "; Secure" : ""}`,
    );
    res.json({ ok: true });
  });

  // everything below needs the login cookie
  api.use((req, res, next) => (loggedIn(req) ? next() : res.status(401).json({ error: "Locked" })));
}
