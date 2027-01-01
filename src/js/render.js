(function (global) {
  'use strict';

  const AB = (global.AxolotlBlender = global.AxolotlBlender || {});
  const tiers = AB.tiers;
  const WORLD = AB.engine.WORLD;
  const CONFIG = AB.engine.CONFIG;
  const TAU = Math.PI * 2;
  const FONT = '"Arial Rounded MT Bold", "Trebuchet MS", "DejaVu Sans", system-ui, sans-serif';
  const INK = 'rgba(42,28,51,0.88)';
  // Presentation debounce shared with main.js: brief one-frame overhangs do not flash the warning.
  const DANGER_VISIBLE_AFTER = 0.1;
  // Paper margin reserved below the tank in CSS pixels so a thumb resting at the bottom does not
  // hide floor-level axolotls. The world is scaled to fit above it; the remainder stays backdrop.
  const WORLD_BOTTOM_MARGIN = 40;

  // Tank geometry shared by the backdrop painter and the animated water layer.
  const TANK = Object.freeze({
    TOP: WORLD.TOP_Y - 10,
    LEFT: WORLD.LEFT,
    RIGHT: WORLD.RIGHT,
    FLOOR: WORLD.FLOOR_Y,
    RIM: WORLD.RIM_Y
  });

  function wrapAngle(angle) {
    let a = angle % TAU;
    if (a > Math.PI) a -= TAU;
    else if (a <= -Math.PI) a += TAU;
    return a;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(typeof r === 'number' ? r : 0, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function bodyGradient(ctx, def, R, r, cx, cy) {
    const x = cx || 0;
    const y = cy || 0;
    const g = ctx.createRadialGradient(x - R * 0.3, y - R * 0.38, R * 0.06, x, y, r * 1.08);
    g.addColorStop(0, def.light);
    g.addColorStop(0.55, def.color);
    g.addColorStop(1, def.dark);
    return g;
  }

  function dots(ctx, R, list, color) {
    ctx.fillStyle = color;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      ctx.beginPath();
      ctx.ellipse(d[0] * R, d[1] * R, d[2] * R, d[2] * R * 1.08, 0.4, 0, TAU);
      ctx.fill();
    }
  }

  function glowBlob(ctx, x, y, r) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.0);
    g.addColorStop(0, 'rgba(196,255,150,0.9)');
    g.addColorStop(0.42, 'rgba(140,255,140,0.42)');
    g.addColorStop(1, 'rgba(140,255,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(252,255,224,0.92)';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.5, 0, TAU);
    ctx.fill();
  }

  // ---------- faces ----------

  function drawEye(ctx, x, y, r, iris, s, slit) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = iris || '#2a1c33';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(0.9 / s, r * 0.16);
    ctx.stroke();
    if (slit) {
      // Fuse axolotl: vertical slit pupil instead of a round baby pupil.
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.03, r * 0.22, r * 0.58, 0, 0, TAU);
      ctx.fillStyle = '#1b1324';
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y + r * 0.06, r * 0.55, 0, TAU);
      ctx.fillStyle = '#1b1324';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.34, Math.max(0.62 / s, r * 0.29), 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 0.33, y + r * 0.3, Math.max(0.42 / s, r * 0.14), 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fill();
  }

  function drawSmile(ctx, mx, my, mr, color, width, fang) {
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.strokeStyle = color || INK;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
    if (fang) {
      // tiny open smile with a little tongue peeking out
      ctx.beginPath();
      ctx.ellipse(mx, my + mr * 0.75, mr * 0.34, mr * 0.26, 0, 0, TAU);
      ctx.fillStyle = fang;
      ctx.fill();
    }
  }

  /** Standard front-facing axolotl face. All numeric fields are in units of R. */
  function drawFace(ctx, def, R, s, o) {
    const ex = o.ex * R;
    const ey = o.ey * R;
    const er = o.er * R;
    const bx = (o.bx === undefined ? 1.55 : o.bx) * ex;
    const blush = o.blush || 'rgba(255,104,140,0.34)';
    ctx.fillStyle = blush;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * bx, ey + er * 1.5, er * 1.0, er * 0.56, 0, 0, TAU);
      ctx.fill();
    }
    drawEye(ctx, -ex, ey, er, o.iris || def.iris, s, o.slit);
    drawEye(ctx, ex, ey, er, o.iris || def.iris, s, o.slit);
    if (o.noMouth) return;
    const mx = (o.mx || 0) * R;
    const my = (o.my === undefined ? o.ey + o.er * 0.98 : o.my) * R;
    const mr = (o.mr === undefined ? o.er * 1.15 : o.mr) * R;
    if (o.jagged) {
      // Fuse axolotl: wild zig-zag grin.
      const y0 = my - mr * 0.35;
      const sw = mr * 0.95;
      ctx.beginPath();
      ctx.moveTo(mx - sw, y0);
      ctx.lineTo(mx - sw * 0.5, y0 + mr * 0.42);
      ctx.lineTo(mx, y0);
      ctx.lineTo(mx + sw * 0.5, y0 + mr * 0.42);
      ctx.lineTo(mx + sw, y0);
      ctx.strokeStyle = o.mouth || '#ffe45c';
      ctx.lineWidth = Math.max(1.1 / s, R * 0.05);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      return;
    }
    drawSmile(ctx, mx, my, mr, o.mouth || INK, Math.max(1.0 / s, R * 0.042), o.tongue);
  }

  // ---------- ragdoll rigs ----------
  // Every hatched axolotl is a jointed ragdoll: a swaying head on a neck spring, two two-joint
  // arms, two two-joint legs, a three-joint tail and feathery gills, all driven by damped
  // pendulums simulated in world-angle space. Rest angles are body-local; the spring pulls each
  // joint toward its parent (or the body for root joints), damping is relative to the parent's
  // spin, and the local gravity/acceleration field gives limbs real weight and fling.
  const GILL_RIG = { k: 30, c: 2.0, grav: 26, width: 0.034, feather: 0.56, bend: 0.14 };
  const HEAD_RIG = { k: 78, c: 4.2, grav: 5 };
  const UPPER_LIMB_RIG = { k: 46, c: 2.6, grav: 30 };
  const LOWER_LIMB_RIG = { k: 34, c: 2.4, grav: 34 };
  const TAIL_RIG = { k: 22, c: 1.6, grav: 20 };

  function rawGill(spec) {
    return Object.assign({}, GILL_RIG, spec);
  }
  function mirrorGill(spec) {
    return Object.assign({}, spec, {
      rx: -spec.rx,
      rest: wrapAngle(Math.PI - spec.rest),
      bend: -(spec.bend === undefined ? GILL_RIG.bend : spec.bend)
    });
  }
  /** Build six gills (left outer/mid/inner then the mirrored right trio) from left-side specs. */
  function gillFan(specs) {
    const left = specs.map((sp) => rawGill(sp));
    return left.concat(left.map(mirrorGill));
  }
  function rawChainSpec(spec) {
    const segs = spec.segs.map((sg, i) =>
      Object.assign({}, i === 0 ? UPPER_LIMB_RIG : LOWER_LIMB_RIG, sg, {
        k: sg.k === undefined ? (i === 0 ? UPPER_LIMB_RIG.k : LOWER_LIMB_RIG.k) : sg.k,
        c: sg.c === undefined ? (i === 0 ? UPPER_LIMB_RIG.c : LOWER_LIMB_RIG.c) : sg.c,
        grav: sg.grav === undefined ? (i === 0 ? UPPER_LIMB_RIG.grav : LOWER_LIMB_RIG.grav) : sg.grav
      })
    );
    return { rx: spec.rx, ry: spec.ry, segs };
  }
  function mirrorChain(chain) {
    return {
      rx: -chain.rx,
      ry: chain.ry,
      segs: chain.segs.map((sg) =>
        Object.assign({}, sg, {
          rest: wrapAngle(Math.PI - sg.rest),
          bend: -(sg.bend === undefined ? 0 : sg.bend)
        })
      )
    };
  }
  function pairChains(spec) {
    const left = rawChainSpec(spec);
    return [left, mirrorChain(left)];
  }
  function tailSegs(list) {
    return list.map((seg, i) =>
      Object.assign({}, seg, {
        k: seg.k === undefined ? TAIL_RIG.k * (i ? 0.85 : 1) : seg.k,
        c: seg.c === undefined ? TAIL_RIG.c * (i ? 0.85 : 1) : seg.c,
        grav: seg.grav === undefined ? TAIL_RIG.grav * (i ? 0.8 : 1) : seg.grav
      })
    );
  }

  // ---------- morph geometry shared by rig and art ----------
  // All distances are in units of the tier's nominal radius R. Every hatched morph has a separate
  // head sprite riding on a neck joint, a body sprite, and jointed arms, legs, tail and gills.
  // The proportions are tuned so the rest-pose art still matches the engine's collision
  // silhouettes (with limbs/fins as bounded decoration).
  const UPRIGHT = {
    hatchling: {
      head: { x: 0, y: -0.1, rx: 0.78, ry: 0.7 },
      neck: { x: 0, y: 0.34 },
      body: { x: 0, y: 0.3, rx: 0.76, ry: 0.56 },
      gills: { len: 0.36 },
      arms: { len: 0.19, w: 0.072 },
      legs: { len: 0.19, w: 0.07 },
      tail: { len: 0.23, w: 0.07, rest: [0.15, 0.5, 0.9] }
    },
    leucistic: {
      head: { x: 0, y: -0.26, rx: 0.8, ry: 0.56 },
      neck: { x: 0, y: 0.12 },
      body: { x: 0, y: 0.3, rx: 0.7, ry: 0.6 },
      gills: { len: 0.42 },
      arms: { len: 0.22, w: 0.072, rootX: 0.9 },
      legs: { len: 0.21, w: 0.072, rootX: 0.56, rootY: 0.6 },
      tail: { len: 0.24, w: 0.07, rest: [0.15, 0.5, 0.9] }
    },
    melanoid: {
      head: { x: 0, y: -0.26, rx: 0.8, ry: 0.56 },
      neck: { x: 0, y: 0.12 },
      body: { x: 0, y: 0.3, rx: 0.7, ry: 0.6 },
      gills: { len: 0.4 },
      arms: { len: 0.22, w: 0.072, rootX: 0.9 },
      legs: { len: 0.21, w: 0.072, rootX: 0.56, rootY: 0.6 },
      tail: { len: 0.24, w: 0.07, rest: [0.15, 0.5, 0.9] }
    },
    copper: {
      head: { x: 0, y: -0.26, rx: 0.8, ry: 0.56 },
      neck: { x: 0, y: 0.12 },
      body: { x: 0, y: 0.3, rx: 0.7, ry: 0.6 },
      gills: { len: 0.42 },
      arms: { len: 0.22, w: 0.072, rootX: 0.9 },
      legs: { len: 0.21, w: 0.072, rootX: 0.56, rootY: 0.6 },
      tail: { len: 0.24, w: 0.07, rest: [0.15, 0.5, 0.9] }
    },
    glow: {
      head: { x: 0, y: -0.26, rx: 0.8, ry: 0.56 },
      neck: { x: 0, y: 0.12 },
      body: { x: 0, y: 0.3, rx: 0.7, ry: 0.6 },
      gills: { len: 0.44 },
      arms: { len: 0.22, w: 0.072, rootX: 0.9 },
      legs: { len: 0.21, w: 0.072, rootX: 0.56, rootY: 0.6 },
      tail: { len: 0.24, w: 0.07, rest: [0.15, 0.5, 0.9] }
    },
    piebald: {
      head: { x: 0, y: -0.41, rx: 0.55, ry: 0.5 },
      neck: { x: 0, y: 0.08 },
      body: { x: 0, y: 0.25, rx: 0.73, ry: 0.72 },
      gills: { len: 0.29 },
      arms: { len: 0.11, w: 0.052 },
      legs: { len: 0.14, w: 0.06 },
      tail: { len: 0.15, w: 0.06, rest: [0.55, 0.9, 1.25] }
    },
    silver: {
      head: { x: 0, y: -0.42, rx: 0.6, ry: 0.4 },
      neck: { x: 0, y: -0.04 },
      body: { x: 0, y: 0.22, rx: 0.55, ry: 0.62 },
      gills: { len: 0.23, spread: 0.82, rest: [-2.65, -2.25, -1.85] },
      arms: { len: 0.105, w: 0.048, rootX: 0.78 },
      legs: { len: 0.125, w: 0.052, rootX: 0.52 },
      tail: { len: 0.105, w: 0.05, rest: [0.25, 0.6, 1.0] }
    },
    mosaic: {
      head: { x: 0, y: -0.16, rx: 0.98, ry: 0.66 },
      neck: { x: 0, y: 0.2 },
      body: { x: 0, y: 0.28, rx: 0.98, ry: 0.56 },
      gills: { len: 0.35 },
      arms: { len: 0.17, w: 0.075 },
      legs: { len: 0.135, w: 0.07 },
      tail: { len: 0.23, w: 0.07, rest: [0.1, 0.45, 0.85] }
    },
    emperor: {
      head: { x: 0, y: -0.36, rx: 0.72, ry: 0.54 },
      neck: { x: 0, y: 0.04 },
      body: { x: 0, y: 0.24, rx: 0.82, ry: 0.66 },
      gills: { len: 0.31 },
      arms: { len: 0.115, w: 0.052 },
      legs: { len: 0.145, w: 0.06 },
      tail: { len: 0.15, w: 0.065, rest: [0.4, 0.75, 1.1] }
    }
  };

  const GOLDEN_SPEC = {
    head: { x: -0.48, y: -0.02, rx: 0.38, ry: 0.43 },
    neck: { x: -0.22, y: 0.02 },
    body: { x: 0, y: 0, rx: 0.88, ry: 0.6 }
  };
  const WILD_SPEC = {
    head: { x: -0.66, y: -0.04, rx: 0.44, ry: 0.4 },
    neck: { x: -0.42, y: 0.06 },
    body: { x: 0, y: 0, rx: 1.18, ry: 0.68 }
  };

  const FACES = {
    hatchling: { ex: 0.3, ey: -0.02, er: 0.15, my: 0.2, mr: 0.12, blush: 'rgba(255,120,120,0.3)' },
    leucistic: { ex: 0.29, ey: 0.01, er: 0.135, my: 0.2, mr: 0.115, tongue: '#ff8fb0' },
    melanoid: { ex: 0.29, ey: 0.01, er: 0.13, my: 0.2, mr: 0.11, mouth: 'rgba(238,224,255,0.9)', blush: 'rgba(170,120,240,0.3)' },
    copper: { ex: 0.29, ey: 0.01, er: 0.13, my: 0.2, mr: 0.11, blush: 'rgba(255,110,90,0.3)', tongue: '#ff8a70' },
    glow: { ex: 0.29, ey: 0.01, er: 0.135, my: 0.2, mr: 0.115, blush: 'rgba(110,235,150,0.32)' },
    piebald: { ex: 0.21, ey: -0.02, er: 0.11, my: 0.15, mr: 0.095, blush: 'rgba(255,110,140,0.3)', tongue: '#ff9ab8' },
    silver: { ex: 0.23, ey: -0.02, er: 0.09, my: 0.13, mr: 0.085, blush: 'rgba(150,170,255,0.34)' },
    mosaic: { ex: 0.36, ey: 0.0, er: 0.12, my: 0.23, mr: 0.15, blush: 'rgba(255,120,130,0.32)', tongue: '#ff8a70' },
    emperor: { ex: 0.3, ey: 0.01, er: 0.105, my: 0.245, mr: 0.12, blush: 'rgba(255,140,190,0.3)', tongue: '#ff8fb0' },
    boss: { ex: 0.29, ey: 0.0, er: 0.145, my: 0.26, mr: 0.15, blush: 'rgba(255,110,220,0.34)', slit: true, jagged: true, iris: '#ffe45c', mouth: '#ffe45c' }
  };

  function uprightSpec(id) {
    const u = UPRIGHT[id] || UPRIGHT.leucistic;
    return { id, head: u.head, neck: u.neck, body: u.body, cfg: u };
  }

  const ART_SPECS = [];
  function getArtSpec(tierIndex) {
    if (ART_SPECS[tierIndex] !== undefined && ART_SPECS[tierIndex] !== null) return ART_SPECS[tierIndex];
    const def = tiers.LIST[tierIndex];
    if (!def) return null;
    let spec = null;
    if (def.id === 'golden') spec = Object.assign({ id: def.id }, GOLDEN_SPEC);
    else if (def.id === 'wild') spec = Object.assign({ id: def.id }, WILD_SPEC);
    else if (UPRIGHT[def.id]) spec = uprightSpec(def.id);
    ART_SPECS[tierIndex] = spec;
    return spec;
  }

  function uprightRig(tierIndex) {
    const spec = getArtSpec(tierIndex);
    if (!spec || !spec.cfg) return null;
    const c = spec.cfg;
    const head = spec.head;
    const body = spec.body;
    const gs = c.gills.spread === undefined ? 1 : c.gills.spread;
    const gr = c.gills.rest || [-2.95, -2.45, -1.95];
    const gills = gillFan([
      { rx: -head.rx * 0.82 * gs, ry: -head.ry * 0.22, rest: gr[0], len: c.gills.len, feather: 0.54 },
      { rx: -head.rx * 0.62 * gs, ry: -head.ry * 0.62, rest: gr[1], len: c.gills.len * 1.12, feather: 0.56 },
      { rx: -head.rx * 0.34 * gs, ry: -head.ry * 0.82, rest: gr[2], len: c.gills.len * 0.95, feather: 0.54 }
    ]);
    const arms = pairChains({
      rx: -body.rx * (c.arms.rootX || 0.86),
      ry: body.y - body.ry * (c.arms.rootY === undefined ? 0.22 : c.arms.rootY),
      segs: [
        { rest: 2.3, len: c.arms.len, width: c.arms.w },
        { rest: 2.72, len: c.arms.len * 0.85, width: c.arms.w * 0.88 }
      ]
    });
    const legs = pairChains({
      rx: -body.rx * (c.legs.rootX === undefined ? 0.48 : c.legs.rootX),
      ry: body.y + body.ry * (c.legs.rootY === undefined ? 0.62 : c.legs.rootY),
      segs: [
        { rest: 1.88, len: c.legs.len, width: c.legs.w },
        { rest: 1.6, len: c.legs.len * 0.86, width: c.legs.w * 0.86 }
      ]
    });
    const tr = c.tail.rest;
    const tail = {
      rx: body.rx * (c.tail.rootX === undefined ? 0.68 : c.tail.rootX),
      ry: body.y + body.ry * (c.tail.rootY === undefined ? 0.3 : c.tail.rootY),
      segs: tailSegs([
        { rest: tr[0], len: c.tail.len, width: c.tail.w },
        { rest: tr[1], len: c.tail.len * 0.85, width: c.tail.w * 0.8 },
        { rest: tr[2], len: c.tail.len * 0.65, width: c.tail.w * 0.6 }
      ])
    };
    return {
      head: Object.assign({ rest: -Math.PI / 2 }, HEAD_RIG),
      gills,
      arms,
      legs,
      tail
    };
  }

  function goldenRig() {
    return {
      head: Object.assign({ rest: -Math.PI / 2 }, HEAD_RIG),
      gills: [
        rawGill({ rx: -0.22, ry: -0.24, rest: -2.95, len: 0.27, bend: -0.12, feather: 0.54 }),
        rawGill({ rx: -0.08, ry: -0.34, rest: -2.48, len: 0.33, bend: -0.12, feather: 0.56 }),
        rawGill({ rx: 0.08, ry: -0.38, rest: -2.0, len: 0.31, bend: -0.1, feather: 0.54 })
      ],
      arms: [
        rawChainSpec({
          rx: -0.32,
          ry: 0.26,
          segs: [
            { rest: 2.35, len: 0.12, width: 0.052 },
            { rest: 2.75, len: 0.1, width: 0.046 }
          ]
        }),
        rawChainSpec({
          rx: -0.14,
          ry: 0.33,
          segs: [
            { rest: 2.15, len: 0.115, width: 0.05 },
            { rest: 2.55, len: 0.095, width: 0.044 }
          ]
        })
      ],
      legs: [
        rawChainSpec({
          rx: 0.12,
          ry: 0.33,
          segs: [
            { rest: 1.25, len: 0.13, width: 0.056 },
            { rest: 1.55, len: 0.11, width: 0.048 }
          ]
        }),
        rawChainSpec({
          rx: 0.31,
          ry: 0.27,
          segs: [
            { rest: 1.05, len: 0.12, width: 0.052 },
            { rest: 1.35, len: 0.1, width: 0.046 }
          ]
        })
      ],
      tail: {
        rx: 0.74,
        ry: -0.12,
        segs: tailSegs([
          { rest: -0.5, len: 0.15, width: 0.075 },
          { rest: -0.9, len: 0.125, width: 0.058 },
          { rest: -1.3, len: 0.1, width: 0.044 }
        ])
      }
    };
  }

  function wildRig() {
    return {
      head: Object.assign({ rest: -Math.PI / 2 }, HEAD_RIG),
      gills: [
        rawGill({ rx: -0.24, ry: -0.06, rest: 3.05, len: 0.34, bend: 0.1, feather: 0.54 }),
        rawGill({ rx: -0.16, ry: -0.26, rest: -2.62, len: 0.4, bend: 0.1, feather: 0.56 }),
        rawGill({ rx: 0.0, ry: -0.34, rest: -2.05, len: 0.38, bend: 0.1, feather: 0.54 })
      ],
      arms: [
        rawChainSpec({
          rx: -0.62,
          ry: 0.1,
          segs: [
            { rest: 2.25, len: 0.14, width: 0.052 },
            { rest: 2.6, len: 0.12, width: 0.046 }
          ]
        }),
        rawChainSpec({
          rx: 0.55,
          ry: 0.18,
          segs: [
            { rest: 0.95, len: 0.14, width: 0.052 },
            { rest: 1.3, len: 0.12, width: 0.046 }
          ]
        })
      ],
      legs: [
        rawChainSpec({
          rx: -0.28,
          ry: 0.5,
          segs: [
            { rest: 1.35, len: 0.105, width: 0.05 },
            { rest: 1.65, len: 0.088, width: 0.044 }
          ]
        }),
        rawChainSpec({
          rx: 0.08,
          ry: 0.52,
          segs: [
            { rest: 1.42, len: 0.098, width: 0.048 },
            { rest: 1.72, len: 0.082, width: 0.042 }
          ]
        })
      ],
      tail: {
        rx: 1.0,
        ry: -0.35,
        segs: tailSegs([
          { rest: -0.35, len: 0.17, width: 0.06 },
          { rest: -0.65, len: 0.14, width: 0.05 },
          { rest: -0.95, len: 0.11, width: 0.038 }
        ])
      }
    };
  }

  const RIGS = [];
  function getRig(tierIndex) {
    if (RIGS[tierIndex] !== undefined) return RIGS[tierIndex];
    const def = tiers.LIST[tierIndex];
    let rig = null;
    if (!def || def.id === 'egg' || def.id === 'eyedegg') rig = null;
    else if (def.id === 'golden') rig = goldenRig();
    else if (def.id === 'wild') rig = wildRig();
    else rig = uprightRig(tierIndex);
    RIGS[tierIndex] = rig;
    return rig;
  }

  const BOSS_PAL = Object.freeze({
    color: '#6a44a8',
    dark: '#241640',
    light: '#b79af0',
    accent: '#5cf4ff',
    iris: '#ffe45c',
    feather: '#f2ffff'
  });
  let bossRig = null;
  function getBossRig() {
    if (!bossRig) {
      bossRig = uprightRig(CONFIG.BOSS_TIER);
      if (!bossRig) {
        // Only reached if BOSS_TIER is repointed at a profile/crescent morph: keep it rigged.
        const def = tiers.LIST[CONFIG.BOSS_TIER];
        bossRig = def && def.id === 'golden' ? goldenRig() : def && def.id === 'wild' ? wildRig() : uprightRig(3);
      }
      const colors = ['#6cf6ff', '#ff6ad5', '#6cf6ff', '#ff6ad5', '#6cf6ff', '#ff6ad5'];
      for (let i = 0; i < bossRig.gills.length; i++) {
        bossRig.gills[i].color = colors[i];
        bossRig.gills[i].featherColor = i % 2 ? '#ffd6fa' : '#f4ffff';
      }
      const tint = (list) => {
        for (const chain of list) {
          for (const seg of chain.segs) {
            seg.color = BOSS_PAL.light;
            seg.tip = BOSS_PAL.feather;
          }
        }
      };
      tint(bossRig.arms);
      tint(bossRig.legs);
    }
    return bossRig;
  }

  function drawEggTorso(ctx, def, R, s, lw, fine) {
    const r = R * 0.98;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    const g = ctx.createRadialGradient(-R * 0.32, -R * 0.38, R * 0.06, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, def.color);
    g.addColorStop(1, def.dark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.clip();
    // yolk / embryo ball
    const yg = ctx.createRadialGradient(-R * 0.12, -R * 0.16, R * 0.03, R * 0.02, R * 0.08, R * 0.62);
    yg.addColorStop(0, '#fff8e8');
    yg.addColorStop(0.6, '#ffe1b4');
    yg.addColorStop(1, '#f0b581');
    ctx.beginPath();
    ctx.ellipse(R * 0.01, R * 0.07, R * 0.55, R * 0.55, 0, 0, TAU);
    ctx.fillStyle = yg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(42,28,51,0.3)';
    ctx.lineWidth = fine;
    ctx.stroke();
    // tiny curled embryo comma
    ctx.beginPath();
    ctx.arc(R * 0.02, R * 0.09, R * 0.27, -2.5, 0.7);
    ctx.strokeStyle = '#d98a67';
    ctx.lineWidth = R * 0.15;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(R * 0.02 + Math.cos(-2.5) * R * 0.27, R * 0.09 + Math.sin(-2.5) * R * 0.27, R * 0.1, 0, TAU);
    ctx.fillStyle = '#c5704f';
    ctx.fill();
    // jelly glints
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.34, -R * 0.42, R * 0.25, R * 0.11, -0.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(R * 0.34, -R * 0.34, R * 0.07, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  function eggShapePath(ctx, R) {
    ctx.beginPath();
    ctx.moveTo(0, R * 0.88);
    ctx.bezierCurveTo(-R * 0.24, R * 0.88, -R * 0.8, R * 0.5, -R * 0.9, R * 0.02);
    ctx.bezierCurveTo(-R * 1.0, -R * 0.36, -R * 0.7, -R * 0.8, 0, -R * 0.8);
    ctx.bezierCurveTo(R * 0.7, -R * 0.8, R * 1.0, -R * 0.36, R * 0.9, R * 0.02);
    ctx.bezierCurveTo(R * 0.8, R * 0.5, R * 0.24, R * 0.88, 0, R * 0.88);
    ctx.closePath();
  }

  function drawEyedEggTorso(ctx, def, R, s, lw, fine) {
    eggShapePath(ctx, R);
    const g = ctx.createLinearGradient(-R * 0.7, -R * 0.8, R * 0.7, R * 0.9);
    g.addColorStop(0, '#fff7f0');
    g.addColorStop(0.45, def.color);
    g.addColorStop(1, def.dark);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    eggShapePath(ctx, R);
    ctx.clip();

    // Curled baby axolotl embryo seen through the jelly.
    const cx = R * 0.03;
    const cy = R * 0.12;
    const rr = R * 0.41;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, rr, -2.72, 0.98, false);
    ctx.strokeStyle = 'rgba(42,28,51,0.75)';
    ctx.lineWidth = R * 0.3;
    ctx.stroke();
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = R * 0.21;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,236,242,0.5)';
    ctx.lineWidth = R * 0.07;
    ctx.stroke();
    // tail taper at the end of the curl
    const ex = cx + Math.cos(0.98) * rr;
    const ey = cy + Math.sin(0.98) * rr;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.quadraticCurveTo(ex + R * 0.16, ey + R * 0.06, ex + R * 0.2, ey - R * 0.06);
    ctx.strokeStyle = 'rgba(42,28,51,0.75)';
    ctx.lineWidth = R * 0.15;
    ctx.stroke();
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = R * 0.09;
    ctx.stroke();
    // head at the start of the curl
    const hx = cx + Math.cos(-2.72) * rr;
    const hy = cy + Math.sin(-2.72) * rr;
    const hr = R * 0.3;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, TAU);
    const hg = ctx.createRadialGradient(hx - hr * 0.3, hy - hr * 0.35, hr * 0.1, hx, hy, hr);
    hg.addColorStop(0, '#fff0f4');
    hg.addColorStop(0.5, def.accent);
    hg.addColorStop(1, '#e0648e');
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = fine * 1.2;
    ctx.stroke();
    // gill nubs
    for (const a of [-2.95, -2.5, -2.05]) {
      ctx.beginPath();
      ctx.moveTo(hx + Math.cos(a) * hr * 0.7, hy + Math.sin(a) * hr * 0.8);
      ctx.lineTo(hx + Math.cos(a) * hr * 1.35, hy + Math.sin(a) * hr * 1.35);
      ctx.strokeStyle = INK;
      ctx.lineWidth = R * 0.075;
      ctx.stroke();
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = R * 0.045;
      ctx.stroke();
    }
    // eye
    ctx.beginPath();
    ctx.arc(hx - R * 0.03, hy, R * 0.09, 0, TAU);
    ctx.fillStyle = '#2a1c33';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx - R * 0.055, hy - R * 0.028, R * 0.03, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fill();

    // Jelly sheen over the embryo so it reads as suspended in egg jelly.
    const sheen = ctx.createLinearGradient(-R * 0.6, -R * 0.8, R * 0.4, R * 0.4);
    sheen.addColorStop(0, 'rgba(255,255,255,0.42)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.08)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    // little bubbles
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = fine;
    for (const [bx, by, br] of [[0.5, -0.4, 0.06], [0.62, 0.34, 0.045], [-0.58, 0.42, 0.05]]) {
      ctx.beginPath();
      ctx.arc(bx * R, by * R, br * R, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    // exterior highlight
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.42, -R * 0.46, R * 0.2, R * 0.085, -0.55, 0, TAU);
    ctx.fill();
    eggShapePath(ctx, R);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
  }


  const MOSAIC_TILE_COLORS = ['#ff8a70', '#ffd35a', '#9a86ee', '#58d6c8', '#f6f1e4', '#2f7f8a', '#ff9fc0', '#8fd06a', '#ffb347'];

  function drawSparkle(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.36;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ---------- appendage drawing ----------

  function drawGill(ctx, R, s, seg, ang, pal) {
    drawGillAt(ctx, R, s, seg, ang, pal, seg.rx * R, seg.ry * R);
  }

  /** Draw a gill with its root at (rootX, rootY) and rest direction `ang` in the current frame. */
  function drawGillAt(ctx, R, s, seg, ang, pal, rootX, rootY) {
    const fine = Math.max(0.7 / s, R * 0.02);
    const len = seg.len * R;
    const gx = Math.cos(ang);
    const gy = Math.sin(ang);
    const nx = -gy;
    const ny = gx;
    const bend = (seg.bend === undefined ? 0.14 : seg.bend) * len;
    const cx = rootX + gx * len * 0.5 + nx * bend;
    const cy = rootY + gy * len * 0.5 + ny * bend;
    const tipX = rootX + gx * len;
    const tipY = rootY + gy * len;
    const stalkCol = seg.color || pal.accent;
    const featherCol = seg.featherColor || pal.feather || pal.light;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Stalk: ink halo then colour.
    ctx.beginPath();
    ctx.moveTo(rootX, rootY);
    ctx.quadraticCurveTo(cx, cy, tipX, tipY);
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.0 / s, R * 0.082);
    ctx.stroke();
    ctx.strokeStyle = stalkCol;
    ctx.lineWidth = Math.max(0.6 / s, R * 0.05);
    ctx.stroke();

    // Feathery fronds along the outer part of the stalk.
    const fr = (seg.feather === undefined ? 0.5 : seg.feather) * len;
    const steps = R < 30 ? [0.52, 0.8] : [0.46, 0.68, 0.88];
    for (let k = 0; k < steps.length; k++) {
      const t = steps[k];
      const it = 1 - t;
      const px = it * it * rootX + 2 * it * t * cx + t * t * tipX;
      const py = it * it * rootY + 2 * it * t * cy + t * t * tipY;
      let tx = 2 * it * (cx - rootX) + 2 * t * (tipX - cx);
      let ty = 2 * it * (cy - rootY) + 2 * t * (tipY - cy);
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const sx = -ty;
      const sy = tx;
      const fl = fr * (0.72 + 0.28 * Math.sin((Math.PI * (k + 0.7)) / (steps.length + 0.4)));
      ctx.fillStyle = k % 2 === 0 ? featherCol : stalkCol;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        const bx = px + tx * fl * 0.66;
        const by = py + ty * fl * 0.66;
        const ox = px + sx * side * fl * 1.0 + tx * fl * 0.24;
        const oy = py + sy * side * fl * 1.0 + ty * fl * 0.24;
        const ix = px + sx * side * fl * 0.32 + tx * fl * 0.36;
        const iy = py + sy * side * fl * 0.32 + ty * fl * 0.36;
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(ox, oy, bx, by);
        ctx.quadraticCurveTo(ix, iy, px, py);
      }
      ctx.fill();
    }
    // Round tip bulb.
    ctx.beginPath();
    ctx.arc(tipX, tipY, Math.max(0.9 / s, R * 0.048), 0, TAU);
    ctx.fillStyle = stalkCol;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = fine;
    ctx.stroke();
  }

  /** Conservative root-local bounds (in world units) for a gill sprite. */
  function gillBounds(seg, R) {
    const len = seg.len * R;
    const fr = (seg.feather === undefined ? 0.5 : seg.feather) * len;
    const pad = 0.1 * len + 0.05 * R;
    const halfH = fr + 0.2 * len + pad;
    return { x: -pad, y: -halfH, w: len + 2 * pad + 0.07 * R, h: halfH * 2 };
  }

  /** Conservative joint-local bounds for one articulated limb segment sprite (extends along +x). */
  function limbSegBounds(seg, R, isLast, kind) {
    const len = seg.len * R;
    const w = seg.width * R;
    const pad = 0.08 * R + w * 0.5;
    const tipReach = isLast ? w * (kind === 'leg' ? 2.2 : 1.8) : 0;
    const halfH = w * 2.1 + pad;
    return { x: -w - pad, y: -halfH, w: len + tipReach + w * 2 + pad * 2, h: halfH * 2 };
  }

  /** Draw one jointed limb segment extending along +x from the joint, with a paw/foot at its tip. */
  function drawLimbSegment(ctx, R, s, seg, kind, isLast, pal, color) {
    const fine = Math.max(0.7 / s, R * 0.02);
    const len = seg.len * R;
    const w = seg.width * R;
    const fill = color || seg.color || pal.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Tapered limb: slightly narrower at the distal joint.
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, 0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = w * 2 + fine * 2;
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = w * 2;
    ctx.stroke();
    // soft top highlight along the limb
    ctx.beginPath();
    ctx.moveTo(w * 0.45, -w * 0.42);
    ctx.lineTo(Math.max(w * 0.55, len - w * 0.35), -w * 0.42);
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = w * 0.52;
    ctx.stroke();

    if (isLast) {
      const tipCol = seg.tip || pal.light;
      const toeR = w * 0.42;
      const spread = kind === 'leg' ? 0.5 : 0.44;
      const reach = kind === 'leg' ? 1.4 : 1.2;
      // palm / heel pad
      ctx.beginPath();
      ctx.arc(len + w * 0.1, 0, w * 0.82, 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = fine;
      ctx.stroke();
      // three stubby toes / fingers fanned forward
      for (let k = -1; k <= 1; k++) {
        const a = k * spread;
        const tx = len + w * 0.1 + Math.cos(a) * w * reach;
        const ty = Math.sin(a) * w * reach;
        ctx.beginPath();
        ctx.moveTo(len, 0);
        ctx.lineTo(tx, ty);
        ctx.strokeStyle = INK;
        ctx.lineWidth = w * 0.86 + fine * 2;
        ctx.stroke();
        ctx.strokeStyle = tipCol;
        ctx.lineWidth = w * 0.86;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tx, ty, toeR, 0, TAU);
        ctx.fillStyle = tipCol;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = fine;
        ctx.stroke();
      }
    }
  }

  function drawTailSegment(ctx, R, s, seg, pal, withTip, trimRoot) {
    const w = seg.width * R;
    const len = seg.len * R;
    const fine = Math.max(0.7 / s, R * 0.02);
    // The first link is drawn over the body rim from its hip root; pull its round root cap
    // inward so the ink outline does not leave a dark arc inside the belly.
    const startX = trimRoot ? w * 0.62 : 0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(len, 0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = w * 2 + fine * 2;
    ctx.stroke();
    ctx.strokeStyle = seg.color || pal.color;
    ctx.lineWidth = w * 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = w * 0.5;
    ctx.stroke();
    if (withTip) {
      ctx.beginPath();
      ctx.arc(len, 0, w, 0, TAU);
      ctx.fillStyle = seg.color || pal.color;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = fine;
      ctx.stroke();
    }
  }

  function tailSegmentBounds(seg, R, withTip) {
    const len = seg.len * R;
    const w = seg.width * R;
    const pad = w + 0.07 * R;
    return { x: -pad, y: -pad, w: len + pad * 2 + (withTip ? w * 0.4 : 0), h: pad * 2 };
  }

  function drawTail(ctx, R, s, chain, angles, pal, limbs) {
    const segs = chain.segs;
    const fine = Math.max(0.7 / s, R * 0.02);
    const P = [{ x: chain.rx * R, y: chain.ry * R }];
    for (let i = 0; i < segs.length; i++) {
      const a = angles[i];
      const prev = P[i];
      P.push({ x: prev.x + Math.cos(a) * segs[i].len * R, y: prev.y + Math.sin(a) * segs[i].len * R });
    }
    const last = P.length - 1;

    // Spine: cached rigid capsules (or live vectors for previews) rotated about each joint.
    for (let i = 0; i < segs.length; i++) {
      const a = angles[i];
      const withTip = i === segs.length - 1;
      const trimRoot = i === 0;
      if (limbs) {
        const sp = limbs.sprite('t' + i, R, tailSegmentBounds(segs[i], R, withTip), (octx, ss) =>
          drawTailSegment(octx, R, ss, segs[i], pal, withTip, trimRoot)
        );
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(a);
        ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(a);
        drawTailSegment(ctx, R, s, segs[i], pal, withTip, trimRoot);
        ctx.restore();
      }
    }

    // Prominent fin fluke drawn over the outer edge of the spine so it always reads as a tail
    // (not a stray leg). Live path: depends on every tail joint angle.
    const aLast = angles[segs.length - 1];
    const t = { x: Math.cos(aLast), y: Math.sin(aLast) };
    const n = { x: Math.sin(aLast), y: -Math.cos(aLast) };
    const wRoot = segs[0].width * R;
    const wTip = segs[segs.length - 1].width * R;
    const pA = P[0];
    const pB = P[last];
    const cx = pB.x - pA.x;
    const cy = pB.y - pA.y;
    const bulge = wRoot * 2.75;
    const c1x = pA.x + cx * 0.28 + n.x * bulge * 0.85;
    const c1y = pA.y + cy * 0.28 + n.y * bulge * 0.85;
    const c2x = pA.x + cx * 0.72 + n.x * bulge * 1.15;
    const c2y = pA.y + cy * 0.72 + n.y * bulge * 1.15;
    const fanX = pB.x + n.x * wTip * 3.0 + t.x * wTip * 0.6;
    const fanY = pB.y + n.y * wTip * 3.0 + t.y * wTip * 0.6;
    const backX = pB.x + t.x * wTip * 1.9 + n.x * wTip * 0.8;
    const backY = pB.y + t.y * wTip * 1.9 + n.y * wTip * 0.8;
    const pMid = P[last - 1];
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, fanX, fanY);
    ctx.quadraticCurveTo(pB.x + t.x * wTip * 2.6 + n.x * wTip * 2.0, pB.y + t.y * wTip * 2.6 + n.y * wTip * 2.0, backX, backY);
    ctx.quadraticCurveTo(pMid.x, pMid.y, pA.x, pA.y);
    ctx.closePath();
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.8;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Stroke only the free outer edge of the membrane so it reads as a fin attached to the
    // tail rather than a separate looped outline.
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, fanX, fanY);
    ctx.quadraticCurveTo(pB.x + t.x * wTip * 2.6 + n.x * wTip * 2.0, pB.y + t.y * wTip * 2.6 + n.y * wTip * 2.0, backX, backY);
    ctx.strokeStyle = INK;
    ctx.lineWidth = fine;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Subtle fin rays from the tail root toward the fluke.
    ctx.beginPath();
    ctx.moveTo(pA.x + cx * 0.25, pA.y + cy * 0.25);
    ctx.quadraticCurveTo(pA.x + cx * 0.55 + n.x * bulge * 0.5, pA.y + cy * 0.55 + n.y * bulge * 0.5, pB.x + n.x * wTip * 1.6, pB.y + n.y * wTip * 1.6);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(0.6 / s, R * 0.018);
    ctx.stroke();
  }

  function drawChain(ctx, R, s, chain, angles, offset, kind, pal, limbs, prefix) {
    let px = chain.rx * R;
    let py = chain.ry * R;
    for (let i = 0; i < chain.segs.length; i++) {
      const seg = chain.segs[i];
      const isLast = i === chain.segs.length - 1;
      const ang = angles ? angles[offset + i] : seg.rest;
      if (limbs) {
        const sp = limbs.sprite(prefix + i, R, limbSegBounds(seg, R, isLast, kind), (octx, ss) =>
          drawLimbSegment(octx, R, ss, seg, kind, isLast, pal)
        );
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        drawLimbSegment(ctx, R, s, seg, kind, isLast, pal);
        ctx.restore();
      }
      px += Math.cos(ang) * seg.len * R;
      py += Math.sin(ang) * seg.len * R;
    }
  }

  function headDeltaOf(pose, bodyAngle) {
    return pose ? wrapAngle(pose.hp - bodyAngle + Math.PI / 2) : 0;
  }

  /** Run `fn` in head-local coordinates (origin at the head centre, rotated about the neck). */
  function withHeadFrame(ctx, spec, R, delta, fn) {
    ctx.save();
    ctx.translate(spec.neck.x * R, spec.neck.y * R);
    if (delta) ctx.rotate(delta);
    ctx.translate((spec.head.x - spec.neck.x) * R, (spec.head.y - spec.neck.y) * R);
    fn();
    ctx.restore();
  }

  function drawGillsInHead(ctx, rig, pal, R, s, bodyAngle, headDelta, pose, limbs) {
    for (let i = 0; i < rig.gills.length; i++) {
      const seg = rig.gills[i];
      const ang = pose ? wrapAngle(pose.gp[i] - bodyAngle - headDelta) : seg.rest;
      if (limbs) {
        const sp = limbs.sprite('g' + i, R, gillBounds(seg, R), (octx, ss) => drawGillAt(octx, R, ss, seg, 0, pal, 0, 0));
        ctx.save();
        ctx.translate(seg.rx * R, seg.ry * R);
        ctx.rotate(ang);
        ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
        ctx.restore();
      } else {
        drawGill(ctx, R, s, seg, ang, pal);
      }
    }
  }

  function localAngles(angles, bodyAngle) {
    if (!angles) return null;
    const out = new Array(angles.length);
    for (let i = 0; i < angles.length; i++) out[i] = wrapAngle(angles[i] - bodyAngle);
    return out;
  }

  // ---------- full-body art ----------

  function skinFill(ctx, def, rx, ry, R) {
    const g = ctx.createRadialGradient(-rx * 0.32, -ry * 0.38, R * 0.06, 0, 0, Math.max(rx, ry) * 1.15);
    g.addColorStop(0, def.light);
    g.addColorStop(0.55, def.color);
    g.addColorStop(1, def.dark);
    return g;
  }

  function axolotlHeadPath(ctx, rx, ry) {
    ctx.beginPath();
    ctx.moveTo(0, -ry);
    ctx.bezierCurveTo(rx * 0.58, -ry, rx * 0.97, -ry * 0.66, rx, -ry * 0.06);
    ctx.bezierCurveTo(rx * 1.02, ry * 0.5, rx * 0.6, ry, 0, ry);
    ctx.bezierCurveTo(-rx * 0.6, ry, -rx * 1.02, ry * 0.5, -rx, -ry * 0.06);
    ctx.bezierCurveTo(-rx * 0.97, -ry * 0.66, -rx * 0.58, -ry, 0, -ry);
    ctx.closePath();
  }

  function axolotlBodyPath(ctx, rx, ry) {
    ctx.beginPath();
    ctx.moveTo(0, -ry);
    ctx.bezierCurveTo(rx * 0.58, -ry, rx * 0.9, -ry * 0.45, rx * 0.94, ry * 0.08);
    ctx.bezierCurveTo(rx, ry * 0.62, rx * 0.62, ry, 0, ry);
    ctx.bezierCurveTo(-rx * 0.62, ry, -rx, ry * 0.62, -rx * 0.94, ry * 0.08);
    ctx.bezierCurveTo(-rx * 0.9, -ry * 0.45, -rx * 0.58, -ry, 0, -ry);
    ctx.closePath();
  }

  function partDots(ctx, rx, ry, list, color, R) {
    ctx.fillStyle = color;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      ctx.beginPath();
      ctx.ellipse(d[0] * rx, d[1] * ry, d[2] * R, d[2] * R * 1.08, 0.4, 0, TAU);
      ctx.fill();
    }
  }

  function partEllipse(ctx, x, y, rx, ry, rot, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }

  const GLOW_BLOBS_BODY = [[-0.66, -0.42, 0.12], [0.62, -0.5, 0.1], [0.76, 0.06, 0.085], [-0.76, 0.1, 0.09], [0.3, 0.62, 0.1], [-0.36, 0.6, 0.075], [0.0, -0.62, 0.08], [-0.16, 0.04, 0.065], [0.8, 0.46, 0.055]];
  const GLOW_BLOBS_HEAD = [[-0.68, -0.45, 0.1], [0.62, -0.5, 0.085], [0.76, 0.05, 0.07], [-0.76, 0.12, 0.075], [0.05, -0.78, 0.07], [-0.2, -0.72, 0.055], [0.72, 0.52, 0.05], [-0.7, 0.48, 0.05]];

  function paintDetail(ctx, def, R, s, fine, spec, region, rx, ry) {
    const id = def.id;
    const head = region === 'head';
    if (id === 'hatchling') {
      if (!head) {
        partEllipse(ctx, 0, ry * 0.24, rx * 0.62, ry * 0.5, 0, 'rgba(255,240,190,0.58)');
        partEllipse(ctx, 0, ry * 0.34, rx * 0.3, ry * 0.24, 0, 'rgba(255,214,150,0.5)');
      } else {
        partEllipse(ctx, 0, ry * 0.42, rx * 0.5, ry * 0.34, 0, 'rgba(255,232,178,0.42)');
      }
      partDots(ctx, rx, ry, [[-0.62, -0.42, 0.06], [0.58, -0.34, 0.05], [0.72, 0.16, 0.05], [-0.72, 0.2, 0.05], [-0.3, 0.65, 0.04], [0.38, 0.6, 0.04], [0.2, -0.66, 0.04]], 'rgba(255,255,255,0.34)', R);
      partEllipse(ctx, -rx * 0.36, -ry * 0.5, rx * 0.26, ry * 0.12, -0.5, 'rgba(255,255,255,0.32)');
    } else if (id === 'leucistic') {
      partEllipse(ctx, 0, ry * 0.2, rx * 0.62, ry * 0.55, 0, head ? 'rgba(255,246,250,0.28)' : 'rgba(255,255,255,0.4)');
      if (head) {
        partDots(ctx, rx, ry, [[-0.68, -0.44, 0.06], [0.62, -0.34, 0.055], [0.72, 0.2, 0.045], [-0.74, 0.16, 0.05], [-0.26, -0.72, 0.04], [0.3, -0.66, 0.038]], 'rgba(255,255,255,0.32)', R);
      } else {
        partDots(ctx, rx, ry, [[-0.68, -0.3, 0.075], [0.62, -0.4, 0.065], [0.75, 0.15, 0.055], [-0.78, 0.1, 0.06], [-0.4, 0.65, 0.045], [0.45, 0.6, 0.05], [-0.15, -0.55, 0.045], [0.2, 0.78, 0.04]], 'rgba(255,255,255,0.3)', R);
      }
      partEllipse(ctx, -rx * 0.34, -ry * 0.5, rx * 0.26, ry * 0.1, -0.5, 'rgba(255,255,255,0.32)');
    } else if (id === 'melanoid') {
      partEllipse(ctx, 0, ry * 0.2, rx * 0.62, ry * 0.55, 0, 'rgba(170,140,220,0.2)');
      if (head) {
        partDots(ctx, rx, ry, [[-0.66, -0.46, 0.08], [0.56, -0.52, 0.07], [0.74, -0.08, 0.07], [-0.76, 0.06, 0.065], [0.4, 0.68, 0.06], [-0.42, 0.66, 0.06]], 'rgba(24,14,40,0.36)', R);
        partDots(ctx, rx, ry, [[-0.3, -0.68, 0.032], [0.44, 0.44, 0.03], [-0.2, 0.76, 0.028], [0.74, -0.42, 0.028], [-0.74, 0.34, 0.026]], 'rgba(200,170,250,0.42)', R);
      } else {
        partDots(ctx, rx, ry, [[-0.62, -0.44, 0.085], [0.55, -0.56, 0.07], [0.74, -0.06, 0.075], [-0.76, 0.0, 0.07], [0.3, 0.62, 0.07], [-0.42, 0.54, 0.06]], 'rgba(24,14,40,0.36)', R);
        partDots(ctx, rx, ry, [[-0.22, -0.64, 0.035], [0.6, 0.36, 0.035], [-0.2, 0.68, 0.03], [0.72, -0.36, 0.03], [-0.72, 0.3, 0.028]], 'rgba(200,170,250,0.42)', R);
      }
      partEllipse(ctx, -rx * 0.34, -ry * 0.46, rx * 0.3, ry * 0.11, -0.55, 'rgba(255,255,255,0.24)');
    } else if (id === 'copper') {
      partEllipse(ctx, 0, ry * 0.2, rx * 0.62, ry * 0.55, 0, 'rgba(255,228,196,0.5)');
      if (head) {
        partDots(ctx, rx, ry, [[-0.66, -0.4, 0.06], [0.58, -0.44, 0.065], [0.74, 0.02, 0.06], [-0.76, 0.12, 0.055], [-0.3, 0.72, 0.045], [0.4, 0.66, 0.05], [0.06, -0.7, 0.045]], 'rgba(255,236,200,0.55)', R);
        partDots(ctx, rx, ry, [[-0.28, -0.58, 0.07], [0.3, -0.22, 0.055], [-0.5, 0.32, 0.05], [0.54, 0.2, 0.05], [0.04, 0.74, 0.045]], 'rgba(150,72,30,0.34)', R);
      } else {
        partDots(ctx, rx, ry, [[-0.6, -0.4, 0.06], [0.54, -0.46, 0.065], [0.74, -0.04, 0.06], [-0.76, 0.12, 0.06], [-0.38, 0.6, 0.05], [0.42, 0.58, 0.055], [0.06, -0.66, 0.045], [-0.14, 0.72, 0.04], [0.66, 0.32, 0.04], [-0.68, -0.2, 0.04]], 'rgba(255,236,200,0.55)', R);
        partDots(ctx, rx, ry, [[-0.3, -0.54, 0.075], [0.28, -0.2, 0.06], [-0.46, 0.3, 0.055], [0.5, 0.2, 0.05], [0.04, 0.62, 0.055]], 'rgba(150,72,30,0.34)', R);
      }
      partEllipse(ctx, -rx * 0.34, -ry * 0.48, rx * 0.26, ry * 0.1, -0.5, 'rgba(255,255,255,0.3)');
    } else if (id === 'glow') {
      partEllipse(ctx, 0, ry * 0.2, rx * 0.62, ry * 0.55, 0, 'rgba(250,255,214,0.62)');
      const blobs = head ? GLOW_BLOBS_HEAD : GLOW_BLOBS_BODY;
      for (let i = 0; i < blobs.length; i++) glowBlob(ctx, blobs[i][0] * rx, blobs[i][1] * ry, blobs[i][2] * R);
      partEllipse(ctx, -rx * 0.36, -ry * 0.5, rx * 0.26, ry * 0.1, -0.5, 'rgba(255,255,255,0.24)');
    } else if (id === 'piebald') {
      const patch = 'rgba(66,52,76,0.94)';
      if (!head) partEllipse(ctx, 0, ry * 0.2, rx * 0.56, ry * 0.52, 0, 'rgba(255,250,242,0.78)');
      const patches = head
        ? [[-0.72, -0.42, 0.22, 0.17, -0.35], [0.66, 0.34, 0.2, 0.15, 0.35], [-0.72, 0.42, 0.15, 0.12, 0.2], [0.2, -0.82, 0.14, 0.1, 0.25], [-0.34, -0.7, 0.11, 0.08, -0.2]]
        : [[-0.56, -0.36, 0.24, 0.2, -0.22], [0.62, -0.42, 0.24, 0.17, 0.35], [0.66, 0.42, 0.2, 0.16, 0.2], [-0.6, 0.36, 0.17, 0.15, 0.3], [0.16, 0.78, 0.15, 0.1, 0.1], [-0.12, -0.72, 0.12, 0.09, 0.2]];
      for (let i = 0; i < patches.length; i++) {
        const p = patches[i];
        ctx.beginPath();
        ctx.ellipse(p[0] * rx, p[1] * ry, p[2] * R, p[3] * R, p[4], 0, TAU);
        ctx.fillStyle = patch;
        ctx.fill();
      }
      partDots(ctx, rx, ry, head ? [[-0.5, -0.62, 0.028], [0.8, 0.05, 0.024], [-0.82, 0.14, 0.024]] : [[-0.38, -0.58, 0.028], [0.76, 0.16, 0.026], [-0.78, 0.66, 0.026], [0.3, 0.56, 0.026], [-0.8, -0.08, 0.026]], patch, R);
      partEllipse(ctx, -rx * 0.36, -ry * 0.58, rx * 0.22, ry * 0.08, -0.55, 'rgba(255,255,255,0.3)');
    } else if (id === 'silver') {
      partEllipse(ctx, 0, ry * 0.18, rx * 0.64, ry * 0.56, 0, 'rgba(248,252,255,0.6)');
      const bands = [[-0.36, 0.14, 0.92], [0.04, 0.1, 1.0], [0.38, 0.12, 0.9]];
      for (const [bx, bw, alpha] of bands) {
        ctx.fillStyle = `rgba(255,255,255,${0.2 * alpha})`;
        ctx.beginPath();
        ctx.ellipse(bx * rx, -ry * 0.08, bw * rx, ry * 0.75, 0.25, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = fine;
      const rows = head ? 2 : 4;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < 3; col++) {
          const sx = (col - 1) * rx * 0.5 + (row % 2 ? rx * 0.14 : 0);
          const sy = -ry * 0.68 + (row + 0.4) * (ry * 1.3 / rows);
          ctx.beginPath();
          ctx.arc(sx, sy, R * 0.095, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
      partDots(ctx, rx, ry, [[-0.66, -0.44, 0.06], [0.58, -0.56, 0.05], [0.72, 0.1, 0.045], [-0.72, 0.02, 0.04]], 'rgba(196,224,255,0.5)', R);
      partEllipse(ctx, -rx * 0.3, -ry * 0.64, rx * 0.2, ry * 0.07, -0.55, 'rgba(255,255,255,0.4)');
    } else if (id === 'mosaic') {
      for (let row = -3; row <= 3; row++) {
        for (let col = -5; col <= 5; col++) {
          const n = Math.abs((row * 131 + col * 557 + row * col * 37) % 997);
          if (n % 6 === 0) continue;
          const cx = col * rx * 0.28 + (row % 2 ? rx * 0.14 : 0);
          const cy = row * ry * 0.27 + ry * 0.04;
          if ((cx * cx) / (rx * rx) + (cy * cy) / (ry * ry) > 1.02) continue;
          const rot = ((n % 7) - 3) * 0.09;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          roundRect(ctx, -R * 0.12, -R * 0.095, R * 0.24, R * 0.19, R * 0.055);
          ctx.fillStyle = MOSAIC_TILE_COLORS[n % MOSAIC_TILE_COLORS.length];
          ctx.globalAlpha = 0.9;
          ctx.fill();
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = fine;
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.restore();
        }
      }
      if (!head) partEllipse(ctx, 0, ry * 0.16, rx * 0.46, ry * 0.55, 0, 'rgba(255,250,240,0.78)');
      else partEllipse(ctx, 0, ry * 0.34, rx * 0.46, ry * 0.44, 0, 'rgba(255,250,240,0.62)');
      partEllipse(ctx, -rx * 0.42, -ry * 0.5, rx * 0.34, ry * 0.12, -0.4, 'rgba(255,255,255,0.26)');
    } else if (id === 'emperor') {
      const sheenBands = [
        ['rgba(110,230,255,0.3)', -0.5, -0.2],
        ['rgba(255,140,220,0.24)', 0.1, 0.1],
        ['rgba(255,225,130,0.24)', 0.55, 0.2]
      ];
      for (const [col, off, rot] of sheenBands) {
        ctx.save();
        ctx.translate(off * rx, 0);
        ctx.rotate(rot);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(0, -ry * 0.1, rx * 0.15, ry * 0.95, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      if (!head) {
        const belly = ctx.createRadialGradient(0, ry * 0.22, R * 0.05, 0, ry * 0.22, ry * 0.62);
        belly.addColorStop(0, 'rgba(255,247,214,0.72)');
        belly.addColorStop(0.7, 'rgba(216,200,255,0.4)');
        belly.addColorStop(1, 'rgba(216,200,255,0)');
        ctx.fillStyle = belly;
        ctx.beginPath();
        ctx.ellipse(0, ry * 0.22, rx * 0.48, ry * 0.5, 0, 0, TAU);
        ctx.fill();
      }
      const stars = [[-0.62, -0.46, 0.06], [0.58, -0.54, 0.05], [0.72, -0.06, 0.045], [-0.74, 0.06, 0.05], [0.4, 0.62, 0.045], [-0.4, 0.6, 0.04], [0.06, -0.72, 0.05], [0.68, 0.36, 0.038]];
      for (const [sx, sy, sr] of stars) drawSparkle(ctx, sx * rx, sy * ry, sr * R, '#ffe9a0');
      partDots(ctx, rx, ry, [[-0.48, -0.6, 0.02], [0.4, -0.64, 0.018], [0.76, 0.2, 0.02], [-0.76, 0.28, 0.018], [0.3, 0.52, 0.018], [-0.3, 0.54, 0.02], [0.06, -0.3, 0.016]], 'rgba(255,244,200,0.75)', R);
      partEllipse(ctx, -rx * 0.3, -ry * 0.6, rx * 0.26, ry * 0.09, -0.5, 'rgba(255,255,255,0.28)');
    }
  }

  function drawUprightBody(ctx, def, R, s, lw, fine, spec) {
    const body = spec.body;
    const rx = body.rx * R;
    const ry = body.ry * R;
    ctx.save();
    ctx.translate(body.x * R, body.y * R);
    axolotlBodyPath(ctx, rx, ry);
    ctx.fillStyle = skinFill(ctx, def, rx, ry, R);
    ctx.fill();
    ctx.save();
    axolotlBodyPath(ctx, rx, ry);
    ctx.clip();
    paintDetail(ctx, def, R, s, fine, spec, 'body', rx, ry);
    // soft volume: top sheen, bottom shade
    const sheen = ctx.createLinearGradient(0, -ry, 0, ry);
    sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(30,18,50,0.16)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-rx, -ry, rx * 2, ry * 2);
    ctx.restore();
    axolotlBodyPath(ctx, rx, ry);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.restore();
  }

  function drawCrown(ctx, R, s, lw, fine, baseY) {
    const h = R * 0.36;
    const hw = R * 0.23;
    ctx.beginPath();
    ctx.moveTo(-hw, baseY);
    ctx.lineTo(-hw * 1.18, baseY - h * 0.78);
    ctx.lineTo(-hw * 0.5, baseY - h * 0.4);
    ctx.lineTo(0, baseY - h);
    ctx.lineTo(hw * 0.5, baseY - h * 0.4);
    ctx.lineTo(hw * 1.18, baseY - h * 0.78);
    ctx.lineTo(hw, baseY);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, baseY - h, 0, baseY);
    g.addColorStop(0, '#fff3b8');
    g.addColorStop(0.5, '#ffd35a');
    g.addColorStop(1, '#d98f1f');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-hw, baseY - R * 0.05);
    ctx.lineTo(hw, baseY - R * 0.05);
    ctx.strokeStyle = 'rgba(160,96,20,0.6)';
    ctx.lineWidth = Math.max(1 / s, R * 0.03);
    ctx.stroke();
    const jewels = [[-hw * 1.12, baseY - h * 0.68, '#ff5a7a'], [0, baseY - h * 0.86, '#58e0e0'], [hw * 1.12, baseY - h * 0.68, '#ff5a7a']];
    for (const [jx, jy, col] of jewels) {
      ctx.beginPath();
      ctx.arc(jx, jy, R * 0.04, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = fine;
      ctx.stroke();
    }
  }

  function drawUprightHead(ctx, def, R, s, lw, fine, spec) {
    const head = spec.head;
    const rx = head.rx * R;
    const ry = head.ry * R;
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    ctx.fillStyle = skinFill(ctx, def, rx, ry, R);
    ctx.fill();
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    ctx.clip();
    paintDetail(ctx, def, R, s, fine, spec, 'head', rx, ry);
    const sheen = ctx.createLinearGradient(0, -ry, 0, ry);
    sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(30,18,50,0.14)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-rx, -ry, rx * 2, ry * 2);
    ctx.restore();
    axolotlHeadPath(ctx, rx, ry);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    const face = FACES[def.id];
    if (face) drawFace(ctx, def, R, s, face);
    if (def.id === 'emperor') drawCrown(ctx, R, s, lw, fine, -ry + R * 0.02);
    ctx.restore();
  }

  // ----- Golden: horizontal swimming axolotl whose lens body fills the collision lens -----

  function lensPath(ctx, hw, hh) {
    const rho = (hh * hh + hw * hw) / (2 * hh);
    const a = rho - hh;
    const t = Math.atan2(a, hw);
    ctx.beginPath();
    ctx.arc(0, a, rho, Math.PI + t, Math.PI * 2 - t, false);
    ctx.arc(0, -a, rho, t, Math.PI - t, false);
    ctx.closePath();
  }

  function drawGoldenBody(ctx, def, R, s, lw, fine) {
    const hw = R * 0.88;
    const hh = R * 0.6;
    const g = ctx.createLinearGradient(0, -hh, 0, hh);
    g.addColorStop(0, def.light);
    g.addColorStop(0.5, def.color);
    g.addColorStop(1, def.dark);
    lensPath(ctx, hw, hh);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    lensPath(ctx, hw, hh);
    ctx.clip();
    // pale belly along the lower curve
    ctx.fillStyle = 'rgba(255,246,220,0.55)';
    ctx.beginPath();
    ctx.ellipse(R * 0.08, R * 0.42, R * 0.62, R * 0.2, -0.05, 0, TAU);
    ctx.fill();
    // dorsal fin crest along the back
    ctx.fillStyle = 'rgba(255,166,104,0.62)';
    ctx.beginPath();
    ctx.moveTo(-R * 0.34, -R * 0.58);
    ctx.quadraticCurveTo(R * 0.02, -R * 0.46, R * 0.52, -R * 0.3);
    ctx.quadraticCurveTo(R * 0.12, -R * 0.26, -R * 0.2, -R * 0.44);
    ctx.closePath();
    ctx.fill();
    // freckles across the flank
    dots(ctx, R, [[-0.02, -0.14, 0.04], [0.14, 0.04, 0.035], [0.3, -0.12, 0.045], [0.46, 0.08, 0.035], [0.58, -0.06, 0.04], [0.26, 0.3, 0.04], [0.5, 0.28, 0.03], [-0.1, 0.34, 0.035]], 'rgba(206,116,32,0.42)');
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.06, -R * 0.3, R * 0.3, R * 0.07, -0.16, 0, TAU);
    ctx.fill();
    // neck shadow under the separate head sprite
    ctx.fillStyle = 'rgba(150,80,20,0.2)';
    ctx.beginPath();
    ctx.ellipse(-0.24 * R, 0.04 * R, R * 0.16, R * 0.36, 0.1, 0, TAU);
    ctx.fill();
    ctx.restore();
    lensPath(ctx, hw, hh);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  function drawGoldenHead(ctx, def, R, s, lw, fine) {
    const rx = R * GOLDEN_SPEC.head.rx;
    const ry = R * GOLDEN_SPEC.head.ry;
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    ctx.fillStyle = skinFill(ctx, def, rx, ry, R);
    ctx.fill();
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    ctx.clip();
    partDots(ctx, rx, ry, [[-0.5, 0.4, 0.04], [-0.1, 0.5, 0.035], [0.3, 0.4, 0.04], [0.52, 0.12, 0.035], [-0.42, -0.5, 0.035], [0.32, -0.52, 0.035]], 'rgba(206,116,32,0.4)', R);
    partEllipse(ctx, -rx * 0.1, -ry * 0.5, rx * 0.5, ry * 0.14, -0.12, 'rgba(255,255,255,0.35)');
    ctx.restore();
    axolotlHeadPath(ctx, rx, ry);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    // 3/4 face looking left along the body.
    const ex1 = R * 0.15;
    const ex2 = R * 0.34;
    const ey = R * 0.02;
    const er1 = R * 0.075;
    const er2 = R * 0.062;
    ctx.fillStyle = 'rgba(255,112,120,0.32)';
    for (const [px, py, rr] of [[-ex1 - R * 0.09, ey + er1 * 1.6, er1], [-ex2 + R * 0.02, ey + er2 * 1.7, er2]]) {
      ctx.beginPath();
      ctx.ellipse(px, py, rr * 1, rr * 0.55, 0, 0, TAU);
      ctx.fill();
    }
    drawEye(ctx, -ex1, ey, er1, def.iris, s);
    drawEye(ctx, -ex2, ey - R * 0.01, er2, def.iris, s);
    drawSmile(ctx, -R * 0.24, R * 0.2, R * 0.09, INK, Math.max(1.0 / s, R * 0.04), '#ff9c8a');
    ctx.restore();
  }

  // ----- Wild: curled crescent swimmer whose head is a separate jointed lobe -----

  function crescentPath(ctx, R) {
    ctx.beginPath();
    ctx.moveTo(-R * 1.14, -R * 0.56);
    ctx.bezierCurveTo(-R * 1.18, R * 0.16, -R * 0.62, R * 0.68, 0, R * 0.68);
    ctx.bezierCurveTo(R * 0.62, R * 0.68, R * 1.18, R * 0.16, R * 1.14, -R * 0.56);
    ctx.bezierCurveTo(R * 0.82, R * 0.04, R * 0.44, R * 0.1, 0, R * 0.1);
    ctx.bezierCurveTo(-R * 0.44, R * 0.1, -R * 0.82, R * 0.04, -R * 1.14, -R * 0.56);
    ctx.closePath();
  }

  function drawWildBody(ctx, def, R, s, lw, fine) {
    const g = ctx.createLinearGradient(0, -R * 0.6, 0, R * 0.72);
    g.addColorStop(0, def.light);
    g.addColorStop(0.5, def.color);
    g.addColorStop(1, def.dark);
    crescentPath(ctx, R);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    crescentPath(ctx, R);
    ctx.clip();
    ctx.fillStyle = 'rgba(236,228,168,0.5)';
    ctx.beginPath();
    ctx.moveTo(-R * 0.98, -R * 0.36);
    ctx.bezierCurveTo(-R * 0.72, R * 0, -R * 0.4, R * 0.06, 0, R * 0.06);
    ctx.bezierCurveTo(R * 0.4, R * 0.06, R * 0.72, R * 0, R * 0.98, -R * 0.36);
    ctx.bezierCurveTo(R * 0.78, R * 0.3, R * 0.4, R * 0.4, 0, R * 0.4);
    ctx.bezierCurveTo(-R * 0.4, R * 0.4, -R * 0.78, R * 0.3, -R * 0.98, -R * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(64,78,34,0.5)';
    ctx.lineWidth = R * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-R * 0.86, R * 0.12);
    ctx.quadraticCurveTo(-R * 0.42, R * 0.62, 0, R * 0.64);
    ctx.quadraticCurveTo(R * 0.42, R * 0.62, R * 0.86, R * 0.12);
    ctx.stroke();
    dots(ctx, R, [[-0.22, 0.34, 0.075], [0.14, 0.46, 0.065], [0.42, 0.3, 0.06], [-0.5, 0.12, 0.06], [0.64, 0.08, 0.055], [-0.14, 0.54, 0.045], [0.32, 0.5, 0.04], [-0.66, 0.22, 0.045], [0.8, 0.2, 0.04], [0.06, 0.26, 0.05]], 'rgba(56,66,30,0.42)');
    dots(ctx, R, [[-0.36, 0.42, 0.035], [0.02, 0.56, 0.03], [0.54, 0.24, 0.03], [-0.08, 0.18, 0.03]], 'rgba(226,232,166,0.6)');
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.3, R * 0.5, R * 0.26, R * 0.06, 0.5, 0, TAU);
    ctx.fill();
    // neck shadow under the separate head
    ctx.fillStyle = 'rgba(50,62,26,0.22)';
    ctx.beginPath();
    ctx.ellipse(-0.64 * R, -0.04 * R, R * 0.14, R * 0.36, 0.25, 0, TAU);
    ctx.fill();
    ctx.restore();
    crescentPath(ctx, R);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  function drawWildHead(ctx, def, R, s, lw, fine) {
    const rx = R * WILD_SPEC.head.rx;
    const ry = R * WILD_SPEC.head.ry;
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    ctx.fillStyle = skinFill(ctx, def, rx, ry, R);
    ctx.fill();
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    ctx.clip();
    partDots(ctx, rx, ry, [[-0.62, 0.32, 0.06], [-0.14, 0.54, 0.055], [0.4, 0.34, 0.055], [0.62, -0.24, 0.05], [-0.5, -0.52, 0.05], [0.24, -0.56, 0.05]], 'rgba(56,66,30,0.36)', R);
    partDots(ctx, rx, ry, [[-0.4, 0.5, 0.03], [0.1, 0.6, 0.028], [0.56, -0.02, 0.028]], 'rgba(226,232,166,0.55)', R);
    partEllipse(ctx, -rx * 0.08, -ry * 0.56, rx * 0.48, ry * 0.14, -0.15, 'rgba(255,255,255,0.28)');
    ctx.restore();
    axolotlHeadPath(ctx, rx, ry);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    // 3/4 face looking left.
    const er1 = R * 0.085;
    const er2 = R * 0.095;
    ctx.fillStyle = 'rgba(255,130,120,0.26)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.14, -R * 0.06 + er1 * 1.6, er1 * 1.05, er1 * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(R * 0.16, -R * 0.1 + er2 * 1.6, er2 * 1.05, er2 * 0.55, 0, 0, TAU);
    ctx.fill();
    drawEye(ctx, -R * 0.14, -R * 0.06, er1, def.iris, s);
    drawEye(ctx, R * 0.16, -R * 0.1, er2, def.iris, s);
    drawSmile(ctx, 0, R * 0.14, R * 0.095, INK, Math.max(1.0 / s, R * 0.038), '#d98a70');
    ctx.restore();
  }

  // ----- Fuse axolotl (boss): dark violet body, glowing fissures, slit eyes -----

  function bossArtSpec() {
    return getArtSpec(CONFIG.BOSS_TIER) || getArtSpec(3) || uprightSpec('leucistic');
  }

  function drawBossBody(ctx, R, s, lw, fine) {
    const spec = bossArtSpec();
    const body = spec.body;
    const rx = body.rx * R;
    const ry = body.ry * R;
    const br = Math.max(rx, ry);
    ctx.save();
    ctx.translate(body.x * R, body.y * R);
    axolotlBodyPath(ctx, rx, ry);
    const g = ctx.createRadialGradient(-rx * 0.32, -ry * 0.38, R * 0.06, 0, 0, br * 1.15);
    g.addColorStop(0, '#b08bf0');
    g.addColorStop(0.45, '#6a44a8');
    g.addColorStop(1, '#23153f');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    axolotlBodyPath(ctx, rx, ry);
    ctx.clip();
    // glowing energy fissures
    const cracks = [
      [[-0.66, -0.34], [-0.36, -0.06], [-0.5, 0.3], [-0.2, 0.56]],
      [[0.68, 0.04], [0.4, -0.16], [0.5, -0.44], [0.22, -0.66]],
      [[0.12, 0.9], [0.06, 0.62], [0.32, 0.44]],
      [[-0.68, 0.4], [-0.44, 0.34], [-0.38, 0.58]]
    ];
    for (const crack of cracks) {
      ctx.beginPath();
      ctx.moveTo(crack[0][0] * rx, crack[0][1] * ry);
      for (let k = 1; k < crack.length; k++) ctx.lineTo(crack[k][0] * rx, crack[k][1] * ry);
      ctx.strokeStyle = 'rgba(120,244,255,0.35)';
      ctx.lineWidth = R * 0.14;
      ctx.stroke();
      ctx.strokeStyle = '#7df6ff';
      ctx.lineWidth = R * 0.065;
      ctx.stroke();
    }
    // inner charge rim
    axolotlBodyPath(ctx, rx * 0.9, ry * 0.9);
    ctx.strokeStyle = 'rgba(255,110,220,0.55)';
    ctx.lineWidth = R * 0.075;
    ctx.stroke();
    partEllipse(ctx, -rx * 0.36, -ry * 0.48, rx * 0.26, ry * 0.1, -0.5, 'rgba(255,255,255,0.24)');
    ctx.restore();
    axolotlBodyPath(ctx, rx, ry);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.restore();
  }

  function drawBossHead(ctx, R, s, lw, fine) {
    const spec = bossArtSpec();
    const head = spec.head;
    const rx = head.rx * R;
    const ry = head.ry * R;
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    const g = ctx.createRadialGradient(-rx * 0.32, -ry * 0.38, R * 0.06, 0, 0, ry * 1.2);
    g.addColorStop(0, '#b08bf0');
    g.addColorStop(0.45, '#6a44a8');
    g.addColorStop(1, '#23153f');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    axolotlHeadPath(ctx, rx, ry);
    ctx.clip();
    // side fissures
    const cracks = [
      [[-0.86, -0.1], [-0.6, 0.02], [-0.66, 0.36], [-0.42, 0.58]],
      [[0.86, -0.08], [0.6, 0.04], [0.66, 0.36], [0.4, 0.56]]
    ];
    for (const crack of cracks) {
      ctx.beginPath();
      ctx.moveTo(crack[0][0] * rx, crack[0][1] * ry);
      for (let k = 1; k < crack.length; k++) ctx.lineTo(crack[k][0] * rx, crack[k][1] * ry);
      ctx.strokeStyle = 'rgba(120,244,255,0.32)';
      ctx.lineWidth = R * 0.1;
      ctx.stroke();
      ctx.strokeStyle = '#7df6ff';
      ctx.lineWidth = R * 0.048;
      ctx.stroke();
    }
    partEllipse(ctx, -rx * 0.34, -ry * 0.46, rx * 0.28, ry * 0.1, -0.5, 'rgba(255,255,255,0.24)');
    ctx.restore();
    axolotlHeadPath(ctx, rx, ry);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    drawFace(ctx, BOSS_PAL, R, s, FACES.boss);
    ctx.restore();
  }

  // ----- body / head dispatch -----

  function drawTorso(ctx, tierIndex, R, s) {
    const def = tiers.LIST[tierIndex];
    if (!def || !(R > 0)) return;
    const lw = Math.max(1.15 / s, R * 0.048);
    const fine = Math.max(0.75 / s, R * 0.021);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (def.id === 'egg') {
      drawEggTorso(ctx, def, R, s, lw, fine);
    } else if (def.id === 'eyedegg') {
      drawEyedEggTorso(ctx, def, R, s, lw, fine);
    } else if (def.id === 'golden') {
      drawGoldenBody(ctx, def, R, s, lw, fine);
    } else if (def.id === 'wild') {
      drawWildBody(ctx, def, R, s, lw, fine);
    } else {
      const spec = getArtSpec(tierIndex);
      if (spec) drawUprightBody(ctx, def, R, s, lw, fine, spec);
    }
  }

  function drawHead(ctx, tierIndex, R, s) {
    const def = tiers.LIST[tierIndex];
    if (!def || !(R > 0) || def.id === 'egg' || def.id === 'eyedegg') return;
    const lw = Math.max(1.15 / s, R * 0.048);
    const fine = Math.max(0.75 / s, R * 0.021);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (def.id === 'golden') {
      drawGoldenHead(ctx, def, R, s, lw, fine);
    } else if (def.id === 'wild') {
      drawWildHead(ctx, def, R, s, lw, fine);
    } else {
      const spec = getArtSpec(tierIndex);
      if (spec) drawUprightHead(ctx, def, R, s, lw, fine, spec);
    }
  }

  // ----- composite rigged axolotl -----

  function drawRiggedBody(ctx, tierIndex, R, s, bodyAngle, pose, limbs, paintBody, paintHead, rig, pal) {
    const spec = getArtSpec(tierIndex);
    if (!rig || !spec) {
      paintBody();
      return;
    }
    const headDelta = headDeltaOf(pose, bodyAngle);
    // 1. feathery gills behind the head (anchored in head-local space)
    withHeadFrame(ctx, spec, R, headDelta, () => {
      drawGillsInHead(ctx, rig, pal, R, s, bodyAngle, headDelta, pose, limbs);
    });
    // 2. torso / body
    paintBody();
    // 3. tail over the torso rim from its hip root so its fin and swing stay visible
    const tailAngles = pose ? localAngles(pose.tp, bodyAngle) : null;
    drawTail(ctx, R, s, rig.tail, tailAngles || rig.tail.segs.map((sg) => sg.rest), pal, limbs);
    // 4. jointed arms, then jointed legs, in front of the torso
    const armAngles = pose ? localAngles(pose.ap, bodyAngle) : null;
    const legAngles = pose ? localAngles(pose.lp, bodyAngle) : null;
    for (let c = 0; c < rig.arms.length; c++) {
      drawChain(ctx, R, s, rig.arms[c], armAngles, c * rig.arms[c].segs.length, 'arm', pal, limbs, 'a' + c + '_');
    }
    for (let c = 0; c < rig.legs.length; c++) {
      drawChain(ctx, R, s, rig.legs[c], legAngles, c * rig.legs[c].segs.length, 'leg', pal, limbs, 'l' + c + '_');
    }
    // 5. head on its neck joint (face, crown and all)
    withHeadFrame(ctx, spec, R, headDelta, () => paintHead());
  }

  /**
   * Draw a complete axolotl at rest or with a ragdoll pose. `pose` is optional: when omitted the
   * head and all joints sit at their rest angles (used by previews, ladder and silhouette audit).
   */
  function drawAxolotl(ctx, tierIndex, x, y, radius, angle, pose) {
    const def = tiers.LIST[tierIndex];
    if (!def || !(radius > 0)) return;
    const R = def.r;
    const s = radius / R;
    const rig = getRig(tierIndex);
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    ctx.scale(s, s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const bodyAngle = angle || 0;
    drawRiggedBody(
      ctx,
      tierIndex,
      R,
      s,
      bodyAngle,
      pose || null,
      null,
      () => drawTorso(ctx, tierIndex, R, s),
      () => drawHead(ctx, tierIndex, R, s),
      rig,
      def
    );
    ctx.restore();
  }

  function drawBossAura(ctx, R) {
    const aura = ctx.createRadialGradient(0, 0, R * 0.72, 0, 0, R * 1.32);
    aura.addColorStop(0, 'rgba(255,116,222,0.36)');
    aura.addColorStop(0.6, 'rgba(110,236,255,0.14)');
    aura.addColorStop(1, 'rgba(110,236,255,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.32, 0, TAU);
    ctx.fill();
  }

  function drawBossAxolotl(ctx, x, y, R, angle, pose) {
    if (!(R > 0)) return;
    const s = 1;
    const rig = getBossRig();
    const def = tiers.LIST[CONFIG.BOSS_TIER];
    const lw = Math.max(1.2 / s, R * 0.052);
    const fine = Math.max(0.8 / s, R * 0.024);
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    drawBossAura(ctx, R);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    drawRiggedBody(
      ctx,
      CONFIG.BOSS_TIER,
      R,
      s,
      angle || 0,
      pose || null,
      null,
      () => drawBossBody(ctx, R, s, lw, fine),
      () => drawBossHead(ctx, R, s, lw, fine),
      rig,
      BOSS_PAL
    );
    ctx.restore();
  }

  // Body and head sprites are cached per morph/part at device resolution, sized on their own
  // centres with 1.25R padding (enough for the crown and the widest crescent/lens bodies + ink).
  const coreCache = new Map();

  function getCoreSprite(kind, tierIndex, R, pxPerUnit) {
    const boss = kind === 'bossTorso' || kind === 'bossHead';
    const def = tiers.LIST[tierIndex];
    if (!def || !(R > 0)) return null;
    const radiusPx = Math.round(R * pxPerUnit * 10) / 10;
    const key = `${kind}:${tierIndex}:${R}:${radiusPx}`;
    let sprite = coreCache.get(key);
    if (sprite) return sprite;
    if (coreCache.size >= 128) coreCache.clear();
    const baseR = Math.max(1.5, radiusPx);
    const scale = baseR / R;
    const size = Math.ceil(baseR * 2.5) + 2;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    octx.translate(size / 2, size / 2);
    octx.scale(scale, scale);
    octx.lineJoin = 'round';
    octx.lineCap = 'round';
    if (kind === 'torso') drawTorso(octx, tierIndex, R, scale);
    else if (kind === 'head') drawHead(octx, tierIndex, R, scale);
    else if (kind === 'bossTorso') drawBossBody(octx, R, scale, Math.max(1.2 / scale, R * 0.052), Math.max(0.8 / scale, R * 0.024));
    else drawBossHead(octx, R, scale, Math.max(1.2 / scale, R * 0.052), Math.max(0.8 / scale, R * 0.024));
    sprite = { canvas: off, halfWorld: size / 2 / scale };
    coreCache.set(key, sprite);
    return sprite;
  }

  function clearCoreCache() {
    coreCache.clear();
  }

  /**
   * Draw only the body and/or head core art (rest pose, optionally cached via {pxPerUnit}) for
   * diagnostics: the E2E audit compares live and cached body/head pixels without limbs.
   */
  function drawCore(ctx, tierIndex, R, opts) {
    const o = opts || {};
    const boss = !!o.boss;
    const part = o.part || 'all';
    const def = tiers.LIST[tierIndex];
    if (!def || !(R > 0)) return false;
    const spec = boss ? bossArtSpec() : getArtSpec(tierIndex);
    const lw = Math.max(1.2, R * 0.052);
    const fine = Math.max(0.8, R * 0.024);
    const paintBody = () => {
      if (o.pxPerUnit) {
        const sp = getCoreSprite(boss ? 'bossTorso' : 'torso', tierIndex, R, o.pxPerUnit);
        if (sp) ctx.drawImage(sp.canvas, -sp.halfWorld, -sp.halfWorld, sp.halfWorld * 2, sp.halfWorld * 2);
      } else if (boss) drawBossBody(ctx, R, 1, lw, fine);
      else drawTorso(ctx, tierIndex, R, 1);
    };
    const paintHead = () => {
      if (o.pxPerUnit) {
        const sp = getCoreSprite(boss ? 'bossHead' : 'head', tierIndex, R, o.pxPerUnit);
        if (sp) ctx.drawImage(sp.canvas, -sp.halfWorld, -sp.halfWorld, sp.halfWorld * 2, sp.halfWorld * 2);
      } else if (boss) drawBossHead(ctx, R, 1, lw, fine);
      else drawHead(ctx, tierIndex, R, 1);
    };
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (part === 'all' || part === 'body') paintBody();
    if ((part === 'all' || part === 'head') && spec && spec.head) {
      ctx.save();
      ctx.translate(spec.head.x * R, spec.head.y * R);
      paintHead();
      ctx.restore();
    }
    ctx.restore();
    return true;
  }

  /** Draw only the appendages (gills, tail, arms, legs) in rest pose, centred on (x, y). */
  function drawLimbs(ctx, tierIndex, R, opts) {
    const o = opts || {};
    const boss = !!o.boss;
    const spec = getArtSpec(boss ? CONFIG.BOSS_TIER : tierIndex);
    const rig = boss ? getBossRig() : getRig(tierIndex);
    if (!rig || !spec) return false;
    const pal = boss ? BOSS_PAL : tiers.LIST[tierIndex];
    const limbs = o.pxPerUnit ? makeLimbProvider(boss ? 'boss' : tierIndex, o.pxPerUnit) : null;
    const bodyAngle = o.angle || 0;
    const part = o.part || 'all';
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    if (bodyAngle) ctx.rotate(bodyAngle);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const rest = (chain) => chain.segs.map((sg) => sg.rest);
    if (part === 'all' || part === 'gills') {
      withHeadFrame(ctx, spec, R, 0, () => drawGillsInHead(ctx, rig, pal, R, 1, bodyAngle, 0, null, limbs));
    }
    if (part === 'all' || part === 'tail') {
      drawTail(ctx, R, 1, rig.tail, rest(rig.tail), pal, limbs);
    }
    if (part === 'all' || part === 'arms') {
      for (let c = 0; c < rig.arms.length; c++) {
        drawChain(ctx, R, 1, rig.arms[c], rest(rig.arms[c]), 0, 'arm', pal, limbs, 'a' + c + '_');
      }
    }
    if (part === 'all' || part === 'legs') {
      for (let c = 0; c < rig.legs.length; c++) {
        drawChain(ctx, R, 1, rig.legs[c], rest(rig.legs[c]), 0, 'leg', pal, limbs, 'l' + c + '_');
      }
    }
    ctx.restore();
    return true;
  }

  // ---------- view fitting ----------

  function fitView(canvas) {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const dpr = Math.min(global.devicePixelRatio || 1, 2.5);
    const pw = Math.max(1, Math.round(cssW * dpr));
    const ph = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const availH = Math.max(1, cssH - WORLD_BOTTOM_MARGIN);
    const scale = Math.min(cssW / WORLD.W, availH / WORLD.H);
    return { cssW, cssH, dpr, pw, ph, scale, ox: (cssW - WORLD.W * scale) / 2, oy: (availH - WORLD.H * scale) / 2 };
  }

  // ---------- static backdrop: pale room paper ----------

  function drawBase(ctx, v) {
    const g = ctx.createLinearGradient(0, 0, 0, v.cssH);
    g.addColorStop(0, '#f8f1e1');
    g.addColorStop(0.55, '#efe7d2');
    g.addColorStop(1, '#e3dac2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, v.cssW, v.cssH);

    const sun = ctx.createRadialGradient(v.cssW * 0.5, v.cssH * 0.18, 4, v.cssW * 0.5, v.cssH * 0.18, v.cssW * 0.64);
    sun.addColorStop(0, 'rgba(255,253,236,0.7)');
    sun.addColorStop(1, 'rgba(255,253,236,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, v.cssW, v.cssH);

    // Deterministic drifting-bubble wallpaper.
    const gap = 36;
    let row = 0;
    for (let y = 16; y < v.cssH + gap; y += gap, row++) {
      for (let x = row % 2 ? 16 : 34; x < v.cssW + gap; x += gap) {
        const big = (row + Math.round(x / gap)) % 3 === 0;
        ctx.beginPath();
        ctx.arc(x, y, big ? 5.4 : 2.2, 0, TAU);
        if (big) {
          ctx.strokeStyle = 'rgba(88,150,164,0.14)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(150,120,84,0.1)';
          ctx.fill();
        }
      }
    }
  }

  // ---------- static tank interior + frame ----------

  const SEAWEED_LEFT = [
    [0, 190, 14, 0.35, '#2f8f7a'],
    [14, 232, 17, -0.3, '#3aa98a'],
    [26, 150, 11, 0.5, '#1f7a72']
  ];
  const SEAWEED_RIGHT = [
    [-2, 176, 13, -0.4, '#1f7a72'],
    [-14, 224, 16, 0.3, '#3aa98a'],
    [-27, 142, 11, -0.55, '#2f8f7a']
  ];

  function drawSeaweed(ctx, rootX, rootY, height, baseX, lean, width, color) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      ctx.moveTo(rootX + baseX, rootY);
      const segs = 5;
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const y = rootY - height * t;
        const x = rootX + baseX + Math.sin(t * Math.PI * 1.25 + lean * 4) * width * 2.3 * t + lean * 34 * t;
        const px = rootX + baseX + Math.sin(((i - 0.5) / segs) * Math.PI * 1.25 + lean * 4) * width * 2.3 * (t - 0.5 / segs) + lean * 34 * (t - 0.5 / segs);
        ctx.quadraticCurveTo(px, y + height / segs / 2, x, y);
      }
      ctx.strokeStyle = pass === 0 ? 'rgba(20,60,66,0.45)' : color;
      ctx.lineWidth = pass === 0 ? width + 3.5 : width;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWorldBack(ctx) {
    const L = TANK.LEFT;
    const R = TANK.RIGHT;
    const TOP = TANK.TOP;
    const FLOOR = TANK.FLOOR;
    const RIM = TANK.RIM;
    const W = R - L;

    // Cabinet shadow on the wall.
    roundRect(ctx, L - 26, TOP - 8, W + 52, FLOOR - TOP + 60, 26);
    ctx.fillStyle = 'rgba(42,28,51,0.14)';
    ctx.fill();

    // Top hood / light bar.
    const hoodG = ctx.createLinearGradient(0, 0, 0, 22);
    hoodG.addColorStop(0, '#3f8894');
    hoodG.addColorStop(0.5, '#2a6572');
    hoodG.addColorStop(1, '#1b4553');
    roundRect(ctx, L - 24, 2, W + 48, 20, 10);
    ctx.fillStyle = hoodG;
    ctx.fill();
    ctx.strokeStyle = 'rgba(42,28,51,0.7)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(L - 14, 7);
    ctx.lineTo(R + 14, 7);
    ctx.stroke();
    // Hood lamp housing.
    roundRect(ctx, WORLD.W / 2 - 44, -4, 88, 12, 6);
    ctx.fillStyle = '#173a47';
    ctx.fill();
    ctx.strokeStyle = 'rgba(42,28,51,0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,244,190,0.9)';
    ctx.beginPath();
    ctx.ellipse(WORLD.W / 2, 10, 26, 4, 0, 0, TAU);
    ctx.fill();

    // Tank interior.
    ctx.save();
    roundRect(ctx, L, TOP, W, FLOOR - TOP, [16, 16, 22, 22]);
    ctx.clip();

    // Air above the waterline.
    const air = ctx.createLinearGradient(0, TOP, 0, RIM);
    air.addColorStop(0, '#f6fcf8');
    air.addColorStop(0.6, '#e6f5f3');
    air.addColorStop(1, '#cdecec');
    ctx.fillStyle = air;
    ctx.fillRect(L, TOP, W, RIM - TOP);

    // Lamp light cone in the air.
    const lamp = ctx.createRadialGradient(WORLD.W / 2, 14, 4, WORLD.W / 2, 14, 190);
    lamp.addColorStop(0, 'rgba(255,250,214,0.75)');
    lamp.addColorStop(1, 'rgba(255,250,214,0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(L, TOP, W, RIM - TOP);
    // a few airy sparkles / floating droplets
    for (const [dx, dy, rr] of [[74, 64, 3], [332, 92, 4], [152, 126, 2.4], [284, 54, 2.6], [368, 138, 3.2], [58, 146, 2.2]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, rr, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,180,190,0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Water body.
    const water = ctx.createLinearGradient(0, RIM, 0, FLOOR);
    water.addColorStop(0, '#a9e8e6');
    water.addColorStop(0.28, '#62c2d6');
    water.addColorStop(0.66, '#2f8fb4');
    water.addColorStop(1, '#1b6787');
    ctx.fillStyle = water;
    ctx.fillRect(L, RIM, W, FLOOR - RIM);

    // Light shafts through the water.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const shaftSpecs = [[W * 0.16, W * 0.34, 70, 0.1], [W * 0.46, W * 0.6, 90, 0.11], [W * 0.74, W * 0.9, 64, 0.09]];
    for (const [x0, x1, spread, alpha] of shaftSpecs) {
      const sg = ctx.createLinearGradient(0, RIM, 0, RIM + 330);
      sg.addColorStop(0, `rgba(220,255,250,${alpha})`);
      sg.addColorStop(1, 'rgba(220,255,250,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(L + x0, RIM);
      ctx.lineTo(L + x1, RIM);
      ctx.lineTo(L + x1 + spread, RIM + 330);
      ctx.lineTo(L + x0 - spread * 0.4, RIM + 330);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Wavy caustic glints in the upper water.
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const y = RIM + 34 + i * 26;
      ctx.beginPath();
      for (let x = L + 18; x <= R - 18; x += 14) {
        const yy = y + Math.sin(x * 0.05 + i * 1.7) * 4;
        if (x === L + 18) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }

    // Seaweed anchored at the floor behind the axolotls.
    for (const [bx, h, w, lean, col] of SEAWEED_LEFT) drawSeaweed(ctx, L + 22, FLOOR - 2, h, bx + 6, lean, w, col);
    for (const [bx, h, w, lean, col] of SEAWEED_RIGHT) drawSeaweed(ctx, R - 22, FLOOR - 2, h, bx - 6, lean, w, col);

    // A couple of rounded tank rocks in the bottom corners.
    for (const [rx, ry, rw, rh, col] of [[L + 34, FLOOR - 12, 42, 26, 'rgba(36,86,112,0.6)'], [R - 40, FLOOR - 10, 52, 24, 'rgba(28,72,102,0.6)'], [R - 86, FLOOR - 6, 26, 14, 'rgba(52,110,132,0.5)']]) {
      ctx.beginPath();
      ctx.ellipse(rx, ry, rw / 2, rh / 2, 0, Math.PI, TAU);
      ctx.fillStyle = col;
      ctx.fill();
    }

    // Small static bubbles suspended in the water.
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1.5;
    for (const [bx, by, br] of [[L + 64, 642, 4], [R - 54, 598, 5], [L + 96, 420, 3], [R - 92, 362, 3.6], [L + 52, 250, 2.6], [R - 46, 286, 3], [L + 200, 690, 3], [R - 180, 246, 2.4]]) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Glass front reflections.
    ctx.save();
    ctx.globalAlpha = 0.09;
    ctx.fillStyle = '#ffffff';
    for (const [x, w] of [[L + 22, 26], [L + 58, 9], [L + 262, 14], [R - 42, 20]]) {
      ctx.beginPath();
      ctx.moveTo(x, TOP);
      ctx.lineTo(x + w, TOP);
      ctx.lineTo(x + w - 72, FLOOR);
      ctx.lineTo(x - 72, FLOOR);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.restore(); // end tank clip

    // Glass side frames.
    for (const side of [-1, 1]) {
      const wx = side < 0 ? L - 14 : R;
      const g = ctx.createLinearGradient(wx, 0, wx + 14, 0);
      if (side < 0) {
        g.addColorStop(0, '#bfe6ea');
        g.addColorStop(0.45, '#7fc2ce');
        g.addColorStop(1, '#4d94a8');
      } else {
        g.addColorStop(0, '#4d94a8');
        g.addColorStop(0.55, '#7fc2ce');
        g.addColorStop(1, '#bfe6ea');
      }
      roundRect(ctx, wx, TOP - 4, 14, FLOOR - TOP + 2, 5);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(42,28,51,0.66)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const hx = side < 0 ? wx + 4 : wx + 10;
      ctx.moveTo(hx, TOP + 8);
      ctx.lineTo(hx, FLOOR - 16);
      ctx.stroke();
    }

    // Sandy bed strip + pebbles sitting on the cabinet rim.
    const sandG = ctx.createLinearGradient(0, FLOOR - 2, 0, FLOOR + 12);
    sandG.addColorStop(0, '#f3deb2');
    sandG.addColorStop(1, '#d9b880');
    roundRect(ctx, L - 14, FLOOR - 4, W + 28, 16, 6);
    ctx.fillStyle = sandG;
    ctx.fill();
    ctx.strokeStyle = 'rgba(42,28,51,0.55)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    for (const [px, pr, col] of [[L + 12, 3.4, '#c79a64'], [L + 34, 2.4, '#f7ead0'], [R - 16, 3.2, '#c79a64'], [R - 40, 2.6, '#f7ead0'], [L + 118, 2.2, '#d8b27c'], [R - 112, 2.6, '#d8b27c'], [W / 2 + 120, 2.2, '#c79a64']]) {
      ctx.beginPath();
      ctx.ellipse(px, FLOOR + 3.4, pr * 1.5, pr, 0.2, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = 'rgba(42,28,51,0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Cabinet base with the nameplate.
    const baseG = ctx.createLinearGradient(0, FLOOR + 10, 0, FLOOR + 42);
    baseG.addColorStop(0, '#ceaa7a');
    baseG.addColorStop(0.5, '#ad8355');
    baseG.addColorStop(1, '#8a623e');
    roundRect(ctx, L - 24, FLOOR + 10, W + 48, 32, [8, 8, 16, 16]);
    ctx.fillStyle = baseG;
    ctx.fill();
    ctx.strokeStyle = 'rgba(42,28,51,0.66)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(L - 12, FLOOR + 15);
    ctx.lineTo(R + 12, FLOOR + 15);
    ctx.stroke();
    ctx.font = `900 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,248,232,0.82)';
    ctx.fillText('A X O L O T L   B L E N D E R', (L + R) / 2, FLOOR + 27);
  }

  // ---------- animated water surface + ambient bubbles ----------

  const AMBIENT_BUBBLES = [
    [68, 3.2, 0.055, 0.08],
    [104, 2.2, 0.075, 0.42],
    [148, 4.0, 0.045, 0.7],
    [202, 2.6, 0.062, 0.22],
    [248, 3.4, 0.05, 0.9],
    [296, 2.0, 0.08, 0.55],
    [336, 4.2, 0.043, 0.3],
    [372, 2.6, 0.068, 0.63],
    [390, 3.0, 0.058, 0.15]
  ];

  function drawWaterLayer(ctx, state, opts) {
    const reduced = !!(opts && opts.reducedMotion);
    const t = reduced ? 0 : state.time || 0;
    const L = TANK.LEFT;
    const R = TANK.RIGHT;
    const RIM = TANK.RIM;
    const FLOOR = TANK.FLOOR;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Gently rolling water surface.
    const waveStroke = (phase, amp, yOff, color, width) => {
      ctx.beginPath();
      for (let x = L; x <= R + 4; x += 8) {
        const xx = Math.min(x, R);
        const y = RIM + yOff + Math.sin(xx * 0.055 + t * 1.5 + phase) * amp + Math.sin(xx * 0.021 - t * 1.05 + phase * 1.7) * amp * 0.55;
        if (x === L) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    waveStroke(0, 2.2, 0, 'rgba(255,255,255,0.6)', 3.2);
    waveStroke(1.3, 1.8, 4.2, 'rgba(206,246,252,0.5)', 2.2);
    waveStroke(2.4, 1.3, -3, 'rgba(120,206,224,0.4)', 2);

    // Ambient bubbles rising through the water, drawn behind the axolotls.
    for (let i = 0; i < AMBIENT_BUBBLES.length; i++) {
      const b = AMBIENT_BUBBLES[i];
      const cyc = (((t * b[2] + b[3]) % 1) + 1) % 1;
      const y = FLOOR - 26 - cyc * (FLOOR - RIM - 52);
      const x = b[0] + Math.sin(t * 1.2 + i * 1.9) * 5;
      const fade = Math.sin(Math.PI * cyc);
      const r = b[1];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = `rgba(255,255,255,${(0.08 + 0.1 * fade).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${(0.2 + 0.4 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x - r * 0.32, y - r * 0.32, Math.max(0.6, r * 0.24), 0, TAU);
      ctx.fillStyle = `rgba(255,255,255,${(0.4 + 0.3 * fade).toFixed(3)})`;
      ctx.fill();
    }
    ctx.restore();
  }

  // Articulated limbs are cached as small joint-local sprites per morph, limb and pixel size so
  // spinning bodies only pay for a rotated drawImage per joint instead of rebuilding feet,
  // feathers and outlines every frame.
  const limbCache = new Map();

  function makeLimbProvider(tierKey, pxPerUnit) {
    return {
      sprite(kindKey, R, bounds, paint) {
        const pxR = Math.round(R * pxPerUnit * 10) / 10;
        const key = `${tierKey}:${kindKey}:${R}:${pxR}`;
        let sp = limbCache.get(key);
        if (sp) return sp;
        if (limbCache.size >= 480) limbCache.clear();
        const s = Math.max(0.25, pxR / R);
        const pw = Math.max(1, Math.ceil(bounds.w * s));
        const ph = Math.max(1, Math.ceil(bounds.h * s));
        const off = document.createElement('canvas');
        off.width = pw;
        off.height = ph;
        const octx = off.getContext('2d');
        octx.setTransform(s, 0, 0, s, -bounds.x * s, -bounds.y * s);
        octx.lineJoin = 'round';
        octx.lineCap = 'round';
        paint(octx, s);
        sp = { canvas: off, x: bounds.x, y: bounds.y, w: pw / s, h: ph / s };
        limbCache.set(key, sp);
        return sp;
      }
    };
  }

  function createRenderer(options) {
    const canvas = options && options.canvas;
    let view = { cssW: 1, cssH: 1, dpr: 1, scale: 1, ox: 0, oy: 0 };

    function resize() {
      view = fitView(canvas);
      return view;
    }

    function clientToWorldX(clientX) {
      if (!canvas) return WORLD.W / 2;
      const rect = canvas.getBoundingClientRect();
      return (clientX - rect.left - view.ox) / view.scale;
    }

    function drawDangerWash(ctx, state, opts) {
      const danger = state.status === 'playing' && state.overfillTimer >= DANGER_VISIBLE_AFTER;
      if (!danger) return;
      const reduced = !!(opts && opts.reducedMotion);
      const time = state.time || 0;
      const L = WORLD.LEFT;
      const R = WORLD.RIGHT;
      const RIM = WORLD.RIM_Y;
      const pulse = reduced ? 1 : 0.65 + 0.35 * Math.sin(time * 9);
      const band = ctx.createLinearGradient(0, RIM - 170, 0, RIM + 26);
      band.addColorStop(0, 'rgba(255,96,80,0)');
      band.addColorStop(0.55, `rgba(255,96,80,${(0.08 * pulse).toFixed(3)})`);
      band.addColorStop(0.9, `rgba(255,96,80,${(0.22 * pulse).toFixed(3)})`);
      band.addColorStop(1, 'rgba(255,96,80,0)');
      ctx.fillStyle = band;
      ctx.fillRect(L, RIM - 170, R - L, 196);
    }

    function drawDangerLine(ctx, state, opts) {
      const L = WORLD.LEFT;
      const R = WORLD.RIGHT;
      const RIM = WORLD.RIM_Y;
      const danger = state.status === 'playing' && state.overfillTimer >= DANGER_VISIBLE_AFTER;
      // The waterline is always part of the tank; the red warning line only appears in danger.
      if (!danger) return;
      const reduced = !!(opts && opts.reducedMotion);
      const time = state.time || 0;
      const pulse = reduced ? 1 : 0.78 + 0.22 * Math.sin(time * 9);
      ctx.save();
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = !reduced ? -((time * 34) % 21) : 0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(L + 4, RIM);
      ctx.lineTo(R - 4, RIM);
      ctx.strokeStyle = `rgba(255,90,72,${0.45 * pulse})`;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,86,68,${0.95 * pulse})`;
      ctx.lineWidth = 4.4;
      ctx.stroke();
      ctx.restore();
    }

    // ---------- cached scene + sprite caches + ragdoll state ----------
    let sceneCache = null;
    let baseCache = null;
    const limbProviders = new Map();

    function getBaseCanvas(v) {
      const key = `${v.pw}x${v.ph}|${v.dpr.toFixed(3)}|${v.cssW.toFixed(2)}x${v.cssH.toFixed(2)}`;
      if (baseCache && baseCache.key === key) return baseCache.canvas;
      const off = document.createElement('canvas');
      off.width = v.pw;
      off.height = v.ph;
      const octx = off.getContext('2d');
      octx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
      drawBase(octx, v);
      baseCache = { key, canvas: off };
      return off;
    }

    function getSceneCanvas(v) {
      const key = `${v.pw}x${v.ph}|${v.dpr.toFixed(3)}|${v.cssW.toFixed(2)}x${v.cssH.toFixed(2)}|${v.scale.toFixed(5)}|${v.ox.toFixed(2)}|${v.oy.toFixed(2)}`;
      if (sceneCache && sceneCache.key === key) return sceneCache.canvas;
      if (sceneCache) {
        clearCoreCache();
        limbCache.clear();
        limbProviders.clear();
      }
      const off = document.createElement('canvas');
      off.width = v.pw;
      off.height = v.ph;
      const octx = off.getContext('2d');
      octx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
      drawBase(octx, v);
      octx.setTransform(v.dpr * v.scale, 0, 0, v.dpr * v.scale, v.dpr * v.ox, v.dpr * v.oy);
      drawWorldBack(octx);
      sceneCache = { key, canvas: off };
      return off;
    }

    function limbProviderFor(tierKey, pxPerUnit) {
      const key = `${tierKey}:${pxPerUnit.toFixed(4)}`;
      let provider = limbProviders.get(key);
      if (!provider) {
        provider = makeLimbProvider(tierKey, pxPerUnit);
        limbProviders.set(key, provider);
      }
      return provider;
    }

    // Ragdoll state lives only in the renderer: engine state stays deterministic.
    const ragdolls = new Map();
    let lastSimTime = null;
    let presentIds = new Set();

    function flatLength(chains) {
      let n = 0;
      for (let i = 0; i < chains.length; i++) n += chains[i].segs.length;
      return n;
    }

    function initChains(chains, b) {
      const pos = new Array(flatLength(chains));
      const vel = new Array(pos.length);
      let k = 0;
      for (let c = 0; c < chains.length; c++) {
        const segs = chains[c].segs;
        for (let i = 0; i < segs.length; i++, k++) {
          pos[k] = wrapAngle(b.angle + segs[i].rest);
          vel[k] = b.spin;
        }
      }
      return { pos, vel };
    }

    function createPose(rig, b) {
      const pos = new Array(rig.gills.length);
      const vel = new Array(rig.gills.length);
      for (let i = 0; i < rig.gills.length; i++) {
        pos[i] = wrapAngle(b.angle + rig.gills[i].rest);
        vel[i] = b.spin;
      }
      const arms = initChains(rig.arms, b);
      const legs = initChains(rig.legs, b);
      const tail = initChains([rig.tail], b);
      return {
        tier: b.tier,
        boss: !!b.boss,
        hp: wrapAngle(b.angle + rig.head.rest),
        hv: b.spin,
        gp: pos,
        gv: vel,
        ap: arms.pos,
        av: arms.vel,
        lp: legs.pos,
        lv: legs.vel,
        tp: tail.pos,
        tv: tail.vel,
        pvx: b.vx,
        pvy: b.vy
      };
    }

    function stepHead(rigHead, pose, body, ex, ey, h) {
      const err = wrapAngle(pose.hp - (body.angle + rigHead.rest));
      const torque = rigHead.grav * (ey * Math.cos(pose.hp) - ex * Math.sin(pose.hp));
      const acc = -rigHead.k * err - rigHead.c * (pose.hv - body.spin) + torque;
      pose.hv += acc * h;
      pose.hp = wrapAngle(pose.hp + pose.hv * h);
    }

    function stepGills(rig, gills, pos, vel, pose, body, ex, ey, h) {
      // Gills hang off the head, so their rest direction and damping follow the head joint.
      const headOrient = pose.hp + Math.PI / 2;
      const headVel = pose.hv;
      for (let i = 0; i < gills.length; i++) {
        const seg = gills[i];
        const err = wrapAngle(pos[i] - (headOrient + seg.rest));
        const torque = seg.grav * (ey * Math.cos(pos[i]) - ex * Math.sin(pos[i]));
        const acc = -seg.k * err - seg.c * (vel[i] - headVel) + torque;
        vel[i] += acc * h;
        pos[i] = wrapAngle(pos[i] + vel[i] * h);
      }
    }

    function stepChain(chain, pos, vel, offset, body, ex, ey, h) {
      const segs = chain.segs;
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const k = offset + i;
        const parentAngle = i === 0 ? body.angle : pos[k - 1];
        const parentVel = i === 0 ? body.spin : vel[k - 1];
        const prevRest = i === 0 ? 0 : segs[i - 1].rest;
        const err = wrapAngle(pos[k] - (parentAngle + (seg.rest - prevRest)));
        // Pseudo-force in the body's accelerating frame: gravity minus acceleration. A limb
        // pointing along (cos θ, sin θ) feels torque ∝ E_y cos θ − E_x sin θ.
        const torque = seg.grav * (ey * Math.cos(pos[k]) - ex * Math.sin(pos[k]));
        const acc = -seg.k * err - seg.c * (vel[k] - parentVel) + torque;
        vel[k] += acc * h;
        pos[k] = wrapAngle(pos[k] + vel[k] * h);
      }
    }

    function advanceRagdolls(state, dt, reducedMotion) {
      if (reducedMotion) {
        // Rest poses are drawn directly; drop any live poses so debug/state never goes stale.
        if (ragdolls.size > 0) ragdolls.clear();
        return;
      }
      const simulate = dt > 0 && state.status === 'playing';
      const grav = AB.engine.gravityDir(state.tiltX, state.tiltY);
      const gravity = AB.engine.CONFIG.GRAVITY;
      presentIds.clear();
      const bodies = state.bodies;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        presentIds.add(b.id);
        const rig = b.boss ? getBossRig() : getRig(b.tier);
        if (!rig) continue;
        let pose = ragdolls.get(b.id);
        if (!pose || pose.tier !== b.tier || pose.boss !== !!b.boss) {
          pose = createPose(rig, b);
          ragdolls.set(b.id, pose);
        }
        if (!simulate) continue;
        // Body acceleration (in g units, clamped) swings limbs when a body is flung, bounces,
        // pops out of a merge or lurches as the tank tilts — the core of the ragdoll feel.
        let ax = ((b.vx - pose.pvx) / dt / gravity) * 1.5;
        let ay = ((b.vy - pose.pvy) / dt / gravity) * 1.5;
        pose.pvx = b.vx;
        pose.pvy = b.vy;
        const amag = Math.hypot(ax, ay);
        if (amag > 3.2) {
          ax *= 3.2 / amag;
          ay *= 3.2 / amag;
        }
        let ex = grav.x - ax;
        let ey = grav.y - ay;
        const emag = Math.hypot(ex, ey);
        if (emag > 3.2) {
          ex *= 3.2 / emag;
          ey *= 3.2 / emag;
        }
        const sub = dt > 1 / 70 ? 2 : 1;
        const h = dt / sub;
        for (let k = 0; k < sub; k++) {
          stepHead(rig.head, pose, b, ex, ey, h);
          stepGills(rig, rig.gills, pose.gp, pose.gv, pose, b, ex, ey, h);
          for (let c = 0; c < rig.arms.length; c++) {
            stepChain(rig.arms[c], pose.ap, pose.av, c * rig.arms[c].segs.length, b, ex, ey, h);
          }
          for (let c = 0; c < rig.legs.length; c++) {
            stepChain(rig.legs[c], pose.lp, pose.lv, c * rig.legs[c].segs.length, b, ex, ey, h);
          }
          stepChain(rig.tail, pose.tp, pose.tv, 0, b, ex, ey, h);
        }
      }
      if (ragdolls.size > presentIds.size) {
        for (const id of ragdolls.keys()) {
          if (!presentIds.has(id)) ragdolls.delete(id);
        }
      }
    }

    function drawBodyLive(ctx, b, pose, v) {
      const def = tiers.LIST[b.tier];
      const R = def.r;
      const rig = b.boss ? getBossRig() : getRig(b.tier);
      const pal = b.boss ? BOSS_PAL : def;
      const tierKey = b.boss ? 'boss' : b.tier;
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.angle) ctx.rotate(b.angle);
      if (b.boss) drawBossAura(ctx, R);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const pxPerUnit = v.dpr * v.scale;
      const limbs = rig ? limbProviderFor(tierKey, pxPerUnit) : null;
      const torsoSprite = getCoreSprite(b.boss ? 'bossTorso' : 'torso', b.tier, R, pxPerUnit);
      const headSprite = rig ? getCoreSprite(b.boss ? 'bossHead' : 'head', b.tier, R, pxPerUnit) : null;
      drawRiggedBody(
        ctx,
        b.tier,
        R,
        1,
        b.angle,
        pose,
        limbs,
        () => {
          ctx.drawImage(torsoSprite.canvas, -torsoSprite.halfWorld, -torsoSprite.halfWorld, torsoSprite.halfWorld * 2, torsoSprite.halfWorld * 2);
        },
        () => {
          if (!headSprite) return;
          ctx.drawImage(headSprite.canvas, -headSprite.halfWorld, -headSprite.halfWorld, headSprite.halfWorld * 2, headSprite.halfWorld * 2);
        },
        rig,
        pal,
        tierKey
      );
      ctx.restore();
    }

    const orderedBodies = [];

    function render(state, opts) {
      const options = opts || {};
      if (!canvas) return;
      view = fitView(canvas);
      const ctx = canvas.getContext('2d');
      const fx = options.fx;
      const reducedMotion = !!options.reducedMotion;
      const shake = fx && fx.getShake ? fx.getShake() : { x: 0, y: 0 };
      const scene = getSceneCanvas(view);
      const deviceScale = view.dpr * view.scale;
      const sx = Math.round(shake.x * deviceScale);
      const sy = Math.round(shake.y * deviceScale);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (sx !== 0 || sy !== 0) {
        ctx.drawImage(getBaseCanvas(view), 0, 0);
        ctx.drawImage(scene, sx, sy);
      } else {
        ctx.drawImage(scene, 0, 0);
      }

      ctx.setTransform(deviceScale, 0, 0, deviceScale, view.dpr * view.ox, view.dpr * view.oy);
      ctx.save();
      if (shake.x || shake.y) ctx.translate(shake.x, shake.y);

      // Everything inside the glass is clipped to the tank interior so decorative gills, limbs
      // and tails pressed against a wall tuck behind the frame instead of drawing over it.
      ctx.save();
      roundRect(ctx, TANK.LEFT, TANK.TOP, TANK.RIGHT - TANK.LEFT, TANK.FLOOR - TANK.TOP, [16, 16, 22, 22]);
      ctx.clip();

      // Animated water first (waves never spill over the glass).
      drawWaterLayer(ctx, state, options);

      drawDangerWash(ctx, state, options);

      // Ragdoll integration uses simulated time so stepping and pausing stay coherent.
      const now = state.time;
      let dt = 0;
      if (lastSimTime === null || now < lastSimTime) {
        ragdolls.clear();
        lastSimTime = now;
      } else {
        dt = Math.min(0.05, now - lastSimTime);
        lastSimTime = now;
      }
      advanceRagdolls(state, dt, reducedMotion);

      // Draw larger axolotls behind smaller ones for a tidier pile (reuse scratch array).
      orderedBodies.length = 0;
      for (let i = 0; i < state.bodies.length; i++) orderedBodies.push(state.bodies[i]);
      // Larger behind smaller; at equal radius lower bodies draw in front so a tail hanging from
      // the axolotl above tucks behind the one below instead of draping over its face.
      orderedBodies.sort((a, b) => b.r - a.r || a.y - b.y || a.id - b.id);
      for (let i = 0; i < orderedBodies.length; i++) {
        const b = orderedBodies[i];
        const pop = fx && fx.getPopScale ? fx.getPopScale(b.id) : 1;
        const pose = reducedMotion ? null : ragdolls.get(b.id) || null;
        ctx.save();
        if (pop !== 1) {
          ctx.translate(b.x, b.y);
          ctx.scale(pop, pop);
          ctx.translate(-b.x, -b.y);
        }
        drawBodyLive(ctx, b, pose, view);
        ctx.restore();
      }
      drawDangerLine(ctx, state, options);
      if (fx && fx.draw) fx.draw(ctx);
      ctx.restore(); // tank interior clip
      ctx.restore();
    }

    function drawPreview(previewCanvas, tierIndex) {
      if (!previewCanvas) return;
      const rect = previewCanvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      const pw = Math.round(rect.width * dpr);
      const ph = Math.round(rect.height * dpr);
      if (previewCanvas.width !== pw || previewCanvas.height !== ph) {
        previewCanvas.width = pw;
        previewCanvas.height = ph;
      }
      const ctx = previewCanvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pw, ph);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const radius = Math.min(rect.width, rect.height) * 0.33;
      drawAxolotl(ctx, tierIndex, rect.width / 2, rect.height / 2 + radius * 0.03, radius, 0);
    }

    function drawWaterlinePreview(miniCanvas) {
      if (!miniCanvas) return;
      const rect = miniCanvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      const pw = Math.round(rect.width * dpr);
      const ph = Math.round(rect.height * dpr);
      if (miniCanvas.width !== pw || miniCanvas.height !== ph) {
        miniCanvas.width = pw;
        miniCanvas.height = ph;
      }
      const ctx = miniCanvas.getContext('2d');
      const w = rect.width;
      const h = rect.height;
      const lineY = h * 0.42;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const air = ctx.createLinearGradient(0, 0, 0, lineY);
      air.addColorStop(0, '#eefaf8');
      air.addColorStop(1, '#d9f1f1');
      ctx.fillStyle = air;
      ctx.fillRect(0, 0, w, lineY);
      const water = ctx.createLinearGradient(0, lineY, 0, h);
      water.addColorStop(0, '#8fd8df');
      water.addColorStop(1, '#3d9bb8');
      ctx.fillStyle = water;
      ctx.fillRect(0, lineY, w, h - lineY);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, lineY);
      ctx.lineTo(w, lineY);
      ctx.stroke();
      // Sunned axolotl bobbing above the waterline and two happy ones below it.
      drawAxolotl(ctx, 3, w * 0.34, lineY - 9.5, 5.6, 0);
      drawAxolotl(ctx, 4, w * 0.28, h * 0.76, 7.6, 0);
      drawAxolotl(ctx, 3, w * 0.72, h * 0.76, 8.2, 0);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(2, lineY);
      ctx.lineTo(w - 2, lineY);
      ctx.strokeStyle = 'rgba(224,69,95,0.9)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
      ctx.font = `900 9px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.4;
      ctx.strokeText('5s', w - 4, 3);
      ctx.fillStyle = '#a8345a';
      ctx.fillText('5s', w - 4, 3);
    }

    function drawBossPreview(previewCanvas) {
      if (!previewCanvas) return;
      const rect = previewCanvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      const pw = Math.round(rect.width * dpr);
      const ph = Math.round(rect.height * dpr);
      if (previewCanvas.width !== pw || previewCanvas.height !== ph) {
        previewCanvas.width = pw;
        previewCanvas.height = ph;
      }
      const ctx = previewCanvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pw, ph);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const radius = Math.min(rect.width, rect.height) * 0.34;
      drawBossAxolotl(ctx, rect.width / 2, rect.height / 2 + radius * 0.05, radius, 0, null);
    }

    function drawLadder(ladderCanvas) {
      if (!ladderCanvas) return;
      const rect = ladderCanvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      const pw = Math.round(rect.width * dpr);
      const ph = Math.round(rect.height * dpr);
      if (ladderCanvas.width !== pw || ladderCanvas.height !== ph) {
        ladderCanvas.width = pw;
        ladderCanvas.height = ph;
      }
      const ctx = ladderCanvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pw, ph);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const w = rect.width;
      const h = rect.height;
      const n = tiers.LIST.length;
      const minR = tiers.LIST[0].r;
      const maxR = tiers.LIST[n - 1].r;
      // Give the tiny eggs a slightly larger floor so the early stages stay readable.
      const raw = tiers.LIST.map((t) => 6.0 + ((t.r - minR) / (maxR - minR)) * 8.6);
      const rawDiam = raw.reduce((sum, r) => sum + r * 2, 0);
      const scale = Math.min(1.14, Math.max(0.52, (w - 8 - 1.5 * (n - 1)) / rawDiam));
      const radii = raw.map((r) => r * scale);
      const total = radii.reduce((sum, r) => sum + r * 2, 0);
      const gap = n > 1 ? (w - 8 - total) / (n - 1) : 0;
      const cy = h / 2 + 1.5;
      let x = 4;
      for (let i = 0; i < n; i++) {
        x += radii[i];
        drawAxolotl(ctx, i, x, cy, radii[i], 0);
        x += radii[i] + gap;
      }
    }

    /** Snapshot of the cosmetic ragdoll poses (debug/test inspection only; never feeds gameplay). */
    function getRagdollDebug() {
      const out = [];
      const round = (list) => list.map((a) => Math.round(a * 1000) / 1000);
      const flatRest = (chains) => {
        let arr = [];
        for (const ch of chains) arr = arr.concat(ch.segs.map((seg) => Math.round(seg.rest * 1000) / 1000));
        return arr;
      };
      for (const [id, pose] of ragdolls) {
        const rig = pose.boss ? getBossRig() : getRig(pose.tier);
        if (!rig) continue;
        out.push({
          id,
          tier: pose.tier,
          boss: pose.boss,
          head: Math.round(pose.hp * 1000) / 1000,
          restHead: Math.round(rig.head.rest * 1000) / 1000,
          gills: round(pose.gp),
          arms: round(pose.ap),
          legs: round(pose.lp),
          tail: round(pose.tp),
          restGills: rig.gills.map((seg) => Math.round(seg.rest * 1000) / 1000),
          restArms: flatRest(rig.arms),
          restLegs: flatRest(rig.legs),
          restTail: rig.tail.segs.map((seg) => Math.round(seg.rest * 1000) / 1000)
        });
      }
      return out;
    }

    return Object.freeze({
      resize,
      render,
      drawPreview,
      drawBossPreview,
      drawWaterlinePreview,
      drawLadder,
      clientToWorldX,
      drawAxolotl,
      getView: () => view,
      getRagdollDebug
    });
  }

  AB.render = Object.freeze({ createRenderer, drawAxolotl, drawBossAxolotl, drawLimbs, drawCore, DANGER_VISIBLE_AFTER, WORLD_BOTTOM_MARGIN });
})(globalThis);
