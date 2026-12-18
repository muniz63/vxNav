import assert from "node:assert/strict";
import test from "node:test";
import { frequentBookmarks } from "../src/lib/frequent.ts";
import { classifyLinkStatus, needsGetRecheck, resolveLinkVerdict, applyLinkVerdict } from "../src/lib/linkCheck.ts";

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;
const bm = (id, extra = {}) => ({
  id, folderId: "f1", title: id, url: `https://${id}.example`, createdAt: 1, ...extra,
});

test("frequent: clicks decayed by recency, pinned and unclicked excluded", () => {
  const list = [
    bm("pinned-hot", { pinned: true, clickCount: 100, lastClickedAt: NOW }),
    bm("never", {}),
    bm("recent", { clickCount: 4, lastClickedAt: NOW - DAY }),
    bm("stale", { clickCount: 20, lastClickedAt: NOW - 120 * DAY }),
    bm("legacy", { clickCount: 10 }), // old data, no lastClickedAt
  ];
  const ids = frequentBookmarks(list, 12, NOW).map((b) => b.id);
  assert.deepEqual(ids, ["legacy", "recent", "stale"]);
});

test("frequent: limit respected", () => {
  const list = Array.from({ length: 20 }, (_, i) =>
    bm(`b${i}`, { clickCount: i + 1, lastClickedAt: NOW })
  );
  const top = frequentBookmarks(list, 12, NOW);
  assert.equal(top.length, 12);
  assert.equal(top[0].id, "b19");
});

test("link verdict: only 404/410 are dead", () => {
  for (const s of [200, 204, 301, 302, 401, 403, 405, 429]) {
    assert.equal(classifyLinkStatus(s), "ok", String(s));
  }
  assert.equal(classifyLinkStatus(404), "dead");
  assert.equal(classifyLinkStatus(410), "dead");
  for (const s of [500, 502, 503, 400, null]) {
    assert.equal(classifyLinkStatus(s), "unknown", String(s));
  }
});

test("link verdict: HEAD misjudgement is rechecked with GET", () => {
  // HEAD clearly alive -> no recheck needed
  for (const s of [200, 301, 403, 405, 429]) assert.equal(needsGetRecheck(s), false, String(s));
  // HEAD 404/405/timeout/5xx must be rechecked, never judged on HEAD alone
  for (const s of [404, 410, 500, null]) assert.equal(needsGetRecheck(s), true, String(s));
  // Site opens fine via GET despite HEAD 404 -> ok (the reported bug)
  assert.equal(resolveLinkVerdict(404, 200), "ok");
  assert.equal(resolveLinkVerdict(404, 403), "ok");
  assert.equal(resolveLinkVerdict(null, 200), "ok");
  // Dead only when GET also definitively 404/410
  assert.equal(resolveLinkVerdict(404, 404), "dead");
  assert.equal(resolveLinkVerdict(404, 410), "dead");
  // GET inconclusive -> unknown, not dead
  assert.equal(resolveLinkVerdict(404, null), "unknown");
  assert.equal(resolveLinkVerdict(404, 503), "unknown");
  assert.equal(resolveLinkVerdict(null, null), "unknown");
});

test("link status: recheck overwrites and clears old dead mark", () => {
  assert.equal(applyLinkVerdict("ok"), "ok"); // recovery on recheck
  assert.equal(applyLinkVerdict("unknown"), undefined); // inconclusive clears grey-out
  assert.equal(applyLinkVerdict("dead"), "dead");
});
