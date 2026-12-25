"use client";

import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { getBrandingConfig } from "@/config/branding";
import { StateCard } from "@/components/ui/StateCard";

/**
 * In-shell error boundary for authenticated screens.
 * Keeps TopStoreHeader, BottomNav, and SyncEngine alive so a single screen
 * crash recovers in place without touching saved offline Dexie/outbox work.
 */
export default function AppScreenError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const branding = getBrandingConfig();

  useEffect(() => {
    console.error("[AppScreenError]", error);
  }, [error]);

  return (
    <div className="flex flex-1 flex-col justify-center py-6">
      <StateCard
        role="alert"
        tone="danger"
        icon={AlertCircle}
        title="Something unexpected happened"
        description={`Your ${branding.businessName} data is safe. Your saved work stays on this device.`}
        action={{
          label: "Reload",
          onClick: () => reset(),
        }}
        secondaryAction={{
          label: "Go back",
          onClick: () => {
            if (window.history.length > 1) window.history.back();
            else reset();
          },
        }}
      />
    </div>
  );
}
