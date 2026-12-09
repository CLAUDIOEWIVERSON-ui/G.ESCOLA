import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  const baseConfig: NextConfig = {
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
      cpus: 1,
      memoryBasedWorkersCount: true,
      preloadEntriesOnStart: false,
      webpackBuildWorker: false,
      parallelServerCompiles: false,
      parallelServerBuildTraces: false,
      staticGenerationMaxConcurrency: 1,
      serverSourceMaps: false,
      webpackMemoryOptimizations: true,
      optimizePackageImports: [
        "lucide-react",
        "recharts",
        "d3",
        "date-fns",
        "framer-motion",
        "motion",
        "@supabase/supabase-js",
      ],
    },
    outputFileTracingExcludes: {
      "*": [
        "./public/**",
        "./.next-dev/**",
        "./migrations/**",
        "./node_modules/@swc/**",
        "./node_modules/@next/swc-linux-x64-gnu/**",
        "./node_modules/typescript/**",
        "./node_modules/eslint/**",
      ],
    },
    onDemandEntries: {
      maxInactiveAge: 5 * 1000,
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
      config.cache = false;
      config.parallelism = dev ? 2 : 4;
      return config;
    },
  };

  return baseConfig;
}
