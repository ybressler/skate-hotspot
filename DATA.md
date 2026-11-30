# Contributed data

Skate Hotspot can collect what skaters share about their pain: where it hurts, what the fix plan concluded, what they think the cause is, and whether the changes they made helped. The rules in the knowledge base come from manufacturers, coaches and boot fitters, and none of them have been checked against real outcomes. This data is what can check them.

Code lives in `src/data/`. The form is `src/components/contribute/`.

## What a submission contains

Schema version 1 (`src/data/schema.ts`). Every field is optional unless marked required.

| Field | Contents | Why it's needed |
|---|---|---|
| `schemaVersion` (required) | `1` | Lets later readers migrate old entries |
| `appVersion` (required) | e.g. `0.3.0` | Which app build produced it |
| `knowledgeVersion` (required) | e.g. `kb-1a2b3c4d`, a fingerprint of the rules | Ties `diagnosis` to the exact rule weights that produced it |
| `createdMonth` (required) | `YYYY-MM` | Coarse timing without an exact date |
| `boot` | kind (speed or urban), model (a Bont speed boot, or urban), size (Bont mm or EU), wheels, molding history, sessions in the boots | Context for fit findings. Schema v2 added kind and model; v1 was Bont Eclipse only |
| `skater` | experience, insole, socks, lacing pattern and tension, technique flags (yes/no/unsure) | Inputs the rules read |
| `feet.L`, `feet.R` (required) | foot length (nearest 5 mm), width (nearest 2 mm), arch, instep, bumps, skate tests, stretched spots, frame position (nearest 0.5 mm), pain marks, and the diagnosis | The core signal |
| `feet.*.marks` | spot, sensation, severity 1–3, when it happens, how soon it starts, and for ankle bones where on the bone. A pin dropped in 3D also has `pin`: `u` (fraction of foot length from the heel) and `v` (fraction of width, + lateral) to 0.01, `h` (mm above the insole) to 1 mm, and `view` (`plan`, `medial`, `lateral` or `rear`); its spot is the one nearest the pin. At most 6 pins per foot | Where it hurts, including between the spots |
| `feet.*.diagnosis` | top 5 findings (id, score, confidence), the next change suggested, count of red flags | What the rules concluded |
| `why.causes` | any of: boot shape, boot size, frame, lacing, footbed, technique, not sure | The skater's own view, to compare with the rules |
| `why.note` | up to 500 characters, scrubbed of contact details | Context the structured fields miss |
| `outcomes` | per change made: action id and title, side, month, result (helped / partly / no change / worse / too early) | The labels that can calibrate the rules |
| `consent` (required) | three agreements, all `true`, plus the consent text version | Proof of what the person agreed to |

### What is never collected

Names, emails, phone numbers, account handles, exact dates, location, device or browser details, or the app's internal mark ids. The validator rebuilds every submission field by field, so an unexpected field can't slip through, even from a modified client.

## Privacy decisions

- **Rounding.** Foot length is rounded to 5 mm, one Bont size step, and width to 2 mm. Frame offsets are rounded to 0.5 mm, the precision the app recommends anyway. A pin's position is rounded to 0.01 of the foot's length and width (about 3 mm and 1 mm) and 1 mm in height, enough to tell spots apart, coarser than the app keeps it. The validator rounds too, so the collection server refuses anything more precise.
- **Month only.** `createdMonth` and outcome months are kept to `YYYY-MM`.
- **Note scrubbing.** `scrubNote()` replaces emails, links, @handles and digit runs of 7 or more (phone numbers) with `[removed]` before sharing. The form shows a warning when it will remove something. Short numbers like "265 mm" are kept.
- **Linked, not named.** In the claude.ai page, each contributor's entries sit in one document keyed by an opaque account id. That id is what lets a person see, update and delete only their own entries. The page never stores a name or email, and it doesn't declare the `profile` or `email` scopes, so the page can't resolve ids to people. This is pseudonymous, not anonymous: the form says plainly that the page owner can read entries.
- **Transparency.** The form shows the exact JSON that will be sent, live, before anything is shared.
- **Shared data is untrusted.** Every entry read back from storage is validated again before it is shown or counted, and all of it is rendered as text.

