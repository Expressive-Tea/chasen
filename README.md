# Chasen

The UI as a dependency graph. Each piece of state or view declares what it **needs**; the graph is checked before anything
renders (a missing provider or a cycle is an error, not an `undefined` in production), updates run once per node in
topological order, and what depends only on server data stays on the server: plain HTML, no payload, no hydration.

No virtual DOM. Zero runtime dependencies.

> **Experimental.** Any 0.x release can change the API, so pin the exact version. There are no TypeScript types yet.

```sh
npm install --save-exact @expressive-tea/chasen
```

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
    <button onclick={toggle}>details</button>
    <p @if={open}>Selected: <b>{selected}</b></p>
    <div @each={rows}></div>
  </main>`,
  actions: { toggle: (v) => ({ open: !v.open }) },             // a patch, applied through the graph
  lists: {
    rows: {
      items: 'rows', key: (it) => it.id, needs: ['selected'],     // the row's subgraph, checked once
      fields: { label: { value: (it) => it.label } },
      // An expression hole is a derived node (here a row field), named by its source text.
      view: `<div class={selected == key ? 'on'}><b onclick={pick}>{label}</b></div>`,
      actions: { pick: (v, e, row) => ({ selected: row.key }) },  // same shape as page actions, plus the row
    },
  },
});

app.mount();            // or app.ssr() on the server and app.hydrate() on the client
g.explain('title');     // why something updated, from the graph
```

## How it works

- **Nodes.** A node is a source (`{ value, on }`) or derived (`{ needs, run }`). `run` receives the values it needs.
- **Checked up front.** `graph()` refuses a missing provider, a cycle or a duplicate name when it boots, and so does every
  later `g.add()`. `g.remove()` refuses to drop a node that something still needs. A page checks every hole, event and
  list against the graph when it is created, so a typo fails at startup (or at build time with the Vite plugin).
- **Updates.** `g.set(patch)` changes client sources. Only the nodes reachable from the change are recomputed, each one
  once, in topological order. A derived node that returns an equal value stops propagation there. `g.explain(name)`
  says which change caused an update.
- **Placement.** Sources are server state unless they have `on: 'client'`. Anything downstream of client state is client;
  everything else is server. Server holes render as plain HTML and are never bound, walked or recomputed in the browser.
- **SSR and resume.** The browser receives only the client nodes and the server values they read (`g.payload()`):

  ```js
  // server
  const g = graph(defs(data));
  const html = page(g, null, view).ssr();     // send html + JSON.stringify(g.payload())
  // browser
  const g = graph(defs(), window.__DATA__);   // resumed: server nodes are never computed here
  page(g, document.getElementById('app'), view).hydrate();
  ```

- **Lists.** Each row is a small subgraph (its fields plus the outer nodes it `needs`), validated once for the whole list.
  Rows are keyed; the diff moves the fewest rows (longest increasing subsequence).
- **No virtual DOM.** The template is compiled once into DOM operations; each hole is bound to its node and only the
  holes whose node changed are touched.

### Graph API

| Call | Does |
| --- | --- |
| `graph(defs, payload?)` | Builds and checks the graph. With a payload it resumes on the client. |
| `g.values` | Current values by node name. |
| `g.set(patch)` | Changes client sources and propagates. Server sources throw. |
| `g.add(defs)` / `g.remove(names)` | Changes the graph at runtime, with the same checks as boot. |
| `g.on(name, fn)` / `g.watch(fn)` | Listen to one node / to every update (receives the changed names). |
| `g.explain(name)` | Why a node last changed. |
| `g.where(name)` | `'server'` or `'client'`. |
| `g.payload()` / `g.report()` / `g.view()` | What ships to the browser / a placement summary / the graph as data. |
| `page(g, root, cfg)` | Returns `{ ssr(), mount(), hydrate() }`. `cfg` is `{ view, actions, lists }` or a component. |

### Template syntax

