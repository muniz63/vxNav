import assert from "node:assert/strict";
import test from "node:test";
import { pinyinInitials, searchBookmarks } from "../src/lib/commandSearch.ts";

const bm = (id, title, url, extra = {}) => ({
  id, folderId: "f1", title, url, createdAt: 1, ...extra,
});
const list = [
  bm("a", "百度", "https://www.baidu.com"),
  bm("b", "哔哩哔哩", "https://www.bilibili.com", { clickCount: 5 }),
  bm("c", "知乎", "https://www.zhihu.com"),
  bm("d", "GitHub", "https://github.com", { pinned: true }),
  bm("e", "网易云音乐", "https://music.163.com"),
];
const folderOf = () => "常用工具";

test("pinyin initials", () => {
  assert.equal(pinyinInitials("百度"), "bd");
  assert.equal(pinyinInitials("哔哩哔哩"), "blbl");
  assert.equal(pinyinInitials("网易云音乐"), "wyyyl");
  assert.equal(pinyinInitials("GitHub 仓库"), "githubck");
});

test("search by title, url, folder and initials", () => {
  assert.equal(searchBookmarks("百", list, folderOf)[0].id, "a");
  assert.equal(searchBookmarks("bd", list, folderOf)[0].id, "a");
  assert.equal(searchBookmarks("bl", list, folderOf)[0].id, "b");
  assert.equal(searchBookmarks("zhihu", list, folderOf)[0].id, "c");
  assert.equal(searchBookmarks("git", list, folderOf)[0].id, "d");
  assert.equal(searchBookmarks("cygj", list, folderOf).length, 5); // folder initials
  assert.equal(searchBookmarks("不存在的东西", list, folderOf).length, 0);
});

test("empty query surfaces pinned then most clicked", () => {
  const ids = searchBookmarks("", list, folderOf).map((b) => b.id);
  assert.equal(ids[0], "d");
  assert.equal(ids[1], "b");
});

test("fuzzy subsequence match ranks below substring", () => {
  const res = searchBookmarks("gthb", list, folderOf);
  assert.equal(res[0].id, "d");
});
