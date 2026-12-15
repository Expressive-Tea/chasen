import { graph } from '../../src/graph.js';
import { list } from '../../src/list.js';
import { defs, rowsConfig } from './chasen-app.js';
const s = performance.now();
const { graph: values, rows } = window.__DATA__;
const g = graph(defs(), values);          // resume: server nodes are never computed here
const L = list(g, document.getElementById('list'), rowsConfig);
L.hydrate(rows);                           // adopt the server DOM, no re-render
window.hydrated = performance.now() - s;
window.hydratedAt = performance.now();
window.api = { select: (id) => g.set({ selected: id }) };
