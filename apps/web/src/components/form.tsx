import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';

/** Underline inputs and flat buttons (DESIGN.md §11.6). */

const inputClass =
  'h-12 w-full rounded-none border-0 border-b border-border bg-transparent px-0 text-lg text-text placeholder:text-faint focus:border-b-2 focus:border-accent focus-visible:outline-none aria-invalid:border-accent';

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: string;
  placeholder?: string;
  type?: 'text' | 'password';
  inputMode?: 'text' | 'decimal' | 'numeric';
  autoComplete?: string;
  className?: string;
  inputClassName?: string;
  multiline?: boolean;
};

export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder,
  type = 'text',
  inputMode,
  autoComplete = 'off',
  className = '',
  inputClassName = '',
  multiline = false,
}: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  const shared = {
    id,
    value,
    placeholder,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
  };
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="font-mono text-sm text-muted">
        {label}
      </label>
      {multiline ? (
        <textarea
          {...shared}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} h-auto resize-none py-2 text-base ${inputClassName}`}
        />
      ) : (
        <input
          {...shared}
          type={type}
          inputMode={inputMode}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} ${inputClassName}`}
        />
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'text';
  arrow?: boolean;
  children: ReactNode;
};

const buttonClass = {
  primary:
    'flex h-14 items-center justify-between gap-4 rounded-sm bg-accent px-5 text-lg font-semibold text-on-accent hover:bg-accent-hover disabled:bg-surface disabled:text-muted',
  secondary:
    'flex h-12 items-center justify-between gap-3 rounded-sm border border-border px-4 font-medium text-text hover:border-text-2 disabled:text-faint',
  text: 'min-h-11 px-1 font-medium text-accent hover:text-accent-hover disabled:text-faint',
};

export function Button({
  variant = 'secondary',
  arrow = false,
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={`${buttonClass[variant]} ${className}`} {...rest}>
      {children}
      {arrow && <span aria-hidden="true">→</span>}
    </button>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-accent">
      {children}
    </p>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-display text-6xl leading-[0.9] font-extrabold uppercase">{children}</h1>
  );
}
