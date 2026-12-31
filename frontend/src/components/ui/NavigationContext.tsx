"use client";

import React, { createContext, useContext, useState, useMemo } from "react";
import { usePathname } from "next/navigation";
import { useKeyboardOpen } from "@/hooks/use-keyboard-open";
import { isDelicateFormRoute } from "@/components/ui/navigation-registry";

interface NavigationContextType {
  isNavVisible: boolean;
  isKeyboardVisible: boolean;
  isSearchActive: boolean;
  setSearchActive: (active: boolean) => void;
  setOverrideHidden: (hidden: boolean) => void;
}

const NavigationContext = createContext<NavigationContextType>({
  isNavVisible: true,
  isKeyboardVisible: false,
  isSearchActive: false,
  setSearchActive: () => {},
  setOverrideHidden: () => {},
});

/**
 * Navigation stays hidden on dedicated form creation/edit flows and transactional
 * wizards so bottom action bars own the bottom thumb zone without colliding with nav.
 */
export function isNavAllowedOnRoute(pathname: string): boolean {
  if (!pathname) return false;
  return !isDelicateFormRoute(pathname);
}

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [prevPathname, setPrevPathname] = useState(pathname);
  const isKeyboardVisible = useKeyboardOpen();
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [overrideHidden, setOverrideHidden] = useState(false);

  // Route changes reset search & override state during render (React 19 pattern)
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setIsSearchActive(false);
    setOverrideHidden(false);
  }

  const isPrimaryRoute = useMemo(() => {
    return isNavAllowedOnRoute(pathname);
  }, [pathname]);

  const isNavVisible = useMemo(() => {
    if (!isPrimaryRoute) return false;
    if (isKeyboardVisible) return false;
    if (isSearchActive) return false;
    if (overrideHidden) return false;
    return true;
  }, [isPrimaryRoute, isKeyboardVisible, isSearchActive, overrideHidden]);

  const value = useMemo(
    () => ({
      isNavVisible,
      isKeyboardVisible,
      isSearchActive,
      setSearchActive: setIsSearchActive,
      setOverrideHidden,
    }),
    [isNavVisible, isKeyboardVisible, isSearchActive]
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export function useNavigation() {
  return useContext(NavigationContext);
}
