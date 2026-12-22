'use client';

import { cn } from '@nocta/ui';
import { Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { holdBalance, walletChanged, type Round } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { Art, type ArtName } from '../game-art';
import { GamePage, useBet, type BetState } from '../games/kit';
import { SlotControls, SlotOutcome } from '../games/slot-kit';
import { setSound, soundOn } from './audio';
import type { EpicStage, Hud } from './stage';

type Make = (canvas: HTMLCanvasElement, onHud: (h: Hud) => void) => EpicStage;
const START: Hud = { won: 0, multiplier: 1, free: null };
const onSound = (f: () => void) => { window.addEventListener('raika:sound-change', f); return () => window.removeEventListener('raika:sound-change', f); };

/** Bet, animation and balance of one showpiece slot. The balance refreshes only when the animation has ended. */
function useEpic(bet: BetState, make: Make) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<EpicStage | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'plain'>('loading');
  const [hud, setHud] = useState(START);
  const [round, setRound] = useState<Round | null>(null);
  const [playing, setPlaying] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const held = useRef<(() => void) | null>(null);

  useEffect(() => {
    const c = canvas.current!; let alive = true; let s: EpicStage | null = null;
    const plain = () => { if (alive) { stage.current?.skip(); stage.current = null; setState('plain'); } };
    try { s = make(c, (h) => { if (alive) setHud(h); }); } catch { plain(); return () => { alive = false; }; }
    stage.current = s; c.addEventListener('webglcontextlost', plain);
    s.load().then(() => { if (alive) setState((v) => (v === 'loading' ? 'ready' : v)); }).catch(plain);
    return () => { alive = false; c.removeEventListener('webglcontextlost', plain); stage.current = null; s?.destroy(); if (held.current) { held.current(); held.current = null; walletChanged(); } };
  }, [make]);

  const { release } = bet;
  const play = useCallback(async (request: (key: string) => Promise<Round>, buy: boolean) => {
    const free = holdBalance(); const r = await bet.run(request, { hold: true }); if (!r) { free(); return; }
    held.current = free; setRound(r); setPlaying(true);
    try { await stage.current?.run(r.outcome, buy); }
    finally { if (held.current) { held.current(); held.current = null; setHud((h) => ({ ...h, won: (r.outcome as { total: number }).total })); setPlaying(false); release(); } }
  }, [bet, release]);
  const skip = () => stage.current?.skip();
  useEffect(() => { if (stage.current) stage.current.turbo = turbo; }, [turbo, state]);
  return { canvas, state, hud, slot: { round, playing, skip, turbo, setTurbo }, play };
}

export function EpicGame({ code, title, blurb, make, topMultiple, price, bonus, ratio, extra, multiplierLabel, note }: {
  code: string; title: string; blurb: string; make: Make; topMultiple: number; price: number; bonus: string;
  /** Rows over columns, for the height on a phone. */ ratio: number; /** Room for the character and the counters on a phone, in pixels. */ extra: number; multiplierLabel?: string; note: ReactNode;
}) {
  const bet = useBet(code, { topMultiple });
  const { canvas, state, hud, slot, play } = useEpic(bet, make);
  const loud = useSyncExternalStore(onSound, soundOn, () => true);
  const go = (buy: boolean) => void play((key) => api<Round>(`/v1/games/slot/${code}/bet`, { body: { currency: bet.currency, amount: bet.amount, buy }, idempotencyKey: key }), buy);
  const decimals = bet.limit?.decimals ?? 6;
  const won = slot.round ? (BigInt(slot.round.params.bet as string) * BigInt(hud.won)) / 100n : 0n;

  return (
    <GamePage bet={bet} title={title} blurb={blurb} note={note} controls={<SlotControls bet={bet} slot={slot} onSpin={() => go(false)} onBuy={() => go(true)} price={price} bonus={bonus} />}>
      {/* The canvas covers the whole stage; this block only gives it its height. */}
      <canvas ref={canvas} className={cn('absolute inset-0 size-full font-display transition-opacity duration-700', state === 'ready' ? 'opacity-100' : 'opacity-0')} role="img" aria-label={`${title} board`} />
      {state !== 'ready' && <div className="absolute inset-0 grid place-items-center"><Art name={code as ArtName} eager className={cn('size-[62%] max-w-[420px]', state === 'loading' && 'animate-pulse')} />{state === 'plain' && <p className="absolute inset-x-6 bottom-28 text-center text-sm text-ink-2">Your browser can’t show the full graphics, so results appear without animation.</p>}</div>}
      <div className="relative flex min-h-[var(--tall)] flex-col justify-end md:min-h-[600px]" style={{ ['--tall' as string]: `calc((min(100vw, 640px) - 76px) * ${ratio} + ${extra}px)` }}>
        <button type="button" onClick={() => setSound(!loud)} aria-label={loud ? 'Mute sounds' : 'Turn sounds on'} aria-pressed={!loud} className="absolute -left-1 -top-1 grid size-10 place-items-center rounded-full bg-black/45 text-white/85 backdrop-blur-sm hover:text-white">{loud ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
        <div className="-mb-1 flex items-center justify-between gap-2 rounded-full bg-black/55 px-2 py-1.5 text-xs font-semibold shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)] backdrop-blur-sm md:mx-auto md:w-full md:max-w-[620px] md:text-sm">
          <span className="min-w-22 rounded-full bg-white/10 px-3 py-1.5 text-center text-white/85">{hud.free ? <>Spin <b className="tabular text-white">{hud.free.played}/{hud.free.total}</b></> : 'Base game'}</span>
          <span className="truncate font-display text-xl font-black tracking-[-0.04em] tabular text-white md:text-2xl">{slot.round ? (won > 0n ? fmt(won, decimals) : '0') : <span className="font-sans text-sm font-semibold tracking-normal text-white/80">Ready to spin</span>}</span>
          <span key={hud.multiplier} className={cn('min-w-22 rounded-full px-3 py-1.5 text-center', hud.multiplier > 1 ? 'animate-win bg-accent font-black text-accent-ink' : 'bg-white/10 text-white/85')}>{multiplierLabel ? <>{multiplierLabel} <b className="tabular">{hud.multiplier}×</b></> : <>Top <b className="tabular">{topMultiple.toLocaleString('en-US')}×</b></>}</span>
        </div>
        <SlotOutcome bet={bet} slot={slot} />
      </div>
    </GamePage>
  );
}
