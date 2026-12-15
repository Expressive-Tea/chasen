import { createElement as h, memo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
let root, set;
const Row = memo(({ row, sel }) => h('div', { className: sel ? 'row danger' : 'row' }, h('span', null, row.id), h('span', null, row.label)));
function App() {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(0);
  set = { setRows, setSelected };
  return rows.map((r) => h(Row, { key: r.id, row: r, sel: selected === r.id }));
}
const rowsOp = (fn) => flushSync(() => set.setRows(fn));
export function mount(c) { root = createRoot(c); flushSync(() => root.render(h(App))); }
export const run = (data) => rowsOp(() => data);
export const append = (data) => rowsOp((r) => r.concat(data));
export const update10 = () => rowsOp((r) => r.map((x, i) => (i % 10 ? x : { ...x, label: x.label + ' !!!' })));
export const select = (id) => flushSync(() => set.setSelected(id));
export const swap = () => rowsOp((r) => { const c = r.slice(); [c[1], c[998]] = [c[998], c[1]]; return c; });
export const remove = (idx) => rowsOp((r) => r.toSpliced(idx, 1));
export const clear = () => rowsOp(() => []);
export function destroy() { root.unmount(); }
