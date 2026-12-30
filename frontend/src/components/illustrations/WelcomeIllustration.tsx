/** Brand mark emblem used on sign-in, account creation, and welcome headers. */
export function WelcomeIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden>
      {/* Primary market loop echoing app/icon.svg with crisp optical weight at 20-40px */}
      <path
        d="M24 11C16.82 11 11 16.82 11 24C11 31.18 16.82 37 24 37C31.18 37 37 31.18 37 24C37 20.1 35.28 16.6 32.56 14.2"
        stroke="currentColor"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      {/* Inner echo arc */}
      <path
        d="M18.2 24C18.2 20.8 20.8 18.2 24 18.2C27.2 18.2 29.8 20.8 29.8 24C29.8 27.2 27.2 29.8 24 29.8"
        stroke="currentColor"
        strokeOpacity="0.42"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Center shop anchor dot */}
      <circle cx="24" cy="24" r="2.75" fill="currentColor" />
      {/* Top-right spark accent */}
      <circle cx="35.2" cy="12.8" r="2.8" fill="currentColor" opacity="0.9" />
    </svg>
  );
}
