export type LinkVerdict = "ok" | "dead" | "unknown";

/**
 * Conservative dead-link verdict: only a definitive 404/410 counts as
 * dead. Auth walls and bot blocks (401/403/405/429) mean the site is
 * alive; 5xx and network errors are inconclusive ("unknown") so a
 * temporary outage never gets a good bookmark deleted.
 */
export function classifyLinkStatus(status: number | null): LinkVerdict {
  if (status === null) return "unknown";
  if (status === 404 || status === 410) return "dead";
  if (status >= 200 && status < 400) return "ok";
  if (status === 401 || status === 403 || status === 405 || status === 429) return "ok";
  return "unknown";
}

/**
 * HEAD is unreliable: many CDNs/WAFs answer 404/405 or drop HEAD for
 * pages that open fine in a browser. Any HEAD result that is not
 * clearly alive must be rechecked with GET before judging — in
 * particular a HEAD 404 alone must never mark a bookmark dead.
 */
export function needsGetRecheck(headStatus: number | null): boolean {
  return classifyLinkStatus(headStatus) !== "ok";
}

/**
 * Final verdict from HEAD (+ GET recheck when needed). Dead requires
 * the GET recheck to also return 404/410; if GET is inconclusive
 * (timeout, 5xx, network error) the verdict is "unknown", not dead.
 */
export function resolveLinkVerdict(
  headStatus: number | null,
  getStatus: number | null | undefined
): LinkVerdict {
  if (!needsGetRecheck(headStatus)) return "ok";
  if (getStatus === undefined) return classifyLinkStatus(headStatus);
  return classifyLinkStatus(getStatus);
}

/**
 * Stored linkStatus after a fresh check. A recheck always overwrites
 * the old state: "ok" clears a previous dead mark, and "unknown"
 * clears it too — only a definitive fresh 404/410 keeps a bookmark
 * greyed out, so a past misjudgement can never stick forever.
 */
export function applyLinkVerdict(
  verdict: LinkVerdict
): "ok" | "dead" | undefined {
  return verdict === "unknown" ? undefined : verdict;
}
