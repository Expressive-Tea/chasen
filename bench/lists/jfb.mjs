// node bench/lists/jfb.mjs '{"runs":15}'
import { build } from 'esbuild';
import { compile } from 'svelte/compiler';
import { transformAsync } from '@babel/core';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const plugins = [{ name: 'compilers', setup(b) {
  b.onLoad({ filter: /\.svelte$/ }, async (a) => ({ contents: compile(await readFile(a.path, 'utf8'), { filename: a.path, generate: 'client' }).js.code, loader: 'js' }));
  b.onLoad({ filter: /\.jsx$/ }, async (a) => ({ contents: (await transformAsync(await readFile(a.path, 'utf8'), { filename: a.path, presets: ['babel-preset-solid'] })).code
    // babel-preset-solid 2.0.0-rc.2 emits el.$$click; the @solidjs/web 2.0.5 runtime reads el._$$click. Rename so Solid's
    // delegated events work as a matching compiler would emit them (see .specs/results.md).
    .replace(/\.\$\$(\w+)/g, (_, ev) => '._$$' + ev), loader: 'js' }));
} }];
const fws = { chasen: 'chasen.js', solid: 'solid.jsx', svelte: 'svelte.js', react: 'react.js' };
const { runs = 15, only } = JSON.parse(process.argv[2] ?? '{}');
const opNames = ['create1k', 'replace1k', 'update10', 'select', 'clickSelect', 'swap', 'remove', 'clickRemove', 'create10k', 'append1k', 'clear1k'];
const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync', '--js-flags=--expose-gc'] });
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return +s[s.length >> 1].toFixed(1); };
const timing = {}, memory = {};
for (const [name, entry] of Object.entries(fws)) {
  if (only && only !== name) continue;
  const out = await build({ stdin: { contents: `import * as fw from './${entry}'; import * as h from './jfb-harness.js'; window.fw = fw; window.h = h;`, resolveDir: 'bench/lists', loader: 'js' },
    bundle: true, write: false, format: 'iife', minify: true, platform: 'browser', conditions: ['browser'],
    define: { 'process.env.NODE_ENV': '"production"' }, plugins, logLevel: 'error' });
  const js = out.outputFiles[0].text;
  const fresh = async () => { const p = await browser.newPage(); await p.setContent('<!doctype html><body></body>'); await p.addScriptTag({ content: js }); return p; };
  timing[name] = {};
  for (const op of opNames) {
    const xs = [];
    for (let r = 0; r < runs; r++) { const p = await fresh(); xs.push(await p.evaluate((op) => window.h.measure(window.fw, op), op)); await p.close(); }
    timing[name][op] = med(xs);
  }
  // Memory: heap after GC at each step, MB.
  const p = await fresh(), cdp = await p.context().newCDPSession(p);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage'); return +((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576).toFixed(2); };
  memory[name] = {};
  for (const step of ['ready', 'run1k', 'update5', 'cycle5']) { await p.evaluate((s) => window.h.mem[s](window.fw), step); memory[name][step] = await heap(); }
  await p.close();
}
await browser.close();
console.log(`ms, median of ${runs} fresh pages, op start -> after paint (headless Chromium, vsync off)`);
console.table(timing);
console.log('MB JS heap after GC: ready (mounted, empty), run1k, +update10 x5, +create/clear 1k x5');
console.table(memory);
