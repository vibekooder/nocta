// Renders the looping vault film (public/art/vault.mp4 and its poster) from film.js. Needs ffmpeg.
//   npm i --prefix /tmp/art three playwright && THREE_DIR=/tmp/art/node_modules/three node tools/art/film.mjs [stills]
//   With "stills" it only writes three frames to /tmp/film for a look.
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const here = import.meta.dirname; const three = process.env.THREE_DIR;
if (!three) throw new Error('Set THREE_DIR to an installed copy of three');
const { chromium } = createRequire(path.join(three, 'x.js'))('playwright');
const out = path.resolve(here, '../../apps/web/public/art'); await mkdir(out, { recursive: true });
const font = path.resolve(here, '../../apps/web/node_modules/@fontsource-variable/unbounded/files/unbounded-latin-wght-normal.woff2');
const html = `<!doctype html><style>@font-face{font-family:Unbounded;src:url(/font.woff2);font-weight:200 900}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">import * as m from '/film.js'; window.art = m;</script>`;
const server = createServer(async (q, s) => {
  const p = new URL(q.url, 'http://x').pathname;
  try {
    if (p === '/') return s.setHeader('content-type', 'text/html').end(html);
    const f = p === '/font.woff2' ? font : p.startsWith('/three/') ? path.join(three, p.slice(6)) : path.join(here, path.basename(p));
    const b = await readFile(f); s.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'font/woff2').end(b);
  } catch { s.statusCode = 404; s.end(); }
}).listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const W = 1280, H = 720, FRAMES = 144, FPS = 24, WORKERS = 3; const dir = '/tmp/film'; await mkdir(dir, { recursive: true });
const todo = process.argv[2] === 'stills' ? [0, 50, 100] : Array.from({ length: FRAMES }, (_, i) => i);
await Promise.all(Array.from({ length: Math.min(WORKERS, todo.length) }, async () => {
  const page = await b.newPage(); page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction('window.art'); await page.evaluate(([w, h]) => window.art.setup(w, h), [W, H]);
  for (let i = todo.shift(); i !== undefined; i = todo.shift()) await writeFile(path.join(dir, `${String(i).padStart(3, '0')}.jpg`), Buffer.from((await page.evaluate(([t, w, h]) => window.art.frame(t, w, h), [i / FRAMES, W, H])).split(',')[1], 'base64'));
}));
await b.close(); server.close();
if (process.argv[2] !== 'stills') {
  const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
  ff('-framerate', String(FPS), '-i', `${dir}/%03d.jpg`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(out, 'vault.mp4'));
  ff('-framerate', String(FPS), '-i', `${dir}/%03d.jpg`, '-vf', 'crop=560:720', '-c:v', 'libx264', '-preset', 'slow', '-crf', '29', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(out, 'vault-tall.mp4'));
  ff('-i', `${dir}/000.jpg`, '-c:v', 'libwebp', '-quality', '72', path.join(out, 'vault.webp'));
}
