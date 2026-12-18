import type { Bookmark } from "@/types";

// Pinyin-initial lookup without a dictionary dependency: the zh pinyin
// collator sorts characters by reading, so a character's initial is the
// last boundary character it sorts at or after. Polyphones use their
// default reading (e.g. 重 -> z), which is acceptable for search.
const BOUNDARIES: [string, string][] = [
  ["a", "啊"], ["b", "芭"], ["c", "擦"], ["d", "搭"], ["e", "蛾"],
  ["f", "发"], ["g", "噶"], ["h", "哈"], ["j", "击"], ["k", "喀"],
  ["l", "垃"], ["m", "妈"], ["n", "拿"], ["o", "哦"], ["p", "啪"],
  ["q", "期"], ["r", "然"], ["s", "撒"], ["t", "塌"], ["w", "挖"],
  ["x", "昔"], ["y", "压"], ["z", "匝"],
];

let collator: Intl.Collator | null = null;
const initialCache = new Map<string, string>();

export function pinyinInitials(text: string): string {
  if (!collator) {
    try {
      collator = new Intl.Collator("zh-Hans-CN-u-co-pinyin");
    } catch {
      collator = new Intl.Collator("zh");
    }
  }
  let out = "";
  for (const ch of text) {
    if (/[a-z0-9]/i.test(ch)) {
      out += ch.toLowerCase();
      continue;
    }
    if (!/[\u4e00-\u9fff]/.test(ch)) continue;
    let initial = initialCache.get(ch);
    if (initial === undefined) {
      initial = "";
      for (const [letter, boundary] of BOUNDARIES) {
        if (collator.compare(ch, boundary) >= 0) initial = letter;
        else break;
      }
      initialCache.set(ch, initial);
    }
    out += initial;
  }
  return out;
}

function isSubsequence(query: string, text: string): boolean {
  let i = 0;
  for (const ch of text) {
    if (ch === query[i]) i++;
    if (i === query.length) return true;
  }
  return query.length === 0;
}

/** Higher is better; -1 means no match. */
export function scoreBookmark(
  query: string,
  bookmark: Pick<Bookmark, "title" | "url" | "description">,
  folderName = ""
): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const title = bookmark.title.toLowerCase();
  const url = bookmark.url.toLowerCase();
  const folder = folderName.toLowerCase();
  const desc = (bookmark.description || "").toLowerCase();

  if (title === q) return 100;
  if (title.startsWith(q)) return 90;
  if (title.includes(q)) return 80;

  if (/^[a-z0-9]+$/.test(q)) {
    const initials = pinyinInitials(bookmark.title);
    if (initials.startsWith(q)) return 75;
    if (initials.includes(q)) return 65;
    const folderInitials = pinyinInitials(folderName);
    if (folderInitials.startsWith(q) || folderInitials.includes(q)) return 45;
  }

  if (url.includes(q)) return 60;
  if (folder.includes(q)) return 50;
  if (desc.includes(q)) return 40;
  if (isSubsequence(q, title)) return 30;
  if (isSubsequence(q, url)) return 20;
  return -1;
}

export function searchBookmarks<T extends Bookmark>(
  query: string,
  bookmarks: T[],
  folderNameOf: (bookmark: T) => string = () => "",
  limit = 12
): T[] {
  const q = query.trim();
  if (!q) {
    return [...bookmarks]
      .sort(
        (a, b) =>
          Number(b.pinned || false) - Number(a.pinned || false) ||
          (b.clickCount || 0) - (a.clickCount || 0)
      )
      .slice(0, limit);
  }
  return bookmarks
    .map((b) => ({ b, score: scoreBookmark(q, b, folderNameOf(b)) }))
    .filter((r) => r.score >= 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.b.clickCount || 0) - (a.b.clickCount || 0)
    )
    .slice(0, limit)
    .map((r) => r.b);
}
