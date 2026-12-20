import type { Metadata } from 'next';
import { GameCard } from '@/components/game-card';
import { GAMES } from '@/lib/nav';

export const metadata: Metadata = { title: 'Casino' };

export default function CasinoPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Casino</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">
        Nine Nocta originals, played with sandbox test funds. Every outcome is computed on the server from your seed pair and can be checked on the Provably fair page.
      </p>
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {GAMES.map((g) => <GameCard key={g.slug} slug={g.slug} name={g.name} blurb={g.blurb} />)}
      </div>
    </div>
  );
}
