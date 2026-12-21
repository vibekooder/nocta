import { Play } from 'lucide-react';
import Link from 'next/link';
import { GAME_THEME, GameArt } from './game-art';

export function GameCard({ slug, name, blurb, rtp }: { slug: string; name: string; blurb: string; rtp?: number }) {
  const tag = GAME_THEME[slug]?.tag ?? 'Original';
  return (
    <Link href={`/casino/${slug}`} title={blurb}
      className="group relative block aspect-[4/5] overflow-hidden rounded-card border border-white/10 shadow-lift transition-transform duration-300 ease-[var(--ease-out-soft)] hover:-translate-y-1.5 focus-visible:-translate-y-1.5">
      <GameArt slug={slug} className="absolute inset-0 size-full transition-transform duration-500 group-hover:scale-[1.06]" />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
      <span className="absolute left-2.5 top-2.5 rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur">{tag}</span>
      {rtp !== undefined && <span className="absolute right-2.5 top-2.5 rounded-full bg-black/35 px-2 py-0.5 font-mono text-[10px] text-white backdrop-blur">RTP {rtp.toFixed(2)}%</span>}
      <div className="absolute inset-x-0 bottom-0 p-3">
        <h3 className="font-display text-base font-bold uppercase leading-none tracking-tight text-white md:text-lg">{name}</h3>
        <p className="mt-1 line-clamp-1 text-[11px] text-white/75">{blurb}</p>
      </div>
      <span className="absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition duration-200 group-hover:bg-black/25 group-hover:opacity-100">
        <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-ink shadow-glow"><Play size={20} fill="currentColor" /></span>
      </span>
    </Link>
  );
}
