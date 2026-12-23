'use client';

import {
  BIGSIX_KINDS, BIGSIX_SEGMENTS, BIGSIX_WHEEL, bigsixPays, CRATE_TIERS, crateTable, GEM_COLOURS, GEM_HANDS, quickTop, RACE_CHANCES, racePays, SCRATCH_PRIZES, sicboPays, VERSUS_SIDES, versusPays,
  type CrateTier, type QuickGame,
} from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { walletChanged, type Round } from '@/lib/games';
import { Art, type ArtName } from '../game-art';
import { Die } from './die';
import { BetError, GamePage, Outcome, PlaceButton, Segmented, StakeInputs, useBet, useSettled } from './kit';
import { PlayingCard, type CardView } from './playing-card';

const EDGE = 0.01;

/** Bet, last round and reveal timing for a one-tap game. The balance waits until the result is on screen. */
function useQuick(game: QuickGame, pick: string, ms: number) {
  const bet = useBet(game, { topMultiple: Math.ceil(quickTop(game, pick, EDGE)) });
  const [last, setLast] = useState<Round | null>(null);
  const done = useSettled(last?.id, ms);
  const held = useRef(false);
  const { release } = bet;
  useEffect(() => { if (done && held.current) { held.current = false; release(); } }, [done, release]);
  // Leaving the page mid-animation still refreshes the balance in the top bar.
  useEffect(() => () => { if (held.current) walletChanged(); }, []);
  const play = () => bet.run((key) => api<Round>(`/v1/games/quick/${game}/bet`, { body: { currency: bet.currency, amount: bet.amount, pick }, idempotencyKey: key }), { hold: true })
    .then((r) => { if (r) { held.current = true; setLast(r); } });
  return { bet, last, done, play, locked: bet.busy || (!!last && !done), clear: () => setLast(null) };
}
type Quick = ReturnType<typeof useQuick>;

function QuickControls({ q, label, children, action, manual }: { q: Quick; label: string; /** The player reveals the result by hand, so there is nothing to repeat. */ manual?: boolean; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <StakeInputs auto={action === undefined && !manual ? 'full' : undefined} bet={q.bet} disabled={q.locked} />
      {children}
      <BetError error={q.bet.error} />
      {/* On a phone the button sits right under the board. */}
      <div className="max-lg:order-first">{action ?? <PlaceButton bet={q.bet} label={label} disabled={q.locked} settled={manual ? undefined : !q.locked} onClick={q.play} />}</div>
    </div>
  );
}

function QuickOutcome({ q, idle, wait, text, className }: { q: Quick; idle: string; wait: string; text: (r: Round) => string; className?: string }) {
  const { last, done } = q;
  return (
    <div className={cn('mt-5 flex min-h-10 items-center justify-center', className)} aria-live="polite">
      {!last ? <Outcome tone="idle">{idle}</Outcome> : !done ? <Outcome tone="idle">{wait}</Outcome>
        : <Outcome runKey={last.id} tone={BigInt(last.payout) > BigInt(last.stake) ? 'win' : BigInt(last.payout) > 0n ? 'push' : 'lose'}>{text(last)}</Outcome>}
    </div>
  );
}
const paid = (r: Round) => (BigInt(r.payout) > BigInt(r.stake) ? `you won ${r.multiplier?.toFixed(2)}×` : BigInt(r.payout) > 0n ? `returned ${r.multiplier?.toFixed(2)}×` : 'no win this time');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Button for one option, with its price. */
function Choice({ on, disabled, onClick, children, className, label }: { on: boolean; disabled: boolean; onClick: () => void; children: ReactNode; className?: string; label?: string }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} disabled={disabled} onClick={onClick}
      className={cn('rounded-input px-2 py-2 text-center text-sm font-semibold transition-[filter,background-color] disabled:cursor-default', on ? 'bg-accent text-accent-ink' : 'key-secondary text-ink-2 enabled:hover:brightness-125 enabled:hover:text-ink', className)}>
      {children}
    </button>
  );
}

