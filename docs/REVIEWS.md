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
  0.85/0.8). *(Superseded by the jointed chains below: upper limbs now use `c=2.6`, lower
  joints `c=2.4`, with the head on `k=78, c=4.2, grav=5`.)*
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

## Round 3 — full-body jointed axolotl redesign (commit 603c1c8) and fixes

The user asked to reimagine the balls/ovals/squares as full-body axolotls with arms, legs, tails,
body and heads, all with joints and ragdoll physics (except the early egg/larva stages where
round makes sense), committing at logical points and using independent subagent reviewers until
only minor issues remained.

### Initial feature commit (603c1c8)

- Split hatched morphs into separate head and torso art drawn on a neck joint, with jointed
  two-segment arms and legs, a three-joint tail, head-parented gills, and full-body art for all
  upright morphs (Pink, Melanoid, Copper, Glow, Piebald, Silver, Mosaic, Emperor), a profile
  swimmer Golden, a curled crescent Wild and a full-body fuse axolotl. Egg, Eyed egg and the
  round Hatchling larva remain round.
- Chained spring-damper ragdoll joints (neck, shoulders/elbows, hips/knees, three tail links,
  six/three gills), renderer-only state, per-part sprite caches; E2E gait/silhouette/limb audits
  and docs updated; engine, SHAPES, fixtures and tools untouched.

### Round 3 reviews (three read-only subagents in parallel)

Focuses: **art/ragdoll motion**, **code/tests/docs**, **product/UX/compliance**.

| Severity | Finding | Resolution |
|---|---|---|
| Major | Upright tails read as a third leg; fin membrane was hidden under the spine, and tails were barely visible on Silver/Hatchling. | Tails now draw over the torso rim from an outboard hip root, sweep outward with a longer S-curve, and get a large accent-coloured fin fluke drawn over the spine (outer edge stroked only). Silver/Hatchling tail roots and rest angles retuned; all upright rests stay within the 0.94–1.22× extent audit. Added a cached-vs-live per-part audit and kept the tail-protrusion check for every hatched rig. |
| Major | Wild and Golden tails were swallowed by their crescent/lens torsos; Wild's articulated tail never showed. | Wild tail rooted at the right horn tip and swept outward (tail-only art now protrudes past the Wild silhouette, so its audit exemption was removed); Golden tail rooted further back and curves up above the rear lens. |
| Major | Some post-larva stages still read as round blobs / four-legged tadpoles: circle-tier heads were narrower than their torsos (snowman look), Silver had bead gills and stub arms, Golden/Wild had tiny gill fans and identical dangling limbs. | Upright circle morphs now have wider heads over narrower pear torsos, shoulder-set arms, wider-stance legs and visible finned tails. Silver got a narrower body, larger upward gill fan, angled arms and a longer tail; Golden got larger gill fans, forward arms and rear legs at distinct angles; Wild got larger gill fans and side arms separate from its legs. |
| Minor | Game-over "Biggest axolotl" thumbnail too small and Wild/Mosaic previews clipped at the canvas edge. | Preview radius reduced to 0.33; `.over-axolotl` enlarged to 48 px (40 px at ≤340 px). Preview now fits Wild/Mosaic rest extents. |
| Minor | Menu Waterline legend still showed plain circles; desktop start hint arrows rendered as tiny glyphs. | Added `drawWaterlinePreview()` canvas with tiny full-body axolotls above/below the dashed waterline; hint now reads “Drag or arrow keys tilt · P pauses”. |
| Minor | Docs said Hatchling had no full-body art/rig, README alt text was stale, collision-vs-art wording mishandled single-circle stages, tail draw-order docs were stale, and the review log had no entry for this redesign. | Corrected README/AGENTS/RULES/TESTING wording (Hatchling keeps a round silhouette but uses the full jointed rig; circle silhouettes vs core art documented; tails draw over the torso rim; `drawCore` diagnostic and cache sizes 1.25R/128 core + 480 limb; test counts 37 E2E). Added this round entry and annotated the superseded leg damping constants above. |
| Minor | Core torso sprite padding (1.15R) was slightly tight for Wild; limb cache key omitted `R`; boss art hardcoded `leucistic`; `drawRiggedBody` had an unused parameter. | Core padding is 1.25R; cache keys include `R`; boss body/head geometry derives from `CONFIG.BOSS_TIER` with safe rig fallback; dead parameter removed. Limb providers are cached per view/tier. |
| Minor | Ragdoll E2E assertions were aggregate maxima, rig-count test omitted Hatchling/Pink, settle window was frame-rate dependent, and cached-limb/core sprite paths lacked per-part/core audits. | Ragdoll test now samples peak lag separately for head/gills/arms/legs/tail and each elbow/knee/tail joint bend over a 1.4 s tumble; settle check normalizes angular speed by frame time (0.9 rad/s, 12 s timeout, droop < 1.9); rig-count test covers Hatchling, Pink, Golden, Wild and boss; visual specs audit cached vs live per part (`all`/`gills`/`tail`/`arms`/`legs`) and new `render.drawCore` body/head sprites including boss. |
| Minor | 320 px start ladder remains tiny (width-limited 13-stage strip) and boss aura gradient/memory notes are low priority. | **Consciously deferred**: ladder height bumped slightly (58 px, 44 px on short phones) but a larger ladder would need two rows or less copy, risking the 320×568 no-scroll requirement; aura gradient creation and cache memory are acceptable at current pile sizes. |

