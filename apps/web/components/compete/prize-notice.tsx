'use client';

import type { CompeteMe } from '@nocta/contracts';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Art } from '@/components/game-art';
import { useSession } from '@/components/session-provider';
import { api } from '@/lib/api';
import { sound } from '@/lib/sound';
import { fmt } from '@/lib/wallet';

type Prize = CompeteMe['prizes'][number];
const POLL_MS = 60_000;
const FRESH_MS = 7 * 86_400_000;

/** Tells a player once about each race, challenge or raffle prize, on whatever page they are. */
export function PrizeNotice() {
  const { me } = useSession();
  const [prize, setPrize] = useState<Prize | null>(null);
  const id = me?.id;
  useEffect(() => {
    if (!id) return;
    const key = `raika:prizes-seen:${id}`;
    const look = () => {
      if (document.hidden) return;
      api<CompeteMe>('/v1/compete/me').then((v) => {
        const seen = Number(localStorage.getItem(key) ?? Date.now() - FRESH_MS);
        const news = v.prizes.filter((p) => new Date(p.createdAt).getTime() > seen);
        if (!news.length) return;
        localStorage.setItem(key, String(Math.max(...news.map((p) => new Date(p.createdAt).getTime()))));
        setPrize(news.reduce((a, b) => (BigInt(b.amount) > BigInt(a.amount) ? b : a)));
        sound.win();
        window.dispatchEvent(new Event('nocta:wallet'));
      }).catch(() => undefined);
    };
    look();
    const t = setInterval(look, POLL_MS);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look); };
  }, [id]);

  if (!prize || !me) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-20 z-50 mx-auto flex max-w-sm animate-slam items-center gap-3 overflow-hidden rounded-card bg-gradient-to-r from-[#5a2fd0] to-[#2a1684] p-3 pr-2 text-white shadow-[inset_0_0_0_2px_#ffd66e,0_24px_50px_-12px_rgb(0_0_0/0.8)]">
      <Art name="crown" eager className="-my-4 size-20 shrink-0" />
      <Link href="/races" onClick={() => setPrize(null)} className="min-w-0 flex-1">
        <span className="block font-display text-xl font-black tracking-[-0.04em] text-gold">{fmt(prize.amount, prize.decimals)} {prize.displayCode}</span>
        <span className="block text-sm font-semibold">{prize.note}</span>
        <span className="block text-xs text-white/75">Paid to your balance</span>
      </Link>
      <button type="button" onClick={() => setPrize(null)} aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10"><X size={18} /></button>
    </div>
  );
}
