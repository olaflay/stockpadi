import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("Next.js routing, caching, and crawl headers", () => {
  it("disables X-Powered-By and sets static client router staleTime without caching dynamic routes", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(nextConfig.experimental?.staleTimes).toEqual({
      dynamic: 0,
      static: 300,
    });
  });

  it("rewrites /favicon.ico before /api/:path*", async () => {
    const rewrites = await nextConfig.rewrites?.();
    expect(Array.isArray(rewrites)).toBe(true);
    const rules = rewrites as Array<{ source: string; destination: string }>;
    const faviconIndex = rules.findIndex((rule) => rule.source === "/favicon.ico");
    const apiIndex = rules.findIndex((rule) => rule.source === "/api/:path*");
    expect(faviconIndex).toBeGreaterThanOrEqual(0);
    expect(rules[faviconIndex]?.destination).toBe("/icon.svg");
    expect(apiIndex).toBeGreaterThan(faviconIndex);
  });

  it("defines non-conflicting permanent redirects for common entry aliases", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const bySource = new Map(redirects.map((rule) => [rule.source, rule]));

    expect(bySource.get("/home")).toMatchObject({ destination: "/dashboard", permanent: true });
    expect(bySource.get("/signin")).toMatchObject({ destination: "/login", permanent: true });
    expect(bySource.get("/signup")).toMatchObject({ destination: "/register", permanent: true });
    expect(bySource.get("/sell")).toMatchObject({ destination: "/pos", permanent: true });
    expect(bySource.get("/inventory")).toMatchObject({ destination: "/products", permanent: true });
    expect(bySource.get("/debtors")).toMatchObject({ destination: "/contacts", permanent: true });

    const blockedSources = new Set([
      "/",
      "/dashboard",
      "/login",
      "/register",
      "/pos",
      "/products",
      "/contacts",
      "/business",
      "/work",
      "/sw.js",
    ]);
    for (const rule of redirects) {
      expect(blockedSources.has(rule.source)).toBe(false);
    }
  });

  it("keeps /sw.js and /api/environment uncached while caching static media and blocking private indexing", async () => {
    const headers = (await nextConfig.headers?.()) ?? [];
    const headersFor = (source: string) =>
      headers.find((entry) => entry.source === source)?.headers ?? [];

    expect(headersFor("/sw.js")).toEqual(
      expect.arrayContaining([
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "CDN-Cache-Control", value: "no-store" },
        { key: "Vercel-CDN-Cache-Control", value: "no-store" },
      ]),
    );
    expect(headersFor("/api/environment")).toEqual(
      expect.arrayContaining([
        { key: "Cache-Control", value: "no-store, max-age=0" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ]),
    );
    expect(headersFor("/illustrations/:path*")).toEqual(
      expect.arrayContaining([
        { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
      ]),
    );
    expect(headersFor("/dashboard")).toEqual(
      expect.arrayContaining([
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ]),
    );
    expect(headersFor("/").some((h) => h.key === "X-Robots-Tag")).toBe(false);
    expect(headersFor("/login").some((h) => h.key === "X-Robots-Tag")).toBe(false);
    expect(headersFor("/register").some((h) => h.key === "X-Robots-Tag")).toBe(false);
  });
});
