// Minimal in-memory sliding-window rate limiter (single-instance app).

const buckets = new Map<string, number[]>();

function prune(key: string, windowMs: number, now: number): number[] {
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length) buckets.set(key, hits);
  else buckets.delete(key);
  return hits;
}

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

/** Check without recording a hit. */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now()
): RateLimitResult {
  const hits = prune(key, windowMs, now);
  if (hits.length < limit) return { ok: true, retryAfterSec: 0 };
  const retryAfterSec = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
  return { ok: false, retryAfterSec };
}

export function recordRateLimitHit(key: string, windowMs: number, now = Date.now()): void {
  const hits = prune(key, windowMs, now);
  hits.push(now);
  buckets.set(key, hits);
  // Opportunistic cleanup so the map cannot grow unbounded.
  if (buckets.size > 5000) {
    for (const k of buckets.keys()) prune(k, windowMs, now);
  }
}

export function clearRateLimit(key: string): void {
  buckets.delete(key);
}

/** Client IP behind the Baota/Nginx reverse proxy. */
export function clientIp(req: { headers: { get(name: string): string | null } }): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}
