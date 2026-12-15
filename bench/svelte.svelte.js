import { flushSync } from 'svelte';
import { buildDom, label } from './dom.js';
let dispose, rows, state;
export function create(container, n, depth) {
  dispose = $effect.root(() => {
    const { labels, sels, chainEl } = buildDom(container, n);
    const s = $state({ selected: -1, c0: 0 }); state = s;
    rows = [];
    for (let i = 0; i < n; i++) {
      const row = $state({ label: label(i, 0) });
      rows.push(row);
      const text = $derived(row.label.toUpperCase());
      const sel = $derived(state.selected === i ? '*' : '');
      $effect.pre(() => { labels[i].textContent = text; });
      $effect.pre(() => { sels[i].textContent = sel; });
    }
    let prev = () => state.c0;
    for (let k = 1; k <= depth; k++) { const p = prev; const d = $derived(p() + 1); prev = () => d; }
    const last = prev;
    $effect.pre(() => { chainEl.textContent = last(); });
  });
  flushSync();
}
export function update10(n, r) { for (let i = 0; i < n; i += 10) rows[i].label = label(i, r); flushSync(); }
export function select(i) { state.selected = i; flushSync(); }
export function bump(v) { state.c0 = v; flushSync(); }
export function destroy() { dispose(); }
