// js-framework-benchmark-style: each measurement runs on a fresh page, after warmup, and is timed until after paint.
let nextId = 1;
const build = (n) => Array.from({ length: n }, () => { const id = nextId++; return { id, label: 'item ' + id }; });
const afterPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const W = 5; // warmup iterations, as in jfb
export const ops = {
  create1k:  { prep(fw) { for (let i = 0; i < W; i++) { fw.run(build(1000)); fw.clear(); } }, run: (fw) => fw.run(build(1000)), check: (c) => c.children.length === 1000 },
  replace1k: { prep(fw) { for (let i = 0; i < W; i++) fw.run(build(1000)); }, run: (fw) => fw.run(build(1000)), check: (c) => c.children.length === 1000 },
  update10:  { prep(fw) { fw.run(build(1000)); for (let i = 0; i < W; i++) fw.update10(); }, run: (fw) => fw.update10(),
               check: (c) => c.children[0].children[1].textContent.endsWith(' !!!'.repeat(W + 1)) },
  select:    { prep(fw, c) { fw.run(build(1000)); for (let i = 0; i < W; i++) fw.select(+c.children[i].firstChild.textContent); },
               run: (fw, c) => fw.select(+c.children[1].firstChild.textContent), check: (c) => c.children[1].className === 'row danger' && c.querySelectorAll('.danger').length === 1 },
  swap:      { prep(fw, c) { fw.run(build(1000)); for (let i = 0; i < W; i++) fw.swap(); c.dataset.a = c.children[1].firstChild.textContent; },
               run: (fw) => fw.swap(), check: (c) => c.children[998].firstChild.textContent === c.dataset.a },
  remove:    { prep(fw, c) { fw.run(build(1000)); for (let i = 0; i < W; i++) fw.remove(W - i + 3); c.dataset.a = c.children[3].firstChild.textContent; },
               run: (fw) => fw.remove(3), check: (c) => c.children.length === 1000 - W - 1 && c.children[3].firstChild.textContent !== c.dataset.a },
  // Same as select / remove, but driven by a real click event through each framework's event system.
  clickSelect: { prep(fw, c) { fw.run(build(1000)); for (let i = 0; i < W; i++) c.children[i + 2].children[1].click(); },
                 run: (fw, c) => c.children[1].children[1].click(), check: (c) => c.children[1].className === 'row danger' && c.querySelectorAll('.danger').length === 1 },
  clickRemove: { prep(fw, c) { fw.run(build(1000)); for (let i = 0; i < W; i++) c.children[W - i + 3].children[2].click(); c.dataset.a = c.children[3].firstChild.textContent; },
                 run: (fw, c) => c.children[3].children[2].click(), check: (c) => c.children.length === 1000 - W - 1 && c.children[3].firstChild.textContent !== c.dataset.a },
  create10k: { prep(fw) { for (let i = 0; i < W; i++) { fw.run(build(1000)); fw.clear(); } }, run: (fw) => fw.run(build(10000)), check: (c) => c.children.length === 10000 },
  append1k:  { prep(fw) { for (let i = 0; i < W; i++) { fw.run(build(1000)); fw.clear(); } fw.run(build(1000)); }, run: (fw) => fw.append(build(1000)), check: (c) => c.children.length === 2000 },
  clear1k:   { prep(fw) { for (let i = 0; i < W; i++) { fw.run(build(1000)); fw.clear(); } fw.run(build(1000)); }, run: (fw) => fw.clear(), check: (c) => c.children.length === 0 },
};
export function setup(fw) { const c = document.createElement('div'); document.body.append(c); fw.mount(c); return c; }
export async function measure(fw, name) {
  const c = setup(fw), op = ops[name];
  op.prep(fw, c);
  await afterPaint();
  const s = performance.now();
  op.run(fw, c);
  await afterPaint();
  const ms = performance.now() - s;
  if (!op.check(c)) throw new Error(name + ': DOM check failed');
  return ms;
}
// Memory steps (jfb: ready, run 1k, update x5, create/clear 1k x5); the runner GCs and reads the heap between steps.
export const mem = {
  ready: (fw) => { window.c = setup(fw); },
  run1k: (fw) => fw.run(build(1000)),
  update5: (fw) => { for (let i = 0; i < 5; i++) fw.update10(); },
  cycle5: (fw) => { for (let i = 0; i < 5; i++) { fw.run(build(1000)); fw.clear(); } },
};
