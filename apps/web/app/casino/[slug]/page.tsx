import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BaccaratGame } from '@/components/games/baccarat';
import { BlackjackGame } from '@/components/games/blackjack';
import { CoinflipGame } from '@/components/games/coinflip';
import { CrashGame } from '@/components/games/crash';
import { DiceGame } from '@/components/games/dice';
import { LimboGame } from '@/components/games/limbo';
import { MinesGame } from '@/components/games/mines';
import { PlinkoGame } from '@/components/games/plinko';
import { RouletteGame } from '@/components/games/roulette';
import { CatwalkGame } from '@/components/games/catwalk';
import { HiloGame, StreetGame, TowersGame } from '@/components/games/ladder';
import { KenoGame } from '@/components/games/keno';
import { MarketGame } from '@/components/games/market';
import { WheelGame } from '@/components/games/wheel';
import { YarnGame } from '@/components/games/yarn';
import { AlleyGame, BalloonGame, CupsGame, RpsGame } from '@/components/games/climbs';
import { HaulGame } from '@/components/games/haul';
import { PokerGame } from '@/components/games/poker';
import { BigSixGame, CratesGame, GemsGame, RaceGame, ScratchGame, SicBoGame, VersusGame } from '@/components/games/quick';
import { TempleGame } from '@/components/games/temple';
import { TripleGame } from '@/components/games/triple';
import { WaysGame } from '@/components/games/ways';
import { AbyssGame } from '@/components/games/abyss';
import { EmberGame } from '@/components/games/ember';
import { StormGame } from '@/components/games/storm';
import { GAMES } from '@/lib/nav';

const SCREENS = {
  storm: StormGame, ember: EmberGame, abyss: AbyssGame,
  dice: DiceGame, crash: CrashGame, mines: MinesGame, plinko: PlinkoGame, limbo: LimboGame,
  blackjack: BlackjackGame, roulette: RouletteGame, coinflip: CoinflipGame, baccarat: BaccaratGame,
  market: MarketGame, yarn: YarnGame, catwalk: CatwalkGame, keno: KenoGame, wheel: WheelGame, hilo: HiloGame, towers: TowersGame, street: StreetGame,
  temple: TempleGame, haul: HaulGame, ways: WaysGame, triple: TripleGame, race: RaceGame, crates: CratesGame, gems: GemsGame, scratch: ScratchGame, bigsix: BigSixGame, sicbo: SicBoGame, versus: VersusGame,
  balloon: BalloonGame, alley: AlleyGame, rps: RpsGame, cups: CupsGame, poker: PokerGame,
} as const;

export function generateStaticParams() {
  return GAMES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: GAMES.find((g) => g.slug === slug)?.name ?? 'Game' };
}

export default async function GameRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const Screen = SCREENS[slug as keyof typeof SCREENS];
  if (!Screen) notFound();
  return <Screen />;
}
