"use client";

import React, { useRef, Suspense, lazy } from "react";
import { SearchEngine, Settings } from "@/types";
import { useTheme } from "next-themes";
import {
  Search,
  Plus,
  BookmarkPlus,
  Palette,
  Download,
  Upload,
  RotateCcw,
  Sparkles,
  Compass,
  Sun,
  Moon,
  Settings as SettingsIcon,
  Globe,
  Cloud,
  LogOut,
  FileCode,
  ChevronDown,
  Sliders,
  Link2Off,
  Flame,
  LayoutGrid,
  Check,
  Loader2,
} from "lucide-react";
import { AuthUser, SyncStatus } from "@/hooks/useBookmarkStore";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import DashboardWidget from "@/components/DashboardWidget";

// Liquid glass loads async (batch 4): keeps its displacement code out of
// the first-screen bundle; the plain frosted pill shows until it arrives,
// and stays as the permanent fallback on Safari/Firefox where the
// refraction itself is not supported.
const LiquidGlass = lazy(() => import("liquid-glass-react"));

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  settings: Settings;
  onUpdateSettings: (settings: Partial<Settings>) => void;
  onOpenAddModal?: () => void;
  onOpenBackgroundModal: () => void;
  onOpenTransparencyPanel?: () => void;
  onOpenBookmarkletModal: () => void;
  onExportData: () => void;
  onExportHtml?: () => void;
  onImportData: (jsonStr: string) => { success: boolean; error?: string };
  onImportBrowserHtml: (htmlStr: string) => {
    success: boolean;
    importedBookmarks?: number;
    totalFound?: number;
    importedFolders?: number;
    totalFolders?: number;
    error?: string;
  };
  onResetDefaults: () => void;
  onCheckLinks?: () => void;
  checkingLinks?: boolean;
  user?: AuthUser | null;
  syncStatus?: SyncStatus;
  lastSyncedAt?: number | null;
  onOpenAuthModal?: () => void;
  onLogout?: () => void;
  onSyncNow?: () => void;
}

const BingIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
    <path
      d="M5.5 3v13.5l4.5 2.5 7.5-4.5-3.5-2.5 5.5-3.5L13.5 3 5.5 3z"
      fill="#008394"
      opacity="0.3"
    />
    <path
      d="M5.5 3l4.5 2.5v11.5L5.5 14.5V3z"
      fill="#008AD7"
    />
    <path
      d="M10 5.5l7 4.5-5.5 3.5 3 2.5-4.5 3v-3l3-2-3.5-2.5.5-8z"
      fill="#0070B8"
    />
    <path
      d="M10 5.5l4 2.5v7l-4-2.5v-7z"
      fill="#00B0F0"
    />
  </svg>
);

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
    />
  </svg>
);

const BaiduIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none">
    <ellipse cx="6" cy="7" rx="2" ry="2.8" fill="#2932E1" />
    <ellipse cx="11" cy="4.8" rx="2.1" ry="3" fill="#2932E1" />
    <ellipse cx="16" cy="5.8" rx="2" ry="2.9" fill="#2932E1" />
    <ellipse cx="19.5" cy="10" rx="1.8" ry="2.6" fill="#2932E1" />
    <path
      d="M7 16c0-2.8 2.2-5 5-5s5 2.2 5 5-2.2 4-5 4-5-1.2-5-4z"
      fill="#E1251B"
    />
    <path
      d="M11.5 13.5h1c.8 0 1.2.4 1.2 1 0 .5-.3.8-.8.9l1 1.4h-.9l-.9-1.3h-.6v1.3h-.7v-3.3zm.7 1.4h.4c.4 0 .6-.2.6-.5s-.2-.4-.6-.4h-.4v.9z"
      fill="#FFFFFF"
    />
  </svg>
);

const GithubIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" fill="currentColor">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
    />
  </svg>
);

const SEARCH_ENGINES: { id: SearchEngine; name: string; url: string; icon: React.ReactNode }[] = [
  { id: "bing", name: "Bing", url: "https://www.bing.com/search?q=", icon: <BingIcon /> },
  { id: "google", name: "Google", url: "https://www.google.com/search?q=", icon: <GoogleIcon /> },
  { id: "baidu", name: "百度", url: "https://www.baidu.com/s?wd=", icon: <BaiduIcon /> },
  { id: "github", name: "GitHub", url: "https://github.com/search?q=", icon: <GithubIcon /> },
];

