# Chasen

The UI as a dependency graph. Each piece of state or view declares what it **needs**; the graph is checked before anything
renders (a missing provider or a cycle is an error, not an `undefined` in production), updates run once per node in
topological order, and what depends only on server data stays on the server: plain HTML, no payload, no hydration.

No virtual DOM. Zero runtime dependencies. Early: an experiment, not a release.

Chasen follows the philosophy of [Green Tea](https://green-tea.expressive-tea.io), whose HTTP API is a dependency graph.
The chasen is the bamboo whisk used to prepare matcha.

```js
import { graph, list } from '@expressive-tea/chasen';

const g = graph({
  user:     { value: { name: 'Ana' } },                       // server source
  greeting: { needs: ['user'], run: (v) => 'Hola, ' + v.user.name },
  selected: { value: 0, on: 'client' },                       // client state
});

const rows = list(g, document.getElementById('list'), {
  key: (it) => it.id,
  needs: ['selected'],                                         // the list is one node in the graph
  fields: {                                                    // the row's subgraph, checked once
    label: { value: (it) => it.label },
    cls:   { needs: ['selected'], run: (r, v) => (v.selected === r.key ? 'row danger' : 'row') },
  },
  view: '<div class={cls}><span>{key}</span><b on:click={pick}>{label}</b></div>',  // compiled once
  actions: { pick: (r) => ({ selected: r.key }) },             // a patch, applied through the graph
});

rows.set(items);                                               // or rows.ssr(items) on the server, rows.hydrate(items) on the client
g.set({ selected: 3 });                                        // only the rows' cls fields rerun
g.explain('greeting');                                         // why something updated, from the graph
```

## Develop

```sh
npm install
npm test               # graph, list and a 3000-step randomized list diff check
npm run bench:jfb      # js-framework-benchmark-style ops vs Solid 2, Svelte 5, React 19 (headless Chromium)
npm run bench:ssr      # SSR + hydration of the same page: chasen, Solid, Svelte, React, Next RSC (build bench/rsc first)
```

Benchmarks need Playwright's Chromium (`npx playwright install chromium`).

## License

MIT
