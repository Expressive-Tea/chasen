import assert from 'node:assert/strict';
import { graph } from '../src/graph.js';
import { list } from '../src/list.js';
// Minimal DOM: parent with ordered children, nextSibling, remove, fragments.
const mkParent = () => {
  const p = { kids: [], ops: 0 };
  const detach = (el) => { const i = p.kids.indexOf(el); if (i >= 0) p.kids.splice(i, 1); };
  p.ownerDocument = { createDocumentFragment: () => ({ frag: true, items: [], append(el) { this.items.push(el); } }) };
  p.append = (x) => { const els = x.frag ? x.items : [x]; for (const e of els) { detach(e); p.kids.push(e); } };
  p.insertBefore = (x, anchor) => { p.ops++; const els = x.frag ? x.items : [x]; for (const e of els) detach(e); const i = anchor ? p.kids.indexOf(anchor) : p.kids.length; p.kids.splice(i, 0, ...els); };
  Object.defineProperty(p, 'textContent', { set() { p.kids = []; } });
  return p;
};
const p = mkParent();
const g = graph({ sel: { value: 0, on: 'client' } });
const el = (k) => { const e = { k, remove() { const i = p.kids.indexOf(e); if (i >= 0) p.kids.splice(i, 1); } };
  Object.defineProperty(e, 'nextSibling', { get: () => p.kids[p.kids.indexOf(e) + 1] ?? null }); return e; };
const L = list(g, p, { key: (x) => x, needs: ['sel'], fields: { c: { needs: ['sel'], run: (r, v) => v.sel === r.key } }, mount: (r) => el(r.key) });
let seed = 42; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
let next = 1, cur = [];
for (let step = 0; step < 3000; step++) {
  let a = cur.slice();
  switch (rnd(8)) {
    case 0: a = Array.from({ length: rnd(30) }, () => next++); break;                  // replace
    case 1: a.push(...Array.from({ length: rnd(5) + 1 }, () => next++)); break;       // append
    case 2: a.unshift(...Array.from({ length: rnd(5) + 1 }, () => next++)); break;    // prepend
    case 3: if (a.length > 1) { const i = rnd(a.length), j = rnd(a.length); [a[i], a[j]] = [a[j], a[i]]; } break; // swap
    case 4: if (a.length) a.splice(rnd(a.length), rnd(4) + 1); break;                 // remove
    case 5: a.reverse(); break;
    case 6: for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } break; // shuffle
    case 7: a.splice(rnd(a.length + 1), 0, ...Array.from({ length: rnd(4) + 1 }, () => next++)); break; // insert middle
  }
  L.set(a);
  assert.deepEqual(p.kids.map((e) => e.k), a, 'step ' + step);
  for (const k of a) assert.equal(L.get(k).el.k, k);
  cur = a;
}
// A swap of rows 1 and 998 in 1000 costs 2 DOM moves.
L.set(Array.from({ length: 1000 }, (_, i) => i + 100000));
const s = Array.from({ length: 1000 }, (_, i) => i + 100000); [s[1], s[998]] = [s[998], s[1]];
p.ops = 0; L.set(s);
assert.deepEqual(p.kids.map((e) => e.k), s);
assert.equal(p.ops, 2);
assert.throws(() => L.set([1, 1]), /duplicate/);
console.log('fuzz ok');
