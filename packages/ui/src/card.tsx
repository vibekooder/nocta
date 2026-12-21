import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-card bg-raised shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]', className)} {...rest} />;
}

export function StatTile({ label, value, hint, className }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-4', className)}>
      <div className="text-xs font-semibold text-ink-3">{label}</div>
      <div className="mt-2 font-display text-xl font-extrabold tracking-[-0.03em] tabular text-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-2">{hint}</div>}
    </Card>
  );
}
