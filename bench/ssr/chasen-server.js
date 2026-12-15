import { graph } from '../../src/graph.js';
import { list } from '../../src/list.js';
import { defs, rowsConfig } from './chasen-app.js';
export function render(data) {
  const g = graph(defs(data));
  const L = list(g, null, rowsConfig);
  // Server-placed nodes become plain HTML; nothing about them reaches the client.
  const html = `<h1>${g.values.title}</h1><article>${g.values.body}</article><div id="list">${L.ssr(data.rows)}</div>`;
  return { head: '', html, payload: { graph: g.payload(), rows: data.rows } };
}
