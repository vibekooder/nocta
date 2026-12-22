// Original 3D artwork for Raika, modelled in code with three.js. See render.mjs.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const C = { orange: '#ff7800', ember: '#f5300f', cream: '#fff1e0', white: '#ffffff', navy: '#12153a', ink: '#0b0d24', gold: '#ffc233', red: '#e8213f', green: '#14c98a' };
const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, ...o });
const metal = (color, o = {}) => mat(color, { metalness: 0.85, roughness: 0.24, ...o });
const glow = (color, k = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k });
const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };
const rot = (o, x, y, z) => { o.rotation.set(x, y, z); return o; };
const at = (o, x, y, z, s) => { o.position.set(x, y, z); if (s) o.scale.setScalar(s); return o; };
const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 6, r);
const sphere = (r) => new THREE.SphereGeometry(r, 64, 48);

function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function die(color, pip) {
  const g = group(mesh(rbox(2, 2, 2, 0.36), mat(color, { roughness: 0.22 })));
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
  const m = mat(pip, { roughness: 0.5, clearcoat: 0.4 });
  const face = (n, place) => P[n].forEach(([a, b]) => { const s = mesh(sphere(0.2), m); place(s, a * 0.5, b * 0.5); g.add(s); });
  face(5, (s, a, b) => { s.position.set(a, b, 0.985); s.scale.z = 0.14; });
  face(6, (s, a, b) => { s.position.set(a, b, -0.985); s.scale.z = 0.14; });
  face(3, (s, a, b) => { s.position.set(0.985, a, b); s.scale.x = 0.14; });
  face(4, (s, a, b) => { s.position.set(-0.985, a, b); s.scale.x = 0.14; });
  face(6, (s, a, b) => { s.position.set(a, 0.985, b); s.scale.y = 0.14; });
  face(1, (s, a, b) => { s.position.set(a, -0.985, b); s.scale.y = 0.14; });
  return g;
}

function gem(color, dark) {
  // Brilliant cut: table, crown facets, pavilion.
  const N = 8; const v = []; const p = (r, y, a) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const tri = (...t) => t.forEach((q) => v.push(...q));
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2, m = (a + b) / 2;
    const t1 = p(0.72, 0.62, a), t2 = p(0.72, 0.62, b), g1 = p(1.3, 0.12, a), g2 = p(1.3, 0.12, b), gm = p(1.3, 0.12, m), q = p(1.05, 0.38, m);
    tri([0, 0.62, 0], t2, t1); tri(t1, t2, q); tri(t1, q, g1); tri(q, t2, g2); tri(g1, q, gm); tri(q, g2, gm);
    const e = p(0.62, -0.62, m);
    tri(g1, gm, e); tri(gm, g2, e); tri(g1, e, p(0.62, -0.62, m - Math.PI * 2 / N)); tri(e, [0, -1.35, 0], p(0.62, -0.62, m - Math.PI * 2 / N));
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
  return mesh(geo, new THREE.MeshPhysicalMaterial({ color, roughness: 0.04, metalness: 0.25, flatShading: true, side: THREE.DoubleSide, emissive: dark, emissiveIntensity: 0.35, envMapIntensity: 1.8, clearcoat: 1 }));
}

function bomb() {
  const g = group(mesh(sphere(1.15), mat('#1b1f4d', { roughness: 0.18 })));
  const cap = mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.34, 48), metal('#8087c9')); cap.position.y = 1.16; g.add(cap);
  const curve = new THREE.CatmullRomCurve3([[0, 1.25, 0], [0.04, 1.62, 0], [0.34, 1.86, 0], [0.68, 1.78, 0.05]].map((p) => new THREE.Vector3(...p)));
  g.add(mesh(new THREE.TubeGeometry(curve, 40, 0.075, 16), mat(C.cream, { roughness: 0.8, clearcoat: 0 })));
  const star = new THREE.Shape(); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.17 : 0.44; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  g.add(mesh(new THREE.ExtrudeGeometry(star, { depth: 0.08, bevelSize: 0.03, bevelThickness: 0.03 }), glow('#ffb000', 1.3), 0.78, 1.76, 0));
  g.add(mesh(sphere(0.17), glow('#fff6c8', 1.6), 0.78, 1.76, 0.12));
  return g;
}

function rocket() {
  const prof = [[0, 2.1], [0.16, 1.98], [0.42, 1.55], [0.64, 0.95], [0.74, 0.25], [0.72, -0.45], [0.56, -1.05], [0.46, -1.2], [0, -1.2]].map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve(prof.slice(0, 8)).getPoints(80); curve.push(prof[8]);
  const body = mesh(new THREE.LatheGeometry(curve, 96), mat(C.white));
  const nose = mesh(new THREE.LatheGeometry(curve.filter((p) => p.y > 1.15).map((p) => new THREE.Vector2(p.x * 1.03, p.y + 0.02)), 96), mat(C.orange, { side: THREE.DoubleSide }));
  const g = group(body, nose);
  g.add(mesh(new THREE.TorusGeometry(0.34, 0.085, 24, 64), metal(C.gold), 0, 0.5, 0.68));
  const win = mesh(sphere(0.33), mat('#2ec8ff', { roughness: 0.05, emissive: '#0060a8', emissiveIntensity: 0.5 }), 0, 0.5, 0.62); win.scale.z = 0.4; g.add(win);
  const fin = new THREE.Shape(); fin.moveTo(0, 0.35); fin.quadraticCurveTo(0.85, 0, 0.8, -1.05); fin.quadraticCurveTo(0.5, -0.65, 0, -0.7);
  for (let i = 0; i < 3; i++) {
    const f = mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.1, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 5, curveSegments: 24 }), mat(C.ember), 0.55, -0.45, -0.05);
    const h = group(f); h.rotation.y = i * Math.PI * 2 / 3 + Math.PI * 0.02; g.add(h);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.3, 48), metal('#5a61a8'), 0, -1.3, 0));
  const flame = (r, h, c, k) => { const pts = new THREE.SplineCurve([[0.02, -h], [r * 0.5, -h * 0.55], [r, -h * 0.16], [r * 0.72, 0]].map((p) => new THREE.Vector2(...p))).getPoints(40); return mesh(new THREE.LatheGeometry(pts, 64), glow(c, k), 0, -1.42, 0); };
  const f1 = flame(0.46, 1.5, '#ff5a10', 0.9); const f2 = flame(0.31, 1.0, '#ffd34a', 1.1); f2.position.z = 0.24; g.add(f1, f2);
  return g;
}

function cardShape(w, h, r) { const s = new THREE.Shape(); const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
const SUITS = {
  spade: 'M50 4 C62 28 94 42 94 66 C94 84 70 90 56 74 C57 86 61 92 68 97 H32 C39 92 43 86 44 74 C30 90 6 84 6 66 C6 42 38 28 50 4Z',
  heart: 'M50 94 C18 66 4 50 4 30 C4 8 36 2 50 26 C64 2 96 8 96 30 C96 50 82 66 50 94Z',
  diamond: 'M50 3 C60 24 72 38 88 50 C72 62 60 76 50 97 C40 76 28 62 12 50 C28 38 40 24 50 3Z',
};
function card(rank, suit, color) {
  const w = 2.1, h = 3; const g = new THREE.Group();
  g.add(mesh(new THREE.ExtrudeGeometry(cardShape(w, h, 0.24), { depth: 0.07, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 4, curveSegments: 16 }), mat('#ffffff', { roughness: 0.4, clearcoat: 0.5 }), 0, 0, -0.035));
  const t = tex(840, 1200, (x) => {
    x.clearRect(0, 0, 840, 1200); x.fillStyle = color; const p = new Path2D(SUITS[suit]);
    const corner = () => { x.font = '800 190px Unbounded'; x.textAlign = 'center'; x.fillText(rank, 170, 235); x.save(); x.translate(110, 275); x.scale(1.2, 1.2); x.fill(p); x.restore(); };
    corner(); x.save(); x.translate(840, 1200); x.rotate(Math.PI); corner(); x.restore();
    x.save(); x.translate(230, 430); x.scale(3.8, 3.8); x.fill(p); x.restore();
  });
  const f = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.4, clearcoat: 0.6 }), 0, 0, 0.06); f.castShadow = false; g.add(f);
  return g;
}

