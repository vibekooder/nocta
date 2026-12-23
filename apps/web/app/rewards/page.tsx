'use client';

import { Badge, Button, Card, StatTile } from '@nocta/ui';
import { Art, type ArtName } from '@/components/game-art';
import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { EmptyState } from '@/components/empty-state';
import { VipCard } from '@/components/vip-card';
import { RequireAuth } from '@/components/require-auth';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/form';
import { fmt, newIdempotencyKey } from '@/lib/wallet';

interface Tier { level: number; name: string; minWagerUsd: number; rakebackPct: number; cashbackPct: number; levelUpUsd: number }
interface Rewards {
  vip: { tier: Tier; next: Tier | null; wageredUsd: number; progress: number; tiers: Tier[] };
  claimable: {
    currencies: { currency: string; displayCode: string; decimals: number; rakeback: string; cashback: string; netLoss: string }[];
    levelUps: { level: number; name: string; currency: string; amount: string }[];
  };
  history: { id: string; kind: string; displayCode: string; decimals: number; amount: string; ratePct: number | null; tierLevel: number | null; note: string | null; createdAt: string }[];
}

const KIND_LABEL: Record<string, string> = { rakeback: 'Rakeback', cashback: 'Cashback', level_up: 'Level-up reward', race: 'Race prize', challenge: 'Challenge prize', raffle: 'Raffle prize' };
const badge = (level: number) => `vip${level + 1}` as ArtName;
const usd = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

