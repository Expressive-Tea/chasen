import { createRoot, createSignal, createMemo, createRenderEffect, flush } from 'solid-js';
import { buildDom, label } from './dom.js';
let dispose, setLabels, setSelected, setC0;
export function create(container, n, depth) {
  createRoot((d) => {
    dispose = d;
    const { labels, sels, chainEl } = buildDom(container, n);
    const [selected, setSel] = createSignal(-1); setSelected = setSel;
    setLabels = [];
    for (let i = 0; i < n; i++) {
      const [l, setL] = createSignal(label(i, 0)); setLabels.push(setL);
      const text = createMemo(() => l().toUpperCase());
      const sel = createMemo(() => (selected() === i ? '*' : ''));
      createRenderEffect(text, (v) => { labels[i].textContent = v; });
      createRenderEffect(sel, (v) => { sels[i].textContent = v; });
    }
    const [c0, s0] = createSignal(0); setC0 = s0;
    let prev = c0;
    for (let k = 1; k <= depth; k++) { const p = prev; prev = createMemo(() => p() + 1); }
    const last = prev;
    createRenderEffect(last, (v) => { chainEl.textContent = v; });
  });
  flush();
}
export function update10(n, r) { for (let i = 0; i < n; i += 10) setLabels[i](label(i, r)); flush(); }
export function select(i) { setSelected(i); flush(); }
export function bump(v) { setC0(v); flush(); }
export function destroy() { dispose(); }
