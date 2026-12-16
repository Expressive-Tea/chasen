# Security Policy

## Reporting a vulnerability

Email **security@expressive-tea.io**, or use GitHub's
[private security advisory form](https://github.com/Expressive-Tea/chasen/security/advisories/new), which reaches the same people.
Please do not open a public issue for something exploitable: an issue is world-readable from the
moment you press the button.

Include the commit or version, the browser or runtime, and the smallest graph and template that
show it. If you have a working exploit, send it; if you only have a suspicion, send that.

## What happens next

Acknowledgement within **5 working days**, and a verdict within **15**. If we agree it is a
vulnerability, you get the fix timeline and a heads-up before the advisory goes public; if we
don't, you get the reasoning. The project is one person, so these numbers are deliberately honest
rather than fast.

**If you have no acknowledgement after 10 working days**, write directly to
diego.resendez@expressive-tea.io. If that is also met with silence, consider yourself released from
any embargo.

## Disclosure window

We ask for **90 days** from your report, or until the fix ships, whichever comes first. If a
vulnerability is being actively exploited, we ship as fast as we can and say so. We credit you by
the name you ask for, or not at all if you prefer. There is no bug bounty.

## Supported versions

Chasen has not been released. Until the first release, only the latest commit on `main` is
supported.

## Scope

In scope: everything in `src/` that ships in the package. That includes, in particular:

- HTML escaping in server rendering (`ssr()`) and text/attribute holes;
- the payload a server sends to the browser (`g.payload()`), and what a resumed client trusts from it;
- event delegation and action dispatch;
- the Vite plugin's handling of `.html` component files.

Out of scope: the benchmarks in `bench/`, the examples, dev-only tooling (`src/viz.js` is
dev-only), and anything that requires an attacker to already control your application code or
templates. Advisories in build-time dependencies are handled as ordinary dependency updates.
