"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Plus, X, type LucideIcon } from "lucide-react";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";

export interface ExpandableAction {
  label: string;
  icon: LucideIcon;
  href?: string;
  onSelect?: () => void;
}

/** One compact FAB that expands into a short, reachable list of related actions. */
export function ExpandableActionMenu({
  actions,
  label,
  id,
  autoHideOnScroll = false,
  triggerIcon: TriggerIcon = Plus,
  singleAction = false,
}: {
  actions: ExpandableAction[];
  label: string;
  id: string;
  autoHideOnScroll?: boolean;
  triggerIcon?: LucideIcon;
  singleAction?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoHideOnScroll) return;
    const scrollRegion = document.querySelector("main.overflow-y-auto");
    if (!scrollRegion) return;
    let previous = scrollRegion.scrollTop;
    const onScroll = () => {
      const current = scrollRegion.scrollTop;
      const distance = current - previous;
      if (Math.abs(distance) >= 6) {
        const nextVisible = current < 80 || distance < 0;
        setVisible(nextVisible);
        if (!nextVisible) setOpen(false);
        previous = current;
      }
    };
    scrollRegion.addEventListener("scroll", onScroll, { passive: true });
    return () => scrollRegion.removeEventListener("scroll", onScroll);
  }, [autoHideOnScroll]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "Tab") {
        const items = rootRef.current?.querySelectorAll<HTMLElement>('a[tabindex="0"],button:not([tabindex="-1"])');
        if (!items?.length) return;
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const main = document.querySelector("main");
    main?.setAttribute("inert", "");
    rootRef.current?.querySelector<HTMLElement>("a,button")?.focus();
    return () => { main?.removeAttribute("inert"); previous?.focus(); };
  }, [open]);

  if (typeof document === "undefined") return null;
  return createPortal(<>
    {open && <button aria-label="Close product actions" tabIndex={-1} onClick={() => setOpen(false)} className="fixed inset-0 z-[var(--z-fab)] bg-black/20 backdrop-blur-[var(--overlay-blur)] animate-modal-scrim-in" />}
    <div ref={rootRef} className={`fixed bottom-[calc(var(--shell-nav-bottom)+var(--shell-safe-bottom)+var(--fab-offset-bottom))] right-[calc(var(--shell-nav-end)+var(--shell-safe-right)+1rem)] z-[var(--z-fab)] pointer-events-none flex flex-col items-end gap-2 transition-[transform,opacity] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] motion-reduce:transition-none sm:right-[calc(var(--shell-nav-end)+var(--shell-safe-right)+1.5rem)] ${autoHideOnScroll && !visible ? "translate-y-4 opacity-0 pointer-events-none" : "translate-y-0 opacity-100"}`} aria-hidden={autoHideOnScroll && !visible}>
      <div
        id={id}
        aria-hidden={!open}
        className={`flex flex-col items-end gap-2 ${open ? "pointer-events-auto" : "hidden pointer-events-none"}`}
      >
        {actions.map((action, index) => {
          const Icon = action.icon;
          const classes = `flex min-h-[var(--touch-target-min)] items-center gap-3 rounded-full bg-[var(--color-action-secondary)] px-5 text-sm font-medium text-[var(--color-on-action-secondary)] shadow-[var(--shadow-elevation-2)] transition-[opacity,transform,background-color] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] hover:bg-surface-container-highest motion-reduce:transition-none ${open ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`;
          const style = { transitionDelay: open ? `${index * 20}ms` : "0ms" } satisfies CSSProperties;
          return action.href ? (
            <RippleLink key={action.label} href={action.href} onClick={() => setOpen(false)} aria-hidden={!open} tabIndex={open ? 0 : -1} style={style} className={classes}>
              <Icon size={18} aria-hidden />
              <span>{action.label}</span>
            </RippleLink>
          ) : (
            <RippleButton key={action.label} type="button" onClick={() => { setOpen(false); action.onSelect?.(); }} aria-hidden={!open} tabIndex={open ? 0 : -1} style={style} className={classes}>
              <Icon size={18} aria-hidden />
              <span>{action.label}</span>
            </RippleButton>
          );
        })}
      </div>
      <RippleButton
        type="button"
        aria-label={open ? "Close actions" : label}
        aria-expanded={singleAction ? undefined : open}
        aria-controls={singleAction ? undefined : id}
        tabIndex={autoHideOnScroll && !visible ? -1 : undefined}
        onClick={() => singleAction ? actions[0]?.onSelect?.() : setOpen((current) => !current)}
        className="pointer-events-auto flex h-[var(--fab-size)] w-[var(--fab-size)] items-center justify-center rounded-[var(--radius-action)] bg-[var(--color-action-secondary)] text-[var(--color-on-action-secondary)] shadow-[var(--shadow-elevation-3)] transition-[transform,box-shadow] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] hover:shadow-[var(--shadow-elevation-4)] active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2"
      >
        <span className={`transition-transform duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] motion-reduce:transition-none ${open ? "rotate-90" : "rotate-0"}`}>
          {open ? <X size={24} strokeWidth={2.2} aria-hidden /> : <TriggerIcon size={28} strokeWidth={2.2} aria-hidden />}
        </span>
      </RippleButton>
    </div>
  </>, document.body);
}
