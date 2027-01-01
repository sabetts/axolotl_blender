# AGENTS.md — working on Axolotl Blender

Read this before changing code. It is the short map for future agents. Exact mechanics live in
[`docs/RULES.md`](docs/RULES.md); the testing/tooling handbook is in [`docs/TESTING.md`](docs/TESTING.md).

## What this is

Axolotl Blender is a portrait-first, single-player tilt-and-tumble axolotl-merge physics game.
It is a themed evolution of the Fruit Jumble codebase (same deterministic engine and single-file
build). A batch of axolotl eggs and young morphs drops into a glass tank; you tip your phone (or
drag / use arrow keys) to tilt gravity and tumble matching axolotls together before the next
batch arrives on a countdown — or dump it early once the batch has landed. Two of a kind merge
into the next life stage, from **Egg** through **Hatchling**, colour morphs and textures, all the
way to **Emperor axolotl**. Every fifth batch is a boss wave of fuse axolotls that must be bumped
together and burst before a timer runs out. Keep everyone below the waterline or they dry out.
Egg and Eyed egg stay round egg jelly with no rig; the round Hatchling larva keeps its round
silhouette but already has the same segmented body plus the full jointed rig, and older
axolotls are drawn procedurally as **long, lizard-y segmented jointed ragdolls**: a wide head on
a neck joint, a chain of three articulated body segments, four finned tail links, two-joint arms
and legs attached to body segments, and gills. Every joint lags, bends, flops, swings and droops
as bodies tumble.

It compiles from small, dependency-free source files into **one self-contained `index.html`**
that runs directly from disk or any static host. There is no backend, framework, bundler,
runtime package, external asset, font, CDN, analytics, account or network call. Keep it that way
unless the user explicitly changes the product direction.

Primary product goals, in order:

1. A first-time phone player understands “tilt the tank to tumble axolotls, match two of a kind
   to evolve them, keep them underwater, survive the next batch” immediately.
2. Tipping, tumbling, merging, ragdoll limbs and batch arrivals feel juicy and responsive.
3. The waterline rule and next-batch countdown are clear, fair and visibly warned before a run ends.
4. One file works offline on ordinary phones, small screens and desktop; drag and keyboard always
   work as fallbacks if orientation sensors or permission are unavailable.
5. Rules are deterministic and testable; debugging and tuning tools are committed alongside the game.

## First commands

```bash
npm install                       # dev dependency only (@playwright/test)
npm run build                     # src/ -> index.html (commit the result)
npm run test:unit                 # engine/rules/RNG/FX/replay/build/tools — fast, no browser (92 tests)
npm run test:e2e                  # Playwright phone/small/desktop tests + screenshots (37 tests)
npm test                          # check:build + unit + e2e (does not rewrite index.html)
npm run test:all                  # build then test
npm run simulate -- --games 25 --seed sim
npm run fixture                   # verify tests/fixtures/smoke-replay.json
npm start                         # build + serve http://127.0.0.1:8080/
```

Screenshots land in `test-results/screenshots/` (gitignored).

## Architecture map

