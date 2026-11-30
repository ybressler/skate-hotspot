# Security and data safety

This repository is public, so it contains code and documentation only.

## What never goes in this repo

- **Secrets of any kind:** API keys, tokens, passwords, private keys, `.env` files. The app has no secrets. `VITE_` variables are compiled into the public JavaScript bundle, so they must only hold public values such as `VITE_COLLECT_URL`. See `.env.example`.
- **Contributed data:** submissions people make through the Contribute page, including exports (`skate-hotspot-contributions*.json`). They live in the published page's database on claude.ai. Only contributors (their own entries) and the page owner can read them, and they are never committed here.
- **Real people's fittings:** test fixtures and examples use made-up skaters only.

These rules are enforced by:

- `.gitignore`;
- `npm run check:safety`, a dependency-free scan for env files, keys, likely tokens and data exports. It runs as a pre-commit hook, installed by `npm install`, and again in CI;
- GitHub secret scanning with push protection.

## How the site is hardened

- **Content Security Policy** on the public build (`build/delivery.ts`): scripts, styles, fonts and requests only from the site itself, plus the `VITE_COLLECT_URL` origin when one is set. No inline scripts, no `eval`, no plugins, no form posts, and `base-uri` is locked. GitHub Pages can't send headers, so the policy is a `<meta>` tag. That means `frame-ancestors` (clickjacking) can't be set; the page has no actions worth framing.
- **No third parties:** fonts are self-hosted, and there are no analytics, trackers or CDNs. The referrer policy is `strict-origin-when-cross-origin`.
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
