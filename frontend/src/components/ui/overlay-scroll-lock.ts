let activeLocks = 0;
let previousOverflow = "";
let scrollRegions: Array<{ element: HTMLElement; overflow: string }> = [];

/** Reference-counted lock so closing one overlay cannot unlock another. */
export function acquireOverlayScrollLock(): () => void {
  if (typeof document === "undefined") return () => undefined;
  if (activeLocks === 0) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    scrollRegions = Array.from(document.querySelectorAll<HTMLElement>("main")).map((element) => ({ element, overflow: element.style.overflowY }));
    for (const { element } of scrollRegions) element.style.overflowY = "hidden";
  }
  activeLocks += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLocks = Math.max(0, activeLocks - 1);
    if (activeLocks === 0) {
      document.body.style.overflow = previousOverflow;
      previousOverflow = "";
      for (const { element, overflow } of scrollRegions) element.style.overflowY = overflow;
      scrollRegions = [];
    }
  };
}
