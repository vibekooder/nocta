import { EMBER_EGG, EMBER_FREE_SPINS, EMBER_REELS, EMBER_ROWS, EMBER_SYMBOLS, EMBER_WILD, type EmberResult } from '@nocta/fair';
import { charge, fire, roar } from './audio';
import { between, ease, EpicStage, mix, type Box, type Rgb, type StageSpec } from './stage';

const COLORS: Rgb[] = [[0.15, 1, 0.45], [0.3, 0.8, 1], [0.8, 0.4, 1], [1, 0.65, 0.15], [1, 0.75, 0.25], [1, 0.25, 0.2], [0.85, 0.9, 1], [1, 0.6, 0.2], [1, 0.45, 0.1], [1, 0.7, 0.2]];
export const EMBER_IDLE = [0, 7, 3, 5, 6, 1, EMBER_WILD, 2, 4, 3, 7, 0, EMBER_EGG, 5, 1, 6, 2, 7, 0, 4, 3, 1, 5, 7];
const FLAME: Rgb = [1, 0.36, 0.07];

/** Ember Wyrm: a dragon coils round the reels and sets them on fire. */
export class EmberStage extends EpicStage {
  private jaw = 0.1;
  private head = { x: 0, y: 0, rot: 0 };
  private home = { x: 0, y: 0, rot: 0 };
  private size = 300;
  private root = { x: 0, y: 0 };
  private breathing = 0;
  private reels = new Array<{ heat: number; mult: number; pulse: number }>(EMBER_REELS).fill({ heat: 0, mult: 0, pulse: 0 }).map((r) => ({ ...r }));

  constructor(canvas: HTMLCanvasElement, onHud: StageSpec['onHud']) {
    super(canvas, { backdrop: 'ember', cols: EMBER_REELS, rows: EMBER_ROWS, frame: 'ember-frame', onHud, small: [...EMBER_SYMBOLS, 'dragon-eye', 'dragon-egg', 'wyrm-neck'], large: ['wyrm-head', 'wyrm-jaw'], color: (v) => COLORS[v]! }, EMBER_IDLE); this.haze = 1;
  }
  protected place(w: number, h: number): Box {
    let box: Box;
    if (this.phone) { const bw = Math.min(w - 44, ((h - 270) * 6) / 4), bh = (bw * 4) / 6; box = { x: (w - bw) / 2, y: h - 126 - bh, w: bw, h: bh }; this.size = Math.min(bw * 1.02, box.y * 1.7); this.home = { x: w * 0.54, y: box.y - this.size * 0.31, rot: 0 }; this.root = { x: w + 30, y: box.y + 30 }; }
    else { const bw = Math.min(w * 0.76, ((h - 300) * 6) / 4), bh = (bw * 4) / 6; box = { x: Math.max(44, (w - bw) * 0.3), y: h - 142 - bh, w: bw, h: bh }; this.size = Math.min(500, box.y * 2.35); this.home = { x: box.x + bw * 0.66, y: box.y - this.size * 0.24, rot: 0.03 }; this.root = { x: w + 60, y: h * 0.8 }; }
    if (!this.breathing) this.head = { ...this.home }; return box;
  }
  protected picture(v: number) { return v === EMBER_WILD ? { art: 'dragon-eye', scale: 1 } : v === EMBER_EGG ? { art: 'dragon-egg', scale: 1.06 } : { art: EMBER_SYMBOLS[v]!, scale: 1.0 }; }

