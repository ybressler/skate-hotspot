# Working in this repo

Skate Hotspot is a fit-diagnosis web app for inline speed skates (Bont) and urban skates. It is built with Vite, React and TypeScript. three.js powers the 3D lab and loads on demand. The repository is public.

## Commands

- `npm run dev`: run the app locally.
- `npm run test:all`: logic tests (Vitest) plus UI contract tests (Playwright, desktop and phone).
- `npm run check:safety && npx tsc -b && npm run lint`: run before every commit.
- `npm run build:single`: build a one-file page for sharing.

## Rules

1. **Never commit secrets or personal data:**
   - no `.env` files, keys or tokens;
   - no exported contributions;
   - no real skater's measurements or marks.
   The pre-commit hook and CI block the obvious cases. Don't bypass them with `--no-verify`.
2. **Never copy database rows into the repo:** contributed data read from the published page's database must not go into code, fixtures, docs or commit messages.
3. **Keep the diagnosis deterministic and sourced:**
   - every rule weight and fix needs a key in `src/engine/sources.ts`;
   - mark reasoning without a published source as `MECH` (grade C);
   - don't present guesses as manufacturer facts.
4. **Put equipment facts in `src/domain/equipment.ts`:** boots, wheels, molding method and mount type. Rules read the profile through `c.boot` and must not hard-code a model.
5. **UI tests describe user promises.** Locate elements by role and accessible name through `e2e/app.ts`, never by CSS class. A refactor that breaks a contract test is wrong unless the promise changed on purpose; in that case update TESTING.md too.
6. **Don't loosen the database access rules** (see SECURITY.md) without telling the owner what existing entries that would expose.
7. **Git:** don't force-push or delete `main` (a GitHub ruleset blocks both anyway). Commit only when asked, and end commit messages with the attribution trailer the session specifies.
