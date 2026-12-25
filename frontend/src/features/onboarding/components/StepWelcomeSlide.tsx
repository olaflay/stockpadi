"use client";

import Image from "next/image";
import { RippleButton } from "@/components/ui/Ripple";
import { ArrowRight, Signal, Wifi, Battery } from "lucide-react";

interface StepWelcomeSlideProps {
  imageSrc?: string;
  /** Optional real light/dark app screenshot pair displayed inside a realistic phone frame. */
  phonePreview?: { lightSrc: string; darkSrc: string; alt: string };
  eyebrow: string;
  title: string;
  description: string;
  ctaLabel?: string;
  priority?: boolean;
  onNext: () => void;
}

/**
 * Realistic minimal phone status bar with centered punch-hole camera.
 */
function PhoneStatusBar() {
  return (
    <div
      aria-hidden
      className="relative flex h-6 w-full shrink-0 items-center justify-between bg-surface px-3.5 text-[9px] font-semibold text-on-surface select-none"
    >
      <span className="font-number tabular-nums">9:41</span>
      <span className="absolute left-1/2 top-1.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-black ring-1 ring-white/10" />
      <span className="flex items-center gap-1 opacity-80">
        <Signal className="h-2.5 w-2.5" strokeWidth={2.5} />
        <Wifi className="h-2.5 w-2.5" strokeWidth={2.5} />
        <Battery className="h-3 w-3" strokeWidth={2.2} />
      </span>
    </div>
  );
}

/**
 * Calm, centered, read-along welcome slide.
 * - Cutout 3D clay art floats inside a soft circular halo (zero box edges).
 * - Phone preview renders real light/dark app UI under a realistic status bar.
 */
export function StepWelcomeSlide({
  imageSrc,
  phonePreview,
  eyebrow,
  title,
  description,
  ctaLabel = "Next",
  priority = false,
  onNext,
}: StepWelcomeSlideProps) {
  return (
    <div className="flex flex-1 flex-col justify-between gap-6">
      <div className="my-auto flex flex-col items-center px-2 text-center">
        {phonePreview ? (
          <div className="relative mb-6 flex items-center justify-center">
            <div
              aria-hidden
              className="pointer-events-none absolute h-56 w-56 rounded-full bg-brand-container/45 blur-2xl"
            />
            <div className="relative z-10 flex w-[192px] flex-col overflow-hidden rounded-[28px] border-[5px] border-surface-container-highest bg-surface shadow-[var(--elevation-3)] sm:w-[206px]">
              <PhoneStatusBar />
              <Image
                src={phonePreview.lightSrc}
                alt={phonePreview.alt}
                width={360}
                height={738}
                priority={priority}
                unoptimized
                className="onboarding-ui-light block h-auto w-full select-none"
              />
              <Image
                src={phonePreview.darkSrc}
                alt={phonePreview.alt}
                width={360}
                height={738}
                priority={priority}
                unoptimized
                className="onboarding-ui-dark h-auto w-full select-none"
              />
            </div>
          </div>
        ) : imageSrc ? (
          <div className="relative mb-7 flex h-56 w-56 items-center justify-center rounded-full bg-surface-container/80 sm:h-60 sm:w-60">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-4 rounded-full bg-brand-container/50 blur-xl"
            />
            <Image
              src={imageSrc}
              alt=""
              aria-hidden
              width={400}
              height={400}
              priority={priority}
              unoptimized
              className="relative z-10 h-[106%] w-[106%] object-contain select-none"
            />
          </div>
        ) : null}

        <p className="text-xs font-semibold text-brand-accent">{eyebrow}</p>
        <h1 className="mt-1.5 max-w-xs text-2xl font-bold leading-tight tracking-tight text-on-surface sm:text-[1.75rem]">
          {title}
        </h1>
        <p className="mt-2.5 max-w-xs text-sm leading-relaxed text-on-surface-muted">
          {description}
        </p>
      </div>

      <div className="mt-auto pb-8">
        <RippleButton
          type="button"
          onClick={onNext}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-accent px-5 text-base font-bold text-brand-accent-contrast transition-all hover:brightness-105 active:scale-[0.98]"
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </RippleButton>
      </div>
    </div>
  );
}
