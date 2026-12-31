'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('spinner inline-block shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70', className)}
      style={{ width: size, height: size }}
    />
  );
}

export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex min-h-[70dvh] w-full flex-1 items-center justify-center text-label-2">
      <Spinner size={26} />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** iOS-style segmented control. The selected thumb slides between options. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { value: T; label: ReactNode }[];
  value: T | '';
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex rounded-full bg-fill p-1', className)}>
      {options.map((opt, i) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || (!value && i === 0) ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = (i + step + options.length) % options.length;
              onChange(options[next].value);
              (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
            }}
            className={cn(
              'relative isolate flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors',
              active ? 'text-label' : 'text-label-2 hover:text-label',
            )}
          >
            {active && (
              <motion.span
                layoutId={id}
                transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                className="absolute inset-0 -z-10 rounded-full bg-white shadow-[0_2px_8px_rgb(0_0_0/0.14)] dark:bg-white/20 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]"
              />
            )}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Alert-style confirmation, built on <dialog> for focus trapping and Escape. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-auto w-[min(22rem,calc(100vw-2rem))] bg-transparent text-label backdrop:bg-black/40"
    >
      <div className="glass glass-thick p-6 text-center">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <p className="mt-1.5 text-sm text-label-2">{message}</p>
        <div className="mt-5 flex gap-2.5">
          <button type="button" className="btn btn-quiet flex-1" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-danger flex-1" onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
