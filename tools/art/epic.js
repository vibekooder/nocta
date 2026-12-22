// Artwork for the three showpiece slots: Stormclaw, Ember Wyrm and Abyss Eight. Characters are rendered in layers
// (body, head, arm, jaw, neck piece) that the slot stage moves on its own.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { kit } from './scenes.js';

const { tex, mat, metal, glow, goldMat, mesh, group, at, rot, scaled, rbox, sphere, extrude, lathe, tube, poly, catHead } = kit;
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const jewel = (color, dark, o = {}) => { const m = mat(color, { roughness: 0.05, metalness: 0.25, emissive: dark, emissiveIntensity: 0.55, envMapIntensity: 1.9, ...o }); m.color.multiplyScalar(0.82); m.emissiveIntensity *= 0.42; return m; };
let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** A tube that thins from r0 to r1 along its points; `bump` adds rings. */
function horn3(pts, r0, r1, m, { rings = 0, bump = 0.08, pow = 1 } = {}) {
  const N = 90, M = 28; const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))); const f = curve.computeFrenetFrames(N); const pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = curve.getPointAt(t); const r = (r0 + (r1 - r0) * t ** pow) * (1 + (rings ? bump * Math.sin(t * rings * Math.PI * 2) : 0));
    for (let j = 0; j < M; j++) { const a = j / M * Math.PI * 2; const v = p.clone().addScaledVector(f.normals[i], Math.cos(a) * r).addScaledVector(f.binormals[i], Math.sin(a) * r); pos.push(v.x, v.y, v.z); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; idx.push(a, b, a + M, b, b + M, a + M); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const end = curve.getPointAt(1); const o = group(mesh(g, m), mesh(sphere(r1), m, end.x, end.y, end.z)); o.children[0].material.side = THREE.DoubleSide; return o;
}
const ngon = (n, r, turn = 0, sx = 1, sy = 1) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2 + turn; return [Math.cos(a) * r * sx, Math.sin(a) * r * sy]; });
/** Closed shape with rounded corners. */
function soft(pts, r) {
  const s = new THREE.Shape(); const n = pts.length;
  pts.forEach((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; const to = (q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * r / d, p[1] + (q[1] - p[1]) * r / d]; }; const u = to(a), v = to(b); s[i ? 'lineTo' : 'moveTo'](...u); s.quadraticCurveTo(...p, ...v); });
  s.closePath(); return s;
}
const bolt = (k = 1) => [[0.15, 1.6], [0.75, 1.6], [0.3, 0.45], [0.85, 0.45], [-0.35, -1.7], [-0.05, -0.2], [-0.65, -0.2]].map(([x, y]) => [x * k, y * k]);

