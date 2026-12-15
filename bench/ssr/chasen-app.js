import { graph } from '../../src/graph.js';
import { list } from '../../src/list.js';
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// The graph: user/article are server sources, title/body derived on the server, selected is client state.
export const defs = (data) => ({
  user: { value: data?.user },
  article: { value: data?.article },
  title: { needs: ['user'], run: (v) => 'Hola, ' + v.user.name },
  body: { needs: ['article'], run: (v) => v.article.map((p) => '<p>' + esc(p) + '</p>').join('') },
  selected: { value: 0, on: 'client' },
});
export const rowsConfig = {
  key: (it) => it.id,
  needs: ['selected'],
  fields: {
    label: { value: (it) => it.label },
    cls: { needs: ['selected'], run: (r, v) => (v.selected === r.key ? 'row danger' : 'row') },
  },
  // ponytail: three hand-written views of one row template (create / server string / adopt); a compiler would emit them from one.
  mount: (r) => { const el = document.createElement('div'); el.className = r.cls; el.innerHTML = '<span></span><span></span>'; el.firstChild.textContent = r.key; (r.b = el.lastChild).textContent = r.label; return el; },
  ssr: (r) => `<div class="${r.cls}"><span>${r.key}</span><span>${esc(r.label)}</span></div>`,
  adopt: (r, el) => { r.b = el.lastChild; },
  render: { label: (r, v) => { r.b.textContent = v; }, cls: (r, v) => { r.el.className = v; } },
};
