import net from "node:net";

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
