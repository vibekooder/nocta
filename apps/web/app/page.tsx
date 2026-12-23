import { RaikaLogo } from '@nocta/ui';
import { ArrowRight, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { CatHero } from '@/components/cat-hero';
import { CrashLive } from '@/components/crash-live';
import { Art } from '@/components/game-art';
import { ShelfRail } from '@/components/game-rail';
import { HeroFilm } from '@/components/hero-film';
import { HeroCopy, PlayedRail, PromoStrip, SearchBar } from '@/components/home-client';
import { LiveBets, LiveTotals, WinsTicker } from '@/components/live-feed';
import { CompeteStrip } from '@/components/compete/strip';
import { VipClub } from '@/components/vip-card';
import { GAMES } from '@/lib/nav';
import { shelf, shelfHref } from '@/lib/shelves';

const DOORS = [
  { id: 'slots', line: 'Free spins, tumbles and sticky coins', tint: 'from-[#ff9d2e] to-[#d92c12]', art: ['haul', 'market'] },
  { id: 'originals', line: 'Crash, Mines, Plinko and more', tint: 'from-[#8b5cff] to-[#3512a8]', art: ['dice', 'crash'] },
] as const;

const FAQ = [
  ['What is Raika?', `An online casino with ${GAMES.length} games, all made in house. This build runs on sandbox test funds, so nothing you win or lose here has real value.`],
  ['How do I know a result is fair?', 'Each outcome comes from a server seed we commit to before you bet, your own client seed and a counter. Change your seeds on the Provably fair page and you can check every past round yourself.'],
  ['How do I get test funds?', 'Create an account, open the wallet and use the faucet. It only takes a moment.'],
  ['How does the VIP club work?', 'You start in Bronze with your first bet. Wagering moves you up through Silver, Gold, Platinum and Diamond, and each level raises your rakeback.'],
  ['Can I set limits?', 'Yes. Set deposit, loss, wager and session limits in Settings, take a break, or exclude yourself. The server enforces them.'],
] as const;

const FOOTER = [
  { title: 'Play', links: [['/casino', 'All games'], ['/races', 'Races & raffle'], ['/promotions', 'Promotions'], ['/rewards', 'VIP club'], ['/affiliate', 'Affiliate']] },
  { title: 'Trust', links: [['/fairness', 'Provably fair'], ['/responsible-gambling', 'Responsible gambling']] },
  { title: 'Support', links: [['/help', 'Help centre'], ['/terms', 'Terms'], ['/privacy', 'Privacy']] },
] as const;

export default function HomePage() {
  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-7 md:gap-9">
      <div className="@container">
      <div className="grid gap-3 @min-[1060px]:grid-cols-[minmax(0,1fr)_212px_212px]">
      <section className="group/hero @container relative isolate overflow-clip rounded-modal bg-[#120840] shadow-[0_0_0_2px_#e8a020,0_0_0_5px_#4a2106,0_0_0_7px_#ffd66e,0_40px_80px_-40px_rgb(255_160_40/0.6)] mb-1 @min-[1060px]:mb-0 @min-[1060px]:mr-2">
        <HeroFilm className="absolute inset-0 -z-20 size-full lg:left-[14%] lg:w-[100%]" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(14_7_48/0.92)_0%,rgb(20_9_66/0.72)_42%,transparent_72%)] lg:bg-[linear-gradient(90deg,#120840_24%,rgb(18_8_64/0.86)_44%,rgb(18_8_64/0.15)_68%,transparent)]" aria-hidden />
        <div className="absolute inset-0 -z-10 overflow-hidden bg-[#ff1f6d] opacity-0 transition-opacity duration-300 group-data-[lasers=on]/hero:opacity-100" aria-hidden>
          <span className="absolute left-1/2 top-1/2 size-[1900px] -translate-x-1/2 -translate-y-1/2"><span className="block size-full animate-[spin_9s_linear_infinite] [background:repeating-conic-gradient(#ff2f6e_0_15deg,#ff8a1f_0_30deg,#ffd23f_0_45deg,#19c98a_0_60deg,#3d7bff_0_75deg,#9a3dff_0_90deg)]" /></span>
          <span className="absolute inset-0 bg-gradient-to-r from-[#1a1266]/85 to-[#1a1266]/10" />
        </div>
        <div className="px-5 pb-[270px] pt-7 sm:px-8 lg:flex lg:min-h-[400px] lg:max-w-[58%] lg:flex-col lg:justify-center lg:py-9 lg:pl-9 lg:pr-0">
          <HeroCopy>
            <h1 className="text-chunk font-display text-[34px] [--chunk:#170a52] font-black leading-[0.98] tracking-[-0.05em] lg:text-[38px] @min-[760px]:text-[46px]">
              Nine lives.<br /><span className="text-gold">{GAMES.length} games.</span><br />Zero guesswork.
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/85 lg:max-w-[330px] md:mt-5 md:text-base">
              Outcomes you can verify and VIP rewards from the first bet. Demo funds only in this build.
            </p>
          </HeroCopy>
        </div>
        <CatHero className="absolute bottom-0 right-1/2 size-[270px] translate-x-1/2 lg:right-[3%] lg:size-[270px] lg:translate-x-0 lg:@min-[760px]:size-[330px]">
          <Art name="dice" eager className="absolute -left-[24%] bottom-[2%] w-[38%] animate-float lg:@max-[900px]:hidden drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
          <Art name="gem" eager className="absolute -right-[8%] top-0 w-[28%] animate-float [animation-delay:-5s] drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
          <Art name="chip" eager className="absolute -right-[10%] bottom-[8%] w-[30%] animate-float [animation-delay:-1.5s] drop-shadow-[0_14px_16px_rgb(0_0_0/0.35)]" />
        </CatHero>
      </section>
      <div className="grid grid-cols-2 gap-3 @min-[1060px]:contents">
        {DOORS.map((d) => {
          const s = shelf(d.id);
          return (
            <Link key={d.id} href={shelfHref(d.id)} className={`group relative isolate flex min-h-[176px] flex-col justify-end overflow-hidden rounded-modal bg-gradient-to-br p-4 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.4)] transition-transform duration-300 ease-[var(--ease-out-soft)] hover:-translate-y-1 active:scale-[0.98] md:min-h-[210px] md:p-5 ${d.tint}`}>
              <span className="sunburst absolute left-1/2 top-[36%] -z-10 size-[520px] -translate-x-1/2 -translate-y-1/2 text-white/12" aria-hidden />
              <Art name={d.art[1]} eager className="absolute -right-[14%] -top-[8%] -z-10 w-[70%] rotate-12 opacity-90 transition-transform duration-500 ease-[var(--ease-out-soft)] group-hover:translate-x-2 group-hover:rotate-[20deg] @min-[640px]:@max-[1059px]:-right-[3%] @min-[640px]:@max-[1059px]:top-[2%] @min-[640px]:@max-[1059px]:w-[42%] @min-[1060px]:top-[2%] @min-[1060px]:w-[92%]" />
              <Art name={d.art[0]} eager className="absolute -left-[8%] -top-[4%] -z-10 w-[74%] drop-shadow-[0_18px_18px_rgb(0_0_0/0.4)] transition-transform duration-500 ease-[var(--ease-out-soft)] group-hover:-rotate-6 group-hover:scale-110 @min-[640px]:@max-[1059px]:left-[34%] @min-[640px]:@max-[1059px]:top-[4%] @min-[640px]:@max-[1059px]:w-[42%] @min-[1060px]:top-[18%] @min-[1060px]:w-[104%]" />
              <span className="absolute inset-x-0 bottom-0 -z-10 h-3/5 bg-gradient-to-t from-black/65 to-transparent" aria-hidden />
              <span className="flex items-center justify-between gap-2 font-display text-xl font-black tracking-[-0.04em] md:text-2xl">{s.label}<ArrowRight size={20} className="transition-transform group-hover:translate-x-1" /></span>
              <span className="mt-1 text-xs font-medium leading-snug text-white/85"><b>{s.games.length} games.</b> {d.line}</span>
            </Link>
          );
        })}
      </div>
      </div>
      </div>

      <SearchBar />
      <WinsTicker />
      <PlayedRail />
      <ShelfRail id="slots" />
      <CompeteStrip />
      <ShelfRail id="originals" title="Raika originals" without="crash" lead={<CrashLive className="aspect-[2/1] lg:my-1 lg:aspect-auto lg:w-[30%] lg:shrink-0" />} />
      <VipClub />
      <ShelfRail id="new" />
      <PromoStrip />
      <ShelfRail id="tables" />
      <LiveBets />

      <section className="grid items-start gap-5 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-[#2b1a8a] to-[#120a3c] p-6 lg:min-h-full">
          <h2 className="max-w-[60%] font-display text-2xl font-black leading-[1.05] tracking-[-0.04em] md:text-3xl">Good to know</h2>
          <p className="mt-3 max-w-[58%] text-sm leading-relaxed text-ink-2">Short answers about fairness, funds and limits.</p>
          <Link href="/help" className="mt-5 inline-flex h-10 items-center rounded-input bg-white/12 px-4 text-sm font-bold hover:bg-white/20">Help centre</Link>
          <Art name="boss" className="absolute -bottom-6 -right-6 size-52" />
        </div>
        <div className="flex flex-col gap-2">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group/faq rounded-card bg-raised open:bg-overlay">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 text-[15px] font-bold [&::-webkit-details-marker]:hidden">{q}<ChevronDown size={18} className="shrink-0 text-ink-3 transition-transform group-open/faq:rotate-180" /></summary>
              <p className="px-5 pb-5 text-sm leading-relaxed text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <LiveTotals />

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
