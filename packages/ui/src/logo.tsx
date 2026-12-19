import { useId } from 'react';
import { cn } from './cn';

/** Nocta mark: a circle cut by an offset circle, leaving a crescent with a sharp inner edge. */
export function NoctaMark({ size = 24, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={cn('text-accent', className)} aria-hidden>
      <defs>
        <mask id={`m${id}`}>
          <rect width="32" height="32" fill="white" />
          <circle cx="21" cy="12" r="10" fill="black" />
        </mask>
      </defs>
      <circle cx="16" cy="16" r="13" fill="currentColor" mask={`url(#m${id})`} />
    </svg>
  );
}

export function NoctaLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <NoctaMark />
      <span className="font-display text-[19px] font-semibold tracking-[-0.03em] text-ink">nocta</span>
    </span>
  );
}