### Consent text (version 3)

One box, which must be ticked before the Share button works:

> Share this without my name or email. I’m 16 or older and understand this is a fitting aid, not medical advice.

Ticking it records all three conditions in the submission (`shareAnonymously`, `ageOver16`, `notMedical`), with `version: 3`. Version 2 asked for the same three things as three separate boxes; version 1 had only the claude.ai wording. If the wording changes, bump `CONSENT_VERSION` in `schema.ts`. Pins didn't change it: the box doesn't list fields, a pin is part of a mark ("your marks" in the Shared line), and the disclosure says how pins are rounded when there are any.

Next to the button, two lines say what is shared and what never is. A "What’s shared, exactly" disclosure holds the rest, depending on where the entry goes, plus the exact JSON:

- **Collection server** (skaterpain.com): the database is the site owner's on Cloudflare and only the owner reads it; there is no account, only a random id kept in this browser to see and delete your own entries; the IP address isn't stored.
- **The claude.ai page**: entries are linked to an opaque account id and the page owner can read them.
- **Everywhere**: foot length is rounded to 5 mm and width to 2 mm, dates are kept to the month, and entries can be deleted at any time. When Web Analytics is on, it adds that visits are counted anonymously by Cloudflare.

## Where it is stored

`connectStore()` in `src/data/store.ts` picks the first that works:

1. **claude.ai shared database** (`stores/artifactDb.ts`), used when the page runs as a claude.ai artifact and the viewer is signed in.
2. **Collection server** (`stores/http.ts`), used when `VITE_COLLECT_URL` is set at build time. skaterpain.com uses the Worker in `worker/`.
3. **This browser** (`stores/local.ts`), used otherwise, for example in `npm run dev`. The UI says "Saved on this device only".

All three implement the same `ContributionStore` interface, so the form doesn't care which one it has.

### claude.ai shared database

Layout: one document per contributor at `submissions/<viewer id>`, shaped `{ entries: [{ id, submission }], updatedMonth }`. Each person can keep up to 40 entries, which stays well under the store's 256 KiB document limit.

Capabilities to declare when publishing:

```json
{
  "db": {
    "rules": [
      { "path": "submissions", "read": "admin", "write": "owner" },
      { "path": "submissions/{self}", "read": "interact", "write": "interact" }
    ]
  },
  "user": {},
  "downloads": true
}
```

What each role can do:

| Role (share menu) | Level | Can do |
|---|---|---|
| Owner | `owner` | Read every contributor's document, delete junk, export |
| Editor | `admin` | Read every contributor's document, export |
| Contributor | `interact` | Add, read, update and delete only their own entries |
| Viewer, Commenter, outside visitor | `view` | Use the fitting tool. Can't contribute, and the form explains why |
| Signed out | none | Use the fitting tool. The form falls back to this browser |

To collect from other people, share the page with **Contributor** access, or organization-wide. View-only sharing lets people use the fitting tool but not contribute.

`self` is a rule, not encryption. Whoever can publish the page could later publish looser rules or different code and read what's stored. That's true of any server, and the form's wording ("the owner of this page can read it") doesn't promise more.

### Collection server (`worker/`)

skaterpain.com sends contributions to `skaterpain-collect`, a Cloudflare Worker with a D1 database named `skaterpain`. The Pages build reads its address from the repository's Actions variable `COLLECT_URL`.

What it stores, one row per submission (`worker/migrations/0001_init.sql`): a server-made id, the SHA-256 of the contributor token, the month, schema and rule versions, and the validated submission as JSON. No IP address, no exact time.

| Command | What it does |
|---|---|
| `npm run worker:smoke` | Runs the Worker on `wrangler dev` with a local D1 and checks submit, list, outcomes and withdraw |
| `SMOKE_URL=https://… npm --prefix worker run smoke` | The same checks against the live Worker; the test entry is withdrawn at the end |
| `npm run worker:deploy` | Applies D1 migrations and deploys (needs `npx wrangler login`) |
| `npm run export` | Downloads everything to `data-exports/` (gitignored) as the app's JSON export shape plus a CSV (a mark is `zone:sensation:severity`, and a pin adds `@u/v/h/view`); spreadsheet formulas in notes are defused |
| `npm run worker:dev` | Local server for `npm run dev` with `VITE_COLLECT_URL=http://localhost:8787` |

