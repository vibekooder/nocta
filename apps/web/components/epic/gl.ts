import { BACKDROPS, BLUR, BRIGHT, FINAL, QUAD, SPRITE_FS, SPRITE_VS, type Backdrop } from './shaders';

export interface Region { tex: number; u0: number; v0: number; u1: number; v1: number; w: number; h: number }
export interface Look { rot?: number; alpha?: number; add?: number; tint?: readonly [number, number, number]; /** Pivot in the picture, 0 to 1. */ px?: number; py?: number; flip?: boolean }
export interface Wave { x: number; y: number; r: number; power: number }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }

const FLOATS = 9;
const MAX = 2600;
const ATLAS = 2048;

/** Small WebGL2 renderer: a shader backdrop, one sprite batch, then bloom and shock waves over the whole picture. */
export class Gl {
  readonly gl: WebGL2RenderingContext;
  w = 1; h = 1; scale = 1;
  bloom = true;
  backdropScale = 0.5;
  private programs: Record<'back' | 'sprite' | 'bright' | 'blur' | 'final', WebGLProgram>;
  private uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private quad: WebGLVertexArrayObject;
  private vao: WebGLVertexArrayObject;
  private buffer: WebGLBuffer;
  private data = new Float32Array(MAX * 4 * FLOATS);
  private count = 0;
  private textures: WebGLTexture[] = [];
  private free: number[] = [];
  private bound = -1;
  private targets: { back: Target; scene: Target; a: Target; b: Target } | null = null;

