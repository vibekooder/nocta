'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { GAMES } from './nav';

/** A short list of game slugs kept in this browser. */
function store(key: string) {
  const change = `${key}-change`;
  const read = () => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
  const write = (slugs: string[]) => { try { localStorage.setItem(key, slugs.join()); } catch { /* private mode */ } window.dispatchEvent(new Event(change)); };
  const list = () => read().split(',').filter(Boolean);
  const subscribe = (f: () => void) => { window.addEventListener(change, f); window.addEventListener('storage', f); return () => { window.removeEventListener(change, f); window.removeEventListener('storage', f); }; };
  const useGames = () => {
    const raw = useSyncExternalStore(subscribe, read, () => '');
    return useMemo(() => raw.split(',').flatMap((s) => GAMES.filter((g) => g.slug === s)), [raw]);
  };
  return { list, write, useGames };
}

const favourites = store('raika:favourites');
const recent = store('raika:recent');
export const useFavourites = favourites.useGames;
export const useRecent = recent.useGames;
export const toggleFavourite = (slug: string) => { const l = favourites.list(); favourites.write(l.includes(slug) ? l.filter((s) => s !== slug) : [slug, ...l]); };
export const markPlayed = (slug: string) => recent.write([slug, ...recent.list().filter((s) => s !== slug)].slice(0, 18));
