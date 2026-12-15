import { graph } from '../../src/graph.js';
import { page } from '../../src/page.js';
import { defs, config } from './chasen-app.js';
const s = performance.now();
const g = graph(defs(), window.__DATA__);     // resume: server nodes are never computed here
page(g, document.getElementById('root'), config).hydrate();
window.hydrated = performance.now() - s;
window.hydratedAt = performance.now();
window.api = { select: (id) => g.set({ selected: id }) };
