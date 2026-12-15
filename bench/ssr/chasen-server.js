import { graph } from '../../src/graph.js';
import { page } from '../../src/page.js';
import { defs, config } from './chasen-app.js';
export function render(data) {
  const g = graph(defs(data));
  return { head: '', html: page(g, null, config).ssr(), payload: g.payload() };
}
