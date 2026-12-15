import { build } from 'esbuild';
import { chromium } from 'playwright';
const out = await build({ entryPoints: ['bench/lists/prof-entry.js'], bundle: true, write: false, format: 'iife', minify: true, logLevel: 'error' });
const b = await chromium.launch(); const p = await b.newPage();
await p.setContent('<!doctype html><body></body>'); await p.addScriptTag({ content: out.outputFiles[0].text });
console.log(await p.evaluate(() => window.prof())); await b.close();
