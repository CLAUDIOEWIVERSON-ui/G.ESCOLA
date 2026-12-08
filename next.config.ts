import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    distDir: isDev ? ".next-dev" : ".next",
    reactStrictMode: false,
    productionBrowserSourceMaps: false,
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: true,
    },
    experimental: {
      cpus: 2,
      memoryBasedWorkersCount: true,
      preloadEntriesOnStart: false,
      webpackBuildWorker: true,
      parallelServerCompiles: false,
      parallelServerBuildTraces: true,
      serverSourceMaps: false,
      webpackMemoryOptimizations: true,
      optimizePackageImports: [
        "lucide-react",
        "recharts",
        "date-fns",
        "framer-motion",
        "motion",
        "@supabase/supabase-js",
      ],
    },
    onDemandEntries: {
      maxInactiveAge: 10 * 1000,
      pagesBufferLength: 1,
    },
    images: {
      unoptimized: true,
      remotePatterns: [
        {
          protocol: "https",
          hostname: "**",
        },
        {
          protocol: "http",
          hostname: "**",
        },
      ],
    },
    webpack(config, { dev }) {
      if (dev) {
        config.parallelism = 2;
      } else {
        config.cache = false;
      }
      return config;
    },
  };
}
