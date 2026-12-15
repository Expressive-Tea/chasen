import assert from 'node:assert/strict';
import { graph } from '../src/graph.js';
import { page } from '../src/page.js';
import { compile } from '../src/compile.js';
import { defs, config } from './page-app.js';

const g = graph(defs());
const p = page(g, null, config(g));
const html = p.ssr();
assert.equal(html, '<main><h1>Hola, Ana</h1><article><p>Uno</p><p>Dos</p></article><template></template><button>toggle</button>' +
  '<div><div class=""><span>a</span><a>x</a></div><div class=""><span>b</span><a>x</a></div></div></main>');

// Placement: the article list needs only server data, so it is a server list; the rows list is client.
assert.equal(p.lists.paras.placement, 'server');
assert.equal(p.lists.rows.placement, 'client');
// The payload carries client state only: no user, title or article.
assert.deepEqual(Object.keys(g.payload()).sort(), ['count', 'open', 'rows', 'selected']);

// if renders its element when the node is truthy.
g.set({ open: true });
assert.match(page(graph({ ...defs(), open: { value: true, on: 'client' } }), null, config(g)).ssr(), /<p>Rows: <b>2<\/b><\/p>/);

// Compile-time checks against the graph.
const known = new Set(['a']);
assert.throws(() => page(g, null, { view: '<p>{nope}</p>' }), /\{nope\} is not provided/);
assert.throws(() => page(g, null, { view: '<p each={ghost}></p>' }), /each=\{ghost\} names no list/);
assert.throws(() => page(g, null, { view: '<p if={open}>x</p>' }), /root element cannot have if/);
assert.throws(() => compile('<div><p if={a}><i each={l}></i></p></div>', known, new Set(), new Set(['l'])), /inside an if/);
assert.throws(() => compile('<div><p each={l}><i></i></p></div>', known, new Set(), new Set(['l'])), /must be empty/);
assert.throws(() => page(g, null, { view: '<div><button on:click={go}>x</button></div>' }), /names no action/);
