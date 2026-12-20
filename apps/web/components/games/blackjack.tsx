'use client';

import { Button } from '@nocta/ui';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { walletChanged } from '@/lib/games';
import { fmt } from '@/lib/wallet';
import { BetError, GamePage, PlaceButton, StakeInputs, useBet } from './kit';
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
            <div className="grid grid-cols-3 gap-2">
              <Button variant="secondary" loading={acting} disabled={!round!.allowed.includes('hit')} onClick={() => act('hit')}>Hit</Button>
              <Button variant="secondary" loading={acting} disabled={!round!.allowed.includes('stand')} onClick={() => act('stand')}>Stand</Button>
              <Button variant="secondary" loading={acting} disabled={!round!.allowed.includes('double')} onClick={() => act('double')}>Double</Button>
            </div>
          ) : <PlaceButton bet={bet} label="Deal" onClick={deal} />}
        </div>
      }>
      <div className="flex min-h-80 flex-col justify-center gap-8" aria-live="polite">
        {!round ? <p className="text-center text-sm text-ink-2">Set your stake and deal.</p> : (
          <>
            <Hand label="Dealer" cards={round.dealer} total={active ? undefined : round.dealerTotal} hideSecond={active} />
            <Hand label={`You${round.doubled ? ' (doubled)' : ''}`} cards={round.player} total={`${round.playerSoft && round.playerTotal < 21 ? 'soft ' : ''}${round.playerTotal}`} />
            {round.result && (
              <p className={round.result === 'lose' ? 'text-negative' : round.result === 'push' ? 'text-ink-2' : 'text-positive'}>
                {RESULT[round.result]}{BigInt(round.payout) > 0n ? ` · returned ${fmt(round.payout, decimals)}` : ''}
              </p>
            )}
          </>
        )}
      </div>
    </GamePage>
  );
}
