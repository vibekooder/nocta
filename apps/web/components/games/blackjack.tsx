'use client';

import { Button } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { walletChanged } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { Art } from '../game-art';
import { BetError, GamePage, Outcome, PlaceButton, StakeInputs, useBet } from './kit';
import { Hand, type CardView } from './playing-card';

interface BjRound {
  id: string; currency: string; stake: string; payout: string; status: 'active' | 'settled';
  player: CardView[]; dealer: CardView[]; playerTotal: number; playerSoft: boolean; dealerTotal: number;
  doubled: boolean; result: 'blackjack' | 'win' | 'push' | 'lose' | null; allowed: ('hit' | 'stand' | 'double')[];
}
const RESULT = { blackjack: 'Blackjack! Paid 3:2', win: 'You win', push: 'Push, stake returned', lose: 'Dealer wins' } as const;

export function BlackjackGame() {
  const bet = useBet('blackjack');
  const [round, setRound] = useState<BjRound | null>(null);
  const [acting, setActing] = useState(false);
  const active = round?.status === 'active';

  useEffect(() => {
    if (!bet.me) return;
    api<{ round: BjRound | null }>('/v1/games/blackjack/active').then((r) => { if (r.round) { setRound(r.round); bet.setCurrency(r.round.currency); } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bet.me]);

  const deal = () => bet.run((key) => api<BjRound>('/v1/games/blackjack/start', { body: { currency: bet.currency, amount: bet.amount }, idempotencyKey: key })).then((r) => r && setRound(r));
  const act = async (action: 'hit' | 'stand' | 'double') => {
    if (!round) return;
    setActing(true);
    bet.setError(null);
    try {
      setRound(await api<BjRound>(`/v1/games/blackjack/${round.id}/action`, { body: { action } }));
      walletChanged();
    } catch (e) {
      bet.setError(e instanceof ApiError ? e : new ApiError('Something went wrong', 0));
    } finally {
      setActing(false);
      bet.refreshHistory();
    }
  };
  const decimals = bet.limit?.decimals ?? 6;

  return (
    <GamePage bet={bet} title="Blackjack" blurb="Dealer stands on all 17s, blackjack pays 3:2, double on your first two cards. No split or insurance in this version."
      controls={
        <div className="flex flex-col gap-4">
          <StakeInputs bet={bet} disabled={bet.busy || active} />
          <BetError error={bet.error} />
          {active ? (
            <div className="grid grid-cols-3 gap-2 max-lg:order-first">
              <Button variant="secondary" size="lg" className="px-2" loading={acting} disabled={!round!.allowed.includes('hit')} onClick={() => act('hit')}>Hit</Button>
              <Button variant="secondary" size="lg" className="px-2" loading={acting} disabled={!round!.allowed.includes('stand')} onClick={() => act('stand')}>Stand</Button>
              <Button variant="secondary" size="lg" className="px-2" loading={acting} disabled={!round!.allowed.includes('double')} onClick={() => act('double')}>Double</Button>
            </div>
          ) : <PlaceButton bet={bet} label="Deal" onClick={deal} />}
        </div>
      }>
      <div className="flex flex-col items-center justify-center gap-6 md:gap-8" aria-live="polite">
        {!round ? (
          <>
            <Art name="blackjack" eager className="size-60 md:size-80" />
            <Outcome tone="idle">Set your stake and deal</Outcome>
          </>
        ) : (
          <>
            <Hand key={`d${round.id}`} label="Dealer" cards={round.dealer} total={active ? undefined : round.dealerTotal} hideSecond={active} />
            <div className="min-h-9">
              {round.result ? (
                <Outcome runKey={round.id} tone={round.result === 'lose' ? 'lose' : round.result === 'push' ? 'push' : 'win'}>
                  {RESULT[round.result]}{BigInt(round.payout) > 0n ? `, returned ${fmt(round.payout, decimals)}` : ''}
                </Outcome>
              ) : <Outcome tone="idle">Blackjack pays 3:2</Outcome>}
            </div>
            <Hand key={`p${round.id}`} label={`You${round.doubled ? ' (doubled)' : ''}`} cards={round.player} total={`${round.playerSoft && round.playerTotal < 21 ? 'soft ' : ''}${round.playerTotal}`} />
          </>
        )}
      </div>
    </GamePage>
  );
}
