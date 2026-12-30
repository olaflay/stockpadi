import { beforeAll, describe, expect, it, vi } from "vitest";

const mockAddEventListeners = vi.fn();
let capturedConfig: Record<string, unknown> | null = null;
const workerListeners = new Map<string, (event: Event) => void>();

vi.mock("serwist", () => {
  return {
    Serwist: class MockSerwist {
      constructor(config: Record<string, unknown>) {
        capturedConfig = config;
      }
      addEventListeners = mockAddEventListeners;
    },
    NetworkFirst: class MockNetworkFirst {
      constructor(public options: Record<string, unknown>) {}
    },
    CacheFirst: class MockCacheFirst {
      constructor(public options: Record<string, unknown>) {}
    },
    NetworkOnly: class MockNetworkOnly {
      constructor(public options: Record<string, unknown> = {}) {}
    },
    StaleWhileRevalidate: class MockStaleWhileRevalidate {
      constructor(public options: Record<string, unknown>) {}
    },
    ExpirationPlugin: class MockExpirationPlugin {
      constructor(public options: Record<string, unknown>) {}
    },
  };
});

vi.mock("@serwist/next/worker", () => ({
  defaultCache: [{ matcher: "mock-default-cache", handler: "mock-handler" }],
}));

describe("Service Worker configuration (sw.ts)", () => {
  beforeAll(async () => {
    vi.stubGlobal("self", {
      __SW_MANIFEST: ["/offline", "/favicon.ico"],
      registration: { scope: "https://example.com/" },
      addEventListener: vi.fn((type: string, listener: (event: Event) => void) => workerListeners.set(type, listener)),
    });

    // Import sw once to capture initialization
    await import("../sw");
  });

  it("configures Serwist with precache, navigation preload, and lifecycle flags", () => {
    expect(capturedConfig).toBeDefined();
    expect(capturedConfig?.skipWaiting).toBe(false);
    expect(capturedConfig?.clientsClaim).toBe(false);
    expect(capturedConfig?.navigationPreload).toBe(true);
    expect(capturedConfig?.precacheEntries).toEqual(["/offline", "/favicon.ico"]);
    expect(capturedConfig?.precacheOptions).toMatchObject({ cacheName: "stockpadi-precache-local" });
    expect(mockAddEventListeners).toHaveBeenCalledOnce();
  });

  it("registers navigation caching strategy with 0.8-second network timeout", () => {
    const runtimeCaching = capturedConfig?.runtimeCaching as Array<{
      matcher: (options: { request: Request; sameOrigin: boolean }) => boolean;
      handler: { options: { cacheName: string; networkTimeoutSeconds: number } };
    }>;

    expect(runtimeCaching).toBeDefined();
    const navRule = runtimeCaching.find((rule) => rule.handler.options.cacheName === "stockpadi-navigation-local");
    expect(navRule).toBeDefined();
    if (!navRule) throw new Error("Navigation cache rule was not configured");
    expect(navRule.handler.options.cacheName).toBe("stockpadi-navigation-local");
    expect(navRule.handler.options.networkTimeoutSeconds).toBe(0.8);

    // Test matcher behavior: sameOrigin navigation
    const sameOriginNavReq = new Request("https://example.com/pos", {
      headers: { accept: "text/html,application/xhtml+xml" },
    });
    expect(navRule.matcher({ request: sameOriginNavReq, sameOrigin: true })).toBe(true);

    // Test matcher behavior: cross-origin is ignored
    expect(navRule.matcher({ request: sameOriginNavReq, sameOrigin: false })).toBe(false);

    // Test matcher behavior: same-origin non-html
    const sameOriginImgReq = new Request("https://example.com/logo.png", {
      headers: { accept: "image/png" },
    });
    expect(navRule.matcher({ request: sameOriginImgReq, sameOrigin: true })).toBe(false);
  });

  it("configures offline document fallback to the precached static document", () => {
    const fallbacks = capturedConfig?.fallbacks as {
      entries: Array<{
        url: string;
        matcher: (options: { request: { destination: string } }) => boolean;
      }>;
    };

    expect(fallbacks).toBeDefined();
    expect(fallbacks.entries).toHaveLength(1);
    const entry = fallbacks.entries[0];
    expect(entry.url).toBe("/offline.html");
    expect(entry.matcher({ request: { destination: "document" } })).toBe(true);
    expect(entry.matcher({ request: { destination: "image" } })).toBe(false);
  });

  it("warms requested offline documents from the active worker", async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("caches", {
      open: vi.fn().mockResolvedValue({ put }),
      keys: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue(true),
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>cached</html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    })));
    const waitUntil = vi.fn((promise: Promise<unknown>) => promise);
    const message = workerListeners.get("message");
    expect(message).toBeDefined();

    message?.({
      data: { type: "CACHE_OFFLINE_ROUTES", routes: ["/dashboard", "/pos", "https://evil.example"] },
      waitUntil,
    } as unknown as Event);
    expect(waitUntil).toHaveBeenCalledOnce();
    await waitUntil.mock.results[0]?.value;

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenCalledWith("/dashboard", expect.any(Response));
    expect(put).toHaveBeenCalledWith("/pos", expect.any(Response));
  });

  it("retains one prior shell generation and removes older runtime caches during activation", async () => {
    const deleted: string[] = [];
    vi.stubGlobal("caches", {
      keys: vi.fn().mockResolvedValue([
        "stockpadi-navigation-local",
        "stockpadi-navigation-older-build",
        "stockpadi-navigation-old-build",
        "stockpadi-static-local",
        "stockpadi-static-older-build",
        "stockpadi-static-old-build",
        "stockpadi-precache-local",
        "stockpadi-precache-older-build",
        "stockpadi-precache-old-build",
        "serwist-precache-v2-https://example.com/",
        "other-cache",
      ]),
      delete: vi.fn().mockImplementation(async (key: string) => {
        deleted.push(key);
        return true;
      }),
    });
    const waitUntil = vi.fn((promise: Promise<unknown>) => promise);
    const activate = workerListeners.get("activate");
    expect(activate).toBeDefined();

    activate?.({ waitUntil } as unknown as Event);
    await waitUntil.mock.results[0]?.value;

    expect(deleted).toEqual([
      "stockpadi-navigation-older-build",
      "stockpadi-static-older-build",
      "stockpadi-precache-older-build",
      "serwist-precache-v2-https://example.com/",
    ]);
  });
});
