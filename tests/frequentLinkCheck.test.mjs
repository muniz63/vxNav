import assert from "node:assert/strict";
import test from "node:test";
import { frequentBookmarks } from "../src/lib/frequent.ts";
import { classifyLinkStatus } from "../src/lib/linkCheck.ts";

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
