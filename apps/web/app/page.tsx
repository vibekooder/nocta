import { RaikaLogo } from '@nocta/ui';
import Link from 'next/link';
import { CrashLive } from '@/components/crash-live';
import { Art } from '@/components/game-art';
import { GameCard } from '@/components/game-card';
import { HeroCopy, PromoStrip } from '@/components/home-client';
import { LiveBets, LiveTotals, WinsTicker } from '@/components/live-feed';
import { GAMES, SLOTS } from '@/lib/nav';

const isSlot = (slug: string) => (SLOTS as readonly string[]).includes(slug);

const PILLARS = [
  { art: 'dice', href: '/fairness', title: 'Check every roll', body: 'Each outcome comes from a committed server seed, your client seed and a nonce. Verify any round yourself.' },
  { art: 'chip', href: '/wallet', title: 'Every coin accounted for', body: 'Balances come from a double-entry ledger that is only ever added to. You can trace each movement.' },
  { art: 'gem', href: '/settings/limits', title: 'Limits you control', body: 'Set deposit, loss, wager and session limits, take a break or self-exclude. The server enforces them.' },
] as const;

const FOOTER = [
  { title: 'Play', links: [['/casino', 'All games'], ['/promotions', 'Promotions'], ['/rewards', 'VIP club'], ['/affiliate', 'Affiliate']] },
  { title: 'Trust', links: [['/fairness', 'Provably fair'], ['/responsible-gambling', 'Responsible gambling']] },
  { title: 'Support', links: [['/help', 'Help centre'], ['/terms', 'Terms'], ['/privacy', 'Privacy']] },
] as const;

export default function HomePage() {
  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-8 md:gap-10">
      <section className="relative isolate overflow-hidden rounded-modal bg-[linear-gradient(105deg,#1a1266_0%,#3a1fb8_52%,#7a2bd6_100%)] shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]">
        <div className="absolute right-[-30%] top-1/2 -z-10 size-[760px] -translate-y-1/2 lg:right-[-4%] lg:size-[1100px]" aria-hidden>
          <div className="sunburst size-full animate-rays text-white/10" />
        </div>
        <div className="absolute right-[-10%] top-1/3 -z-10 size-[300px] rounded-full bg-accent/60 blur-[90px] lg:right-[12%] lg:size-[420px]" aria-hidden />
        <div className="px-5 pb-68 pt-8 sm:px-8 lg:flex lg:min-h-[440px] lg:max-w-[58%] lg:flex-col lg:justify-center lg:py-12 lg:pl-10 lg:pr-0 xl:pl-12">
          <HeroCopy>
            <h1 className="font-display text-[34px] font-black leading-[0.98] tracking-[-0.05em] sm:text-[46px] lg:text-[42px] xl:text-[58px] 2xl:text-[68px]">
              Nine lives.<br /><span className="text-accent">17 games.</span><br />Zero guesswork.
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-relaxed text-white/85 md:text-base">
              Raika originals with outcomes you can verify and VIP rewards from the first bet. Demo funds only in this build.
            </p>
          </HeroCopy>
        </div>
        <div className="pointer-events-none absolute bottom-0 right-1/2 size-[260px] translate-x-1/2 lg:right-[6%] lg:size-[310px] lg:translate-x-0 xl:right-[5%] xl:size-[430px]" aria-hidden>
          <Art name="cat" eager className="absolute inset-x-0 -bottom-[6%] w-full drop-shadow-[0_24px_40px_rgb(0_0_0/0.4)]" />
          <Art name="dice" eager className="absolute -left-[24%] bottom-[2%] w-[38%] animate-float lg:max-xl:hidden drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
          <Art name="heads" eager className="absolute -left-[12%] top-[8%] w-[24%] animate-float lg:max-[1400px]:hidden [animation-delay:-3s] drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
          <Art name="gem" eager className="absolute -right-[8%] top-0 w-[28%] animate-float [animation-delay:-5s] drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
          <Art name="chip" eager className="absolute -right-[10%] bottom-[8%] w-[30%] animate-float [animation-delay:-1.5s] drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
        </div>
      </section>

      <WinsTicker />

      <section>
        <h2 className="mb-4 font-display text-xl font-extrabold tracking-[-0.03em] md:text-2xl">Slots</h2>
        <div className="grid grid-cols-3 gap-3 md:gap-4">
          {GAMES.filter((g) => isSlot(g.slug)).map((g) => <GameCard key={g.slug} slug={g.slug} name={g.name} blurb={g.blurb} className="aspect-[3/4] sm:aspect-[8/5]" />)}
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-end justify-between">
          <h2 className="font-display text-xl font-extrabold tracking-[-0.03em] md:text-2xl">Raika originals</h2>
          <Link href="/casino" className="rounded-input bg-raised px-3.5 py-2 text-sm font-semibold text-ink-2 hover:bg-overlay hover:text-ink">View all</Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4 lg:grid-cols-6">
          <CrashLive className="col-span-2 aspect-[5/4] md:row-span-2 md:aspect-auto" />
          {GAMES.filter((g) => g.slug !== 'crash' && !isSlot(g.slug)).map((g) => <GameCard key={g.slug} slug={g.slug} name={g.name} blurb={g.blurb} />)}
        </div>
      </section>

      <PromoStrip />

      <LiveBets />

      <LiveTotals />

      <section className="grid gap-4 md:grid-cols-3">
        {PILLARS.map(({ art, href, title, body }) => (
          <Link key={title} href={href} className="group relative overflow-hidden rounded-card bg-raised p-5 pr-28 transition-colors hover:bg-overlay">
            <Art name={art} className="absolute -right-5 top-1/2 size-32 max-w-none -translate-y-1/2 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" />
            <h2 className="font-display text-base font-extrabold tracking-[-0.02em]">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{body}</p>
          </Link>
        ))}
      </section>

      <footer className="rounded-card bg-raised p-6 md:p-8">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <RaikaLogo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-2">18+ only. Gambling can be addictive; play responsibly. Raika does not accept real money in this build.</p>
          </div>
          {FOOTER.map((c) => (
            <div key={c.title}>
              <h2 className="text-sm font-bold">{c.title}</h2>
              <ul className="mt-3 flex flex-col gap-2.5 text-sm text-ink-2">{c.links.map(([href, label]) => <li key={href}><Link href={href} className="hover:text-ink">{label}</Link></li>)}</ul>
            </div>
          ))}
        </div>
      </footer>
    </div>
  );
}