function chip(color, stripe = '#ffffff') {
  const side = tex(1024, 64, (x, w, h) => { x.fillStyle = color; x.fillRect(0, 0, w, h); x.fillStyle = stripe; for (let i = 0; i < 8; i++) x.fillRect(i * w / 8, 0, w / 18, h); });
  const top = tex(512, 512, (x) => {
    x.fillStyle = color; x.fillRect(0, 0, 512, 512); x.translate(256, 256);
    x.fillStyle = stripe; for (let i = 0; i < 8; i++) { x.save(); x.rotate(i * Math.PI / 4 + 0.18); x.fillRect(188, -36, 80, 72); x.restore(); }
    x.strokeStyle = stripe; x.lineWidth = 9; x.setLineDash([26, 16]); x.beginPath(); x.arc(0, 0, 162, 0, 7); x.stroke();
  });
  const m = (t) => mat('#ffffff', { map: t, roughness: 0.38 });
  const g = group(mesh(new THREE.CylinderGeometry(1, 1, 0.26, 96), [m(side), m(top), m(top)]));
  const paw = pawMesh(mat(stripe)); paw.rotation.x = -Math.PI / 2; at(paw, 0, 0.13, 0, 0.5); g.add(paw);
  return g;
}
function pawMesh(m) {
  const e = (x, y, rx, ry, a = 0) => { const s = mesh(sphere(1), m, x, y, 0); s.scale.set(rx, ry, 0.14); s.rotation.z = a; return s; };
  return group(e(0, -0.32, 0.48, 0.4), e(-0.58, 0.12, 0.19, 0.26, 0.35), e(-0.22, 0.48, 0.2, 0.28, 0.08), e(0.22, 0.48, 0.2, 0.28, -0.08), e(0.58, 0.12, 0.19, 0.26, -0.35));
}

