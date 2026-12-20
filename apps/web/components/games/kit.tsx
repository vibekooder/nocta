'use client';

import { Badge, Button, Card, cn, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { parseAmount, useCatalogue, useWallet, verifyHref, walletChanged, type BetLimit, type HistoryRound } from '@/lib/games';
import { fmt, newIdempotencyKey } from '@/lib/wallet';
import { useSession } from '../session-provider';

const CURRENCY_KEY = 'nocta:bet-currency';

/** State shared by every game page: signed-in player, currency, stake, limits, balance and errors. */
export function useBet(game: string) {
  const { me, loading } = useSession();
  const cat = useCatalogue();
  const { wallet } = useWallet(!!me);
  const [currency, setCurrencyState] = useState('USDT');
  const [amount, setAmount] = useState('1');
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);

  useEffect(() => {
    const saved = localStorage.getItem(CURRENCY_KEY);
    if (saved) setCurrencyState(saved);
  }, []);
  const setCurrency = (c: string) => { setCurrencyState(c); localStorage.setItem(CURRENCY_KEY, c); setError(null); };

  const limit: BetLimit | undefined = cat?.limits.find((l) => l.currency === currency);
  const info = cat?.games.find((g) => g.code === game);
  const cur = wallet?.currencies.find((c) => c.code === currency);
  const balance = cur ? BigInt(cur.available) : null;
  const stake = limit ? parseAmount(amount, limit.decimals) : null;

  const stakeError = useMemo(() => {
    if (!limit) return null;
    if (stake === null) return 'Enter an amount like 1.5';
    if (stake < BigInt(limit.minBet)) return `Minimum bet is ${fmt(limit.minBet, limit.decimals)} ${limit.displayCode}`;
    if (stake > BigInt(limit.maxBet)) return `Maximum bet is ${fmt(limit.maxBet, limit.decimals)} ${limit.displayCode}`;
    if (balance !== null && stake > balance) return 'Not enough balance. Add test funds in the wallet.';
    return null;
  }, [limit, stake, balance]);

  /** Runs a bet request with a fresh idempotency key, refreshing balances and history afterwards. */
  const run = useCallback(async <T,>(fn: (key: string) => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn(newIdempotencyKey());
      walletChanged();
      setHistoryKey((k) => k + 1);
      return r;
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('Something went wrong. Try again.', 0));
      walletChanged();
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const adjust = (f: 'half' | 'double' | 'min' | 'max') => {
    if (!limit) return;
    const s = stake ?? BigInt(limit.minBet);
    let v = f === 'half' ? s / 2n : f === 'double' ? s * 2n : f === 'min' ? BigInt(limit.minBet) : BigInt(limit.maxBet);
    if (f === 'max' && balance !== null && balance < v) v = balance;
    if (v < BigInt(limit.minBet)) v = BigInt(limit.minBet);
    if (v > BigInt(limit.maxBet)) v = BigInt(limit.maxBet);
    setAmount(fmt(v, limit.decimals).replace(/,/g, ''));
  };

  return { me, loading, cat, info, limit, wallet, currency, setCurrency, amount, setAmount, stake, stakeError, balance, error, setError, busy, run, adjust, historyKey, refreshHistory: () => setHistoryKey((k) => k + 1) };
}
export type BetState = ReturnType<typeof useBet>;

export function GamePage({ bet, title, blurb, controls, children, note }: { bet: BetState; title: string; blurb: string; controls: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/casino" className="text-xs text-ink-3 hover:text-ink">Casino</Link>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">{blurb}</p>
        </div>
        <div className="flex items-center gap-2">
          {bet.info && <Badge tone="neutral">RTP {(100 - bet.info.houseEdge * 100).toFixed(2)}%</Badge>}
          <Badge tone="sandbox">Test funds only</Badge>
        </div>
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card className="order-2 p-5 lg:order-1">
          {!bet.me && !bet.loading ? (
            <div className="flex flex-col gap-3 text-sm text-ink-2">
              <p>Sign in to play with sandbox test funds.</p>
              <Link href={`/login?next=${encodeURIComponent(typeof window === 'undefined' ? '/casino' : window.location.pathname)}`} className={buttonClasses({})}>Sign in</Link>
              <Link href="/register" className={buttonClasses({ variant: 'secondary' })}>Create an account</Link>
            </div>
          ) : controls}
        </Card>
        <div className="order-1 flex flex-col gap-4 lg:order-2">
          <Card className="relative overflow-hidden p-5 md:p-6">{children}</Card>
          {note}
        </div>
      </div>
      {bet.me && <FairnessStrip refreshKey={bet.historyKey} />}
      {bet.me && bet.info && <RecentBets game={bet.info.code} refreshKey={bet.historyKey} />}
    </div>
  );
}

export function BetError({ error }: { error: ApiError | null }) {
  if (!error) return null;
  const rg = error.code?.startsWith('rg_');
  return (
    <div role="alert" className="rounded-input border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
      {error.message}
      {rg && <> <Link href="/settings/limits" className="underline">Your limits</Link></>}
      {error.message === 'Insufficient balance' && <> <Link href="/wallet?tab=deposit" className="underline">Add test funds</Link></>}
    </div>
  );
}

/** Currency and stake inputs, with the per-currency limits from the server. */
export function StakeInputs({ bet, disabled }: { bet: BetState; disabled?: boolean }) {
  const currencies = bet.cat?.limits ?? [];
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Currency
        <select value={bet.currency} disabled={disabled} onChange={(e) => bet.setCurrency(e.target.value)}
          className="h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink disabled:opacity-60">
          {currencies.map((l) => {
            const c = bet.wallet?.currencies.find((x) => x.code === l.currency);
            return <option key={l.currency} value={l.currency}>{l.displayCode}{c ? ` · ${fmt(c.available, c.decimals)}` : ''}</option>;
          })}
        </select>
      </label>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="stake" className="text-xs font-medium text-ink-2">Bet amount{bet.limit ? ` (${bet.limit.displayCode})` : ''}</label>
        <div className="flex gap-1.5">
          <input id="stake" inputMode="decimal" value={bet.amount} disabled={disabled} onChange={(e) => bet.setAmount(e.target.value)}
            aria-invalid={!!bet.stakeError}
            className={cn('h-10 min-w-0 flex-1 rounded-input border bg-overlay px-3 font-mono text-sm text-ink outline-none disabled:opacity-60',
              bet.stakeError ? 'border-negative/60' : 'border-subtle focus:border-accent')} />
          <button type="button" disabled={disabled} onClick={() => bet.adjust('half')} className="h-10 rounded-input border border-subtle bg-overlay px-2.5 text-xs text-ink-2 hover:text-ink disabled:opacity-60">½</button>
          <button type="button" disabled={disabled} onClick={() => bet.adjust('double')} className="h-10 rounded-input border border-subtle bg-overlay px-2.5 text-xs text-ink-2 hover:text-ink disabled:opacity-60">2×</button>
          <button type="button" disabled={disabled} onClick={() => bet.adjust('max')} className="h-10 rounded-input border border-subtle bg-overlay px-2.5 text-xs text-ink-2 hover:text-ink disabled:opacity-60">Max</button>
        </div>
        {bet.stakeError ? <p className="text-xs text-negative">{bet.stakeError}</p> : bet.limit && (
          <p className="text-xs text-ink-3">Bets {fmt(bet.limit.minBet, bet.limit.decimals)} to {fmt(bet.limit.maxBet, bet.limit.decimals)}. Max win {fmt(bet.limit.maxPayout, bet.limit.decimals)} {bet.limit.displayCode}.</p>
        )}
      </div>
    </div>
  );
}

