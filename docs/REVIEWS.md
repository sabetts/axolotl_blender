# Axolotl Blender review log

Independent, read-only review rounds for substantial changes. Reviewers report blockers, majors
and minors with locations and fixes; the implementing agent fixes every blocker/major, fixes
cheap minors, and logs consciously deferred minors here.

## Baseline import — from Fruit Jumble (shake_it)

The repository began as a copy of the Fruit Jumble single-file game (same deterministic
physics engine, build, tools, tests and CI workflow), rethemed and extended for Axolotl Blender:

- **Morph ladder**: fruit tiers became an axolotl lifecycle — Egg → Eyed egg → Hatchling → Pink
  axolotl (leucistic) → Golden → Wild → Melanoid → Copper → Glow (GFP) → Piebald → Silver →
  Mosaic → Emperor axolotl. Radii, batch weights, merge points and collision silhouettes were
  preserved by tier index so gameplay balance, replay fixture and simulator baselines carried
  over; each stage gained `accent`/`iris` palette fields.
- **Aquarium tank**: wooden crate became a glass tank with an air band above `RIM_Y` (waterline)
  and water below, hood lamp, light shafts, caustics, ambient bubbles, seaweed, rocks, sandy bed
  and an `AXOLOTL BLENDER` cabinet plaque. Rot line → waterline; danger pill “Back in the water!”;
  game-over eyebrow “Too dry!”; boss fruit → fuse axolotls.
- **Art**: fully procedural morph art (13 stages + fuse axolotl), rendered as cached torso
  sprites plus live articulated limbs.
- **Ragdoll appendages**: renderer-only, per-body spring-pendulum rigs for gills, legs and tail
  driven by body spin and the gravity direction; never part of engine state or hashes. Reduced
  motion draws rest poses and skips the simulation.
- **Naming**: namespace `AxolotlBlender`/`AB`, debug hook `window.__axolotlBlender`, storage keys
  `axolotlblender.*`, engine API `addAxolotl`/`addBossAxolotl`, `AXOLOTL_RESTITUTION`,
  `BOSS_TIME_PER_AXOLOTL`; default seed `axolotl-blender`.

Self-checks during implementation: reduced-motion rendering originally skipped appendages
entirely (fixed to draw rest poses); thick live tail strokes were the main software-rendering
cost (limb and tail segments are now cached root-local sprites rotated about their anchors).

## Round 1 — independent review of the themed milestone

Three read-only reviewers ran in parallel: **rules/engine consistency**, **visual/UX/art/ragdoll**,
and **build/tooling/tests/docs**. Summary of findings and resolutions:

### Rules / engine / theme consistency

| Severity | Finding | Resolution |
|---|---|---|
| Major | `docs/RULES.md` merge precondition claimed only countable bodies merge; incoming pairs also merge (newborn stays incoming). | Corrected wording to “non-boss bodies (countable or incoming) … newborn `countable = a.countable \|\| b.countable`”. |
| Minor | Spawn position described as above the ceiling; actual silhouette top sits `SPAWN_TOP_PAD` below `TOP_Y`. | Fixed rulebook wording. |
| Minor | Collision-audit metric misdescribed (“30% of in-bounds footprint”). | Corrected to “at most 30% of in-bounds drawn art lies outside the collision union; ≥93% of the union is covered by art”. |
| Minor | Reduced motion returned early from `advanceRagdolls`, leaving stale poses in the map after a mid-run toggle, contrary to `ragdoll() === []`. | `advanceRagdolls` now clears the pose map when reduced motion is active; added E2E toggle test. |
| Minor | Leftover fruit/crate/rot wording in comments, identifiers (`overFruit`, `rot-mini-*`, `over-fruit`) and test variable names/titles. | Renamed to `overAxolotl`, `over-axolotl`, `waterline-mini-*`, `legend-copy`, `waterline-legend`; cleaned engine/main/styles comments, `tiers.js` ladder comment, and engine test identifiers/titles. |
| Minor | Coverage gaps: radii/weights unpinned, default `hashSeed()` fallback untested, FX palette untested, FX chain/clear untested, ragdoll coverage limited to the Pink rig. | Added pinned radii/weights, `hashSeed()`/`null` default fallback, merge/FX palette assertions, chain/clear test, and ragdoll tests for one-sided Golden/Wild rigs, fuse axolotl rig, pruning, reduced-motion toggle and new-game reset. |

