'use client';

import { cn } from '@/lib/utils';

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-[11.5px] font-medium text-ink-soft">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[10.5px] leading-relaxed text-muted">{hint}</span>}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-4 py-2', disabled && 'opacity-55')}>
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium">{label}</div>
        {description && <div className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-full transition',
          checked ? 'bg-accent' : 'bg-[#dcd9d1]',
          disabled && 'cursor-not-allowed',
        )}
      >
        <span
          className={cn(
            'absolute top-[3px] h-4 w-4 rounded-full bg-white shadow-sm transition-all',
            checked ? 'left-[19px]' : 'left-[3px]',
          )}
        />
      </button>
    </div>
  );
}

export function Section({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('card overflow-hidden', className)}>
      <div className="flex items-start justify-between gap-4 border-b border-line-soft px-5 py-4">
        <div>
          <h2 className="text-[13.5px] font-medium">{title}</h2>
          {description && <p className="mt-1 text-[11px] leading-relaxed text-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Modal({
  open,
  title,
  onClose,
  onConfirm,
  confirmText = '保存',
  busy,
  children,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: () => void;
  confirmText?: string;
  busy?: boolean;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 backdrop-blur-[2px] sm:items-center">
      <div
        className={cn(
          'w-full animate-fade rounded-2xl border border-line bg-surface shadow-2xl',
          wide ? 'max-w-[720px]' : 'max-w-[460px]',
        )}
      >
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-3.5">
          <h3 className="text-[14px] font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-black/5 hover:text-ink">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="max-h-[65vh] overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex justify-end gap-2 border-t border-line-soft px-5 py-3.5">
          <button onClick={onClose} className="btn-ghost">
            取消
          </button>
          <button onClick={onConfirm} disabled={busy} className="btn-primary">
            {busy ? '保存中…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EmptyHint({ children }: { children: React.ReactNode }) {
  return <p className="py-10 text-center text-[12px] leading-relaxed text-muted">{children}</p>;
}
