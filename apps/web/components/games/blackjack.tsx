'use client';

import type { BlackjackAction, BlackjackResult } from '@nocta/fair';
import { Button, cn } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useHotkeys } from '@/lib/hotkeys';
import { fmt } from '@/lib/wallet';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, StakeInputs, useBet, useSettled } from './kit';
import { Hand, type CardView } from './playing-card';

interface HandView { cards: CardView[]; total: number; soft: boolean; doubled: boolean; result: BlackjackResult | null }
interface BjRound {
  id: string; currency: string; stake: string; payout: string; status: 'active' | 'settled'; step: number;
  hands: HandView[]; turn: number; dealer: CardView[]; dealerTotal: number;
  insured: boolean; insuranceWon: boolean; result: BlackjackResult | null; allowed: BlackjackAction[];
}
const HAND_RESULT = { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Lose' } as const;
const MOVES = [['hit', 'Hit'], ['stand', 'Stand'], ['double', 'Double'], ['split', 'Split']] as const;

export function BlackjackGame() {
  const bet = useBet('blackjack');
  const [round, setRound] = useState<BjRound | null>(null);
  const [acting, setActing] = useState(false);
  const active = round?.status === 'active';
  const { release } = bet;
  // The dealer's cards land one after another; the result waits for the last one.
  const shown = useSettled(round && !active ? round.id : undefined, 350 + (round?.dealer.length ?? 0) * 90);

  useEffect(() => {
    if (!bet.me) return;
    api<{ round: BjRound | null }>('/v1/games/blackjack/active').then((r) => { if (r.round) { setRound(r.round); bet.setCurrency(r.round.currency); } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bet.me]);

  const deal = () => bet.run((key) => api<BjRound>('/v1/games/blackjack/start', { body: { currency: bet.currency, amount: bet.amount }, idempotencyKey: key })).then((r) => r && setRound(r));
  const act = async (action: BlackjackAction) => {
    if (!round || acting) return;
    setActing(true);
    bet.setError(null);
    try {
      setRound(await api<BjRound>(`/v1/games/blackjack/${round.id}/action`, { body: { action, step: round.step } }));
    } catch (e) {
      bet.setError(e instanceof ApiError ? e : new ApiError('Something went wrong', 0));
    } finally {
      setActing(false);
      release();
    }
  };
  const can = (a: BlackjackAction) => !!active && !acting && round.allowed.includes(a);
  const on = (a: BlackjackAction) => (can(a) ? () => void act(a) : undefined);
  useHotkeys({ KeyH: on('hit'), KeyS: on('stand'), KeyD: on('double'), KeyP: on('split') });

  const decimals = bet.limit?.decimals ?? 6;
  const offer = active && round.allowed.includes('insure');
  const net = round ? BigInt(round.payout) - BigInt(round.stake) : 0n;
  const say = !round || active ? '' : round.result === 'blackjack' ? `Blackjack! Returned ${fmt(round.payout, decimals)}`
    : net > 0n ? `You won, returned ${fmt(round.payout, decimals)}`
      : net === 0n ? (round.insuranceWon ? 'Dealer blackjack, insurance covered your bet' : 'Push, bet returned')
        : round.insuranceWon || BigInt(round.payout) > 0n ? `Returned ${fmt(round.payout, decimals)}` : 'Dealer wins';

  return (
    <GamePage bet={bet} title="Blackjack" keys={[['H', 'hit'], ['S', 'stand'], ['D', 'double'], ['P', 'split']]}
      blurb="Blackjack pays 3:2 and the dealer stands on all 17s. Double on the first two cards of a hand, also after a split. Split two cards of the same value once; split aces take one card each. Insurance is offered when the dealer shows an ace, costs half your bet and pays 2:1."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy || active} />
          <BetError error={bet.error} />
          {offer ? (
            <div className="flex flex-col gap-3 max-lg:order-first">
              <p className="text-sm text-ink-2">The dealer shows an ace. Insure for <b className="tabular text-ink">{fmt(BigInt(round.stake) / 2n, decimals)}</b>?</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="lg" disabled={acting} onClick={() => act('decline')}>No thanks</Button>
                <Button variant="secondary" size="lg" disabled={acting} onClick={() => act('insure')}>Insure</Button>
              </div>
            </div>
          ) : active ? (
            <div className="grid grid-cols-4 gap-1.5 max-lg:order-first lg:grid-cols-2 lg:gap-2">
              {MOVES.map(([a, label]) => <Button key={a} variant={a === 'hit' ? 'primary' : 'secondary'} size="lg" className="px-1" disabled={!can(a)} onClick={() => act(a)}>{label}</Button>)}
            </div>
          ) : <PlaceButton bet={bet} label="Deal" onClick={deal} />}
        </div>
      }>
      <div className="flex flex-col items-center justify-center gap-5 md:gap-8" aria-live="polite">
        {!round ? (
          <>
            <Art name="blackjack" eager className="size-60 md:size-80" />
            <Outcome tone="idle">Set your stake and deal</Outcome>
          </>
        ) : (
          <>
            <Hand key={`d${round.id}`} label="Dealer" cards={round.dealer} total={active ? undefined : round.dealerTotal} hideSecond={active} />
            <div className="min-h-9">
              {!active && shown
                ? <Outcome runKey={round.id} tone={net > 0n ? 'win' : net === 0n ? 'push' : 'lose'}>{say}</Outcome>
                : <Outcome tone="idle">{offer ? 'Insurance?' : round.hands.length > 1 && active ? `Hand ${round.turn + 1} of 2` : round.insured ? 'Insured' : 'Blackjack pays 3:2'}</Outcome>}
            </div>
            <div className="flex w-full justify-center gap-3 md:gap-10">
              {round.hands.map((h, i) => (
                <div key={`${round.id}${i}`} className={cn('flex min-w-0 flex-col items-center gap-2 rounded-card px-2 py-1.5 transition-opacity', round.hands.length > 1 && active && i !== round.turn && 'opacity-55', round.hands.length > 1 && active && i === round.turn && 'bg-white/10')}>
                  <Hand small={round.hands.length > 1} label={`${round.hands.length > 1 ? `Hand ${i + 1}` : 'You'}${h.doubled ? ', doubled' : ''}`} cards={h.cards} total={`${h.soft && h.total < 21 ? 'soft ' : ''}${h.total}`} />
                  {round.hands.length > 1 && h.result && shown && <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold', h.result === 'win' ? 'bg-positive text-[#00281a]' : 'bg-black/40 text-ink-2')}>{HAND_RESULT[h.result]}</span>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </GamePage>
  );
}
