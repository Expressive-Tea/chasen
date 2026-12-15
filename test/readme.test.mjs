import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { graph } from '../src/graph.js';
import { page } from '../src/page.js';
// The README example must compile and render (SSR path, no DOM).
const src = /\`\`\`js\n([\s\S]*?)\`\`\`/.exec(readFileSync(new URL('../README.md', import.meta.url), 'utf8'))[1]
  .replace(/^import .*$/m, '')
  .replace("document.getElementById('app')", 'null')
  .replace(/^app\.mount\(\);.*$/m, 'return app.ssr();')
  .replace(/^g\.explain.*$/m, '');
const html = new Function('graph', 'page', src)(graph, page);
assert.match(html, /<h1>Hola, Ana<\/h1>/);
assert.match(html, /<template><\/template>/);