### Visual / UX / art / ragdoll

| Severity | Finding | Resolution |
|---|---|---|
| Major | At 320×568 the game-over “Biggest axolotl” name ellipsized for five long morph names; no 320 game-over coverage. | `.result-biggest strong` wraps to two lines (`text-overflow: clip`), preview/badge/morph-name sizes tightened under `max-width: 340px`; added 320×568 test iterating all 13 tier names plus a visible “New best!” badge (and `small-over.png`). |
| Major | Ragdoll tail was hidden behind the torso on most morphs, so the feature was effectively invisible. | Tail now draws as its own layer over the torso from a hip/rim root; chibi/Piebald/Silver/Mosaic/Emperor tail rigs extended while staying inside audit extents (max bottom ratio 1.214, right 1.191). Limb audit asserts every hatched rig's tail art protrudes past its torso silhouette (Wild's lies along its crescent arm). |
| Minor | Cached limb sprites had no test and leg sprite bounds had little slack. | Moved limb cache/provider to module scope, widened leg/tail bounds, exported `render.drawLimbs` for diagnostics; added E2E test comparing cached-sprite vs live-vector limb bboxes (±3 px) and alpha area (±15%) for all 13 morphs and the fuse axolotl. |
| Minor | Bodies/appendages drew over the glass side frames when pressed against a wall. | Water, danger wash/line, bodies and FX are clipped to the rounded tank interior so decorations tuck behind the frame. |
| Minor | Boss/danger pills overlap the hood lamp and the top of the spawn band. | **Consciously deferred** (cosmetic): pills reading as HUD notification banners over the hood looked intentional in screenshots, and moving them lower would cover more of the air/spawn zone. Noted in README known limitations. |
| Minor | Copy/doc mismatches: README grammar (“a tail that lag”), “swaying-fixed seaweed”, AGENTS “ladder canvas with all 13 names”, TESTING overstating 320/1280 coverage. | Reworded README; AGENTS notes names live in the canvas `aria-label`; TESTING now lists actual 320/1280 coverage. |
| Minor | Screenshots/hero image predated renderer changes. | Regenerated via the full E2E run and refreshed `docs/screenshot-play.png`. |

### Build / tooling / tests / docs

| Severity | Finding | Resolution |
|---|---|---|
| Blocker | E2E specs still queried `rot-legend` after the class rename also renamed the `data-testid` to `waterline-legend`. | Updated specs and AGENTS test-id list to `waterline-legend`; full E2E re-run green. |
| Major | Test counts stale across README/AGENTS/TESTING. | Updated to the final counts (see verification below). |
| Minor | `docs/TESTING.md` documented a non-existent `--summary` flag. | Removed from the command. |
| Minor | TESTING coverage table overstated FX chain/clear and misattributed CLI tests. | Added a real FX chain/`clear()` unit test; corrected table rows for `fx`, `replay` and `tools`. |
| Minor | TESTING troubleshooting referenced nonexistent `fixture.freeze`; debug API block omitted `clearSpawns`/`clearBodies`. | Fixed to `ab.freeze(false)`; added both hooks to the debug API list. |
| Minor | FX test title claimed ring radius scaling it did not assert. | Renamed to particle-count scaling and added the FX chain/clear test instead. |
| Minor | Paused-time assertion in the keyboard E2E was a tautology. | Now compares time across a paused `debugStep` before and after arming Restart. |
| Minor | Storage test only seeded `shakeit.*` keys though README claims Fruit Jumble keys are ignored too. | Test now seeds `fruitjumble.best.v1`/`fruitjumble.muted.v1` as well and asserts both old pairs are untouched. |
| Minor | Leftover identifiers (`fj` aliases in E2E, `bananaExt`/`melon`/`mExt` in engine tests) and an incorrect helper comment. | Renamed to `ab`, `wildExt`, `mosaic`/`mosaicExt`; helper comment now says Pink pairs merge into Golden axolotls. |
| Minor | AGENTS recipe pointed at a nonexistent TESTING example-output block. | Restored an example simulator output block in TESTING and kept the recipe reference. |
| Minor | Ragdoll copy overstated coverage for egg stages. | Reworded to “every hatched axolotl (Hatchling onward; eggs have no rig)” in README/AGENTS/RULES. |

