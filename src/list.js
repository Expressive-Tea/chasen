// Keyed list with an item scope: the row's subgraph is declared and validated ONCE (like a route's subgraph
// validated at boot); each row is then a plain instance with no names and no per-row checks.
// The whole list is one node in the graph that needs the outer nodes the rows read.
import { compile } from './compile.js';
let lists = 0;

export function list(g, parent, { key, items, needs = [], fields, view, actions = {}, mount, ssr, adopt, render = {} }) {
  // items: optional graph node holding the array. The list then follows it, and actions can return { [items]: next }.
  if (items && !g.has(items)) throw new Error(`list: items "${items}" is not a node in the graph`);
  // One template -> mount / ssr / adopt / render. Holes may name fields or 'key'; events name actions.
  let eventTypes = [];
  const outer = new Set(needs);
  if (view) {
    const own = (n) => n === 'key' || n in fields;
    const t = compile(view, { has: (n) => own(n) || outer.has(n) }, new Set(Object.keys(actions)));
    // A hole that reads the list's outer needs, or an expression, becomes a derived row field: same plan/rerun as any field.
    fields = { ...fields };
    for (const [src, e] of t.exprs) fields[src] = { needs: e.deps.filter((d) => d !== 'key'), run: (r, v) => e.fn((n) => (own(n) ? r[n] : v[n])) };
    for (const n of t.names) if (!own(n) && outer.has(n)) fields[n] = { needs: [n], run: (r, v) => v[n] };
    eventTypes = t.eventTypes;
    mount = (r) => { const m = t.mount(r); r.$ = m.refs; m.el.$row = r; return m.el; };
    ssr = (r) => t.ssr(r);
    adopt = (r, el) => { r.$ = t.adopt(el, r); el.$row = r; };
    render = Object.fromEntries(t.names.map((f) => [f, (r, v) => t.update(r.$, f, v, r)]));
  }
  // Boot checks for the row template: outer needs exist, field needs are provided, no cycles.
  for (const n of needs) if (!g.has(n)) throw new Error(`list: needs "${n}" but the graph has no such node`);
  for (const [f, d] of Object.entries(fields))
    for (const n of d.needs ?? []) if (!(n in fields) && !outer.has(n)) throw new Error(`list: field "${f}" needs "${n}" but nothing provides it`);
  const order = [], mark = {}, path = [];
  const visit = (f) => {
    if (mark[f] === 2) return;
    if (mark[f] === 1) throw new Error(`list: cycle ${[...path, f].join(' -> ')}`);
    mark[f] = 1; path.push(f);
    for (const n of fields[f].needs ?? []) if (n in fields && n !== f) visit(n); // n === f: a field mirroring an outer need
    mark[f] = 2; path.pop(); order.push(f);
  };
  Object.keys(fields).forEach(visit);

  // Which derived fields to rerun, in order, when some names change. Computed once per combination.
  const plans = new Map();
  const plan = (changed) => {
    const id = changed.join('\0');
    let p = plans.get(id);
    if (!p) {
      const dirty = new Set(changed);
      p = order.filter((f) => fields[f].run && fields[f].needs.some((n) => dirty.has(n)) && dirty.add(f));
      plans.set(id, p);
    }
    return p;
  };
  // ponytail: a field whose value didn't change still reruns its dependents in this row; prune if rows get deep.
  const rerun = (row, p) => {
    for (const f of p) {
      const v = fields[f].run(row, g.values);
      if (!Object.is(row[f], v)) { row[f] = v; render[f]?.(row, v); }
    }
  };

  let rows = new Map(), keys = [];
  const init = (it) => {
    const row = { key: key(it), el: null, item: it };
    for (const f of order) row[f] = fields[f].run ? fields[f].run(row, g.values) : fields[f].value(it);
    return row;
  };
  const make = (it) => { const row = init(it); row.el = mount(row); return row; };
  const sources = order.filter((f) => !fields[f].run && !fields[f].state); // state: row-local, kept when the item object changes
  const refresh = (row, it) => {
    row.item = it;
    const changed = [];
    for (const f of sources) { const v = fields[f].value(it); if (!Object.is(row[f], v)) { row[f] = v; render[f]?.(row, v); changed.push(f); } }
    if (changed.length) rerun(row, plan(changed));
  };

  // One graph node for the whole list: runs after its outer needs settle, reports which of them changed.
  // Placement is derived like any node: a list that needs only server data stays on the server (no client code runs).
  const node = `list#${++lists}`;
  const deps = items ? [...needs, items] : needs;
  if (deps.length) {
    let last = deps.map((n) => g.values[n]);
    g.add({ [node]: { needs: deps, internal: true, run: (v) => {
      const changed = deps.filter((n, i) => !Object.is(v[n], last[i]));
      last = deps.map((n) => v[n]);
      return changed;
    } } });
    g.on(node, (changed) => {
      const outer = items ? changed.filter((n) => n !== items) : changed;
      if (outer.length) { const p = plan(outer); for (const row of rows.values()) rerun(row, p); }
      if (items && outer.length !== changed.length) api.set(g.values[items] ?? []);
    });
  }

  // Actions: (values, event, row) => patch | void (same shape as page actions, plus the row). A patch's keys are row source fields (applied to this row) or graph
  // sources (one g.set). Both go through the usual checks: a key that is neither throws.
  const apply = (row, out) => {
    if (!out) return;
    const mine = {}, outer = {};
    let m = 0, o = 0;
    for (const k in out) { if (fields[k] && !fields[k].run) { mine[k] = out[k]; m++; } else { outer[k] = out[k]; o++; } }
    if (o) g.set(outer);
    if (m && rows.get(row.key) === row) api.patch(row.key, mine);
  };
  // One delegated listener per event type on the list's parent: no per-row listeners.
  const listeners = eventTypes.map((type) => {
    const prop = '$on:' + type;
    const fn = (e) => {
      let name;
      for (let n = e.target; n && n !== parent; n = n.parentNode) {
        if (!name && n[prop]) name = n[prop];
        if (n.$row) { if (name) apply(n.$row, actions[name](g.values, e, n.$row)); return; }
      }
    };
    return [type, fn];
  });
  if (parent?.addEventListener) for (const [type, fn] of listeners) parent.addEventListener(type, fn);

  const api = {
    get: (k) => rows.get(k),
    // Server: rows as an HTML string.
    ssr: (items) => items.map((it) => ssr(init(it))).join(''),
    // Client: adopt the server-rendered children in order; fields are recomputed (cheap), DOM is not touched.
    hydrate(items) {
      const els = parent.children;
      if (els.length !== items.length) throw new Error(`hydrate: ${els.length} rows in the DOM, ${items.length} in the payload`);
      rows = new Map(); keys = items.map(key);
      for (let i = 0; i < items.length; i++) { const row = init(items[i]); row.el = els[i]; adopt?.(row, row.el); rows.set(row.key, row); }
    },
    // Change source fields of one row; only that row's dependents rerun.
    patch(k, values) {
      const row = rows.get(k);
      for (const [f, v] of Object.entries(values)) {
        if (!fields[f] || fields[f].run) throw new Error(`patch: "${f}" is not a source field`);
        if (!Object.is(row[f], v)) { row[f] = v; render[f]?.(row, v); }
      }
      rerun(row, plan(Object.keys(values)));
    },
    set(items) {
      const nextKeys = items.map(key);
      // Same key, new item object: re-read the row's source fields from it (rows are keyed, items are values).
      if (rows.size) for (let i = 0; i < items.length; i++) {
        const row = rows.get(nextKeys[i]);
        if (row && row.item !== items[i]) refresh(row, items[i]);
      }
      const doc = parent.ownerDocument;
      // Fresh, clear or full replace: no diff, one fragment.
      if (!keys.length || !nextKeys.length || (keys[0] !== nextKeys[0] && nextKeys.every((k) => !rows.has(k)))) {
        if (keys.length) parent.textContent = '';
        rows = new Map();
        const frag = doc.createDocumentFragment();
        for (let i = 0; i < items.length; i++) { const row = make(items[i]); rows.set(row.key, row); frag.append(row.el); }
        if (rows.size !== items.length) throw new Error('list: duplicate keys');
        parent.append(frag);
        keys = nextKeys;
        return;
      }
      // Trim the common prefix and suffix; swap ends that crossed (udomdiff-style). Only the middle is diffed.
      let s = 0, eo = keys.length, en = nextKeys.length;
      for (;;) {
        while (s < eo && s < en && keys[s] === nextKeys[s]) s++;
        while (eo > s && en > s && keys[eo - 1] === nextKeys[en - 1]) { eo--; en--; }
        if (eo - s > 1 && en - s > 1 && keys[s] === nextKeys[en - 1] && keys[eo - 1] === nextKeys[s]) {
          const a = rows.get(keys[s]).el, b = rows.get(keys[eo - 1]).el, after = b.nextSibling;
          parent.insertBefore(b, a); parent.insertBefore(a, after);
          keys = keys.slice(); [keys[s], keys[eo - 1]] = [keys[eo - 1], keys[s]];
          continue;
        }
        break;
      }
      if (s === eo && s === en) { keys = nextKeys; return; } // only swaps, already applied
      const anchorEnd = en < nextKeys.length ? rows.get(nextKeys[en]).el : null;
      if (s === eo) { // pure insert in the middle
        const frag = doc.createDocumentFragment();
        for (let i = s; i < en; i++) { const row = make(items[i]); if (rows.has(row.key)) throw new Error('list: duplicate keys'); rows.set(row.key, row); frag.append(row.el); }
        parent.insertBefore(frag, anchorEnd);
      } else if (s === en) { // pure removal in the middle
        for (let i = s; i < eo; i++) { rows.get(keys[i]).el.remove(); rows.delete(keys[i]); }
      } else {
        const keep = new Set();
        for (let i = s; i < en; i++) { if (keep.has(nextKeys[i])) throw new Error('list: duplicate keys'); keep.add(nextKeys[i]); }
        const oldPos = new Map();
        for (let i = s; i < eo; i++) {
          if (keep.has(keys[i])) oldPos.set(keys[i], i);
          else { rows.get(keys[i]).el.remove(); rows.delete(keys[i]); }
        }
        for (let i = s; i < en; i++) if (!rows.has(nextKeys[i])) { const row = make(items[i]); rows.set(row.key, row); }
        // Moves: rows whose old positions form the longest increasing subsequence stay put.
        const pos = new Array(en - s);
        for (let i = s; i < en; i++) pos[i - s] = oldPos.get(nextKeys[i]) ?? -1;
        const stay = lis(pos);
        let anchor = anchorEnd;
        for (let i = en - 1; i >= s; i--) {
          const el = rows.get(nextKeys[i]).el;
          if (!stay.has(i - s)) parent.insertBefore(el, anchor);
          anchor = el;
        }
      }
      keys = nextKeys;
    },
    placement: deps.length ? g.where(node) : 'client',
    dispose() {
      if (parent?.removeEventListener) for (const [type, fn] of listeners) parent.removeEventListener(type, fn);
      if (deps.length) g.remove([node]);
      rows = new Map(); keys = [];
    },
  };
  return api;
}

// Indices (into a) of a longest strictly increasing subsequence, ignoring -1 (new items).
function lis(a) {
  const tails = [], prev = new Array(a.length);
  for (let i = 0; i < a.length; i++) {
    if (a[i] < 0) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[tails[m]] < a[i]) lo = m + 1; else hi = m; }
    prev[i] = lo ? tails[lo - 1] : -1;
    tails[lo] = i;
  }
  const out = new Set();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = prev[i]) out.add(i);
  return out;
}
