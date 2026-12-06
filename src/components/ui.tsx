import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';
import { AlertCircle, CheckCircle2, Clock, Info } from 'lucide-react';
import type { BookingStatus } from '../domain/types';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-forest text-white hover:bg-forest-deep',
  secondary: 'bg-paper text-forest border border-forest/25 hover:border-forest hover:bg-muted-green',
  ghost: 'text-forest hover:bg-muted-green',
  danger: 'bg-danger text-white hover:bg-danger/90',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-sm)] px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_VARIANTS[variant]} ${className}`}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-[var(--radius-md)] border border-border bg-paper shadow-[var(--shadow-card)] ${className}`}>
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-charcoal">
        {label}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-text">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 text-xs text-danger">
          <AlertCircle size={14} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

const inputBase =
  'min-h-11 w-full rounded-[var(--radius-sm)] border bg-paper px-3 py-2 text-sm text-charcoal placeholder:text-muted-text/70 focus:border-forest focus:outline-none';

export function TextInput({
  invalid,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      {...props}
      aria-invalid={invalid || undefined}
      className={`${inputBase} ${invalid ? 'border-danger' : 'border-border'} ${className}`}
    />
  );
}

export function TextArea({
  invalid,
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      {...props}
      aria-invalid={invalid || undefined}
      className={`${inputBase} min-h-24 ${invalid ? 'border-danger' : 'border-border'} ${className}`}
    />
  );
}

export function SelectInput({
  invalid,
  className = '',
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      {...props}
      aria-invalid={invalid || undefined}
      className={`${inputBase} ${invalid ? 'border-danger' : 'border-border'} ${className}`}
    >
      {children}
    </select>
  );
}

const STATUS_STYLES: Record<BookingStatus, { label: string; className: string }> = {
  PENDING: { label: 'Pending', className: 'bg-amber/20 text-amber-ink' },
  ACCEPTED: { label: 'Accepted', className: 'bg-muted-green text-forest' },
  SCHEDULED: { label: 'Scheduled', className: 'bg-muted-green text-forest' },
  IN_PROGRESS: { label: 'In progress', className: 'bg-forest text-white' },
  COMPLETED: { label: 'Completed', className: 'bg-forest/10 text-forest' },
  REJECTED: { label: 'Rejected', className: 'bg-danger/10 text-danger' },
  CANCELLED: { label: 'Cancelled', className: 'bg-charcoal/10 text-charcoal' },
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  const s = STATUS_STYLES[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${s.className}`}>
      {s.label}
    </span>
  );
}

export function AvailabilityBadge({
  availability,
}: {
  availability: 'available' | 'temporarily_unavailable' | 'unavailable';
}) {
  const map = {
    available: { label: 'Available', icon: CheckCircle2, className: 'text-forest' },
    temporarily_unavailable: { label: 'Temporarily unavailable', icon: Clock, className: 'text-warning' },
    unavailable: { label: 'Unavailable', icon: AlertCircle, className: 'text-danger' },
  } as const;
  const item = map[availability];
  const Icon = item.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${item.className}`}>
      <Icon size={16} aria-hidden="true" />
      {item.label}
    </span>
  );
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'error' | 'success' | 'warning';
  children: ReactNode;
}) {
  const styles = {
    info: 'border-forest/20 bg-muted-green text-charcoal',
    error: 'border-danger/30 bg-danger/5 text-danger',
    success: 'border-forest/30 bg-muted-green text-forest',
    warning: 'border-amber/50 bg-amber/10 text-charcoal',
  } as const;
  const Icon = tone === 'error' ? AlertCircle : tone === 'success' ? CheckCircle2 : Info;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex gap-3 rounded-[var(--radius-sm)] border p-4 text-sm ${styles[tone]}`}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-md)] border border-dashed border-forest/30 bg-paper/60 p-8">
      <div className="text-forest/70" aria-hidden="true">
        {icon}
      </div>
      <h3 className="text-xl">{title}</h3>
      {children && <p className="max-w-prose text-sm text-muted-text">{children}</p>}
      {action}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-muted-text">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-forest/30 border-t-forest" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  danger,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/40 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-[var(--radius-lg)] bg-paper p-6 shadow-xl">
        <h2 id={titleId} className="text-2xl">
          {title}
        </h2>
        <p className="mt-2 text-sm text-muted-text">{description}</p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel}>
            Keep it
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Accra' });
}
