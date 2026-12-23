import { cn } from '@nocta/ui';
import type { ReactNode } from 'react';
import { Art, type ArtName } from './game-art';

/** What a list shows before it has anything in it: a picture, what will appear, and the next step. */
export function EmptyState({ art, title, children, action, className }: { art: ArtName; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center px-4 py-8 text-center', className)}>
      <Art name={art} className="size-24 opacity-90" />
      <p className="mt-3 text-base font-bold">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm leading-relaxed text-ink-2">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