  constructor(canvas: HTMLCanvasElement, backdrop: Backdrop) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.programs = { back: this.program(QUAD, BACKDROPS[backdrop], ['p']), sprite: this.program(SPRITE_VS, SPRITE_FS, ['p', 'q', 'c', 'a']), bright: this.program(QUAD, BRIGHT, ['p']), blur: this.program(QUAD, BLUR, ['p']), final: this.program(QUAD, FINAL, ['p']) };
    this.quad = gl.createVertexArray()!; gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    this.buffer = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[2, 0], [2, 2], [4, 4], [1, 8]].forEach(([size, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size!, gl.FLOAT, false, FLOATS * 4, at! * 4); });
    const index = new Uint16Array(MAX * 6); for (let i = 0; i < MAX; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  private program(vs: string, fs: string, attributes: string[]): WebGLProgram {
    const { gl } = this; const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader failed');
      gl.attachShader(p, s);
    }
    attributes.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); this.uniforms.set(p, new Map()); return p;
  }
  private at(p: WebGLProgram, name: string) { const m = this.uniforms.get(p)!; if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name)); return m.get(name)!; }

  private target(w: number, h: number): Target {
    const { gl } = this; const tex = gl.createTexture()!; const fb = gl.createFramebuffer()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { fb, tex, w, h };
  }

  resize(w: number, h: number, scale: number) {
    const { gl } = this; this.w = w; this.h = h; this.scale = scale; const pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
    const canvas = gl.canvas as HTMLCanvasElement; canvas.width = pw; canvas.height = ph;
    if (this.targets) for (const t of Object.values(this.targets)) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    const b = (k: number) => [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] as const; this.targets = { back: this.target(...b(this.backdropScale)), scene: this.target(pw, ph), a: this.target(...b(0.4)), b: this.target(...b(0.4)) };
    this.bound = -1;
  }

  /** Uploads a picture. Pass `into` to refill a texture that is no longer needed. */
  upload(source: TexImageSource, mip = false): number {
    const { gl } = this; const id = this.free.pop() ?? this.textures.push(gl.createTexture()!) - 1; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.textures[id]!); this.bound = id;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return id;
  }
  release(id: number) { this.free.push(id); }

  begin(backdrop: Backdrop, t: number, mood: number, flash: number, focus: readonly [number, number]) {
    const { gl } = this; const { back, scene } = this.targets!; const p = this.programs.back;
    gl.disable(gl.BLEND); gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, back.fb); gl.viewport(0, 0, back.w, back.h);
    gl.uniform2f(this.at(p, 'res'), back.w, back.h); gl.uniform1f(this.at(p, 't'), t); gl.uniform1f(this.at(p, 'mood'), mood); gl.uniform1f(this.at(p, 'flash'), flash); gl.uniform2f(this.at(p, 'focus'), focus[0], focus[1]); this.fill();
    // The backdrop is copied up, then sprites are drawn over it.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, back.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.fb); gl.blitFramebuffer(0, 0, back.w, back.h, 0, 0, scene.w, scene.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb); gl.viewport(0, 0, scene.w, scene.h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.bound = -1;
  }
  private fill() { this.gl.bindVertexArray(this.quad); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  /** Draws a picture with its pivot at x, y. */
  sprite(r: Region, x: number, y: number, w: number, h: number, look: Look = {}) {
    const { rot = 0, px = 0.5, py = 0.5, flip } = look; const c = Math.cos(rot), s = Math.sin(rot); const x0 = -w * px, x1 = w * (1 - px), y0 = -h * py, y1 = h * (1 - py);
    this.corners(r, x + x0 * c - y0 * s, y + x0 * s + y0 * c, x + x1 * c - y0 * s, y + x1 * s + y0 * c, x + x0 * c - y1 * s, y + x0 * s + y1 * c, x + x1 * c - y1 * s, y + x1 * s + y1 * c, look, flip);
  }
  /** A strip from one point to another, for bolts, beams and trails. */
  line(r: Region, ax: number, ay: number, bx: number, by: number, wa: number, wb: number, look: Look = {}) {
    const d = Math.hypot(bx - ax, by - ay) || 1; const nx = -(by - ay) / d / 2, ny = (bx - ax) / d / 2;
    this.corners(r, ax + nx * wa, ay + ny * wa, bx + nx * wb, by + ny * wb, ax - nx * wa, ay - ny * wa, bx - nx * wb, by - ny * wb, look);
  }
  private corners(r: Region, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, { alpha = 1, add = 0, tint = [1, 1, 1] }: Look, flip?: boolean) {
    if (alpha <= 0.003) return; if (this.bound !== r.tex || this.count >= MAX) { this.flush(); this.bound = r.tex; }
    const u0 = flip ? r.u1 : r.u0, u1 = flip ? r.u0 : r.u1; const d = this.data; let i = this.count++ * 4 * FLOATS;
    const v = (x: number, y: number, u: number, w: number) => { d[i++] = x; d[i++] = y; d[i++] = u; d[i++] = w; d[i++] = tint[0]; d[i++] = tint[1]; d[i++] = tint[2]; d[i++] = alpha; d[i++] = add; };
    v(ax, ay, u0, r.v0); v(bx, by, u1, r.v0); v(cx, cy, u0, r.v1); v(dx, dy, u1, r.v1);
  }
  flush() {
    if (!this.count) return; const { gl } = this; const p = this.programs.sprite; gl.useProgram(p); gl.uniform2f(this.at(p, 'view'), this.w, this.h); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.textures[this.bound]!);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * 4 * FLOATS)); gl.drawElements(gl.TRIANGLES, this.count * 6, gl.UNSIGNED_SHORT, 0); this.count = 0;
  }
  /** Limits drawing to a rectangle until called with null. */
  clip(r: { x: number; y: number; w: number; h: number } | null) {
    this.flush(); const { gl, scale } = this; if (!r) { gl.disable(gl.SCISSOR_TEST); return; } gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.round(r.x * scale), Math.round((this.h - r.y - r.h) * scale), Math.round(r.w * scale), Math.round(r.h * scale));
  }

  end(t: number, waves: readonly Wave[], flash: readonly [number, number, number], haze: number) {
    this.flush(); const { gl } = this; const { scene, a, b } = this.targets!; const P = this.programs; gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    if (this.bloom) {
      gl.viewport(0, 0, a.w, a.h); gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb); gl.useProgram(P.bright); gl.bindTexture(gl.TEXTURE_2D, scene.tex); this.fill(); gl.useProgram(P.blur);
      for (const k of [1, 2.4]) for (const [from, to, dx, dy] of [[a, b, k / a.w, 0], [b, a, 0, k / a.h]] as const) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.bindTexture(gl.TEXTURE_2D, from.tex); gl.uniform2f(this.at(P.blur, 'dir'), dx, dy); this.fill(); }
    }
    const p = P.final; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, scene.tex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.at(p, 'tex'), 0); gl.uniform1i(this.at(p, 'bloom'), 1); gl.uniform2f(this.at(p, 'res'), this.w, this.h); gl.uniform1f(this.at(p, 't'), t); gl.uniform1f(this.at(p, 'haze'), haze); gl.uniform1f(this.at(p, 'glow'), this.bloom ? 0.62 : 0); gl.uniform3f(this.at(p, 'flash'), flash[0], flash[1], flash[2]);
    const w = new Float32Array(16); waves.slice(0, 4).forEach((v, i) => w.set([v.x / this.w, 1 - v.y / this.h, v.r / this.h, v.power], i * 4)); gl.uniform4fv(this.at(p, 'waves'), w); this.fill(); this.bound = -1;
  }

  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

