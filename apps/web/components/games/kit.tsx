'use client';

import { Button, Card, cn, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { parseAmount, useCatalogue, useWallet, verifyHref, walletChanged, type BetLimit, type HistoryRound } from '@/lib/games';
import { GAMES } from '@/lib/nav';
import { fmt, newIdempotencyKey } from '@/lib/wallet';
import { Art, GameThumb, type ArtName } from '../game-art';
import { sound } from '@/lib/sound';
import { useSession } from '../session-provider';
import { SoundToggle } from '../sound-toggle';
import { StageScene } from '../stage-fx';
import { BigWin, celebrateWin, WinBurst } from '../win-burst';

const CURRENCY_KEY = 'nocta:bet-currency';

/** State shared by every game page: signed-in player, currency, stake, limits, balance and errors. */
export function useBet(game: string, { topMultiple }: { topMultiple?: number } = {}) {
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

  const info = cat?.games.find((g) => g.code === game);
  const shared = cat?.limits.find((l) => l.currency === currency);
  // Slots have their own ceiling per round, and only take bets whose top prize fits under it.
  const limit: BetLimit | undefined = useMemo(() => {
    if (!shared || !info) return shared;
    const maxPayout = BigInt(shared.maxPayout) * BigInt(info.maxPayoutFactor);
    const fits = topMultiple ? maxPayout / BigInt(topMultiple) : BigInt(shared.maxBet);
    return { ...shared, maxPayout: maxPayout.toString(), maxBet: (fits < BigInt(shared.maxBet) ? fits : BigInt(shared.maxBet)).toString() };
  }, [shared, info, topMultiple]);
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

  const release = useCallback(() => { walletChanged(); setHistoryKey((k) => k + 1); }, []);

  /**
   * Runs a bet request with a fresh idempotency key, refreshing balances and history afterwards.
   * With `hold`, a successful bet leaves them alone until `release`, so a long animation is not spoiled.
   */
  const run = useCallback(async <T,>(fn: (key: string) => Promise<T>, { hold }: { hold?: boolean } = {}): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn(newIdempotencyKey());
      if (!hold) release();
      return r;
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('Something went wrong. Try again.', 0));
      walletChanged();
      return null;
    } finally {
      setBusy(false);
    }
  }, [release]);

  const adjust = (f: 'half' | 'double' | 'min' | 'max') => {
    if (!limit) return;
    const s = stake ?? BigInt(limit.minBet);
    let v = f === 'half' ? s / 2n : f === 'double' ? s * 2n : f === 'min' ? BigInt(limit.minBet) : BigInt(limit.maxBet);
    if (f === 'max' && balance !== null && balance < v) v = balance;
    if (v < BigInt(limit.minBet)) v = BigInt(limit.minBet);
    if (v > BigInt(limit.maxBet)) v = BigInt(limit.maxBet);
    setAmount(fmt(v, limit.decimals).replace(/,/g, ''));
  };

  return { game, me, loading, cat, info, limit, wallet, currency, setCurrency, amount, setAmount, stake, stakeError, balance, error, setError, busy, run, release, adjust, historyKey, refreshHistory: () => setHistoryKey((k) => k + 1) };
}
export type BetState = ReturnType<typeof useBet>;

/** One frame for every game: controls docked to the stage, a fairness bar under both, then the details. */
export function GamePage({ bet, title, blurb, controls, children, note }: { bet: BetState; title: string; blurb: string; controls: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="mx-auto max-w-[1200px]">
      <div className="overflow-hidden rounded-card bg-raised shadow-lift md:rounded-modal">
        <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="order-2 min-w-0 p-4 md:p-5 lg:order-1">
            {!bet.me && !bet.loading ? (
              <div className="flex h-full flex-col justify-center gap-3 text-center text-sm text-ink-2">
                <Art name={bet.game as ArtName} className="mx-auto hidden size-40 lg:block" />
                <p>Sign in to play with sandbox test funds.</p>
                <Link href={`/login?next=${encodeURIComponent(`/casino/${bet.game}`)}`} className={buttonClasses({ size: 'lg' })}>Sign in</Link>
                <Link href="/register" className={buttonClasses({ variant: 'secondary' })}>Create an account</Link>
              </div>
            ) : controls}
          </div>
          <div className="relative isolate order-1 flex min-w-0 min-h-[340px] flex-col justify-center overflow-hidden bg-canvas p-4 md:min-h-[540px] md:p-8 lg:order-2">
            <StageScene game={bet.game} />
            {children}
            <WinBurst />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-canvas/40 px-4 py-3 text-xs text-ink-3 md:px-5">
          {bet.info && <span>RTP <b className="font-semibold text-ink">{(100 - bet.info.houseEdge * 100).toFixed(2)}%</b></span>}
          <SoundToggle className="-my-1 size-8 rounded-[9px] bg-raised" />
          <span>Test funds only</span>
          {bet.me ? <FairnessStrip refreshKey={bet.historyKey} /> : <Link href="/fairness" className="ml-auto flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink"><ShieldCheck size={15} className="text-positive" />Provably fair</Link>}
        </div>
      </div>
      <div className="mt-5 flex items-center gap-4">
        <GameThumb slug={bet.game} className="size-16 rounded-input" />
        <div>
          <h1 className="font-display text-2xl font-black tracking-[-0.04em] md:text-3xl">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">{blurb}</p>
        </div>
      </div>
      <BigWin game={bet.game} />
      {note && <div className="mt-5">{note}</div>}
      {bet.me && bet.info && <RecentBets game={bet.info.code} refreshKey={bet.historyKey} />}
    </div>
  );
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Eases a number to `value` each time `runKey` changes. `done` is false while it is still moving. */
export function useCountTo(value: number | undefined, runKey: string | undefined, { from = 0, ms = 600 }: { from?: number; ms?: number } = {}) {
  const [shown, setShown] = useState<number | undefined>(value);
  const [doneKey, setDoneKey] = useState<string | undefined>(undefined);
  const start = useRef(from);
  start.current = from;
  useEffect(() => {
    if (value === undefined || !runKey) return;
    if (reducedMotion()) { setShown(value); setDoneKey(runKey); return; }
    const t0 = performance.now(); const a = start.current; let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      setShown(k === 1 ? value : a + (value - a) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step); else setDoneKey(runKey);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, runKey, ms]);
  return { shown, done: runKey !== undefined && doneKey === runKey };
}

/** True once `ms` have passed since `runKey` last changed; used to hold back a result while it animates. */
export function useSettled(runKey: string | undefined, ms: number) {
  const [settled, setSettled] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!runKey) return;
    const t = setTimeout(() => setSettled(runKey), reducedMotion() ? 0 : ms);
    return () => clearTimeout(t);
  }, [runKey, ms]);
  return runKey !== undefined && settled === runKey;
}

