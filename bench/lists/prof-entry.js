import { graph } from '../../src/graph.js';
import { list } from '../../src/list.js';
window.prof = () => {
  const out = { add: [], mountRows: [], total: [] , remove: []};
  const tpl = document.createElement('div'); tpl.append(document.createElement('span'), document.createElement('span'));
  let id = 1;
  for (let r = 0; r < 13; r++) {
    const c = document.createElement('div'); document.body.append(c);
    const g = graph({ selected: { value: 0, on: 'client' } });
    const items = Array.from({ length: 10000 }, () => ({ id: id++, label: 'x' }));
    const origAdd = g.add; let tAdd = 0; g.add = (b) => { const s = performance.now(); const o = origAdd(b); tAdd += performance.now() - s; return o; };
    const origRem = g.remove; let tRem = 0; g.remove = (b) => { const s = performance.now(); const o = origRem(b); tRem += performance.now() - s; return o; };
    let tMount = 0;
    const L = list(g, c, { key: (it) => it.id,
      nodes: (it) => ({ ['l' + it.id]: { value: it.label, on: 'client' }, ['s' + it.id]: { needs: ['selected'], run: (v) => (v.selected === it.id ? 'row danger' : 'row') } }),
      mount: (it) => { const s = performance.now(); const el = tpl.cloneNode(true), a = el.firstChild, b = el.lastChild;
        a.textContent = it.id; b.textContent = g.values['l' + it.id]; el.className = g.values['s' + it.id];
        g.on('l' + it.id, (v) => { b.textContent = v; }); g.on('s' + it.id, (v) => { el.className = v; }); tMount += performance.now() - s; return el; } });
    const s = performance.now(); L.set(items); const js = performance.now() - s; document.body.offsetHeight; const total = performance.now() - s; out.js ??= []; out.layout ??= []; if (r >= 3) { out.js.push(js); out.layout.push(total - js); }
    L.set([]);
    if (r >= 3) { out.add.push(tAdd); out.mountRows.push(tMount); out.total.push(total); out.remove.push(tRem); }
    c.remove();
  }
  const med = (xs) => +[...xs].sort((a, b) => a - b)[xs.length >> 1].toFixed(1);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, med(v)]));
};
