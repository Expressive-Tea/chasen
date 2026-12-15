import { graph } from '../../src/graph.js';
import { list } from '../../src/list.js';
let g, L, items;
const tpl = document.createElement('div');
tpl.append(document.createElement('span'), document.createElement('span'));
export function mount(c) {
  g = graph({ selected: { value: 0, on: 'client' } });
  L = list(g, c, {
    key: (it) => it.id,
    needs: ['selected'],
    fields: {
      label: { value: (it) => it.label },
      cls: { needs: ['selected'], run: (r, v) => (v.selected === r.key ? 'row danger' : 'row') },
    },
    mount: (r) => {
      const el = tpl.cloneNode(true);
      el.firstChild.textContent = r.key;
      (r.b = el.lastChild).textContent = r.label;
      el.className = r.cls;
      return el;
    },
    render: { label: (r, v) => { r.b.textContent = v; }, cls: (r, v) => { r.el.className = v; } },
  });
  items = [];
}
export const run = (data) => L.set((items = data));
export const append = (data) => L.set((items = items.concat(data)));
export function update10() { for (let i = 0; i < items.length; i += 10) { const k = items[i].id; L.patch(k, { label: L.get(k).label + ' !!!' }); } }
export const select = (id) => g.set({ selected: id });
export function swap() { const r = items.slice(); [r[1], r[998]] = [r[998], r[1]]; L.set((items = r)); }
export const remove = (idx) => L.set((items = items.toSpliced(idx, 1)));
export const clear = () => L.set((items = []));
export function destroy() { L.dispose(); g = L = null; }