const soft = (stops: [number, string][]) => (x: CanvasRenderingContext2D, s: number) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); stops.forEach(([k, c]) => g.addColorStop(k, c)); x.fillStyle = g; x.fillRect(0, 0, s, s); };
/** Particle pictures, painted once at start. */
const BITS: Record<string, (x: CanvasRenderingContext2D, s: number) => void> = {
  glow: soft([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.55)'], [0.6, 'rgba(255,255,255,.13)'], [1, 'rgba(255,255,255,0)']]),
  smoke: soft([[0, 'rgba(255,255,255,.55)'], [0.5, 'rgba(255,255,255,.28)'], [1, 'rgba(255,255,255,0)']]),
  ring: soft([[0.6, 'rgba(255,255,255,0)'], [0.82, 'rgba(255,255,255,1)'], [0.9, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,0)']]),
  bubble: (x, s) => { soft([[0.55, 'rgba(255,255,255,.08)'], [0.86, 'rgba(255,255,255,.75)'], [0.95, 'rgba(255,255,255,.2)'], [1, 'rgba(255,255,255,0)']])(x, s); x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.ellipse(s * 0.34, s * 0.32, s * 0.1, s * 0.06, -0.7, 0, 7); x.fill(); },
  star: (x, s) => { x.translate(s / 2, s / 2); for (let i = 0; i < 2; i++) { const g = x.createLinearGradient(-s / 2, 0, s / 2, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(-s / 2, 0); x.quadraticCurveTo(0, 0, 0, -s * 0.05); x.quadraticCurveTo(0, 0, s / 2, 0); x.quadraticCurveTo(0, 0, 0, s * 0.05); x.fill(); x.rotate(Math.PI / 2); } x.translate(-s / 2, -s / 2); soft([[0, 'rgba(255,255,255,.9)'], [0.18, 'rgba(255,255,255,.35)'], [0.45, 'rgba(255,255,255,0)']])(x, s); },
  shard: (x, s) => { x.fillStyle = '#fff'; x.beginPath(); x.moveTo(s * 0.5, s * 0.06); x.lineTo(s * 0.84, s * 0.6); x.lineTo(s * 0.4, s * 0.94); x.lineTo(s * 0.16, s * 0.42); x.fill(); x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.moveTo(s * 0.5, s * 0.06); x.lineTo(s * 0.4, s * 0.94); x.lineTo(s * 0.16, s * 0.42); x.fill(); },
  beam: (x, s) => { const g = x.createLinearGradient(0, 0, 0, s); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); },
  px: (x, s) => { x.fillStyle = '#fff'; x.fillRect(0, 0, s, s); },
  tile: (x, s) => { const r = s * 0.2, m = s * 0.05; x.beginPath(); x.roundRect(m, m, s - m * 2, s - m * 2, r); x.fillStyle = 'rgba(255,255,255,.28)'; x.fill(); x.lineWidth = s * 0.05; x.strokeStyle = '#fff'; x.stroke(); },
};

const picture = (name: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`${name} did not load`)); i.src = `/art/${name}.webp`; });

/** Loads a game's art: symbols share one texture with the particles, large pictures get their own. */
export async function loadArt(gl: Gl, small: readonly string[], large: readonly string[]): Promise<Map<string, Region>> {
  const [icons, layers] = await Promise.all([Promise.all(small.map(picture)), Promise.all(large.map(picture))]);
  const c = document.createElement('canvas'); c.width = c.height = ATLAS; const x = c.getContext('2d')!; const map = new Map<string, Region>(); const cell = 256, pad = 8; let n = 0;
  const place = (name: string, size: number, draw: (x: CanvasRenderingContext2D, s: number) => void, bleed = 0) => {
    const px = (n % 8) * cell + pad, py = Math.floor(n / 8) * cell + pad; n++; x.save(); x.beginPath(); x.rect(px, py, size, size); x.clip(); x.translate(px, py); draw(x, size); x.restore();
    map.set(name, { tex: 0, u0: (px + bleed) / ATLAS, v0: (py + bleed) / ATLAS, u1: (px + size - bleed) / ATLAS, v1: (py + size - bleed) / ATLAS, w: size, h: size });
  };
  icons.forEach((img, i) => place(small[i]!, cell - pad * 2, (q, s) => q.drawImage(img, 0, 0, s, s)));
  for (const [name, draw] of Object.entries(BITS)) place(name, name === 'px' || name === 'beam' ? 64 : 128, draw, name === 'px' ? 24 : name === 'beam' ? 0.5 : 0);
  const beam = map.get('beam')!; const mid = (beam.u0 + beam.u1) / 2; beam.u0 = beam.u1 = mid; // Same across its length, so strips join without a seam.
  const atlas = gl.upload(c, true); map.forEach((r) => { r.tex = atlas; });
  layers.forEach((img, i) => map.set(large[i]!, { tex: gl.upload(img, true), u0: 0, v0: 0, u1: 1, v1: 1, w: img.naturalWidth, h: img.naturalHeight }));
  return map;
}
