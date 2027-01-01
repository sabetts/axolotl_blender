import test from 'node:test';
import assert from 'node:assert/strict';

import '../../src/js/tiers.js';
import '../../src/js/rng.js';

const { tiers, rng } = globalThis.AxolotlBlender;

test('axolotl ladder is ordered, sized for the tank and starts with five dealable stages', () => {
  assert.equal(tiers.LIST.length, 13);
  assert.equal(tiers.COUNT, 13);
  assert.equal(tiers.MAX_TIER, 12);
  assert.equal(tiers.DROPPABLE_COUNT, 5);
  assert.deepEqual(
    tiers.LIST.map((t) => t.id),
    ['egg', 'eyedegg', 'hatchling', 'leucistic', 'golden', 'wild', 'melanoid', 'copper', 'glow', 'piebald', 'silver', 'mosaic', 'emperor']
  );
  assert.deepEqual(
    tiers.LIST.map((t) => t.name),
    [
      'Egg',
      'Eyed egg',
      'Hatchling',
      'Pink axolotl',
      'Golden axolotl',
      'Wild axolotl',
      'Melanoid',
      'Copper axolotl',
      'Glow axolotl',
      'Piebald axolotl',
      'Silver axolotl',
      'Mosaic axolotl',
      'Emperor axolotl'
    ]
  );
  for (let i = 0; i < tiers.LIST.length; i++) {
    const t = tiers.LIST[i];
    assert.ok(t.r > 0, `${t.id} has a radius`);
    assert.ok(t.color && t.dark && t.light && t.accent && t.iris, `${t.id} has a full palette`);
    if (i > 0) assert.ok(t.r > tiers.LIST[i - 1].r, `${t.id} is larger than ${tiers.LIST[i - 1].id}`);
    if (i < tiers.DROPPABLE_COUNT) assert.ok(t.weight > 0, `${t.id} is dealable`);
    else assert.equal(t.weight, 0, `${t.id} is merge-only`);
  }
  assert.deepEqual(
    tiers.LIST.map((t) => t.r),
    [14, 19, 25, 32, 40, 48, 57, 67, 78, 90, 102, 115, 124],
    'radii are pinned: changing them changes physics, fixtures and balance'
  );
  assert.deepEqual(
    tiers.LIST.map((t) => t.weight),
    [34, 26, 19, 13, 8, 0, 0, 0, 0, 0, 0, 0, 0],
    'batch weights are pinned'
  );
  assert.equal(tiers.WEIGHTS.reduce((a, b) => a + b, 0), 100);
  // The largest morph must fit between the walls with room to spare, and two cannot sit side by side.
  assert.ok(tiers.LIST.at(-1).r * 2 < 364);
  assert.ok(tiers.LIST.at(-1).r * 4 > 364);
  assert.deepEqual(tiers.MERGE_POINTS, [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78]);
  assert.equal(tiers.SHAPES.length, tiers.COUNT);
  for (let i = 0; i < tiers.COUNT; i++) {
    const shape = tiers.SHAPES[i];
    assert.ok(Array.isArray(shape) && shape.length >= 1 && shape.length <= 9, `${tiers.LIST[i].id} shape circles`);
    for (const circle of shape) {
      assert.ok(Number.isFinite(circle.x) && Number.isFinite(circle.y) && circle.r > 0, `${tiers.LIST[i].id} shape numbers`);
    }
  }
  const shapeOf = (id) => tiers.SHAPES[tiers.LIST.findIndex((t) => t.id === id)];
  assert.equal(shapeOf('eyedegg').length, 3, 'eyed egg uses two shoulder circles + lower tip');
  assert.equal(shapeOf('golden').length, 8, 'golden axolotl uses an eight-circle horizontal lizard chain');
  assert.equal(shapeOf('wild').length, 9, 'wild axolotl uses nine circles along the crescent arc');
  assert.equal(shapeOf('piebald').length, 8, 'piebald axolotl uses an eight-circle diagonal lizard chain');
  assert.equal(shapeOf('silver').length, 8, 'silver axolotl uses an eight-circle vertical lizard chain');
  assert.equal(shapeOf('mosaic').length, 8, 'mosaic axolotl uses an eight-circle horizontal lizard chain');
  assert.equal(shapeOf('emperor').length, 8, 'emperor axolotl uses an eight-circle diagonal lizard chain');
  for (let i = 0; i < tiers.COUNT; i++) {
    const shape = tiers.SHAPES[i];
    if (shape.length === 1 && shape[0].x === 0 && shape[0].y === 0) {
      assert.equal(shape[0].r, tiers.LIST[i].r, 'centered single-circle fast path matches nominal radius');
    }
  }
});

test('mulberry32 sequence is pinned for replay stability', () => {
  const state = { rngState: rng.hashSeed('axolotl-blender') };
  assert.equal(state.rngState, 850279074);
  assert.equal(rng.hashSeed(), 850279074, 'default seed fallback is the axolotl-blender seed');
  assert.equal(rng.hashSeed(null), 850279074);
  assert.deepEqual([rng.next(state), rng.next(state), rng.next(state)], [
    0.29241228150203824,
    0.47867070883512497,
    0.10799795459024608
  ]);
});

test('hashSeed is deterministic and separates nearby seeds', () => {
  assert.equal(rng.hashSeed('seed-1'), rng.hashSeed('seed-1'));
  assert.notEqual(rng.hashSeed('seed-1'), rng.hashSeed('seed-2'));
  assert.equal(rng.hashSeed(42), 42);
  assert.equal(rng.hashSeed(0), 1);
  assert.notEqual(rng.hashSeed('42'), 42);
  for (const seed of ['', 'a', 'axolotl-blender', 'axolotl-blender-alt', '🦎', 0, 1, 2 ** 32 - 1, -5]) {
    const value = rng.hashSeed(seed);
    assert.ok(Number.isInteger(value) && value >= 1 && value <= 0xffffffff, `hash for ${String(seed)}`);
  }
});

test('next and int stay in range and repeat from equal states', () => {
  const a = { rngState: 123456 };
  const b = { rngState: 123456 };
  for (let i = 0; i < 200; i++) {
    const x = rng.next(a);
    assert.equal(x, rng.next(b));
    assert.ok(x >= 0 && x < 1);
  }
  const c = { rngState: 7 };
  for (let i = 0; i < 200; i++) {
    const n = rng.int(c, 5);
    assert.ok(Number.isInteger(n) && n >= 0 && n < 5);
  }
  assert.equal(rng.int(c, 0), 0);
});

test('pickWeighted honours weights and is deterministic', () => {
  const a = { rngState: 99 };
  const b = { rngState: 99 };
  const counts = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5000; i++) {
    const pick = rng.pickWeighted(a, tiers.WEIGHTS);
    assert.equal(pick, rng.pickWeighted(b, tiers.WEIGHTS));
    assert.ok(pick >= 0 && pick < 5);
    counts[pick]++;
  }
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2] && counts[2] > counts[3] && counts[3] > counts[4]);
  assert.equal(rng.pickWeighted({ rngState: 1 }, [0, 0, 1]), 2);
  assert.equal(rng.pickWeighted({ rngState: 0.999999 }, [1]), 0);
});
