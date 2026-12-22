import { ABYSS_FREE_SPINS, ABYSS_PEARL, ABYSS_SIZE, ABYSS_SYMBOLS, type AbyssResult } from '@nocta/fair';
import { charge, swell, thunder } from './audio';
import { between, ease, EpicStage, mix, type Box, type Rgb, type StageSpec } from './stage';

const COLORS: Rgb[] = [[1, 0.5, 0.2], [1, 0.55, 0.85], [1, 0.3, 0.45], [0.7, 0.45, 1], [1, 0.85, 0.25], [0.2, 1, 0.8], [1, 0.7, 0.3], [0.9, 0.75, 1]];
export const ABYSS_IDLE = [0, 3, 1, 4, 2, 6, 5, 2, 2, 0, 1, 3, 4, 0, 5, 1, 6, 0, 2, 1, 3, 3, 4, 2, ABYSS_PEARL, 5, 0, 1, 1, 0, 5, 2, 3, 6, 4, 6, 2, 1, 0, 4, 3, 2, 0, 5, 3, 1, 2, 0, 6];
const spotTint = (v: number): Rgb => (v >= 32 ? [1, 0.35, 0.3] : v >= 8 ? [1, 0.45, 0.95] : v >= 2 ? [1, 0.75, 0.25] : [0.2, 0.85, 1]);

/** Abyss Eight: a crowned kraken holds the board and sweeps it with a tentacle. */
export class AbyssStage extends EpicStage {
  private spots: number[] = new Array<number>(ABYSS_SIZE ** 2).fill(0);
  private shown: number[] = [...this.spots];
  private king = { x: 0, y: 0, s: 1 };
  private anger = 0;
  private arm = { k: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, onHud: StageSpec['onHud']) { super(canvas, { backdrop: 'abyss', cols: ABYSS_SIZE, rows: ABYSS_SIZE, frame: 'abyss-frame', onHud, small: [...ABYSS_SYMBOLS, 'pearl', 'kraken-arm'], large: ['kraken-head'], color: (v) => COLORS[v]! }, ABYSS_IDLE); this.haze = 1.6; }
  protected place(w: number, h: number): Box {
    if (this.phone) { const b = Math.min(w - 44, h - 256), y = h - 126 - b; const s = Math.min(b * 0.86, y * 1.75); this.king = { x: w * 0.5, y: y - s * 0.17, s }; return { x: (w - b) / 2, y, w: b, h: b }; }
    const b = Math.min(h - 190, w * 0.66); this.king = { x: mix(b + 44, w, 0.55), y: h * 0.4, s: Math.min(460, (w - b) * 1.75) }; return { x: 48, y: (h - 110 - b) / 2 + 8, w: b, h: b };
  }
  protected picture(v: number) { return v === ABYSS_PEARL ? { art: 'pearl', scale: 1.08 } : { art: ABYSS_SYMBOLS[v]!, scale: 0.98 }; }

