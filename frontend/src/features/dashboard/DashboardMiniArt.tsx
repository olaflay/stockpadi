import { useId } from "react";

type DashboardMiniArtKind = "cash" | "box" | "people" | "warning" | "sale" | "restock" | "expense";

/** Local vector objects: consistent lighting, no network or animation cost. */
export function DashboardMiniArt({ kind, className = "" }: { kind: DashboardMiniArtKind; className?: string }) {
  const id = useId().replace(/:/g, "");
  const front = `${id}-front`;
  const side = `${id}-side`;
  const warm = `${id}-warm`;
  return <svg aria-hidden="true" viewBox="0 0 110 90" className={className} fill="none">
    <defs>
      <linearGradient id={front} x1="20" y1="15" x2="75" y2="88" gradientUnits="userSpaceOnUse">
        <stop stopColor="var(--color-surface-container-high)" />
        <stop offset="1" stopColor="var(--color-on-surface-muted)" stopOpacity=".52" />
      </linearGradient>
      <linearGradient id={side} x1="40" y1="20" x2="100" y2="90" gradientUnits="userSpaceOnUse">
        <stop stopColor="var(--color-brand-container)" />
        <stop offset="1" stopColor="var(--color-brand-accent)" stopOpacity=".65" />
      </linearGradient>
      <linearGradient id={warm} x1="55" y1="25" x2="85" y2="75" gradientUnits="userSpaceOnUse">
        <stop stopColor={kind === "warning" ? "var(--color-warning-container)" : "var(--color-tertiary-container)"} />
        <stop offset="1" stopColor={kind === "warning" ? "var(--color-warning)" : "var(--color-tertiary)"} stopOpacity=".75" />
      </linearGradient>
    </defs>
    <ellipse cx="59" cy="80" rx="40" ry="5" fill="var(--color-on-surface)" opacity=".07" />
    {kind === "cash" || kind === "expense" ? <>
      <path d="m14 47 49-16 29 15-48 18-30-17Z" fill={`url(#${front})`} />
      <path d="M14 47v13l30 17V64L14 47Z" fill={`url(#${side})`} />
      <path d="m44 64 48-18v13L44 77V64Z" fill={`url(#${front})`} />
      <path d="m18 43 46-15 25 13-45 17-26-15Z" fill="var(--color-surface-container-high)" />
      <ellipse cx="54" cy="43" rx="12" ry="5" transform="rotate(-16 54 43)" fill={`url(#${side})`} />
      <path d="M74 30v28c0 5 18 5 18 0V30H74Z" fill={`url(#${warm})`} />
      <ellipse cx="83" cy="30" rx="9" ry="4" fill="var(--color-warning-container)" />
      <path d="M76 42c4 2 10 2 14 0m-14 7c4 2 10 2 14 0" stroke="var(--color-warning)" opacity=".4" />
    </> : kind === "people" ? <>
      <rect x="23" y="19" width="55" height="58" rx="9" transform="rotate(-9 23 19)" fill={`url(#${front})`} />
      <rect x="27" y="15" width="55" height="58" rx="9" transform="rotate(4 27 15)" fill="var(--color-surface-container-high)" />
      <circle cx="52" cy="34" r="9" fill={`url(#${side})`} />
      <path d="M37 57c0-17 30-17 30 0v3H37v-3Z" fill={`url(#${side})`} />
      <circle cx="82" cy="64" r="15" fill={`url(#${warm})`} />
      <path d="M77 64h10m-5-5v10" stroke="var(--color-on-warning-container)" strokeWidth="2" strokeLinecap="round" />
    </> : <>
      <path d="m22 35 34-17 34 17-34 18-34-18Z" fill="var(--color-surface-container-high)" />
      <path d="M22 35v29l34 17V53L22 35Z" fill={`url(#${front})`} />
      <path d="M56 53v28l34-17V35L56 53Z" fill={`url(#${side})`} />
      <path d="m44 24 34 17v14l-9 5V46L35 29l9-5Z" fill="var(--color-brand-container)" />
      <path d="m30 58 15 7" stroke="var(--color-on-surface-muted)" strokeWidth="2" strokeLinecap="round" opacity=".35" />
      {kind === "warning" && <>
        <path d="M86 48c-2-3-5-3-7 0L66 70c-2 3 0 6 4 6h26c4 0 6-3 4-6L86 48Z" fill={`url(#${warm})`} />
        <path d="M83 56v8m0 5v1" stroke="var(--color-on-warning-container)" strokeWidth="3" strokeLinecap="round" />
      </>}
    </>}
  </svg>;
}