// ---- The Raika cat: the logo's own silhouette, inflated like a vinyl toy ----
const HEAD = 'M4.6 13.2 L5.6 3.4 Q5.8 2.4 6.7 2.9 L12.6 7.4 Q16 6.4 19.4 7.4 L25.3 2.9 Q26.2 2.4 26.4 3.4 L27.4 13.2 Q29.2 16.4 28.6 20 Q27.2 28.6 16 28.6 Q4.8 28.6 3.4 20 Q2.8 16.4 4.6 13.2Z';
function catHead({ flat = false, eyes = 'open' } = {}) {
  const N = 384, S = N / 32;
  const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }); x.scale(S, S); x.fill(new Path2D(HEAD));
  const a = x.getImageData(0, 0, N, N).data; let d = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) d[i] = a[i * 4 + 3] > 127 ? 1e4 : 0;
  const I = (px, py) => py * N + px;
  for (let y = 1; y < N - 1; y++) for (let q = 1; q < N - 1; q++) d[I(q, y)] = Math.min(d[I(q, y)], d[I(q - 1, y)] + 1, d[I(q, y - 1)] + 1, d[I(q - 1, y - 1)] + 1.414, d[I(q + 1, y - 1)] + 1.414);
  for (let y = N - 2; y > 0; y--) for (let q = N - 2; q > 0; q--) d[I(q, y)] = Math.min(d[I(q, y)], d[I(q + 1, y)] + 1, d[I(q, y + 1)] + 1, d[I(q + 1, y + 1)] + 1.414, d[I(q - 1, y + 1)] + 1.414);
  const R = 10 * S, depth = flat ? 1.6 : 7.5; let hgt = d.map((v) => { const k = Math.min(1, v / R); return Math.sqrt(1 - (1 - k) ** 2) * depth; });
  for (let it = 0; it < 40; it++) { const n = hgt.slice(); for (let y = 2; y < N - 2; y++) for (let q = 2; q < N - 2; q++) if (d[I(q, y)] > 0) n[I(q, y)] = (hgt[I(q - 2, y)] + hgt[I(q + 2, y)] + hgt[I(q, y - 2)] + hgt[I(q, y + 2)] + hgt[I(q, y)]) / 5; hgt = n; }
  const bump = (px, py, cx, cy, r, h) => { const k = ((px - cx) ** 2 + (py - cy) ** 2) / (r * r); return k < 1 ? h * (1 - k) ** 2 : 0; };
  const height = (px, py) => { const fx = Math.max(0, Math.min(N - 2, px * S)), fy = Math.max(0, Math.min(N - 2, py * S)), q = fx | 0, y = fy | 0, u = fx - q, v = fy - y; let h = (hgt[I(q, y)] * (1 - u) + hgt[I(q + 1, y)] * u) * (1 - v) + (hgt[I(q, y + 1)] * (1 - u) + hgt[I(q + 1, y + 1)] * u) * v; if (!flat && h > 0) h += bump(px, py, 13.6, 23.2, 4, 1.3) + bump(px, py, 18.4, 23.2, 4, 1.3); return h; };
  const map = tex(2048, 2048, (t) => {
    t.scale(64, 64); const w = t.createRadialGradient(15, 18, 4, 16, 17, 20); w.addColorStop(0, '#fff'); w.addColorStop(1, '#f1ece8'); t.fillStyle = w; t.fillRect(0, 0, 32, 32);
    const g = t.createLinearGradient(8, 0, 14, 18); g.addColorStop(0, '#ff9320'); g.addColorStop(1, '#fa6e00'); t.fillStyle = g;
    t.fill(new Path2D('M0 0 H32 V17.5 Q27.5 13.4 22.5 15.2 Q19 16.4 16 16 Q13 16.4 9.5 15.2 Q4.5 13.4 0 17.5Z'));
    t.fillStyle = '#fff'; t.fill(new Path2D('M14.9 5 Q16 4.5 17.1 5 L18.3 15.6 Q16 19.8 13.7 15.6Z'));
    t.strokeStyle = '#b84500'; t.lineWidth = 1.05; t.lineCap = 'round';
    ['M11.4 8.6 Q12.3 10.4 11.9 12.4', 'M8.9 10.2 Q9.8 11.8 9.4 13.6', 'M20.6 8.6 Q19.7 10.4 20.1 12.4', 'M23.1 10.2 Q22.2 11.8 22.6 13.6', 'M4.4 16.6 Q5.4 16.8 6.4 17.6', 'M27.6 16.6 Q26.6 16.8 25.6 17.6'].forEach((p) => t.stroke(new Path2D(p)));
    t.fillStyle = '#ffa79f'; t.strokeStyle = '#ffa79f'; t.lineWidth = 0.6; t.lineJoin = 'round'; ['M7 5.3 L11.2 8.6 L7.7 11Z', 'M25 5.3 L20.8 8.6 L24.3 11Z'].forEach((p) => { t.fill(new Path2D(p)); t.stroke(new Path2D(p)); });
    [[7.2, 22.6], [24.8, 22.6]].forEach(([cx, cy]) => { const b = t.createRadialGradient(cx, cy, 0, cx, cy, 2.2); b.addColorStop(0, 'rgba(255,120,140,.55)'); b.addColorStop(1, 'rgba(255,120,140,0)'); t.fillStyle = b; t.fillRect(cx - 3, cy - 3, 6, 6); });
    t.strokeStyle = '#5a2e2e'; t.lineWidth = 0.42; t.stroke(new Path2D('M16 22.6 V23.6 M16 23.6 Q14.8 25.1 13.4 24.1 M16 23.6 Q17.2 25.1 18.6 24.1'));
  });
  const alphaMap = tex(2048, 2048, (t) => { t.fillStyle = '#000'; t.fillRect(0, 0, 2048, 2048); t.scale(64, 64); t.fillStyle = '#fff'; t.fill(new Path2D(HEAD)); }); alphaMap.colorSpace = THREE.NoColorSpace;
  const near = (q, y) => { for (let a = -3; a <= 3; a += 3) for (let b = -3; b <= 3; b += 3) if (d[I(Math.max(0, Math.min(N - 1, q + a)), Math.max(0, Math.min(N - 1, y + b)))] > 0) return true; return false; };
  const seg = 320; const side = (sgn) => {
    const pos = [], uv = [], idx = [], id = new Map();
    const vid = (i, j) => { const k = j * 1000 + i; if (!id.has(k)) { const px = i / seg * 32, py = j / seg * 32; id.set(k, pos.length / 3); pos.push(px - 16, 16 - py, sgn * height(px, py) * (sgn < 0 ? 0.6 : 1)); uv.push(px / 32, 1 - py / 32); } return id.get(k); };
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const q = Math.round((i + 0.5) / seg * N), y = Math.round((j + 0.5) / seg * N); if (!near(q, y)) continue; const A = vid(i, j), B = vid(i + 1, j), D = vid(i, j + 1), E = vid(i + 1, j + 1); sgn > 0 ? idx.push(A, D, B, B, D, E) : idx.push(A, B, D, B, E, D); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    return mesh(geo, mat('#ffffff', { map, alphaMap, alphaTest: 0.5, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.25 }));
  };
  const g = group(side(1), side(-1));
  const put = (o, px, py, dz) => { o.position.set(px - 16, 16 - py, height(px, py) + dz); g.add(o); return o; };
  const ell = (rx, ry, rz, m) => { const s = mesh(sphere(1), m); s.scale.set(rx, ry, rz); return s; };
  const fz = flat ? 0.35 : 1;
  if (eyes === 'closed') for (const ex of [11, 21]) {
    // Content, squeezed-shut arcs for the blink frame.
    const arc = new THREE.CatmullRomCurve3([[-2.5, 18.9], [-1.4, 17.5], [0, 17], [1.4, 17.5], [2.5, 18.9]].map(([a, y]) => new THREE.Vector3(ex + a - 16, 16 - y, height(ex + a, y) + 0.12)));
    g.add(mesh(new THREE.TubeGeometry(arc, 40, 0.34, 12), mat('#2a1205')));
  } else for (const [ex, s] of [[11, 1], [21, -1]]) {
    const eye = new THREE.Group(); eye.rotation.y = flat ? 0 : -0.24 * s;
    const add = (o, a, b, c2) => { o.position.set(a, b, c2 * fz); eye.add(o); };
    add(ell(3.0, 3.25, 1.2 * fz, mat('#2a1205')), 0, 0, 0);
    add(ell(2.65, 2.9, 1.3 * fz, mat('#ffb21f', { emissive: '#c05a00', emissiveIntensity: 0.35, roughness: 0.1 })), 0, 0, 0.12);
    // 'iris' leaves the pupils out: the page draws them so the cat can look around.
    if (eyes === 'iris') { const at = new THREE.Object3D(); at.name = `pupil${ex}`; add(at, 0, 0, 1.3); } else {
      add(ell(1.45, 2.2, 0.6 * fz, mat('#140700', { roughness: 0.05 })), 0.12 * s, 0, 1.0);
      add(ell(0.72, 0.72, 0.3 * fz, glow('#ffffff', 0.7)), 0.85, 1.05, 1.42);
      add(ell(0.34, 0.34, 0.2 * fz, glow('#ffffff', 0.6)), -0.75, -1.15, 1.42);
    }
    put(eye, ex, 18, flat ? 0 : -0.55);
  }
  put(ell(1.25, 0.8, 0.8 * fz, mat('#ff7d92', { roughness: 0.2 })), 16, 21.9, flat ? 0 : 0.1);
  if (!flat) for (const s of [-1, 1]) for (const [y0, y1] of [[22.6, 21.2], [23.8, 24.6]]) {
    const p = (px, py, z) => new THREE.Vector3(px - 16, 16 - py, z);
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p(16 + s * 4.2, y0, 7.6), p(16 + s * 10, (y0 + y1) / 2 - 0.3, 7), p(16 + s * 16, y1, 4)]), 32, 0.1, 8), mat('#ffffff')));
  }
  return g;
}

function coin(tails) {
  const g = new THREE.Group(); const gold = metal('#ffc02e', { metalness: 0.7, roughness: 0.2, emissive: '#a34a00', emissiveIntensity: 0.35 });
  const body = mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.26, 128), gold); body.rotation.x = Math.PI / 2; g.add(body);
  for (const z of [0.13, -0.13]) { g.add(mesh(new THREE.TorusGeometry(1.4, 0.13, 32, 128), gold, 0, 0, z)); }
  g.add(mesh(new THREE.CylinderGeometry(1.24, 1.24, 0.02, 96).rotateX(Math.PI / 2), mat(tails ? '#4b22c9' : '#ff7800', { roughness: 0.35 }), 0, 0, 0.14));
  for (let i = 0; i < 96; i++) { const a = i / 96 * Math.PI * 2; const r = mesh(new THREE.BoxGeometry(0.05, 0.04, 0.24), gold, Math.cos(a) * 1.51, Math.sin(a) * 1.51, 0); r.rotation.z = a; g.add(r); }
  if (tails) { g.add(at(pawMesh(metal('#ffd98a', { metalness: 0.5 })), 0, -0.02, 0.15, 1.02)); } else { const c = catHead({ flat: true }); at(c, 0, -0.02, 0.13, 0.068); g.add(c); }
  return g;
}

