import { cn } from '@nocta/ui';
import Link from 'next/link';
import { Art, themeBackground, type ArtName } from './game-art';

/** Poster tile for a game: flat colour field, oversized 3D object, name set across the foot. */
export function GameCard({ slug, name, blurb, rtp, className }: { slug: string; name: string; blurb: string; rtp?: number; className?: string }) {
  return (
    <Link href={`/casino/${slug}`} title={blurb}
      className={cn('group relative isolate block aspect-square overflow-hidden rounded-card shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_14px_30px_-18px_rgb(0_0_0/0.9)] transition-transform duration-300 ease-[var(--ease-out-soft)] hover:-translate-y-1.5 focus-visible:-translate-y-1.5 sm:aspect-[4/5]', className)}
      style={{ background: themeBackground(slug) }}>
      <span className="sunburst absolute left-1/2 top-[40%] -z-10 size-[190%] -translate-x-1/2 -translate-y-1/2 text-white/12" aria-hidden />
      <Art name={slug as ArtName}
        className="absolute left-1/2 top-[41%] size-[118%] max-w-none -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_18px_18px_rgb(0_0_0/0.35)] transition-transform duration-500 ease-[var(--ease-out-soft)] group-hover:-rotate-6 group-hover:scale-110" />
      <span className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/55 to-transparent" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 px-2 pb-3 text-center text-white sm:pb-4">
        <span className="block font-display text-[clamp(14px,1.25vw,19px)] font-black uppercase leading-none tracking-[-0.03em] [text-shadow:0_2px_0_rgb(0_0_0/0.3)]">{name}</span>
        {rtp !== undefined && <span className="mt-1.5 block text-[11px] font-medium tabular text-white/80">RTP {rtp.toFixed(2)}%</span>}
      </span>
    </Link>
  );
}
