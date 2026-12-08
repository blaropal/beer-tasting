type Props = { className?: string; strokeWidth?: number };

/** The beer bottle from the favicon, drawn in the current text colour. */
export function BottleMark({ className = '', strokeWidth = 1.6 }: Props) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M13.1 4.9V3.4c0-.6.4-1 1-1h3.8c.6 0 1 .4 1 1v1.5z" />
      <path d="M13.6 4.9l-.25 6.7c0 2.2-1.65 2.9-1.65 5.6v11.1c0 .8.6 1.2 1.3 1.2h6.1c.7 0 1.3-.4 1.3-1.2V17.2c0-2.7-1.65-3.4-1.65-5.6l-.25-6.7" />
      <path d="M11.65 19.3h8.7M11.65 26.1h8.7" />
    </svg>
  );
}
