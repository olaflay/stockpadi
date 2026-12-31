"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

export function stripQueryParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return rawUrl.split(/[?#]/)[0] ?? rawUrl;
  }
}

/**
 * Mounts free Vercel Web Analytics and Speed Insights on Vercel deployments,
 * stripping query parameters so tokens or filter terms never leave the browser.
 */
export function VercelObservability() {
  return (
    <>
      <Analytics
        beforeSend={(event) => ({
          ...event,
          url: stripQueryParams(event.url),
        })}
      />
      <SpeedInsights
        beforeSend={(event) => ({
          ...event,
          url: stripQueryParams(event.url),
        })}
      />
    </>
  );
}
