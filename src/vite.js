// Vite plugin: components in .html files.
//
//   @props todo, todos
//   @state editing = false
//   @derive cls = editing ? 'editing' : todo.done ? 'completed'     (an expression)
//   @derive visible                                                 (body: the script's export "visible")
//
//   <script> import Item from './Item.html'; export const toggle = ({ todo }) => ({ ... }); </script>
//
//   <li class={cls} onclick={toggle}>{todo.title}</li>
//
// Every other function export of the script is an action; imported .html files are components. All of it is read from the
// text, so the build checks every name (holes, events, child props) without running the script.
import { readFile } from 'node:fs/promises';
import { relative, dirname, resolve as resolvePath } from 'node:path';
import { graph } from './graph.js';
import { page } from './page.js';
import { component } from './component.js';
import { parse, expr } from './compile.js';

const RUNTIME = new URL('./index.js', import.meta.url).pathname;
const SUFFIX = '?chasen';
const at = (file, line, msg) => new Error(`${file}:${line}:1: ${msg}`);
const keys = (destructured, file, line, name) => destructured.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
  if (s.startsWith('...')) throw at(file, line, `@derive ${name}: a rest parameter hides the needs; name them`);
  return s.split(/[:=]/)[0].trim();
});

// Reads a component file without running it.
export function analyze(text, file) {
  const lines = text.split('\n');
  const info = { file, name: file.split('/').pop().replace(/\.html$/, ''), props: [], state: {}, derive: [], actions: [], imports: [], script: '' };
  let n = 0;
  for (; n < lines.length; n++) {
    const l = lines[n].trim();
    if (!l) continue;
    if (!l.startsWith('@')) break;
    const m = /^@(\w+)\s*(.*)$/.exec(l);
    const line = n + 1;
    if (m[1] === 'props') info.props.push(...m[2].split(/[\s,]+/).filter(Boolean));
    else if (m[1] === 'state') {
      const s = /^([\w$]+)\s*=\s*(.+)$/.exec(m[2]);
      if (!s) throw at(file, line, '@state needs "name = value"');
      let v;
      try { v = JSON.parse(s[2]); } catch {
        try { const e = expr(s[2]); if (e.deps.length) throw 0; v = e.fn(); } catch { throw at(file, line, `@state ${s[1]}: the value must be a literal (JSON or 'text'), got ${s[2]}`); }
      }
      info.state[s[1]] = v;
    } else if (m[1] === 'derive') {
      const s = /^([\w$]+)\s*(?:=\s*(.+))?$/.exec(m[2]);
      if (!s) throw at(file, line, '@derive needs "name" or "name = expression"');
      info.derive.push({ name: s[1], expr: s[2] ?? null, line });
    } else throw at(file, line, `unknown declaration @${m[1]} (use @props, @state, @derive)`);
    lines[n] = ''; // keep line numbers for the markup
  }
  let body = lines.join('\n');
  const sm = /<script\b[^>]*>([\s\S]*?)<\/script>/.exec(body);
  if (sm) {
    info.script = sm[1];
    body = body.slice(0, sm.index) + '\n'.repeat(sm[0].split('\n').length - 1) + body.slice(sm.index + sm[0].length);
  }
  if (/\bexport\s+default\b/.test(info.script)) throw at(file, 1, 'declare the component with @props/@state/@derive lines; the <script> holds named exports only');
  info.view = body;
  info.imports = [...info.script.matchAll(/import\s+([\w$]+)\s+from\s+['"]([^'"]+\.html)['"]/g)].map((x) => ({ name: x[1], path: x[2] }));
  const fns = new Map(); // export name -> destructured parameter text (or '' for none)
  const FN = /export\s+(?:async\s+)?function\s*\*?\s*([\w$]+)\s*\(\s*(\{[^{}]*\})?|export\s+(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function\b[^(]*\(\s*(\{[^{}]*\})?|\(\s*(\{[^{}]*\})?|[\w$]+\s*=>)/g;
  for (const x of info.script.matchAll(FN)) fns.set(x[1] ?? x[3], x[2] ?? x[4] ?? x[5] ?? '');
  const derived = new Set();
  for (const d of info.derive) {
    if (derived.has(d.name)) throw at(file, d.line, `@derive ${d.name} is declared twice`);
    derived.add(d.name);
    if (d.expr) { try { d.needs = expr(d.expr).deps; } catch (e) { throw at(file, d.line, e.message.replace(/^template: /, '')); } continue; }
    if (!fns.has(d.name)) throw at(file, d.line, `@derive ${d.name} has no body: export a function "${d.name}" from the <script>`);
    if (!fns.get(d.name) && !new RegExp(`\\b${d.name}\\s*=\\s*(?:async\\s*)?\\(\\s*\\)|function\\s*${d.name}\\s*\\(\\s*\\)`).test(info.script))
      throw at(file, d.line, `@derive ${d.name}: write it as ({ a, b }) => ... so its needs can be read`);
    d.needs = fns.get(d.name) ? keys(fns.get(d.name), file, d.line, d.name) : [];
  }
  info.actions = [...fns.keys()].filter((k) => !derived.has(k));
  parse(body, { file, text: body }); // syntax errors with file:line:col
  return info;
}

// A component built from names only (no script): enough for page() to check every name in the template.
function stub(info, children) {
  const derived = Object.fromEntries(info.derive.map((d) => [d.name, d.expr ?? { needs: d.needs, run: () => undefined }]));
  return component({ name: info.name, file: info.file, props: info.props, state: info.state, derived,
    actions: Object.fromEntries(info.actions.map((a) => [a, () => {}])), components: children, view: info.view });
}
export function check(info, children) {
  const C = stub(info, children);
  page(graph(Object.fromEntries(info.props.map((p) => [p, { value: undefined, on: 'client' }]))), null, C);
  return C;
}

export function sfc(info, runtime = RUNTIME) {
  const derived = info.derive.map((d) => (d.expr ? `${d.name}: ${JSON.stringify(d.expr)}` : d.name)).join(', ');
  return [
    `import { component as __component } from ${JSON.stringify(runtime)};`,
    info.script,
    `export default __component({ name: ${JSON.stringify(info.name)}, file: ${JSON.stringify(info.file)}, props: ${JSON.stringify(info.props)}, ` +
      `state: ${JSON.stringify(info.state)}, derived: { ${derived} }, actions: { ${info.actions.join(', ')} }, ` +
      `components: { ${info.imports.map((i) => i.name).join(', ')} }, view: ${JSON.stringify(info.view)} });`,
  ].join('\n');
}

// Reads a file and its imported components, checks it, and returns its module code.
export async function load(path, root, read = (p) => readFile(p, 'utf8'), seen = new Map()) {
  if (seen.has(path)) return seen.get(path);
  const job = (async () => {
    const info = analyze(await read(path), relative(root, path));
    const children = {};
    for (const i of info.imports) children[i.name] = (await load(resolvePath(dirname(path), i.path), root, read, seen)).stub;
    return { info, stub: check(info, children) };
  })();
  seen.set(path, job);
  return job;
}

export default function chasen() {
  let root = process.cwd();
  return {
    name: 'chasen',
    enforce: 'pre',
    configResolved(c) { root = c.root; },
    // Only .html imported from a module is a component; page entries (index.html) stay Vite's.
    async resolveId(source, importer, opts) {
      if (!source.endsWith('.html') || !importer || importer.endsWith('.html')) return null;
      const r = await this.resolve(source, importer, { ...opts, skipSelf: true });
      return r && r.id + SUFFIX;
    },
    async load(id) {
      if (!id.endsWith(SUFFIX)) return null;
      const path = id.slice(0, -SUFFIX.length);
      this.addWatchFile(path);
      try { return sfc((await load(path, root)).info); }
      catch (e) { this.error(e.message); }
    },
  };
}
