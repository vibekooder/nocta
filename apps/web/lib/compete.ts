'use client';

import type { CompeteMe, CompeteView } from '@nocta/contracts';
import { useEffect, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { api } from './api';

const POLL_MS = 10_000;

/** Races, challenges and the raffle, refreshed while the page is visible. `me` is null for visitors. */
export function useCompete() {
  const { me: user } = useSession();
  const [view, setView] = useState<CompeteView | null>(null);
  const [mine, setMine] = useState<CompeteMe | null>(null);
  const [failed, setFailed] = useState(false);
  const id = user?.id;
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.hidden) return;
      api<CompeteView>('/v1/compete').then((v) => { if (live) { setView(v); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
      if (id) api<CompeteMe>('/v1/compete/me').then((v) => { if (live) setMine(v); }).catch(() => undefined);
    };
    load();
    const t = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => { live = false; clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, [id]);
  return { view, mine: id ? mine : null, failed };
}

export const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const pool = (prizes: number[]) => prizes.reduce((s, p) => s + p, 0);
