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
