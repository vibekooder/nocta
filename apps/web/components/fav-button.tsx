'use client';

import { cn } from '@nocta/ui';
import { Star } from 'lucide-react';
import { sound } from '@/lib/sound';
import { toggleFavourite, useFavourites } from '@/lib/my-games';

/** Star that keeps a game on the Favourites shelf of this browser. */
export function FavButton({ slug, name, quiet, className }: { slug: string; name: string; quiet?: boolean; className?: string }) {
  const on = useFavourites().some((g) => g.slug === slug);
  return (
    <button type="button" aria-pressed={on} aria-label={`Favourite ${name}`} title={on ? 'Remove from favourites' : 'Add to favourites'}
      onClick={() => { if (!on) sound.coin(3); toggleFavourite(slug); }}
      className={cn('grid shrink-0 place-items-center transition', on ? 'text-[#ffd23f]' : cn('text-ink-2 hover:text-ink', quiet && 'opacity-0 focus-visible:opacity-100 group-hover/card:opacity-100'), className)}>
      <Star key={String(on)} size={18} fill={on ? 'currentColor' : 'none'} className={on ? 'animate-win' : undefined} />
    </button>
  );
}
