'use client';

import { HILO_MAX_CARDS, LADDER_LEVELS, STREET_LEVELS, streetMultiplier, TOWERS_LEVELS, TOWERS_ROWS, towersMultiplier, type LadderGame, type LadderLevel } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { ArrowDown, ArrowUp, Equal, SkipForward } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { walletChanged } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet } from './kit';
import { PlayingCard, type CardView } from './playing-card';

interface LadderRound<V> {
  id: string; currency: string; stake: string; payout: string; status: 'active' | 'settled'; level: LadderLevel; actions: string[];
  steps: number; multiplier: number; next: Record<string, number>; lost: boolean; view: V;
}

/** Start, step and cash out, shared by the climbing games. An unfinished round comes back after a reload. */
export function useLadder<V>(game: LadderGame) {
  const bet = useBet(game);
  const [round, setRound] = useState<LadderRound<V> | null>(null);
  const [level, setLevel] = useState<LadderLevel>('medium');
  const [acting, setActing] = useState(false);
  const active = round?.status === 'active';

  useEffect(() => {
    if (!bet.me) return;
    api<{ round: LadderRound<V> | null }>(`/v1/games/ladder/${game}/active`).then(({ round: r }) => { if (r) { setRound(r); setLevel(r.level); bet.setCurrency(r.currency); } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bet.me]);

  const start = () => bet.run((key) => api<LadderRound<V>>(`/v1/games/ladder/${game}/start`, { body: { currency: bet.currency, amount: bet.amount, level }, idempotencyKey: key })).then((r) => r && setRound(r));
  const send = async (path: string, body: unknown) => {
    if (!round || acting) return;
    setActing(true);
    bet.setError(null);
    try {
      const r = await api<LadderRound<V>>(`/v1/games/ladder/${game}/${round.id}/${path}`, { body });
      setRound(r);
      if (r.status === 'settled') { walletChanged(); bet.refreshHistory(); }
    } catch (e) {
      bet.setError(e instanceof ApiError ? e : new ApiError('Something went wrong', 0));
    } finally {
      setActing(false);
    }
  };
  return {
    bet, round, active, level, acting, start,
    // Changing the level clears a finished board, which was drawn for the old one.
    setLevel: (l: LadderLevel) => { setLevel(l); if (!active) setRound(null); },
    step: (action: string) => send('step', { action, step: round?.actions.length ?? 0 }),
    cashout: () => send('cashout', {}),
  };
}
export type Ladder<V> = ReturnType<typeof useLadder<V>>;

export function LadderControls<V>({ g, levels, children, hint }: { g: Ladder<V>; levels?: boolean; children?: ReactNode; hint?: ReactNode }) {
  const { bet, round, active } = g;
  const value = round && active ? (BigInt(round.stake) * BigInt(Math.round(round.multiplier * 100))) / 100n : 0n;
  return (
    <div className="flex flex-col gap-4">
      <StakeInputs bet={bet} disabled={bet.busy || active} />
      {levels && <Segmented label="Difficulty" value={g.level} disabled={bet.busy || active} onChange={g.setLevel} options={LADDER_LEVELS.map((l) => ({ value: l, label: l }))} />}
      {!active && hint && <p className="text-xs text-ink-3">{hint}</p>}
      <BetError error={bet.error} />
      {/* On a phone the moves sit right under the board. */}
      <div className="flex flex-col gap-3 max-lg:order-first">{active ? (
        <>
          {children}
          <Button size="lg" className="h-14 w-full text-base" loading={g.acting} disabled={round!.steps === 0} onClick={g.cashout}>
            {round!.steps === 0 ? 'Make a move first' : `Cash out ${fmt(value, bet.limit?.decimals ?? 6)}`}
          </Button>
        </>
      ) : <PlaceButton bet={bet} label="Start game" onClick={g.start} />}</div>
    </div>
  );
}

export function LadderOutcome<V>({ g, idle, lost, className }: { g: Ladder<V>; idle: string; lost: string; className?: string }) {
  const { round, active, bet } = g;
  const decimals = bet.limit?.decimals ?? 6;
  return (
    <div className={cn('flex min-h-10 items-center justify-center', className)} aria-live="polite">
      {!round ? <Outcome tone="idle">{idle}</Outcome>
        : active ? <Outcome tone="push"><span className="tabular">{round.steps ? `Worth ${round.multiplier.toFixed(2)}× now` : 'Make your first move'}</span></Outcome>
          : round.lost ? <Outcome tone="lose" runKey={round.id}>{lost}</Outcome>
            : BigInt(round.payout) > BigInt(round.stake) ? <Outcome tone="win" runKey={round.id}>Collected {fmt(round.payout, decimals)} at {round.multiplier.toFixed(2)}×</Outcome>
              : <Outcome tone="push">Collected {fmt(round.payout, decimals)}</Outcome>}
    </div>
  );
}

// ---------------------------------------------------------------- Hilo
export function HiloGame() {
  const g = useLadder<{ cards: CardView[] }>('hilo');
  const { round, active } = g;
  const cards = round?.view.cards ?? [];
  const card = cards.at(-1);
  const guess = (k: string, label: string, icon: ReactNode) => {
    const m = round?.next[k];
    if (active && m === undefined) return null;
    return (
      <button key={k} type="button" disabled={!active || g.acting} onClick={() => g.step(k)}
        className="key-secondary flex min-w-0 flex-1 flex-col items-center gap-1 rounded-card px-3 py-3 font-semibold transition-[filter,transform] enabled:hover:-translate-y-0.5 enabled:hover:brightness-125 disabled:opacity-50 md:py-4">
        <span className="flex items-center gap-2 text-sm md:text-base">{icon}{label}</span>
        <span className="text-sm tabular text-accent">{m ? `${m.toFixed(2)}×` : '–'}</span>
      </button>
    );
  };
  const edgeCard = card?.rank === 'A' || card?.rank === 'K';
  return (
    <GamePage bet={g.bet} title="Hilo" blurb="Guess whether the next card is higher or lower. Every right guess raises the multiplier, and you can collect at any time."
      controls={<LadderControls g={g} hint={`Cards are drawn from an endless deck, ace low and king high. A round lasts up to ${HILO_MAX_CARDS} cards.`} />}>
      <div className="flex flex-col items-center gap-5">
        <LadderOutcome g={g} idle="Set your stake and draw a card" lost="Wrong guess, stake lost" />
        <div className="grid h-[176px] place-items-center md:h-[210px]">
          {card ? <div className="scale-125 md:scale-[1.35]"><PlayingCard key={`${round!.id}${cards.length}`} card={card} className={cn(round!.lost && 'ring-4 ring-negative')} /></div> : <Art name="hilo" eager className="size-56" />}
        </div>
        <div className="flex w-full max-w-[520px] gap-2 md:gap-3">
          {guess('higher', !card || edgeCard ? 'Higher' : 'Higher or same', <ArrowUp size={18} className="text-positive" />)}
          {(!active || edgeCard) && active && guess('same', 'Same', <Equal size={18} className="text-info" />)}
          {guess('lower', !card || edgeCard ? 'Lower' : 'Lower or same', <ArrowDown size={18} className="text-negative" />)}
        </div>
        <Button type="button" variant="ghost" disabled={!active || g.acting} onClick={() => g.step('skip')}><SkipForward size={16} />Skip this card</Button>
        <ol className="flex min-h-14 w-full max-w-[600px] justify-center gap-1.5 overflow-hidden" aria-label="Cards so far">
          {cards.slice(-10).map((c, i) => {
            const red = c.suit === 'hearts' || c.suit === 'diamonds';
            const action = round!.actions[Math.max(0, cards.length - 10) + i - 1];
            return <li key={`${cards.length}-${i}`} title={action} className={cn('flex h-14 w-11 flex-col items-center justify-center rounded-[9px] bg-white font-display text-base font-black leading-none', red ? 'text-[#e8213f]' : 'text-canvas')}>{c.rank}<span className="mt-1 text-[10px] font-bold uppercase text-canvas/60">{action === 'higher' ? 'hi' : action === 'lower' ? 'lo' : action ?? 'start'}</span></li>;
          })}
        </ol>
      </div>
    </GamePage>
  );
}

// ---------------------------------------------------------------- Towers
export function TowersGame() {
  const g = useLadder<{ picks: number[]; traps: number[][]; layout?: number[][] }>('towers');
  const { round, active, level } = g;
  const { tiles, traps } = TOWERS_LEVELS[level];
  const edge = g.bet.info?.houseEdge ?? 0.01;
  const at = active ? round!.actions.length : -1;
  return (
    <GamePage bet={g.bet} title="Towers" blurb="Pick one tile on each row. A fish takes you up a row and raises the multiplier, a bomb ends the climb."
      controls={<LadderControls g={g} levels hint={`${tiles} tiles and ${traps} ${traps === 1 ? 'bomb' : 'bombs'} on each row. The top pays ${towersMultiplier(level, TOWERS_ROWS, edge).toLocaleString('en-US')}×.`} />}>
      <LadderOutcome g={g} idle="Set your stake and start climbing" lost="Boom! You hit a bomb" className="mb-4" />
      <div className="mx-auto flex w-full max-w-[480px] flex-col-reverse gap-1.5 md:gap-2">
        {Array.from({ length: TOWERS_ROWS }, (_, row) => {
          const known = round?.view.layout?.[row] ?? round?.view.traps[row];
          const pick = round?.view.picks[row];
          return (
            <div key={row} className={cn('flex items-center gap-2 rounded-input p-1', row === at && 'bg-accent/20 shadow-[inset_0_0_0_2px_var(--color-accent)]')}>
              <div className="grid flex-1 gap-1.5 md:gap-2" style={{ gridTemplateColumns: `repeat(${tiles}, minmax(0, 1fr))` }}>
                {Array.from({ length: tiles }, (_, t) => {
                  const mine = pick === t, bomb = known?.includes(t);
                  return (
                    <button key={t} type="button" disabled={row !== at || g.acting} onClick={() => g.step(String(t))} aria-label={`Row ${row + 1}, tile ${t + 1}${known ? (bomb ? ', bomb' : ', fish') : ''}`}
                      className={cn('grid h-10 place-items-center overflow-hidden rounded-[10px] transition-[filter,transform] md:h-12', mine ? (bomb ? 'bg-negative/45' : 'bg-positive/30 shadow-[inset_0_0_0_2px_var(--color-positive)]') : known ? 'bg-canvas/70' : cn('key-secondary', row === at ? 'hover:-translate-y-0.5 hover:brightness-140' : 'opacity-65'))}>
                      {known && <Art name={bomb ? 'bomb' : 'fish'} eager className={cn('size-10 md:size-12', mine ? 'animate-win' : 'opacity-35')} />}
                    </button>
                  );
                })}
              </div>
              <span className={cn('w-20 shrink-0 text-right text-xs font-bold tabular md:text-sm', row === at ? 'text-accent' : round && row < round.steps ? 'text-positive' : 'text-ink-3')}>{towersMultiplier(level, row + 1, edge).toLocaleString('en-US')}×</span>
            </div>
          );
        })}
      </div>
    </GamePage>
  );
}

// ---------------------------------------------------------------- Street Cat
export function StreetGame() {
  const g = useLadder<{ lane: number; car?: number | null }>('street');
  const { round, active, level } = g;
  const { lanes, clear } = STREET_LEVELS[level];
  const edge = g.bet.info?.houseEdge ?? 0.01;
  const lane = round?.view.lane ?? 0;
  const next = round?.next.go;
  return (
    <GamePage bet={g.bet} title="Street Cat" blurb="Help the cat across the street, one lane at a time. Each lane raises the multiplier. Collect before a car comes."
      controls={
        <LadderControls g={g} levels hint={`Each lane is clear ${Math.round((clear / 25) * 100)}% of the time. Crossing all ${lanes} lanes pays ${streetMultiplier(level, lanes, edge).toLocaleString('en-US')}×.`}>
          <Button type="button" variant="secondary" size="lg" className="h-14 w-full text-base" disabled={g.acting} onClick={() => g.step('go')}>Cross to {next?.toFixed(2)}×</Button>
        </LadderControls>
      }>
      <LadderOutcome g={g} idle="Set your stake and step off the pavement" lost="A car came. Stake lost" className="mb-5" />
      {/* The street slides so the cat stays near the left; one unit is one lane. */}
      <div className="relative h-[300px] overflow-hidden rounded-card bg-[#1a1d3d] shadow-[inset_0_0_0_3px_rgb(255_255_255/0.08)] md:h-[360px] [--lane:84px] md:[--lane:112px]">
        <div className="absolute inset-y-0 left-0 flex transition-transform duration-300 ease-[var(--ease-out-soft)]" style={{ transform: `translateX(calc(var(--lane) * ${-Math.max(0, lane - 1)}))` }}>
          <div className="grid h-full w-(--lane) shrink-0 place-items-end bg-[#3c4280] pb-4 text-center text-xs font-semibold text-white/70"><span className="w-full">Start</span></div>
          {Array.from({ length: lanes }, (_, i) => {
            const n = i + 1;
            const crashed = round?.lost && n === lane;
            // After collecting, show where the car would have been.
            const ghost = round && !active && !round.lost && round.view.car === n;
            return (
              <div key={n} className={cn('relative h-full w-(--lane) shrink-0 border-l-4 border-dashed border-white/15', n === lane && !crashed && 'bg-positive/10')}>
                {(crashed || ghost) && <Art name="car" eager className={cn('absolute left-1/2 top-1/2 w-[150%] max-w-none -translate-x-1/2 -translate-y-1/2', crashed ? 'z-20 animate-drop [--fall:140%]' : 'opacity-40')} />}
                <span className={cn('absolute inset-x-1 bottom-4 rounded-full py-1.5 text-center text-xs font-bold tabular md:text-sm', n < lane || (n === lane && !crashed) ? 'bg-positive text-[#00281a]' : n === lane + 1 && active ? 'bg-accent text-accent-ink' : 'bg-black/40 text-ink-2')}>{streetMultiplier(level, n, edge).toLocaleString('en-US')}×</span>
              </div>
            );
          })}
          <div className="grid h-full w-(--lane) shrink-0 place-items-end border-l-4 border-white/30 bg-[#1f7a55] pb-4"><span className="w-full text-center text-xs font-semibold text-white/80">Home</span></div>
          <span className={cn('absolute left-0 top-1/2 z-10 grid w-(--lane) place-items-center transition-transform duration-300 ease-[var(--ease-out-soft)]')} style={{ transform: `translate(calc(var(--lane) * ${lane}), -50%)` }}>
            <Art name="cat" eager className={cn('w-[118%] max-w-none transition-[scale,opacity] duration-300', round?.lost && 'scale-y-50 opacity-60 delay-200')} />
          </span>
        </div>
      </div>
    </GamePage>
  );
}
