import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { WALLPAPER_FILENAME_RE } from "@/lib/wallpaper";
import { deleteWallpaperFile, wallpaperFilePath } from "@/lib/wallpaperStore";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

// Wallpaper files are content-addressed with unguessable names and must
// render for guests too (guest view shows the owner's background), so
// reads are public; writes/deletes require login.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ file: string }> }
) {
  const { file } = await params;
  const filePath = wallpaperFilePath(file);
  if (!filePath) {
    return NextResponse.json({ error: "壁纸不存在" }, { status: 404 });
  }
  try {
    const data = await fs.promises.readFile(filePath);
    const ext = file.slice(file.lastIndexOf(".") + 1);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Content-Length": String(data.length),
        // Content-addressed name: bytes never change under this URL.
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "壁纸不存在" }, { status: 404 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ file: string }> }
) {
  const user = getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const { file } = await params;
  if (!WALLPAPER_FILENAME_RE.test(file)) {
    return NextResponse.json({ error: "壁纸不存在" }, { status: 404 });
  }
  // Content-addressed files can be shared: only remove when no user's
  // settings reference it anymore.
  const rows = db.prepare(`SELECT settings FROM user_data`).all() as { settings: string }[];
  const referenced = rows.some((row) => (row.settings || "").includes(`/api/wallpapers/${file}`));
  if (referenced) {
    return NextResponse.json({ deleted: false, kept: true });
  }
  return NextResponse.json({ deleted: deleteWallpaperFile(file) });
}
