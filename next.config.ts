import type { NextConfig } from "next";

const isStatic =
  process.env.NEXT_PUBLIC_STATIC_EXPORT === "1" || process.env.CF_PAGES === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  ...(isStatic ? { output: "export", trailingSlash: true } : {}),
  ...(basePath ? { basePath } : {}),
  images: { unoptimized: true },
};

export default nextConfig;