/** True one frame after `key` changes, so a CSS transition starts from the resting position each round. */
function useStarted(key: string | undefined) {
  const [started, setStarted] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!key) return;
    let b = 0;
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setStarted(key)); });
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
  }, [key]);
  return key !== undefined && started === key;
}

// ---------------------------------------------------------------- Cat Race
const RUNNERS = ['Ginger', 'Smokey', 'Luna', 'Shadow', 'Misty', 'Turbo'];
const RACE_MS = 2600, GAP_MS = 230;
const EASES = ['cubic-bezier(.35,.1,.55,.95)', 'cubic-bezier(.2,.5,.6,.9)', 'cubic-bezier(.6,.1,.6,.8)', 'cubic-bezier(.3,.3,.8,.7)', 'cubic-bezier(.15,.6,.7,.8)', 'cubic-bezier(.5,.05,.5,1)'];

export function RaceGame() {
  const [pick, setPick] = useState(0);
  const q = useQuick('race', String(pick), RACE_MS + 5 * GAP_MS + 150);
  const order = q.last?.outcome?.order as number[] | undefined;
  const running = useStarted(q.last?.id);
  return (
    <GamePage bet={q.bet} title="Cat Race" blurb="Six cats, one finish line. Back the one you think will win. Long shots win less often and pay more."
      controls={
        <QuickControls q={q} label={`Race with ${RUNNERS[pick]}`}>
          <div className="grid grid-cols-2 gap-2">
            {RUNNERS.map((name, i) => <Choice key={name} on={pick === i} disabled={q.locked} onClick={() => { setPick(i); q.clear(); }}>{name}<span className="block text-xs tabular opacity-80">{racePays(i, EDGE).toFixed(2)}×</span></Choice>)}
          </div>
        </QuickControls>
      }>
      <div className="mx-auto w-full max-w-[760px] overflow-hidden rounded-card bg-[#1d6b3b] shadow-[inset_0_0_0_3px_rgb(255_255_255/0.12)]">
        {RUNNERS.map((name, i) => {
          const place = order ? order.indexOf(i) : -1;
          return (
            <div key={name} className={cn('relative h-13 border-b-2 border-dashed border-white/20 last:border-0 md:h-17', i % 2 && 'bg-black/10', pick === i && 'bg-accent/30')}>
              <span className="absolute inset-y-0 left-[26%] flex items-center text-xs font-bold text-white/55 md:left-3 md:text-sm md:text-white/60">{name}</span>
              <span className="absolute inset-y-0 right-[9%] w-3 bg-[repeating-linear-gradient(0deg,#fff,#fff_6px,#12153a_6px,#12153a_12px)] opacity-80" aria-hidden />
              <span key={q.last?.id} className="absolute inset-y-0 left-[13%] right-[13%]">
                <span className="absolute inset-y-0 flex w-0 items-center justify-center" style={{ left: running ? '100%' : '0%', transition: running ? `left ${RACE_MS + Math.max(0, place) * GAP_MS}ms ${EASES[i]}` : 'none' }}>
                  <Art name={`racer${i}`} eager className={cn('size-13 max-w-none md:size-17', q.last && !q.done && 'animate-float [animation-duration:0.35s]')} />
                </span>
              </span>
              {q.done && place >= 0 && <span className={cn('absolute inset-y-0 right-1.5 flex items-center font-display text-sm font-black md:right-3 md:text-lg', place === 0 ? 'text-[#ffd23f]' : 'text-white/60')}>{place + 1}</span>}
            </div>
          );
        })}
      </div>
      <QuickOutcome q={q} idle={`${RUNNERS[pick]} wins ${Math.round(RACE_CHANCES[pick]! * 100)}% of races`} wait="And they are off!" text={(r) => `${RUNNERS[order![0]!]} wins, ${paid(r)}`} />
    </GamePage>
  );
}

