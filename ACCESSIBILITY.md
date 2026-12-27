# Accessibility

Chasen is a UI framework, so its accessibility is mostly the accessibility of the HTML you write with it.
This file says what the framework does and does not do for you, how we test it, and how to report a problem.

## Goals

- **Get out of the way of native HTML.** Chasen renders the elements and attributes you write, as written. It adds
  no wrapper elements, no ARIA and no `tabindex`. A `<button>` stays a button, so keyboard activation, focus and
  screen reader roles come from the browser.
- **Events don't break the keyboard.** Events are delegated, but they are the browser's own events: a `click` on a
  button fires for Enter and Space exactly as it would without Chasen.
- **Server-rendered HTML is complete.** With `ssr()`, the page is usable HTML before any JavaScript runs.
- **Focus can be managed declaratively.** `@focus={editing}` moves focus when a value turns true, for example to
  an edit field.
- Pages built with Chasen should be able to meet **WCAG 2.2 AA**; the framework must never be the reason they can't.

## Known limitations

- No helpers yet for live regions (`aria-live`), focus restoration after a dialog closes, or focus on route change.
  You write these by hand with attributes and actions.
- `@focus` moves focus but does not return it when the value turns false.
- When a list row or an `@if` branch is removed while it holds focus, focus goes back to `<body>`, as in plain DOM.
- The graph inspector (`@expressive-tea/chasen/viz`) is development tooling and has not been tested with assistive
  technology.
- The TodoMVC examples follow the TodoMVC markup and CSS, and they have not been audited.

## How we test

- The browser tests check `@focus` and keyboard flows (Enter to add, Escape to cancel an edit) in the TodoMVC examples.
- Not done yet: automated checks (axe-core) in CI, and manual passes with VoiceOver and NVDA. Both are planned
  before 1.0; the 0.x releases are experimental and come without them.

## Supported environments

Evergreen browsers (Chromium, Firefox, Safari) for `mount()` and `hydrate()`; Node.js 22.12+ for `ssr()`.

## Contributor requirements

- A change to what the compiler emits must not add elements, roles or attributes the author did not write.
- A UI change in the examples is checked with the keyboard alone, and the pull request says so.
- New directives that move focus or hide content explain their screen reader behavior in the README.

## Reporting an accessibility bug

Open an issue with the **Accessibility** template. Include the assistive technology, the browser and the OS, and the
smallest template that shows the problem. Accessibility reports are triaged ahead of other bugs: a problem that stops
someone from using a page built with Chasen is treated like a crash.
