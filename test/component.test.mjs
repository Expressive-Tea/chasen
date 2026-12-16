import assert from 'node:assert/strict';
import { graph } from '../src/graph.js';
import { page } from '../src/page.js';
import { component, needsOf } from '../src/component.js';
import { sfc } from '../src/vite.js';

// needs come from the destructured parameter, also after minification.
assert.deepEqual(needsOf(({ a, b }) => a + b), ['a', 'b']);
assert.deepEqual(needsOf(({ a: x, b = 1 }) => x + b), ['a', 'b']);
assert.deepEqual(needsOf(() => 1), []);
assert.deepEqual(needsOf(function f({ a }) { return a; }), ['a']);
assert.throws(() => needsOf((v) => v.a, 'x'), /write it as \(\{ a, b \}\)/);
assert.throws(() => needsOf(({ ...all }) => all, 'x'), /rest parameter/);

const Counter = component({
  name: 'Counter',
  props: ['start'],
  state: { n: 0 },
  derived: { total: ({ start, n }) => start + n },
  actions: { inc: ({ n }) => ({ n: n + 1 }), reset: () => ({ start: 0 }) },
  view: '<p><b>{total}</b><i on:click={inc}>+</i></p>',
});
assert.throws(() => component({ props: ['a'], state: { a: 1 }, view: '<p></p>' }), /declared twice/);
assert.throws(() => component({ derived: { x: ({ y }) => y }, view: '<p></p>' }), /needs "y"/);

// Two static instances: nodes prefixed by `as`, parent reads a child's output as as.name.
const g = graph({ base: { value: 10 }, seed: { value: 1, on: 'client' } });
const p = page(g, null, {
  components: { Counter },
  view: '<div><Counter as="a" start={base} /><Counter as="b" start={seed} /><span>{a.total}</span></div>',
});
assert.equal(p.ssr(), '<div><p><b>10</b><i>+</i></p><p><b>1</b><i>+</i></p><span>10</span></div>');
assert.equal(g.where('a.total'), 'client', 'state makes the instance client-side');
assert.equal(g.values['b.total'], 1);
assert.deepEqual(g.explain ? Object.keys(g.values).filter((k) => k.startsWith('a.')).sort() : [], ['a.n', 'a.total']);

// Errors point at the template line.
assert.throws(() => page(graph({ base: { value: 1 } }), null, { components: { Counter }, view: '<div>\n<Counter as="a" />\n</div>' }), /<view>:2:1: <Counter> needs prop "start"/);
assert.throws(() => page(graph({}), null, { view: '<div><Nope /></div>' }), /<Nope> is not a known component/);
assert.throws(() => page(graph({ base: { value: 1 } }), null, { components: { Counter }, view: '<div><Counter start={base} /><Counter start={base} /></div>' }), /both named "counter"/);
const Bad = component({ name: 'Bad', file: 'bad.html', props: ['x'], view: '<p>\n  <b>{y}</b>\n</p>' });
assert.throws(() => page(graph({ x: { value: 1 } }), null, Bad), /bad.html:2:6: <Bad>: \{y\} reads "y", which is not a prop/);

// Actions write state, or a prop wired to a source; a derived target fails like g.set.
const g2 = graph({ base: { value: 10, on: 'client' } });
const p2 = page(g2, null, { components: { Counter }, view: '<div><Counter as="c" start={base} /></div>' });
const out = p2; void out;
// (actions run through the page dispatcher in the browser tests; check the patch mapping directly)
import { expand } from '../src/component.js';
const g3 = graph({ base: { value: 10, on: 'client' } });
const { actions } = expand(g3, { components: { Counter }, view: '<div><Counter as="c" start={base} /></div>' });
assert.deepEqual(actions['c.inc'](g3.values), { 'c.n': 1 });
assert.deepEqual(actions['c.reset'](g3.values), { base: 0 }, 'prop wired to a source: written through');
const g4 = graph({ base: { value: 10, on: 'client' } });
const x4 = expand(g4, { components: { Counter }, view: "<div><Counter as=\"c\" start={base == 1 ? 1 : 2} /></div>" });
assert.throws(() => x4.actions['c.reset'](g4.values), /only state, or a prop wired to a source node/);

// Row components: first prop receives the item; state is per row and survives item updates.
const Row = component({ name: 'Row', props: ['it', 'sel'], state: { open: false }, view: '<li class={sel == it.id ? "on"}>{it.label}</li>' });
const g5 = graph({ items: { value: [{ id: 1, label: 'a' }, { id: 2, label: 'b' }] }, sel: { value: 2, on: 'client' } });
assert.equal(page(g5, null, { components: { Row }, view: '<ul><Row each={items} sel={sel} /></ul>' }).ssr(), '<ul><li>a</li><li class="on">b</li></ul>');
assert.throws(() => page(g5, null, { components: { Row }, view: '<ul><b></b><Row each={items} sel={sel} /></ul>' }), /must be the only child/);

// .html single-file components: markup keeps the file's line numbers; syntax errors name the file.
const mod = sfc('<script type="module">\nexport default { props: [] };\n</script>\n<p>hi</p>\n', 'x.html', 'chasen');
assert.match(mod, /const __def = \{ props: \[\] \}/);
assert.match(mod, /view: "\\n\\n\\n<p>hi<\/p>\\n"/, "<p> stays on line 4");
assert.throws(() => sfc('<script>\nexport default {};\n</script>\n<p>\n  <b>{x}</i>\n</p>', 'y.html'), /y.html:5:\d+: template: expected <\/b>/);
assert.throws(() => sfc('<script>const a = 1;</script><p></p>', 'z.html'), /must `export default/);
assert.match(sfc('<script>import Item from "./Item.html";\nexport default {};</script><p></p>', 'w.html'), /components: \{ Item, \.\.\.__def\.components \}/);