function crown() {
  const gold = metal('#ffc02e', { metalness: 0.65, roughness: 0.2, side: THREE.DoubleSide, emissive: '#a34a00', emissiveIntensity: 0.4 }); const g = new THREE.Group(); const N = 360, T = 5, pos = [], idx = [];
  const top = (a) => { const k = (a / (Math.PI * 2) * T) % 1; return 0.25 + 1.25 * Math.abs(1 - 2 * k) ** 1.25; };
  for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, h = top(a), f = 1 + h * 0.14; for (const [r, y] of [[1.32, -0.9], [1.32 * f + 0.02, h], [1.2 * f, h], [1.2, -0.9]]) pos.push(Math.sin(a) * r, y, Math.cos(a) * r); }
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const flat = geo.toNonIndexed(); flat.computeVertexNormals(); g.add(mesh(flat, gold));
  for (const y of [-0.9, -0.35]) { const t = mesh(new THREE.TorusGeometry(1.31, 0.1, 24, 128), gold, 0, y, 0); t.rotation.x = Math.PI / 2; g.add(t); }
  for (let i = 0; i < T; i++) { const a = i / T * Math.PI * 2; g.add(mesh(sphere(0.2), mat(i % 2 ? C.ember : C.cream, { roughness: 0.08 }), Math.sin(a) * 1.6, 1.62, Math.cos(a) * 1.6)); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const s = mesh(sphere(0.17), mat(i % 2 ? '#2ec8ff' : '#ff2f5e', { roughness: 0.04, emissive: i % 2 ? '#0060a0' : '#900020', emissiveIntensity: 0.6 }), Math.sin(a) * 1.36, -0.62, Math.cos(a) * 1.36); g.add(s); }
  const cap = mesh(sphere(1.16), mat('#5a1fd0', { roughness: 0.75, clearcoat: 0.2 }), 0, -0.35, 0); cap.scale.y = 0.5; g.add(cap);
  return g;
}

function gift() {
  const red = mat(C.orange); const rib = mat('#fff3e2'); const g = group(mesh(rbox(2.3, 1.7, 2.3, 0.14), red, 0, -0.5, 0), mesh(rbox(2.6, 0.6, 2.6, 0.14), mat('#ff5d1c'), 0, 0.55, 0));
  g.add(mesh(rbox(0.5, 1.72, 2.36, 0.04), rib, 0, -0.5, 0), mesh(rbox(2.36, 1.72, 0.5, 0.04), rib, 0, -0.5, 0), mesh(rbox(0.54, 0.64, 2.66, 0.05), rib, 0, 0.55, 0), mesh(rbox(2.66, 0.64, 0.54, 0.05), rib, 0, 0.55, 0));
  for (const s of [-1, 1]) { const b = mesh(new THREE.TorusGeometry(0.46, 0.17, 24, 64), rib, s * 0.52, 1.2, 0); b.scale.set(1.15, 0.8, 1.5); b.rotation.set(0, s * 0.35, s * 0.4); g.add(b); }
  g.add(mesh(sphere(0.25), rib, 0, 1.02, 0));
  return g;
}

function roulette() {
  const order = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const t = tex(2048, 2048, (x) => {
    x.translate(1024, 1024); const n = 37, st = Math.PI * 2 / n;
    order.forEach((num, i) => { x.save(); x.rotate(i * st); x.fillStyle = num === 0 ? '#12b981' : i % 2 ? '#e8213f' : '#14173c'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 1000, -st / 2, st / 2 + 0.004); x.fill(); x.fillStyle = '#fff'; x.font = '700 74px Unbounded'; x.textAlign = 'center'; x.rotate(Math.PI / 2); x.fillText(num, 0, -895); x.restore(); });
    x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.arc(0, 0, 820, 0, 7); x.fill();
  });
  const gold = metal(C.gold); const g = new THREE.Group();
  const rim = new THREE.LatheGeometry(new THREE.SplineCurve([[2.02, 0.0], [2.12, 0.22], [2.42, 0.42], [2.62, 0.3], [2.62, -0.1], [2.3, -0.5]].map((p) => new THREE.Vector2(...p))).getPoints(60), 128);
  g.add(mesh(rim, mat('#ff7800', { side: THREE.DoubleSide })));
  const disc = mesh(new THREE.CircleGeometry(2.04, 128).rotateX(-Math.PI / 2), mat('#ffffff', { map: t, roughness: 0.3 })); disc.position.y = 0.02; g.add(disc);
  for (const r of [2.05, 1.66, 1.02]) { const o = mesh(new THREE.TorusGeometry(r, 0.045, 16, 160), gold, 0, 0.05, 0); o.rotation.x = Math.PI / 2; g.add(o); }
  for (let i = 0; i < 37; i++) { const a = (i + 0.5) / 37 * Math.PI * 2; const b = mesh(new THREE.BoxGeometry(0.64, 0.12, 0.025), gold, Math.cos(a) * 1.34, 0.08, Math.sin(a) * 1.34); b.rotation.y = -a; g.add(b); }
  g.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve([[1.0, 0.04], [0.7, 0.18], [0.32, 0.36], [0.2, 0.66], [0.26, 0.86], [0.01, 1.04]].map((p) => new THREE.Vector2(...p))).getPoints(60), 96), gold));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; const s = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 16), gold, Math.cos(a) * 0.4, 0.62, Math.sin(a) * 0.4); s.rotation.set(0, -a, Math.PI / 2); g.add(s, mesh(sphere(0.12), gold, Math.cos(a) * 0.72, 0.62, Math.sin(a) * 0.72)); }
  g.add(mesh(sphere(0.17), mat('#ffffff', { roughness: 0.08 }), 0.5, 0.22, 1.28));
  return g;
}

function plinko() {
  const g = new THREE.Group(); const plate = mesh(rbox(5, 5, 0.35, 0.17), mat('#5a35e8', { roughness: 0.45 }), 0, 0, -0.45); g.add(plate);
  const peg = mat('#ffffff', { roughness: 0.12 });
  for (let r = 0; r < 5; r++) for (let i = 0; i < r + 2; i++) g.add(mesh(sphere(0.17), peg, (i - (r + 1) / 2) * 0.82, 1.75 - r * 0.7, -0.12));
  const cols = ['#ff2f5e', '#ff8a1f', '#ffd23f', '#ff8a1f', '#ff2f5e'];
  cols.forEach((c, i) => g.add(mesh(rbox(0.76, 0.6, 0.5, 0.12), mat(c), (i - 2) * 0.86, -1.95, -0.05)));
  g.add(mesh(sphere(0.42), mat(C.orange, { roughness: 0.12, emissive: '#a03000', emissiveIntensity: 0.4 }), 0.42, 0.78, 0.32));
  return g;
}

function target() {
  const g = new THREE.Group(); const cols = ['#ff7800', '#ffffff', '#ff7800', '#ffffff', '#ff7800'];
  cols.forEach((c, i) => { const m = mesh(new THREE.CylinderGeometry(2 - i * 0.4, 2 - i * 0.4, 0.4, 128).rotateX(Math.PI / 2), mat(c), 0, 0, i * 0.09); g.add(m); });
  const dart = new THREE.Group();
  dart.add(mesh(new THREE.ConeGeometry(0.06, 0.6, 24), metal('#cfd4ff'), 0, -0.3, 0), mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.95, 32), metal(C.gold), 0, 0.45, 0), mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 24), mat(C.navy), 0, 1.3, 0));
  const fl = new THREE.Shape(); fl.moveTo(0, 0); fl.lineTo(0.42, 0.35); fl.lineTo(0.42, 0.95); fl.lineTo(0, 0.7);
  for (let i = 0; i < 4; i++) { const f = group(mesh(new THREE.ExtrudeGeometry(fl, { depth: 0.04, bevelSize: 0.015, bevelThickness: 0.015 }), mat('#2e7bff'), 0.02, 1.35, -0.02)); f.rotation.y = i * Math.PI / 2 + 0.5; dart.add(f); }
  dart.rotation.set(1.0, 0, -0.62); at(dart, 0, 0, 1.05, 1.15); g.add(dart);
  return g;
}

