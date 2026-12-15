// Static server for the examples: node examples/serve.mjs [port]  ->  http://localhost:5173/examples/todomvc/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
export function serve(port = 5173) {
  return createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.includes('..')) { res.writeHead(400).end(); return; }
    if (path.endsWith('/')) path += 'index.html';
    try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(join(root, path))); }
    catch { res.writeHead(404).end('not found'); }
  }).listen(port);
}
if (import.meta.url === `file://${process.argv[1]}`) { serve(+(process.argv[2] ?? 5173)); console.log('http://localhost:' + (process.argv[2] ?? 5173) + '/examples/todomvc/'); }
