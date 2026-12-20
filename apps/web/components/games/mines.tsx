'use client';

import { minesMultiplier } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { Bomb, Gem } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { walletChanged } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { BetError, GamePage, PlaceButton, StakeInputs, useBet } from './kit';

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
            <select value={mines} disabled={active} onChange={(e) => setMines(Number(e.target.value))} className="h-10 rounded-input border border-subtle bg-overlay px-3 text-sm text-ink disabled:opacity-60">
              {Array.from({ length: 24 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          {!active && <p className="text-xs text-ink-3">First gem pays {minesMultiplier(mines, 1, edge).toFixed(2)}×, five gems {mines <= 20 ? `${minesMultiplier(mines, 5, edge).toFixed(2)}×` : 'n/a'}.</p>}
          <BetError error={bet.error} />
          {active ? (
            <Button size="lg" className="w-full" loading={acting} disabled={round!.revealed.length === 0} onClick={() => act('cashout')}>
              {round!.revealed.length === 0 ? 'Open a tile first' : `Cash out ${fmt(cashValue, decimals)}`}
            </Button>
          ) : <PlaceButton bet={bet} label="Start game" onClick={start} />}
        </div>
      }>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
        {round ? (
          <>
            <span className="text-ink-2">Multiplier <span className="font-mono text-ink">{round.multiplier.toFixed(2)}×</span>{active && round.nextMultiplier && <> · next <span className="font-mono text-ink">{round.nextMultiplier.toFixed(2)}×</span></>}</span>
            {round.status === 'settled' && (BigInt(round.payout) > 0n
              ? <span className="text-positive">Cashed out {fmt(round.payout, decimals)}</span>
              : <span className="text-negative">Hit a mine</span>)}
          </>
        ) : <span className="text-ink-2">Choose your stake and mines, then start.</span>}
      </div>
      <div className="mx-auto grid max-w-md grid-cols-5 gap-2">
        {Array.from({ length: 25 }, (_, i) => {
          const open = round?.revealed.includes(i);
          const mine = round?.status === 'settled' && round.layout?.includes(i);
          const hit = round?.outcome?.hit === i;
          return (
            <button key={i} type="button" aria-label={`Tile ${i + 1}${open ? ', gem' : mine ? ', mine' : ''}`}
              disabled={!active || open || acting} onClick={() => act('reveal', { tile: i })}
              className={cn('grid aspect-square place-items-center rounded-lg border transition-colors',
                open ? 'border-positive/40 bg-positive/15 text-positive' : hit ? 'border-negative bg-negative/25 text-negative' : mine ? 'border-subtle bg-negative/10 text-negative/70'
                  : active ? 'border-subtle bg-overlay hover:border-accent hover:bg-hover' : 'border-subtle bg-overlay/60')}>
              {open ? <Gem className="size-6" /> : mine ? <Bomb className="size-6" /> : null}
            </button>
          );
        })}
      </div>
    </GamePage>
  );
}
