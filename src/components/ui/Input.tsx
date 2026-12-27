import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { Search, X } from 'lucide-react';

interface BaseFieldProps {
  /** Visible accessible label. Required unless using aria-label on SearchField. */
  label: string;
  /** Optional supporting help text shown below the control when there is no error. */
  hint?: string;
  /** Validation error message; marks control `aria-invalid="true"` when present. */
  error?: string;
  /** Optional leading icon rendered inside the input start edge (RTL-safe). */
  leadingIcon?: ReactNode;
  /** Optional trailing slot rendered inside the input end edge (RTL-safe). */
  trailingSlot?: ReactNode;
  /** Use tabular monospace font (ideal for usernames, codes, numbers). */
  mono?: boolean;
}

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>,
    BaseFieldProps {
  id?: string;
}

/**
 * Accessible labeled text input with hint, error, required state, and logical RTL padding.
 */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { id, label, hint, error, required, leadingIcon, trailingSlot, mono, className = '', ...rest },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-msg`;
  const hasMessage = Boolean(error || hint);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-[13px] font-medium text-[var(--label)]">
        {label}
        {required && (
          <span className="ms-1 text-[var(--danger)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div className="relative flex items-center">
        {leadingIcon && (
          <span className="pointer-events-none absolute start-3 flex items-center text-[var(--label-tertiary)]">
            {leadingIcon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          className={`hig-input h-11 w-full text-[14px] ${leadingIcon ? 'ps-9' : 'ps-3.5'} ${
            trailingSlot ? 'pe-10' : 'pe-3.5'
          } ${mono ? 'font-mono-tabular' : ''} ${
            error ? '!border-[var(--danger)] focus:!shadow-[0_0_0_3px_var(--danger-soft)]' : ''
          } ${className}`.trim()}
          {...rest}
        />
        {trailingSlot && (
          <span className="absolute end-2 flex items-center">{trailingSlot}</span>
        )}
      </div>
      {hasMessage && (
        <p
          id={messageId}
          role={error ? 'alert' : undefined}
          className={`m-0 text-[12px] leading-snug ${
            error ? 'font-medium text-[var(--danger)]' : 'text-[var(--label-secondary)]'
          }`}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
});

export interface TextareaFieldProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'>,
    Omit<BaseFieldProps, 'leadingIcon' | 'trailingSlot'> {
  id?: string;
}

/**
 * Accessible labeled multi-line textarea consuming semantic design tokens.
 */
export const TextareaField = forwardRef<HTMLTextAreaElement, TextareaFieldProps>(
  function TextareaField({ id, label, hint, error, required, mono, className = '', ...rest }, ref) {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    const messageId = `${fieldId}-msg`;
    const hasMessage = Boolean(error || hint);

    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={fieldId} className="text-[13px] font-medium text-[var(--label)]">
          {label}
          {required && (
            <span className="ms-1 text-[var(--danger)]" aria-hidden="true">
              *
            </span>
          )}
        </label>
        <textarea
          ref={ref}
          id={fieldId}
          required={required}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          className={`hig-input min-h-[88px] w-full p-3 text-[14px] ${
            mono ? 'font-mono-tabular' : ''
          } ${
            error ? '!border-[var(--danger)] focus:!shadow-[0_0_0_3px_var(--danger-soft)]' : ''
          } ${className}`.trim()}
          {...rest}
        />
        {hasMessage && (
          <p
            id={messageId}
            role={error ? 'alert' : undefined}
            className={`m-0 text-[12px] leading-snug ${
              error ? 'font-medium text-[var(--danger)]' : 'text-[var(--label-secondary)]'
            }`}
          >
            {error || hint}
          </p>
        )}
      </div>
    );
  }
);

export interface SearchFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  value: string;
  onChange: (nextValue: string) => void;
  /** Accessible label for screen readers. */
  ariaLabel: string;
  /** Compact height variant for dense sidebar filters. */
  compact?: boolean;
}

/**
 * Controlled search field with logical RTL icon placement and one-tap clear button.
 */
export function SearchField({
  value,
  onChange,
  ariaLabel,
  compact = false,
  className = '',
  placeholder = 'Search...',
  ...rest
}: SearchFieldProps) {
  return (
    <div className="relative flex items-center">
      <Search
        className={`pointer-events-none absolute ${compact ? 'start-3 h-3.5 w-3.5' : 'start-3.5 h-4 w-4'} text-[var(--label-tertiary)]`}
        aria-hidden="true"
      />
      <input
        type="search"
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`hig-input w-full ${
          compact ? 'h-9 ps-9 pe-8 text-[13.5px]' : 'h-11 ps-10 pe-10 text-[14px]'
        } ${className}`.trim()}
        {...rest}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="btn-plain absolute end-1.5 grid h-7 w-7 place-items-center rounded-full cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
