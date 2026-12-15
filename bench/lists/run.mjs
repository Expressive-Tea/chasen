// node bench/lists/run.mjs '{"runs":10}'  -> each framework bundled with esbuild, run in headless Chromium.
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
const opts = JSON.parse(process.argv[2] ?? '{}');
const browser = await chromium.launch();
const results = {};
for (const [name, entry] of Object.entries(fws)) {
  const bundle = (contents) => build({ stdin: { contents, resolveDir: 'bench/lists', loader: 'js' }, bundle: true, write: false, format: 'iife', minify: true,
    platform: 'browser', conditions: ['browser'], define: { 'process.env.NODE_ENV': '"production"' }, plugins, logLevel: 'error' });
  const out = await bundle(`import * as fw from './${entry}'; import { run } from './harness.js'; window.go = (o) => run(fw, o);`);
  const alone = await bundle(`import * as fw from './${entry}'; window.fw = fw;`); // framework + adapter only, no harness
  const kb = +(alone.outputFiles[0].contents.length / 1024).toFixed(1);
  const page = await browser.newPage();
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: out.outputFiles[0].text });
  results[name] = await page.evaluate((o) => window.go(o), opts).then((r) => ({ ...r, kb }), (e) => ({ error: String(e.message).split('\n')[0].slice(0, 70), kb }));
  await page.close();
}
await browser.close();
console.log(JSON.stringify(opts), 'medians in ms (script + forced layout, no paint); kb = minified framework + adapter');
console.table(results);
