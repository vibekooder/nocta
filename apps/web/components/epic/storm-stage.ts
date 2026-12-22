import { STORM_COLS, STORM_EYE, STORM_FREE_SPINS, STORM_ORB, STORM_ROWS, STORM_SYMBOLS, type StormResult } from '@nocta/fair';
import { charge, thunder } from './audio';
import { between, ease, EpicStage, mix, type Box, type Cell, type Rgb, type StageSpec } from './stage';

const ORBS: { from: number; art: string; tint: Rgb }[] = [{ from: 50, art: 'orb-3', tint: [1, 0.3, 0.25] }, { from: 10, art: 'orb-2', tint: [0.8, 0.4, 1] }, { from: 4, art: 'orb-1', tint: [0.3, 0.65, 1] }, { from: 0, art: 'orb-0', tint: [0.3, 1, 0.6] }];
const orb = (v: number) => ORBS.find((o) => v - STORM_ORB >= o.from)!;
const COLORS: Rgb[] = [[0.2, 1, 0.5], [0.25, 0.65, 1], [0.75, 0.35, 1], [1, 0.4, 0.25], [1, 0.92, 0.75], [0.3, 0.5, 1], [0.65, 0.85, 1], [0.45, 0.6, 1]];
export const STORM_IDLE = [0, 4, 7, 1, 2, 3, 6, 0, 5, 1, STORM_ORB + 25, 2, 6, 7, 3, 5, 1, STORM_EYE, 0, 4, 7, 3, 2, 6, STORM_ORB + 8, 1, 5, 0, 4, 2];

/** Stormclaw: the cat stands in the clouds and throws lightning at the board. */
export class StormStage extends EpicStage {
  private swing = 0;
  private charge = 0;
  private bump = 0;
  private body = { x: 0, y: 0, s: 1 };
  private next = 3;

  constructor(canvas: HTMLCanvasElement, onHud: StageSpec['onHud']) {
    super(canvas, { backdrop: 'storm', cols: STORM_COLS, rows: STORM_ROWS, frame: 'storm-frame', onHud, small: [...STORM_SYMBOLS, 'storm-eye', 'orb-0', 'orb-1', 'orb-2', 'orb-3'], large: ['storm-body', 'storm-head', 'storm-arm', 'isle-0', 'isle-1'],
      color: (v) => (v > STORM_ORB ? orb(v).tint : v === STORM_EYE ? [1, 0.8, 0.2] : COLORS[v]!) }, STORM_IDLE);
  }
  protected place(w: number, h: number): Box {
    if (this.phone) { const bw = Math.min(w - 44, ((h - 270) * 6) / 5), bh = (bw * 5) / 6, y = h - 126 - bh; const s = Math.min(bw * 0.9, y * 1.42); this.body = { x: w * 0.54, y: y + s * 0.12, s }; return { x: (w - bw) / 2, y, w: bw, h: bh }; }
    const bw = Math.min(w * 0.62, ((h - 210) * 6) / 5), bh = (bw * 5) / 6; const s = Math.min(h * 0.84, (w - bw) * 1.7); this.body = { x: mix(bw + 40, w, 0.53), y: h * 0.52 + s * 0.4, s }; return { x: 40, y: Math.max(56, (h - 120 - bh) / 2 + 8), w: bw, h: bh };
  }
  protected picture(v: number) { return v > STORM_ORB ? { art: orb(v).art, scale: 1.04 } : v === STORM_EYE ? { art: 'storm-eye', scale: 1.08 } : { art: STORM_SYMBOLS[v]! }; }
  protected drawCell = (c: Cell, _i: number, x: number, y: number, size: number) => {
    if (c.value <= STORM_ORB) return; const v = c.value - STORM_ORB; this.sprite('glow', x, y, size * 1.5, size * 1.5, { add: 1, tint: orb(c.value).tint, alpha: 0.3 + 0.15 * Math.sin(this.t * 4 + x) }); this.write(`${v}×`, x, y, Math.max(13, this.cell * (v > 99 ? 0.27 : 0.33)), { scale: c.size });
  };

  protected ambient(dt: number) {
    if (Math.random() < dt * 14) this.emit('beam', between(0, this.gl.w), -20, { speed: [900, 1200], angle: [1.75, 1.8], size: [2, 3], life: [0.5, 0.8], drag: 0, alpha: 0.25, behind: true });
    this.next -= dt; if (this.next < 0) { this.next = between(3.5, 8); this.focus = [between(0.1, 0.9), between(0.55, 0.9)]; this.skyFlash = between(0.4, 0.9); }
    const [hx, hy] = this.spear(); if (Math.random() < dt * 16) this.emit('star', hx, hy, { speed: [20, 90], size: [6, 16], life: [0.2, 0.5], tint: [0.5, 0.9, 1], spread: this.body.s * 0.06, behind: true });
  }
  private spear(): [number, number] { const { x, y, s } = this.body; return [x - s * (this.phone ? 0.33 : 0.25) - this.swing * s * 0.14, y - s * 0.12 + this.swing * s * 0.1]; }

