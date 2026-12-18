"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Bookmark, Folder, Settings, SearchEngine } from "@/types";
import { DEFAULT_BOOKMARKS, DEFAULT_FOLDERS, DEFAULT_SETTINGS } from "@/lib/constants";
import { stripEmojis } from "@/lib/utils";
import { parseBrowserBookmarkHtml, generateBrowserBookmarkHtml } from "@/lib/bookmarkParser";
import { mergeSyncData, isClickOnlyChange, SyncData } from "@/lib/syncMerge";
import { applyLinkVerdict } from "@/lib/linkCheck";
import { collectDataUrlWallpapers, replaceWallpapers } from "@/lib/wallpaper";

const STORAGE_KEY_FOLDERS = "nav_obsidian_folders_v1";
const STORAGE_KEY_BOOKMARKS = "nav_obsidian_bookmarks_v1";
const STORAGE_KEY_SETTINGS = "nav_obsidian_settings_v1";
const STORAGE_KEY_CLEANED_BUILTINS = "nav_obsidian_cleaned_builtins_v2";
const STORAGE_KEY_SYNC_META = "nav_obsidian_sync_meta_v1";

const BUILTIN_FOLDER_IDS = new Set(["fav", "ai", "dev", "design", "tools"]);
const BUILTIN_BOOKMARK_IDS = new Set([
  "bm-github",
  "bm-v2ex",
  "bm-bilibili",
  "bm-chatgpt",
  "bm-claude",
  "bm-deepseek",
  "bm-nextjs",
  "bm-tailwind",
  "bm-obsidianui",
  "bm-figma",
  "bm-dribbble",
  "bm-notion",
]);

export interface AuthUser {
  id: string;
  username: string;
}

export type SyncStatus = "synced" | "syncing" | "offline" | "unauthenticated";

