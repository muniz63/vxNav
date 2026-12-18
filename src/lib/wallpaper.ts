// Custom wallpaper helpers: pure logic shared by client, server and tests.
// Uploaded wallpapers live as files on the server (data/wallpapers/);
// settings only store their /api/wallpapers/<file> URL, never base64,
// so the sync package stays small.

import type { Settings } from "@/types";

export const MAX_WALLPAPER_BYTES = 10 * 1024 * 1024; // decoded image cap
export const MAX_CUSTOM_WALLPAPERS = 24; // saved list cap
export const WALLPAPER_URL_PREFIX = "/api/wallpapers/";

// Content-addressed filename: first 32 hex chars of sha256 + extension.
// Identical uploads dedupe to the same file; names are unguessable.
export const WALLPAPER_FILENAME_RE = /^[a-f0-9]{32}\.(jpg|png|webp|gif)$/;

export function isDataUrlWallpaper(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("data:image/");
}

export function isServerWallpaperUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith(WALLPAPER_URL_PREFIX) &&
    WALLPAPER_FILENAME_RE.test(value.slice(WALLPAPER_URL_PREFIX.length))
  );
}

export interface ImageKind {
  ext: string;
  mime: string;
}

/** Sniff the real image type from magic bytes; never trust the client. */
export function sniffImageType(buf: Uint8Array): ImageKind | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && // RIFF
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50 // WEBP
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38 && // GIF8
    (buf[4] === 0x37 || buf[4] === 0x39) && buf[5] === 0x61 // 7a / 9a
  ) {
    return { ext: "gif", mime: "image/gif" };
  }
  return null;
}

const DATA_URL_RE = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Parse a base64 image data URL into bytes; null when malformed/oversized. */
export function decodeWallpaperDataUrl(dataUrl: unknown): Uint8Array | null {
  if (typeof dataUrl !== "string") return null;
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) return null;
  const base64 = match[2];
  // Reject oversized payloads before allocating the decoded buffer.
  if (base64.length > Math.ceil(MAX_WALLPAPER_BYTES / 3) * 4 + 4) return null;
  try {
    const binary = atob(base64);
    if (binary.length === 0 || binary.length > MAX_WALLPAPER_BYTES) return null;
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Unique base64 wallpapers referenced by settings (current + saved list). */
export function collectDataUrlWallpapers(settings: Partial<Settings> | null | undefined): string[] {
  if (!settings) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  const candidates = [settings.backgroundImage, ...(settings.customWallpapers || [])];
  for (const value of candidates) {
    if (isDataUrlWallpaper(value) && !seen.has(value)) {
      seen.add(value);
      found.push(value);
    }
  }
  return found;
}

/**
 * Rewrite settings with a dataUrl -> URL mapping, dedupe the saved list
 * and cap its length. Unmapped values are kept as-is (migration failure
 * must never lose a wallpaper).
 */
export function replaceWallpapers<T extends Partial<Settings>>(
  settings: T,
  mapping: Map<string, string>
): T {
  const map = (value: string) => mapping.get(value) ?? value;
  const next: T = { ...settings };
  if (typeof settings.backgroundImage === "string") {
    next.backgroundImage = map(settings.backgroundImage);
  }
  if (Array.isArray(settings.customWallpapers)) {
    const seen = new Set<string>();
    next.customWallpapers = settings.customWallpapers
      .filter((v): v is string => typeof v === "string" && v.length > 0)
      .map(map)
      .filter((v) => (seen.has(v) ? false : (seen.add(v), true)))
      .slice(0, MAX_CUSTOM_WALLPAPERS);
  }
  return next;
}

/** Dedupe + cap the saved wallpaper list without touching anything else. */
export function normalizeWallpaperSettings<T extends Partial<Settings>>(settings: T): T {
  return replaceWallpapers(settings, new Map());
}
