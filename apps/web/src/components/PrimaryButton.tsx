import type { ReactNode } from 'react';
import { Link } from 'react-router';

type Props = { to: string; children: ReactNode };

/** Full-width amber block, label left, arrow right (DESIGN.md §11.6). */
export function PrimaryLinkButton({ to, children }: Props) {
  return (
    <Link
      to={to}
      className="flex h-14 items-center justify-between rounded-sm bg-accent px-5 text-lg font-semibold text-on-accent hover:bg-accent-hover hover:text-on-accent"
    >
      {children}
      <span aria-hidden="true">→</span>
    </Link>
  );
}

export function SecondaryLinkButton({ to, children }: Props) {
  return (
    <Link
      to={to}
      className="flex h-14 items-center justify-between rounded-sm border border-border px-5 text-lg font-medium text-text hover:border-text-2 hover:text-text"
    >
      {children}
      <span aria-hidden="true">→</span>
    </Link>
  );
}
