"use client";

import Image from "next/image";
import { useState } from "react";
import { getBrandingConfig } from "@/config/branding";

/** Lightweight, white-label image slot used until a product has its own photo. */
export function ProductImagePlaceholder({ name, className = "" }: { name: string; className?: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const logoUrl = getBrandingConfig().logoUrl;

  return (
    <div
      aria-label={`Image for ${name}`}
      className={`relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] bg-surface-container-high text-on-surface-muted ${className}`}
    >
      {logoUrl && !imageFailed ? (
        <Image
          src={logoUrl}
          alt=""
          fill
          sizes="48px"
          unoptimized
          onError={() => setImageFailed(true)}
          className="object-cover"
        />
      ) : (
        <span aria-hidden className="text-[length:var(--font-size-label)] font-semibold">
          {name.trim().slice(0, 1).toLocaleUpperCase()}
        </span>
      )}
    </div>
  );
}
