"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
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
}: {
  actions: ExpandableAction[];
  label: string;
  id: string;
  autoHideOnScroll?: boolean;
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
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`fixed bottom-[calc(80px+env(safe-area-inset-bottom))] right-5 z-[var(--z-fab)] flex flex-col items-end gap-2 transition-[transform,opacity] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] motion-reduce:transition-none sm:right-6 ${autoHideOnScroll && !visible ? "translate-y-4 opacity-0 pointer-events-none" : "translate-y-0 opacity-100"}`} aria-hidden={autoHideOnScroll && !visible}>
      <div
        id={id}
        aria-hidden={!open}
        className={`flex flex-col items-end gap-2 ${open ? "" : "pointer-events-none"}`}
      >
        {actions.map((action, index) => {
          const Icon = action.icon;
          const classes = `flex min-h-[var(--touch-target-min)] items-center gap-3 rounded-full bg-surface-container-high px-4 text-sm font-medium text-on-surface shadow-[var(--shadow-elevation-2)] transition-[opacity,transform,background-color] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] hover:bg-surface-container-highest motion-reduce:transition-none ${open ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`;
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
        aria-expanded={open}
        aria-controls={id}
        tabIndex={autoHideOnScroll && !visible ? -1 : undefined}
        onClick={() => setOpen((current) => !current)}
        className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-control)] bg-brand-accent text-brand-accent-contrast shadow-[var(--shadow-elevation-2)] transition-[transform,box-shadow] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] hover:shadow-[var(--shadow-elevation-3)] active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 sm:h-14 sm:w-14"
      >
        <span className={`transition-transform duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] motion-reduce:transition-none ${open ? "rotate-90" : "rotate-0"}`}>
          {open ? <X size={20} aria-hidden /> : <Plus size={22} aria-hidden />}
        </span>
      </RippleButton>
    </div>
  );
}