  protected ambient(dt: number) {
    const { w, h } = this.gl; if (Math.random() < dt * (14 + this.mood * 22)) this.emit('glow', between(0, w), h * between(0.72, 1), { speed: [30, 110], angle: [-2.2, -0.9], size: [3, 9], life: [1.6, 3.4], drag: 0.1, tint: [1, 0.5, 0.12], behind: Math.random() < 0.7 });
    this.reels.forEach((r, i) => { if (r.heat < 0.1) return; const [x] = this.center(i * EMBER_ROWS); const { y, h: bh } = this.board; const s = this.cell; for (let n = Math.random() < dt * 60 ? 2 : 0; n > 0; n--) this.emit('smoke', x, y + bh * between(0.3, 1.02), { speed: [90, 260], angle: [-1.75, -1.4], size: [s * 0.35, s * 0.8], grow: -s * 0.5, life: [0.4, 0.85], drag: 0.2, tint: Math.random() < 0.4 ? [1, 0.72, 0.2] : FLAME, alpha: 0.8 * r.heat, spread: s * 0.3 }); });
    const [mx, my, a] = this.mouth(); if (Math.random() < dt * 7) this.emit('smoke', mx, my, { speed: [10, 50], angle: [a - 0.5, a + 0.5], size: [8, 20], grow: 16, life: [0.5, 1], tint: [1, 0.45, 0.2], alpha: 0.35 });
    if (!this.breathing) { const k = 1 - Math.exp(-dt * 3); const { t } = this; this.head.x = mix(this.head.x, this.home.x + Math.sin(t * 0.7) * this.size * 0.03, k); this.head.y = mix(this.head.y, this.home.y + Math.sin(t * 1.1) * this.size * 0.018, k); this.head.rot = mix(this.head.rot, this.home.rot + Math.sin(t * 0.8 + 1) * 0.05, k); this.jaw = mix(this.jaw, 0.13 + 0.1 * Math.sin(t * 1.3), k); }
  }
  /** Mouth position and the direction it points. */
  private mouth(): [number, number, number] { const { x, y, rot } = this.head; const lx = -0.24 * this.size, ly = 0.06 * this.size; return [x + lx * Math.cos(rot) - ly * Math.sin(rot), y + lx * Math.sin(rot) + ly * Math.cos(rot), rot + Math.PI]; }

  private drawDragon() {
    const s = this.size; const { x, y, rot } = this.head; const jx = x + 0.23 * s * Math.cos(rot) - 0.03 * s * Math.sin(rot), jy = y + 0.23 * s * Math.sin(rot) + 0.03 * s * Math.cos(rot); const { x: rx, y: ry } = this.root; const N = 26;
    // The neck hangs on a curve from the root to the back of the head.
    const bx = jx + Math.cos(rot) * s * 0.62 + 20, by = jy + Math.sin(rot) * s * 0.62 - s * 0.12; const cx = rx - s * 0.05, cy = mix(ry, jy, 0.35) + Math.sin(this.t * 0.9) * s * 0.05; const at = (k: number): [number, number] => { const q = 1 - k; return [q * q * q * rx + 3 * q * q * k * cx + 3 * q * k * k * bx + k * k * k * jx, q * q * q * ry + 3 * q * q * k * cy + 3 * q * k * k * by + k * k * k * jy]; };
    for (let i = 0; i <= N; i++) { const k = i / N; const [px, py] = at(k), [qx, qy] = at(Math.min(1, k + 0.02)), [ox, oy] = at(Math.max(0, k - 0.02)); const size = s * mix(0.62, 0.42, k) * (1 + 0.03 * Math.sin(this.t * 2 - i * 0.5)); const shade = mix(0.55, 1, k); this.sprite('wyrm-neck', px, py, size, size, { rot: Math.atan2(qy - oy, qx - ox) + Math.PI, tint: [shade, shade, shade] }); }
    this.sprite('wyrm-jaw', x + 0.119 * s * Math.cos(rot) - 0.065 * s * Math.sin(rot), y + 0.119 * s * Math.sin(rot) + 0.065 * s * Math.cos(rot), s, s, { px: 0.619, py: 0.565, rot: rot - this.jaw * 0.55 });
    if (this.jaw > 0.3) { const [mx, my] = this.mouth(); this.sprite('glow', mix(mx, x, 0.4), mix(my, y, 0.4), s * 0.5 * this.jaw, s * 0.4 * this.jaw, { add: 1, tint: [1, 0.55, 0.15], alpha: 0.9 }); }
    this.sprite('wyrm-head', x, y, s, s, { rot }); const ex = 0.033 * s, ey = -0.066 * s; this.sprite('glow', x + ex * Math.cos(rot) - ey * Math.sin(rot), y + ex * Math.sin(rot) + ey * Math.cos(rot), s * 0.24, s * 0.18, { add: 1, tint: [1, 0.6, 0.1], alpha: 0.4 + 0.2 * Math.sin(this.t * 3) + this.breathing * 0.4 });
  }
  protected drawBehind() { if (this.breathing < 0.5) this.drawDragon(); }
  protected drawFront() {
    const { y, h } = this.board; const s = this.cell;
    this.reels.forEach((r, i) => {
      if (r.heat <= 0.01) return; const [x] = this.center(i * EMBER_ROWS); const a = r.heat; const f = 0.85 + 0.15 * Math.sin(this.t * 13 + i * 2);
      this.streak(x, y, x, y + h, s * 1.02, s * 1.02, { tint: [0.4, 0.05, 0.01], alpha: 0.9 * a }); this.streak(x, y - s * 0.1, x, y + h, s * 0.8 * f, s * 1.5 * f, { tint: FLAME, add: 1, alpha: 0.85 * a }); this.streak(x, y + s * 0.2, x, y + h, s * 0.2, s * 0.9 * f, { tint: [1, 0.8, 0.3], add: 1, alpha: 0.55 * a });
      for (let n = 0; n < 7; n++) { const k = (n / 7 + this.t * (0.55 + 0.06 * (n % 3))) % 1; const fy = y + h * (1 - k); this.sprite('smoke', x + Math.sin(this.t * 4 + n * 2.1 + k * 5) * s * 0.18, fy, s * (1.15 - k * 0.6), s * (1.5 - k * 0.5), { add: 1, tint: n % 2 ? [1, 0.62, 0.14] : FLAME, alpha: a * Math.sin(k * Math.PI) * 0.95 }); }
      const size = s * 0.96 * a * (1 + r.pulse * 0.4 + 0.03 * Math.sin(this.t * 5 + i)); this.sprite('glow', x, y + h / 2, s * 2.3, s * 2.3, { add: 1, tint: [1, 0.5, 0.1], alpha: 0.5 * a }); this.sprite('dragon-eye', x, y + h * 0.44, size, size, { alpha: a }); this.write(r.mult > 1 ? `${r.mult}×` : 'Wild', x, y + h * 0.44 + s * 0.68, s * (r.mult > 1 ? 0.44 : 0.29), { color: '#ffd23f', alpha: a, scale: 1 + r.pulse * 0.6 });
    });
    if (this.breathing >= 0.5) this.drawDragon();
  }