| Path | Responsibility |
|---|---|
| `src/index.template.html` | HTML shell: compact single-row HUD (Score/Best/Next batch button with label + countdown + `#N`/boss `K left` badge/Menu button), stage canvas, top pill stack (boss pill with visible hint + danger pill “Back in the water!”), hint, start/menu/game-over dialog cards. Menu holds Waterline + Fuse axolotls legends (`#boss-mini` canvas), Resume, Start over, Recenter tilt and Sound; start/over cards have a corner Sound toggle. No debug markup; build markers `<!-- INLINE_STYLES -->`, `<!-- INLINE_SCRIPTS -->`. |
| `src/styles.css` | Phone-first aquarium/axolotl design system (cream cards, teal chrome, pink primary buttons), overlay cards, mini tank legend, debug panel, safe areas, reduced motion. |
| `src/js/tiers.js` | Axolotl life-stage ladder: ids, names, radii, palette (`color/dark/light/accent/iris`), batch weights, merge points, and collision silhouette circles (`SHAPES`). |
| `src/js/rng.js` | Explicit-state mulberry32 (`rngState` on game state), seed hashing (default `axolotl-blender`), weighted pick. |
| `src/js/engine.js` | Pure deterministic rules (unchanged physics from Fruit Jumble, themed names): `createGame`, `start`/`pause`/`resume`/`togglePause`, `setTilt`/`gravityDir`, batch scheduling/spawning (`forceNextBatch`, `requestEarlyDump`, `batchSizeFor`, `batchIntervalFor`, `bossCountFor`, `bossTimeForCount`), boss-wave fuse axolotls + annihilation, `addAxolotl`/`addBossAxolotl`, `step`, `advance`, `run`, `countOverfull`. Owns `WORLD`, `CONFIG`, fixed timestep, closed-tank boundaries, compound-circle collisions, merges, score, waterline timer, boss timer/overReason. |
| `src/js/fx.js` | Cosmetic-only bubbles/particles, merge scale pops, pop rings, floating score/combo text, screen shake; cyan/magenta boss effects. May use randomness and real time; never feeds the engine. |
| `src/js/audio.js` | Zero-asset Web Audio synth blips; lazy context, gesture unlock, mute-safe. |
| `src/js/render.js` | Canvas renderer: room backdrop + glass aquarium tank with air/water/waterline, light shafts, seaweed, rocks, pebbles and `AXOLOTL BLENDER` nameplate; animated water surface + ambient bubbles; procedural segmented-lizard art for all 13 morphs (egg jellies → round-proportioned Hatchling larva on the same 3-body + 4-tail-link rig → long horizontal/vertical/diagonal segmented lizards → Emperor), fuse axolotl art, **jointed ragdoll rig simulation** (neck, 3-link body chain, two 2-joint arms, two 2-joint legs, 4-link tail, gills), preview/ladder/waterline-mini canvases, offscreen scene + head/segment/limb sprite caches. |
| `src/js/debug.js` | Creates the debug panel on demand and wires `window.__axolotlBlender` (including `ragdoll()`); `init()` is called only for `?debug=1`. |
| `src/js/main.js` | App loop, tilt input (device orientation with calibration/permission, drag, keyboard), early-dump button/Space/Enter, HUD/DOM, overlay cards, focus trap, audio/fx dispatch, persistence (`axolotlblender.*` keys), debug API. |
| `tools/build.mjs` | Reads template + CSS + JS in `JS_ORDER`, inlines, validates, writes `index.html`; `--check` verifies freshness. |
| `tools/serve.mjs` | Dependency-free server for `/`, `/index.html`, `/health` (`{"ok":true,"game":"axolotl-blender"}`). |
| `tools/simulate.mjs` + `tools/lib/` | Deterministic tilt bot (`tumble-v3`), replay recorder/replayer, state hash, fixture helpers, simulator CLI. |
| `tools/replay.mjs` | Fixture verify/record/summary CLI. |
| `tools/probe.mjs` + `tools/README.md` | Single-seed diagnostic timeline/probe CLI and index of developer tools. |
| `tests/unit/` | Node tests: tiers/RNG, engine, fx, build, replay, tools. |
| `tests/e2e/` | Playwright gameplay (incl. per-chain ragdoll articulation), silhouette/layout/visual specs loading `file://.../index.html` directly. |
| `tests/fixtures/smoke-replay.json` | Full tilt-bot (`tumble-v3`) game: seed, tilt actions, expected metrics + state hash. |
| `docs/` | `RULES.md`, `TESTING.md`, `REVIEWS.md`, `screenshot-play.png`. |

Load order in `tools/build.mjs#JS_ORDER` is explicit:
`tiers.js → rng.js → engine.js → fx.js → audio.js → render.js → debug.js → main.js`.
Every module attaches to `globalThis.AxolotlBlender`.

## Non-negotiable invariants

### Engine and determinism

- `src/js/engine.js` is pure data + fixed-step logic. No DOM, canvas, wall clock, `Date.now`,
  `performance.now`, `Math.random`, storage or network. Browser loop, Node tests, simulator and
  replay tool all call the same engine.
- RNG state lives in game state (`state.rngState`) and is the only source of gameplay
  randomness. Equal seeds + tilt scripts produce identical states and hashes. Default seed is
  `axolotl-blender`.
