import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: ReactNode;
  error?: string;
  trailing?: ReactNode;
  /** Monospaced digits for amounts, codes and seeds. The label keeps the normal font. */
  mono?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, trailing, mono, className, id, ...rest }, ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && <label htmlFor={inputId} className="text-xs font-medium text-ink-2">{label}</label>}
      <div className={cn(
        'flex h-11 items-center rounded-input border bg-canvas/70 px-3 transition-colors focus-within:border-accent',
        error ? 'border-negative/60' : 'border-subtle',
      )}>
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${inputId}-msg` : undefined}
          className={cn('min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-3 md:text-sm', mono && 'font-mono')}
          {...rest}
        />
        {trailing}
      </div>
      {(error || hint) && (
        <p id={`${inputId}-msg`} className={cn('text-xs', error ? 'text-negative' : 'text-ink-3')}>{error ?? hint}</p>
      )}
    </div>
  );
});