  private async breathe(reel: number, mult: number) {
    const r = this.reels[reel]!; if (this.skipping) { r.heat = 1; r.mult = mult; return; }
    const [x] = this.center(reel * EMBER_ROWS); const { y, h } = this.board; const start = { ...this.head }; const down = -Math.PI * 0.4; const sx = this.size;
    // The head swings over the reel with the mouth pointing down.
    const goal = { rot: down, x: x + 0.24 * sx * Math.cos(down) + 0.06 * sx * Math.sin(down), y: Math.max(sx * 0.16, y - s0(this.cell)) + 0.24 * sx * Math.sin(down) - 0.06 * sx * Math.cos(down) + sx * 0.06 };
    this.breathing = 1; roar(); await this.tween(480, (k) => { this.head.x = mix(start.x, goal.x, k) + Math.sin(k * Math.PI) * sx * 0.16; this.head.y = mix(start.y, goal.y, k) - Math.sin(k * Math.PI) * sx * 0.08; this.head.rot = mix(start.rot, goal.rot, k); this.jaw = 0.15 + 0.3 * k; }, ease.inOut);
    await this.tween(150, (k) => { this.jaw = mix(0.45, 1, k); }); fire(); this.light([1, 0.5, 0.15], 0.3); this.shake(10); this.wave(x, y + h * 0.4, 0.8); r.mult = mult;
    await this.tween(760, (k) => { const [mx, my, a] = this.mouth(); r.heat = Math.max(r.heat, Math.min(1, k * 1.5)); this.head.x = goal.x + between(-2, 2); this.shake(0.8); this.skyFlash = 0.7;
      this.emit('smoke', mx, my, { count: 5, speed: [420, 820], angle: [a - 0.17, a + 0.17], size: [18, 40], grow: 90, life: [0.3, 0.6], drag: 1, tint: Math.random() < 0.45 ? [1, 0.8, 0.35] : FLAME }); this.emit('glow', mx, my, { count: 2, speed: [300, 900], angle: [a - 0.3, a + 0.3], size: [6, 14], life: [0.4, 0.8], tint: [1, 0.75, 0.3] }); }, ease.line);
    void this.tween(400, (k) => { r.pulse = 1 - k; }); charge(mult * 3); this.emit('star', x, y + h / 2, { count: 22, speed: [100, 420], size: [8, 24], tint: [1, 0.6, 0.2] }); await this.tween(260, (k) => { this.jaw = mix(1, 0.2, k); }); 
  }
  private async rest() { if (this.skipping) { this.breathing = 0; return; } const s = { ...this.head }; await this.tween(380, (k) => { this.head.x = mix(s.x, this.home.x, k); this.head.y = mix(s.y, this.home.y, k) - Math.sin(k * Math.PI) * 24; this.head.rot = mix(s.rot, this.home.rot, k); if (k > 0.5) this.breathing = 0; }, ease.inOut); this.breathing = 0; }
  private async cool() { const from = this.reels.map((r) => r.heat); if (from.some(Boolean)) await this.tween(260, (k) => this.reels.forEach((r, i) => { r.heat = from[i]! * (1 - k); })); }

