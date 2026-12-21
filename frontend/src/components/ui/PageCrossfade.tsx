"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Simple opacity-only crossfade wrapper for route transitions inside persistent app shells.
 */
export function PageCrossfade({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scrollRegion = contentRef.current?.closest("main");
    if (scrollRegion) scrollRegion.scrollTop = 0;
  }, [pathname]);

  return (
    <div ref={contentRef} key={pathname} className="flex shrink-0 flex-col animate-page-crossfade">
      {children}
    </div>
  );
}
