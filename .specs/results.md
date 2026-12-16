# Chasen — results and design notes

Started 2026-12-14 as a spike in the Green Tea container (`.workspace/spike/dag-ui`), moved here 2026-12-15.
Paths below are relative to `core/`: runtime in `src/`, tests in `test/`.

UI as a dependency graph (Green Tea's needs/provides model). No runtime deps. Run: `npm test`.

## What it proves (all in test.mjs)

1. **Boot-time errors**: a missing need or a cycle fails before anything renders.
2. **Placement derived from the graph**: nodes downstream of client state are client; the rest stay on the server. No `"use client"`.
3. **Payload = boundary only**: server-only data (`user`, `prices`, `greeting`) never reaches the browser; only `price` crosses.
4. **Resume, not hydrate-by-rerun**: client starts with 0 computations.
5. **Glitch-free updates**: one topological pass; a diamond node runs once and never sees mixed inputs.
6. **Equal result prunes downstream**; setting the same value runs nothing.
7. **`explain(node)`**: why something updated, as a chain from the graph.
8. **Server state is read-only on the client** (`set` on it throws).

## Different from React / Svelte / Solid

- React: VDOM diff of a subtree. Svelte 5 / Solid: signals, deps discovered at runtime. Here: deps declared, checked and ordered before render.
- Server/client split is computed, not annotated (React RSC) and not manual (Qwik `$`).

## Benchmark (2026-12-14) — `npm run bench -- '{"n":10000,"depth":1000,"runs":10}'`

Headless Chromium (Playwright 1.66), one Mac, median ms of script + forced layout (no paint). Versions: solid-js 2.0.5, svelte 5.61.0, react 19.3.1.
Ops: `create` N rows + a chain of `depth` derived nodes; `update10` relabel every 10th row (batched);
`select` one global source fanned out to N derived nodes; `bump` head of the chain. The harness checks the DOM after every op.

| n=10000, depth=1000 | create | update10 | select | bump | bundle kb* |
|---|---|---|---|---|---|
| chasen (after fix) | 50 | 4.0 | 2.2 | 1.3 | 4.5 |
| chasen (first cut) | 49 | 5.0 | 3.0 | 2.0 | 4.4 |
| Solid 2 | 33 | 3.6 | 1.9 | 1.1 | 27 |
| Svelte 5 | 37 | 4.5 | 2.7 | 1.5 | 53 |
| React 19 | 32 | 4.7 | 2.5 | 2.3 | 220 |

\* minified bundle including the shared harness. Two runs agreed within ~5%.
Depth 5000: chasen bump 0.9 vs Solid 0.4; **Svelte 5 overflowed the stack** (recursive derived chain).

Reading:
- Updates: within ~10-20% of Solid, ahead of Svelte 5 and React. The fix that got there: walk only dependents of what changed, and `run(values)` instead of building an input object per call.
- Create: ~50% slower than everyone. Cost is the runtime boot (validation + topo sort over 31k string keys). A compiler would move that to build time; not done.
- Bundle: smallest by far, but the spike has no templates/lists, so the gap is not a fair claim yet.

Not measured: paint, memory, lists (add/remove/swap — the spike has no dynamic nodes), Solid/Svelte with their real compiled templates
(here all three use the same hand-built DOM + effects), SSR/resume time, payload size.

## Dynamic nodes and lists (2026-12-14)

- `g.add(batch)` / `g.remove(names)`: same checks as boot (missing need, cycle, duplicate) and remove refuses while
  something still needs the node. New nodes only need existing or same-batch nodes, so they append to the topological
  order with no re-sort.
- `list.js`: keyed list; each item is a small subgraph. DOM moves keep the LIS of old positions (a swap moves 2 rows).

### js-framework-benchmark-style ops — `node bench/lists/run.mjs`

Real paths for the others: Solid 2 JSX compiled with babel-preset-solid 2.0.0-rc.2, a compiled Svelte 5 component with keyed `{#each}`,
React 19 with keys + memo. Same row DOM for all. Ops run in sequence on one mount (jfb runs each op on a fresh page). Median ms, script + forced layout, no paint. Two runs agreed within ~5%.

| | create1k | replace1k | update10 | select | swap | remove | clear1k | create10k | append1k | clear11k | kb* |
|---|---|---|---|---|---|---|---|---|---|---|---|
| chasen | 7.0 | 7.3 | 0.4 | 0.2 | 0.3 | 0.3 | 0.7 | 73 | 10.9 | 9.3 | 4.7 |
| Solid 2 | 3.7 | 4.1 | 0.4 | 0.1 | 0.2 | 0.1 | 0.4 | 37 | 5.7 | 4.8 | 39 |
| Svelte 5 | 4.0 | 4.6 | 0.4 | 0.2 | 0.3 | 0.2 | 0.5 | 42 | 7.4 | 8.0 | 66 |
| React 19 | 4.6 | 5.7 | 0.5 | 0.1 | 4.2 | 0.3 | 0.9 | 134 | 7.6 | 9.3 | 218 |

\* minified framework + adapter, no harness.

Reading: updates, select, swap and remove are on par. **Creating and clearing rows is ~2x Solid.**
Profile of create10k (`node bench/lists/prof.mjs`): ~25 ms layout (same for everyone), ~45 ms our JS vs ~11 ms Solid JS:
graph add 6.5, per-row mount 21.6 (string node names: `'l' + id` concatenated and hashed several times per row), list bookkeeping ~17.
Switching the graph's internal tables from objects to Maps changed nothing measurable.

**Diagnosis:** per-item named nodes are the wrong unit. Every row pays the boot checks and string-keyed bookkeeping.

## Item scope (2026-12-14) — done, replaces per-item named nodes

`list(g, parent, { key, needs, fields, mount, render })`: the row's subgraph (`fields`) is validated once when the list is
created (outer needs exist, field needs provided, no cycles), like a route's subgraph at boot. Each row is a plain object, no names,
no per-row checks. The list is **one node** in the graph that needs the outer nodes (`selected`), so removing `selected` while the
list exists is refused. Outer change → one pass over rows rerunning only the fields that read it (plans cached per change set).
Fast paths: fresh/clear/full replace (one fragment) and append (old rows untouched).

| | create1k | replace1k | update10 | select | swap | remove | clear1k | create10k | append1k | clear11k | kb |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **chasen (item scope)** | **3.4** | **3.9** | 0.4 | 0.1 | 0.4 | 0.3 | **0.3** | **34** | 5.2 | **3.8** | **6.1** |
| chasen (named nodes) | 7.0 | 7.3 | 0.4 | 0.2 | 0.3 | 0.3 | 0.7 | 73 | 10.9 | 9.3 | 4.7 |
| Solid 2 | 3.6 | 4.0 | 0.4 | 0.1 | 0.2 | 0.1 | 0.4 | 36 | 5.4 | 4.5 | 39 |
| Svelte 5 | 4.0 | 4.5 | 0.4 | 0.1 | 0.3 | 0.2 | 0.5 | 42 | 7.3 | 7.8 | 66 |
| React 19 | 4.7 | 5.8 | 0.5 | 0.1 | 4.2 | 0.3 | 0.9 | 133 | 7.6 | 9.4 | 218 |

Two runs agreed within ~5%. Reading: on par with Solid 2 everywhere; slightly ahead on create/clear, slightly behind on swap/remove
(0.1–0.2 ms, near timer resolution). Ahead of Svelte 5 and React 19 on most ops. Bundle ~6 kb vs 39/66/218.

Lost with item scope (to decide): row fields have no `explain()`, no server/client placement per field (rows are client),
and a field whose value didn't change still reruns its dependents within the row.

## Matching Solid on swap/remove (2026-12-14)

`list.set` now trims the common prefix/suffix and swaps crossed ends directly (udomdiff-style) before falling back to LIS on the
middle; pure insert/remove in the middle skip the diff. `test-list-fuzz.mjs`: 3000 random ops (replace, append, prepend, swap,
remove, reverse, shuffle, insert) checked against the expected order; swap of rows 1/998 = 2 DOM moves.

## jfb-style run (2026-12-14) — `node bench/lists/jfb.mjs '{"runs":15}'`

Each measurement on a **fresh page**, 5 warmup iterations, timed from op start **until after paint** (rAF + task; headless
Chromium with vsync/frame-rate limit off). Median of 15.

| ms | create1k | replace1k | update10 | select | swap | remove | create10k | append1k | clear1k |
|---|---|---|---|---|---|---|---|---|---|
| **chasen** | **6.4** | **5.1** | 2.2 | 1.3 | 1.7 | 2.2 | **44.9** | **4.8** | 1.4 |
| Solid 2 | 7.2 | 6.9 | 2.1 | 1.3 | 1.7 | 2.3 | 48.5 | 5.5 | 1.3 |
| Svelte 5 | 7.7 | 6.0 | 2.0 | 1.3 | 1.7 | 2.3 | 53.5 | 5.5 | 1.3 |
| React 19 | 8.1 | 7.6 | 1.1* | 0.3* | 5.9 | 1.5* | 298.5 | 7.1 | 1.1 |

\* React's small ops come out *below* the ~1.2 ms frame floor everyone else shows: its scheduler likely shifts which frame the
rAF lands in. Treat React's small-op numbers from this method as unreliable; the large ops are consistent with the in-page run.

Sequential in-page run after the diff change (`bench/lists/run.mjs`): swap 0.1 (Solid 0.2), remove 0.1 (Solid 0.1); everything
else unchanged — chasen ≤ Solid on every op.

### Memory (JS heap after forced GC, MB)

| | ready | 1k rows | +update10 ×5 | +create/clear 1k ×5 |
|---|---|---|---|---|
| **chasen** | **1.20** | **1.44** | **1.46** | **1.30** |
| Solid 2 | 1.28 | 2.61 | 2.67 | 1.64 |
| Svelte 5 | 1.39 | 2.74 | 2.81 | 1.82 |
| React 19 | 1.75 | 2.82 | 3.12 | 2.46 |

1k rows cost chasen ~0.24 MB vs ~1.3 MB for Solid/Svelte (one plain object per row, no per-row signal/effect nodes).

## SSR + hydration (2026-12-14) — `node bench/ssr/run.mjs '{"runs":15}'`

Same page in all four: a 100-paragraph article that depends only on server data + 1000 interactive rows. Real SSR paths:
Solid 2 (`generate: 'ssr', hydratable` + `hydrate`), Svelte 5 (`svelte/server` + `hydrate`), React 19 (`renderToString` +
`hydrateRoot`). Checked after hydration: the server DOM node is the same object (no re-render) and `select` works. Two runs agreed.

| | ssr ms | html kb | payload kb | doc gz kb | client js kb (gz) | hydrate ms |
|---|---|---|---|---|---|---|
| **chasen** | **0.19** | 80.7 | **29.1** | **11.3** | **7.0 (3.0)** | **0.9** |
| Solid 2 | 0.32 | 91.8 | 51.0 | 15.0 | 62.9 (24.9) | 7.8 |
| Svelte 5 | 0.27 | 80.7 | 51.0 | 11.8 | 65.5 (24.7) | 5.5 |
| React 19 | 4.18 | 80.7 | 51.0 | 11.8 | 218.3 (67.8) | 13.2 |

Why: the graph places `title`/`body` on the server (no client state downstream), so the article is plain HTML — not in the
payload, not walked or claimed at hydration. Rows are adopted in order, their fields recomputed (cheap), no DOM touched.

Caveats:
- The payload win (29 vs 51 kb) shrinks after gzip (11.3 vs 11.8 kb doc) because the article text compresses well; real content will vary.
- Solid 2 (server components) and React (RSC via a framework) can also keep the article server-only with explicit annotations; not measured.
- chasen's row view is written three times (mount / ssr / adopt); a compiler would emit them from one template.
- Solid gotcha found: `<App {...data} />` shifted hydration keys by one (silent; dev build shows "key miss"). Passing `data={data}` fixed it.
- ssr ms includes JSON + UTF-8 encoding (flattens V8's lazy strings).

## Graph inspector (2026-12-16)

Follows Green Tea's `graph-viz.ts` (the graph as data, then projections), with Chasen's extra: placement.
- `g.view()`: `{ nodes: [{ name, kind: 'source'|'derived', where, needs, internal }], boundary }`; `g.watch(fn)`: called with
  every `set`'s changed nodes. Runtime cost: +66 bytes gz.
- `src/viz.js` (`@expressive-tea/chasen/viz`, dev tooling, 2.1 kb gz, not imported by the runtime): `toMermaid`, `toDOT`
  (server/client colours, boundary outlined, internal nodes dashed) and `inspect(g)`, a zero-dependency SVG panel (columns by
  depth) that lights up the nodes each update touched and prints `explain()` for the last ones; clicking a node shows value and
  why. No Cytoscape/CDN, unlike Green Tea's HTML export.
- Both TodoMVC examples load it with `?inspect` (dynamic import, so it is a separate chunk); the e2e test checks it draws and
  explains an update.
- Not done: merging with a Green Tea graph into one diagram (the view shapes are close: name/kind/needs; Green Tea adds origin and
  provides), a server/client screenshot for the site (TodoMVC is client-only).

## One template syntax and the `@` component format (2026-12-16)

Owner's decisions: events are `onX={action}`; directives are `@if @else @each @key @as @focus`; component files are `.html`
with `@` declaration lines ("simple and easy to spot"). Design draft: `../.workspace/spec/2026-12-16-at-format.md`.
- **One syntax everywhere** (string views too). The parser maps it to the compiler's internal names, so the compiler did not
  change. Old forms (`if=`, `each=`, `on:click=`, bare `else`, `as=`/`key=` on component tags) fail with "write @if instead
  of if". A static `onclick="..."` stays plain HTML; only a hole `onX={...}` is an event.
- **`.html` components** (replaces the `export default {}` file format of 2026-12-16, which is gone):
  `@props a, b` / `@state x = <JSON or 'text'>` / `@derive x = <expression>` / `@derive x` (body: script export `x`, needs
  from its destructured parameter). Other function exports are actions; `.html` imports are components.
- **Build-time checks, no script executed**: the plugin reads declarations, export names and destructured parameters from text,
  builds a stub component (same names, empty bodies) for the file and its imported components, and runs `page()` on it. Every
  hole name, event, child prop and `@derive` body is checked with file:line:col, and the Vite build fails (or shows the overlay).
  Verified by breaking TodoItem.html: `TodoItem.html:29:29: <TodoItem>: {destory} names no action`.
  Not checkable: property paths (`{todo.tittle}`), since the shape of `todo` is unknown without types.
- `component()` accepts a derived as an expression string (what `@derive x = expr` compiles to).
- Not measured: list.js and the compiled DOM code are unchanged (only parsing changed), so list benchmarks were not re-run.

## Slots and components inside list rows (2026-12-16)

- **Slots**: `<Card title={t}><p>{body}</p></Card>` with `<slot>` in Card's view. The content is read in the **caller's** scope
  (it sees the caller's names, not Card's); the slot's own children are the fallback. Content given to a component with no
  `<slot>` is an error. One default slot, no named slots. A bare `{hole}` as slot content must fill its parent alone.
- **Components inside a list row**: `<li><Badge label={it.label} hot={sel == it.id} /></li>` in a row component. Inside a row
  every component node is a **row field**, prefixed by `as` (`badge.n`, `badge.text`): props wired to row fields or outer
  nodes directly, expression props become row fields, state is per row (kept across item updates), actions are row actions.
  Still one row subgraph validated once per list. `test/components.browser.mjs` checks per-row nested state, an outer node
  reaching a nested prop, and an item change reaching it without re-creating DOM or losing state.
- Still unsupported: lists inside a list row, slot content on an `each` component.
- **Name checks at build time: not done, on purpose.** The Vite plugin would have to execute the component's `<script>` at
  build time (it can import browser code) to know its names. A declarative format whose names are readable without running JS
  (the owner's `@` directive idea) would make this possible.

Size: full index 10.5 kb gz (was 10.0); a page without components unchanged at 7.4 kb gz. List hot path (list.js) unchanged,
so the list benchmarks were not re-run.

## Components cost only when used (2026-12-16)

`page()` no longer imports `component.js`; each component carries its expander (`C.expand`), so a page without components
tree-shakes it. A capitalized tag that reaches the compiler is reported as an unknown component.
- graph + page, no components: **7.4 kb gz** (was 9.4). Full index (with components): 10.0 kb gz.
- SSR page JS: **7.6 kb gz** (was 9.6); interactive 15.7 ms vs Solid 22.9 (10 runs).
- Precompiling templates in the Vite plugin is **not worth it for size**: measured, `parse()` is ~1.0 kb gz; the rest of
  compile.js (~3 kb, DOM walkers and setters built from the template) is needed at runtime either way. (An earlier note here
  said ~4 kb; that was the whole compile.js, not the parser.) Revisit if parse time at startup ever shows up in a profile.

## Components and .html files (2026-12-16)

`component({ props, state, derived, actions, components, view })`, a Vue-like shape over the graph (owner's call: a familiar
authoring model instead of a new mental map; JSX rejected because arbitrary JS in holes loses the static graph).
- **Static instance** `<Footer todos={todos} if={todos.length} />`: inlined into the parent template at page creation; its
  nodes join the graph as `footer.left` etc. (`as="x"` renames; two instances with one name is an error). The parent reads
  a child's state/derived as `{footer.left}`. One compiled template, no per-component runtime.
- **Props are wires**: a plain node name is wired directly (an action may write it, which is a `g.set` on that source);
  an expression wire becomes a derived node `prefix.prop` (read-only).
- **derived** needs are read from the destructured parameter (`({ todos, filter }) => …`): once, from the source text, never
  by running it, so the graph stays static. Destructured keys survive minifiers. `{ needs, run }` is the escape hatch.
- **Row components** `<ul><TodoItem each={visible} todos={todos} /></ul>`: compiled to the item-scope list (first prop =
  item, `key` attr = item field, default `id`); row `state` is per row and **kept when the item object changes** (fixes
  TodoMVC pain point 4). Must be the only child of its element.
- **Actions** everywhere are now `(values, event[, row])`.
- **Errors point at the template**: every parsed node keeps `{file, text, at}`; unknown names, props and components report
  `file:line:col`. Component scope is closed: a component can't read a page node it wasn't given.
- **`.html` single-file components** (`src/vite.js`, export `@expressive-tea/chasen/vite`): `<script type="module">` with
  `export default {…}` + markup. The markup keeps file line numbers; `.html` imports in the script auto-register as components;
  page entries (`index.html`) are left to Vite. Template **syntax** errors fail the build; **name** errors fail at page creation
  (not at build: the script is not evaluated at build time).
- TodoMVC in two forms, both passing the full e2e test: `examples/todomvc` (strings, no build) and `examples/todomvc-html`
  (Vite build). Bundles: 11.1 kb gz (strings) and 10.8 kb gz (Vite, minified JS only).

Not done yet: see "Slots and components inside list rows" above.

Measured after (lists bench, jfb, SSR): on par with Solid 2 on every list op (create1k 8.3 vs 8.6, append1k 6.8 vs 6.3 in jfb).
**Runtime size went 6.8 → 9.9 kb gz**: `component.js` is ~2.9 kb gz and `page()` imports it even when no component is used
(the SSR page's JS went 5.9 → 9.6 kb gz; interactive 16.5 ms vs Solid 22.7). Making components tree-shakable is open.

## focus={expr} (2026-12-15)

Pain point 3 from TodoMVC, solved declaratively instead of with element refs: `focus={expr}` focuses the element when the
hole becomes truthy (setters only run on change, so it fires on the transition). Never rendered in SSR. The focus is queued
as a microtask: a source field renders before the derived fields of the same update, so focusing synchronously hit the edit
input while it was still `display:none` (the TodoMVC test caught it). TodoMVC's `edit` is now `() => ({ editing: true })`
(no querySelector, no queueMicrotask); 94 → 91 lines. Refs are not added; add them when a case appears that a hole can't express.
No benchmark: only templates with a `focus` hole take the new setter; other holes are unchanged.

## Hole expressions and one action signature (2026-12-15)

Pain points 1 and 2 from TodoMVC.
- **Actions**: page and row actions are both `(event, values, row?)` and return a patch. Row patches route a key to the row only
  when it is a row *source* field; anything else goes to `g.set`.
- **Expressions** in any text/attr/if hole: names, `a.b` paths, string/number/true/false/null literals, `! == != && || ( )`,
  `c ? a : b` (no `: b` gives null, which omits an attribute). `==`/`!=` are strict. Compiled to closures by a small
  recursive-descent parser: no `eval`/`new Function`, CSP-safe. Not in `on:`/`each`.
- **An expression is a derived node named by its source text.** In a page it is added to the graph (`internal`: recomputed on
  the client, not shipped), so placement, `explain()` and deduplication work as for any node. In a list it becomes a row field
  (its outer names must be in the list's `needs`). A plain row hole naming an outer need (`{selected}`) mirrors it as a field.
- **Fixed (pre-existing)**: the payload's boundary ignored internal client nodes, so a list (or now an expression) needing a server
  node and a client node arrived on the client without the server value. Boundary now counts every client node.
- TodoMVC: 99 → 94 lines; `leftWord`, `allSel`, `activeSel`, `completedSel` and the row `cls` field are gone; row actions no
  longer close over `g`.

Measured after (lists bench and jfb, the bench's row template unchanged, no expression): on par with Solid 2 on every op, no
change from the previous run. Runtime 6.8 kb gz (was ~5.9). **Not benchmarked**: a row template that uses an expression hole
(one closure call per evaluated name instead of a direct `run`); expected small, unmeasured.

## TodoMVC example (2026-12-15)

`examples/todomvc/` (99 lines of JS, no build step, official todomvc-app-css). `npm run example` serves it;
`test/todomvc.browser.mjs` drives the full spec with real keyboard/mouse in Chromium (add/trim, toggle, toggle-all, filters via
hash, edit with Enter/Escape/empty-deletes, clear completed, singular count, localStorage persistence, sections hidden when empty).
App + runtime bundled and minified: **7.2 kb gz**.

What hurt while writing it (1–3 addressed in later sections):
1. **Row and page actions have different signatures**: page `(e, values)`, row `(row, e)`. Row actions reach graph values
   through a closure over `g` (`g.values.todos`). Should be one shape, e.g. `(ctx)` with `{ e, v, row }`.
2. **No expressions in holes**: the filter links needed three derived nodes (`allSel`, `activeSel`, `completedSel`) for one
   `class={filter === 'x' ? 'selected' : ''}`. Derived nodes are the honest answer (explainable, placed), but a row-level or
   parametrised field would cut the boilerplate.
3. **No element refs**: focusing the edit input needs `queueMicrotask` + `row.el.querySelector` (runs before the class change
   is painted only by luck of ordering).
4. **Row-local state** (`editing`) works as a field with `value: () => false` patched by actions; it is lost if the item
   object changes while editing. Acceptable for TodoMVC.
5. Two-way input binding is not needed: reading `e.target.value` in the action was enough.

## else, each inside if, live attributes, item refresh (2026-12-15)

- `<x if={c}>…</x> <y else>…</y>`: the pair shares one slot. The server marks the else branch with `data-else` so hydration
  knows which branch it got even when the condition is a server node absent on the client.
- `each` inside an if/else branch: the list is created when the branch mounts and **disposed** (graph node + listeners) when it
  unmounts; the browser test checks the node count stays flat across close/reopen.
- Attributes: `false`/`null` omit the attribute in SSR (before, `checked={false}` rendered `checked="false"`, which is checked);
  `checked`, `value`, `selected`, `indeterminate` are set as properties on the client (live state, not the attribute).
- Lists: same key + a new item object re-reads the row's source fields and reruns its dependents, keeping the row's DOM
  (needed for immutable updates like `{ ...todo, done: true }`). Cost: one identity check per item on every `set`.
  Measured after: on par with Solid 2 on every op; `append1k` went from slightly ahead to even (jfb 6.5 vs 6.2, in-page 6.3 vs 6.1).

## Page templates and conditionals (2026-12-15)

`page(g, root, { view, actions, lists })`: one template for the page whose holes name **graph nodes** (checked against the graph
when the page is created). Replaces the earlier `view`/`ssr`/`hydrate` with `data-n` spans in `graph.js`.
- `if={node}`: element rendered only while the node is truthy. When off, its slot holds an empty `<template>`, so element paths
  stay stable and SSR/hydration need no markers. Holes and events inside an if-block bind when it mounts.
- `each={name}`: mounts `lists[name]`. A list's `items` can be a graph node; the list follows it and actions can return
  `{ [items]: next }`. **List placement is derived like any node**: a list whose needs are all server data is a server list,
  rendered to HTML and never hydrated or recomputed on the client (its items are not in the payload).
- Page events delegate on the root; rows keep their list's delegation (the page skips events from inside a row).
- On a resumed client, server-placed holes are not subscribed or updated.
Limits: `each` inside `if` and `if` on the root element are compile errors; no `else`.
Whitespace rule changed: indentation (whitespace with a newline) is dropped; a plain space between inline tags is kept.

Tests: `test/page.test.mjs` (SSR, placement, payload, compile errors) and `npm run test:browser` (real Chromium: hydrate and
fresh mount; server DOM reused, server list not hydrated, server data absent on the client, if on/off, page and row events, items
node driving the list, derived node inside an if-block).

SSR page now built with `page()` (article = server list, rows = client list). Two runs of 15 agreed:

| | data kb | html gz kb | js kb (gz) | hydrate ms | interactive ms |
|---|---|---|---|---|---|
| **chasen (page)** | 29.1 | 11.3 | 13.8 (5.9) | 1.7 | 15.9 |
| Solid 2 | 51.3 | 15.0 | 62.9 (24.9) | 7.5 | 21.8 |
| Svelte 5 | 51.3 | 11.8 | 65.6 (24.7) | 5.7 | 21.9 |
| React 19 | 51.3 | 11.8 | 218.4 (67.8) | 6.7 | 34.0 |
| Next 16 RSC | 65.7 | 15.1 | 448.6 (134) | – | 35.7 |

Runtime grew 4.5 → 5.9 kb gz (if/each in the compiler, page.js). Chasen's interactive is now a stable 15.9 ms in both batches
(the earlier 7.2 / 15.5 split did not reappear); interactive minus hydrate is ~14 ms for chasen, Solid and Svelte alike, i.e. HTML
parse before the script runs.

## Events (2026-12-15)

Templates: `on:click={select}` names an **action**; an unknown action is a compile error (same rule as a hole with no field).
Actions are `(row, event) => patch | void`; a returned patch is applied through the graph: row source fields via the row,
everything else via one `g.set` (so `set`'s checks apply: unknown or server-only keys throw). Events are not rendered in SSR.
**Delegation:** one listener per event type on the list's parent; `mount`/`adopt` tag the bound element (`'$on:click'`) and the
row root (`$row`), the listener walks from the target to the row. No per-row listeners.

Row DOM in the list benchmarks gained a third span (`<span class="x">` to remove), so absolute numbers rose for everyone vs the
sections above. New jfb ops drive the same changes through a real `click()` on each framework's event system.

| ms (jfb, 15 fresh pages) | create1k | select | clickSelect | remove | clickRemove | create10k | append1k |
|---|---|---|---|---|---|---|---|
| **chasen** | 7.5 / 8.2 | 1.5 | **1.5** | 2.7 / 2.8 | **2.7** | 57.0 / 58.2 | 5.8 / 6.1 |
| Solid 2 | 8.8 / 8.7 | 1.5 | 1.6 | 2.8 / 2.7 | 2.9 | 62.1 / 61.3 | 6.4 |
| Svelte 5 | 8.5 / 8.6 | 1.5 | 1.6 | 2.7 / 2.8 | 3.0 | 64.8 / 65.7 | 7.1 |
| React 19 | 9.9 / 10.0 | 0.4* | 1.1* | 2.0* | 1.9* | 295.7 / 305.7 | 7.8 / 8.3 |

Two runs (a / b where they differed). \* React's small ops sit below the frame floor, see the jfb section caveat.

**Solid 2 finding:** with the published packages, Solid 2's delegated events do not fire. `babel-preset-solid` 2.0.0-rc.2 (latest
2.x on npm, plugin `@dom-expressions/babel-plugin-jsx` 0.50.0-next.44) emits `el.$$click`; the `@solidjs/web` 2.0.5 runtime reads
`el._$$click`. The benches rename the property in Solid's compiled output so its events work as a matching compiler would emit
them (delegated). Unpatched, every Solid click op would be a no-op.

SSR page after this change (no events on it): chasen interactive was 7.2 ms in one 15-run batch and 15.5 ms in another; hydrate
stayed 1.4 ms and every other framework was stable across batches (Svelte 22.3, Solid 22.6, React 33.6, Next 36.2). Likely the HTML
parser yielding a frame before chasen's (short) script; not investigated further. Even the slow batch is ahead of the rest.

## React Server Components (2026-12-15) — `node bench/ssr/run.mjs '{"runs":15}'`

RSC as it ships: **Next.js 16.5.1, App Router, production build** (`bench/rsc`, `npm install && npm run build` there first),
`force-dynamic` so it renders per request like the others. The article is a Server Component; the list is `'use client'`.
The SSR runner now serves all five pages over HTTP and loads them by navigation. Two runs, 15 each, agreed.

| | server ms | markup kb | data kb | html gz kb | js kb (gz) | hydrate ms | interactive ms |
|---|---|---|---|---|---|---|---|
| **chasen** | 0.56 | 81.2 | **29.1** | **11.3** | **10.3 (4.5)** | **1.3** | **6.9** |
| Solid 2 | 0.68 | 92.3 | 51.3 | 15.0 | 62.9 (24.9) | 7.6 | 22.4 |
| Svelte 5 | 0.52 | 81.2 | 51.3 | 11.8 | 65.6 (24.7) | 5.8 | 22.4 |
| React 19 (SSR + hydrateRoot) | 4.34 | 81.2 | 51.3 | 11.8 | 218.4 (67.8) | 6.5 | 33.0 |
| **Next 16 RSC** | 4.53 | 81.3 | **65.7** | **15.1** | **448.6 (134)** | – | **36.7** |

- server ms = full HTTP GET wall time on localhost (render + serialize + send). interactive = navigation start → hydrated.
- data = what the client gets besides markup: inline JSON for ours, RSC flight chunks (`self.__next_f.push`) for Next.
- All five: server DOM reused, select works after hydration, no console errors.

**Finding: RSC sends the server-only article twice.** All 100 paragraphs are in the HTML *and* in the flight payload
(checked: every "Paragraph N" appears inside the `__next_f` chunks). The flight carries the rendered Server Component tree so
the client router can reconcile and navigate. So "server only" in RSC means *no component code on the client*, not *no data on the
client*: data is larger than plain React SSR (65.7 vs 51.3 kb). Chasen's placement keeps the article out of the payload entirely
(29.1 kb = rows + one client value).

Caveats:
- Next's JS (134 kb gz) includes its router, prefetching and RSC client runtime; a bare `react-server-dom-*` setup would ship less
  JS, but the flight format, and so the duplicated article, is the same. Not measured.
- Chasen has no client-side navigation; Next's flight exists partly to make navigations without a full reload possible. A fair
  comparison of navigations is future work.
- Solid 2 server components (via SolidStart) not measured.

## Template compiler (2026-12-15) — `src/compile.js`

`list({ view })`: one template, compiled once when the list is created (same moment the row subgraph is checked), yields
`mount` (clone a static shell + bind), `ssr` (string parts + escaped values) and `adopt` (find bound nodes in server DOM) plus
per-field `render`. A hole naming something that is not a field or `key` is a compile error, same rule as a need with no provider.
Runtime compile, no build step, no `new Function` (CSP-safe). Each hole gets a specialized walker (firstElementChild /
nextElementSibling) and setter at compile time.

Ceiling (deliberate): a text hole must be the only child of its element (`<b>{name}</b>`, not `Hi {name}`), so server and client
DOM shapes match without hydration markers. No events, conditionals or nested lists in templates yet.

Cost of the compiler vs the hand-written row (same run, then the hand version was removed):

| | jfb create1k | jfb create10k | in-page create10k | hydrate ms | ssr ms |
|---|---|---|---|---|---|
| compiled `view` | 7.0 | 47.8 | 35.2 | 1.3 | 0.22 |
| hand-written | 6.7 | 45.1 | 33.8 | 0.9 | 0.19 |
| Solid 2 | 7.4 | 49.8 | 36.5 | 8.0 | 0.30 |

Compiled stays ≤ Solid 2 on every op in both runs. First cut walked `.children[k]` and passed a getter closure per row:
create10k 49.4 (jfb), ssr 0.35; the walker/setter specialization and the escape fast path brought it to the numbers above.

## Not covered

- Templates: only text holes. No attributes, events, lists/keyed lists, conditionals.
- No compiler: `shipsCode` reports which `run` functions would ship; nothing is tree-shaken.
- Types: `flow()`-style compile-time check of needs, like core.
- Wiring server sources to real Green Tea providers/steps (the unified server+UI graph).
