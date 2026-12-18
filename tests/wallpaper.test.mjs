import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_CUSTOM_WALLPAPERS,
  collectDataUrlWallpapers,
  decodeWallpaperDataUrl,
  isServerWallpaperUrl,
  normalizeWallpaperSettings,
  replaceWallpapers,
  sniffImageType,
} from "../src/lib/wallpaper.ts";

// Minimal valid headers per format.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
]);
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0]);

const dataUrl = (mime, bytes) =>
  `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;

test("sniffImageType reads magic bytes, rejects non-images", () => {
  assert.equal(sniffImageType(JPEG)?.ext, "jpg");
  assert.equal(sniffImageType(PNG)?.ext, "png");
  assert.equal(sniffImageType(WEBP)?.ext, "webp");
  assert.equal(sniffImageType(GIF)?.ext, "gif");
  assert.equal(sniffImageType(new Uint8Array([0x3c, 0x73, 0x76, 0x67])), null); // "<svg"
  assert.equal(sniffImageType(new Uint8Array([])), null);
});

test("decodeWallpaperDataUrl validates shape and size", () => {
  assert.deepEqual([...decodeWallpaperDataUrl(dataUrl("image/jpeg", JPEG))], [...JPEG]);
  assert.equal(decodeWallpaperDataUrl("data:image/svg+xml;base64,PHN2Zz4="), null);
  assert.equal(decodeWallpaperDataUrl("https://example.com/a.jpg"), null);
  assert.equal(decodeWallpaperDataUrl("data:image/png;base64,!!!"), null);
  assert.equal(decodeWallpaperDataUrl(null), null);
  const oversized = "data:image/jpeg;base64," + "A".repeat(14 * 1024 * 1024);
  assert.equal(decodeWallpaperDataUrl(oversized), null);
});

test("collectDataUrlWallpapers dedupes current + list", () => {
  const a = dataUrl("image/jpeg", JPEG);
  const b = dataUrl("image/png", PNG);
  const settings = {
    backgroundImage: a,
    customWallpapers: [a, b, "https://example.com/x.jpg", "/api/wallpapers/abc.jpg"],
  };
  assert.deepEqual(collectDataUrlWallpapers(settings), [a, b]);
  assert.deepEqual(collectDataUrlWallpapers({ backgroundImage: "", customWallpapers: [] }), []);
  assert.deepEqual(collectDataUrlWallpapers(null), []);
});

test("replaceWallpapers swaps mapped values, keeps unmapped, dedupes + caps", () => {
  const a = dataUrl("image/jpeg", JPEG);
  const b = dataUrl("image/png", PNG);
  const urlA = "/api/wallpapers/" + "a".repeat(32) + ".jpg";
  const settings = { backgroundImage: a, customWallpapers: [a, b, a] };
  const next = replaceWallpapers(settings, new Map([[a, urlA]]));
  assert.equal(next.backgroundImage, urlA);
  assert.deepEqual(next.customWallpapers, [urlA, b]); // b unmapped: kept, not lost

  const many = {
    backgroundImage: "",
    customWallpapers: Array.from({ length: 40 }, (_, i) => `https://e.com/${i}.jpg`),
  };
  assert.equal(normalizeWallpaperSettings(many).customWallpapers.length, MAX_CUSTOM_WALLPAPERS);
});

test("isServerWallpaperUrl only accepts content-addressed names", () => {
  assert.equal(isServerWallpaperUrl("/api/wallpapers/" + "0123456789abcdef".repeat(2) + ".webp"), true);
  assert.equal(isServerWallpaperUrl("/api/wallpapers/../nav.db"), false);
  assert.equal(isServerWallpaperUrl("/api/wallpapers/evil.jpg"), false);
  assert.equal(isServerWallpaperUrl("https://example.com/a.jpg"), false);
});
