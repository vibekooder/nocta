'use client';

import { Button, Card, cn, buttonClasses } from '@nocta/ui';
import Link from 'next/link';
import { ChevronDown, Keyboard, Maximize2, Minimize2, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { api, ApiError } from '@/lib/api';
import { parseAmount, useCatalogue, useWallet, verifyHref, walletChanged, type BetLimit, type HistoryRound } from '@/lib/games';
import { GAMES } from '@/lib/nav';
import { fmt, newIdempotencyKey } from '@/lib/wallet';
import { useHotkeys, useHotkeysOn } from '@/lib/hotkeys';
import { markPlayed } from '@/lib/my-games';
import { SHELVES } from '@/lib/shelves';
import { formatDate } from '@/lib/form';
import { EmptyState } from '../empty-state';
import { FavButton } from '../fav-button';
import { Art, GameThumb, themeBackground, type ArtName } from '../game-art';
import { GameRail } from '../game-rail';
import { LiveBets } from '../live-feed';
import { sound } from '@/lib/sound';
import { useSession } from '../session-provider';
import { SoundToggle } from '../sound-toggle';
import { StageScene } from '../stage-fx';
import { BigWin, celebrateWin, WinBurst } from '../win-burst';
import { AutoFields, EMPTY_PLAN, planError, useAutoRun, type AutoPlan } from './auto';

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
  const [mode, setMode] = useState<'manual' | 'auto'>('manual');
  const [plan, setPlan] = useState<AutoPlan>(EMPTY_PLAN);
  const [autoRunning, setAutoRunning] = useState(false);
  /** Stake and payout of the last settled bet this page placed; auto bet reads it. */
  const lastRound = useRef<{ stake: string; payout: string } | null>(null);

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
      const round = r as { status?: string; stake?: string; payout?: string } | null;
      if (round?.status === 'settled' && round.stake && round.payout) lastRound.current = { stake: round.stake, payout: round.payout };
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

  return { game, me, loading, cat, info, limit, wallet, currency, setCurrency, amount, setAmount, stake, stakeError, balance, error, setError, busy, run, release, adjust, mode, setMode, plan, setPlan, autoRunning, setAutoRunning, lastRound, historyKey, refreshHistory: () => setHistoryKey((k) => k + 1) };
}
export type BetState = ReturnType<typeof useBet>;

/** Covers the stage while a game gets ready: its own artwork lands, a bar fills, then it opens. */
function GameIntro({ game, title, ready }: { game: string; title: string; ready: boolean }) {
  const [stage, setStage] = useState<'on' | 'leaving' | 'gone'>('on');
  const born = useRef(0);
  useEffect(() => { born.current = performance.now(); }, []);
  useEffect(() => {
    if (stage === 'gone') return;
    const calm = reducedMotion();
    // Opens by itself after a while, so a failed request can still show its message on the stage.
    const wait = stage === 'leaving' ? (calm ? 0 : 430) : (ready ? (calm ? 0 : 750) : 5000) - (performance.now() - born.current);
    const t = setTimeout(() => setStage(stage === 'on' ? 'leaving' : 'gone'), Math.max(0, wait));
    return () => clearTimeout(t);
  }, [stage, ready]);
  if (stage === 'gone') return null;
  return (
    <div className={cn('pointer-events-none absolute inset-0 z-30 grid place-items-center overflow-hidden', stage === 'leaving' && 'animate-intro-out')} style={{ background: themeBackground(game) }} aria-hidden>
      <span className="absolute left-1/2 top-1/2 size-[1200px] -translate-x-1/2 -translate-y-1/2"><span className="sunburst block size-full animate-[spin_14s_linear_infinite] text-white/16" /></span>
      <div className="relative flex flex-col items-center px-4 text-center text-white">
        <Art name={game as ArtName} eager className="size-40 animate-slam drop-shadow-[0_24px_24px_rgb(0_0_0/0.4)] md:size-60" />
        <span className="text-chunk mt-2 font-display text-3xl font-black uppercase leading-none tracking-[-0.05em] md:text-5xl">{title}</span>
        <span className="mt-6 block h-2.5 w-44 overflow-hidden rounded-full bg-black/35 p-0.5"><span className="block h-full origin-left animate-load rounded-full bg-white" /></span>
      </div>
    </div>
  );
}

