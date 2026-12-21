"use client";

import { usePathname } from "next/navigation";

/**
 * Simple opacity-only crossfade wrapper for route transitions inside persistent app shells.
 */
export function PageCrossfade({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div key={pathname} className="flex min-h-0 flex-1 flex-col animate-page-crossfade">
      {children}
    </div>
  );
}
