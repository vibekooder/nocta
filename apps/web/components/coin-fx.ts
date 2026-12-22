/** Coins and confetti drawn on one canvas. Runs only while something is in the air. */
interface Bit { x: number; y: number; vx: number; vy: number; r: number; spin: number; vs: number; coin: number; color: string }

const COLORS = ['#ff8a1f', '#ffd23f', '#2fe3a2', '#ffffff', '#8b5cff', '#ff4fa3'];
const GRAVITY = 1500;
const between = (a: number, b: number) => a + Math.random() * (b - a);

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class CoinFx {
  private ctx: CanvasRenderingContext2D | null;
  private bits: Bit[] = [];
  private raf = 0;
  private last = 0;
  private coins: HTMLImageElement[];
  /** Extra drawing under the coins. Return true to keep the loop running. */
  onFrame?: (ctx: CanvasRenderingContext2D, t: number) => boolean;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    this.coins = ['heads', 'tails'].map((n) => { const i = new Image(); i.src = `/art/${n}.webp`; return i; });
  }

  private add(x: number, y: number, vx: number, vy: number, coin: boolean, scale = 1) {
    this.bits.push({ x, y, vx, vy, r: (coin ? between(17, 30) : between(9, 16)) * scale, spin: between(0, 6), vs: between(4, 13), coin: coin ? (Math.random() * 2) | 0 : -1, color: COLORS[(Math.random() * COLORS.length) | 0]! });
  }

  /** Two fountains from the lower corners. */
  fountain(count = 64) {
    const { clientWidth: w, clientHeight: h } = this.canvas; const up = Math.sqrt(2 * GRAVITY * h);
    for (let i = 0; i < count; i++) { const left = i % 2 === 0; this.add(left ? w * 0.08 : w * 0.92, h + 20, (left ? 1 : -1) * w * between(0.15, 0.9), -up * between(0.55, 1), i % 5 < 2); }
    this.start();
  }

  /** Everything flies out from one point. */
  pop(x: number, y: number, count = 16, power = 700) {
    for (let i = 0; i < count; i++) { const a = between(-Math.PI * 0.95, -Math.PI * 0.05), v = power * between(0.45, 1); this.add(x, y, Math.cos(a) * v, Math.sin(a) * v, i % 4 !== 0, 0.9); }
    this.start();
  }

  /** Falls from above, spread over the full width. */
  rain(count = 120, scale = 1.3) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    for (let i = 0; i < count; i++) this.add(between(0, w), -between(40, h * 1.6), between(-60, 60), between(150, 420), i % 3 !== 0, scale);
    this.start();
  }

  start() {
    const c = this.canvas; const dpr = Math.min(2, window.devicePixelRatio);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  }

  private frame = (t: number) => {
    const ctx = this.ctx; if (!ctx) return;
    const dt = Math.min(0.04, Math.max(0, t - this.last) / 1000); this.last = t;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    const more = this.onFrame?.(ctx, t) ?? false;
    this.bits = this.bits.filter((b) => b.y < h + 80);
    for (const b of this.bits) {
      b.vy += GRAVITY * dt * (b.vy > 900 ? 0 : 1); b.vx *= 1 - 0.7 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += b.vs * dt;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.spin * 0.35); ctx.scale(Math.cos(b.spin), 1);
      const img = this.coins[b.coin];
      if (img?.complete && img.naturalWidth) ctx.drawImage(img, -b.r, -b.r, b.r * 2, b.r * 2);
      else { ctx.fillStyle = b.color; ctx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2); }
      ctx.restore();
    }
    if (this.bits.length || more) this.raf = requestAnimationFrame(this.frame);
    else { this.raf = 0; ctx.clearRect(0, 0, w, h); }
  };

  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; this.bits = []; this.onFrame = undefined; }
}
