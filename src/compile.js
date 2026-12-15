// Template compiler: one template, compiled once, gives every view of it:
//   ssr(obj, ctx)         -> HTML string (server). Hole values are read as obj[name].
//   mount(obj, ctx)       -> { el, refs } (client, fresh DOM: clone a static shell + bind)
//   adopt(el, obj, ctx)   -> refs (client, hydration: find the bound nodes in server DOM, touch nothing)
//   update(refs, name, v, obj, ctx)
// Template syntax:
//   {name}            text hole; must be the only content of its element
//   attr={name}       attribute hole (class sets className; null/false removes the attribute)
//   focus={expr}      focuses the element when expr becomes truthy (not rendered as an attribute)
//   on:click={act}    event, names an action (delegated by the caller via node['$on:click'])
//   if={name}         element rendered only while obj[name] is truthy; a following <x else> sibling renders otherwise
//   each={list}       element whose children are a list, rendered by ctx.each (also inside if/else branches)
//   {expr}            any hole (text, attr, if) can be a small expression: names, a.b paths, 'str', numbers,
//                     true/false/null, ! == != && || ( ) and cond ? a : b (no ": b" gives null). == and != are strict.
//                     The caller turns each expression into a derived node named by its source text (api.exprs).
// Unknown holes, actions or lists fail at compile time, like a need with no provider.
//
// ponytail: a text hole must be the only child of its element, and an if-element takes a <template> placeholder slot
// when off. Both keep server and client DOM shapes identical with no hydration markers.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (v) => {
  if (typeof v === 'number') return String(v);
  const s = String(v ?? '');
  return /[&<>"]/.test(s) ? s.replace(/[&<>"]/g, (c) => ENT[c]) : s;
};
const PLACEHOLDER = '<template></template>';

function parse(src) {
  let i = 0;
  const fail = (msg) => { throw new Error(`template: ${msg} at ${i}: ${JSON.stringify(src.slice(Math.max(0, i - 20), i + 20))}`); };
  const ws = () => { while (/\s/.test(src[i] ?? '')) i++; };
  const children = (closing) => {
    const out = [];
    while (i < src.length) {
      if (src.startsWith('</', i)) {
        const m = /^<\/([a-zA-Z][\w-]*)\s*>/.exec(src.slice(i));
        if (!m || m[1] !== closing) fail(`expected </${closing}>`);
        i += m[0].length;
        return out;
      }
      if (src[i] === '<') { out.push(element()); continue; }
      const end = src.indexOf('<', i) < 0 ? src.length : src.indexOf('<', i);
      const text = src.slice(i, end);
      i = end;
      if (!text.trim()) { if (!text.includes('\n')) out.push({ text: ' ' }); continue; } // indentation is dropped; a plain space between inline tags is content
      const hole = /^\s*\{([^{}]+)\}\s*$/.exec(text);
      if (hole) out.push({ hole: hole[1].trim() });
      else if (/[{}]/.test(text)) fail('a {hole} must be the only content of its element');
      else out.push({ text });
    }
    if (closing) fail(`missing </${closing}>`);
    return out;
  };
  const element = () => {
    const m = /^<([a-zA-Z][\w-]*)/.exec(src.slice(i));
    if (!m) fail('expected a tag');
    i += m[0].length;
    const node = { tag: m[1].toLowerCase(), attrs: [], children: [] };
    for (;;) {
      ws();
      if (src.startsWith('/>', i)) { i += 2; return node; }
      if (src[i] === '>') { i++; break; }
      const a = /^([^\s=>/]+)(?:=(?:"([^"]*)"|'([^']*)'|\{([^{}]+)\}))?/.exec(src.slice(i));
      if (!a) fail('bad attribute');
      i += a[0].length;
      node.attrs.push(a[4] ? { name: a[1], hole: a[4].trim() } : { name: a[1], value: a[2] ?? a[3] ?? '' });
    }
    if (!VOID.has(node.tag)) node.children = children(node.tag);
    if (node.children.some((c) => c.hole) && node.children.length > 1) fail(`<${node.tag}>: a {hole} must be the only child of its element`);
    if (node.attrs.some((a) => a.name === 'each') && node.children.length) fail(`<${node.tag} each>: a list element must be empty in the template`);
    return node;
  };
  ws();
  const root = element();
  ws();
  if (i < src.length) fail('a template has one root element');
  return root;
}