  protected ambient(dt: number) {
    const { w, h } = this.gl; if (Math.random() < dt * 9) this.emit('bubble', between(0, w), h + 10, { speed: [40, 130], angle: [-1.8, -1.35], size: [5, 20], life: [3, 7], drag: 0, tint: [0.7, 0.95, 1], alpha: 0.6, add: 0.6, behind: Math.random() < 0.75 });
    if (Math.random() < dt * 5) this.emit('glow', between(0, w), between(h * 0.1, h * 0.9), { speed: [4, 20], size: [3, 8], life: [2, 4], tint: this.mood > 0.5 ? [1, 0.5, 1] : [0.3, 1, 0.9], alpha: 0.7, behind: true });
  }
  /** A tentacle on a curve: thick at the root, thin at the tip. */
  private tentacle(p: readonly [number, number][], r0: number, r1: number, flip = 1, dark = 1) {
    const [a, b, c, d] = p as [[number, number], [number, number], [number, number], [number, number]]; const at = (k: number): [number, number] => { const q = 1 - k; const f = (n: 0 | 1) => q ** 3 * a[n] + 3 * q * q * k * b[n] + 3 * q * k * k * c[n] + k ** 3 * d[n]; return [f(0), f(1)]; }; let k = 0; let n = 0;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(d[0] - c[0], d[1] - c[1]);
    while (k <= 1 && n++ < 70) { const [x, y] = at(k), [x1, y1] = at(Math.min(1, k + 0.015)), [x0, y0] = at(Math.max(0, k - 0.015)); const size = mix(r0, r1, k); this.sprite('kraken-arm', x, y, size, size * flip, { rot: Math.atan2(y1 - y0, x1 - x0), tint: [dark, dark, dark] }); k += (size * 0.26) / long; }
  }
  protected drawBehind() {
    const { t, phone } = this; const { x, y, s } = this.king; const bob = Math.sin(t * 1.1) * s * 0.02; const b = this.board;
    this.sprite('glow', x, y, s * 1.9, s * 1.9, { add: 1, tint: this.mood > 0.5 ? [1, 0.3, 0.9] : [0.4, 0.3, 1], alpha: 0.5 + this.anger * 0.3 });
    for (const side of [-1, 1]) for (let i = 0; i < 2; i++) { const w = Math.sin(t * 1.2 + i * 1.7 + side); const reach = phone ? b.w * (0.5 + i * 0.03) : s * (0.62 + i * 0.12); this.tentacle([[x + side * s * 0.12, y + s * 0.16], [x + side * reach * 0.7, y + s * (0.3 - i * 0.16)], [x + side * reach * (1.15 + i * 0.12), y - s * (0.02 + i * 0.16) + w * 14], [x + side * reach * (0.92 + i * 0.12) + w * 12, y - s * (0.22 + i * 0.14) - w * 10]], s * 0.2, s * 0.05, side, 0.8); }
    const beat = 1 + Math.sin(t * 2.2) * 0.012 + this.anger * 0.07; this.sprite('kraken-head', x + (this.anger > 0.1 ? Math.sin(t * 50) * 2 * this.anger : 0), y + bob, s * beat, s * (2 - beat) * (1 + this.anger * 0.1), { rot: Math.sin(t * 0.8) * 0.04 });
    for (const e of [-1, 1]) this.sprite('glow', x + e * s * 0.108, y + bob + s * 0.028, s * 0.26, s * 0.2, { add: 1, tint: [1, 0.75, 0.2], alpha: 0.35 + 0.15 * Math.sin(t * 2.6) + this.anger * 0.6 });
  }
  protected drawUnder() { this.shown.forEach((v, i) => { if (v < 0.02) return; const [x, y] = this.center(i); const s = this.cell; const real = this.spots[i]!; const tint = spotTint(real); this.sprite('tile', x, y, s, s, { tint, add: 0.5, alpha: 0.7 * Math.min(1, v) }); if (real > 1) this.sprite('glow', x, y, s * 1.5, s * 1.5, { tint, add: 1, alpha: 0.35 + 0.1 * Math.sin(this.t * 3 + i) }); }); }
  protected drawFront() {
    const s = this.cell; this.spots.forEach((v, i) => { if (v < 2) return; const [x, y] = this.center(i); const pop = Math.max(0, this.shown[i]! - 1); this.write(`${v}×`, x, y + s * 0.3, Math.max(11, s * (v > 99 ? 0.25 : 0.29)), { color: v >= 32 ? '#ff8f7a' : '#ffd23f', scale: 1 + pop }); });
    const { t } = this; const b = this.board; const w = this.gl.w;
    // Two arms rest on the lower corners of the frame.
    for (const side of [-1, 1]) { const ex = side < 0 ? b.x : b.x + b.w; const q = Math.sin(t * 1.3 + side) * 8; const r = this.phone ? 34 : 62; this.tentacle([[ex + side * r * 2, b.y + b.h * 1.1], [ex + side * r * 0.9, b.y + b.h * 0.86], [ex + side * r * 0.2 + q, b.y + b.h * 0.72], [ex + side * r * 0.9 + q, b.y + b.h * 0.58 - q]], r * 1.5, r * 0.42, side); }
    if (this.arm.k > 0.01) { const { k, y } = this.arm; const reach = mix(w + 160, b.x - 30, Math.min(1, k)); this.tentacle([[w + 170, y + 130], [mix(w + 160, reach, 0.4), y + 120 * (1 - k)], [mix(w + 160, reach, 0.75), y - 90 * (1 - k) - 10], [reach, y + Math.sin(t * 9) * 6]], this.phone ? 120 : 200, this.phone ? 34 : 56, 1); }
  }

