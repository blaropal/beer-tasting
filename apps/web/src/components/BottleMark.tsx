type Props = { className?: string; strokeWidth?: number };

/**
 * The beer bottle from the favicon, drawn in the current text colour. In the
 * Christmas theme it wears a Santa hat (`.festive-only`, index.css).
 */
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
      <g className="festive-only" stroke="none">
        <path d="M13.3 3.9C13.8.4 18.5-.2 21.6 2.4L18.7 3.9z" fill="#c8343f" />
        <rect x="12.4" y="3.5" width="7.2" height="1.9" rx=".95" fill="#eef1ec" />
        <circle cx="22" cy="2.8" r="1.25" fill="#eef1ec" />
      </g>
    </svg>
  );
}
