# Axolotl Blender rules

This is the exact rulebook for the game: what happens, which constants drive it, and where the
edge cases live. Everything here is implemented in `src/js/engine.js` (pure deterministic
simulation) and `src/js/tiers.js` (the morph ladder and collision silhouettes). Cosmetic
behaviour such as ragdoll appendages lives in `src/js/render.js` and never feeds back into the
rules.

## The game in one paragraph

A batch of axolotl eggs and young morphs drops into a glass tank. Tilt the tank (phone
orientation, drag, or arrow keys/WASD) to tumble them together. Two axolotls of the same life
stage merge into the next stage in the ladder, from **Egg** all the way to **Emperor axolotl**.
If any countable axolotl's top pokes above the **waterline** for 5 seconds it dries out and the
run ends. Batches arrive on a countdown (you can dump the next one early once the current batch
has landed). Every fifth batch is a **boss wave** of fuse axolotls that must be bumped together
to burst them before their timer runs out.

## Life-stage ladder

| # | id | Name | Nominal radius `r` | Shape | Merging into it scores | In batches? |
|---:|---|---|---:|---|---:|---:|
| 0 | `egg` | Egg | 14 | circle | – | 34% |
| 1 | `eyedegg` | Eyed egg | 19 | 3-circle teardrop | 1 | 26% |
| 2 | `hatchling` | Hatchling | 25 | circle | 3 | 19% |
| 3 | `leucistic` | Pink axolotl | 32 | circle | 6 | 13% |
| 4 | `golden` | Golden axolotl | 40 | 8-circle horizontal lizard | 10 | 8% |
| 5 | `wild` | Wild axolotl | 48 | 9-circle crescent | 15 | merge only |
| 6 | `melanoid` | Melanoid | 57 | circle | 21 | merge only |
| 7 | `copper` | Copper axolotl | 67 | circle | 28 | merge only |
| 8 | `glow` | Glow axolotl | 78 | circle | 36 | merge only |
| 9 | `piebald` | Piebald axolotl | 90 | 8-circle diagonal lizard | 45 | merge only |
| 10 | `silver` | Silver axolotl | 102 | 8-circle vertical lizard | 55 | merge only |
| 11 | `mosaic` | Mosaic axolotl | 115 | 8-circle horizontal lizard | 66 | merge only |
| 12 | `emperor` | Emperor axolotl | 124 | 8-circle diagonal lizard | 78 | merge only |

- Radii strictly increase. Merge score for producing tier `t` is `t * (t + 1) / 2`; tier 0 is
  never produced by a merge.
- The first five stages are dealable; their weights sum to 100. `tiers.WEIGHTS` holds those
  weights in order for the seeded RNG pick. Emperor axolotl (tier 12, the largest) never merges.
- Every entry carries a palette used by the renderer: `color`/`dark`/`light` (skin gradient),
  `accent` (gills, tail fin), `iris` (eye colour). `tiers.SHAPES` maps each stage to the
  collision circles described below.

### Collision silhouettes

`tiers.SHAPES[tier]` is a list of circles `{x, y, r}` in world units relative to the body centre;
offsets rotate with the body's `angle`. A tier is a **simple circle** when its shape is exactly
`[{x:0, y:0, r: LIST[tier].r}]` (Egg, Hatchling, Pink axolotl, Melanoid, Copper, Glow). All other
tiers are compound and use the general solver path.

| Tier | Circles | Extents (in units of `r`) |
|---|---:|---|
| Eyed egg | 3 | x ±0.94, y −0.80…+0.88 |
| Golden axolotl | 8 | x −1.12…+1.55, y −0.34…+0.38 |
| Wild axolotl | 9 | x ±1.21, y −0.53…+0.70 |
| Piebald axolotl | 8 | x −1.10…+1.285, y −0.68…+0.57 |
| Silver axolotl | 8 | x ±0.38, y −1.06…+1.145 |
| Mosaic axolotl | 8 | x −1.16…+1.605, y ±0.40 |
| Emperor axolotl | 8 | x −1.02…+1.37, y −0.94…+0.95 |

