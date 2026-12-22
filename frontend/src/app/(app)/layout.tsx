"use client";

import { AuthProvider } from "@/features/auth/AuthProvider";
import { LegacyShellGuard } from "@/features/shells/LegacyShellGuard";
import { AppShell } from "@/features/shells/AppShell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <LegacyShellGuard>
        <AppShell showTour>{children}</AppShell>
      </LegacyShellGuard>
    </AuthProvider>
  );
}
