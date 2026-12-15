import assert from 'node:assert/strict';
import { graph } from '../src/graph.js';
import { page } from '../src/page.js';
import { compile } from '../src/compile.js';
import { defs, config } from './page-app.js';

const g = graph(defs());
const p = page(g, null, config(g));
const html = p.ssr();
assert.equal(html, '<main><h1>Hola, Ana</h1><article><p>Uno</p><p>Dos</p></article><p data-else>closed</p><button>toggle</button><button class="rename">rename</button>' +
  '<div><div class=""><span>a</span><a>x</a></div><div class=""><span>b</span><a>x</a></div></div></main>');

// Placement: the article list needs only server data, so it is a server list; the rows list is client.
// (lists are created per render; placement is checked in the browser test and via the payload below)
// The payload carries client state only: no user, title or article.
assert.deepEqual(Object.keys(g.payload()).sort(), ['count', 'open', 'rows', 'selected', 'tags']);

// if renders its element when the node is truthy.
g.set({ open: true });
assert.match(page(graph({ ...defs(), open: { value: true, on: 'client' } }), null, config(g)).ssr(), /<p>Rows: <b>2<\/b><span><i>x<\/i><i>y<\/i><\/span><\/p>/);

// Compile-time checks against the graph.
const known = new Set(['a']);
assert.throws(() => page(g, null, { view: '<p>{nope}</p>' }), /\{nope\} is not provided/);
assert.throws(() => page(g, null, { view: '<p each={ghost}></p>' }), /each=\{ghost\} names no list/);
assert.throws(() => page(g, null, { view: '<p if={open}>x</p>' }), /root element cannot have if/);
const ctxs = { each: () => '<li>x</li>' };
assert.equal(compile('<div><p if={a}><i each={l}></i></p></div>', known, new Set(), new Set(['l'])).ssr({ a: 1 }, ctxs), '<div><p><i><li>x</li></i></p></div>');
// else shares the if's slot; the server marks the else branch so hydration knows which one it got.
const te = compile('<div><p if={a}>yes</p> <p else>no</p><b>{a}</b></div>', known);
assert.equal(te.ssr({ a: 1 }), '<div><p>yes</p><b>1</b></div>');
assert.equal(te.ssr({ a: 0 }), '<div><p data-else>no</p><b>0</b></div>');
assert.throws(() => compile('<div><p else>no</p></div>', known), /must directly follow/);
// Boolean and live attributes: false/null omit the attribute in SSR.
const tb = compile('<div><input type="checkbox" checked={a}></div>', known);
assert.equal(tb.ssr({ a: false }), '<div><input type="checkbox"></div>');
assert.equal(tb.ssr({ a: true }), '<div><input type="checkbox" checked></div>');
assert.throws(() => compile('<div><p each={l}><i></i></p></div>', known, new Set(), new Set(['l'])), /must be empty/);
assert.throws(() => page(g, null, { view: '<div><button on:click={go}>x</button></div>' }), /names no action/);