  protected drawBehind() {
    const { t } = this; const { w, h } = this.gl; const k = this.phone ? 0.34 : 0.26;
    this.sprite('isle-1', w * (this.phone ? 0.1 : 0.62), h * 0.09 + Math.sin(t * 0.5) * 5, w * k * 0.62, w * k * 0.62, { tint: [0.75, 0.7, 1], alpha: 0.85 }); if (this.phone) this.sprite('isle-0', w * 0.17, h * 0.17 + Math.sin(t * 0.4 + 2) * 6, w * k, w * k, { alpha: 0.96 });
    const { x, y, s } = this.body; const b = Math.sin(t * 1.7) * s * 0.008; const heat = 0.3 + 0.18 * Math.sin(t * 2.3) + this.swing * 0.5 + this.mood * 0.2;
    this.sprite('glow', x, y - s * 0.08, s * 1.25, s * 1.25, { add: 1, tint: this.mood > 0.5 ? [1, 0.45, 0.35] : [0.3, 0.35, 1], alpha: heat * 0.7 });
    this.sprite('storm-body', x, y + b, s, s * (1 + Math.sin(t * 1.7) * 0.006), { py: 0.9 }); if (this.phone || Math.abs(this.swing) <= 0.02) this.arm(x, y + b, s);
    this.sprite('storm-head', x, y - s * 0.257 + b * 1.7, s, s, { px: 0.5, py: 0.643, rot: Math.sin(t * 0.9) * 0.035 - this.swing * 0.12 });
  }
  private arm(x: number, y: number, s: number) {
    // The body picture hangs from 0.9 of its height, so the shoulder sits 0.251 above that line.
    const sx = x - s * 0.185, sy = y - s * 0.251; const rest = this.phone ? 0 : 0.3 * (1 - Math.min(1, Math.max(0, this.swing))); const rot = rest + Math.sin(this.t * 1.7 + 0.6) * 0.03 + (this.swing < 0 ? this.swing * -0.35 : -this.swing * 0.85); const [hx, hy] = this.spear();
    this.sprite('storm-arm', sx, sy, s, s, { px: 0.315, py: 0.649, rot }); this.sprite('glow', hx, hy, s * 0.42, s * 0.42, { add: 1, tint: [0.2, 0.55, 1], alpha: 0.3 + 0.2 * Math.sin(this.t * 17) * Math.sin(this.t * 5) });
  }
  protected drawFront() {
    // With room to spare the arm swings over the frame; at rest it is held behind the head.
    if (!this.phone && Math.abs(this.swing) > 0.02) this.arm(this.body.x, this.body.y + Math.sin(this.t * 1.7) * this.body.s * 0.008, this.body.s);
    if (!this.charge) return; const [x, y] = this.meter(); const r = (this.phone ? 62 : 96) * (1 + this.bump * 0.35);
    this.sprite('glow', x, y, r * 2.6, r * 2.6, { add: 1, tint: [1, 0.55, 0.15], alpha: 0.6 + this.bump * 0.4 }); this.sprite('orb-3', x, y, r * 1.35, r * 1.35); this.write(`${this.charge}×`, x, y, r * 0.42, { scale: 1 + this.bump * 0.3, max: r * 1.25 });
  }
  /** Where orbs gather. */
  private meter(): [number, number] { const { x, y, w } = this.board; return this.phone ? [x + w - 26, y - 30] : [x + w + 6, y + 18]; }

