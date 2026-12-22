'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import type { PointerEvent } from 'react';
import { FavButton } from './fav-button';
import { Art, themeBackground, type ArtName } from './game-art';

function tilt(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget; const b = el.getBoundingClientRect();
  el.style.setProperty('--px', (((e.clientX - b.left) / b.width) * 2 - 1).toFixed(3));
  el.style.setProperty('--py', (((e.clientY - b.top) / b.height) * 2 - 1).toFixed(3));
}
function level(e: PointerEvent<HTMLElement>) {
  e.currentTarget.style.setProperty('--px', '0'); e.currentTarget.style.setProperty('--py', '0');
}

/**
 * Portrait poster for a game: flat colour field, oversized 3D object, name across the foot. It tilts towards the
 * mouse, with the object floating ahead of the field. Sized by its parent; the lettering follows its width.
 */
export function GameCard({ slug, name, blurb, rtp, className }: { slug: string; name: string; blurb: string; rtp?: number; className?: string }) {
  return (
    <div className={cn('group/card @container relative', className)} onPointerMove={tilt} onPointerLeave={level}>
      <Link href={`/casino/${slug}`} title={blurb} className="block aspect-[3/4] rounded-[14px] [perspective:700px]">
        <span className="relative isolate block size-full overflow-hidden rounded-[14px] shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_14px_26px_-18px_rgb(0_0_0/0.9)] transition-[transform,box-shadow] duration-300 ease-[var(--ease-out-soft)] group-hover/card:shadow-[inset_0_0_0_2px_rgb(255_255_255/0.55),0_26px_40px_-20px_rgb(0_0_0/0.95)] group-active/card:scale-[0.96] motion-safe:group-hover/card:[transform:translateY(-6px)_rotateX(calc(var(--py,0)*-9deg))_rotateY(calc(var(--px,0)*9deg))]"
          style={{ background: themeBackground(slug) }}>
          <span className="sunburst absolute left-1/2 top-[40%] -z-10 aspect-square w-[190%] -translate-x-1/2 -translate-y-1/2 text-white/12" aria-hidden />
          <span className="absolute left-[-9%] top-[40%] -mt-[59%] aspect-square w-[118%] transition-transform duration-300 ease-[var(--ease-out-soft)] motion-safe:group-hover/card:[transform:translate(calc(var(--px,0)*10px),calc(var(--py,0)*10px))_scale(1.09)_rotate(-4deg)]" aria-hidden>
            <Art name={slug as ArtName} className="size-full drop-shadow-[0_18px_18px_rgb(0_0_0/0.35)]" />
          </span>
          <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/65 to-transparent" aria-hidden />
          {/* Foil that shifts with the mouse, like a trading card. */}
          <span className="absolute inset-0 opacity-0 mix-blend-color-dodge transition-opacity duration-300 group-hover/card:opacity-60 [background:repeating-linear-gradient(calc(115deg+var(--px,0)*25deg),#ff2f6e_0%,#ffd23f_7%,#2fe3a2_14%,#3d8bff_21%,#b04dff_28%,#ff2f6e_35%)] [background-position:calc(var(--px,0)*60px)_calc(var(--py,0)*60px)] [background-size:220%_220%] [mask-image:radial-gradient(circle_at_calc(50%+var(--px,0)*50%)_calc(50%+var(--py,0)*50%),#000,transparent_65%)]" aria-hidden />
          {/* Light that slides across the tile once on hover. */}
          <span className="absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent opacity-0 motion-safe:group-hover/card:animate-sheen" aria-hidden />
          <span className="absolute inset-x-0 bottom-0 px-[5cqw] pb-[7cqw] text-center text-white">
            <span className="block font-display text-[clamp(11px,10.4cqw,22px)] font-black uppercase leading-none tracking-[-0.04em] [text-shadow:0_2px_0_rgb(0_0_0/0.35)]">{name}</span>
            <span className="mt-[4cqw] block text-[clamp(9px,6cqw,11px)] font-semibold tabular text-white/75">{rtp === undefined ? 'Raika' : `RTP ${rtp.toFixed(2)}%`}</span>
          </span>
        </span>
      </Link>
      <FavButton slug={slug} name={name} quiet className="absolute right-1.5 top-1.5 z-10 size-8 rounded-full bg-black/45 max-md:hidden" />
    </div>
  );
}

export const POSTER_ROW = 'auto-cols-[31%] sm:auto-cols-[22%] md:auto-cols-[calc((100%-3rem)/5)] xl:auto-cols-[calc((100%-4.5rem)/7)]';
export const POSTER_GRID = 'grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:gap-3 xl:grid-cols-7';