export function PlaceButton({ bet, label = 'Place bet', disabled, onClick }: { bet: BetState; label?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Button type="button" size="lg" loading={bet.busy} disabled={disabled || !!bet.stakeError || !bet.limit} onClick={onClick} className="w-full">
      {label}
    </Button>
  );
}

/** Shows the player's active seed commitment, so they can see it before they bet. */
function FairnessStrip({ refreshKey }: { refreshKey: number }) {
  const [seed, setSeed] = useState<{ serverSeedHash: string; clientSeed: string; nonce: number } | null>(null);
  useEffect(() => { api<{ active: typeof seed }>('/v1/games/seeds').then((r) => setSeed(r.active)).catch(() => undefined); }, [refreshKey]);
  if (!seed) return null;
  return (
    <Card className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 text-xs">
      <span className="font-medium text-ink-2">Provably fair</span>
      <span className="text-ink-3">Server seed hash <span className="font-mono text-ink">{seed.serverSeedHash.slice(0, 16)}…</span></span>
      <span className="text-ink-3">Client seed <span className="font-mono text-ink">{seed.clientSeed.length > 20 ? `${seed.clientSeed.slice(0, 20)}…` : seed.clientSeed}</span></span>
      <span className="text-ink-3">Next nonce <span className="font-mono text-ink">{seed.nonce}</span></span>
      <Link href="/fairness#seeds" className="ml-auto text-accent hover:underline">Change seeds</Link>
    </Card>
  );
}

