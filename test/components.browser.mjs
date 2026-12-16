// Components in real Chromium: slots, a stateful component inside list rows, outer and item updates.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const js = (await build({ stdin: { resolveDir: 'test', loader: 'js', contents: `
  import { graph, page, component } from '../src/index.js';
  const Badge = component({ name: 'Badge', props: ['label', 'hot'], state: { n: 0 },
    derived: { text: ({ label, n }) => label + ':' + n },
    actions: { bump: ({ n }) => ({ n: n + 1 }) },
    view: '<b class={hot ? "hot"} on:click={bump}>{text}</b>' });
  const Line = component({ name: 'Line', props: ['it', 'sel', 'items'], components: { Badge },
    actions: { pick: ({ it }) => ({ sel: it.id }), rename: ({ it, items }) => ({ items: items.map((x) => (x.id === it.id ? { ...x, label: x.label + '!' } : x)) }) },
    view: '<li><Badge label={it.label} hot={sel == it.id} /><i on:click={pick}>pick</i><u on:click={rename}>rename</u></li>' });
  const Card = component({ name: 'Card', props: ['title'], view: '<section><h2>{title}</h2><slot></slot></section>' });
  const g = graph({ items: { value: [{ id: 1, label: 'a' }, { id: 2, label: 'b' }], on: 'client' }, sel: { value: 0, on: 'client' } });
  page(g, document.getElementById('root'), { components: { Card, Line },
    view: '<div><Card title="Rows"><ul><Line each={items} sel={sel} items={items} /></ul></Card></div>' }).mount();
  window.g = g;` }, bundle: true, write: false, format: 'iife', logLevel: 'error' })).outputFiles[0].text;

const browser = await chromium.launch();
const pg = await browser.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(String(e)));
await pg.setContent(`<!doctype html><body><div id="root"></div><script>${js}</script></body>`);
const r = await pg.evaluate(() => {
  const qa = (s) => [...document.querySelectorAll(s)];
  const text = () => qa('li b').map((b) => b.textContent + (b.className ? '#' + b.className : ''));
  const out = { title: document.querySelector('h2').textContent, start: text() };
  qa('li b')[0].click(); qa('li b')[0].click();               // row-local state in the nested component
  out.bumped = text();
  qa('li i')[1].click();                                      // row action writes an outer source; nested prop follows
  out.picked = text();
  const keep = qa('li b')[0];
  qa('li u')[0].click();                                      // new item object: nested prop updates, state kept, DOM kept
  out.renamed = text();
  out.sameNode = qa('li b')[0] === keep;
  return out;
});
assert.deepEqual(errors, []);
assert.equal(r.title, 'Rows');
assert.deepEqual(r.start, ['a:0', 'b:0']);
assert.deepEqual(r.bumped, ['a:2', 'b:0'], 'nested state is per row');
assert.deepEqual(r.picked, ['a:2', 'b:0#hot'], 'outer node reaches the nested prop');
assert.deepEqual(r.renamed, ['a!:2', 'b:0#hot'], 'item change reaches the nested prop and keeps its state');
assert.equal(r.sameNode, true);
await browser.close();
console.log('components ok');
