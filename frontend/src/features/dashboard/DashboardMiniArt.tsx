type DashboardMiniArtKind = "cash" | "box" | "people" | "warning" | "sale" | "restock" | "expense";

/** Tiny token-coloured vector art keeps dashboard tiles quick on low-data phones. */
export function DashboardMiniArt({ kind, className = "" }: { kind: DashboardMiniArtKind; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 72 64" className={className} fill="none">
      <ellipse cx="36" cy="57" rx="27" ry="5" fill="var(--color-on-surface)" opacity=".08" />
      {kind === "cash" || kind === "expense" ? (
        <>
          <path d="M13 25 42 13l19 9-29 13-19-10Z" fill="var(--color-brand-container)" />
          <path d="M13 25v19l19 10V35L13 25Z" fill="var(--color-brand-accent)" />
          <path d="M32 35v19l29-13V22L32 35Z" fill="var(--color-brand-accent)" opacity=".72" />
          <circle cx="48" cy="18" r="8" fill="var(--color-warning-container)" />
          <circle cx="48" cy="18" r="4.5" fill="var(--color-warning)" />
        </>
      ) : kind === "box" || kind === "restock" ? (
        <>
          <path d="m12 25 24-13 24 13-24 13-24-13Z" fill="var(--color-brand-container)" />
          <path d="M12 25v21l24 13V38L12 25Z" fill="var(--color-brand-accent)" />
          <path d="M36 38v21l24-13V25L36 38Z" fill="var(--color-brand-accent)" opacity=".7" />
          <path d="m25 18 24 13" stroke="var(--color-on-brand-container)" strokeWidth="2" opacity=".55" />
        </>
      ) : kind === "people" ? (
        <>
          <circle cx="28" cy="22" r="10" fill="var(--color-credit-container)" />
          <circle cx="48" cy="25" r="8" fill="var(--color-credit)" opacity=".72" />
          <path d="M10 52c0-10 8-17 18-17s18 7 18 17v2H10v-2Z" fill="var(--color-credit)" />
          <path d="M41 38c9-1 17 5 19 14v2H48c0-6-2-12-7-16Z" fill="var(--color-credit-container)" />
          <rect x="26" y="42" width="18" height="12" rx="6" fill="var(--color-surface)" opacity=".85" />
        </>
      ) : kind === "warning" ? (
        <>
          <path d="m12 25 24-13 24 13-24 13-24-13Z" fill="var(--color-warning-container)" />
          <path d="M12 25v21l24 13V38L12 25Z" fill="var(--color-warning)" />
          <path d="M36 38v21l24-13V25L36 38Z" fill="var(--color-warning)" opacity=".72" />
          <path d="m52 10 11 19H41l11-19Z" fill="var(--color-danger-container)" />
          <path d="M52 16v6m0 3v.5" stroke="var(--color-on-danger-container)" strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M17 11h29l10 10v31H17V11Z" fill="var(--color-brand-container)" />
          <path d="M46 11v11h10L46 11Z" fill="var(--color-brand-accent)" />
          <path d="M25 31h22M25 38h18" stroke="var(--color-brand-accent)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="52" cy="48" r="12" fill="var(--color-success-container)" />
          <path d="m47 48 3.5 3.5L57 45" stroke="var(--color-success)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}
