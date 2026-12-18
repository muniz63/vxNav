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
