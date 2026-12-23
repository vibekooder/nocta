'use client';

import { cn } from '@nocta/ui';
import { useEffect, useState } from 'react';

/** Time left in digit boxes. Days show only when there are any. */
export function Countdown({ to, className, small }: { to: string; className?: string; small?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  if (left === 0) return <span className={cn('text-sm font-semibold', className)}>Counting the results</span>;
  const d = Math.floor(left / 86_400);
  const parts = [...(d ? [[d, 'd']] : []), [Math.floor(left / 3600) % 24, 'h'], [Math.floor(left / 60) % 60, 'm'], ...(d ? [] : [[left % 60, 's']])] as [number, string][];
  return (
    <span role="timer" aria-label={`Ends in ${parts.map(([n, u]) => `${n}${u}`).join(' ')}`} className={cn('inline-flex gap-1', className)}>
      {parts.map(([n, u]) => (
        <span key={u} aria-hidden className={cn('rounded-lg bg-black/40 text-center font-display font-extrabold tabular', small ? 'min-w-9 px-1.5 py-1 text-xs' : 'min-w-12 px-2 py-1.5 text-base')}>
          {String(n).padStart(2, '0')}<span className="ml-0.5 text-[0.7em] font-bold text-white/65">{u}</span>
        </span>
      ))}
    </span>
  );
}
