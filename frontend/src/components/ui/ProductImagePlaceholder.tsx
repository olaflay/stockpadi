"use client";

import Image from "next/image";
import { useState } from "react";
import { getBrandingConfig } from "@/config/branding";
import { useOnlineStatus } from "@/lib/use-online-status";

/** Lightweight, white-label image slot used until a product has its own photo. */
export function ProductImagePlaceholder({ name, imageUrl, className = "" }: { name: string; productId?: string; imageUrl?: string | null; imagePending?: boolean; className?: string }) {
  const logoUrl = getBrandingConfig().logoUrl;
  const online = useOnlineStatus();
  const source = imageUrl || (online ? logoUrl : null);
  return <ProductImageSlot key={source ?? "offline"} name={name} source={source} className={className} />;
}

function ProductImageSlot({ name, source, className }: { name: string; source: string | null; className: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <div aria-label={`Image for ${name}`} className={`relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] bg-surface-container-high text-on-surface-muted ${className}`}>
      {source && !imageFailed ? (
        <Image src={source} alt="" fill sizes="48px" unoptimized onError={() => setImageFailed(true)} className="object-cover" />
      ) : (
        <span aria-hidden className="text-[length:var(--font-size-label)] font-semibold">{name.trim().slice(0, 1).toLocaleUpperCase()}</span>
      )}
    </div>
  );
}