- Fixed step is 1/120 s. `advance(state, dt)` caps realtime deltas at 0.1 s / 12 steps.
  `run(state, seconds)`/`step(state, dt)` are exact helpers.
- World constants (`WORLD.W=448, H=772, LEFT=42, RIGHT=406, TOP_Y=24, RIM_Y=178, FLOOR_Y=730`)
  and `CONFIG` values are gameplay. The tank is closed on all four sides; the region above
  `RIM_Y` is the drying headroom / air, below it is water.
- Tilt mapping: `roll = tx * π/3`, `gx = sin(roll)`, `gy = cos(roll) * (1 + ty * 1.5)`,
  normalised, times `GRAVITY 2100`. Tilt is hashed.
- Batches, boss waves, merge rules, bounce thresholds, spin rules, incoming exemption, overfill
  timer and solver constants are exactly those documented in `docs/RULES.md`. Do not change them
  silently: fixtures, engine tests and simulator outcomes depend on them.
- Tiers: 13 stages, strictly increasing radii, first five dealable (weights 34/26/19/13/8 sum to
  100), tier 12 Emperor never merges, merge points `t*(t+1)/2`. Ids are
  `egg, eyedegg, hatchling, leucistic, golden, wild, melanoid, copper, glow, piebald, silver,
  mosaic, emperor`.
- Collision silhouettes (`tiers.SHAPES`): single centred circles for Egg, Hatchling, Pink
  axolotl, Melanoid, Copper, Glow; compound circles for Eyed egg (3), Golden (8 horizontal
  segmented chain), Wild (9 crescent), Piebald (8 diagonal chain), Silver (8 tall vertical chain),
  Mosaic (8 horizontal chain), Emperor (8 diagonal chain). Core body/head art must match these
  extents (0.94–1.22× sideways/below, decorative top ≤1.35R); compound collision coverage ≥93%
  by art; decorative art outside the union ≤30% of the in-bounds footprint. The E2E silhouette
  audit enforces this. These five compound shapes were deliberately updated with the segmented
  lizard redesign; the fixture and simulator baseline were regenerated accordingly.
- `render.WORLD_BOTTOM_MARGIN = 40` CSS px stays reserved below the fitted world; a thumb there
  must not tilt the tank.
- `index.html` is generated and **committed**. Every commit that changes `src/` or
  `tools/build.mjs` includes the rebuilt artifact. Build stays deterministic and dependency-free;
  keep all negative validator tests passing. Payload limit is 320 KB.
- Debug hooks and inspector DOM are created only inside `debug.init()` when `?debug=1`.

### Client / UX

- Input priority: active drag → held tilt keys → live device orientation → debug-pinned tilt →
  neutral; smoothed at `TILT_SMOOTH_RATE = 16/s`; sensor expires after 900 ms; neutral hold
  calibrated on first event after Play/Resume/Recenter. Don't regress the drag/keyboard/sensor
  fallbacks or the 44 px touch targets.
- Dialogs are real modal cards; HUD and canvas are `inert` while one is open; focus is trapped.
  Data-testids used by tests: `play, score, best, next-name, batch-num, waterline-legend, boss-legend,
  resume, restart, recenter, again, over-score, over-best, over-biggest, over-batches, over-time,
  game, next-card, next-label, boss, danger, …` (keep them).
- Player-facing copy (keep consistent in template/main/tests/docs):
  - Tank (not crate); waterline; “Back in the water!” danger pill; “Too dry!” game-over eyebrow.
  - Boss: “Boss wave!”, hint “Bump two fuse axolotls together to burst them!”, failure eyebrow
    “Boss wave failed!”, announcement “Fuse axolotl burst.” / “Boss wave N cleared!”.
  - Start lede: “Tilt the tank — tip your phone or drag…” and a ladder canvas of all 13 stages
    (their names live in the canvas `aria-label`).
  - Menu legends: **Waterline** (“Keep axolotls below the line for 5 seconds or they dry out!”)
    and **Fuse axolotls** (“Every fifth batch sends fuse axolotls. Bump two together to burst
    them in time!”).
  - Hint fallback: “Drag to tilt the tank”.
