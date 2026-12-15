import { graph } from '../src/graph.js';
const N = 10000, t = (l, f) => { const s = performance.now(); f(); console.log(l, (performance.now() - s).toFixed(1) + 'ms'); };
for (let r = 0; r < 5; r++) {
  const g = graph({ selected: { value: 0, on: 'client' } });
  const batch = {};
  for (let id = 1; id <= N; id++) { batch['l' + id] = { value: 'item ' + id, on: 'client' }; batch['s' + id] = { needs: ['selected'], run: (v) => (v.selected === id ? 'a' : 'b') }; }
  t('add 10k rows', () => g.add(batch));
  t('select', () => g.set({ selected: 5 }));
  const names = Object.keys(batch);
  t('remove all', () => g.remove(names));
}
