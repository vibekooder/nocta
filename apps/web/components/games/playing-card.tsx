import { cn } from '@nocta/ui';
import { RED_SUITS, SUIT } from '@/lib/games';

export interface CardView { rank: string; suit: keyof typeof SUIT }

export function PlayingCard({ card, hidden, className }: { card?: CardView; hidden?: boolean; className?: string }) {
  if (hidden || !card) {
    return <div className={cn('grid h-24 w-16 place-items-center rounded-lg border border-strong bg-[repeating-linear-gradient(45deg,#1a1e25,#1a1e25_6px,#20252d_6px,#20252d_12px)]', className)} aria-label="Face-down card" />;
  }
  const red = RED_SUITS.has(card.suit);
  return (
    <div className={cn('flex h-24 w-16 flex-col justify-between rounded-lg border border-strong bg-ink p-1.5 font-mono shadow-sm', red ? 'text-[#c2323f]' : 'text-canvas', className)}
      aria-label={`${card.rank} of ${card.suit}`}>
      <span className="text-sm font-semibold leading-none">{card.rank}</span>
      <span className="self-center text-2xl leading-none">{SUIT[card.suit]}</span>
      <span className="self-end text-sm font-semibold leading-none">{card.rank}</span>
    </div>
  );
}

export function Hand({ label, cards, total, hideSecond }: { label: string; cards: CardView[]; total?: number | string; hideSecond?: boolean }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-xs text-ink-2">{label}{total !== undefined && <span className="rounded bg-overlay px-1.5 py-0.5 font-mono text-ink">{total}</span>}</div>
      <div className="flex gap-2">
        {cards.map((c, i) => <PlayingCard key={i} card={c} />)}
        {hideSecond && <PlayingCard hidden />}
      </div>
    </div>
  );
}
