"use client";

import type { LucideIcon } from "lucide-react";

interface NavIconProps {
  itemKey: string;
  active: boolean;
  /** Render close icon when the More drawer/sheet is open. */
  isOpen?: boolean;
  /** Fallback Lucide icon for secondary or dynamic items. */
  fallbackIcon: LucideIcon;
  size?: number;
  className?: string;
}

function OutlinedGlyph({ itemKey, size, fallbackIcon: Fallback }: { itemKey: string; size: number; fallbackIcon: LucideIcon }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.85,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (itemKey) {
    case "home":
      return (
        <svg {...common}>
          <path d="M15 21v-7a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v7" />
          <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        </svg>
      );
    case "products":
      return (
        <svg {...common}>
          <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
          <path d="M12 22V12" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="m7.5 4.27 9 5.15" />
        </svg>
      );
    case "sell":
      return (
        <svg {...common}>
          <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
          <path d="M8 8.5h8" />
          <path d="M8 12.25h8" />
          <path d="M8 16h5" />
        </svg>
      );
    case "debtors":
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="3.5" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.5a3.5 3.5 0 0 1 0 6.8" />
        </svg>
      );
    case "reports":
      return (
        <svg {...common}>
          <rect x="4" y="12" width="4" height="8" rx="1.1" />
          <rect x="10" y="5" width="4" height="15" rx="1.1" />
          <rect x="16" y="8.5" width="4" height="11.5" rx="1.1" />
        </svg>
      );
    case "stock":
      return (
        <svg {...common}>
          <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <path d="m9 14 2 2 4-4" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <path d="M4 6.5h16" />
          <path d="M4 12h16" />
          <path d="M4 17.5h16" />
        </svg>
      );
    default:
      return <Fallback size={size} strokeWidth={1.85} aria-hidden />;
  }
}