Limits: 6 writes and 60 reads a minute per visitor (approximate, per Cloudflare location), 32 KB per request, 40 entries per contributor. The server also answers `GET /stats` with the total count and nothing else. Security details are in SECURITY.md.

**Deploy order for schema changes.** The Worker bundles the validator from `src/data/`, and it refuses any submission the validator would change, including fields it doesn't know. So when the app starts sending a new field (pins, in app version 0.3.0), deploy the Worker first (`npm run worker:deploy`, then the live smoke test, whose submission includes a pin), and only then merge to `main`, which publishes the site. The other order makes every share with a pin fail with "invalid" until the Worker catches up. A newer Worker is fine with an older page, since new fields are optional. Adding an optional field doesn't change `schemaVersion`: stored entries stay valid, and the validator refuses any other version.

Any server can implement the same contract. Set `VITE_COLLECT_URL=https://your.server/api` at build time. It must be `https://`, or `http://localhost` for development, with no username, password, query or fragment. The public build's Content Security Policy allows `fetch` to that origin and no other. The contributor id is a random token the browser keeps in `localStorage`. It isn't derived from anything about the person.

The client sends no cookies (`credentials: 'omit'`) and no referrer, refuses redirects, and gives up after 15 seconds. It accepts only `application/json` replies under 1 MB, and it validates every entry and id the server returns before showing it.

| Method and path | Body | Response |
|---|---|---|
| `POST /submissions` | `{ contributor, submission }` | `{ id }` |
| `GET /submissions?contributor=<id>` | | `{ entries: [{ id, submission }] }` |
| `DELETE /submissions/<id>?contributor=<id>` | | `204` |
| `PUT /submissions/<id>/outcomes` | `{ contributor, outcomes }` | `204` |

The server should:

- run the same validation (`validateSubmission` can be imported directly, as `worker/src/handler.ts` does), and refuse anything it would change;
- only let a contributor id touch its own entries;
- never log IP addresses next to submissions;
- send CORS headers for the page's origin (`https://skaterpain.com`), without `Access-Control-Allow-Credentials`;
- return ids matching `[A-Za-z0-9_-]{1,64}` and `content-type: application/json`;
- return `429` when rate limiting. The client shows "Too many requests".

Reading all submissions back is an admin task for the server, so this adapter doesn't offer the dashboard.

## Reading the data back

- **On the page.** The owner and editors see a "Collected data" panel: totals, where skaters hurt, the leading finding per skate, what skaters think the cause is, and an outcomes table per change. **Export JSON** downloads everything as `skate-hotspot-contributions-YYYY-MM.json`, shaped `{ format, schemaVersion, exportedMonth, count, submissions }`.
- **Through Claude.** Claude can read the page's database on request (collection `submissions`) and analyse it.
- **In code.** `aggregate(stored)` in `src/data/aggregate.ts` is the pure summary the dashboard uses.

## Using it to calibrate the rules

Outcomes are the labels. Some directions, all doable with a modest number of entries:

1. **Per-action success rate.** For each action id (grouped by the part before `:`), compare helped + partly against no change + worse, excluding too early. Actions that rarely help are candidates for a later stage or a caveat.
2. **Per-hypothesis precision.** For each submission where the next change came from hypothesis H and has an outcome, "helped" counts as evidence H was right. Precision per H, bucketed by score, shows whether the 7 / 5 / 3 confidence thresholds mean what they claim.
3. **Rule weights.** Treat each rule that fired as a feature and the outcome as the label. Fit a simple logistic model per hypothesis and compare the fitted coefficients with the hand-set +3 / +2 / +1 weights. Change weights only where the data is strong, and bump `knowledgeVersion` when you do.
4. **Disagreement.** Where skaters' `why.causes` and their notes disagree with the leading finding, and the plan's change didn't help, there may be a missing hypothesis.
5. **Version hygiene.** Always group by `knowledgeVersion`. Findings from different rule versions aren't comparable.