The five compound lizard shapes were updated in Round 4 to follow the segmented bodies
(previous blob silhouettes removed); fixture and simulator baselines were regenerated.

Gills, jointed limbs, tails and fins, egg jelly, freckles and the Emperor's crown are
**decorative**: they are drawn outside or over the collision silhouette and never collide.
`engine.tierExtents`, `engine.bodyExtents` and `engine.bodyCircles` are the geometry source of
truth. The E2E audit checks that the drawn art reaches the silhouette within 0.94–1.22×
sideways/below and up to 1.35R on top (decorative plumes), that at least 93% of each compound
silhouette is covered by art, and that at most 30% of the in-bounds drawn art lies outside the
collision union (the wild axolotl's separate head lobe and gills account for most of that
allowance; across the elongated morphs decorative gills/limbs/head lobes and tail fins account for
most of that allowance, measured at 18–29%). For the five single-circle stages the collision
circle is intentionally a little wider than the drawn core body in some rotational poses — the
head, segmented body (or stubby Hatchling larva body), jointed limbs, tail and gills fill the
rest of the circle, so a contact can start on an outstretched limb or tail tip.

## World and constants

`engine.WORLD` (world units, portrait):

| Constant | Value | Meaning |
|---|---:|---|
| `W`, `H` | 448, 772 | logical playfield |
| `LEFT`, `RIGHT` | 42, 406 | inner glass walls |
| `TOP_Y` | 24 | lid / air ceiling where bodies bounce |
| `RIM_Y` | 178 | **waterline** (danger line; top of the water) |
| `FLOOR_Y` | 730 | sandy floor where bodies rest |

The tank is closed on all four sides. Above `RIM_Y` is air (the drying headroom), below it is
water. Bodies are drawn in front of both; spawns drop from the air through the waterline.

`engine.CONFIG`:

| Group | Constants |
|---|---|
| Simulation | `FIXED_DT = 1/120`, `MAX_FRAME_DT = 0.1`, `MAX_FRAME_STEPS = 12` |
| Gravity & tilt | `GRAVITY = 2100`, `TILT_ROLL = π/3`, `TILT_PITCH_GAIN = 1.5`, `TILT_LIMIT = 1` |
| Solver | `SOLVER_ITERATIONS = 24`, `POSITION_CORRECTION = 0.9`, `SLOP = 0.05`, `CONTACT_EPSILON = 0.02` |
| Bounce & friction | `RESTITUTION = 0.08`, `FLOOR_RESTITUTION = 0.38`, `AXOLOTL_RESTITUTION = 0.30`, `WALL_RESTITUTION = 0.12`, `BOUNCE_THRESHOLD = 110`, `FRICTION = 0.22` |
| Spin | `AIR_DRAG = 0.12`, `SPIN_DRAG = 6`, `MAX_SPIN = 12`, `SPIN_CONTACT_THRESHOLD = 40`, `SPIN_ROLL_DEADZONE = 4` |
| Batches | `BATCH_BASE_INTERVAL = 9.5`, `BATCH_MIN_INTERVAL = 4.5`, `BATCH_INTERVAL_DECAY = 0.3`, `BATCH_BASE_SIZE = 8`, `BATCH_SIZE_STEP_EVERY = 3`, `BATCH_MAX_SIZE = 14`, `SPAWN_STAGGER = 0.085`, `SPAWN_VY_MIN = 120`, `SPAWN_VY_MAX = 420`, `SPAWN_VX_JITTER = 140`, `SPAWN_SPIN_JITTER = 5`, `SPAWN_TOP_PAD = 4`, `SPAWN_SIDE_PAD = 6` |
| Boss waves | `BOSS_EVERY_BATCHES = 5`, `BOSS_BASE_COUNT = 2`, `BOSS_COUNT_STEP = 2`, `BOSS_MAX_COUNT = 12`, `BOSS_TIME_LIMIT = 20`, `BOSS_TIME_PER_AXOLOTL = 1.5`, `BOSS_MAX_TIME = 35`, `BOSS_PAIR_POINTS = 25`, `BOSS_CLEAR_BONUS = 50`, `BOSS_TIER = 3`, `BOSS_MASS_SCALE = 20`, `BOSS_RING_RY = 150`, `BOSS_RING_PAD = 6` |
| Merges | `MERGE_POP = 230`, `MERGE_BLAST_REACH = 60`, `MERGE_BLAST_IMPULSE = 230` |
| Waterline / drying | `OVERFILL_GRACE = 5`, `ENTER_FALLBACK = 1.0` |