function paw3() {
  const m = mat('#ffffff', { roughness: 0.42, clearcoat: 0.55 }); const g = new THREE.Group(); const e = (x, y, z, a, b, c, mm = m) => { const s = mesh(sphere(1), mm, x, y, z); s.scale.set(a, b, c); g.add(s); };
  e(0, 0, 0, 3.1, 2.5, 2.6); e(-1.7, -0.5, 1.7, 1.2, 1.5, 1.4); e(0, -0.6, 2.1, 1.25, 1.6, 1.45); e(1.7, -0.5, 1.7, 1.2, 1.5, 1.4);
  return g;
}

// ---- Midnight Market ----
const extrude = (shape, depth, bevel, m, x = 0, y = 0, z = 0) => mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 32 }), m, x, y, z - depth / 2);
const lathe = (pts, m) => mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(80), 96), m);
const scaled = (o, x, y, z) => { o.scale.set(x, y, z); return o; };
const tube = (pts, r, m) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 60, r, 16), m);

function lemon() {
  const g = new THREE.Group(); const skin = mat('#ffd21f', { roughness: 0.42, emissive: '#a86a00', emissiveIntensity: 0.2 });
  g.add(lathe([[0.02, -2.15], [0.3, -1.95], [0.8, -1.55], [1.45, -0.75], [1.58, 0], [1.45, 0.75], [0.8, 1.55], [0.3, 1.95], [0.02, 2.15]], skin));
  const leaf = new THREE.Shape(); leaf.moveTo(0, 0); leaf.quadraticCurveTo(0.7, 0.75, 1.7, 0.3); leaf.quadraticCurveTo(0.9, -0.45, 0, 0);
  g.add(rot(extrude(leaf, 0.08, 0.05, mat('#2fbf4b'), 0.05, 2.0, 0.1), 0, 0, -0.15)); return g;
}
function milk() {
  const g = new THREE.Group(); const white = mat('#ffffff', { roughness: 0.4 }), blue = mat('#2e8bff');
  g.add(mesh(rbox(2.2, 2.5, 2.2, 0.12), white, 0, -0.7, 0), mesh(rbox(2.24, 0.75, 2.24, 0.12), blue, 0, -1.4, 0));
  const roof = new THREE.Shape(); roof.moveTo(-1.08, 0); roof.lineTo(1.08, 0); roof.lineTo(0.12, 1.15); roof.lineTo(-0.12, 1.15);
  g.add(rot(extrude(roof, 2.05, 0.05, blue, 0, 0.55, 0), 0, 0, 0), mesh(rbox(0.3, 0.55, 2.2, 0.08), white, 0, 1.85, 0));
  const paw = pawMesh(mat(C.orange)); at(paw, 0, -0.32, 1.1, 0.75); g.add(paw); return g;
}
function can() {
  const g = new THREE.Group(); const tin = metal('#d6dcf5', { metalness: 0.7, roughness: 0.25 }), wrap = mat('#0fb89a');
  const oval = (w, h) => cardShape(w, h, Math.min(w, h) * 0.48);
  g.add(extrude(oval(4.2, 2.9), 0.9, 0.08, wrap), extrude(oval(4.36, 3.06), 0.1, 0.07, tin, 0, 0, 0.5), extrude(oval(4.36, 3.06), 0.1, 0.07, tin, 0, 0, -0.5), extrude(oval(3.7, 2.4), 0.06, 0.03, mat('#0a8f7c'), 0, 0, 0.62));
  g.add(at(rot(fish('#ffd23f', '#ff8a1f'), 0, 0, 0), -0.1, 0, 0.72, 0.62));
  return g;
}
function fish(body = '#2ea0ff', fin = '#ffb21f') {
  const g = new THREE.Group(); const f = mat(fin), b = mat(body, { roughness: 0.2 });
  g.add(scaled(mesh(sphere(1), b), 1.75, 1.15, 0.72));
  const tail = new THREE.Shape(); tail.moveTo(0, 0); tail.quadraticCurveTo(-0.6, 0.9, -1.3, 1.15); tail.quadraticCurveTo(-0.85, 0, -1.3, -1.15); tail.quadraticCurveTo(-0.6, -0.9, 0, 0);
  g.add(extrude(tail, 0.14, 0.09, f, -1.35, 0, 0));
  const top = new THREE.Shape(); top.moveTo(-0.9, 0); top.quadraticCurveTo(-0.6, 1.0, 0.5, 0.75); top.quadraticCurveTo(0.45, 0.3, 0.8, 0); top.closePath();
  g.add(extrude(top, 0.12, 0.08, f, 0, 0.92, 0));
  g.add(rot(scaled(mesh(sphere(1), f, 0.1, -0.35, 0.72), 0.5, 0.26, 0.1), 0, 0, 0.5));
  g.add(scaled(mesh(sphere(1), mat('#fff3df'), 0.25, -0.5, 0.12), 1.25, 0.62, 0.62));
  g.add(mesh(sphere(0.33), mat('#ffffff'), 1.0, 0.28, 0.5), mesh(sphere(0.2), mat(C.ink), 1.1, 0.28, 0.71), mesh(sphere(0.07), glow('#ffffff', 0.8), 1.16, 0.37, 0.88));
  return g;
}
function shell() {
  const g = new THREE.Group(); const N = 9;
  for (let i = 0; i < N; i++) {
    const a = (i / (N - 1) - 0.5) * 2.5; const len = 3.1 - Math.abs(a) * 0.55; const rib = mesh(sphere(1), mat(i % 2 ? '#ff5fa8' : '#ff8fc4'));
    scaled(rib, 0.36, len / 2, 0.42); const h = group(rib); rib.position.y = len / 2; at(h, 0, -1.6, 0.25 - Math.abs(a) * 0.12); h.rotation.z = -a; g.add(h);
  }
  g.add(mesh(rbox(1.7, 0.55, 0.6, 0.2), mat('#ff3d8f'), 0, -1.65, 0.2), mesh(sphere(0.42), mat('#fffaf2', { roughness: 0.08, metalness: 0.15 }), 0, -1.2, 0.85)); return g;
}
function sushi() {
  const g = new THREE.Group(); const rice = mat('#ffffff', { roughness: 0.75, clearcoat: 0.2 });
  g.add(mesh(rbox(3.7, 1.3, 1.9, 0.55), rice, 0, -0.7, 0));
  for (let i = 0; i < 90; i++) { const a = i * 2.4, r = Math.sqrt(i / 90); g.add(rot(scaled(mesh(sphere(1), rice, Math.cos(a) * r * 1.7, -0.75 + Math.sin(i * 7) * 0.45, 0.82 + Math.sin(i * 3) * 0.1), 0.2, 0.1, 0.1), 0, 0, i)); }
  const top = new THREE.Group(); const fillet = mat('#ff6a2b', { roughness: 0.2, emissive: '#a02a00', emissiveIntensity: 0.25 });
  top.add(mesh(rbox(4.2, 0.8, 2.15, 0.36), fillet));
  for (let i = -2; i <= 2; i++) top.add(rot(mesh(rbox(0.13, 0.84, 2.2, 0.06), mat('#ffd9bd'), i * 0.75, 0.01, 0), 0, 0.35, -0.25));
  at(top, 0, 0.32, 0); g.add(top, mesh(rbox(0.85, 2.08, 2.3, 0.1), mat('#13251f', { roughness: 0.55 }), 0, -0.3, 0)); return g;
}
function crab() {
  const g = new THREE.Group(); const red = mat('#ff3030', { roughness: 0.25 }), dark = mat('#d0121f');
  g.add(scaled(mesh(sphere(1), red, 0, -0.35, 0), 1.65, 1.1, 0.95));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) g.add(tube([[s * 1.2, -0.6 - i * 0.2, 0], [s * (2.05 - i * 0.18), -0.55 - i * 0.42, 0.1], [s * (2.25 - i * 0.3), -1.25 - i * 0.36, 0.2]], 0.14, dark));
    g.add(tube([[s * 1.3, 0, 0.1], [s * 1.95, 0.3, 0.25], [s * 1.85, 0.95, 0.3]], 0.2, dark));
    const claw = new THREE.Shape(); claw.absarc(0, 0, 0.75, 0.35 * Math.PI, 2.1 * Math.PI); claw.lineTo(0.05, 0.05); claw.closePath();
    const c = extrude(claw, 0.35, 0.12, red); c.rotation.set(0, s < 0 ? Math.PI : 0, 0.35); at(c, s * 1.72, 1.45, 0.35); g.add(c);
    g.add(tube([[s * 0.45, 0.5, 0.3], [s * 0.5, 0.95, 0.4]], 0.1, dark), mesh(sphere(0.33), mat('#ffffff'), s * 0.5, 1.08, 0.45), mesh(sphere(0.18), mat(C.ink), s * 0.46, 1.08, 0.7));
  }
  g.add(tube([[-0.45, -0.45, 0.9], [0, -0.68, 0.98], [0.45, -0.45, 0.9]], 0.06, mat('#7a0010'))); return g;
}
function bell() {
  const gold = metal('#ffc02e', { metalness: 0.6, roughness: 0.18, emissive: '#a34a00', emissiveIntensity: 0.4 }); const g = group(mesh(sphere(1.6), gold));
  const band = mesh(new THREE.TorusGeometry(1.6, 0.14, 24, 128), gold); band.rotation.x = Math.PI / 2; g.add(band);
  g.add(mesh(rbox(0.26, 1.1, 0.3, 0.12), mat('#3a1500'), 0, -0.85, 1.36), mesh(sphere(0.3), mat('#3a1500'), 0, -0.42, 1.48));
  g.add(mesh(new THREE.TorusGeometry(0.36, 0.13, 20, 48), gold, 0, 1.9, 0));
  for (const s of [-1, 1]) g.add(rot(scaled(mesh(sphere(1), mat('#ff2f5e'), s * 0.78, 1.55, 0.55), 0.75, 0.42, 0.32), 0, 0, s * 0.35)); g.add(mesh(sphere(0.3), mat('#d0123f'), 0, 1.5, 0.75));
  return g;
}
function lantern() {
  const paper = mat('#ff4a1c', { roughness: 0.5, clearcoat: 0.3, emissive: '#ff3a00', emissiveIntensity: 0.55 }), gold = metal(C.gold);
  const pts = []; for (let i = 0; i <= 120; i++) { const t = i / 120, y = (t - 0.5) * 3; pts.push(new THREE.Vector2(0.75 + 1.0 * Math.sin(t * Math.PI) ** 0.7 + 0.05 * Math.cos(t * Math.PI * 18), y)); }
  const g = group(mesh(new THREE.LatheGeometry(pts, 96), paper));
  for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.32, 64), gold, 0, s * 1.55, 0));
  g.add(mesh(new THREE.TorusGeometry(0.32, 0.07, 16, 48), gold, 0, 2.0, 0), mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.75, 32), mat('#ffb21f'), 0, -2.1, 0)); return g;
}
function crate() {
  const wood = mat('#c9742c', { roughness: 0.65, clearcoat: 0.15 }), dark = mat('#96501a', { roughness: 0.7, clearcoat: 0.1 }); const g = new THREE.Group();
  for (const z of [-1, 1]) for (let i = 0; i < 3; i++) g.add(mesh(rbox(4, 0.52, 0.16, 0.05), wood, 0, -0.62 + i * 0.6, z));
  for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) g.add(mesh(rbox(0.16, 0.52, 2, 0.05), wood, s * 1.95, -0.62 + i * 0.6, 0)); for (const z of [-1.08, 1.08]) g.add(mesh(rbox(0.3, 1.9, 0.14, 0.05), dark, s * 1.75, -0.02, z)); }
  g.add(mesh(rbox(3.8, 1.2, 1.9, 0.05), mat('#dff4ff', { roughness: 0.3 }), 0, -0.1, 0)); return g;
}
// ---- Yarn Burst ----
function yarnBall(color) {
  const m = mat(color, { roughness: 0.7, clearcoat: 0.15, side: THREE.DoubleSide }); const g = group(mesh(sphere(1.78), m)); const axes = [[0.2, 0.3, 0], [1.2, 0.5, 0.4], [0.5, 1.4, 0.9], [2.1, 0.2, 1.3]];
  axes.forEach(([a, b, c]) => { const h = new THREE.Group(); for (let i = -4; i <= 4; i++) { const y = i * 0.2; const t = mesh(new THREE.TorusGeometry(Math.sqrt(1.82 ** 2 - y * y), 0.105, 12, 120), m, 0, 0, y); h.add(t); } h.rotation.set(a, b, c); g.add(h); });
  g.add(tube([[1.2, -1.3, 0.5], [1.9, -1.9, 0.6], [2.4, -1.75, 0.5], [2.5, -2.2, 0.4]], 0.11, m)); return g;
}
const YARN = ['#19d39a', '#2e8bff', '#ffd021', '#ff5fa8', '#8b4dff', '#ff6d12'];
// ---- Keno, Wheel, Towers, Street Cat ----
function ball(n, color) {
  const t = tex(1024, 512, (x) => { x.fillStyle = color; x.fillRect(0, 0, 1024, 512); x.fillStyle = '#fff'; x.beginPath(); x.arc(256, 256, 118, 0, 7); x.fill(); x.fillStyle = C.ink; x.font = '800 118px Unbounded'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 256, 262); });
  return mesh(sphere(1.25), mat('#ffffff', { map: t, roughness: 0.14 }));
}
function wheelOf() {
  const cols = ['#ff7800', '#ffffff', '#7a3cff', '#ffd23f', '#14c98a', '#ffffff', '#ff2f5e', '#ffd23f', '#2e8bff', '#ffffff']; const g = new THREE.Group(); const n = cols.length, gold = metal(C.gold);
  cols.forEach((c, i) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(Math.cos(i / n * Math.PI * 2) * 2, Math.sin(i / n * Math.PI * 2) * 2); s.absarc(0, 0, 2, i / n * Math.PI * 2, (i + 1) / n * Math.PI * 2); s.closePath(); g.add(extrude(s, 0.3, 0.02, mat(c))); const a = i / n * Math.PI * 2; g.add(mesh(sphere(0.12), glow('#fff2c0', 0.8), Math.cos(a) * 2.16, Math.sin(a) * 2.16, 0.28)); });
  g.add(mesh(new THREE.TorusGeometry(2.16, 0.2, 32, 160), gold), mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.35, 64).rotateX(Math.PI / 2), gold, 0, 0, 0.25)); const paw = pawMesh(mat('#ffffff')); g.add(at(paw, 0, 0, 0.44, 0.42));
  const p = new THREE.Shape(); p.moveTo(-0.4, 0.5); p.lineTo(0.4, 0.5); p.lineTo(0, -0.45); p.closePath(); g.add(extrude(p, 0.25, 0.08, mat('#ff2f5e'), 0, 2.3, 0.45)); return g;
}
function towerOf() {
  const g = new THREE.Group(); const cols = ['#7a3cff', '#2e8bff', '#14c98a'];
  cols.forEach((c, i) => { for (const s of [-1, 0, 1]) g.add(mesh(rbox(0.98, 0.92, 1.3, 0.16), mat(s === (i % 3) - 1 ? '#ffb21f' : c), s * 1.03, -1.75 + i * 1.0, 0)); });
  const c = catHead(); g.add(at(rot(c, 0.05, -0.15, 0), 0, 1.6, 0.2, 0.078)); return g;
}
function car(color = '#ff2f5e') { // seen from above, nose towards the viewer's bottom edge
  const g = new THREE.Group(); const b = mat(color), glass = mat('#16204a', { roughness: 0.05 });
  g.add(mesh(rbox(2.3, 4.3, 0.95, 0.42), b), mesh(rbox(1.85, 2.2, 0.8, 0.34), b, 0, 0.35, 0.62), mesh(rbox(1.6, 0.6, 0.2, 0.09), glass, 0, -0.72, 0.78), mesh(rbox(1.5, 0.4, 0.2, 0.09), glass, 0, 1.4, 0.76));
  for (const s of [-1, 1]) { g.add(mesh(rbox(0.12, 1.2, 0.4, 0.05), glass, s * 0.9, 0.35, 0.6), mesh(sphere(0.24), glow('#fff3b0', 1), s * 0.72, -2.02, 0.25), mesh(rbox(0.4, 0.14, 0.24, 0.05), glow('#ff2020', 1), s * 0.72, 2.12, 0.2)); for (const y of [-1.3, 1.3]) g.add(mesh(rbox(0.3, 0.95, 0.7, 0.12), mat('#0b0d24'), s * 1.12, y, -0.3)); }
  g.add(mesh(rbox(0.3, 4.32, 0.97, 0.05), mat('#ffffff'), 0, 0, 0.01)); return g;
}
const arrow = (color) => { const s = new THREE.Shape(); s.moveTo(0, 1); s.lineTo(0.95, 0); s.lineTo(0.4, 0); s.lineTo(0.4, -0.9); s.lineTo(-0.4, -0.9); s.lineTo(-0.4, 0); s.lineTo(-0.95, 0); s.closePath(); return extrude(s, 0.3, 0.1, mat(color)); };

