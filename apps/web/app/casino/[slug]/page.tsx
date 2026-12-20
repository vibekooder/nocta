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
import { GAMES } from '@/lib/nav';

const SCREENS = {
  dice: DiceGame, crash: CrashGame, mines: MinesGame, plinko: PlinkoGame, limbo: LimboGame,
  blackjack: BlackjackGame, roulette: RouletteGame, coinflip: CoinflipGame, baccarat: BaccaratGame,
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
