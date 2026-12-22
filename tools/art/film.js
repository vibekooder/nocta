// The vault behind the home hero: a camera drifting down a round gold vault while coins fall. Loops without a seam:
// the camera moves exactly one bay per loop, and every bay is the same.
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, coin, gem, plainCoin, mat, metal, mesh } from './scenes.js';

const BAY = 5, BAYS = 9, R = 4.2;
let r, scene, cam, drops, glowCanvas;

export function setup(w, h) {
  r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(w, h); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.78;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#12063a'); scene.fog = new THREE.Fog('#240a66', 8, 34);
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.3;
  cam = new THREE.PerspectiveCamera(58, w / h, 0.1, 80);
  const gold = metal('#ffb52e', { metalness: 0.95, roughness: 0.2, emissive: '#7a3400', emissiveIntensity: 0.25 });
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // Deposit boxes round the wall. Colours and doors repeat per bay so the loop closes.
  const N = 22, M = 4; const cells = []; for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) cells.push([i, j, rnd(), rnd()]);
  const total = cells.length * BAYS; const box = new THREE.InstancedMesh(new RoundedBoxGeometry(1.1, 1.0, 0.5, 3, 0.09), mat('#ffffff', { metalness: 0.6, roughness: 0.3 }), total);
  const plate = new THREE.InstancedMesh(new RoundedBoxGeometry(0.62, 0.16, 0.08, 2, 0.03), gold, total); const knob = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 16, 12), gold, total);
  const o = new THREE.Object3D(), v = new THREE.Vector3(), c = new THREE.Color(); let n = 0;
  for (let b = 0; b < BAYS; b++) for (const [i, j, p, q] of cells) {
    const a = i / N * Math.PI * 2; const rad = R + 0.3 - (p > 0.9 ? 0.32 : 0); o.position.set(Math.cos(a) * rad, Math.sin(a) * rad, 3 - b * BAY - 0.75 - j * 1.12); o.up.set(0, 0, 1); o.lookAt(0, 0, o.position.z); o.updateMatrix(); box.setMatrixAt(n, o.matrix);
    box.setColorAt(n, c.set(q < 0.14 ? '#ffb52e' : q < 0.3 ? '#a30f74' : q < 0.62 ? '#32139e' : '#1a0a66'));
    const base = o.matrix.clone(); plate.setMatrixAt(n, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.2, 0.27))); knob.setMatrixAt(n, base.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.2, 0.3))); n++;
  }
  scene.add(box, plate, knob);
  for (let b = 0; b < BAYS; b++) {
    const z = 3 - b * BAY;
    scene.add(mesh(new THREE.TorusGeometry(R + 0.05, 0.3, 24, 90), gold, 0, 0, z));
    for (const [d, color] of [[-0.42, '#ff2f9a'], [0.42, '#ff9a2e']]) { const t = mesh(new THREE.TorusGeometry(R - 0.08, 0.06, 12, 90), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.4), fog: true }), 0, 0, z + d); t.castShadow = false; scene.add(t); }
  }
  // Loose coins heaped along the floor.
  const loose = []; for (let i = 0; i < 230; i++) { const x = (rnd() + rnd() - 1) * 3.1; loose.push([x, -Math.sqrt(R * R - x * x) + 0.12 + rnd() * 0.75 * (1 - Math.abs(x) / 3.4), rnd() * BAY, rnd() * 0.9 - 0.45, rnd() * 0.9 - 0.45]); }
  const face = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.33, 0.33, 0.07, 36), metal('#ffc02e', { metalness: 0.85, roughness: 0.22, emissive: '#8a3d00', emissiveIntensity: 0.35 }), loose.length * BAYS); n = 0;
  o.up.set(0, 1, 0); for (let b = 0; b < BAYS; b++) for (const [x, y, z, a, e] of loose) { o.position.set(x, y, 3 - b * BAY - z); o.rotation.set(a, 0, e); o.updateMatrix(); face.setMatrixAt(n++, o.matrix); }
  scene.add(face);
  // Lights travel with the camera, so they never break the loop.
  scene.add(cam); for (const [color, k, x, y, z] of [['#ffd9a0', 26, -2, 2.4, 1], ['#ff3fa0', 34, 3, 1, -9], ['#7a5cff', 40, -3, -1, -13], ['#ffb347', 120, 0, 0.5, -24]]) { const l = new THREE.PointLight(color, k, 40, 1.6); l.position.set(x, y, z); cam.add(l); }
  const halo = document.createElement('canvas'); halo.width = halo.height = 256; const hx = halo.getContext('2d'); const g = hx.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.2, 'rgba(255,170,70,.75)'); g.addColorStop(0.55, 'rgba(255,50,150,.28)'); g.addColorStop(1, 'rgba(120,40,255,0)'); hx.fillStyle = g; hx.fillRect(0, 0, 256, 256);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(halo), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.position.set(0, 0, -30); s.scale.setScalar(9); cam.add(s);
  drops = []; const kinds = [coin(false), coin(true), plainCoin(), coin(true), coin(false), gem('#19f0a0', '#00915e'), gem('#ff5fa8', '#b0104f')];
  for (let i = 0; i < 34; i++) { const z = -3.4 - rnd() * 11; const span = -z * 1.35 + 2.4; const m = kinds[i % kinds.length].clone(); m.scale.setScalar(0.17 + rnd() * 0.08); cam.add(m); drops.push({ m, x: (rnd() * 2 - 1) * Math.min(3.1, -z * 0.95), z, span, off: rnd(), falls: z > -6 ? 2 : 1, s1: 1 + ((rnd() * 2) | 0), s2: 1 + ((rnd() * 2) | 0), a: rnd() * 6 }); }
  glowCanvas = document.createElement('canvas'); glowCanvas.width = w / 4; glowCanvas.height = h / 4;
}

/** Frame at t in [0, 1). */
export function frame(t, w, h) {
  const T = Math.PI * 2; cam.position.set(Math.sin(t * T) * 0.22, 0.25 + Math.sin(t * T * 1) * 0.1, -t * BAY); cam.rotation.set(0, 0, Math.sin(t * T) * 0.02);
  for (const d of drops) { const k = (d.off + t * d.falls) % 1; d.m.position.set(d.x, d.span / 2 - k * d.span, d.z); d.m.rotation.set(d.a + t * T * d.s1, d.a + t * T * d.s2, 0.4); }
  r.render(scene, cam);
  const out = document.createElement('canvas'); out.width = w; out.height = h; const x = out.getContext('2d'); x.drawImage(r.domElement, 0, 0);
  const g = glowCanvas.getContext('2d'); g.filter = 'brightness(.62) contrast(2.2) blur(7px)'; g.clearRect(0, 0, w / 4, h / 4); g.drawImage(r.domElement, 0, 0, w / 4, h / 4);
  x.globalCompositeOperation = 'screen'; x.globalAlpha = 0.75; x.drawImage(glowCanvas, 0, 0, w, h); return out.toDataURL('image/jpeg', 0.93);
}
