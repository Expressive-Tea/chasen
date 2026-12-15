// node bench/ssr/run.mjs '{"runs":15}' -> SSR time (Node), bytes, client JS, hydration time (Chromium), DOM reuse + interactivity checks.
import { build } from 'esbuild';
import { compile } from 'svelte/compiler';
import { transformAsync } from '@babel/core';
import { chromium } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';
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
await mkdir('bench/ssr/dist', { recursive: true });
const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const results = {};
for (const [name, [server, client]] of Object.entries(fws)) {
  const common = { bundle: true, minify: true, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error' };
  const outfile = `bench/ssr/dist/${name}-server.mjs`;
  await build({ ...common, entryPoints: ['bench/ssr/' + server], outfile, format: 'esm', platform: 'node', packages: 'external', plugins: plugins(true) });
  const { render } = await import('./dist/' + name + '-server.mjs');
  // Server render time (includes building the app state from data), warm.
  const ssrT = [];
  let out;
  for (let i = 0; i < 20 + runs; i++) { const d = makeData(); const s = performance.now(); out = render(d); Buffer.byteLength(out.head + out.html) + Buffer.byteLength(JSON.stringify(out.payload)); /* encode as a server would: flattens lazy strings */ if (i >= 20) ssrT.push(performance.now() - s); }
  const json = JSON.stringify(out.payload).replace(/</g, '\\u003c');
  const js = (await build({ ...common, entryPoints: ['bench/ssr/' + client], write: false, format: 'iife', platform: 'browser', conditions: ['browser'], plugins: plugins(false) })).outputFiles[0].text;
  const doc = `<!doctype html><html><head>${out.head}</head><body><div id="root">${out.html}</div><script>window.__DATA__=${json}</script>` +
    `<script>window.first=document.querySelector('#root .row')</script><script>${js}</script></body></html>`;
  const hydT = [], errors = [];
  let reused, interactive;
  for (let r = 0; r < runs; r++) {
    const p = await browser.newPage();
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 100)); });
    p.on('pageerror', (e) => errors.push(String(e).slice(0, 100)));
    await p.setContent(doc);
    const res = await p.evaluate(async () => {
      if (window.ready) await window.ready;
      const rows = () => document.querySelectorAll('#root .row');
      const reused = rows()[0] === window.first && rows().length === 1000;
      window.api.select(5);
      const d = document.querySelectorAll('#root .danger');
      return { ms: window.hydrated, reused, interactive: d.length === 1 && d[0] === rows()[4] };
    });
    hydT.push(res.ms); reused = res.reused; interactive = res.interactive;
    await p.close();
  }
  results[name] = {
    'ssr ms': med(ssrT), 'html kb': kb(out.html.length + out.head.length), 'payload kb': kb(json.length), 'doc gz kb': kb(gzipSync(doc.replace(js, '')).length),
    'js kb': kb(js.length), 'js gz kb': kb(gzipSync(js).length), 'hydrate ms': med(hydT), reused, interactive, errors: [...new Set(errors)].join(' | ').slice(0, 80),
  };
}
await browser.close();
console.log(`Same page: 100-paragraph server-only article + 1000 interactive rows. ssr = Node render + JSON + UTF-8 encode, median of ${runs} warm runs; hydrate = client script start -> hydrated, median of ${runs} fresh pages.`);
console.log('doc gz = HTML + payload, gzipped, without the JS. reused = server DOM kept (no re-render). interactive = select works after hydration.');
console.table(results);
