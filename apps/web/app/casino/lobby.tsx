'use client';

import { cn } from '@nocta/ui';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { GAME_THEME } from '@/components/game-art';
import { GameCard } from '@/components/game-card';
import { LiveBets } from '@/components/live-feed';
import { useCatalogue } from '@/lib/games';
import { GAMES } from '@/lib/nav';

const FILTERS = [
  { id: 'all', label: 'All games' },
  { id: 'Slot', label: 'Slots' },
  { id: 'Original', label: 'Originals' },
  { id: 'Table', label: 'Table games' },
  { id: 'Live room', label: 'Live room' },
] as const;

export function Lobby() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [q, setQ] = useState('');
  const cat = useCatalogue();
  const edge = (slug: string) => cat?.games.find((g) => g.code === slug)?.houseEdge;
  const list = useMemo(() => GAMES.filter((g) =>
    (filter === 'all' || GAME_THEME[g.slug]?.tag === filter) &&
    (!q.trim() || `${g.name} ${g.blurb}`.toLowerCase().includes(q.trim().toLowerCase()))), [filter, q]);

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
              className={cn('h-11 rounded-input px-4 text-sm font-semibold transition-colors',
                filter === f.id ? 'bg-hover text-ink' : 'bg-raised text-ink-2 hover:bg-overlay hover:text-ink')}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? <p className="mt-8 text-sm text-ink-2">No games match “{q}”.</p> : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {list.map((g) => {
            const e = edge(g.slug);
            return <GameCard key={g.slug} slug={g.slug} name={g.name} blurb={g.blurb} rtp={e === undefined ? undefined : (1 - e) * 100} />;
          })}
        </div>
      )}
      <div className="mt-12"><LiveBets /></div>
    </>
  );
}
