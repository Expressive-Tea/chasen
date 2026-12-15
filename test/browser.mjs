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
    const lists = () => Object.keys(window.g.values).filter((k) => k.startsWith('list#')).length;
    out.closed = q('main > p[data-else]')?.textContent === 'closed' && !q('main > p b');
    out.listsClosed = lists();
    q('button').click();                                                              // page event -> open = true
    out.opened = q('main > p b')?.textContent;
    out.btnClass = q('button').className;
    out.tags = qa('main > p span i').map((e) => e.textContent);                       // each inside if
    out.listsOpen = lists();
    q('button').click(); q('button').click();                                         // close and reopen: the tags list is disposed and re-created
    out.listsReopened = lists();
    qa('div > div > span')[1].click();                                                // row event -> selected = 2
    out.selected = qa('div > div').map((e) => e.className);
    out.dataSel = qa('div > div').map((e) => e.dataset.sel);
    qa('div > div > a')[0].click();                                                   // row event -> rows without 1
    out.afterDrop = qa('div > div > span').map((e) => e.textContent);
    out._keep = qa('div > div > span')[0];
    out.countAfterDrop = q('main > p b')?.textContent;                                // derived node inside the if-block
    q('button.rename').click();                                                       // same keys, new item objects
    out.renamed = qa('div > div > span').map((e) => e.textContent);
    out.renamedSameNode = qa('div > div > span')[0] === out._keep;
    q('button').click();                                                              // close again
    out.closedAgain = q('main > p[data-else]')?.textContent === 'closed' && !q('main > p b');
    delete out._keep;
    out.articleOnClient = window.g.values.article !== undefined;           // used only by the server list
    out.userOnClient = window.g.values.user?.name;                                   // boundary: a client expression reads it
    return out;
  }, mode);
  assert.deepEqual(errors, [], mode + ': page errors');
  assert.equal(r.title, 'Hola, Ana', mode);
  assert.deepEqual(r.paras, ['Uno', 'Dos'], mode);
  if (mode === 'hydrate') {
    assert.equal(r.reused, true, 'hydrate keeps the server DOM');
    assert.equal(r.serverListBound, false, 'server-placed list is not hydrated');
    assert.equal(r.articleOnClient, false, 'server-only data never reaches the client');
    assert.equal(r.userOnClient, 'Ana', 'a client expression gets its server input as a boundary value');
  }
  assert.equal(r.closed, true, mode + ': if=false renders the else branch');
  assert.equal(r.opened, '2', mode + ': if toggles on with its holes bound');
  assert.deepEqual(r.tags, ['x', 'y'], mode + ': each inside if');
  assert.equal(r.listsOpen, r.listsClosed + 1, mode + ': opening the branch adds its list node');
  assert.equal(r.listsReopened, r.listsOpen, mode + ': closing disposes the list node (no leak)');
  assert.deepEqual(r.selected, ['', 'on'], mode + ': row expression over a field and an outer need');
  assert.deepEqual(r.dataSel, ['2', '2'], mode + ': plain outer-need hole in a row');
  assert.equal(r.btnClass, 'is-open', mode + ': page expression updates');
  assert.deepEqual(r.afterDrop, ['b'], mode + ': items node drives the list');
  assert.equal(r.countAfterDrop, '1', mode + ': derived node updates inside the if-block');
  assert.deepEqual(r.renamed, ['B'], mode + ': same key + new item object refreshes the row');
  assert.equal(r.renamedSameNode, true, mode + ': ...without re-creating its DOM');
  assert.equal(r.closedAgain, true, mode + ': if toggles off to else');
  await pg.close();
  console.log(mode, 'ok');
}
await browser.close();
