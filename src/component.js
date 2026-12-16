// Components: a familiar shape (props, state, derived, actions, view) that compiles to graph nodes.
//   props    -> wires to the user's nodes (a plain name is wired directly, so actions may write it if it is a source)
//   state    -> client sources        derived -> derived nodes (needs read from the destructured parameter)
//   actions  -> (values, event) => patch, scoped to the component
// A component used once is inlined: its template joins the parent's, its nodes join the graph as as.name.
// <Item each={list}> makes the component a list row (item scope): its first prop receives the item.
import { parse, expr, renameExpr, located } from './compile.js';

const fail = (loc, msg) => { throw new Error(located(loc, msg)); };

// ({ a, b: x, c = 1 }) => ...  ->  ['a', 'b', 'c']. Read from the source once, never by running it: the graph stays static.
// Destructured keys survive minifiers ({ a: t }), unlike parameter names. ponytail: no nested or rest destructuring.
const ARGS = /^(?:async\s+)?(?:function\b[^(]*|[\w$]+\s*)?\(\s*(\{[^{}]*\})?\s*\)/;
export function needsOf(fn, what) {
  const m = ARGS.exec(fn.toString());
  if (!m) throw new Error(`${what}: write it as ({ a, b }) => ... so its needs can be read, or as { needs, run }`);
  if (!m[1]) return [];
  return m[1].slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    if (s.startsWith('...')) throw new Error(`${what}: a rest parameter hides the needs; name them`);
    return s.split(/[:=]/)[0].trim();
  });
}

export function component(def) {
  const { props = [], state = {}, derived = {}, actions = {}, components = {}, view, file } = def;
  const name = def.name ?? (file ? file.split('/').pop().replace(/\.html$/, '') : 'component');
  if (typeof view !== 'string') throw new Error(`<${name}>: view must be a template string`);
  const own = new Set();
  for (const n of [...props, ...Object.keys(state), ...Object.keys(derived)]) {
    if (own.has(n)) throw new Error(`<${name}>: "${n}" is declared twice`);
    own.add(n);
  }
  const d = {};
  for (const [k, f] of Object.entries(derived)) {
    d[k] = typeof f === 'function' ? { deps: needsOf(f, `<${name}> derived "${k}"`), fn: f } : { deps: f.needs ?? [], fn: f.run };
    for (const n of d[k].deps) if (!own.has(n)) throw new Error(`<${name}> derived "${k}" needs "${n}", which is not a prop, state or derived`);
  }
  return { __component: true, expand, name, props, state, derived: d, actions, components, ast: parse(view, { file: file ?? `<${name}>`, text: view }) };
}

const lower = (s) => s[0].toLowerCase() + s.slice(1);
const asOf = (tag) => tag.attrs.find((a) => a.name === 'as' && !a.hole)?.value ?? lower(tag.raw);

// Expands component tags in a parsed template. Returns the plain template plus the actions and lists it needs,
// and adds the components' nodes to the graph (same checks as any node).
export function expand(g, cfg) {
  const out = { nodes: {}, acts: {}, lists: {}, used: new Set(), n: 0 };
  out.isName = (n) => g.has(n) || n in out.nodes;
  let ast;
  if (cfg.__component) {
    const wires = {};
    for (const p of cfg.props) { if (!g.has(p)) throw new Error(`<${cfg.name}> needs prop "${p}": the graph has no node "${p}"`); wires[p] = p; }
    ast = instantiate(cfg, '', wires, out);
  } else {
    const { view, actions = {}, lists = {}, components = {} } = cfg;
    Object.assign(out.acts, actions);
    Object.assign(out.lists, lists);
    const id = (s) => s; // page names are graph names already; compile() checks them against the graph
    ast = walk(typeof view === 'string' ? parse(view) : view, { prefix: '', comps: components, rename: id, action: id, list: id }, out);
  }
  const fresh = Object.fromEntries(Object.entries(out.nodes).filter(([n]) => !g.has(n)));
  if (Object.keys(fresh).length) g.add(fresh);
  return { ast, actions: out.acts, lists: out.lists };
}

