import { boom, pop, thud, whoosh } from './audio';
import { Gl, loadArt, type Look, type Region, type Wave } from './gl';
import type { Backdrop } from './shaders';

export type Rgb = readonly [number, number, number];
export interface Hud { /** Hundredths of the bet won so far. */ won: number; multiplier: number; free: { played: number; total: number } | null }
export interface Box { x: number; y: number; w: number; h: number }
export interface StageSpec {
  backdrop: Backdrop; cols: number; rows: number; small: readonly string[]; large: readonly string[]; frame: string;
  /** Colour of the particles a cell value breaks into. */
  color: (value: number) => Rgb;
  onHud: (hud: Hud) => void;
}
/** One symbol on the board. x and y are offsets in cells, so 0 is at rest. */
export interface Cell { value: number; x: number; y: number; size: number; squash: number; rot: number; alpha: number; white: number; lit: number }
interface Bit { r: Region; x: number; y: number; vx: number; vy: number; g: number; drag: number; size: number; grow: number; rot: number; vr: number; life: number; max: number; tint: Rgb; add: number; alpha: number; behind: boolean }
interface Tween { t: number; ms: number; fn: (k: number) => void; done: () => void }
interface Strike { points: [number, number][][]; life: number; tint: Rgb }
export interface Emit { count?: number; speed?: [number, number]; angle?: [number, number]; size?: [number, number]; life?: [number, number]; gravity?: number; drag?: number; grow?: number; tint?: Rgb; add?: number; alpha?: number; spread?: number; spin?: number; behind?: boolean }

