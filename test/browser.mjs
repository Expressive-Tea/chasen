// Real-DOM checks for page(): hydrate (resume) and fresh mount, in headless Chromium. Run: npm run test:browser
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { graph } from '../src/graph.js';
import { page } from '../src/page.js';
import { defs, config } from './page-app.js';

const sg = graph(defs());
const html = page(sg, null, config(sg)).ssr();
const payload = JSON.stringify(sg.payload());
const js = (await build({ stdin: { resolveDir: 'test', loader: 'js', contents: `
  import { graph } from '../src/graph.js'; import { page } from '../src/page.js'; import { defs, config } from './page-app.js';
  window.boot = (mode) => {
    const root = document.getElementById('root');
    const g = mode === 'hydrate' ? graph(defs(), window.__DATA__) : graph(defs());
    const p = page(g, root, config(g));
    mode === 'hydrate' ? p.hydrate() : p.mount();
    window.g = g; window.p = p;
  };` }, bundle: true, write: false, format: 'iife', logLevel: 'error' })).outputFiles[0].text;

const browser = await chromium.launch();
for (const mode of ['hydrate', 'mount']) {
  const pg = await browser.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(String(e)));
  const body = mode === 'hydrate' ? `<div id="root">${html}</div><script>window.__DATA__=${payload}</script>` : '<div id="root"></div>';
  await pg.setContent(`<!doctype html><body>${body}<script>${js}</script></body>`);
  const r = await pg.evaluate((mode) => {
    const root = document.getElementById('root');
    const first = root.querySelector('main');
    window.boot(mode);
    const q = (s) => root.querySelector(s), qa = (s) => [...root.querySelectorAll(s)];
    const out = { reused: q('main') === first, title: q('h1').textContent, paras: qa('article p').map((e) => e.textContent) };
    out.serverListBound = qa('article p').some((e) => e.$row);                       // must be false when hydrating
    out.closed = q('main > template') !== null && !q('main > p');
    q('button').click();                                                              // page event -> open = true
    out.opened = q('main > p b')?.textContent;
    qa('div > div > span')[1].click();                                                // row event -> selected = 2
    out.selected = qa('div > div').map((e) => e.className);
    qa('div > div > a')[0].click();                                                   // row event -> rows without 1
    out.afterDrop = qa('div > div > span').map((e) => e.textContent);
    out.countAfterDrop = q('main > p b')?.textContent;                                // derived node inside the if-block
    q('button').click();                                                              // close again
    out.closedAgain = q('main > template') !== null && !q('main > p');
    out.userOnClient = 'user' in window.g.values && window.g.values.user !== undefined;
    return out;
  }, mode);
  assert.deepEqual(errors, [], mode + ': page errors');
  assert.equal(r.title, 'Hola, Ana', mode);
  assert.deepEqual(r.paras, ['Uno', 'Dos'], mode);
  if (mode === 'hydrate') {
    assert.equal(r.reused, true, 'hydrate keeps the server DOM');
    assert.equal(r.serverListBound, false, 'server-placed list is not hydrated');
    assert.equal(r.userOnClient, false, 'server data never reaches the client');
  }
  assert.equal(r.closed, true, mode + ': if=false renders a placeholder');
  assert.equal(r.opened, '2', mode + ': if toggles on with its holes bound');
  assert.deepEqual(r.selected, ['', 'on'], mode + ': row action patched the graph');
  assert.deepEqual(r.afterDrop, ['b'], mode + ': items node drives the list');
  assert.equal(r.countAfterDrop, '1', mode + ': derived node updates inside the if-block');
  assert.equal(r.closedAgain, true, mode + ': if toggles off');
  await pg.close();
  console.log(mode, 'ok');
}
await browser.close();