### Verification after Round 1 fixes

- `npm run check:build` passes; `index.html` rebuilt (see final commit).
- `npm run test:unit`: **92 / 92 pass**.
- `npm run test:e2e`: **36 / 36 pass** (25 gameplay + 11 visual/layout), screenshots regenerated.
- `node tools/simulate.mjs --games 25 --seed review`: **25 / 25 finished, 0 failures** (median
  time 288.7 s, score 4,628, batches 45, boss waves 9, merges 422; top tiers Piebald 12 /
  Silver 10 / Glow 3; endings overfill 21 / boss 4).
- `npm run fixture`: PASS (`overfill`, 239.6583 s, 28,759 steps, 40 batches, 8 boss waves,
  360 merges, score 4,089, top Piebald, 38 bodies, 459 actions, `cyrb53:12c75b9ca1cbdb`).

### Consciously deferred (minor)

- Boss/danger pills sit over the tank hood rather than below it (cosmetic; see above).
- Software-rendered headless Chromium at DPR 2 runs the live scene slower than the static-sprite
  baseline (roughly 30 fps vs 42 fps with 20 bodies in SwiftShader); limb/tail caching closed
  most of the gap, and GPU-composited phones are the real target. No further micro-optimisation
  was done in this round.

## Round 2 — verification pass on Round 1 fixes

The same three reviewers re-checked the tree after the Round 1 fixes (`index.html` 237,826 bytes,
92 unit tests / 36 E2E tests green).

### Rules / engine / theme consistency

| Severity | Finding | Resolution |
|---|---|---|
| Major | `drawLimbs()` ignored `opts.part`, so the new tail-protrusion assertion was in fact measuring all appendages and could not catch a hidden tail. | Implemented `part` filtering (`all` / `gills` / `tail` / `legs`) in `drawLimbs`; re-ran the limb audit — every hatched rig's tail-only art passes the protrusion check (Wild exempt by design). |
| Minor | Remaining fruit-era test identifiers (`bananaGap`/`bananaTouch`/`bananaEvents`) and `?seed=lime-audit`. | Renamed to `wildGap`/`wildTouch`/`wildEvents` and `?seed=limb-audit`. |
| Minor | AGENTS persistence note mentioned only legacy `shakeit.*` keys. | Now names both ignored legacy families (`shakeit.*` and `fruitjumble.*`, values untouched). |

All Round 1 findings were confirmed resolved.

### Build / tooling / tests / docs

| Severity | Finding | Resolution |
|---|---|---|
| Minor | `dExt`/`dR` leftovers in the Emperor silhouette test. | Renamed to `emperorExt`/`emperorR`. |
| Minor | Tail-protrusion docs said “every hatched rig” while the test exempts Wild. | RULES and TESTING now state the Wild exception (its tail lies along its crescent arm). |

No blockers or majors; all Round 1 findings confirmed resolved.

### Visual / UX / art / ragdoll

