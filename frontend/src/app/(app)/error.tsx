"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/ErrorState";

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
  useEffect(() => {
    console.error("[AppScreenError]", error);
  }, [error]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center py-8">
      <ErrorState
        title="This screen ran into a problem"
        message="Your saved sales and stock are safe on this device. Tap below to try loading this screen again."
        onRetry={reset}
      />
    </div>
  );
}
