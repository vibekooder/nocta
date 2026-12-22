'use client';

import { cn } from '@nocta/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { shelf, shelfHref, type Game } from '@/lib/shelves';
import { Art, type ArtName } from './game-art';
import { GameCard, POSTER_ROW } from './game-card';

export function RailTitle({ art, title, count, children }: { art?: ArtName; title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2.5">
      {art && <Art name={art} className="-my-2 size-9 md:size-10" />}
      <h2 className="truncate font-display text-lg font-extrabold tracking-[-0.03em] md:text-xl">{title}</h2>
      {count !== undefined && <span className="rounded-full bg-raised px-2 py-0.5 text-xs font-semibold tabular text-ink-2">{count}</span>}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}

/** A row of posters that scrolls sideways, with arrows on desktop and swipe on touch. `lead` stays put at the start on wide screens. */
export function GameRail({ art, title, href, games, lead }: { art: ArtName; title: string; href?: string; games: readonly Game[]; lead?: ReactNode }) {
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
  }, [measure, games.length]);
  const page = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.85, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  return (
    <section>
      <RailTitle art={art} title={title}>
        {href && <Link href={href} className="flex h-9 items-center rounded-input bg-raised px-3.5 text-[13px] font-semibold whitespace-nowrap text-ink-2 hover:bg-overlay hover:text-ink">View all</Link>}
        {!(edge.start && edge.end) && (
          <span className="hidden overflow-hidden rounded-input bg-raised md:flex">
            {([[-1, ChevronLeft, 'Scroll back', edge.start], [1, ChevronRight, 'Scroll on', edge.end]] as const).map(([dir, Icon, label, off]) => (
              <button key={label} type="button" onClick={() => page(dir)} disabled={off} aria-label={`${label}: ${title}`}
                className="grid h-9 w-10 place-items-center text-ink-2 transition-colors hover:bg-overlay hover:text-ink disabled:opacity-35"><Icon size={18} /></button>
            ))}
          </span>
        )}
      </RailTitle>
      <div className={cn(lead && 'flex flex-col gap-3 lg:flex-row')}>
        {lead}
        <ul ref={track} onScroll={measure}
          className={cn('-mx-4 -my-2 grid min-w-0 snap-x snap-mandatory scroll-pl-4 grid-flow-col gap-2.5 overflow-x-auto px-4 py-3 [scrollbar-width:none] md:mx-0 md:scroll-pl-0 md:gap-3 md:px-0', lead ? 'auto-cols-[31%] sm:auto-cols-[22%] lg:flex-1 lg:auto-cols-[calc((100%-2.25rem)/4)] xl:auto-cols-[calc((100%-3rem)/5)]' : POSTER_ROW)}
          style={{ maskImage: `linear-gradient(90deg, ${edge.start ? '#000' : 'transparent'} 0, #000 28px, #000 calc(100% - 28px), ${edge.end ? '#000' : 'transparent'} 100%)` }}>
          {games.map((g, i) => <li key={g.slug} className="animate-tile snap-start" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}><GameCard slug={g.slug} name={g.name} blurb={g.blurb} /></li>)}
        </ul>
      </div>
    </section>
  );
}

/** One of the fixed shelves as a row. */
export function ShelfRail({ id, title, lead, without }: { id: string; title?: string; lead?: ReactNode; without?: string }) {
  const s = shelf(id);
  return <GameRail art={s.art} title={title ?? s.label} href={shelfHref(id)} games={without ? s.games.filter((g) => g.slug !== without) : s.games} lead={lead} />;
}
