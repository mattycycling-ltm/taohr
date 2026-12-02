import type { NextConfig } from "next";

// The project lives on an external exFAT drive locally. macOS writes hidden
// "._" files there, which break Turbopack's on-disk cache, so we turn that cache
// off when running from /Volumes. Vercel and CI are unaffected.
const onExternalDrive = process.cwd().startsWith("/Volumes/");

const nextConfig: NextConfig = {
  experimental: {
    turbopackFileSystemCacheForDev: !onExternalDrive,
    turbopackFileSystemCacheForBuild: !onExternalDrive,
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
