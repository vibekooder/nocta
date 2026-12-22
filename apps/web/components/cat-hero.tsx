'use client';

import { cn } from '@nocta/ui';
import { useEffect, useRef, useState } from 'react';
import { CoinFx, reducedMotion } from './coin-fx';
import { sound } from '@/lib/sound';
import { Art } from './game-art';

/** Pupil centres in percent of the square render, printed by tools/art/render.mjs. */
const EYES = [{ x: 30.11, y: 50.05 }, { x: 61.16, y: 49.47 }];
const SAYS = ['Poke me', 'Hey!', 'Do that again', 'Careful now', 'Last warning', 'Laser mode'];
const POKES = SAYS.length - 1;
const LASER_MS = 9000;

/**
 * The Raika cat in the home hero. Head and pupils follow the pointer and it blinks now and then. Every poke throws
 * coins; the fifth puts the shades on and fires lasers at the pointer. Fills the hero, which must be a `group/hero`.
 */
export function CatHero({ className, children }: { className?: string; children?: React.ReactNode }) {
  const root = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const eyes = useRef<(HTMLSpanElement | null)[]>([]);
  const fx = useRef<CoinFx | null>(null);
  const aim = useRef<{ x: number; y: number; at: number } | null>(null);
  const [blink, setBlink] = useState(false);
  const [pokes, setPokes] = useState(0);
  const lasers = pokes >= POKES;

  useEffect(() => {
    const f = new CoinFx(canvas.current!); fx.current = f;
    if (reducedMotion()) return () => f.destroy();
    const el = root.current!;
    const to = { x: 0, y: 0 }; const cur = { x: 0, y: 0 };
    let raf = 0;
    const step = () => {
      cur.x += (to.x - cur.x) * 0.12; cur.y += (to.y - cur.y) * 0.12;
      el.style.setProperty('--look-x', cur.x.toFixed(3)); el.style.setProperty('--look-y', cur.y.toFixed(3));
      raf = Math.abs(to.x - cur.x) + Math.abs(to.y - cur.y) > 0.004 ? requestAnimationFrame(step) : 0;
    };
    const look = (x: number, y: number) => { to.x = x; to.y = y; if (!raf) raf = requestAnimationFrame(step); };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      aim.current = { x: e.clientX, y: e.clientY, at: Date.now() };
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
        if (Date.now() - (aim.current?.at ?? 0) > 4000) look(Math.random() * 1.6 - 0.8, Math.random() * 0.9 - 0.3);
      }
      next = setTimeout(idle, 2600 + Math.random() * 3200);
    };
    next = setTimeout(idle, 1800);
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); clearTimeout(shut); clearTimeout(next); f.destroy(); };
  }, []);

  useEffect(() => {
    if (!lasers) return;
    const hero = root.current!.closest('section')!; const f = fx.current!; const c = canvas.current!;
    hero.dataset.lasers = 'on'; sound.laser();
    const t0 = performance.now();
    if (!reducedMotion()) {
      f.fountain(56);
      f.onFrame = (ctx, t) => {
        const box = c.getBoundingClientRect(); const age = t - t0;
        if (age < 450) return true; // The shades land first.
        const fresh = aim.current && Date.now() - aim.current.at < 2500;
        const x = fresh ? aim.current!.x - box.left : box.width * (0.35 + 0.33 * Math.sin(age / 520));
        const y = fresh ? aim.current!.y - box.top : box.height * (0.55 + 0.35 * Math.cos(age / 370));
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        for (const e of eyes.current) {
          if (!e) continue;
          const b = e.getBoundingClientRect(); const ex = b.left + b.width / 2 - box.left, ey = b.top + b.height / 2 - box.top;
          for (const [w, color] of [[22, 'rgba(255,30,90,.22)'], [11, 'rgba(255,60,120,.6)'], [4, '#fff']] as const) { ctx.strokeStyle = color; ctx.lineWidth = w * (0.85 + 0.15 * Math.sin(t / 18)); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(x, y); ctx.stroke(); }
        }
        const r = 58 + 14 * Math.sin(t / 40); const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, '#fff'); g.addColorStop(0.25, 'rgba(255,170,60,.9)'); g.addColorStop(1, 'rgba(255,40,100,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
        if (Math.random() < 0.22) f.pop(x, y, 2, 420);
        return true;
      };
      f.start();
    }
    const off = setTimeout(() => setPokes(0), LASER_MS);
    return () => { clearTimeout(off); f.onFrame = undefined; delete hero.dataset.lasers; };
  }, [lasers]);

  const poke = () => {
    if (lasers) return;
    setPokes((n) => n + 1);
    if (pokes < POKES - 1) sound.coin(pokes);
    if (reducedMotion()) return;
    setBlink(true); setTimeout(() => setBlink(false), 220);
    const b = root.current!.getBoundingClientRect(), c = canvas.current!.getBoundingClientRect();
    fx.current?.pop(b.left + b.width * 0.46 - c.left, b.top + b.height * 0.3 - c.top, 12 + pokes * 6, 620 + pokes * 70);
  };

  return (
    <>
      <div className={className}>
        {children}
        <button ref={root} type="button" onClick={poke} aria-label="Poke the Raika cat" className="absolute inset-x-0 -bottom-[6%] aspect-square w-full cursor-pointer rounded-full drop-shadow-[0_24px_40px_rgb(0_0_0/0.4)] [perspective:900px]">
          <span key={pokes} className={cn('absolute inset-0', pokes > 0 && !lasers && 'animate-squish')}>
            <span className="absolute inset-0 origin-[46%_62%]"
              style={{ transform: 'translate(calc(var(--look-x, 0) * 2.2%), calc(var(--look-y, 0) * 1.6%)) rotateY(calc(var(--look-x, 0) * 13deg)) rotateX(calc(var(--look-y, 0) * -9deg)) rotateZ(calc(var(--look-x, 0) * 2deg))' }}>
              <Art name="cat-head" eager className="absolute inset-0 size-full" />
              {EYES.map((e, i) => (
                <span key={e.x} ref={(n) => { eyes.current[i] = n; }} className="absolute size-0" style={{ left: `${e.x}%`, top: `${e.y}%` }} />
              ))}
              {EYES.map((e) => (
                <svg key={e.x} viewBox="-10 -14 20 28" className="absolute w-[9.4%] overflow-visible"
                  style={{ left: `${e.x}%`, top: `${e.y}%`, transform: 'translate(calc(-50% + var(--look-x, 0) * 24%), calc(-50% + var(--look-y, 0) * 15%))' }}>
                  <ellipse rx="9.4" ry="13.6" fill="#140700" />
                  <ellipse cx="4" cy="-6.4" rx="4.3" ry="4.6" fill="#fff" />
                  <circle cx="-4" cy="6.6" r="2" fill="#fff" opacity="0.9" />
                </svg>
              ))}
              {/* On top of the open eyes, so a slow first decode never leaves a gap. */}
              <Art name="cat-blink" eager className={cn('absolute inset-0 size-full', !blink && 'opacity-0')} />
              {lasers && <Art name="cat-shades" eager className="absolute inset-0 size-full animate-shades" />}
            </span>
          </span>
          <Art name="cat-paws" eager className="absolute inset-0 size-full" />
        </button>
        <span key={`say${pokes}`} aria-hidden className="absolute -left-[4%] top-[5%] animate-win whitespace-nowrap rounded-full rounded-br-[4px] bg-white px-3.5 py-1.5 font-display text-xs font-extrabold tracking-[-0.02em] text-[#2a1684] shadow-lg lg:text-sm">{SAYS[Math.min(pokes, POKES)]}</span>
      </div>
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 z-10 size-full" aria-hidden />
    </>
  );
}
