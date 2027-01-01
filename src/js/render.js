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
  // arms, two two-joint legs, a four-link tail and feathery gills, all driven by damped
  // pendulums simulated in world-angle space. Rest angles are body-local; the spring pulls each
  // joint toward its parent (or the body for root joints), damping is relative to the parent's
  // spin, and the local gravity/acceleration field gives limbs real weight and fling.
  const GILL_RIG = { k: 30, c: 2.0, grav: 26, width: 0.034, feather: 0.56, bend: 0.14 };
  const HEAD_RIG = { k: 78, c: 4.2, grav: 5 };
  const UPPER_LIMB_RIG = { k: 48, c: 3.0, grav: 24 };
  const LOWER_LIMB_RIG = { k: 38, c: 2.8, grav: 26 };
  const TAIL_RIG = { k: 36, c: 4.8, grav: 13 };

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
  function tailSegs(list) {
    return list.map((seg, i) =>
      Object.assign({}, seg, {
        k: seg.k === undefined ? TAIL_RIG.k * (i ? 0.85 : 1) : seg.k,
        c: seg.c === undefined ? TAIL_RIG.c * (i ? 0.85 : 1) : seg.c,
        grav: seg.grav === undefined ? TAIL_RIG.grav * (i ? 0.8 : 1) : seg.grav
      })
    );
  }

  // ---------- segmented lizard morph geometry ----------
  // Every hatched axolotl is a long, jointed lizard: a wide cute head on a neck joint, a chain
  // of three articulated body links, four jointed tail links with a fin fluke, two arms and
  // two legs attached to specific body segments, and feathery gills. Rest skeletons are polylines
  // (in units of R) shaped to fill each tier's collision silhouette; all joints are then free to
  // flop in the ragdoll simulation.
  const BODY_SEG_RIG = { k: 64, c: 7.0, grav: 10 };
  const LIZARD = {
    hatchling: {
      head: { x: -0.18, y: -0.22, rx: 0.46, ry: 0.38 },
      neck: { x: 0, y: 0.0 },
      points: [[0.02, 0.04], [0.3, 0.2], [0.48, 0.42], [0.44, 0.64], [0.58, 0.82], [0.82, 0.84], [0.98, 0.66], [0.9, 0.42]],
      bodyWidths: [0.17, 0.19, 0.16],
      tailWidths: [0.12, 0.095, 0.07, 0.045],
      gills: { len: 0.4 },
      arms: [
        { seg: 0, along: 0.55, side: 1, len: [0.13, 0.1], width: [0.055, 0.048], sideFrac: 0.46 },
        { seg: 0, along: 0.45, side: -1, len: [0.13, 0.1], width: [0.055, 0.048], sideFrac: 0.46 }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.14, 0.11], width: [0.06, 0.05], sideFrac: 0.46 },
        { seg: 2, along: 0.4, side: -1, len: [0.14, 0.11], width: [0.06, 0.05], sideFrac: 0.46 }
      ]
    },
    leucistic: {
      head: { x: -0.22, y: -0.4, rx: 0.46, ry: 0.36 },
      neck: { x: -0.08, y: -0.1 },
      points: [[0.02, -0.22], [0.36, -0.02], [0.64, 0.16], [0.76, 0.44], [0.83, 0.72], [0.73, 0.98], [0.51, 1.02], [0.35, 0.86]],
      bodyWidths: [0.2, 0.23, 0.19],
      tailWidths: [0.15, 0.12, 0.085, 0.055],
      gills: { len: 0.4 },
      arms: [
        { seg: 0, along: 0.58, side: 1, len: [0.17, 0.14], width: [0.06, 0.05] },
        { seg: 0, along: 0.48, side: -1, len: [0.17, 0.14], width: [0.06, 0.05] }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.18, 0.15], width: [0.065, 0.052] },
        { seg: 2, along: 0.4, side: -1, len: [0.18, 0.15], width: [0.065, 0.052] }
      ]
    },
    melanoid: {
      head: { x: -0.26, y: -0.4, rx: 0.46, ry: 0.36 },
      neck: { x: -0.1, y: -0.1 },
      points: [[0.02, -0.26], [0.36, -0.08], [0.64, 0.08], [0.76, 0.34], [0.81, 0.6], [0.71, 0.84], [0.49, 0.92], [0.33, 0.78]],
      bodyWidths: [0.2, 0.23, 0.19],
      tailWidths: [0.15, 0.12, 0.085, 0.055],
      gills: { len: 0.38 },
      arms: [
        { seg: 0, along: 0.58, side: 1, len: [0.17, 0.14], width: [0.06, 0.05] },
        { seg: 0, along: 0.48, side: -1, len: [0.17, 0.14], width: [0.06, 0.05] }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.18, 0.15], width: [0.065, 0.052] },
        { seg: 2, along: 0.4, side: -1, len: [0.18, 0.15], width: [0.065, 0.052] }
      ]
    },
    copper: {
      head: { x: -0.22, y: -0.4, rx: 0.46, ry: 0.36 },
      neck: { x: -0.08, y: -0.1 },
      points: [[0.02, -0.22], [0.34, -0.02], [0.64, 0.14], [0.78, 0.4], [0.87, 0.68], [0.79, 0.94], [0.57, 1.02], [0.39, 0.9]],
      bodyWidths: [0.2, 0.23, 0.19],
      tailWidths: [0.15, 0.12, 0.085, 0.055],
      gills: { len: 0.42 },
      arms: [
        { seg: 0, along: 0.58, side: 1, len: [0.17, 0.14], width: [0.06, 0.05] },
        { seg: 0, along: 0.48, side: -1, len: [0.17, 0.14], width: [0.06, 0.05] }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.18, 0.15], width: [0.065, 0.052] },
        { seg: 2, along: 0.4, side: -1, len: [0.18, 0.15], width: [0.065, 0.052] }
      ]
    },
    glow: {
      head: { x: -0.22, y: -0.4, rx: 0.46, ry: 0.36 },
      neck: { x: -0.08, y: -0.1 },
      points: [[0.04, -0.24], [0.38, -0.08], [0.62, 0.1], [0.76, 0.38], [0.81, 0.66], [0.71, 0.92], [0.49, 1.0], [0.33, 0.86]],
      bodyWidths: [0.2, 0.23, 0.19],
      tailWidths: [0.15, 0.12, 0.085, 0.055],
      gills: { len: 0.44 },
      arms: [
        { seg: 0, along: 0.58, side: 1, len: [0.17, 0.14], width: [0.06, 0.05] },
        { seg: 0, along: 0.48, side: -1, len: [0.17, 0.14], width: [0.06, 0.05] }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.18, 0.15], width: [0.065, 0.052] },
        { seg: 2, along: 0.4, side: -1, len: [0.18, 0.15], width: [0.065, 0.052] }
      ]
    },
    piebald: {
      head: { x: -0.72, y: -0.3, rx: 0.42, ry: 0.34 },
      neck: { x: -0.42, y: -0.2 },
      points: [[-0.42, -0.18], [-0.12, 0.08], [0.2, 0.14], [0.5, 0.28], [0.74, 0.42], [0.96, 0.48], [1.14, 0.38], [1.24, 0.16]],
      bodyWidths: [0.26, 0.28, 0.25],
      tailWidths: [0.15, 0.115, 0.085, 0.055],
      limbsFront: true,
      gillsFront: true,
      gills: { len: 0.26, spread: 0.8 },
      arms: [
        { seg: 0, along: 0.55, side: 1, len: [0.14, 0.11], width: [0.055, 0.047], sideFrac: 0.46 },
        { seg: 0, along: 0.45, side: -1, len: [0.14, 0.11], width: [0.055, 0.047], sideFrac: 0.46 }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.15, 0.12], width: [0.06, 0.05], sideFrac: 0.46 },
        { seg: 2, along: 0.4, side: -1, len: [0.15, 0.12], width: [0.06, 0.05], sideFrac: 0.46 }
      ]
    },
    silver: {
      head: { x: 0, y: -0.68, rx: 0.4, ry: 0.32 },
      neck: { x: 0, y: -0.34 },
      points: [[0.02, -0.42], [0.1, -0.1], [-0.04, 0.22], [0.04, 0.54], [0.16, 0.8], [0.1, 1.02], [-0.1, 1.12], [-0.28, 1.0]],
      bodyWidths: [0.2, 0.23, 0.21],
      tailWidths: [0.14, 0.105, 0.075, 0.05],
      limbsFront: true,
      gillsFront: true,
      gills: { len: 0.22, spread: 0.5, rest: [-2.55, -2.15, -1.75] },
      arms: [
        { seg: 0, along: 0.5, side: 1, len: [0.13, 0.1], width: [0.05, 0.043], sideFrac: 0.46 },
        { seg: 0, along: 0.4, side: -1, len: [0.13, 0.1], width: [0.05, 0.043], sideFrac: 0.46 }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.14, 0.11], width: [0.055, 0.046], sideFrac: 0.46 },
        { seg: 2, along: 0.4, side: -1, len: [0.14, 0.11], width: [0.055, 0.046], sideFrac: 0.46 }
      ]
    },
    mosaic: {
      head: { x: -0.78, y: -0.02, rx: 0.44, ry: 0.38 },
      neck: { x: -0.48, y: -0.02 },
      points: [[-0.5, -0.04], [-0.12, 0.08], [0.28, 0.02], [0.66, -0.06], [0.96, 0.02], [1.22, 0.14], [1.42, 0.06], [1.58, -0.1]],
      bodyWidths: [0.3, 0.34, 0.31],
      tailWidths: [0.2, 0.15, 0.11, 0.075],
      limbsFront: true,
      gillsFront: true,
      gills: { len: 0.27, spread: 0.78 },
      arms: [
        { seg: 0, along: 0.55, side: 1, len: [0.14, 0.1], width: [0.058, 0.048], sideFrac: 0.46 },
        { seg: 0, along: 0.45, side: -1, len: [0.14, 0.1], width: [0.058, 0.048], sideFrac: 0.46 }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.15, 0.11], width: [0.062, 0.05], sideFrac: 0.46 },
        { seg: 2, along: 0.4, side: -1, len: [0.15, 0.11], width: [0.062, 0.05], sideFrac: 0.46 }
      ]
    },
    emperor: {
      head: { x: -0.62, y: -0.54, rx: 0.42, ry: 0.35 },
      neck: { x: -0.34, y: -0.32 },
      points: [[-0.32, -0.36], [-0.06, -0.04], [0.18, 0.28], [0.42, 0.58], [0.68, 0.8], [0.94, 0.88], [1.18, 0.8], [1.36, 0.6]],
      bodyWidths: [0.25, 0.28, 0.25],
      tailWidths: [0.16, 0.12, 0.085, 0.055],
      limbsFront: true,
      gillsFront: true,
      gills: { len: 0.28, spread: 0.7 },
      arms: [
        { seg: 0, along: 0.55, side: 1, len: [0.16, 0.12], width: [0.058, 0.05], sideFrac: 0.46 },
        { seg: 0, along: 0.45, side: -1, len: [0.16, 0.12], width: [0.058, 0.05], sideFrac: 0.46 }
      ],
      legs: [
        { seg: 2, along: 0.5, side: 1, len: [0.17, 0.13], width: [0.062, 0.052], sideFrac: 0.46 },
        { seg: 2, along: 0.4, side: -1, len: [0.17, 0.13], width: [0.062, 0.052], sideFrac: 0.46 }
      ]
    },
    golden: {
      head: { x: -0.78, y: 0.0, rx: 0.42, ry: 0.35 },
      neck: { x: -0.48, y: 0.0 },
      points: [[-0.48, 0.0], [-0.12, -0.04], [0.26, 0.04], [0.64, 0.08], [0.92, 0.04], [1.18, -0.04], [1.4, -0.14], [1.58, -0.24]],
      bodyWidths: [0.27, 0.31, 0.28],
      tailWidths: [0.16, 0.12, 0.085, 0.055],
      limbsFront: true,
      gillsFront: true,
      gills: {
        list: [
          { rx: 0.02, ry: -0.22, rest: -2.9, len: 0.3, bend: -0.12, feather: 0.54 },
          { rx: 0.14, ry: -0.26, rest: -2.3, len: 0.36, bend: -0.12, feather: 0.56 },
          { rx: 0.24, ry: -0.14, rest: -1.7, len: 0.32, bend: -0.1, feather: 0.54 }
        ]
      },
      arms: [
        { seg: 0, along: 0.55, side: 1, len: [0.1, 0.07], width: [0.06, 0.05], sideFrac: 0.48 },
        { seg: 0, along: 0.45, side: -1, len: [0.1, 0.07], width: [0.06, 0.05], sideFrac: 0.48 }
      ],
      legs: [
        { seg: 2, along: 0.55, side: 1, len: [0.11, 0.075], width: [0.065, 0.052], sideFrac: 0.48 },
        { seg: 2, along: 0.45, side: -1, len: [0.11, 0.075], width: [0.065, 0.052], sideFrac: 0.48 }
      ]
    },
    wild: {
      head: { x: -0.82, y: -0.16, rx: 0.42, ry: 0.36 },
      neck: { x: -0.54, y: -0.04 },
      points: [[-0.58, 0.12], [-0.3, 0.358], [0.02, 0.385], [0.34, 0.33], [0.62, 0.22], [0.88, 0.02], [1.1, -0.24], [1.32, -0.42]],
      bodyWidths: [0.3, 0.33, 0.3],
      tailWidths: [0.18, 0.14, 0.1, 0.065],
      gills: {
        list: [
          { rx: -0.24, ry: -0.06, rest: 3.05, len: 0.3, bend: 0.1, feather: 0.54 },
          { rx: -0.16, ry: -0.26, rest: -2.62, len: 0.35, bend: 0.1, feather: 0.56 },
          { rx: 0.0, ry: -0.32, rest: -2.05, len: 0.33, bend: 0.1, feather: 0.54 }
        ]
      },
      arms: [
        { seg: 0, along: 0.45, side: -1, len: [0.14, 0.11], width: [0.052, 0.045] },
        { seg: 0, along: 0.72, side: -1, len: [0.13, 0.1], width: [0.05, 0.043] }
      ],
      legs: [
        { seg: 2, along: 0.4, side: -1, len: [0.14, 0.11], width: [0.055, 0.046] },
        { seg: 2, along: 0.68, side: -1, len: [0.13, 0.1], width: [0.05, 0.043] }
      ]
    }
  };

  const FACES = {
    hatchling: { ex: 0.3, ey: -0.02, er: 0.15, my: 0.2, mr: 0.12, blush: 'rgba(255,120,120,0.3)' },
    leucistic: { ex: 0.29, ey: 0.01, er: 0.135, my: 0.2, mr: 0.115, tongue: '#ff8fb0' },
    melanoid: { ex: 0.29, ey: 0.01, er: 0.13, my: 0.2, mr: 0.11, mouth: 'rgba(238,224,255,0.9)', blush: 'rgba(170,120,240,0.3)' },
    copper: { ex: 0.29, ey: 0.01, er: 0.13, my: 0.2, mr: 0.11, blush: 'rgba(255,110,90,0.3)', tongue: '#ff8a70' },
    glow: { ex: 0.29, ey: 0.01, er: 0.135, my: 0.2, mr: 0.115, blush: 'rgba(110,235,150,0.32)' },
    piebald: { ex: 0.21, ey: -0.02, er: 0.11, my: 0.15, mr: 0.095, blush: 'rgba(255,110,140,0.3)', tongue: '#ff9ab8' },
    silver: { ex: 0.23, ey: -0.02, er: 0.09, my: 0.13, mr: 0.085, blush: 'rgba(150,170,255,0.34)' },
    mosaic: { ex: 0.3, ey: 0.0, er: 0.1, my: 0.2, mr: 0.12, blush: 'rgba(255,120,130,0.32)', tongue: '#ff8a70' },
    emperor: { ex: 0.3, ey: 0.01, er: 0.105, my: 0.245, mr: 0.12, blush: 'rgba(255,140,190,0.3)', tongue: '#ff8fb0' },
    boss: { ex: 0.29, ey: 0.0, er: 0.145, my: 0.26, mr: 0.15, blush: 'rgba(255,110,220,0.34)', slit: true, jagged: true, iris: '#ffe45c', mouth: '#ffe45c' }
  };

  function makeSpine(spec) {
    const pts = spec.points;
    const ang = new Array(pts.length - 1);
    const len = new Array(pts.length - 1);
    for (let i = 0; i < pts.length - 1; i++) {
      const dx = pts[i + 1][0] - pts[i][0];
      const dy = pts[i + 1][1] - pts[i][1];
      ang[i] = Math.atan2(dy, dx);
      len[i] = Math.hypot(dx, dy);
    }
    return { pts, ang, len, bodyWidths: spec.bodyWidths };
  }

  const ART_SPECS = [];
  function getArtSpec(tierIndex) {
    if (ART_SPECS[tierIndex] !== undefined && ART_SPECS[tierIndex] !== null) return ART_SPECS[tierIndex];
    const def = tiers.LIST[tierIndex];
    if (!def) return null;
    const raw = LIZARD[def.id];
    let spec = null;
    if (raw) {
      spec = Object.assign({ id: def.id }, raw);
      spec.spine = makeSpine(spec);
    }
    ART_SPECS[tierIndex] = spec;
    return spec;
  }

  function autoAttachRoot(spine, attach) {
    const i = attach.seg;
    const a = spine.ang[i];
    const along = attach.along === undefined ? 0.5 : attach.along;
    const side = attach.side === undefined ? 1 : attach.side;
    const sideFrac = attach.sideFrac === undefined ? 0.36 : attach.sideFrac;
    const p = spine.pts[i];
    const nx = Math.sin(a);
    const ny = -Math.cos(a);
    return {
      x: p[0] + Math.cos(a) * spine.len[i] * along + nx * side * spine.bodyWidths[i] * sideFrac,
      y: p[1] + Math.sin(a) * spine.len[i] * along + ny * side * spine.bodyWidths[i] * sideFrac
    };
  }

  function autoAttachAngles(spine, attach, isLeg) {
    if (attach.rest !== undefined) return attach.rest;
    const i = attach.seg;
    const a = spine.ang[i];
    const side = attach.side === undefined ? 1 : attach.side;
    const outward = a - side * (Math.PI / 2);
    const upper = outward + side * (isLeg ? 0.35 : -0.35);
    return [upper, upper + side * 0.75];
  }

  function buildLimbChain(spec, attach, isLeg) {
    const root = autoAttachRoot(spec.spine, attach);
    const angs = autoAttachAngles(spec.spine, attach, isLeg);
    const lens = attach.len || (isLeg ? [0.18, 0.14] : [0.17, 0.13]);
    const ws = attach.width || (isLeg ? [0.062, 0.052] : [0.058, 0.05]);
    const ch = rawChainSpec({
      rx: root.x,
      ry: root.y,
      segs: [
        { rest: angs[0], len: lens[0], width: ws[0], limit: 0.9 },
        { rest: angs[1], len: lens[1], width: ws[1], limit: 0.9 }
      ]
    });
    ch.attach = {
      seg: attach.seg,
      along: attach.along === undefined ? 0.5 : attach.along,
      side: attach.side === undefined ? 1 : attach.side,
      sideFrac: attach.sideFrac === undefined ? 0.36 : attach.sideFrac,
      segLen: spec.spine.len[attach.seg],
      segWidth: spec.spine.bodyWidths[attach.seg]
    };
    return ch;
  }

  function buildLizardRig(tierIndex) {
    const spec = getArtSpec(tierIndex);
    if (!spec) return null;
    const sp = spec.spine;
    const g = spec.gills;
    const gills = g.list
      ? g.list.map((s) => rawGill(s))
      : gillFan([
          { rx: -spec.head.rx * 0.82 * (g.spread === undefined ? 1 : g.spread), ry: -spec.head.ry * 0.22, rest: (g.rest || [-2.95, -2.45, -1.95])[0], len: g.len, feather: 0.54 },
          { rx: -spec.head.rx * 0.62 * (g.spread === undefined ? 1 : g.spread), ry: -spec.head.ry * 0.62, rest: (g.rest || [-2.95, -2.45, -1.95])[1], len: g.len * 1.12, feather: 0.56 },
          { rx: -spec.head.rx * 0.34 * (g.spread === undefined ? 1 : g.spread), ry: -spec.head.ry * 0.82, rest: (g.rest || [-2.95, -2.45, -1.95])[2], len: g.len * 0.95, feather: 0.54 }
        ]);
    const bodySegs = [];
    for (let i = 0; i < 3; i++) {
      bodySegs.push({
        rest: sp.ang[i],
        len: sp.len[i],
        width: spec.bodyWidths[i],
        k: BODY_SEG_RIG.k * (i ? 0.85 : 1),
        c: BODY_SEG_RIG.c * (i ? 0.9 : 1),
        grav: BODY_SEG_RIG.grav * (i ? 0.85 : 1),
        limit: 0.65
      });
    }
    const tailList = [];
    for (let i = 3; i < 7; i++) {
      tailList.push({ rest: sp.ang[i], len: sp.len[i], width: spec.tailWidths[i - 3], limit: 0.65 });
    }
    return {
      head: Object.assign({ rest: -Math.PI / 2 }, HEAD_RIG),
      gills,
      body: { rx: sp.pts[0][0], ry: sp.pts[0][1], segs: bodySegs },
      tail: { rx: sp.pts[3][0], ry: sp.pts[3][1], segs: tailSegs(tailList) },
      arms: spec.arms.map((a) => buildLimbChain(spec, a, false)),
      legs: spec.legs.map((a) => buildLimbChain(spec, a, true))
    };
  }

  const RIGS = [];
  function getRig(tierIndex) {
    if (RIGS[tierIndex] !== undefined) return RIGS[tierIndex];
    const def = tiers.LIST[tierIndex];
    let rig = null;
    if (def && def.id !== 'egg' && def.id !== 'eyedegg') rig = buildLizardRig(tierIndex);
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
      bossRig = buildLizardRig(bossTierIndex()) || buildLizardRig(3);
      if (!bossRig) return null;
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
      for (const seg of bossRig.tail.segs) seg.color = BOSS_PAL.light;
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

  // ---------- segmented body / tail / limb drawing ----------

  function capsulePath(ctx, x0, x1, r) {
    ctx.beginPath();
    ctx.arc(x0, 0, r, Math.PI * 0.5, Math.PI * 1.5, false);
    ctx.arc(x1, 0, r, -Math.PI * 0.5, Math.PI * 0.5, false);
    ctx.closePath();
  }

  /** Conservative joint-local bounds (in world units) for one body-segment sprite. */
  function bodySegBounds(seg, R) {
    const len = seg.len * R;
    const w = seg.width * R;
    const pad = 0.09 * R + w * 0.12;
    return { x: -w - pad, y: -w - pad, w: len + w * 2 + pad * 2, h: w * 2 + pad * 2 };
  }

  function scatterPoints(idx, count, seed, sMin, sMax) {
    const out = [];
    for (let k = 0; k < count; k++) {
      const n1 = ((idx * 97 + k * 53 + seed * 29) % 997) / 997;
      const n2 = ((idx * 61 + k * 89 + seed * 41) % 991) / 991;
      const n3 = ((idx * 37 + k * 71 + seed * 13) % 983) / 983;
      out.push([0.1 + n1 * 0.8, (n2 - 0.5) * 1.4, sMin + (sMax - sMin) * n3]);
    }
    return out;
  }

  function segDots(ctx, R, len, w, list, color) {
    ctx.fillStyle = color;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      ctx.beginPath();
      ctx.ellipse(d[0] * len, d[1] * w, d[2] * R, d[2] * R * 1.08, 0.35, 0, TAU);
      ctx.fill();
    }
  }

  function paintSegmentDetail(ctx, R, s, fine, def, seg, idx, boss) {
    const len = seg.len * R;
    const w = seg.width * R;
    if (boss) {
      // Dark plasma body with glowing cyan fissures and a magenta charge rim.
      const y0 = (idx % 2 ? -0.42 : 0.36) * w;
      const y1 = -y0;
      ctx.beginPath();
      ctx.moveTo(len * 0.12, y0);
      ctx.lineTo(len * 0.42, (y0 + y1) * 0.5 + w * 0.18);
      ctx.lineTo(len * 0.68, y1 * 0.55);
      ctx.lineTo(len * 0.9, y1 * 0.15);
      ctx.strokeStyle = 'rgba(120,244,255,0.35)';
      ctx.lineWidth = R * 0.1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.strokeStyle = '#7df6ff';
      ctx.lineWidth = R * 0.045;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, w * 0.72);
      ctx.lineTo(len, w * 0.72);
      ctx.strokeStyle = 'rgba(255,110,220,0.5)';
      ctx.lineWidth = R * 0.06;
      ctx.stroke();
      segDots(ctx, R, len, w, [[0.3, -0.55, 0.05], [0.72, -0.45, 0.035]], 'rgba(255,255,255,0.22)');
      return;
    }
    const id = def.id;
    if (id === 'hatchling') {
      partEllipse(ctx, len * 0.5, w * 0.42, len * 0.52, w * 0.42, 0, 'rgba(255,240,190,0.56)');
      partEllipse(ctx, len * 0.5, w * 0.5, len * 0.22, w * 0.2, 0, 'rgba(255,214,150,0.45)');
      segDots(ctx, R, len, w, scatterPoints(idx, 3, 1, 0.035, 0.05), 'rgba(255,255,255,0.36)');
    } else if (id === 'leucistic') {
      partEllipse(ctx, len * 0.5, w * 0.42, len * 0.55, w * 0.42, 0, 'rgba(255,255,255,0.36)');
      segDots(ctx, R, len, w, scatterPoints(idx, 4, 2, 0.035, 0.06), 'rgba(255,255,255,0.32)');
    } else if (id === 'melanoid') {
      partEllipse(ctx, len * 0.5, w * 0.38, len * 0.55, w * 0.42, 0, 'rgba(170,140,220,0.24)');
      segDots(ctx, R, len, w, scatterPoints(idx, 4, 3, 0.05, 0.085), 'rgba(24,14,40,0.36)');
      segDots(ctx, R, len, w, scatterPoints(idx, 3, 4, 0.022, 0.034), 'rgba(200,170,250,0.42)');
      partEllipse(ctx, len * 0.45, -w * 0.48, len * 0.34, w * 0.1, -0.08, 'rgba(255,255,255,0.24)');
    } else if (id === 'copper') {
      partEllipse(ctx, len * 0.5, w * 0.42, len * 0.55, w * 0.42, 0, 'rgba(255,228,196,0.5)');
      segDots(ctx, R, len, w, scatterPoints(idx, 4, 5, 0.04, 0.065), 'rgba(255,236,200,0.55)');
      segDots(ctx, R, len, w, scatterPoints(idx, 3, 6, 0.035, 0.055), 'rgba(150,72,30,0.34)');
      partEllipse(ctx, len * 0.45, -w * 0.48, len * 0.32, w * 0.1, -0.08, 'rgba(255,255,255,0.3)');
    } else if (id === 'glow') {
      partEllipse(ctx, len * 0.5, w * 0.42, len * 0.55, w * 0.42, 0, 'rgba(250,255,214,0.62)');
      const blobs = scatterPoints(idx, 3, 7, 0.055, 0.085);
      for (let i = 0; i < blobs.length; i++) glowBlob(ctx, blobs[i][0] * len, blobs[i][1] * w, blobs[i][2] * R);
      partEllipse(ctx, len * 0.45, -w * 0.5, len * 0.3, w * 0.1, -0.08, 'rgba(255,255,255,0.24)');
    } else if (id === 'piebald') {
      partEllipse(ctx, len * 0.5, w * 0.22, len * 0.5, w * 0.68, 0, 'rgba(255,250,242,0.62)');
      const patch = 'rgba(66,52,76,0.94)';
      const patches = scatterPoints(idx, 3, 8, 0.09, 0.16);
      ctx.fillStyle = patch;
      for (let i = 0; i < patches.length; i++) {
        const p = patches[i];
        ctx.beginPath();
        ctx.ellipse(p[0] * len, p[1] * w, p[2] * R, p[2] * R * 0.72, 0.3 + i * 0.5, 0, TAU);
        ctx.fill();
      }
      segDots(ctx, R, len, w, scatterPoints(idx, 2, 9, 0.02, 0.03), patch);
      partEllipse(ctx, len * 0.4, -w * 0.58, len * 0.26, w * 0.09, -0.12, 'rgba(255,255,255,0.3)');
    } else if (id === 'silver') {
      partEllipse(ctx, len * 0.5, w * 0.26, len * 0.55, w * 0.58, 0, 'rgba(248,252,255,0.58)');
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.ellipse(len * 0.42, -w * 0.1, len * 0.22, w * 0.8, 0.16, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = fine;
      for (let row = -1; row <= 1; row++) {
        for (let col = 0; col < 3; col++) {
          const sx = len * (0.2 + col * 0.28) + (row % 2 ? len * 0.07 : 0);
          const sy = row * w * 0.46 - w * 0.05;
          ctx.beginPath();
          ctx.arc(sx, sy, R * 0.09, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
      segDots(ctx, R, len, w, scatterPoints(idx, 2, 10, 0.03, 0.05), 'rgba(196,224,255,0.5)');
      partEllipse(ctx, len * 0.38, -w * 0.62, len * 0.24, w * 0.08, -0.12, 'rgba(255,255,255,0.4)');
    } else if (id === 'mosaic') {
      const step = R * 0.17;
      let row = 0;
      for (let y = -w + step * 0.4; y <= w - step * 0.2; y += step * 0.86, row++) {
        let col = 0;
        for (let x = (row % 2 ? step * 0.6 : step * 0.3); x <= len - step * 0.2; x += step * 1.18, col++) {
          const n = Math.abs((row * 131 + col * 557 + row * col * 37 + idx * 173) % 997);
          if (n % 7 === 0) continue;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(((n % 7) - 3) * 0.07);
          roundRect(ctx, -R * 0.095, -R * 0.085, R * 0.19, R * 0.17, R * 0.05);
          ctx.fillStyle = MOSAIC_TILE_COLORS[n % MOSAIC_TILE_COLORS.length];
          ctx.globalAlpha = 0.9;
          ctx.fill();
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = fine;
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.restore();
        }
      }
      partEllipse(ctx, len * 0.5, w * 0.5, len * 0.36, w * 0.26, 0, 'rgba(255,250,240,0.3)');
    } else if (id === 'emperor') {
      ctx.fillStyle = 'rgba(110,230,255,0.24)';
      ctx.beginPath();
      ctx.ellipse(len * 0.3, -w * 0.1, len * 0.1, w * 0.95, 0.25, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,140,220,0.2)';
      ctx.beginPath();
      ctx.ellipse(len * 0.65, w * 0.05, len * 0.1, w * 0.9, 0.15, 0, TAU);
      ctx.fill();
      partEllipse(ctx, len * 0.5, w * 0.44, len * 0.55, w * 0.42, 0, 'rgba(255,247,214,0.55)');
      const stars = scatterPoints(idx, 3, 11, 0.04, 0.06);
      for (let i = 0; i < stars.length; i++) drawSparkle(ctx, stars[i][0] * len, stars[i][1] * w, stars[i][2] * R, '#ffe9a0');
      segDots(ctx, R, len, w, scatterPoints(idx, 3, 12, 0.014, 0.022), 'rgba(255,244,200,0.75)');
      partEllipse(ctx, len * 0.4, -w * 0.58, len * 0.24, w * 0.09, -0.12, 'rgba(255,255,255,0.26)');
    } else if (id === 'golden') {
      partEllipse(ctx, len * 0.5, w * 0.48, len * 0.55, w * 0.42, 0, 'rgba(255,246,220,0.58)');
      // dorsal crest along the back edge
      ctx.fillStyle = 'rgba(255,166,104,0.62)';
      ctx.beginPath();
      ctx.moveTo(len * 0.06, -w * 0.62);
      ctx.quadraticCurveTo(len * 0.5, -w * 1.08, len * 0.94, -w * 0.55);
      ctx.quadraticCurveTo(len * 0.5, -w * 0.82, len * 0.06, -w * 0.62);
      ctx.closePath();
      ctx.fill();
      segDots(ctx, R, len, w, scatterPoints(idx, 4, 13, 0.03, 0.05), 'rgba(206,116,32,0.42)');
      partEllipse(ctx, len * 0.4, -w * 0.46, len * 0.24, w * 0.09, -0.1, 'rgba(255,255,255,0.3)');
    } else if (id === 'wild') {
      partEllipse(ctx, len * 0.5, w * 0.44, len * 0.55, w * 0.42, 0, 'rgba(236,228,168,0.48)');
      ctx.strokeStyle = 'rgba(64,78,34,0.48)';
      ctx.lineWidth = R * 0.085;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(len * 0.05, -w * 0.66);
      ctx.quadraticCurveTo(len * 0.5, -w * 0.98, len * 0.95, -w * 0.62);
      ctx.stroke();
      segDots(ctx, R, len, w, scatterPoints(idx, 4, 14, 0.045, 0.07), 'rgba(56,66,30,0.42)');
      segDots(ctx, R, len, w, scatterPoints(idx, 2, 15, 0.025, 0.04), 'rgba(226,232,166,0.6)');
      partEllipse(ctx, len * 0.4, w * 0.52, len * 0.22, w * 0.07, 0.1, 'rgba(255,255,255,0.26)');
    }
  }

  /** Draw one segmented body piece along +x from its joint, with morph pattern. */
  function drawBodySegment(ctx, R, s, seg, idx, def, boss) {
    const len = seg.len * R;
    const w = seg.width * R;
    const lw = Math.max(1.15 / s, R * 0.048);
    const fine = Math.max(0.75 / s, R * 0.021);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    capsulePath(ctx, 0, len, w);
    const g = ctx.createLinearGradient(0, -w, 0, w);
    if (boss) {
      g.addColorStop(0, '#b08bf0');
      g.addColorStop(0.45, '#6a44a8');
      g.addColorStop(1, '#23153f');
    } else {
      g.addColorStop(0, def.light);
      g.addColorStop(0.5, def.color);
      g.addColorStop(1, def.dark);
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    capsulePath(ctx, 0, len, w);
    ctx.clip();
    paintSegmentDetail(ctx, R, s, fine, def, seg, idx, boss);
    ctx.restore();
    capsulePath(ctx, 0, len, w);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  function drawTail(ctx, R, s, chain, angles, pal, limbs, rootPoint) {
    const segs = chain.segs;
    const fine = Math.max(0.7 / s, R * 0.02);
    const P = [rootPoint ? { x: rootPoint.x, y: rootPoint.y } : { x: chain.rx * R, y: chain.ry * R }];
    for (let i = 0; i < segs.length; i++) {
      const a = angles[i];
      const prev = P[i];
      P.push({ x: prev.x + Math.cos(a) * segs[i].len * R, y: prev.y + Math.sin(a) * segs[i].len * R });
    }
    const last = P.length - 1;

    // Fin membrane behind the spine so the tail-segment outlines always stay crisp on top.
    const outer = [];
    for (let j = 0; j <= last; j++) {
      let nx;
      let ny;
      let w;
      let tx = 1;
      let ty = 0;
      if (j === 0) {
        nx = Math.sin(angles[0]);
        ny = -Math.cos(angles[0]);
        w = segs[0].width * R;
        tx = Math.cos(angles[0]);
        ty = Math.sin(angles[0]);
      } else if (j === last) {
        const a = angles[last - 1];
        nx = Math.sin(a);
        ny = -Math.cos(a);
        w = segs[segs.length - 1].width * R;
        tx = Math.cos(a);
        ty = Math.sin(a);
      } else {
        const a1 = angles[j - 1];
        const a2 = angles[j];
        nx = Math.sin(a1) + Math.sin(a2);
        ny = -Math.cos(a1) - Math.cos(a2);
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl;
        ny /= nl;
        w = Math.max(segs[j - 1].width, segs[j].width) * R;
      }
      const bulge = w * (j === last ? 2.7 : 1.75);
      const ext = j === last ? w * 0.6 : 0;
      outer.push({ x: P[j].x + nx * bulge + tx * ext, y: P[j].y + ny * bulge + ty * ext });
    }
    const tipT = { x: Math.cos(angles[segs.length - 1]), y: Math.sin(angles[segs.length - 1]) };
    const wTip = segs[segs.length - 1].width * R;
    const tipP = { x: P[last].x + tipT.x * wTip * 1.4, y: P[last].y + tipT.y * wTip * 1.4 };
    const outerCurve = () => {
      ctx.moveTo(P[0].x, P[0].y);
      ctx.quadraticCurveTo(outer[0].x, outer[0].y, outer[1].x, outer[1].y);
      for (let j = 1; j < last; j++) {
        const mx = (outer[j].x + outer[j + 1].x) / 2;
        const my = (outer[j].y + outer[j + 1].y) / 2;
        ctx.quadraticCurveTo(outer[j].x, outer[j].y, mx, my);
      }
      ctx.quadraticCurveTo(outer[last].x, outer[last].y, tipP.x, tipP.y);
    };
    ctx.beginPath();
    outerCurve();
    ctx.quadraticCurveTo(P[last].x, P[last].y, P[last].x, P[last].y);
    for (let j = last - 1; j >= 0; j--) ctx.lineTo(P[j].x, P[j].y);
    ctx.closePath();
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    outerCurve();
    ctx.strokeStyle = INK;
    ctx.lineWidth = fine;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    for (let j = 1; j < last; j++) {
      ctx.moveTo(P[j].x, P[j].y);
      ctx.lineTo(P[j].x + (outer[j].x - P[j].x) * 0.6, P[j].y + (outer[j].y - P[j].y) * 0.6);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = Math.max(0.6 / s, R * 0.016);
    ctx.stroke();

    // Spine: cached joint-local capsules rotated about each joint, drawn over the fin.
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
  }

  function drawChain(ctx, R, s, chain, angles, offset, kind, pal, limbs, prefix, rootOverride) {
    let px = rootOverride ? rootOverride.x : chain.rx * R;
    let py = rootOverride ? rootOverride.y : chain.ry * R;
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

  /** Joint positions of the articulated body chain in R units (root fixed in body space). */
  function bodyChainPoints(chain, localAngles, R) {
    const P = [{ x: chain.rx * R, y: chain.ry * R }];
    for (let i = 0; i < chain.segs.length; i++) {
      const a = localAngles[i];
      const prev = P[i];
      P.push({ x: prev.x + Math.cos(a) * chain.segs[i].len * R, y: prev.y + Math.sin(a) * chain.segs[i].len * R });
    }
    return P;
  }

  /** Dynamic root position of a limb attached to a body segment (in R units). */
  function attachRoot(chain, bodyPts, bodyAngles, R) {
    const at = chain.attach;
    if (!at) return null;
    const a = bodyAngles[at.seg];
    const p = bodyPts[at.seg];
    const w = at.segWidth * R;
    const side = at.side;
    const nx = Math.sin(a);
    const ny = -Math.cos(a);
    const lat = side * w * at.sideFrac;
    return {
      x: p.x + Math.cos(a) * at.segLen * R * at.along + nx * lat,
      y: p.y + Math.sin(a) * at.segLen * R * at.along + ny * lat
    };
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
      for (let i = 0; i < GLOW_BLOBS_HEAD.length; i++) glowBlob(ctx, GLOW_BLOBS_HEAD[i][0] * rx, GLOW_BLOBS_HEAD[i][1] * ry, GLOW_BLOBS_HEAD[i][2] * R);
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

  // ----- Golden: long horizontal segmented swimmer with a profile head -----

  function drawGoldenHead(ctx, def, R, s, lw, fine, spec) {
    const rx = R * spec.head.rx;
    const ry = R * spec.head.ry;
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

    // 3/4 face looking left along the body: big readable eyes on the enlarged head.
    const ex1 = R * 0.1;
    const ex2 = R * 0.32;
    const ey = -R * 0.02;
    const er1 = R * 0.105;
    const er2 = R * 0.09;
    ctx.fillStyle = 'rgba(255,112,120,0.32)';
    for (const [px, py, rr] of [[-ex1 + R * 0.02, ey + er1 * 1.65, er1], [-ex2 - R * 0.01, ey + er2 * 1.7, er2]]) {
      ctx.beginPath();
      ctx.ellipse(px, py, rr * 1, rr * 0.55, 0, 0, TAU);
      ctx.fill();
    }
    drawEye(ctx, -ex1, ey, er1, def.iris, s);
    drawEye(ctx, -ex2, ey - R * 0.005, er2, def.iris, s);
    drawSmile(ctx, -R * 0.22, R * 0.16, R * 0.095, INK, Math.max(1.0 / s, R * 0.04), '#ff9c8a');
    ctx.restore();
  }

  // ----- Wild: segmented crescent swimmer with a profile head -----

  function drawWildHead(ctx, def, R, s, lw, fine, spec) {
    const rx = R * spec.head.rx;
    const ry = R * spec.head.ry;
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
    const er1 = R * 0.08;
    const er2 = R * 0.088;
    ctx.fillStyle = 'rgba(255,130,120,0.26)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.13, -R * 0.05 + er1 * 1.6, er1 * 1.05, er1 * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(R * 0.15, -R * 0.08 + er2 * 1.6, er2 * 1.05, er2 * 0.55, 0, 0, TAU);
    ctx.fill();
    drawEye(ctx, -R * 0.13, -R * 0.05, er1, def.iris, s);
    drawEye(ctx, R * 0.15, -R * 0.08, er2, def.iris, s);
    drawSmile(ctx, 0, R * 0.12, R * 0.09, INK, Math.max(1.0 / s, R * 0.038), '#d98a70');
    ctx.restore();
  }

  // ----- Fuse axolotl (boss): dark violet segmented body, glowing fissures, slit eyes -----

  function bossTierIndex() {
    const idx = CONFIG.BOSS_TIER;
    return idx >= 0 && idx < tiers.COUNT && getArtSpec(idx) ? idx : 3;
  }

  function bossArtSpec() {
    return getArtSpec(bossTierIndex()) || getArtSpec(3);
  }

  function drawBossHead(ctx, R, s, lw, fine, spec) {
    const head = spec.head;
    const rx = R * head.rx;
    const ry = R * head.ry;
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
    if (def.id === 'egg') drawEggTorso(ctx, def, R, s, lw, fine);
    else if (def.id === 'eyedegg') drawEyedEggTorso(ctx, def, R, s, lw, fine);
  }

  function drawHead(ctx, tierIndex, R, s) {
    const def = tiers.LIST[tierIndex];
    if (!def || !(R > 0) || def.id === 'egg' || def.id === 'eyedegg') return;
    const spec = getArtSpec(tierIndex);
    if (!spec) return;
    const lw = Math.max(1.15 / s, R * 0.048);
    const fine = Math.max(0.75 / s, R * 0.021);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (def.id === 'golden') drawGoldenHead(ctx, def, R, s, lw, fine, spec);
    else if (def.id === 'wild') drawWildHead(ctx, def, R, s, lw, fine, spec);
    else drawUprightHead(ctx, def, R, s, lw, fine, spec);
  }

  /** Draw the articulated body chain (and dynamic attach points) in body-local coordinates. */
  function drawBodyChainArt(ctx, tierIndex, R, s, bodyLocal, limbs, def, boss) {
    const rig = boss ? getBossRig() : getRig(tierIndex);
    if (!rig) return null;
    const P = bodyChainPoints(rig.body, bodyLocal, R);
    for (let i = 0; i < rig.body.segs.length; i++) {
      const seg = rig.body.segs[i];
      const ang = bodyLocal[i];
      if (limbs) {
        const sp = limbs.sprite('b' + i, R, bodySegBounds(seg, R), (octx, ss) =>
          drawBodySegment(octx, R, ss, seg, i, def, boss)
        );
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(ang);
        ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(ang);
        drawBodySegment(ctx, R, s, seg, i, def, boss);
        ctx.restore();
      }
    }
    return P;
  }

  function drawRiggedBody(ctx, tierIndex, R, s, bodyAngle, pose, limbs, paintHead, rig, pal, boss) {
    const spec = getArtSpec(tierIndex);
    if (!rig || !spec) return;
    const def = tiers.LIST[tierIndex];
    const headDelta = headDeltaOf(pose, bodyAngle);
    const drawGills = () =>
      withHeadFrame(ctx, spec, R, headDelta, () => {
        drawGillsInHead(ctx, rig, pal, R, s, bodyAngle, headDelta, pose, limbs);
      });
    // 1. feathery gills behind the head (anchored in head-local space) unless this morph draws
    // them in front of the body so both trios stay visible
    if (!spec.gillsFront) drawGills();
    // 2. body-segment angles and joint positions
    const bodyLocal = pose ? localAngles(pose.bp, bodyAngle) : rig.body.segs.map((sg) => sg.rest);
    const P = bodyChainPoints(rig.body, bodyLocal, R);
    // 3. jointed arms and legs rooted on their body segments (behind the body rim, or in front
    // on the profile/wide morphs so the little limbs stay clearly visible)
    const armAngles = pose ? localAngles(pose.ap, bodyAngle) : null;
    const legAngles = pose ? localAngles(pose.lp, bodyAngle) : null;
    const drawLimbsFront = () => {
      for (let c = 0; c < rig.arms.length; c++) {
        const root = attachRoot(rig.arms[c], P, bodyLocal, R);
        drawChain(ctx, R, s, rig.arms[c], armAngles, c * rig.arms[c].segs.length, 'arm', pal, limbs, 'a' + c + '_', root);
      }
      for (let c = 0; c < rig.legs.length; c++) {
        const root = attachRoot(rig.legs[c], P, bodyLocal, R);
        drawChain(ctx, R, s, rig.legs[c], legAngles, c * rig.legs[c].segs.length, 'leg', pal, limbs, 'l' + c + '_', root);
      }
    };
    if (!spec.limbsFront) drawLimbsFront();
    // 4. segmented body chain, front to back
    for (let i = 0; i < rig.body.segs.length; i++) {
      const seg = rig.body.segs[i];
      const ang = bodyLocal[i];
      if (limbs) {
        const sp = limbs.sprite('b' + i, R, bodySegBounds(seg, R), (octx, ss) =>
          drawBodySegment(octx, R, ss, seg, i, def, boss)
        );
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(ang);
        ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(ang);
        drawBodySegment(ctx, R, s, seg, i, def, boss);
        ctx.restore();
      }
    }
    if (spec.limbsFront) drawLimbsFront();
    if (spec.gillsFront) drawGills();
    // 5. articulated tail continuing from the end of the body chain
    const tailRoot = P[rig.body.segs.length];
    const tailLocal = pose ? localAngles(pose.tp, bodyAngle) : rig.tail.segs.map((sg) => sg.rest);
    drawTail(ctx, R, s, rig.tail, tailLocal, pal, limbs, tailRoot);
    // 6. head on its neck joint (face, crown and all) over the neck root
    withHeadFrame(ctx, spec, R, headDelta, () => paintHead());
  }

  /**
   * Draw a complete axolotl at rest or with a ragdoll pose. `pose` is optional: when omitted the
   * head, body links, limbs and tail sit at their rest angles (used by previews, ladder and
   * silhouette audit).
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
    if (rig) {
      drawRiggedBody(
        ctx,
        tierIndex,
        R,
        s,
        bodyAngle,
        pose || null,
        null,
        () => drawHead(ctx, tierIndex, R, s),
        rig,
        def,
        false
      );
    } else {
      drawTorso(ctx, tierIndex, R, s);
    }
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
    const spec = bossArtSpec();
    if (!rig || !spec) return;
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
      bossTierIndex(),
      R,
      s,
      angle || 0,
      pose || null,
      null,
      () => drawBossHead(ctx, R, s, lw, fine, spec),
      rig,
      BOSS_PAL,
      true
    );
    ctx.restore();
  }

  // Head sprites are cached per morph at device resolution, centred on the head with 1.25R
  // padding (enough for the crown and head outline). Body segments and appendages use the
  // joint-local limb sprite cache.
  const coreCache = new Map();

  function getCoreSprite(kind, tierIndex, R, pxPerUnit) {
    const boss = kind === 'bossHead';
    const spec = boss ? bossArtSpec() : getArtSpec(tierIndex);
    if (!spec || !(R > 0)) return null;
    const radiusPx = Math.round(R * pxPerUnit * 10) / 10;
    const key = `${kind}:${tierIndex}:${R}:${radiusPx}`;
    let sprite = coreCache.get(key);
    if (sprite) return sprite;
    if (coreCache.size >= 64) coreCache.clear();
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
    if (boss) {
      drawBossHead(octx, R, scale, Math.max(1.2 / scale, R * 0.052), Math.max(0.8 / scale, R * 0.024), spec);
    } else {
      drawHead(octx, tierIndex, R, scale);
    }
    sprite = { canvas: off, halfWorld: size / 2 / scale };
    coreCache.set(key, sprite);
    return sprite;
  }

  function clearCoreCache() {
    coreCache.clear();
  }

  /**
   * Draw only the body chain and/or head core art (rest pose, optionally cached via
   * {pxPerUnit}) for diagnostics: the E2E audit compares live and cached body/head pixels
   * without limbs or tail.
   */
  function drawCore(ctx, tierIndex, R, opts) {
    const o = opts || {};
    const boss = !!o.boss;
    const part = o.part || 'all';
    const def = tiers.LIST[tierIndex];
    if (!def || !(R > 0)) return false;
    const spec = boss ? bossArtSpec() : getArtSpec(tierIndex);
    const rig = boss ? getBossRig() : getRig(tierIndex);
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (part === 'all' || part === 'body') {
      if (!rig) {
        drawTorso(ctx, tierIndex, R, 1);
      } else {
        const limbs = o.pxPerUnit ? makeLimbProvider(boss ? 'boss' : tierIndex, o.pxPerUnit) : null;
        drawBodyChainArt(ctx, tierIndex, R, 1, rig.body.segs.map((sg) => sg.rest), limbs, def, boss);
      }
    }
    if ((part === 'all' || part === 'head') && spec) {
      ctx.save();
      ctx.translate(spec.head.x * R, spec.head.y * R);
      if (o.pxPerUnit) {
        const sp = getCoreSprite(boss ? 'bossHead' : 'head', tierIndex, R, o.pxPerUnit);
        if (sp) ctx.drawImage(sp.canvas, -sp.halfWorld, -sp.halfWorld, sp.halfWorld * 2, sp.halfWorld * 2);
      } else if (boss) {
        const lw = Math.max(1.2, R * 0.052);
        const fine = Math.max(0.8, R * 0.024);
        drawBossHead(ctx, R, 1, lw, fine, spec);
      } else {
        drawHead(ctx, tierIndex, R, 1);
      }
      ctx.restore();
    }
    ctx.restore();
    return true;
  }

  /** Draw only the appendages (gills, tail, arms, legs) in rest pose, centred on (x, y). */
  function drawLimbs(ctx, tierIndex, R, opts) {
    const o = opts || {};
    const boss = !!o.boss;
    const rig = boss ? getBossRig() : getRig(tierIndex);
    const spec = boss ? bossArtSpec() : getArtSpec(tierIndex);
    if (!rig || !spec) return false;
    const pal = boss ? BOSS_PAL : tiers.LIST[tierIndex];
    const limbs = o.pxPerUnit ? makeLimbProvider(boss ? 'boss' : tierIndex, o.pxPerUnit) : null;
    const bodyAngle = o.angle || 0;
    const bodyLocal = rig.body.segs.map((sg) => sg.rest);
    const P = bodyChainPoints(rig.body, bodyLocal, R);
    const part = o.part || 'all';
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    if (bodyAngle) ctx.rotate(bodyAngle);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (part === 'all' || part === 'gills') {
      withHeadFrame(ctx, spec, R, 0, () => drawGillsInHead(ctx, rig, pal, R, 1, 0, 0, null, limbs));
    }
    if (part === 'all' || part === 'tail') {
      drawTail(ctx, R, 1, rig.tail, rig.tail.segs.map((sg) => sg.rest), pal, limbs, P[rig.body.segs.length]);
    }
    if (part === 'all' || part === 'arms') {
      for (let c = 0; c < rig.arms.length; c++) {
        const chain = rig.arms[c];
        const rest = chain.segs.map((sg) => sg.rest);
        const root = attachRoot(chain, P, bodyLocal, R);
        drawChain(ctx, R, 1, chain, rest, 0, 'arm', pal, limbs, 'a' + c + '_', root);
      }
    }
    if (part === 'all' || part === 'legs') {
      for (let c = 0; c < rig.legs.length; c++) {
        const chain = rig.legs[c];
        const rest = chain.segs.map((sg) => sg.rest);
        const root = attachRoot(chain, P, bodyLocal, R);
        drawChain(ctx, R, 1, chain, rest, 0, 'leg', pal, limbs, 'l' + c + '_', root);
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
      // Keep the core warning line strongly red at every pulse phase (the outer glow and
      // dash offset carry the pulse) so it stays legible over bright water and bodies.
      ctx.strokeStyle = `rgba(255,70,58,${0.9 + 0.1 * pulse})`;
      ctx.lineWidth = 4.6;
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
      const body = initChains([rig.body], b);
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
        bp: body.pos,
        bv: body.vel,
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

    function stepChain(chain, pos, vel, offset, body, ex, ey, h, rootParent) {
      const segs = chain.segs;
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const k = offset + i;
        let parentAngle;
        let parentVel;
        let prevRest;
        if (i === 0) {
          if (rootParent) {
            parentAngle = rootParent.angle;
            parentVel = rootParent.vel;
            prevRest = rootParent.rest;
          } else {
            parentAngle = body.angle;
            parentVel = body.spin;
            prevRest = 0;
          }
        } else {
          parentAngle = pos[k - 1];
          parentVel = vel[k - 1];
          prevRest = segs[i - 1].rest;
        }
        const target = parentAngle + (seg.rest - prevRest);
        const maxErr = seg.limit === undefined ? Math.PI : seg.limit;
        const err = Math.max(-maxErr, Math.min(maxErr, wrapAngle(pos[k] - target)));
        // Pseudo-force in the body's accelerating frame: gravity minus acceleration. A limb
        // pointing along (cos θ, sin θ) feels torque ∝ E_y cos θ − E_x sin θ.
        const torque = seg.grav * (ey * Math.cos(pos[k]) - ex * Math.sin(pos[k]));
        const acc = -seg.k * err - seg.c * (vel[k] - parentVel) + torque;
        vel[k] += acc * h;
        const next = wrapAngle(pos[k] + vel[k] * h);
        if (maxErr < Math.PI) {
          const rel = wrapAngle(next - target);
          if (Math.abs(rel) > maxErr) {
            pos[k] = wrapAngle(target + Math.sign(rel) * maxErr);
            vel[k] = parentVel;
            continue;
          }
        }
        pos[k] = next;
      }
    }

    function stepTailChain(rig, pose, body, ex, ey, h) {
      // The tail continues from the last body-segment joint rather than directly from the body.
      const bodySegs = rig.body.segs;
      const bodyLast = bodySegs.length - 1;
      const tail = rig.tail.segs;
      for (let i = 0; i < tail.length; i++) {
        const seg = tail[i];
        const parentAngle = i === 0 ? pose.bp[bodyLast] : pose.tp[i - 1];
        const parentVel = i === 0 ? pose.bv[bodyLast] : pose.tv[i - 1];
        const prevRest = i === 0 ? bodySegs[bodyLast].rest : tail[i - 1].rest;
        const target = parentAngle + (seg.rest - prevRest);
        const maxErr = seg.limit === undefined ? Math.PI : seg.limit;
        const err = Math.max(-maxErr, Math.min(maxErr, wrapAngle(pose.tp[i] - target)));
        const torque = seg.grav * (ey * Math.cos(pose.tp[i]) - ex * Math.sin(pose.tp[i]));
        const acc = -seg.k * err - seg.c * (pose.tv[i] - parentVel) + torque;
        pose.tv[i] += acc * h;
        const next = wrapAngle(pose.tp[i] + pose.tv[i] * h);
        if (maxErr < Math.PI) {
          const rel = wrapAngle(next - target);
          if (Math.abs(rel) > maxErr) {
            pose.tp[i] = wrapAngle(target + Math.sign(rel) * maxErr);
            pose.tv[i] = parentVel;
            continue;
          }
        }
        pose.tp[i] = next;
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
          stepChain(rig.body, pose.bp, pose.bv, 0, b, ex, ey, h);
          for (let c = 0; c < rig.arms.length; c++) {
            const chain = rig.arms[c];
            const at = chain.attach;
            const rootParent = at
              ? { angle: pose.bp[at.seg], vel: pose.bv[at.seg], rest: rig.body.segs[at.seg].rest }
              : null;
            stepChain(chain, pose.ap, pose.av, c * chain.segs.length, b, ex, ey, h, rootParent);
          }
          for (let c = 0; c < rig.legs.length; c++) {
            const chain = rig.legs[c];
            const at = chain.attach;
            const rootParent = at
              ? { angle: pose.bp[at.seg], vel: pose.bv[at.seg], rest: rig.body.segs[at.seg].rest }
              : null;
            stepChain(chain, pose.lp, pose.lv, c * chain.segs.length, b, ex, ey, h, rootParent);
          }
          stepTailChain(rig, pose, b, ex, ey, h);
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
      const artTier = b.boss ? bossTierIndex() : b.tier;
      const limbs = rig ? limbProviderFor(tierKey, pxPerUnit) : null;
      if (!rig) {
        drawTorso(ctx, artTier, R, 1);
        ctx.restore();
        return;
      }
      const headSprite = getCoreSprite(b.boss ? 'bossHead' : 'head', artTier, R, pxPerUnit);
      drawRiggedBody(
        ctx,
        artTier,
        R,
        1,
        b.angle,
        pose,
        limbs,
        () => {
          if (!headSprite) return;
          ctx.drawImage(headSprite.canvas, -headSprite.halfWorld, -headSprite.halfWorld, headSprite.halfWorld * 2, headSprite.halfWorld * 2);
        },
        rig,
        pal,
        !!b.boss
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
      const radius = Math.min(rect.width, rect.height) * 0.27;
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
      // Slot width follows each tier's real silhouette footprint (plus a little padding for
      // decorative limbs/gills/fins) so the long segmented stages never overlap neighbours.
      const PAD = 1.08;
      const slots = tiers.LIST.map((t, i) => {
        const ext = AB.engine.tierExtents(i, 0);
        return {
          width: ((ext.maxX - ext.minX) / t.r) * PAD,
          offset: ((ext.maxX + ext.minX) / (2 * t.r)) * PAD
        };
      });
      // Two rows (7 + 6) keep every stage large enough to read on a 320 px phone.
      const rows = [tiers.LIST.map((_, i) => i).slice(0, Math.ceil(n / 2)), tiers.LIST.map((_, i) => i).slice(Math.ceil(n / 2))];
      const rowHeight = h / rows.length;
      let maxRowTotal = 0;
      const rowTotals = rows.map((row) => {
        const total = row.reduce((sum, i) => sum + raw[i] * 2 * slots[i].width, 0);
        if (total > maxRowTotal) maxRowTotal = total;
        return total;
      });
      const maxGap = 5;
      const availW = w - 10;
      let scale = 1.14;
      for (let r = 0; r < rows.length; r++) {
        const count = rows[r].length;
        const gaps = Math.max(0, count - 1) * maxGap;
        scale = Math.min(scale, (availW - gaps) / rowTotals[r]);
      }
      scale = Math.max(0.4, scale);
      rows.forEach((row, r) => {
        const radii = row.map((i) => raw[i] * scale);
        const total = row.reduce((sum, i, k) => sum + radii[k] * 2 * slots[i].width, 0);
        const gap = row.length > 1 ? Math.max(1, (availW - total) / (row.length - 1)) : 0;
        let x = (w - (total + gap * (row.length - 1))) / 2;
        const cy = r * rowHeight + rowHeight / 2 + 0.5;
        row.forEach((i, k) => {
          const slotW = radii[k] * 2 * slots[i].width;
          const cx = x + slotW / 2 - slots[i].offset * radii[k];
          drawAxolotl(ctx, i, cx, cy, radii[k], 0);
          x += slotW + gap;
        });
      });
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
          body: round(pose.bp),
          arms: round(pose.ap),
          legs: round(pose.lp),
          tail: round(pose.tp),
          restGills: rig.gills.map((seg) => Math.round(seg.rest * 1000) / 1000),
          restBody: rig.body.segs.map((seg) => Math.round(seg.rest * 1000) / 1000),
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
