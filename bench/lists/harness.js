// js-framework-benchmark-style ops, run in sequence on one mount. The DOM is checked after every op.
let nextId = 1;
const build = (n) => Array.from({ length: n }, () => { const id = nextId++; return { id, label: 'item ' + id }; });
export async function run(fw, { runs = 10, warmup = 3 }) {
  const t = {};
  const time = (name, keep, fn, check) => {
    const s = performance.now(); fn(); document.body.offsetHeight; const ms = performance.now() - s;
    const err = check(); if (err) throw new Error(name + ': ' + err);
    if (keep) (t[name] ??= []).push(ms);
  };
  for (let r = 0; r < runs + warmup; r++) {
    const c = document.createElement('div'); document.body.append(c);
    const keep = r >= warmup, rows = c.children, label = (i) => rows[i].children[1].textContent, id = (i) => rows[i].firstChild.textContent;
    fw.mount(c);
    let d = build(1000);
    time('create1k', keep, () => fw.run(d), () => rows.length !== 1000 ? rows.length : id(0) !== String(d[0].id) && 'id ' + id(0));
    d = build(1000);
    time('replace1k', keep, () => fw.run(d), () => rows.length !== 1000 ? rows.length : id(0) !== String(d[0].id) && 'id ' + id(0));
    time('update10', keep, () => fw.update10(), () => !label(990).endsWith(' !!!') ? label(990) : label(991).endsWith('!') && 'row 991 changed');
    time('select', keep, () => fw.select(d[5].id), () => c.querySelectorAll('.danger').length !== 1 ? 'count' : rows[5].className !== 'row danger' && 'wrong row');
    const a = id(1), b = id(998);
    time('swap', keep, () => fw.swap(), () => (id(1) !== b || id(998) !== a) && `${id(1)} ${id(998)}`);
    const gone = id(500);
    time('remove', keep, () => fw.remove(500), () => rows.length !== 999 ? rows.length : id(500) === gone && 'not removed');
    time('clear1k', keep, () => fw.clear(), () => rows.length && rows.length);
    d = build(10000);
    time('create10k', keep, () => fw.run(d), () => rows.length !== 10000 && rows.length);
    time('append1k', keep, () => fw.append(build(1000)), () => rows.length !== 11000 && rows.length);
    time('clear11k', keep, () => fw.clear(), () => rows.length && rows.length);
    fw.destroy(); c.remove();
  }
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return +s[s.length >> 1].toFixed(2); };
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, med(v)]));
}