// ---------------------------------------------------------------- Crates
const CRATE_ART: ArtName[] = ['crown', 'gem', 'rocket', 'gift', 'fish', 'milk'];
const CRATE_GLOW = ['#ffc233', '#ff4d8d', '#a05bff', '#3d8bff', '#2fe3a2', '#7d86bd'];
const STRIP = 40, STOP = 34, CRATE_MS = 3600;

export function CratesGame() {
  const [tier, setTier] = useState<CrateTier>('harbour');
  const q = useQuick('crates', tier, CRATE_MS + 150);
  const table = crateTable(tier, EDGE);
  const item = q.last?.outcome?.item as number | undefined;
  const moving = useStarted(q.last?.id);
  // Only the tile at STOP is the result. The others are decoration, picked in the browser.
  const strip = useMemo(() => {
    const chances = crateTable(tier, EDGE).map((t) => t.chance);
    return Array.from({ length: STRIP }, (_, i) => {
      if (i === STOP && item !== undefined) return item;
      if (!q.last) return i % CRATE_ART.length;
      let x = Math.random();
      const k = chances.findIndex((c) => (x -= c) < 0);
      return k < 0 ? chances.length - 1 : k;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.last?.id, tier]);
  return (
    <GamePage bet={q.bet} title="Crates" blurb="Pick a crate and open it. Cheap crates pay often, moon crates hide the big prizes. Every chance is listed below."
      controls={
        <QuickControls q={q} label="Open crate">
          <Segmented label="Crate" value={tier} disabled={q.locked} onChange={(t) => { setTier(t); q.clear(); }} options={CRATE_TIERS.map((t) => ({ value: t, label: t }))} />
          <p className="text-xs text-ink-3">Top prize {table[0]!.pays.toLocaleString('en-US')}×.</p>
        </QuickControls>
      }>
      <div className="relative mx-auto h-[150px] w-full max-w-[820px] overflow-hidden rounded-card bg-black/35 shadow-[inset_0_0_0_3px_rgb(255_255_255/0.1)] [--tile:118px] md:h-[190px] md:[--tile:154px]">
        <div key={`${q.last?.id}${tier}`} className="absolute inset-y-0 left-1/2 flex items-center"
          style={{ transform: `translateX(calc(var(--tile) * ${-(moving ? STOP + 0.5 : 2.5)}))`, transition: moving ? `transform ${CRATE_MS}ms cubic-bezier(0.1, 0.75, 0.1, 1)` : 'none' }}>
          {strip.map((k, i) => (
            <span key={i} className="w-(--tile) shrink-0 p-1.5">
              <span className={cn('flex aspect-square flex-col items-center justify-center rounded-input bg-[#1b1f4d]', q.done && i === STOP && 'animate-win')} style={{ boxShadow: `inset 0 -6px 0 ${CRATE_GLOW[k]}` }}>
                <Art name={CRATE_ART[k]!} eager className="size-[62%]" /><b className="text-xs tabular md:text-sm">{table[k]!.pays}×</b>
              </span>
            </span>
          ))}
        </div>
        {['top-0', 'bottom-0 rotate-180'].map((c) => <svg key={c} viewBox="0 0 30 18" className={cn('absolute left-1/2 w-7 -translate-x-1/2 fill-accent', c)} aria-hidden><path d="M0 0H30L15 18Z" /></svg>)}
      </div>
      <QuickOutcome q={q} idle="Pick a crate and open it" wait="Opening…" text={(r) => cap(paid(r))} />
      <div className="mx-auto mt-4 grid w-full max-w-[820px] grid-cols-3 gap-2 md:grid-cols-6">
        {table.map((t, i) => (
          <div key={i} className={cn('flex flex-col items-center rounded-input bg-black/30 px-2 py-2 text-center', q.done && item === i && 'shadow-[inset_0_0_0_2px_var(--color-accent)]')}>
            <Art name={CRATE_ART[i]!} className="size-10" /><b className="text-sm tabular">{t.pays.toLocaleString('en-US')}×</b><span className="text-[11px] tabular text-ink-3">{(t.chance * 100).toFixed(2)}%</span>
          </div>
        ))}
      </div>
    </GamePage>
  );
}

// ---------------------------------------------------------------- Gems
const GEM_STEP = 220;
export function GemsGame() {
  const q = useQuick('gems', '', GEM_STEP * 5 + 300);
  const gems = q.last?.outcome?.gems as number[] | undefined;
  const hand = q.last?.outcome?.hand as number | undefined;
  return (
    <GamePage bet={q.bet} title="Gems" blurb={`Five gems drop, each in one of ${GEM_COLOURS} colours. Matching colours pay, and five alike pay ${GEM_HANDS[0].pays}×.`}
      controls={<QuickControls q={q} label="Drop gems" />}>
      <div className="mx-auto grid w-full max-w-[640px] grid-cols-5 gap-2 md:gap-4">
        {Array.from({ length: 5 }, (_, i) => {
          const gem = gems?.[i];
          const match = q.done && gem !== undefined && gems!.filter((x) => x === gem).length > 1;
          return (
            <div key={i} className={cn('grid aspect-square place-items-center overflow-hidden rounded-card bg-black/35 shadow-[inset_0_-5px_0_rgb(255_255_255/0.08)]', match && 'bg-accent/25 shadow-[inset_0_0_0_3px_var(--color-accent)]')}>
              <Art key={q.last?.id ?? 'idle'} name={`gem${gem ?? i}`} eager className={cn('size-[90%]', q.last ? 'animate-drop [--fall:150%]' : 'opacity-40', q.done && !match && 'opacity-45')} />
            </div>
          );
        })}
      </div>
      <QuickOutcome q={q} idle="Drop five gems" wait="Dropping…" text={(r) => `${GEM_HANDS[hand!]!.name}, ${paid(r)}`} />
      <ul className="mx-auto mt-5 grid w-full max-w-[640px] gap-1.5 sm:grid-cols-2">
        {GEM_HANDS.slice(0, 6).map((h, i) => <li key={h.name} className={cn('flex justify-between rounded-input px-3 py-2 text-sm font-semibold', q.done && hand === i ? 'bg-accent text-accent-ink' : 'bg-black/30 text-ink-2')}>{h.name}<span className="tabular">{h.pays}×</span></li>)}
      </ul>
    </GamePage>
  );
}

// ---------------------------------------------------------------- Lucky Scratch
export function ScratchGame() {
  const bet = useBet('scratch', { topMultiple: SCRATCH_PRIZES[0].pays });
  const [last, setLast] = useState<Round | null>(null);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const held = useRef(false);
  const { release } = bet;
  const cells = last?.outcome?.cells as number[] | undefined;
  const prize = last?.outcome?.prize as number | null | undefined;
  const done = !!last && open.size === 9;
  useEffect(() => { if (done && held.current) { held.current = false; release(); } }, [done, release]);
  useEffect(() => () => { if (held.current) walletChanged(); }, []);
  const play = () => bet.run((key) => api<Round>('/v1/games/quick/scratch/bet', { body: { currency: bet.currency, amount: bet.amount, pick: '' }, idempotencyKey: key }), { hold: true })
    .then((r) => { if (r) { held.current = true; setOpen(new Set()); setLast(r); } });
  const locked = bet.busy || (!!last && !done);
  const all = () => setOpen(new Set(Array.from({ length: 9 }, (_, i) => i)));
  const q: Quick = { bet, last, done, play, locked, clear: () => setLast(null) };
  return (
    <GamePage bet={bet} title="Lucky Scratch" blurb="Buy a card and scratch the nine fields. Three of the same symbol pay its prize."
      controls={<QuickControls manual q={q} label="Buy a card" action={last && !done ? <Button type="button" size="lg" className="h-14 w-full text-base" onClick={all}>Scratch all</Button> : undefined} />}>
      <div className="mx-auto w-full max-w-[430px] rounded-card bg-gradient-to-b from-[#ffb22e] to-[#f56a00] p-3 shadow-[0_24px_50px_-20px_rgb(0_0_0/0.9)] md:p-4">
        <p className="mb-3 text-center font-display text-lg font-black tracking-[-0.04em] text-[#3a1500] md:text-xl">Match three</p>
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: 9 }, (_, i) => {
            const shown = !!cells && open.has(i);
            const hit = done && cells![i] === prize;
            return (
              <button key={i} type="button" disabled={!cells || shown} onClick={() => setOpen((s) => new Set(s).add(i))} onPointerEnter={(e) => { if (e.buttons && cells) setOpen((s) => new Set(s).add(i)); }}
                aria-label={shown ? SCRATCH_PRIZES[cells[i]!]!.symbol : `Field ${i + 1}, covered`}
                className={cn('relative grid aspect-square place-items-center overflow-hidden rounded-input bg-[#fff6e6]', hit && 'shadow-[inset_0_0_0_4px_#14c98a]')}>
                {shown && <span className="flex flex-col items-center"><Art name={SCRATCH_PRIZES[cells[i]!]!.symbol} eager className={cn('size-16 md:size-22', hit && 'animate-win')} /><b className="-mt-1 text-xs tabular text-[#3a1500]">{SCRATCH_PRIZES[cells[i]!]!.pays}×</b></span>}
                <span className={cn('absolute inset-0 grid place-items-center bg-[repeating-linear-gradient(45deg,#aab0d8,#aab0d8_8px,#c4c9ea_8px,#c4c9ea_16px)] transition-[opacity,scale] duration-300', shown && 'scale-125 opacity-0')} aria-hidden><Art name="paw" eager className="size-1/2 opacity-60 grayscale" /></span>
              </button>
            );
          })}
        </div>
      </div>
      <QuickOutcome q={q} idle="Buy a card to start" wait="Scratch the fields" text={(r) => (prize == null ? 'No match on this card' : BigInt(r.payout) > BigInt(r.stake) ? `Three alike, ${paid(r)}` : 'Three alike, stake returned')} />
      <ul className="mx-auto mt-4 flex w-full max-w-[620px] flex-wrap justify-center gap-1.5">
        {SCRATCH_PRIZES.map((p) => <li key={p.symbol} className="flex items-center gap-1.5 rounded-full bg-black/30 py-1 pl-1.5 pr-3 text-xs font-bold tabular"><Art name={p.symbol} className="size-6" />{p.pays}×<span className="font-medium text-ink-3">{(p.chance * 100).toFixed(2)}%</span></li>)}
      </ul>
    </GamePage>
  );
}

