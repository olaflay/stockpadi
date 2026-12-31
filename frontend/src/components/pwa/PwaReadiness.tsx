"use client";

import { useEffect } from "react";
import { ensureStoragePersistence } from "@/lib/storage-persistence";

declare global {
  interface Window {
    __stockpadiInstallPrompt?: Event | null;
  }
}

/** Requests durable storage without doing network work during PWA startup.
 *
 * Also captures early `beforeinstallprompt` events when booting on public routes
 * so lazy-loaded install UI in the authenticated shell can still present them.
 *
 * The service worker caches a route when it is actually visited. Warming every
 * route here caused a newly-installed standalone PWA to start 12 RSC prefetches
 * and 12 HTML requests at once, which is unnecessarily expensive on low-memory
 * Android tablets and can terminate the browser renderer before the first
 * screen is usable.
 */
export function PwaReadiness() {
  useEffect(() => {
    void ensureStoragePersistence().catch(() => false);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      window.__stockpadiInstallPrompt = event;
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  return null;
}
