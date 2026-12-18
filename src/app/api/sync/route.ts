import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Bookmark, Folder, Settings } from "@/types";
import { normalizeWallpaperSettings } from "@/lib/wallpaper";
import { migrateSettingsWallpapers } from "@/lib/wallpaperStore";

// Legacy settings may carry base64 wallpapers inline; move them to server
// files so sync payloads stay small. Persist the migrated settings without
// a version bump — clients converge via the normal merge/push path.
function migrateStoredSettings(userId: string, settings: Settings): Settings {
  const migrated = normalizeWallpaperSettings(migrateSettingsWallpapers(settings));
  if (JSON.stringify(migrated) !== JSON.stringify(settings)) {
    try {
      db.prepare(`UPDATE user_data SET settings = ? WHERE user_id = ?`).run(
        JSON.stringify(migrated),
        userId
      );
    } catch (e) {
      console.warn("Failed to persist migrated wallpaper settings:", e);
    }
  }
  return migrated;
}

export async function GET(req: NextRequest) {
  try {
    const user = getSessionUser(req);
    const versionOnly = req.nextUrl.searchParams.get("version_only") === "1";

    if (!user) {
      // Unauthenticated visitor (Guest)
      // Check if primary admin data exists
      const adminData = db
        .prepare(
          `SELECT ud.user_id, ud.folders, ud.bookmarks, ud.settings, ud.version, ud.updated_at 
           FROM users u 
           JOIN user_data ud ON u.id = ud.user_id 
           ORDER BY u.created_at ASC 
           LIMIT 1`
        )
        .get() as
        | {
            user_id: string;
            folders: string;
            bookmarks: string;
            settings: string;
            version: number;
            updated_at: number;
          }
        | undefined;

      if (!adminData) {
        return NextResponse.json({
          isGuest: true,
          isSitePrivate: false,
          folders: [],
          bookmarks: [],
          settings: {},
          version: 0,
          updated_at: 0,
        });
      }

      if (versionOnly) {
        return NextResponse.json({
          isGuest: true,
          version: adminData.version,
          updated_at: adminData.updated_at,
        });
      }

      let adminSettings: Settings;
      try {
        adminSettings = JSON.parse(adminData.settings || "{}");
      } catch {
        adminSettings = {} as Settings;
      }

      adminSettings = migrateStoredSettings(adminData.user_id, adminSettings);

      let adminFolders: Folder[] = [];
      let adminBookmarks: Bookmark[] = [];
      try {
        adminFolders = JSON.parse(adminData.folders || "[]");
      } catch {}
      try {
        adminBookmarks = JSON.parse(adminData.bookmarks || "[]");
      } catch {}

      return NextResponse.json({
        isGuest: true,
        folders: adminFolders,
        bookmarks: adminBookmarks,
        settings: adminSettings,
        version: adminData.version,
        updated_at: adminData.updated_at,
      });
    }

    if (versionOnly) {
      const row = db
        .prepare(`SELECT version, updated_at FROM user_data WHERE user_id = ?`)
        .get(user.id) as { version: number; updated_at: number } | undefined;

      return NextResponse.json({
        version: row?.version ?? 0,
        updated_at: row?.updated_at ?? 0,
      });
    }

    const row = db
      .prepare(
        `SELECT folders, bookmarks, settings, version, updated_at 
         FROM user_data 
         WHERE user_id = ?`
      )
      .get(user.id) as
      | {
          folders: string;
          bookmarks: string;
          settings: string;
          version: number;
          updated_at: number;
        }
      | undefined;

    if (!row) {
      return NextResponse.json({
        folders: [],
        bookmarks: [],
        settings: {},
        version: 0,
        updated_at: 0,
      });
    }

    return NextResponse.json({
      folders: JSON.parse(row.folders || "[]") as Folder[],
      bookmarks: JSON.parse(row.bookmarks || "[]") as Bookmark[],
      settings: migrateStoredSettings(
        user.id,
        JSON.parse(row.settings || "{}") as Settings
      ),
      version: row.version,
      updated_at: row.updated_at,
    });
  } catch (error) {
    console.error("Sync GET error:", error);
    return NextResponse.json({ error: "拉取云端同步数据失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: "未登录" }, { status: 401 });
    }

    const body = await req.json();
    const { folders, bookmarks, settings, clientVersion } = body;

    if (!Number.isInteger(clientVersion) || clientVersion < 0) {
      return NextResponse.json({ error: "clientVersion 无效" }, { status: 400 });
    }

    const foldersJson = JSON.stringify(Array.isArray(folders) ? folders : []);
    const bookmarksJson = JSON.stringify(Array.isArray(bookmarks) ? bookmarks : []);
    // Base64 wallpapers from old clients become server files here, so the
    // stored (and re-synced) settings only ever carry short URLs.
    const migratedSettings = normalizeWallpaperSettings(
      migrateSettingsWallpapers((settings || {}) as Settings)
    );
    const settingsJson = JSON.stringify(migratedSettings);
    const now = Date.now();

    type Row = {
      folders: string;
      bookmarks: string;
      settings: string;
      version: number;
      updated_at: number;
    };

    // Optimistic lock: only write when the client based its snapshot on the
    // current server version. A stale snapshot gets 409 + current data so the
    // client can merge instead of silently overwriting newer bookmarks.
    const result = db.transaction((): { ok: true; version: number } | { ok: false; row?: Row } => {
      const existing = db
        .prepare(
          `SELECT folders, bookmarks, settings, version, updated_at FROM user_data WHERE user_id = ?`
        )
        .get(user.id) as Row | undefined;

      if (!existing) {
        if (clientVersion !== 0) return { ok: false };
        db.prepare(
          `INSERT INTO user_data (user_id, folders, bookmarks, settings, version, updated_at)
           VALUES (?, ?, ?, ?, 1, ?)`
        ).run(user.id, foldersJson, bookmarksJson, settingsJson, now);
        return { ok: true, version: 1 };
      }

      if (clientVersion !== existing.version) return { ok: false, row: existing };

      const info = db
        .prepare(
          `UPDATE user_data
           SET folders = ?, bookmarks = ?, settings = ?, version = version + 1, updated_at = ?
           WHERE user_id = ? AND version = ?`
        )
        .run(foldersJson, bookmarksJson, settingsJson, now, user.id, clientVersion);
      if (info.changes !== 1) {
        const row = db
          .prepare(
            `SELECT folders, bookmarks, settings, version, updated_at FROM user_data WHERE user_id = ?`
          )
          .get(user.id) as Row | undefined;
        return { ok: false, row };
      }
      return { ok: true, version: clientVersion + 1 };
    })();

    if (!result.ok) {
      const row = result.row;
      return NextResponse.json(
        {
          error: "版本冲突，请合并后重试",
          folders: row ? JSON.parse(row.folders || "[]") : [],
          bookmarks: row ? JSON.parse(row.bookmarks || "[]") : [],
          settings: row ? migrateStoredSettings(user.id, JSON.parse(row.settings || "{}") as Settings) : {},
          version: row?.version ?? 0,
          updated_at: row?.updated_at ?? 0,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      version: result.version,
      updated_at: now,
    });
  } catch (error) {
    console.error("Sync POST error:", error);
    return NextResponse.json({ error: "上传云端同步数据失败" }, { status: 500 });
  }
}
