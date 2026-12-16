// Template compiler: one template, compiled once, gives every view of it:
//   ssr(obj, ctx)         -> HTML string (server). Hole values are read as obj[name].
//   mount(obj, ctx)       -> { el, refs } (client, fresh DOM: clone a static shell + bind)
//   adopt(el, obj, ctx)   -> refs (client, hydration: find the bound nodes in server DOM, touch nothing)
//   update(refs, name, v, obj, ctx)
// Template syntax:
//   {name}            text hole; must be the only content of its element
//   attr={name}       attribute hole (class sets className; null/false removes the attribute)
//   onclick={act}     event (any onX), names an action (delegated by the caller via node['$on:click'])
//   @if={name}        element rendered only while obj[name] is truthy; a following <x @else> sibling renders otherwise
//   @each={list}      element whose children are a list, rendered by ctx.each (also inside if/else branches)
//   @focus={expr}     focuses the element when expr becomes truthy (not rendered as an attribute)
//   @key, @as         on component tags (see component.js)
//   {expr}            any hole (text, attr, @if) can be a small expression: names, a.b paths, 'str', numbers,
//                     true/false/null, ! == != && || ( ) and cond ? a : b (no ": b" gives null). == and != are strict.
//                     The caller turns each expression into a derived node named by its source text (api.exprs).
// Unknown holes, actions or lists fail at compile time, like a need with no provider.
//
// ponytail: a text hole must be the only child of its element, and an if-element takes a <template> placeholder slot
// when off. Both keep server and client DOM shapes identical with no hydration markers.

const DIRECTIVES = new Set(['if', 'else', 'each', 'key', 'as', 'focus']);
const OLD = { if: '@if', else: '@else', each: '@each', key: '@key', as: '@as', focus: '@focus' };
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (v) => {
  if (typeof v === 'number') return String(v);
  const s = String(v ?? '');
  return /[&<>"]/.test(s) ? s.replace(/[&<>"]/g, (c) => ENT[c]) : s;
};
const PLACEHOLDER = '<template></template>';

