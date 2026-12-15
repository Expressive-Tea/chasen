// A page: one template whose holes name graph nodes. Checked against the graph when the page is created.
// Server-placed holes become plain HTML; on a resumed client they are never bound, walked for updates or recomputed.
// Lists are mounted with each={name}; a list placed on the server (it needs only server data) is left as static HTML.
import { compile } from './compile.js';
import { list } from './list.js';

export function page(g, root, { view, actions = {}, lists = {} }) {
  const t = compile(view, { has: (n) => g.has(n) }, new Set(Object.keys(actions)), new Set(Object.keys(lists)));
  const made = {};
  const ctx = {
    each(name, el, adopting) {
      const cfg = lists[name];
      const L = (made[name] ??= list(g, el, cfg));
      const items = cfg.items ? g.values[cfg.items] ?? [] : [];
      if (!el) return L.ssr(items);                                  // server
      if (g.resumed && L.placement === 'server') return;             // server-only list: its HTML stays as is
      adopting ? L.hydrate(items) : L.set(items);
    },
  };

  // Page events: one delegated listener per type on the root. Rows belong to their list's own listener.
  const onEvent = (e) => {
    const prop = '$on:' + e.type;
    let name;
    for (let n = e.target; n && n !== root; n = n.parentNode) {
      if (n.$row) return;                                            // inside a list row: the list handles it
      name ??= n[prop];
    }
    if (name) { const out = actions[name](e, g.values); if (out) g.set(out); }
  };
  let refs = null;
  const bind = () => {
    for (const name of t.names) {
      if (g.resumed && g.where(name) !== 'client') continue;         // server nodes never change on the client
      g.on(name, (v) => t.update(refs, name, v, g.values, ctx));
    }
    for (const type of t.eventTypes) root.addEventListener(type, onEvent);
  };

  return {
    lists: made,
    ssr: () => t.ssr(g.values, ctx),
    mount() { const m = t.mount(g.values, ctx); refs = m.refs; root.append(m.el); bind(); },
    hydrate() { refs = t.adopt(root.firstElementChild, g.values, ctx); bind(); },
  };
}