/** Result line under a stage. Only a net profit gets the win treatment. */
export function Outcome({ tone, children, runKey }: { tone: 'idle' | 'win' | 'lose' | 'push'; children: ReactNode; runKey?: string }) {
  useEffect(() => { if (tone === 'win' && runKey) celebrateWin(runKey); }, [tone, runKey]);
  return (
    <div key={runKey} className={cn('mx-auto w-fit rounded-full px-4 py-2 text-center text-sm font-semibold',
      tone === 'win' ? 'animate-win bg-positive text-[#00281a] shadow-[0_0_44px_-6px_var(--color-positive)]' : tone === 'lose' ? 'bg-black/35 text-ink-2' : 'bg-black/35 text-ink')}>
      {children}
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
          className="h-12 rounded-input border border-subtle bg-canvas/70 px-3 text-sm font-semibold text-ink disabled:opacity-60">
          {currencies.map((l) => {
            const c = bet.wallet?.currencies.find((x) => x.code === l.currency);
            return <option key={l.currency} value={l.currency}>{l.displayCode}{c ? ` · ${fmt(c.available, c.decimals)}` : ''}</option>;
          })}
        </select>
      </label>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="stake" className="text-xs font-medium text-ink-2">Bet amount{bet.limit ? ` (${bet.limit.displayCode})` : ''}</label>
        <div className={cn('flex h-12 items-center gap-1 rounded-input border bg-canvas/70 pr-1', bet.stakeError ? 'border-negative/60' : 'border-subtle focus-within:border-accent')}>
          <input id="stake" inputMode="decimal" value={bet.amount} disabled={disabled} onChange={(e) => bet.setAmount(e.target.value)}
            aria-invalid={!!bet.stakeError}
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-base font-semibold text-ink tabular outline-none disabled:opacity-60" />
          {([['half', '½', 'Halve bet'], ['double', '2×', 'Double bet'], ['max', 'Max', 'Maximum bet']] as const).map(([f, label, aria]) => (
            <button key={f} type="button" aria-label={aria} disabled={disabled} onClick={() => bet.adjust(f)} className="h-9 min-w-9 rounded-[9px] bg-overlay px-2.5 text-[13px] font-semibold text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-60">{label}</button>
          ))}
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
    <Button type="button" size="lg" loading={bet.busy} disabled={disabled || !!bet.stakeError || !bet.limit} onClick={() => { sound.tap(); onClick(); }} className="h-14 w-full text-base">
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
    <>
      <span className="hidden md:inline">Seed hash <span className="font-mono text-ink-2">{seed.serverSeedHash.slice(0, 12)}…</span></span>
      <span className="hidden md:inline">Next nonce <span className="font-mono text-ink-2">{seed.nonce}</span></span>
      <Link href="/fairness#seeds" className="ml-auto flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink"><ShieldCheck size={15} className="text-positive" />Provably fair, change seeds</Link>
    </>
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
        <h2 className="font-display text-base font-extrabold tracking-[-0.02em]">{game ? 'Your recent bets' : 'All bets'}</h2>
        {game && <Link href="/bets" className="text-xs text-accent hover:underline">All bets</Link>}
      </div>
      {!rows ? <div className="mt-4 h-10 animate-pulse rounded-input bg-overlay" /> : rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">No bets yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr><th className="py-2 font-medium">Game</th><th className="font-medium">Bet</th><th className="font-medium">Multiplier</th><th className="font-medium">Result</th><th className="font-medium">Nonce</th><th className="text-right font-medium">Fairness</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const net = BigInt(r.payout) - BigInt(r.stake);
                const href = verifyHref(r);
                return (
                  <tr key={r.id} className="border-t border-subtle">
                    <td className="py-2.5"><span className="flex items-center gap-2.5 font-semibold "><GameThumb slug={r.game} className="size-7" />{GAMES.find((g) => g.slug === r.game)?.name ?? r.game}</span></td>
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
      <div className="grid gap-1 rounded-input bg-canvas/70 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}
            className={cn('h-10 rounded-[9px] text-[13px] font-semibold capitalize transition-colors disabled:opacity-60', value === o.value ? 'bg-hover text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]' : 'text-ink-2 hover:text-ink')}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
