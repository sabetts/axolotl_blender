import test from 'node:test';
import assert from 'node:assert/strict';

import '../../src/js/tiers.js';
import '../../src/js/fx.js';

const { fx, tiers } = globalThis.AxolotlBlender;

function mergeEvent(tier = 1, bodyId = 7) {
  const def = tiers.LIST[tier];
  return {
    type: 'merge',
    x: 240,
    y: 500,
    tier,
    fromTier: tier - 1,
    gained: tiers.pointsFor(tier),
    score: tiers.pointsFor(tier),
    bodyId,
    mergedIds: [bodyId - 2, bodyId - 1]
  };
}

test('merge scale pop peaks mid-animation and returns to 1 after its short lifetime', () => {
  const effects = fx.createFx();
  assert.equal(effects.getPopScale(7), 1, 'no pop before a merge');
  effects.emitMerge(mergeEvent(1, 7));
  assert.equal(effects.getDebug().pops, 1);
  for (let i = 0; i < 3; i++) effects.update(0.04);
  const peak = effects.getPopScale(7);
  assert.ok(peak > 1.3 && peak < 1.36, `expected a visible pop near 1.34, got ${peak}`);
  for (let i = 0; i < 3; i++) effects.update(0.04);
  assert.equal(effects.getPopScale(7), 1, 'pop is removed after 0.24 s');
  assert.equal(effects.getDebug().pops, 0);
});

test('larger axolotls get a gentler scale pop so bursts stay near the tank', () => {
  const small = fx.createFx();
  small.emitMerge(mergeEvent(1, 1));
  for (let i = 0; i < 3; i++) small.update(0.04);
  const big = fx.createFx();
  big.emitMerge(mergeEvent(10, 1));
  for (let i = 0; i < 3; i++) big.update(0.04);
  const smallPeak = small.getPopScale(1);
  const bigPeak = big.getPopScale(1);
  assert.ok(bigPeak > 1.1 && bigPeak < smallPeak, `big ${bigPeak} should be gentler than small ${smallPeak}`);
});

test('reduced motion suppresses pops and clears an in-flight pop when toggled', () => {
  const reduced = fx.createFx({ reducedMotion: true });
  reduced.emitMerge(mergeEvent(1, 3));
  assert.equal(reduced.getDebug().pops, 0);
  assert.equal(reduced.getPopScale(3), 1);

  const toggled = fx.createFx();
  toggled.emitMerge(mergeEvent(1, 3));
  for (let i = 0; i < 3; i++) toggled.update(0.04);
  assert.ok(toggled.getPopScale(3) > 1.25);
  toggled.setReducedMotion(true);
  assert.equal(toggled.getDebug().pops, 0);
  assert.equal(toggled.getPopScale(3), 1);
});

test('boss spawn, annihilation and clear effects respect reduced motion', () => {
  const normal = fx.createFx();
  normal.emitBossSpawn({ x: 100, y: 300, r: 32 });
  normal.emitAnnihilate({ x: 150, y: 500, r: 32, gained: 25 });
  normal.emitBossClear({ x: 150, y: 500, r: 32, bonus: 50 });
  const state = normal.getDebug();
  assert.ok(state.rings >= 3, 'boss events create rings');
  assert.ok(state.texts >= 2, 'annihilate and clear create score texts');
  assert.ok(state.particles > 0, 'normal motion shows particles');
  assert.equal(state.shaking, true);

  const reduced = fx.createFx({ reducedMotion: true });
  reduced.emitBossSpawn({ x: 100, y: 300, r: 32 });
  reduced.emitAnnihilate({ x: 150, y: 500, r: 32, gained: 25 });
  reduced.emitBossClear({ x: 150, y: 500, r: 32, bonus: 50 });
  const rstate = reduced.getDebug();
  assert.ok(rstate.rings >= 3);
  assert.ok(rstate.texts >= 2);
  assert.equal(rstate.particles, 0);
  assert.equal(rstate.shaking, false);
});

test('merge and boss effects use the axolotl morph palette', () => {
  const merge = fx.createFx();
  const def = tiers.LIST[5];
  merge.emitMerge(mergeEvent(5, 11));
  const mergeColors = merge.getFeedbackColors();
  assert.ok(mergeColors.includes(def.light), 'merge ring/text uses the new morph light colour');
  assert.ok(mergeColors.includes(def.color), 'merge particles use the new morph body colour');
  assert.ok(mergeColors.includes(def.accent), 'merge particles use the new morph accent colour');
  assert.ok(mergeColors.includes('#eafcff'), 'merge particles include water-white bubbles');

  const boss = fx.createFx();
  boss.emitBossSpawn({ x: 100, y: 300, r: 32 });
  const spawnColors = boss.getFeedbackColors();
  assert.ok(spawnColors.includes('#7df6ff'), 'fuse spawn ring is cyan');
  assert.ok(spawnColors.includes('#ff7ad9'), 'fuse spawn particles are magenta');

  const burst = fx.createFx();
  burst.emitAnnihilate({ x: 150, y: 500, r: 32, gained: 25 });
  const burstColors = burst.getFeedbackColors();
  assert.ok(burstColors.includes('#7df6ff') && burstColors.includes('#ff7ad9'), 'fuse burst palette is cyan/magenta');
  assert.ok(burstColors.includes('#eaffff'), 'fuse burst score text is ice white');

  const clear = fx.createFx();
  clear.emitBossClear({ x: 150, y: 500, r: 32, bonus: 50 });
  const clearColors = clear.getFeedbackColors();
  assert.ok(clearColors.includes('#ffe45c'), 'boss clear uses gold');
  assert.ok(clearColors.includes('#eaffff'), 'boss clear num recolour is ice white');
});

test('higher tiers emit more merge particles', () => {
  const small = fx.createFx();
  small.emitMerge(mergeEvent(1, 1));
  const big = fx.createFx();
  big.emitMerge(mergeEvent(10, 1));
  const smallDebug = small.getDebug();
  const bigDebug = big.getDebug();
  assert.equal(smallDebug.rings, 1);
  assert.equal(bigDebug.rings, 1);
  assert.ok(smallDebug.particles > 0 && bigDebug.particles > smallDebug.particles, 'higher tiers emit more particles');
});

test('merge chain counts quick consecutive merges, resets after a pause, and clear() wipes all effects', () => {
  const effects = fx.createFx();
  effects.emitMerge(mergeEvent(1, 1));
  assert.equal(effects.getDebug().chain, 1);
  effects.update(0.1);
  effects.emitMerge(mergeEvent(2, 2));
  assert.equal(effects.getDebug().chain, 2, 'merges within 0.85 s chain together');
  // fx.update() clamps each call to 0.05 s, so step a full second to pass the 0.85 s chain window.
  for (let i = 0; i < 20; i++) effects.update(0.05);
  effects.emitMerge(mergeEvent(1, 3));
  assert.equal(effects.getDebug().chain, 1, 'chain restarts after a quiet gap');
  effects.emitMerge(mergeEvent(3, 4));
  assert.ok(effects.getDebug().pops > 0 && effects.getDebug().particles > 0);
  effects.clear();
  const d = effects.getDebug();
  assert.equal(d.particles + d.rings + d.texts + d.pops, 0, 'clear removes every cosmetic effect');
  assert.equal(d.chain, 0);
  assert.equal(d.shaking, false);
  assert.equal(effects.getPopScale(4), 1);
});
