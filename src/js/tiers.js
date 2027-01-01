(function (global) {
  'use strict';

  const AB = (global.AxolotlBlender = global.AxolotlBlender || {});

  /**
   * Axolotl life-stage ladder, smallest to largest. Two of a kind merge into the next stage:
   * an Egg becomes an Eyed egg, hatches into a Hatchling, then grows through colour morphs and
   * textures until it reaches the Emperor axolotl.
   *
   * `r` is the nominal collision radius in world units; `weight` is the relative chance of
   * being dropped in a batch (0 means the tier is merge-only).
   * MERGE_POINTS[t] is awarded when a merge produces tier t.
   * The palette fields are shared with the renderer:
   *   color / dark / light — skin gradient stops
   *   accent               — gills, fins and other soft appendages
   *   iris                 — eye ring colour
   */
  const LIST = Object.freeze([
    { id: 'egg', name: 'Egg', r: 14, weight: 34, color: '#cdeef0', dark: '#6fa9bd', light: '#ffffff', accent: '#ffd9a8', iris: '#2a1c33' },
    { id: 'eyedegg', name: 'Eyed egg', r: 19, weight: 26, color: '#ffd9d2', dark: '#dd8f9c', light: '#fff6ee', accent: '#ff86ab', iris: '#2a1c33' },
    { id: 'hatchling', name: 'Hatchling', r: 25, weight: 19, color: '#ffe2d0', dark: '#e29b8f', light: '#fff9f0', accent: '#ff7fa8', iris: '#2a1c33' },
    { id: 'leucistic', name: 'Pink axolotl', r: 32, weight: 13, color: '#ffb1cc', dark: '#dd6292', light: '#ffe8f0', accent: '#ff5a92', iris: '#2a1c33' },
    { id: 'golden', name: 'Golden axolotl', r: 40, weight: 8, color: '#ffd07a', dark: '#dd8b39', light: '#fff2cd', accent: '#ff9c55', iris: '#e8486a' },
    { id: 'wild', name: 'Wild axolotl', r: 48, weight: 0, color: '#9aa85c', dark: '#586832', light: '#d8e09c', accent: '#7b8f46', iris: '#2a1c33' },
    { id: 'melanoid', name: 'Melanoid', r: 57, weight: 0, color: '#5c4c6f', dark: '#281f37', light: '#9a88b5', accent: '#b088e0', iris: '#c9b3ff' },
    { id: 'copper', name: 'Copper axolotl', r: 67, weight: 0, color: '#e08a50', dark: '#9b4f2b', light: '#ffc993', accent: '#ffb47c', iris: '#ffd27a' },
    { id: 'glow', name: 'Glow axolotl', r: 78, weight: 0, color: '#b8e8b0', dark: '#4ea878', light: '#eaffdb', accent: '#7dff8f', iris: '#a6ff7a' },
    { id: 'piebald', name: 'Piebald axolotl', r: 90, weight: 0, color: '#ffd2d9', dark: '#d98c9d', light: '#fff4f0', accent: '#ff8fb4', iris: '#47394e' },
    { id: 'silver', name: 'Silver axolotl', r: 102, weight: 0, color: '#c8d5e8', dark: '#7d8db2', light: '#f3f7ff', accent: '#8aa5db', iris: '#5f7fd6' },
    { id: 'mosaic', name: 'Mosaic axolotl', r: 115, weight: 0, color: '#67c7bf', dark: '#2d7d8a', light: '#d8fff3', accent: '#ff8a70', iris: '#2a1c33' },
    { id: 'emperor', name: 'Emperor axolotl', r: 124, weight: 0, color: '#7b60d2', dark: '#38297a', light: '#dccbff', accent: '#ffd35a', iris: '#ffd35a' }
  ]);

  // Collision silhouettes: each tier is a union of circles (in world units) whose extents match
  // the drawn body. Offsets rotate with the body angle. Eggs, hatchlings and the five round
  // morphs are single circles (the eyed egg is a small compound teardrop); the other compound
  // stages follow their segmented lizard bodies (Golden
  // and Mosaic horizontal swimmers, Wild's crescent, Piebald and Emperor diagonal lizards and
  // Silver's tall vertical chain).
  const SHAPES = Object.freeze(
    LIST.map((t) => {
      const R = t.r;
      let circles;
      if (t.id === 'eyedegg') {
        // Teardrop egg: wide shoulders, tapering to a rounded tip.
        // Extents are ±0.94R wide and -0.80R..+0.88R tall.
        circles = [
          { x: -R * 0.3, y: -R * 0.16, r: R * 0.64 },
          { x: R * 0.3, y: -R * 0.16, r: R * 0.64 },
          { x: 0, y: R * 0.4, r: R * 0.48 }
        ];
      } else if (t.id === 'golden') {
        // Horizontal segmented swimmer: a slim eight-circle chain from head to tail.
        circles = [
          { x: -R * 0.78, y: 0, r: R * 0.34 },
          { x: -R * 0.3, y: -R * 0.02, r: R * 0.28 },
          { x: R * 0.1, y: R * 0.03, r: R * 0.31 },
          { x: R * 0.5, y: R * 0.07, r: R * 0.31 },
          { x: R * 0.82, y: R * 0.05, r: R * 0.22 },
          { x: R * 1.08, y: -R * 0.02, r: R * 0.16 },
          { x: R * 1.3, y: -R * 0.11, r: R * 0.11 },
          { x: R * 1.48, y: -R * 0.21, r: R * 0.07 }
        ];
      } else if (t.id === 'wild') {
        // Curled wild type: a smile-shaped crescent approximated by nine circles along the arc.
        // Extents are ±1.21R wide and -0.53R..+0.70R tall.
        circles = [
          { x: 0, y: R * 0.385, r: R * 0.314 },
          { x: -R * 0.302, y: R * 0.358, r: R * 0.311 },
          { x: R * 0.302, y: R * 0.358, r: R * 0.311 },
          { x: -R * 0.634, y: R * 0.214, r: R * 0.26 },
          { x: R * 0.634, y: R * 0.214, r: R * 0.26 },
          { x: -R * 0.91, y: -R * 0.055, r: R * 0.197 },
          { x: R * 0.91, y: -R * 0.055, r: R * 0.197 },
          { x: -R * 1.083, y: -R * 0.403, r: R * 0.127 },
          { x: R * 1.083, y: -R * 0.403, r: R * 0.127 }
        ];
      } else if (t.id === 'piebald') {
        // Diagonal segmented patchwork lizard: head upper-left, tail curling right.
        circles = [
          { x: -R * 0.72, y: -R * 0.3, r: R * 0.38 },
          { x: -R * 0.27, y: -R * 0.05, r: R * 0.27 },
          { x: R * 0.04, y: R * 0.11, r: R * 0.29 },
          { x: R * 0.36, y: R * 0.2, r: R * 0.27 },
          { x: R * 0.62, y: R * 0.35, r: R * 0.18 },
          { x: R * 0.86, y: R * 0.44, r: R * 0.13 },
          { x: R * 1.08, y: R * 0.41, r: R * 0.095 },
          { x: R * 1.22, y: R * 0.24, r: R * 0.065 }
        ];
      } else if (t.id === 'silver') {
        // Tall slender segmented lizard: vertical S-curved eight-circle chain.
        circles = [
          { x: 0, y: -R * 0.68, r: R * 0.38 },
          { x: R * 0.06, y: -R * 0.28, r: R * 0.24 },
          { x: R * 0.04, y: R * 0.06, r: R * 0.26 },
          { x: 0, y: R * 0.38, r: R * 0.24 },
          { x: R * 0.12, y: R * 0.68, r: R * 0.16 },
          { x: R * 0.1, y: R * 0.9, r: R * 0.11 },
          { x: -R * 0.06, y: R * 1.06, r: R * 0.085 },
          { x: -R * 0.26, y: R * 1.02, r: R * 0.06 }
        ];
      } else if (t.id === 'mosaic') {
        // Long horizontal mosaic lizard: wide wavy eight-circle chain.
        circles = [
          { x: -R * 0.78, y: -R * 0.02, r: R * 0.38 },
          { x: -R * 0.32, y: R * 0.03, r: R * 0.3 },
          { x: R * 0.08, y: R * 0.05, r: R * 0.35 },
          { x: R * 0.48, y: -R * 0.02, r: R * 0.31 },
          { x: R * 0.8, y: -R * 0.01, r: R * 0.21 },
          { x: R * 1.08, y: R * 0.09, r: R * 0.16 },
          { x: R * 1.33, y: R * 0.09, r: R * 0.11 },
          { x: R * 1.53, y: -R * 0.04, r: R * 0.075 }
        ];
      } else if (t.id === 'emperor') {
        // Diagonal imperial lizard: long segmented chain from crowned head to curled tail.
        circles = [
          { x: -R * 0.62, y: -R * 0.54, r: R * 0.4 },
          { x: -R * 0.19, y: -R * 0.2, r: R * 0.27 },
          { x: R * 0.06, y: R * 0.12, r: R * 0.29 },
          { x: R * 0.3, y: R * 0.43, r: R * 0.27 },
          { x: R * 0.55, y: R * 0.69, r: R * 0.19 },
          { x: R * 0.82, y: R * 0.82, r: R * 0.13 },
          { x: R * 1.08, y: R * 0.82, r: R * 0.095 },
          { x: R * 1.3, y: R * 0.66, r: R * 0.07 }
        ];
      } else {
        circles = [{ x: 0, y: 0, r: R }];
      }
      return Object.freeze(circles.map((c) => Object.freeze(c)));
    })
  );

  const MERGE_POINTS = Object.freeze(LIST.map((_, tier) => (tier === 0 ? 0 : (tier * (tier + 1)) / 2)));

  AB.tiers = Object.freeze({
    LIST,
    SHAPES,
    COUNT: LIST.length,
    MAX_TIER: LIST.length - 1,
    DROPPABLE_COUNT: LIST.filter((t) => t.weight > 0).length,
    MERGE_POINTS,
    WEIGHTS: Object.freeze(LIST.filter((t) => t.weight > 0).map((t) => t.weight)),
    get(tier) {
      return LIST[tier];
    },
    pointsFor(tier) {
      return MERGE_POINTS[tier] || 0;
    }
  });
})(globalThis);
