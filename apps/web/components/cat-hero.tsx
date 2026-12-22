'use client';

import { cn } from '@nocta/ui';
import { useEffect, useRef, useState } from 'react';
import { Art } from './game-art';

/** Pupil centres in percent of the square render, printed by tools/art/render.mjs. */
const EYES = [{ x: 30.11, y: 50.05 }, { x: 61.16, y: 49.47 }];

/** The Raika cat: head and pupils follow the pointer, and it blinks now and then. Decorative only. */
export function CatHero({ className }: { className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = root.current!;
    const to = { x: 0, y: 0 }; const cur = { x: 0, y: 0 };
    let raf = 0; let lastMove = 0;
    const step = () => {
      cur.x += (to.x - cur.x) * 0.12; cur.y += (to.y - cur.y) * 0.12;
      el.style.setProperty('--look-x', cur.x.toFixed(3)); el.style.setProperty('--look-y', cur.y.toFixed(3));
      raf = Math.abs(to.x - cur.x) + Math.abs(to.y - cur.y) > 0.004 ? requestAnimationFrame(step) : 0;
    };
    const look = (x: number, y: number) => { to.x = x; to.y = y; if (!raf) raf = requestAnimationFrame(step); };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      lastMove = Date.now();
      const b = el.getBoundingClientRect();
      if (b.bottom < 0) return;
      const dx = e.clientX - (b.left + b.width * 0.46); const dy = e.clientY - (b.top + b.height * 0.5);
      const d = Math.hypot(dx, dy) || 1; const k = Math.min(1, d / 320);
      look((dx / d) * k, (dy / d) * k);
    };
    window.addEventListener('pointermove', move, { passive: true });

    let shut: ReturnType<typeof setTimeout> | undefined; let next: ReturnType<typeof setTimeout>;
    const idle = () => {
      if (!document.hidden) {
        setBlink(true); shut = setTimeout(() => setBlink(false), 150);
        // Without a mouse nearby (or on touch), glance around by itself.
        if (Date.now() - lastMove > 4000) look(Math.random() * 1.6 - 0.8, Math.random() * 0.9 - 0.3);
      }
      next = setTimeout(idle, 2600 + Math.random() * 3200);
    };
    next = setTimeout(idle, 1800);
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); clearTimeout(shut); clearTimeout(next); };
  }, []);

  return (
    <div ref={root} className={cn('[perspective:900px]', className)} aria-hidden>
      <div className="absolute inset-0 origin-[46%_62%]"
        style={{ transform: 'translate(calc(var(--look-x, 0) * 2.2%), calc(var(--look-y, 0) * 1.6%)) rotateY(calc(var(--look-x, 0) * 13deg)) rotateX(calc(var(--look-y, 0) * -9deg)) rotateZ(calc(var(--look-x, 0) * 2deg))' }}>
        <Art name="cat-head" eager className={cn('absolute inset-0 size-full', blink && 'opacity-0')} />
        <Art name="cat-blink" eager className={cn('absolute inset-0 size-full', !blink && 'opacity-0')} />
        {!blink && EYES.map((e) => (
          <svg key={e.x} viewBox="-10 -14 20 28" className="absolute w-[9.4%] overflow-visible"
            style={{ left: `${e.x}%`, top: `${e.y}%`, transform: 'translate(calc(-50% + var(--look-x, 0) * 24%), calc(-50% + var(--look-y, 0) * 15%))' }}>
            <ellipse rx="9.4" ry="13.6" fill="#140700" />
            <ellipse cx="4" cy="-6.4" rx="4.3" ry="4.6" fill="#fff" />
            <circle cx="-4" cy="6.6" r="2" fill="#fff" opacity="0.9" />
          </svg>
        ))}
      </div>
      <Art name="cat-paws" eager className="absolute inset-0 size-full" />
    </div>
  );
}