Verification after Round 3 fixes: `npm run check:build` pass (258 KB); `npm run test:unit`
92/92; `npm run test:e2e` 37/37; `npm run fixture` PASS (engine/SHAPES untouched);
simulate 25 games seed review unchanged baseline; screenshots regenerated and reviewed.

### Round 3 re-review (after ce02a9e and cleanup)

All three read-only reviewers re-checked the fixes. Result: **no blockers, no majors — minor/nit
items only.** The art reviewer confirmed tails/fins, full-body readability, preview framing,
ladder/legend/hint fixes and ragdoll motion; the UX reviewer confirmed every post-larva stage
reads as a full-body axolotl with a visible tail, boss distinctness, reduced motion and all three
viewport layouts; the code reviewer confirmed all prior fixes and re-ran check:build, fixture,
92 unit and 37 E2E tests.

Residual nits handled before the final commit:
- Trimmed the first tail link's round root cap so its ink outline no longer arcs inside the
  belly on upright morphs.
- Aligned remaining docs phrasing (Hatchling uses the same separate head/torso builder with
  round larva proportions; fuse geometry derived from `CONFIG.BOSS_TIER` with fallback; “tail fin
  fluke” terminology; 1.25R/128/480 cache sizes; 37 E2E).
- Added a hard timeout guard to the 1.4 s peak-lag E2E sampler and added `pxPerUnit: 2`
  cached-vs-live checks to the core sprite audit.

Consciously deferred optional test: a direct regression test for non-default `BOSS_TIER` rig/spec
fallback (covered by inspection; changing `BOSS_TIER` is a rules change that would require its own
fixture/simulator pass anyway).

## Round 4 — long segmented lizard bodies, flopping spines and matching silhouettes

User feedback on the Round 3 redesign: "axolotls don't have bulbous round bodies. they have long
lizard-y bodies. these are still too round. the dark axolotl that looks a bit like a banana is
closer to what i'm looking for than any others but i really would multiple segments to the body
and tail so they flop around and they get tossed."

### Initial segmented-lizard commit (5cd8074) and Round 4 reviews

