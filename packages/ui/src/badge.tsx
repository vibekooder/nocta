import type { HTMLAttributes } from 'react';
import { cn } from './cn';

type Tone = 'neutral' | 'accent' | 'positive' | 'negative' | 'info' | 'sandbox';
const tones: Record<Tone, string> = {
  neutral: 'bg-overlay text-ink-2 border-subtle',
  accent: 'bg-accent/10 text-accent border-accent/30',
  positive: 'bg-positive/10 text-positive border-positive/30',
  negative: 'bg-negative/10 text-negative border-negative/30',
  info: 'bg-info/10 text-info border-info/30',
  sandbox: 'bg-sandbox/10 text-sandbox border-sandbox/30',
};

export function Badge({ tone = 'neutral', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium', tones[tone], className)} {...rest} />;
}
