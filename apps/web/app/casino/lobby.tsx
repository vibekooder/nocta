'use client';

import { cn } from '@nocta/ui';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Art, GAME_THEME, type ArtName } from '@/components/game-art';
import { GameCard } from '@/components/game-card';
import { RailTitle } from '@/components/game-rail';
import { LiveBets } from '@/components/live-feed';
import { useCatalogue } from '@/lib/games';
import { GAMES } from '@/lib/nav';

const SECTIONS = ([
  { tags: ['Slot'], label: 'Slots', art: 'market' },
  { tags: ['Live room', 'Original'], label: 'Originals', art: 'dice' },
  { tags: ['Table'], label: 'Table games', art: 'blackjack' },
] as { tags: string[]; label: string; art: ArtName }[])
  .map((s) => ({ ...s, games: s.tags.flatMap((t) => GAMES.filter((g) => GAME_THEME[g.slug]?.tag === t)) }))
  .filter((s) => s.games.length > 0);
const FILTERS: { id: string; label: string; art?: ArtName; count: number }[] = [
  { id: 'all', label: 'All games', count: GAMES.length },
  ...SECTIONS.map((s) => ({ id: s.label, label: s.label, art: s.art, count: s.games.length })),
];

export function Lobby() {
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const cat = useCatalogue();
  const edge = (slug: string) => cat?.games.find((g) => g.code === slug)?.houseEdge;
  const list = useMemo(() => (SECTIONS.find((s) => s.label === filter)?.games ?? GAMES).filter((g) =>
    (!q.trim() || `${g.name} ${g.blurb}`.toLowerCase().includes(q.trim().toLowerCase()))), [filter, q]);

  const grid = (games: readonly (typeof GAMES)[number][]) => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-6">
      {games.map((g) => {
        const e = edge(g.slug);
        return <GameCard key={g.slug} className="reveal" slug={g.slug} name={g.name} blurb={g.blurb} rtp={e === undefined ? undefined : (1 - e) * 100} />;
      })}
    </div>
  );

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <label className="flex h-11 min-w-56 flex-1 items-center gap-2 rounded-input bg-raised px-3.5 ring-accent focus-within:ring-2 md:max-w-sm">
          <Search size={16} className="text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games" aria-label="Search games"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
        </label>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Game type">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={cn('flex h-11 items-center gap-2 rounded-input px-4 text-sm font-semibold transition-colors',
                filter === f.id ? 'bg-hover text-ink' : 'bg-raised text-ink-2 hover:bg-overlay hover:text-ink')}>
              {f.art && <Art name={f.art} className="-ml-1.5 size-7" />}{f.label}<span className="text-xs text-ink-3 tabular">{f.count}</span>
            </button>
          ))}
        </div>
      </div>
      {filter === 'all' && !q.trim() ? SECTIONS.map((s) => (
        <section key={s.label} className="mt-9">
          <RailTitle art={s.art} title={s.label} count={s.games.length} />
          {grid(s.games)}
        </section>
      )) : list.length === 0 ? <p className="mt-8 text-sm text-ink-2">No games match “{q}”.</p> : <div className="mt-6">{grid(list)}</div>}
      <div className="mt-12"><LiveBets /></div>
    </>
  );
}
