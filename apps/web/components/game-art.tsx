import type { ABYSS_SYMBOLS, EMBER_SYMBOLS, STORM_SYMBOLS } from '@nocta/fair';
import { cn } from '@nocta/ui';

/** Tile colours for each game. The artwork itself is original 3D rendered by tools/art into public/art. */
export const GAME_THEME: Record<string, { from: string; to: string; tag: string }> = {
  dice: { from: '#3d8bff', to: '#1637d8', tag: 'Original' },
  crash: { from: '#ff3d8f', to: '#7a17d6', tag: 'Live room' },
  mines: { from: '#ffc23d', to: '#f56a00', tag: 'Original' },
  plinko: { from: '#9be22d', to: '#0d8f5b', tag: 'Original' },
  limbo: { from: '#6f7bff', to: '#2a18a8', tag: 'Original' },
  blackjack: { from: '#1fd39a', to: '#04664f', tag: 'Table' },
  roulette: { from: '#b04dff', to: '#4511a8', tag: 'Table' },
  coinflip: { from: '#ff5d62', to: '#a80f45', tag: 'Original' },
  baccarat: { from: '#25d3e0', to: '#0a5c9c', tag: 'Table' },
  storm: { from: '#6d7dff', to: '#1b0c63', tag: 'Slot' },
  ember: { from: '#ff8a2b', to: '#5c0710', tag: 'Slot' },
  abyss: { from: '#19c9c0', to: '#0b1c6b', tag: 'Slot' },
  market: { from: '#5b6bff', to: '#1a0f6b', tag: 'Slot' },
  yarn: { from: '#ffd36b', to: '#e0457b', tag: 'Slot' },
  catwalk: { from: '#8f5bff', to: '#2b0f8a', tag: 'Slot' },
  keno: { from: '#38c6ff', to: '#1b45c4', tag: 'Original' },
  wheel: { from: '#ff7ab8', to: '#a5148c', tag: 'Original' },
  hilo: { from: '#ffb03d', to: '#d6470a', tag: 'Original' },
  towers: { from: '#c06bff', to: '#4b1aa8', tag: 'Original' },
  street: { from: '#62d98b', to: '#0c6b5c', tag: 'Original' },
  temple: { from: '#ffcf4d', to: '#b34a06', tag: 'Slot' },
  haul: { from: '#2fd0d6', to: '#083f86', tag: 'Slot' },
  ways: { from: '#7a78ff', to: '#26115e', tag: 'Slot' },
  triple: { from: '#ff6a5c', to: '#8f0f3a', tag: 'Slot' },
  race: { from: '#8be04a', to: '#1b7a3a', tag: 'Original' },
  crates: { from: '#ff9d4a', to: '#8a2f12', tag: 'Original' },
  balloon: { from: '#6fd6ff', to: '#2468d8', tag: 'Original' },
  alley: { from: '#c5d93a', to: '#3c6b12', tag: 'Original' },
  rps: { from: '#ff8fc4', to: '#8b2fc9', tag: 'Original' },
  cups: { from: '#36d9b0', to: '#0b5f7a', tag: 'Original' },
  gems: { from: '#e07bff', to: '#5a17b8', tag: 'Original' },
  scratch: { from: '#ffd84a', to: '#e06a00', tag: 'Original' },
  bigsix: { from: '#ff5f7e', to: '#7a1470', tag: 'Table' },
  poker: { from: '#4a8dff', to: '#141f8f', tag: 'Table' },
  sicbo: { from: '#ff5a4a', to: '#8c1020', tag: 'Table' },
  versus: { from: '#ffa24a', to: '#5b2bb5', tag: 'Table' },
};

export type ArtName = 'dice' | 'crash' | 'mines' | 'plinko' | 'limbo' | 'blackjack' | 'roulette' | 'coinflip' | 'baccarat'
  | 'market' | 'yarn' | 'catwalk' | 'keno' | 'wheel' | 'hilo' | 'towers' | 'street'
  | 'lemon' | 'milk' | 'can' | 'shell' | 'sushi' | 'fish' | 'crab' | 'bell' | 'lantern' | 'paw' | 'car'
  | 'temple' | 'haul' | 'ways' | 'triple' | 'race' | 'crates' | 'balloon' | 'alley' | 'rps' | 'cups' | 'gems' | 'scratch' | 'bigsix' | 'poker' | 'sicbo' | 'versus'
  | 'seven' | 'anchor' | 'chest' | 'coin' | 'key' | 'star' | 'mouse' | 'moon' | 'urn' | 'ankh' | 'scarab' | 'pyramid' | 'idol' | 'dog' | 'snake' | 'cup' | 'rock' | 'paper' | 'scissors' | 'crate' | 'balloonred'
  | 'storm' | 'ember' | 'abyss' | (typeof STORM_SYMBOLS)[number] | (typeof EMBER_SYMBOLS)[number] | (typeof ABYSS_SYMBOLS)[number]
  | `racer${number}` | `gem${number}`
  | 'yarn0' | 'yarn1' | 'yarn2' | 'yarn3' | 'yarn4' | 'yarn5'
  | 'cat' | 'cat-head' | 'cat-blink' | 'cat-paws' | 'cat-shades' | 'boss' | 'hoard' | 'vip1' | 'vip2' | 'vip3' | 'vip4' | 'vip5' | 'crown' | 'gift' | 'chip' | 'gem' | 'bomb' | 'rocket' | 'heads' | 'tails';

/** A decorative render from public/art. Size it with a class; the source is a transparent square. */
export function Art({ name, className, eager }: { name: ArtName; className?: string; eager?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/art/${name}.webp`} alt="" aria-hidden draggable={false} loading={eager ? 'eager' : 'lazy'} decoding="async" className={cn('pointer-events-none select-none object-contain', className)} />;
}

export function themeBackground(slug: string) {
  const t = GAME_THEME[slug] ?? GAME_THEME.dice!;
  return `radial-gradient(120% 90% at 50% 12%, ${t.from} 0%, ${t.to} 100%)`;
}

/** Small square game icon for menus, tables and tickers. */
export function GameThumb({ slug, className }: { slug: string; className?: string }) {
  return (
    <span className={cn('relative block shrink-0 overflow-hidden rounded-[8px]', className)} style={{ background: themeBackground(slug) }} aria-hidden>
      <Art name={slug as ArtName} className="absolute left-1/2 top-1/2 size-[135%] max-w-none -translate-x-1/2 -translate-y-1/2" />
    </span>
  );
}