// ---- Stormclaw ----
function rune(pts, color, dark, light, glyph) {
  const g = group(extrude(soft(pts.map(([x, y]) => [x * 1.16, y * 1.16]), 0.3), 0.34, 0.16, goldMat(), 0, 0, -0.16), extrude(soft(pts, 0.28), 0.5, 0.26, jewel(color, dark), 0, 0, 0.1));
  const l = glow(light, 1.5); glyph.forEach((line) => g.add(tube(line.map(([x, y]) => [x, y, 0.66]), 0.11, l))); return g;
}
function drum() {
  const g = new THREE.Group(); const gold = goldMat(); const red = mat('#1f4fd8', { roughness: 0.28 });
  g.add(lathe([[1.3, -1.15], [1.62, -0.5], [1.68, 0], [1.62, 0.5], [1.3, 1.15]], red));
  for (const s of [-1, 1]) { const t = mesh(new THREE.TorusGeometry(1.38, 0.2, 24, 96), gold, 0, s * 1.15, 0); t.rotation.x = Math.PI / 2; g.add(t); g.add(mesh(new THREE.CylinderGeometry(1.34, 1.34, 0.12, 96), mat('#fff0d2', { roughness: 0.5 }), 0, s * 1.2, 0)); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, b = (i + 0.5) / 10 * Math.PI * 2; g.add(tube([[Math.cos(a) * 1.42, 1.05, Math.sin(a) * 1.42], [Math.cos((a + b) / 2) * 1.72, 0, Math.sin((a + b) / 2) * 1.72], [Math.cos(b) * 1.42, -1.05, Math.sin(b) * 1.42]], 0.07, gold)); }
  const e = extrude(poly(bolt(0.55)), 0.1, 0.05, glow('#ffe14a', 0.9)); e.position.set(0, 0, 1.74); g.add(e); return g;
}
function hammer() {
  const steel = metal('#8fb0e8', { metalness: 0.7, roughness: 0.22 }), gold = goldMat(); const g = new THREE.Group();
  g.add(mesh(rbox(3.0, 1.5, 1.5, 0.26), steel, 0, 0.95, 0));
  for (const s of [-1, 1]) g.add(mesh(rbox(0.42, 1.78, 1.78, 0.16), gold, s * 1.32, 0.95, 0));
  g.add(mesh(rbox(0.7, 1.74, 1.72, 0.14), gold, 0, 0.95, 0), mesh(new THREE.CylinderGeometry(0.22, 0.25, 2.7, 40), mat('#6b2d14', { roughness: 0.6 }), 0, -1.1, 0), mesh(sphere(0.36), gold, 0, -2.45, 0));
  for (let i = 0; i < 5; i++) { const t = mesh(new THREE.TorusGeometry(0.25, 0.06, 12, 40), gold, 0, -0.35 - i * 0.42, 0); t.rotation.x = Math.PI / 2; g.add(t); }
  const e = extrude(poly(bolt(0.4)), 0.08, 0.04, glow('#7ff0ff', 1.3)); e.position.set(0, 0.95, 0.92); g.add(e); return g;
}
function helm(wing = true) {
  const steel = metal('#5b7cff', { metalness: 0.55, roughness: 0.2, side: THREE.DoubleSide }), gold = goldMat(); const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(1.45, 72, 48, 0, Math.PI * 2, 0, Math.PI * 0.56), steel, 0, 0, 0)); const rim = mesh(new THREE.TorusGeometry(1.44, 0.2, 24, 96), gold, 0, -0.22, 0); rim.rotation.x = Math.PI / 2; g.add(rim);
  g.add(tube([[0, -0.1, 1.5], [0, 0.9, 1.22], [0, 1.52, 0.1], [0, 1.0, -1.15]], 0.18, gold), mesh(rbox(0.36, 1.1, 0.26, 0.1), gold, 0, -0.6, 1.46), scaled(mesh(sphere(1), jewel('#ff3355', '#a00020'), 0, 0.12, 1.56), 0.32, 0.4, 0.2));
  if (wing) for (const s of [-1, 1]) g.add(horn3([[s * 1.25, 0.15, 0.2], [s * 2.05, 0.35, 0.3], [s * 2.35, 1.2, 0.35], [s * 1.95, 2.0, 0.4]], 0.42, 0.05, mat('#fff0d2', { roughness: 0.3 }), { rings: 6, bump: 0.05 }));
  return g;
}
function stormEye() {
  const g = new THREE.Group();
  for (let k = 0; k < 3; k++) for (let i = 0; i < 26; i++) { const t = i / 26, a = t * Math.PI * 1.5 + k * Math.PI * 2 / 3, r = 1.25 + t * 0.85; g.add(mesh(sphere(0.52 * (1 - t) ** 0.7 + 0.08), mat(i % 3 ? '#8f7bff' : '#d9d2ff', { roughness: 0.6, emissive: '#3a1fc0', emissiveIntensity: 0.55 }), Math.cos(a) * r, Math.sin(a) * r, -0.2 + 0.25 * Math.sin(i))); }
  g.add(mesh(new THREE.TorusGeometry(1.28, 0.2, 24, 96), goldMat(), 0, 0, 0.62), scaled(mesh(sphere(1.15), jewel('#ffe23d', '#ff9a00', { emissiveIntensity: 0.9 }), 0, 0, 0.2), 1, 1, 0.6), scaled(mesh(sphere(1), mat('#0b0628', { roughness: 0.05 }), 0, 0, 0.78), 0.24, 0.92, 0.16), scaled(mesh(sphere(1), glow('#ffffff', 1), 0.42, 0.48, 0.92), 0.17, 0.2, 0.06));
  return g;
}
function orb(color, dark) {
  const g = new THREE.Group(); const gold = goldMat();
  g.add(mesh(sphere(1.5), jewel(color, dark, { emissiveIntensity: 0.95 })));
  for (let i = 0; i < 4; i++) { const h = group(horn3([[1.05, 1.55, -0.35], [1.62, 0.85, 0.3], [1.5, 0.35, 0.9]], 0.3, 0.05, gold)); h.rotation.z = i * Math.PI / 2; g.add(h); }
  g.add(mesh(new THREE.TorusGeometry(1.62, 0.17, 24, 120), gold, 0, 0, -0.2), rot(scaled(mesh(sphere(1), glow('#ffffff', 0.55), -0.62, 0.78, 1.16), 0.42, 0.22, 0.06), -0.4, -0.3, 0.6)); return g;
}
const tint = (o, from, to, em) => { o.traverse((m) => { if (m.material?.color && `#${m.material.color.getHexString()}` === from) { m.material.color.set(to); if (em) { m.material.emissive.set(em); m.material.emissiveIntensity = 0.9; } } }); return o; };
const stormHead = () => {
  const g = new THREE.Group(); const head = tint(catHead({ coat: ['#5a6fd6', '#2a3798'], stripe: '#141b5e', face: '#eef2ff' }), '#ffb21f', '#4fe8ff', '#00a8ff'); g.add(at(head, 0, 0, 0, 0.155));
  for (const s of [-1, 1]) g.add(rot(scaled(mesh(sphere(1), mat('#1b2478', { roughness: 0.45 }), s * 0.8, 0.13, 1.13), 0.62, 0.2, 0.42), 0.1, 0, s * 0.36));
  // A mane of cloud, streaming back.
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 17; i++) { const a = -0.62 + i / 16 * (Math.PI + 1.24), r = 1.95 + ring * 0.36; const s = 0.62 - ring * 0.07 + 0.12 * Math.sin(i * 2.7 + ring); g.add(scaled(mesh(sphere(1), mat(ring === 2 ? '#8b86f0' : ring ? '#c3c6ff' : '#f4f5ff', { roughness: 0.75, clearcoat: 0.1, emissive: '#2c2a9c', emissiveIntensity: 0.22 }), Math.cos(a) * r * 1.06, Math.sin(a) * r * 0.98 - 0.15, -0.95 - ring * 0.5), s, s, s * 0.9)); }
  g.add(horn3([[-1.35, 1.35, 0.35], [-0.7, 1.5, 1.0], [0, 1.42, 1.25], [0.7, 1.5, 1.0], [1.35, 1.35, 0.35]], 0.15, 0.15, goldMat())); // circlet
  const e = extrude(poly(bolt(0.42)), 0.14, 0.07, glow('#fff06a', 1.1)); e.position.set(0, 1.72, 1.3); g.add(e); return g;
};
function paw(m, toe) { const g = group(scaled(mesh(sphere(1), m), 0.62, 0.56, 0.58)); for (const x of [-0.34, 0, 0.34]) g.add(scaled(mesh(sphere(1), m, x, -0.26, 0.42), 0.24, 0.26, 0.26)); for (const x of [-0.34, 0, 0.34]) g.add(rot(mesh(new THREE.ConeGeometry(0.07, 0.26, 16), toe, x, -0.42, 0.62), 2.4, 0, 0)); return g; }
const FUR = () => mat('#4356bd', { roughness: 0.5, clearcoat: 0.3 });
const stormBody = () => {
  const g = new THREE.Group(); const gold = goldMat(), fur = FUR(), cape = mat('#7a1fd0', { roughness: 0.55, clearcoat: 0.25, side: THREE.DoubleSide, emissive: '#2a0070', emissiveIntensity: 0.4 });
  const geo = new THREE.PlaneGeometry(5.4, 4.4, 80, 40); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), k = (2.2 - y) / 4.4; p.setXYZ(i, x * (0.45 + 0.75 * k) + 0.25 * k * Math.sin(y * 2), y, -0.9 - 0.5 * k + 0.26 * Math.sin(x * 4.2) * (0.3 + k)); } geo.computeVertexNormals(); g.add(mesh(geo, cape, 0, -2.2, 0));
  g.add(scaled(mesh(sphere(1), fur, 0, -2.0, 0), 1.45, 1.75, 1.05), scaled(mesh(sphere(1), mat('#eef2ff', { roughness: 0.6 }), 0, -2.25, 0.35), 0.95, 1.35, 0.85));
  const plate = mesh(new THREE.SphereGeometry(1.52, 64, 40, 0, Math.PI, 0.55, 1.15), metal('#3f6bff', { metalness: 0.55, roughness: 0.2, side: THREE.DoubleSide }), 0, -1.75, -0.12); g.add(plate, tube([[-1.35, -1.0, 0.55], [-0.75, -1.6, 1.35], [0, -1.9, 1.52], [0.75, -1.6, 1.35], [1.35, -1.0, 0.55]], 0.13, gold), scaled(mesh(sphere(1), jewel('#4fe8ff', '#0090ff', { emissiveIntensity: 1 }), 0, -1.9, 1.55), 0.36, 0.44, 0.22), mesh(new THREE.TorusGeometry(0.4, 0.1, 20, 60), gold, 0, -1.9, 1.52));
  for (const s of [-1, 1]) { g.add(scaled(mesh(sphere(1), gold, s * 1.5, -1.05, 0.15), 0.78, 0.56, 0.72), horn3([[s * 1.6, -0.75, 0.1], [s * 2.15, -0.35, 0.1], [s * 2.3, 0.15, 0.1]], 0.2, 0.03, mat('#fff0d2'))); }
  g.add(horn3([[1.55, -1.3, 0.2], [2.1, -2.0, 0.55], [1.55, -2.7, 1.15]], 0.46, 0.4, fur), at(rot(paw(fur, mat('#ffffff')), -0.6, -0.5, 0.4), 1.4, -2.85, 1.35, 0.95)); return g;
};
const stormArm = () => {
  const g = new THREE.Group(); const fur = FUR(); g.add(horn3([[-1.55, -1.25, 0.25], [-2.35, -1.0, 0.6], [-2.65, 0.05, 0.9]], 0.46, 0.4, fur), mesh(new THREE.TorusGeometry(0.46, 0.15, 20, 60).rotateX(1.35), goldMat(), -2.62, -0.2, 0.86));
  g.add(at(rot(paw(fur, mat('#ffffff')), 0.5, 0.2, 0.2), -2.68, 0.45, 1.0, 1.0)); const b = extrude(poly(bolt(1.0)), 0.2, 0.1, glow('#aef6ff', 1.25)); const c = extrude(poly(bolt(1.22)), 0.06, 0.12, glow('#2f8dff', 0.8)); const h = group(b, c); b.position.z = 0.12; g.add(at(rot(h, 0, 0, 0.42), -2.72, 0.75, 1.45, 1.05)); return g;
};
/** Floating rock with a small temple for the sky. */
function isle(big) {
  seed = big ? 5 : 77; const g = new THREE.Group(); const rockM = mat('#4a4f9a', { roughness: 0.85, clearcoat: 0, flatShading: true }), stone = mat('#cfd4ff', { roughness: 0.6, clearcoat: 0.1 });
  const geo = new THREE.ConeGeometry(2.6, 3.2, 14, 7); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)); const k = 1 + 0.22 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.9 + v.y); p.setXYZ(i, v.x * k, v.y, v.z * k); } geo.rotateX(Math.PI); geo.computeVertexNormals(); g.add(mesh(geo, rockM, 0, -1.6, 0), scaled(mesh(sphere(1), mat('#3fae8a', { roughness: 0.9, clearcoat: 0 }), 0, 0.02, 0), 2.65, 0.25, 2.65));
  // A watchtower whose roof has ears.
  const roof = mat('#7a1fd0', { roughness: 0.4, emissive: '#2a0070', emissiveIntensity: 0.4 }), gold = goldMat(); const tower = (x, z, h, r) => { g.add(mesh(new THREE.CylinderGeometry(r * 0.82, r, h, 40), stone, x, h / 2, z), mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.0, 0.22, 40), gold, x, h, z), mesh(new THREE.ConeGeometry(r * 1.2, r * 1.5, 40), roof, x, h + r * 0.8, z)); for (const s of [-1, 1]) g.add(rot(mesh(new THREE.ConeGeometry(r * 0.36, r * 1.1, 4), roof, x + s * r * 0.72, h + r * 0.75, z + 0.1), 0, 0.78, -s * 0.24)); g.add(scaled(mesh(sphere(1), glow('#ffd23f', 0.9), x, h * 0.66, z + r * 0.86), r * 0.26, r * 0.38, 0.06)); };
  if (big) { tower(0, 0, 2.6, 0.85); tower(-1.45, 0.4, 1.2, 0.5); tower(1.4, 0.3, 1.6, 0.52); } else tower(0.1, 0.2, 1.5, 0.75);
  return g;
}

