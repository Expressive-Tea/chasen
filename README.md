# Chasen

The UI as a dependency graph. Each piece of state or view declares what it **needs**; the graph is checked before anything
renders (a missing provider or a cycle is an error, not an `undefined` in production), updates run once per node in
topological order, and what depends only on server data stays on the server: plain HTML, no payload, no hydration.

No virtual DOM. Zero runtime dependencies. Early: an experiment, not a release.

Chasen follows the philosophy of [Green Tea](https://green-tea.expressive-tea.io), whose HTTP API is a dependency graph.
The chasen is the bamboo whisk used to prepare matcha.

```js
import { graph, page } from '@expressive-tea/chasen';

const g = graph({
  user:     { value: { name: 'Ana' } },                          // server source
  title:    { needs: ['user'], run: (v) => 'Hola, ' + v.user.name },
  rows:     { value: [], on: 'client' },                          // client state
  selected: { value: 0, on: 'client' },
  open:     { value: false, on: 'client' },
});

// {title} depends only on server data: it renders as plain HTML and is never bound on the client.
const app = page(g, document.getElementById('app'), {
  view: `<main>
    <h1>{title}</h1>
    <button on:click={toggle}>details</button>
    <p if={open}>Selected: <b>{selected}</b></p>
    <div each={rows}></div>
  </main>`,
  actions: { toggle: (e, v) => ({ open: !v.open }) },             // a patch, applied through the graph
  lists: {
    rows: {
      items: 'rows', key: (it) => it.id, needs: ['selected'],     // the row's subgraph, checked once
      fields: { label: { value: (it) => it.label } },
      // An expression hole is a derived node (here a row field), named by its source text.
      view: `<div class={selected == key ? 'on'}><b on:click={pick}>{label}</b></div>`,
      actions: { pick: (e, v, row) => ({ selected: row.key }) },  // same shape as page actions, plus the row
    },
  },
});

app.mount();            // or app.ssr() on the server and app.hydrate() on the client
g.explain('title');     // why something updated, from the graph
```

## Develop

```sh
npm install
npm test               # graph, list, compiler, page and a 3000-step randomized list diff check
npm run test:browser   # page() in real Chromium (hydrate, mount) and the full TodoMVC spec
npm run example        # http://localhost:5173/examples/todomvc/ (no build step)
npm run bench:jfb      # js-framework-benchmark-style ops vs Solid 2, Svelte 5, React 19 (headless Chromium)
npm run bench:ssr      # SSR + hydration of the same page: chasen, Solid, Svelte, React, Next RSC (build bench/rsc first)
```

Benchmarks need Playwright's Chromium (`npx playwright install chromium`).

## License

MIT
