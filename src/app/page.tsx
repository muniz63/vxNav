"use client";

import React, { useState, useEffect, useMemo, useCallback, Suspense, lazy } from "react";
import { useSearchParams } from "next/navigation";
import { useBookmarkStore } from "@/hooks/useBookmarkStore";
import { Bookmark, Folder, SortOption } from "@/types";
import Header from "@/components/Header";
import FolderNav from "@/components/FolderNav";
import BookmarkCard from "@/components/BookmarkCard";
import AnimatedNumber from "@/components/AnimatedNumber";
import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";
import { Plus, Pin, FolderSearch, BookmarkPlus, Loader2, ChevronRight, X, Flame, Trash2 } from "lucide-react";
import { frequentBookmarks } from "@/lib/frequent";
import { LazyMotion } from "motion/react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";

/** Folder section as a drop target (drop a card to move it into the folder). */
function DroppableSection({
  dropId,
  canDrop,
  className,
  children,
}: {
  dropId: string;
  canDrop: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: dropId, disabled: !canDrop });
  return (
    <section
      ref={setNodeRef}
      className={`${className ?? ""} p-2 -m-2 rounded-3xl transition-all duration-200 ${
        isOver && canDrop
          ? "bg-violet-500/10 dark:bg-violet-500/15 ring-2 ring-dashed ring-violet-500/50"
          : ""
      }`}
    >
      {children}
    </section>
  );
}

// Prefer the droppable directly under the pointer (folder tabs/sections),
// fall back to rectangle intersection for sortable card shifting.
const collisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  return pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
};

// Micro-interaction features only (no layout animation: category/search
// switching is instant by design). Loads async, out of first-screen JS.
const loadMotionFeatures = () => import("motion/react").then((mod) => mod.domAnimation);

// Modals/panels are lazy-loaded on first open (React.lazy fetches the
// chunk only when rendered) so they stay out of the first-screen bundle.
function ModalLoading() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" role="status" aria-label="加载中">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
    </div>
  );
}
const AddBookmarkModal = lazy(() => import("@/components/AddBookmarkModal"));
const FolderModal = lazy(() => import("@/components/FolderModal"));
const BackgroundModal = lazy(() => import("@/components/BackgroundModal"));
const TransparencyPanel = lazy(() => import("@/components/TransparencyPanel"));
const BookmarkletModal = lazy(() => import("@/components/BookmarkletModal"));
const AuthModal = lazy(() => import("@/components/AuthModal"));
const CommandPalette = lazy(() => import("@/components/CommandPalette"));
const BatchActionBar = lazy(() => import("@/components/BatchActionBar"));
const ClickSpark = lazy(() => import("@/components/ui/click-spark"));

