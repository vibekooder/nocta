import { RaikaMark } from '@nocta/ui';
import { Crown, LifeBuoy, ShieldCheck, Wallet, Zap } from 'lucide-react';
import Link from 'next/link';
import { GameCard } from '@/components/game-card';
import { HeroActions, PromoStrip } from '@/components/home-client';
import { LiveBets, WinsTicker } from '@/components/live-feed';
import { GAMES } from '@/lib/nav';

const PILLARS = [
  { icon: ShieldCheck, title: 'Provably fair', body: 'Every outcome comes from a committed server seed, your client seed and a nonce. Check any round yourself.' },
  { icon: Wallet, title: 'Ledger-backed balances', body: 'Balances come from a double-entry ledger that is only ever appended to. Every movement is traceable.' },
  { icon: LifeBuoy, title: 'Limits you control', body: 'Deposit, loss, wager and session limits, breaks and self-exclusion, enforced on the server.' },
];

export default function HomePage() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-10">
      <section className="relative isolate overflow-hidden rounded-modal border border-white/10 bg-[#120a06] px-6 py-12 md:px-12 md:py-16">
        <div className="absolute -right-32 -top-40 -z-10 size-[560px] animate-drift rounded-full bg-accent/35 blur-[120px]" aria-hidden />
        <div className="absolute -bottom-48 left-1/4 -z-10 size-[420px] animate-drift rounded-full bg-violet/25 blur-[110px] [animation-delay:-6s]" aria-hidden />
        <div className="absolute inset-0 -z-10 opacity-[0.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:22px_22px]" aria-hidden />
        <div className="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-accent">
              <Zap size={13} fill="currentColor" /> Sandbox season is live
            </span>
            <h1 className="mt-5 font-display text-[33px] font-black uppercase leading-[0.95] sm:text-[44px] tracking-[-0.04em] md:text-[68px]">
              Nine lives.<br /><span className="text-brand">Nine games.</span><br />Zero guesswork.
            </h1>
            <p className="mt-6 max-w-lg text-base text-ink-2 md:text-lg">
              Raika originals with outcomes you can verify, instant sandbox deposits, and VIP rewards from the first bet. Demo funds only in this build.
            </p>
            <HeroActions />
          </div>
          <div className="relative mx-auto hidden aspect-square w-full max-w-[380px] md:block" aria-hidden>
            <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle_at_50%_40%,#2a1a3f_0%,#0d0a1c_70%)] shadow-[0_0_0_2px_rgba(255,138,31,0.55),0_0_80px_10px_rgba(255,138,31,0.35)]" />
            <div className="absolute inset-[8%] rounded-full [background:conic-gradient(from_0deg,transparent,rgba(255,255,255,0.35),transparent_30%)] animate-[spin_9s_linear_infinite]" />
            <RaikaMark size={300} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)]" />
          </div>
        </div>
      </section>

      <WinsTicker />

      <section>
        <div className="mb-4 flex items-end justify-between">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight md:text-2xl">Raika originals</h2>
          <Link href="/casino" className="text-sm font-semibold text-accent hover:text-accent-strong">View all</Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5 xl:grid-cols-5">
          {GAMES.map((g) => <GameCard key={g.slug} slug={g.slug} name={g.name} blurb={g.blurb} />)}
          <Link href="/rewards" className="group relative flex aspect-[4/5] flex-col justify-between overflow-hidden rounded-card border border-accent/40 bg-gradient-to-br from-[#2a1406] to-[#120a06] p-4 shadow-lift transition-transform hover:-translate-y-1.5">
            <Crown size={30} className="text-accent" />
            <div>
              <div className="font-display text-lg font-black uppercase leading-none">VIP club</div>
              <p className="mt-1.5 text-xs text-ink-2">Rakeback, cashback and level-up rewards.</p>
            </div>
          </Link>
        </div>
      </section>

      <PromoStrip />

      <LiveBets />

      <section className="grid gap-4 md:grid-cols-3">
        {PILLARS.map(({ icon: Icon, title, body }) => (
          <div key={title} className="rounded-card border border-subtle bg-raised/70 p-5">
            <span className="grid size-10 place-items-center rounded-input bg-accent/12 text-accent"><Icon size={20} /></span>
            <h2 className="mt-4 font-display text-base font-bold uppercase tracking-tight">{title}</h2>
            <p className="mt-1.5 text-sm text-ink-2">{body}</p>
          </div>
        ))}
      </section>

      <footer className="flex flex-col gap-4 border-t border-subtle pt-6 text-xs text-ink-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <RaikaMark size={22} />
          <span>18+ only. Gambling can be addictive; play responsibly. Raika does not accept real money in this build.</span>
        </div>
        <div className="flex flex-wrap gap-4">
          <Link href="/responsible-gambling" className="hover:text-ink-2">Responsible gambling</Link>
          <Link href="/fairness" className="hover:text-ink-2">Provably fair</Link>
          <Link href="/help" className="hover:text-ink-2">Help</Link>
          <Link href="/terms" className="hover:text-ink-2">Terms</Link>
          <Link href="/privacy" className="hover:text-ink-2">Privacy</Link>
        </div>
      </footer>
    </div>
  );
}
