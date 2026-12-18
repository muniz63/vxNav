// Server-side wallpaper file storage (data/wallpapers/).
// Files are content-addressed (sha256 prefix), so identical uploads share
// one file and settings only carry the short /api/wallpapers/<file> URL.
// Deployment never overwrites data/, so wallpapers survive updates.

import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { Settings } from "@/types";
import {
  MAX_WALLPAPER_BYTES,
  WALLPAPER_FILENAME_RE,
  WALLPAPER_URL_PREFIX,
  collectDataUrlWallpapers,
  decodeWallpaperDataUrl,
  replaceWallpapers,
  sniffImageType,
} from "./wallpaper";

const wallpaperDir = path.join(process.cwd(), "data", "wallpapers");
const MAX_WALLPAPER_FILES = 200; // whole-instance guardrail
const MAX_WALLPAPER_TOTAL_BYTES = 256 * 1024 * 1024;

function ensureDir(): void {
  fs.mkdirSync(wallpaperDir, { recursive: true });
}

export class WallpaperError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Validate + store image bytes; returns the settings URL for the file. */
export function saveWallpaperBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) throw new WallpaperError(400, "图片为空");
  if (bytes.length > MAX_WALLPAPER_BYTES) {
    throw new WallpaperError(413, "图片过大，请选择 10MB 以内的图片");
  }
  const kind = sniffImageType(bytes);
  if (!kind) throw new WallpaperError(415, "仅支持 JPG / PNG / WebP / GIF 图片");

  const hash = crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  const filename = `${hash}.${kind.ext}`;
  ensureDir();
  const filePath = path.join(wallpaperDir, filename);
  if (!fs.existsSync(filePath)) {
    const existing = listWallpaperFiles();
    const total = existing.reduce((sum, f) => sum + f.size, 0);
    if (existing.length >= MAX_WALLPAPER_FILES || total + bytes.length > MAX_WALLPAPER_TOTAL_BYTES) {
      throw new WallpaperError(507, "壁纸存储已满，请先删除一些旧壁纸");
    }
    // Write-then-rename so a crash never leaves a truncated wallpaper.
    const tmpPath = `${filePath}.tmp-${crypto.randomBytes(4).toString("hex")}`;
    fs.writeFileSync(tmpPath, bytes);
    fs.renameSync(tmpPath, filePath);
  }
  return WALLPAPER_URL_PREFIX + filename;
}

/** Validate + store a base64 data URL; returns the settings URL. */
export function saveWallpaperDataUrl(dataUrl: unknown): string {
  const bytes = decodeWallpaperDataUrl(dataUrl);
  if (!bytes) throw new WallpaperError(400, "图片数据无效或过大");
  return saveWallpaperBytes(bytes);
}

export interface WallpaperFileInfo {
  filename: string;
  size: number;
  mtimeMs: number;
}

export function listWallpaperFiles(): WallpaperFileInfo[] {
  try {
    return fs
      .readdirSync(wallpaperDir)
      .filter((name) => WALLPAPER_FILENAME_RE.test(name))
      .map((filename) => {
        const stat = fs.statSync(path.join(wallpaperDir, filename));
        return { filename, size: stat.size, mtimeMs: stat.mtimeMs };
      });
  } catch {
    return [];
  }
}

/** Resolve a validated filename inside the wallpaper dir, or null. */
export function wallpaperFilePath(filename: string): string | null {
  if (!WALLPAPER_FILENAME_RE.test(filename)) return null;
  const resolved = path.resolve(wallpaperDir, filename);
  if (!resolved.startsWith(path.resolve(wallpaperDir) + path.sep)) return null;
  return resolved;
}

export function deleteWallpaperFile(filename: string): boolean {
  const filePath = wallpaperFilePath(filename);
  if (!filePath) return false;
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Migrate any base64 wallpapers in settings to server files.
 * Per-item failures keep the original data URL so nothing is lost and
 * sync is never blocked. Returns the (possibly unchanged) settings.
 */
export function migrateSettingsWallpapers<T extends Partial<Settings>>(settings: T): T {
  const dataUrls = collectDataUrlWallpapers(settings);
  if (dataUrls.length === 0) return settings;
  const mapping = new Map<string, string>();
  for (const dataUrl of dataUrls) {
    try {
      mapping.set(dataUrl, saveWallpaperDataUrl(dataUrl));
    } catch (e) {
      console.warn("Wallpaper migration skipped one item:", e);
    }
  }
  return mapping.size ? replaceWallpapers(settings, mapping) : settings;
}

/**
 * Remove wallpaper files no settings reference anymore (older than the
 * grace window, so an in-flight sync can still claim a fresh upload).
 */
export function sweepUnreferencedWallpapers(
  referencedFilenames: Set<string>,
  graceMs = 24 * 60 * 60 * 1000,
  now = Date.now()
): number {
  let removed = 0;
  for (const file of listWallpaperFiles()) {
    if (referencedFilenames.has(file.filename)) continue;
    if (now - file.mtimeMs < graceMs) continue;
    if (deleteWallpaperFile(file.filename)) removed++;
  }
  return removed;
}