function FilledGlyph({ itemKey, size, fallbackIcon: Fallback }: { itemKey: string; size: number; fallbackIcon: LucideIcon }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "currentColor",
    "aria-hidden": true as const,
  };

  switch (itemKey) {
    case "home":
      return (
        <svg {...common}>
          <path d="M10.7 2.47a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 9.99V19a2 2 0 0 1-2 2h-3.6a.9.9 0 0 1-.9-.9v-5.35a1.5 1.5 0 0 0-1.5-1.5h-2a1.5 1.5 0 0 0-1.5 1.5V20.1a.9.9 0 0 1-.9.9H5a2 2 0 0 1-2-2V9.99a2 2 0 0 1 .7-1.52l7-6Z" />
        </svg>
      );
    case "products":
      return (
        <svg {...common}>
          <path d="M12 2.4c.32 0 .64.08.93.24l6.85 3.87L12 10.9 4.22 6.51l6.85-3.87c.29-.16.61-.24.93-.24Z" />
          <path d="M3.25 7.95 11.2 12.4v8.95l-6.98-3.95A2 2 0 0 1 3.25 15.65V7.95Z" />
          <path d="M20.75 7.95v7.7a2 2 0 0 1-.97 1.75l-6.98 3.95V12.4l7.95-4.45Z" />
        </svg>
      );
    case "sell":
      return (
        <svg {...common} fillRule="evenodd" clipRule="evenodd">
          <path d="M4 2.25 6 3.3 8 2.25 10 3.3 12 2.25 14 3.3 16 2.25 18 3.3 20 2.25v19.5L18 20.7l-2 1.05-2-1.05-2 1.05-2-1.05-2 1.05-2-1.05-2 1.05V2.25ZM7.75 8.5a.9.9 0 0 1 .9-.9h6.7a.9.9 0 1 1 0 1.8h-6.7a.9.9 0 0 1-.9-.9Zm0 3.75a.9.9 0 0 1 .9-.9h6.7a.9.9 0 1 1 0 1.8h-6.7a.9.9 0 0 1-.9-.9Zm.9 2.85a.9.9 0 0 0 0 1.8h4.2a.9.9 0 1 0 0-1.8h-4.2Z" />
        </svg>
      );
    case "debtors":
      return (
        <svg {...common}>
          <circle cx="9" cy="7" r="3.75" />
          <path d="M2.25 19.75c0-3.2 2.9-5.25 6.75-5.25s6.75 2.05 6.75 5.25c0 .69-.56 1.25-1.25 1.25H3.5c-.69 0-1.25-.56-1.25-1.25Z" />
          <path d="M16.15 10.6a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
          <path d="M16.95 14.35c2.7.52 4.8 2.4 4.8 5.2 0 .8-.65 1.45-1.45 1.45h-3.4c.23-.4.35-.86.35-1.35 0-2.06-.92-3.79-2.37-4.96.67-.22 1.37-.34 2.07-.34Z" />
        </svg>
      );
    case "reports":
      return (
        <svg {...common}>
          <rect x="3.5" y="11.5" width="4.6" height="9" rx="1.4" />
          <rect x="9.7" y="4.5" width="4.6" height="16" rx="1.4" />
          <rect x="15.9" y="8" width="4.6" height="12.5" rx="1.4" />
        </svg>
      );
    case "stock":
      return (
        <svg {...common} fillRule="evenodd" clipRule="evenodd">
          <path d="M9.25 2h5.5A1.25 1.25 0 0 1 16 3.25V4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2v-.75A1.25 1.25 0 0 1 9.25 2Zm.25 2.75a.75.75 0 0 0 0 1.5h5a.75.75 0 0 0 0-1.5h-5Zm6.03 7.53a.9.9 0 0 0-1.27-1.27L11 14.27l-1.26-1.26a.9.9 0 1 0-1.27 1.27l1.9 1.9a.9.9 0 0 0 1.27 0l3.89-3.9Z" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common} fillRule="evenodd" clipRule="evenodd">
          <path d="M10.22 2.24a1.9 1.9 0 0 1 1.78-1.24c.8 0 1.52.5 1.78 1.24l.38 1.07a1.5 1.5 0 0 0 1.93.86l1.04-.4a1.9 1.9 0 0 1 2.23.72l.03.05c.46.66.44 1.54-.04 2.18l-.67.9a1.5 1.5 0 0 0 .25 2.09l.88.7a1.9 1.9 0 0 1 .64 2.18l-.02.06a1.9 1.9 0 0 1-1.91 1.3l-1.12-.07a1.5 1.5 0 0 0-1.53 1.43l-.05 1.12a1.9 1.9 0 0 1-1.45 1.78l-.06.01a1.9 1.9 0 0 1-2.16-.8l-.65-.92a1.5 1.5 0 0 0-2.1-.35l-.92.64a1.9 1.9 0 0 1-2.19-.08l-.05-.04a1.9 1.9 0 0 1-.66-2.16l.36-1.06a1.5 1.5 0 0 0-.96-1.88l-1.08-.34A1.9 1.9 0 0 1 1 11.98l.01-.06c.08-.8.61-1.48 1.37-1.71l1.09-.33a1.5 1.5 0 0 0 .97-1.88l-.35-1.06a1.9 1.9 0 0 1 .68-2.15l.05-.04a1.9 1.9 0 0 1 2.2-.06l.91.65a1.5 1.5 0 0 0 2.1-.34l.66-.91c.22-.3.48-.53.78-.68Zm1.78 6.46a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="2.6" rx="1.3" />
          <rect x="3.5" y="10.7" width="17" height="2.6" rx="1.3" />
          <rect x="3.5" y="16.4" width="17" height="2.6" rx="1.3" />
        </svg>
      );
    default:
      return <Fallback size={size} strokeWidth={2.2} aria-hidden />;
  }
}

/**
 * Navigation icon with crisp Material 3 outlined <-> filled morphing in 120ms.
 */
export function NavIcon({
  itemKey,
  active,
  isOpen = false,
  fallbackIcon,
  size = 20,
  className = "",
}: NavIconProps) {
  if (isOpen) {
    return (
      <span
        data-nav-icon={itemKey}
        data-variant="close"
        aria-hidden
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </span>
    );
  }

  return (
    <span
      data-nav-icon={itemKey}
      data-variant={active ? "filled" : "outlined"}
      aria-hidden
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <span
        className={`absolute inset-0 inline-flex items-center justify-center transition-[opacity,transform] duration-[var(--motion-duration-micro)] ease-[var(--easing-spring-subtle)] motion-reduce:transition-none ${
          active ? "scale-90 opacity-0" : "scale-100 opacity-100"
        }`}
      >
        <OutlinedGlyph itemKey={itemKey} size={size} fallbackIcon={fallbackIcon} />
      </span>
      <span
        className={`absolute inset-0 inline-flex items-center justify-center transition-[opacity,transform] duration-[var(--motion-duration-micro)] ease-[var(--easing-spring-subtle)] motion-reduce:transition-none ${
          active ? "scale-100 opacity-100" : "scale-75 opacity-0"
        }`}
      >
        <FilledGlyph itemKey={itemKey} size={size} fallbackIcon={fallbackIcon} />
      </span>
    </span>
  );
}
