// SSRF guard helpers: reject private / reserved / loopback targets.

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const v = Number(part);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

const IPV4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // CGNAT shared
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local (cloud metadata)
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF special
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.88.99.0", 24], // 6to4 relay (deprecated)
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved (incl. broadcast)
];

export function isBlockedIp(ip: string): boolean {
  const addr = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];

  const v4 = ipv4ToInt(addr);
  if (v4 !== null) {
    return IPV4_BLOCKED.some(([base, bits]) => {
      const baseInt = ipv4ToInt(base)!;
      const shift = 32 - bits;
      return Math.floor(v4 / 2 ** shift) === Math.floor(baseInt / 2 ** shift);
    });
  }

  if (addr.includes(":")) {
    // IPv4-mapped / compatible forms: check the embedded IPv4.
    const mapped = addr.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedIp(mapped[1]);
    if (addr === "::" || addr === "::1") return true; // unspecified / loopback
    const firstHextet = parseInt(addr.split(":")[0] || "0", 16);
    if (Number.isNaN(firstHextet)) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (addr.startsWith("2001:db8:") || addr === "2001:db8::") return true; // documentation
    if (addr.startsWith("64:ff9b:")) return true; // NAT64 well-known prefix
    return false;
  }

  return true; // unparseable: fail closed
}

/** Hostname-level block before DNS resolution. */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".intranet") ||
    host.endsWith(".home.arpa")
  ) {
    return true;
  }
  // IP literals are judged directly.
  if (ipv4ToInt(host) !== null || host.includes(":")) {
    return isBlockedIp(host);
  }
  return false;
}
