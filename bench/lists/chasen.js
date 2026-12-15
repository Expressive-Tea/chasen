import { graph } from '../../src/graph.js';
import { list } from '../../src/list.js';
let g, L, items;
export function mount(c) {
  g = graph({ selected: { value: 0, on: 'client' } });
  L = list(g, c, {
    key: (it) => it.id,
    needs: ['selected'],
    fields: {
      label: { value: (it) => it.label },
      cls: { needs: ['selected'], run: (r, v) => (v.selected === r.key ? 'row danger' : 'row') },
    },
    view: '<div class={cls}><span>{key}</span><span on:click={select}>{label}</span><span class="x" on:click={remove}>x</span></div>',
    actions: {
      select: (e, v, r) => ({ selected: r.key }),                             // a patch: applied through the graph
      remove: (e, v, r) => { L.set((items = items.filter((i) => i.id !== r.key))); },
    },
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
