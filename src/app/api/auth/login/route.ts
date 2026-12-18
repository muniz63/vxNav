import { NextRequest, NextResponse } from "next/server";
import { db, verifyPassword, hashPassword, needsPasswordUpgrade, generateSessionToken } from "@/lib/db";
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE } from "@/lib/auth";
import { checkRateLimit, recordRateLimitHit, clearRateLimit, clientIp } from "@/lib/rateLimit";

const LOGIN_LIMIT = 10; // failed attempts per IP+username
const LOGIN_WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const username = (body.username || "").trim();
    const password = body.password || "";

    if (!username || !password) {
      return NextResponse.json(
        { error: "请输入用户名和密码" },
        { status: 400 }
      );
    }

    const limitKey = `login:${clientIp(req)}:${username.toLowerCase()}`;
    const limit = checkRateLimit(limitKey, LOGIN_LIMIT, LOGIN_WINDOW_MS);
    if (!limit.ok) {
      return NextResponse.json(
        { error: `登录尝试过于频繁，请 ${Math.ceil(limit.retryAfterSec / 60)} 分钟后再试` },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const row = db
      .prepare(
        `SELECT id, username, password_hash, salt, created_at 
         FROM users 
         WHERE username = ? COLLATE NOCASE`
      )
      .get(username) as
      | { id: string; username: string; password_hash: string; salt: string; created_at: number }
      | undefined;

    if (!row) {
      recordRateLimitHit(limitKey, LOGIN_WINDOW_MS);
      return NextResponse.json(
        { error: "用户名或密码错误" },
        { status: 401 }
      );
    }

    const isValid = verifyPassword(password, row.salt, row.password_hash);
    if (!isValid) {
      recordRateLimitHit(limitKey, LOGIN_WINDOW_MS);
      return NextResponse.json(
        { error: "用户名或密码错误" },
        { status: 401 }
      );
    }

    clearRateLimit(limitKey);

    // Progressively upgrade legacy low-iteration hashes on login.
    if (needsPasswordUpgrade(row.password_hash)) {
      const upgraded = hashPassword(password);
      db.prepare(`UPDATE users SET password_hash = ?, salt = ? WHERE id = ?`).run(
        upgraded.hash,
        upgraded.salt,
        row.id
      );
    }

    const now = Date.now();
    const token = generateSessionToken();
    const expiresAt = now + SESSION_MAX_AGE * 1000;

    db.prepare(
      `INSERT INTO sessions (token, user_id, created_at, expires_at) 
       VALUES (?, ?, ?, ?)`
    ).run(token, row.id, now, expiresAt);

    const res = NextResponse.json({
      success: true,
      user: {
        id: row.id,
        username: row.username,
        created_at: row.created_at,
      },
      token,
    });

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE,
      path: "/",
    });

    return res;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "登录失败，请稍后重试" },
      { status: 500 }
    );
  }
}
