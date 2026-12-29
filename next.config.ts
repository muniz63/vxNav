import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  async headers() {
    return [
      {
        // HTML shell must never be shared-cached: Baota's global nginx
        // proxy_cache stored the prerendered HTML (s-maxage=31536000)
        // across deploys, so browsers got old HTML referencing deleted
        // chunks and hung on the loading fallback (2026-12-29).
        source: "/",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        // Service worker must never be HTTP-cached, or updates stall.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  experimental: {
    cpus: 2,
  },
};

export default nextConfig;
