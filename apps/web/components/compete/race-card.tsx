'use client';

import type { CompeteMe, RaceView } from '@nocta/contracts';
import { cn } from '@nocta/ui';
import { Art, type ArtName } from '@/components/game-art';
import { pool, usd } from '@/lib/compete';
import { Countdown } from './countdown';

const LOOK = {
  daily: { title: 'Daily race', art: 'racer1', tint: 'from-[#ff9d2e] to-[#d92c12]' },
  weekly: { title: 'Weekly race', art: 'crown', tint: 'from-[#8b5cff] to-[#3512a8]' },
} as const;
const STEP = [
  { place: 2, h: 'h-16', art: 'racer2', tint: 'from-[#cfd6f5] to-[#7d86b8]' },
  { place: 1, h: 'h-24', art: 'racer0', tint: 'from-[#ffe08a] to-[#e8960f]' },
  { place: 3, h: 'h-11', art: 'racer4', tint: 'from-[#f0b07a] to-[#a5562a]' },
] as const;

export function RaceCard({ race, mine }: { race: RaceView; mine?: CompeteMe['races'][number] }) {
  const look = LOOK[race.kind];
  const rest = race.prizesUsd.slice(3).map((prize, i) => ({ place: i + 4, prize, leader: race.leaders[i + 3] }));
  return (
    <section className="flex flex-col overflow-hidden rounded-card bg-raised" aria-label={look.title}>
      <div className={cn('relative isolate overflow-hidden bg-gradient-to-br px-5 pb-0 pt-5 text-white', look.tint)}>
        <span className="sunburst absolute left-1/2 top-2/3 -z-10 size-[760px] -translate-x-1/2 -translate-y-1/2 text-white/10" aria-hidden />
        <Art name={look.art} eager className="absolute -right-5 -top-6 -z-10 size-40 rotate-6 drop-shadow-[0_16px_16px_rgb(0_0_0/0.35)]" />
        <h2 className="font-display text-sm font-extrabold tracking-tight">{look.title}</h2>
        <p className="font-display text-[40px] font-black leading-none tracking-[-0.05em] [text-shadow:0_3px_0_rgb(0_0_0/0.25)]">{usd(pool(race.prizesUsd))}</p>
        <Countdown to={race.endsAt} className="mt-3" />
        <ol className="mt-5 grid grid-cols-3 items-end gap-2">
          {STEP.map((s) => {
            const l = race.leaders[s.place - 1];
            return (
              <li key={s.place} value={s.place} className="text-center" style={{ order: s.place === 1 ? 2 : s.place === 2 ? 1 : 3 }}>
                <Art name={s.art as ArtName} eager className={cn('mx-auto size-16 sm:size-20', !l && 'opacity-35 grayscale')} />
                <span className="block truncate text-sm font-bold">{l?.player ?? 'Open'}</span>
                <span className="block text-xs text-white/80 tabular">{l ? usd(l.wageredUsd) : 'No one yet'}</span>
                <span className={cn('mt-2 flex flex-col items-center justify-center rounded-t-xl bg-gradient-to-b text-[#1c1033] shadow-[inset_0_2px_0_rgb(255_255_255/0.55)]', s.tint, s.h)}>
                  <span className="sr-only">Place {s.place}, prize</span>
                  <span className="font-display text-lg font-black tracking-tight">{usd(race.prizesUsd[s.place - 1] ?? 0)}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <ol start={4} className="flex-1 px-2 py-2 text-sm">
        {rest.map((r) => (
          <li key={r.place} className="grid h-10 grid-cols-[28px_1fr_auto_64px] items-center gap-2 rounded-lg px-3 odd:bg-white/[0.03]">
            <span className="text-ink-3 tabular">{r.place}</span>
            <span className={r.leader ? 'font-semibold' : 'text-ink-3'}>{r.leader?.player ?? 'Open'}</span>
            <span className="text-ink-2 tabular">{r.leader && usd(r.leader.wageredUsd)}</span>
            <span className="text-right font-bold text-accent-strong tabular">{usd(r.prize)}</span>
          </li>
        ))}
      </ol>
      {mine && (
        <p className="flex items-center justify-between gap-3 border-t border-subtle bg-overlay px-5 py-3.5 text-sm" data-testid={`my-${race.kind}`}>
          {mine.place ? <><span><b className="font-display">You are number {mine.place}</b>{mine.toNextUsd !== null && <span className="block text-xs text-ink-2">{usd(mine.toNextUsd)} behind number {mine.place - 1}</span>}</span><span className="font-semibold tabular">{usd(mine.wageredUsd)}</span></>
            : <span className="text-ink-2">You are not in this race yet. Any settled bet counts.</span>}
        </p>
      )}
    </section>
  );
}