  private async sweep(symbol: number) {
    const hits = new Set(this.cells.flatMap((c, i) => (c.value === symbol ? [i] : []))); const { x, y, w, h } = this.board; this.arm.y = y + h * 0.5;
    if (!this.skipping) { swell(); await this.tween(360, (k) => { this.anger = k; }); this.cells.forEach((c, i) => { c.lit = hits.has(i) ? 1 : -1; }); await this.tween(260, (k) => { this.arm.k = k * 0.12; }); }
    let passed = w + x; await this.tween(560, (k) => { this.arm.k = 0.12 + 0.88 * k; const edge = mix(this.gl.w + 60, x - 60, k); hits.forEach((i) => { const c = this.cells[i]!; const [cx, cy] = this.center(i); if (cx < passed && cx >= edge) { this.emit('bubble', cx, cy, { count: 8, speed: [60, 320], size: [6, 18], life: [0.4, 1], gravity: -300, tint: COLORS[symbol]!, add: 0.6 }); } if (cx >= edge) { const far = (cx - edge) / w; c.x = -far * 3.4; c.y = -Math.sin(Math.min(1, far * 1.6) * Math.PI) * 0.7; c.rot = -far * 9; c.alpha = Math.max(0, 1 - far * 1.7); } }); passed = Math.min(passed, edge); }, ease.in);
    hits.forEach((i) => { this.cells[i]!.alpha = 0; }); if (!this.skipping) { thunder(); this.shake(14); this.wave(x + 20, y + h / 2, 1.2); this.light([0.3, 0.8, 1], 0.24); this.emit('bubble', x + 10, y + h / 2, { count: 30, speed: [80, 480], size: [6, 26], life: [0.5, 1.4], gravity: -260, tint: [0.7, 0.95, 1], add: 0.6, spread: h * 0.2 }); }
    this.dimOff(); void this.tween(420, (k) => { this.arm.k = 1 - k; this.anger = 1 - k; }, ease.inOut); return hits;
  }
  private async mark(next: readonly number[]) { const up = next.flatMap((v, i) => (v !== this.spots[i] ? [i] : [])); this.spots = [...next]; if (up.some((i) => next[i]! > 1) && !this.skipping) charge(Math.log2(Math.max(...up.map((i) => next[i]!))) * 3); await this.tween(300, (k) => up.forEach((i) => { this.shown[i] = next[i]! > 1 ? 1 + 0.6 * Math.sin(k * Math.PI) : k; }), ease.line); this.shown = next.map((v) => (v ? 1 : 0)); }
  private async clear() { if (this.spots.some(Boolean)) { await this.tween(200, (k) => { this.shown = this.spots.map((v) => (v ? 1 - k : 0)); }); this.spots = this.spots.map(() => 0); this.shown = [...this.spots]; } }

  async play(outcome: unknown, buy: boolean) {
    const { spins } = outcome as AbyssResult; let won = 0, played = 0; let total = buy ? ABYSS_FREE_SPINS : 0; await this.clear(); if (buy) await this.enter(total);
    for (const s of spins) {
      if (s.free) { played++; this.setHud({ free: { played, total } }); } await this.deal(s.steps[0]!.grid, { special: ABYSS_PEARL, need: 4 }); let shown = won;
      for (let i = 0; i < s.steps.length; i++) {
        const step = s.steps[i]!; const after = s.steps[i + 1]; let gone: Set<number>;
        if (step.wins.length) {
          gone = new Set(step.wins.flatMap((v) => v.cells)); await this.show(gone, 480);
          for (const v of step.wins) { const m = v.cells.map((c) => this.center(c)).reduce((a, p) => [a[0] + p[0] / v.cells.length, a[1] + p[1] / v.cells.length] as [number, number], [0, 0] as [number, number]); void this.float(`${v.pay / 100}×`, m[0], m[1], (this.phone ? 24 : 34) * (v.multiplier > 1 ? 1.35 : 1), v.multiplier > 1 ? '#ff9df0' : '#ffe27a'); if (v.multiplier >= 8) { this.shake(6); this.wave(m[0], m[1], 0.8); } }
          shown += step.wins.reduce((a, v) => a + v.pay, 0); this.setHud({ won: shown }); await this.burst(gone, 'bubble'); if (after) void this.mark(after.spots);
        } else if (step.swept !== null) gone = await this.sweep(step.swept); else break;
        if (!after) break; await this.refill(gone, after.grid);
      }
      won += s.total; this.setHud({ won });
      if (s.awarded) { await this.show(new Set(this.cells.flatMap((c, k) => (c.value === ABYSS_PEARL ? [k] : []))), 900); this.dimOff(); total += s.awarded; if (s.free) { this.setHud({ free: { played, total } }); await this.say(`+${s.awarded} free spins`, 'Deeper still', 1000); } else { await this.clear(); await this.enter(total); } }
      else if (!s.free && spins.length === 1) { await this.wait(120); } if (s.free) await this.wait(180);
    }
    if (played) { await this.say(`${won / 100}×`, 'Total win', 1500); await this.tween(900, (k) => { this.mood = 1 - k; }); }
  }
  private async enter(spins: number) { if (!this.skipping) { swell(); void this.tween(900, (k) => { this.anger = Math.sin(k * Math.PI); }, ease.line); } void this.tween(900, (k) => { this.mood = k; }); await this.say(`${spins} free spins`, 'Glowing cells stay lit'); }
}