// VIP badge: the cat's silhouette cut from thick metal, with a paw in relief.
function badge(metalColor, face, pawColor, o = {}) {
  const pts = new THREE.Shape(); const P = (x, y) => [(x - 16) * 0.13, (16 - y) * 0.13];
  pts.moveTo(...P(4.6, 13.2)); pts.lineTo(...P(5.6, 3.6)); pts.quadraticCurveTo(...P(5.9, 2.4), ...P(6.9, 3)); pts.lineTo(...P(12.6, 7.4)); pts.quadraticCurveTo(...P(16, 6.4), ...P(19.4, 7.4));
  pts.lineTo(...P(25.1, 3)); pts.quadraticCurveTo(...P(26.1, 2.4), ...P(26.4, 3.6)); pts.lineTo(...P(27.4, 13.2)); pts.quadraticCurveTo(...P(29.2, 16.4), ...P(28.6, 20)); pts.quadraticCurveTo(...P(27.2, 28.6), ...P(16, 28.6)); pts.quadraticCurveTo(...P(4.8, 28.6), ...P(3.4, 20)); pts.quadraticCurveTo(...P(2.8, 16.4), ...P(4.6, 13.2));
  const ext = (d, b) => new THREE.ExtrudeGeometry(pts, { depth: d, bevelSize: b, bevelThickness: b, bevelSegments: 10, curveSegments: 40 });
  const rimM = metal(metalColor, { metalness: 0.72, roughness: 0.2, ...o }); const g = group(mesh(ext(0.34, 0.16), rimM, 0, 0, -0.34));
  const inner = mesh(ext(0.06, 0.05), mat(face, { roughness: 0.25, ...(o.face ?? {}) }), 0, -0.02, 0.17); inner.scale.set(0.84, 0.84, 1); g.add(inner);
  g.add(at(pawMesh(metal(pawColor, { metalness: 0.5, roughness: 0.2 })), 0, -0.42, 0.32, 0.95));
  return at(rot(g, 0.08, -0.42, 0.04), 0, 0.05, 0, 1.45);
}