// ---- Ember Wyrm ----
function shard(list, color, dark) { // crystal points: x, y, height, radius, tilt
  const g = new THREE.Group(); const m = jewel(color, dark, { flatShading: true });
  for (const [x, y, h, r, tilt, z = 0] of list) { const c = group(mesh(new THREE.CylinderGeometry(r, r * 0.82, h, 6), m), mesh(new THREE.ConeGeometry(r, r * 1.5, 6), m, 0, h / 2 + r * 0.75, 0), mesh(new THREE.ConeGeometry(r * 0.82, r * 0.9, 6), m, 0, -h / 2 - r * 0.45, 0)); c.children[2].rotation.x = Math.PI; g.add(rot(at(c, x, y, z), 0.1, 0.4, tilt)); }
  return g;
}
function goblet() {
  const g = new THREE.Group(); const gold = goldMat({ side: THREE.DoubleSide });
  g.add(lathe([[0.02, -2.0], [1.05, -1.95], [0.95, -1.7], [0.3, -1.35], [0.2, -0.7], [0.4, -0.3], [1.2, 0.2], [1.45, 1.0], [1.5, 1.8]], gold), mesh(new THREE.CylinderGeometry(1.38, 1.38, 0.1, 64), jewel('#ff2a2a', '#c00000'), 0, 1.45, 0)); const t = mesh(new THREE.TorusGeometry(1.48, 0.12, 20, 96), gold, 0, 1.8, 0); t.rotation.x = Math.PI / 2; g.add(t);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; g.add(scaled(mesh(sphere(1), jewel(i % 2 ? '#ff2f4e' : '#28e0a0', i % 2 ? '#900018' : '#006a40'), Math.sin(a) * 1.4, 0.85, Math.cos(a) * 1.4), 0.24, 0.32, 0.16)); } return g;
}
function shield() {
  const g = new THREE.Group(); const gold = goldMat();
  g.add(scaled(mesh(sphere(1), mat('#c4182c', { roughness: 0.25, metalness: 0.3 })), 1.85, 1.85, 0.5), mesh(new THREE.TorusGeometry(1.85, 0.22, 24, 120), gold, 0, 0, 0.05), scaled(mesh(sphere(1), gold, 0, 0, 0.42), 0.6, 0.6, 0.38));
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(mesh(sphere(0.16), gold, Math.cos(a) * 1.85, Math.sin(a) * 1.85, 0.26)); }
  for (let i = 0; i < 4; i++) { const h = group(horn3([[0.4, 0.4, 0.55], [0.9, 0.95, 0.55], [1.5, 0.95, 0.35]], 0.2, 0.03, gold)); h.rotation.z = i * Math.PI / 2; g.add(h); } g.add(mesh(sphere(0.26), jewel('#ffd23f', '#ff7a00'), 0, 0, 0.75)); return g;
}
function sword() {
  const g = new THREE.Group(); const steel = metal('#e4ecff', { metalness: 0.65, roughness: 0.15 }), gold = goldMat();
  g.add(extrude(poly([[-0.4, 0], [0.4, 0], [0.36, 2.9], [0, 3.6], [-0.36, 2.9]]), 0.1, 0.12, steel, 0, -0.9, 0), mesh(rbox(0.1, 2.9, 0.42, 0.04), glow('#ff6a1f', 1.1), 0, 0.7, 0));
  for (const s of [-1, 1]) g.add(horn3([[0, -0.95, 0], [s * 0.7, -1.0, 0], [s * 1.25, -0.6, 0]], 0.24, 0.06, gold)); g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 32), mat('#5a1020', { roughness: 0.6 }), 0, -1.6, 0), mesh(sphere(0.34), jewel('#ff2f4e', '#900018'), 0, -2.3, 0), mesh(sphere(0.3), jewel('#ffb02e', '#ff6a00'), 0, -0.95, 0.28)); return g;
}
function wyrmcrown() {
  const g = new THREE.Group(); const gold = goldMat({ side: THREE.DoubleSide }), bone = mat('#2b1233', { roughness: 0.2 }); const band = mesh(new THREE.CylinderGeometry(1.5, 1.35, 0.8, 96, 1, true), gold, 0, -0.9, 0); g.add(band);
  for (const y of [-1.3, -0.5]) { const t = mesh(new THREE.TorusGeometry(y < -1 ? 1.36 : 1.5, 0.13, 20, 96), gold, 0, y, 0); t.rotation.x = Math.PI / 2; g.add(t); }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), h = i === 0 ? 2.1 : 1.45 + 0.35 * (i % 2); g.add(horn3([[s * 1.45, -0.6, c * 1.45], [s * 1.85, 0.2, c * 1.85], [s * 1.55, h * 0.9, c * 1.55]], 0.32, 0.03, i % 2 ? gold : bone, { rings: 5, bump: 0.04 })); g.add(scaled(mesh(sphere(1), jewel(i % 2 ? '#ff8a1f' : '#ff2038', i % 2 ? '#a03000' : '#a00018'), s * 1.48, -0.9, c * 1.48), 0.24, 0.3, 0.2)); }
  g.add(scaled(mesh(sphere(1), jewel('#ff2038', '#d00020', { emissiveIntensity: 1 }), 0, -0.35, 1.62), 0.42, 0.55, 0.26)); return g;
}
const SCALE = (n = 26, col = '#c8201c', dark = '#5e0812', light = '#ff6a2a') => tex(1024, 1024, (x) => { x.fillStyle = dark; x.fillRect(0, 0, 1024, 1024); const s = 1024 / n; for (let j = -1; j <= n * 1.3; j++) for (let i = -1; i <= n; i++) { const cx = (i + (j % 2 ? 0.5 : 0)) * s + s / 2, cy = j * s * 0.78; const g = x.createRadialGradient(cx, cy - s * 0.25, s * 0.05, cx, cy, s * 0.62); g.addColorStop(0, light); g.addColorStop(0.45, col); g.addColorStop(1, dark); x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, s * 0.5, s * 0.62, 0, 0, 7); x.fill(); } });
const hide = (n) => mat('#ffffff', { map: SCALE(n), roughness: 0.32, clearcoat: 0.7 });
const BONE = () => mat('#2a1230', { roughness: 0.22 }), TOOTH = () => mat('#fff4dc', { roughness: 0.25 });
/** Dragon head in profile, looking left. The jaw is its own layer and turns round (1.0, -0.55). */
const wyrmHead = () => {
  const g = new THREE.Group(); const s = hide(22), gold = goldMat(), bone = BONE();
  g.add(scaled(mesh(sphere(1), s, 1.35, 0.25, 0), 1.35, 1.25, 1.1), scaled(mesh(sphere(1), s, -0.2, 0.1, 0), 1.75, 0.82, 0.88), scaled(mesh(sphere(1), s, -1.75, 0.0, 0), 1.0, 0.62, 0.72), scaled(mesh(sphere(1), s, -2.35, 0.28, 0), 0.5, 0.42, 0.56));
  g.add(horn3([[1.0, 0.95, 0.75], [0.2, 1.05, 0.85], [-0.75, 0.6, 0.75]], 0.36, 0.1, s), scaled(mesh(sphere(1), mat('#1a0010', { roughness: 0.1 }), -2.62, 0.38, 0.38), 0.16, 0.1, 0.12)); // brow, nostril
  g.add(rot(scaled(mesh(sphere(1), jewel('#ffd21f', '#ff7a00', { emissiveIntensity: 1.3 }), 0.28, 0.56, 0.86), 0.42, 0.28, 0.2), 0, 0, 0.16), rot(scaled(mesh(sphere(1), mat('#120008'), 0.24, 0.57, 1.05), 0.075, 0.25, 0.05), 0, 0, 0.1));
  g.add(horn3([[1.55, 1.0, 0.55], [2.5, 1.75, 0.75], [3.3, 1.75, 0.8], [3.9, 2.35, 0.7]], 0.42, 0.04, bone, { rings: 11, bump: 0.05 }), horn3([[1.6, 1.1, -0.5], [2.4, 2.1, -0.7], [3.1, 2.25, -0.7], [3.6, 2.9, -0.6]], 0.36, 0.04, bone, { rings: 11, bump: 0.05 }), horn3([[1.9, 0.1, 0.85], [2.7, 0.15, 1.15], [3.25, 0.55, 1.2]], 0.28, 0.03, bone), horn3([[1.7, -0.5, 0.85], [2.35, -0.7, 1.1], [2.85, -0.5, 1.15]], 0.24, 0.03, bone));
  for (let i = 0; i < 5; i++) g.add(horn3([[0.75 - i * 0.62, 1.12 - i * 0.16, 0], [0.98 - i * 0.62, 1.5 - i * 0.2, 0], [1.3 - i * 0.62, 1.72 - i * 0.24, 0]], 0.2 - i * 0.02, 0.02, bone));
  for (let i = 0; i < 8; i++) for (const z of [0.52, -0.45]) g.add(rot(mesh(new THREE.ConeGeometry(i === 1 ? 0.15 : 0.1, i === 1 ? 0.72 : 0.36, 20), TOOTH(), -2.45 + i * 0.36, -0.55 - (i === 1 ? 0.1 : 0), z), Math.PI, 0, 0)); g.add(tube([[-2.7, -0.3, 0.42], [-1.6, -0.42, 0.68], [-0.2, -0.45, 0.82], [0.9, -0.3, 0.95]], 0.1, mat('#7a0d18')), mesh(new THREE.TorusGeometry(0.24, 0.07, 16, 48), gold, -2.62, 0.02, 0.5)); return g;
};
const wyrmJaw = () => {
  const g = new THREE.Group(); const s = hide(22); const belly = mat('#ffb04a', { roughness: 0.4 });
  g.add(scaled(mesh(sphere(1), s, 0.55, -0.72, 0), 1.0, 0.5, 0.86), scaled(mesh(sphere(1), s, -0.75, -0.88, 0), 1.45, 0.34, 0.68), scaled(mesh(sphere(1), belly, -0.55, -1.02, 0), 1.45, 0.3, 0.6), scaled(mesh(sphere(1), mat('#7a0d18'), -0.6, -0.7, 0), 1.4, 0.2, 0.55));
  for (let i = 0; i < 7; i++) for (const z of [0.46, -0.4]) g.add(mesh(new THREE.ConeGeometry(i === 0 ? 0.13 : 0.09, i === 0 ? 0.56 : 0.32, 20), TOOTH(), -2.0 + i * 0.36, -0.55, z)); g.add(horn3([[-1.6, -1.1, 0], [-1.9, -1.45, 0], [-1.75, -1.85, 0]], 0.2, 0.02, BONE()), horn3([[-0.7, -1.2, 0], [-0.9, -1.5, 0], [-0.75, -1.8, 0]], 0.16, 0.02, BONE())); return g;
};
/** One neck piece, lying along x. The stage strings many of these on a curve. */
const wyrmNeck = () => group(scaled(mesh(sphere(1), hide(12)), 1.25, 1.45, 1.3), scaled(mesh(sphere(1), mat('#ffb04a', { roughness: 0.4 }), 0, -0.75, 0.35), 1.0, 0.8, 1.05), horn3([[-0.1, 1.25, 0.2], [0.3, 1.9, 0.2], [0.95, 2.3, 0.2]], 0.36, 0.03, BONE()));
function dragonEye() {
  const g = new THREE.Group(); const gold = goldMat(); g.add(scaled(mesh(sphere(1), jewel('#ff7a10', '#ff2a00', { emissiveIntensity: 1.1 })), 1.45, 1.45, 0.7), scaled(mesh(sphere(1), mat('#140006', { roughness: 0.04 }), 0, 0, 0.62), 0.27, 1.15, 0.2), scaled(mesh(sphere(1), glow('#ffffff', 1), 0.45, 0.55, 0.75), 0.18, 0.22, 0.06), mesh(new THREE.TorusGeometry(1.55, 0.2, 24, 120), gold, 0, 0, 0.1));
  for (let i = 0; i < 8; i++) { const h = group(horn3([[1.55, 0, 0], [2.0, 0.12, 0.15], [2.3, 0.5, 0.2]], 0.26, 0.03, i % 2 ? gold : BONE())); h.rotation.z = i * Math.PI / 4; g.add(h); } return g;
}
function egg() {
  const g = new THREE.Group(); const t = SCALE(13, '#ff9a1f', '#8a1a00', '#ffe27a'); g.add(lathe([[0.02, -1.85], [0.95, -1.6], [1.45, -0.7], [1.42, 0.3], [0.95, 1.35], [0.02, 1.95]], mat('#ffffff', { map: t, roughness: 0.25, emissive: '#ff5a00', emissiveIntensity: 0.25 })));
  const crack = glow('#fff3a0', 1.6); const z = (x, y) => Math.sqrt(Math.max(0.05, 2.1 - x * x - (y * y) * 0.42)); for (const line of [[[-1.1, 0.35], [-0.6, 0.6], [-0.3, 0.2], [0.15, 0.62], [0.5, 0.22], [1.1, 0.5]], [[-0.3, 0.2], [-0.42, -0.35], [-0.1, -0.7]], [[0.5, 0.22], [0.72, -0.2]]]) for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1]; g.add(tube([[...a, z(...a)], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)], [...b, z(...b)]], 0.065, crack)); }
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.add(horn3([[Math.sin(a) * 0.7, -1.95, Math.cos(a) * 0.7], [Math.sin(a) * 1.5, -1.75, Math.cos(a) * 1.5], [Math.sin(a) * 1.75, -0.95, Math.cos(a) * 1.75]], 0.24, 0.04, goldMat())); } return g;
}