Commit 5cd8074 replaced each single torso sprite with a 3-link articulated body chain, a 4-link
finned tail continuing from the last body link, limbs attached to body segments, rest skeletons
shaped to the existing collision silhouettes, and extended the ragdoll simulation/debug
snapshot (`body`, `restBody`) with body/tail/lower-limb lag and bend tests. Three read-only
subagents then reviewed art/motion, code/tests/docs and UX/compliance. No code blockers were
found, but the art reviewer marked the redesign not-ready and two code majors were raised:

| Severity | Finding | Resolution |
|---|---|---|
| Blocker (art) | Golden, Piebald, Silver, Mosaic and Emperor still read as blobs/coils/snowmen because the round compound collision silhouettes forced the segmented bodies into 105–140° zigzag coils; Golden was a croissant with a pinprick face. | Deliberately replaced the five compound `tiers.SHAPES` with elongated segmented-lizard circle chains (Golden/Mosaic horizontal, Piebald/Emperor diagonal, Silver vertical; 8 circles each). Rebuilt those `LIZARD` rest skeletons as gentle, long spines (adjacent body links <~37°; no zigzags), thinned body widths, moved the tail to trailing curls, enlarged Golden's head/eyes for a readable face, and kept limbs visible via `limbsFront` on these five morphs. Hatchling got a smaller head so its segmented body shows below it. |
| Blocker (art/UX) | In normal spins/tosses the spine and tail over-folded into balls/knots (up to ~180° tail bend), and the tail fin was drawn on top of segments as a flag. | Added soft/hard per-joint angular limits: body ±0.65 rad, tail initially ±0.75 rad (tightened to ±0.65 rad in re-review), limbs ±0.9 rad, clamped both in the spring error and on the integrated angle; retuned body (`k=64,c=7.0,grav=10`) and tail (`k=36,c=4.8,grav=13`) springs; drew the fin membrane behind the tail spine and reduced bulge. E2E now asserts upper bend bounds as well as lower lag thresholds. |
| Major (code) | Tail springs settled slowly (~7.3 s) and drooped to 2.63 rad near the old 3.0 rad test cap. | Retuned tail/body/limb springs as above; settle E2E now includes body droop and passes with a tighter 2.0 rad cap in ~6 s total (well under the 12 s timeout). |
| Major (code) | Silhouette audit margins were razor-thin (Piebald coverage 6.96% vs 7% cap; circle-morph right extents within ~1 px of 1.22R). | New elongated compound silhouettes give coverage 0.0–0.85% uncovered (99.15%+ covered) and art-outside margins 18–29% vs 30%; trimmed circle tail fin reach so right extents sit ≤1.19R, giving audit headroom. |
| Major (art/UX) | Limbs were invisible on the wide morphs and limb rest targets followed the rigid body angle instead of the attached body link; Golden's face was unreadable. | `limbsFront` draws limbs over the body on Golden/Piebald/Silver/Mosaic/Emperor; limb root simulation now uses the attached body link angle/velocity/rest bend (like the tail); Golden head enlarged (`rx=0.42,ry=0.35`) with larger eyes and clearer smile. |
| Minor | Boss-fallback path could render nothing for non-LIZARD `BOSS_TIER`; dead legacy art helpers remained; `attach.rest: 0` falsy bug. | Added `bossTierIndex()` helper used by rig/art/preview/game draw paths; removed dead `mirrorChain`/`pairChains`/`axolotlBodyPath`/`lensPath`/`drawGoldenBody` and unused glow body constants; `attach.rest !== undefined` check. |
| Minor | Test gaps: aggregate droop omitted body; newborn only checked tier; rig test omitted most tiers; tail bends only checked pairs 0–1/1–2; peak sampler had unreachable timeout clause. | Peak sampler now includes spine bends and tail pair 2–3 and has a hard timeout; settle droop includes body; newborn angles checked against rest; rig-count test covers every post-larva tier + boss and asserts gentle rest spine bends; upper joint-limit assertions added for spine, tail, elbows and knees. |
| Minor | Docs/review log stale for segmented design, test counts, cache sizes, silhouette table and simulator/fixture baselines. | Updated README/AGENTS/RULES/TESTING for segmented lizards, new SHAPES, joint limits, spring constants, limb-parent rule, `limbsFront`, 64-entry head cache/480 limb cache, new fixture and simulator baselines; added this Round 4 entry. |

