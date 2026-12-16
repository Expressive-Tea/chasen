# Contributing to Chasen

Thanks for your interest. Contributions land through reviewed pull requests with a **DCO sign-off**.
The README's [Working on Chasen](./README.md#working-on-chasen) section has the layout, the commands and
the rules for changes; this file covers the process around them.

## Where to send your changes

Open your pull request against **`main`**. Chasen is pre-release and has a single branch; a release
branch model comes with the first release.

```bash
# fork Expressive-Tea/chasen on GitHub, then
git clone git@github.com:<you>/chasen.git
cd chasen
git remote add upstream https://github.com/Expressive-Tea/chasen.git
git checkout -b fix/list-move upstream/main

# ... make the change, add a test ...

git commit -s -m "fix: keep focus when a row moves"
git push origin fix/list-move
```

If your branch has been open a while, rebase onto the current `main` before pushing again.

## Developer Certificate of Origin (DCO)

We use the [Developer Certificate of Origin](./DCO) instead of a CLA: a per-commit statement that you
have the right to submit the work under the project's license. **Every commit must be signed off:**

```bash
git commit -s -m "feat: add the thing"      # adds Signed-off-by: Your Name <you@example.com>
git rebase --signoff <base>                 # sign off a range you forgot
```

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`,
`refactor:`, `perf:`, `ci:`, `chore:`. Focus the message on the *why*.

## Before you open a pull request

Run what CI runs:

```bash
npm audit --omit=dev    # only what ships blocks; the runtime has zero dependencies
npm test
npx playwright install chromium   # once
npm run test:browser
```

- New behavior has a test. A new error has a test for its message, with file, line and column when the
  source has them.
- `src/` keeps **zero runtime dependencies**. This is a design constraint, not an oversight.
- A change that claims to be faster comes with the matching `npm run bench:*` numbers, before and after,
  and says what the benchmark does and does not cover.
- A feature a page does not use must not grow that page's bundle. Say in the pull request how big the
  change is gzipped.
- New public API or template syntax gets a note in `README.md`.

## Working with AI assistance

Use one if it helps; there is nothing to declare. Read the diff before it becomes a pull request, the
way you would read a stranger's: every line here is reviewed by a person. Things assistants tend to
get wrong here: adding dependencies, deleting comments that carry reasoning, skipping the test, and
claiming performance without a benchmark. If your assistant reads repository instructions, `AGENTS.md`
has the conventions.

## Reporting issues

Open an issue with the smallest graph and template that show the problem, and the browser or runtime.

**Except for security.** If what you found is exploitable, use the
[private advisory form](https://github.com/Expressive-Tea/chasen/security/advisories/new) or email security@expressive-tea.io.
[`SECURITY.md`](./SECURITY.md) has the scope.

## Code of conduct

By taking part you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md) (Contributor Covenant 2.1).
Reports go to compliance@expressive-tea.io.
