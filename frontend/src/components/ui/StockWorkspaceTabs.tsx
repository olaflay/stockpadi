"use client";

import Link from "next/link";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { hasCapability } from "@/features/auth/authorization";

type StockWorkspaceTab = "restocks" | "count";

/** Keeps delivery history and physical counts together in one discoverable stock workspace. */
export function StockWorkspaceTabs({ selected }: { selected: StockWorkspaceTab }) {
  const user = useCurrentUser();
  const tabs = [
    ...(hasCapability(user, "RECEIVE_STOCK") ? [{ id: "restocks" as const, label: "Restocks", href: "/purchases" }] : []),
    ...(hasCapability(user, "SUBMIT_STOCK_COUNT") ? [{ id: "count" as const, label: "Stock count", href: "/stock-count" }] : []),
  ];

  if (tabs.length < 2) return null;

  return (
    <nav aria-label="Stock tools" className="mb-3 grid grid-cols-2 gap-0.5 rounded-[var(--radius-control)] bg-surface-container-low p-0.5">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={selected === tab.id ? "page" : undefined}
          className={`flex min-h-[44px] items-center justify-center rounded-[calc(var(--radius-control)-2px)] px-3 text-xs font-medium transition-colors ${
            selected === tab.id
              ? "bg-surface text-on-surface font-semibold shadow-xs"
              : "text-on-surface-muted hover:text-on-surface"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
