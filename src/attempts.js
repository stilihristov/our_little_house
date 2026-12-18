import net from "node:net";

const QUARTER_HOUR = 15 * 60_000;
const DAY = 24 * 60 * 60_000;

// A single queue stays bounded by the daily limit, even across many addresses.
export function createAttemptLimit(dailyLimit) {
  let failures = [];
  return {
    waitMs(address, now = Date.now()) {
      failures = failures.filter((entry) => now - entry.at < DAY);
      if (failures.length >= dailyLimit) return failures[0].at + DAY - now;
      const recent = failures.filter(
        (entry) => entry.address === address && now - entry.at < QUARTER_HOUR,
      );
      return recent.length >= 5 ? recent[0].at + QUARTER_HOUR - now : 0;
    },
    fail(address, at = Date.now()) {
      failures.push({ address, at });
    },
    clearAddress(address) {
      // Successful logins reset the short window but still count toward the daily ceiling.
      for (const entry of failures) if (entry.address === address) entry.address = null;
    },
  };
}

// IPv4 as is; IPv6 grouped by /64, because one home or server usually controls a whole /64.
export function addressKey(ip = "") {
  if (ip.startsWith("::ffff:") && net.isIPv4(ip.slice(7))) return ip.slice(7);
  if (!net.isIPv6(ip)) return ip || "unknown";
  const [head, tail = ""] = ip.split("%")[0].split("::");
  const h = head ? head.split(":") : [],
    t = tail ? tail.split(":") : [];
  const groups = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return (
    groups
      .slice(0, 4)
      .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ""))
      .join(":") + "::/64"
  );
}
