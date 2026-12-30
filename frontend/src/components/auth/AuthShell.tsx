"use client";

import Image from "next/image";
import { ShieldCheck, Store, WifiOff } from "lucide-react";
import { getBrandingConfig } from "@/config/branding";
import { WelcomeIllustration } from "@/components/illustrations/WelcomeIllustration";

interface AuthShellProps {
  /** Primary heading displayed at the top of the auth card/column. */
  title: string;
  /** Brief plain-language subtitle below the title. */
  subtitle?: string;
  /** Optional mobile/tablet header badge above the title (logo, shop illustration, or status icon). */
  badge?: React.ReactNode;
  /** Optional custom desktop showcase headline. */
  showcaseTitle?: string;
  /** Optional custom desktop showcase subtitle. */
  showcaseSubtitle?: string;
  /** Ref wired to the scrollable form panel so keyboard reveal adjusts scroll cleanly. */
  scrollRef?: React.Ref<HTMLDivElement>;
  /** Main form or state card body. */
  children: React.ReactNode;
  /** Optional centered footer action below the form card (e.g. "Sign out" on lobby screens). */
  footer?: React.ReactNode;
}

const TRUST_HIGHLIGHTS = [
  { icon: WifiOff, label: "Works offline and syncs when connected" },
  { icon: Store, label: "Manage stock, sales, and debtors up to 6 branches" },
  { icon: ShieldCheck, label: "Every sale protected in an append-only ledger" },
] as const;

/**
 * Shared responsive authentication layout:
 * - Mobile (<640px): single-column flow safely vertically centered with my-auto
 *   (collapsing cleanly when the virtual keyboard opens so fields never clip).
 * - Tablet (640px-1023px): centered elevated card with generous breathing room.
 * - Desktop (>=1024px): standard two-column split screen (left branded shop showcase,
 *   right centered form column).
 */
export function AuthShell({
  title,
  subtitle,
  badge,
  showcaseTitle,
  showcaseSubtitle,
  scrollRef,
  children,
  footer,
}: AuthShellProps) {
  const branding = getBrandingConfig();

  return (
    <div className="auth-viewport grid w-full grid-cols-1 grid-rows-[minmax(0,1fr)] bg-surface lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)]">
      {/* Left Branded Showcase (Desktop >= 1024px) */}
      <aside
        aria-label={`${branding.businessName} overview`}
        className="relative hidden flex-col justify-between overflow-hidden border-r border-outline-variant/40 bg-brand-container/30 p-10 text-on-surface lg:flex xl:p-14"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent text-brand-accent-contrast shadow-elevation-1">
            <WelcomeIllustration className="h-7 w-7" />
          </div>
          <span className="text-base font-bold tracking-tight text-on-surface">
            {branding.businessName}
          </span>
        </div>

        <div className="my-auto mx-auto flex w-full max-w-[23.5rem] flex-col items-center text-center">
          <div className="w-[14.5rem] xl:w-[16.5rem]">
            <Image
              src="/illustrations/auth-shopkeeper.webp"
              alt=""
              width={720}
              height={690}
              unoptimized
              priority
              className="h-auto w-full object-contain"
            />
          </div>

          <h2 className="mt-5 max-w-[20rem] text-2xl font-bold leading-snug tracking-tight text-on-surface">
            {showcaseTitle ?? "Run your shop with clarity."}
          </h2>
          <p className="mt-2 max-w-[21rem] text-sm leading-relaxed text-on-surface-muted">
            {showcaseSubtitle ?? "Fast checkout, live stock control, and debt tracking built for everyday retail."}
          </p>

          <ul className="mt-6 flex w-full flex-col gap-3 border-t border-outline-variant/45 pt-5 text-left">
            {TRUST_HIGHLIGHTS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 text-[13px] font-medium text-on-surface/90">
                <Icon size={16} className="shrink-0 text-on-brand-container" aria-hidden />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs font-medium text-on-surface-muted">
          {branding.businessName} POS & Inventory
        </p>
      </aside>

      {/* Right / Mobile Main Auth Column */}
      <div
        ref={scrollRef}
        data-auth-scroll-region
        className="auth-scroll-region flex flex-1 flex-col px-5 py-6 sm:px-8 sm:py-10"
      >
        <div className="my-auto mx-auto flex w-full max-w-[27.5rem] flex-col">
          {/* Tablet & Desktop subtle card framing; edge-free clean column on small phones */}
          <div className="flex flex-col sm:rounded-[var(--radius-focus-block)] sm:bg-surface-container-low sm:p-7 sm:shadow-[var(--shadow-elevation-1)] lg:bg-transparent lg:p-0 lg:shadow-none">
            <div className="mb-6 flex flex-col items-center gap-3 text-center">
              {badge ?? (
                <div
                  className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-container text-on-brand-container shadow-elevation-1 ring-1 ring-on-brand-container/10 lg:hidden"
                  aria-hidden
                >
                  <WelcomeIllustration className="h-8 w-8" />
                </div>
              )}
              <div className="flex flex-col gap-1">
                <h1 className="text-[length:var(--font-size-title-lg)] font-bold tracking-tight text-on-surface sm:text-2xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-sm text-on-surface-muted">{subtitle}</p>
                )}
              </div>
            </div>

            {children}
          </div>

          {footer && <div className="mt-5 text-center">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
