'use client';

import { PromoCodeSchema } from '@nocta/contracts';
import { Badge, Button, Card, Input, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '@/components/empty-state';
import { Art } from '@/components/game-art';
import { useSession } from '@/components/session-provider';
import { api, ApiError } from '@/lib/api';
import { check, formatDate } from '@/lib/form';
import { fmt, newIdempotencyKey } from '@/lib/wallet';

interface Promotion {
  code: string; name: string; kind: 'no_deposit' | 'deposit_match'; matchPct: number | null; amountUsd: number; minDepositUsd: number;
  wageringMultiple: number; validDays: number; termsVersion: string; terms: string;
}
interface Grant {
  id: string; promotionCode: string; name: string; displayCode: string; decimals: number; amount: string; wageringRequired: string; wagered: string;
  status: 'active' | 'completed' | 'forfeited' | 'expired'; expiresAt: string; createdAt: string; closedAt: string | null;
}

const STATUS_TONE = { active: 'accent', completed: 'positive', forfeited: 'neutral', expired: 'neutral' } as const;

function summary(p: Promotion) {
  return p.kind === 'deposit_match'
    ? `${p.matchPct}% of your deposit, up to $${p.amountUsd}. Minimum deposit $${p.minDepositUsd}.`
    : `$${p.amountUsd} bonus, no deposit needed.`;
}

export default function PromotionsPage() {
  const { me } = useSession();
  const [promos, setPromos] = useState<Promotion[] | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const loadGrants = useCallback(() => { if (me) api<Grant[]>('/v1/bonuses').then(setGrants).catch(() => undefined); }, [me]);
  useEffect(() => { api<Promotion[]>('/v1/promotions').then(setPromos).catch(() => setPromos([])); }, []);
  useEffect(() => { loadGrants(); }, [loadGrants]);

  async function activate(raw: string) {
    setError(null); setNotice(null);
    const r = check(PromoCodeSchema, { code: raw });
    if (r.errors) return setError(r.errors.code ?? 'Enter a promotion code');
    setBusy(r.data.code);
    try {
      await api('/v1/bonuses/activate', { body: r.data, idempotencyKey: newIdempotencyKey() });
      setNotice(`${r.data.code} activated. The bonus is in your bonus balance until you finish wagering.`);
      setCode('');
      window.dispatchEvent(new Event('nocta:wallet'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not activate the code');
    } finally {
      setBusy(null); loadGrants();
    }
  }

  async function forfeit(g: Grant) {
    setError(null); setNotice(null); setBusy(g.id);
    try {
      await api(`/v1/bonuses/${g.id}/forfeit`, { method: 'POST' });
      setNotice(`${g.name} forfeited. Your own funds were not touched.`);
      window.dispatchEvent(new Event('nocta:wallet'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not forfeit');
    } finally {
      setBusy(null); loadGrants();
    }
  }

  const used = new Set(grants.map((g) => g.promotionCode));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title">Promotions</h1>
        <Badge tone="sandbox">Sandbox bonuses, no real value</Badge>
      </div>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">
        A bonus is held in a separate bonus balance. It moves to your available balance once you have wagered the required amount. Table games count at 10% towards wagering. You can forfeit a bonus at any time.
      </p>

      {me ? (
        <Card className="mt-6 p-5">
          <form className="flex flex-wrap items-end gap-3" noValidate onSubmit={(e) => { e.preventDefault(); void activate(code); }}>
            <div className="min-w-56 flex-1"><Input label="Promotion code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. RAIKA10" /></div>
            <Button type="submit" loading={busy === code.trim().toUpperCase() && code !== ''}>Activate</Button>
          </form>
          {error && <p className="mt-3 text-sm text-negative" role="alert">{error}</p>}
          {notice && <p className="mt-3 text-sm text-positive" role="status">{notice}</p>}
        </Card>
      ) : (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
          <span className="text-ink-2">Sign in to activate a promotion.</span>
          <Link href="/login?next=/promotions" className={buttonClasses({ size: 'sm' })}>Sign in</Link>
        </Card>
      )}

      <section className="mt-4 grid gap-4 md:grid-cols-2">
        {promos === null ? <div className="h-40 animate-pulse rounded-card bg-overlay md:col-span-2" /> : promos.length === 0 ? (
          <p className="text-sm text-ink-2">No promotions are running right now.</p>
        ) : promos.map((p, i) => (
          <Card key={p.code} className="flex flex-col overflow-hidden p-5">
            <div className={`relative isolate -mx-5 -mt-5 mb-5 flex h-40 items-center overflow-hidden bg-gradient-to-br px-5 text-white ${i % 2 ? 'from-[#ff9a2e] to-[#e8410f]' : 'from-[#2f7bff] to-[#1a2fc0]'}`}>
              <span className="sunburst absolute -right-20 top-1/2 -z-10 size-[420px] -translate-y-1/2 text-white/10" aria-hidden />
              <Art name={i % 2 ? 'coinflip' : 'gift'} className="absolute -right-3 top-1/2 -z-10 size-52 max-w-none -translate-y-1/2 drop-shadow-[0_16px_18px_rgb(0_0_0/0.35)]" />
              <span className="max-w-[55%] font-display text-2xl font-black leading-[1.05] tracking-[-0.04em] md:text-[28px]">{p.kind === 'deposit_match' ? `${p.matchPct}% match up to $${p.amountUsd}` : `$${p.amountUsd} to start with`}</span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-semibold">{p.name}</h2>
              <Badge tone="accent" className="font-mono">{p.code}</Badge>
            </div>
            <p className="mt-2 text-sm">{summary(p)}</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div><dt className="text-ink-3">Wagering</dt><dd className="mt-0.5">{p.wageringMultiple}× the bonus</dd></div>
              <div><dt className="text-ink-3">Time to complete</dt><dd className="mt-0.5">{p.validDays} days</dd></div>
            </dl>
            <details className="mt-3 text-xs text-ink-2">
              <summary className="cursor-pointer text-ink-3 hover:text-ink">Full terms (v{p.termsVersion})</summary>
              <p className="mt-2 whitespace-pre-line">{p.terms}</p>
            </details>
            {me && (
              <div className="mt-auto pt-4">
                {used.has(p.code) ? <span className="text-xs text-ink-3">Already used on this account</span>
                  : <Button size="sm" variant="secondary" loading={busy === p.code} onClick={() => activate(p.code)}>Activate {p.code}</Button>}
              </div>
            )}
          </Card>
        ))}
      </section>

      {me && (
        <Card className="mt-4 p-5">
          <h2 className="card-title">Your bonuses</h2>
          {grants.length === 0 ? <EmptyState art="gift" title="No bonuses yet">Activate a code above and its wagering progress shows here.</EmptyState> : (
            <ul className="mt-3 divide-y divide-subtle">
              {grants.map((g) => {
                const req = BigInt(g.wageringRequired); const done = BigInt(g.wagered);
                const pct = req > 0n ? Number((done * 1000n) / req) / 10 : 100;
                return (
                  <li key={g.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="flex items-center gap-2">{g.name}<Badge tone={STATUS_TONE[g.status]}>{g.status}</Badge></span>
                      <span className="font-semibold tabular">{fmt(g.amount, g.decimals)} {g.displayCode}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-overlay"><div className="h-full bg-accent" style={{ width: `${Math.min(100, pct)}%` }} /></div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
                      <span>Wagered {fmt(g.wagered, g.decimals)} of {fmt(g.wageringRequired, g.decimals)} ({Math.min(100, pct)}%)</span>
                      <span>{g.status === 'active' ? `Expires ${formatDate(g.expiresAt)}` : g.closedAt ? `Closed ${formatDate(g.closedAt)}` : ''}</span>
                    </div>
                    {g.status === 'active' && (
                      <Button size="sm" variant="ghost" className="mt-2" loading={busy === g.id} onClick={() => forfeit(g)}>Forfeit bonus</Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
