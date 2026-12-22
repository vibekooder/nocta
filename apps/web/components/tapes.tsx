import { cn } from '@nocta/ui';
import { GAMES } from '@/lib/nav';

const WORDS = ['Nine lives', `${GAMES.length} games`, 'Provably fair', 'Zero guesswork', 'Made in house', 'Poke the cat'];

function Tape({ className, reverse }: { className: string; reverse?: boolean }) {
  return (
    <div className={cn('absolute -inset-x-6 top-1/2 flex h-11 items-center overflow-hidden shadow-[0_14px_30px_-10px_rgb(0_0_0/0.8)] md:h-14', className)}>
      <div className={cn('flex w-max shrink-0 animate-marquee items-center', reverse && '[animation-direction:reverse]')}>
        {Array.from({ length: 4 }, (_, k) => WORDS.map((w) => (
          <span key={`${k}${w}`} className="flex items-center whitespace-nowrap font-display text-lg font-black uppercase tracking-[-0.03em] md:text-2xl">
            <span className="px-5 md:px-7">{w}</span>
            <svg viewBox="0 0 24 24" className="size-5 md:size-6" fill="currentColor"><ellipse cx="12" cy="16" rx="5.6" ry="4.6" /><circle cx="4.6" cy="10.5" r="2.5" /><circle cx="9.4" cy="6" r="2.6" /><circle cx="14.9" cy="6" r="2.6" /><circle cx="19.5" cy="10.5" r="2.5" /></svg>
          </span>
        )))}
      </div>
    </div>
  );
}

/** Two crossing bands of brand words. Decorative. */
export function Tapes() {
  return (
    <div className="relative -mx-4 h-28 overflow-hidden md:-mx-8 md:h-36" aria-hidden>
      <Tape reverse className="-translate-y-1/2 rotate-[2.2deg] bg-[#5a22e8] text-white/85" />
      <Tape className="-translate-y-1/2 -rotate-[2.2deg] bg-gradient-to-r from-[#ffb03d] via-accent to-ember text-[#2a0d00]" />
    </div>
  );
}
