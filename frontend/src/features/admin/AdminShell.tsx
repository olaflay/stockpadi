"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, Radio, Activity, LogOut, ShieldCheck } from "lucide-react";
import { signOut } from "@/features/auth/logout";
import { getBrandingConfig } from "@/config/branding";
import { PageCrossfade } from "@/components/ui/PageCrossfade";

interface AdminShellProps {
  children: React.ReactNode;
}

const ADMIN_TABS = [
  { href: "/admin", label: "Businesses", icon: Building2, match: (p: string) => p === "/admin" || p.startsWith("/admin/businesses") },
  { href: "/admin/broadcasts", label: "Messages", icon: Radio, match: (p: string) => p.startsWith("/admin/broadcasts") },
  { href: "/admin/settings", label: "Health", icon: Activity, match: (p: string) => p.startsWith("/admin/settings") },
] as const;

export function AdminShell({ children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const branding = getBrandingConfig();

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <div className="min-h-dvh w-full bg-surface text-on-surface flex flex-col selection:bg-brand-accent/20">
      <header className="sticky top-0 z-40 w-full border-b border-outline-variant/40 bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-container text-on-brand-container">
              <ShieldCheck size={18} aria-hidden />
            </span>
            <span className="truncate text-base font-bold tracking-tight text-on-surface">
              {branding.businessName}
            </span>
            <span className="shrink-0 rounded-full bg-surface-container-high px-2.5 py-0.5 text-[length:var(--font-size-caption)] font-medium text-on-surface-muted">
              Admin
            </span>
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-on-surface-muted transition-colors hover:bg-danger-container/60 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
          >
            <LogOut size={15} aria-hidden />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>

        <nav
          className="mx-auto flex max-w-4xl items-center gap-1.5 overflow-x-auto px-4 pb-2.5 scrollbar-none sm:px-6"
          aria-label="Admin navigation"
        >
          {ADMIN_TABS.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors sm:text-sm ${
                  active
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-muted hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <Icon size={15} aria-hidden />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 overflow-x-hidden px-4 py-6 sm:px-6">
        <PageCrossfade>{children}</PageCrossfade>
      </main>
    </div>
  );
}