function RewardsView() {
  const { me } = useSession();
  const [data, setData] = useState<Rewards | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => api<Rewards>('/v1/rewards').then(setData).catch((e) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Could not load rewards' })), []);
  useEffect(() => { void load(); }, [load]);

  async function claim(id: string, body: Record<string, unknown>, label: string) {
    setBusy(id); setMsg(null);
    try {
      await api('/v1/rewards/claim', { body, idempotencyKey: newIdempotencyKey() });
      setMsg({ ok: true, text: `${label} paid to your available balance.` });
      window.dispatchEvent(new Event('nocta:wallet'));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Claim failed' });
    } finally {
      setBusy(null); void load();
    }
  }

  if (!data) return <div className="mt-8 h-40 animate-pulse rounded-card bg-overlay" />;
  const { vip, claimable } = data;
  const rows = claimable.currencies.filter((c) => BigInt(c.rakeback) > 0n || BigInt(c.cashback) > 0n);

  return (
    <>
      <Card className="mt-6 overflow-hidden p-6">
        <div className="-m-6 mb-0 grid items-center gap-6 bg-[radial-gradient(120%_140%_at_25%_20%,#5a2fd0,#150c40_70%)] p-6 text-white md:grid-cols-[minmax(0,400px)_1fr] md:gap-10 md:p-9">
          <VipCard level={vip.tier.level} name={me ? me.username ?? me.email.split('@')[0]! : ''} />
          <div>
            <div className="text-sm text-white/80">Your VIP tier</div>
            <div className="text-gold w-fit font-display text-[clamp(34px,5vw,60px)] font-black leading-none tracking-[-0.055em]" data-testid="vip-tier">{vip.tier.name}</div>
            <div className="mt-5 text-sm text-white/80">Wagered (USD equivalent)</div>
            <div className="font-display text-2xl font-black tracking-[-0.04em] tabular">{usd(vip.wageredUsd)}</div>
          </div>
        </div>
        <div className="mt-5">
          <div className="h-3 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-valuenow={Math.round(vip.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${vip.progress * 100}%` }} />
          </div>
          <p className="mt-2 text-xs text-ink-2">
            {vip.next ? `${usd(Math.max(0, vip.next.minWagerUsd - vip.wageredUsd))} more to reach ${vip.next.name}.` : 'You are at the top tier.'}
          </p>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <StatTile label="Rakeback" value={`${vip.tier.rakebackPct}%`} hint="of the house edge on every bet" />
          <StatTile label="Cashback" value={vip.tier.cashbackPct ? `${vip.tier.cashbackPct}%` : 'From Silver'} hint="of net losses, last 7 days" />
          <StatTile label="Next level-up reward" value={vip.next ? usd(vip.next.levelUpUsd) : 'None'} hint="paid once in USDT" />
        </div>
      </Card>

      <section className="mt-8">
        <h2 className="section-title">Five tiers</h2>
        <ol className="-mx-4 mt-4 grid snap-x scroll-pl-4 auto-cols-[62%] grid-flow-col gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:auto-cols-[34%] md:mx-0 md:auto-cols-auto md:grid-flow-row md:grid-cols-5 md:px-0">
          {vip.tiers.map((t) => {
            const mine = t.level === vip.tier.level;
            return (
              <li key={t.level} aria-current={mine ? 'step' : undefined}
                className={`relative snap-start rounded-card p-4 text-center ${mine ? 'bg-gradient-to-b from-[#5a35d8] to-[#2a1684] shadow-[inset_0_0_0_2px_var(--color-accent)]' : 'bg-raised'}`}>
                {mine && <Badge tone="accent" className="absolute right-3 top-3 bg-canvas/70">You</Badge>}
                <Art name={badge(t.level)} eager className={`mx-auto size-28 ${t.level > vip.tier.level ? 'opacity-80' : ''}`} />
                <h3 className="mt-2 font-display text-base font-extrabold tracking-[-0.02em]">{t.name}</h3>
                <p className="text-xs text-ink-2 tabular">{t.minWagerUsd ? `from ${usd(t.minWagerUsd)} wagered` : 'from your first bet'}</p>
                <dl className="mt-3 flex flex-col gap-1.5 text-left text-[13px]">
                  {[['Rakeback', `${t.rakebackPct}%`], ['Cashback', t.cashbackPct ? `${t.cashbackPct}%` : 'None'], ['Level-up', t.levelUpUsd ? usd(t.levelUpUsd) : 'None']].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2"><dt className={mine ? 'text-white/80' : 'text-ink-3'}>{k}</dt><dd className="font-semibold tabular">{v}</dd></div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-xs text-ink-3">Wagers in other currencies count at fixed sandbox reference rates. Rewards are recomputed on the server from your bets at the moment you claim.</p>
      </section>

      {msg && <p className={`mt-4 text-sm ${msg.ok ? 'text-positive' : 'text-negative'}`} role="status">{msg.text}</p>}

      <section className="mt-4">
        <Card className="p-5">
          <h2 className="card-title">Ready to claim</h2>
          {rows.length === 0 && claimable.levelUps.length === 0 ? (
            <EmptyState art="chest" title="Nothing to claim yet">Rakeback builds up with every bet you place. Cashback starts at Silver.</EmptyState>
          ) : (
            <ul className="mt-3 divide-y divide-subtle text-sm">
              {claimable.levelUps.map((l) => (
                <li key={`lu${l.level}`} className="flex items-center justify-between gap-3 py-2.5">
                  <span>Level-up: {l.name}</span>
                  <span className="flex items-center gap-3"><span className="font-semibold tabular">{fmt(l.amount, 6)} USDT</span>
                    <Button size="sm" loading={busy === `lu${l.level}`} onClick={() => claim(`lu${l.level}`, { kind: 'level_up', level: l.level }, 'Level-up reward')}>Claim</Button></span>
                </li>
              ))}
              {rows.flatMap((c) => (['rakeback', 'cashback'] as const).filter((k) => BigInt(c[k]) > 0n).map((k) => (
                <li key={`${k}${c.currency}`} className="flex items-center justify-between gap-3 py-2.5">
                  <span>{KIND_LABEL[k]} <span className="text-ink-3">{c.displayCode}</span></span>
                  <span className="flex items-center gap-3"><span className="font-semibold tabular">{fmt(c[k], c.decimals)}</span>
                    <Button size="sm" loading={busy === `${k}${c.currency}`} onClick={() => claim(`${k}${c.currency}`, { kind: k, currency: c.currency }, KIND_LABEL[k]!)}>Claim</Button></span>
                </li>
              )))}
            </ul>
          )}
        </Card>

      </section>

      <Card className="mt-4 p-5">
        <h2 className="card-title">Claim history</h2>
        {data.history.length === 0 ? <EmptyState art="crown" title="No claims yet">Rakeback, race prizes and level-up rewards you receive are kept here.</EmptyState> : (
          <ul className="mt-3 divide-y divide-subtle text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="flex justify-between gap-4 py-2">
                <span>{h.note ?? KIND_LABEL[h.kind] ?? h.kind}{h.ratePct != null && <span className="text-ink-3"> at {h.ratePct}%</span>}</span>
                <span className="flex gap-4"><span className="font-semibold tabular">{fmt(h.amount, h.decimals)} {h.displayCode}</span><span className="text-ink-3">{formatDate(h.createdAt)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

export default function RewardsPage() {
  return (
    <RequireAuth>
      {() => (
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h1 className="page-title">VIP & rewards</h1>
            <Badge tone="sandbox">Sandbox funds only</Badge>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-ink-2">Your tier rises with the total you wager. Each tier returns a share of the house edge as rakeback, a share of weekly net losses as cashback, and a one-time reward when you reach it.</p>
          <RewardsView />
        </div>
      )}
    </RequireAuth>
  );
}