// meta: { file?, text } kept on every node, so later errors (unknown names, components) can point at file:line:col.
export function parse(src, meta = { text: src }) {
  let i = 0;
  const fail = (msg) => { throw new Error(located({ meta, at: i }, `template: ${msg}: ${JSON.stringify(src.slice(Math.max(0, i - 20), i + 20))}`)); };
  const ws = () => { while (/\s/.test(src[i] ?? '')) i++; };
  const children = (closing) => {
    const out = [];
    while (i < src.length) {
      if (src.startsWith('</', i)) {
        const m = /^<\/([a-zA-Z][\w-]*)\s*>/.exec(src.slice(i));
        if (!m || m[1].toLowerCase() !== closing) fail(`expected </${closing}>`);
        i += m[0].length;
        return out;
      }
      if (src[i] === '<') { out.push(element()); continue; }
      const end = src.indexOf('<', i) < 0 ? src.length : src.indexOf('<', i);
      const text = src.slice(i, end), start = i;
      i = end;
      if (!text.trim()) { if (!text.includes('\n')) out.push({ text: ' ' }); continue; } // indentation is dropped; a plain space between inline tags is content
      const hole = /^\s*\{([^{}]+)\}\s*$/.exec(text);
      if (hole) out.push({ hole: hole[1].trim(), at: start + text.indexOf('{'), meta });
      else if (/[{}]/.test(text)) fail('a {hole} must be the only content of its element');
      else out.push({ text });
    }
    if (closing) fail(`missing </${closing}>`);
    return out;
  };
  // Template syntax -> internal names: @if @else @each @key @as @focus, and onX={action} for events.
  const attr = (name, hole, value, at, node) => {
    const bad = (msg) => { i = at; fail(msg); };
    if (name[0] === '@') {
      const d = name.slice(1);
      if (!DIRECTIVES.has(d)) bad(`unknown directive ${name} (directives: ${[...DIRECTIVES].map((x) => '@' + x).join(' ')})`);
      if ((d === 'else') !== (hole === undefined && !value)) bad(d === 'else' ? '@else takes no value' : `${name} needs a value`);
      return hole !== undefined ? { name: d, hole, at, meta } : { name: d, value, at, meta };
    }
    if (hole !== undefined && /^on[a-z]/.test(name)) return { name: 'on:' + name.slice(2), hole, at, meta };
    if (OLD[name] && (hole !== undefined || name === 'else' || /^[A-Z]/.test(node.raw))) bad(`write ${OLD[name]} instead of ${name}`);
    if (name.startsWith('on:')) bad(`write on${name.slice(3)}={...} instead of ${name}`);
    return hole !== undefined ? { name, hole, at, meta } : { name, value, at, meta };
  };
  const element = () => {
    const m = /^<([a-zA-Z][\w-]*)/.exec(src.slice(i));
    if (!m) fail('expected a tag');
    const node = { tag: m[1].toLowerCase(), raw: m[1], attrs: [], children: [], at: i, meta };
    i += m[0].length;
    for (;;) {
      ws();
      if (src.startsWith('/>', i)) { i += 2; return node; }
      if (src[i] === '>') { i++; break; }
      const a = /^([^\s=>/]+)(?:=(?:"([^"]*)"|'([^']*)'|\{([^{}]+)\}))?/.exec(src.slice(i));
      if (!a) fail('bad attribute');
      const at = i;
      i += a[0].length;
      node.attrs.push(attr(a[1], a[4]?.trim(), a[2] ?? a[3] ?? '', at, node));
    }
    if (!VOID.has(node.tag)) node.children = children(node.tag);
    if (node.children.some((c) => c.hole) && node.children.length > 1) fail(`<${node.tag}>: a {hole} must be the only child of its element`);
    if (node.attrs.some((a) => a.name === 'each') && node.children.length) fail(`<${node.tag} @each>: a list element must be empty in the template`);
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
  const api = build(typeof src === 'string' ? parse(src) : src, { known, actions, lists, exprs }, false);
  api.exprs = exprs; // source text -> { deps, fn(get) }: the caller makes each one a derived node
  return api;
}

// Hole expressions, compiled to closures (no eval / new Function: CSP-safe). fn(get) reads names through get.
const NAME = /^[A-Za-z_$][\w$]*$/;
const TOKEN = /\s*(?:('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(-?\d+(?:\.\d+)?)|([A-Za-z_$][\w$]*(?:\.[\w$]+)*)|(==|!=|&&|\|\||[!?:()]))/y;
// isName(n): is n a node? Then a dotted token resolves to its longest known prefix (cart.total) before property access.
export function expr(src, isName = () => false) {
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
      const segs = t[3].split('.');
      let k = segs.length;
      while (k > 1 && !isName(segs.slice(0, k).join('.'))) k--;
      const root = segs.slice(0, k).join('.'), path = segs.slice(k);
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

// Rewrites every name in an expression with resolve(path) (components map their local names to graph names).
export function renameExpr(src, resolve) {
  const s = src.trim(), out = [];
  for (let pos = 0, m; pos < s.length; pos = TOKEN.lastIndex) {
    TOKEN.lastIndex = pos;
    if (!(m = TOKEN.exec(s))) throw new Error(`template: bad expression {${src}} at ${pos}`);
    out.push(m[3] && !(m[3] in LIT) ? resolve(m[3]) : m[0].trim());
  }
  return out.join(' ');
}

export function located(loc, msg) {
  if (!loc?.meta || loc.at == null) return msg;
  const before = loc.meta.text.slice(0, loc.at), line = before.split('\n').length, col = loc.at - before.lastIndexOf('\n');
  return `${loc.meta.file ?? '<view>'}:${line}:${col}: ${msg}`;
}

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
    if (/^[A-Z]/.test(node.raw ?? '')) throw new Error(located(node, `template: <${node.raw}> is not a known component (pass it in components)`));
    let open = '<' + node.tag;
    let each = null, eachLoc = null;
    for (const a of node.attrs) {
      if (a.hole && a.name.startsWith('on:')) { events.push({ path, type: a.name.slice(3), name: a.hole, loc: a }); continue; }
      if (a.hole && a.name === 'each') { each = a.hole; eachLoc = a; continue; }
      if (a.hole) { parts.push(open); open = ''; parts.push(bindings.push({ path, name: a.hole, kind: 'attr', attr: a.name, loc: a }) - 1); }
      else open += attrStr(a);
    }
    parts.push(open + '>');
    if (VOID.has(node.tag)) return;
    if (each) parts.push(bindings.push({ path, name: each, kind: 'each', loc: eachLoc }) - 1);
    let k = 0;
    const kids = node.children;
    for (let ci = 0; ci < kids.length; ci++) {
      const c = kids[ci];
      if (c.hole) parts.push(bindings.push({ path, name: c.hole, kind: 'text', loc: c }) - 1);
      else if (c.text) parts.push(esc(c.text));
      else if (isElse(c)) throw new Error(`template: <${c.tag} else> must directly follow an element with @if={...}`);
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
        parts.push(bindings.push({ path: [...path, k++], name: cond.hole, kind: 'if', sub, alt, loc: cond }) - 1);
      } else walk(c, [...path, k++]);
    }
    parts.push(`</${node.tag}>`);
  };
  if (hasIf(root) && !nested) throw new Error('template: the root element cannot have @if={...}; wrap it');
  walk(root, []);
  const err = (loc, msg) => new Error(located(loc, 'template: ' + msg));
  const shown = (x) => x.loc?.orig ?? x.name;
  const known = () => (list(opts.known) ? ` (known: ${list(opts.known)})` : '');
  for (const b of bindings) {
    if (b.kind === 'each') { if (!opts.lists.has(b.name)) throw err(b.loc, `@each={${shown(b)}} names no list (lists: ${list(opts.lists) || 'none'})`); continue; }
    if (opts.known.has(b.name)) continue;
    if (NAME.test(b.name)) throw err(b.loc, `{${shown(b)}} is not provided${known()}`);
    if (opts.exprs.has(b.name)) continue;
    let e;
    try { e = expr(b.name, (n) => opts.known.has(n)); } catch (x) { throw err(b.loc, x.message.replace(/^template: /, '')); }
    for (const d of e.deps) if (!opts.known.has(d)) throw err(b.loc, `{${shown(b)}} reads "${d}", which is not provided${known()}`);
    opts.exprs.set(b.name, e);
  }
  for (const e of events) if (!opts.actions.has(e.name)) throw err(e.loc, `on${e.type}={${shown(e)}} names no action (actions: ${list(opts.actions) || 'none'})`);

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
