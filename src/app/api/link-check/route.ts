import { NextRequest, NextResponse } from "next/server";
import { ssrfError } from "@/lib/ssrf";
import { needsGetRecheck, resolveLinkVerdict, LinkVerdict } from "@/lib/linkCheck";
import { checkRateLimit, recordRateLimitHit, clientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const MAX_URLS = 60;
const CONCURRENCY = 8;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;

interface CheckItem {
  id: string;
  url: string;
}
interface CheckResult {
  id: string;
  verdict: LinkVerdict;
  status: number | null;
}

/** One request, following redirects manually so every hop is SSRF-checked. */
async function probe(start: URL, method: "HEAD" | "GET"): Promise<number | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (await ssrfError(current)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(current.href, {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        },
      });
      // Drain/cancel body so the socket is released promptly.
      await res.body?.cancel().catch(() => {});
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location || hop === MAX_REDIRECTS) return res.status;
        current = new URL(location, current.href);
        continue;
      }
      return res.status;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function checkOne(item: CheckItem): Promise<CheckResult> {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(item.url) ? item.url : "https://" + item.url);
  } catch {
    return { id: item.id, verdict: "unknown", status: null };
  }
  const headStatus = await probe(url, "HEAD");
  // HEAD alone is not proof of death: CDNs/WAFs often 404 or drop HEAD
  // for pages that open fine. Recheck with GET whenever HEAD is not
  // clearly alive; dead requires GET to also return 404/410.
  let getStatus: number | null | undefined;
  if (needsGetRecheck(headStatus)) {
    getStatus = await probe(url, "GET");
  }
  return {
    id: item.id,
    verdict: resolveLinkVerdict(headStatus, getStatus),
    status: getStatus ?? headStatus,
  };
}

export async function POST(request: NextRequest) {
  const limitKey = `link-check:${clientIp(request)}`;
  const limit = checkRateLimit(limitKey, 10, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "检测太频繁，请稍后再试" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }
  recordRateLimitHit(limitKey, 60_000);

  let items: CheckItem[];
  try {
    const body = await request.json();
    items = Array.isArray(body?.items) ? body.items : [];
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  items = items
    .filter((i) => i && typeof i.id === "string" && typeof i.url === "string")
    .slice(0, MAX_URLS);
  if (items.length === 0) {
    return NextResponse.json({ error: "items is required" }, { status: 400 });
  }

  const results: CheckResult[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await checkOne(items[i]);
      }
    })
  );

  return NextResponse.json({ results, checkedAt: Date.now() });
}