- Persistence keys: `axolotlblender.best.v1`, `axolotlblender.muted.v1`. Legacy `shakeit.*` and
  `fruitjumble.*` keys are deliberately ignored (tested; old values stay untouched).
- Layout must fit without scrolling or overflow at 320×568, 390×844 and 1280×800. The start
  logo is stacked on two lines (`.logo` flex column); under `max-height: 640px` the ladder is
  40 px tall and menu legends are compact.
- Respect `prefers-reduced-motion`: no screen shake, heavy particles, animated danger dashes or
  ragdoll simulation; danger state and values remain readable.
- FX/audio failures must never throw into the game loop; audio starts only after a gesture.

### Renderer, art and ragdoll

- Renderer reads engine bodies/state only; it never mutates engine state. Appendage motion is
  cosmetic. Ragdoll state lives in `createRenderer`'s `ragdolls` Map keyed by body id.
- Egg and Eyed egg draw only their egg-jelly torso; Hatchling onward are jointed, multi-segment
  lizard axolotls. Art geometry lives in `LIZARD` (`src/js/render.js`): each morph defines
  `head`/`neck`, an 8-point rest skeleton `points` (3 body links `P0→P1→P2→P3` + 4 tail links
  `P3→P4→P5→P6→P7`), `bodyWidths` (3), `tailWidths` (4), `gills`, two `arms` + two `legs` attach
  specs (`seg`, `along`, `side`, optional `rest`/`len`/`width`/`sideFrac`), and optionally
  `limbsFront`. `getArtSpec` derives per-link rest angles/lengths (`makeSpine`), and
  `buildLizardRig` derives body/tail chains and limb roots/attach metadata from the same skeleton
  so art and physics stay aligned. Hatchling keeps round larva proportions with a visible curled
  segmented body and stubby limbs; Pink/Melanoid/Copper/Glow are long diagonal segmented lizards
  curled inside their circle silhouette; Golden is a long horizontal profile swimmer with big
  readable eyes and a trailing finned tail; Wild is a segmented olive crescent with head left and
  finned tail curling out right; Piebald is a diagonal patchwork lizard, Silver a tall vertical
  silver lizard, Mosaic a long horizontal tiled lizard, and Emperor a long diagonal violet lizard
  with crown. Their rest spines are gently curved (adjacent body links under ~37°), with the tail
  doing the remaining curl. Each body segment is a rounded capsule painted with morph-specific
  pattern detail (`drawBodySegment`/`paintSegmentDetail`); tails are 4 tapering capsules plus a
  live outer-side fin membrane and tip fluke drawn behind the spine (`drawTail`, first tail link
  trims its root cap so no ink arc shows on the body). Draw order in `drawRiggedBody`: gills
  (behind, in head-local frame), arms and legs (rooted on moving body segments; behind the body
  rim on circle/crescent morphs, in front on Golden/Piebald/Silver/Mosaic/Emperor via
  `limbsFront` so they stay visible; `gillsFront` likewise draws both gill trios over the body
  on those five morphs), body segments front→back, tail from the body end, head on
  its neck joint on top. `drawTorso` only draws Egg/Eyed egg jelly; `drawHead` dispatches
  upright/golden/wild head art (boss uses `drawBossHead`). `drawBossAxolotl` draws the fuse
  axolotl (geometry from `bossTierIndex()`, normally tier 3: dark violet segments and head, cyan
  fissures, magenta/cyan gills, slit-pupil yellow eyes, jagged grin, aura) and must stay distinct
  from the normal Pink axolotl.
