"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { AppShell } from "@/features/shells/AppShell";

type Shell = "business" | "work";

function ShellContent({ shell, children }: { shell: Shell; children: React.ReactNode }) {
  const router = useRouter();
  const user = useCurrentUser();
  const accountType = user.accountType ?? "WORKER";

  useEffect(() => {
    if (shell === "business" && accountType === "WORKER") router.replace("/work");
    if (shell === "work" && accountType === "BUSINESS_OWNER") router.replace("/business");
    if (shell === "work" && accountType === "ADMIN") router.replace("/admin");
  }, [accountType, router, shell]);

  return <AppShell>{children}</AppShell>;
}

export function ExperienceShell({ shell, children }: { shell: Shell; children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ShellContent shell={shell}>{children}</ShellContent>
    </AuthProvider>
  );
}
