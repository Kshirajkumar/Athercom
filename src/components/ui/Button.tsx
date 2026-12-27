import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tinted'
  | 'ghost'
  | 'destructive'
  | 'destructive-tinted'
  | 'link';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual emphasis variant. Defaults to `'primary'`. */
  variant?: ButtonVariant;
  /** Size token controlling height and horizontal padding. Defaults to `'md'`. */
  size?: ButtonSize;
  /** When true, disables interaction, sets `aria-busy`, and shows a spinner without collapsing width. */
  loading?: boolean;
  /** Stretches button to 100% of container width when true. */
  fullWidth?: boolean;
  /** Optional icon rendered before the label. */
  leadingIcon?: ReactNode;
  /** Optional icon rendered after the label. */
  trailingIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn-prominent',
  secondary: 'btn-secondary',
  tinted: 'btn-tinted',
  ghost: 'btn-plain',
  destructive: 'btn-destructive',
  'destructive-tinted': 'btn-destructive-tinted',
  link: 'bg-transparent border-transparent text-[var(--accent-text)] hover:underline underline-offset-2 px-0',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] sm:min-h-0 h-8 px-3 text-[12.5px] rounded-[var(--radius-sm)] gap-1.5',
  md: 'h-10 px-4 text-[13.5px] rounded-[var(--radius-sm)] gap-2',
  lg: 'h-11 px-5 text-[14.5px] rounded-[var(--radius-sm)] gap-2',
  icon: 'h-10 w-10 sm:h-9 sm:w-9 p-0 rounded-[var(--radius-sm)]',
};

/**
 * Reusable action button following predictable variant, size, loading, and accessibility contracts.
 * Always defaults `type` to `'button'` unless explicitly set to `'submit'` or `'reset'`.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    fullWidth = false,
    disabled,
    type = 'button',
    leadingIcon,
    trailingIcon,
    className = '',
    children,
    ...rest
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading);
  const weightClass =
    variant === 'primary' || variant === 'destructive' || variant === 'tinted' || variant === 'destructive-tinted'
      ? 'font-semibold'
      : 'font-medium';

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap select-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
        VARIANT_CLASSES[variant]
      } ${variant === 'link' ? 'text-[13px]' : SIZE_CLASSES[size]} ${weightClass} ${
        fullWidth ? 'w-full' : ''
      } ${className}`.trim()}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leadingIcon
      )}
      {children}
      {!loading && trailingIcon}
    </button>
  );
});