| Write | Means |
| --- | --- |
| `{name}`, `{a.b}` | Text or attribute bound to a node (or a path into it). |
| `{done ? 'completed'}` | An expression: names, paths, literals, `! == != && \|\| ( ) ?:`. A missing `: b` gives `null`. Each expression is a derived node named by its text. |
| `class={x}` with `false`/`null` | The attribute is omitted. `checked`, `value`, `selected` and `indeterminate` are set as live properties. |
| `onclick={save}` | Calls the action `save(values, event[, row])`; it returns a patch for `g.set`. A quoted `onclick="..."` stays plain HTML. |
| `@if={x}` / `@else` | Conditional element; `@else` must follow an `@if` sibling. |
| `@each={rows}` `@key="id"` `@as="todo"` | Keyed list. |
| `@focus={editing}` | Focuses the element when the value turns true. |
| `<Card>…</Card>`, `<slot>` | Component with slotted content (read in the caller's scope). |

Old spellings (`if=`, `each=`, `on:click=`) fail with a hint to the new one.

### See the graph

```js
import { inspect, toMermaid, toDOT } from '@expressive-tea/chasen/viz'; // dev tooling, not part of the runtime
inspect(g);                  // floating panel: server/client nodes, the boundary, and what each click touched and why
toMermaid(g.view());         // or toDOT(g.view()) for docs and reviews
```

### Components

A familiar shape over the same graph: `props` are wires to nodes, `state` is client sources, `derived` are derived
nodes whose needs are read from the destructured parameter, `actions` return a patch.

```js
import { component } from '@expressive-tea/chasen';

export const TodoItem = component({
  props: ['todo', 'todos'],                 // in <TodoItem @each={...}>, the first prop receives the item
  state: { editing: false },
  derived: { cls: ({ editing, todo }) => (editing ? 'editing' : todo.done ? 'completed' : '') },
  actions: {
    edit: () => ({ editing: true }),
    destroy: ({ todo, todos }) => ({ todos: todos.filter((t) => t.id !== todo.id) }), // writes the wired source
  },
  view: `<li class={cls}><label ondblclick={edit}>{todo.title}</label>
         <button class="destroy" onclick={destroy}></button></li>`,
});
// <ul><TodoItem @each={visible} todos={todos} /></ul>      a list whose rows are the component
// <Footer todos={todos} filter={filter} @if={todos.length} />   used once: inlined, its nodes are footer.*
// <Card title={t}><p>{body}</p></Card>                       content goes where Card's view has <slot>
```

The same component as an `.html` file, with the Vite plugin (`import chasen from '@expressive-tea/chasen/vite'`).
`@` lines declare the data, the `<script>` holds behaviour (function exports are actions), then the markup:

```html
@props todo, todos
@state editing = false
@derive cls = editing ? 'editing' : todo.done ? 'completed'

<script>
  export const edit = () => ({ editing: true });
  export const destroy = ({ todo, todos }) => ({ todos: todos.filter((t) => t.id !== todo.id) });
</script>

<li class={cls}>
  <label ondblclick={edit}>{todo.title}</label>
  <button class="destroy" onclick={destroy}></button>
</li>
```

The plugin reads all of it without running the script, so the build checks every name, event and child prop:
`TodoItem.html:29:29: <TodoItem>: {destory} names no action (actions: toggle, destroy, edit, keys, save)`.

Template syntax: `{expr}` holes, `onclick={action}` events, and directives `@if`, `@else`, `@each`, `@key`, `@as`, `@focus`.
See `examples/todomvc` (strings, no build) and `examples/todomvc-html` (`.html` files, Vite).

## Working on Chasen

### Requirements

- Node.js 22.12 or newer (CI uses 22).
- Chromium from Playwright for the browser tests and benchmarks: `npx playwright install chromium`.

### Layout

```
src/graph.js       the graph: checks, propagation, placement, payload, explain, view
src/compile.js     template parser and compiler (holes, expressions, events, @ directives), SSR and DOM output
src/list.js        keyed lists: one row subgraph per item, LIS diff
src/page.js        page(): binds a compiled template to a graph (ssr, mount, hydrate, delegated events)
src/component.js   component(): props, state, derived, actions, slots, components in rows (loaded only when used)
src/vite.js        Vite plugin for .html components (@ format), with build-time checks
src/viz.js         dev tooling: inspector panel, Mermaid and DOT output (not part of the runtime)
src/index.js       public entry: graph, list, page, component, compile
test/              node:test suites (*.test.mjs) and Playwright browser checks (*.browser.mjs)
examples/          TodoMVC as string components (no build) and as .html components (Vite)
bench/             benchmarks against Solid 2, Svelte 5, React 19 and Next RSC
.specs/results.md  benchmark results and design notes, step by step
```

### Commands

```sh
npm install
npm test               # graph, list, compiler, components, page, README example, 3000-step randomized list diff
npm run test:browser   # page() in real Chromium (hydrate, mount), components and the full TodoMVC spec, both variants
npm run example        # http://localhost:5173/examples/todomvc/ (no build step)
npm run build:example  # examples/todomvc-html with Vite (.html components)
# add ?inspect to either example's URL for the live graph inspector
npm run bench:jfb      # js-framework-benchmark-style ops vs Solid 2, Svelte 5, React 19 (headless Chromium)
npm run bench:lists    # list operations, chasen vs the same frameworks
npm run bench:static   # static page render
npm run bench:ssr      # SSR + hydration: chasen, Solid, Svelte, React, Next RSC (build bench/rsc first)
```

### Rules for changes

1. **Zero runtime dependencies.** `src/` imports nothing outside itself. Frameworks used by benchmarks, Vite and
   Playwright are `devDependencies` only.
2. **Tests first.** Run `npm test` and `npm run test:browser` before every commit. A change to `src/list.js` must keep
   the randomized diff check (`test/list-fuzz.test.mjs`) passing. The first `js` block of this README is a test too.
3. **Measure performance changes.** Run the matching `npm run bench:*` before and after, and record the numbers in
   `.specs/results.md` with what was and was not covered.
4. **Errors are part of the API.** A new check must name the node, file, line and column when it can, and get a test.
5. **Size matters.** A feature that a page does not use must not ship to it (see how `component.js` is tree-shaken).
6. **Commits.** English, conventional prefixes (`feat:`, `fix:`, `docs:`, `ci:`), signed off with `git commit -s`.
   Work on a branch and open a pull request against `main`.
7. **Security.** CI gates on `npm audit --omit=dev` (what ships to users); the full `npm audit` only reports.
   Fix advisories in their own commit.

### CI

`.github/workflows/ci.yml` runs on every push to `main` and every pull request: `npm ci`, the audit gate,
`npm test`, then the browser tests in Chromium.

### Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) (pull requests, DCO sign-off, checklist), the
[Code of Conduct](./CODE_OF_CONDUCT.md), [ACCESSIBILITY.md](./ACCESSIBILITY.md) (what Chasen does for accessibility
and how to report a problem) and, for vulnerabilities, [SECURITY.md](./SECURITY.md).

## License

MIT