const catLayer = (eyes) => () => at(rot(catHead({ eyes }), 0.06, -0.2, 0.03), 0, 0.42, 0, 0.165);

export const SCENES = {
  vip1: () => badge('#d98a4e', '#7a3410', '#ffc79a', { emissive: '#5a2000', emissiveIntensity: 0.35 }),
  vip2: () => badge('#e4e9f7', '#5b678f', '#ffffff', { emissive: '#56607f', emissiveIntensity: 0.3 }),
  vip3: () => badge('#ffc02e', '#e8590c', '#ffe7a8', { emissive: '#a34a00', emissiveIntensity: 0.4 }),
  vip4: () => badge('#a9f0e6', '#0b6f86', '#e9fffb', { emissive: '#1d7f86', emissiveIntensity: 0.35 }),
  vip5: () => badge('#c9b6ff', '#5a1fe0', '#ffffff', { emissive: '#5b2be0', emissiveIntensity: 0.5 }),
  'cat-head': catLayer('iris'),
  'cat-blink': catLayer('closed'),
  'cat-paws': () => group(at(rot(paw3(), 0.1, 0.2, 0.1), -1.35, -1.8, 1.25, 0.2), at(rot(paw3(), 0.1, -0.1, -0.1), 1.0, -1.85, 1.35, 0.2)),
  lemon: () => at(rot(lemon(), 0.15, 0, -0.75), -0.1, -0.1, 0, 1.05),
  milk: () => at(rot(milk(), 0.3, -0.5, 0.08), 0, 0, 0, 1.0),
  can: () => at(rot(can(), -0.25, -0.35, 0.12), 0, 0, 0, 1.08),
  shell: () => at(rot(shell(), 0, -0.2, 0.08), 0, 0.15, 0, 1.3),
  sushi: () => at(rot(sushi(), 0.35, -0.35, 0.1), 0, 0.15, 0, 1.08),
  fish: () => at(rot(fish(), 0.05, -0.35, 0.12), 0.35, -0.1, 0, 1.4),
  crab: () => at(rot(crab(), 0.05, -0.12, 0), 0, 0.05, 0, 1.0),
  bell: () => at(rot(bell(), 0.1, -0.2, 0.1), 0, -0.25, 0, 1.12),
  lantern: () => at(rot(lantern(), 0.12, 0, 0), 0, 0.1, 0, 1.08),
  paw: () => at(rot(pawMesh(mat('#ff9ccb', { emissive: '#c0306a', emissiveIntensity: 0.3 })), 0, -0.2, 0.1), 0, 0, 0, 2.6),
  market: () => group(at(rot(crate(), 0.25, -0.4, 0), 0, -1.3, 0, 0.98), at(rot(fish(), 0, -0.3, 0.75), -0.75, 0.35, 0.5, 0.85), at(rot(crab(), 0, -0.2, -0.15), 0.95, 0.05, 0.9, 0.62), at(rot(lantern(), 0.1, 0, 0.12), 0.9, 1.75, -0.8, 0.62)),
  yarn: () => group(at(yarnBall(YARN[3]), -0.95, 0.95, -0.9, 0.72), at(yarnBall(YARN[1]), 1.25, 0.85, -0.7, 0.66), at(yarnBall(YARN[5]), 0, -0.75, 0.6, 0.86)),
  ...Object.fromEntries(YARN.map((c, i) => [`yarn${i}`, () => at(rot(yarnBall(c), i * 0.5, i * 0.8, 0), -0.1, 0.05, 0, 1.18)])),
  catwalk: () => group(at(rot(catHead(), 0.05, -0.2, 0.05), 0, 0.75, 0, 0.12), at(rot(gem('#19f0a0', '#00915e'), 0.35, 0.3, -0.2), -1.5, -1.35, 0.6, 0.72), at(rot(crown(), 0.3, 0.2, -0.15), 1.45, -1.35, 0.6, 0.6), at(rot(coin(true), 0.1, -0.25, 0), 0, -1.7, 1.3, 0.55)),
  keno: () => group(at(rot(ball('7', '#ff7800'), 0.05, -0.2, 0.1), -0.7, -0.75, 0.7, 1.12), at(rot(ball('40', '#14c98a'), 0, 0.1, -0.12), 1.25, 0.05, -0.4, 0.95), at(rot(ball('23', '#ff2f5e'), 0, -0.1, 0.15), -0.35, 1.45, -0.7, 0.88)),
  wheel: () => at(rot(wheelOf(), -0.1, -0.35, 0.05), 0, -0.2, 0, 1.0),
  hilo: () => group(at(rot(card('7', 'heart', '#e8213f'), -0.05, -0.25, 0.06), -0.55, 0, 0, 1.25), at(rot(arrow('#14c98a'), 0, -0.3, 0), 1.4, 1.05, 0.7, 0.85), at(rot(arrow('#ff2f5e'), 0, -0.3, Math.PI), 1.4, -1.05, 0.7, 0.85)),
  towers: () => at(rot(towerOf(), 0.12, -0.45, 0.04), 0, -0.1, 0, 1.12),
  street: () => group(at(rot(car('#2e8bff'), -0.75, 0.25, 0.5), 0.95, 0.75, -0.6, 0.72), at(rot(catHead(), 0.05, -0.2, 0.05), -0.75, -0.95, 1, 0.095)),
  car: () => at(rot(car(), -0.25, 0, 0), 0, 0, 0, 1.1),
  dice: () => group(at(rot(die('#ffffff', C.ink), 0.42, -0.55, 0.12), -0.75, -0.35, 0, 1), at(rot(die(C.orange, '#ffffff'), 0.7, 0.6, -0.35), 1.25, 1.35, -0.8, 0.78)),
  crash: () => rot(at(rocket(), 0, 0.35, 0, 1.05), 0.12, -0.35, -0.72),
  mines: () => group(rot(at(gem('#19f0a0', '#00915e'), -0.75, 0.75, 0, 1.2), 0.38, 0.3, 0.16), at(rot(bomb(), 0.15, -0.3, -0.12), 1.05, -0.95, 0.9, 0.92)),
  plinko: () => at(rot(plinko(), -0.3, -0.5, 0.1), 0, 0, 0, 0.88),
  limbo: () => at(rot(target(), -0.1, -0.5, 0), -0.15, -0.2, 0, 1.1),
  blackjack: () => group(at(rot(card('K', 'heart', '#e8213f'), -0.1, -0.35, -0.22), 1.0, 0.3, -0.3, 1.15), at(rot(card('A', 'spade', C.ink), -0.1, -0.3, 0.16), -0.85, -0.25, 0.4, 1.15)),
  roulette: () => at(rot(roulette(), 0.85, 0.3, 0.18), 0, 0, 0, 0.92),
  coinflip: () => group(at(rot(coin(true), 0.3, 0.75, 0.2), 1.25, 1.2, -1.1, 0.75), at(rot(coin(false), 0.12, -0.5, 0.08), -0.45, -0.35, 0.2, 1.22)),
  baccarat: () => { const g = group(at(rot(card('9', 'diamond', '#e8213f'), -0.1, -0.35, -0.2), 0.75, 0.5, -0.6, 1.1)); [['#ff7800'], ['#ffffff', '#ff7800'], ['#7a3cff'], ['#ff7800']].forEach(([a, b], i) => { const c = chip(a, b); c.rotation.y = i * 0.7; at(c, i % 2 * 0.08, i * 0.29, 0); g.add(at(rot(group(c), 0.42, 0, 0.1), -0.85, -1.5, 1.1)); }); return g; },
  crown: () => at(rot(crown(), 0.3, 0.3, -0.12), 0, -0.25, 0, 1.12),
  gift: () => at(rot(gift(), 0.42, -0.6, 0.06), 0, -0.15, 0, 1.05),
  chip: () => at(rot(chip(C.orange), 1.0, 0, 0.45), 0, 0, 0, 1.9),
  gem: () => at(rot(gem('#19f0a0', '#00915e'), 0.35, 0.3, 0.12), 0, 0.3, 0, 1.6),
  bomb: () => at(rot(bomb(), 0.1, -0.3, 0), -0.05, -0.45, 0, 1.35),
  rocket: () => rot(at(rocket(), 0, 0.5, 0, 1.05), 0.12, -0.35, -Math.PI / 4),
  heads: () => at(coin(false), 0, 0, 0, 1.55),
  tails: () => at(coin(true), 0, 0, 0, 1.55),
  cat: () => { const h = catHead(); at(rot(h, 0.06, -0.2, 0.03), 0, 0.42, 0, 0.165); const l = at(rot(paw3(), 0.1, 0.2, 0.1), -1.35, -1.8, 1.25, 0.2); const r = at(rot(paw3(), 0.1, -0.1, -0.1), 1.0, -1.85, 1.35, 0.2); return group(h, l, r); },
};

