// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VercelObservability, stripQueryParams } from "./VercelObservability";

type HookFn = (event: { type: string; url: string }) => unknown;
const capturedHooks = new Map<"analytics" | "speedInsights", HookFn | undefined>();

vi.mock("@vercel/analytics/next", () => ({
  Analytics: ({ beforeSend }: { beforeSend?: HookFn }) => {
    capturedHooks.set("analytics", beforeSend);
    return null;
  },
}));

vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: ({ beforeSend }: { beforeSend?: HookFn }) => {
    capturedHooks.set("speedInsights", beforeSend);
    return null;
  },
}));

describe("VercelObservability", () => {
  it("strips sensitive query parameters and hashes from analytics URLs", () => {
    expect(stripQueryParams("https://shop.example/reset-password?token=secret&code=123#frag")).toBe(
      "https://shop.example/reset-password",
    );
    expect(stripQueryParams("/products?filter=low-stock#top")).toBe("/products");
  });

  it("wires query-stripping beforeSend hooks on Analytics and SpeedInsights", () => {
    capturedHooks.clear();
    render(<VercelObservability />);

    const analyticsHook = capturedHooks.get("analytics");
    const speedInsightsHook = capturedHooks.get("speedInsights");

    expect(analyticsHook?.({ type: "pageview", url: "https://shop.example/auth/callback?code=abc" })).toEqual({
      type: "pageview",
      url: "https://shop.example/auth/callback",
    });
    expect(speedInsightsHook?.({ type: "vital", url: "https://shop.example/sales/123?share=1" })).toEqual({
      type: "vital",
      url: "https://shop.example/sales/123",
    });
  });
});
