"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { acquireOverlayScrollLock } from "@/components/ui/overlay-scroll-lock";
import { useSheetDrag } from "@/components/ui/use-sheet-drag";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ImportProductsFlow } from "@/features/inventory/components/ImportProductsFlow";

export interface ImportProductsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: (count: number) => void;
}

/**
 * Adaptive Import Products modal:
 * - Mobile & tablet (<1200px): clean bottom sheet modal with swipe-to-dismiss.
 * - Desktop / laptop (>=1200px): right-edge sidebar modal.
 */
export function ImportProductsModal({
  isOpen,
  onClose,
  onImported,
}: ImportProductsModalProps) {
  const titleId = useId();
  const [isBusy, setIsBusy] = useState(false);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(isBusy);
  const isSidebarViewport = useMediaQuery("(min-width: 1200px)");

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    busyRef.current = isBusy;
  }, [isBusy]);

  const handleClose = useCallback(() => {
    if (busyRef.current) return;
    onCloseRef.current();
  }, []);

  const { sheetRef: modalRef, scrimRef, dragProps, resetDragPosition } = useSheetDrag({
    enabled: isOpen && !isSidebarViewport && !isBusy,
    maxWidthPx: 1200,
    onDismiss: handleClose,
  });

  useEffect(() => {
    if (!isOpen) return;

    triggerElementRef.current = document.activeElement as HTMLElement | null;
    resetDragPosition();

    const focusTimer = window.setTimeout(() => {
      modalRef.current?.focus({ preventScroll: true });
    }, 60);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!busyRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !modalRef.current) return;
      const focusable = modalRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) {
        event.preventDefault();
        modalRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (document.activeElement === modalRef.current || !modalRef.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      if (triggerElementRef.current?.isConnected) {
        triggerElementRef.current.focus();
      }
    };
  }, [isOpen, modalRef, resetDragPosition]);

  useEffect(() => {
    if (!isOpen) return;
    return acquireOverlayScrollLock();
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={scrimRef}
      data-modal-container
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
      role="presentation"
      className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center bg-[var(--color-scrim)] p-0 animate-modal-scrim-in min-[1200px]:items-stretch min-[1200px]:justify-end"
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-import-modal-layout={isSidebarViewport ? "sidebar" : "bottom"}
        tabIndex={-1}
        className="animate-adaptive-import-modal flex max-h-[90dvh] min-h-0 w-full max-w-xl flex-col overflow-hidden rounded-t-[var(--radius-focus-block)] bg-surface-container-low text-on-surface shadow-[var(--elevation-4)] focus:outline-none min-[1200px]:h-dvh min-[1200px]:max-h-dvh min-[1200px]:max-w-[27.5rem] min-[1200px]:rounded-none min-[1200px]:rounded-l-[var(--radius-focus-block)] min-[1200px]:border-l min-[1200px]:border-outline-variant/30"
      >
        <div
          data-sheet-drag-handle
          className="flex h-7 shrink-0 cursor-grab touch-none select-none items-center justify-center overscroll-none active:cursor-grabbing min-[1200px]:hidden"
          aria-hidden="true"
          {...dragProps}
        >
          <div className="h-1 w-8 rounded-full bg-on-surface-muted/45 transition-colors duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] active:bg-on-surface-muted/70" />
        </div>

        <header
          className="flex min-h-12 shrink-0 touch-none select-none items-center justify-between gap-3 border-b border-outline-variant/25 px-5 py-2.5 min-[1200px]:touch-auto min-[1200px]:py-3.5"
          {...dragProps}
        >
          <h2 id={titleId} className="min-w-0 flex-1 text-[length:var(--font-size-title)] font-semibold tracking-tight text-on-surface">
            Import products
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            aria-label="Close import products"
            className="group flex size-touch-target shrink-0 items-center justify-center rounded-full bg-transparent text-on-surface-muted focus:outline-none disabled:opacity-40"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container-high transition-[background-color,color,transform] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] group-hover:bg-surface-container-highest group-hover:text-on-surface group-focus-visible:ring-2 group-focus-visible:ring-brand-accent group-active:scale-90">
              <X size={16} aria-hidden />
            </span>
          </button>
        </header>

        <ImportProductsFlow
          variant="modal"
          onBusyChange={setIsBusy}
          onSuccess={(count) => {
            setIsBusy(false);
            onClose();
            onImported?.(count);
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
