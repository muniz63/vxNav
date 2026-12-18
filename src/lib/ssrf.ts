import { lookup } from "dns/promises";
import { isBlockedHostname, isBlockedIp } from "@/lib/urlGuard";

/**
 * SSRF check for one URL: http(s) only, no private/reserved hostname,
 * and every DNS answer must be a public address. Returns an error
 * message when blocked, null when allowed. Server-only (uses DNS).
 */
export async function ssrfError(url: URL): Promise<string | null> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "Only http(s) URLs are allowed";
  }
  if (isBlockedHostname(url.hostname)) {
    return "URL host is not allowed";
  }
  // IP literals were already judged by isBlockedHostname.
  if (/^[\d.]+$/.test(url.hostname) || url.hostname.includes(":")) {
    return null;
  }
  try {
    const answers = await lookup(url.hostname, { all: true, verbatim: true });
    if (answers.length === 0 || answers.some((a) => isBlockedIp(a.address))) {
      return "URL host resolves to a non-public address";
    }
  } catch {
    return "URL host cannot be resolved";
  }
  return null;
}