export function useBookmarkStore() {
  const [folders, setFolders] = useState<Folder[]>(DEFAULT_FOLDERS);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(DEFAULT_BOOKMARKS);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [activeFolderId, setActiveFolderId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [enrichStatus, setEnrichStatus] = useState<{
    running: boolean;
    current: number;
    total: number;
  }>({
    running: false,
    current: 0,
    total: 0,
  });

  // User & Cross-device Sync state
  const [user, setUser] = useState<AuthUser | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("unauthenticated");
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const localVersionRef = useRef<number>(0);
  const isInitialSyncDoneRef = useRef<boolean>(false);
  const isPullingRef = useRef<boolean>(false);
  const isPushingRef = useRef<boolean>(false);
  const syncDebounceTimer = useRef<NodeJS.Timeout | null>(null);
  const pendingPushDataRef = useRef<SyncData | null>(null);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  const baseDataRef = useRef<SyncData | null>(null); // last synced snapshot
  const baseUserIdRef = useRef<string | null>(null);
  const dirtyRef = useRef<boolean>(false); // local changes not yet confirmed by server
  const currentDataRef = useRef<SyncData>({ folders, bookmarks, settings });
  const pushLoopRef = useRef<Promise<void> | null>(null);
  const retryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const runPushLoopRef = useRef<(() => Promise<void>) | null>(null);
  const prevAutoSyncDataRef = useRef<SyncData | null>(null);
  const clickWindowStartRef = useRef<number | null>(null);
  const wallpaperMigratingRef = useRef<boolean>(false);

  useEffect(() => {
    currentDataRef.current = { folders, bookmarks, settings };
  }, [folders, bookmarks, settings]);

  const persistSyncMeta = useCallback(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_SYNC_META,
        JSON.stringify({
          userId: baseUserIdRef.current,
          version: localVersionRef.current,
          dirty: dirtyRef.current,
          base: baseDataRef.current,
        })
      );
    } catch {}
  }, []);

  const readLocalData = useCallback((): SyncData => {
    try {
      const sf = localStorage.getItem(STORAGE_KEY_FOLDERS);
      const sb = localStorage.getItem(STORAGE_KEY_BOOKMARKS);
      const ss = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (sf && sb) {
        return {
          folders: JSON.parse(sf),
          bookmarks: JSON.parse(sb),
          settings: ss ? { ...DEFAULT_SETTINGS, ...JSON.parse(ss) } : currentDataRef.current.settings,
        };
      }
    } catch {}
    return currentDataRef.current;
  }, []);

  const applyData = useCallback(
    (data: SyncData, base: SyncData, version: number, dirty: boolean) => {
      isPullingRef.current = true;
      baseDataRef.current = base;
      localVersionRef.current = version;
      dirtyRef.current = dirty;
      currentDataRef.current = data;
      setFolders(data.folders);
      setBookmarks(data.bookmarks);
      setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      try {
        localStorage.setItem(STORAGE_KEY_FOLDERS, JSON.stringify(data.folders));
        localStorage.setItem(STORAGE_KEY_BOOKMARKS, JSON.stringify(data.bookmarks));
        localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(data.settings));
      } catch {}
      persistSyncMeta();
      setTimeout(() => {
        isPullingRef.current = false;
      }, 200);
    },
    [persistSyncMeta]
  );

  // Load from local storage
  useEffect(() => {
    try {
      let loadedFolders: Folder[] = [];
      const storedFolders = localStorage.getItem(STORAGE_KEY_FOLDERS);
      if (storedFolders) {
        const parsed: Folder[] = JSON.parse(storedFolders);
        loadedFolders = parsed.map((f) => ({ ...f, name: stripEmojis(f.name) }));
      }

      let loadedBookmarks: Bookmark[] = [];
      const storedBookmarks = localStorage.getItem(STORAGE_KEY_BOOKMARKS);
      if (storedBookmarks) {
        const parsed: Bookmark[] = JSON.parse(storedBookmarks);
        loadedBookmarks = parsed.map((b) => ({
          ...b,
          title: stripEmojis(b.title),
          description: stripEmojis(b.description || ""),
        }));
      }

      // Check if built-ins have been purged
      const alreadyCleaned = localStorage.getItem(STORAGE_KEY_CLEANED_BUILTINS);
      if (!alreadyCleaned) {
        // Automatically delete system built-in bookmarks and categories
        loadedBookmarks = loadedBookmarks.filter((b) => !BUILTIN_BOOKMARK_IDS.has(b.id));
        loadedFolders = loadedFolders.filter((f) => !BUILTIN_FOLDER_IDS.has(f.id));

        // If user has custom bookmarks whose folder was one of the purged built-in folders:
        const remainingFolderIds = new Set(loadedFolders.map((f) => f.id));
        const orphanBookmarks = loadedBookmarks.filter((b) => !remainingFolderIds.has(b.folderId));
        if (orphanBookmarks.length > 0) {
          if (loadedFolders.length === 0) {
            const defaultFolder: Folder = {
              id: "folder-" + Date.now(),
              name: "我的收藏",
              order: 1,
            };
            loadedFolders.push(defaultFolder);
            remainingFolderIds.add(defaultFolder.id);
          }
          const fallbackId = loadedFolders[0].id;
          loadedBookmarks = loadedBookmarks.map((b) =>
            remainingFolderIds.has(b.folderId) ? b : { ...b, folderId: fallbackId }
          );
        }

        localStorage.setItem(STORAGE_KEY_CLEANED_BUILTINS, "true");
        localStorage.setItem(STORAGE_KEY_FOLDERS, JSON.stringify(loadedFolders));
        localStorage.setItem(STORAGE_KEY_BOOKMARKS, JSON.stringify(loadedBookmarks));
      }

      try {
        const meta = JSON.parse(localStorage.getItem(STORAGE_KEY_SYNC_META) || "null");
        if (meta && typeof meta.version === "number") {
          localVersionRef.current = meta.version;
          baseDataRef.current = meta.base ?? null;
          baseUserIdRef.current = meta.userId ?? null;
          dirtyRef.current = Boolean(meta.dirty);
        }
      } catch {}

      setFolders(loadedFolders);
      setBookmarks(loadedBookmarks);

      const storedSettings = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (storedSettings) {
        const parsed = JSON.parse(storedSettings);
        if (parsed.bgOpacity === 0.65 || parsed.bgOpacity === 0.40) {
          parsed.bgOpacity = 0;
        }
        setSettings({ ...DEFAULT_SETTINGS, ...parsed });
      }
    } catch (e) {
      console.error("Failed to load bookmarks from storage", e);
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Save changes to localStorage
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY_FOLDERS, JSON.stringify(folders));
    } catch (e) {
      console.error("Failed to save folders", e);
    }
  }, [folders, isLoaded]);

  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY_BOOKMARKS, JSON.stringify(bookmarks));
    } catch (e) {
      console.error("Failed to save bookmarks", e);
    }
  }, [bookmarks, isLoaded]);

  useEffect(() => {
    if (!isLoaded) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
      } catch (e) {
        console.error("Failed to save settings", e);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [settings, isLoaded]);

  // Set up BroadcastChannel for instant same-device cross-tab synchronization
  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("vxnav_cross_tab_sync");
    broadcastChannelRef.current = channel;

    channel.onmessage = (event) => {
      const msg = event.data;
      if (!msg || msg.type !== "SYNC_STATE_BROADCAST") return;
      const { folders: newFolders, bookmarks: newBookmarks, settings: newSettings, version, updatedAt } =
        msg.payload || {};
      // Never overwrite unsynced local changes; the push path will 409-merge.
      if (dirtyRef.current || pendingPushDataRef.current) return;
      if (typeof version === "number" && version > localVersionRef.current) {
        const data: SyncData = {
          folders: Array.isArray(newFolders) ? newFolders : [],
          bookmarks: Array.isArray(newBookmarks) ? newBookmarks : [],
          settings: newSettings || currentDataRef.current.settings,
        };
        applyData(data, data, version, false);
        setLastSyncedAt(updatedAt || Date.now());
        setSyncStatus("synced");
      }
    };

    return () => {
      channel.close();
      broadcastChannelRef.current = null;
    };
  }, [applyData]);

  // Serialized push: one request in flight, newer changes queue as pending.
  // Failures keep pending + dirty and retry with backoff; 409 merges and retries.
  const runPushLoop = useCallback((): Promise<void> => {
    if (pushLoopRef.current) return pushLoopRef.current;
    const loop = (async () => {
      let conflicts = 0;
      while (userRef.current && pendingPushDataRef.current) {
        const pushData = pendingPushDataRef.current;
        pendingPushDataRef.current = null;
        isPushingRef.current = true;
        setSyncStatus("syncing");
        try {
          const res = await fetch("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...pushData, clientVersion: localVersionRef.current }),
          });
          if (res.ok) {
            const data = await res.json();
            localVersionRef.current = data.version;
            baseDataRef.current = pushData;
            baseUserIdRef.current = userRef.current.id;
            retryAttemptRef.current = 0;
            conflicts = 0;
            if (!pendingPushDataRef.current) dirtyRef.current = false;
            persistSyncMeta();
            setSyncStatus("synced");
            setLastSyncedAt(data.updated_at);
            broadcastChannelRef.current?.postMessage({
              type: "SYNC_STATE_BROADCAST",
              payload: { ...pushData, version: data.version, updatedAt: data.updated_at },
            });
          } else if (res.status === 409 && conflicts < 5) {
            conflicts += 1;
            const cloud = await res.json();
            const cloudData: SyncData = {
              folders: Array.isArray(cloud.folders) ? cloud.folders : [],
              bookmarks: Array.isArray(cloud.bookmarks) ? cloud.bookmarks : [],
              settings: cloud.settings || pushData.settings,
            };
            const base =
              baseDataRef.current && baseUserIdRef.current === userRef.current.id
                ? baseDataRef.current
                : { folders: [], bookmarks: [], settings: {} as Settings };
            const local = pendingPushDataRef.current ?? pushData;
            const merged = mergeSyncData(base, local, cloudData);
            applyData(merged, cloudData, cloud.version ?? 0, true);
            pendingPushDataRef.current = merged;
          } else {
            throw new Error(`sync push failed: ${res.status}`);
          }
        } catch {
          // Keep the newest snapshot for retry; never drop unsynced changes.
          if (!pendingPushDataRef.current) pendingPushDataRef.current = pushData;
          dirtyRef.current = true;
          persistSyncMeta();
          setSyncStatus("offline");
          const delay = Math.min(30000, 1000 * 2 ** retryAttemptRef.current);
          retryAttemptRef.current += 1;
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => void runPushLoopRef.current?.(), delay);
          break;
        } finally {
          isPushingRef.current = false;
        }
      }
    })();
    pushLoopRef.current = loop;
    void loop.finally(() => {
      if (pushLoopRef.current === loop) pushLoopRef.current = null;
    });
    return loop;
  }, [applyData, persistSyncMeta]);

  useEffect(() => {
    runPushLoopRef.current = runPushLoop;
  }, [runPushLoop]);

  const queuePush = useCallback(
    (data: SyncData) => {
      pendingPushDataRef.current = data;
      dirtyRef.current = true;
      persistSyncMeta();
      return runPushLoop();
    },
    [persistSyncMeta, runPushLoop]
  );

  // Reconcile cloud snapshot with local data without losing unsynced changes.
  const reconcileCloud = useCallback(
    (cloud: { folders?: Folder[]; bookmarks?: Bookmark[]; settings?: Settings; version?: number; updated_at?: number }) => {
      const cloudData: SyncData = {
        folders: Array.isArray(cloud.folders) ? cloud.folders : [],
        bookmarks: Array.isArray(cloud.bookmarks) ? cloud.bookmarks : [],
        settings: cloud.settings || currentDataRef.current.settings,
      };
      const version = cloud.version ?? 0;
      const local = readLocalData();
      if (version === 0) {
        localVersionRef.current = 0;
        baseDataRef.current = null;
        void queuePush(local);
        return;
      }
      if (!dirtyRef.current) {
        applyData(cloudData, cloudData, version, false);
      } else {
        const base =
          baseDataRef.current && baseUserIdRef.current === userRef.current?.id
            ? baseDataRef.current
            : { folders: [], bookmarks: [], settings: {} as Settings };
        const merged = mergeSyncData(base, local, cloudData);
        applyData(merged, cloudData, version, true);
        void queuePush(merged);
      }
      setLastSyncedAt(cloud.updated_at || Date.now());
      setSyncStatus("synced");
    },
    [applyData, queuePush, readLocalData]
  );

  const pullFromCloud = useCallback(async () => {
    if (!userRef.current) return;
    if (dirtyRef.current || pendingPushDataRef.current || isPushingRef.current) {
      void queuePush(currentDataRef.current);
      return;
    }
    try {
      const res = await fetch("/api/sync");
      if (res.ok) {
        const cloudData = await res.json();
        if (typeof cloudData.version === "number" && cloudData.version > localVersionRef.current) {
          reconcileCloud(cloudData);
        }
      }
    } catch {
      // Ignore background pull errors
    }
  }, [queuePush, reconcileCloud]);

  const checkCloudVersionAndSync = useCallback(async () => {
    if (!userRef.current || !isInitialSyncDoneRef.current) return;
    if (dirtyRef.current || pendingPushDataRef.current) {
      void runPushLoop();
      return;
    }
    if (isPullingRef.current || isPushingRef.current) return;
    try {
      const res = await fetch("/api/sync?version_only=1");
      if (res.ok) {
        const data = await res.json();
        if (typeof data.version === "number" && data.version > localVersionRef.current) {
          await pullFromCloud();
        }
      }
    } catch {
      // Ignore background heartbeat error
    }
  }, [pullFromCloud, runPushLoop]);

  // Initial check login status and cloud sync
  useEffect(() => {
    let cancelled = false;

    async function initAuthAndSync() {
      try {
        const meRes = await fetch("/api/auth/me");
        if (!meRes.ok) {
          if (!cancelled) {
            setUser(null);
            userRef.current = null;
            setSyncStatus("unauthenticated");
            try {
              const guestRes = await fetch("/api/sync");
              if (guestRes.ok && !cancelled) {
                const guestData = await guestRes.json();
                if (Array.isArray(guestData.folders)) {
                  const sf = localStorage.getItem(STORAGE_KEY_FOLDERS);
                  if (!sf || JSON.parse(sf).length === 0) {
                    if (guestData.folders.length > 0) setFolders(guestData.folders);
                    if (Array.isArray(guestData.bookmarks)) setBookmarks(guestData.bookmarks);
                    if (guestData.settings) setSettings((prev) => ({ ...prev, ...guestData.settings }));
                  }
                }
              }
            } catch {}
            isInitialSyncDoneRef.current = true;
          }
          return;
        }

        const meData = await meRes.json();
        if (cancelled) return;

        if (meData.user) {
          setUser(meData.user);
          userRef.current = meData.user;
          setSyncStatus("syncing");
          const syncRes = await fetch("/api/sync");
          if (cancelled) return;
          if (syncRes.ok) {
            reconcileCloud(await syncRes.json());
          } else {
            // Keep local data and dirty flag; heartbeat/retry will push later.
            setSyncStatus("offline");
            if (dirtyRef.current) void queuePush(readLocalData());
          }
          isInitialSyncDoneRef.current = true;
        } else {
          setUser(null);
          userRef.current = null;
          setSyncStatus("unauthenticated");
          isInitialSyncDoneRef.current = true;
        }
      } catch {
        if (!cancelled) {
          setSyncStatus(userRef.current ? "offline" : "unauthenticated");
          isInitialSyncDoneRef.current = true;
        }
      }
    }

    initAuthAndSync();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-sync on local user changes (250ms debounced; click-only changes
  // merge over 5s; serialized by queuePush)
  useEffect(() => {
    if (!isLoaded || !user || !isInitialSyncDoneRef.current) return;
    const data: SyncData = { folders, bookmarks, settings };
    if (!dirtyRef.current && JSON.stringify(data) === JSON.stringify(baseDataRef.current)) return;
    if (isPullingRef.current && !dirtyRef.current) return;

    pendingPushDataRef.current = data;
    dirtyRef.current = true;
    persistSyncMeta();

    // Visit-counter-only changes merge over a 5s window (one whole-package
    // push instead of one per click); any real edit resets to 250ms.
    // Page-hide/close flush below still fires immediately either way.
    const clickOnly = isClickOnlyChange(prevAutoSyncDataRef.current, data);
    prevAutoSyncDataRef.current = data;
    let delay = 250;
    if (clickOnly) {
      if (clickWindowStartRef.current === null) clickWindowStartRef.current = Date.now();
      delay = Math.max(0, 5000 - (Date.now() - clickWindowStartRef.current));
    } else {
      clickWindowStartRef.current = null;
    }
    if (syncDebounceTimer.current) clearTimeout(syncDebounceTimer.current);
    syncDebounceTimer.current = setTimeout(() => {
      clickWindowStartRef.current = null;
      void runPushLoop();
    }, delay);
    return () => {
      if (syncDebounceTimer.current) clearTimeout(syncDebounceTimer.current);
    };
  }, [folders, bookmarks, settings, isLoaded, user, persistSyncMeta, runPushLoop]);

  // Legacy base64 wallpapers: once logged in, upload them to the server
  // and swap settings to short URLs so sync payloads stay small. Guests
  // keep wallpapers locally. Failures leave data URLs in place (the sync
  // endpoint also migrates server-side as a backstop).
  useEffect(() => {
    if (!isLoaded || !user || wallpaperMigratingRef.current) return;
    const dataUrls = collectDataUrlWallpapers(settings);
    if (dataUrls.length === 0) return;
    wallpaperMigratingRef.current = true;
    (async () => {
      const mapping = new Map<string, string>();
      for (const dataUrl of dataUrls) {
        try {
          const res = await fetch("/api/wallpapers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataUrl }),
          });
          if (res.ok) {
            const data = await res.json();
            if (typeof data.url === "string") mapping.set(dataUrl, data.url);
          }
        } catch {}
      }
      if (mapping.size > 0) {
        setSettings((prev) => replaceWallpapers(prev, mapping));
      }
      wallpaperMigratingRef.current = false;
    })();
  }, [isLoaded, user, settings]);

  // Best-effort flush before page closes; dirty flag stays until server confirms.
  useEffect(() => {
    const flushPendingSync = () => {
      if (!userRef.current || !isInitialSyncDoneRef.current || !dirtyRef.current) return;
      try {
        fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(pendingPushDataRef.current ?? currentDataRef.current),
            clientVersion: localVersionRef.current,
          }),
          keepalive: true,
        });
      } catch {}
    };

    window.addEventListener("beforeunload", flushPendingSync);
    window.addEventListener("pagehide", flushPendingSync);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushPendingSync();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", flushPendingSync);
      window.removeEventListener("pagehide", flushPendingSync);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // Background heartbeat & active window detection for multi-device sync
  useEffect(() => {
    if (!user) return;
    const handleActive = () => {
      if (document.visibilityState === "visible") checkCloudVersionAndSync();
    };
    window.addEventListener("focus", handleActive);
    document.addEventListener("visibilitychange", handleActive);
    const interval = setInterval(checkCloudVersionAndSync, 15000);
    return () => {
      window.removeEventListener("focus", handleActive);
      document.removeEventListener("visibilitychange", handleActive);
      clearInterval(interval);
    };
  }, [user, checkCloudVersionAndSync]);

  const syncNow = useCallback(async () => {
    if (!userRef.current) {
      setAuthModalOpen(true);
      return;
    }
    setSyncStatus("syncing");
    await queuePush(currentDataRef.current);
    await pullFromCloud();
  }, [pullFromCloud, queuePush]);

  const handleLoginSuccess = useCallback(
    async (loggedInUser: AuthUser) => {
      setUser(loggedInUser);
      userRef.current = loggedInUser;
      setSyncStatus("syncing");
      isInitialSyncDoneRef.current = false;
      try {
        const res = await fetch("/api/sync");
        if (res.ok) {
          reconcileCloud(await res.json());
        } else {
          setSyncStatus("offline");
          void queuePush(readLocalData());
        }
      } catch {
        setSyncStatus("offline");
      } finally {
        isInitialSyncDoneRef.current = true;
      }
    },
    [queuePush, readLocalData, reconcileCloud]
  );

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {}
    setUser(null);
    userRef.current = null;
    setSyncStatus("unauthenticated");
    isInitialSyncDoneRef.current = false;
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    // Keep version/base/dirty so unsynced changes survive a re-login.
  }, []);

  // Bookmark actions
  const addBookmark = useCallback(
    (newBm: Omit<Bookmark, "id" | "createdAt">) => {
      let targetFolderId = newBm.folderId;
      if (!targetFolderId || !folders.some((f) => f.id === targetFolderId)) {
        if (folders.length > 0) {
          targetFolderId = folders[0].id;
        } else {
          const defaultFolder: Folder = {
            id: "folder-" + Date.now(),
            name: "我的收藏",
            order: 1,
          };
          setFolders([defaultFolder]);
          targetFolderId = defaultFolder.id;
        }
      }

      const bookmark: Bookmark = {
        ...newBm,
        folderId: targetFolderId,
        title: stripEmojis(newBm.title),
        description: stripEmojis(newBm.description || ""),
        id: "bm-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
        createdAt: Date.now(),
        clickCount: 0,
      };
      setBookmarks((prev) => [bookmark, ...prev]);
      return bookmark;
    },
    [folders]
  );

  const updateBookmark = useCallback((id: string, updates: Partial<Bookmark>) => {
    setBookmarks((prev) =>
      prev.map((b) =>
        b.id === id
          ? {
              ...b,
              ...updates,
              title: updates.title ? stripEmojis(updates.title) : b.title,
              description:
                updates.description !== undefined
                  ? stripEmojis(updates.description)
                  : b.description,
              updatedAt: Date.now(),
            }
          : b
      )
    );
  }, []);

  const deleteBookmark = useCallback((id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const togglePin = useCallback((id: string) => {
    setBookmarks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, pinned: !b.pinned } : b))
    );
  }, []);

  const recordVisit = useCallback((id: string) => {
    const now = Date.now();
    setBookmarks((prev) =>
      prev.map((b) =>
        b.id === id
          ? {
              ...b,
              clickCount: (b.clickCount || 0) + 1,
              lastClickedAt: now,
              // Opening it proves it is alive: clear any dead mark so a
              // misjudged bookmark recovers the moment it is used.
              ...(b.linkStatus === "dead"
                ? { linkStatus: "ok" as const, linkCheckedAt: now }
                : {}),
              updatedAt: now,
            }
          : b
      )
    );
  }, []);

  // Manual recovery for a bookmark marked dead.
  const markBookmarkAlive = useCallback((id: string) => {
    const now = Date.now();
    setBookmarks((prev) =>
      prev.map((b) =>
        b.id === id && b.linkStatus === "dead"
          ? { ...b, linkStatus: "ok" as const, linkCheckedAt: now, updatedAt: now }
          : b
      )
    );
  }, []);

  // Dead-link check results always overwrite the previous state:
  // ok/unknown clear an old dead mark, only a fresh definitive
  // 404/410 keeps a bookmark greyed out.
  const applyLinkCheck = useCallback(
    (results: { id: string; verdict: "ok" | "dead" | "unknown" }[], checkedAt: number) => {
      const byId = new Map(results.map((r) => [r.id, r.verdict]));
      setBookmarks((prev) =>
        prev.map((b) => {
          const verdict = byId.get(b.id);
          if (!verdict) return b;
          return {
            ...b,
            linkStatus: applyLinkVerdict(verdict),
            linkCheckedAt: checkedAt,
            updatedAt: checkedAt,
          };
        })
      );
    },
    []
  );

  const reorderBookmarks = useCallback((sourceId: string, targetId: string) => {
    setBookmarks((prev) => {
      const sourceIndex = prev.findIndex((b) => b.id === sourceId);
      const targetIndex = prev.findIndex((b) => b.id === targetId);
      if (sourceIndex === -1 || targetIndex === -1 || sourceIndex === targetIndex) return prev;

      const sourceBookmark = prev[sourceIndex];
      const targetBookmark = prev[targetIndex];

      const updatedSource =
        sourceBookmark.folderId !== targetBookmark.folderId
          ? { ...sourceBookmark, folderId: targetBookmark.folderId, updatedAt: Date.now() }
          : sourceBookmark;

      const newBookmarks = [...prev];
      newBookmarks.splice(sourceIndex, 1);
      newBookmarks.splice(targetIndex, 0, updatedSource);
      return newBookmarks;
    });
  }, []);

  const moveBookmarkToFolder = useCallback((bookmarkId: string, targetFolderId: string) => {
    setBookmarks((prev) =>
      prev.map((b) =>
        b.id === bookmarkId ? { ...b, folderId: targetFolderId, updatedAt: Date.now() } : b
      )
    );
  }, []);

  const batchDeleteBookmarks = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setBookmarks((prev) => prev.filter((b) => !idSet.has(b.id)));
  }, []);

  const batchMoveBookmarks = useCallback((ids: string[], targetFolderId: string) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setBookmarks((prev) =>
      prev.map((b) =>
        idSet.has(b.id) ? { ...b, folderId: targetFolderId, updatedAt: Date.now() } : b
      )
    );
  }, []);

  const batchTogglePinBookmarks = useCallback((ids: string[], pinned: boolean) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setBookmarks((prev) =>
      prev.map((b) => (idSet.has(b.id) ? { ...b, pinned, updatedAt: Date.now() } : b))
    );
  }, []);

  // Folder actions
  const addFolder = useCallback((name: string) => {
    const newFolder: Folder = {
      id: "folder-" + Date.now(),
      name: stripEmojis(name),
      order: folders.length + 1,
    };
    setFolders((prev) => [...prev, newFolder]);
    return newFolder;
  }, [folders.length]);

  const updateFolder = useCallback((id: string, updates: Partial<Folder>) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === id
          ? { ...f, ...updates, name: updates.name ? stripEmojis(updates.name) : f.name }
          : f
      )
    );
  }, []);

  const deleteFolder = useCallback((id: string) => {
    // Delete folder and move its bookmarks to first available folder or fallback
    setFolders((prev) => {
      const remaining = prev.filter((f) => f.id !== id);
      const fallbackFolderId = remaining[0]?.id || "";
      setBookmarks((bms) =>
        bms.map((b) => (b.folderId === id ? { ...b, folderId: fallbackFolderId } : b))
      );
      return remaining;
    });

    if (activeFolderId === id) {
      setActiveFolderId("all");
    }
  }, [activeFolderId]);

  // Settings
  const updateSettings = useCallback((updates: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...updates }));
  }, []);

  // Export / Import
  const exportData = useCallback(() => {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      folders,
      bookmarks,
      settings,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `navlab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [folders, bookmarks, settings]);

  const exportHtml = useCallback(() => {
    const htmlContent = generateBrowserBookmarkHtml(folders, bookmarks);
    const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bookmarks_${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }, [folders, bookmarks]);

  const importData = useCallback((jsonData: string) => {
    try {
      const data = JSON.parse(jsonData);
      if (Array.isArray(data.folders) && Array.isArray(data.bookmarks)) {
        setFolders(data.folders);
        setBookmarks(data.bookmarks);
        if (data.settings) {
          setSettings((prev) => ({ ...prev, ...data.settings }));
        }
        return { success: true };
      }
      return { success: false, error: "文件格式无效" };
    } catch {
      return { success: false, error: "JSON 解析失败" };
    }
  }, []);

  const enrichBookmarksMetadata = useCallback(
    async (itemsToEnrich: Bookmark[]) => {
      // Find items that need description or high-resolution icon
      const queue = itemsToEnrich.filter(
        (b) => !b.description || !b.icon || !b.icon.startsWith("data:")
      );

      if (queue.length === 0) return;

      setEnrichStatus({
        running: true,
        current: 0,
        total: queue.length,
      });

      let current = 0;
      const CONCURRENCY = 4;
      const queueCopy = [...queue];

      const worker = async () => {
        while (queueCopy.length > 0) {
          const item = queueCopy.shift();
          if (!item) break;

          try {
            const res = await fetch(`/api/metadata?url=${encodeURIComponent(item.url)}`);
            if (res.ok) {
              const data = await res.json();
              const updates: Partial<Bookmark> = {};
              if (
                data.description &&
                (!item.description || item.description === "暂无描述" || item.description === "暂无描述信息")
              ) {
                updates.description = stripEmojis(data.description);
              }
              if (data.icon && (!item.icon || !item.icon.startsWith("data:"))) {
                updates.icon = data.icon;
              }
              if (data.title && item.title === item.url) {
                updates.title = stripEmojis(data.title);
              }
              if (Object.keys(updates).length > 0) {
                updateBookmark(item.id, updates);
              }
            }
          } catch {} finally {
            current++;
            setEnrichStatus((prev) => ({
              ...prev,
              current,
            }));
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker())
      );

      setEnrichStatus((prev) => ({
        ...prev,
        running: false,
      }));
    },
    [updateBookmark]
  );

  const importBrowserHtml = useCallback(
    (htmlContent: string) => {
      try {
        const parsed = parseBrowserBookmarkHtml(htmlContent);
        if (parsed.bookmarks.length === 0) {
          return {
            success: false,
            error: "未在文件中找到有效的书签链接，请确保是浏览器导出的 HTML 书签文件",
          };
        }

        // Map folder names to existing or new folder IDs
        const existingFolderMap = new Map<string, string>();
        for (const f of folders) {
          existingFolderMap.set(f.name.toLowerCase().trim(), f.id);
        }

        const newFoldersToCreate: Folder[] = [];
        const folderNameToId = new Map<string, string>();

        let nextOrder = folders.length + 1;
        for (const folderName of parsed.folders) {
          const key = folderName.toLowerCase().trim();
          if (existingFolderMap.has(key)) {
            folderNameToId.set(folderName, existingFolderMap.get(key)!);
          } else {
            const newFolderId =
              "folder-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6);
            const newFolder: Folder = {
              id: newFolderId,
              name: stripEmojis(folderName),
              order: nextOrder++,
            };
            newFoldersToCreate.push(newFolder);
            existingFolderMap.set(key, newFolderId);
            folderNameToId.set(folderName, newFolderId);
          }
        }

        if (newFoldersToCreate.length === 0 && folders.length === 0) {
          const defaultFolder: Folder = {
            id: "folder-" + Date.now(),
            name: "导入书签",
            order: 1,
          };
          newFoldersToCreate.push(defaultFolder);
          folderNameToId.set("导入书签", defaultFolder.id);
        }

        const fallbackFolderId = newFoldersToCreate[0]?.id || folders[0]?.id || "";

        // Existing bookmark URLs for deduplication
        const existingUrls = new Set(bookmarks.map((b) => b.url.toLowerCase().trim()));
        const newBookmarksToCreate: Bookmark[] = [];

        for (const item of parsed.bookmarks) {
          const targetFolderId =
            folderNameToId.get(item.folderName) || fallbackFolderId;

          // Avoid duplicate identical URLs if already in collection
          if (existingUrls.has(item.url.toLowerCase().trim())) {
            continue;
          }

          let iconUrl = item.icon;
          if (!iconUrl) {
            try {
              iconUrl = `https://www.google.com/s2/favicons?domain=${new URL(item.url).hostname}&sz=128`;
            } catch {
              iconUrl = undefined;
            }
          }

          const newBm: Bookmark = {
            id: "bm-" + Date.now() + "-" + Math.random().toString(36).substring(2, 8),
            folderId: targetFolderId,
            title: stripEmojis(item.title),
            url: item.url,
            icon: iconUrl,
            description: item.description ? stripEmojis(item.description) : "",
            createdAt: item.createdAt || Date.now(),
            clickCount: 0,
          };

          newBookmarksToCreate.push(newBm);
          existingUrls.add(item.url.toLowerCase().trim());
        }

        if (newFoldersToCreate.length > 0) {
          setFolders((prev) => [...prev, ...newFoldersToCreate]);
        }

        if (newBookmarksToCreate.length > 0) {
          setBookmarks((prev) => [...prev, ...newBookmarksToCreate]);
          // Automatically fetch icons and descriptions in background
          setTimeout(() => {
            enrichBookmarksMetadata(newBookmarksToCreate);
          }, 300);
        }

        return {
          success: true,
          importedBookmarks: newBookmarksToCreate.length,
          totalFound: parsed.bookmarks.length,
          importedFolders: newFoldersToCreate.length,
          totalFolders: parsed.folders.length,
        };
      } catch (e: any) {
        return {
          success: false,
          error: "解析书签文件失败: " + (e?.message || "未知错误"),
        };
      }
    },
    [folders, bookmarks, enrichBookmarksMetadata]
  );

  const resetToDefaults = useCallback(() => {
    setFolders([]);
    setBookmarks([]);
    setSettings(DEFAULT_SETTINGS);
    setActiveFolderId("all");
    localStorage.setItem(STORAGE_KEY_CLEANED_BUILTINS, "true");
  }, []);

  return {
    isLoaded,
    folders,
    bookmarks,
    settings,
    activeFolderId,
    setActiveFolderId,
    searchQuery,
    setSearchQuery,
    enrichStatus,
    enrichBookmarksMetadata,
    addBookmark,
    updateBookmark,
    deleteBookmark,
    togglePin,
    recordVisit,
    applyLinkCheck,
    markBookmarkAlive,
    reorderBookmarks,
    moveBookmarkToFolder,
    batchDeleteBookmarks,
    batchMoveBookmarks,
    batchTogglePinBookmarks,
    addFolder,
    updateFolder,
    deleteFolder,
    updateSettings,
    exportData,
    exportHtml,
    importData,
    importBrowserHtml,
    resetToDefaults,
    user,
    isGuest: !user,
    syncStatus,
    lastSyncedAt,
    authModalOpen,
    setAuthModalOpen,
    handleLoginSuccess,
    logout,
    syncNow,
  };
}