/** Search pill; `glass` renders it more translucent inside LiquidGlass. */
function SearchPill({
  glass = false,
  searchQuery,
  onSearchChange,
  onSearchKeyDown,
  onExecuteSearch,
  searchInputRef,
  currentEngine,
  onSelectEngine,
}: {
  glass?: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSearchKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onExecuteSearch: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  currentEngine: (typeof SEARCH_ENGINES)[number];
  onSelectEngine: (id: SearchEngine) => void;
}) {
  return (
    <div
      className={`search-pill relative flex w-full items-center rounded-full border shadow-sm transition-[border-color,box-shadow] focus-within:border-violet-500/60 focus-within:shadow-[0_0_0_3px_rgba(124,58,237,0.18)] h-11 ${
        glass
          ? "border-white/40 dark:border-white/20 bg-white/25 dark:bg-white/10"
          : "border-white/70 dark:border-white/15 bg-[var(--glass-nav-bg)] backdrop-blur-md"
      }`}
    >
            {/* Search Engine Switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex min-h-10 items-center gap-1 sm:gap-1.5 pl-2.5 sm:pl-3.5 pr-1.5 sm:pr-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer select-none text-zinc-800 dark:text-zinc-100"
                  title="切换搜索引擎"
                >
                  {currentEngine.icon}
                  <span className="font-semibold text-[13px] text-zinc-900 dark:text-zinc-100 hidden min-[400px]:inline">
                    {currentEngine.name}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-36">
                {SEARCH_ENGINES.map((engine) => (
                  <DropdownMenuItem
                    key={engine.id}
                    onClick={() => onSelectEngine(engine.id)}
                    className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-100 font-semibold cursor-pointer"
                  >
                    {engine.icon}
                    <span>{engine.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Search Input */}
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder="搜索内容或书签..."
              className="search-pill-input flex-1 appearance-none border-none bg-transparent shadow-none py-1.5 px-2 text-[13px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 outline-none focus:outline-none focus:ring-0 font-medium text-shadow-contrast min-w-0"
            />

            {/* Magnifier Search Button */}
            <div className="pr-1.5 flex items-center shrink-0">
              <button
                type="button"
                onClick={onExecuteSearch}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100/90 hover:bg-violet-600 dark:bg-white/10 dark:hover:bg-violet-600 text-zinc-500 hover:text-white dark:text-zinc-400 dark:hover:text-white transition-all shadow-sm active:scale-95 cursor-pointer"
                title="搜索"
              >
                <Search className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>
    </div>
  );
}

