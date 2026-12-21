import type { Metadata } from 'next';
import { Lobby } from './lobby';

export const metadata: Metadata = { title: 'Casino' };

export default function CasinoPage() {
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="font-display text-3xl font-black uppercase tracking-tight md:text-4xl">Casino</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">
        Nine Raika originals, played with sandbox test funds. Every outcome is computed on the server from your seed pair and can be checked on the Provably fair page.
      </p>
      <Lobby />
    </div>
  );
}
