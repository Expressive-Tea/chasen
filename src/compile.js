// Template compiler: one template, compiled once, gives the three views of it:
//   ssr(obj)   -> HTML string (server); hole values are read as obj[name]
//   mount(obj) -> { el, refs } (client, fresh DOM: clone + bind)
//   adopt(el)  -> refs (client, hydration: find the bound nodes in server DOM, touch nothing)
// Holes name what the template needs: {name} as an element's only child, or attr={name}.
// Events name an action: on:click={select}. Unknown holes or actions fail at compile time, like a need with no provider.
// Events are not rendered in SSR; mount/adopt tag the element (node['$on:click'] = 'select') for delegation.
//
// ponytail: a text hole must be the only child of its element (<b>{name}</b>, not "Hi {name}").
// That keeps server and client DOM shapes identical with no markers; add comment markers if mixed text is needed.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (v) => {
  if (typeof v === 'number') return String(v);
  const s = String(v ?? '');
  return /[&<>"]/.test(s) ? s.replace(/[&<>"]/g, (c) => ENT[c]) : s;
};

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
      if (!text.trim()) continue; // whitespace between tags is layout, not content
      const hole = /^\s*\{([\w$]+)\}\s*$/.exec(text);
      if (hole) out.push({ hole: hole[1] });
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
      const a = /^([^\s=>/]+)(?:=(?:"([^"]*)"|'([^']*)'|\{([\w$]+)\}))?/.exec(src.slice(i));
      if (!a) fail('bad attribute');
      i += a[0].length;
      node.attrs.push(a[4] ? { name: a[1], hole: a[4] } : { name: a[1], value: a[2] ?? a[3] ?? '' });
    }
    if (!VOID.has(node.tag)) node.children = children(node.tag);
    const holes = node.children.filter((c) => c.hole);
    if (holes.length && node.children.length > 1) fail(`<${node.tag}>: a {hole} must be the only child of its element`);
    return node;
  };
  ws();
  const root = element();
  ws();
  if (i < src.length) fail('a template has one root element');
  return root;
}

export function compile(src, known, actions = new Set()) {
  const root = parse(src);
  const bindings = []; // { path: element-child indices from root, name, attr? }
  const events = [];   // { path, type, name }
  const parts = [];    // ssr: strings and binding indices
  const walk = (node, path) => {
    let open = '<' + node.tag;
    for (const a of node.attrs) {
      if (a.hole && a.name.startsWith('on:')) { events.push({ path, type: a.name.slice(3), name: a.hole }); continue; }
      if (a.hole) { parts.push(open + ' ' + a.name + '="'); open = ''; parts.push(bindings.push({ path, name: a.hole, attr: a.name }) - 1); parts.push('"'); }
      else open += a.value === '' ? ' ' + a.name : ` ${a.name}="${esc(a.value)}"`;
    }
    parts.push(open + '>');
    if (VOID.has(node.tag)) return;
    let k = 0;
    for (const c of node.children) {
      if (c.hole) parts.push(bindings.push({ path, name: c.hole }) - 1);
      else if (c.text) parts.push(esc(c.text));
      else walk(c, [...path, k++]);
    }
    parts.push(`</${node.tag}>`);
  };
  walk(root, []);
  for (const b of bindings) if (!known.has(b.name)) throw new Error(`template: {${b.name}} is not provided (known: ${[...known].join(', ')})`);
  for (const e of events) if (!actions.has(e.name)) throw new Error(`template: on:${e.type}={${e.name}} names no action (actions: ${[...actions].join(', ') || 'none'})`);

  // Static shell for the client: same tags and static attributes, holes left empty.
  const shell = (node) => '<' + node.tag + node.attrs.filter((a) => !a.hole).map((a) => (a.value === '' ? ' ' + a.name : ` ${a.name}="${esc(a.value)}"`)).join('') + '>' +
    (VOID.has(node.tag) ? '' : node.children.map((c) => (c.tag ? shell(c) : c.text ? esc(c.text) : '')).join('') + `</${node.tag}>`);
  // Specialize once per hole: a walker to its element and a setter for its kind. No per-row dispatch.
  // Walk by firstElementChild / nextElementSibling: cheaper than the live .children collection.
  const step = (k) => (k === 0 ? (n) => n.firstElementChild : k === 1 ? (n) => n.firstElementChild.nextElementSibling
    : (n) => { let c = n.firstElementChild; for (let j = 0; j < k; j++) c = c.nextElementSibling; return c; });
  const walker = (path) => path.reduce((f, k) => { const s = step(k); return f ? (el) => s(f(el)) : s; }, null) ?? ((el) => el);
  const setter = (b) => !b.attr ? (n, v) => { n.textContent = v ?? ''; }
    : b.attr === 'class' ? (n, v) => { n.className = v ?? ''; }
    : (n, v) => { if (v == null || v === false) n.removeAttribute(b.attr); else n.setAttribute(b.attr, v === true ? '' : v); };
  const walks = bindings.map((b) => walker(b.path)), sets = bindings.map(setter), names = bindings.map((b) => b.name);
  const n = bindings.length;
  const evWalks = events.map((e) => walker(e.path)), evKeys = events.map((e) => '$on:' + e.type), evNames = events.map((e) => e.name);
  const tag = (el) => { for (let i = 0; i < events.length; i++) evWalks[i](el)[evKeys[i]] = evNames[i]; };
  const find = (el) => { const refs = new Array(n); for (let i = 0; i < n; i++) refs[i] = walks[i](el); tag(el); return refs; };
  const byName = {};
  bindings.forEach((b, i) => (byName[b.name] ??= []).push(i));
  const ssrParts = parts.map((p) => (typeof p === 'number' ? names[p] : p)), isHole = parts.map((p) => typeof p === 'number');
  let proto = null;

  return {
    names: Object.keys(byName),
    eventTypes: [...new Set(events.map((e) => e.type))],
    ssr(obj) { let s = ''; for (let i = 0; i < ssrParts.length; i++) s += isHole[i] ? esc(obj[ssrParts[i]]) : ssrParts[i]; return s; },
    mount(obj) {
      if (!proto) { const t = document.createElement('template'); t.innerHTML = shell(root); proto = t.content.firstChild; }
      const el = proto.cloneNode(true), refs = find(el);
      for (let i = 0; i < n; i++) sets[i](refs[i], obj[names[i]]);
      return { el, refs };
    },
    adopt: find,
    update(refs, name, v) { const ix = byName[name]; if (ix) for (let j = 0; j < ix.length; j++) sets[ix[j]](refs[ix[j]], v); },
  };
}
