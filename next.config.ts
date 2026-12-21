import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  const baseConfig: NextConfig = {
    distDir: isDev ? ".next-dev" : ".next",
    reactStrictMode: false,
    productionBrowserSourceMaps: false,
    cacheMaxMemorySize: 0,
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: true,
    },
    serverExternalPackages: process.env.NEXT_PRIVATE_STANDALONE
      ? ["nodemailer", "jsdom"]
      : ["nodemailer", "jsdom", "@google/genai"],
    experimental: {
      cpus: 1,
      memoryBasedWorkersCount: false,
      workerThreads: false,
      staticGenerationMaxConcurrency: 1,
      staticGenerationMinPagesPerWorker: 100,
      preloadEntriesOnStart: false,
      webpackBuildWorker: process.env.TURBOPACK ? undefined : false,
      parallelServerCompiles: false,
      parallelServerBuildTraces: false,
      turbopackMemoryLimit: isDev ? 83886080 : 134217728,
      serverSourceMaps: false,
      serverMinification: false,
      turbopackSourceMaps: false,
      turbopackMinify: false,
      turbopackScopeHoisting: false,
      turbopackTreeShaking: false,
      webpackMemoryOptimizations: true,
      optimizePackageImports: ["lucide-react", "recharts", "motion", "framer-motion", "date-fns"],
    },
    outputFileTracingExcludes: {
      "*": [
        "./public/**",
        "./src/**",
        "./.next-dev/**",
        "./.open-next/**",
        "./migrations/**",
        "./supabase_schema.sql",
        "./logo.jpeg",
        "./node_modules/@swc/**",
        "./node_modules/@next/swc-linux-x64-gnu/**",
        "./node_modules/typescript/**",
        "./node_modules/eslint/**",
        "./node_modules/eslint-config-next/**",
        "./node_modules/@types/**",
        "./node_modules/tailwindcss/**",
        "./node_modules/@tailwindcss/**",
        "./node_modules/postcss/**",
        "./node_modules/autoprefixer/**",
        "./node_modules/wrangler/**",
        "./node_modules/@cloudflare/**",
        "./node_modules/@opennextjs/**",
        "./node_modules/esbuild/**",
        "./node_modules/html2canvas/**",
        "./node_modules/html2canvas-pro/**",
        "./node_modules/jspdf/**",
        "./node_modules/jsdom/**",
        "./node_modules/recharts/**",
        "./node_modules/d3/**",
        "./node_modules/framer-motion/**",
        "./node_modules/motion/**",
        "./node_modules/lucide-react/**",
        "./node_modules/qrcode/**",
        "./node_modules/jsqr/**",
        "./node_modules/@img/**",
        "./node_modules/sharp/**",
        "./node_modules/lightningcss*/**",
        "./node_modules/miniflare/**",
        "./node_modules/workerd/**",
        "./node_modules/cloudflare/**",
        "./node_modules/@ast-grep/**",
        "./node_modules/@typescript-eslint/**",
        "./node_modules/@aws-sdk/**",
        "./node_modules/@esbuild/**",
        "./node_modules/date-fns/**",
        "./node_modules/sonner/**",
        "./node_modules/swr/**",
        "./node_modules/react-hook-form/**",
        "./node_modules/@hookform/**",
        "./node_modules/fetch-blob/**",
      ],
    },
    onDemandEntries: {
      maxInactiveAge: 3 * 60 * 1000,
      pagesBufferLength: 2,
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
  };

  if (!process.env.TURBOPACK) {
    baseConfig.webpack = (config, { dev }) => {
      config.parallelism = dev ? 1 : 4;
      if (dev) {
        config.cache = false;
        config.devtool = false;
      }
      return config;
    };
  }

  return baseConfig;
}
