'use client';

import { cn } from '@nocta/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Art, type ArtName } from './game-art';

export function RailTitle({ art, title, count, children }: { art: ArtName; title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-3 md:mb-4">
      <Art name={art} className="-my-2 size-11 md:size-13" />
      <h2 className="font-display text-xl font-extrabold tracking-[-0.03em] md:text-2xl">{title}</h2>
      {count !== undefined && <span className="rounded-full bg-raised px-2.5 py-1 text-xs font-semibold tabular text-ink-2">{count}</span>}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}

/**
 * A row of tiles that scrolls sideways, with arrows on desktop and swipe on touch. `rows` stacks tiles two high.
 * `lead` stays put at the start on wide screens. Tiles set their own size through `item`.
 */
export function GameRail({ art, title, count, item, rows = 1, lead, children }: { art: ArtName; title: string; count: number; item: string; rows?: 1 | 2; lead?: ReactNode; children: ReactNode[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const t = track.current;
    if (t) setEdge({ start: t.scrollLeft < 8, end: t.scrollLeft + t.clientWidth > t.scrollWidth - 8 });
  }, []);
  useEffect(() => {
    measure();
    const o = new ResizeObserver(measure); o.observe(track.current!);
    return () => o.disconnect();
  }, [measure, count]);
  const page = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.85, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  return (
    <section>
      <RailTitle art={art} title={title} count={count}>
        <Link href="/casino" className="rounded-input bg-raised px-3.5 py-2 text-sm font-semibold whitespace-nowrap text-ink-2 hover:bg-overlay hover:text-ink">View all</Link>
        {!(edge.start && edge.end) && ([[-1, ChevronLeft, 'Scroll back', edge.start], [1, ChevronRight, 'Scroll on', edge.end]] as const).map(([dir, Icon, label, off]) => (
          <button key={label} type="button" onClick={() => page(dir)} disabled={off} aria-label={`${label}: ${title}`}
            className="hidden size-9 place-items-center rounded-input bg-raised text-ink-2 transition-colors hover:bg-overlay hover:text-ink disabled:opacity-35 md:grid"><Icon size={18} /></button>
        ))}
      </RailTitle>
      <div className={cn(lead && 'flex flex-col gap-3 lg:flex-row lg:gap-4')}>
        {lead}
        <ul ref={track} onScroll={measure}
          className={cn('-mx-4 -my-2 grid min-w-0 snap-x snap-mandatory scroll-pl-4 grid-flow-col gap-3 overflow-x-auto px-4 py-4 [scrollbar-width:none] md:mx-0 md:scroll-pl-0 md:gap-4 md:px-0', lead && 'lg:flex-1', rows === 2 && 'grid-rows-2', item)}
          style={{ maskImage: `linear-gradient(90deg, ${edge.start ? '#000' : 'transparent'} 0, #000 28px, #000 calc(100% - 28px), ${edge.end ? '#000' : 'transparent'} 100%)` }}>
          {children.map((c, i) => <li key={i} className="snap-start">{c}</li>)}
        </ul>
      </div>
    </section>
  );
}