export async function render(name, size) {
  await Promise.all(['700', '800'].map((w) => document.fonts.load(`${w} 40px Unbounded`)));
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(size, size); r.setClearColor(0, 0);
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const s = new THREE.Scene(); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; s.environmentIntensity = 0.52;
  const key = new THREE.DirectionalLight('#fff4e4', 1.75); key.position.set(-4, 7, 8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); s.add(key);
  const rim = new THREE.DirectionalLight('#8f7bff', name.startsWith('cat') && name !== 'catwalk' ? 0.9 : 2.6); rim.position.set(6, 2, -5); s.add(rim);
  const warm = new THREE.DirectionalLight('#ff8a3a', 1.5); warm.position.set(-6, -3, -3); s.add(warm);
  const subject = SCENES[name](); s.add(subject);
  const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 100); cam.position.set(0, 0, 13.2); cam.updateMatrixWorld(); subject.updateMatrixWorld(true);
  subject.traverse((o) => { if (o.name.startsWith('pupil')) { const v = o.getWorldPosition(new THREE.Vector3()).project(cam); console.info(o.name, ((v.x + 1) * 50).toFixed(2), ((1 - v.y) * 50).toFixed(2)); } }); r.render(s, cam);
  const o = document.createElement('canvas'); o.width = o.height = size / 2; const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(r.domElement, 0, 0, size / 2, size / 2);
  const url = o.toDataURL('image/webp', 0.88); r.dispose(); r.forceContextLoss(); return url;
}
