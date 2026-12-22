'use client';

import { minesMultiplier } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { walletChanged } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, StakeInputs, useBet } from './kit';

interface MinesRound {
  id: string; currency: string; stake: string; payout: string; status: 'active' | 'settled'; mines: number; revealed: number[];
  multiplier: number; nextMultiplier: number | null; outcome: { hit?: number } | null; layout?: number[];
}

export function MinesGame() {
  const bet = useBet('mines');
  const [mines, setMines] = useState(3);
  const [round, setRound] = useState<MinesRound | null>(null);
  const [acting, setActing] = useState(false);
  const edge = bet.info?.houseEdge ?? 0.01;
  const active = round?.status === 'active';

  // Resume an unfinished game after a reload.
  useEffect(() => {
    if (!bet.me) return;
    api<{ round: MinesRound | null }>('/v1/games/mines/active').then((r) => { if (r.round) { setRound(r.round); setMines(r.round.mines); bet.setCurrency(r.round.currency); } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bet.me]);

  const start = () => bet.run((key) => api<MinesRound>('/v1/games/mines/start', { body: { currency: bet.currency, amount: bet.amount, mines }, idempotencyKey: key })).then((r) => r && setRound(r));
  const act = async (path: string, body?: unknown) => {
    if (!round) return;
    setActing(true);
    bet.setError(null);
    try {
      setRound(await api<MinesRound>(`/v1/games/mines/${round.id}/${path}`, { body: body ?? {} }));
      walletChanged();
    } catch (e) {
      bet.setError(e instanceof ApiError ? e : new ApiError('Something went wrong', 0));
    } finally {
      setActing(false);
      bet.refreshHistory();
    }
  };

  const decimals = bet.limit?.decimals ?? 6;
  const cashValue = round && active ? (BigInt(round.stake) * BigInt(Math.round(round.multiplier * 100))) / 100n : 0n;

  return (
    <GamePage bet={bet} title="Mines" blurb="A 5×5 board hides the mines you choose. Each gem you open raises the multiplier. Cash out any time, or lose the stake on a mine."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy || active} />
          <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-2">Mines
            <select value={mines} disabled={active} onChange={(e) => setMines(Number(e.target.value))} className="h-12 rounded-input border border-subtle bg-canvas/70 px-3 text-sm font-semibold text-ink disabled:opacity-60">
              {Array.from({ length: 24 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          {!active && <p className="text-xs text-ink-3">First gem pays {minesMultiplier(mines, 1, edge).toFixed(2)}×, five gems {mines <= 20 ? `${minesMultiplier(mines, 5, edge).toFixed(2)}×` : 'n/a'}.</p>}
          <BetError error={bet.error} />
          {active ? (
            <Button size="lg" className="h-14 w-full text-base max-lg:order-first" loading={acting} disabled={round!.revealed.length === 0} onClick={() => act('cashout')}>
              {round!.revealed.length === 0 ? 'Open a tile first' : `Cash out ${fmt(cashValue, decimals)}`}
            </Button>
          ) : <PlaceButton bet={bet} label="Start game" onClick={start} />}
        </div>
      }>
      <div className="mb-5 flex min-h-9 items-center justify-center" aria-live="polite">
        {!round ? <Outcome tone="idle">Choose your stake and mines, then start</Outcome>
          : active ? <Outcome tone="push"><span className="tabular">{round.multiplier.toFixed(2)}×{round.nextMultiplier ? <span className="text-ink-3"> next gem {round.nextMultiplier.toFixed(2)}×</span> : null}</span></Outcome>
            : BigInt(round.payout) > BigInt(round.stake) ? <Outcome tone="win" runKey={round.id}>Cashed out {fmt(round.payout, decimals)} at {round.multiplier.toFixed(2)}×</Outcome>
              : BigInt(round.payout) > 0n ? <Outcome tone="push">Cashed out {fmt(round.payout, decimals)}</Outcome>
                : <Outcome tone="lose">You hit a mine</Outcome>}
      </div>
      <div className="mx-auto grid w-full max-w-[440px] grid-cols-5 gap-2 md:gap-2.5">
        {Array.from({ length: 25 }, (_, i) => {
          const open = round?.revealed.includes(i);
          const mine = round?.status === 'settled' && round.layout?.includes(i);
          const hit = round?.outcome?.hit === i;
          return (
            <button key={i} type="button" aria-label={`Tile ${i + 1}${open ? ', gem' : mine ? ', mine' : ''}`}
              disabled={!active || open || acting} onClick={() => act('reveal', { tile: i })}
              className={cn('relative grid aspect-square place-items-center rounded-input transition-[background-color,transform,filter] duration-150',
                open ? 'bg-canvas shadow-[inset_0_0_0_2px_rgb(47_227_162/0.35)]' : hit ? 'bg-negative/35 shadow-[inset_0_0_0_2px_var(--color-negative)]' : mine ? 'bg-canvas'
                  : cn('key-secondary', active ? 'hover:-translate-y-1 hover:brightness-125' : round ? 'opacity-45' : 'opacity-80'))}>
              {open ? <Art name="gem" eager className="size-full animate-win" /> : mine || hit ? <Art name="bomb" eager className={cn('size-full animate-win', !hit && 'opacity-60')} /> : null}
            </button>
          );
        })}
      </div>
    </GamePage>
  );
}
