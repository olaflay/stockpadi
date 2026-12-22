"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type NavRailSide = "start" | "end";

export const NAV_SIDE_STORAGE_KEY = "stockpadi-nav-side";
export const DEFAULT_NAV_SIDE: NavRailSide = "start";

interface NavLayoutContextValue {
  navRailSide: NavRailSide;
  setNavRailSide: (side: NavRailSide) => void;
}

const NavLayoutContext = createContext<NavLayoutContextValue | null>(null);

function readStoredNavSide(): NavRailSide {
  if (typeof window === "undefined") return DEFAULT_NAV_SIDE;
  try {
    const raw = window.localStorage.getItem(NAV_SIDE_STORAGE_KEY);
    return raw === "end" ? "end" : "start";
  } catch {
    return DEFAULT_NAV_SIDE;
  }
}

export function NavLayoutProvider({ children }: { children: React.ReactNode }) {
  const [navRailSide, setNavRailSideState] = useState<NavRailSide>(DEFAULT_NAV_SIDE);

  useEffect(() => {
    const stored = readStoredNavSide();
    document.documentElement.dataset.navSide = stored;
    if (stored !== DEFAULT_NAV_SIDE) {
      queueMicrotask(() => setNavRailSideState(stored));
    }
  }, []);

  const setNavRailSide = useCallback((side: NavRailSide) => {
    setNavRailSideState(side);
    document.documentElement.dataset.navSide = side;
    try {
      window.localStorage.setItem(NAV_SIDE_STORAGE_KEY, side);
    } catch {
      // Storage may be unavailable in restricted contexts; in-memory state still applies.
    }
  }, []);

  const value = useMemo(() => ({ navRailSide, setNavRailSide }), [navRailSide, setNavRailSide]);
  return <NavLayoutContext.Provider value={value}>{children}</NavLayoutContext.Provider>;
}

export function useNavLayout(): NavLayoutContextValue {
  const ctx = useContext(NavLayoutContext);
  if (!ctx) {
    return {
      navRailSide: DEFAULT_NAV_SIDE,
      setNavRailSide: () => {},
    };
  }
  return ctx;
}
