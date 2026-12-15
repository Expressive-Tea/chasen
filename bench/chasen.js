import { graph } from '../src/graph.js';
import { buildDom, label } from './dom.js';
let g;
export function create(container, n, depth) {
  const defs = { selected: { value: -1, on: 'client' }, c0: { value: 0, on: 'client' } };
  for (let i = 0; i < n; i++) {
    defs['label' + i] = { value: label(i, 0), on: 'client' };
    defs['text' + i] = { needs: ['label' + i], run: (v) => v['label' + i].toUpperCase() };
    defs['sel' + i] = { needs: ['selected'], run: (v) => (v.selected === i ? '*' : '') };
  }
  for (let k = 1; k <= depth; k++) defs['c' + k] = { needs: ['c' + (k - 1)], run: (v) => v['c' + (k - 1)] + 1 };
  g = graph(defs);
  const { labels, sels, chainEl } = buildDom(container, n);
  for (let i = 0; i < n; i++) {
    labels[i].textContent = g.values['text' + i]; g.on('text' + i, (v) => { labels[i].textContent = v; });
    sels[i].textContent = g.values['sel' + i]; g.on('sel' + i, (v) => { sels[i].textContent = v; });
  }
  chainEl.textContent = g.values['c' + depth]; g.on('c' + depth, (v) => { chainEl.textContent = v; });
}
export function update10(n, r) { const p = {}; for (let i = 0; i < n; i += 10) p['label' + i] = label(i, r); g.set(p); }
export function select(i) { g.set({ selected: i }); }
export function bump(v) { g.set({ c0: v }); }
export function destroy() { g = null; }