// known / actions / lists: anything with has(name). Errors list the known names when they are iterable.
const list = (s) => (s[Symbol.iterator] ? [...s].join(', ') : '');
export function compile(src, known, actions = new Set(), lists = new Set()) {
  const exprs = new Map();
  const api = build(parse(src), { known, actions, lists, exprs }, false);
  api.exprs = exprs; // source text -> { deps, fn(get) }: the caller makes each one a derived node
  return api;
}

// Hole expressions, compiled to closures (no eval / new Function: CSP-safe). fn(get) reads names through get.
const NAME = /^[A-Za-z_$][\w$]*$/;
const TOKEN = /\s*(?:('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(-?\d+(?:\.\d+)?)|([A-Za-z_$][\w$]*(?:\.[\w$]+)*)|(==|!=|&&|\|\||[!?:()]))/y;
export function expr(src) {
  const toks = [], s = src.trim();
  for (let pos = 0, m; pos < s.length; pos = TOKEN.lastIndex) {
    TOKEN.lastIndex = pos;
    if (!(m = TOKEN.exec(s))) throw new Error(`template: bad expression {${src}} at ${pos}`);
    toks.push(m);
  }
  let i = 0;
  const deps = new Set();
  const peek = (op) => toks[i]?.[4] === op;
  const take = (op) => (peek(op) ? (i++, true) : false);
  const need = (op) => { if (!take(op)) throw new Error(`template: expected "${op}" in {${src}}`); };
  const primary = () => {
    const t = toks[i++];
    if (!t) throw new Error(`template: unexpected end of {${src}}`);
    if (t[1]) { const s = t[1].slice(1, -1).replace(/\\(.)/g, '$1'); return () => s; }
    if (t[2]) { const n = Number(t[2]); return () => n; }
    if (t[4] === '(') { const e = ternary(); need(')'); return e; }
    if (t[3] in LIT) { const v = LIT[t[3]]; return () => v; }
    if (t[3]) {
      const [root, ...path] = t[3].split('.');
      deps.add(root);
      return path.length ? (get) => path.reduce((o, k) => o?.[k], get(root)) : (get) => get(root);
    }
    throw new Error(`template: unexpected "${t[0].trim()}" in {${src}}`);
  };
  const unary = () => { if (take('!')) { const a = unary(); return (g) => !a(g); } return primary(); };
  const eq = () => {
    const a = unary();
    if (take('==')) { const b = unary(); return (g) => a(g) === b(g); }
    if (take('!=')) { const b = unary(); return (g) => a(g) !== b(g); }
    return a;
  };
  const and = () => { let a = eq(); while (take('&&')) { const l = a, r = eq(); a = (g) => l(g) && r(g); } return a; };
  const or = () => { let a = and(); while (take('||')) { const l = a, r = and(); a = (g) => l(g) || r(g); } return a; };
  const ternary = () => {
    const c = or();
    if (!take('?')) return c;
    const a = ternary(), b = take(':') ? ternary() : () => null;
    return (g) => (c(g) ? a(g) : b(g));
  };
  const fn = ternary();
  if (i < toks.length) throw new Error(`template: unexpected "${toks[i][0].trim()}" in {${src}}`);
  return { deps: [...deps], fn };
}
const LIT = { true: true, false: false, null: null };

const PROPS = new Set(['checked', 'value', 'selected', 'indeterminate']); // live state: set the property, not the attribute
const attrSSR = (name, v) => (name === 'focus' || v == null || v === false ? '' : v === true ? ' ' + name : ` ${name}="${esc(v)}"`);
const hasIf = (c) => !!c?.tag && c.attrs.some((a) => a.name === 'if' && a.hole);
const isElse = (c) => !!c?.tag && c.attrs.some((a) => a.name === 'else' && !a.hole);

function build(root, opts, nested) {
  const bindings = []; // { path, name, kind: 'text' | 'attr' | 'if' | 'each', attr?, sub?, alt? }
  const events = [];   // { path, type, name }
  const parts = [];    // ssr: strings and binding indices
  const attrStr = (a) => (a.value === '' ? ' ' + a.name : ` ${a.name}="${esc(a.value)}"`);
  const walk = (node, path) => {
    let open = '<' + node.tag;
    let each = null;
    for (const a of node.attrs) {
      if (a.hole && a.name.startsWith('on:')) { events.push({ path, type: a.name.slice(3), name: a.hole }); continue; }
      if (a.hole && a.name === 'each') { each = a.hole; continue; }
      if (a.hole) { parts.push(open); open = ''; parts.push(bindings.push({ path, name: a.hole, kind: 'attr', attr: a.name }) - 1); }
      else open += attrStr(a);
    }
    parts.push(open + '>');
    if (VOID.has(node.tag)) return;
    if (each) parts.push(bindings.push({ path, name: each, kind: 'each' }) - 1);
    let k = 0;
    const kids = node.children;
    for (let ci = 0; ci < kids.length; ci++) {
      const c = kids[ci];
      if (c.hole) parts.push(bindings.push({ path, name: c.hole, kind: 'text' }) - 1);
      else if (c.text) parts.push(esc(c.text));
      else if (isElse(c)) throw new Error(`template: <${c.tag} else> must directly follow an element with if={...}`);
      else if (hasIf(c)) {
        const cond = c.attrs.find((a) => a.name === 'if' && a.hole);
        const sub = build({ ...c, attrs: c.attrs.filter((a) => a !== cond) }, opts, true);
        // An else sibling (spaces between them allowed) shares the same slot.
        let j = ci + 1;
        while (kids[j]?.text === ' ') j++;
        let alt = null;
        if (isElse(kids[j])) {
          const e = kids[j];
          alt = build({ ...e, attrs: [...e.attrs.filter((a) => a.name !== 'else'), { name: 'data-else', value: '' }] }, opts, true);
          ci = j;
        }
        parts.push(bindings.push({ path: [...path, k++], name: cond.hole, kind: 'if', sub, alt }) - 1);
      } else walk(c, [...path, k++]);
    }
    parts.push(`</${node.tag}>`);
  };
  if (hasIf(root) && !nested) throw new Error('template: the root element cannot have if={...}; wrap it');
  walk(root, []);
  for (const b of bindings) {
    if (b.kind !== 'each' && !NAME.test(b.name)) {
      if (!opts.exprs.has(b.name)) {
        const e = expr(b.name);
        for (const d of e.deps) if (!opts.known.has(d)) throw new Error(`template: {${b.name}} reads "${d}", which is not provided${list(opts.known) ? ` (known: ${list(opts.known)})` : ''}`);
        opts.exprs.set(b.name, e);
      }
      continue;
    }
    if (b.kind === 'each') { if (!opts.lists.has(b.name)) throw new Error(`template: each={${b.name}} names no list (lists: ${list(opts.lists) || 'none'})`); }
    else if (!opts.known.has(b.name)) throw new Error(`template: {${b.name}} is not provided${list(opts.known) ? ` (known: ${list(opts.known)})` : ''}`);
  }
  for (const e of events) if (!NAME.test(e.name) || !opts.actions.has(e.name)) throw new Error(`template: on:${e.type}={${e.name}} names no action (actions: ${list(opts.actions) || 'none'})`);

  // Static shell for the client: same tags and static attributes, holes empty, if-slots as <template>.
  const shell = (node) => '<' + node.tag + node.attrs.filter((a) => !a.hole).map(attrStr).join('') + '>' +
    (VOID.has(node.tag) ? '' : node.children.filter((c) => !isElse(c)).map((c) => (c.tag ? (hasIf(c) ? PLACEHOLDER : shell(c)) : c.text ? esc(c.text) : '')).join('') + `</${node.tag}>`);

  // Specialize once per hole: a walker to its element and a setter for its kind. No per-row dispatch.
  const step = (k) => (k === 0 ? (n) => n.firstElementChild : k === 1 ? (n) => n.firstElementChild.nextElementSibling
    : (n) => { let c = n.firstElementChild; for (let j = 0; j < k; j++) c = c.nextElementSibling; return c; });
  const walker = (path) => path.reduce((f, k) => { const s = step(k); return f ? (el) => s(f(el)) : s; }, null) ?? ((el) => el);
  const setter = (b) => b.kind === 'text' ? (n, v) => { n.textContent = v ?? ''; }
    // After the whole synchronous update (a source field renders before the derived fields that may unhide the element).
    : b.attr === 'focus' ? (n, v) => { if (v) queueMicrotask(() => n.focus()); }
    : b.attr === 'class' ? (n, v) => { n.className = v ?? ''; }
    : PROPS.has(b.attr) ? (b.attr === 'value' ? (n, v) => { if (n.value !== String(v ?? '')) n.value = v ?? ''; } : (n, v) => { n[b.attr] = !!v; })
    : (n, v) => { if (v == null || v === false) n.removeAttribute(b.attr); else n.setAttribute(b.attr, v === true ? '' : v); };
  const n = bindings.length;
  const walks = bindings.map((b) => walker(b.path)), sets = bindings.map((b) => (b.kind === 'text' || b.kind === 'attr' ? setter(b) : null));
  const names = bindings.map((b) => b.name), kinds = bindings.map((b) => b.kind);
  const evWalks = events.map((e) => walker(e.path)), evKeys = events.map((e) => '$on:' + e.type), evNames = events.map((e) => e.name);
  const tag = (el) => { for (let i = 0; i < events.length; i++) evWalks[i](el)[evKeys[i]] = evNames[i]; };
  const ifs = []; // indices of if-bindings
  const byName = {};
  bindings.forEach((b, i) => { if (b.kind === 'if') ifs.push(i); (byName[b.name] ??= []).push(i); });
  const allNames = new Set(Object.keys(byName)), eventTypes = new Set(events.map((e) => e.type));
  for (const i of ifs) for (const br of [bindings[i].sub, bindings[i].alt]) if (br) { br.names.forEach((s) => allNames.add(s)); br.eventTypes.forEach((t) => eventTypes.add(t)); }
  let proto = null;

  // An if-slot ref: { slot: the element in the DOM (branch root or <template>), sub: branch refs or null, which: 0 none | 1 if | 2 else }
  const branchOf = (i, which) => (which === 1 ? bindings[i].sub : which === 2 ? bindings[i].alt : null);
  const want = (i, v) => (v ? 1 : bindings[i].alt ? 2 : 0);
  const show = (refs, i, which, obj, ctx) => {
    const r = refs[i];
    if (r.sub) branchOf(i, r.which).dispose(r.sub);
    let el, sub = null;
    if (which) { const m = branchOf(i, which).mount(obj, ctx); el = m.el; sub = m.refs; }
    else el = r.slot.ownerDocument.createElement('template');
    r.slot.replaceWith(el);
    refs[i] = { slot: el, sub, which };
  };

  const api = {
    names: [...allNames],
    eventTypes: [...eventTypes],
    ssr(obj, ctx) {
      let s = '';
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (typeof p === 'string') { s += p; continue; }
        const b = bindings[p];
        if (b.kind === 'attr') s += attrSSR(b.attr, obj[b.name]);
        else if (b.kind === 'if') { const w = want(p, obj[b.name]); s += w ? branchOf(p, w).ssr(obj, ctx) : PLACEHOLDER; }
        else if (b.kind === 'each') s += ctx.each(b.name, null);
        else s += esc(obj[b.name]);
      }
      return s;
    },
    mount(obj, ctx) {
      if (!proto) { const t = document.createElement('template'); t.innerHTML = shell(root); proto = t.content.firstElementChild; }
      const el = proto.cloneNode(true), refs = new Array(n);
      for (let i = 0; i < n; i++) refs[i] = walks[i](el);
      tag(el);
      for (let i = 0; i < n; i++) {
        const k = kinds[i];
        if (k === 'if') { refs[i] = { slot: refs[i], sub: null, which: 0 }; const w = want(i, obj[names[i]]); if (w) show(refs, i, w, obj, ctx); }
        else if (k === 'each') refs[i] = ctx.each(names[i], refs[i], false);
        else sets[i](refs[i], obj[names[i]]);
      }
      return { el, refs };
    },
    adopt(el, obj, ctx) {
      const refs = new Array(n);
      for (let i = 0; i < n; i++) refs[i] = walks[i](el);
      tag(el);
      for (const i of ifs) {
        const s = refs[i];
        const which = s.tagName === 'TEMPLATE' ? 0 : bindings[i].alt && s.hasAttribute('data-else') ? 2 : 1; // what the server rendered
        refs[i] = { slot: s, sub: which ? branchOf(i, which).adopt(s, obj, ctx) : null, which };
      }
      for (let i = 0; i < n; i++) if (kinds[i] === 'each') refs[i] = ctx.each(names[i], refs[i], true);
      return refs;
    },
    update(refs, name, v, obj, ctx) {
      const ix = byName[name];
      if (ix) for (let j = 0; j < ix.length; j++) {
        const i = ix[j];
        if (kinds[i] === 'if') { const w = want(i, v); if (w !== refs[i].which) show(refs, i, w, obj, ctx); }
        else if (sets[i]) sets[i](refs[i], v);
      }
      for (const i of ifs) if (refs[i].sub) branchOf(i, refs[i].which).update(refs[i].sub, name, v, obj, ctx);
    },
    // Release what a mounted branch owns: its lists (graph node + listeners) and nested branches.
    dispose(refs) {
      for (let i = 0; i < n; i++) {
        if (kinds[i] === 'each') refs[i]?.dispose?.();
        else if (kinds[i] === 'if' && refs[i].sub) branchOf(i, refs[i].which).dispose(refs[i].sub);
      }
    },
  };
  return api;
}
