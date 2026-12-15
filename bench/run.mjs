// node bench/run.mjs  -> bundles each framework with esbuild, runs it in headless Chromium, prints medians (ms).
import { build } from 'esbuild';
import { compileModule } from 'svelte/compiler';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const svelte = { name: 'svelte', setup(b) {
  b.onLoad({ filter: /\.svelte\.js$/ }, async (a) => ({ contents: compileModule(await readFile(a.path, 'utf8'), { filename: a.path, generate: 'client' }).js.code, loader: 'js' }));
} };
const fws = ['chasen', 'solid', 'svelte.svelte', 'react'];
const opts = JSON.parse(process.argv[2] ?? '{}');
const browser = await chromium.launch();
const results = {};
for (const fw of fws) {
  const out = await build({
    stdin: { contents: `import * as fw from './bench/${fw}.js'; import { run } from './bench/harness.js'; window.go = (o) => run(fw, o);`, resolveDir: '.', loader: 'js' },
    bundle: true, write: false, format: 'iife', minify: true, platform: 'browser', conditions: ['browser'],
    define: { 'process.env.NODE_ENV': '"production"' }, plugins: [svelte], logLevel: 'error',
  });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(fw, e));
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: out.outputFiles[0].text });
  const kb = +(out.outputFiles[0].contents.length / 1024).toFixed(1);
  results[fw.replace('.svelte', '')] = await page.evaluate((o) => window.go(o), opts).then((r) => ({ ...r, kb }), (e) => ({ error: String(e.message).split('\n')[0].slice(0, 60), kb }));
  await page.close();
}
await browser.close();
console.log(JSON.stringify(opts), 'medians in ms (script + forced layout), kb = minified bundle incl. harness');
console.table(results);
