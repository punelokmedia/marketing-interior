import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/residence/:version(cinematic-v1|cinematic-v2|photographic-v1)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/residence/journey/:tier(small|large)/:frame",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/residence/journey/manifest.json",
        headers: [{ key: "Cache-Control", value: "public, no-cache" }],
      },
    ];
  },
};

export default nextConfig;
