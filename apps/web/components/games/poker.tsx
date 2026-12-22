'use client';

import { POKER_HANDS, POKER_MAX_WIN } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { walletChanged } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { BetError, GamePage, Outcome, PlaceButton, StakeInputs, useBet } from './kit';
import { PlayingCard, type CardView } from './playing-card';

interface PokerRound { id: string; currency: string; stake: string; payout: string; status: 'active' | 'settled'; cards: CardView[]; hold: number[]; hand: number | null; multiplier: number }

export function PokerGame() {
  const bet = useBet('poker', { topMultiple: POKER_MAX_WIN });
  const [round, setRound] = useState<PokerRound | null>(null);
  const [hold, setHold] = useState<number[]>([]);
  const [acting, setActing] = useState(false);
  const active = round?.status === 'active';
  const decimals = bet.limit?.decimals ?? 6;

  useEffect(() => {
    if (!bet.me) return;
    api<{ round: PokerRound | null }>('/v1/games/poker/active').then(({ round: r }) => { if (r) { setRound(r); bet.setCurrency(r.currency); } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bet.me]);

  const deal = () => bet.run((key) => api<PokerRound>('/v1/games/poker/start', { body: { currency: bet.currency, amount: bet.amount }, idempotencyKey: key })).then((r) => { if (r) { setHold([]); setRound(r); } });
  const draw = async () => {
    if (!round || acting) return;
    setActing(true);
    bet.setError(null);
    try {
      setRound(await api<PokerRound>(`/v1/games/poker/${round.id}/draw`, { body: { hold } }));
      walletChanged();
      bet.refreshHistory();
    } catch (e) {
      bet.setError(e instanceof ApiError ? e : new ApiError('Something went wrong', 0));
    } finally {
      setActing(false);
    }
  };
  const toggle = (i: number) => setHold((h) => (h.includes(i) ? h.filter((x) => x !== i) : [...h, i]));
  const kept = active ? hold : round?.hold ?? [];

  return (
    <GamePage bet={bet} title="Video Poker" blurb="Jacks or better. You get five cards, keep the ones you like, and the rest are replaced once. A pair of jacks or higher gets your stake back."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy || active} />
          <p className="text-xs text-ink-3">The return shown is for perfect play with one 52-card deck.</p>
          <BetError error={bet.error} />
          {/* On a phone the button sits right under the cards. */}
          <div className="max-lg:order-first">
            {active ? <Button type="button" size="lg" className="h-14 w-full text-base" loading={acting} onClick={draw}>{hold.length === 5 ? 'Keep all five' : `Draw ${5 - hold.length} ${hold.length === 4 ? 'card' : 'cards'}`}</Button>
              : <PlaceButton bet={bet} label="Deal" onClick={deal} />}
          </div>
        </div>
      }>
      <ul className="mx-auto grid w-full max-w-[640px] grid-cols-2 gap-1 md:grid-cols-3 md:gap-1.5">
        {POKER_HANDS.map((h, i) => <li key={h.name} className={cn('flex justify-between rounded-[9px] px-2.5 py-1.5 text-xs font-semibold md:text-sm', round?.hand === i ? 'bg-accent text-accent-ink' : 'bg-black/30 text-ink-2')}>{h.name}<span className="tabular">{h.pays}×</span></li>)}
      </ul>
      <div className="mx-auto mt-6 grid w-full max-w-[640px] grid-cols-5 gap-1.5 md:mt-9 md:gap-4">
        {Array.from({ length: 5 }, (_, i) => {
          const card = round?.cards[i];
          const held = kept.includes(i);
          return (
            <button key={i} type="button" disabled={!active || acting} aria-pressed={held} aria-label={card ? `${card.rank} of ${card.suit}${held ? ', held' : ''}` : 'Card'} onClick={() => toggle(i)} className="flex min-w-0 flex-col items-center gap-3 disabled:cursor-default">
              <PlayingCard key={`${round?.id}${card?.rank}${card?.suit}`} card={card} hidden={!card} className={cn('max-md:h-[92px] max-md:w-full max-md:max-w-[66px]', held && 'ring-4 ring-accent')} style={{ animationDelay: `${i * 80}ms` }} />
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', held ? 'bg-accent text-accent-ink' : active ? 'bg-black/35 text-ink-2' : 'opacity-0')}>{held ? 'Held' : 'Hold'}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-5 flex min-h-10 items-center justify-center" aria-live="polite">
        {!round ? <Outcome tone="idle">Set your stake and deal</Outcome> : active ? <Outcome tone="push">Tap the cards you want to keep</Outcome>
          : <Outcome runKey={round.id} tone={BigInt(round.payout) > BigInt(round.stake) ? 'win' : BigInt(round.payout) > 0n ? 'push' : 'lose'}>
            {round.hand === null ? 'No paying hand' : `${POKER_HANDS[round.hand]!.name}, ${BigInt(round.payout) > BigInt(round.stake) ? `you won ${fmt(round.payout, decimals)}` : 'stake returned'}`}
          </Outcome>}
      </div>
    </GamePage>
  );
}
