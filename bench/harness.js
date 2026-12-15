// Runs in the page. Same ops for every framework; checks the DOM after each op so no one benchmarks a no-op.
export async function run(fw, { n = 1000, depth = 1000, runs = 15, warmup = 3, reps = 10 }) {
  const t = { create: [], update10: [], select: [], bump: [] };
  const time = (fn) => { const s = performance.now(); fn(); document.body.offsetHeight; return performance.now() - s; };
  const text = (c) => c.innerText;
  for (let r = 0; r < runs + warmup; r++) {
    const c = document.createElement('div'); document.body.append(c);
    const keep = r >= warmup;
    const tc = time(() => fw.create(c, n, depth));
    const rows = () => c.querySelectorAll('div > span:first-child');
    if (!rows()[0].textContent.startsWith('ROW 0 R0')) throw new Error('create: bad DOM ' + rows()[0].textContent);
    if (c.querySelector('p').textContent !== String(depth)) throw new Error('create: chain');
    if (keep) t.create.push(tc);
    for (let k = 1; k <= reps; k++) {
      const a = time(() => fw.update10(n, k));
      if (rows()[n - 10].textContent !== `ROW ${n - 10} R${k}`) throw new Error('update10 not applied: ' + rows()[n - 10].textContent);
      const i = (k * 37) % n;
      const b = time(() => fw.select(i));
      const marks = [...c.querySelectorAll('div > span:last-child')].filter((s) => s.textContent === '*');
      if (marks.length !== 1) throw new Error('select: ' + marks.length + ' marked');
      const d = time(() => fw.bump(k));
      if (c.querySelector('p').textContent !== String(k + depth)) throw new Error('bump: ' + c.querySelector('p').textContent);
      if (keep) { t.update10.push(a); t.select.push(b); t.bump.push(d); }
    }
    fw.destroy(); c.remove();
  }
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return +s[s.length >> 1].toFixed(3); };
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, med(v)]));
}