- Ragdoll: every hatched rig (Hatchling onward; Egg and Eyed egg have none) has a springy neck
  joint (rest `-π/2`), 6 gills (or the one-sided Golden/Wild trio) parented to the head, a
  3-link body chain, two 2-joint arm chains (shoulder/elbow), two 2-joint leg chains
  (hip/knee), and a 4-link tail chain. Each joint is a damped pendulum in world-angle space:
  `acc = -k*clamp(wrap(pos - parentTarget), -limit, limit) - c*(vel - parentVel) + grav*(E_y*cos(pos) - E_x*sin(pos))`,
  where body roots target `body.angle + rest` with `body.spin`, limb roots target their attached
  body link (`pose.bp[seg] + (rest - bodySeg.rest)`) with that link's velocity, children target
  `parentPos + (rest - parentRest)` with `parentVel`, gills target `headOrient + rest` with
  `headVel` (`headOrient = headPos + π/2`), and the tail root targets the last body joint
  `bodyLastPos + (tail.rest - bodyLast.rest)` with `bodyLastVel`. Springs: head
  `k=78,c=4.2,grav=5`; gills `k=30,c=2.0,grav=26`; upper limbs `k=48,c=3.0,grav=24`; lower
  limbs `k=38,c=2.8,grav=26`; body links `k=64,c=7.0,grav=10` (`k×0.85,c×0.9,grav×0.85` for
  links 2–3); tail links `k=36,c=4.8,grav=13` (`k×0.85,c×0.85,grav×0.8` for links 2–4).
  Joint limits: body links clamp to ±0.65 rad from their parent rest bend, tail links ±0.65 rad,
  and arm/leg joints ±0.9 rad (`seg.limit`, applied to the error and to the integrated angle,
  damping velocity to the parent at the hard stop). Limb roots follow their attached body
  segment's flopped position/orientation (`seg`/`along`/`side`) so limbs rotate with the spine.
  Effective gravity is `gravityDir - 1.5*clamp(accel/GRAVITY)` in g units clamped to 3.2g.
  Advance with `state.time` deltas clamped to 50 ms (two substeps above ~14 ms); initialise new
  bodies at rest (`pos = angle + rest`, `vel = spin`); prune stale ids; clear on time reset/new
  game; skip simulation and draw rest angles under reduced motion. `getRagdollDebug()` may be
  exposed for tests only via the debug hook.
- Static backdrop/tank and head sprites are cached offscreen per view/resolution (`1.25R`
  half-size, `coreCache` capped at 64 entries). Body-segment (`b0..b2`), gill (`g0..`),
  arm/leg-segment and tail-segment (`t0..t3`) sprites are cached as joint-local sprites per
  morph/limb/`R`/pixel size via per-view/tier providers and drawn rotated about their joint
  (tail fin membrane and water stay live); the limb cache clears with the scene cache and is
  capped at 480 entries. Reduced motion still draws all joints at rest angles — it only skips
  the simulation. Shake shifts the cached scene over a static base.
- Scene must keep the waterline at `RIM_Y` visually readable in normal play, while the red
  dashed danger line and dry wash appear **only** while `overfillTimer >= DANGER_VISIBLE_AFTER`
  (0.1 s) and the game is playing. No permanent red line across the tank in normal play.
- The tank's nameplate text reads `AXOLOTL BLENDER`; the water/air split, glass frame, hood lamp,
  seaweed, rocks, sand bed and cabinet match the screenshots in `test-results/screenshots/`.

### Tests, tools and docs

- Engine rule changes → unit tests in `tests/unit/engine.test.js`; tier data changes →
  `tests/unit/tiers-rng.test.js`; UI/input/timing/ragdoll → Playwright; build/tooling → unit.
- E2E tests load the built artifact via `file://` with the request guard; do not replace with a
  dev server.
- `.github/workflows/pages.yml` (**Deploy Axolotl Blender to GitHub Pages**): on pushes to
  `main`/`master`, PRs and manual dispatch it runs `npm ci`, `npm run check:build`,
  `npm run test:unit` and `npm run build` on Node 22, asserts `index.html` is the self-contained
  Axolotl Blender page, and packages `_site/index.html` + `.nojekyll`. Non-PR runs deploy to
  GitHub Pages (`pages: write`, `id-token: write`, serialized on the `pages` concurrency group);
  PRs only verify. Keep the title assertion and payload checks if the template changes.