// ---- Abyss Eight ----
function starfish() {
  const g = new THREE.Group(); const m = mat('#ff7a2f', { roughness: 0.45, emissive: '#a02000', emissiveIntensity: 0.25 }), dot = mat('#ffe0a0');
  for (let i = 0; i < 5; i++) { const h = group(horn3([[0, 0.1, 0], [0, 1.1, 0.1], [0.12, 2.0, 0]], 0.72, 0.2, m)); for (let k = 0; k < 5; k++) h.add(mesh(sphere(0.13 - k * 0.012), dot, 0.02, 0.45 + k * 0.34, 0.66 - k * 0.09)); h.rotation.z = i * Math.PI * 2 / 5; g.add(h); } g.add(scaled(mesh(sphere(1), m), 0.85, 0.85, 0.75)); for (const s of [-1, 1]) g.add(mesh(sphere(0.17), mat('#1a0820', { roughness: 0.03 }), s * 0.3, 0.1, 0.78), mesh(sphere(0.055), glow('#fff', 1), s * 0.3 + 0.06, 0.17, 0.93)); return g;
}
function conch() {
  const g = new THREE.Group(); const N = 70; for (let i = 0; i < N; i++) { const t = i / N, a = t * Math.PI * 7, r = 1.0 * (1 - t) ** 1.1; g.add(scaled(mesh(sphere(1), mat(i % 6 < 3 ? '#ff8fd0' : '#ffd0ec', { roughness: 0.25 }), Math.cos(a) * r * 0.75, -0.7 + t * 2.7, Math.sin(a) * r * 0.75), 0.85 * (1 - t) + 0.1, 0.6 * (1 - t) + 0.12, 0.85 * (1 - t) + 0.1)); }
  g.add(scaled(mesh(sphere(1), mat('#fff0f8', { roughness: 0.15 }), 0.35, -1.05, 0.75), 0.8, 1.0, 0.45), scaled(mesh(sphere(1), mat('#c42a86', { roughness: 0.3 }), 0.4, -1.1, 0.98), 0.48, 0.75, 0.32)); return g;
}
function coral() {
  const g = new THREE.Group(); const m = mat('#ff3d6a', { roughness: 0.4, emissive: '#8a0030', emissiveIntensity: 0.4 }), tip = mat('#ffd0b0', { emissive: '#ff7a5a', emissiveIntensity: 0.4 });
  for (const pts of [[[0, -1.9, 0], [0, -0.6, 0], [0.1, 0.6, 0.1], [0, 1.9, 0]], [[0, -1.0, 0], [-0.8, -0.3, 0.2], [-1.15, 0.6, 0.2], [-1.0, 1.4, 0.1]], [[0, -0.7, 0], [0.85, -0.1, 0.1], [1.25, 0.7, 0.1], [1.15, 1.55, 0]], [[-0.85, -0.2, 0.2], [-1.5, 0.0, 0.3], [-1.8, 0.7, 0.3]], [[0.95, 0.05, 0.1], [1.65, 0.1, 0.3], [1.9, 0.75, 0.3]], [[0, 0.4, 0], [-0.45, 0.9, 0.4], [-0.5, 1.5, 0.4]]]) { g.add(horn3(pts, 0.36, 0.22, m, { rings: 4, bump: 0.06 })); const e = pts.at(-1); g.add(mesh(sphere(0.27), tip, ...e)); } g.add(scaled(mesh(sphere(1), mat('#7a3fb0', { roughness: 0.7 }), 0, -1.95, 0), 1.2, 0.38, 0.9)); return g;
}
function jelly() {
  const g = new THREE.Group(); const m = mat('#a06bff', { roughness: 0.08, emissive: '#4a10d8', emissiveIntensity: 0.6 }); g.add(mesh(new THREE.SphereGeometry(1.5, 72, 40, 0, Math.PI * 2, 0, Math.PI * 0.55), m, 0, 0.4, 0)); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; g.add(mesh(sphere(0.3), mat('#ff8fe8', { emissive: '#d020a0', emissiveIntensity: 0.5 }), Math.cos(a) * 1.42, 0.2, Math.sin(a) * 1.42)); }
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.3, x = Math.cos(a) * 0.85, z = Math.sin(a) * 0.85; g.add(horn3([[x, 0.1, z], [x * 1.15 + 0.2, -0.7, z], [x * 0.95 - 0.2, -1.4, z], [x * 1.2, -2.1 + 0.25 * (i % 3), z]], 0.17, 0.04, mat('#ff9df0', { emissive: '#c030b0', emissiveIntensity: 0.5 }))); }
  for (const s of [-1, 1]) g.add(scaled(mesh(sphere(1), mat('#150530', { roughness: 0.03 }), s * 0.5, 0.75, 1.36), 0.2, 0.26, 0.12), mesh(sphere(0.07), glow('#fff', 1), s * 0.5 + 0.07, 0.86, 1.49)); return g;
}
function puffer() {
  const g = new THREE.Group(); const m = mat('#ffd02e', { roughness: 0.3, emissive: '#c06000', emissiveIntensity: 0.25 }), spike = mat('#ff8a1f'); g.add(mesh(sphere(1.5), m), scaled(mesh(sphere(1), mat('#fff6dc', { roughness: 0.4 }), 0, -0.5, 0.25), 1.35, 1.1, 1.3));
  for (let i = 0; i < 70; i++) { const y = 1 - (i + 0.5) / 70 * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; const d = V(Math.cos(a) * r, y, Math.sin(a) * r); if (d.z > 0.72 && Math.abs(d.y) < 0.62) continue; const c = mesh(new THREE.ConeGeometry(0.13, 0.55, 14), spike); c.position.copy(d).multiplyScalar(1.68); c.quaternion.setFromUnitVectors(V(0, 1, 0), d); g.add(c); }
  for (const s of [-1, 1]) { g.add(mesh(sphere(0.42), mat('#ffffff', { roughness: 0.05 }), s * 0.62, 0.35, 1.22), mesh(sphere(0.25), mat('#150820', { roughness: 0.03 }), s * 0.6, 0.34, 1.46), mesh(sphere(0.08), glow('#fff', 1), s * 0.6 + 0.1, 0.47, 1.66), scaled(mesh(sphere(1), spike, s * 1.65, -0.1, 0.2), 0.5, 0.36, 0.12)); } g.add(mesh(new THREE.TorusGeometry(0.2, 0.11, 16, 40), mat('#ff6a5a'), 0, -0.32, 1.48)); return g;
}
function seahorse() {
  const g = new THREE.Group(); const m = mat('#1fd6b0', { roughness: 0.3, emissive: '#006a60', emissiveIntensity: 0.35 }), y = mat('#ffd23f'); g.add(horn3([[0.1, 1.35, 0], [0.55, 0.7, 0], [0.35, -0.25, 0], [-0.1, -1.0, 0], [0.25, -1.75, 0], [0.85, -1.7, 0], [0.85, -1.2, 0], [0.5, -1.25, 0]], 0.62, 0.14, m, { rings: 15, bump: 0.09, pow: 0.9 }));
  g.add(scaled(mesh(sphere(1), m, -0.05, 1.5, 0), 0.72, 0.6, 0.56), horn3([[-0.4, 1.4, 0], [-1.0, 1.22, 0], [-1.5, 1.2, 0]], 0.3, 0.2, m), mesh(sphere(0.23), mat('#fff', { roughness: 0.05 }), -0.18, 1.62, 0.45), mesh(sphere(0.13), mat('#150820'), -0.22, 1.62, 0.62), scaled(mesh(sphere(1), mat('#fff3b0'), 0.1, -0.05, 0.3), 0.42, 0.75, 0.3));
  for (let i = 0; i < 5; i++) g.add(rot(mesh(new THREE.ConeGeometry(0.16, 0.6, 14), y, 0.1 + i * 0.22 - 0.3, 2.15 - Math.abs(i - 1) * 0.12, 0), 0, 0, 0.35 - i * 0.28)); for (let i = 0; i < 6; i++) { const h = scaled(mesh(sphere(1), y, 1.2 - i * 0.06, 0.65 - i * 0.24, -0.05), 0.42, 0.13, 0.08); g.add(rot(h, 0, 0, 0.5 - i * 0.18)); } return g;
}
function divehelm() {
  const g = new THREE.Group(); const brass = metal('#ffb43a', { metalness: 0.7, roughness: 0.25, emissive: '#8a3a00', emissiveIntensity: 0.35 }), dark = metal('#b0581a', { metalness: 0.6 }); g.add(mesh(sphere(1.5), brass, 0, 0.3, 0), scaled(mesh(new THREE.CylinderGeometry(1.3, 1.75, 0.8, 72), brass, 0, -1.35, 0), 1, 1, 0.85));
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; g.add(mesh(sphere(0.14), dark, Math.cos(a) * 1.6, -1.35, Math.sin(a) * 1.38)); } const port = (x, y, z, ry, r) => { const p = group(mesh(new THREE.TorusGeometry(r, 0.18, 20, 72), dark), scaled(mesh(sphere(1), jewel('#2fd8ff', '#0060c0', { emissiveIntensity: 0.8 })), r, r, 0.22)); for (const s of [-1, 1]) p.add(mesh(rbox(0.1, r * 2, 0.1, 0.04), dark, s * r * 0.35, 0, 0.24)); p.add(rot(scaled(mesh(sphere(1), glow('#fff', 0.8), -r * 0.4, r * 0.45, 0.26), 0.2, 0.09, 0.03), 0, 0, 0.6)); g.add(rot(at(p, x, y, z), 0, ry, 0)); };
  port(0, 0.35, 1.4, 0, 0.85); port(1.4, 0.35, 0.35, 1.3, 0.55); port(-1.4, 0.35, 0.35, -1.3, 0.55); g.add(mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.4, 40), dark, 0, 1.85, 0), mesh(new THREE.TorusGeometry(0.4, 0.1, 16, 40), brass, 0, 2.05, 0)); return g;
}
function pearl() {
  const g = new THREE.Group(); const fan = (m, y, tilt) => { const h = new THREE.Group(); for (let i = 0; i < 11; i++) { const a = (i / 10 - 0.5) * 2.7; const r = scaled(mesh(sphere(1), i % 2 ? m[0] : m[1]), 0.36, 1.15 - Math.abs(a) * 0.12, 0.3); r.position.y = 1.0; const k = group(r); k.rotation.z = -a; h.add(k); } return rot(at(h, 0, y, 0), tilt, 0, 0); };
  const m = [mat('#2f6bff', { roughness: 0.25 }), mat('#7fb0ff', { roughness: 0.25 })]; g.add(at(fan(m, 0, -0.35), 0, -0.55, -0.7, 1.05), at(fan(m, 0, 1.75), 0, -0.9, 0.0, 1.05)); g.add(mesh(sphere(0.92), mat('#fff4ff', { roughness: 0.06, metalness: 0.1, emissive: '#ff9df0', emissiveIntensity: 0.35, iridescence: 1 }), 0, 0.02, 0.62), mesh(new THREE.TorusGeometry(1.25, 0.1, 16, 90), goldMat(), 0, 0.02, 0.35)); return g;
}
const SKIN = (n) => tex(1024, 1024, (x) => { const g = x.createLinearGradient(0, 0, 0, 1024); g.addColorStop(0, '#d03cff'); g.addColorStop(0.6, '#5a17c8'); g.addColorStop(1, '#1c0a78'); x.fillStyle = g; x.fillRect(0, 0, 1024, 1024); seed = 9; for (let i = 0; i < n; i++) { const px = rnd() * 1024, py = rnd() * 1024, r = 8 + rnd() * 34; const q = x.createRadialGradient(px, py, 0, px, py, r); q.addColorStop(0, 'rgba(90,255,240,.9)'); q.addColorStop(0.5, 'rgba(60,190,255,.45)'); q.addColorStop(1, 'rgba(60,190,255,0)'); x.fillStyle = q; x.fillRect(px - r, py - r, r * 2, r * 2); } });
const krakenHead = () => {
  const g = new THREE.Group(); const map = SKIN(90); const m = mat('#ffffff', { map, roughness: 0.2, emissive: '#3a10b0', emissiveIntensity: 0.3 }), gold = goldMat();
  g.add(lathe([[0.02, 3.1], [0.9, 2.9], [1.75, 2.1], [2.1, 1.0], [1.95, 0.0], [1.75, -0.7], [1.55, -1.2], [0.9, -1.7], [0.02, -1.8]].reverse(), m));
  for (const s of [-1, 1]) { g.add(rot(scaled(mesh(sphere(1), m, s * 0.95, 0.35, 1.45), 0.98, 0.4, 0.62), 0, 0, s * 0.34), scaled(mesh(sphere(1), jewel('#ffe23d', '#ff9a00', { emissiveIntensity: 1.2 }), s * 0.92, -0.22, 1.52), 0.7, 0.66, 0.44), rot(scaled(mesh(sphere(1), mat('#10021c', { roughness: 0.03 }), s * 0.86, -0.32, 1.93), 0.14, 0.36, 0.1), 0, 0, s * 0.3), mesh(sphere(0.09), glow('#ffffff', 1), s * 0.92 + 0.16, -0.06, 1.98)); g.add(horn3([[s * 1.55, 1.9, 0.5], [s * 2.3, 2.6, 0.4], [s * 2.2, 3.5, 0.2]], 0.36, 0.04, mat('#ffd9a0', { roughness: 0.3 }), { rings: 8, bump: 0.06 })); }
  g.add(horn3([[-1.95, 1.25, 0.75], [-1.0, 1.42, 1.75], [0, 1.45, 2.05], [1.0, 1.42, 1.75], [1.95, 1.25, 0.75]], 0.17, 0.17, gold)); for (let i = -2; i <= 2; i++) g.add(horn3([[i * 0.62, 1.5, 2.0 - Math.abs(i) * 0.22], [i * 0.72, 2.0, 1.95 - Math.abs(i) * 0.22], [i * 0.74, 2.45 - Math.abs(i) * 0.18, 1.75 - Math.abs(i) * 0.22]], 0.2, 0.05, gold)); g.add(scaled(mesh(sphere(1), jewel('#2ff0ff', '#0090ff', { emissiveIntensity: 1 }), 0, 1.5, 2.16), 0.32, 0.4, 0.18));
  for (let i = 0; i < 8; i++) { const a = (i / 7 - 0.5) * 2.4; g.add(horn3([[Math.sin(a) * 1.1, -1.1, Math.cos(a) * 0.9], [Math.sin(a) * 1.9, -1.9, Math.cos(a) * 1.2], [Math.sin(a) * 2.3, -2.7, Math.cos(a) * 1.1], [Math.sin(a) * 2.9, -3.1, Math.cos(a) * 1.0]], 0.5, 0.2, m)); } return g;
};
/** One tentacle piece lying along x, suckers towards the viewer's bottom edge. */
const krakenArm = () => { const map = SKIN(26); const g = group(scaled(mesh(sphere(1), mat('#ffffff', { map, roughness: 0.18, emissive: '#3a10b0', emissiveIntensity: 0.3 })), 1.3, 1.45, 1.3)); const c = group(scaled(mesh(sphere(1), mat('#ffb0e8', { roughness: 0.3 })), 0.62, 0.42, 0.62), scaled(mesh(sphere(1), mat('#b03a9a', { roughness: 0.3 }), 0, -0.24, 0.18), 0.34, 0.26, 0.38)); g.add(rot(at(c, 0, -0.95, 0.85), -0.75, 0, 0)); return g; };

