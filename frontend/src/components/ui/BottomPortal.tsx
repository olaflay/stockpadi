"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

let bottomPortalElement: HTMLElement | null = null;
const listeners = new Set<() => void>();

/** Registers AppShell's bottom overlay mount target without triggering cascading effect renders. */
export function setBottomPortalElement(element: HTMLElement | null): void {
  if (bottomPortalElement === element) return;
  bottomPortalElement = element;
  for (const notify of listeners) notify();
}

function subscribeBottomPortal(callback: () => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function getBottomPortalSnapshot(): HTMLElement | null {
  return bottomPortalElement;
}

function getServerBottomPortalSnapshot(): HTMLElement | null {
  return null;
}

/**
 * Portals floating bottom controls out of scrolling/animated route wrappers into
 * AppShell's persistent overlay slot so CSS page transitions never trap `position: fixed`.
 * Falls back inline when rendered standalone outside AppShell (e.g. unit tests).
 */
export function BottomPortal({ children }: { children: ReactNode }) {
  const target = useSyncExternalStore(
    subscribeBottomPortal,
    getBottomPortalSnapshot,
    getServerBottomPortalSnapshot,
  );
  return target ? createPortal(children, target) : <>{children}</>;
}

/**
 * Standardized fixed bottom action bar for standalone forms and detail views.
 * Automatically aligns inside tablet/desktop nav rails and lifts cleanly above
 * mobile bottom navigation without double-counting safe-area insets.
 */
export function BottomActionBar({
  children,
  className = "",
  maxWidthClass = "max-w-xl md:max-w-2xl",
  testId,
}: {
  children: ReactNode;
  className?: string;
  maxWidthClass?: string;
  testId?: string;
}) {
  return (
    <BottomPortal>
      <div
        data-bottom-action-bar=""
        data-testid={testId}
        className={`app-bottom-action-bar fixed z-[35] cta-scrim-container transition-opacity duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] ${className}`.trim()}
      >
        <div className={`mx-auto w-full px-4 sm:px-6 ${maxWidthClass}`}>{children}</div>
      </div>
    </BottomPortal>
  );
}
