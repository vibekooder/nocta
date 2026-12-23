'use client';

import { cn } from '@nocta/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseAmount } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import type { BetState } from './kit';

export const AUTO_MAX_ROUNDS = 500;
const COUNTS = [10, 25, 50, 100];
const GAP_MS = 350;

/** What the player set on the Auto tab. Amounts are display text, empty means not used. */
export interface AutoPlan { rounds: string; onWin: string; onLoss: string; stopProfit: string; stopLoss: string }
export const EMPTY_PLAN: AutoPlan = { rounds: '10', onWin: '', onLoss: '', stopProfit: '', stopLoss: '' };

const percent = (v: string) => (v === '' ? 0 : /^\d{1,4}$/.test(v) && Number(v) <= 1000 ? Number(v) : null);

export function planError(bet: BetState): string | null {
  const { plan, limit } = bet;
  const n = Number(plan.rounds);
  if (!/^\d+$/.test(plan.rounds) || n < 1 || n > AUTO_MAX_ROUNDS) return `Choose 1 to ${AUTO_MAX_ROUNDS} rounds`;
  if (percent(plan.onWin) === null || percent(plan.onLoss) === null) return 'Raise the stake by 0 to 1,000 percent';
  if (limit && [plan.stopProfit, plan.stopLoss].some((v) => v !== '' && !parseAmount(v, limit.decimals))) return 'Enter stop amounts like 25';
  return null;
}

function Field({ label, unit, value, onChange, disabled, placeholder }: { label: string; unit: string; value: string; onChange: (v: string) => void; disabled?: boolean; placeholder: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-ink-2">{label}
      <span className="flex h-11 items-center rounded-input border border-subtle bg-canvas/70 pr-3 focus-within:border-accent">
        <input inputMode="decimal" value={value} disabled={disabled} placeholder={placeholder} onChange={(e) => onChange(e.target.value.trim())}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm font-semibold text-ink tabular outline-none placeholder:text-ink-3 disabled:opacity-60" />
        <span className="text-ink-3">{unit}</span>
      </span>
    </label>
  );
}