function walk(node, scope, out) {
  const attrs = node.attrs.map((a) => (!a.hole ? a
    : a.name.startsWith('on:') ? { ...a, hole: scope.action(a.hole, a), orig: a.hole }
    : a.name === 'each' ? { ...a, hole: scope.list(a.hole, a), orig: a.hole }
    : { ...a, hole: scope.rename(a.hole, a), orig: a.hole }));
  let children = [], rows = null;
  for (const c of node.children) {
    if (c.hole) { children.push({ ...c, hole: scope.rename(c.hole, c), orig: c.hole }); continue; }
    if (!c.tag) { children.push(c); continue; }
    if (!/^[A-Z]/.test(c.raw)) { children.push(walk(c, scope, out)); continue; }
    const C = scope.comps[c.raw];
    if (!C) fail(c, `<${c.raw}> is not a known component here (components: ${Object.keys(scope.comps).join(', ') || 'none'})`);
    const each = c.attrs.find((a) => a.name === 'each' && a.hole);
    if (!each) { children.push(instance(C, c, scope, out)); continue; }
    if (node.children.some((k) => k !== c && (k.tag || k.hole || k.text?.trim()))) fail(c, `<${c.raw} each> must be the only child of <${node.tag}>: the list owns it`);
    rows = rowList(C, c, each, scope, out);
  }
  if (rows) { attrs.push({ name: 'each', hole: rows }); children = []; }
  return { ...node, attrs, children };
}

// A wire that is not a plain node name becomes a derived node (named so it can be substituted into expressions).
const wire = (src, name, out) => {
  if (out.isName(src)) return src;
  if (!out.nodes[name]) { const e = expr(src, out.isName); out.nodes[name] = { needs: e.deps, run: (v) => e.fn((n) => v[n]) }; }
  return name;
};

function instance(C, tag, scope, out) {
  const as = asOf(tag), prefix = scope.prefix + as + '.';
  if (out.used.has(prefix)) fail(tag, `two <${tag.raw}> are both named "${as}"; give one as="..."`);
  out.used.add(prefix);
  const wires = {}, cond = [];
  for (const a of tag.attrs) {
    if (a.name === 'as') continue;
    if (a.name === 'if' || a.name === 'else') { cond.push(a.hole ? { ...a, hole: scope.rename(a.hole, a), orig: a.hole } : a); continue; }
    if (!C.props.includes(a.name)) fail(a, `<${tag.raw}> has no prop "${a.name}" (props: ${C.props.join(', ') || 'none'})`);
    wires[a.name] = a.hole ? scope.rename(a.hole, a) : JSON.stringify(a.value);
  }
  for (const p of C.props) if (!(p in wires)) fail(tag, `<${tag.raw}> needs prop "${p}"`);
  const el = instantiate(C, prefix, wires, out);
  return cond.length ? { ...el, attrs: [...el.attrs, ...cond] } : el;
}

function instantiate(C, prefix, wires, out) {
  const local = new Map(), writable = {};
  for (const p of C.props) {
    if (out.isName(wires[p])) writable[p] = wires[p];
    local.set(p, wire(wires[p], prefix + p, out));
  }
  for (const [s, v] of Object.entries(C.state)) { local.set(s, prefix + s); out.nodes[prefix + s] = { value: v, on: 'client' }; }
  for (const d of Object.keys(C.derived)) local.set(d, prefix + d);
  // A child instance's state and derived are readable here as as.name.
  const scan = (n) => n.children.forEach((c) => {
    if (!c.tag) return;
    const C2 = /^[A-Z]/.test(c.raw) && !c.attrs.some((a) => a.name === 'each') ? C.components[c.raw] : null;
    if (C2) for (const x of [...Object.keys(C2.state), ...Object.keys(C2.derived)]) local.set(asOf(c) + '.' + x, prefix + asOf(c) + '.' + x);
    else scan(c);
  });
  scan(C.ast);
  const pick = (v, names) => { const o = {}; for (const n of names) o[n] = v[local.get(n)]; return o; };
  for (const [d, { deps, fn }] of Object.entries(C.derived)) out.nodes[prefix + d] = { needs: deps.map((n) => local.get(n)), run: (v) => fn(pick(v, deps)) };
  const values = [...C.props, ...Object.keys(C.state), ...Object.keys(C.derived)];
  const target = (k) => (k in C.state ? prefix + k : writable[k] ?? fail(null, `<${C.name}>: an action returned "${k}"; only state, or a prop wired to a source node, can be written`));
  for (const [a, f] of Object.entries(C.actions)) out.acts[prefix + a] = (v, e) => patchOf(f(pick(v, values), e), target);
  const resolve = (p, loc, src) => {
    const segs = p.split('.');
    for (let k = segs.length; k > 0; k--) {
      const head = segs.slice(0, k).join('.');
      if (local.has(head)) return [local.get(head), ...segs.slice(k)].join('.');
    }
    fail(loc, `<${C.name}>: {${src}} reads "${segs[0]}", which is not a prop, state or derived (has: ${[...local.keys()].join(', ') || 'nothing'})`);
  };
  return walk(C.ast, {
    prefix, comps: C.components,
    rename: (s, loc) => renameExpr(s, (p) => resolve(p, loc, s)),
    action: (n, loc) => (n in C.actions ? prefix + n : fail(loc, `<${C.name}>: {${n}} names no action (actions: ${Object.keys(C.actions).join(', ') || 'none'})`)),
    list: (n, loc) => fail(loc, `<${C.name}>: each={${n}} goes on a component tag, e.g. <Item each={${n}}>`),
  }, out);
}

