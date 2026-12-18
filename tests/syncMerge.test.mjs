import assert from "node:assert/strict";
import test from "node:test";
import { mergeSyncData } from "../src/lib/syncMerge.ts";

const settings = { searchEngine: "google" };
const bm = (id, extra = {}) => ({ id, folderId: "f1", title: id, url: `https://${id}.example`, createdAt: 1, ...extra });
const data = (bookmarks) => ({ folders: [{ id: "f1", name: "收藏", order: 1 }], bookmarks, settings });

test("keeps local and cloud additions on conflict", () => {
  const merged = mergeSyncData(data([bm("a")]), data([bm("a"), bm("local")]), data([bm("a"), bm("cloud")]));
  assert.deepEqual(merged.bookmarks.map((b) => b.id).sort(), ["a", "cloud", "local"]);
});

test("honours deletions unless the other side modified the item", () => {
  const deleted = mergeSyncData(data([bm("a"), bm("b")]), data([bm("a")]), data([bm("a"), bm("b")]));
  assert.deepEqual(deleted.bookmarks.map((b) => b.id), ["a"]);

  const modified = mergeSyncData(
    data([bm("a"), bm("b")]),
    data([bm("a")]),
    data([bm("a"), bm("b", { title: "改过", updatedAt: 9 })])
  );
  assert.deepEqual(modified.bookmarks.map((b) => b.id).sort(), ["a", "b"]);
});

test("newer edit wins when both sides changed", () => {
  const merged = mergeSyncData(
    data([bm("a")]),
    data([bm("a", { title: "本地", updatedAt: 5 })]),
    data([bm("a", { title: "云端", updatedAt: 8 })])
  );
  assert.equal(merged.bookmarks[0].title, "云端");
});

import { isClickOnlyChange } from "../src/lib/syncMerge.ts";

test("isClickOnlyChange: visit counters only", () => {
  const folders = [{ id: "f1", name: "F", order: 1 }];
  const settings = {};
  const bm = { id: "a", folderId: "f1", title: "A", url: "https://a.example", createdAt: 1, clickCount: 1 };
  const prev = { folders, settings, bookmarks: [bm] };
  const clicked = { folders, settings, bookmarks: [{ ...bm, clickCount: 2, lastClickedAt: 9, updatedAt: 9 }] };
  assert.equal(isClickOnlyChange(prev, clicked), true);
  // real edits are not click-only
  assert.equal(isClickOnlyChange(prev, { folders, settings, bookmarks: [{ ...bm, title: "B" }] }), false);
  assert.equal(isClickOnlyChange(prev, { folders, settings: { x: 1 }, bookmarks: clicked.bookmarks }), false);
  assert.equal(isClickOnlyChange(prev, { folders, settings, bookmarks: [] }), false);
  assert.equal(isClickOnlyChange(null, clicked), false);
  assert.equal(isClickOnlyChange(prev, prev), false);
});