## Tilt and gravity

- `engine.setTilt(state, x, y)` clamps each axis to `[-1, 1]` (non-finite values become 0).
  Tilt is gameplay state and is hashed. `(0, 0)` is straight-down gravity.
- `engine.gravityDir(tx, ty)` returns a unit vector:
  `roll = tx * TILT_ROLL (π/3)`, `gx = sin(roll)`, `gy = cos(roll) * (1 + ty * TILT_PITCH_GAIN)`,
  normalised. `ty > 0` steepens toward straight down; `ty < 0` lifts gravity continuously toward
  the ceiling; there is no sign-flip discontinuity at straight up.
- Per step, gravity `GRAVITY * dir` is added to velocities, then air drag scales velocities by
  `1 - AIR_DRAG * dt`. Positions integrate; `angle = wrap(angle + spin * dt)`; `spin` decays by
  `1 - SPIN_DRAG * dt` and is hard-clamped to `±MAX_SPIN`.

## Bodies and lifecycle

Each body is a plain object: `{ id, tier, r, x, y, vx, vy, angle, spin, mass, boss, countable,
touched, age }`. `mass = r²` (`* BOSS_MASS_SCALE` for fuse axolotls). `createGame({seed})`
starts `ready` with no bodies, `nextId = 1`, and `rngState = hashSeed(seed)` (default seed
`axolotl-blender`). `start()` moves to `playing` and schedules batch 1. `pause()`/`resume()` and
`togglePause()` guard status changes; only `playing` simulates.

- `addAxolotl(state, tier, x, y, options)` is the low-level/debug/test API: integer tier in
  `[0, COUNT)`, finite coordinates, clamps inside the tank, updates `maxTier` unless boss.
  Regular play creates bodies only through batch spawns and merges.
- `addBossAxolotl(state, x, y, options)` adds a fuse axolotl at `BOSS_TIER`; it does not change
  `bossTotal`/`bossRemaining`, but while a wave is active it still participates in
  annihilation, decrements `bossRemaining` by 2 per pair and can clear the wave.
- `bodyExtents(body)` / `tierExtents(tier, angle)` return `{minX, maxX, minY, maxY}` relative to
  the body centre; `bodyCircles(body)` returns world-space collision circles.

## Batches, spawning and early dump

- `batchSizeFor(n) = min(14, 8 + floor((n - 1) / 3))`.
- `batchIntervalFor(n) = max(4.5, 9.5 - (n - 1) * 0.3)`.
- `scheduleBatch` increments `batches`, sets `batchInterval = nextBatchTimer = interval`, resets
  `spawnQueue = []` and `spawnTimer = 0`. If `batches % BOSS_EVERY_BATCHES === 0` it schedules a
  boss wave (draws **no** RNG) and returns `{index, count, interval, boss: true, bossRound}`;
  otherwise it draws `count` normal spawn specs in order with the seeded RNG:
  1. tier via `pickWeighted(state, tiers.WEIGHTS)` (tiers 0–4);
  2. `x = minX + next() * (maxX - minX)` within side bounds minus `SPAWN_SIDE_PAD`;
  3. `vy = 120 + next() * 300`;
  4. `vx = (next() * 2 - 1) * 140`;
  5. `spin = (next() * 2 - 1) * 5`.
- `forceNextBatch(state)` schedules immediately only while `playing` and not during a boss wave.
- `requestEarlyDump(state)` returns `{type:'reject', reason:'not-playing'|'boss'|'spawning'}`
  unless playing, no boss wave is active and `spawnQueue` is empty. On success it sets
  `nextBatchTimer = 0` so the next step schedules a batch normally (possibly a boss wave).