  async play(outcome: unknown, buy: boolean) {
    const { spins } = outcome as EmberResult; let won = 0, played = 0; let total = buy ? EMBER_FREE_SPINS : 0; const { x, y, w, h } = this.board; await this.cool(); if (buy) await this.enter(total);
    for (const s of spins) {
      if (s.free) { played++; this.setHud({ free: { played, total } }); }
      await this.deal(s.grid, { special: EMBER_EGG, need: 3, already: (c) => this.reels[c]!.heat > 0 }); for (const reel of s.breath) await this.breathe(reel, s.burning[reel]!); if (s.breath.length) await this.rest();
      if (s.wins.length) {
        const hits = new Set(s.grid.flatMap((v, i) => { const reel = Math.floor(i / EMBER_ROWS); return !s.burning[reel] && s.wins.some((win) => reel < win.reels && (v === win.symbol || v === EMBER_WILD)) ? [i] : []; })); const reach = Math.max(...s.wins.map((v) => v.reels));
        this.reels.forEach((r, i) => { if (r.heat > 0 && i < reach) void this.tween(620, (k) => { r.pulse = 0.7 * Math.abs(Math.sin(k * Math.PI * 2)); }, ease.line); }); const big = s.total >= 1000; if (big && !this.skipping) { fire(); this.light([1, 0.6, 0.2], 0.26); this.shake(9); this.wave(x + w / 2, y + h / 2, 1); }
        hits.forEach((i) => { const [cx, cy] = this.center(i); this.emit('star', cx, cy, { count: 4, speed: [40, 180], size: [8, 20], tint: COLORS[s.grid[i]!] ?? FLAME }); }); won += s.total; this.setHud({ won }); void this.float(`${s.total / 100}×`, x + w / 2, y + h / 2, (this.phone ? 34 : 54) * (big ? 1.5 : 1)); if (!this.skipping) charge(Math.min(18, Math.log2(s.total + 1) * 1.6)); await this.show(hits, 760); await this.wait(big ? 600 : 160); this.dimOff();
      }
      if (s.awarded) { await this.show(new Set(s.grid.flatMap((v, i) => (v === EMBER_EGG ? [i] : []))), 900); this.dimOff(); total += s.awarded; if (s.free) { this.setHud({ free: { played, total } }); await this.say(`+${s.awarded} free spins`, 'The fire keeps burning', 1000); } else { await this.cool(); await this.enter(total); } }
      if (s.free) await this.wait(200);
    }
    if (played) { await this.say(`${won / 100}×`, 'Total win', 1500); await this.tween(900, (k) => { this.mood = 1 - k; }); }
  }
  private async enter(spins: number) { if (!this.skipping) roar(); void this.tween(900, (k) => { this.mood = k; }); void this.tween(1200, (k) => { this.jaw = Math.sin(k * Math.PI); }, ease.line); await this.say(`${spins} free spins`, 'Burning reels stay and grow'); }
}
const s0 = (cell: number) => cell * 0.25;
