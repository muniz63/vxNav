import type { Bookmark } from "@/types";

/**
 * Smart "常用" ranking: click count decayed by time since last visit
 * (half-life 30 days). Pinned bookmarks are excluded — they already have
 * their own manual section, so nothing shows twice. Bookmarks never
 * clicked don't qualify. Old data without lastClickedAt gets a neutral
 * decay so historical click counts still count, just slightly less.
 */
export function frequentBookmarks(
  bookmarks: Bookmark[],
  limit = 12,
  now = Date.now()
): Bookmark[] {
  const DAY = 86_400_000;
  return bookmarks
    .filter((b) => !b.pinned && (b.clickCount ?? 0) > 0)
    .map((b) => {
      const days = b.lastClickedAt ? Math.max(0, (now - b.lastClickedAt) / DAY) : 15;
      const score = (b.clickCount ?? 0) * Math.pow(0.5, days / 30);
      return { b, score };
    })
    .sort(
      (x, y) =>
        y.score - x.score ||
        (y.b.lastClickedAt ?? 0) - (x.b.lastClickedAt ?? 0) ||
        (y.b.clickCount ?? 0) - (x.b.clickCount ?? 0)
    )
    .slice(0, limit)
    .map(({ b }) => b);
}