// ---- Frames. The opening is cols x rows units; bars sit outside it. ----
const bars = (w, h, t, m, z = 0, r = 0.12, d = 0.5) => [mesh(rbox(w + t * 2, t, d, r), m, 0, h / 2 + t / 2, z), mesh(rbox(w + t * 2, t, d, r), m, 0, -h / 2 - t / 2, z), mesh(rbox(t, h + t * 2, d, r), m, -w / 2 - t / 2, 0, z), mesh(rbox(t, h + t * 2, d, r), m, w / 2 + t / 2, 0, z)];
function stormFrame(w, h) {
  const g = new THREE.Group(); const gold = goldMat(), stone = mat('#3a3f9c', { roughness: 0.4 }); g.add(...bars(w, h, 0.34, stone), ...bars(w - 0.02, h - 0.02, 0.09, gold, 0.24, 0.04, 0.2), ...bars(w + 0.52, h + 0.52, 0.09, gold, 0.14, 0.04, 0.3));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.add(at(scaled(mesh(sphere(1), gold), 1, 1, 1), sx * (w / 2 + 0.17), sy * (h / 2 + 0.17), 0.2, 0.36), at(mesh(sphere(1), jewel('#4fe8ff', '#0090ff', { emissiveIntensity: 1 })), sx * (w / 2 + 0.17), sy * (h / 2 + 0.17), 0.42, 0.22));
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) g.add(horn3([[s * (0.55 + i * 0.55), h / 2 + 0.25, 0.2], [s * (1.2 + i * 0.6), h / 2 + 0.34, 0.3], [s * (1.7 + i * 0.6), h / 2 + 0.72 - i * 0.14, 0.3]], 0.13, 0.02, gold)); g.add(at(group(...stormEye().children), 0, h / 2 + 0.24, 0.35, 0.24)); return g;
}
function emberFrame(w, h) {
  const g = new THREE.Group(); const gold = goldMat(), rockM = mat('#2a1020', { roughness: 0.55, flatShading: true }); g.add(...bars(w, h, 0.34, rockM), ...bars(w - 0.02, h - 0.02, 0.09, gold, 0.24, 0.04, 0.2)); seed = 31;
  for (let i = 0; i < 74; i++) { const t = i / 74 * 2 * (w + h); const [x, y] = t < w ? [t - w / 2, h / 2 + 0.2] : t < w + h ? [w / 2 + 0.2, h / 2 - (t - w)] : t < 2 * w + h ? [w / 2 - (t - w - h), -h / 2 - 0.2] : [-w / 2 - 0.2, -h / 2 + (t - 2 * w - h)]; const r = 0.13 + rnd() * 0.14; g.add(rot(at(mesh(new THREE.DodecahedronGeometry(1, 0), i % 5 === 0 ? glow('#ff3000', 0.85) : rockM), x, y, 0.18, r), rnd() * 3, rnd() * 3, 0)); }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { g.add(at(mesh(sphere(1), jewel('#ff3a1a', '#ff2000', { emissiveIntensity: 1 })), sx * (w / 2 + 0.18), sy * (h / 2 + 0.18), 0.42, 0.24)); for (let k = 0; k < 3; k++) g.add(horn3([[sx * (w / 2 + 0.3 - k * 0.42), sy * (h / 2 + 0.3), 0.25], [sx * (w / 2 + 0.32 - k * 0.5), sy * (h / 2 + 0.42), 0.55], [sx * (w / 2 + 0.05 - k * 0.5), sy * (h / 2 - 0.05), 0.6]], 0.13, 0.02, k ? BONE() : gold)); } g.add(at(dragonEye(), 0, h / 2 + 0.22, 0.4, 0.2)); return g;
}
function abyssFrame(w, h) {
  const g = new THREE.Group(); const brass = goldMat(), wood = mat('#0f5a78', { roughness: 0.5 }); g.add(...bars(w, h, 0.38, wood), ...bars(w - 0.02, h - 0.02, 0.1, brass, 0.24, 0.04, 0.2), ...bars(w + 0.6, h + 0.6, 0.09, brass, 0.14, 0.04, 0.3));
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) g.add(mesh(sphere(0.07), brass, -w / 2 + (i + 0.5) * w / 12, s * (h / 2 + 0.2), 0.27), mesh(sphere(0.07), brass, s * (w / 2 + 0.2), -h / 2 + (i + 0.5) * h / 12, 0.27));
  g.add(at(coral(), -w / 2 - 0.05, -h / 2 + 0.1, 0.4, 0.3), at(coral(), w / 2 + 0.05, -h / 2 + 0.1, 0.4, 0.3), at(rot(starfish(), 0, 0, 0.4), w / 2 + 0.12, h / 2 + 0.1, 0.4, 0.26), at(rot(starfish(), 0, 0, -0.3), -w / 2 - 0.12, h / 2 + 0.1, 0.4, 0.26), at(pearl(), 0, h / 2 + 0.24, 0.35, 0.24)); return g;
}

