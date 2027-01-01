# Axolotl Blender testing & debugging handbook

Everything a future agent needs to run, extend or debug the test suite and the developer tools.

## First run

```bash
npm install                 # @playwright/test only (dev dependency)
npm run build               # src/ -> index.html (commit the result)
npm run test:unit           # node:test — 92 tests, no browser
npm run test:e2e            # Playwright — 37 tests + screenshots
npm test                    # check:build + unit + e2e (never rewrites index.html)
npm run test:all            # build, then test everything
npm run simulate -- --games 25 --seed review
npm run fixture             # verify tests/fixtures/smoke-replay.json
npm start                   # build + serve http://127.0.0.1:8080/
```

If Chromium is missing on a new machine, run `npx playwright install chromium` or point
`PLAYWRIGHT_BROWSERS_PATH` at an existing browser cache. Screenshots are written to
`test-results/screenshots/` (gitignored).

## What the suites cover

### Unit tests (`tests/unit/`, node:test)

| File | Covers |
|---|---|
| `tiers-rng.test.js` | 13-stage axolotl ladder (ids, names, radii, palettes, weights summing to 100, merge points), silhouette circle counts, pinned mulberry32 sequence for default seed `axolotl-blender`, hashSeed separation/range, `pickWeighted`. |
| `engine.test.js` | 59 deterministic physics/rules tests: game creation/lifecycle, batch scheduling and RNG draws, stagger cadence, tilt mapping, gravity, floor/wall/ceiling containment, bounces, spin cap/decay/settling, compound silhouettes and circle counts, merge rules/cascades/scoring/shockwaves, pop impulse, incoming exemption, waterline/drying timer, early dump, boss waves (spawn ring, annihilation, clear bonus, timeout, overfill-during-boss, debug-added fuse axolotls), long sessions and deterministic replay of tilt scripts. |
| `fx.test.js` | Cosmetic FX lifecycle: merge/shockwave particles, boss spawn/annihilate/clear rings and texts, reduced-motion suppression, pop scale decay, chain counter, clear reset. |
| `build.test.js` | `index.html` freshness and determinism, module manifest, template/CSS/JS validation (no external subresources, no network APIs, single inline script/style), payload under 320 KB, negative cases for the validators. |
| `replay.test.js` | Replay fixture schema/runtime verification, deterministic recording, `makeFixture` refusal on bad input, transient-corruption sanity capture, malformed-fixture rejection. |
| `tools.test.js` | CLI coverage: `tools/serve.mjs` (index, health, traversal, HEAD, generic 500, option validation), `simulate.mjs` deterministic JSON / bad input, `replay.mjs` fixture verification / bad options, `probe.mjs` help / validation / timeline. |

### E2E tests (`tests/e2e/`, Playwright)

All specs load the built `index.html` directly from `file://`. `helpers.js` installs a per-page
request guard that allows only the game document (with query) plus `data:`/`blob:` URLs and aborts
anything else; a shared `afterEach` fails any test that recorded a blocked request.

- `gameplay.spec.js` (25 tests): self-containment and inert start dialog, debug-only inspector,
  pointer/touch/keyboard/drag tilt and recentering, batch countdown and early dump, boss waves
  (clear via fuse pair, timeout failure, overfill during boss), game over and persistence,
  storage keys and blocked storage, sound toggles, danger warning and debounce, same-step merge
  announcements, motion permission/fallback, reduced motion, **articulated axolotls** (peak lag
  sampled separately for the head, gills, 3-link body chain, arms, legs and 4-link tail while
  spinning; spine, elbow, knee and tail-link bends must exceed their lower thresholds and stay
  inside the joint-limit upper bounds (spine/tail <0.72 rad, elbow/knee <0.95 rad); limbs/spine settle within a frame-rate-normalized
  angular-speed window with a droop bound; newborn rest pose; rig counts for every post-larva
  tier plus boss (3 body links, 4 tail links, 2×2-joint arms and legs, 6 or 3 gills) and gentle
  rest spine bends (<0.7 rad per body link, Hatchling excepted as a curled larva); reduced
  motion skips the sim).