/** One frame for every game: controls docked to the stage, a tool bar under both, then details and more games. */
export function GamePage({ bet, title, blurb, controls, children, note, keys }: { bet: BetState; title: string; blurb: string; controls: ReactNode; children: ReactNode; note?: ReactNode; /** Extra hotkeys of this game, as key and what it does. */ keys?: [string, string][] }) {
  const [theatre, setTheatre] = useState(false);
  const [hotkeys, setHotkeys] = useHotkeysOn();
  const home = SHELVES.find((s) => s.games.some((g) => g.slug === bet.game));
  useEffect(() => { markPlayed(bet.game); }, [bet.game]);
  const tool = 'grid size-10 shrink-0 place-items-center rounded-input text-ink-2 hover:bg-overlay hover:text-ink';
  return (
    <div className={cn('mx-auto', theatre ? 'max-w-none' : 'max-w-[1240px]')}>
      <div className="overflow-hidden rounded-card bg-raised shadow-lift md:rounded-modal">
        <div className="grid grid-cols-1 lg:grid-cols-[312px_minmax(0,1fr)]">
          <div className="order-2 min-w-0 p-4 lg:order-1">
            {!bet.me && !bet.loading ? (
              <div className="flex h-full flex-col justify-center gap-3 text-center text-sm text-ink-2">
                <Art name={bet.game as ArtName} className="mx-auto hidden size-40 lg:block" />
                <p>Sign in to play with sandbox test funds.</p>
                <Link href={`/login?next=${encodeURIComponent(`/casino/${bet.game}`)}`} className={buttonClasses({ size: 'lg' })}>Sign in</Link>
                <Link href="/register" className={buttonClasses({ variant: 'secondary' })}>Create an account</Link>
              </div>
            ) : controls}
          </div>
          <div className={cn('relative isolate order-1 flex min-w-0 min-h-[340px] flex-col justify-center overflow-hidden bg-canvas p-4 md:p-8 lg:order-2', theatre ? 'md:min-h-[calc(100dvh-190px)]' : 'md:min-h-[560px]')}>
            <StageScene game={bet.game} />
            {children}
            <WinBurst />
            <GameIntro game={bet.game} title={title} ready={!!bet.cat && !bet.loading} />
          </div>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-t border-white/5 bg-canvas/45 px-2 py-1.5 md:px-3">
          <div className="flex items-center gap-0.5">
            <FavButton slug={bet.game} name={title} className={tool} />
            <SoundToggle className={tool} />
            <button type="button" onClick={() => setTheatre(!theatre)} aria-pressed={theatre} aria-label="Theatre mode" title="Theatre mode" className={cn(tool, 'max-lg:hidden')}>{theatre ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
            <button type="button" onClick={() => setHotkeys(!hotkeys)} aria-pressed={hotkeys} aria-label="Hotkeys" title={hotkeys ? 'Hotkeys are on' : 'Turn hotkeys on'} className={cn(tool, 'max-lg:hidden', hotkeys && 'text-accent')}><Keyboard size={18} /></button>
          </div>
          <Link href="/" aria-label="Raika home" className="font-display text-base font-black tracking-[-0.05em] text-ink-2 hover:text-ink">raika<span className="text-accent">.wtf</span></Link>
          <Link href="/fairness#seeds" className="flex h-10 items-center justify-self-end gap-1.5 rounded-input px-2.5 text-[13px] font-semibold text-ink-2 hover:bg-overlay hover:text-ink"><ShieldCheck size={16} className="text-positive" />Fairness</Link>
        </div>
      </div>

      {hotkeys && (
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-xs text-ink-3 max-lg:hidden">
          {[['Space', 'main button'], ['Q', 'halve bet'], ['E', 'double bet'], ...(keys ?? [])].map(([k, does]) => <span key={k}><kbd className="rounded-md bg-overlay px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">{k}</kbd> {does}</span>)}
        </p>
      )}

      <details open className="group/info mt-4 rounded-card bg-raised">
        <summary className="flex cursor-pointer list-none items-center gap-3.5 p-4 [&::-webkit-details-marker]:hidden md:px-5">
          <GameThumb slug={bet.game} className="size-13 rounded-input" />
          <span className="min-w-0">
            <h1 className="font-display text-xl leading-tight font-black tracking-[-0.04em] md:text-2xl">{title}</h1>
            <span className="mt-0.5 block text-xs font-medium text-ink-3">Raika {home?.label.toLowerCase()}{bet.info && <span className="font-bold tabular text-positive sm:hidden"> · RTP {(100 - bet.info.houseEdge * 100).toFixed(2)}%</span>}</span>
          </span>
          {bet.info && <span className="ml-auto max-sm:hidden rounded-full bg-positive/12 px-3 py-1.5 text-xs font-bold tabular whitespace-nowrap text-positive">RTP {(100 - bet.info.houseEdge * 100).toFixed(2)}%</span>}
          <ChevronDown size={18} className={cn('shrink-0 text-ink-3 transition-transform group-open/info:rotate-180 max-sm:ml-auto', !bet.info && 'ml-auto')} />
        </summary>
        <div className="px-4 pb-4 md:px-5 md:pb-5">
          <p className="max-w-2xl text-sm leading-relaxed text-ink-2">{blurb}</p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-3"><span>Test funds only</span>{bet.me && <FairnessStrip refreshKey={bet.historyKey} />}</div>
        </div>
      </details>
      <BigWin game={bet.game} />
      {note && <div className="mt-4">{note}</div>}
      {bet.me && bet.info && <RecentBets game={bet.info.code} refreshKey={bet.historyKey} />}
      {home && <div className="mt-8"><GameRail art={home.art} title={`More ${home.label.toLowerCase()}`} href={`/casino?view=${home.id}`} games={home.games.filter((g) => g.slug !== bet.game)} /></div>}
      <div className="mt-8"><LiveBets /></div>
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

/**
 * Currency and stake inputs, with the per-currency limits from the server. On a phone both share one row under
 * the main button. `auto` adds the Manual and Auto tabs; "flat" is for games whose stake auto bet must not change.
 */
export function StakeInputs({ bet, disabled, auto }: { bet: BetState; disabled?: boolean; auto?: 'full' | 'flat' }) {
  const currencies = bet.cat?.limits ?? [];
  const off = disabled || bet.autoRunning;
  useHotkeys(off ? {} : { KeyQ: () => bet.adjust('half'), KeyE: () => bet.adjust('double') });
  return (
    <div className="flex flex-col gap-3">
      {auto && (
        <div className="max-lg:order-1"><Segmented hideLabel label="Bet mode" value={bet.mode} disabled={off} onChange={bet.setMode} options={[{ value: 'manual', label: 'Manual' }, { value: 'auto', label: 'Auto' }]} /></div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 lg:flex lg:flex-col lg:gap-3">
        <div className="contents lg:order-2 lg:flex lg:flex-col lg:gap-1.5">
          <label htmlFor="stake" className="text-xs font-medium text-ink-2 max-lg:sr-only">Bet amount{bet.limit ? ` (${bet.limit.displayCode})` : ''}</label>
          <div className={cn('flex h-12 min-w-0 items-center gap-1 rounded-input border bg-canvas/70 pr-1', bet.stakeError ? 'border-negative/60' : 'border-subtle focus-within:border-accent')}>
            <input id="stake" inputMode="decimal" value={bet.amount} disabled={off} onChange={(e) => bet.setAmount(e.target.value)}
              aria-invalid={!!bet.stakeError}
              className="h-full min-w-0 flex-1 bg-transparent px-3 text-base font-semibold text-ink tabular outline-none disabled:opacity-60" />
            {([['half', '½', 'Halve bet'], ['double', '2×', 'Double bet'], ['max', 'Max', 'Maximum bet']] as const).map(([f, label, aria]) => (
              <button key={f} type="button" aria-label={aria} disabled={off} onClick={() => bet.adjust(f)} className="h-9 min-w-9 rounded-[9px] bg-overlay px-2.5 text-[13px] font-semibold text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-60">{label}</button>
            ))}
          </div>
          {bet.stakeError ? <p className="text-xs text-negative max-lg:order-1 max-lg:col-span-2">{bet.stakeError}</p> : bet.limit && (
            <p className="text-xs text-ink-3 max-lg:order-1 max-lg:col-span-2">Bets {fmt(bet.limit.minBet, bet.limit.decimals)} to {fmt(bet.limit.maxBet, bet.limit.decimals)}. Max win {fmt(bet.limit.maxPayout, bet.limit.decimals)} {bet.limit.displayCode}.</p>
          )}
        </div>
        <label className="relative flex flex-col gap-1.5 text-xs font-medium text-ink-2 lg:order-1"><span className="max-lg:sr-only">Currency</span>
          {/* A phone shows only the code; the list that opens also carries the balances. */}
          <span className="pointer-events-none flex h-12 items-center gap-1.5 rounded-input border border-subtle bg-canvas/70 px-3 text-sm font-semibold text-ink lg:hidden" aria-hidden>{bet.limit?.displayCode ?? bet.currency}<ChevronDown size={14} className="text-ink-3" /></span>
          <select value={bet.currency} disabled={off} onChange={(e) => bet.setCurrency(e.target.value)}
            className="field h-12 font-semibold disabled:opacity-60 max-lg:absolute max-lg:inset-0 max-lg:size-full max-lg:opacity-0 max-lg:disabled:opacity-0">
            {currencies.map((l) => {
              const c = bet.wallet?.currencies.find((x) => x.code === l.currency);
              return <option key={l.currency} value={l.currency}>{l.displayCode}{c ? ` · ${fmt(c.available, c.decimals)}` : ''}</option>;
            })}
          </select>
        </label>
      </div>
      {auto && bet.mode === 'auto' && <div className="max-lg:order-2"><AutoFields bet={bet} flat={auto === 'flat'} /></div>}
    </div>
  );
}

/** True while the element sits below what a phone shows above the dock. */
function useBelowFold(ref: RefObject<HTMLElement | null>) {
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setBelow(!!e && !e.isIntersecting && e.boundingClientRect.top > 0), { rootMargin: '0px 0px -84px 0px', threshold: 0.9 });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [ref]);
  return below;
}

/**
 * The main button. Games that can repeat pass `settled`, true once the last round has finished on screen;
 * on the Auto tab the button then starts and stops a run.
 */
export function PlaceButton({ bet, label = 'Place bet', disabled, onClick, settled, flat }: { bet: BetState; label?: string; disabled?: boolean; onClick: () => unknown; settled?: boolean; flat?: boolean }) {
  const auto = useAutoRun(bet, onClick, settled ?? false, flat);
  const isAuto = settled !== undefined && bet.mode === 'auto';
  const wrong = isAuto ? planError(bet) : null;
  const blocked = bet.busy || disabled || !!bet.stakeError || !bet.limit || !!wrong;
  const spot = useRef<HTMLDivElement>(null);
  const below = useBelowFold(spot);
  const press = () => {
    sound.tap();
    // On a phone, line the page up so the board and this button are on screen together.
    if ((below || isAuto) && window.innerWidth < 1024) spot.current?.scrollIntoView({ block: 'end', behavior: reducedMotion() ? 'auto' : 'smooth' });
    if (isAuto) auto.start(); else void onClick();
  };
  useHotkeys({ Space: auto.run ? auto.stop : blocked ? undefined : press });
  const big = 'h-14 w-full text-base';
  const net = auto.run?.net ?? 0n;
  return (
    <div ref={spot} className="flex scroll-mb-[calc(76px+env(safe-area-inset-bottom))] flex-col gap-2 max-lg:order-first">
      {below && !auto.run && (
        <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t border-white/8 bg-canvas px-4 py-2 md:hidden">
          <span className="min-w-16 text-xs leading-tight text-ink-2">Bet<b className="block text-sm tabular text-ink">{bet.amount || '–'} {bet.limit?.displayCode}</b></span>
          <Button type="button" size="lg" loading={bet.busy} disabled={blocked} onClick={press} className="h-13 flex-1 text-base">{isAuto ? 'Start auto' : label}</Button>
        </div>
      )}
      {auto.run ? (
        <Button type="button" size="lg" variant="secondary" disabled={auto.stopping} onClick={auto.stop} className={big}>
          {auto.stopping ? 'Stopping after this round' : <>Stop auto <span className="tabular text-ink-2">{auto.run.left} left</span></>}
        </Button>
      ) : (
        <Button type="button" size="lg" loading={bet.busy} disabled={blocked} onClick={press} className={big}>{isAuto ? 'Start auto' : label}</Button>
      )}
      {isAuto && (wrong || auto.run || auto.ended) && (
        <p role="status" className={cn('text-center text-xs tabular', wrong ? 'text-negative' : 'text-ink-2')}>
          {wrong ?? (auto.run ? <>Result so far <b className={net > 0n ? 'text-positive' : net < 0n ? 'text-negative' : 'text-ink'}>{net > 0n ? '+' : ''}{fmt(net, bet.limit?.decimals ?? 6)}</b></> : auto.ended)}
        </p>
      )}
    </div>
  );
}

/** Shows the player's active seed commitment, so they can see it before they bet. */
function FairnessStrip({ refreshKey }: { refreshKey: number }) {
  const [seed, setSeed] = useState<{ serverSeedHash: string; clientSeed: string; nonce: number } | null>(null);
  useEffect(() => { api<{ active: typeof seed }>('/v1/games/seeds').then((r) => setSeed(r.active)).catch(() => undefined); }, [refreshKey]);
  if (!seed) return null;
  return (
    <>
      <span>Seed hash <span className="font-mono text-ink-2">{seed.serverSeedHash.slice(0, 12)}…</span></span>
      <span>Next nonce <span className="font-mono text-ink-2">{seed.nonce}</span></span>
    </>
  );
}

export function RecentBets({ game, refreshKey, title, paged }: { game?: string; refreshKey?: number; title?: string; paged?: boolean }) {
  const [rows, setRows] = useState<HistoryRound[] | null>(null);
  const [more, setMore] = useState<'idle' | 'busy' | 'end'>('idle');
  const load = useCallback((before?: string) => api<HistoryRound[]>(`/v1/games/history?${new URLSearchParams({ ...(game ? { game } : {}), ...(before ? { before } : {}) })}`), [game]);
  useEffect(() => {
    let live = true;
    load().then((r) => { if (live) { setRows(r); setMore(r.length < PAGE ? 'end' : 'idle'); } }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [load, refreshKey]);
  const next = () => {
    const last = rows?.at(-1);
    if (!last) return;
    setMore('busy');
    load(last.createdAt).then((r) => { setRows([...rows!, ...r]); setMore(r.length < PAGE ? 'end' : 'idle'); }).catch(() => setMore('idle'));
  };
  return (
    <Card className="mt-4 p-5">
      <div className="flex items-center justify-between">
        <h2 className="card-title">{title ?? 'Your recent bets'}</h2>
        {game && !paged && <Link href="/bets" className="text-xs text-accent hover:underline">All bets</Link>}
      </div>
      {!rows ? <div className="mt-4 h-10 animate-pulse rounded-input bg-overlay" /> : rows.length === 0 ? (
        paged ? <EmptyState art="dice" title="No bets yet" action={<Link href="/casino" className={buttonClasses({ size: 'sm' })}>See the games</Link>}>Every round you play is kept here, with a way to check it.</EmptyState>
          : <p className="mt-3 text-sm text-ink-2">No bets yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-subtle text-sm">
          {rows.map((r) => {
            const net = BigInt(r.payout) - BigInt(r.stake);
            const href = verifyHref(r);
            return (
              <li key={r.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-2.5 md:grid-cols-[minmax(0,1.6fr)_1fr_0.6fr_1fr_120px]">
                <span className="flex min-w-0 items-center gap-2.5 max-md:row-span-2">
                  <GameThumb slug={r.game} className="size-9 md:size-8" />
                  <span className="min-w-0"><span className="block truncate font-semibold">{GAMES.find((g) => g.slug === r.game)?.name ?? r.game}</span><span className="block text-xs text-ink-3">{formatDate(r.createdAt)}</span></span>
                </span>
                <span className="tabular max-md:hidden">{fmt(r.stake, r.decimals)} <span className="text-ink-3">{r.displayCode}</span></span>
                <span className="text-ink-2 tabular max-md:hidden">{r.status === 'active' ? '' : `${(r.multiplier ?? 0).toFixed(2)}×`}</span>
                <span className={cn('text-right font-semibold tabular md:text-left', r.status === 'active' ? 'text-ink-3' : net > 0n ? 'text-positive' : net < 0n ? 'text-ink-2' : 'text-ink-2')}>
                  {r.status === 'active' ? 'In play' : `${net > 0n ? '+' : ''}${fmt(net, r.decimals)}`}
                  <span className="font-normal text-ink-3 md:hidden"> {r.displayCode}{r.status === 'settled' && `, ${(r.multiplier ?? 0).toFixed(2)}×`}</span>
                </span>
                <span className="text-right text-xs">
                  {href ? <Link href={href} className="font-semibold text-accent hover:underline">Verify</Link>
                    : r.game === 'crash' ? <Link href="/casino/crash" className="text-ink-2 hover:text-ink">Round #{String(r.params.roundIndex ?? '')}</Link>
                      : <Link href="/fairness" className="text-ink-3 hover:text-ink-2" title="Change your seeds to reveal the server seed of this round">After seed change</Link>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {paged && rows && rows.length > 0 && more !== 'end' && <Button variant="secondary" className="mt-4 w-full" loading={more === 'busy'} onClick={next}>Show more</Button>}
    </Card>
  );
}
/** Rounds the API returns at a time. */
const PAGE = 50;

export function Segmented<T extends string>({ value, options, onChange, disabled, label, hideLabel }: { hideLabel?: boolean; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      {!hideLabel && <span className="text-xs font-medium text-ink-2">{label}</span>}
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