### Intentional physics-geometry change and rebaseline

Changing `tiers.SHAPES` for Golden, Piebald, Silver, Mosaic and Emperor is a deliberate
collision-geometry change needed to let the art be long and lizard-like instead of being forced
into round blobs by the old silhouettes. Engine solver, masses, gravity, bounce, merge rules and
simple-circle tiers are unchanged. The committed smoke fixture was regenerated
(`fixture-smoke-1`): overfill at 235.1 s (28,212 steps), 39 batches, 7 boss waves, 351 merges,
score 3,899, top Piebald, 44 bodies, 426 actions, `cyrb53:1fb1b3230f2ab5`. Simulator baseline
(`--games 25 --seed review`): 25/25 finished, 0 failures, median time 273.2 s, score 4,141,
batches 40, boss waves 8, merges 371; top tiers Silver 12 / Piebald 8 / Glow 5; endings
overfill 17 / boss 8. Unit tests pinning the old shape counts/extents and tower helpers were
updated to the new silhouettes (overfill towers in tests/`dangerDemo` use stable simple-circle
stacks or an angled three-Emperor tower for the danger demo). The danger line's core stroke now
stays strongly red at every pulse phase so the visibility audit is deterministic rather than
phase-sensitive.

Verification after fixes: `npm run check:build` pass; `npm run test:unit` 92/92; `npm run
test:e2e` 37/37; fixture PASS; screenshots regenerated and reviewed.

### Round 4 re-review (after f31dcea and final polish)

All three read-only reviewers re-checked commit f31dcea (art/motion, code/tests/docs,
UX/compliance). Result: **no blockers, no majors — only minor/nit items remained.** The art
reviewer confirmed Golden/Silver/Mosaic/Piebald/Emperor now have long segmented lizard
silhouettes (aspect 1.7–2.8, rest bends <37°), joint limits hold (body 35–37°, tail 43° in toss
sampling) with visible flop, limbs stay attached and visible, Golden's face reads, boss and
reduced-motion poses are clean. The UX reviewer passed every stage and the fuse boss, confirmed
previews/layouts, and the code reviewer re-ran unit/E2E/fixture/simulator checks.

Final polish applied before the closing commit:
- Tightened tail joint limit to ±0.65 rad (cleaner rest curls and no tight transient loops),
  bumped the tail fin membrane bulge/contrast, and lengthened Piebald/Emperor gill fans slightly.
- Added `gillsFront` on the five wide/profile morphs so both gill trios stay visible, alongside
  `limbsFront`; added elbow/knee upper-bound assertions to the ragdoll E2E test.
- Replaced the one-row ladder layout with two rows sized from each tier's real silhouette
  footprint so long stages never overlap neighbours and stay legible on 320 px phones.
- Reduced game-over preview radius to 0.27 and removed the unused `placeTower` test helper;
  corrected clamp/wrap formula order, tail-limit references, stale comments and review wording.

Consciously deferred (minor/nit only):
- A few tail-tip `SHAPES` circles have a 1–13 px gap to the penultimate circle (art covers the
  region and nothing fits through it). Closing them would require another intentional physics
  rebaseline of fixture + simulator; noted for the next geometry pass.
- The fuse boss shares Pink's rest skeleton/head path (colour, fissures, slit eyes, jagged grin,
  gill colours and aura keep it clearly distinct) and non-default `BOSS_TIER` fallback is covered
  by inspection rather than a dedicated test.
- `paintDetail` still carries harmless non-head branches from the old torso art; optional cleanup.
- Front-drawn limb root caps show their rounded joint on top of the body on the five wide
  morphs (reads as an intentional shoulder/hip joint).
