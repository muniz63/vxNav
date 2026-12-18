import type { Bookmark, Folder, Settings } from "@/types";
import { normalizeWallpaperSettings } from "./wallpaper.ts";

export interface SyncData {
  folders: Folder[];
  bookmarks: Bookmark[];
  settings: Settings;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function mergeById<T extends { id: string; updatedAt?: number }>(
  base: T[],
  local: T[],
  cloud: T[]
): T[] {
  const baseMap = new Map(base.map((item) => [item.id, item]));
  const localMap = new Map(local.map((item) => [item.id, item]));
  const cloudMap = new Map(cloud.map((item) => [item.id, item]));
  const ids = new Set([...baseMap.keys(), ...localMap.keys(), ...cloudMap.keys()]);
  const merged: T[] = [];

  for (const id of ids) {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const c = cloudMap.get(id);

    if (!b) {
      // Added on one or both sides after the last synced snapshot.
      if (l && c) merged.push((l.updatedAt ?? 0) >= (c.updatedAt ?? 0) ? l : c);
      else if (l || c) merged.push((l ?? c) as T);
      continue;
    }
    if (!l && !c) continue; // deleted on both sides
    if (!l) {
      // Local deletion wins unless cloud changed it after the base snapshot.
      if (c && !same(b, c)) merged.push(c);
      continue;
    }
    if (!c) {
      // Cloud deletion wins unless local changed it after the base snapshot.
      if (!same(b, l)) merged.push(l);
      continue;
    }
    if (same(b, l)) merged.push(c);
    else if (same(b, c)) merged.push(l);
    else merged.push((l.updatedAt ?? 0) >= (c.updatedAt ?? 0) ? l : c);
  }

  // Keep cloud ordering first, then local-only additions in local order.
  const order = new Map<string, number>();
  cloud.forEach((item, i) => order.set(item.id, i));
  local.forEach((item, i) => {
    if (!order.has(item.id)) order.set(item.id, cloud.length + i);
  });
  return merged.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/**
 * Three-way merge against the last synced snapshot.
 * Local additions are never dropped; deletions are honoured unless the
 * other side modified the item after the base snapshot.
 */
export function mergeSyncData(base: SyncData, local: SyncData, cloud: SyncData): SyncData {
  return {
    folders: mergeById(base.folders, local.folders, cloud.folders),
    bookmarks: mergeById(base.bookmarks, local.bookmarks, cloud.bookmarks),
    // Settings merge whole-object (local wins when changed); wallpaper
    // list is deduped/capped either way. Legacy base64 vs migrated URL
    // formats converge server-side on the next push.
    settings: normalizeWallpaperSettings(
      same(base.settings, local.settings) ? cloud.settings : local.settings
    ),
  };
}

// True when the only difference vs the previous snapshot is visit
// counters (clickCount/lastClickedAt/updatedAt) — such changes can wait
// and merge into one sync instead of pushing the whole package per click.
export function isClickOnlyChange(prev: SyncData | null, data: SyncData): boolean {
  if (!prev) return false;
  if (prev.folders !== data.folders || prev.settings !== data.settings) return false;
  if (prev.bookmarks === data.bookmarks) return false;
  if (prev.bookmarks.length !== data.bookmarks.length) return false;
  let changed = false;
  for (let i = 0; i < data.bookmarks.length; i++) {
    const a = prev.bookmarks[i];
    const b = data.bookmarks[i];
    if (a === b) continue;
    if (
      a.id !== b.id ||
      a.folderId !== b.folderId ||
      a.title !== b.title ||
      a.url !== b.url ||
      a.description !== b.description ||
      a.icon !== b.icon ||
      a.pinned !== b.pinned ||
      a.createdAt !== b.createdAt ||
      a.linkStatus !== b.linkStatus ||
      a.linkCheckedAt !== b.linkCheckedAt
    ) {
      return false;
    }
    changed = true;
  }
  return changed;
}