// ---------------------------------------------------------------- Cat vs Dog
export function VersusGame() {
  const [side, setSide] = useState<(typeof VERSUS_SIDES)[number]>('cat');
  const q = useQuick('versus', side, 900);
  const o = q.last?.outcome as { cat: CardView; dog: CardView; winner: string } | undefined;
  const corner = (who: 'cat' | 'dog') => (
    <div className={cn('flex min-w-0 flex-1 flex-col items-center gap-4 rounded-card px-2 py-5 md:py-7', who === 'cat' ? 'bg-[#ff8a1f]/20' : 'bg-[#6b7bff]/20', q.done && o?.winner === who && 'shadow-[inset_0_0_0_3px_var(--color-positive)]')}>
      <Art name={who} eager className={cn('size-28 md:size-40', q.done && o?.winner !== who && 'opacity-50')} />
      {o ? <PlayingCard key={q.last!.id} card={o[who]} style={{ animationDelay: who === 'cat' ? '0ms' : '450ms' }} /> : <PlayingCard hidden />}
    </div>
  );
  return (
    <GamePage bet={q.bet} title="Cat vs Dog" blurb="One card each, ace low and king high. The higher card wins. If the ranks match, only a bet on the tie pays."
      controls={
        <QuickControls q={q} label="Deal">
          <Segmented label="Bet on" value={side} disabled={q.locked} onChange={(s) => { setSide(s); q.clear(); }} options={VERSUS_SIDES.map((s) => ({ value: s, label: `${s} ${versusPays(s, EDGE)}×` }))} />
        </QuickControls>
      }>
      <div className="mx-auto flex w-full max-w-[640px] items-stretch gap-3 md:gap-5">{corner('cat')}{corner('dog')}</div>
      <QuickOutcome q={q} idle="Pick a side and deal" wait="Dealing…" text={(r) => `${o!.winner === 'tie' ? 'It is a tie' : `The ${o!.winner} wins`}, ${paid(r)}`} />
    </GamePage>
  );
}

