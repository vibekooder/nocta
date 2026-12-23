'use client';

import { buttonClasses } from '@nocta/ui';
import { ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { Art, type ArtName } from './game-art';
import { useRecent } from '@/lib/my-games';
import { shelfHref } from '@/lib/shelves';
import { GameRail } from './game-rail';
import { openSearch } from './game-search';
import { useSession } from './session-provider';

interface Vip { tier: { level: number; name: string; rakebackPct: number }; next: { name: string; minWagerUsd: number } | null; wageredUsd: number; progress: number }
const usd = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

/** Hero copy: a pitch for visitors, VIP progress for signed-in players. */
export function HeroCopy({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const [vip, setVip] = useState<Vip | null>(null);
  useEffect(() => { if (me) api<{ vip: Vip }>('/v1/rewards').then((r) => setVip(r.vip)).catch(() => undefined); }, [me]);

  if (!me) {
    return (
      <>
        {children}
        <div className="mt-5 flex gap-2.5 md:mt-7 md:gap-3">
          <Link href="/register" className={buttonClasses({ size: 'lg', className: 'max-sm:flex-1 max-sm:px-3' })}>Join Raika <ArrowRight size={18} /></Link>
          <Link href="/casino" className={buttonClasses({ variant: 'secondary', size: 'lg', className: 'max-sm:flex-1 max-sm:px-3' })}>See the games</Link>
        </div>
      </>
    );
  }
  return (
    <>
      <h1 className="text-chunk font-display text-[30px] [--chunk:#170a52] font-black leading-[1.02] tracking-[-0.045em] sm:text-[40px] lg:text-[32px] @min-[760px]:text-[40px]">
        Welcome back,<br /><span className="break-words text-gold">{me.username ?? me.email.split('@')[0]}</span>
      </h1>
      {!vip ? <span className="mt-4 block h-[116px] max-w-sm animate-pulse rounded-card bg-black/45 md:mt-6 md:h-[124px]" aria-hidden /> : (
        <Link href="/rewards" className="mt-4 block max-w-sm rounded-card bg-black/45 p-3 backdrop-blur-sm md:mt-6 md:p-4 transition-colors hover:bg-black/40">
          <span className="flex items-center gap-3">
            <Art name={`vip${vip.tier.level + 1}` as ArtName} className="-my-2 size-14" eager />
            <span className="flex-1"><span className="block font-display text-base font-extrabold tracking-tight">{vip.tier.name}</span><span className="block text-xs text-white/75">{vip.tier.rakebackPct}% rakeback on every bet</span></span>
            <span className="text-sm font-semibold tabular">{Math.floor(vip.progress * 100)}%</span>
          </span>
          <span className="mt-3 block h-2.5 overflow-hidden rounded-full bg-black/40"><span className="block h-full rounded-full bg-gradient-to-r from-accent to-[#ffd23f]" style={{ width: `${Math.max(2, vip.progress * 100)}%` }} /></span>
          <span className="mt-2 block text-xs text-white/75">{vip.next ? `${usd(Math.max(0, vip.next.minWagerUsd - vip.wageredUsd))} more wagered to ${vip.next.name}` : 'You are at the top tier.'}</span>
        </Link>
      )}
      <div className="mt-5 flex gap-2.5 md:mt-6 md:gap-3">
        <Link href="/casino" className={buttonClasses({ size: 'lg', className: 'max-sm:flex-1 max-sm:px-3' })}>Play now <ArrowRight size={18} /></Link>
        <Link href="/wallet?tab=deposit" className={buttonClasses({ variant: 'secondary', size: 'lg', className: 'max-sm:flex-1 max-sm:px-3' })}>Get test funds</Link>
      </div>
    </>
  );
}

/** Wide search field under the hero. It opens the same search as the top bar. */
export function SearchBar() {
  return (
    <button type="button" onClick={openSearch} className="flex h-13 w-full items-center gap-3 rounded-input bg-raised px-4 text-left text-[15px] text-ink-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] transition-colors hover:bg-overlay hover:text-ink-2">
      <Search size={19} />Search your game
    </button>
  );
}

/** Games opened in this browser, latest first. */
export function PlayedRail() {
  const games = useRecent();
  return games.length > 0 && <GameRail art="heads" title="Continue playing" href={shelfHref('recent')} games={games} />;
}

interface Promotion { code: string; name: string; kind: 'no_deposit' | 'deposit_match'; matchPct: number | null; amountUsd: number; wageringMultiple: number }

function Banner({ href, art, tint, title, children }: { href: string; art: ArtName; tint: string; title: string; children: ReactNode }) {
  return (
    <Link href={href} className={`group relative isolate flex min-h-44 flex-col justify-center overflow-hidden rounded-card bg-gradient-to-br p-5 pr-[42%] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3)] md:p-6 md:pr-[42%] ${tint}`}>
      <span className="sunburst absolute right-[-14%] top-1/2 -z-10 size-[420px] -translate-y-1/2 text-white/10" aria-hidden />
      <Art name={art} className="absolute -right-6 top-1/2 -z-10 size-56 max-w-none -translate-y-1/2 drop-shadow-[0_16px_18px_rgb(0_0_0/0.35)] transition-transform duration-500 ease-[var(--ease-out-soft)] group-hover:-rotate-6 group-hover:scale-110" />
      <span className="font-display text-[22px] font-black leading-[1.05] tracking-[-0.04em] [text-shadow:0_2px_0_rgb(0_0_0/0.2)] xl:text-[26px]">{title}</span>
      <span className="mt-2.5 text-sm font-medium text-white/90">{children}</span>
    </Link>
  );
}

/** Banners for the promotions that are running now, straight from the API, plus the VIP club. */
export function PromoStrip() {
  const [promos, setPromos] = useState<Promotion[]>([]);
  useEffect(() => { api<Promotion[]>('/v1/promotions').then(setPromos).catch(() => undefined); }, []);
  return (
    <section className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3 lg:max-xl:[&>*:last-child]:col-span-2" aria-label="Promotions">
      {promos.slice(0, 2).map((p, i) => (
        <Banner key={p.code} href="/promotions" art={i === 0 ? 'gift' : 'coinflip'} tint={i === 0 ? 'from-[#2f7bff] to-[#1a2fc0]' : 'from-[#ff9a2e] to-[#e8410f]'}
          title={p.kind === 'deposit_match' ? `${p.matchPct}% match up to $${p.amountUsd}` : `$${p.amountUsd} to start with`}>
          Code <b className="rounded-md bg-black/25 px-1.5 py-0.5 font-mono text-[13px]">{p.code}</b>
          <span className="mt-2 block text-xs text-white/80">{p.wageringMultiple}× wagering, sandbox funds</span>
        </Banner>
      ))}
      <Banner href="/rewards" art="crown" tint="from-[#8b5cff] to-[#4317b8]" title="VIP club from bet one">
        Rakeback, weekly cashback and a reward at every level.
      </Banner>
    </section>
  );
}
