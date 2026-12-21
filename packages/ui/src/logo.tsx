import { useId } from 'react';
import { cn } from './cn';

/** Raika mark: a faceted, extruded face of a white cat with ginger patches and amber eyes. */
export function RaikaMark({ size = 30, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={Math.round((size * 68) / 64)} viewBox="0 0 64 68" className={cn('shrink-0', className)} aria-hidden>
      <defs>
    <linearGradient id={`i${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd23a"/><stop offset="1" stopColor="#ff7a00"/></linearGradient>
    <linearGradient id={`o${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffa340"/><stop offset="1" stopColor="#f06800"/></linearGradient>
  </defs>
      <path d="M32 17 L40 19 L55 8 L56 30 L59 42 L50 56 L32 64 L14 56 L5 42 L8 30 L9 8 L24 19 Z" fill="#5a2300"/>
  <path d="M32 15.5 L40 17.5 L55 6 L56 28.5 L59 40.5 L50 54.5 L32 62.5 L14 54.5 L5 40.5 L8 28.5 L9 6 L24 17.5 Z" fill="#a84300"/>
  <g transform="translate(0 0)" strokeLinejoin="round">
    <polygon points="9,4 24,15 18,28 8,26" fill={`url(#o${id})`}/>
    <polygon points="24,15 32,13 32,30 18,28" fill="#ff9a33"/>
    <polygon points="32,13 40,15 46,28 32,30" fill="#ffffff"/>
    <polygon points="55,4 40,15 46,28 56,26" fill="#e6e9f3"/>
    <polygon points="55,4 47.5,9.5 50,13 55.6,15" fill="#e06200"/>
    <polygon points="8,26 18,28 20,40 5,38" fill="#ffffff"/>
    <polygon points="56,26 46,28 44,40 59,38" fill="#d9deeb"/>
    <polygon points="18,28 32,30 46,28 44,40 32,44 20,40" fill="#f6f7fc"/>
    <polygon points="5,38 20,40 32,44 32,60 14,52" fill="#eceef6"/>
    <polygon points="59,38 44,40 32,44 32,60 50,52" fill="#ccd2e2"/>
    <polygon points="12,9 21.5,16 14.5,22.5" fill="#9e4100"/>
    <polygon points="52,9 42.5,16 49.5,22.5" fill="#e7a990"/>
    <polygon points="52,9 47,12.7 49.5,22.5" fill="#d48c74"/>
  </g>
  <g>
    <path d="M13.5 31 Q22 27.5 28.5 34.5 Q19.5 38 13.5 31Z" fill={`url(#i${id})`} stroke="#0b0d1f" strokeWidth="1.3" strokeLinejoin="miter"/>
    <path d="M50.5 31 Q42 27.5 35.5 34.5 Q44.5 38 50.5 31Z" fill={`url(#i${id})`} stroke="#0b0d1f" strokeWidth="1.3" strokeLinejoin="miter"/>
    <path d="M22 29.6 Q23.4 33 22 36.4 Q20.6 33 22 29.6Z" fill="#0b0d1f"/>
    <path d="M42 29.6 Q43.4 33 42 36.4 Q40.6 33 42 29.6Z" fill="#0b0d1f"/>
    <circle cx="23.6" cy="31.4" r="0.9" fill="#fff"/>
    <circle cx="43.6" cy="31.4" r="0.9" fill="#fff"/>
  </g>
  <polygon points="28.6,40.6 35.4,40.6 32,44.8" fill="#ff5a6a"/>
  <polygon points="28.6,40.6 32,40.6 32,44.8" fill="#ff7d89"/>
  <path d="M32 44.8 V47 M32 47 L28.8 49 M32 47 L35.2 49" stroke="#0b0d1f" strokeWidth="1.1" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  <g stroke="#9aa2bd" strokeWidth="0.8" strokeLinecap="round">
    <path d="M22 43 L11 41.8 M22 45 L12 47"/>
    <path d="M42 43 L53 41.8 M42 45 L52 47"/>
  </g>

    </svg>
  );
}

export function RaikaLogo({ className, size = 30 }: { className?: string; size?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <RaikaMark size={size} />
      <span className="font-display text-[19px] font-extrabold lowercase leading-none tracking-[-0.04em] text-ink">
        raika<span className="text-accent">.vip</span>
      </span>
    </span>
  );
}
