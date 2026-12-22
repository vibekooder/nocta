// Renders apps/web/public/art/*.webp from scenes.js in headless Chromium.
//   npm i --prefix /tmp/art three playwright && THREE_DIR=/tmp/art/node_modules/three node tools/art/render.mjs [name...]
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const here = import.meta.dirname; const three = process.env.THREE_DIR;
if (!three) throw new Error('Set THREE_DIR to an installed copy of three');
const { chromium } = createRequire(path.join(three, 'x.js'))('playwright');
const out = path.resolve(here, '../../apps/web/public/art'); await mkdir(out, { recursive: true });
const font = path.resolve(here, '../../apps/web/node_modules/@fontsource-variable/unbounded/files/unbounded-latin-wght-normal.woff2');
const html = `<!doctype html><style>@font-face{font-family:Unbounded;src:url(/font.woff2);font-weight:200 900}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">import * as m from '/scenes.js'; import * as e from '/epic.js'; window.art = { SCENES: { ...m.SCENES, ...e.EPIC }, render: (n, z) => (e.EPIC[n] ? e.render(n) : m.render(n, z)) };</script>`;
const server = createServer(async (q, s) => {
  const p = new URL(q.url, 'http://x').pathname;
  try {
    if (p === '/') return s.setHeader('content-type', 'text/html').end(html);
    const f = p === '/font.woff2' ? font : p.startsWith('/three/') ? path.join(three, p.slice(6)) : path.join(here, path.basename(p));
    const b = await readFile(f); s.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'font/woff2').end(b);
  } catch { s.statusCode = 404; s.end(); }
}).listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage(); page.on('pageerror', (e) => console.error(e.message)); page.on('console', (m) => ['error', 'info'].includes(m.type()) && console.log(m.text()));
await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction('window.art');
const names = process.argv.slice(2).length ? process.argv.slice(2) : await page.evaluate('Object.keys(art.SCENES)');
for (const n of names) {
  const size = (n.startsWith('cat') && n !== 'catwalk') || n === 'boss' || n === 'hoard' ? 2000 : 1280;
  const url = await page.evaluate(([k, z]) => window.art.render(k, z), [n, size]);
  const buf = Buffer.from(url.split(',')[1], 'base64'); await writeFile(path.join(out, `${n}.webp`), buf); console.log(n, buf.length);
}
await b.close(); server.close();
