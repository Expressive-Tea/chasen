// Vite plugin: import a component from an .html file.
//   <script type="module"> export default { props, state, derived, actions } </script>  + the markup
// Imports of other .html components in the script are registered as components automatically.
// Template syntax errors fail the build with file:line:col; name checks run when the page is created (also file:line:col).
import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { parse } from './compile.js';

const RUNTIME = new URL('./index.js', import.meta.url).pathname;
const SUFFIX = '?chasen';

export function sfc(text, file, runtime = RUNTIME) {
  const m = /<script\b[^>]*>([\s\S]*?)<\/script>/.exec(text);
  const script = m ? m[1] : 'export default {};';
  // The markup keeps the file's line numbers: the script block becomes as many newlines.
  const view = m ? text.slice(0, m.index) + '\n'.repeat(m[0].split('\n').length - 1) + text.slice(m.index + m[0].length) : text;
  parse(view, { file, text: view });
  if (!/\bexport\s+default\b/.test(script)) throw new Error(`${file}: the <script> must \`export default { ... }\``);
  const imported = [...script.matchAll(/import\s+([\w$]+)\s+from\s+['"][^'"]+\.html['"]/g)].map((x) => x[1]);
  return [
    `import { component as __component } from ${JSON.stringify(runtime)};`,
    script.replace(/\bexport\s+default\b/, 'const __def ='),
    `export default __component({ ...__def, components: { ${imported.join(', ')}${imported.length ? ', ' : ''}...__def.components }, view: ${JSON.stringify(view)}, file: ${JSON.stringify(file)} });`,
  ].join('\n');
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
      try { return sfc(await readFile(path, 'utf8'), relative(root, path)); }
      catch (e) { this.error(e.message); }
    },
  };
}
