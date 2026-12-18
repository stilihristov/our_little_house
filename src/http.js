// Browsers label every request with where it came from; only accept changes from this site's own page.
function sameOrigin(req) {
  const site = req.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.get("origin");
  if (!origin) return true; // older browsers and non-browser clients: they still need the login cookie
  try {
    return new URL(origin).host === req.get("host");
  } catch {
    return false;
  }
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: https://tile.openstreetmap.org",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function securityHeaders(secure, req, res, next) {
  res.set({
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(self), payment=(), usb=()",
  });
  if (secure) res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
}

export function guardApi(req, res, next) {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin(req)) {
    return res.status(403).json({ error: "Cross-site request blocked" });
  }
  next();
}
