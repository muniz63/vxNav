import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { checkRateLimit, recordRateLimitHit } from "@/lib/rateLimit";
import { WALLPAPER_URL_PREFIX } from "@/lib/wallpaper";
import {
  WallpaperError,
  saveWallpaperDataUrl,
  sweepUnreferencedWallpapers,
} from "@/lib/wallpaperStore";

const UPLOAD_LIMIT = 30; // uploads per user per hour
const UPLOAD_WINDOW_MS = 60 * 60 * 1000;

// Upload a custom wallpaper (base64 data URL from the client's compressor).
// Stored as a content-addressed file; settings keep only the returned URL.
export async function POST(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const limitKey = `wallpaper-upload:${user.id}`;
  const limit = checkRateLimit(limitKey, UPLOAD_LIMIT, UPLOAD_WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "壁纸上传过于频繁，请稍后再试" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }
  recordRateLimitHit(limitKey, UPLOAD_WINDOW_MS);

  try {
    const body = await req.json().catch(() => null);
    const url = saveWallpaperDataUrl(body?.dataUrl);

    // Opportunistic cleanup of files no settings reference anymore.
    try {
      const rows = db.prepare(`SELECT settings FROM user_data`).all() as { settings: string }[];
      const referenced = new Set<string>();
      for (const row of rows) {
        for (const match of (row.settings || "").matchAll(/\/api\/wallpapers\/([a-f0-9]{32}\.(?:jpg|png|webp|gif))/g)) {
          referenced.add(match[1]);
        }
      }
      referenced.add(url.slice(WALLPAPER_URL_PREFIX.length));
      sweepUnreferencedWallpapers(referenced);
    } catch {}

    return NextResponse.json({ url });
  } catch (e) {
    if (e instanceof WallpaperError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("Wallpaper upload error:", e);
    return NextResponse.json({ error: "壁纸上传失败" }, { status: 500 });
  }
}
