// A page: one template whose holes name graph nodes. Checked against the graph when the page is created.
// Server-placed holes become plain HTML; on a resumed client they are never bound, walked for updates or recomputed.
// Lists are mounted with each={name}; a list placed on the server (it needs only server data) is left as static HTML.
import { compile } from './compile.js';
import { list } from './list.js';

// cfg: { view, actions, lists, components } or a component (its props are wired to graph nodes of the same name).
export function page(g, root, cfg) {
  // Components bring their own expander, so a page without components never loads component.js (tree-shaken).
  const via = cfg.__component ? cfg : Object.values(cfg.components ?? {})[0];
  const { ast, actions = {}, lists = {} } = via ? via.expand(g, cfg) : { ast: cfg.view, actions: cfg.actions, lists: cfg.lists };
  const t = compile(ast, { has: (n) => g.has(n) }, new Set(Object.keys(actions)), new Set(Object.keys(lists)));
  // Each hole expression is a derived node named by its source: placed, explained and deduplicated like any node.
  for (const [src, e] of t.exprs) if (!g.has(src)) g.add({ [src]: { needs: e.deps, internal: true, run: (v) => e.fn((n) => v[n]) } });
  const made = {}; // latest list per name (a list inside an if-branch is re-created each time the branch mounts)
  const ctx = {
    each(name, el, adopting) {
      const cfg = lists[name];
      const items = cfg.items ? g.values[cfg.items] ?? [] : [];
      if (!el) { const L = list(g, null, cfg); const html = L.ssr(items); L.dispose(); return html; } // server
      const L = (made[name] = list(g, el, cfg));
      if (g.resumed && L.placement === 'server') { L.dispose(); return; } // server-only list: its HTML stays as is
      adopting ? L.hydrate(items) : L.set(items);
      return L;                                                      // the handle the branch disposes on unmount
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
    if (name) { const out = actions[name](g.values, e); if (out) g.set(out); }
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
