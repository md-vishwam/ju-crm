import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// On a developer's computer the settings live in crm.env.local (never committed). Next.js only reads
// .env files by itself, so load this one here. On Vercel the settings come from the project.
if (!process.env.VERCEL && existsSync("crm.env.local")) process.loadEnvFile("crm.env.local");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Files are uploaded through server actions (up to 4 MB each; Vercel caps a request at 4.5 MB).
    serverActions: { bodySizeLimit: "5mb" },
  },
  async headers() {
    return [
      // No page of this site is ever shown inside another site's frame.
      { source: "/:path*", headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "X-Content-Type-Options", value: "nosniff" }] },
      // A customer's private link: its address is never passed on to another site or kept by a search engine,
      // and the page is not kept by the browser or anything between it and us.
      { source: "/c/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