export function Header({
  searchQuery,
  onSearchChange,
  settings,
  onUpdateSettings,
  onOpenAddModal,
  onOpenBackgroundModal,
  onOpenTransparencyPanel,
  onOpenBookmarkletModal,
  onExportData,
  onExportHtml,
  onImportData,
  onImportBrowserHtml,
  onResetDefaults,
  onCheckLinks,
  checkingLinks,
  user,
  syncStatus,
  lastSyncedAt,
  onOpenAuthModal,
  onLogout,
  onSyncNow,
}: HeaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const htmlFileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { theme, setTheme } = useTheme();
  const currentEngine =
    SEARCH_ENGINES.find((s) => s.id === settings.searchEngine) || SEARCH_ENGINES[0];

  const handleExecuteSearch = () => {
    if (searchQuery.trim()) {
      const currentEngine =
        SEARCH_ENGINES.find((s) => s.id === settings.searchEngine) || SEARCH_ENGINES[0];
      window.open(currentEngine.url + encodeURIComponent(searchQuery.trim()), "_blank");
    } else {
      searchInputRef.current?.focus();
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleExecuteSearch();
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) {
        const res = onImportData(text);
        if (res.success) {
          alert("数据导入成功");
        } else {
          alert("导入失败: " + (res.error || "文件格式不正确"));
        }
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleImportHtmlFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) {
        const res = onImportBrowserHtml(text);
        if (res.success) {
          alert(
            `导入成功：解析到 ${res.totalFound || 0} 个书签，自动整理为 ${res.totalFolders || 0} 个分类，新增 ${res.importedBookmarks || 0} 个书签。`
          );
        } else {
          alert("导入失败: " + (res.error || "文件格式不正确"));
        }
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const liquidGlassEnabled = settings.liquidGlass !== false;

  const searchPillProps = {
    searchQuery,
    onSearchChange,
    onSearchKeyDown: handleSearchKeyDown,
    onExecuteSearch: handleExecuteSearch,
    searchInputRef,
    currentEngine,
    onSelectEngine: (id: SearchEngine) => onUpdateSettings({ searchEngine: id }),
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  return (
    <header className="sticky top-0 z-40 w-full transition-all">
      <div className="flex w-full items-center justify-between gap-2.5 sm:gap-6 px-3 sm:px-6 md:px-10 py-2.5 sm:py-4">
        {/* Brand Logo */}
        <div className="flex items-center gap-2 sm:gap-3.5 shrink-0">
          <div className="relative flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl overflow-hidden shadow-sm shadow-violet-900/20">
            <img src="/icon.svg" alt="NavLab" className="h-full w-full object-cover transition-transform hover:scale-105" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="hidden min-[440px]:inline text-lg sm:text-[22px] font-bold leading-none tracking-tight text-[var(--foreground)] text-shadow-contrast">
                Nav<span className="text-violet-500 dark:text-violet-400">Lab</span>
              </span>
            </div>
          </div>
        </div>

        {/* Center Search & Weather Group */}
        <div className="flex-1 flex items-center justify-center gap-2 sm:gap-3.5 min-w-0">
          {/* Global Search Bar - Refined Pill matching reference screenshot */}
          <div className="w-full max-w-xl min-w-0">
            {liquidGlassEnabled ? (
              /* liquid-glass-react is built for floating elements: it renders
                 several sibling layers offset by top/left 50% with a
                 translate(-50%,-50%) transform. In normal flow those layers
                 stack vertically, inflating the header and shifting the pill
                 over the logo. Reserve the pill's exact box here and pin the
                 glass absolutely inside it so layout never moves. */
              <div className="liquid-glass-search relative h-11 w-full">
                <Suspense fallback={<SearchPill {...searchPillProps} />}>
                  <LiquidGlass
                    displacementScale={48}
                    blurAmount={0.08}
                    saturation={145}
                    aberrationIntensity={1.5}
                    elasticity={0}
                    cornerRadius={999}
                    padding="0"
                    overLight={theme !== "dark"}
                    style={{
                      position: "absolute",
                      top: "50%",
                      left: "50%",
                      width: "100%",
                    }}
                  >
                    <SearchPill glass {...searchPillProps} />
                  </LiquidGlass>
                </Suspense>
              </div>
            ) : (
              <SearchPill {...searchPillProps} />
            )}
          </div>

          {/* Date & Weather Widget - In header right next to search bar */}
          <div className="hidden lg:flex shrink-0">
            <DashboardWidget />
          </div>
        </div>

        {/* Actions Bar */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Theme Toggle Button (Circular frosted icon button) */}
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/50 dark:border-white/10 bg-[var(--glass-nav-bg)] text-zinc-700 dark:text-zinc-200 hover:text-black dark:hover:text-white transition-all shadow-sm"
            title={theme === "dark" ? "切换浅色模式" : "切换深色模式"}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            ) : (
              <Moon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            )}
          </button>

          {/* Unified Settings Dropdown (Circular frosted icon button) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/50 dark:border-white/10 bg-[var(--glass-nav-bg)] text-zinc-700 dark:text-zinc-200 hover:text-black dark:hover:text-white transition-all shadow-sm"
                title="设置与数据"
              >
                <SettingsIcon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {onOpenTransparencyPanel && (
                <DropdownMenuItem onClick={onOpenTransparencyPanel}>
                  <Sliders className="mr-2 h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                  <span className="text-zinc-800 dark:text-zinc-100 font-medium">调整组件透明度</span>
                </DropdownMenuItem>
              )}

              <DropdownMenuItem onClick={onOpenBackgroundModal}>
                <Palette className="mr-2 h-4 w-4 text-violet-600 dark:text-violet-400" />
                <span className="text-zinc-800 dark:text-zinc-100 font-medium">外观与背景</span>
              </DropdownMenuItem>

              <DropdownMenuItem onClick={onOpenBookmarkletModal}>
                <BookmarkPlus className="mr-2 h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span className="text-zinc-800 dark:text-zinc-100 font-medium">书签栏快捷收藏</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => onUpdateSettings({ showFrequent: settings.showFrequent === false })}
              >
                <Flame className="mr-2 h-4 w-4 text-orange-500 dark:text-orange-400" />
                <span className="flex-1 text-zinc-800 dark:text-zinc-100 font-medium">智能常用分区</span>
                {settings.showFrequent !== false && <Check className="h-4 w-4 text-violet-500" />}
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() =>
                  onUpdateSettings({
                    density: settings.density === "compact" ? "comfortable" : "compact",
                  })
                }
              >
                <LayoutGrid className="mr-2 h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                <span className="flex-1 text-zinc-800 dark:text-zinc-100 font-medium">
                  紧凑密度
                </span>
                {settings.density === "compact" && <Check className="h-4 w-4 text-violet-500" />}
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => onUpdateSettings({ liquidGlass: settings.liquidGlass === false })}
              >
                <Sparkles className="mr-2 h-4 w-4 text-sky-500 dark:text-sky-400" />
                <span className="flex-1 text-zinc-800 dark:text-zinc-100 font-medium">
                  液态玻璃搜索框
                </span>
                {settings.liquidGlass !== false && <Check className="h-4 w-4 text-violet-500" />}
              </DropdownMenuItem>

              {onCheckLinks && (
                <DropdownMenuItem onClick={onCheckLinks} disabled={checkingLinks}>
                  {checkingLinks ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-red-500" />
                  ) : (
                    <Link2Off className="mr-2 h-4 w-4 text-red-500 dark:text-red-400" />
                  )}
                  <span className="text-zinc-800 dark:text-zinc-100 font-medium">
                    {checkingLinks ? "正在检测死链…" : "检测死链"}
                  </span>
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />

              {onExportHtml && (
                <DropdownMenuItem onClick={onExportHtml}>
                  <FileCode className="mr-2 h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-zinc-800 dark:text-zinc-100 font-medium">导出浏览器书签 (HTML)</span>
                </DropdownMenuItem>
              )}

              <DropdownMenuItem onClick={onExportData}>
                <Download className="mr-2 h-4 w-4 text-sky-600 dark:text-sky-400" />
                <span className="text-zinc-800 dark:text-zinc-100 font-medium">导出书签备份 (JSON)</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={() => htmlFileInputRef.current?.click()}>
                <Globe className="mr-2 h-4 w-4 text-violet-600 dark:text-violet-400" />
                <span className="text-zinc-800 dark:text-zinc-100 font-medium">导入浏览器书签</span>
              </DropdownMenuItem>

              <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                <Upload className="mr-2 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-zinc-800 dark:text-zinc-100 font-medium">导入书签备份 (JSON)</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onClick={() => {
                  if (confirm("确定要清空所有分类与书签吗？此操作不可撤销。")) {
                    onResetDefaults();
                  }
                }}
                className="text-red-600 dark:text-red-400 focus:bg-red-50 dark:focus:bg-red-950/40 focus:text-red-700 dark:focus:text-red-300 font-medium"
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                <span>清空所有数据</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Cloud Sync Button / User Profile Pill (Wayne pill style from screenshot) */}
          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-1.5 rounded-full border border-white/50 dark:border-white/10 bg-[var(--glass-nav-bg)] pl-1.5 pr-2.5 min-h-10 text-[13px] font-semibold text-zinc-800 dark:text-white hover:text-black dark:hover:text-zinc-200 hover:border-violet-500/40 transition-all shadow-sm cursor-pointer"
                  title={`已登录: ${user.username}`}
                >
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 to-indigo-500 text-white font-bold text-xs uppercase shadow-sm">
                    {user.username.slice(0, 1)}
                  </div>
                  <span className="max-w-[80px] truncate text-[13px] font-semibold leading-none">
                    {user.username}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-400 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <div className="px-3 py-2 border-b border-zinc-100 dark:border-zinc-800">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {user.username}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {lastSyncedAt
                      ? `已同步 (${new Date(lastSyncedAt).toLocaleTimeString()})`
                      : "多端自动同步已开启"}
                  </p>
                </div>

                {onLogout && (
                  <DropdownMenuItem
                    onClick={onLogout}
                    className="text-xs text-red-600 dark:text-red-400 focus:bg-red-50 dark:focus:bg-red-950/40 cursor-pointer font-medium"
                  >
                    <LogOut className="mr-2 h-3.5 w-3.5" />
                    <span>退出登录</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="flex min-h-10 items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-600/10 px-3.5 text-[13px] font-semibold text-violet-600 dark:text-violet-400 hover:bg-violet-600 hover:text-white transition-all shadow-sm"
              title="登录或注册账号以开启跨端实时同步"
            >
              <Cloud className="h-4 w-4" />
              <span className="hidden min-[420px]:inline">登录</span>
            </button>
          )}


          {/* Hidden file inputs for import */}
          <input
            type="file"
            ref={fileInputRef}
            accept=".json"
            onChange={handleImportFile}
            className="hidden"
          />
          <input
            type="file"
            ref={htmlFileInputRef}
            accept=".html,.htm"
            onChange={handleImportHtmlFile}
            className="hidden"
          />
        </div>
      </div>
    </header>
  );
}

export default Header;
