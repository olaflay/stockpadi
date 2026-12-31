import path from "node:path";
import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";
import { getEnvironmentIdentity, validateRuntimeEnvironment } from "../packages/contracts/dist/environment.js";

const configuredDevOrigins = (process.env.NEXT_PUBLIC_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Browser requests stay same-origin. This value is the Next.js rewrite and
// server-side upstream target; browser feature code still calls /api/*.
const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL?.trim().replace(/\/+$/, "");
const environmentValidation = validateRuntimeEnvironment(process.env, "frontend");
if (process.env.NODE_ENV !== "test" && !environmentValidation.ok) {
  throw new Error(`Frontend environment validation failed: ${environmentValidation.errors.join("; ")}`);
}
const frontendIdentity = getEnvironmentIdentity(process.env, "frontend");

const STATIC_ASSET_CACHE_CONTROL = "public, max-age=604800, stale-while-revalidate=2592000";
const PUBLIC_CACHEABLE_ASSET_SOURCES = [
  "/favicon.ico",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/apple-splash.png",
  "/apple-splash-750x1334.png",
  "/apple-splash-1170x2532.png",
  "/apple-splash-1179x2556.png",
  "/apple-splash-1290x2796.png",
  "/register-shop.webp",
  "/illustrations/:path*",
] as const;

const EDGE_DOCUMENT_CACHE_SOURCES = [
  "/offline.html",
  "/robots.txt",
  "/sitemap.xml",
] as const;

const PRIVATE_NOINDEX_SOURCES = [
  "/dashboard",
  "/pos",
  "/sales",
  "/sales/:path*",
  "/products",
  "/products/:path*",
  "/purchases",
  "/purchases/:path*",
  "/customers",
  "/customers/:path*",
  "/contacts",
  "/expenses",
  "/expenses/:path*",
  "/reports",
  "/alerts",
  "/close-day",
  "/stock-count",
  "/more",
  "/more/:path*",
  "/profile",
  "/settings",
  "/settings/:path*",
  "/staff",
  "/staff/:path*",
  "/welcome",
  "/onboarding",
  "/verify-email",
  "/pending-approval",
  "/auth/:path*",
  "/admin",
  "/admin/:path*",
  "/business",
  "/business/:path*",
  "/work",
  "/work/:path*",
  "/offline",
  "/offline.html",
  "/api/:path*",
] as const;

const CONVENIENCE_REDIRECTS: Array<[string, string]> = [
  ["/home", "/dashboard"],
  ["/app", "/dashboard"],
  ["/index", "/dashboard"],
  ["/index.html", "/dashboard"],
  ["/signin", "/login"],
  ["/sign-in", "/login"],
  ["/signup", "/register"],
  ["/sign-up", "/register"],
  ["/create-account", "/register"],
  ["/sell", "/pos"],
  ["/checkout", "/pos"],
  ["/inventory", "/products"],
  ["/items", "/products"],
  ["/catalog", "/products"],
  ["/debtors", "/contacts"],
  ["/reset", "/forgot-password"],
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    root: path.resolve(__dirname, ".."),
    // Node ESM contracts keep .js specifiers; resolve their TS source in dev.
    resolveAlias: { "./ai.js": "../packages/contracts/src/ai.ts" },
  },
  allowedDevOrigins: ["localhost:3000", ...configuredDevOrigins],
  experimental: {
    // Shared contracts use Node ESM extensions in their TypeScript source.
    extensionAlias: { ".js": [".js", ".ts", ".tsx"] },
    useOffline: true,
    optimizePackageImports: ["lucide-react", "dexie-react-hooks", "dexie"],
    staleTimes: {
      dynamic: 0,
      static: 300,
    },
  },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production" ? { exclude: ["error", "warn"] } : false,
  },
  env: {
    NEXT_PUBLIC_APP_ENV: frontendIdentity.environment,
    NEXT_PUBLIC_BUILD_VERSION: frontendIdentity.buildVersion,
    NEXT_PUBLIC_SUPABASE_PROJECT_REF: frontendIdentity.supabaseProjectRef ?? "",
  },
  async redirects() {
    return CONVENIENCE_REDIRECTS.map(([source, destination]) => ({
      source,
      destination,
      permanent: true,
    }));
  },
  async rewrites() {
    return [
      {
        source: "/favicon.ico",
        destination: "/icon.svg",
      },
      {
        source: "/api/:path*",
        destination: `${backendUrl || "http://localhost:8787"}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=(), payment=(), usb=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
      ...PUBLIC_CACHEABLE_ASSET_SOURCES.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE_CONTROL }],
      })),
      {
        source: "/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" }],
      },
      ...EDGE_DOCUMENT_CACHE_SOURCES.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" }],
      })),
      ...PRIVATE_NOINDEX_SOURCES.map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
      {
        source: "/api/environment",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "CDN-Cache-Control", value: "no-store" },
          { key: "Vercel-CDN-Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  register: false,
  reloadOnOnline: false,
  globPublicPatterns: [
    "icon-*.png",
    "icon.svg",
    "apple-touch-icon.png",
    "register-shop.webp",
    "offline.html",
    "illustrations/**",
  ],
  disable: process.env.NODE_ENV === "development",
});

export default withSerwist(nextConfig);
