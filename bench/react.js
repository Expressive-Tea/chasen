import { createElement as h, memo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { label } from './dom.js';
let root, api;
const Row = memo(({ text, sel }) => h('div', null, h('span', null, text), h('span', null, sel)));
function App({ n, depth }) {
  const [labels, setLabels] = useState(() => Array.from({ length: n }, (_, i) => label(i, 0)));
  const [selected, setSelected] = useState(-1);
  const [c0, setC0] = useState(0);
  api = { setLabels, setSelected, setC0 };
  let c = c0; for (let k = 1; k <= depth; k++) c = c + 1; // ponytail: React has no derived graph; the chain is plain render work
  return h('div', null,
    labels.map((l, i) => h(Row, { key: i, text: l.toUpperCase(), sel: selected === i ? '*' : '' })),
    h('p', null, c));
}
export function create(container, n, depth) { root = createRoot(container); flushSync(() => root.render(h(App, { n, depth }))); }
export function update10(n, r) { flushSync(() => api.setLabels((ls) => ls.map((l, i) => (i % 10 === 0 ? label(i, r) : l)))); }
export function select(i) { flushSync(() => api.setSelected(i)); }
export function bump(v) { flushSync(() => api.setC0(v)); }
export function destroy() { root.unmount(); }
