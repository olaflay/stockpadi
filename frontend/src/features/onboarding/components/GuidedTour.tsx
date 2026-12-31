"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Compass,
  PackagePlus,
  Receipt,
  BookOpen,
  RefreshCw,
  X,
  ChevronRight,
} from "lucide-react";
import { db } from "@/lib/db";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { getBrandingConfig } from "@/config/branding";

export const TOUR_CHANGE_EVENT = "stockpadi-tour-change";
export const TOUR_REPLAY_PREFIX = "stockpadi.guided-tour.replay:";

export const TOUR_STEPS = [
  {
    title: "Add products & stock",
    targetName: "Products",
    body: "Add items with barcodes and opening stock so your till is ready.",
    href: "/products",
    icon: PackagePlus,
  },
  {
    title: "Make your first sale",
    targetName: "Sell",
    body: "Tap products, adjust quantities, and check out in seconds.",
    href: "/pos",
    icon: Receipt,
  },
  {
    title: "Track customer credit",
    targetName: "Customers",
    body: "Record who owes you and send WhatsApp reminders anytime.",
    href: "/customers",
    icon: BookOpen,
  },
  {
    title: "Offline-first sync",
    targetName: "Sync Health",
    body: "Everything works offline and uploads automatically when back online.",
    href: "/settings/sync-health",
    icon: RefreshCw,
  },
];

export function GuidedTour() {
  const user = useCurrentUser();
  const storageKey = `stockpadi.guided-tour.v2:${user.id}`;
  const replayKey = `${TOUR_REPLAY_PREFIX}${user.id}`;
  const tourStatus = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener(TOUR_CHANGE_EVENT, onStoreChange);
      return () => window.removeEventListener(TOUR_CHANGE_EVENT, onStoreChange);
    },
    () => {
      if (window.localStorage.getItem(replayKey) === "1") return "replay";
      return window.localStorage.getItem(storageKey) ?? "new";
    },
    () => "loading",
  );

  // Returning shops and workers who completed/dismissed the tour don't mount
  // the live product/sale Dexie observer on every screen load.
  if (tourStatus === "loading" || tourStatus === "complete") {
    return null;
  }

  return (
    <ActiveGuidedTour
      userAccountType={user.accountType}
      userBusinessId={user.businessId}
      storageKey={storageKey}
      replayKey={replayKey}
      tourStatus={tourStatus}
    />
  );
}

