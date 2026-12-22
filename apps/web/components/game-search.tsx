'use client';

import { cn } from '@nocta/ui';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ACCOUNT_NAV, GAMES, NAV } from '@/lib/nav';
import { useSession } from './session-provider';
import { GameThumb } from './game-art';

const OPEN = 'raika:search';
export const openSearch = () => window.dispatchEvent(new Event(OPEN));

/** Top-bar search: opens a dialog that jumps to any game or page. Shortcut: Ctrl or Cmd + K. */
export function GameSearch({ className }: { className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { me } = useSession();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);

  const open = () => { setQ(''); setSel(0); dialog.current?.showModal(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!dialog.current?.open) open(); } };
    document.addEventListener('keydown', key); window.addEventListener(OPEN, open);
    return () => { document.removeEventListener('keydown', key); window.removeEventListener(OPEN, open); };
  }, []);

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    const games = GAMES.filter((g) => !s || `${g.name} ${g.blurb}`.toLowerCase().includes(s)).map((g) => ({ href: `/casino/${g.slug}`, label: g.name, hint: g.blurb, slug: g.slug as string | undefined }));
    const pages = s ? [...NAV, ...(me ? ACCOUNT_NAV : [])].filter((n) => n.label.toLowerCase().includes(s)).map((n) => ({ href: n.href as string, label: n.label as string, hint: '', slug: undefined })) : [];
    return [...games, ...pages];
  }, [q, me]);
  const go = (href: string) => { dialog.current?.close(); router.push(href); };

  return (
    <>
      <button type="button" onClick={open} aria-label="Search games and pages"
        className={cn('flex h-11 items-center gap-2.5 rounded-input bg-raised px-3.5 text-sm text-ink-3 transition-colors hover:bg-overlay hover:text-ink-2', className)}>
        <Search size={18} />
        <span className="hidden sm:inline">Search games</span>
        <kbd className="ml-auto hidden rounded-md bg-canvas px-1.5 py-0.5 font-sans text-[11px] text-ink-3 lg:inline">Ctrl K</kbd>
      </button>
      <dialog ref={dialog} aria-label="Search" onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
        className="m-auto mt-[10vh] open:animate-page w-[min(560px,calc(100vw-24px))] overflow-hidden rounded-modal bg-raised p-0 text-ink shadow-2xl backdrop:bg-canvas/80 backdrop:backdrop-blur-sm">
        <label className="flex h-16 items-center gap-3 px-5">
          <Search size={20} className="text-accent" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} placeholder="Dice, roulette, wallet" aria-label="Search games and pages"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(items.length - 1, i + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
              // Closing hands focus back to the button that opened this, which the same key press would click again.
              if (e.key === 'Enter' && items[sel]) { e.preventDefault(); go(items[sel].href); }
            }}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-3" />
        </label>
        <ul className="max-h-[56vh] overflow-y-auto bg-canvas/50 p-2">
          {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-2">Nothing matches “{q}”.</li>}
          {items.map((it, i) => (
            <li key={it.href}>
              <button type="button" onClick={() => go(it.href)} onMouseMove={() => setSel(i)}
                className={cn('flex w-full items-center gap-3 rounded-input p-2 text-left', i === sel && 'bg-overlay')}>
                {it.slug ? <GameThumb slug={it.slug} className="size-10" /> : <span className="grid size-10 place-items-center rounded-[8px] bg-overlay text-ink-3"><Search size={16} /></span>}
                <span className="min-w-0"><span className="block text-sm font-semibold">{it.label}</span>{it.hint && <span className="block truncate text-xs text-ink-3">{it.hint}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
