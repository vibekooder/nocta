'use client';

import { Button, buttonClasses, Card } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useCatalogue } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { useSession } from './session-provider';

interface Summary { startedAt: string; totals: { currency: string; rounds: number; wagered: string; net: string }[] }

/**
 * Reality check: at the interval the player chose, interrupts with time played and the net
 * result of this session. The interval counts from sign-in.
 */
export function RealityCheck() {
  const { me, logout } = useSession();
  const cat = useCatalogue();
  const [setting, setSetting] = useState<{ minutes: number | null; startedAt: string | null } | null>(null);
  const [due, setDue] = useState<Summary | null>(null);

  useEffect(() => {
    if (!me) { setSetting(null); return; }
    const load = () => api<{ realityCheckMinutes: number | null; sessionStartedAt: string | null }>('/v1/rg')
      .then((r) => setSetting({ minutes: r.realityCheckMinutes, startedAt: r.sessionStartedAt })).catch(() => undefined);
    void load();
    window.addEventListener('nocta:rg', load);
    return () => window.removeEventListener('nocta:rg', load);
  }, [me]);

  useEffect(() => {
    if (!setting?.minutes || !setting.startedAt) return;
    const every = setting.minutes * 60_000;
    const start = Date.parse(setting.startedAt);
    const k = Math.floor((Date.now() - start) / every) + 1;
    const seenKey = `nocta:rc:${setting.startedAt}`;
    const fire = async () => {
      const n = Math.floor((Date.now() - start) / every);
      if (Number(sessionStorage.getItem(seenKey) ?? 0) >= n) return;
      sessionStorage.setItem(seenKey, String(n));
      setDue(await api<Summary>('/v1/rg/session').catch(() => null));
    };
    const t = setTimeout(fire, start + k * every - Date.now());
    return () => clearTimeout(t);
  }, [setting, due]);

  if (!due) return null;
  const minutes = Math.floor((Date.now() - Date.parse(due.startedAt)) / 60_000);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-canvas/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="rc-title">
      <Card className="w-full max-w-md p-6">
        <h2 id="rc-title" className="font-display text-xl font-semibold">Reality check</h2>
        <p className="mt-2 text-sm text-ink-2">You have been signed in for {minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} minutes`}.</p>
        {due.totals.length === 0 ? <p className="mt-3 text-sm text-ink-2">No bets this session.</p> : (
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            {due.totals.map((t) => {
              const l = cat?.limits.find((x) => x.currency === t.currency);
              const net = BigInt(t.net);
              return (
                <li key={t.currency} className="flex justify-between">
                  <span>{t.rounds} bets · wagered {fmt(t.wagered, l?.decimals ?? 6)} {l?.displayCode}</span>
                  <span className={net >= 0n ? 'text-positive' : 'text-negative'}>{net >= 0n ? '+' : ''}{fmt(net, l?.decimals ?? 6)}</span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={() => setDue(null)}>Keep playing</Button>
          <Link href="/settings/limits" onClick={() => setDue(null)} className={buttonClasses({ variant: 'secondary' })}>Set limits</Link>
          <Button variant="ghost" onClick={() => { setDue(null); void logout(); }}>Sign out</Button>
        </div>
      </Card>
    </div>
  );
}