- In `step`:
  - while not in a boss wave, `nextBatchTimer -= dt`; at `<= 0` call `scheduleBatch` and emit
    `{type:'batch', index, count, interval, boss, bossRound}` (the first batch is scheduled by
    `start()`, not by `step`, so it emits no `batch` event);
  - if `spawnQueue` is non-empty, subtract `dt` from `spawnTimer`; at `<= 0` shift one spec and
    create the body. Normal spawns appear at
    `y = TOP_Y + SPAWN_TOP_PAD - tierExtents(tier, 0).minY` (silhouette top just under the lid
    at `TOP_Y + 4`) with `countable = false`; fuse axolotls appear at their spec position with
    `countable = true, boss = true` and are clamped inside the tank. Emit
    `{type:'spawn', bodyId, tier, x, y, r, batch, boss}` and `spawnTimer += SPAWN_STAGGER`
    (the remainder carries so spawns average exactly 0.085 s on the 1/120 s grid). Non-boss
    spawns update `maxTier`.

### Boss waves

- On the 5th, 10th, ... batch: `bossRound++`,
  `bossTotal = bossRemaining = min(12, 2 + (round - 1) * 2)`,
  `bossTimeLimit = bossTimer = min(35, 20 + max(0, total - 2) * 1.5)` (2→20 s, 4→23 s, 6→26 s,
  8→29 s, 10→32 s, 12→35 s), `bossActive = true`. No normal spawns are queued; normal batch
  countdown is paused while `bossActive`.
- Fuse axolotl specs are `{tier: BOSS_TIER (3), x, y, vx:0, vy:0, spin:0, boss:true}` placed
  evenly around an ellipse with `rx = (RIGHT - LEFT) / 2 - r - BOSS_RING_PAD`,
  `ry = BOSS_RING_RY (150)`, centre `(W/2, RIM_Y + BOSS_RING_PAD + r + ry)` — inside the safe
  water area below the waterline and well apart.
- Fuse axolotls never ladder-merge and never trigger the fast non-merging bounce against each
  other; two touching fuse axolotls **annihilate** instead: both are consumed in the same step,
  `bossRemaining -= 2` (while a wave is active), `+25` (`BOSS_PAIR_POINTS`), and an
  `{type:'annihilate', x, y, bodyIds, r, gained, score, remaining, round}` event is emitted.
  One fuse axolotl can be consumed once per step; four can annihilate as two pairs.
- When `bossRemaining` reaches 0: `bossActive = false`, `bossTimer = 0`,
  `nextBatchTimer = batchInterval`, `+50` (`BOSS_CLEAR_BONUS`), emit
  `{type:'boss-clear', x, y, r, round, bonus, score}`. A same-step clearing pair beats timer
  expiry.
- After merges/annihilation/bounce, if the wave is still active, `bossTimer -= dt`. At `<= 0`:
  `bossTimer = 0`, `status = 'over'`, `overReason = 'boss'`, `overTime = time`, emit
  `{type:'gameover', reason:'boss', score, time}` and skip the waterline check. Boss mass is
  `r² * BOSS_MASS_SCALE`.

## Contacts, bounce and spin

- Solver: 24 sequential-impulse iterations per fixed step with positional correction 0.9 and
  slop 0.05. Simple-circle pairs use the fast path (linear impulses at centres plus small spin
  nudges); compound pairs broadphase by bounding radius then solve every overlapping
  cross-circle pair sequentially.
- Boundary contacts: floor restitution 0.38 above `BOUNCE_THRESHOLD` (110 u/s), side walls and
  ceiling 0.12; pair restitution 0.08. Below the threshold there is no bounce, so settled piles
  stop instead of jittering. A final containment pass clamps every body inside all four bounds.
- Spin is clamped to ±12 rad/s, decays at 6/s, and wraps to `(-π, π]` each step. Floor contact
  once per step rolls spin toward `vx / r` only when `|vx| > 4` (otherwise toward 0). Contact
  nudges apply only when tangential slip exceeds 40 u/s, so resting piles come to a full stop
  (asserted by the dense settled-pile regression). There is no torque-coupled angular solver.
