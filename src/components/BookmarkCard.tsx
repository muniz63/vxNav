"use client";

import React, { useState, useRef, useEffect, useId } from "react";
import { Bookmark, Folder } from "@/types";
import {
  MoreVertical,
  Pin,
  Trash2,
  Edit3,
  Copy,
  Check,
  Globe,
  ExternalLink,
  Flame,
  HeartPulse,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { stripEmojis } from "@/lib/utils";
import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";
import { noMotionTransition } from "@/lib/motion";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface BookmarkCardProps {
  bookmark: Bookmark;
  folder?: Folder;
  onVisit: (id: string) => void;
  onEdit: (bookmark: Bookmark) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRestore?: (id: string) => void;
  isGuest?: boolean;
  draggable?: boolean;
  /** Unique sortable id (section-prefixed: same bookmark can appear in
   *  several sections at once, dnd-kit ids must be unique per context). */
  dndId?: string;
  /** Rendered inside DragOverlay: no sortable registration, lifted look. */
  isOverlay?: boolean;
  isBatchMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (id: string) => void;
}

function BookmarkCardInner({
  bookmark,
  folder,
  onVisit,
  onEdit,
  onDelete,
  onTogglePin,
  onRestore,
  isGuest = false,
  draggable = true,
  dndId,
  isOverlay = false,
  isBatchMode = false,
  isSelected = false,
  onToggleSelect,
}: BookmarkCardProps) {
  const reduceMotion = useReducedMotion();
  const [imgError, setImgError] = useState(false);
  const [copied, setCopied] = useState(false);

  // Extract clean domain for display
  let domain = "";
  try {
    domain = new URL(bookmark.url).hostname.replace("www.", "");
  } catch {
    domain = bookmark.url;
  }

  const cleanTitle = stripEmojis(bookmark.title) || domain || "网站链接";
  const cleanDescription = stripEmojis(bookmark.description || "");

  const fallbackId = useId();
  const dragDisabled = isOverlay || isGuest || isBatchMode || !draggable;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: dndId ?? `static-${fallbackId}`, disabled: dragDisabled });

  // Suppress the click that fires right after a drag ends (would open
  // the bookmark the user just dropped).
  const suppressClickRef = useRef(false);
  useEffect(() => {
    if (isDragging) {
      suppressClickRef.current = true;
    } else if (suppressClickRef.current) {
      const t = setTimeout(() => {
        suppressClickRef.current = false;
      }, 250);
      return () => clearTimeout(t);
    }
  }, [isDragging]);

  // PointerSensor handles mouse/pen; touch goes through TouchSensor
  // (long-press) so page scrolling on cards is not hijacked. Drags must
  // not start from menus/buttons marked data-no-card-click.
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    if ((e.target as HTMLElement).closest("[data-no-card-click]")) return;
    listeners?.onPointerDown?.(e);
  };
  const handleTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest("[data-no-card-click]")) return;
    listeners?.onTouchStart?.(e);
  };

  const handleCardClick = (e: React.MouseEvent) => {
    if (suppressClickRef.current) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest("[data-no-card-click]")) {
      return;
    }
    if (isBatchMode) {
      onToggleSelect?.(bookmark.id);
      return;
    }
    onVisit(bookmark.id);
    window.open(bookmark.url, "_blank", "noopener,noreferrer");
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(bookmark.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      style={{
        opacity: isDragging ? 0.35 : 1,
        transform: `scale(${isOverlay ? 1.03 : isDragging ? 0.95 : isSelected ? 1.01 : 1})`,
      }}
      className={`relative rounded-2xl transition-shadow duration-200 ${
        isSelected ? "ring-2 ring-violet-600 dark:ring-violet-400 shadow-sm" : ""
      }`}
    >
      <div
        ref={setNodeRef}
        {...attributes}
        onPointerDown={dragDisabled ? undefined : handlePointerDown}
        onTouchStart={dragDisabled ? undefined : handleTouchStart}
        onKeyDown={dragDisabled ? undefined : (listeners?.onKeyDown as React.KeyboardEventHandler<HTMLDivElement> | undefined)}
        style={{
          transform: CSS.Translate.toString(transform),
          transition,
          touchAction: dragDisabled ? undefined : "manipulation",
        }}
        onClick={handleCardClick}
        className={`bookmark-card group relative flex flex-col justify-between overflow-hidden rounded-2xl border transition-[border-color,box-shadow,transform] duration-200 select-none ${isDragging || transform ? "" : "hover:-translate-y-px"} ${
          isOverlay
            ? "border-violet-400/60 bg-[var(--glass-card-bg)] shadow-2xl cursor-grabbing"
            : isDragging
            ? "border-dashed border-violet-500 bg-violet-500/10 cursor-grabbing"
            : isSelected
            ? "border-violet-500/80 bg-violet-500/[0.08] dark:bg-violet-500/[0.15] cursor-pointer"
            : isBatchMode
            ? "border-white/60 dark:border-white/10 bg-[var(--glass-card-bg)] hover:border-violet-400/50 cursor-pointer"
            : "border-white/60 dark:border-white/10 bg-[var(--glass-card-bg)] hover:border-violet-400/50 hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.12)] cursor-grab active:cursor-grabbing"
        } p-3.5 sm:p-4 backdrop-blur-md transform-gpu ${bookmark.linkStatus === "dead" ? "opacity-60 saturate-50" : ""}`}
      >
        {/* Batch Selection Checkbox Indicator */}
        {isBatchMode && (
          <div
            data-no-card-click="true"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect?.(bookmark.id);
            }}
            className="absolute top-3.5 right-3.5 z-30 flex items-center justify-center cursor-pointer transition-transform "
            title={isSelected ? "取消选择" : "选择"}
          >
            <div
              className={`flex h-5 w-5 items-center justify-center rounded-md border transition-all ${
                isSelected
                  ? "border-violet-600 bg-violet-600 text-white shadow-sm shadow-violet-500/40"
                  : "border-zinc-300 dark:border-zinc-600 bg-white/90 dark:bg-zinc-800/90 hover:border-violet-500"
              }`}
            >
              {isSelected && (
                <m.span
                  initial={reduceMotion ? false : { scale: 0.4 }}
                  animate={{ scale: 1 }}
                  transition={
                    reduceMotion
                      ? noMotionTransition
                      : { type: "spring", stiffness: 560, damping: 18 }
                  }
                  className="flex"
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </m.span>
              )}
            </div>
          </div>
        )}

        {/* Top row: Icon, Title, and Actions */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {/* Favicon Icon container - rounded-2xl squircle matching reference */}
            <div className="card-icon relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/40 dark:border-white/10 bg-white/70 dark:bg-white/10 group-hover:border-violet-400/40 transition-colors">
              {!imgError && bookmark.icon ? (
                <img
                  src={bookmark.icon}
                  alt={cleanTitle}
                  className="h-6 w-6 object-contain "
                  onError={() => setImgError(true)}
                  loading="lazy"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-violet-500/10 dark:bg-violet-400/10">
                  <Globe className="h-5 w-5 text-violet-600 dark:text-violet-400" />
                </div>
              )}
            </div>

            {/* Title and Domain container */}
            <div className="min-w-0 flex-1 py-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <h4
                  title={cleanTitle}
                  className="truncate text-sm font-semibold text-zinc-900 dark:text-white group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors text-shadow-contrast"
                >
                  {cleanTitle}
                </h4>
                {bookmark.linkStatus === "dead" && (
                  <span
                    title="死链检测判定失效（404/410）"
                    className="shrink-0 rounded-full bg-red-500/15 px-1.5 py-px text-xs font-semibold text-red-600 dark:text-red-400 border border-red-500/30"
                  >
                    失效
                  </span>
                )}
              </div>

              <p
                title={bookmark.url}
                className="truncate text-xs font-mono text-zinc-600 dark:text-zinc-300 transition-colors font-medium text-shadow-contrast mt-0.5"
              >
                {domain}
              </p>
            </div>
          </div>

          {/* Action dropdown and pin badge (hide in batch mode to avoid collision with checkbox) */}
          {!isBatchMode && !isGuest && (
            <div data-no-card-click="true" className="shrink-0 flex items-center gap-1">
              {bookmark.pinned && (
                <span
                  title="已置顶"
                  className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500 dark:bg-amber-400/15 dark:text-amber-400"
                >
                  <Pin className="h-3 w-3 fill-current rotate-45" />
                </span>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex h-10 w-10 sm:h-8 sm:w-8 -mr-2 items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-300 opacity-70 transition-all hover:bg-zinc-200 dark:hover:bg-zinc-800 hover:text-black dark:hover:text-white hover:opacity-100 focus:opacity-100 cursor-pointer"
                    aria-label="操作菜单"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  {bookmark.linkStatus === "dead" && onRestore && (
                    <>
                      <DropdownMenuItem
                        onClick={(e) => {
                          e.stopPropagation();
                          onRestore(bookmark.id);
                        }}
                      >
                        <HeartPulse className="mr-2 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>标记正常</span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePin(bookmark.id);
                    }}
                  >
                    <Pin className="mr-2 h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{bookmark.pinned ? "取消置顶" : "置顶"}</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(bookmark);
                    }}
                  >
                    <Edit3 className="mr-2 h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                    <span>编辑</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleCopy}>
                    <m.span
                      key={copied ? "copied" : "copy"}
                      initial={reduceMotion ? false : { scale: 0.6, rotate: copied ? -12 : 0 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={
                        reduceMotion
                          ? noMotionTransition
                          : { type: "spring", stiffness: 520, damping: 17 }
                      }
                      className="flex items-center"
                    >
                      {copied ? (
                        <>
                          <Check className="mr-2 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="mr-2 h-3.5 w-3.5 text-zinc-500 dark:text-zinc-300" />
                          <span>复制链接</span>
                        </>
                      )}
                    </m.span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(bookmark.id);
                    }}
                    className="text-red-600 dark:text-red-400 focus:bg-red-50 dark:focus:bg-red-950/40 focus:text-red-700 dark:focus:text-red-300"
                  >
                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                    <span>删除</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>

        {/* Description */}
        <p className="card-desc mt-2.5 line-clamp-2 min-h-[2.2rem] text-[13px] text-zinc-600 dark:text-zinc-300 leading-relaxed font-normal text-shadow-contrast">
          {cleanDescription || "暂无描述"}
        </p>

        {/* Card Footer: Folder Pill Tag & Visit Count on Left, External Link Icon on Right */}
        <div className="card-footer mt-3 flex items-center justify-between text-xs">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {folder ? (
              <span className="inline-flex items-center rounded-full bg-blue-100/70 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/50 dark:border-blue-800/40 px-2 py-0.5 text-xs font-semibold text-shadow-contrast truncate max-w-[85px]">
                {stripEmojis(folder.name)}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-zinc-200/60 dark:bg-zinc-800/60 text-zinc-600 dark:text-zinc-300 px-2 py-0.5 text-xs font-semibold">
                常用
              </span>
            )}

            {/* 访问统计标签 */}
            <span
              title={`已访问 ${bookmark.clickCount || 0} 次`}
              className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 dark:bg-amber-400/15 border border-amber-500/20 dark:border-amber-400/20 px-2 py-0.5 text-xs font-mono font-medium text-amber-700 dark:text-amber-300 shrink-0"
            >
              <Flame className="h-2.5 w-2.5 text-amber-500 fill-amber-500/40" />
              <span>{bookmark.clickCount || 0} 次</span>
            </span>
          </div>

          <span className="flex items-center text-zinc-500 dark:text-zinc-400 group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors shrink-0">
            <ExternalLink className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </div>
  );
}

// Memoised: search typing / drag state changes in the parent no longer
// re-render every card; only cards whose props actually changed update.
export const BookmarkCard = React.memo(BookmarkCardInner);
export default BookmarkCard;
