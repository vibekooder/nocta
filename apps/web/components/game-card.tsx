'use client';

import { cn } from '@nocta/ui';
import Link from 'next/link';
import type { PointerEvent } from 'react';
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
 * Poster tile for a game: flat colour field, oversized 3D object, name across the foot. It tilts towards the
 * mouse, with the object floating ahead of the field. `wide` is the landscape version used in rows.
 */
export function GameCard({ slug, name, blurb, rtp, wide, className }: { slug: string; name: string; blurb: string; rtp?: number; wide?: boolean; className?: string }) {
  return (
    <Link href={`/casino/${slug}`} title={blurb} onPointerMove={tilt} onPointerLeave={level}
      className={cn('group/card block rounded-card [perspective:700px]', wide ? 'aspect-[8/5]' : 'aspect-square sm:aspect-[4/5]', className)}>
      <span className="relative isolate block size-full overflow-hidden rounded-card shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_14px_30px_-18px_rgb(0_0_0/0.9)] transition-[transform,box-shadow] duration-300 ease-[var(--ease-out-soft)] group-hover/card:shadow-[inset_0_0_0_2px_rgb(255_255_255/0.55),0_26px_40px_-20px_rgb(0_0_0/0.95)] motion-safe:group-hover/card:[transform:translateY(-6px)_rotateX(calc(var(--py,0)*-9deg))_rotateY(calc(var(--px,0)*9deg))]"
        style={{ background: themeBackground(slug) }}>
        <span className={cn('sunburst absolute top-[40%] -z-10 aspect-square w-[190%] -translate-x-1/2 -translate-y-1/2 text-white/12', wide ? 'left-[70%]' : 'left-1/2')} aria-hidden />
        <span className={cn('absolute transition-transform duration-300 ease-[var(--ease-out-soft)] motion-safe:group-hover/card:[transform:translate(calc(var(--px,0)*10px),calc(var(--py,0)*10px))_scale(1.09)_rotate(-4deg)]',
          wide ? '-right-[5%] top-[46%] -mt-[30%] aspect-square w-[60%]' : 'left-[-9%] top-[41%] -mt-[59%] aspect-square w-[118%]')} aria-hidden>
          <Art name={slug as ArtName} className="size-full drop-shadow-[0_18px_18px_rgb(0_0_0/0.35)]" />
        </span>
        <span className={cn('absolute inset-0', wide ? 'bg-[linear-gradient(to_top,rgb(0_0_0/0.55),transparent_45%)]' : 'top-auto h-2/5 bg-gradient-to-t from-black/55 to-transparent')} aria-hidden />
        {/* Foil that shifts with the mouse, like a trading card. */}
        <span className="absolute inset-0 opacity-0 mix-blend-color-dodge transition-opacity duration-300 group-hover/card:opacity-60 [background:repeating-linear-gradient(calc(115deg+var(--px,0)*25deg),#ff2f6e_0%,#ffd23f_7%,#2fe3a2_14%,#3d8bff_21%,#b04dff_28%,#ff2f6e_35%)] [background-position:calc(var(--px,0)*60px)_calc(var(--py,0)*60px)] [background-size:220%_220%] [mask-image:radial-gradient(circle_at_calc(50%+var(--px,0)*50%)_calc(50%+var(--py,0)*50%),#000,transparent_65%)]" aria-hidden />
        {/* Light that slides across the tile once on hover. */}
        <span className="absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent opacity-0 motion-safe:group-hover/card:animate-sheen" aria-hidden />
        <span className={cn('absolute text-white', wide ? 'bottom-4 left-4 right-4 md:bottom-5 md:left-5' : 'inset-x-0 bottom-0 px-2 pb-3 text-center sm:pb-4')}>
          <span className={cn('block font-display font-black uppercase leading-none tracking-[-0.03em] [text-shadow:0_2px_0_rgb(0_0_0/0.3)]', wide ? 'max-w-[62%] text-lg md:text-xl' : 'text-[clamp(13px,1.2vw,18px)]')}>{name}</span>
          {rtp !== undefined && <span className="mt-1.5 block text-[11px] font-medium tabular text-white/80">RTP {rtp.toFixed(2)}%</span>}
        </span>
      </span>
    </Link>
  );
}