function patchOf(p, target) {
  if (!p) return;
  const o = {};
  for (const k in p) o[target(k)] = p[k];
  return o;
}

// <Item each={items} key="id" other={...}>: a keyed list whose row is the component (one row subgraph, validated once).
function rowList(C, tag, each, scope, out) {
  const [itemProp, ...rest] = C.props;
  if (!itemProp) fail(tag, `<${tag.raw} each>: the component needs a first prop to receive the item`);
  const id = `${scope.prefix}each${++out.n}`;
  const itemsSrc = scope.rename(each.hole, each);
  const items = wire(itemsSrc, itemsSrc, out);
  const keyField = tag.attrs.find((a) => a.name === 'key' && !a.hole)?.value ?? 'id';
  const outer = {}, writable = {};
  for (const a of tag.attrs) {
    if (a.name === 'each' || a.name === 'key') continue;
    if (a.name === itemProp) fail(a, `<${tag.raw} each>: "${itemProp}" receives the item; don't pass it`);
    if (!rest.includes(a.name)) fail(a, `<${tag.raw}> has no prop "${a.name}" (props: ${C.props.join(', ')})`);
    const src = a.hole ? scope.rename(a.hole, a) : JSON.stringify(a.value);
    if (out.isName(src)) writable[a.name] = src;
    outer[a.name] = wire(src, `${id}.${a.name}`, out);
  }
  for (const p of rest) if (!(p in outer)) fail(tag, `<${tag.raw}> needs prop "${p}"`);
  const own = new Set([itemProp, ...Object.keys(C.state), ...Object.keys(C.derived)]);
  const fields = { [itemProp]: { value: (it) => it } };
  for (const [s, v] of Object.entries(C.state)) fields[s] = { value: () => v, state: true };
  const pick = (r, v, names) => { const o = {}; for (const n of names) o[n] = own.has(n) ? r[n] : v[outer[n]]; return o; };
  for (const [d, { deps, fn }] of Object.entries(C.derived)) fields[d] = { needs: deps.map((n) => (own.has(n) ? n : outer[n])), run: (r, v) => fn(pick(r, v, deps)) };
  const values = [...C.props, ...Object.keys(C.state), ...Object.keys(C.derived)];
  const target = (k) => (k in C.state ? k : writable[k] ?? fail(null, `<${C.name}>: an action returned "${k}"; only state, or a prop wired to a source node, can be written`));
  const actions = {};
  for (const [a, f] of Object.entries(C.actions)) actions[a] = (v, e, row) => patchOf(f(pick(row, v, values), e), target);
  const resolve = (p, loc, src) => {
    const [head, ...more] = p.split('.');
    if (own.has(head) || head === 'key') return p;
    if (head in outer) return [outer[head], ...more].join('.');
    fail(loc, `<${C.name}>: {${src}} reads "${head}", which is not a prop, state or derived`);
  };
  const view = walk(C.ast, {
    prefix: '', comps: {},
    rename: (s, loc) => renameExpr(s, (p) => resolve(p, loc, s)),
    action: (n, loc) => (n in C.actions ? n : fail(loc, `<${C.name}>: {${n}} names no action`)),
    list: (n, loc) => fail(loc, `<${C.name}>: lists inside a list row are not supported yet`),
  }, out);
  out.lists[id] = { items, key: (it) => it[keyField], needs: [...new Set(Object.values(outer))], fields, view, actions };
  return id;
}
