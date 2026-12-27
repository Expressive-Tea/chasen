# Changelog

Chasen follows semantic versioning. While it is 0.x, a minor release can break the API.

## [0.1.0] - 2026-12-26

First public release, experimental.

- `graph()`: sources and derived nodes, checked when the graph is built, updated once per change in topological order.
- `page()`: templates with holes, expressions, events, `@if`/`@else`, keyed `@each`, and `@focus`. `ssr()`, `mount()`
  and `hydrate()`, with server and client nodes told apart by the graph.
- `component()`: props, state, derived values, actions and slots.
- `/vite`: `.html` components, checked at build time.
- `/viz`: a graph inspector, and Mermaid and DOT output.

Known gaps: no TypeScript types, no automated accessibility checks, and no audit with screen readers.

[0.1.0]: https://github.com/Expressive-Tea/chasen/releases/tag/v0.1.0
