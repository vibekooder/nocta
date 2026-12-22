'use client';

import { buttonClasses, cn } from '@nocta/ui';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CrashLive } from '@/components/crash-live';
import { Art, type ArtName } from '@/components/game-art';
import { GameCard, POSTER_GRID } from '@/components/game-card';
import { GameRail, ShelfRail } from '@/components/game-rail';
import { LiveBets } from '@/components/live-feed';
import { useCatalogue } from '@/lib/games';
import { GAMES } from '@/lib/nav';
import { useFavourites, useRecent } from '@/lib/my-games';
import { SHELVES, shelfHref, type Game } from '@/lib/shelves';
import { Showcase } from './showcase';

const TABS: { id: string; label: string; art: ArtName }[] = [
  { id: '', label: 'Lobby', art: 'heads' }, ...SHELVES,
  { id: 'favourites', label: 'Favourites', art: 'crown' }, { id: 'recent', label: 'Recently played', art: 'key' },
];
const EMPTY: Record<string, string> = {
  favourites: 'Tap the star on a game to keep it here.',
  recent: 'Games you open show up here.',
};

export function Lobby({ view = '' }: { view?: string }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('featured');
  const cat = useCatalogue();
  const favourites = useFavourites(); const recent = useRecent();
  const tab = TABS.find((t) => t.id === view) ?? TABS[0]!;
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabs.current!, el = row.querySelector<HTMLElement>('[aria-current]');
    if (el) row.scrollTo({ left: el.offsetLeft - row.clientWidth / 2 + el.offsetWidth / 2 });
  }, [tab.id]);

  const edge = (slug: string) => cat?.games.find((g) => g.code === slug)?.houseEdge;
  const text = q.trim().toLowerCase();
  const source: readonly Game[] = text ? GAMES : tab.id === 'favourites' ? favourites : tab.id === 'recent' ? recent : SHELVES.find((s) => s.id === tab.id)?.games ?? GAMES;
  const list = useMemo(() => {
    const l = source.filter((g) => !text || `${g.name} ${g.blurb}`.toLowerCase().includes(text));
    if (sort === 'name') l.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'rtp') l.sort((a, b) => (edge(a.slug) ?? 1) - (edge(b.slug) ?? 1));
    return l;
    // `edge` reads only from the catalogue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, text, sort, cat]);
  const rails = !text && tab.id === '';

  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-6 md:gap-8">
      {rails ? <><h1 className="sr-only">Casino</h1><Showcase /></> : (
        <header className="relative isolate flex h-28 items-center overflow-hidden rounded-modal bg-gradient-to-r from-[#3a1fae] via-[#2a1684] to-[#160c4a] px-6 md:h-36 md:px-9">
          <span className="sunburst absolute right-[4%] top-1/2 -z-10 size-[620px] -translate-y-1/2 text-white/8" aria-hidden />
          <div><h1 className="font-display text-2xl font-black tracking-[-0.045em] md:text-4xl">{text ? 'Search' : tab.label}</h1><p className="mt-1.5 text-sm text-white/75">{list.length} {list.length === 1 ? 'game' : 'games'}</p></div>
          <Art key={tab.id} name={tab.art} eager className="absolute right-3 top-1/2 -z-10 size-36 -translate-y-1/2 animate-win md:right-14 md:size-52" />
        </header>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex gap-2.5">
          <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-input bg-raised px-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] ring-accent focus-within:ring-2">
            <Search size={18} className="shrink-0 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your game" aria-label="Search games" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-3 md:text-sm" />
          </label>
          {!rails && (
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort games" className="h-12 rounded-input bg-raised px-3 text-sm font-semibold text-ink-2">
              <option value="featured">Featured</option><option value="name">A to Z</option><option value="rtp">Highest RTP</option>
            </select>
          )}
        </div>
        <nav ref={tabs} aria-label="Game shelves" className="relative -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          {TABS.map((t) => (
            <Link key={t.id} href={t.id ? shelfHref(t.id) : '/casino'} scroll={false} onClick={() => setQ('')} aria-current={tab.id === t.id && !text ? 'page' : undefined}
              className={cn('flex h-11 shrink-0 items-center gap-2 rounded-input px-3.5 text-sm font-semibold whitespace-nowrap transition-colors', tab.id === t.id && !text ? 'key-primary text-accent-ink' : 'bg-raised text-ink-2 hover:bg-overlay hover:text-ink')}>
              <Art name={t.art} eager className="-ml-1.5 size-7" />{t.label}
            </Link>
          ))}
        </nav>
      </div>

      {rails ? (
        <>
          {recent.length > 0 && <GameRail art="heads" title="Continue playing" href={shelfHref('recent')} games={recent} />}
          <ShelfRail id="slots" />
          <ShelfRail id="originals" without="crash" lead={<CrashLive className="aspect-[2/1] lg:my-1 lg:aspect-auto lg:w-[30%] lg:shrink-0" />} />
          <ShelfRail id="new" />
          <ShelfRail id="tables" />
        </>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-card bg-raised px-6 py-12 text-center">
          <Art name="cat" className="size-32" />
          <p className="text-sm text-ink-2">{text ? `No games match “${q}”.` : EMPTY[tab.id]}</p>
          {!text && <Link href="/casino" className={buttonClasses({ variant: 'secondary' })}>See all games</Link>}
        </div>
      ) : (
        <div className={POSTER_GRID}>
          {list.map((g, i) => {
            const e = edge(g.slug);
            return <div key={`${tab.id}${g.slug}`} className="animate-tile" style={{ animationDelay: `${Math.min(i, 14) * 30}ms` }}><GameCard slug={g.slug} name={g.name} blurb={g.blurb} rtp={e === undefined ? undefined : (1 - e) * 100} /></div>;
          })}
        </div>
      )}
      <LiveBets />
    </div>
  );
}
