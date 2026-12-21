import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from './cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink font-semibold shadow-[0_6px_22px_-8px_rgb(255_138_31/0.7)] hover:bg-accent-strong hover:shadow-glow active:translate-y-px',
  secondary: 'bg-overlay text-ink border border-subtle hover:bg-hover hover:border-strong active:translate-y-px',
  ghost: 'text-ink-2 hover:text-ink hover:bg-overlay',
  danger: 'bg-negative/15 text-negative border border-negative/30 hover:bg-negative/25',
};
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px]',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-7 text-[15px]',
};

/** Button styling for elements that are not buttons, such as links. */
export function buttonClasses({ variant = 'primary', size = 'md', className }: { variant?: Variant; size?: Size; className?: string } = {}) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-input font-medium transition-[background-color,border-color,box-shadow,transform,color] duration-150',
    variants[variant], sizes[size], className,
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, disabled, className, children, ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-input font-medium transition-[background-color,border-color,box-shadow,transform,color] duration-150',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant], sizes[size], className,
      )}
      {...rest}
    >
      {loading && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  );
});