const sym = (make, x = 0.1, y = -0.3, z = 0, k = 1, dy = 0) => ({ w: 360, h: 360, view: 5.4, make: () => at(rot(group(make()), x, y, z), 0, dy, 0, k) });
const layer = (make, view = 8.4) => ({ w: 900, h: 900, view, make });
const frame = (make, cols, rows, px, m = 0.8) => ({ w: Math.round((cols + m * 2) * px), h: Math.round((rows + m * 2) * px), view: rows + m * 2, flat: true, make: () => make(cols, rows) });
const RUNE = {
  leaf: [ngon(3, 1.75, Math.PI / 2), '#1fd67a', '#006a38', '#d8ffe0', [[[0, -0.6], [0, 0.85]], [[0, 0.1], [0.42, 0.42]], [[0, -0.25], [-0.42, 0.08]]]],
  tide: [ngon(6, 1.55, 0), '#2f9bff', '#0040b0', '#d8f4ff', [[[-0.75, 0.25], [-0.35, 0.6], [0, 0.25], [0.35, -0.1], [0.75, 0.25]], [[-0.75, -0.45], [-0.35, -0.1], [0, -0.45], [0.35, -0.8], [0.75, -0.45]]]],
  dusk: [ngon(4, 1.8, 0), '#b04dff', '#4a00a8', '#f4dcff', [[[0.35, 0.72], [-0.4, 0.45], [-0.5, -0.25], [0.35, -0.72]], [[0.25, 0.1], [0.5, 0.1]]]],
  ember: [ngon(5, 1.65, Math.PI / 2), '#ff5a3a', '#a01800', '#fff0c0', [[[-0.5, -0.55], [0, 0.75], [0.5, -0.55]], [[0, -0.55], [0, 0.1]]]],
};
export const EPIC = {
  'rune-leaf': sym(() => rune(...RUNE.leaf), 0.12, -0.25, 0, 1.12, -0.15), 'rune-tide': sym(() => rune(...RUNE.tide), 0.12, -0.25, 0, 1.08), 'rune-dusk': sym(() => rune(...RUNE.dusk), 0.12, -0.25, 0, 1.1), 'rune-ember': sym(() => rune(...RUNE.ember), 0.12, -0.25, 0, 1.12),
  horn: sym(() => { const gold = goldMat(); const pts = [[-1.7, 1.35, 0], [-1.45, -0.2, 0], [-0.3, -1.25, 0], [1.0, -0.9, 0], [1.7, 0.3, 0]]; const g = horn3(pts, 0.8, 0.16, mat('#fff0d2', { roughness: 0.25 }), { rings: 9, bump: 0.03 }); const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))); for (const [t, r] of [[0.01, 0.84], [0.32, 0.64], [0.62, 0.45], [0.97, 0.24]]) { const p = c.getPointAt(t), q = c.getTangentAt(t); const o = mesh(new THREE.TorusGeometry(r, 0.13, 20, 60), gold); o.position.copy(p); o.quaternion.setFromUnitVectors(V(0, 0, 1), q); g.add(o); } return g; }, 0.2, 0.35, 0.1, 0.92),
  drum: sym(drum, 0.42, 0.2, -0.12, 1.12), hammer: sym(hammer, 0.15, -0.5, -0.5, 1.0, 0.1), helm: sym(() => helm(), 0.12, -0.25, 0, 1.0, -0.55), 'storm-eye': sym(stormEye, 0, -0.12, 0, 1.08),
  'orb-0': sym(() => orb('#22e08a', '#00a050'), 0.05, -0.1, 0, 1.2), 'orb-1': sym(() => orb('#2f9bff', '#0060ff'), 0.05, -0.1, 0, 1.2), 'orb-2': sym(() => orb('#c04dff', '#7a00ff'), 0.05, -0.1, 0, 1.2), 'orb-3': sym(() => orb('#ff3d3d', '#ff1000'), 0.05, -0.1, 0, 1.2),
  'storm-body': layer(() => stormBody()), 'storm-head': layer(() => stormHead()), 'storm-arm': layer(() => stormArm()), 'isle-0': { w: 700, h: 700, view: 7.4, make: () => rot(isle(true), 0.12, 0.4, 0) }, 'isle-1': { w: 400, h: 400, view: 7.4, make: () => rot(isle(false), 0.12, 0.4, 0) },
  'shard-jade': sym(() => shard([[0, 0.2, 1.9, 0.62, 0], [-0.85, -0.45, 0.9, 0.42, 0.5, 0.2], [0.85, -0.55, 0.8, 0.4, -0.5, 0.2]], '#20e07a', '#007a38'), 0.1, 0, 0, 1.32), 'shard-ice': sym(() => shard([0, 1, 2].map((i) => [0, 0, 2.0, 0.4, i * Math.PI / 3, i * 0.12]), '#4fd8ff', '#0070c8'), 0.1, 0, 0, 1.45), 'shard-violet': sym(() => shard([[-0.45, 0.1, 1.5, 0.52, 0.28], [0.5, 0.2, 1.7, 0.52, -0.3, 0.2]], '#c45aff', '#5a00b8'), 0.1, 0, 0, 1.4), 'shard-amber': sym(() => { const g = mesh(new THREE.OctahedronGeometry(1.75, 0), jewel('#ffb01f', '#d04a00', { flatShading: true })); return scaled(g, 0.95, 1.2, 0.8); }, 0.2, 0.45, 0, 1.0),
  goblet: sym(goblet, 0.28, -0.2, 0.08, 1.08), shield: sym(shield, 0.05, -0.35, 0, 1.12), sword: sym(sword, 0.1, -0.35, -0.72, 1.02, -0.35), wyrmcrown: sym(wyrmcrown, 0.25, -0.1, 0, 1.08, -0.2), 'dragon-eye': sym(dragonEye, 0, -0.1, 0, 1.02), 'dragon-egg': sym(egg, 0.12, -0.2, 0.05, 1.05),
  'wyrm-head': layer(() => rot(wyrmHead(), 0.05, 0.22, 0)), 'wyrm-jaw': layer(() => rot(wyrmJaw(), 0.05, 0.22, 0)), 'wyrm-neck': { w: 300, h: 300, view: 4.8, make: () => wyrmNeck() },
  starfish: sym(starfish, 0.05, -0.15, 0.1, 1.08), conch: sym(conch, 0.15, 0.1, -0.55, 1.08, 0.05), coral: sym(coral, 0.05, -0.1, 0, 1.05), jelly: sym(jelly, 0.12, -0.15, 0.08, 1.08, 0.1), puffer: sym(puffer, 0.02, -0.15, 0, 1.08), seahorse: sym(seahorse, 0, 0.2, 0, 1.08), divehelm: sym(divehelm, 0.12, -0.3, 0, 1.08, 0), pearl: sym(pearl, 0.08, 0, 0, 1.12, 0.1),
  'kraken-head': layer(() => rot(krakenHead(), 0.05, 0, 0)), 'kraken-arm': { w: 300, h: 300, view: 4.8, make: () => krakenArm() },
  'storm-frame': frame(stormFrame, 6, 5, 160), 'ember-frame': frame(emberFrame, 6, 4, 160), 'abyss-frame': frame(abyssFrame, 7, 7, 130),
  storm: { w: 640, h: 640, view: 6.6, make: () => at(rot(group(stormBody(), stormHead(), stormArm()), 0, 0.12, 0), 0.35, 0.55, 0, 0.92) },
  ember: { w: 640, h: 640, view: 6.6, make: () => at(rot(group(wyrmHead(), at(rot(wyrmJaw(), 0, 0, 0.32), 0.05, -0.25, 0), at(rot(wyrmNeck(), 0, 0, -0.5), 2.5, -0.9, -0.4), at(rot(wyrmNeck(), 0, 0, -0.9), 3.1, -2.0, -0.5)), 0.05, 0.3, 0), -0.25, -0.1, 0, 0.92) },
  abyss: { w: 640, h: 640, view: 6.6, make: () => at(rot(krakenHead(), 0.05, -0.1, 0), 0, 0.05, 0, 0.8) },
};

