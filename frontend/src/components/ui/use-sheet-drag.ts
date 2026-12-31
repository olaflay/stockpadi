"use client";

import { useCallback, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";

interface UseSheetDragOptions {
  enabled: boolean;
  onDismiss: () => void;
  /** Viewport width ceiling (px) under which vertical drag-to-dismiss applies. */
  maxWidthPx?: number;
}

interface SheetDragResult {
  sheetRef: RefObject<HTMLDivElement | null>;
  scrimRef: RefObject<HTMLDivElement | null>;
  dragProps: {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
  };
  resetDragPosition: () => void;
}

// Tuned to match native iOS/Vaul sheet feel: easy flick to dismiss,
// rubber-band resistance above rest, zero hovering on release.
const DISMISS_DISTANCE_RATIO = 0.26;
const DISMISS_VELOCITY_PX_PER_MS = 0.42;
const MIN_FLICK_DISTANCE_PX = 20;
const MAX_UPWARD_RESISTANCE_PX = 28;
const SHEET_SETTLE_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const SNAP_BACK_DURATION_MS = 280;

/** Responsive, momentum-preserving swipe-to-dismiss gesture for mobile bottom sheets. */
export function useSheetDrag({ enabled, onDismiss, maxWidthPx = 640 }: UseSheetDragOptions): SheetDragResult {
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const activePointerRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);
  const deltaYRef = useRef(0);
  const animationFrameRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const cancelPendingTimers = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const resetDragPosition = useCallback(() => {
    cancelPendingTimers();
    const sheet = sheetRef.current;
    if (sheet) {
      sheet.style.animation = "";
      sheet.style.transition = "";
      sheet.style.transform = "";
      sheet.style.opacity = "";
    }
    const scrim = scrimRef.current;
    if (scrim) {
      scrim.style.animation = "";
      scrim.style.transition = "";
      scrim.style.opacity = "";
    }
    activePointerRef.current = null;
    deltaYRef.current = 0;
    velocityRef.current = 0;
  }, [cancelPendingTimers]);

  useEffect(() => cancelPendingTimers, [cancelPendingTimers]);

  const canDrag = () => enabled && typeof window !== "undefined" && window.innerWidth < maxWidthPx;

  const snapBack = () => {
    cancelPendingTimers();
    const sheet = sheetRef.current;
    if (sheet) {
      sheet.style.transition = `transform ${SNAP_BACK_DURATION_MS}ms ${SHEET_SETTLE_EASING}`;
      sheet.style.transform = "translate3d(0, 0, 0)";
    }
    if (scrimRef.current) {
      scrimRef.current.style.transition = `opacity ${SNAP_BACK_DURATION_MS}ms ${SHEET_SETTLE_EASING}`;
      scrimRef.current.style.opacity = "1";
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      if (sheetRef.current) sheetRef.current.style.transition = "";
      if (scrimRef.current) scrimRef.current.style.transition = "";
    }, SNAP_BACK_DURATION_MS + 20);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!canDrag() || !sheetRef.current) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select")) return;

    cancelPendingTimers();
    const now = performance.now();
    activePointerRef.current = event.pointerId;
    startYRef.current = event.clientY;
    lastYRef.current = event.clientY;
    lastTimeRef.current = now;
    velocityRef.current = 0;
    deltaYRef.current = 0;

    // Disable entrance animation and CSS transition synchronously so frame 0 tracks 1:1.
    sheetRef.current.style.animation = "none";
    sheetRef.current.style.transition = "none";
    if (scrimRef.current) {
      scrimRef.current.style.animation = "none";
      scrimRef.current.style.transition = "none";
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);

    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (activePointerRef.current !== event.pointerId || !sheetRef.current) return;
    const now = performance.now();
    const rawDelta = event.clientY - startYRef.current;
    const dt = Math.max(1, now - lastTimeRef.current);
    const instantVelocity = (event.clientY - lastYRef.current) / dt;
    // Blend recent samples so a quick flick at release dominates over earlier slow movement.
    velocityRef.current = velocityRef.current * 0.3 + instantVelocity * 0.7;
    lastYRef.current = event.clientY;
    lastTimeRef.current = now;

    // Smooth Vaul-style rubber-band resistance when pulling upward past rest.
    const offset = rawDelta >= 0
      ? rawDelta
      : Math.max(-MAX_UPWARD_RESISTANCE_PX, rawDelta / (1 + Math.abs(rawDelta) / 90));
    deltaYRef.current = rawDelta;

    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = null;
      const sheet = sheetRef.current;
      if (!sheet || activePointerRef.current !== event.pointerId) return;
      const height = Math.max(1, sheet.getBoundingClientRect().height);
      const progress = Math.max(0, Math.min(rawDelta / height, 1));
      sheet.style.transform = `translate3d(0, ${offset}px, 0)`;
      if (scrimRef.current) {
        scrimRef.current.style.opacity = `${1 - progress * 0.9}`;
      }
    });
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (activePointerRef.current !== event.pointerId || !sheetRef.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    activePointerRef.current = null;
    // Cancel any queued pointermove frame so it can never overwrite the release transition
    // and leave the sheet hanging mid-screen.
    cancelPendingTimers();

    const sheet = sheetRef.current;
    const delta = deltaYRef.current;
    const velocity = velocityRef.current;
    const height = Math.max(1, sheet.getBoundingClientRect().height);
    const shouldDismiss =
      delta >= height * DISMISS_DISTANCE_RATIO ||
      (delta >= MIN_FLICK_DISTANCE_PX && velocity >= DISMISS_VELOCITY_PX_PER_MS);
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    deltaYRef.current = 0;
    velocityRef.current = 0;

    if (shouldDismiss) {
      if (reduceMotion) {
        onDismissRef.current();
        return;
      }
      // Scale exit duration with remaining distance and release momentum (170ms to 250ms).
      const remainingPx = Math.max(1, height - Math.max(0, delta));
      const effectiveSpeed = Math.max(1.2, velocity);
      const durationMs = Math.max(170, Math.min(250, Math.round(remainingPx / effectiveSpeed)));

      // Momentum-preserving decelerate curve: moves immediately at release, lands cleanly off-screen.
      sheet.style.transition = `transform ${durationMs}ms ${SHEET_SETTLE_EASING}`;
      sheet.style.transform = "translate3d(0, 100%, 0)";
      if (scrimRef.current) {
        scrimRef.current.style.transition = `opacity ${durationMs}ms ${SHEET_SETTLE_EASING}`;
        scrimRef.current.style.opacity = "0";
      }
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        onDismissRef.current();
      }, durationMs);
      return;
    }

    if (reduceMotion) {
      resetDragPosition();
      return;
    }
    snapBack();
  };

  const cancelDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (activePointerRef.current !== event.pointerId || !sheetRef.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    activePointerRef.current = null;
    deltaYRef.current = 0;
    velocityRef.current = 0;
    snapBack();
  };

  return {
    sheetRef,
    scrimRef,
    dragProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: cancelDrag,
    },
    resetDragPosition,
  };
}
