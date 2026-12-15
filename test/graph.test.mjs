import assert from 'node:assert/strict';
import { graph } from '../src/graph.js';
import { defs, page } from './app.js';

// Boot fails on a missing provider and on cycles.
assert.throws(() => graph({ a: { needs: ['ghost'], run: () => 1 } }), /"a" needs "ghost"/);
assert.throws(() => graph({ a: { needs: ['b'], run: () => 1 }, b: { needs: ['a'], run: () => 1 } }), /cycle/);

// Server: placement derived from the graph.
const server = graph(defs);
const r = server.report();
assert.deepEqual(r.server, ['user', 'prices', 'greeting', 'price']);
assert.deepEqual(r.client, ['seats', 'total', 'doubled', 'check']);
assert.deepEqual(r.boundary, ['price']);                     // the only server value the client needs

const html = server.ssr(page);
assert.equal(html, '<h1>Hola, Ana</h1><p>Seats: <span data-n="seats">1</span> - Total: $<span data-n="total">12</span> - <span data-n="check">12/2</span></p>');

// Payload carries no server-only data (user, prices, greeting never leave the server).
const payload = JSON.parse(JSON.stringify(server.payload()));
assert.deepEqual(Object.keys(payload).sort(), ['check', 'doubled', 'price', 'seats', 'total']);

// Client resumes: zero computations on load.
const client = graph(defs, payload);
assert.equal(client.runs, 0);
assert.equal(client.values.greeting, undefined);

// Hydrate against a fake DOM and update: glitch-free diamond, each node runs once.
const els = ['seats', 'total', 'check'].map((n) => ({ n, textContent: '', getAttribute: () => n }));
client.hydrate({ querySelectorAll: () => els });
const seen = [];
client.on('check', (v) => seen.push(v));
const changed = client.set({ seats: 3 });
assert.deepEqual(changed, ['seats', 'total', 'doubled', 'check']);
assert.equal(client.runs, 3);                                // total, doubled, check: once each
assert.deepEqual(seen, ['36/6']);                            // never an inconsistent '36/2' or '12/6'
assert.deepEqual(els.map((e) => e.textContent), ['3', '36', '36/6']);

assert.equal(client.explain('check'), 'check <- (total <- (seats), doubled <- (seats))');
assert.throws(() => client.set({ user: {} }), /not a source|server state/);
assert.deepEqual(client.set({ seats: 3 }), []);              // same value: nothing runs
assert.equal(client.runs, 3);

// Dynamic nodes: add/remove keep the boot guarantees.
const d = graph({ base: { value: 1, on: 'client' } });
assert.throws(() => d.add({ x: { needs: ['nope'], run: () => 0 } }), /add: "x" needs "nope"/);
assert.throws(() => d.add({ x: { needs: ['y'], run: () => 0 }, y: { needs: ['x'], run: () => 0 } }), /add: cycle/);
assert.throws(() => d.add({ base: { value: 2 } }), /already exists/);
d.add({ y: { needs: ['x'], run: (v) => v.x * 10 }, x: { needs: ['base'], run: (v) => v.base + 1 } }); // batch order doesn't matter
assert.equal(d.values.y, 20);
assert.deepEqual(d.set({ base: 2 }), ['base', 'x', 'y']);
assert.throws(() => d.remove(['x']), /"y" still needs "x"/);
d.remove(['x', 'y']);
assert.deepEqual(d.set({ base: 3 }), ['base']);

// Keyed list with an item scope, over a fake DOM parent.
import { list } from '../src/list.js';
const parent = {
  kids: [], moves: 0,
  insertBefore(el, anchor) { const els = el.items ?? [el]; this.kids = this.kids.filter((k) => !els.includes(k)); this.kids.splice(anchor ? this.kids.indexOf(anchor) : this.kids.length, 0, ...els); this.moves++; },
  set textContent(_) { this.kids = []; },
  ownerDocument: { createDocumentFragment: () => ({ items: [], append(el) { this.items.push(el); } }) },
  append(frag) { this.kids.push(...frag.items); },
};
const mk = (id) => ({ id, cls: '', label: '', remove() { parent.kids = parent.kids.filter((k) => k !== this); }, get nextSibling() { return parent.kids[parent.kids.indexOf(this) + 1] ?? null; } });
const lg = graph({ selected: { value: -1, on: 'client' }, suffix: { value: '', on: 'client' } });

// Template checks happen once, at list creation.
assert.throws(() => list(lg, parent, { key: (x) => x, needs: ['nope'], fields: {}, mount: mk }), /needs "nope"/);
assert.throws(() => list(lg, parent, { key: (x) => x, fields: { a: { needs: ['selected'], run: () => 0 } }, mount: mk }), /field "a" needs "selected"/);
assert.throws(() => list(lg, parent, { key: (x) => x, fields: { a: { needs: ['b'], run: () => 0 }, b: { needs: ['a'], run: () => 0 } }, mount: mk }), /list: cycle/);

let runsSel = 0;
const L = list(lg, parent, {
  key: (it) => it.id,
  needs: ['selected', 'suffix'],
  fields: {
    label: { value: (it) => it.label },
    text: { needs: ['label', 'suffix'], run: (r, v) => r.label + v.suffix },
    cls: { needs: ['selected'], run: (r, v) => (runsSel++, v.selected === r.key ? 'danger' : '') },
  },
  mount: (r) => Object.assign(mk(r.key), { label: r.text, cls: r.cls }),
  render: { text: (r, v) => { r.el.label = v; }, cls: (r, v) => { r.el.cls = v; } },
});
const ids = (xs) => xs.map((k) => k.id);
L.set([1, 2, 3, 4, 5].map((id) => ({ id, label: 'r' + id })));
assert.deepEqual(ids(parent.kids), [1, 2, 3, 4, 5]);
parent.moves = 0;
L.set([1, 4, 3, 2, 5].map((id) => ({ id })));                // swap 2 and 4
assert.deepEqual(ids(parent.kids), [1, 4, 3, 2, 5]);
assert.equal(parent.moves, 2);                               // only the two swapped rows move
L.set([1, 4, 3, 2, 5, 7].map((id) => ({ id, label: 'r' + id })));
assert.deepEqual(ids(parent.kids), [1, 4, 3, 2, 5, 7]);      // append path
L.set([4, 2, 6].map((id) => ({ id, label: 'r' + id })));     // remove 1,3,5,7, add 6
assert.deepEqual(ids(parent.kids), [4, 2, 6]);
assert.equal(L.get(6).text, 'r6');

runsSel = 0;
lg.set({ selected: 6 });                                     // outer change: cls reruns once per row, text not at all
assert.equal(runsSel, 3);
assert.deepEqual(parent.kids.map((k) => k.cls), ['', '', 'danger']);
lg.set({ suffix: '!' });
assert.deepEqual(parent.kids.map((k) => k.label), ['r4!', 'r2!', 'r6!']);
runsSel = 0;
L.patch(2, { label: 'two' });                                 // one row, one dependent field
assert.equal(L.get(2).el.label, 'two!');
assert.equal(runsSel, 0);
assert.throws(() => L.patch(2, { cls: 'x' }), /not a source field/);
assert.throws(() => lg.remove(['selected']), /still needs "selected"/); // the list is a node that needs it
L.set([]);
assert.deepEqual(parent.kids, []);
L.dispose();
lg.remove(['selected']);                                     // list gone, nothing needs it now
console.log('ok');
