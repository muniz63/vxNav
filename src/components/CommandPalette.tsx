"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Bookmark, Folder } from "@/types";
import { searchBookmarks } from "@/lib/commandSearch";
import { Search, Plus, Globe, CornerDownLeft } from "lucide-react";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookmarks: Bookmark[];
  folders: Folder[];
  onOpenBookmark: (bookmark: Bookmark) => void;
  onAddBookmark: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  bookmarks,
  folders,
  onOpenBookmark,
  onAddBookmark,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const folderNameOf = useMemo(() => {
    const map = new Map(folders.map((f) => [f.id, f.name]));
    return (b: Bookmark) => map.get(b.folderId) || "";
  }, [folders]);

  const results = useMemo(
    () => searchBookmarks(query, bookmarks, folderNameOf),
    [query, bookmarks, folderNameOf]
  );
  // The add action is always the last selectable row.
  const itemCount = results.length + 1;

  // Reset on open / query change (render-time adjustment, no effect).
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevQuery, setPrevQuery] = useState(query);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setQuery("");
      setPrevQuery("");
      setActiveIndex(0);
    }
  } else if (query !== prevQuery) {
    setPrevQuery(query);
    setActiveIndex(0);
  }

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const choose = (index: number) => {
    onOpenChange(false);
    if (index < results.length) onOpenBookmark(results[index]);
    else onAddBookmark();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % itemCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + itemCount) % itemCount);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(activeIndex);
    }
    // Esc is handled by the Dialog primitive.
  };

  const rowClass = (index: number) =>
    `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
      index === activeIndex
        ? "bg-violet-500/15 dark:bg-violet-500/20"
        : "hover:bg-black/5 dark:hover:bg-white/5"
    }`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[16%] max-w-xl translate-y-0 gap-0 overflow-hidden p-2 [&>button]:hidden">
        <DialogTitle className="sr-only">搜索书签</DialogTitle>
        <div>
        <div className="flex items-center gap-2.5 px-3 py-2">
          <Search className="h-4.5 w-4.5 shrink-0 text-zinc-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索书签，支持拼音首字母…"
            aria-label="搜索书签"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={`command-palette-item-${activeIndex}`}
            className="w-full bg-transparent text-[15px] text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-white dark:placeholder:text-zinc-500"
          />
          <kbd className="shrink-0 rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
            ESC
          </kbd>
        </div>

        <div
          ref={listRef}
          id="command-palette-list"
          role="listbox"
          aria-label="书签结果"
          className="max-h-[50vh] overflow-y-auto px-1 pb-1"
        >
          {results.length === 0 && query.trim() && (
            <p className="px-3 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              未找到与 “{query.trim()}” 相关的书签
            </p>
          )}
          {results.map((bm, i) => (
            <button
              key={bm.id}
              type="button"
              id={`command-palette-item-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === activeIndex}
              onMouseEnter={() => setActiveIndex(i)}
              onClick={() => choose(i)}
              className={rowClass(i)}
            >
              {bm.icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={bm.icon}
                  alt=""
                  className="h-5 w-5 shrink-0 rounded"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <Globe className="h-5 w-5 shrink-0 text-zinc-400" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-zinc-900 dark:text-white">
                  {bm.title}
                </span>
                <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {bm.url}
                </span>
              </span>
              {folderNameOf(bm) && (
                <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-xs text-zinc-500 dark:bg-white/10 dark:text-zinc-400">
                  {folderNameOf(bm)}
                </span>
              )}
              {i === activeIndex && (
                <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              )}
            </button>
          ))}
          <button
            type="button"
            id={`command-palette-item-${results.length}`}
            data-index={results.length}
            role="option"
            aria-selected={activeIndex === results.length}
            onMouseEnter={() => setActiveIndex(results.length)}
            onClick={() => choose(results.length)}
            className={rowClass(results.length)}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-violet-500/15 text-violet-600 dark:text-violet-400">
              <Plus className="h-3.5 w-3.5" />
            </span>
            <span className="flex-1 text-sm font-medium text-zinc-900 dark:text-white">
              添加新书签
            </span>
            <kbd className="shrink-0 text-xs text-zinc-400">Ctrl+Shift+K</kbd>
          </button>
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default CommandPalette;
