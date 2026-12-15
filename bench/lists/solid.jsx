import { createSignal, For, flush } from 'solid-js';
import { render } from '@solidjs/web';
let api, dispose;
function App() {
  const [rows, setRows] = createSignal([]);
  const [selected, setSelected] = createSignal(0);
  const mk = (d) => { const [label, setLabel] = createSignal(d.label); return { id: d.id, label, setLabel }; };
  api = {
    run: (data) => setRows(data.map(mk)),
    append: (data) => setRows((r) => [...r, ...data.map(mk)]),
    update10: () => { const r = rows(); for (let i = 0; i < r.length; i += 10) r[i].setLabel((l) => l + ' !!!'); },
    select: (id) => setSelected(id),
    swap: () => setRows((r) => { const c = r.slice(); [c[1], c[998]] = [c[998], c[1]]; return c; }),
    remove: (idx) => setRows((r) => r.toSpliced(idx, 1)),
    clear: () => setRows([]),
  };
  return <For each={rows()}>{(item) => {
    const row = typeof item === 'function' ? item() : item;
    return <div class={selected() === row.id ? 'row danger' : 'row'}><span>{row.id}</span><span onClick={() => setSelected(row.id)}>{row.label()}</span><span class="x" onClick={() => setRows((r) => r.filter((x) => x.id !== row.id))}>x</span></div>;
  }}</For>;
}
const op = (name) => (...a) => { api[name](...a); flush(); };
export function mount(c) { dispose = render(() => <App />, c); flush(); }
export const run = op('run'), append = op('append'), update10 = op('update10'), select = op('select'), swap = op('swap'), remove = op('remove'), clear = op('clear');
export function destroy() { dispose(); }