- `tools/simulate.mjs` must fail non-zero on non-terminating or insane games. Current baseline
  (`--games 25 --seed review`, after the Round 4 segmented-lizard silhouette change): 25/25
  finished, 0 failures, median time 273.2 s, score 4,141, batches 40, boss waves 8, merges 371;
  top tiers Silver 12 / Piebald 8 / Glow 5; endings overfill 17 / boss 8. Fixture
  `tests/fixtures/smoke-replay.json` ends overfill at 235.1 s (28,212 steps), 39 batches, 7 boss
  waves, 351 merges, score 3,899, top Piebald, stateHash `cyrb53:1fb1b3230f2ab5`. Regenerate only
  for intentional engine/bot changes and explain why.
- Keep `README.md`, `AGENTS.md`, `docs/RULES.md`, `docs/TESTING.md` and `tools/README.md` in sync
  with code. Record independent review rounds in `docs/REVIEWS.md`.

## How to make common changes

### Add or retune an axolotl stage / morph
1. Edit `LIST` in `src/js/tiers.js`: unique `id`, display `name`, increasing `r`, palette
   (`color, dark, light, accent, iris`), non-negative weight. Keep five dealable stages unless
   intentionally changing progression; weights must sum to 100. Add matching circles to `SHAPES`
   (or keep a centred single circle with `r === radius` for the fast path).
2. Add/extend art in `src/js/render.js`: a `LIZARD` spec (head/neck, 8 skeleton points, body and
   tail widths, gills, two arms + two legs attach specs) and any morph pattern branch in
   `paintSegmentDetail`/`paintDetail`/head art; rigs derive from the same spec. Core art extents
   must satisfy the silhouette audit allowances (body segments should cover compound silhouettes
   ≥93%); gills, limbs and tail are decorative.
3. Update the ladder aria-label in `src/index.template.html`, `tests/unit/tiers-rng.test.js`
   (names/ids/weights/shape counts) and `docs/RULES.md`.
4. `npm run build`, run silhouette audit + full suites, regenerate the fixture
   (`node tools/replay.mjs --write-fixture tests/fixtures/smoke-replay.json --seed fixture-smoke-1 --max-time 600`),
   run the simulator, review screenshots, update `docs/screenshot-play.png` if the hero art changed.

### Tune physics, tilt, batches, waterline or boss waves
1. Change constants only in `src/js/engine.js` (`CONFIG`/`WORLD`) unless the rule changes.
2. Run `node --test tests/unit/engine.test.js`; adjust only old tuning encodings, never weaken
   invariants without a rules reason.
3. Regenerate the replay fixture deliberately; run `node tools/simulate.mjs --games 25 --seed review`
   and report length/score/batches/boss/merges/top-tier/failure numbers.
4. Build, run e2e, update `docs/RULES.md`, `docs/TESTING.md` example output, `README.md`,
   `AGENTS.md`.

### Change UI, input, copy or dialogs
1. Keep `data-testid` hooks or update tests deliberately.
2. Update `src/index.template.html`, `src/styles.css`, `src/js/main.js` (and `render.js`/`fx.js`
   if canvas/FX changes). Preserve focus trap, touch targets, ARIA labels, sensor permission
   fallbacks and reduced motion.
3. Run `npm run test:e2e`, inspect every screenshot at 320×568, 390×844 and 1280×800.
4. Keep all player-facing copy listed above consistent across template, main.js and tests.

### Tune art, ragdoll or the tank scene
1. Edit `src/js/render.js`. Verify `drawAxolotl(ctx, tier, x, y, R, 0)` (rest pose) stays within
   silhouette extents; use `npx playwright test -g "axolotl art matches"` for numbers.
2. Art geometry lives in `LIZARD` and `getArtSpec`; rigs derive body/tail links, limb roots and
   head anchors from the same skeleton. Keep `drawLimbs` (`part:'gills'|'tail'|'arms'|'legs'`)
   and `drawCore` (`part:'all'|'body'|'head'`) in sync with the full draw order and cached audits.
3. Ragdoll rig changes: keep GILL/HEAD/LIMB/BODY/TAIL spring constants stable enough for a 50 ms
   max step and two substeps; verify the ragdoll E2E tests (head/gill/body-link/arm/leg/tail lag
   while spinning, spine/child-joint bend, settle, newborn pose, rig counts, reduced-motion
   bypass) and inspect motion visually.
4. Rebuild, run `npm test`, `node tools/simulate.mjs --games 25 --seed review` and
   `npm run fixture`; inspect screenshots and refresh the `docs/screenshot-*.png` gallery.
