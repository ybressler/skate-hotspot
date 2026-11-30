# Testing

There are two layers, each kept small on purpose.

| Layer | Tool | What it checks | Run |
|---|---|---|---|
| Logic | Vitest (`src/**/*.test.ts`) | Pure functions: diagnosis engine, sizing, motion model, data schema | `npm test` |
| UI contract | Playwright (`e2e/*.spec.ts`) | What a skater can see and do, in a real browser, on desktop and phone | `npm run test:ui` |

Run everything with `npm run test:all`. The UI suite builds the app, serves the production build, and runs Chromium headless at 1366×900 and on a Pixel 7. It takes about 30 s.

## The UI contract

Each test is one promise to the user. If a refactor breaks one, the refactor is wrong or the promise changed on purpose.

**Marking (`marking.spec.ts`)**
1. Tapping a spot marks and selects it. Tapping the selected spot again removes the mark, and Undo brings it back.
2. Edited details survive closing the panel, whether by Done, Escape, or clicking empty drawing space.
3. The details panel never covers the drawing or the selected spot, and opens into view rather than as a sliver at the bottom of the screen.
4. Spots work from the keyboard.

**Diagnosis (`diagnosis.spec.ts`)**
5. First load shows a labelled example with one next change.
6. The plan follows marks and answers: setting the baseline comes first, then frame moves.
7. "I've made this change" confirms the change and logs it.
8. Your own fitting survives a reload.

**Sections (`sections.spec.ts`)**
9. The header and URL hash both open each section.
10. The 3D lab renders (or explains why it can't) and follows the chosen form.
11. Sharing requires consent, then the entry appears in your contributions.
12. Nothing scrolls sideways on a phone, in any section or step.

**Everywhere (`fixtures.ts`)**
- Any console error or uncaught exception fails the test.
- No network calls leave the machine: fonts are stubbed.

## Writing tests that survive refactors

- **Locate by role and accessible name, or by visible text.** Never by CSS class, `id` or DOM shape. If something has no accessible name, give it one in the app; that helps screen readers too.
- **Go through `e2e/app.ts`.** It's the only file that knows how to reach things, such as `app.spot('Big-toe joint')`, `app.details(...)`, `app.step('Fix plan')`. When the UI moves, fix it there.
- **Assert outcomes the user would notice.** Examples: a mark count, a panel appearing, the next change's wording. Don't assert internal state.
- **Keep the suite small.** Add a test when a user-visible promise is added or a bug escapes, not for every component. Unit-test logic in Vitest instead.
- **The phone isn't a separate suite.** Every test runs on both viewports; use `app.step()`, which is a no-op on desktop, and `test.skip(!app.phone)` only for phone-only promises.
- Accessible names worth knowing:
  - A spot is named `"<Spot>"`, or `"<Spot>, marked N of 3"` once marked.
  - The skate toggles are named `"Right skate, N marks"`.
  - The details panel is the region `"<Spot> details"`.

Debug a failure with `npx playwright test --ui`, or open the trace path printed in the failure output.
