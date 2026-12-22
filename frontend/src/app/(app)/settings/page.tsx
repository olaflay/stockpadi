"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, ChevronRight } from "lucide-react";
import { getBrandingConfig } from "@/config/branding";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SettingsRow } from "@/components/ui/SettingsRow";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useCurrentUser, hasAccountType } from "@/features/auth/use-current-user";
import { useTheme } from "@/features/settings/use-theme";
import { useNavLayout } from "@/features/settings/NavLayoutProvider";
import { signOut } from "@/features/auth/logout";
import { RippleButton, RippleLink } from "@/components/ui/Ripple";
import { Modal } from "@/components/ui/Modal";
import { AboutApp } from "@/features/settings/AboutApp";

/**
 * Settings is grouped by the decisions a store owner makes:
 * account, store setup, people, data/sharing, then help.
 */
const CAN_MANAGE_BUSINESS_SETTINGS = ["BUSINESS_OWNER", "ADMIN"] as const;

export default function SettingsPage() {
  const router = useRouter();
  const user = useCurrentUser();
  const { theme } = useTheme();
  const { navRailSide, setNavRailSide } = useNavLayout();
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

  return (
    <div className="flex flex-col gap-6 pb-12">
      <ScreenHeader title="Settings" hideBack={true} />

      {/* Account Identity Header — Clean profile surface */}
      <RippleLink
        href="/profile"
        className="flex items-center justify-between gap-3.5 rounded-2xl bg-surface-container px-4 py-3.5 text-left hover:bg-surface-container-high transition-colors active:scale-[0.99]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-base font-bold text-on-surface">{user.fullName || "My Account"}</p>
            <span className="shrink-0 inline-flex items-center rounded-full bg-brand-container px-2 py-0.5 text-[length:var(--font-size-caption)] font-semibold text-on-brand-container uppercase tracking-wider">
              {roleLabel}
            </span>
          </div>
          <p className="truncate text-xs text-on-surface-muted mt-0.5">Manage profile & account details</p>
        </div>
        <ChevronRight size={18} className="shrink-0 text-on-surface-muted" aria-hidden />
      </RippleLink>

      {/* Appearance Section */}
      <section className="flex flex-col">
        <h2 className="px-1 pb-2 text-[12px] font-semibold uppercase tracking-wider text-on-surface-muted">
          Display
        </h2>
        {(() => {
          const themeSubtitle =
            theme === "system"
              ? "System default (light & dark)"
              : theme === "dark"
                ? "Dark mode"
                : "Light mode";

          return (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-container p-4">
                <div className="min-w-0">
                  <p className="text-[length:var(--font-size-body)] font-semibold text-on-surface truncate">Appearance</p>
                  <p className="text-[length:var(--font-size-caption)] text-on-surface-muted truncate mt-0.5">{themeSubtitle}</p>
                </div>
                <div className="flex shrink-0 items-center">
                  <ThemeToggle variant="capsule-pill" />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-container p-4">
                <div className="min-w-0">
                  <p className="text-[length:var(--font-size-body)] font-semibold text-on-surface truncate">Side menu position</p>
                  <p className="text-[length:var(--font-size-caption)] text-on-surface-muted truncate mt-0.5">
                    Tablets and sideways phones · {navRailSide === "end" ? "Right" : "Left"}
                  </p>
                </div>
                <div role="group" aria-label="Side menu position" className="inline-flex h-[var(--filter-control-height)] shrink-0 items-center gap-0.5 rounded-full bg-surface-container-high p-0.5">
                  <button
                    type="button"
                    aria-pressed={navRailSide === "start"}
                    onClick={() => setNavRailSide("start")}
                    className={`flex h-full items-center rounded-full px-[var(--filter-control-px)] text-xs font-semibold transition-colors ${
                      navRailSide === "start" ? "bg-surface text-on-surface shadow-xs" : "text-on-surface-muted hover:text-on-surface"
                    }`}
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    aria-pressed={navRailSide === "end"}
                    onClick={() => setNavRailSide("end")}
                    className={`flex h-full items-center rounded-full px-[var(--filter-control-px)] text-xs font-semibold transition-colors ${
                      navRailSide === "end" ? "bg-surface text-on-surface shadow-xs" : "text-on-surface-muted hover:text-on-surface"
                    }`}
                  >
                    Right
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </section>

      {/* People & Permissions Section */}
      {canManageBusiness && (
        <section className="flex flex-col">
          <h2 className="px-1 pb-1 text-[12px] font-semibold uppercase tracking-wider text-on-surface-muted">
            Store and staff
          </h2>
          <div className="flex flex-col rounded-2xl bg-surface-container overflow-hidden">
            <SettingsRow
              label="Staff & access"
              description="Add cashiers, workers and manage permissions"
              href="/staff"
            />
            <SettingsRow
              label="Branches & outlets"
              description="Store locations and staff assignments"
              href="/settings/branches"
            />
          </div>
        </section>
      )}

      {/* Data & Sharing Section */}
      {canManageBusiness && (
        <section className="flex flex-col">
          <h2 className="px-1 pb-1 text-[12px] font-semibold uppercase tracking-wider text-on-surface-muted">
            Data & Sharing
          </h2>
          <div className="flex flex-col rounded-2xl bg-surface-container overflow-hidden">
            <SettingsRow
              label="Backup & data"
              description="Export or restore business records"
              href="/settings/data"
            />
            <SettingsRow
              label="WhatsApp reports"
              description="Automated daily sales and register close summary"
              href="/settings/sharing"
            />
          </div>
        </section>
      )}

      {/* Help & About Section */}
      <section className="flex flex-col">
        <h2 className="px-1 pb-1 text-[12px] font-semibold uppercase tracking-wider text-on-surface-muted">
          Help
        </h2>
        <div className="flex flex-col rounded-2xl bg-surface-container overflow-hidden">
          <SettingsRow
            label="App Walkthrough"
            description="Replay the interactive guided tour"
            onClick={() => {
              window.localStorage.removeItem(`stockpadi.guided-tour.v2:${user.id}`);
              window.dispatchEvent(new Event("stockpadi-tour-change"));
              router.push("/dashboard");
            }}
          />
          <SettingsRow
            label="Help & Support"
            description="User guides, offline FAQs & feedback"
            href="/settings/help"
          />
          <SettingsRow
            label={`About ${branding.businessName}`}
            description="How the app stores and uploads records"
            onClick={() => setIsAboutModalOpen(true)}
          />
        </div>
      </section>

      {/* Exit / Logout Action */}
      <section className="pt-2">
        <RippleButton
          type="button"
          onClick={handleLogout}
          className="relative flex min-h-[var(--touch-target-min)] w-full items-center justify-between gap-3 overflow-hidden rounded-2xl bg-surface-container px-4 py-3.5 text-left hover:bg-surface-container-high active:scale-[0.99] transition-colors"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-container text-on-danger-container">
            <LogOut size={20} aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[length:var(--font-size-body-lg)] font-medium text-danger">Log out</p>
            <p className="truncate text-[length:var(--font-size-caption)] text-on-surface-muted mt-0.5">Sign out of this device</p>
          </div>
        </RippleButton>
      </section>

      {/* Instant About Modal */}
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
              className="mt-2 w-full rounded-2xl bg-brand-accent py-3 text-sm font-semibold text-brand-accent-contrast hover:opacity-90 transition-opacity"
            >
              Close
            </RippleButton>
          </div>
        </Modal>
      )}
    </div>
  );
}
