import { useId } from 'react';
import { cn } from './cn';

/** Raika mark: a round, friendly ginger-and-white tabby face with a white blaze and big amber eyes. */
export function RaikaMark({ size = 30, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={cn('shrink-0', className)} aria-hidden>
      <defs>
    <clipPath id={`h${id}`}><path d="M4.6 13.2 L5.6 3.4 Q5.8 2.4 6.7 2.9 L12.6 7.4 Q16 6.4 19.4 7.4 L25.3 2.9 Q26.2 2.4 26.4 3.4 L27.4 13.2 Q29.2 16.4 28.6 20 Q27.2 28.6 16 28.6 Q4.8 28.6 3.4 20 Q2.8 16.4 4.6 13.2Z"/></clipPath>
    <radialGradient id={`w${id}`} cx="0.45" cy="0.55" r="0.65"><stop offset="0.55" stopColor="#ffffff"/><stop offset="1" stopColor="#d8dcea"/></radialGradient>
    <linearGradient id={`g${id}`} x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor="#ffb860"/><stop offset="1" stopColor="#ec7f22"/></linearGradient>
    <radialGradient id={`e${id}`} cx="0.5" cy="0.35" r="0.7"><stop offset="0" stopColor="#ffd25a"/><stop offset="1" stopColor="#d98613"/></radialGradient>
  </defs>
  <path transform="translate(0 1.4)" d="M4.6 13.2 L5.6 3.4 Q5.8 2.4 6.7 2.9 L12.6 7.4 Q16 6.4 19.4 7.4 L25.3 2.9 Q26.2 2.4 26.4 3.4 L27.4 13.2 Q29.2 16.4 28.6 20 Q27.2 28.6 16 28.6 Q4.8 28.6 3.4 20 Q2.8 16.4 4.6 13.2Z" fill="#a8480c"/>
  <g clipPath={`url(#h${id})`}>
    <rect width="32" height="32" fill={`url(#w${id})`}/>
    <path d="M0 0 H32 V17.5 Q27.5 13.4 22.5 15.2 Q19 16.4 16 16 Q13 16.4 9.5 15.2 Q4.5 13.4 0 17.5Z" fill={`url(#g${id})`}/>
    <path d="M14.9 6 Q16 5.5 17.1 6 L18.3 15.6 Q16 19.8 13.7 15.6Z" fill="#ffffff"/>
    <g stroke="#c45d0e" strokeWidth="1.05" strokeLinecap="round" fill="none">
      <path d="M11.4 8.6 Q12.3 10.4 11.9 12.4"/>
      <path d="M8.9 10.2 Q9.8 11.8 9.4 13.6"/>
      <path d="M20.6 8.6 Q19.7 10.4 20.1 12.4"/>
      <path d="M23.1 10.2 Q22.2 11.8 22.6 13.6"/>
      <path d="M3.6 16.6 Q5 16.8 6 17.6"/>
      <path d="M28.4 16.6 Q27 16.8 26 17.6"/>
    </g>
    <ellipse cx="10" cy="6.5" rx="4.5" ry="2" fill="#fff" opacity="0.22" transform="rotate(-20 10 6.5)"/>
  </g>
  <path d="M7 5.3 L11.2 8.6 L7.7 11Z" fill="#ffb1ab" stroke="#ffb1ab" strokeWidth="0.6" strokeLinejoin="round"/>
  <path d="M25 5.3 L20.8 8.6 L24.3 11Z" fill="#f29e98" stroke="#f29e98" strokeWidth="0.6" strokeLinejoin="round"/>
  <g stroke="#2a1205" strokeWidth="0.7">
    <ellipse cx="11.1" cy="18" rx="2.7" ry="2.9" fill={`url(#e${id})`}/>
    <ellipse cx="20.9" cy="18" rx="2.7" ry="2.9" fill={`url(#e${id})`}/>
  </g>
  <ellipse cx="11.3" cy="18.3" rx="1.05" ry="2" fill="#1a0a02"/>
  <ellipse cx="20.7" cy="18.3" rx="1.05" ry="2" fill="#1a0a02"/>
  <circle cx="12.2" cy="16.9" r="0.85" fill="#fff"/>
  <circle cx="21.8" cy="16.9" r="0.85" fill="#fff"/>
  <circle cx="10.4" cy="19.5" r="0.35" fill="#fff" opacity="0.8"/>
  <circle cx="20" cy="19.5" r="0.35" fill="#fff" opacity="0.8"/>
  <ellipse cx="7.4" cy="22.2" rx="1.7" ry="0.9" fill="#ff8fa0" opacity="0.35"/>
  <ellipse cx="24.6" cy="22.2" rx="1.7" ry="0.9" fill="#ff8fa0" opacity="0.35"/>
  <path d="M14.6 21.3 Q16 20.6 17.4 21.3 Q16.7 22.9 16 23 Q15.3 22.9 14.6 21.3Z" fill="#ff8a9c"/>
  <path d="M16 23 V23.7 M16 23.7 Q14.9 24.9 13.8 24.1 M16 23.7 Q17.1 24.9 18.2 24.1" stroke="#5a2e2e" strokeWidth="0.6" fill="none" strokeLinecap="round"/>
  <g stroke="#ffffff" strokeWidth="0.4" strokeLinecap="round" opacity="0.9">
    <path d="M12 22.6 L1 21.4 M12 23.6 L1.6 25"/>
    <path d="M20 22.6 L31 21.4 M20 23.6 L30.4 25"/>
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