export async function render(name) {
  const { w, h, view, flat, make } = EPIC[name]; const k = 2; seed = 5;
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(w * k, h * k); r.setClearColor(0, 0);
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const s = new THREE.Scene(); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; s.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight('#fff4e4', 1.9); key.position.set(-4, 7, 8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); s.add(key);
  const cold = name.startsWith('wyrm') || name.startsWith('ember'); const rim = new THREE.DirectionalLight(cold ? '#ff7a1f' : '#6fa0ff', 3); rim.position.set(6, 3, -5); s.add(rim); const low = new THREE.DirectionalLight(cold ? '#ff3a10' : '#a04dff', 1.5); low.position.set(-6, -4, -2); s.add(low);
  s.add(make()); const dist = 13.2; const cam = flat ? new THREE.OrthographicCamera(-view * w / h / 2, view * w / h / 2, view / 2, -view / 2, 0.1, 100) : new THREE.PerspectiveCamera(2 * Math.atan(view / 2 / dist) * 180 / Math.PI, w / h, 0.1, 100); cam.position.set(0, 0, dist); r.render(s, cam);
  const o = document.createElement('canvas'); o.width = w; o.height = h; const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(r.domElement, 0, 0, w, h);
  const url = o.toDataURL('image/webp', 0.86); r.dispose(); r.forceContextLoss(); return url;
}
