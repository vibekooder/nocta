'use client';

import {
  ALLEY_ROLLS, ALLEY_SNAKES, alleyTiles, BALLOON_BREATHS, BALLOON_LEVELS, balloonMultiplier, CUPS_LEVELS, CUPS_ROUNDS, cupsMultiplier, RPS_MOVES, RPS_WINS, rpsMultiplier,
} from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { Art, type ArtName } from '../game-art';
import { Die } from './die';
import { GamePage } from './kit';
import { LadderControls, LadderOutcome, useLadder } from './ladder';

/** A row of multipliers with the current step marked. */
function Steps({ values, at, active }: { values: number[]; at: number; active: boolean }) {
  const from = Math.max(0, Math.min(at - 2, values.length - 6));
  return (
    <ol className="mx-auto mt-5 flex w-full max-w-[560px] gap-1.5" aria-label="Multipliers">
      {values.slice(from, from + 6).map((m, i) => {
        const n = from + i;
        return <li key={n} className={cn('min-w-0 flex-1 truncate rounded-[9px] px-1 py-2 text-center text-[11px] font-bold tabular md:text-sm', n < at ? 'bg-positive/25 text-positive' : n === at && active ? 'bg-accent text-accent-ink' : 'bg-black/30 text-ink-2')}>{m.toLocaleString('en-US')}×</li>;
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- Balloon
export function BalloonGame() {
  const g = useLadder<{ pumps: number; burst?: number }>('balloon');
  const { round, active, level } = g;
  const edge = g.bet.info?.houseEdge ?? 0.01;
  const max = BALLOON_BREATHS - BALLOON_LEVELS[level];
  const steps = round?.steps ?? 0;
  const size = 34 + 58 * Math.min(1, (steps / max) ** 0.55);
  return (
    <GamePage bet={g.bet} title="Balloon" blurb="Every pump makes the balloon bigger and the multiplier higher. Collect before it bursts."
      controls={
        <LadderControls g={g} levels hint={`${BALLOON_LEVELS[level]} of ${BALLOON_BREATHS} breaths ${BALLOON_LEVELS[level] === 1 ? 'is' : 'are'} bad. ${max} good pumps pay ${balloonMultiplier(level, max, edge).toLocaleString('en-US')}×.`}>
          <Button type="button" variant="secondary" size="lg" className="h-14 w-full text-base" disabled={g.acting} onClick={() => g.step('go')}>Pump to {round?.next.go?.toLocaleString('en-US')}×</Button>
        </LadderControls>
      }>
      <LadderOutcome g={g} idle="Set your stake and start pumping" lost="It burst! Stake lost" />
      <div className="relative mx-auto grid h-[280px] w-full max-w-[420px] place-items-center md:h-[350px]">
        {round?.lost ? (
          <div key={round.id} className="relative grid size-full place-items-center">
            {Array.from({ length: 12 }, (_, i) => <span key={i} className="absolute h-8 w-4 rounded-full bg-[#ff3b52]" style={{ transform: `rotate(${i * 30}deg) translateY(-${90 + (i % 3) * 26}px)` }} />)}
            <span className="animate-win font-display text-5xl font-black tracking-[-0.05em] text-white">Pop!</span>
          </div>
        ) : (
          <div className="relative transition-[width] duration-300 ease-[var(--ease-out-soft)]" style={{ width: `${size}%` }}>
            <Art name="balloonred" eager className="w-full" />
            {round && <span className="absolute inset-x-0 top-[34%] text-center font-display text-[clamp(20px,4vw,38px)] font-black leading-none tracking-[-0.05em] tabular text-white [text-shadow:0_3px_0_rgb(0_0_0/0.25)]">{round.multiplier.toFixed(2)}×</span>}
          </div>
        )}
      </div>
      <Steps values={Array.from({ length: max }, (_, i) => balloonMultiplier(level, i + 1, edge))} at={steps} active={active} />
      {round && !active && !round.lost && round.view.burst !== undefined && <p className="mt-3 text-center text-sm text-ink-2">It would have burst on pump {round.view.burst}.</p>}
    </GamePage>
  );
}

// ---------------------------------------------------------------- Fish Cups
export function CupsGame() {
  const g = useLadder<{ picks: number[]; fish: number[][]; layout?: number[][] }>('cups');
  const { round, active, level } = g;
  const { cups, fish } = CUPS_LEVELS[level];
  const edge = g.bet.info?.houseEdge ?? 0.01;
  const at = round?.actions.length ?? 0;
  // The cups show the last choice until the next one is made.
  const pick = round?.view.picks.at(-1), shown = round?.view.fish.at(-1);
  return (
    <GamePage bet={g.bet} title="Fish Cups" blurb="Some cups hide a fish. Find one to raise the multiplier and play the next round, or collect what you have."
      controls={<LadderControls g={g} levels hint={`${fish} fish under ${cups} cups. All ${CUPS_ROUNDS} rounds pay ${cupsMultiplier(level, CUPS_ROUNDS, edge).toLocaleString('en-US')}×.`} />}>
      <LadderOutcome g={g} idle="Set your stake and find the fish" lost="Empty cup. Stake lost" />
      <p className="mt-4 text-center text-sm font-semibold text-ink-2">{active ? `Round ${at + 1} of ${CUPS_ROUNDS}: tap a cup` : ' '}</p>
      <div className="mx-auto mt-6 grid w-full max-w-[620px] items-end gap-2 md:gap-5" style={{ gridTemplateColumns: `repeat(${cups}, minmax(0, 1fr))` }}>
        {Array.from({ length: cups }, (_, i) => {
          const open = shown !== undefined;
          const has = shown?.includes(i) ?? false;
          return (
            <button key={i} type="button" disabled={!active || g.acting} onClick={() => g.step(String(i))} aria-label={`Cup ${i + 1}${open ? (has ? ', had a fish' : ', was empty') : ''}`}
              className="group relative flex flex-col items-center rounded-card pb-2 pt-12 outline-offset-4 disabled:cursor-default">
              <span key={`${round?.id}-${at}`} className="relative grid aspect-square w-full max-w-[170px] place-items-end">
                {open && has && <Art name="fish" eager className="absolute inset-x-[14%] bottom-0 w-[72%] animate-win" />}
                <Art name="cup" eager className={cn('relative w-full transition-transform duration-300 ease-[var(--ease-out-soft)]', open ? cn('-translate-y-[34%]', i === pick ? '-rotate-12' : 'opacity-55') : active && 'group-hover:-translate-y-2')} />
              </span>
              <span className={cn('mt-2 rounded-full px-3 py-1 text-xs font-bold', open && i === pick ? (has ? 'bg-positive text-[#00281a]' : 'bg-negative text-white') : 'bg-black/35 text-ink-2')}>{open && i === pick ? 'Your cup' : `Cup ${i + 1}`}</span>
            </button>
          );
        })}
      </div>
      <Steps values={Array.from({ length: CUPS_ROUNDS }, (_, i) => cupsMultiplier(level, i + 1, edge))} at={round?.steps ?? 0} active={active} />
    </GamePage>
  );
}

// ---------------------------------------------------------------- Paw Paper Scissors
export function RpsGame() {
  const g = useLadder<{ throws: (typeof RPS_MOVES)[number][] }>('rps');
  const { round, active } = g;
  const edge = g.bet.info?.houseEdge ?? 0.01;
  const mine = round?.actions.at(-1) as ArtName | undefined, theirs = round?.view.throws.at(-1);
  const hand = (label: string, art: ArtName | undefined, won: boolean) => (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-3">
      <span className="text-sm font-semibold text-ink-2">{label}</span>
      <span key={`${round?.id}-${round?.actions.length}`} className={cn('grid aspect-square w-full max-w-[210px] place-items-center rounded-card bg-black/30', art && 'animate-win', won && 'bg-positive/25 shadow-[inset_0_0_0_3px_var(--color-positive)]')}>
        {art ? <Art name={art} eager className="size-[88%]" /> : <span className="font-display text-5xl font-black text-white/25">?</span>}
      </span>
    </div>
  );
  const draw = mine !== undefined && mine === theirs;
  return (
    <GamePage bet={g.bet} title="Paw Paper Scissors" blurb="Rock beats scissors, scissors beat paper, paper beats rock. Each win doubles your multiplier, a draw is thrown again, and you can collect at any time."
      controls={<LadderControls g={g} hint={`A single win pays ${rpsMultiplier(1, edge)}×. ${RPS_WINS} wins in a row pay ${rpsMultiplier(RPS_WINS, edge).toLocaleString('en-US')}×.`} />}>
      <LadderOutcome g={g} idle="Set your stake and make a throw" lost="Raika wins that one. Stake lost" />
      <div className="mx-auto mt-5 flex w-full max-w-[560px] items-center gap-3 md:gap-6">
        {hand('You', mine, !!mine && !draw && !round?.lost)}
        <span className="font-display text-xl font-black text-ink-3">{draw ? 'Draw' : 'vs'}</span>
        {hand('Raika', theirs, !!round?.lost)}
      </div>
      <div className="mx-auto mt-6 grid w-full max-w-[560px] grid-cols-3 gap-2 md:gap-3">
        {RPS_MOVES.map((m) => (
          <button key={m} type="button" disabled={!active || g.acting} onClick={() => g.step(m)} className="key-secondary flex flex-col items-center gap-1 rounded-card px-2 py-3 text-sm font-semibold capitalize transition-[filter,transform] enabled:hover:-translate-y-0.5 enabled:hover:brightness-125 disabled:opacity-50">
            <Art name={m} eager className="size-14 md:size-16" />{m}
          </button>
        ))}
      </div>
      <Steps values={Array.from({ length: RPS_WINS }, (_, i) => rpsMultiplier(i + 1, edge))} at={round?.steps ?? 0} active={active} />
    </GamePage>
  );
}

// ---------------------------------------------------------------- Snake Alley
/** Board position of each total, clockwise around a 4 by 4 square. The start tile takes the last place. */
const RING = [[1, 1], [2, 1], [3, 1], [4, 1], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [1, 4], [1, 3], [1, 2]] as const;

export function AlleyGame() {
  const g = useLadder<{ rolls: [number, number][] }>('alley');
  const { round, active, level } = g;
  const edge = g.bet.info?.houseEdge ?? 0.01;
  const tiles = alleyTiles(level);
  const roll = round?.view.rolls.at(-1);
  const on = roll ? roll[0] + roll[1] : 1;
  const top = (1 - edge) * Math.max(...Object.values(tiles)) ** ALLEY_ROLLS;
  return (
    <GamePage bet={g.bet} title="Snake Alley" blurb="Roll two dice and land on the tile with that total. Each tile multiplies what you have, but a snake ends the walk."
      controls={
        <LadderControls g={g} levels hint={`Snakes wait on ${ALLEY_SNAKES[level].join(', ')}. Up to ${ALLEY_ROLLS} rolls, worth up to ${Math.floor(top).toLocaleString('en-US')}×.`}>
          <Button type="button" variant="secondary" size="lg" className="h-14 w-full text-base" loading={g.acting} onClick={() => g.step('go')}>Roll the dice</Button>
        </LadderControls>
      }>
      <LadderOutcome g={g} idle="Set your stake and roll" lost="A snake! Stake lost" className="mb-4" />
      <div className="mx-auto grid aspect-square w-full max-w-[440px] grid-cols-4 grid-rows-4 gap-2">
        {RING.map(([col, row], i) => {
          const total = i + 1; // tile 1 is the start, 2 to 12 are dice totals
          const snake = total > 1 && tiles[total] === 0;
          const here = round !== null && total === on;
          return (
            <div key={total} style={{ gridColumn: col, gridRow: row }}
              className={cn('relative grid place-items-center overflow-hidden rounded-input', total === 1 ? 'bg-white/10' : snake ? 'bg-negative/20' : 'bg-[#23285e] shadow-[inset_0_2px_0_rgb(255_255_255/0.1)]', here && (snake ? 'shadow-[inset_0_0_0_3px_var(--color-negative)]' : 'shadow-[inset_0_0_0_3px_var(--color-accent)]'))}>
              {snake ? <Art name="snake" eager className="size-[86%]" /> : !here && <span className="font-display text-sm font-black tabular md:text-lg">{total === 1 ? 'Start' : `${tiles[total]!.toFixed(2)}×`}</span>}
              {total > 1 && <span className="absolute left-1.5 top-1 text-[11px] font-bold text-white/55">{total}</span>}
              {here && !snake && <Art key={round.actions.length} name="cat" eager className="size-[86%] animate-win" />}
            </div>
          );
        })}
        <div className="col-span-2 col-start-2 row-span-2 row-start-2 flex flex-col items-center justify-center gap-4">
          <div key={`${round?.id}-${round?.actions.length}`} className="flex gap-3">
            <Die value={roll?.[0] ?? 6} className={cn('size-14 md:size-18', roll && 'animate-deal')} /><Die value={roll?.[1] ?? 6} className={cn('size-14 md:size-18', roll && 'animate-deal')} />
          </div>
          <span className="text-sm font-semibold text-ink-2">{round ? `Roll ${Math.min(ALLEY_ROLLS, round.actions.length + (active ? 1 : 0))} of ${ALLEY_ROLLS}` : `${ALLEY_ROLLS} rolls`}</span>
        </div>
      </div>
    </GamePage>
  );
}