function NavigationContent() {
  const {
    isLoaded,
    folders,
    bookmarks,
    settings,
    activeFolderId,
    setActiveFolderId,
    searchQuery,
    setSearchQuery,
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
    enrichStatus,
    resetToDefaults,
    user,
    isGuest,
    syncStatus,
    lastSyncedAt,
    authModalOpen,
    setAuthModalOpen,
    handleLoginSuccess,
    logout,
    syncNow,
  } = useBookmarkStore();

  const searchParams = useSearchParams();
  const reduceMotion = useReducedMotion();

  // Modals state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingBookmark, setEditingBookmark] = useState<Bookmark | null>(null);

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);

  const [backgroundModalOpen, setBackgroundModalOpen] = useState(false);
  const [transparencyPanelOpen, setTransparencyPanelOpen] = useState(false);
  const [bookmarkletModalOpen, setBookmarkletModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Guest banner: dismissible, but reappears when auth state changes.
  const [authEpoch, setAuthEpoch] = useState(0);
  const [dismissedEpoch, setDismissedEpoch] = useState(-1);
  const [prevUserId, setPrevUserId] = useState<string | null>(null);
  if ((user?.id ?? null) !== prevUserId) {
    setPrevUserId(user?.id ?? null);
    setAuthEpoch((e) => e + 1);
  }
  const guestBannerDismissed = dismissedEpoch === authEpoch;

  // Drag and Drop state (dnd-kit)
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const sensors = useSensors(
    // Mouse/pen: 6px movement before a drag starts, clicks stay clicks.
    // Touch pointers are ignored in BookmarkCard and handled below.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Touch: long-press ~200ms to drag, normal swipes still scroll.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const id = String(event.active.id);
    setDraggedId(id.slice(id.indexOf(":") + 1));
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      setDraggedId(null);
      if (!over) return;
      const sourceId = String(active.id).slice(String(active.id).indexOf(":") + 1);
      const overId = String(over.id);
      if (overId.startsWith("folder:") || overId.startsWith("section:")) {
        const targetFolderId = overId.slice(overId.indexOf(":") + 1);
        moveBookmarkToFolder(sourceId, targetFolderId === "uncategorized" ? "" : targetFolderId);
        return;
      }
      const targetId = overId.slice(overId.indexOf(":") + 1);
      if (sourceId !== targetId) {
        reorderBookmarks(sourceId, targetId);
      }
    },
    [moveBookmarkToFolder, reorderBookmarks]
  );

  // Batch Management state
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const handleBatchMove = (targetFolderId: string) => {
    batchMoveBookmarks(selectedIds, targetFolderId);
    setSelectedIds([]);
  };

  const handleBatchDelete = () => {
    batchDeleteBookmarks(selectedIds);
    setSelectedIds([]);
  };

  const handleBatchTogglePin = (pinned: boolean) => {
    batchTogglePinBookmarks(selectedIds, pinned);
    setSelectedIds([]);
  };

  const handleExitBatchMode = () => {
    setIsBatchMode(false);
    setSelectedIds([]);
  };

  // Quick Add from Bookmarklet / URL query
  useEffect(() => {
    if (!searchParams) return;
    const quickAdd = searchParams.get("quick_add");
    const passedUrl = searchParams.get("url");
    const passedTitle = searchParams.get("title");

    if (quickAdd && passedUrl) {
      let decodedUrl = passedUrl;
      try {
        decodedUrl = decodeURIComponent(passedUrl);
      } catch {
        decodedUrl = passedUrl;
      }

      let decodedTitle = passedTitle || "";
      try {
        if (passedTitle) decodedTitle = decodeURIComponent(passedTitle);
      } catch {
        decodedTitle = passedTitle || "";
      }

      setEditingBookmark({
        id: "",
        folderId: folders[0]?.id || "",
        title: decodedTitle,
        url: decodedUrl,
        createdAt: Date.now(),
      });
      setAddModalOpen(true);

      // Clean up the URL query parameters so it does not re-trigger on state changes
      if (typeof window !== "undefined") {
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
  }, [searchParams, folders]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (e.shiftKey) {
          setEditingBookmark(null);
          setAddModalOpen(true);
        } else {
          setPaletteOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Synchronize dynamic glass opacity CSS variables
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--nav-opacity", String(settings.navOpacity ?? 0.6));
    root.style.setProperty("--card-opacity", String(settings.cardOpacity ?? 0.45));
    root.style.setProperty("--modal-opacity", String(settings.modalOpacity ?? 0.85));
    root.style.setProperty("--bg-opacity", String(settings.bgOpacity ?? 0));
    root.style.setProperty("--bg-blur", `${settings.bgBlur ?? 10}px`);
  }, [settings.navOpacity, settings.cardOpacity, settings.modalOpacity, settings.bgOpacity, settings.bgBlur]);

  // Sorting preference state
  const [sortBy, setSortBy] = useState<SortOption>("default");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("nav_obsidian_sort_v1");
      if (
        saved &&
        (saved === "default" ||
          saved === "time-desc" ||
          saved === "time-asc" ||
          saved === "clicks-desc")
      ) {
        setSortBy(saved as SortOption);
      }
    } catch (e) {
      console.error("Failed to load sort preference", e);
    }
  }, []);

  const handleSortChange = (newSort: SortOption) => {
    setSortBy(newSort);
    try {
      localStorage.setItem("nav_obsidian_sort_v1", newSort);
    } catch (e) {
      console.error("Failed to save sort preference", e);
    }
  };

  const sortBookmarks = useCallback(
    (list: Bookmark[]) => {
      if (sortBy === "default") return list;
      const sorted = [...list];
      if (sortBy === "clicks-desc") {
        sorted.sort((a, b) => (b.clickCount || 0) - (a.clickCount || 0));
      } else if (sortBy === "time-desc") {
        sorted.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      } else if (sortBy === "time-asc") {
        sorted.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      }
      return sorted;
    },
    [sortBy]
  );

  // Compute stats based on bookmarks
  const folderCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of bookmarks) {
      map[b.folderId] = (map[b.folderId] || 0) + 1;
    }
    return map;
  }, [bookmarks]);

  const pinnedBookmarks = useMemo(() => {
    return sortBookmarks(bookmarks.filter((b) => b.pinned));
  }, [bookmarks, sortBookmarks]);

  // Smart 常用: auto-ranked by clicks + recency, pinned excluded (no dupes).
  const frequent = useMemo(
    () => (settings.showFrequent === false ? [] : frequentBookmarks(bookmarks)),
    [bookmarks, settings.showFrequent]
  );
  const deadBookmarks = useMemo(
    () => bookmarks.filter((b) => b.linkStatus === "dead"),
    [bookmarks]
  );

  // Manual dead-link check: batched server probes, results stored on bookmarks.
  const [checkingLinks, setCheckingLinks] = useState(false);
  const [linkCheckNote, setLinkCheckNote] = useState<string | null>(null);
  const handleCheckLinks = useCallback(async () => {
    if (checkingLinks || bookmarks.length === 0) return;
    setCheckingLinks(true);
    setLinkCheckNote(null);
    try {
      let dead = 0;
      let unknown = 0;
      for (let i = 0; i < bookmarks.length; i += 50) {
        const chunk = bookmarks.slice(i, i + 50);
        const res = await fetch("/api/link-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: chunk.map((b) => ({ id: b.id, url: b.url })) }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        applyLinkCheck(data.results, data.checkedAt);
        dead += data.results.filter((r: { verdict: string }) => r.verdict === "dead").length;
        unknown += data.results.filter((r: { verdict: string }) => r.verdict === "unknown").length;
      }
      setLinkCheckNote(
        dead > 0
          ? `检测完成：${dead} 个书签已失效（标灰显示）${unknown ? `，${unknown} 个暂时无法判定` : ""}。`
          : `检测完成：未发现失效书签${unknown ? `，${unknown} 个暂时无法判定` : ""}。`
      );
    } catch {
      setLinkCheckNote("死链检测失败，请稍后再试。");
    } finally {
      setCheckingLinks(false);
    }
  }, [bookmarks, checkingLinks, applyLinkCheck]);

  const handleCleanDead = useCallback(() => {
    if (deadBookmarks.length === 0) return;
    if (confirm(`确定删除 ${deadBookmarks.length} 个失效书签吗？此操作不可撤销。`)) {
      batchDeleteBookmarks(deadBookmarks.map((b) => b.id));
      setLinkCheckNote(null);
    }
  }, [deadBookmarks, batchDeleteBookmarks]);

  // Filter bookmarks with sorting applied
  const filteredBookmarks = useMemo(() => {
    let list = bookmarks;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.url.toLowerCase().includes(q) ||
          (b.description && b.description.toLowerCase().includes(q))
      );
      return sortBookmarks(list);
    }

    if (activeFolderId === "pinned") {
      return sortBookmarks(bookmarks.filter((b) => b.pinned));
    }

    if (activeFolderId !== "all") {
      return sortBookmarks(bookmarks.filter((b) => b.folderId === activeFolderId));
    }

    return sortBookmarks(list);
  }, [bookmarks, searchQuery, activeFolderId, sortBookmarks]);

  const handleEditBookmark = useCallback((bookmark: Bookmark) => {
    setEditingBookmark(bookmark);
    setAddModalOpen(true);
  }, []);

  const handleCreateBookmark = () => {
    setEditingBookmark(null);
    setAddModalOpen(true);
  };

  const handleCreateFolder = () => {
    setEditingFolder(null);
    setFolderModalOpen(true);
  };

  const handleEditFolder = (folder: Folder) => {
    setEditingFolder(folder);
    setFolderModalOpen(true);
  };

  return (
    <div data-density={settings.density ?? "comfortable"} className="relative min-h-screen w-full overflow-hidden flex flex-col">
      {/* Dynamic Background Layer */}
      {settings.backgroundImage ? (
        <div
          className="fixed inset-0 -z-30 bg-cover bg-center transition-opacity duration-500"
          style={{
            backgroundImage: `url(${settings.backgroundImage})`,
            filter: `blur(var(--bg-blur, ${settings.bgBlur}px))`,
            transform: "scale(1.08)",
          }}
        />
      ) : (
        <div className="fixed inset-0 -z-30 bg-gradient-to-br from-zinc-100 via-zinc-50 to-zinc-100 dark:from-zinc-950 dark:via-[#0c0c12] dark:to-zinc-950" />
      )}

      {/* Overlay Mask — uses overlay-color CSS variable */}
      <div
        className="fixed inset-0 -z-20 pointer-events-none"
        style={{
          backgroundColor: `rgba(var(--overlay-color), var(--bg-opacity, ${settings.bgOpacity}))`,
        }}
      />

      {/* Click Sparkles */}
      {settings.clickSparkEnabled && (
        <Suspense fallback={null}>
          <ClickSpark sparkColor="#8b5cf6" />
        </Suspense>
      )}

      {/* Header */}
      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        settings={settings}
        onUpdateSettings={updateSettings}
        onOpenAddModal={handleCreateBookmark}
        onOpenBackgroundModal={() => setBackgroundModalOpen(true)}
        onOpenTransparencyPanel={() => setTransparencyPanelOpen(true)}
        onOpenBookmarkletModal={() => setBookmarkletModalOpen(true)}
        onExportData={exportData}
        onExportHtml={exportHtml}
        onImportData={importData}
        onImportBrowserHtml={importBrowserHtml}
        onResetDefaults={resetToDefaults}
        onCheckLinks={handleCheckLinks}
        checkingLinks={checkingLinks}
        user={user}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onLogout={logout}
        onSyncNow={syncNow}
      />

      {/* Main Content Area */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDraggedId(null)}
      >
      <main className="flex-1 w-full px-4 py-4 sm:px-8 max-w-[1920px] mx-auto">

        {/* Guest mode notice */}
        {isLoaded && !user && !guestBannerDismissed && (
          <div
            role="status"
            className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-[13px] text-zinc-800 backdrop-blur-md dark:text-zinc-200"
          >
            <span className="flex-1">
              当前为游客模式，收藏只保存在本机浏览器，登录后可多端同步。
            </span>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="flex min-h-10 shrink-0 items-center font-semibold text-violet-700 dark:text-violet-300 hover:underline dark:text-violet-400"
            >
              登录 / 注册
            </button>
            <button
              type="button"
              aria-label="关闭游客模式提示"
              onClick={() => setDismissedEpoch(authEpoch)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 -my-2 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Dead-link check result */}
        {linkCheckNote && (
          <div
            role="status"
            className="mb-4 flex items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-[13px] text-zinc-800 backdrop-blur-md dark:text-zinc-200"
          >
            <span className="flex-1">{linkCheckNote}</span>
            {deadBookmarks.length > 0 && (
              <button
                type="button"
                onClick={handleCleanDead}
                className="flex min-h-10 shrink-0 items-center gap-1 font-semibold text-red-700 hover:underline dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清理失效项
              </button>
            )}
            <button
              type="button"
              aria-label="关闭检测结果"
              onClick={() => setLinkCheckNote(null)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 -my-2 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Category Navigation Bar */}
        <div className="mb-5">
          <FolderNav
            folders={folders}
            activeFolderId={activeFolderId}
            onSelectFolder={setActiveFolderId}
            onOpenCreateFolder={handleCreateFolder}
            onOpenEditFolder={handleEditFolder}
            folderCounts={folderCounts}
            totalCount={bookmarks.length}
            pinnedCount={pinnedBookmarks.length}
            onOpenAddBookmark={handleCreateBookmark}
            sortBy={sortBy}
            onSortChange={handleSortChange}
            isBatchMode={isBatchMode}
            onToggleBatchMode={() => {
              setIsBatchMode((prev) => !prev);
              setSelectedIds([]);
            }}
            isGuest={!user}
          />
        </div>

        {/* Content Section */}
          {!isLoaded ? (
            <div
              key="loading"
              className="card-enter flex h-64 items-center justify-center"
            >
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
            </div>
          ) : filteredBookmarks.length === 0 ? (
            /* Empty State */
            <m.div
              key="empty"
              initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={
                reduceMotion ? { duration: 0 } : { duration: 0.32, ease: [0.16, 1, 0.3, 1] }
              }
              className="flex min-h-[350px] flex-col items-center justify-center rounded-3xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-[var(--glass-bg)] p-8 text-center backdrop-blur-md"
            >
              <m.div
                initial={reduceMotion ? false : { scale: 0.7, rotate: -6 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 320, damping: 19, delay: 0.05 }
                }
                className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-500 dark:text-violet-400 border border-violet-500/20 mb-3"
              >
                <FolderSearch className="h-7 w-7" />
              </m.div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">暂无书签</h3>
              <p className="mt-1 max-w-sm text-xs text-zinc-600 dark:text-zinc-300 font-medium">
                {searchQuery
                  ? `未找到与 "${searchQuery}" 相关的书签`
                  : "当前分类暂无书签，可点击下方按钮添加。"}
              </p>
              <div className="mt-5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCreateBookmark}
                  className="flex min-h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-[13px] font-semibold text-white hover:bg-violet-500 transition-colors shadow-sm"
                >
                  <Plus className="h-4 w-4" />
                  <span>添加书签</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBookmarkletModalOpen(true)}
                  className="flex min-h-10 items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/80 px-4 text-[13px] font-semibold text-zinc-800 dark:text-white hover:text-black dark:hover:text-zinc-200 transition-colors shadow-sm"
                >
                  <BookmarkPlus className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span>快捷收藏</span>
                </button>
              </div>
            </m.div>
          ) : activeFolderId === "all" && !searchQuery.trim() ? (
            /* "All" View */
            <div
              key="all-view"
              className="card-enter space-y-9"
            >
              {/* Smart Frequent Section (auto, pinned excluded) */}
              {frequent.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-white text-shadow-contrast tracking-tight flex items-center gap-1.5">
                      <Flame className="h-4 w-4 text-orange-500" />
                      <span>常用</span>
                    </h3>
                    <span className="rounded-full bg-black/10 dark:bg-white/10 px-2 py-0.5 text-xs text-zinc-700 dark:text-zinc-300 font-mono font-medium text-shadow-contrast">
                      <AnimatedNumber value={frequent.length} />
                    </span>
                  </div>
                  <div className="card-grid grid grid-cols-1 min-[440px]:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[2200px]:grid-cols-7 gap-3 sm:gap-4 md:gap-4.5">
                    <SortableContext items={frequent.map((bm) => `frequent:${bm.id}`)} strategy={rectSortingStrategy}>
                      {frequent.map((bm) => (
                      <BookmarkCard
                        key={bm.id}
                        bookmark={bm}
                        folder={folders.find((f) => f.id === bm.folderId)}
                        onVisit={recordVisit}
                        onEdit={handleEditBookmark}
                        onDelete={deleteBookmark}
                        onTogglePin={togglePin}
                        onRestore={markBookmarkAlive}
                        isGuest={!user}
                        draggable={false}
                        dndId={`frequent:${bm.id}`}
                        isBatchMode={isBatchMode}
                        isSelected={selectedIds.includes(bm.id)}
                        onToggleSelect={handleToggleSelect}
                      />
                    ))}
                    </SortableContext>
                  </div>
                </section>
              )}

              {/* Pinned Section */}
              {pinnedBookmarks.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setActiveFolderId("pinned")}
                      className="group/title flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer text-left"
                    >
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-white text-shadow-contrast tracking-tight flex items-center gap-1.5">
                        <span className="text-sm select-none">⭐</span>
                        <span>置顶</span>
                      </h3>
                      <span className="rounded-full bg-black/10 dark:bg-white/10 px-2 py-0.5 text-xs text-zinc-700 dark:text-zinc-300 font-mono font-medium text-shadow-contrast">
                        <AnimatedNumber value={pinnedBookmarks.length} />
                      </span>
                      <ChevronRight className="h-4 w-4 text-zinc-400 group-hover/title:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                  <div className="card-grid grid grid-cols-1 min-[440px]:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[2200px]:grid-cols-7 gap-3 sm:gap-4 md:gap-4.5">
                    <SortableContext items={pinnedBookmarks.map((bm) => `pinned:${bm.id}`)} strategy={rectSortingStrategy}>
                      {pinnedBookmarks.map((bm) => (
                      <BookmarkCard
                        key={bm.id}
                        bookmark={bm}
                        folder={folders.find((f) => f.id === bm.folderId)}
                        onVisit={recordVisit}
                        onEdit={handleEditBookmark}
                        onDelete={deleteBookmark}
                        onTogglePin={togglePin}
                        onRestore={markBookmarkAlive}
                        isGuest={!user}
                        draggable={!searchQuery.trim()}
                        dndId={`pinned:${bm.id}`}
                        isBatchMode={isBatchMode}
                        isSelected={selectedIds.includes(bm.id)}
                        onToggleSelect={handleToggleSelect}
                      />
                    ))}
                    </SortableContext>
                  </div>
                </section>
              )}

              {/* Folder Sections */}
              {folders.map((folder) => {
                const folderBms = sortBookmarks(bookmarks.filter((b) => b.folderId === folder.id));
                if (folderBms.length === 0) return null;

                // Pick an icon matching common category names if no emoji present
                let categoryIcon = "📁";
                if (/常用|推荐|星标/i.test(folder.name)) categoryIcon = "⭐";
                else if (/工作|学习|办公|项目|开发/i.test(folder.name)) categoryIcon = "💼";
                else if (/生活|娱乐|影视|音乐|游戏/i.test(folder.name)) categoryIcon = "💜";
                else if (/工具|效率|实用|在线/i.test(folder.name)) categoryIcon = "⚡";
                else if (/设计|灵感|素材|创意/i.test(folder.name)) categoryIcon = "🎨";
                else if (/AI|智能|助手|大模型/i.test(folder.name)) categoryIcon = "✨";
                else if (/资讯|新闻|社区|博客/i.test(folder.name)) categoryIcon = "📰";

                const hasCustomEmoji = /^[\p{Emoji}\u2600-\u27BF]/u.test(folder.name.trim());
                const canDropOnSection =
                  !!draggedId &&
                  bookmarks.find((b) => b.id === draggedId)?.folderId !== folder.id;

                return (
                  <DroppableSection
                    key={folder.id}
                    dropId={`section:${folder.id}`}
                    canDrop={canDropOnSection}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between group/header">
                      <button
                        type="button"
                        onClick={() => setActiveFolderId(folder.id)}
                        className="group/title flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer text-left"
                      >
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-white text-shadow-contrast tracking-tight flex items-center gap-1.5">
                          {!hasCustomEmoji && <span className="text-sm select-none">{categoryIcon}</span>}
                          <span>{folder.name}</span>
                        </h3>
                        <span className="rounded-full bg-black/10 dark:bg-white/10 px-2 py-0.5 text-xs text-zinc-700 dark:text-zinc-300 font-mono font-medium text-shadow-contrast">
                          <AnimatedNumber value={folderBms.length} />
                        </span>
                        <ChevronRight className="h-4 w-4 text-zinc-400 group-hover/title:translate-x-0.5 transition-transform" />
                      </button>

                      {user && (
                        <button
                          type="button"
                          onClick={() => handleEditFolder(folder)}
                          className="opacity-0 group-hover/header:opacity-100 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white font-medium transition-all text-shadow-contrast"
                        >
                          编辑分类
                        </button>
                      )}
                    </div>

                    <div className="card-grid grid grid-cols-1 min-[440px]:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[2200px]:grid-cols-7 gap-3 sm:gap-4 md:gap-4.5">
                      <SortableContext items={folderBms.map((bm) => `folder-${folder.id}:${bm.id}`)} strategy={rectSortingStrategy}>
                        {folderBms.map((bm) => (
                        <BookmarkCard
                          key={bm.id}
                          bookmark={bm}
                          folder={folder}
                          onVisit={recordVisit}
                          onEdit={handleEditBookmark}
                          onDelete={deleteBookmark}
                          onTogglePin={togglePin}
                        onRestore={markBookmarkAlive}
                          isGuest={!user}
                          draggable={!searchQuery.trim()}
                          dndId={`folder-${folder.id}:${bm.id}`}
                                        isBatchMode={isBatchMode}
                          isSelected={selectedIds.includes(bm.id)}
                          onToggleSelect={handleToggleSelect}
                        />
                      ))}
                      </SortableContext>
                    </div>
                  </DroppableSection>
                );
              })}

              {/* Uncategorized Bookmarks */}
              {(() => {
                const knownFolderIds = new Set(folders.map((f: Folder) => f.id));
                const orphanBms = sortBookmarks(bookmarks.filter((b: Bookmark) => !knownFolderIds.has(b.folderId)));
                if (orphanBms.length === 0) return null;

                const canDropOnUncategorized =
                  !!draggedId &&
                  Boolean(bookmarks.find((b) => b.id === draggedId)?.folderId);

                return (
                  <DroppableSection
                    dropId="section:uncategorized"
                    canDrop={canDropOnUncategorized}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-white text-shadow-contrast flex items-center gap-1.5">
                          <span className="text-sm select-none">📁</span>
                          <span>未分类</span>
                        </h3>
                        <span className="rounded-full bg-black/10 dark:bg-white/10 px-2 py-0.5 text-xs text-zinc-700 dark:text-zinc-300 font-mono font-medium text-shadow-contrast">
                          <AnimatedNumber value={orphanBms.length} />
                        </span>
                      </div>
                    </div>

                    <div className="card-grid grid grid-cols-1 min-[440px]:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[2200px]:grid-cols-7 gap-3 sm:gap-4 md:gap-4.5">
                      <SortableContext items={orphanBms.map((bm) => `uncategorized:${bm.id}`)} strategy={rectSortingStrategy}>
                        {orphanBms.map((bm) => (
                        <BookmarkCard
                          key={bm.id}
                          bookmark={bm}
                          folder={undefined}
                          onVisit={recordVisit}
                          onEdit={handleEditBookmark}
                          onDelete={deleteBookmark}
                          onTogglePin={togglePin}
                        onRestore={markBookmarkAlive}
                          isGuest={!user}
                          draggable={!searchQuery.trim()}
                          dndId={`uncategorized:${bm.id}`}
                                        isBatchMode={isBatchMode}
                          isSelected={selectedIds.includes(bm.id)}
                          onToggleSelect={handleToggleSelect}
                        />
                      ))}
                      </SortableContext>
                    </div>
                  </DroppableSection>
                );
              })()}
            </div>
          ) : (
            /* Filtered or Specific Folder */
            <div
              key="filtered"
              className="card-enter space-y-4"
            >
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300 font-medium text-shadow-contrast">
                <span>共 <AnimatedNumber value={filteredBookmarks.length} /> 个书签</span>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="text-violet-600 dark:text-violet-400 font-medium hover:underline"
                  >
                    清除搜索
                  </button>
                )}
              </div>

              <div className="card-grid grid grid-cols-1 min-[440px]:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[2200px]:grid-cols-7 gap-3 sm:gap-4 md:gap-4.5">
                <SortableContext items={filteredBookmarks.map((bm) => `filtered:${bm.id}`)} strategy={rectSortingStrategy}>
                  {filteredBookmarks.map((bm) => (
                  <BookmarkCard
                    key={bm.id}
                    bookmark={bm}
                    folder={folders.find((f) => f.id === bm.folderId)}
                    onVisit={recordVisit}
                    onEdit={handleEditBookmark}
                    onDelete={deleteBookmark}
                    onTogglePin={togglePin}
                        onRestore={markBookmarkAlive}
                    isGuest={!user}
                    draggable={!searchQuery.trim()}
                    dndId={`filtered:${bm.id}`}
                    isBatchMode={isBatchMode}
                    isSelected={selectedIds.includes(bm.id)}
                    onToggleSelect={handleToggleSelect}
                  />
                ))}
                </SortableContext>
              </div>
            </div>
          )}
      </main>
      <DragOverlay dropAnimation={null}>
        {draggedId ? (
          (() => {
            const bm = bookmarks.find((b) => b.id === draggedId);
            return bm ? (
              <BookmarkCard
                bookmark={bm}
                folder={folders.find((f) => f.id === bm.folderId)}
                onVisit={() => {}}
                onEdit={() => {}}
                onDelete={() => {}}
                onTogglePin={() => {}}
                isGuest
                draggable={false}
                isOverlay
              />
            ) : null;
          })()
        ) : null}
      </DragOverlay>
      </DndContext>

      {/* Floating Batch Action Toolbar */}
      {isBatchMode && (
          <Suspense fallback={null}>
          <BatchActionBar
            selectedIds={selectedIds}
            totalVisibleCount={filteredBookmarks.length}
            folders={folders}
            onSelectAll={() => setSelectedIds(filteredBookmarks.map((b) => b.id))}
            onClearSelection={handleClearSelection}
            onBatchMove={handleBatchMove}
            onBatchDelete={handleBatchDelete}
            onBatchTogglePin={handleBatchTogglePin}
            onExitBatchMode={handleExitBatchMode}
          />
          </Suspense>
      )}

      {/* Background Bookmark Metadata Enrichment Progress Toast */}
      {enrichStatus.running && (
          <div
            className="card-enter fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl border border-white/30 dark:border-white/10 bg-white/85 dark:bg-zinc-900/85 px-4 py-3 shadow-2xl backdrop-blur-md"
          >
            <Loader2 className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400 shrink-0" />
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  正在获取网站信息
                </span>
                <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                  <AnimatedNumber value={enrichStatus.current} /> / <AnimatedNumber value={enrichStatus.total} />
                </span>
              </div>
              <div className="h-1.5 w-44 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-300"
                  style={{
                    width: `${enrichStatus.total > 0 ? (enrichStatus.current / enrichStatus.total) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>
      )}

      {/* Modals */}
      <Suspense fallback={<ModalLoading />}>
      {addModalOpen && (
      <AddBookmarkModal
        open={addModalOpen}
        onOpenChange={(isOpen) => {
          setAddModalOpen(isOpen);
          if (!isOpen) {
            setEditingBookmark(null);
          }
        }}
        folders={folders}
        currentFolderId={activeFolderId}
        initialData={editingBookmark}
        onSave={addBookmark}
        onUpdate={updateBookmark}
      />
      )}

      {folderModalOpen && (
      <FolderModal
        open={folderModalOpen}
        onOpenChange={setFolderModalOpen}
        folderToEdit={editingFolder}
        onSave={(name) => {
          addFolder(name);
        }}
        onUpdate={updateFolder}
        onDelete={deleteFolder}
      />
      )}

      {backgroundModalOpen && (
      <BackgroundModal
        open={backgroundModalOpen}
        onOpenChange={setBackgroundModalOpen}
        settings={settings}
        onUpdateSettings={updateSettings}
        isGuest={isGuest}
        onOpenTransparencyPanel={() => {
          setBackgroundModalOpen(false);
          setTransparencyPanelOpen(true);
        }}
      />
      )}

      {transparencyPanelOpen && (
      <TransparencyPanel
        open={transparencyPanelOpen}
        onClose={() => setTransparencyPanelOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        onOpenBackgroundModal={() => {
          setTransparencyPanelOpen(false);
          setBackgroundModalOpen(true);
        }}
      />
      )}

      {bookmarkletModalOpen && (
      <BookmarkletModal
        open={bookmarkletModalOpen}
        onOpenChange={setBookmarkletModalOpen}
      />
      )}

      {paletteOpen && (
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        bookmarks={bookmarks}
        folders={folders}
        onOpenBookmark={(bm) => {
          recordVisit(bm.id);
          window.open(bm.url, "_blank", "noopener,noreferrer");
        }}
        onAddBookmark={handleCreateBookmark}
      />
      )}

      {authModalOpen && (
      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        onLoginSuccess={handleLoginSuccess}
        localBookmarksCount={bookmarks.length}
      />
      )}
      </Suspense>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-[var(--muted-foreground)]">
          加载中...
        </div>
      }
    >
      <LazyMotion features={loadMotionFeatures}>
        <NavigationContent />
      </LazyMotion>
    </Suspense>
  );
}
