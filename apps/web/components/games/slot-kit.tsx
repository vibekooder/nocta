'use client';

import { Button, cn } from '@nocta/ui';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { holdBalance, walletChanged } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import type { Round } from '@/lib/games';
import { BetError, Outcome, PlaceButton, StakeInputs, type BetState } from './kit';

/** One symbol on the board. The id follows it while it falls or walks, so the browser can animate the move. */
export interface SlotCell { id: number; value: number }

export interface SlotFrame {
  cells: SlotCell[];
  /** Cells that are paying in this frame. */
  hits?: ReadonlySet<number>;
  /** Set when the frame starts a fresh spin, so every symbol drops in. */
  fresh?: boolean;
  /** Won so far this round, in hundredths of the bet. */
  won: number;
  multiplier?: number;
  /** Free spin counter, for example "3 of 9". */
  free?: string;
  /** Large message over the board. */
  banner?: string;
  ms: number;
}

let nextId = 1;
export const newCells = (values: readonly number[]): SlotCell[] => values.map((value) => ({ id: nextId++, value }));

/** Board after the hit cells left: survivors keep their id and slide down, new symbols fill in from the top. */
export function tumble(cells: readonly SlotCell[], hits: ReadonlySet<number>, after: readonly number[], rows: number): SlotCell[] {
  const out: SlotCell[] = [];
  for (let c = 0; c < after.length / rows; c++) {
    const kept = cells.slice(c * rows, (c + 1) * rows).filter((_, r) => !hits.has(c * rows + r));
    out.push(...newCells(after.slice(c * rows, (c + 1) * rows - kept.length)), ...kept);
  }
  return out;
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Steps through a round's frames. Balances and history refresh only when the last frame is reached. */
export function useSlot(bet: BetState, toFrames: (r: Round) => SlotFrame[]) {
  const [round, setRound] = useState<Round | null>(null);
  const [frames, setFrames] = useState<SlotFrame[]>([]);
  const [at, setAt] = useState(0);
  const [turbo, setTurbo] = useState(false);
  const held = useRef<(() => void) | null>(null);
  const last = frames.length - 1;
  const playing = round !== null && at < last;
  const { release } = bet;

  useEffect(() => {
    if (!playing) {
      if (held.current) { held.current(); held.current = null; release(); }
      return;
    }
    const t = setTimeout(() => setAt((i) => i + 1), frames[at]!.ms * (turbo ? 0.4 : 1));
    return () => clearTimeout(t);
  }, [playing, at, frames, turbo, release]);
  // Leaving the page mid-animation still refreshes the balance in the top bar.
  useEffect(() => () => { if (held.current) { held.current(); walletChanged(); } }, []);

  const play = useCallback(async (request: (key: string) => Promise<Round>) => {
    const free = holdBalance();
    const r = await bet.run(request, { hold: true });
    if (!r) { free(); return; }
    held.current = free;
    const f = toFrames(r);
    setFrames(f);
    setRound(r);
    setAt(reduced() ? f.length - 1 : 0);
  }, [bet, toFrames]);

  return { round, frame: frames[at], playing, play, skip: () => setAt(last), turbo, setTurbo };
}
export type SlotState = ReturnType<typeof useSlot>;
/** What the controls and the outcome need; the showpiece slots animate on a canvas and have no frames. */
export type SlotRun = Pick<SlotState, 'round' | 'playing' | 'skip' | 'turbo' | 'setTurbo'>;

/** The reels. Symbols are placed by column and row; moving and dropping are plain CSS animations. */
export function SlotBoard({ cells, frame, cols, rows, render, className, label, overlay }: {
  cells: readonly SlotCell[]; frame?: SlotFrame; cols: number; rows: number; render: (value: number, hit: boolean) => ReactNode; className?: string; label: string; overlay?: ReactNode;
}) {
  const hits = frame?.hits;
  return (
    <div className={cn('relative mx-auto w-full overflow-hidden rounded-card bg-[#070920]/75 shadow-[inset_0_0_0_3px_rgb(255_255_255/0.1),0_24px_50px_-20px_rgb(0_0_0/0.9)]', className)} style={{ aspectRatio: `${cols} / ${rows}` }} role="img" aria-label={label}>
      {Array.from({ length: cols - 1 }, (_, i) => <span key={i} className="absolute inset-y-0 w-px bg-white/6" style={{ left: `${((i + 1) / cols) * 100}%` }} aria-hidden />)}
      {cells.map((cell, i) => {
        const col = Math.floor(i / rows), row = i % rows;
        const hit = hits?.has(i) ?? false;
        return (
          <span key={cell.id} className={cn('absolute animate-drop p-[0.6%] transition-[left,top,opacity,filter] duration-300 ease-[var(--ease-out-soft)]', hits && !hit && 'opacity-35 saturate-50')}
            style={{ width: `${100 / cols}%`, height: `${100 / rows}%`, left: `${(col / cols) * 100}%`, top: `${(row / rows) * 100}%`, animationDelay: `${frame?.fresh ? col * 45 : 0}ms`, ['--fall' as string]: `${rows * 100}%` }}>
            <span className={cn('relative grid size-full place-items-center rounded-[14%]', hit && 'animate-hit bg-accent/25 shadow-[inset_0_0_0_2px_var(--color-accent),0_0_24px_-4px_var(--color-accent)]')}>{render(cell.value, hit)}</span>
          </span>
        );
      })}
      {overlay}
      {frame?.banner && (
        <div className="absolute inset-0 grid place-items-center bg-black/65 p-4 text-center">
          <div className="animate-win font-display text-[clamp(24px,5vw,52px)] font-black leading-[1.02] tracking-[-0.05em] text-white [text-shadow:0_4px_0_rgb(0_0_0/0.4)]">{frame.banner}</div>
        </div>
      )}
    </div>
  );
}

/** Win so far, free spin counter and multiplier above the reels. */
export function SlotHud({ bet, slot, idle, multiplierLabel, counterLabel = 'Free spin' }: { bet: BetState; slot: SlotState; idle: string; multiplierLabel?: string; counterLabel?: string }) {
  const { frame, round, playing } = slot;
  const decimals = bet.limit?.decimals ?? 6;
  const base = round ? BigInt(round.params.bet as string) : 0n;
  const won = frame ? (base * BigInt(frame.won)) / 100n : 0n;
  return (
    <div className="mb-3 flex min-h-11 items-center justify-between gap-3 text-sm font-semibold">
      <span className="min-w-20 whitespace-nowrap rounded-full bg-black/35 px-3 py-1.5 text-center text-xs text-ink-2 md:text-sm">{frame?.free ? <>{counterLabel} <b className="tabular text-ink">{frame.free}</b></> : 'Base game'}</span>
      <span className="truncate text-center font-display text-lg font-black tracking-[-0.03em] tabular md:text-2xl">{!round ? <span className="font-sans text-sm font-semibold tracking-normal text-ink-2">{idle}</span> : won > 0n || playing ? `${fmt(won, decimals)}` : '0'}</span>
      {multiplierLabel ? <span key={frame?.multiplier} className={cn('min-w-20 whitespace-nowrap rounded-full px-3 py-1.5 text-center text-xs md:text-sm', (frame?.multiplier ?? 1) > 1 ? 'animate-win bg-accent font-black text-accent-ink' : 'bg-black/35 text-ink-2')}>{multiplierLabel} <b className="tabular">{frame?.multiplier ?? 1}×</b></span> : <span className="min-w-20" aria-hidden />}
    </div>
  );
}

export function SlotOutcome({ bet, slot }: { bet: BetState; slot: SlotRun }) {
  const { round, playing } = slot;
  const decimals = bet.limit?.decimals ?? 6;
  return (
    <div className="mt-3 flex min-h-10 items-center justify-center" aria-live="polite">
      {round && !playing ? (() => {
        const payout = BigInt(round.payout), stake = BigInt(round.stake);
        return (
          <Outcome runKey={round.id} tone={payout > stake ? 'win' : payout > 0n ? 'push' : 'lose'}>
            {payout === 0n ? 'No win this time' : `${payout > stake ? 'You won' : 'Returned'} ${fmt(payout, decimals)} (${(round.multiplier ?? 0).toFixed(2)}×)${round.outcome?.maxed ? ', the maximum win' : ''}`}
          </Outcome>
        );
      })() : playing ? <button type="button" onClick={slot.skip} className="rounded-full bg-black/35 px-4 py-2 text-sm font-semibold text-ink-2 hover:text-ink">Skip to result</button> : null}
    </div>
  );
}

/** Stake, speed, spin and, where the slot offers it, buying the free spins behind a second tap. */
export function SlotControls({ bet, slot, onSpin, onBuy, price, bonus, buyLabel = 'Buy free spins' }: { bet: BetState; slot: SlotRun; onSpin: () => unknown; onBuy?: () => void; price?: number; bonus?: string; buyLabel?: string }) {
  const [asking, setAsking] = useState(false);
  const cost = bet.stake !== null && price ? bet.stake * BigInt(price) : null;
  const shared = bet.cat?.limits.find((l) => l.currency === bet.currency);
  const locked = bet.busy || slot.playing;
  const blocked = cost === null || !!bet.stakeError || (bet.balance !== null && cost > bet.balance) || (!!shared && cost > BigInt(shared.maxBet));
  const label = cost !== null && bet.limit ? `${fmt(cost, bet.limit.decimals)} ${bet.limit.displayCode}` : '–';
  return (
    <div className="flex flex-col gap-4">
      <StakeInputs auto="flat" bet={bet} disabled={locked} />
      <label className="flex h-11 cursor-pointer items-center justify-between rounded-input bg-canvas/50 px-3 text-sm font-semibold text-ink-2">Fast spins
        <input type="checkbox" checked={slot.turbo} onChange={(e) => slot.setTurbo(e.target.checked)} className="size-5 accent-accent" />
      </label>
      <BetError error={bet.error} />
      {/* On a phone the button sits right under the board. */}
      <div className="max-lg:order-first"><PlaceButton bet={bet} label="Spin" disabled={locked} flat settled={!locked} onClick={() => { setAsking(false); return onSpin(); }} /></div>
      {onBuy && (asking ? (
        <div className="rounded-input bg-canvas/60 p-3 text-sm">
          <p className="text-ink-2">{bonus} cost <b className="text-ink">{label}</b>, {price} times your bet. Buy them?</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" onClick={() => setAsking(false)}>Cancel</Button>
            <Button type="button" disabled={locked || blocked} onClick={() => { setAsking(false); onBuy(); }}>Buy</Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="secondary" size="lg" disabled={locked || blocked || !bet.limit || bet.mode === 'auto'} onClick={() => setAsking(true)} className="w-full">{buyLabel} · {label}</Button>
      ))}
    </div>
  );
}

export function PayTable({ title, heads, rows, children }: { title: string; heads: string[]; rows: { key: string; icon: ReactNode; name: string; pays: readonly number[] }[]; children: ReactNode }) {
  return (
    <section className="rounded-card bg-raised p-5">
      <h2 className="font-display text-base font-extrabold tracking-[-0.02em]">{title}</h2>
      <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular">
            <thead className="text-left text-xs text-ink-3"><tr><th className="py-1.5 font-medium">Symbol</th>{heads.map((h) => <th key={h} className="px-1.5 text-right font-medium">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.key} className="border-t border-subtle">
                <td className="py-1.5"><span className="flex items-center gap-2 font-semibold"><span className="size-8 shrink-0">{r.icon}</span><span className="max-sm:sr-only">{r.name}</span></span></td>
                {r.pays.map((p, i) => <td key={i} className="px-1.5 text-right">{p / 100}×</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 text-sm leading-relaxed text-ink-2">{children}</div>
      </div>
    </section>
  );
}