/** Rounds, stop amounts and, where the stake is a single number, how it changes after a win or a loss. */
export function AutoFields({ bet, flat }: { bet: BetState; flat?: boolean }) {
  const { plan, setPlan } = bet;
  const set = (k: keyof AutoPlan) => (v: string) => setPlan({ ...plan, [k]: v });
  const disabled = bet.autoRunning;
  const unit = bet.limit?.displayCode ?? '';
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="auto-rounds" className="text-xs font-medium text-ink-2">Number of rounds</label>
        <div className="flex h-11 items-center gap-1 rounded-input border border-subtle bg-canvas/70 pr-1 focus-within:border-accent">
          <input id="auto-rounds" inputMode="numeric" value={plan.rounds} disabled={disabled} onChange={(e) => set('rounds')(e.target.value.trim())} className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm font-semibold text-ink tabular outline-none disabled:opacity-60" />
          {COUNTS.map((n) => <button key={n} type="button" disabled={disabled} aria-label={`${n} rounds`} onClick={() => set('rounds')(String(n))} className={cn('h-8 min-w-9 rounded-[9px] px-2 text-[13px] font-semibold tabular disabled:opacity-60', plan.rounds === String(n) ? 'bg-hover text-ink' : 'bg-overlay text-ink-2 hover:text-ink')}>{n}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stop at profit" unit={unit} placeholder="Off" value={plan.stopProfit} onChange={set('stopProfit')} disabled={disabled} />
        <Field label="Stop at loss" unit={unit} placeholder="Off" value={plan.stopLoss} onChange={set('stopLoss')} disabled={disabled} />
        {!flat && <>
          <Field label="After a win, raise by" unit="%" placeholder="0" value={plan.onWin} onChange={set('onWin')} disabled={disabled} />
          <Field label="After a loss, raise by" unit="%" placeholder="0" value={plan.onLoss} onChange={set('onLoss')} disabled={disabled} />
        </>}
      </div>
      {!flat && <p className="text-xs text-ink-3">With 0% the stake goes back to where it started.</p>}
    </div>
  );
}

interface Run { left: number; total: number; net: bigint; wins: number }

/**
 * Repeats the game's own bet. Every round is a normal bet with its own idempotency key, so the server applies
 * the same limits and breaks as to a manual one. The next round starts only when the last one has finished
 * on screen, and any refused bet, a stop amount, leaving the page or hiding the tab ends the run.
 */
export function useAutoRun(bet: BetState, place: () => unknown, settled: boolean, flat?: boolean) {
  const [run, setRun] = useState<Run | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [fired, setFired] = useState(0);
  const handled = useRef(0);
  const stopping = useRef(false);
  /** Stake before the run, put back when it ends. */
  const base = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ place, bet });
  useEffect(() => { latest.current = { place, bet }; });
  const { setAutoRunning } = bet;

  const finish = useCallback((why: string) => {
    setAutoRunning(false);
    if (base.current !== null) latest.current.bet.setAmount(base.current);
    base.current = null;
    setRun(null);
    setEnded(why);
  }, [setAutoRunning]);

  const fire = useCallback(async () => {
    latest.current.bet.lastRound.current = null;
    await latest.current.place();
    setFired((n) => n + 1);
  }, []);

  const start = () => {
    const rounds = Number(bet.plan.rounds);
    stopping.current = false;
    base.current = bet.amount;
    setEnded(null);
    setRun({ left: rounds, total: rounds, net: 0n, wins: 0 });
    setAutoRunning(true);
    void fire();
  };
  const stop = () => { stopping.current = true; setRun((r) => r && { ...r }); };

  useEffect(() => {
    if (!run || fired === handled.current || !settled || bet.busy) return;
    handled.current = fired;
    const r = bet.lastRound.current;
    if (!r) { finish('Stopped: the last bet was not placed.'); return; }
    const decimals = bet.limit?.decimals ?? 6;
    const gain = BigInt(r.payout) - BigInt(r.stake);
    const next: Run = { ...run, left: run.left - 1, net: run.net + gain, wins: run.wins + (gain > 0n ? 1 : 0) };
    setRun(next);
    const limitOf = (v: string) => (v ? parseAmount(v, decimals) : null);
    const profit = limitOf(bet.plan.stopProfit), loss = limitOf(bet.plan.stopLoss);
    const summary = `${next.total - next.left} rounds, ${next.wins} won, result ${next.net > 0n ? '+' : ''}${fmt(next.net, decimals)} ${bet.limit?.displayCode ?? ''}`;
    if (stopping.current) { finish(`Stopped. ${summary}`); return; }
    if (next.left <= 0) { finish(`Finished. ${summary}`); return; }
    if (profit && next.net >= profit) { finish(`Profit target reached. ${summary}`); return; }
    if (loss && next.net <= -loss) { finish(`Loss limit reached. ${summary}`); return; }
    if (document.hidden) { finish(`Stopped because the page was hidden. ${summary}`); return; }
    if (!flat && gain !== 0n && bet.stake !== null) {
      const pct = percent(gain > 0n ? bet.plan.onWin : bet.plan.onLoss) ?? 0;
      bet.setAmount(pct === 0 ? base.current ?? bet.amount : fmt((bet.stake * BigInt(100 + pct)) / 100n, decimals).replace(/,/g, ''));
    }
    // Cleared on unmount only, because this effect runs again on every render it causes.
    timer.current = setTimeout(() => {
      const b = latest.current.bet;
      if (stopping.current) finish(`Stopped. ${summary}`);
      else if (b.stakeError) finish(`Stopped: ${b.stakeError} ${summary}`);
      else void fire();
    }, GAP_MS);
  }, [run, fired, settled, bet, flat, finish, fire]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return { run, ended, start, stop, stopping: !!run && stopping.current };
}