// ---------------------------------------------------------------- Sic Bo
const EVENS = [['small', 'Small', '4 to 10'], ['big', 'Big', '11 to 17'], ['odd', 'Odd', 'total'], ['even', 'Even', 'total'], ['triple', 'Triple', 'any']] as const;
export function SicBoGame() {
  const [pick, setPick] = useState('big');
  const q = useQuick('sicbo', pick, 900);
  const o = q.last?.outcome as { dice: number[]; total: number } | undefined;
  const choose = (p: string) => { setPick(p); q.clear(); };
  const pays = (p: string) => `${sicboPays(p, EDGE)[0]!.toFixed(2)}×`;
  return (
    <GamePage bet={q.bet} title="Sic Bo" blurb="Three dice, one roll. Bet on the total, a number, or a triple. Small, big, odd and even lose to any triple."
      controls={
        <QuickControls q={q} label="Roll">
          <p className="rounded-input bg-canvas/50 px-3 py-3 text-sm text-ink-2">Your bet: <b className="text-ink">{pick.startsWith('total') ? `total ${pick.slice(5)}` : pick.startsWith('face') ? `number ${pick.slice(4)}` : pick === 'triple' ? 'any triple' : pick}</b>. Tap the table to change it.</p>
        </QuickControls>
      }>
      <div className="flex justify-center gap-3 md:gap-5">
        {[0, 1, 2].map((i) => <Die key={`${q.last?.id}${i}`} value={o?.dice[i] ?? [2, 4, 6][i]!} className={cn('size-18 md:size-24', o && 'animate-drop [--fall:220%]')} />)}
      </div>
      <QuickOutcome q={q} idle="Place your bet and roll" wait="Rolling…" text={(r) => `Total ${o!.total}, ${paid(r)}`} className="mb-5" />
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-2">
        <div className="grid grid-cols-5 gap-1.5 md:gap-2">{EVENS.map(([id, name, sub]) => <Choice key={id} on={pick === id} disabled={q.locked} onClick={() => choose(id)} className="px-1 py-3">{name}<span className="block text-[11px] font-medium opacity-75">{sub}</span><span className="block text-xs tabular">{pays(id)}</span></Choice>)}</div>
        <div className="grid grid-cols-7 gap-1.5 md:gap-2">{Array.from({ length: 14 }, (_, i) => i + 4).map((t) => <Choice key={t} on={pick === `total${t}`} disabled={q.locked} onClick={() => choose(`total${t}`)} label={`Total ${t}`} className="px-0.5">{t}<span className="block text-[10px] tabular opacity-80 md:text-[11px]">{sicboPays(`total${t}`, EDGE)[0]!.toFixed(2)}</span></Choice>)}</div>
        <div className="grid grid-cols-6 gap-1.5 md:gap-2">{[1, 2, 3, 4, 5, 6].map((f) => <Choice key={f} on={pick === `face${f}`} disabled={q.locked} onClick={() => choose(`face${f}`)} label={`Number ${f}`} className="grid place-items-center"><Die value={f} className="size-8 md:size-10" /></Choice>)}</div>
        <p className="text-center text-xs text-ink-3">A number pays {sicboPays('face1', EDGE).join('×, ')}× when it shows on one, two or three dice.</p>
      </div>
    </GamePage>
  );
}

