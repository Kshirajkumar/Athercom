import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const ALERT_STYLES: Record<AlertTone, string> = {
  info: 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-text)]/20',
  success: 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/20',
  warning: 'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/25',
  danger: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/25',
};

const ALERT_ICONS: Record<AlertTone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle,
};

export interface AlertProps {
  /** Semantic tone communicating status without relying on color alone (always paired with icon). */
  tone?: AlertTone;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

/**
 * Inline status alert with semantic icon and ARIA role (`alert` for danger, `status` otherwise).
 */
export function Alert({ tone = 'info', children, action, className = '' }: AlertProps) {
  const Icon = ALERT_ICONS[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2.5 text-[13px] font-medium leading-snug ${ALERT_STYLES[tone]} ${className}`.trim()}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export interface BadgeProps {
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
  children: ReactNode;
  className?: string;
}

const BADGE_STYLES: Record<NonNullable<BadgeProps['tone']>, string> = {
  neutral: 'bg-[var(--fill-tertiary)] text-[var(--label-secondary)]',
  accent: 'bg-[var(--accent-soft)] text-[var(--accent-text)]',
  success: 'bg-[var(--success-soft)] text-[var(--success)]',
  warning: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  danger: 'bg-[var(--danger-soft)] text-[var(--danger)]',
};

/**
 * Compact semantic label for short metadata or status indicators. Never use for long sentences.
 */
export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-[6px] px-2 py-0.5 text-[11.5px] font-semibold tracking-[0.01em] ${BADGE_STYLES[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

/**
 * Accessible loading placeholder respecting reduced-motion preferences.
 */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-[var(--radius-sm)] bg-[var(--fill-tertiary)] ${className}`.trim()}
    />
  );
}

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Accessible modal sheet with Escape dismissal, initial focus capture,
 * focus restoration on close, and frosted functional glass surface.
 */
export function Dialog({ open, title, description, onClose, children }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  // Keep the latest close handler without restarting the focus-management effect.
  // Parent renders (including visualViewport changes when the mobile keyboard opens)
  // must never run the cleanup and restore focus away from the active input.
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), button:not([disabled])'
      );
      (focusable ?? panelRef.current)?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) {
          e.preventDefault();
          panelRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="glass-sheet animate-sheet flex max-h-[min(86dvh,calc(var(--app-height,100dvh)-24px))] w-full max-w-[420px] flex-col gap-4 overflow-y-auto rounded-[var(--radius-lg)] p-5 sm:p-6 outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="m-0 text-[20px] leading-tight font-bold tracking-[-0.02em] text-[var(--label)]"
            >
              {title}
            </h2>
            {description && (
              <p className="m-0 mt-1 text-[13px] leading-snug text-[var(--label-secondary)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="btn-plain grid h-9 w-9 shrink-0 place-items-center rounded-full cursor-pointer sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

/**
 * Centered empty-state template guiding users to their next meaningful action.
 */
export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="m-auto flex max-w-[320px] flex-col items-center gap-3 px-6 py-8 text-center">
      {icon && (
        <div className="grid h-12 w-12 place-items-center rounded-[14px] bg-[var(--fill-tertiary)] text-[var(--label-secondary)]">
          {icon}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-[17px] font-semibold tracking-[-0.015em] text-[var(--label)]">
          {title}
        </h3>
        <p className="m-0 text-[14px] leading-relaxed text-[var(--label-secondary)]">
          {description}
        </p>
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
