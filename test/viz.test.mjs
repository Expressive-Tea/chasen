import assert from 'node:assert/strict';
import { graph } from '../src/graph.js';
import { toMermaid, toDOT, layout } from '../src/viz.js';

const g = graph({
  user: { value: 'Ana' },
  title: { needs: ['user'], run: (v) => 'Hola ' + v.user },
  n: { value: 1, on: 'client' },
  label: { needs: ['user', 'n'], run: (v) => v.user + v.n },
});
const view = g.view();
assert.deepEqual(view.nodes.map((n) => [n.name, n.kind, n.where]), [['user', 'source', 'server'], ['title', 'derived', 'server'], ['n', 'source', 'client'], ['label', 'derived', 'client']]);
assert.deepEqual(view.boundary, ['user']);
const m = toMermaid(view);
assert.match(m, /nuser --> nlabel/);
assert.match(m, /class nuser server,boundary/);
assert.match(toDOT(view), /"n" -> "label";/);
const { pos } = layout(view);
assert.deepEqual([pos.user.col, pos.title.col, pos.label.col], [0, 1, 1]);
let seen = null;
g.watch((c) => (seen = c));
g.set({ n: 2 });
assert.deepEqual(seen, ['n', 'label']);
assert.equal(g.explain('label'), 'label <- (n)');