3. Rebuild, run visual tests, review screenshots, refresh `docs/screenshot-play.png`.

## Review loop (required for substantial changes)

Subagent reviews are part of the workflow, not a formality.

1. When a milestone is runnable, launch independent read-only reviewers in parallel with
   precise briefs and file paths. Typical focuses:
   - **Rules/physics/game-feel reviewer:** determinism, engine/server consistency, batch/boss/
     waterline edge cases, leftover stale “fruit/crate/rot line” naming, engine tests.
   - **Visual/UX/accessibility reviewer:** inspect screenshots in `test-results/screenshots/`,
     art fidelity (lifecycle, variants, texture, ragdoll motion), layout at 320/390/1280,
     contrast, focus/ARIA, reduced motion.
   - **Build/tooling/docs reviewer:** self-containment, build validators, debug hook gating,
     test gaps/flakiness, accuracy of README/AGENTS/RULES/TESTING/REVIEWS/tools docs.
2. Ask reviewers to rank findings **blocker / major / minor** with `file:line` and a concrete
   fix. They report; they do not edit files.
3. Fix every blocker and major finding, adding regression coverage where behaviour changes.
   Fix cheap minors; record consciously deferred minors in `docs/REVIEWS.md`.
4. Re-run `npm run build`, `npm test`, `node tools/simulate.mjs --games 25 --seed review` and
   `npm run fixture`; re-brief reviewers on fixes and iterate until only minor/nit issues remain.
5. Log each round in `docs/REVIEWS.md`: focus, findings by severity, resolutions, verification,
   final remaining items.

## Definition of done

- [ ] `npm run check:build` passes and committed `index.html` matches a fresh build.
- [ ] `npm run test:unit` and `npm run test:e2e` pass (`npm test`).
- [ ] `node tools/simulate.mjs --games 25 --seed review` shows finished games, zero failures and
      healthy stats; `npm run fixture` passes (or fixture regenerated deliberately + explained).
- [ ] New behaviour has unit/E2E coverage and no debug hook leaks outside `?debug=1`.
- [ ] Screenshots regenerated and reviewed at 320×568, 390×844 and 1280×800; no overflow/clipping.
- [ ] `README.md`, `AGENTS.md`, `docs/RULES.md`, `docs/TESTING.md`, `tools/README.md`,
      `docs/REVIEWS.md` are accurate; `docs/screenshot-play.png` and the README gallery
      (`screenshot-start.png`, `screenshot-boss.png`, `screenshot-danger.png`) reflect the
      current art.
- [ ] Changes committed at logical points with the rebuilt `index.html`.

## Do-not-do list

- Don’t add a framework, bundler, TypeScript build, runtime dependency, backend, account system
  or network call; don’t add relative/external subresources to template/CSS/JS.
- Don’t load external images, fonts, audio files, CDNs or analytics; all art/audio are procedural.
- Don’t put gameplay rules in renderer/FX/UI/debug; the engine is the single source of truth.
- Don’t use `Math.random`, wall time, DOM or iteration-order non-determinism inside the engine;
  don’t let cosmetic FX or ragdoll state mutate engine state or enter the engine hash.
- Don’t put debug markup/globals in normal play; `debug.init()` creates the inspector only for
  `?debug=1`.
- Don’t weaken the incoming exemption or waterline timer to make a test or screenshot pass.
- Don’t let a second pointer hijack tilt, or remove `inert`/focus handling/sound reachability/
  sensor fallbacks without equivalent accessibility coverage.
- Don’t use low-contrast text or regress the AA contrast of controls and readable sizing.
- Don’t hand-edit `index.html`; edit `src/` and rebuild. Don’t commit source changes without the
  rebuilt artifact.
- Don’t let the debug panel cover Play/Hide on 320×568; keep it collapsible (`Hide`/backtick).
- Don’t use arbitrary long sleeps in E2E for engine state; use `debug.step`/`expect.poll`.
- Don’t treat screenshots as pixel-diff sources of truth; assert layout/behaviour and review them
  manually.
- Don’t regenerate fixtures silently without noting the intentional engine/bot change.
