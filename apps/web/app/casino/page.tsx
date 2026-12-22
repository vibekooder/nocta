import type { Metadata } from 'next';
import { Art } from '@/components/game-art';
import { GAMES } from '@/lib/nav';
import { Lobby } from './lobby';

export const metadata: Metadata = { title: 'Casino' };

export default function CasinoPage() {
  return (
    <div className="mx-auto max-w-[1320px]">
      <div className="relative isolate overflow-hidden rounded-modal bg-gradient-to-r from-[#1a1266] to-[#5a22c8] px-5 py-8 pr-[42%] md:px-10 md:py-10">
        <span className="sunburst absolute -right-32 top-1/2 -z-10 size-[620px] -translate-y-1/2 text-white/10" aria-hidden />
        <Art name="market" eager className="absolute -right-6 top-1/2 -z-10 size-52 max-w-none -translate-y-1/2 md:right-52 md:size-64" />
        <Art name="roulette" eager className="absolute right-0 top-1/2 -z-10 hidden size-72 max-w-none -translate-y-1/2 md:block" />
        <h1 className="font-display text-3xl font-black tracking-[-0.04em] md:text-5xl">Casino</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-white/85">{GAMES.length} Raika games, all made in house and played with sandbox test funds. Every outcome can be checked on the Provably fair page.</p>
      </div>
      <Lobby />
    </div>
  );
}
