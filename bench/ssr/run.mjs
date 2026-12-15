// node bench/ssr/run.mjs '{"runs":15}'
// Same page everywhere: a 100-paragraph article that depends only on server data + 1000 interactive rows.
// Every page is served over HTTP (localhost) and loaded by navigation, so all five pay for real requests:
//   server ms      median wall time of a full GET (render + serialize + send), warm
//   interactive ms navigation start -> hydrated (client marks performance.now() when hydration is done)
//   hydrate ms     client script start -> hydrated (not available for Next: its scripts load in chunks)
// Next.js 16 (App Router, React Server Components) runs from bench/rsc (npm install && npm run build there first).
import { build } from 'esbuild';
import { compile } from 'svelte/compiler';
import { transformAsync } from '@babel/core';
import { chromium } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { makeData } from './data.js';

const plugins = (ssr) => [{ name: 'compilers', setup(b) {
  b.onLoad({ filter: /\.svelte$/ }, async (a) => ({ contents: compile(await readFile(a.path, 'utf8'), { filename: a.path, generate: ssr ? 'server' : 'client' }).js.code, loader: 'js' }));
  b.onLoad({ filter: /\.jsx$/ }, async (a) => ({ contents: (await transformAsync(await readFile(a.path, 'utf8'), { filename: a.path,
    presets: [['babel-preset-solid', { generate: ssr ? 'ssr' : 'dom', hydratable: true }]] })).code, loader: 'js' }));
} }];
const fws = { chasen: ['chasen-server.js', 'chasen-client.js'], solid: ['solid-server.jsx', 'solid-client.jsx'], svelte: ['svelte-server.js', 'svelte-client.js'], react: ['react-server.js', 'react-client.js'] };
const { runs = 15 } = JSON.parse(process.argv[2] ?? '{}');
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return +s[s.length >> 1].toFixed(2); };
const kb = (n) => +(n / 1024).toFixed(1);
const gz = (s) => gzipSync(s).length;
await mkdir('bench/ssr/dist', { recursive: true });

// Our four: build server + client, serve each page with a fresh render per request.
const pages = {};
for (const [name, [server, client]] of Object.entries(fws)) {
  const common = { bundle: true, minify: true, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error' };
  await build({ ...common, entryPoints: ['bench/ssr/' + server], outfile: `bench/ssr/dist/${name}-server.mjs`, format: 'esm', platform: 'node', packages: 'external', plugins: plugins(true) });
  const { render } = await import('./dist/' + name + '-server.mjs');
  const js = (await build({ ...common, entryPoints: ['bench/ssr/' + client], write: false, format: 'iife', platform: 'browser', conditions: ['browser'], plugins: plugins(false) })).outputFiles[0].text;
  const ssrT = [];
  for (let i = 0; i < 20 + runs; i++) { const d = makeData(); const s = performance.now(); const o = render(d); Buffer.byteLength(o.head + o.html + JSON.stringify(o.payload)); if (i >= 20) ssrT.push(performance.now() - s); }
  pages[name] = { render, js, renderMs: med(ssrT) };
}
const doc = (name) => {
  const { render, js } = pages[name];
  const out = render(makeData());
  const json = JSON.stringify(out.payload).replace(/</g, '\\u003c');
  const data = `<script>window.__DATA__=${json}</script>`;
  return { html: `<!doctype html><html><head>${out.head}</head><body><div id="root">${out.html}</div>${data}<script>window.first=document.querySelector('#root .row')</script><script src="/${name}.js"></script></body></html>`, payload: json };
};
const server = createServer((req, res) => {
  const m = /^\/(\w+)(\.js)?$/.exec(req.url);
  if (!m || !pages[m[1]]) { res.writeHead(404).end(); return; }
  if (m[2]) { res.writeHead(200, { 'content-type': 'text/javascript' }).end(pages[m[1]].js); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(doc(m[1]).html);
}).listen(3457);

// Next.js with RSC.
let next = null;
if (existsSync('bench/rsc/.next')) {
  next = spawn('npx', ['next', 'start', '-p', '3456'], { cwd: 'bench/rsc', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch('http://localhost:3456/')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
}
const targets = Object.keys(pages).map((n) => [n, `http://localhost:3457/${n}`]);
if (next) targets.push(['next-rsc', 'http://localhost:3456/']);

const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const results = {};
for (const [name, url] of targets) {
  const serverT = [];
  for (let i = 0; i < 10 + runs; i++) { const s = performance.now(); await (await fetch(url)).text(); if (i >= 10) serverT.push(performance.now() - s); }
  const html = await (await fetch(url)).text();
  // Data the client receives besides the HTML markup: our inline __DATA__, or Next's RSC flight chunks.
  const payload = name === 'next-rsc'
    ? [...html.matchAll(/<script>(self\.__next_f\.push\([\s\S]*?\))<\/script>/g)].map((m) => m[1]).join('')
    : doc(name).payload;
  const interT = [], hydT = [], errors = [];
  let jsBytes = 0, jsGz = 0, reused, interactive;
  for (let r = 0; r < runs; r++) {
    const p = await browser.newPage();
    const scripts = [];
    p.on('response', (res) => { if (res.request().resourceType() === 'script') scripts.push(res); });
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 100)); });
    p.on('pageerror', (e) => errors.push(String(e).slice(0, 100)));
    await p.goto(url);
    await p.waitForFunction(() => window.hydratedAt && window.api, null, { timeout: 10000 });
    const res = await p.evaluate(() => {
      const rows = () => document.querySelectorAll('#root .row');
      const reused = rows()[0] === window.first && rows().length === 1000;
      window.api.select(5);
      const d = document.querySelectorAll('#root .danger');
      return { at: window.hydratedAt, ms: window.hydrated, reused, interactive: d.length === 1 && d[0] === rows()[4] };
    });
    interT.push(res.at); if (res.ms != null) hydT.push(res.ms);
    reused = res.reused; interactive = res.interactive;
    if (r === 0) for (const s of scripts) { const b = await s.body(); jsBytes += b.length; jsGz += gz(b); }
    await p.close();
  }
  const markup = name === 'next-rsc' ? html.replace(/<script[\s\S]*?<\/script>/g, '') : html.replace(payload, '');
  results[name] = {
    'render ms': pages[name]?.renderMs ?? '-', 'server ms': med(serverT),
    'markup kb': kb(markup.length), 'data kb': kb(payload.length), 'html gz kb': kb(gz(html)),
    'js kb': kb(jsBytes), 'js gz kb': kb(jsGz),
    'hydrate ms': hydT.length ? med(hydT) : '-', 'interactive ms': med(interT), reused, interactive,
    errors: [...new Set(errors)].join(' | ').slice(0, 60),
  };
}
await browser.close();
server.close();
next?.kill();
console.log(`median of ${runs}. render = render fn only (ours); server = full HTTP GET wall time; data = payload besides markup (inline JSON, or RSC flight);`);
console.log('html gz = whole HTML response gzipped (markup + data, no external JS); interactive = navigation start -> hydrated; reused = server DOM kept.');
console.table(results);
