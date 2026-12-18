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
