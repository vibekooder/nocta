'use client';

import { cn } from '@nocta/ui';
import { useEffect, useRef } from 'react';

/** The looping vault behind the home hero. Shows the still when motion or data should be saved, and rests off screen. */
export function HeroFilm({ className }: { className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current!;
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    v.muted = true; v.src = window.innerWidth < 768 ? '/art/vault-tall.mp4' : '/art/vault.mp4';
    const seen = new IntersectionObserver(([e]) => { if (e!.isIntersecting) void v.play().catch(() => undefined); else v.pause(); });
    seen.observe(v);
    return () => seen.disconnect();
  }, []);
  return <video ref={ref} poster="/art/vault.webp" muted loop playsInline preload="none" disablePictureInPicture tabIndex={-1} className={cn('pointer-events-none object-cover', className)} aria-hidden />;
}
