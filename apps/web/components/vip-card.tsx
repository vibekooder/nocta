'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { api } from '@/lib/api';
import { reducedMotion } from './coin-fx';
import { Art, type ArtName } from './game-art';
import { useSession } from './session-provider';

export const TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];
const METAL = [
  { base: 'linear-gradient(125deg,#5a2408,#c4713a 28%,#7a3410 48%,#e39a62 66%,#6b2a0a)', ink: '#ffe6d2' },
  { base: 'linear-gradient(125deg,#59617e,#dfe5f5 28%,#8089a8 48%,#f7f9ff 66%,#666f8f)', ink: '#141a35' },
  { base: 'linear-gradient(125deg,#8f4a05,#ffd45e 28%,#c47a0c 48%,#fff0b0 66%,#a65c06)', ink: '#3a1a00' },
  { base: 'linear-gradient(125deg,#0a4f60,#8fe6dc 28%,#1b7f8f 48%,#d8fff8 66%,#0c5b6c)', ink: '#02262d' },
  { base: 'linear-gradient(125deg,#0d0820,#3c1f9c 28%,#120a30 48%,#7a4bff 66%,#0d0820)', ink: '#f0eaff' },
];

/** Metal club card. It leans towards the mouse or finger and sways slowly when left alone. */
export function VipCard({ level, name, className }: { level: number; name: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const m = METAL[level] ?? METAL[0]!;
  const lean = (e: PointerEvent) => {
    if (reducedMotion()) return;
    const el = ref.current!, b = el.getBoundingClientRect();
    el.style.setProperty('--rx', Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width) * 2 - 1)).toFixed(3));
    el.style.setProperty('--ry', Math.max(-1, Math.min(1, ((e.clientY - b.top) / b.height) * 2 - 1)).toFixed(3));
    el.dataset.held = 'on';
  };
  const rest = () => { const el = ref.current!; delete el.dataset.held; el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); };
  return (
    <div ref={ref} onPointerMove={lean} onPointerDown={lean} onPointerLeave={rest} onPointerUp={(e) => { if (e.pointerType !== 'mouse') rest(); }} onPointerCancel={rest}
      className={cn('group/vip w-full max-w-[460px] touch-pan-y select-none [perspective:1100px]', className)}>
      <div className="animate-card-sway group-data-[held=on]/vip:[animation-play-state:paused]">
        <div className="relative isolate aspect-[1.586] w-full overflow-hidden rounded-[clamp(16px,2vw,24px)] shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.45),0_50px_70px_-30px_rgb(0_0_0/0.95)] transition-transform duration-200 ease-out [transform:rotateX(calc(var(--ry,0)*-16deg))_rotateY(calc(var(--rx,0)*20deg))]" style={{ background: m.base, color: m.ink }}>
          <span className="absolute inset-0 -z-10 opacity-45 mix-blend-overlay [background:repeating-linear-gradient(92deg,rgb(255_255_255/0.5)_0_1px,transparent_1px_3px)]" aria-hidden />
          <Art name={`vip${level + 1}` as ArtName} eager className="absolute -right-[7%] top-1/2 -z-10 size-[82%] -translate-y-1/2 opacity-95 drop-shadow-[0_18px_20px_rgb(0_0_0/0.45)]" />
          <span className="absolute inset-0 opacity-50 mix-blend-color-dodge transition-opacity [background-position:calc(50%+var(--rx,0)*60%)_0] [background:linear-gradient(115deg,transparent_20%,#ff2f9a55_32%,#ffd23f77_42%,#2fe3a266_50%,#5cc0ff66_58%,transparent_72%)] [background-size:220%_100%]" aria-hidden />
          <span className="absolute inset-0 [background:radial-gradient(60%_80%_at_calc(50%+var(--rx,0)*50%)_calc(20%+var(--ry,0)*50%),rgb(255_255_255/0.45),transparent_70%)]" aria-hidden />
          <span className="absolute left-[6%] top-[9%] font-display text-[clamp(13px,1.6vw,20px)] font-black tracking-[-0.04em]">raika.wtf</span>
          <svg viewBox="0 0 48 36" className="absolute left-[6%] top-[33%] w-[14%]" aria-hidden><rect width="48" height="36" rx="7" fill="#ffd978" /><path d="M0 12h15M0 24h15M33 12h15M33 24h15M15 0v36M33 0v36M15 18h18" stroke="#9a5a06" strokeWidth="1.6" fill="none" /></svg>
          <span className="absolute inset-x-[6%] bottom-[8%]">
            <span className="block font-display text-[clamp(24px,3.4vw,42px)] font-black uppercase leading-none tracking-[-0.05em]">{TIER_NAMES[level]}</span>
            <span className="mt-2 block max-w-[62%] truncate text-[clamp(12px,1.2vw,15px)] font-bold uppercase tracking-[0.08em] opacity-85">{name}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** Home section: the card with the player's own name on it, and every tier to try on. */
export function VipClub() {
  const { me } = useSession();
  const [own, setOwn] = useState<number | null>(null);
  const [level, setLevel] = useState(4);
  useEffect(() => { if (me) api<{ vip: { tier: { level: number } } }>('/v1/rewards').then((r) => { setOwn(r.vip.tier.level); }).catch(() => undefined); }, [me]);
  return (
    <section className="relative isolate grid items-center gap-8 overflow-hidden rounded-modal bg-[radial-gradient(120%_130%_at_78%_30%,#43209f,#0f0a30_62%)] px-5 py-9 shadow-[inset_0_0_0_1px_rgb(255_201_74/0.28)] md:px-10 lg:grid-cols-[1fr_1.05fr] lg:py-14">
      <span className="sunburst absolute left-[75%] top-1/2 -z-10 size-[1000px] -translate-x-1/2 -translate-y-1/2 text-[#ffc94a]/8" aria-hidden />
      <div className="min-w-0">
        <h2 className="font-display text-[clamp(32px,4.6vw,60px)] font-black leading-[0.95] tracking-[-0.055em]"><span className="text-gold">Your name.</span><br />In solid metal.</h2>
        <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-2">Rakeback, weekly cashback and level-up rewards from your very first bet. Try a card on.</p>
        <div className="mt-6 flex gap-2" role="group" aria-label="Preview a tier">
          {TIER_NAMES.map((t, i) => (
            <button key={t} type="button" onClick={() => setLevel(i)} aria-pressed={level === i} aria-label={own === i ? `${t}, your tier` : t}
              className={cn('relative grid aspect-square w-full max-w-[72px] place-items-center rounded-input transition-all duration-200', level === i ? '-translate-y-1 bg-white/16 shadow-[inset_0_0_0_2px_#ffc94a]' : 'bg-white/6 hover:bg-white/12')}>
              <Art name={`vip${i + 1}` as ArtName} className="size-[84%]" />
              {own === i && <span className="absolute -bottom-2 rounded-full bg-accent px-2 text-[10px] font-extrabold text-accent-ink">You</span>}
            </button>
          ))}
        </div>
        <Link href="/rewards" className="mt-8 inline-flex h-12 items-center rounded-input px-6 text-[15px] font-extrabold text-[#3a1a00] shadow-[inset_0_1px_0_rgb(255_255_255/0.8),inset_0_-3px_0_rgb(130_60_0/0.45),0_14px_30px_-12px_rgb(255_180_40/0.7)] [background:linear-gradient(180deg,#fff0b0,#ffc637_55%,#f0a21c)] hover:brightness-105 active:translate-y-px">{me ? 'See your rewards' : 'Enter the club'}</Link>
      </div>
      <VipCard key={level} level={level} name={me ? me.username ?? me.email.split('@')[0]! : 'Your name here'} className="mx-auto animate-card-in max-lg:order-first" />
    </section>
  );
}
