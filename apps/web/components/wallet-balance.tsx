'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { balanceHeld, walletChanged } from '@/lib/games';
import { fmt, type WalletOverview } from '@/lib/wallet';
import { useSession } from './session-provider';

const heldIn = (w: WalletOverview) => w.currencies.filter((c) => BigInt(c.available) > 0n || BigInt(c.bonus) > 0n);
const shownIn = (w: WalletOverview) => heldIn(w)[0] ?? w.currencies.find((c) => c.code === 'USDT') ?? w.currencies[0];

/** Top-bar balance: the largest non-zero ledger balance, refreshed every 5 s and on wallet events. */
export function WalletBalance({ className }: { className?: string }) {
  const { me } = useSession();
  const [w, setW] = useState<WalletOverview | null>(null);
  const [bumps, setBumps] = useState(0);
  const last = useRef<{ code: string; available: bigint } | null>(null);

  useEffect(() => {
    if (!me) return;
    let alive = true;
    last.current = null;
    const load = (polled = false) => api<WalletOverview>('/v1/wallet').then((x) => {
      if (!alive) return;
      const c = shownIn(x);
      const now = c ? { code: c.code, available: BigInt(c.available) } : null;
      // Replays the highlight each time the balance grows in the same currency.
      if (now && last.current?.code === now.code && now.available > last.current.available) setBumps((n) => n + 1);
      // A deposit that lands on its own is news to the rest of the page too.
      const moved = polled && last.current && now && last.current.available !== now.available;
      last.current = now;
      if (moved) walletChanged();
      setW(x);
    }).catch(() => undefined);
    void load();
    const t = setInterval(() => { if (!balanceHeld()) void load(true); }, 5000);
    const onChange = () => void load();
    window.addEventListener('nocta:wallet', onChange);
    return () => { alive = false; clearInterval(t); window.removeEventListener('nocta:wallet', onChange); };
  }, [me]);

  if (!me || !w) return null;
  const held = heldIn(w);
  const shown = shownIn(w);
  if (!shown) return null;
  return (
    <Link href="/wallet" className={cn('flex h-9 items-center gap-2 rounded-input border border-subtle bg-overlay px-3 text-sm hover:border-strong', className)}
      title="Play money, no real value">
      <span className="flex flex-col leading-none">
        <span className="flex items-baseline gap-2">
          <span key={bumps} className={cn('inline-block font-semibold tabular', bumps > 0 && 'animate-bump')}>{fmt(shown.available, shown.decimals)}</span>
          <span className="hidden text-xs text-ink-2 min-[380px]:inline">{shown.displayCode}</span>
        </span>
        <span className="mt-0.5 whitespace-nowrap text-[11px] font-medium text-accent">Play money</span>
      </span>
      {BigInt(shown.bonus) > 0n && <span className="hidden text-xs font-semibold text-accent xl:inline" title="Bonus balance, released by wagering">+{fmt(shown.bonus, shown.decimals)} bonus</span>}
      {held.length > 1 && <span className="hidden text-xs text-ink-3 sm:inline">+{held.length - 1}</span>}
    </Link>
  );
}