| Severity | Finding | Resolution |
|---|---|---|
| Major | The new 320×568 game-over test was racy: `ab.start()` resolves asynchronously, so batch 1 could spawn before `freeze(true)`, raising `maxTier` (e.g. “Egg” test read “Hatchling”). | Both flows now call `ab.freeze(true)` immediately after `newGame` and before `start()`, so no step runs before the board is cleared; the test passes consistently for all 13 names and the visible “New best!” badge. |
| Minor | With tails drawn over their own torso, a higher axolotl's tail could drape over a same-radius axolotl below it in stacks (visible in `phone-danger.png`). | Equal-radius bodies now sort by height (`b.r - a.r \|\| a.y - b.y \|\| a.id - b.id`), so lower bodies draw in front and hanging tails tuck behind them. `phone-danger.png` regenerated and reviewed. |
| Nit | Bottom silhouette allowance was nearly exhausted (max 1.214R vs 1.22R cap). | Shortened the tail tips on Piebald, Silver and Emperor; max bottom ratio is now 1.204R (Wild), leaving headroom for future art tweaks. |

All Round 1 findings were confirmed resolved; tank-interior clipping was independently probed
clean at walls and lid.

### Verification after Round 2 fixes

- `npm run check:build` passes; `index.html` rebuilt and committed.
- `npm run test:unit`: **92 / 92 pass**.
- `npm run test:e2e`: **36 / 36 pass** (25 gameplay + 11 visual/layout); screenshots regenerated,
  including `small-over.png`.
- `npm run fixture`: PASS (engine untouched since the balanced simulator run; fixture hash
  `cyrb53:12c75b9ca1cbdb`).
- `node tools/simulate.mjs --games 25 --seed review`: 25 / 25 finished, 0 failures (unchanged
  balance baseline: median time 288.7 s, score 4,628, batches 45, boss waves 9, merges 422).
- `docs/screenshot-play.png` refreshed from the final `phone-play.png`.

### Remaining items

Only minor/nit items remain: the consciously deferred hood-pill overlap and the headless software
rendering performance note above. No unresolved blockers or majors.

## Post-review follow-up — user feedback: ragdoll too subtle on desktop

The user reported not seeing body parts moving while playing on desktop. Investigation showed
the renderer-side simulation was running (animated poses were present) but the motion was far
too subtle to read: stiff springs (gill `k=118, c=7.5`; tail `k=82, c=6.5`) gave only ~0.1–0.3 rad
of lag during normal play, and limb torques depended only on body spin and gravity, so bounces,
flings and merge pops did not swing the limbs at all.

Changes:

- Softened all rigs to visibly floppy, underdamped springs (damping ratio ≈ 0.17–0.21): gills
  `k=30, c=2.0, grav=26`; legs `k=46, c=2.9, grav=34`; tail `k=22, c=1.6, grav=20` (tip scaled
  0.85/0.8).
- Added translational acceleration coupling: each pose remembers the body's previous velocity,
  and the pendulum field becomes an effective gravity `E = gravityDir(tilt) − 1.5·clamp(accel /
  GRAVITY)` in g units, clamped to 3.2 g. Limbs now float while falling, whip on floor/wall
  bounces, jolt on merge pops and lurch when the tank tilts.
- Measured on a desktop viewport (1280×800) with a tumbling mixed board: peak lags ≈ 1.4 rad
  (gills), 1.1 rad (legs), 1.6 rad (tail); time-averaged lags ≈ 0.87 / 0.56 / 0.69 rad.
- Hardened the ragdoll E2E test: the previous `< 0.35 rad` poll could pass mid-swing; it now
  waits for a genuinely stable 350 ms window of frame-to-frame limb motion and then checks that
  the settled droop is bounded (0.1–1.4 rad) rather than folded flat.
- Updated `docs/RULES.md`, `AGENTS.md`, `README.md` and the known-limitations wording for the
  new constants, acceleration model and larger swing range.

Verified: `npm test` (92 unit + 36 E2E) passes; contact-sheet review of a tumbling desktop
board shows gills, legs and tails clearly lagging and swinging between frames.
