import type { Metadata } from 'next';
import { GAMES } from '@/lib/nav';
import { Lobby } from './lobby';
import { Showcase } from './showcase';

export const metadata: Metadata = { title: 'Casino' };

export default function CasinoPage() {
  return (
    <div className="mx-auto max-w-[1320px]">
      <Showcase />
      <h1 className="mt-8 font-display text-3xl font-black tracking-[-0.04em] md:text-4xl">Casino</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">{GAMES.length} Raika games, all made in house and played with sandbox test funds. Every outcome can be checked on the Provably fair page.</p>
      <Lobby />
    </div>
  );
}