- Non-merging fast contacts (relative approach above 110 u/s) record the attacker from
  iteration 0 and, after the solver/merges, top the attacker's outward rebound up to
  `AXOLOTL_RESTITUTION (0.30) * approach`. Same-tier contacts below tier 12 merge and skip this
  bounce; fast Emperor-to-Emperor contacts still bounce.
- Merge: when two non-boss bodies (countable or incoming) of the same tier `< MAX_TIER` touch,
  the pair is recorded in deterministic body-id order. Each body participates in at most one merge per
  step. The result spawns at the clamped midpoint with mass-weighted velocity minus a pop impulse
  `MERGE_POP * (0.75 + r / 180)`, the circular-mean angle, spin `(a.spin + b.spin) * 0.4`, and
  `countable = a.countable || b.countable`, `age = max(a.age, b.age)`. A deterministic shockwave
  pushes surviving bodies within `reach = newReach + otherReach + MERGE_BLAST_REACH +
  newReach * 0.85` outward by `MERGE_BLAST_IMPULSE * (0.55 + min(nextTier, 10) * 0.065) *
  falloff`. Score `pointsFor(nextTier)` is added, `merges++`, `maxTier` updates, and
  `{type:'merge', x, y, tier, fromTier, gained, score, bodyId, mergedIds}` is emitted. Merge
  cascades happen on later steps. `state.bodies` order is gameplay-relevant (newborns are
  appended in merge order).

## Incoming exemption

A batch-spawned egg or axolotl starts **non-countable** (it is falling through the air above the
water). It becomes countable when any of these happens:

1. its silhouette top is fully below the waterline: `y + ext.minY >= RIM_Y`;
2. it touches an **already-countable** body (touching sets `countable`'s partner's `touched`);
3. `age >= ENTER_FALLBACK` (1 second).

Two incoming bodies bumping or merging overhead stay incoming. A merge that involves at least
one countable body is countable immediately; two incoming bodies merging keep
`age = max(age)` so the fallback window is not restarted. `addAxolotl` defaults to countable
(debug/test bodies count immediately unless `{countable:false}`).

## Waterline / drying rule

After each step's merges and boss checks, if **any** countable body has
`bodyTopY(body) < RIM_Y` (silhouette top above the waterline), `overfillTimer += dt`; otherwise
`overfillTimer = 0`. The timer is shared across all bodies. When it reaches `OVERFILL_GRACE`
(5 s, compared with a 1e-9 epsilon so 600 fixed steps end at exactly 5), `overfillTimer` is
pinned to 5, `status = 'over'`, `overReason = 'overfill'`, `overTime = time`, the accumulator is
cleared, and exactly one `{type:'gameover', reason:'overfill', score, time}` event is emitted.
Frozen (`ready`/`paused`/`over`) states ignore `step`/`run`; `forceNextBatch` returns null.
Waterline game over during a boss wave still uses `overReason = 'overfill'`. The UI's danger
pill/red line appear only once `overfillTimer >= AB.render.DANGER_VISIBLE_AFTER` (0.1 s), so a
one-frame bob never flashes the warning; the engine timer itself starts immediately.

## Rendering: tank, morphs and ragdolls (cosmetic only)

`src/js/render.js` draws everything procedurally; nothing here changes engine state.

- **Tank backdrop**: pale room paper → glass tank with air above `RIM_Y`, water below, light
  shafts, caustics, seaweed, rocks, pebbles, a sandy bed at floor level and a wooden cabinet
  plaque reading `AXOLOTL BLENDER`. The water surface rolls gently and ambient bubbles rise
  using `state.time` (static under reduced motion). The **waterline** is always visible as part
  of the tank; the pulsing red dashed danger line and dry-zone wash are drawn only while the
  danger warning is active.
