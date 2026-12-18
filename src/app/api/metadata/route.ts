import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { stripEmojis } from "@/lib/utils";
import { ssrfError } from "@/lib/ssrf";
import { isBlockedHostname } from "@/lib/urlGuard";

export const dynamic = "force-dynamic";

const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 512 * 1024;

export async function GET(request: NextRequest) {
  let targetUrl = request.nextUrl.searchParams.get("url");

  if (!targetUrl) {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }
  if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
    targetUrl = "https://" + targetUrl;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  const domain = parsedUrl.hostname;
  const googleFaviconFallback = `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;
  const duckduckgoFallback = `https://icons.duckduckgo.com/ip3/${domain}.ico`;
  const fallback = () =>
    NextResponse.json({
      title: domain,
      description: "",
      icon: googleFaviconFallback,
      url: parsedUrl.href,
      domain,
      fallbackIcon: duckduckgoFallback,
    });

  const blocked = await ssrfError(parsedUrl);
  if (blocked) {
    return NextResponse.json({ error: blocked }, { status: 400 });
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    // Follow redirects manually so every hop passes the SSRF check.
    let current = parsedUrl;
    let response: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(current.href, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
          "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || hop === MAX_REDIRECTS) break;
        let next: URL;
        try {
          next = new URL(location, current.href);
        } catch {
          break;
        }
        if (await ssrfError(next)) {
          clearTimeout(timeoutId);
          return NextResponse.json(
            { error: "Redirect target is not allowed" },
            { status: 400 }
          );
        }
        current = next;
        continue;
      }
      break;
    }
    clearTimeout(timeoutId);

    if (!response || !response.ok) {
      return fallback();
    }

    // Cap the body we parse; metadata lives in <head>.
    const buffer = await response.arrayBuffer();
    const html = new TextDecoder("utf-8", { fatal: false }).decode(
      buffer.slice(0, MAX_BODY_BYTES)
    );
    const $ = cheerio.load(html);

    let title =
      $('meta[property="og:title"]').attr("content") ||
      $("title").text().trim() ||
      $('meta[name="twitter:title"]').attr("content") ||
      domain;
    title = stripEmojis(title.replace(/\s+/g, " "));

    let description =
      $('meta[property="og:description"]').attr("content") ||
      $('meta[name="description"]').attr("content") ||
      $('meta[name="twitter:description"]').attr("content") ||
      "";
    description = stripEmojis(description.replace(/\s+/g, " "));
    if (description.length > 150) {
      description = description.substring(0, 150) + "...";
    }

    const foundIcon =
      $('link[rel="apple-touch-icon"]').attr("href") ||
      $('link[rel="icon"][type*="svg"]').attr("href") ||
      $('link[rel="icon"][sizes="192x192"]').attr("href") ||
      $('link[rel="icon"][sizes="128x128"]').attr("href") ||
      $('link[rel="icon"]').attr("href") ||
      $('link[rel="shortcut icon"]').attr("href");

    let iconUrl = googleFaviconFallback;
    if (foundIcon) {
      try {
        const resolved = new URL(foundIcon, current.href);
        // Never hand back an icon URL pointing at the internal network.
        if (
          (resolved.protocol === "http:" || resolved.protocol === "https:") &&
          !isBlockedHostname(resolved.hostname)
        ) {
          iconUrl = resolved.href;
        }
      } catch {
        iconUrl = googleFaviconFallback;
      }
    }

    return NextResponse.json({
      title,
      description,
      icon: iconUrl,
      url: parsedUrl.href,
      domain,
      fallbackIcon: duckduckgoFallback,
    });
  } catch (err: unknown) {
    console.warn("Failed to fetch metadata for", targetUrl, err);
    return fallback();
  }
}