  private async strike(cells: readonly { cell: number; was: number }[], grid: readonly number[]) {
    if (!this.skipping) { await this.tween(260, (k) => { this.swing = -0.5 * k; }); await this.tween(110, (k) => { this.swing = mix(-0.5, 1, k); }, ease.in); }
    const [sx, sy] = this.spear(); if (!this.skipping) { thunder(); this.light([0.6, 0.8, 1], 0.34); this.shake(12); this.skyFlash = 1; this.focus = [sx / this.gl.w, 1 - sy / this.gl.h]; }
    await Promise.all(cells.map(async ({ cell }, i) => {
      await this.wait(i * 130 + 1); const [x, y] = this.center(cell); this.bolt(sx, sy, x, y); this.wave(x, y, 0.8); this.emit('star', x, y, { count: 16, speed: [80, 420], size: [8, 24], life: [0.3, 0.8], tint: [0.6, 0.9, 1] }); this.emit('shard', x, y, { count: 8, speed: [80, 380], size: [6, 14], gravity: 700, tint: [0.7, 0.8, 1], spin: 8 });
      const c = this.cells[cell]!; c.value = grid[cell]!; await this.tween(380, (k) => { c.size = 0.3 + 0.7 * k; c.white = 1 - k; }, ease.back);
    }));
    await this.tween(300, (k) => { this.swing = 1 - k; }, ease.inOut);
  }
  /** Orbs fly to the meter one after another and add up. */
  private async gather(from: number) {
    const orbs = this.cells.flatMap((c, i) => (c.value > STORM_ORB ? [{ i, v: c.value - STORM_ORB }] : [])); if (!orbs.length) return; await this.show(new Set(orbs.map((o) => o.i)), 420);
    let sum = from; await Promise.all(orbs.map(async ({ i, v }, n) => {
      await this.wait(n * 190 + 1); const c = this.cells[i]!; void this.tween(260, (k) => { c.size = 1 + 0.4 * Math.sin(k * Math.PI); c.white = 1 - k; }); await this.fly(this.center(i), this.meter(), orb(c.value).tint); sum += v; this.charge = sum; this.setHud({ multiplier: sum }); if (!this.skipping) charge(n);
      const [mx, my] = this.meter(); this.emit('star', mx, my, { count: 12, speed: [60, 280], size: [8, 20], tint: [1, 0.7, 0.3] }); void this.tween(240, (k) => { this.bump = 1 - k; });
    }));
    this.charge = sum; this.dimOff(); await this.wait(180);
  }

  async play(outcome: unknown, buy: boolean) {
    const { spins } = outcome as StormResult; let won = 0, played = 0, lit = 0; let total = buy ? STORM_FREE_SPINS : 0; this.charge = 0; const { x, y, w, h } = this.board; const mid = [x + w / 2, y + h / 2] as const;
    if (buy) await this.enter(total);
    for (const s of spins) {
      if (s.free) { played++; this.setHud({ free: { played, total }, multiplier: Math.max(1, lit) }); } else this.charge = 0;
      const first = [...s.steps[0]!.grid]; await this.deal(first, { special: STORM_EYE, need: s.free ? 3 : 4 }); let shown = won;
      for (let i = 0; i < s.steps.length; i++) {
        const step = s.steps[i]!; if (step.struck.length) await this.strike(step.struck, step.grid); if (!step.wins.length) break;
        const paid = new Set(step.wins.map((v) => v.symbol)); const hits = new Set(step.grid.flatMap((v, k) => (paid.has(v) ? [k] : []))); await this.show(hits);
        step.wins.forEach((v, n) => { const at = step.grid.flatMap((c, k) => (c === v.symbol ? [this.center(k)] : [])); const m = at.reduce((a, p) => [a[0] + p[0] / at.length, a[1] + p[1] / at.length] as [number, number], [0, 0] as [number, number]); void this.float(`${v.pay / 100}×`, m[0], m[1] + n * 12, this.phone ? 27 : 40); });
        shown += step.wins.reduce((a, v) => a + v.pay, 0); this.setHud({ won: shown }); await this.burst(hits); const after = [...s.steps[i + 1]!.grid]; for (const k of s.steps[i + 1]!.struck) after[k.cell] = k.was; await this.refill(hits, after);
      }
      if (s.win > 0 && s.orbs) await this.gather(s.free ? lit : 0); if (s.free && s.win > 0) lit += s.orbs;
      won += s.total; this.setHud({ won, multiplier: s.free ? Math.max(1, lit) : s.multiplier });
      if (s.win > 0 && s.multiplier > 1 && !this.skipping) { thunder(); this.light([1, 0.8, 0.4], 0.28); this.shake(8); this.wave(...mid, 1); await this.float(`${(s.win * s.multiplier) / 100}×`, mid[0], mid[1], this.phone ? 52 : 84); }
      if (s.awarded) { await this.show(new Set(this.cells.flatMap((c, k) => (c.value === STORM_EYE ? [k] : []))), 900); this.dimOff(); total += s.awarded; if (s.free) { this.setHud({ free: { played, total } }); await this.say(`+${s.awarded} free spins`, 'The storm goes on', 1000); } else await this.enter(total); }
      await this.wait(s.free ? 220 : 60);
    }
    if (played) { await this.say(`${won / 100}×`, 'Total win', 1500); await this.tween(900, (k) => { this.mood = 1 - k; }); }
    if (!spins.at(-1)!.multiplier || spins.at(-1)!.win === 0) this.charge = 0;
  }
  private async enter(spins: number) { if (!this.skipping) { thunder(); this.skyFlash = 1; const { x, y, w } = this.board; for (const k of [0.15, 0.5, 0.85]) this.bolt(x + w * k + between(-60, 60), -10, x + w * k, y + 20, [0.8, 0.6, 1]); this.shake(14); } void this.tween(900, (k) => { this.mood = k; }); await this.say(`${spins} free spins`, 'Orbs charge the storm and stay'); }
}
