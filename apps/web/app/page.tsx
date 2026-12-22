import { RaikaLogo } from '@nocta/ui';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { CrashLive } from '@/components/crash-live';
import { CatHero } from '@/components/cat-hero';
import { Art, GAME_THEME } from '@/components/game-art';
import { GameCard } from '@/components/game-card';
import { GameRail } from '@/components/game-rail';
import { HeroCopy, PromoStrip } from '@/components/home-client';
import { LiveBets, LiveTotals, WinsTicker } from '@/components/live-feed';
import { HeroFilm } from '@/components/hero-film';
import { VaultDoors } from '@/components/vault-doors';
import { VipClub } from '@/components/vip-card';
import { Tapes } from '@/components/tapes';
import { GAMES } from '@/lib/nav';

const tagged = (tag: string) => GAMES.filter((g) => GAME_THEME[g.slug]?.tag === tag);
const SLOT_GAMES = tagged('Slot');
const ORIGINALS = tagged('Original');
const TABLES = tagged('Table');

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

export default async function HomePage() {
  const seen = (await cookies()).has('raika_vault');
  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-8 md:gap-10">
      {!seen && <VaultDoors />}
      <section className="group/hero @container relative isolate overflow-clip rounded-modal bg-[#120840] shadow-[0_0_0_2px_#e8a020,0_0_0_5px_#4a2106,0_0_0_7px_#ffd66e,0_40px_80px_-40px_rgb(255_160_40/0.6)]">
        <HeroFilm className="absolute inset-0 -z-20 size-full lg:left-[24%] lg:w-[96%]" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(14_7_48/0.92)_0%,rgb(20_9_66/0.72)_42%,transparent_72%)] lg:bg-[linear-gradient(90deg,#120840_24%,rgb(18_8_64/0.86)_44%,rgb(18_8_64/0.15)_68%,transparent)]" aria-hidden />
        <div className="absolute inset-0 -z-10 overflow-hidden bg-[#ff1f6d] opacity-0 transition-opacity duration-300 group-data-[lasers=on]/hero:opacity-100" aria-hidden>
          <span className="absolute left-1/2 top-1/2 size-[1900px] -translate-x-1/2 -translate-y-1/2"><span className="block size-full animate-[spin_9s_linear_infinite] [background:repeating-conic-gradient(#ff2f6e_0_15deg,#ff8a1f_0_30deg,#ffd23f_0_45deg,#19c98a_0_60deg,#3d7bff_0_75deg,#9a3dff_0_90deg)]" /></span>
          <span className="absolute inset-0 bg-gradient-to-r from-[#1a1266]/85 to-[#1a1266]/10" />
        </div>
        <div className="px-5 pb-[290px] pt-7 sm:px-8 lg:flex lg:min-h-[540px] lg:max-w-[58%] lg:flex-col lg:justify-center lg:py-12 lg:pl-10 lg:pr-0 xl:pl-12">
          <HeroCopy>
            <h1 className="text-chunk font-display text-[34px] [--chunk:#170a52] font-black leading-[0.98] tracking-[-0.05em] lg:text-[42px] @min-[1080px]:text-[52px] @min-[1280px]:text-[64px]">
              Nine lives.<br /><span className="text-gold">{GAMES.length} games.</span><br />Zero guesswork.
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/85 md:mt-5 md:text-base">
              Outcomes you can verify and VIP rewards from the first bet. Demo funds only in this build.
            </p>
          </HeroCopy>
        </div>
        <CatHero className="absolute bottom-0 right-1/2 size-[280px] translate-x-1/2 lg:right-[6%] lg:size-[310px] lg:translate-x-0 lg:@min-[1080px]:right-[5%] lg:@min-[1080px]:size-[440px] lg:@min-[1280px]:size-[500px]">
          <Art name="dice" eager className="absolute -left-[24%] bottom-[2%] w-[38%] animate-float lg:@max-[1080px]:hidden drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
          <Art name="gem" eager className="absolute -right-[8%] top-0 w-[28%] animate-float [animation-delay:-5s] drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
          <Art name="chip" eager className="absolute -right-[10%] bottom-[8%] w-[30%] animate-float [animation-delay:-1.5s] drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
        </CatHero>
      </section>

      <Tapes />

      <WinsTicker />

      <GameRail art="market" title="Slots" count={SLOT_GAMES.length} item="auto-cols-[78%] sm:auto-cols-[46%] lg:auto-cols-[calc((100%-2rem)/3)]">
        {SLOT_GAMES.map((g) => <GameCard key={g.slug} wide slug={g.slug} name={g.name} blurb={g.blurb} />)}
      </GameRail>

      <GameRail art="dice" title="Originals" count={ORIGINALS.length + 1} rows={2} item="auto-cols-[42%] sm:auto-cols-[30%] md:auto-cols-[170px] xl:auto-cols-[calc((100%-3rem)/4)]"
        lead={<CrashLive className="aspect-[5/4] md:max-lg:aspect-[2/1] lg:my-2 lg:aspect-auto lg:w-[32%] lg:shrink-0" />}>
        {ORIGINALS.map((g) => <GameCard key={g.slug} slug={g.slug} name={g.name} blurb={g.blurb} />)}
      </GameRail>

      <VipClub />

      <PromoStrip />

      <GameRail art="blackjack" title="Table games" count={TABLES.length} item="auto-cols-[78%] sm:auto-cols-[46%] lg:auto-cols-[calc((100%-2rem)/3)]">
        {TABLES.map((g) => <GameCard key={g.slug} wide slug={g.slug} name={g.name} blurb={g.blurb} />)}
      </GameRail>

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

      <footer className="@container relative isolate overflow-hidden rounded-card bg-raised p-6 md:p-8">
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
        <p className="text-gold -mb-[6cqw] mt-8 whitespace-nowrap text-center font-display text-[17.5cqw] font-black leading-none tracking-[-0.07em]" aria-hidden>raika.wtf</p>
      </footer>
    </div>
  );
}
