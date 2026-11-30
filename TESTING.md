# Testing

There are two layers, each kept small on purpose.

| Layer | Tool | What it checks | Run |
|---|---|---|---|
| Logic | Vitest (`src/**/*.test.ts`) | Pure functions: diagnosis engine, sizing, motion model, data schema | `npm test` |
| UI contract | Playwright (`e2e/*.spec.ts`) | What a skater can see and do, in a real browser, on desktop and phone | `npm run test:ui` |

Run everything with `npm run test:all`. The UI suite builds the app, serves the production build, and runs Chromium headless at 1366×900 and on a Pixel 7. It takes about 2 minutes locally. CI runs it as four parallel shards next to the other checks, so a push takes about 2 minutes there too.

## Performance

- **Size budget (in CI):** `npm run build:pages && npm run perf:budget` checks what a first visit downloads (JS and CSS, gzipped), the fonts, and that three.js only loads on demand. Budgets sit at the top of `scripts/perf-budget.mjs`, about 10% above the sizes when they were set; raise one only on purpose, with the reason in the commit.
- **Runtime check (local, opt-in):** `npm run perf` builds, runs the budget, then `e2e/perf.spec.ts` on desktop and phone. It measures layout shift at load, when the drawing paints, switching between 3D and the drawing, a foot switch in 3D, and Motion lab draw calls per frame, and prints a table. Run it before and after a refactor and compare. Its ceilings are generous and only catch big regressions.
- Headless Chromium draws 3D in software and on the low-power path. Add `PERF_FULL=1` (full-quality path) and `PERF_GPU=1` (real GPU, macOS) to measure what most visitors get.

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
12. Nothing scrolls sideways on a phone, in any section or step. On a 320 px phone the Motion lab still fits, and its camera buttons and timeline sit above and below the 3D view instead of covering the skater.

**Accessibility (`a11y.spec.ts`, `keyboard.spec.ts`)**
13. axe finds no WCAG 2.1 A/AA violations on the bench (3D and Drawing, with a spot's details open; 3D in pin mode and with a pin's details open), the Details step, the fix plan, the Motion lab and Contribute, in light and dark. Only the WebGL `<canvas>` is excluded. The few known exceptions are listed by selector in `KNOWN` at the top of the spec, each with the fix it is waiting for; remove an entry when that fix lands, and never add one for a file you can fix.
14. A spot can be found, marked and described with the keyboard alone: opening the details moves focus into them, each chip group is one Tab stop that arrow keys move through, and Escape closes the details and puts focus back on the spot.
15. Every Tab stop on the bench is visible and shows a focus ring (a 2 px outline, or the spot's own ring in the drawing).

**Skates (`skates.spec.ts`)**
16. Choosing speed or urban skates changes the boots, sizes and wheels on offer.
17. Pain on one foot shows the matching fault on that skate in the Motion lab.
18. Changing wheels or boot rebuilds the 3D skate but leaves the camera where the skater put it: the same view tab stays selected, the same spots stay visible, and a spot doesn't jump on screen.

**Pins (`pins.spec.ts`)**
19. In 3D a pin can be dropped anywhere on the boot, by tap or keyboard (arrow keys aim, Enter drops, Escape cancels). It's named after the nearest spot, opens the same details, counts in the plan as that spot, survives a reload, and can be removed and undone like a spot.

**Everywhere (`fixtures.ts`)**
- Any console error or uncaught exception fails the test.
- No network calls leave the machine: any request to another host is blocked (the app self-hosts its fonts).

## Writing tests that survive refactors

- **Locate by role and accessible name, or by visible text.** Never by CSS class, `id` or DOM shape. If something has no accessible name, give it one in the app; that helps screen readers too.
- **Go through `e2e/app.ts`.** It's the only file that knows how to reach things, such as `app.spot('Big-toe joint')`, `app.details(...)`, `app.step('Fix plan')`, `app.dropPin()`. When the UI moves, fix it there.
- **Assert outcomes the user would notice.** Examples: a mark count, a panel appearing, the next change's wording. Don't assert internal state.
- **Keep the suite small.** Add a test when a user-visible promise is added or a bug escapes, not for every component. Unit-test logic in Vitest instead.
- **The phone isn't a separate suite.** Every test runs on both viewports; use `app.step()`, which is a no-op on desktop, and `test.skip(!app.phone)` only for phone-only promises.
- Accessible names worth knowing:
  - A spot is named `"<Spot>"`, or `"<Spot>, marked N of 3"` once marked.
  - A pin is named `"Pin near <Spot>, marked N of 3"`, after the spot nearest to it; its details are the region `"Pin near <Spot> details"`. In pin mode the aim is `"Drop the pin here, near <Spot>"` (or `"Pin aim, off the boot"`), and the toggle is `"Drop a pin"` with `aria-pressed`.
  - The skate toggles are named `"Right skate, N marks"`.
  - The details panel is the region `"<Spot> details"`.

## Accessibility rules for UI changes

- Text needs 4.5:1 contrast against its background in both themes. `--text-3` doesn't reach that, so use it for borders and decoration only, and `--text-2` for small text. White text doesn't pass on `--heat-2` (orange); use dark ink there.
- Focus is shown with `outline`, set once in `app.css` (`:focus-visible`). Don't remove it. Inside a container with `overflow: hidden`, move the ring inside (`outline-offset: -4px`) rather than hiding it.
- Groups of choice chips are radio groups. Use `onRadioGroupKeyDown` and `radioTabIndex` from `src/components/roving.ts`, so the group is one Tab stop and arrow keys choose.
- Ids must be unique on the page. The same question can render in Details and in the fix plan, so derive ids from `useId()`, not from the question.
- Layouts must work at 320 px wide and with 200% text: let rows wrap (`flex-wrap`, `auto-fit` grids, `minmax(0, 1fr)`) instead of fixing widths.

Debug a failure with `npx playwright test --ui`, or open the trace path printed in the failure output.
