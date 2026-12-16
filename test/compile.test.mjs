import assert from 'node:assert/strict';
import { compile } from '../src/compile.js';
import { graph } from '../src/graph.js';
import { list } from '../src/list.js';

const known = new Set(['key', 'label', 'cls', 'href']);
const t = compile(`
  <div class={cls} data-x="1">
    <span>{key}</span>
    <a href={href}><b>{label}</b></a>
    <input disabled>
  </div>`, known);
assert.deepEqual(t.names.sort(), ['cls', 'href', 'key', 'label']);
const get = { key: 7, label: '<x> & "y"', cls: 'row', href: '/a?b=1&c=2' };
assert.equal(t.ssr(get), '<div class="row" data-x="1"><span>7</span><a href="/a?b=1&amp;c=2"><b>&lt;x&gt; &amp; &quot;y&quot;</b></a><input disabled></div>');

// Compile-time errors: unknown hole, mixed text, structure.
assert.throws(() => compile('<p>{nope}</p>', known), /\{nope\} is not provided/);
assert.throws(() => compile('<p>Hi {label}</p>', known), /only content of its element/);
assert.throws(() => compile('<p><b>x</b>{label}</p>', known), /only child of its element/);
assert.throws(() => compile('<p><b>x</p>', known), /expected <\/b>/);
assert.throws(() => compile('<p></p><p></p>', known), /one root element/);

// list({ view }) renders the same template on the server; a field the view needs must exist.
const g = graph({ selected: { value: 2, on: 'client' } });
const L = list(g, null, {
  key: (it) => it.id, needs: ['selected'],
  fields: { label: { value: (it) => it.label }, cls: { needs: ['selected'], run: (r, v) => (v.selected === r.key ? 'row danger' : 'row') } },
  view: '<div class={cls}><span>{key}</span><span>{label}</span></div>',
});
assert.equal(L.ssr([{ id: 1, label: 'a' }, { id: 2, label: 'b' }]), '<div class="row"><span>1</span><span>a</span></div><div class="row danger"><span>2</span><span>b</span></div>');
assert.throws(() => list(g, null, { key: (it) => it.id, fields: { label: { value: (it) => it.label } }, view: '<p>{title}</p>' }), /\{title\} is not provided/);
assert.deepEqual(Object.keys(g.payload()), ['selected']); // the list's internal node is not serialized

// Events: ontype={action}. Unknown action is a compile error; events never reach SSR.
assert.throws(() => compile('<p onclick={go}>{label}</p>', known), /onclick=\{go\} names no action/);
const te = compile('<p onclick={go}><b ondblclick={go}>{label}</b></p>', known, new Set(['go']));
assert.deepEqual(te.eventTypes, ['click', 'dblclick']);
assert.equal(te.ssr({ label: 'x' }), '<p><b>x</b></p>');

// Delegated dispatch with a minimal fake DOM: one listener on the parent, the action's patch goes through the graph.
const handlers = {};
const fakeParent = { addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener: (t) => { delete handlers[t]; } };
const g2 = graph({ selected: { value: 0, on: 'client' } });
let seen;
const L2 = list(g2, fakeParent, {
  key: (it) => it.id, needs: ['selected'],
  fields: { label: { value: (it) => it.label } },
  view: '<div><span onclick={pick}>{label}</span></div>',
  actions: { pick: (v, e, r) => { seen = e.type; return { selected: r.key, label: 'picked' }; } },
});
assert.equal(typeof handlers.click, 'function');
const rowEl = { $row: null, parentNode: fakeParent }, span = { 'parentNode': rowEl, '$on:click': 'pick' };
const row = { key: 9, label: 'a', $: [] };
rowEl.$row = row;
handlers.click({ type: 'click', target: span });          // row 9 is not in the list: its field patch is skipped
assert.equal(g2.values.selected, 9);                     // outer source applied before the row check
assert.equal(seen, 'click');
L2.dispose();
assert.equal(handlers.click, undefined);

// One template syntax: @directives and onX events; the old forms say what to write instead.
assert.throws(() => compile('<div><p if={a}>x</p></div>', new Set(['a'])), /write @if instead of if/);
assert.throws(() => compile('<div><b on:click={a}>x</b></div>', new Set(['a'])), /write onclick=\{\.\.\.\} instead of on:click/);
assert.throws(() => compile('<div><p @iff={a}>x</p></div>', new Set(['a'])), /unknown directive @iff/);
assert.throws(() => compile('<div><p @else={a}>x</p></div>', new Set(['a'])), /@else takes no value/);
assert.equal(compile('<div><a onclick="x()">y</a></div>', new Set()).ssr({}), '<div><a onclick="x()">y</a></div>', 'a static onclick stays plain HTML');
