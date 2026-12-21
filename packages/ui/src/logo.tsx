import { useId } from 'react';
import { cn } from './cn';

const HEAD = 'M4.6 13.2 L5.6 3.4 Q5.8 2.4 6.7 2.9 L12.6 7.4 Q16 6.4 19.4 7.4 L25.3 2.9 Q26.2 2.4 26.4 3.4 L27.4 13.2 Q29.2 16.4 28.6 20 Q27.2 28.6 16 28.6 Q4.8 28.6 3.4 20 Q2.8 16.4 4.6 13.2Z';

/** Raika mark: the face of a white cat with ginger patches. */
export function RaikaMark({ size = 30, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={cn('shrink-0', className)} aria-hidden>
      <defs><clipPath id={`h${id}`}><path d={HEAD} /></clipPath></defs>
      <g clipPath={`url(#h${id})`}>
        <rect width="32" height="32" fill="#ffffff" />
        <path d="M0 0 H17.5 Q16.4 9.5 11.5 12.6 Q7 15.2 0 15Z" fill="#ff8a1f" />
        <path d="M24 0 H32 V13 Q27.6 11.2 25.6 7.6Z" fill="#ff8a1f" />
        <path d="M14.6 6.8 Q16 9.4 16 12.4 Q16 9.4 17.4 6.8Z" fill="#ff8a1f" />
      </g>
      <path d="M7 5.2 L10.6 8.1 L7.6 10.4Z" fill="#c95a00" opacity="0.55" />
      <path d="M25 5.2 L21.4 8.1 L24.4 10.4Z" fill="#f3c9a6" />
      <g fill="#0b0d1f">
        <path d="M8.2 16.8 Q11 12.9 14 16.8 Q11 19.9 8.2 16.8Z" />
        <path d="M18 16.8 Q21 12.9 23.8 16.8 Q21 19.9 18 16.8Z" />
      </g>
      <circle cx="11.9" cy="15.9" r="0.85" fill="#fff" />
      <circle cx="21.7" cy="15.9" r="0.85" fill="#fff" />
      <path d="M14.6 20.6 H17.4 L16 22.2Z" fill="#ff6a5a" />
      <path d="M16 22.2 V23 M16 23 Q14.9 24.2 13.8 23.4 M16 23 Q17.1 24.2 18.2 23.4" stroke="#0b0d1f" strokeWidth="0.7" fill="none" strokeLinecap="round" />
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
