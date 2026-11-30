# Skate Hotspot

A fit-diagnosis tool for **Bont inline speed skates** (Semi Race III, Eclipse, Slipstream, Vaypor VII) and **urban skates**. Mark where your skate hurts on a 3D skate you can turn, or on a to-scale technical drawing of the boot and frame, answer a few questions, and get a ranked, explained diagnosis with a concrete next change, such as "shift the front of the frame 1 mm toward the big toe" or "stretch the shell outward at the little-toe joint".

The diagnosis is **deterministic**: a rules engine with no randomness and no AI at runtime. The same answers always give the same result, and every finding lists the evidence for and against it and the sources it rests on.

The app has three sections, linked from the header and from the URL hash (`#motion`, `#contribute`):

- **Fit bench**: mark pain, answer questions, get the fix plan.
- **Motion lab**: a 3D skater in a speed-skating tuck, with live data and pressure hot spots. It simulates the stroke for good form and seven common faults, and shows which form would load your marked spots.
- **Contribute**: share your marks, your guess at the cause, and whether each change helped. The data has no name or email attached. See [DATA.md](DATA.md).

**Live site:** https://skaterpain.com

## Deploying

Every push to `main` runs CI (`.github/workflows/ci.yml`). When CI passes, `.github/workflows/pages.yml` builds that exact commit with `npm run build:pages` and publishes it to GitHub Pages at `skaterpain.com`. The custom domain is set in the repo's Pages settings, and DNS is at GoDaddy. The build uses relative paths, so it works both at the domain root and at `ybressler.github.io/skate-hotspot`. A failing build or test never goes live. To redeploy without a new commit, run the "Deploy site" workflow from the Actions tab.

The Pages build (`vite build --mode pages`) also gets what GitHub Pages can't send as headers, from `build/delivery.ts`: a strict Content Security Policy and a referrer policy as `<meta>` tags, plus preloads for the two fonts above the fold. Fonts are self-hosted (`src/styles/fonts.css`), so the site makes no third-party requests. The UI tests run against this same build, so anything the policy blocks fails CI. `public/` holds the link-preview image, icons, web manifest, `robots.txt`, `sitemap.xml`, a `404.html` that sends visitors home, and `/.well-known/security.txt`. That file has an `Expires` date of 2027-11-29, so renew it before then.

Contributions from the public site go to the collection server in `worker/`, a Cloudflare Worker with a D1 database. The Pages build points at it through the repository variable `COLLECT_URL`; without it, contributions stay on the visitor's device. Deploy the Worker with `npm run worker:deploy` (after `npx wrangler login`), check it with `npm run worker:smoke` (local) or `SMOKE_URL=… npm --prefix worker run smoke` (live), and download everything with `npm run export`. Visits are counted anonymously by Cloudflare Web Analytics, with no cookies or personal data, when the repository variable `CF_BEACON_TOKEN` is set. The claude.ai page uses its own database instead.

## Running it

```bash
npm install
npm run dev           # http://localhost:5173
npm test              # engine scenario tests (vitest)
npm run build         # production build in dist/
npm run build:pages   # production build for skaterpain.com (relative paths)
npm run build:single  # everything inlined into dist-single/index.html
```

Design brief for Figma AI: [docs/figma-brief.md](docs/figma-brief.md).

## How it works

### 1. Inputs

