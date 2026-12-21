import { useId } from 'react';
import { cn } from './cn';

/** Raika mark: a faceted, extruded face of a ginger-and-white tabby with a white blaze and half-closed amber eyes. */
export function RaikaMark({ size = 30, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={Math.round((size * 68) / 64)} viewBox="0 0 64 68" className={cn('shrink-0', className)} aria-hidden>
      <defs>
    <linearGradient id={`i${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4c04a"/><stop offset="1" stopColor="#c47a18"/></linearGradient>
    <linearGradient id={`o${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffb35c"/><stop offset="1" stopColor="#ee8424"/></linearGradient>
  </defs>
      <path d="M32 17 L40 19 L55 8 L56 30 L59 42 L50 56 L32 64 L14 56 L5 42 L8 30 L9 8 L24 19 Z" fill="#4a1f05"/>
  <path d="M32 15.5 L40 17.5 L55 6 L56 28.5 L59 40.5 L50 54.5 L32 62.5 L14 54.5 L5 40.5 L8 28.5 L9 6 L24 17.5 Z" fill="#9a4a10"/>
  <polygon points="9,4 24,15 18,28 8,26" fill={`url(#o${id})`}/>
  <polygon points="55,4 40,15 46,28 56,26" fill="#e07a1e"/>
  <polygon points="12,9 21.5,16 14.5,22.5" fill="#f6a7a2"/>
  <polygon points="12,9 16,12 14.5,22.5" fill="#ffc4bd"/>
  <polygon points="52,9 42.5,16 49.5,22.5" fill="#e08c88"/>
  <polygon points="24,15 32,13 32,30 18,28" fill="#ffa748"/>
  <polygon points="32,13 40,15 46,28 32,30" fill="#f2892a"/>
  <polygon points="8,26 18,28 17,34 6.5,32" fill="#ffad55"/>
  <polygon points="56,26 46,28 47,34 57.5,32" fill="#e47e22"/>
  <polygon points="6.5,32 17,34 20,40 5,38" fill="#ffffff"/>
  <polygon points="57.5,32 47,34 44,40 59,38" fill="#d9deeb"/>
  <polygon points="18,28 32,30 46,28 44,40 32,44 20,40" fill="#f6f7fc"/>
  <polygon points="18,28 29,30 29.5,35.5 19.5,37.5 17,34" fill="#ffa748"/>
  <polygon points="46,28 35,30 34.5,35.5 44.5,37.5 47,34" fill="#ee8628"/>
  <polygon points="5,38 20,40 32,44 32,60 14,52" fill="#eceef6"/>
  <polygon points="59,38 44,40 32,44 32,60 50,52" fill="#ccd2e2"/>
  <polygon points="30.6,13.6 32,13.3 32,41 28.4,30.5" fill="#ffffff"/>
  <polygon points="33.4,13.6 32,13.3 32,41 35.6,30.5" fill="#e4e8f2"/>
  <g fill="#b9540e">
    <polygon points="25,16.2 28.6,15.4 27.4,23.5"/>
    <polygon points="20.6,19.6 24,18.6 22.6,25.6"/>
    <polygon points="39,16.2 35.4,15.4 36.6,23.5"/>
    <polygon points="43.4,19.6 40,18.6 41.4,25.6"/>
    <polygon points="7.4,30.4 16.6,32.8 8,32.6"/>
    <polygon points="56.6,30.4 47.4,32.8 56,32.6"/>
  </g>
  <path d="M14 31.6 L28.8 33.2 Q22.4 41.2 14 31.6Z" fill={`url(#i${id})`} stroke="#2a1205" strokeWidth="1.2" strokeLinejoin="miter"/>
  <path d="M50 31.6 L35.2 33.2 Q41.6 41.2 50 31.6Z" fill={`url(#i${id})`} stroke="#2a1205" strokeWidth="1.2" strokeLinejoin="miter"/>
  <path d="M13.6 31.4 L29.2 33" stroke="#2a1205" strokeWidth="2" strokeLinecap="round"/>
  <path d="M50.4 31.4 L34.8 33" stroke="#2a1205" strokeWidth="2" strokeLinecap="round"/>
  <path d="M22.4 33 Q23.7 35.4 22.4 37.8 Q21.1 35.4 22.4 33Z" fill="#1a0a02"/>
  <path d="M41.6 33 Q42.9 35.4 41.6 37.8 Q40.3 35.4 41.6 33Z" fill="#1a0a02"/>
  <circle cx="24.4" cy="34.6" r="0.8" fill="#fff"/>
  <circle cx="43.6" cy="34.6" r="0.8" fill="#fff"/>
  <polygon points="28.8,40.4 35.2,40.4 32,44.6" fill="#f07a90"/>
  <polygon points="28.8,40.4 32,40.4 32,44.6" fill="#ff9fb0"/>
  <path d="M32 44.6 V46.8 M32 46.8 L29 48.6 M32 46.8 L35 48.6" stroke="#6b3a3a" strokeWidth="1" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  <g stroke="#ffffff" strokeWidth="0.7" strokeLinecap="round" opacity="0.85">
    <path d="M24 44 L1 41 M24 46 L2 48.5"/>
    <path d="M40 44 L63 41 M40 46 L62 48.5"/>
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
