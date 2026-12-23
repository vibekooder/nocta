import { cn } from '@nocta/ui';
import type { CSSProperties } from 'react';
import { RED_SUITS, SUIT } from '@/lib/games';

export interface CardView { rank: string; suit: keyof typeof SUIT }

const FRAME = 'h-[104px] w-[72px] shrink-0 rounded-[11px] shadow-[0_12px_24px_-8px_rgb(0_0_0/0.7)] animate-deal md:h-[142px] md:w-[98px] md:rounded-[14px]';

export function PlayingCard({ card, hidden, className, style }: { card?: CardView; hidden?: boolean; className?: string; style?: CSSProperties }) {
  if (hidden || !card) {
    return (
      <div className={cn(FRAME, 'bg-white p-[5px]', className)} style={style} aria-label="Face-down card">
        <div className="size-full rounded-[7px] bg-[repeating-linear-gradient(45deg,#ff8a1f,#ff8a1f_7px,#f5700f_7px,#f5700f_14px)] md:rounded-[10px]" />
      </div>
    );
  }
  const red = RED_SUITS.has(card.suit);
  return (
    <div className={cn(FRAME, 'relative bg-white', red ? 'text-[#e8213f]' : 'text-canvas', className)} style={style} aria-label={`${card.rank} of ${card.suit}`}>
      <span className="absolute left-2 top-2 font-display text-lg font-black leading-none tracking-tighter md:left-2.5 md:top-2.5 md:text-2xl">{card.rank}<span className="mt-0.5 block font-sans text-base md:text-xl">{SUIT[card.suit]}</span></span>
      <span className="absolute bottom-1.5 right-2 text-[44px] leading-none md:bottom-2 md:right-2.5 md:text-[64px]">{SUIT[card.suit]}</span>
    </div>
  );
}

export function Hand({ label, cards, total, hideSecond, small }: { /** Two hands side by side: cards overlap more so both fit on a phone. */ small?: boolean; label: string; cards: CardView[]; total?: number | string; hideSecond?: boolean }) {
  const n = cards.length + (hideSecond ? 1 : 0);
  // Later cards overlap the ones before them so long hands still fit on a phone.
  const pull = (i: number): CSSProperties => ({ marginLeft: i === 0 ? 0 : small ? (n > 3 ? '-3.4rem' : '-2.6rem') : n > 3 ? '-2.4rem' : '-1.1rem', animationDelay: `${i * 90}ms` });
  return (
    <div className="flex flex-col items-center">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink-2">{label}{total !== undefined && <span className="rounded-full bg-white px-2.5 py-0.5 font-bold tabular text-canvas">{total}</span>}</div>
      <div className="flex">
        {cards.map((c, i) => <PlayingCard key={`${i}${c.rank}${c.suit}`} card={c} style={pull(i)} />)}
        {hideSecond && <PlayingCard hidden style={pull(cards.length)} />}
      </div>
    </div>
  );
}
