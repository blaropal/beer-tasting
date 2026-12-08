type Props = { className?: string; strokeWidth?: number };

/** The beer bottle from the favicon, drawn in the current text colour. */
export function BottleMark({ className = '', strokeWidth = 2 }: Props) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M13.25 1.25h5.5v2.5h-5.5z" />
      <path d="M14 3.75v7.75c0 1.6-4 2.9-4 6.5v10.75c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V18c0-3.6-4-4.9-4-6.5V3.75" />
      <path d="M10 20h12v6h-12z" />
    </svg>
  );
}
