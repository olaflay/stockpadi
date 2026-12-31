import type { MouseEvent } from "react";

export const OPEN_IMPORT_PRODUCTS_EVENT = "stockpadi:open-import-products";

/** Request opening the global Import products modal; returns true when a host handled it. */
export function openImportProductsModal(): boolean {
  if (typeof window === "undefined") return false;
  const event = new CustomEvent(OPEN_IMPORT_PRODUCTS_EVENT, { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Open the global modal on plain clicks while preserving modified-click link navigation and standalone fallbacks. */
export function handleImportProductsLinkClick(
  event: Pick<MouseEvent<HTMLAnchorElement>, "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "preventDefault">,
  onBeforeOpen?: () => void,
): void {
  onBeforeOpen?.();
  if (
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    openImportProductsModal()
  ) {
    event.preventDefault();
  }
}