- `visual.spec.js` (12 tests): silhouette audit for all 13 morphs (art extents, compound
  coverage, decorative allowances — see `docs/RULES.md`), cached-limb audit (sprite-drawn gills,
  arms, legs and tails match live vector drawing per part for every morph and fuse axolotl;
  every hatched rig's tail protrudes beyond its collision silhouette), cached core
  audit (live vs cached body-link segments and head sprites at 1× and 2× pixel density for every
  morph and the fuse axolotl), waterline danger-line visibility (sampling the strongly red core
  stroke), 390×844 screenshots (start, play, menu, boss, danger, game over),
  320×568 layout/overflow checks (start, play, menu, danger pill/debug panel, and a game-over
  pass over all 13 "Biggest axolotl" names plus a visible "New best!" badge) and a 1280×800
  desktop layout check (start + play).

## Debug mode

Append `?debug=1` to the URL (and optionally `&seed=anything`) to reveal the inspector panel
(toggle with `` ` ``) and expose `window.__axolotlBlender`. Without `?debug=1` no debug DOM or
global is created.

```js
const ab = window.__axolotlBlender;
ab.snapshot();                 // full state: status, time, score, boss, overfill, fx, bodies[]
ab.newGame('seed');            // fresh game in the debug UI
ab.start(); ab.pause(); ab.resume();
ab.setTilt(x, y);              // pin tilt until an input event or new game
ab.step(seconds);              // exact fixed-step advance (handleEvents + HUD)
ab.nextBatch();                // forceNextBatch
ab.clearSpawns();              // drop pending spawns, reset countdown to base interval
ab.clearBodies();              // remove all bodies + pending spawns, reset countdown
ab.addAxolotl(tier, x, y, opts);
ab.addBossAxolotl(x, y, opts);
ab.setOverfill(seconds);       // jump the drying timer (presentation tool)
ab.dangerDemo();               // empty tank + three stacked Emperors above the waterline
ab.forceGameOver();
ab.freeze(true|false);         // pause the realtime loop without changing status
ab.ragdoll();                  // cosmetic ragdoll snapshot: [{id, tier, boss, head, restHead, gills, body, arms, legs, tail, restGills, restBody, restArms, restLegs, restTail}]
ab.world; ab.config; ab.tiers; ab.version;
```

Panel buttons: **Run 1s**, **Batch**, **Danger**, **Game over**, **Hide**. The inspector is moved to
the top of the stage under `max-width: 380px` or `max-height: 640px` so it never covers Play on
320×568; on wide desktops it is fixed at the top-left.

`ab.ragdoll()` returns `[]` under reduced motion (the renderer skips the simulation and draws
rest angles). On a normal run it lists one pose per rendered body; angles are world radians, so
lag relative to rest is `wrapAngle(angle - (body.angle + rest))`.

## Developer CLIs

`tools/` is indexed in [`../tools/README.md`](../tools/README.md). Typical workflows:

```bash
# Balance / stability after physics or tier changes
node tools/simulate.mjs --games 25 --seed review
node tools/simulate.mjs --games 10 --seed dbg --verbose
node tools/simulate.mjs --games 10 --seed dbg --json   # deterministic JSON

# One-game narrative (batches, bosses, clears, game over, stuck fuse axolotls)
node tools/probe.mjs --seed review-3 --verbose
node tools/probe.mjs --seed review-3 --json

# Golden replay fixture
npm run fixture
node tools/replay.mjs --fixture tests/fixtures/smoke-replay.json
node tools/replay.mjs --write-fixture tests/fixtures/smoke-replay.json --seed fixture-smoke-1 --max-time 600

# Build checks
npm run check:build
node tools/build.mjs
```

Example aggregate (`node tools/simulate.mjs --games 25 --seed review`, bot `tumble-v3`):

```text
Axolotl Blender simulator — bot tumble-v3
games 25  seed base "review"  finished 25/25  failures 0
time s   min 173  median 273.2  mean 276.7  max 399.6
score    min 1559  median 4141  mean 4386.5  max 7060
batches  min 20  median 40  mean 41.5  max 60
boss     min 4  median 8  mean 8.4  max 12
merges   min 154  median 371  mean 384.2  max 606
top tier histogram: Silver axolotl:12  Piebald axolotl:8  Glow axolotl:5
endings  overfill:17  boss:8
```

The simulator must finish every game and exit 0 with zero failures. `recordBotRun` sanity-checks
every step (containment, finite values, spin cap, tilt range, spawn queue/boss specs, boss state,
timers), so transient corruption fails even if the final state looks clean. After intentional
engine changes, regenerate `tests/fixtures/smoke-replay.json` (schema: exact key set, bot
`tumble-v3`, sorted in-range actions, `expected.status === 'over'`) and note why in the commit.
The Round 4 segmented-lizard silhouette change regenerated the fixture (new baseline:
`overfill`, 235.1 s, 28,212 steps, 39 batches, 7 boss waves, 351 merges, score 3,899, top
Piebald, 44 bodies, 426 actions, `cyrb53:1fb1b3230f2ab5`) and the simulator baseline.

## Conventions and tips

- Load order is explicit in `tools/build.mjs#JS_ORDER`: `tiers → rng → engine → fx → audio →
  render → debug → main`. Every file is an IIFE attaching to `globalThis.AxolotlBlender`. Node
  tests/tools import `tiers.js`, `rng.js`, `engine.js` directly; renderer tests run in the
  browser via Playwright because they need canvas.
- Engine tests must not use `Math.random`, wall clock or DOM. Use `playing(seed)` / `autoPlaying`
  helpers and `engine.run` / `engine.step` for exact fixed-step time.
- E2E engine-state assertions should use `debug.step`, `expect.poll(snapshot)` or
  `window.__axolotlBlender` rather than sleeps. Real-timer waits are only for wall-clock UI
  timers under test (danger pill grace, auto-pause, etc.).
- The renderer's ragdoll simulation uses `state.time` deltas clamped to 50 ms and is cosmetic
  only — never read it from the engine, tools or gameplay logic.
- Visual checks are layout/behaviour assertions plus screenshots for human review; never make
  screenshots pixel-diff golden files.
- When adding a new morph or changing art, run the silhouette audit
  (`npx playwright test -g "axolotl art matches"`) and update `docs/RULES.md` (ladder table).
- When adding a debug hook, wire it through `src/js/main.js#debugApi` and `src/js/debug.js`
  only, and document it here.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `build: index.html is stale` | `npm run build` and commit the rebuilt `index.html`. |
| Playwright cannot launch Chromium | `npx playwright install chromium` or set `PLAYWRIGHT_BROWSERS_PATH`. |
| Fixture mismatch after an intentional engine change | `node tools/replay.mjs --write-fixture tests/fixtures/smoke-replay.json --seed fixture-smoke-1 --max-time 600` and explain why. |
| Ragdoll E2E flakes | Ensure the realtime loop is unfrozen (`ab.freeze(false)` / `window.__axolotlBlender.freeze(false)`) and poll for lag/settle rather than waiting a fixed time. |
| 320×568 layout overflow | Check the `@media (max-height: 640px)` block in `src/styles.css`; the start card logo is two stacked lines. |