- **Pain marks**, one per anatomical spot (18 spots, from the toe tips to the cuff rim), tapped on the 3D skate (`src/components/Skate3D.tsx`) or the 2D drawing. In 3D each spot is a real button laid over the model, so it stays keyboard- and screen-reader-accessible. The Top/Inside/Outside/Rear tabs move the camera, and spots appear from the same angles as in the drawing. Each mark records what it feels like (pressure, sharp, numb, burning, rubbing, cramp), how bad it is (1–3), when it happens (standing, straights, corners, push-off), and how soon it starts. Ankle-bone marks also record whether the pain is below, on or above the bone.
- **Pins**, for pain that isn't on a spot: in 3D, "Drop a pin" and tap the boot (or aim with the arrow keys and press Enter). A pin keeps where it was dropped (fraction of foot length and width, height above the insole, and the drawing view facing it), shows in the drawing too, and is named after, and diagnosed as, the spot nearest to it, so the rules stay the same. Up to 6 per skate.
- **The skate**: Bont speed boot or urban skates (`src/domain/equipment.ts`), size (Bont mm, Bont's older chart, or EU), wheel setup (4×110 or 3×125 for speed, 4×80 for urban), molding history, sessions in the boots, and the frame position at each mount in mm from Bont's baseline.
- **Each foot**: length, width, arch, instep, known bumps, toe room, heel lift, and spots already stretched.
- **Skate tests**: the relaxed-ankle stand, the one-foot glide, and wheel wear.
- **Lacing, insole and socks**, and **technique** observations from a coach or video.

### 2. Hypotheses and evidence (`src/engine/knowledge.ts`)

There are 29 hypotheses across sizing, shell, lacing, footbed, alignment and technique. Each one has:

- a **gate**: it is only considered when relevant, usually when a mark is in the right place;
- **weighted rules**: +3 strong, +2 moderate, +1 weak, negative when the evidence counts against it. Each rule names the inputs it reads, and while those are unanswered it is skipped and becomes a candidate question;
- a plain-language **mechanism**, **fixes**, and **sources** graded A, B or C.

### 3. Scoring (`src/engine/engine.ts`)

- **Score** is the sum of the weights of the rules that fire. 7 or more is *very likely*, 5 *likely*, 3 *possible*. Anything lower is not reported.
- **Opposing hypotheses offset each other.** "Frame too far toward the little toe" and "frame too far toward the big toe" each lose half of the other's score when both have positive evidence.
- **The full plan follows fitting order**: check size, then free and reversible changes, then heat-mold the shell, then frame position, then stretch one spot (the least reversible step). Technique runs in parallel. This order comes from Bont, Powerslide and Bill Begg's guidance.
- **Next change**: fitters change one variable at a time, cheapest plausible fix first. Among fixes for findings within 2 points of the top finding, the engine picks the earliest stage.
- **Questions that sharpen the diagnosis**: unanswered inputs, ranked by how much they could change the leading findings.
- **"I've made this change"** records the change in your answers. A frame move updates the frame position and clears the stand and glide tests so you redo them; a stretch adds the spot to "already stretched". The change is logged, and the next diagnosis builds on it.

### 4. Frame alignment specifics

- Positions are measured from Bont's baseline: **centre of the heel to centre of the 2nd toe**. The "Begg line" preset (heel centre to the gap between the big and 2nd toe) is about 9 mm further toward the big toe at the front mount.
- Moves are **1 mm steps, front mount first**. When the relaxed-ankle stand and the glide agree and the evidence is strong, the rear also moves 0.5 mm (2:1, after Speed Skate PEI).
- **Wheel wear is read as technique, not alignment.** Inside-edge wear on the front wheel means toe-pushing (Begg).
- A **collapsing arch** on the stock insole gets arch support before any frame move (Powerslide).

## Motion lab (`src/motion/`)

- **Kinematics** (`kinematics.ts`): each leg follows keyframed stroke phases: set down under the hip on the outside edge, glide, push sideways while rolling to the inside edge, then recover. The keyframes are interpolated with a periodic monotone cubic. Each skate is posed first and anchored to the ground through its wheels, so a heel-up skate pivots on its front wheel. The leg is then solved to the skate with two-bone IK, and the pelvis drops if a grounded skate would be out of reach. Corner mode leans into a left turn with crossovers.
- **Forms** (`forms.ts`): good form, ankle collapses inward, ankle rolls outward, pushing off the toes, sitting back, upright and bent at the waist, knees falling inside the toes, and corner crossovers. Each links to the diagnosis findings it feeds.
- **Load model** (`load.ts`): turns each frame's pose into load on the 18 spots:
  - the edge angle splits load between the inner and outer walls;
  - the push shifts load to the heel and inner forefoot, which is normal (ISBS);
  - a boot rolled under the shin loads the opposite top of the cuff (Nettracing);
  - a lifted heel rubs the heel counter;
  - landing on the rear wheel hits the heel pad.
- **Matching**: averaging the load over a stride gives a dose per spot. Forms are ranked against your marks by the extra load each puts on your marked spots compared with good form. Pain felt standing still counts less (that's boot shape, not form), and corner-only pain counts mainly toward the corner form.
- **Scene** (`scene.ts`, three.js, loaded on demand):
  - a procedural fitting mannequin;
  - boots built from the same plan outline and side profile as the 2D drawing;
  - rail frames with windows, and lathed wheels;
  - live heat glows, pins on your marks, and HTML data labels with decluttered leader lines.
- This is an illustrative model, not motion capture or measured pressure. Tests in `motion.test.ts` keep it honest: grounded wheels stay on the floor, segment lengths hold, and each form loads the spots the rules predict.

## Data collection (`src/data/`, see DATA.md)

- A versioned, anonymised `Submission` schema:
  - foot measurements rounded and dates kept to the month;
  - the diagnosis and the knowledge-base fingerprint, so data maps to a rule version;
  - your guess at the cause, an optional note (personal details are scrubbed), and outcomes for each change you made.
- A validator that rebuilds each submission field by field.
- Three stores, picked automatically:
  - the published page's shared database: each contributor writes only their own document, and the owner and editors read all of them;
  - an HTTP endpoint set by `VITE_COLLECT_URL`;
  - local-only storage.
- An owner dashboard with JSON export.

## Skates (`src/domain/equipment.ts`)

Each boot profile sets the sizing system, the molding method and the frame mount, and every rule reads those from the profile.

- **Molding method:**
  - Eclipse: oven at 85 °C;
  - Slipstream and Vaypor VII: heat gun only (Bont says never use an oven);
  - Semi Race III: not moldable;
  - urban: liner only.
- **Frame mount:**
  - Bont boots use a slider or mounting blocks;
  - urban UFS mounts are fixed, so the fix is a cant shim instead of a frame move;
  - urban 165 mm and Trinity X mounts can shift sideways.

The frame drawing in 2D and 3D shares one arched, trussed rail profile (`src/domain/frameShape.ts`).

## Bont Eclipse facts used (`src/domain/bont.ts`)

- An inline-only, low-cut entry racing boot, launched in early 2026 to replace the Jet.
- **2026 sizing**: the size number is the longest foot it fits, in mm (size 265 fits 261–265 mm), in 5 mm steps. **One width only**, with a charted foot-width range per size. The full chart is in the code.
- **Mounts**: sizes 195–215 use 165 mm mounts; larger sizes use 195 mm. The mounts are sliders, with lateral adjustment.
- **Heat molding**: 85 °C / 185 °F for 15–20 min, then stand with knees slightly bent, 5–10 min cooling on the feet, 24 h cure. The boot is only partly moldable and has no thermoplastic in the heel.
- **Warranty** excludes overheating damage and damage from washers between boot and frame.

## Known limits

- Bont doesn't publish the slider travel range or stretch limits for carbon. The app warns rather than enforcing a limit.
- The corner-wall mapping (left skate loads its outer wall, right skate its inner wall) is reasoning from mechanics, and its sources are graded C.
- No controlled study links lateral frame position to pain (Dunne et al. 2026). Alignment guidance is manufacturer and coach consensus.
- This is a fitting aid, not medical advice. Red-flag symptoms (lasting numbness, colour change, sharp pain on a bone that worsens each session, a hot swollen bursa, Achilles swelling) are flagged for a clinician.
- Not affiliated with Bont.

## Project layout

```
src/
  domain/      types, Bont data and size chart, sizing analysis, zones, foot/boot geometry
  engine/      knowledge base, scoring engine, fixes, red flags, sources, tests
  state/       session store (localStorage), example session, answer helpers
  components/  skate drawing (plan, inside, outside, rear), setup panel, mark editor, report, contribute view
  motion/      3D motion lab: stroke kinematics, load model, forms, three.js scene, UI
  data/        submission schema, anonymiser, validator, stores, aggregation
  styles/      design tokens (light and dark) and app styles
```