- **Morph art**: Egg and Eyed egg keep round/teardrop egg-jelly torsos with no rig. Hatchling
  onward are jointed, multi-segment lizard axolotls built from the `LIZARD` geometry table in
  `src/js/render.js`: each morph defines a head (face, pattern, crown) on a neck joint, an
  8-point rest skeleton (3 body links `P0→P1→P2→P3` + 4 tail links `P3→…→P7`), three body
  widths, four tail widths, gills, and two arms + two legs attached to body segments. Hatchling
  keeps a round cream larva silhouette with stubby limbs; the rest are long, lizard-y bodies
  curled or waved to fill their silhouettes:
  - Pink axolotl (leucistic), Melanoid, Copper axolotl and Glow axolotl are long diagonal
    segmented lizards (segmented spine curving down-right, tail curling up at the tip, bright
    fin membrane) curled inside their circle silhouette, with wider heads than their body links
    and freckles/spots/glow blobs/glints per morph.
  - Golden axolotl: long horizontal ruby-eyed swimmer with a big readable 3/4 face on the left,
    a gently curved segmented body, two arms + two legs in front, and a trailing finned tail.
  - Wild axolotl: segmented olive swimmer following the crescent silhouette, profile head on
    the left lobe, side arms and legs below the curve, and a finned tail curling out past the
    right horn.
  - Piebald axolotl is a diagonal patchwork segmented lizard (head upper-left, tail curling
    up-right) filling its own diagonal chain silhouette; Silver axolotl is a tall vertical
    silver-blue segmented lizard with scale shimmer; Mosaic axolotl is a long horizontal tiled
    lizard; Emperor axolotl is a long diagonal violet lizard with crown and gold gills. Each
    rest spine is gently curved (adjacent body links under ~37°), and each segment has a visible
    outline/crease so the body clearly reads as linked pieces; limbs are drawn in front
    (`limbsFront`) and gills are drawn in front (`gillsFront`) on these five morphs so both trios,
    arms and legs stay visible.
  - `drawTorso(ctx, tier, R, s)` only draws Egg/Eyed egg jelly; `drawHead(ctx, tier, R, s)`
    dispatches upright/golden/wild heads. `drawBodySegment`/`paintSegmentDetail` draw each body
    capsule; `drawTail` draws 4 tapering tail capsules plus a live outer-side fin membrane and
    tip fluke; the first tail link trims its root cap so no ink arc sits inside the body.
