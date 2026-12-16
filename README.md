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
  actions: { toggle: (v) => ({ open: !v.open }) },             // a patch, applied through the graph
  lists: {
    rows: {
      items: 'rows', key: (it) => it.id, needs: ['selected'],     // the row's subgraph, checked once
      fields: { label: { value: (it) => it.label } },
      // An expression hole is a derived node (here a row field), named by its source text.
      view: `<div class={selected == key ? 'on'}><b on:click={pick}>{label}</b></div>`,
      actions: { pick: (v, e, row) => ({ selected: row.key }) },  // same shape as page actions, plus the row
    },
  },
});

app.mount();            // or app.ssr() on the server and app.hydrate() on the client
g.explain('title');     // why something updated, from the graph
```

### Components

A familiar shape over the same graph: `props` are wires to nodes, `state` is client sources, `derived` are derived
nodes whose needs are read from the destructured parameter, `actions` return a patch.

```js
import { component } from '@expressive-tea/chasen';

export const TodoItem = component({
  props: ['todo', 'todos'],                 // in <TodoItem each={...}>, the first prop receives the item
  state: { editing: false },
  derived: { cls: ({ editing, todo }) => (editing ? 'editing' : todo.done ? 'completed' : '') },
  actions: {
    edit: () => ({ editing: true }),
    destroy: ({ todo, todos }) => ({ todos: todos.filter((t) => t.id !== todo.id) }), // writes the wired source
  },
  view: `<li class={cls}><label on:dblclick={edit}>{todo.title}</label>
         <button class="destroy" on:click={destroy}></button></li>`,
});
// <ul><TodoItem each={visible} todos={todos} /></ul>      a list whose rows are the component
// <Footer todos={todos} filter={filter} if={todos.length} />   used once: inlined, its nodes are footer.*
// <Card title={t}><p>{body}</p></Card>                       content goes where Card's view has <slot>
```

The same component as an `.html` file, with the Vite plugin (`import chasen from '@expressive-tea/chasen/vite'`):

```html
<script type="module">
  export default { props: ['todo', 'todos'], state: { editing: false }, actions: { /* … */ } };
</script>

<li class={editing ? 'editing' : todo.done ? 'completed' : ''}>…</li>
```

Errors point at the template: `TodoItem.html:9:24: <TodoItem>: {tittle} reads "tittle", which is not a prop, state or derived`.
See `examples/todomvc` (strings, no build) and `examples/todomvc-html` (`.html` files, Vite).

## Develop

```sh
npm install
npm test               # graph, list, compiler, page and a 3000-step randomized list diff check
npm run test:browser   # page() in real Chromium (hydrate, mount) and the full TodoMVC spec
npm run example        # http://localhost:5173/examples/todomvc/ (no build step)
npm run build:example  # examples/todomvc-html with Vite (.html components)
npm run bench:jfb      # js-framework-benchmark-style ops vs Solid 2, Svelte 5, React 19 (headless Chromium)
npm run bench:ssr      # SSR + hydration of the same page: chasen, Solid, Svelte, React, Next RSC (build bench/rsc first)
```

Benchmarks need Playwright's Chromium (`npx playwright install chromium`).

## License

MIT
