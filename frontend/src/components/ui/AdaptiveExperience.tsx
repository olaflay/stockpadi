"use client";

import { useEffect } from "react";

type ConnectionLike = EventTarget & {
  effectiveType?: string;
  saveData?: boolean;
};

type NavigatorWithHints = Navigator & {
  connection?: ConnectionLike;
  deviceMemory?: number;
};

export function selectExperienceProfile({
  reduceMotion,
  saveData,
  effectiveType,
  deviceMemory,
  hardwareConcurrency,
  longTaskCount = 0,
}: {
  reduceMotion: boolean;
  saveData: boolean;
  effectiveType?: string;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  longTaskCount?: number;
}): "reduced" | "lean" | "full" {
  if (reduceMotion) return "reduced";
  if (
    saveData ||
    effectiveType === "slow-2g" ||
    effectiveType === "2g" ||
    (deviceMemory !== undefined && deviceMemory <= 2) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency <= 2) ||
    longTaskCount >= 3
  ) {
    return "lean";
  }
  return "full";
}

/**
 * Selects a presentation budget from transient browser signals. The profile is
 * deliberately not persisted and never changes feature availability.
 */
export function AdaptiveExperience() {
  useEffect(() => {
    const root = document.documentElement;
    const navigatorHints = navigator as NavigatorWithHints;
    const connection = navigatorHints.connection;
    const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let longTaskCount = 0;

    const applyProfile = () => {
      root.dataset.experience = selectExperienceProfile({
        reduceMotion: reduceMotionQuery.matches,
        saveData: connection?.saveData === true,
        effectiveType: connection?.effectiveType,
        deviceMemory: navigatorHints.deviceMemory,
        hardwareConcurrency: navigatorHints.hardwareConcurrency,
        longTaskCount,
      });
    };

    applyProfile();
    connection?.addEventListener("change", applyProfile);
    reduceMotionQuery.addEventListener("change", applyProfile);

    let observer: PerformanceObserver | undefined;
    if ("PerformanceObserver" in window) {
      try {
        observer = new PerformanceObserver((list) => {
          longTaskCount += list.getEntries().filter((entry) => entry.duration >= 50).length;
          if (longTaskCount >= 3) applyProfile();
        });
        observer.observe({ type: "longtask", buffered: true });
      } catch {
        // Long Tasks is not supported in every browser; static hints remain sufficient.
      }
    }

    return () => {
      connection?.removeEventListener("change", applyProfile);
      reduceMotionQuery.removeEventListener("change", applyProfile);
      observer?.disconnect();
      delete root.dataset.experience;
    };
  }, []);

  return null;
}
