"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Compass,
  Database,
  HelpCircle,
  Info,
  LogOut,
  MapPin,
  MessageCircle,
  Users,
} from "lucide-react";
import { getBrandingConfig } from "@/config/branding";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SettingsRow } from "@/components/ui/SettingsRow";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useCurrentUser, hasAccountType } from "@/features/auth/use-current-user";
import { useTheme } from "@/features/settings/use-theme";
import { useNavLayout } from "@/features/settings/NavLayoutProvider";
import { useMediaQuery } from "@/hooks/use-media-query";
import { signOut } from "@/features/auth/logout";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";
import { Modal } from "@/components/ui/Modal";
import { AboutApp } from "@/features/settings/AboutApp";

const CAN_MANAGE_BUSINESS_SETTINGS = ["BUSINESS_OWNER", "ADMIN"] as const;

export default function SettingsPage() {
  const router = useRouter();
  const user = useCurrentUser();
  const { theme } = useTheme();
  const { navRailSide, setNavRailSide } = useNavLayout();
  const showSideMenuPosition = useMediaQuery(
    "(min-width: 600px) and (max-width: 1199px), (min-width: 520px) and (max-height: 479px) and (pointer: coarse)"
  );
  const branding = getBrandingConfig();
  const canManageBusiness = hasAccountType(user, CAN_MANAGE_BUSINESS_SETTINGS);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);

  async function handleLogout() {
    await signOut();
    router.replace("/login?force=true");
  }

  const roleLabel =
    user.accountType === "BUSINESS_OWNER"
      ? "Owner"
      : user.accountType === "ADMIN"
        ? "Admin"
        : "Staff";

  const displayName = user.fullName || "My Account";
  const initial = displayName.trim().slice(0, 1).toLocaleUpperCase() || "A";
  const themeSubtitle =
    theme === "system" ? "Follows device" : theme === "dark" ? "Dark" : "Light";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-8">
      <ScreenHeader title="Settings" hideBack={true} />

      {/* Account header */}
      <RippleLink
        href="/profile"
        className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container px-4 py-3 text-left transition-colors hover:bg-surface-container-high active:scale-[0.99]"
      >
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-container text-sm font-bold text-on-brand-container"
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-base font-bold text-on-surface">{displayName}</p>
            <span className="inline-flex shrink-0 items-center rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] font-semibold text-on-surface-muted">
              {roleLabel}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-on-surface-muted">Profile and sign-in details</p>
        </div>
        <ChevronRight size={18} className="shrink-0 text-on-surface-muted" aria-hidden />
      </RippleLink>

      {/* Display */}
      <section className="flex flex-col gap-1.5">
        <h2 className="px-2 text-xs font-semibold text-on-surface-muted">
          Display
        </h2>
        <div className="divide-y divide-outline-variant/25 overflow-hidden rounded-2xl bg-surface-container">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-[length:var(--font-size-body)] font-semibold text-on-surface">
                Appearance
              </p>
              <p className="mt-0.5 truncate text-xs text-on-surface-muted">{themeSubtitle}</p>
            </div>
            <ThemeToggle variant="capsule-pill" />
          </div>

          {showSideMenuPosition && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-[length:var(--font-size-body)] font-semibold text-on-surface">
                  Side menu position
                </p>
                <p className="mt-0.5 truncate text-xs text-on-surface-muted">
                  Tablets and landscape
                </p>
              </div>
              <div
                role="group"
                aria-label="Side menu position"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-surface-container-high p-1"
              >
                <button
                  type="button"
                  aria-pressed={navRailSide === "start"}
                  onClick={() => setNavRailSide("start")}
                  className={`flex min-h-9 items-center rounded-full px-3.5 text-xs font-semibold transition-all ${
                    navRailSide === "start"
                      ? "m3-segmented-active"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  Left
                </button>
                <button
                  type="button"
                  aria-pressed={navRailSide === "end"}
                  onClick={() => setNavRailSide("end")}
                  className={`flex min-h-9 items-center rounded-full px-3.5 text-xs font-semibold transition-all ${
                    navRailSide === "end"
                      ? "m3-segmented-active"
                      : "text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  Right
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Store and staff */}
      {canManageBusiness && (
        <section className="flex flex-col gap-1.5">
          <h2 className="px-2 text-xs font-semibold text-on-surface-muted">
            Store and staff
          </h2>
          <div className="divide-y divide-outline-variant/25 overflow-hidden rounded-2xl bg-surface-container">
            <SettingsRow
              icon={Users}
              label="Staff & access"
              description="Add cashiers and permissions"
              href="/staff"
              className="py-3"
            />
            <SettingsRow
              icon={MapPin}
              label="Branches & outlets"
              description="Locations and staff"
              href="/settings/branches"
              className="py-3"
            />
          </div>
        </section>
      )}

      {/* Data & Sharing */}
      {canManageBusiness && (
        <section className="flex flex-col gap-1.5">
          <h2 className="px-2 text-xs font-semibold text-on-surface-muted">
            Data &amp; Sharing
          </h2>
          <div className="divide-y divide-outline-variant/25 overflow-hidden rounded-2xl bg-surface-container">
            <SettingsRow
              icon={Database}
              label="Backup & data"
              description="Export or restore records"
              href="/settings/data"
              className="py-3"
            />
            <SettingsRow
              icon={MessageCircle}
              label="WhatsApp reports"
              description="Daily sales summary"
              href="/settings/sharing"
              className="py-3"
            />
          </div>
        </section>
      )}

      {/* Help */}
      <section className="flex flex-col gap-1.5">
        <h2 className="px-2 text-xs font-semibold text-on-surface-muted">
          Help
        </h2>
        <div className="divide-y divide-outline-variant/25 overflow-hidden rounded-2xl bg-surface-container">
          <SettingsRow
            icon={Compass}
            label="App Walkthrough"
            description="Replay the quick tour"
            onClick={() => {
              window.localStorage.removeItem(`stockpadi.guided-tour.v2:${user.id}`);
              window.localStorage.setItem(`stockpadi.guided-tour.replay:${user.id}`, "1");
              window.dispatchEvent(new Event("stockpadi-tour-change"));
              router.push("/dashboard");
            }}
            className="py-3"
          />
          <SettingsRow
            icon={HelpCircle}
            label="Help & Support"
            description="Guides and offline FAQs"
            href="/settings/help"
            className="py-3"
          />
          <SettingsRow
            icon={Info}
            label={`About ${branding.businessName}`}
            description="Storage and sync info"
            onClick={() => setIsAboutModalOpen(true)}
            className="py-3"
          />
        </div>
      </section>

      {/* Log out */}
      <section className="pt-1">
        <RippleButton
          type="button"
          onClick={handleLogout}
          className="relative flex min-h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-danger-container/75 px-5 text-sm font-semibold text-on-danger-container transition-all hover:bg-danger-container active:scale-[0.99]"
        >
          <LogOut size={17} aria-hidden />
          <span>Log out</span>
        </RippleButton>
      </section>

      {isAboutModalOpen && (
        <Modal
          title={`About ${branding.businessName}`}
          isOpen={isAboutModalOpen}
          onClose={() => setIsAboutModalOpen(false)}
        >
          <div className="flex flex-col gap-4 text-left">
            <AboutApp />
            <RippleButton
              type="button"
              onClick={() => setIsAboutModalOpen(false)}
              className="mt-1 min-h-11 w-full rounded-full bg-brand-accent text-sm font-semibold text-brand-accent-contrast transition-all hover:brightness-105"
            >
              Close
            </RippleButton>
          </div>
        </Modal>
      )}
    </div>
  );
}
