# Security and data safety

This repository is public, so it contains code and documentation only.

## What never goes in this repo

- **Secrets of any kind:** API keys, tokens, passwords, private keys, `.env` files. The app and the collection server have no secrets. `VITE_` variables are compiled into the public JavaScript bundle, so they must only hold public values such as `VITE_COLLECT_URL` and `VITE_CF_BEACON_TOKEN`. In CI they come from the repository's Actions **variables** (`COLLECT_URL`, `CF_BEACON_TOKEN`). The D1 `database_id` in `worker/wrangler.jsonc` is an identifier, not a secret. Deploying the Worker uses `wrangler login` on the owner's machine; no Cloudflare token is stored in the repo or in GitHub. See `.env.example`.
- **Contributed data:** submissions people make through the Contribute page, including exports (`skate-hotspot-contributions*.json`, `data-exports/`). On skaterpain.com they live in the collection server's D1 database on Cloudflare; on the claude.ai page, in that page's database. Only contributors (their own entries) and the owner can read them, and they are never committed here.
- **Real people's fittings:** test fixtures and examples use made-up skaters only.

These rules are enforced by:

- `.gitignore`;
- `npm run check:safety`, a dependency-free scan for env files, keys, likely tokens and data exports. It runs as a pre-commit hook, installed by `npm install`, and again in CI;
- GitHub secret scanning with push protection.

## How the site is hardened

- **Content Security Policy** on the public build (`build/delivery.ts`): scripts, styles, fonts and requests only from the site itself, plus the `VITE_COLLECT_URL` origin when one is set, and Cloudflare Web Analytics' script and reporting origins when its token is set. No inline scripts, no `eval`, no plugins, no form posts, and `base-uri` is locked. GitHub Pages can't send headers, so the policy is a `<meta>` tag. That means `frame-ancestors` (clickjacking) can't be set; the page has no actions worth framing.
- **Few third parties:** fonts are self-hosted and there are no trackers or CDNs. The one exception is Cloudflare Web Analytics, added only when `CF_BEACON_TOKEN` is set: it counts visits anonymously, with no cookies and no personal data. The referrer policy is `strict-origin-when-cross-origin`.
- **Untrusted input is rebuilt, not trusted:**
  - a saved session from `localStorage` is rebuilt field by field (`src/state/sanitize.ts`);
  - contributions are validated on every read and write (`src/data/validate.ts`);
  - the HTTP store sends no cookies, refuses redirects, times out and validates every reply.
- **React escapes all text.** The code doesn't use `dangerouslySetInnerHTML`. Its one `innerHTML`, for the motion lab's leader lines, is built from numbers only.
- **CI supply chain:**
  - actions are pinned to commit SHAs;
  - each job gets least-privilege permissions, and checkout doesn't keep the token;
  - `npm audit --omit=dev --audit-level=high` runs on every push;
  - CodeQL scans the code and workflows;
  - Dependabot waits 7 days before proposing a new release.
- **Deploys** happen only after CI passes on a push to `main` in this repository, never for a pull request.

## The collection server (`worker/`)

A Cloudflare Worker with a D1 database, serving the HTTP contract in DATA.md.

- **Who can call it:** CORS and an `Origin` check allow only `https://skaterpain.com`. Requests from other sites, or without an origin, get `403`. Localhost is allowed only with the explicit `DEV_ALLOW_LOCALHOST` development flag.
- **Whose entries:** each browser keeps a random contributor token. The server stores only its SHA-256, compares it in constant time, and answers `404` for entries that aren't yours.
- **What it accepts:** JSON only, at most 32 KB, validated with the app's own validator. Anything the validator would drop or change (unknown fields, unrounded measurements) is refused with `422`. Each contributor can keep at most 40 entries.
- **What it keeps:** the validated submission, its id, month and rule version. No IP addresses, no exact timestamps.
- **Abuse:** per-visitor rate limits (6 writes and 60 reads a minute), keyed by a hash of the address salted with the day. The hash is never written anywhere; a date-salted address hash could be reversed by brute force, so it stays in memory. Two layers count it: Cloudflare's Rate Limiting binding, and a per-instance in-memory counter (`worker/src/memoryLimit.ts`), because in testing the binding alone let bursts through. Both are approximate: a flood spread across many connections and locations can still get past them. If that happens, add Turnstile (below) or a Durable Object counter. Query strings, which carry the contributor token, are redacted from Workers logs and traces.
- **Responses:** `nosniff`, `no-store`, `default-src 'none'`, and error bodies that only name the kind of error.
- **No bot check yet:** Cloudflare Turnstile would need a script from `challenges.cloudflare.com` on every visit and CSP exceptions, so it's left out for now. If spam appears, add Turnstile to the Contribute form, verify its token in the Worker with a secret set by `wrangler secret put TURNSTILE_SECRET`, and add its origins to the CSP.

## If a secret is committed by mistake

1. Treat it as leaked: revoke or rotate it first.
2. Then remove it from history and force-push only after agreeing it with the owner.

## Reporting a vulnerability

Use **GitHub → Security → Report a vulnerability** (private vulnerability reporting) rather than a public issue. Include steps to reproduce. Things in scope:

- anything that could expose contributors' data;
- anything that could bypass the database access rules;
- markup or script injection through shared data.

## Data access rules (published page)

| Who | Can do |
|---|---|
| Contributor (shared with Contributor access) | Write, read and delete their own entries under `submissions/<their id>` |
| Owner | Read every entry and delete junk |
| Editors | Read every entry |
| Viewers and outside visitors | Nothing in `submissions` |

Loosening these rules exposes existing entries. Tell the owner, and update DATA.md, before changing them.