export function RecentBets({ game, refreshKey }: { game?: string; refreshKey?: number }) {
  const [rows, setRows] = useState<HistoryRound[] | null>(null);
  useEffect(() => {
    api<HistoryRound[]>(`/v1/games/history?${game ? `game=${game}` : ''}`).then(setRows).catch(() => setRows([]));
  }, [game, refreshKey]);
  return (
    <Card className="mt-4 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">{game ? 'Your recent bets' : 'All bets'}</h2>
        {game && <Link href="/bets" className="text-xs text-accent hover:underline">All bets</Link>}
      </div>
      {!rows ? <div className="mt-4 h-10 animate-pulse rounded-input bg-overlay" /> : rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">No bets yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr><th className="py-2 font-medium">Game</th><th className="font-medium">Bet</th><th className="font-medium">Multiplier</th><th className="font-medium">Result</th><th className="font-medium">Nonce</th><th className="text-right font-medium">Fairness</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const net = BigInt(r.payout) - BigInt(r.stake);
                const href = verifyHref(r);
                return (
                  <tr key={r.id} className="border-t border-subtle">
                    <td className="py-2 capitalize">{r.game}</td>
                    <td className="font-mono tabular">{fmt(r.stake, r.decimals)} <span className="text-ink-3">{r.displayCode}</span></td>
                    <td className="font-mono tabular">{r.status === 'active' ? '–' : `${(r.multiplier ?? 0).toFixed(2)}×`}</td>
                    <td className={cn('font-mono tabular', r.status === 'active' ? 'text-ink-3' : net > 0n ? 'text-positive' : net < 0n ? 'text-negative' : 'text-ink-2')}>
                      {r.status === 'active' ? 'In play' : `${net > 0n ? '+' : ''}${fmt(net, r.decimals)}`}
                    </td>
                    <td className="font-mono text-xs text-ink-3">{r.nonce ?? (r.game === 'crash' ? `#${String(r.params.roundIndex ?? '')}` : '–')}</td>
                    <td className="text-right text-xs">
                      {href ? <Link href={href} className="text-accent hover:underline">Verify</Link>
                        : r.game === 'crash' ? <Link href="/casino/crash" className="text-ink-2 hover:text-ink">Round history</Link>
                          : <span className="text-ink-3" title="Rotate your seed pair to reveal the server seed">After seed change</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function Segmented<T extends string>({ value, options, onChange, disabled, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-ink-2">{label}</span>
      <div className="grid gap-1 rounded-input border border-subtle bg-overlay p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}
            className={cn('h-8 rounded-[4px] text-[13px] capitalize transition-colors disabled:opacity-60', value === o.value ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink')}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
