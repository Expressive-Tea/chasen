# AGENTS.md — chasen/core

1. English for everything agents produce. Sign off commits (`git commit -s`); no AI co-author trailers.
2. `src/` has zero runtime dependencies. Benchmarks and their frameworks are `devDependencies` only.
3. Run `npm test` before every commit. A change to `src/list.js` also runs `test/list-fuzz.test.mjs` (included in `npm test`).
4. A performance change is measured with the matching `npm run bench:*` and recorded in `.specs/results.md` with what was and was not covered.
5. Agent-written facts go in `.specs/`, never in README.
