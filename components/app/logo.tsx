/** SignalDesk mark: a signal rising out of a desk line. Pure currentColor. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none">
      <rect x="0.75" y="0.75" width="22.5" height="22.5" rx="6" fill="currentColor" />
      <path d="M6 16.5h12" stroke="var(--background)" strokeWidth="1.75" strokeLinecap="round" />
      <path
        d="M8 13.5l2.5-3 2.5 2 3-4.5"
        stroke="var(--background)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