- **Fuse axolotl**: segmented lizard geometry derived from `CONFIG.BOSS_TIER` (normally tier 3,
  the Pink axolotl's silhouette) with dark violet body segments and head, glowing cyan fissures,
  magenta/cyan gills, slit-pupil yellow eyes, jagged gold grin and a soft plasma aura. It uses
  the same collision circle as its `BOSS_TIER` (tier 3 by default).
- **Jointed ragdoll physics**: every hatched stage (Hatchling onward; Egg and Eyed egg have no
  rig) has a cosmetic rig — a head on a springy neck joint, 6 gills (3 per side, except the
  one-sided Golden and Wild trio) parented to the head, **3 articulated body links**, two 2-joint
  arm chains, two 2-joint leg chains and a **4-link tail** continuing from the last body link.
  Each joint is a damped pendulum in **world angle space**:
  `acc = -k*clamp(wrap(pos - parentTarget), -limit, limit) - c*(vel - parentVel) + grav*(E_y*cos(pos) - E_x*sin(pos))`.
  Body roots target `body.angle + rest` with `body.spin`; limb roots target their attached body
  link (`pose.bp[seg] + (rest - bodySeg.rest)`) with that link's velocity; children target
  `parentPos + (rest - parentRest)` with the parent joint's velocity. Gills target
  `headOrient + rest` with the head's angular velocity (`headOrient = headPos + π/2`). The tail
  root targets the last body link: `bodyLastPos + (tail.rest - bodyLast.rest)` with
  `bodyLastVel`. The head angle points up at rest (`-π/2`). Springs: head `k=78, c=4.2, grav=5`;
  gills `k=30, c=2.0, grav=26`; upper limb joints `k=48, c=3.0, grav=24`; lower limb joints
  `k=38, c=2.8, grav=26`; body links `k=64, c=7.0, grav=10` (links 2–3 scaled
  `k×0.85, c×0.9, grav×0.85`); tail links `k=36, c=4.8, grav=13` (links 2–4 scaled
  `k×0.85, c×0.85, grav×0.8`). Joint limits: body links ±0.65 rad, tail links ±0.65 rad, arm/leg
  joints ±0.9 rad; the error is clamped before the spring and the integrated angle is hard-clamped
  to the same limit (velocity damped to the parent at the stop), so the spine flops naturally
  without folding into a knot. Effective gravity is
  `E = gravityDir(tilt) − 1.5·clamp(bodyAccel / GRAVITY)` in g units, clamped to 3.2 g, so
  falling, bounces, merge pops and tilts fling the body, limbs and tail. Limb roots are dynamic:
  they follow their attached body link's flopped position/orientation (`seg`/`along`/`side`).
  The simulation advances by `state.time` deltas inside the renderer (max 0.05 s per frame, two
  substeps when the delta is large), lives in a `Map` keyed by body id, initialises fresh at
  rest for newborn bodies, drops entries when bodies disappear and resets on a new game. Reduced
  motion skips the sim and draws all joints at rest angles. `renderer.getRagdollDebug()` (wired
  to `__axolotlBlender.ragdoll()` in debug mode) exposes world angles (`head`, `gills`, `body`,
  flattened `arms`/`legs`, `tail`) plus matching rest angles, and is cosmetic only. Every
  hatched rig's tail art reaches past its collision silhouette on at least one side. Draw order:
  gills behind, arms/legs (behind the body on circle/crescent morphs, in front via `limbsFront`
  on Golden/Piebald/Silver/Mosaic/Emperor), body segments front→back, tail from the body end,
  head on top.
- **Clipping**: water, danger wash/line, bodies and FX are all clipped to the rounded tank
  interior (glass to glass, lid to floor), so decorative gills/limbs/tails pressed against a
  wall tuck behind the side frame instead of painting over it.
- **Diagnostic exports**: `AB.render.drawLimbs(ctx, tierIndex, R, opts)` draws only the
  appendages (rest pose, optionally `{boss:true}`, `{part:'gills'|'tail'|'arms'|'legs'}`, or
  `{pxPerUnit}` for the cached-sprite path); `AB.render.drawCore(ctx, tierIndex, R, opts)` draws
  only the body links and/or head (`part:'all'|'body'|'head'`, optionally `{boss:true}` or
  `{pxPerUnit}`). The E2E limb audit compares live vs cached appendage sprites per part and
  measures tail protrusion; the core audit compares live vs cached body-link and head art at
  1× and 2× pixel density for every morph and the fuse axolotl.
- **Caching**: the static backdrop and tank are cached offscreen per view; head art is cached
  per tier at device resolution (`1.25R` half-size, 64-entry core cache). Each body segment,
  gill, limb segment and tail segment is cached as a small joint-local sprite per
  morph/part/`R`/pixel size and drawn rotated about its joint each frame (the tail's fin
  membrane/fluke stays live because it spans all four tail links); the limb cache is cleared
  with the scene cache and bounded at 480 entries. Preview canvases (start ladder drawn as two rows using each tier's real silhouette
  footprint, menu fuse preview, menu waterline legend, results biggest morph) draw the full
  axolotl dynamically at rest; the result thumbnail uses a 0.27 sizing factor so the widest Golden/Mosaic limbs and
  tails never clip. Under reduced motion appendages are still drawn, at their rest angles, with no
  simulation.
- **Collision audit**: the E2E silhouette test rasterises `drawAxolotl` for every tier and
  enforces the extents/coverage allowances listed under Collision silhouettes.

## Presentation constants

- `AB.render.DANGER_VISIBLE_AFTER = 0.1` s (danger pill/line debounce, shared with main.js).
- `AB.render.WORLD_BOTTOM_MARGIN = 40` CSS px reserved below the fitted world so a resting thumb
  does not hide floor-level axolotls; pointerdown in that margin does not tilt the tank.
- Screenshot/layout targets: 320×568, 390×844, 1280×800 (app capped at 430 px wide).
