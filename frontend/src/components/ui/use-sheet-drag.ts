"use client";

import { useCallback, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";

interface UseSheetDragOptions {
  enabled: boolean;
  onDismiss: () => void;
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

const DISMISS_DISTANCE_RATIO = 0.3;
const DISMISS_VELOCITY_PX_PER_MS = 0.5;
const MIN_FLICK_DISTANCE_PX = 24;
const MAX_UPWARD_RESISTANCE_PX = 24;

/** Minimal, responsive swipe-to-dismiss gesture shared by mobile bottom sheets. */
export function useSheetDrag({ enabled, onDismiss }: UseSheetDragOptions): SheetDragResult {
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
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const resetDragPosition = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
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
  }, []);

  useEffect(() => () => {
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
  }, []);

  const canDrag = () => enabled && typeof window !== "undefined" && window.innerWidth < 640;

  const snapBack = () => {
    const sheet = sheetRef.current;
    if (sheet) {
      sheet.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
      sheet.style.transform = "translate3d(0, 0, 0)";
    }
    if (scrimRef.current) {
      scrimRef.current.style.transition = "opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)";
      scrimRef.current.style.opacity = "1";
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!canDrag() || !sheetRef.current) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select")) return;

    const now = performance.now();
    activePointerRef.current = event.pointerId;
    startYRef.current = event.clientY;
    lastYRef.current = event.clientY;
    lastTimeRef.current = now;
    velocityRef.current = 0;
    deltaYRef.current = 0;

    // Stop entrance animation before inline transforms so drag responds on frame 0.
    sheetRef.current.style.animation = "none";
    if (scrimRef.current) scrimRef.current.style.animation = "none";
    event.currentTarget.setPointerCapture?.(event.pointerId);

    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (activePointerRef.current !== event.pointerId || !sheetRef.current) return;
    const now = performance.now();
    const rawDelta = event.clientY - startYRef.current;
    const dt = Math.max(1, now - lastTimeRef.current);
    const instantVelocity = (event.clientY - lastYRef.current) / dt;
    // Blend recent samples so a quick flick at release beats earlier slow movement.
    velocityRef.current = velocityRef.current * 0.35 + instantVelocity * 0.65;
    lastYRef.current = event.clientY;
    lastTimeRef.current = now;

    // Subtle rubber-band resistance when dragging upward past the resting detent.
    const offset = rawDelta >= 0
      ? rawDelta
      : -Math.min(MAX_UPWARD_RESISTANCE_PX, Math.pow(-rawDelta, 0.55) * 1.4);
    deltaYRef.current = rawDelta;

    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = requestAnimationFrame(() => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      const height = Math.max(1, sheet.getBoundingClientRect().height);
      const progress = Math.max(0, Math.min(rawDelta / height, 1));
      sheet.style.transition = "none";
      sheet.style.transform = `translate3d(0, ${offset}px, 0)`;
      if (scrimRef.current) {
        scrimRef.current.style.transition = "none";
        scrimRef.current.style.opacity = `${1 - progress * 0.85}`;
      }
    });
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (activePointerRef.current !== event.pointerId || !sheetRef.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    activePointerRef.current = null;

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
      sheet.style.transition = "transform 200ms cubic-bezier(0.32, 0, 0.67, 0), opacity 200ms linear";
      sheet.style.transform = "translate3d(0, 100%, 0)";
      sheet.style.opacity = "0.96";
      if (scrimRef.current) {
        scrimRef.current.style.transition = "opacity 190ms linear";
        scrimRef.current.style.opacity = "0";
      }
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        onDismissRef.current();
      }, 200);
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
