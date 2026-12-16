import assert from 'node:assert/strict';
import { graph } from '../src/graph.js';
import { page } from '../src/page.js';
import { compile } from '../src/compile.js';
import { defs, config } from './page-app.js';

const g = graph(defs());
const p = page(g, null, config(g));
const html = p.ssr();
assert.equal(html, '<main><h1>Hola, Ana</h1><article><p>Uno</p><p>Dos</p></article><p data-else>closed</p><button class="is-closed" title="2">toggle</button><button class="rename">rename</button>' +
  '<div><div class="" data-sel="0"><span>a</span><a>x</a></div><div class="" data-sel="0"><span>b</span><a>x</a></div></div></main>');

// Placement: the article list needs only server data, so it is a server list; the rows list is client.
// (lists are created per render; placement is checked in the browser test and via the payload below)
// The payload carries client state only: no user, title or article.
// The title expression reads server data (user) and client data (count): it is a client node, so its server input
// is in the payload as a boundary value. Expression nodes themselves are internal (recomputed, not shipped).
assert.deepEqual(Object.keys(g.payload()).sort(), ['count', 'open', 'rows', 'selected', 'tags', 'user']);
assert.equal(g.where("user.name == 'Ana' && count"), 'client');
assert.deepEqual(g.explain ? Object.keys(g.values).filter((k) => k.includes('?')).sort() : [], ["open ? 'is-open' : 'is-closed'"]);

// if renders its element when the node is truthy.
g.set({ open: true });
assert.match(page(graph({ ...defs(), open: { value: true, on: 'client' } }), null, config(g)).ssr(), /<p>Rows: <b>2<\/b><span><i>x<\/i><i>y<\/i><\/span><\/p>/);

// Compile-time checks against the graph.
const known = new Set(['a']);
assert.throws(() => page(g, null, { view: '<p>{nope}</p>' }), /\{nope\} is not provided/);
assert.throws(() => page(g, null, { view: '<p @each={ghost}></p>' }), /@each=\{ghost\} names no list/);
assert.throws(() => page(g, null, { view: '<p @if={open}>x</p>' }), /root element cannot have @if/);
const ctxs = { each: () => '<li>x</li>' };
assert.equal(compile('<div><p @if={a}><i @each={l}></i></p></div>', known, new Set(), new Set(['l'])).ssr({ a: 1 }, ctxs), '<div><p><i><li>x</li></i></p></div>');
// else shares the if's slot; the server marks the else branch so hydration knows which one it got.
const te = compile('<div><p @if={a}>yes</p> <p @else>no</p><b>{a}</b></div>', known);
assert.equal(te.ssr({ a: 1 }), '<div><p>yes</p><b>1</b></div>');
assert.equal(te.ssr({ a: 0 }), '<div><p data-else>no</p><b>0</b></div>');
assert.throws(() => compile('<div><p @else>no</p></div>', known), /must directly follow/);
// Boolean and live attributes: false/null omit the attribute in SSR.
const tb = compile('<div><input type="checkbox" checked={a}></div>', known);
assert.equal(tb.ssr({ a: false }), '<div><input type="checkbox"></div>');
assert.equal(tb.ssr({ a: true }), '<div><input type="checkbox" checked></div>');
assert.throws(() => compile('<div><p @each={l}><i></i></p></div>', known, new Set(), new Set(['l'])), /must be empty/);
assert.throws(() => page(g, null, { view: '<div><button onclick={go}>x</button></div>' }), /names no action/);

// Expressions.
import { expr } from '../src/compile.js';
const ev = (s, o) => expr(s).fn((n) => o[n]);
assert.equal(ev("a == 'x' ? 'yes' : 'no'", { a: 'x' }), 'yes');
assert.equal(ev("a == 'x' ? 'yes'", { a: 'y' }), null);
assert.equal(ev('!a && (b || c.d)', { a: 0, b: 0, c: { d: 7 } }), 7);
assert.equal(ev('a != 1 ? b ? 1 : 2 : 3', { a: 2, b: 0 }), 2);
assert.equal(ev("'it\\'s'", {}), "it's");
assert.equal(ev('a == 1', { a: '1' }), false, 'strict equality');
assert.deepEqual(expr('a.b == c ? d : 1').deps, ['a', 'c', 'd']);
assert.throws(() => expr('a +'), /bad expression/);
assert.throws(() => expr('a ? '), /unexpected end/);
assert.throws(() => page(g, null, { view: "<p>{nope == 1 ? 'x'}</p>" }), /reads "nope"/);
assert.throws(() => page(g, null, { view: '<div><b onclick={a == 1}>x</b></div>' }), /names no action/);
// Same expression in two pages: one node.
page(g, null, { view: "<p class={open ? 'is-open' : 'is-closed'}>x</p>" });

// @focus={expr} is client-only behaviour: never an attribute in SSR.
assert.equal(compile('<div><input @focus={a}></div>', known).ssr({ a: true }), '<div><input></div>');
