import type { ReactNode } from 'react';

/** Original tile artwork for each Raika game: a two-tone gradient and a bold vector motif. */
export const GAME_THEME: Record<string, { from: string; to: string; tag: string }> = {
  dice: { from: '#2a7bff', to: '#14e0ff', tag: 'Original' },
  crash: { from: '#ff3f7a', to: '#ff9b3f', tag: 'Live room' },
  mines: { from: '#13b37a', to: '#b8ff3a', tag: 'Original' },
  plinko: { from: '#7a5cff', to: '#ff3fb4', tag: 'Original' },
  limbo: { from: '#ff8a1f', to: '#ffd23f', tag: 'Original' },
  blackjack: { from: '#0e7a5a', to: '#14c48d', tag: 'Table' },
  roulette: { from: '#d8193f', to: '#ff6a3d', tag: 'Table' },
  coinflip: { from: '#ffb800', to: '#ff7a00', tag: 'Original' },
  baccarat: { from: '#5a2bff', to: '#2bb5ff', tag: 'Table' },
};

const W = '#fff';
const INK = 'rgba(7,8,23,0.85)';

const ART: Record<string, ReactNode> = {
  dice: (
    <g>
      <g transform="rotate(-14 70 92)">
        <rect x="34" y="56" width="72" height="72" rx="16" fill={W} />
        {[[52, 74], [88, 74], [70, 92], [52, 110], [88, 110]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="7" fill={INK} />)}
      </g>
      <g transform="rotate(18 128 64)">
        <rect x="100" y="36" width="56" height="56" rx="13" fill={W} opacity="0.92" />
        {[[114, 50], [142, 78]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="6" fill={INK} />)}
      </g>
    </g>
  ),
  crash: (
    <g>
      <path d="M22 140 C 70 136, 110 110, 150 40" stroke={W} strokeWidth="9" fill="none" strokeLinecap="round" />
      <path d="M22 140 C 70 136, 110 110, 150 40 L150 150 L22 150Z" fill={W} opacity="0.18" />
      <g transform="translate(150 40) rotate(35)">
        <path d="M0 -22 C 9 -12, 10 6, 7 14 L-7 14 C -10 6, -9 -12, 0 -22Z" fill={W} />
        <circle cx="0" cy="-4" r="4" fill={INK} />
        <path d="M-5 16 L0 30 L5 16Z" fill="#ffe14d" />
      </g>
    </g>
  ),
  mines: (
    <g>
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}${c}`} x={38 + c * 36} y={38 + r * 36} width="30" height="30" rx="8" fill={W} opacity={r === 1 && c === 1 ? 0 : 0.22} />
      )))}
      <path d="M92 70 L114 70 L124 84 L103 112 L82 84Z" fill={W} />
      <path d="M82 84 L124 84 M92 70 L103 112 L114 70" stroke={INK} strokeWidth="2.5" fill="none" opacity="0.35" />
      <circle cx="140" cy="132" r="15" fill={INK} />
      <path d="M148 118 l6 -8" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <circle cx="156" cy="108" r="3.5" fill="#ffe14d" />
    </g>
  ),
  plinko: (
    <g>
      {[0, 1, 2, 3, 4].map((r) => Array.from({ length: r + 3 }, (_, i) => (
        <circle key={`${r}-${i}`} cx={90 - (r + 2) * 12 + i * 24} cy={42 + r * 22} r="4" fill={W} opacity="0.75" />
      )))}
      <circle cx="102" cy="76" r="10" fill="#ff8a1f" />
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={26 + i * 22} y="146" width="18" height="12" rx="3" fill={W} opacity={i === 2 || i === 3 ? 0.4 : 0.85} />)}
    </g>
  ),
  limbo: (
    <g>
      <circle cx="90" cy="92" r="56" fill="none" stroke={W} strokeWidth="8" opacity="0.35" />
      <circle cx="90" cy="92" r="36" fill="none" stroke={W} strokeWidth="8" opacity="0.6" />
      <circle cx="90" cy="92" r="14" fill={W} />
      <path d="M90 92 L150 32" stroke={INK} strokeWidth="6" strokeLinecap="round" />
      <path d="M138 30 L156 26 L152 44Z" fill={INK} />
    </g>
  ),
  blackjack: (
    <g>
      <g transform="rotate(-12 70 96)">
        <rect x="36" y="46" width="66" height="92" rx="10" fill={W} />
        <text x="46" y="72" fontSize="22" fontWeight="800" fill={INK} fontFamily="Unbounded Variable, sans-serif">A</text>
        <path d="M69 92 c-10 10 -14 16 -8 22 c4 4 8 0 8 0 c0 0 4 4 8 0 c6 -6 2 -12 -8 -22z" fill={INK} />
      </g>
      <g transform="rotate(10 120 92)">
        <rect x="88" y="44" width="66" height="92" rx="10" fill={W} opacity="0.95" />
        <text x="98" y="70" fontSize="22" fontWeight="800" fill="#d8193f" fontFamily="Unbounded Variable, sans-serif">K</text>
        <path d="M121 116 c-14 -10 -14 -22 -5 -24 c3 -1 5 2 5 2 c0 0 2 -3 5 -2 c9 2 9 14 -5 24z" fill="#d8193f" />
      </g>
    </g>
  ),
  roulette: (
    <g>
      <circle cx="90" cy="92" r="62" fill={W} opacity="0.2" />
      {Array.from({ length: 18 }, (_, i) => {
        const a1 = (i / 18) * Math.PI * 2; const a2 = ((i + 1) / 18) * Math.PI * 2;
        const p = (a: number, r: number) => `${(90 + Math.cos(a) * r).toFixed(1)} ${(92 + Math.sin(a) * r).toFixed(1)}`;
        return <path key={i} d={`M${p(a1, 26)} L${p(a1, 56)} A56 56 0 0 1 ${p(a2, 56)} L${p(a2, 26)} A26 26 0 0 0 ${p(a1, 26)}Z`} fill={i === 0 ? '#2fe3a2' : i % 2 ? INK : W} />;
      })}
      <circle cx="90" cy="92" r="20" fill={W} />
      <circle cx="122" cy="52" r="7" fill={W} stroke={INK} strokeWidth="2" />
    </g>
  ),
  coinflip: (
    <g>
      <ellipse cx="90" cy="96" rx="52" ry="52" fill="#fff2b0" />
      <ellipse cx="90" cy="92" rx="52" ry="52" fill={W} />
      <ellipse cx="90" cy="92" rx="38" ry="38" fill="none" stroke="#ffb800" strokeWidth="5" />
      <g fill="#ff7a00">
        <ellipse cx="90" cy="104" rx="16" ry="13" />
        <ellipse cx="70" cy="86" rx="6.5" ry="8.5" transform="rotate(-20 70 86)" />
        <ellipse cx="83" cy="75" rx="6.5" ry="9" />
        <ellipse cx="97" cy="75" rx="6.5" ry="9" />
        <ellipse cx="110" cy="86" rx="6.5" ry="8.5" transform="rotate(20 110 86)" />
      </g>
    </g>
  ),
  baccarat: (
    <g>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${44 + i * 10} ${120 - i * 9})`}>
          <ellipse cx="22" cy="10" rx="22" ry="9" fill={i === 2 ? '#ff8a1f' : W} />
          <rect x="0" y="0" width="44" height="10" fill={i === 2 ? '#d96a0a' : '#dfe3ff'} />
          <ellipse cx="22" cy="0" rx="22" ry="9" fill={i === 2 ? '#ff8a1f' : W} />
        </g>
      ))}
      <g transform="rotate(14 126 76)">
        <rect x="98" y="36" width="58" height="80" rx="9" fill={W} />
        <text x="107" y="60" fontSize="20" fontWeight="800" fill={INK} fontFamily="Unbounded Variable, sans-serif">9</text>
        <path d="M127 76 l12 14 l-12 14 l-12 -14z" fill={INK} />
      </g>
    </g>
  ),
};

export function GameArt({ slug, className }: { slug: string; className?: string }) {
  const t = GAME_THEME[slug] ?? GAME_THEME.dice!;
  return (
    <svg viewBox="0 0 180 180" className={className} aria-hidden preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`bg-${slug}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={t.from} />
          <stop offset="1" stopColor={t.to} />
        </linearGradient>
        <radialGradient id={`hl-${slug}`} cx="0.3" cy="0.2" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="180" height="180" fill={`url(#bg-${slug})`} />
      <rect width="180" height="180" fill={`url(#hl-${slug})`} />
      <g opacity="0.08">{Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${-40 + i * 30} 180 L${40 + i * 30} 0`} stroke="#fff" strokeWidth="10" />)}</g>
      {ART[slug]}
    </svg>
  );
}