// ---------------------------------------------------------------- Big Six
const SIX_MS = 3400;
const SIX_COLOURS = ['#4a57c9', '#2fb8e8', '#ffb21f', '#ff5fa8', '#19d39a', '#ff3b52'];
const polar = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`; };

export function BigSixGame() {
  const [pick, setPick] = useState(1);
  const q = useQuick('bigsix', String(pick), SIX_MS + 100);
  const [angle, setAngle] = useState(0);
  const segment = q.last?.outcome?.segment as number | undefined;
  const kind = q.last?.outcome?.kind as number | undefined;
  const step = 360 / BIGSIX_SEGMENTS;
  useEffect(() => {
    if (segment === undefined) return;
    const want = (360 - (segment + 0.5) * step) % 360; // the middle of the segment comes to rest at the top
    setAngle((a) => a + 1440 + ((want - (a % 360) + 360) % 360));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.last?.id]);
  return (
    <GamePage bet={q.bet} title="Big Six" blurb={`The big money wheel with ${BIGSIX_SEGMENTS} fields. Back a symbol: the fewer fields it has, the more it pays.`}
      controls={
        <QuickControls q={q} label="Spin the wheel">
          <div className="grid grid-cols-3 gap-2">
            {BIGSIX_KINDS.map((k, i) => (
              <Choice key={k.symbol} on={pick === i} disabled={q.locked} onClick={() => { setPick(i); q.clear(); }} label={`${k.symbol}, pays ${bigsixPays(i, EDGE)}×`} className="flex flex-col items-center">
                <Art name={k.symbol} eager className="size-11" /><span className="tabular">{bigsixPays(i, EDGE)}×</span><span className="flex items-center gap-1 text-[11px] font-medium opacity-80"><span className="size-2 rounded-full" style={{ background: SIX_COLOURS[i] }} />{k.count} fields</span>
              </Choice>
            ))}
          </div>
        </QuickControls>
      }>
      <div className="relative mx-auto aspect-square w-full max-w-[430px]">
        <svg viewBox="-110 -110 220 220" className="size-full drop-shadow-[0_24px_30px_rgb(0_0_0/0.5)]" role="img" aria-label={q.done ? `Wheel stopped on ${BIGSIX_KINDS[kind!]!.symbol}` : 'Big Six wheel'}>
          <circle r="107" fill="#5a1030" /><circle r="103" fill="none" stroke="#ffc233" strokeWidth="3.5" />
          <g style={{ transform: `rotate(${angle}deg)`, transition: `transform ${SIX_MS}ms cubic-bezier(0.12, 0.75, 0.12, 1)` }}>
            {BIGSIX_WHEEL.map((k, i) => <path key={i} d={`M ${polar(i * step, 58)} L ${polar(i * step, 100)} A 100 100 0 0 1 ${polar((i + 1) * step, 100)} L ${polar((i + 1) * step, 58)} Z`} fill={SIX_COLOURS[k]} stroke="#2a0a24" strokeWidth="0.8" />)}
            {BIGSIX_WHEEL.map((k, i) => (k >= 1 ? <image key={i} href={`/art/${BIGSIX_KINDS[k]!.symbol}.webp`} x={-6} y={-93} width={12} height={12} transform={`rotate(${(i + 0.5) * step})`} /> : null))}
            {BIGSIX_WHEEL.map((_, i) => <circle key={i} r="1.3" fill="#fff3c4" transform={`rotate(${i * step}) translate(0 -101)`} />)}
          </g>
          <circle r="56" fill="#2a0a24" stroke="#ffc233" strokeWidth="2" />
          <path d="M -8 -110 L 8 -110 L 0 -91 Z" fill="#fff" stroke="#2a0a24" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden><Art key={q.done ? q.last!.id : 'spin'} name={q.done ? BIGSIX_KINDS[kind!]!.symbol : BIGSIX_KINDS[pick]!.symbol} eager className={cn('size-[36%]', q.done && 'animate-win')} /></div>
      </div>
      <QuickOutcome q={q} idle="Back a symbol and spin" wait="Spinning…" text={(r) => `${cap(BIGSIX_KINDS[kind!]!.symbol)}, ${paid(r)}`} />
    </GamePage>
  );
}
