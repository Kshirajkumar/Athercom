import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { computeSlidingThumbOffset } from '../../utils/liquid';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  compact?: boolean;
}

/**
 * Accessible segmented tablist with spring-animated sliding Liquid Glass thumb
 * and roving ArrowLeft/ArrowRight/Home/End keyboard navigation.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  compact = false,
}: SegmentedControlProps<T>) {
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const offsetPct = computeSlidingThumbOffset(activeIdx, options.length);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % options.length;
    if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + options.length) % options.length;
    if (e.key === 'Home') nextIdx = 0;
    if (e.key === 'End') nextIdx = options.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = options[nextIdx];
      onChange(target.value);
      buttonsRef.current[nextIdx]?.focus();
    }
  };

  return (
    <div role="tablist" aria-label={ariaLabel} className="segment-track p-1">
      <div
        className="relative grid"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {/* Sliding active glass thumb */}
        <span
          aria-hidden="true"
          className="segment-thumb pointer-events-none absolute top-0 bottom-0 left-0"
          style={{
            width: `${100 / options.length}%`,
            transform: `translate3d(${offsetPct}%, 0, 0)`,
          }}
        />
        {options.map((opt, idx) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              ref={(el) => {
                buttonsRef.current[idx] = el;
              }}
              type="button"
              role="tab"
              tabIndex={active ? 0 : -1}
              aria-selected={active}
              onClick={() => onChange(opt.value)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`relative z-10 min-w-0 truncate ${compact ? 'h-8 text-[clamp(11px,2.9vw,12.5px)] px-1 sm:px-2' : 'h-9 text-[clamp(11.5px,3vw,13px)] px-1.5 sm:px-2'} rounded-[9px] font-medium transition-colors duration-200 cursor-pointer ${
                active
                  ? 'font-semibold text-[var(--label)]'
                  : 'text-[var(--label-secondary)] hover:text-[var(--label)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface SwitchProps {
  checked: boolean;
  label: string;
  onChange: () => void;
  disabled?: boolean;
}

/**
 * Accessible capsule toggle switch following Apple HIG 50x30 dimensions and ARIA switch contract.
 */
export function ToggleSwitch({ checked, label, onChange, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-[30px] w-[50px] shrink-0 items-center rounded-full border border-white/25 transition-all duration-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        checked
          ? 'bg-[var(--accent-fill)] shadow-[0_0_14px_-4px_var(--mood-glow)]'
          : 'bg-[var(--fill-active)]'
      }`}
    >
      <span
        className={`inline-block h-[24px] w-[24px] transform rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.24)] transition-transform duration-300 ease-[var(--ease-spring)] ${
          checked ? 'translate-x-[22px] rtl:-translate-x-[22px]' : 'translate-x-[2px] rtl:-translate-x-[2px]'
        }`}
      />
    </button>
  );
}

export interface ListSectionProps {
  title?: string;
  footer?: string;
  children: ReactNode;
}

/**
 * Inset-grouped Liquid Glass list section with hairline dividers.
 */
export function ListSection({ title, footer, children }: ListSectionProps) {
  return (
    <section className="flex flex-col gap-1.5">
      {title && (
        <h3 className="m-0 px-3 text-[13px] font-medium text-[var(--label-secondary)]">
          {title}
        </h3>
      )}
      <div className="content-inset-group divide-y divide-[var(--separator)] overflow-hidden">
        {children}
      </div>
      {footer && (
        <p className="m-0 px-3 text-[12px] leading-snug text-[var(--label-tertiary)]">
          {footer}
        </p>
      )}
    </section>
  );
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  hideBackOnDesktop?: boolean;
  actions?: ReactNode;
  leading?: ReactNode;
}

/**
 * Sticky Liquid Glass toolbar header shared across list, detail, settings, and search screens.
 */
export function PageHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
  hideBackOnDesktop = false,
  actions,
  leading,
}: PageHeaderProps) {
  return (
    <header className="glass-bar flex min-h-14 shrink-0 items-center justify-between gap-2 border-b px-3 pt-[env(safe-area-inset-top)] sm:min-h-16 sm:gap-3 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            className={`btn-plain -ms-1.5 grid h-9 w-9 shrink-0 place-items-center rounded-full cursor-pointer sm:-ms-2 sm:h-10 sm:w-10 ${
              hideBackOnDesktop ? 'lg:hidden' : ''
            }`}
          >
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}
        {leading && <div className="shrink-0">{leading}</div>}
        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate text-[clamp(15.5px,3.8vw,17px)] leading-tight font-bold tracking-[-0.02em] text-[var(--label)]">
            {title}
          </h2>
          {subtitle && (
            <p className="m-0 truncate text-[12px] leading-snug text-[var(--label-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">{actions}</div>}
    </header>
  );
}
