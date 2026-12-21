'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmt, type WalletOverview } from '@/lib/wallet';
import { useSession } from './session-provider';

/** Top-bar balance: the largest non-zero ledger balance, refreshed every 5 s and on wallet events. */
export function WalletBalance({ className }: { className?: string }) {
  const { me } = useSession();
  const [w, setW] = useState<WalletOverview | null>(null);

  useEffect(() => {
    if (!me) return;
    let alive = true;
    const load = () => api<WalletOverview>('/v1/wallet').then((x) => alive && setW(x)).catch(() => undefined);
    void load();
    const t = setInterval(load, 5000);
    window.addEventListener('nocta:wallet', load);
    return () => { alive = false; clearInterval(t); window.removeEventListener('nocta:wallet', load); };
  }, [me]);

  if (!me || !w) return null;
  const held = w.currencies.filter((c) => BigInt(c.available) > 0n || BigInt(c.bonus) > 0n);
  const shown = held[0] ?? w.currencies.find((c) => c.code === 'USDT') ?? w.currencies[0];
  if (!shown) return null;
  return (
    <Link href="/wallet" className={cn('flex h-9 items-center gap-2 rounded-input border border-subtle bg-overlay px-3 text-sm hover:border-strong', className)}
      title="Sandbox balance from the ledger">
      <span className="font-semibold tabular">{fmt(shown.available, shown.decimals)}</span>
      <span className="text-xs text-ink-2">{shown.displayCode}</span>
      {BigInt(shown.bonus) > 0n && <span className="hidden text-xs font-semibold text-accent xl:inline" title="Bonus balance, released by wagering">+{fmt(shown.bonus, shown.decimals)} bonus</span>}
      {held.length > 1 && <span className="hidden text-xs text-ink-3 sm:inline">+{held.length - 1}</span>}
    </Link>
  );
}