function ActiveGuidedTour({
  userAccountType,
  userBusinessId,
  storageKey,
  replayKey,
  tourStatus,
}: {
  userAccountType?: string;
  userBusinessId?: string;
  storageKey: string;
  replayKey: string;
  tourStatus: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [reopen, setReopen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const branding = getBrandingConfig();

  // Returning shops (any existing product or sale) and workers must never see the first-run tour on login.
  const isExistingShop = useLiveQuery(async () => {
    if (userAccountType === "WORKER") return true;
    if (!userBusinessId) return false;
    const [products, sales] = await Promise.all([
      db.products.where("businessId").equals(userBusinessId).count(),
      db.sales.where("businessId").equals(userBusinessId).count(),
    ]);
    return products > 0 || sales > 0;
  }, [userAccountType, userBusinessId]);

  useEffect(() => {
    if (tourStatus === "new" && isExistingShop === true) {
      window.localStorage.setItem(storageKey, "complete");
      window.dispatchEvent(new Event(TOUR_CHANGE_EVENT));
    }
  }, [tourStatus, isExistingShop, storageKey]);

  const open =
    !minimized &&
    (reopen ||
      tourStatus === "replay" ||
      (tourStatus === "new" && isExistingShop === false));
  const current = TOUR_STEPS[step] || TOUR_STEPS[0];
  const StepIcon = current.icon;
  const isOnTargetRoute = pathname === current.href;

  // Spotlight the actual nav link on screen so the user sees exactly what to press.
  useEffect(() => {
    if (!open) return;
    const selector = `nav a[href="${current.href}"]`;
    const matches = Array.from(document.querySelectorAll<HTMLElement>(selector));
    matches.forEach((el) => el.classList.add("tour-target-highlight"));
    return () => {
      matches.forEach((el) => el.classList.remove("tour-target-highlight"));
    };
  }, [open, current.href, pathname]);

  function finish() {
    window.localStorage.setItem(storageKey, "complete");
    window.localStorage.removeItem(replayKey);
    setReopen(false);
    setMinimized(false);
    window.dispatchEvent(new Event(TOUR_CHANGE_EVENT));
  }

  function minimize() {
    setReopen(false);
    setMinimized(true);
  }

  function startOrResume() {
    setMinimized(false);
    setReopen(true);
  }

  // Minimized pill at bottom-left so it never collides with bottom-right FABs.
  if (!open) {
    if (tourStatus === "loading" || tourStatus === "complete" || (tourStatus === "new" && isExistingShop !== false)) {
      return null;
    }

    return (
      <button
        type="button"
        onClick={startOrResume}
        className="fixed bottom-22 left-4 z-30 flex min-h-11 items-center gap-1.5 rounded-full bg-brand-container px-3.5 text-xs font-semibold text-on-brand-container transition-transform active:scale-95 sm:bottom-24"
        aria-label="Open guided tour"
      >
        <Compass size={15} aria-hidden />
        <span>Guide</span>
        <span className="rounded-full bg-on-brand-container/15 px-1.5 py-0.5 font-number text-[11px] tabular-nums">
          {step + 1}/{TOUR_STEPS.length}
        </span>
      </button>
    );
  }

  return (
    <>
      <div
        role="presentation"
        aria-hidden="true"
        onClick={minimize}
        className="fixed inset-0 z-40 bg-black/25 animate-modal-scrim-in"
      />

      <aside
        data-modal-container
        role="dialog"
        aria-modal="true"
        className="fixed inset-x-4 bottom-22 z-50 mx-auto max-w-md rounded-3xl bg-surface-container-high p-5 animate-sheet-up sm:bottom-24"
        style={{ boxShadow: "var(--elevation-3)" }}
        aria-label={`${branding.businessName} guided tour`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-container text-on-brand-container">
              <StepIcon size={18} aria-hidden />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                Step {step + 1} of {TOUR_STEPS.length}
              </p>
              <h2 className="text-base font-bold leading-tight text-on-surface">
                {current.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={minimize}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-container hover:text-on-surface"
            aria-label="Minimize tour"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-on-surface-muted">
          {current.body}
        </p>

        <div
          className="mt-4 flex items-center justify-center gap-1.5"
          aria-label={`Step ${step + 1} of ${TOUR_STEPS.length}`}
        >
          {TOUR_STEPS.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStep(i)}
              aria-label={`Go to step ${i + 1}`}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                i === step
                  ? "w-6 bg-brand-accent"
                  : i < step
                  ? "w-2 bg-brand-accent/45"
                  : "w-2 bg-outline-variant"
              }`}
            />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-outline-variant/25 pt-3">
          <button
            type="button"
            onClick={finish}
            className="min-h-10 rounded-full px-2 text-xs font-semibold text-on-surface-muted transition-colors hover:text-on-surface"
          >
            Skip
          </button>

          <div className="flex items-center gap-2">
            {!isOnTargetRoute && (
              <button
                type="button"
                onClick={() => router.push(current.href)}
                className="inline-flex min-h-10 items-center gap-1 rounded-full bg-surface-container px-3.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
              >
                <span>Open {current.targetName}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => (step === TOUR_STEPS.length - 1 ? finish() : setStep((v) => v + 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-full bg-brand-accent px-4 text-xs font-bold text-brand-accent-contrast transition-all hover:brightness-105 active:scale-95"
            >
              <span>{step === TOUR_STEPS.length - 1 ? "Done" : "Next"}</span>
              {step < TOUR_STEPS.length - 1 && <ChevronRight size={14} aria-hidden />}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
