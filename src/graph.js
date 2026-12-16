// Chasen: the UI as a dependency graph (needs / provides), no virtual DOM.
// A node is a source ({ value, on }) or derived ({ needs, run }). Nodes can be added and removed at runtime,
// and every add goes through the same checks as boot: missing provider, cycle.


// init present => client mode: resume from server values, never compute server-placed nodes.
export function graph(initialDefs, init) {
  // Maps, not objects: rows come and go, and delete on a 20k-key object is slow.
  const defs = new Map(), where = new Map(), index = new Map(), dependents = new Map(), why = new Map(), listeners = new Map();
  const values = { ...(init ?? {}) };
  let next = 0, runs = 0;
  const watchers = []; // dev tools: called with every set's changed nodes
  const needsOf = (n) => defs.get(n).needs ?? [];
  const compute = (n) => {
    const d = defs.get(n);
    values[n] = d.run ? d.run(values) : d.value; // ponytail: run reads shared values; a dev check that it reads only its needs is future work
    if (d.run) runs++;
  };

  // New nodes may only need existing nodes or nodes in the same batch, so appending the batch in its own
  // topological order keeps the global order valid: index only grows, nothing is re-sorted.
  function add(batch, phase = 'add') {
    const names = Object.keys(batch);
    for (const n of names) {
      if (defs.has(n)) throw new Error(`${phase}: "${n}" already exists`);
      for (const d of batch[n].needs ?? [])
        if (!defs.has(d) && !(d in batch)) throw new Error(`${phase}: "${n}" needs "${d}" but nothing provides it`);
    }
    const order = [], mark = {}, path = [];
    const visit = (n) => {
      if (mark[n] === 2) return;
      if (mark[n] === 1) throw new Error(`${phase}: cycle ${[...path, n].join(' -> ')}`);
      mark[n] = 1; path.push(n);
      for (const d of batch[n].needs ?? []) if (d in batch) visit(d);
      mark[n] = 2; path.pop();
      order.push(n);
    };
    names.forEach(visit);
    for (const n of order) {
      defs.set(n, batch[n]);
      index.set(n, next++);
      dependents.set(n, new Set());
      for (const d of needsOf(n)) dependents.get(d).add(n);
      // Placement is derived from the graph: anything downstream of client state is client.
      where.set(n, batch[n].on ?? (needsOf(n).some((d) => where.get(d) === 'client') ? 'client' : 'server'));
      if (!(n in values) && (!init || where.get(n) === 'client')) compute(n);
    }
    return order;
  }

  // Removing a node something else still needs is refused, same rule as boot.
  function remove(names) {
    const gone = new Set(names);
    for (const n of gone) {
      if (!defs.has(n)) throw new Error(`remove: "${n}" does not exist`);
      for (const dep of dependents.get(n)) if (!gone.has(dep)) throw new Error(`remove: "${dep}" still needs "${n}"`);
    }
    for (const n of gone) {
      for (const d of needsOf(n)) dependents.get(d)?.delete(n);
      defs.delete(n); where.delete(n); index.delete(n); dependents.delete(n);
      why.delete(n); listeners.delete(n);
      delete values[n]; // ponytail: values stays a plain object because run(values) reads it by name
    }
  }

  function set(patch) {
    const changed = new Set();
    for (const [k, v] of Object.entries(patch)) {
      if (!defs.has(k) || defs.get(k).run) throw new Error(`set: "${k}" is not a source`);
      if (where.get(k) !== 'client') throw new Error(`set: "${k}" is server state; change it on the server`);
      if (!Object.is(values[k], v)) { values[k] = v; changed.add(k); why.set(k, []); }
    }
    // Only nodes reachable from what changed, run once each in topological order (no glitches).
    const seen = new Set(), queue = [...changed];
    for (const q of queue) for (const n of dependents.get(q)) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    for (const n of [...seen].sort((a, b) => index.get(a) - index.get(b))) {
      const because = needsOf(n).filter((d) => changed.has(d));
      if (!because.length) continue;
      const prev = values[n];
      compute(n);
      if (!Object.is(prev, values[n])) { changed.add(n); why.set(n, because); } // equal result => prune downstream
    }
    for (const n of changed) for (const fn of listeners.get(n) ?? []) fn(values[n]);
    const out = [...changed];
    for (const w of watchers) w(out);
    return out;
  }

  add(initialDefs, 'boot');

  // "Why did this update?" answered from the graph, not from a profiler.
  const explain = (n) => (why.get(n)?.length ? `${n} <- (${why.get(n).map(explain).join(', ')})` : n);
  const ordered = () => [...defs.keys()].sort((a, b) => index.get(a) - index.get(b));
  const clientNodes = () => ordered().filter((n) => where.get(n) === 'client' && !defs.get(n).internal); // internal: list nodes, rebuilt on the client
  // Internal client nodes (lists, hole expressions) are rebuilt on the client but still need their server inputs.
  const boundary = () => [...new Set(ordered().filter((n) => where.get(n) === 'client').flatMap(needsOf).filter((d) => where.get(d) === 'server'))];

  return {
    values, where: (n) => where.get(n), has: (n) => defs.has(n), resumed: !!init, explain, set, add, remove,
    get runs() { return runs; },
    watch: (fn) => watchers.push(fn),
    // The graph as data (same shape idea as Green Tea's graph view): for diagrams and the inspector.
    view: () => ({
      nodes: ordered().map((n) => ({ name: n, kind: defs.get(n).run ? 'derived' : 'source', where: where.get(n), needs: needsOf(n), internal: !!defs.get(n).internal })),
      boundary: boundary(),
    }),
    on(n, fn) { const l = listeners.get(n); l ? l.push(fn) : listeners.set(n, [fn]); },
    // What the browser receives: values for client nodes + the server values they read. Nothing else.
    payload: () => Object.fromEntries([...boundary(), ...clientNodes()].map((n) => [n, values[n]])),
    report: () => {
      const c = clientNodes();
      return { server: ordered().filter((n) => where.get(n) === 'server'), client: c, shipsCode: c.filter((n) => defs.get(n).run), boundary: boundary() };
    },
  };
}