export const between = (a: number, b: number) => a + Math.random() * (b - a);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = {
  out: (k: number) => 1 - (1 - k) ** 3, in: (k: number) => k * k * k, inOut: (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2), line: (k: number) => k,
  back: (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
  drop: (k: number) => (k < 0.62 ? (k / 0.62) ** 2 : 1 - 0.055 * Math.sin(((k - 0.62) / 0.38) * Math.PI)),
};
const fresh = (value: number): Cell => ({ value, x: 0, y: 0, size: 1, squash: 0, rot: 0, alpha: 1, white: 0, lit: 0 });
const MAX_BITS = 520;

/**
 * Runs one showpiece slot on a canvas: a clock with tweens, the board of symbols, particles, lightning and camera.
 * Each game adds its character and tells a round's story in `play`. With `skip`, the rest of the story happens at once.
 */
export abstract class EpicStage {
  protected gl: Gl;
  protected art = new Map<string, Region>();
  protected t = 0;
  protected mood = 0;
  protected board: Box = { x: 0, y: 0, w: 1, h: 1 };
  protected cell = 1;
  protected phone = true;
  protected cells: Cell[];
  protected hud: Hud = { won: 0, multiplier: 1, free: null };
  protected focus: [number, number] = [0.5, 0.7];
  protected skyFlash = 0;
  protected haze = 0;
  private flash: [number, number, number] = [0, 0, 0];
  private shakeBy = 0;
  private tweens = new Set<Tween>();
  private bits: Bit[] = [];
  private strikes: Strike[] = [];
  private waves: (Wave & { v: number })[] = [];
  private words = new Map<string, Region & { cssW: number; cssH: number }>();
  private banner: { title: string; sub: string; k: number; out: number } | null = null;
  private floats: { text: string; x: number; y: number; size: number; color: string; k: number }[] = [];
  private hot = new Map<number, number>();
  private raf = 0;
  private last = 0;
  private slow = 0;
  private quality = 2;
  private ready = false;
  private gone = false;
  private fast = false;
  private glint = { cell: 0, k: 1 };
  private observer: ResizeObserver;
  turbo = false;
  readonly calm: boolean;

  constructor(protected canvas: HTMLCanvasElement, protected spec: StageSpec, idle: readonly number[]) {
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.gl = new Gl(canvas, spec.backdrop);
    this.cells = idle.map(fresh);
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas);
    document.addEventListener('visibilitychange', this.wake);
  }

  async load(): Promise<void> {
    this.resize();
    const [art] = await Promise.all([loadArt(this.gl, this.spec.small, [this.spec.frame, ...this.spec.large]), document.fonts.load(`900 40px ${this.font}`, '0123×').catch(() => undefined)]);
    if (this.gone) return;
    this.art = art; this.ready = true; this.wake();
  }
  private get font() { return getComputedStyle(this.canvas).fontFamily; }

  destroy() {
    this.gone = true; this.skip(); cancelAnimationFrame(this.raf); this.observer.disconnect(); document.removeEventListener('visibilitychange', this.wake); this.gl.destroy();
  }

  // ---- What a game provides ----
  abstract play(outcome: unknown, buy: boolean): Promise<void>;
  protected abstract picture(value: number): { art: string; scale?: number };
  protected abstract place(w: number, h: number): Box;
  protected drawBehind(_dt: number): void {}
  protected drawUnder(_dt: number): void {}
  protected drawCell?(cell: Cell, index: number, x: number, y: number, size: number): void;
  protected drawFront(_dt: number): void {}
  protected ambient(_dt: number): void {}

  // ---- Clock ----
  private wake = () => { if (this.gone || !this.ready || document.hidden || this.raf) return; this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); };
  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h || this.gone) return;
    this.phone = w < 640; this.gl.resize(w, h, Math.min(window.devicePixelRatio || 1, this.quality === 2 ? 2 : this.quality === 1 ? 1.4 : 1));
    this.board = this.place(w, h); this.cell = this.board.w / this.spec.cols;
  }
  private tick = (now: number) => {
    this.raf = 0; if (this.gone || document.hidden) return;
    const real = now - this.last; const dt = Math.min(0.05, Math.max(0.001, real / 1000)); this.last = now;
    // Three slow seconds in a row lower the picture quality one step, so older phones stay smooth.
    this.slow = real > 24 ? this.slow + dt : Math.max(0, this.slow - dt * 0.5);
    if (this.slow > 3 && this.quality > 0) { this.quality--; this.slow = 0; if (this.quality === 0) this.gl.bloom = false; this.gl.backdropScale = this.quality ? 0.4 : 0.28; this.resize(); }
    this.update(dt); this.draw(dt); this.raf = requestAnimationFrame(this.tick);
  };

  /** Runs `fn` from 0 to 1. Resolves at once when the round is being skipped. */
  protected tween(ms: number, fn: (k: number) => void, curve: (k: number) => number = ease.out): Promise<void> {
    if (this.fast || this.gone) { fn(1); return Promise.resolve(); }
    return new Promise((done) => { this.tweens.add({ t: 0, ms, fn: (k) => fn(k === 1 ? 1 : curve(k)), done }); fn(0); });
  }
  protected wait(ms: number) { return this.tween(ms, () => undefined); }
  /** Jumps to the end of the round. */
  skip() { this.fast = true; for (const w of [...this.tweens]) { this.tweens.delete(w); w.fn(1); w.done(); } }
  protected get skipping() { return this.fast || this.gone; }
  protected setHud(next: Partial<Hud>) { this.hud = { ...this.hud, ...next }; if (!this.gone) this.spec.onHud(this.hud); }

  async run(outcome: unknown, buy: boolean): Promise<void> {
    this.fast = this.calm; this.hot.clear(); this.floats = []; this.setHud({ won: 0, multiplier: 1, free: null });
    await this.play(outcome, buy);
    for (const c of this.cells) c.lit = 0;
    this.fast = false;
  }

  private update(dt: number) {
    this.t += dt * (this.calm ? 0.25 : 1); const speed = this.turbo ? 2.4 : 1;
    for (const w of [...this.tweens]) { w.t += dt * 1000 * speed; const k = Math.min(1, w.t / w.ms); w.fn(k); if (k === 1) { this.tweens.delete(w); w.done(); } }
    this.skyFlash *= Math.exp(-dt * 5); this.shakeBy *= Math.exp(-dt * 6); this.flash = this.flash.map((v) => v * Math.exp(-dt * 7)) as [number, number, number];
    for (const w of this.waves) { w.r += w.v * dt; w.power *= Math.exp(-dt * 3.4); } this.waves = this.waves.filter((w) => w.power > 0.02);
    for (const s of this.strikes) s.life -= dt; this.strikes = this.strikes.filter((s) => s.life > 0);
    for (const b of this.bits) { b.life -= dt; b.vy += b.g * dt; const d = Math.exp(-b.drag * dt); b.vx *= d; b.vy *= d; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt; b.size += b.grow * dt; } this.bits = this.bits.filter((b) => b.life > 0 && b.size > 0);
    if (this.glint.k >= 1 && Math.random() < dt * 0.9) this.glint = { cell: Math.floor(Math.random() * this.cells.length), k: 0 }; this.glint.k += dt * 1.8;
    if (!this.calm) this.ambient(dt);
  }

  // ---- Effects ----
  protected shake(power: number) { if (!this.skipping && !this.calm) this.shakeBy = Math.min(16, this.shakeBy + power); }
  /** Lights the whole picture for a moment; kept low so it never strobes. */
  protected light(rgb: Rgb, power = 0.3) { if (this.skipping || this.calm) return; this.flash = this.flash.map((v, i) => Math.min(0.34, v + rgb[i]! * power)) as [number, number, number]; }
  protected wave(x: number, y: number, power = 0.8, v = 620) { if (!this.skipping && !this.calm) { this.waves.unshift({ x, y, r: 0, power, v }); this.waves.length = Math.min(4, this.waves.length); } }
  protected emit(name: string, x: number, y: number, { count = 1, speed = [40, 160], angle = [0, Math.PI * 2], size = [6, 14], life = [0.4, 0.9], gravity = 0, drag = 1.5, grow = 0, tint = [1, 1, 1], add = 1, alpha = 1, spread = 0, spin = 0, behind = false }: Emit = {}) {
    const r = this.art.get(name); if (!r || this.fast || this.calm || this.gone) return;
    const room = this.quality ? MAX_BITS : MAX_BITS / 2;
    for (let i = 0; i < count && this.bits.length < room; i++) {
      const a = between(...angle), v = between(...speed), l = between(...life);
      this.bits.push({ r, x: x + between(-spread, spread), y: y + between(-spread, spread), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: gravity, drag, size: between(...size), grow, rot: between(0, 6.28), vr: between(-spin, spin), life: l, max: l, tint, add, alpha, behind });
    }
  }
  /** A forked bolt between two points. */
  protected bolt(ax: number, ay: number, bx: number, by: number, tint: Rgb = [0.55, 0.85, 1]) {
    if (this.skipping || this.calm) return;
    const path = (x0: number, y0: number, x1: number, y1: number, wild: number) => { const pts: [number, number][] = [[x0, y0]]; const n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 22)); const nx = -(y1 - y0), ny = x1 - x0; for (let i = 1; i < n; i++) { const k = i / n, o = between(-wild, wild) * Math.sin(k * Math.PI) ** 0.5; pts.push([mix(x0, x1, k) + nx * o, mix(y0, y1, k) + ny * o]); } pts.push([x1, y1]); return pts; };
    const main = path(ax, ay, bx, by, 0.11); const forks = [1, 2, 3].map(() => { const p = main[Math.floor(between(1, main.length - 1))]!; const a = Math.atan2(by - ay, bx - ax) + between(-1, 1), l = between(40, 130); return path(p[0], p[1], p[0] + Math.cos(a) * l, p[1] + Math.sin(a) * l, 0.16); });
    this.strikes.push({ points: [main, ...forks], life: 0.34, tint });
  }

  // ---- Places ----
  protected center(i: number): [number, number] { const { cols, rows } = this.spec; const col = Math.floor(i / rows), row = i % rows; return [this.board.x + ((col + 0.5) / cols) * this.board.w, this.board.y + ((row + 0.5) / rows) * this.board.h]; }

  // ---- Board story ----
  protected async deal(values: readonly number[], { special, need = 99, already }: { special?: number; need?: number; already?: (col: number) => boolean } = {}) {
    const { rows, cols } = this.spec; const old = this.cells; this.hot.clear();
    if (!this.skipping) await Promise.all(Array.from({ length: cols }, (_, c) => this.wait(c * 34 + 1).then(() => this.tween(230, (k) => { for (let r = 0; r < rows; r++) old[c * rows + r]!.y = k * (rows + 0.6); }, ease.in))));
    this.cells = values.map(fresh); let seen = 0; let hold = 0; const falls: Promise<void>[] = [];
    for (let c = 0; c < cols; c++) {
      const column = this.cells.slice(c * rows, (c + 1) * rows); for (const x of column) x.y = -(rows + 1); const tense = seen >= need - 1; if (tense) hold += 520;
      const delay = c * 68 + hold; if (tense) void this.wait(delay - 420).then(() => { if (!this.skipping) { this.hot.set(c, 1); whoosh(); } });
      falls.push(this.wait(delay + 1).then(async () => {
        await this.tween(tense ? 420 : 330, (k) => column.forEach((x, r) => { x.y = -(rows + 1 + (rows - r) * 0.35) * (1 - k); }), ease.drop);
        this.hot.delete(c); if (!already?.(c)) this.land(column, c); column.forEach((x, r) => { if (x.value === special) { this.sparkle(c * rows + r); void this.tween(420, (k) => { x.size = 1 + 0.35 * Math.sin(k * Math.PI); }, ease.line); } });
      }));
      if (special !== undefined) seen += column.filter((x) => x.value === special).length;
    }
    await Promise.all(falls);
  }
  private land(column: Cell[], col: number) {
    thud(col); column.forEach((x) => void this.tween(220, (k) => { x.squash = 0.13 * Math.sin(k * Math.PI); }, ease.line));
    const [x] = this.center(col * this.spec.rows); this.emit('smoke', x, this.board.y + this.board.h, { count: 4, speed: [20, 90], angle: [-Math.PI, 0], size: [14, 30], life: [0.25, 0.5], alpha: 0.35, add: 0.4, spread: this.cell * 0.3 });
  }
  protected sparkle(i: number, tint: Rgb = [1, 0.85, 0.4]) { const [x, y] = this.center(i); this.emit('star', x, y, { count: 7, speed: [30, 150], size: [10, 26], life: [0.4, 0.9], tint }); this.emit('ring', x, y, { size: [this.cell * 0.5, this.cell * 0.5], grow: this.cell * 3, life: [0.4, 0.4], speed: [0, 0], tint }); }

  /** Winning cells jump and glow while the rest dims. */
  protected async show(hits: ReadonlySet<number>, ms = 560) {
    this.cells.forEach((c, i) => { c.lit = hits.has(i) ? 1 : -1; });
    await this.tween(ms, (k) => hits.forEach((i) => { const c = this.cells[i]!; c.size = 1 + 0.17 * Math.abs(Math.sin(k * Math.PI * 2)); c.rot = 0.07 * Math.sin(k * Math.PI * 4); }), ease.line);
  }
  protected dimOff() { for (const c of this.cells) { c.lit = 0; c.size = 1; c.rot = 0; } }
  /** Winning cells burst into pieces of their own colour. */
  protected async burst(hits: ReadonlySet<number>, bit = 'shard') {
    await this.tween(130, (k) => hits.forEach((i) => { const c = this.cells[i]!; c.white = k; c.size = 1 + 0.22 * k; }));
    if (!this.skipping) { pop(hits.size); this.shake(2 + hits.size * 0.25); }
    const few = hits.size > 14 ? 5 : 9;
    hits.forEach((i) => { const c = this.cells[i]!; c.alpha = 0; const [x, y] = this.center(i); const tint = this.spec.color(c.value);
      this.emit(bit, x, y, { count: few, speed: [80, 420], size: [6, 17], life: [0.35, 0.9], gravity: 700, tint, add: 0.25, spin: 9 }); this.emit('glow', x, y, { count: 2, speed: [0, 30], size: [this.cell * 0.9, this.cell * 1.5], life: [0.16, 0.34], tint }); });
    this.dimOff();
  }
  /** Survivors fall and new symbols follow from above. `after` is the full board, column by column. */
  protected async refill(gone: ReadonlySet<number>, after: readonly number[]) {
    const { rows, cols } = this.spec; const next: Cell[] = []; const moves: { c: Cell; from: number }[] = [];
    for (let c = 0; c < cols; c++) {
      const kept = this.cells.slice(c * rows, (c + 1) * rows).flatMap((cell, r) => (gone.has(c * rows + r) ? [] : [{ cell, r }])); const add = rows - kept.length;
      for (let r = 0; r < add; r++) { const cell = fresh(after[c * rows + r]!); moves.push({ c: cell, from: -(add + 0.4) }); next.push(cell); }
      kept.forEach(({ cell, r }, k) => { cell.value = after[c * rows + add + k]!; if (add) moves.push({ c: cell, from: r - (add + k) }); next.push(cell); });
    }
    this.cells = next; await this.tween(360, (k) => { for (const m of moves) m.c.y = m.from * (1 - k); }, ease.drop); if (!this.skipping) thud(3);
  }

  /** Text that rises from a point, for pays. */
  protected async float(text: string, x: number, y: number, size = 26, color = '#ffe27a') {
    if (this.skipping) return; const f = { text, x, y, size, color, k: 0 }; this.floats.push(f); await this.tween(950, (k) => { f.k = k; }, ease.line); this.floats = this.floats.filter((o) => o !== f);
  }
  /** Large words that slam over the board. */
  protected async say(title: string, sub: string, ms = 1500) {
    if (this.skipping) return; const b = { title, sub, k: 0, out: 0 }; this.banner = b; const { x, y, w, h } = this.board; boom();
    await this.tween(260, (k) => { b.k = k; }, ease.in); this.shake(9); this.wave(x + w / 2, y + h / 2, 1.1); this.light([1, 0.85, 0.5], 0.3); this.emit('star', x + w / 2, y + h / 2, { count: 40, speed: [140, 620], size: [10, 34], life: [0.6, 1.4], tint: [1, 0.8, 0.35] });
    await this.wait(ms); await this.tween(240, (k) => { b.out = k; }); if (this.banner === b) this.banner = null;
  }
  /** A light that flies in an arc, leaving a trail. */
  protected async fly(from: readonly [number, number], to: readonly [number, number], tint: Rgb, ms = 420) {
    const cx = mix(from[0], to[0], 0.5) + between(-60, 60), cy = Math.min(from[1], to[1]) - 50;
    await this.tween(ms, (k) => { const x = (1 - k) ** 2 * from[0] + 2 * k * (1 - k) * cx + k * k * to[0], y = (1 - k) ** 2 * from[1] + 2 * k * (1 - k) * cy + k * k * to[1]; this.emit('glow', x, y, { count: 2, speed: [0, 30], size: [16, 40], life: [0.15, 0.4], tint }); this.emit('star', x, y, { count: 1, speed: [10, 70], size: [8, 18], life: [0.3, 0.6], tint }); }, ease.inOut);
  }

  // ---- Drawing ----
  protected sprite(name: string, x: number, y: number, w: number, h: number, look?: Look) { const r = this.art.get(name); if (r) this.gl.sprite(r, x, y, w, h, look); }
  protected streak(ax: number, ay: number, bx: number, by: number, wa: number, wb: number, look?: Look) { this.gl.line(this.art.get('beam')!, ax, ay, bx, by, wa, wb, look); }

  /** Draws words from a small cache of painted textures. */
  protected write(text: string, x: number, y: number, size: number, { color = '#ffffff', alpha = 1, scale = 1, rot = 0, max }: { color?: string; alpha?: number; scale?: number; rot?: number; max?: number } = {}) {
    const key = `${text}|${Math.round(size)}|${color}`; let r = this.words.get(key);
    if (!r) {
      const c = document.createElement('canvas'); const ctx = c.getContext('2d')!; const k = Math.min(2, window.devicePixelRatio || 1) * 1.15; const font = `900 ${size}px ${this.font}`; ctx.font = font; const w = ctx.measureText(text).width * 0.96 + size * 0.7, h = size * 1.6; c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
      ctx.scale(k, k); ctx.font = font; ctx.letterSpacing = `${-size * 0.04}px`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.24; ctx.strokeStyle = '#1a0530'; ctx.strokeText(text, w / 2, h / 2 + size * 0.07); ctx.strokeText(text, w / 2, h / 2);
      const g = ctx.createLinearGradient(0, h / 2 - size * 0.45, 0, h / 2 + size * 0.45); g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, color); g.addColorStop(1, color === '#ffffff' ? '#cfd4ff' : '#ff8a1f'); ctx.fillStyle = g; ctx.fillText(text, w / 2, h / 2);
      r = { tex: this.gl.upload(c), u0: 0, v0: 0, u1: 1, v1: 1, w: c.width, h: c.height, cssW: w, cssH: h };
      if (this.words.size >= 40) { const [old, was] = this.words.entries().next().value!; this.gl.flush(); this.gl.release(was.tex); this.words.delete(old); }
    } else this.words.delete(key);
    this.words.set(key, r); const fit = max && r.cssW > max ? max / r.cssW : 1; this.gl.sprite(r, x, y, r.cssW * scale * fit, r.cssH * scale * fit, { alpha, rot });
  }

  private drawBits(behind: boolean) { for (const b of this.bits) if (b.behind === behind) { const k = b.life / b.max; this.gl.sprite(b.r, b.x, b.y, b.size, b.size, { rot: b.rot, alpha: b.alpha * Math.min(1, k * 2.2), add: b.add, tint: b.tint }); } }

  protected drawBoard() {
    const { x, y, w, h } = this.board; const { cols, rows, frame } = this.spec; const s = this.cell; const px = this.art.get('px')!;
    this.gl.sprite(px, x + w / 2, y + h / 2, w + 6, h + 6, { tint: [0.025, 0.02, 0.09], alpha: 0.88 });
    for (let c = 0; c < cols; c++) { if (c % 2) this.gl.sprite(px, x + (c + 0.5) * s, y + h / 2, s, h, { tint: [0.5, 0.5, 1], alpha: 0.045 }); const hot = this.hot.get(c); if (hot) this.streak(x + (c + 0.5) * s, y, x + (c + 0.5) * s, y + h, s * 1.3, s * 1.3, { tint: [1, 0.7, 0.2], add: 1, alpha: 0.4 + 0.2 * Math.sin(this.t * 18) }); }
    this.drawUnder(0); this.gl.clip({ x: x - 2, y: y - 2, w: w + 4, h: h + 4 });
    const order = [false, true]; for (const top of order) this.cells.forEach((c, i) => {
      if ((c.lit > 0) !== top || c.alpha <= 0) return; const [cx0, cy0] = this.center(i); const cx = cx0 + c.x * s, cy = cy0 + c.y * s; const dim = c.lit < 0 ? 0.38 : 1; const p = this.picture(c.value); const size = s * (p.scale ?? 1.02) * c.size;
      if (c.lit > 0) { this.sprite('tile', cx, cy, s, s, { tint: [1, 0.72, 0.2], add: 0.7, alpha: 0.75 + 0.25 * Math.sin(this.t * 12) }); this.sprite('glow', cx, cy, s * 1.9, s * 1.9, { tint: this.spec.color(c.value), add: 1, alpha: 0.55 }); }
      const f = 1 + c.white * 0.9; this.sprite(p.art, cx, cy + size * 0.5 * c.squash, size * (1 + c.squash), size * (1 - c.squash), { rot: c.rot, alpha: c.alpha, tint: [dim * f, dim * f, dim * f] }); this.drawCell?.(c, i, cx, cy, size);
    });
    if (this.glint.k < 1 && !this.calm) { const c = this.cells[this.glint.cell]; if (c && c.lit >= 0 && c.y === 0 && c.alpha === 1) { const [gx, gy] = this.center(this.glint.cell); const k = Math.sin(this.glint.k * Math.PI); this.sprite('star', gx - s * 0.2, gy - s * 0.22, s * 0.8 * k, s * 0.8 * k, { add: 1, alpha: k, rot: this.glint.k }); } }
    this.gl.clip(null); this.sprite(frame, x + w / 2, y + h / 2, w + s * 1.6, h + s * 1.6);
  }

  private draw(dt: number) {
    const { gl } = this; gl.begin(this.spec.backdrop, this.t, this.mood, this.calm ? 0 : this.skyFlash, this.focus);
    const sx = this.shakeBy * Math.sin(this.t * 71), sy = this.shakeBy * Math.cos(this.t * 83); const home = this.board; this.board = { ...home, x: home.x + sx, y: home.y + sy };
    this.drawBits(true); this.drawBehind(dt); this.drawBoard(); this.drawFront(dt);
    for (const s of this.strikes) { const k = s.life / 0.34; const a = k * (0.7 + 0.3 * Math.sin(s.life * 90)); s.points.forEach((pts, n) => { for (const [w, tint, al] of [[26, s.tint, 0.3], [9, s.tint, 0.9], [3.2, [1, 1, 1], 1]] as const) for (let i = 0; i < pts.length - 1; i++) { const thin = n ? 0.5 * (1 - i / pts.length) + 0.1 : 1; this.streak(...pts[i]!, ...pts[i + 1]!, w * thin, w * thin, { add: 1, tint, alpha: al * a }); } }); }
    this.drawBits(false);
    for (const f of this.floats) this.write(f.text, f.x, f.y - f.k * 34, f.size, { color: f.color, alpha: Math.min(1, (1 - f.k) * 3), scale: f.k < 0.14 ? 0.5 + (f.k / 0.14) * 0.65 : 1.15 - Math.min(0.15, (f.k - 0.14) * 1.2), max: this.board.w });
    const b = this.banner; if (b) { const { x, y, w, h } = this.board; const cx = x + w / 2, cy = y + h / 2, a = b.k * (1 - b.out); this.sprite('px', gl.w / 2, gl.h / 2, gl.w * 1.1, gl.h * 1.1, { tint: [0.02, 0.01, 0.08], alpha: 0.62 * a }); for (let i = 0; i < 14; i++) { const r = (i / 14) * Math.PI * 2 + this.t * 0.25; this.streak(cx, cy, cx + Math.cos(r) * w, cy + Math.sin(r) * w, 4, w * 0.16, { tint: [1, 0.62, 0.15], add: 1, alpha: 0.16 * a }); } const big = Math.min(this.phone ? 46 : 74, w * 0.13); this.write(b.title, cx, cy - big * 0.35, big, { color: '#ffd23f', alpha: a, scale: mix(2.6, 1, b.k) * (1 + b.out * 0.3), rot: -0.03, max: gl.w * 0.92 }); if (b.sub) this.write(b.sub, cx, cy + big * 0.65, big * 0.42, { alpha: a, scale: mix(1.8, 1, b.k), max: gl.w * 0.9 }); }
    this.board = home; gl.end(this.t, this.waves, this.flash, this.calm ? 0 : this.haze);
  }
}
