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

  function drawEye(ctx, x, y, r, iris, s) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = iris || '#2a1c33';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(0.9 / s, r * 0.16);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y + r * 0.06, r * 0.55, 0, TAU);
    ctx.fillStyle = '#1b1324';
    ctx.fill();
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
    drawEye(ctx, -ex, ey, er, o.iris || def.iris, s);
    drawEye(ctx, ex, ey, er, o.iris || def.iris, s);
    if (o.noMouth) return;
    const mx = (o.mx || 0) * R;
    const my = (o.my === undefined ? o.ey + o.er * 0.98 : o.my) * R;
    const mr = (o.mr === undefined ? o.er * 1.15 : o.mr) * R;
    drawSmile(ctx, mx, my, mr, o.mouth || INK, Math.max(1.0 / s, R * 0.042), o.tongue);
  }

  // ---------- ragdoll rigs ----------
  // Every appendage is a damped pendulum simulated in WORLD angle space, anchored to the body.
  // Rest angles are body-local; the spring pulls toward body.angle + rest, damping is relative
  // to the body's spin, and the local gravity vector gives gills, legs and tail real weight.
  // Spring tuning is deliberately soft and underdamped (~0.2–0.25 damping ratio) so limbs
  // visibly flop, sway and droop instead of looking rigidly glued to the torso.
  const GILL_RIG = { k: 30, c: 2.0, grav: 26, width: 0.034, feather: 0.56, bend: 0.14 };
  const LEG_RIG = { k: 46, c: 2.9, grav: 34 };
  const TAIL_RIG = { k: 22, c: 1.6, grav: 20 };

  function rawGill(spec) {
    return Object.assign({}, GILL_RIG, spec);
  }
  function rawLeg(spec) {
    return Object.assign({ k: LEG_RIG.k, c: LEG_RIG.c, grav: LEG_RIG.grav, width: 0.07, bend: -0.2 }, spec);
  }
  function mirrorGill(spec) {
    return Object.assign({}, spec, {
      rx: -spec.rx,
      rest: wrapAngle(Math.PI - spec.rest),
      bend: -(spec.bend === undefined ? GILL_RIG.bend : spec.bend)
    });
  }
  function mirrorLeg(spec) {
    return Object.assign({}, spec, {
      rx: -spec.rx,
      rest: wrapAngle(Math.PI - spec.rest),
      bend: -(spec.bend === undefined ? -0.2 : spec.bend)
    });
  }
  /** Build six gills (left outer/mid/inner then the mirrored right trio) from left-side specs. */
  function gillFan(specs) {
    const left = specs.map((sp) => rawGill(sp));
    return left.concat(left.map(mirrorGill));
  }
  function legPair(specs) {
    const left = specs.map((sp) => rawLeg(sp));
    return left.concat(left.map(mirrorLeg));
  }
  function tailSegs(list) {
    return list.map((seg, i) =>
      Object.assign({ k: TAIL_RIG.k * (i ? 0.85 : 1), c: TAIL_RIG.c * (i ? 0.85 : 1), grav: TAIL_RIG.grav * (i ? 0.8 : 1) }, seg)
    );
  }

  function chibiRig(gillLen, legLen) {
    return {
      gills: gillFan([
        { rx: -0.68, ry: -0.42, rest: -2.78, len: gillLen * 1.0 },
        { rx: -0.56, ry: -0.58, rest: -2.32, len: gillLen * 1.12 },
        { rx: -0.4, ry: -0.72, rest: -1.86, len: gillLen * 1.0 }
      ]),
      legs: legPair([{ rx: -0.64, ry: 0.46, rest: 2.4, len: legLen, width: 0.082, bend: -0.22 }]),
      tail: tailSegs([
        { rx: 0.34, ry: 0.66, rest: 1.5, len: 0.2, width: 0.125 },
        { rest: 2.3, len: 0.24, width: 0.07 }
      ])
    };
  }

  function goldenRig() {
    const gills = [
      rawGill({ rx: -0.6, ry: -0.08, rest: -3.02, len: 0.3, bend: -0.12, feather: 0.54 }),
      rawGill({ rx: -0.52, ry: -0.3, rest: -2.62, len: 0.34, bend: -0.12, feather: 0.56 }),
      rawGill({ rx: -0.4, ry: -0.46, rest: -2.15, len: 0.32, bend: -0.1, feather: 0.54 })
    ];
    return {
      gills,
      legs: [
        rawLeg({ rx: -0.26, ry: 0.4, rest: 1.95, len: 0.22, width: 0.055, bend: 0.16 }),
        rawLeg({ rx: 0.28, ry: 0.34, rest: 1.4, len: 0.2, width: 0.05, bend: 0.12 })
      ],
      tail: tailSegs([
        { rx: 0.6, ry: 0.1, rest: -0.05, len: 0.2, width: 0.085 },
        { rest: -0.6, len: 0.19, width: 0.05 }
      ])
    };
  }

  function wildRig() {
    return {
      gills: [
        rawGill({ rx: -0.92, ry: -0.12, rest: 3.05, len: 0.34, bend: 0.1, feather: 0.54 }),
        rawGill({ rx: -0.84, ry: -0.34, rest: -2.62, len: 0.38, bend: 0.1, feather: 0.56 }),
        rawGill({ rx: -0.68, ry: -0.46, rest: -2.05, len: 0.36, bend: 0.1, feather: 0.54 })
      ],
      legs: [
        rawLeg({ rx: -0.34, ry: 0.52, rest: 1.1, len: 0.22, width: 0.055, bend: 0.2 }),
        rawLeg({ rx: 0.2, ry: 0.52, rest: 0.85, len: 0.22, width: 0.05, bend: 0.15 })
      ],
      tail: tailSegs([
        { rx: 0.46, ry: 0.46, rest: -0.55, len: 0.36, width: 0.11 },
        { rest: -1.0, len: 0.34, width: 0.06 }
      ])
    };
  }

  function piebaldRig() {
    return {
      gills: gillFan([
        { rx: -0.42, ry: -0.42, rest: -2.72, len: 0.38, feather: 0.54 },
        { rx: -0.34, ry: -0.58, rest: -2.25, len: 0.44, feather: 0.56 },
        { rx: -0.22, ry: -0.7, rest: -1.82, len: 0.4, feather: 0.54 }
      ]),
      legs: legPair([{ rx: -0.52, ry: 0.52, rest: 2.42, len: 0.24, width: 0.07, bend: -0.18 }]),
      tail: tailSegs([
        { rx: 0.22, ry: 0.76, rest: 1.35, len: 0.16, width: 0.09 },
        { rest: 2.2, len: 0.18, width: 0.055 }
      ])
    };
  }

  function silverRig() {
    return {
      gills: gillFan([
        { rx: -0.34, ry: -0.6, rest: -2.95, len: 0.28, feather: 0.54 },
        { rx: -0.32, ry: -0.68, rest: -2.4, len: 0.34, feather: 0.56 },
        { rx: -0.24, ry: -0.74, rest: -1.95, len: 0.36, feather: 0.54 }
      ]),
      legs: legPair([{ rx: -0.42, ry: 0.62, rest: 2.42, len: 0.18, width: 0.06, bend: -0.2 }]),
      tail: tailSegs([
        { rx: 0.12, ry: 0.72, rest: 1.5, len: 0.11, width: 0.075 },
        { rest: 2.3, len: 0.09, width: 0.045 }
      ])
    };
  }

  function mosaicRig() {
    const rig = {
      gills: gillFan([
        { rx: -0.62, ry: -0.44, rest: -2.85, len: 0.38, feather: 0.54 },
        { rx: -0.5, ry: -0.6, rest: -2.32, len: 0.42, feather: 0.56 },
        { rx: -0.34, ry: -0.72, rest: -1.86, len: 0.38, feather: 0.54 }
      ]),
      legs: legPair([{ rx: -0.56, ry: 0.54, rest: 2.4, len: 0.24, width: 0.075, bend: -0.2 }]),
      tail: tailSegs([
        { rx: 0.96, ry: 0.26, rest: 0.28, len: 0.16, width: 0.09 },
        { rest: -0.42, len: 0.18, width: 0.055 }
      ])
    };
    const gillColors = ['#ff8a70', '#ffd35a', '#9a86ee', '#58d6c8', '#ff9fc0', '#ffe08a'];
    for (let i = 0; i < rig.gills.length; i++) {
      rig.gills[i].color = gillColors[i];
      rig.gills[i].featherColor = '#fff6e6';
    }
    return rig;
  }

  function emperorRig() {
    const rig = {
      gills: gillFan([
        { rx: -0.46, ry: -0.5, rest: -2.82, len: 0.38, feather: 0.54 },
        { rx: -0.38, ry: -0.66, rest: -2.3, len: 0.44, feather: 0.56 },
        { rx: -0.24, ry: -0.78, rest: -1.86, len: 0.4, feather: 0.54 }
      ]),
      legs: legPair([{ rx: -0.48, ry: 0.62, rest: 2.42, len: 0.22, width: 0.07, bend: -0.2 }]),
      tail: tailSegs([
        { rx: 0.12, ry: 0.84, rest: 1.75, len: 0.1, width: 0.085 },
        { rest: 2.4, len: 0.095, width: 0.05 }
      ])
    };
    for (const g of rig.gills) {
      g.color = '#ffd35a';
      g.featherColor = '#fff0b8';
    }
    return rig;
  }

  const RIGS = [];
  function getRig(tierIndex) {
    if (RIGS[tierIndex] !== undefined) return RIGS[tierIndex];
    const id = tiers.LIST[tierIndex].id;
    let rig = null;
    if (id === 'hatchling') rig = chibiRig(0.36, 0.28);
    else if (id === 'leucistic' || id === 'melanoid' || id === 'copper' || id === 'glow') rig = chibiRig(0.44, 0.3);
    else if (id === 'golden') rig = goldenRig();
    else if (id === 'wild') rig = wildRig();
    else if (id === 'piebald') rig = piebaldRig();
    else if (id === 'silver') rig = silverRig();
    else if (id === 'mosaic') rig = mosaicRig();
    else if (id === 'emperor') rig = emperorRig();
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
      bossRig = chibiRig(0.44, 0.3);
      const colors = ['#6cf6ff', '#ff6ad5', '#6cf6ff', '#ff6ad5', '#6cf6ff', '#ff6ad5'];
      for (let i = 0; i < bossRig.gills.length; i++) {
        bossRig.gills[i].color = colors[i];
        bossRig.gills[i].featherColor = i % 2 ? '#ffd6fa' : '#f4ffff';
      }
      for (const leg of bossRig.legs) leg.color = BOSS_PAL.light;
    }
    return bossRig;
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

    // Feathery fronds along the outer part of the stalk: both sides of one step share a path
    // and colour to keep the per-frame path count low on phones.
    const fr = (seg.feather === undefined ? 0.5 : seg.feather) * len;
    const steps = R < 30 ? [0.52, 0.8] : [0.46, 0.68, 0.88];
    ctx.fillStyle = featherCol;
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

  function drawLeg(ctx, R, s, seg, ang, pal) {
    drawLegAt(ctx, R, s, seg, ang, pal, seg.rx * R, seg.ry * R);
  }

  /** Draw a leg with its root at (rx, ry) and rest direction `ang` in the current frame. */
  function drawLegAt(ctx, R, s, seg, ang, pal, rx, ry) {
    const fine = Math.max(0.7 / s, R * 0.02);
    const len = seg.len * R;
    const w = (seg.width || 0.07) * R;
    const kneeX = rx + Math.cos(ang) * len * 0.55;
    const kneeY = ry + Math.sin(ang) * len * 0.55;
    const fa = ang + (seg.bend === undefined ? -0.2 : seg.bend);
    const fx = kneeX + Math.cos(fa) * len * 0.45;
    const fy = kneeY + Math.sin(fa) * len * 0.45;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(fx, fy);
    ctx.strokeStyle = INK;
    ctx.lineWidth = w * 2 + fine * 2;
    ctx.stroke();
    ctx.strokeStyle = seg.color || pal.color;
    ctx.lineWidth = w * 2;
    ctx.stroke();

    const tx = Math.cos(fa);
    const ty = Math.sin(fa);
    const nx = -ty;
    const ny = tx;
    // Three toe pads in one shared path: one fill and one outline stroke per leg.
    ctx.beginPath();
    const toeR = w * 0.42;
    for (let k = 0; k < 3; k++) {
      const side = k - 1;
      const reach = w * (k === 1 ? 1.5 : 1.1);
      const cx = fx + tx * reach + nx * side * w * 0.92;
      const cy = fy + ty * reach + ny * side * w * 0.92;
      ctx.moveTo(cx + toeR, cy);
      ctx.arc(cx, cy, toeR, 0, TAU);
    }
    ctx.fillStyle = seg.tip || pal.light;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = fine;
    ctx.stroke();
  }

  function drawTailSegment(ctx, R, s, seg, pal, withTip) {
    const w = seg.width * R;
    const len = seg.len * R;
    const fine = Math.max(0.7 / s, R * 0.02);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, 0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = w * 2 + fine * 2;
    ctx.stroke();
    ctx.strokeStyle = pal.color;
    ctx.lineWidth = w * 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = w * 0.5;
    ctx.stroke();
    if (withTip) {
      ctx.beginPath();
      ctx.arc(len, 0, w, 0, TAU);
      ctx.fillStyle = pal.color;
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

  function drawTail(ctx, R, s, segs, angles, pal, limbs) {
    const fine = Math.max(0.7 / s, R * 0.02);
    const P = [{ x: segs[0].rx * R, y: segs[0].ry * R }];
    for (let i = 0; i < segs.length; i++) {
      const a = angles[i];
      const prev = P[i];
      P.push({ x: prev.x + Math.cos(a) * segs[i].len * R, y: prev.y + Math.sin(a) * segs[i].len * R });
    }
    const last = P.length - 1;
    const a1 = Math.atan2(P[last].y - P[last - 1].y, P[last].x - P[last - 1].x);
    const t = { x: Math.cos(a1), y: Math.sin(a1) };
    const n = { x: Math.sin(a1), y: -Math.cos(a1) };
    const w0 = segs[0].width * R;
    const w1 = segs[segs.length - 1].width * R;
    const p0 = P[0];
    const pMid = P[last - 1];
    const pEnd = P[last];

    // Fin membrane on the outer side of the curl (depends on both segment angles, so it stays live).
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    const mc = { x: (p0.x + pEnd.x) / 2 + n.x * w0 * 1.35, y: (p0.y + pEnd.y) / 2 + n.y * w0 * 1.35 };
    const fTip = { x: pEnd.x + n.x * w1 * 2.0 + t.x * w1 * 0.55, y: pEnd.y + n.y * w1 * 2.0 + t.y * w1 * 0.55 };
    ctx.quadraticCurveTo(mc.x, mc.y, fTip.x, fTip.y);
    ctx.quadraticCurveTo(pEnd.x + t.x * w1 * 1.7 + n.x * w1 * 0.65, pEnd.y + t.y * w1 * 1.7 + n.y * w1 * 0.65, pEnd.x + t.x * w1 * 1.35, pEnd.y + t.y * w1 * 1.35);
    ctx.quadraticCurveTo(pMid.x + t.x * w1 * 0.5, pMid.y + t.y * w1 * 0.5, pMid.x, pMid.y);
    ctx.closePath();
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.78;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = INK;
    ctx.lineWidth = fine;
    ctx.stroke();

    // Spine: cached rigid capsules rotated about each joint (or drawn live for previews).
    for (let i = 0; i < segs.length; i++) {
      const a = angles[i];
      const withTip = i === segs.length - 1;
      if (limbs) {
        const sp = limbs.sprite('t' + i, R, tailSegmentBounds(segs[i], R, withTip), (octx, ss) => drawTailSegment(octx, R, ss, segs[i], pal, withTip));
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(a);
        ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(P[i].x, P[i].y);
        ctx.rotate(a);
        drawTailSegment(ctx, R, s, segs[i], pal, withTip);
        ctx.restore();
      }
    }
  }

  /** Conservative root-local bounds (in world units) for a gill sprite. */
  function gillBounds(seg, R) {
    const len = seg.len * R;
    const fr = (seg.feather === undefined ? 0.5 : seg.feather) * len;
    const pad = 0.1 * len + 0.05 * R;
    const halfH = fr + 0.2 * len + pad;
    return { x: -pad, y: -halfH, w: len + 2 * pad + 0.07 * R, h: halfH * 2 };
  }

  /** Conservative root-local bounds (in world units) for a leg sprite. */
  function legBounds(seg, R) {
    const len = seg.len * R;
    const w = (seg.width || 0.07) * R;
    const bend = Math.abs(seg.bend === undefined ? -0.2 : seg.bend);
    const halfH = Math.sin(Math.min(1.2, bend)) * len + w * 2.9 + 0.05 * R;
    const side = w * 1.9 + 0.05 * R;
    return { x: -side, y: -halfH, w: len + 2 * side, h: halfH * 2 };
  }

  function drawRigBack(ctx, rig, pal, R, s, bodyAngle, pose, limbs) {
    for (let i = 0; i < rig.gills.length; i++) {
      const seg = rig.gills[i];
      const ang = pose ? wrapAngle(pose.gp[i] - bodyAngle) : seg.rest;
      if (limbs) {
        // Limbs are cached as root-local sprites and simply rotated about their root.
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

  /** Tail is drawn over the torso from a hip/rim root so its swing stays clearly visible. */
  function drawRigTail(ctx, rig, pal, R, s, bodyAngle, pose, limbs) {
    const angles = [];
    for (let i = 0; i < rig.tail.length; i++) angles.push(pose ? wrapAngle(pose.tp[i] - bodyAngle) : rig.tail[i].rest);
    drawTail(ctx, R, s, rig.tail, angles, pal, limbs);
  }

  function drawRigFront(ctx, rig, pal, R, s, bodyAngle, pose, limbs) {
    for (let i = 0; i < rig.legs.length; i++) {
      const seg = rig.legs[i];
      const ang = pose ? wrapAngle(pose.lp[i] - bodyAngle) : seg.rest;
      if (limbs) {
        const sp = limbs.sprite('l' + i, R, legBounds(seg, R), (octx, ss) => drawLegAt(octx, R, ss, seg, 0, pal, 0, 0));
        ctx.save();
        ctx.translate(seg.rx * R, seg.ry * R);
        ctx.rotate(ang);
        ctx.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h);
        ctx.restore();
      } else {
        drawLeg(ctx, R, s, seg, ang, pal);
      }
    }
  }

  // ---------- torso art (cached as sprites during play, drawn live for previews) ----------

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

  const CHIBI_FACES = {
    hatchling: { ex: 0.31, ey: 0.06, er: 0.155, blush: 'rgba(255,120,120,0.3)' },
    leucistic: { ex: 0.3, ey: 0.02, er: 0.135, tongue: '#ff8fb0' },
    melanoid: { ex: 0.29, ey: 0.02, er: 0.13, mouth: 'rgba(238,224,255,0.9)', blush: 'rgba(170,120,240,0.3)' },
    copper: { ex: 0.29, ey: 0.02, er: 0.13, blush: 'rgba(255,110,90,0.3)', tongue: '#ff8a70' },
    glow: { ex: 0.29, ey: 0.02, er: 0.135, blush: 'rgba(110,235,150,0.32)' }
  };

  function drawChibiTorso(ctx, def, R, s, lw, fine) {
    const br = R * 0.95;
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, TAU);
    ctx.fillStyle = bodyGradient(ctx, def, R, br);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, TAU);
    ctx.clip();

    const belly =
      def.id === 'hatchling'
        ? 'rgba(255,240,190,0.58)'
        : def.id === 'melanoid'
          ? 'rgba(170,140,220,0.2)'
          : def.id === 'copper'
            ? 'rgba(255,228,196,0.5)'
            : def.id === 'glow'
              ? 'rgba(250,255,214,0.62)'
              : 'rgba(255,255,255,0.4)';
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(0, R * 0.3, R * 0.56, R * 0.44, 0, 0, TAU);
    ctx.fill();

    if (def.id === 'hatchling') {
      ctx.fillStyle = 'rgba(255,214,150,0.5)';
      ctx.beginPath();
      ctx.ellipse(0, R * 0.42, R * 0.28, R * 0.22, 0, 0, TAU);
      ctx.fill();
      dots(ctx, R, [[-0.52, -0.3, 0.07], [0.5, -0.42, 0.055], [0.62, 0.12, 0.05], [-0.36, -0.62, 0.045]], 'rgba(255,255,255,0.3)');
    } else if (def.id === 'leucistic') {
      dots(
        ctx,
        R,
        [[-0.48, -0.42, 0.075], [0.52, -0.3, 0.065], [0.64, 0.18, 0.055], [-0.66, 0.06, 0.06], [-0.3, 0.6, 0.045], [0.4, 0.56, 0.05]],
        'rgba(255,255,255,0.3)'
      );
    } else if (def.id === 'melanoid') {
      dots(
        ctx,
        R,
        [[-0.42, -0.46, 0.09], [0.35, -0.56, 0.075], [0.62, -0.08, 0.08], [-0.66, 0.0, 0.07], [0.3, 0.62, 0.07], [-0.42, 0.52, 0.06]],
        'rgba(24,14,40,0.36)'
      );
      dots(
        ctx,
        R,
        [[-0.22, -0.64, 0.035], [0.55, 0.36, 0.035], [-0.2, 0.68, 0.03], [0.66, -0.36, 0.03], [-0.68, 0.3, 0.028]],
        'rgba(200,170,250,0.42)'
      );
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.beginPath();
      ctx.ellipse(-R * 0.34, -R * 0.46, R * 0.3, R * 0.13, -0.55, 0, TAU);
      ctx.fill();
    } else if (def.id === 'copper') {
      dots(
        ctx,
        R,
        [[-0.5, -0.4, 0.06], [0.46, -0.46, 0.07], [0.66, -0.04, 0.065], [-0.68, 0.12, 0.06], [-0.36, 0.6, 0.05], [0.4, 0.56, 0.055], [0.06, -0.66, 0.05], [-0.14, 0.72, 0.045], [0.62, 0.32, 0.045], [-0.62, -0.2, 0.045]],
        'rgba(255,236,200,0.55)'
      );
      dots(
        ctx,
        R,
        [[-0.28, -0.54, 0.075], [0.26, -0.2, 0.06], [-0.46, 0.3, 0.055], [0.5, 0.2, 0.05], [0.04, 0.62, 0.055]],
        'rgba(150,72,30,0.34)'
      );
    } else if (def.id === 'glow') {
      const blobs = [[-0.44, -0.36, 0.13], [0.42, -0.46, 0.1], [0.58, 0.06, 0.085], [-0.6, 0.1, 0.09], [0.22, 0.58, 0.1], [-0.3, 0.56, 0.075], [0.0, -0.66, 0.08], [-0.16, 0.04, 0.065], [0.64, 0.42, 0.055]];
      for (let i = 0; i < blobs.length; i++) glowBlob(ctx, blobs[i][0] * R, blobs[i][1] * R, blobs[i][2] * R);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(-R * 0.36, -R * 0.5, R * 0.26, R * 0.1, -0.5, 0, TAU);
      ctx.fill();
    }

    // Soft volume: top sheen, bottom shade.
    const sheen = ctx.createLinearGradient(0, -br, 0, br);
    sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(30,18,50,0.16)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-br, -br, br * 2, br * 2);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, br, 0, TAU);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    const face = CHIBI_FACES[def.id];
    if (face) drawFace(ctx, def, R, s, face);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.3, -R * 0.52, R * 0.22, R * 0.085, -0.5, 0, TAU);
    ctx.fill();
  }

  function drawGoldenTorso(ctx, def, R, s, lw, fine) {
    const hw = R * 0.88;
    const hh = R * 0.6;
    const rho = (hh * hh + hw * hw) / (2 * hh);
    const a = rho - hh;
    const t = Math.atan2(a, hw);
    const lensPath = () => {
      ctx.beginPath();
      ctx.arc(0, a, rho, Math.PI + t, Math.PI * 2 - t, false);
      ctx.arc(0, -a, rho, t, Math.PI - t, false);
      ctx.closePath();
    };
    const g = ctx.createLinearGradient(0, -hh, 0, hh);
    g.addColorStop(0, def.light);
    g.addColorStop(0.5, def.color);
    g.addColorStop(1, def.dark);
    lensPath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    lensPath();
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
    // freckles
    dots(
      ctx,
      R,
      [[-0.02, -0.14, 0.04], [0.14, 0.04, 0.035], [0.3, -0.12, 0.045], [0.46, 0.08, 0.035], [0.58, -0.06, 0.04], [0.26, 0.3, 0.04], [0.5, 0.28, 0.03], [-0.1, 0.34, 0.035]],
      'rgba(206,116,32,0.42)'
    );
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.06, -R * 0.3, R * 0.3, R * 0.07, -0.16, 0, TAU);
    ctx.fill();
    ctx.restore();
    lensPath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    // 3/4 face on the left side.
    const ex1 = R * 0.43;
    const ey = -R * 0.11;
    const er1 = R * 0.1;
    const er2 = R * 0.085;
    ctx.fillStyle = 'rgba(255,112,120,0.32)';
    ctx.beginPath();
    ctx.ellipse(-ex1 - R * 0.02, ey + er1 * 1.7, er1 * 1.0, er1 * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-R * 0.2 + R * 0.02, ey + er2 * 1.7, er2 * 1.0, er2 * 0.55, 0, 0, TAU);
    ctx.fill();
    drawEye(ctx, -ex1, ey, er1, def.iris, s);
    drawEye(ctx, -R * 0.2, ey - R * 0.015, er2, def.iris, s);
    drawSmile(ctx, -R * 0.315, R * 0.06, R * 0.1, INK, Math.max(1.0 / s, R * 0.04), '#ff9c8a');
  }

  function crescentPath(ctx, R) {
    ctx.beginPath();
    ctx.moveTo(-R * 1.14, -R * 0.56);
    ctx.bezierCurveTo(-R * 1.18, R * 0.16, -R * 0.62, R * 0.68, 0, R * 0.68);
    ctx.bezierCurveTo(R * 0.62, R * 0.68, R * 1.18, R * 0.16, R * 1.14, -R * 0.56);
    ctx.bezierCurveTo(R * 0.82, R * 0.04, R * 0.44, R * 0.1, 0, R * 0.1);
    ctx.bezierCurveTo(-R * 0.44, R * 0.1, -R * 0.82, R * 0.04, -R * 1.14, -R * 0.56);
    ctx.closePath();
  }

  function drawWildTorso(ctx, def, R, s, lw, fine) {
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
    // pale inner belly band
    ctx.fillStyle = 'rgba(236,228,168,0.5)';
    ctx.beginPath();
    ctx.moveTo(-R * 0.98, -R * 0.36);
    ctx.bezierCurveTo(-R * 0.72, R * 0.0, -R * 0.4, R * 0.06, 0, R * 0.06);
    ctx.bezierCurveTo(R * 0.4, R * 0.06, R * 0.72, R * 0.0, R * 0.98, -R * 0.36);
    ctx.bezierCurveTo(R * 0.78, R * 0.3, R * 0.4, R * 0.4, 0, R * 0.4);
    ctx.bezierCurveTo(-R * 0.4, R * 0.4, -R * 0.78, R * 0.3, -R * 0.98, -R * 0.36);
    ctx.closePath();
    ctx.fill();
    // dark dorsal stripe along the outer belly
    ctx.strokeStyle = 'rgba(64,78,34,0.5)';
    ctx.lineWidth = R * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-R * 0.86, R * 0.12);
    ctx.quadraticCurveTo(-R * 0.42, R * 0.62, 0, R * 0.64);
    ctx.quadraticCurveTo(R * 0.42, R * 0.62, R * 0.86, R * 0.12);
    ctx.stroke();
    // mottled wild-type spots
    dots(
      ctx,
      R,
      [[-0.22, 0.34, 0.075], [0.14, 0.46, 0.065], [0.42, 0.3, 0.06], [-0.5, 0.12, 0.06], [0.64, 0.08, 0.055], [-0.14, 0.54, 0.045], [0.32, 0.5, 0.04], [-0.66, 0.22, 0.045], [0.8, 0.2, 0.04], [0.06, 0.26, 0.05]],
      'rgba(56,66,30,0.42)'
    );
    dots(
      ctx,
      R,
      [[-0.36, 0.42, 0.035], [0.02, 0.56, 0.03], [0.54, 0.24, 0.03], [-0.08, 0.18, 0.03]],
      'rgba(226,232,166,0.6)'
    );
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.3, R * 0.5, R * 0.26, R * 0.06, 0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    crescentPath(ctx, R);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    // Big head on the left arm of the curl.
    const hx = -R * 0.68;
    const hy = -R * 0.02;
    const hr = R * 0.42;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, TAU);
    ctx.fillStyle = bodyGradient(ctx, def, R, hr, hx, hy);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, TAU);
    ctx.clip();
    dots(ctx, R, [[-0.78, 0.16, 0.06], [-0.88, -0.2, 0.055], [-0.5, 0.26, 0.05], [-0.56, -0.3, 0.045]], 'rgba(56,66,30,0.36)');
    ctx.fillStyle = 'rgba(255,255,255,0.26)';
    ctx.beginPath();
    ctx.ellipse(hx - hr * 0.25, hy - hr * 0.55, hr * 0.5, hr * 0.2, -0.45, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, TAU);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    // 3/4 face.
    const er1 = R * 0.09;
    const er2 = R * 0.1;
    ctx.fillStyle = 'rgba(255,130,120,0.26)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.84, -R * 0.08 + er1 * 1.7, er1 * 1.05, er1 * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-R * 0.53, -R * 0.12 + er2 * 1.7, er2 * 1.05, er2 * 0.55, 0, 0, TAU);
    ctx.fill();
    drawEye(ctx, -R * 0.84, -R * 0.08, er1, def.iris, s);
    drawEye(ctx, -R * 0.53, -R * 0.12, er2, def.iris, s);
    drawSmile(ctx, -R * 0.68, R * 0.1, R * 0.09, INK, Math.max(1.0 / s, R * 0.038), '#d98a70');
  }

  function teardropPath(ctx, R) {
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.92);
    ctx.bezierCurveTo(R * 0.3, -R * 0.92, R * 0.52, -R * 0.62, R * 0.6, -R * 0.26);
    ctx.bezierCurveTo(R * 0.68, 0.02 * R, R * 0.75, R * 0.16, R * 0.73, R * 0.32);
    ctx.bezierCurveTo(R * 0.7, R * 0.76, R * 0.38, R * 0.97, 0, R * 0.97);
    ctx.bezierCurveTo(-R * 0.38, R * 0.97, -R * 0.7, R * 0.76, -R * 0.73, R * 0.32);
    ctx.bezierCurveTo(-R * 0.75, R * 0.16, -R * 0.68, R * 0.02, -R * 0.6, -R * 0.26);
    ctx.bezierCurveTo(-R * 0.52, -R * 0.62, -R * 0.3, -R * 0.92, 0, -R * 0.92);
    ctx.closePath();
  }

  function drawPiebaldTorso(ctx, def, R, s, lw, fine) {
    teardropPath(ctx, R);
    ctx.fillStyle = bodyGradient(ctx, def, R, R * 0.92);
    ctx.fill();
    ctx.save();
    teardropPath(ctx, R);
    ctx.clip();
    // cream belly
    ctx.fillStyle = 'rgba(255,250,242,0.78)';
    ctx.beginPath();
    ctx.ellipse(0, R * 0.36, R * 0.46, R * 0.42, 0, 0, TAU);
    ctx.fill();
    // charcoal piebald patches (irregular: pairs of overlapping blobs)
    const patch = 'rgba(66,52,76,0.94)';
    ctx.fillStyle = patch;
    const patches = [[0.36, -0.44, 0.3, 0.22, 0.35], [0.5, -0.3, 0.16, 0.14, 0.6], [-0.54, 0.2, 0.25, 0.34, -0.22], [-0.42, 0.34, 0.14, 0.2, 0.3], [0.46, 0.64, 0.26, 0.2, 0.2], [0.28, 0.72, 0.14, 0.11, 0.5], [-0.22, 0.82, 0.14, 0.1, -0.2], [0.6, -0.06, 0.1, 0.08, 0.4], [-0.66, 0.5, 0.08, 0.07, 0.2], [0.06, -0.78, 0.09, 0.07, 0.3]];
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      ctx.beginPath();
      ctx.ellipse(p[0] * R, p[1] * R, p[2] * R, p[3] * R, p[4], 0, TAU);
      ctx.fill();
    }
    // tiny satellite freckles around patches
    dots(ctx, R, [[0.14, -0.56, 0.028], [0.66, 0.44, 0.026], [-0.34, 0.06, 0.03], [-0.14, 0.6, 0.03], [0.24, 0.5, 0.026], [-0.24, -0.3, 0.028]], patch);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.36, -R * 0.6, R * 0.22, R * 0.08, -0.55, 0, TAU);
    ctx.fill();
    ctx.restore();
    teardropPath(ctx, R);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    drawFace(ctx, def, R, s, { ex: 0.25, ey: -0.26, er: 0.1, blush: 'rgba(255,110,140,0.3)', tongue: '#ff9ab8', my: -0.12, mr: 0.11 });
  }

  function drawSilverTorso(ctx, def, R, s, lw, fine) {
    const hw = R * 0.58;
    const hh = R * 0.82;
    const corner = R * 0.28;
    const g = ctx.createLinearGradient(-hw, -hh, hw, hh);
    g.addColorStop(0, def.light);
    g.addColorStop(0.5, def.color);
    g.addColorStop(1, def.dark);
    roundRect(ctx, -hw, -hh, hw * 2, hh * 2, corner);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    roundRect(ctx, -hw, -hh, hw * 2, hh * 2, corner);
    ctx.clip();
    // belly
    ctx.fillStyle = 'rgba(248,252,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(0, R * 0.3, R * 0.38, R * 0.38, 0, 0, TAU);
    ctx.fill();
    // cool blue sheen bands
    const bands = [[-0.36, 0.16, 0.92], [0.04, 0.12, 1.0], [0.38, 0.14, 0.9]];
    for (const [bx, bw, alpha] of bands) {
      ctx.fillStyle = `rgba(255,255,255,${0.2 * alpha})`;
      ctx.beginPath();
      ctx.ellipse(bx * R, -R * 0.1, bw * R, R * 0.7, 0.3, 0, TAU);
      ctx.fill();
    }
    // scale shimmer rows
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = fine;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const sx = (col - 1) * R * 0.26 + (row % 2 ? R * 0.08 : 0);
        const sy = -R * 0.62 + row * R * 0.2;
        ctx.beginPath();
        ctx.arc(sx, sy, R * 0.1, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
    }
    // subtle iridescent glints
    dots(ctx, R, [[-0.38, -0.4, 0.07], [0.34, -0.52, 0.055], [0.42, 0.1, 0.05], [-0.42, 0.02, 0.045]], 'rgba(196,224,255,0.5)');
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.28, -R * 0.62, R * 0.16, R * 0.07, -0.55, 0, TAU);
    ctx.fill();
    ctx.restore();
    roundRect(ctx, -hw, -hh, hw * 2, hh * 2, corner);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    drawFace(ctx, def, R, s, { ex: 0.25, ey: -0.18, er: 0.095, blush: 'rgba(150,170,255,0.34)', my: -0.03, mr: 0.11 });
  }

  const MOSAIC_TILE_COLORS = ['#ff8a70', '#ffd35a', '#9a86ee', '#58d6c8', '#f6f1e4', '#2f7f8a', '#ff9fc0', '#8fd06a', '#ffb347'];

  function drawMosaicTorso(ctx, def, R, s, lw, fine) {
    const rx = R * 1.14;
    const ry = R * 0.84;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fillStyle = bodyGradient(ctx, def, R, R);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.clip();
    // mosaic tiles: deterministic grid of rounded chips
    for (let row = -3; row <= 3; row++) {
      for (let col = -4; col <= 4; col++) {
        const n = Math.abs((row * 131 + col * 557 + row * col * 37) % 997);
        if (n % 6 === 0) continue;
        const cx = col * R * 0.29 + (row % 2 ? R * 0.145 : 0);
        const cy = row * R * 0.25 + R * 0.06;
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
    // soft pale belly so the face has a calm area to sit on
    ctx.fillStyle = 'rgba(255,250,240,0.78)';
    ctx.beginPath();
    ctx.ellipse(0, R * 0.24, R * 0.46, R * 0.34, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.5, -R * 0.5, R * 0.44, R * 0.14, -0.4, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    drawFace(ctx, def, R, s, { ex: 0.31, ey: -0.07, er: 0.105, blush: 'rgba(255,120,130,0.32)', my: 0.06, mr: 0.12, tongue: '#ff8a70' });
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.56, -R * 0.56, R * 0.28, R * 0.09, -0.4, 0, TAU);
    ctx.fill();
  }

  function drawCrown(ctx, R, s, lw, fine) {
    const baseY = -R * 0.82;
    ctx.beginPath();
    ctx.moveTo(-R * 0.2, baseY);
    ctx.lineTo(-R * 0.24, -R * 1.1);
    ctx.lineTo(-R * 0.1, -R * 0.99);
    ctx.lineTo(0, -R * 1.17);
    ctx.lineTo(R * 0.1, -R * 0.99);
    ctx.lineTo(R * 0.24, -R * 1.1);
    ctx.lineTo(R * 0.2, baseY);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -R * 1.17, 0, baseY);
    g.addColorStop(0, '#fff3b8');
    g.addColorStop(0.5, '#ffd35a');
    g.addColorStop(1, '#d98f1f');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
    // band + jewels
    ctx.beginPath();
    ctx.moveTo(-R * 0.2, baseY - R * 0.05);
    ctx.lineTo(R * 0.2, baseY - R * 0.05);
    ctx.strokeStyle = 'rgba(160,96,20,0.6)';
    ctx.lineWidth = Math.max(1 / s, R * 0.03);
    ctx.stroke();
    const jewels = [[-0.24, -1.05, '#ff5a7a'], [0, -1.11, '#58e0e0'], [0.24, -1.05, '#ff5a7a']];
    for (const [jx, jy, col] of jewels) {
      ctx.beginPath();
      ctx.arc(jx * R, jy * R, R * 0.04, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = fine;
      ctx.stroke();
    }
  }

  function drawEmperorTorso(ctx, def, R, s, lw, fine) {
    const rx = R * 0.8;
    const ry = R * 0.92;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fillStyle = bodyGradient(ctx, def, R, R * 0.96);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.clip();
    // iridescent diagonal sheen bands
    const sheenBands = [
      ['rgba(110,230,255,0.3)', -0.5, -0.2],
      ['rgba(255,140,220,0.24)', 0.1, 0.1],
      ['rgba(255,225,130,0.24)', 0.55, 0.2]
    ];
    for (const [col, off, rot] of sheenBands) {
      ctx.save();
      ctx.translate(off * R, 0);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, -R * 0.1, R * 0.16, R * 1.1, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // pale glowing belly
    const belly = ctx.createRadialGradient(0, R * 0.36, R * 0.05, 0, R * 0.36, R * 0.5);
    belly.addColorStop(0, 'rgba(255,247,214,0.72)');
    belly.addColorStop(0.7, 'rgba(216,200,255,0.4)');
    belly.addColorStop(1, 'rgba(216,200,255,0)');
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(0, R * 0.34, R * 0.46, R * 0.42, 0, 0, TAU);
    ctx.fill();
    // gold stars and dust
    const stars = [[-0.46, -0.5, 0.07], [0.42, -0.56, 0.06], [0.56, -0.1, 0.05], [-0.58, 0.02, 0.055], [0.34, 0.62, 0.05], [-0.3, 0.64, 0.045], [0.06, -0.74, 0.055], [0.62, 0.32, 0.04], [-0.16, -0.2, 0.035], [0.18, -0.34, 0.03]];
    for (const [sx, sy, sr] of stars) drawSparkle(ctx, sx * R, sy * R, sr * R, '#ffe9a0');
    dots(
      ctx,
      R,
      [[-0.36, -0.68, 0.022], [0.28, -0.72, 0.02], [0.66, 0.12, 0.022], [-0.66, 0.26, 0.02], [0.46, 0.46, 0.02], [-0.46, 0.46, 0.022], [0.02, -0.24, 0.018], [-0.2, 0.2, 0.02], [0.54, -0.4, 0.018]],
      'rgba(255,244,200,0.75)'
    );
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.3, -R * 0.62, R * 0.26, R * 0.09, -0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    drawFace(ctx, def, R, s, { ex: 0.3, ey: 0.02, er: 0.105, blush: 'rgba(255,140,190,0.3)', tongue: '#ff8fb0', my: 0.17, mr: 0.12 });
    drawCrown(ctx, R, s, lw, fine);
  }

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

  function drawBossTorso(ctx, R, s, lw, fine) {
    const br = R * 0.95;
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, TAU);
    const g = ctx.createRadialGradient(-R * 0.3, -R * 0.36, R * 0.06, 0, 0, br * 1.08);
    g.addColorStop(0, '#b08bf0');
    g.addColorStop(0.45, '#6a44a8');
    g.addColorStop(1, '#23153f');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, TAU);
    ctx.clip();
    // glowing energy fissures
    const cracks = [
      [[-0.62, -0.14], [-0.34, 0.02], [-0.44, 0.3], [-0.18, 0.46]],
      [[0.64, 0.02], [0.38, -0.16], [0.46, -0.44], [0.2, -0.62]],
      [[0.1, 0.86], [0.04, 0.58], [0.28, 0.42]],
      [[-0.62, 0.42], [-0.42, 0.36], [-0.36, 0.58]]
    ];
    for (const crack of cracks) {
      ctx.beginPath();
      ctx.moveTo(crack[0][0] * R, crack[0][1] * R);
      for (let k = 1; k < crack.length; k++) ctx.lineTo(crack[k][0] * R, crack[k][1] * R);
      ctx.strokeStyle = 'rgba(120,244,255,0.35)';
      ctx.lineWidth = R * 0.14;
      ctx.stroke();
      ctx.strokeStyle = '#7df6ff';
      ctx.lineWidth = R * 0.065;
      ctx.stroke();
    }
    // inner charge rim
    ctx.beginPath();
    ctx.arc(0, 0, br * 0.9, 0, TAU);
    ctx.strokeStyle = 'rgba(255,110,220,0.55)';
    ctx.lineWidth = R * 0.075;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.34, -R * 0.44, R * 0.26, R * 0.1, -0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, TAU);
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();

    // Wild glowing face.
    const ex = R * 0.29;
    const ey = R * 0.02;
    const er = R * 0.15;
    ctx.fillStyle = 'rgba(255,110,220,0.34)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * ex * 1.5, ey + er * 1.4, er * 1.0, er * 0.56, 0, 0, TAU);
      ctx.fill();
    }
    for (const side of [-1, 1]) {
      drawEye(ctx, side * ex, ey, er, BOSS_PAL.iris, s);
      // slit pupil
      ctx.beginPath();
      ctx.ellipse(side * ex, ey + er * 0.06, er * 0.2, er * 0.5, 0, 0, TAU);
      ctx.fillStyle = '#1b1324';
      ctx.fill();
    }
    // jagged grin
    ctx.beginPath();
    ctx.moveTo(-R * 0.2, R * 0.22);
    ctx.lineTo(-R * 0.1, R * 0.3);
    ctx.lineTo(0, R * 0.22);
    ctx.lineTo(R * 0.1, R * 0.3);
    ctx.lineTo(R * 0.2, R * 0.22);
    ctx.strokeStyle = '#ffe45c';
    ctx.lineWidth = Math.max(1.1 / s, R * 0.05);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function drawTorso(ctx, tierIndex, R, s) {
    const def = tiers.LIST[tierIndex];
    if (!def || !(R > 0)) return;
    const lw = Math.max(1.15 / s, R * 0.048);
    const fine = Math.max(0.75 / s, R * 0.021);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    switch (def.id) {
      case 'egg':
        drawEggTorso(ctx, def, R, s, lw, fine);
        break;
      case 'eyedegg':
        drawEyedEggTorso(ctx, def, R, s, lw, fine);
        break;
      case 'golden':
        drawGoldenTorso(ctx, def, R, s, lw, fine);
        break;
      case 'wild':
        drawWildTorso(ctx, def, R, s, lw, fine);
        break;
      case 'piebald':
        drawPiebaldTorso(ctx, def, R, s, lw, fine);
        break;
      case 'silver':
        drawSilverTorso(ctx, def, R, s, lw, fine);
        break;
      case 'mosaic':
        drawMosaicTorso(ctx, def, R, s, lw, fine);
        break;
      case 'emperor':
        drawEmperorTorso(ctx, def, R, s, lw, fine);
        break;
      default:
        drawChibiTorso(ctx, def, R, s, lw, fine);
        break;
    }
  }

  /**
   * Draw a complete axolotl at rest or with a ragdoll pose. `pose` is optional: when omitted the
   * appendages sit at their rest angles (used by previews, the ladder and the silhouette audit).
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
      drawRigBack(ctx, rig, def, R, s, bodyAngle, pose || null);
      drawTorso(ctx, tierIndex, R, s);
      drawRigTail(ctx, rig, def, R, s, bodyAngle, pose || null);
      drawRigFront(ctx, rig, def, R, s, bodyAngle, pose || null);
    } else {
      drawTorso(ctx, tierIndex, R, s);
    }
    ctx.restore();
  }

  function drawBossAxolotl(ctx, x, y, R, angle, pose) {
    if (!(R > 0)) return;
    const s = 1;
    const rig = getBossRig();
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    // soft plasma aura behind the body
    const aura = ctx.createRadialGradient(0, 0, R * 0.72, 0, 0, R * 1.32);
    aura.addColorStop(0, 'rgba(255,116,222,0.36)');
    aura.addColorStop(0.6, 'rgba(110,236,255,0.14)');
    aura.addColorStop(1, 'rgba(110,236,255,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.32, 0, TAU);
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const bodyAngle = angle || 0;
    drawRigBack(ctx, rig, BOSS_PAL, R, s, bodyAngle, pose || null);
    drawBossTorso(ctx, R, s, Math.max(1.2 / s, R * 0.052), Math.max(0.8 / s, R * 0.024));
    drawRigTail(ctx, rig, BOSS_PAL, R, s, bodyAngle, pose || null);
    drawRigFront(ctx, rig, BOSS_PAL, R, s, bodyAngle, pose || null);
    ctx.restore();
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

  // Articulated limbs are cached as small root-local sprites per morph, limb and pixel size so
  // spinning bodies only pay for a rotated drawImage per gill/leg instead of rebuilding feathers.
  const limbCache = new Map();

  function makeLimbProvider(tierKey, pxPerUnit) {
    return {
      sprite(kindKey, R, bounds, paint) {
        const pxR = Math.round(R * pxPerUnit * 10) / 10;
        const key = `${tierKey}:${kindKey}:${pxR}`;
        let sp = limbCache.get(key);
        if (sp) return sp;
        if (limbCache.size >= 220) limbCache.clear();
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

  /**
   * Draw only the appendages (gills, tail, legs) of a morph in its rest pose, centred on (x, y).
   * `opts.pxPerUnit` switches to the cached limb-sprite path used during play and `opts.part`
   * selects 'all' | 'gills' | 'tail' | 'legs'; used by the limb audit to prove sprites do not
   * clip or shift the art and that tails stay clearly visible.
   */
  function drawLimbs(ctx, tierIndex, R, opts) {
    const o = opts || {};
    const boss = !!o.boss;
    const rig = boss ? getBossRig() : getRig(tierIndex);
    if (!rig) return false;
    const pal = boss ? BOSS_PAL : tiers.LIST[tierIndex];
    const limbs = o.pxPerUnit ? makeLimbProvider(boss ? 'boss' : tierIndex, o.pxPerUnit) : null;
    const bodyAngle = o.angle || 0;
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    if (bodyAngle) ctx.rotate(bodyAngle);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const part = o.part || 'all';
    if (part === 'all' || part === 'gills') drawRigBack(ctx, rig, pal, R, 1, bodyAngle, null, limbs);
    if (part === 'all' || part === 'tail') drawRigTail(ctx, rig, pal, R, 1, bodyAngle, null, limbs);
    if (part === 'all' || part === 'legs') drawRigFront(ctx, rig, pal, R, 1, bodyAngle, null, limbs);
    ctx.restore();
    return true;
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

    // ---------- cached scene + torso sprites + ragdoll state ----------
    const spriteCache = new Map();
    let sceneCache = null;
    let baseCache = null;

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
        spriteCache.clear();
        limbCache.clear();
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

    function getTorsoSprite(tierIndex, v) {
      const def = tiers.LIST[tierIndex];
      const radiusPx = Math.round(def.r * v.dpr * v.scale * 10) / 10;
      const key = `torso:${tierIndex}:${radiusPx}`;
      let sprite = spriteCache.get(key);
      if (sprite) return sprite;
      if (spriteCache.size >= 48) spriteCache.clear();
      const baseR = Math.max(1.5, radiusPx);
      const scale = baseR / def.r;
      // Canvas half-extent 1.35R leaves room for crown/spires/wide silhouettes.
      const size = Math.ceil(baseR * 2.7) + 2;
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      octx.translate(size / 2, size / 2);
      octx.scale(scale, scale);
      octx.lineJoin = 'round';
      octx.lineCap = 'round';
      drawTorso(octx, tierIndex, def.r, scale);
      sprite = { canvas: off, halfWorld: size / 2 / scale };
      spriteCache.set(key, sprite);
      return sprite;
    }

    function getBossSprite(v) {
      const def = tiers.LIST[CONFIG.BOSS_TIER];
      const radiusPx = Math.round(def.r * v.dpr * v.scale * 10) / 10;
      const key = `boss:${radiusPx}`;
      let sprite = spriteCache.get(key);
      if (sprite) return sprite;
      if (spriteCache.size >= 48) spriteCache.clear();
      const baseR = Math.max(1.5, radiusPx);
      const scale = baseR / def.r;
      const size = Math.ceil(baseR * 2.4) + 2;
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      octx.translate(size / 2, size / 2);
      octx.scale(scale, scale);
      octx.lineJoin = 'round';
      octx.lineCap = 'round';
      drawBossTorso(octx, def.r, scale, Math.max(1.2 / scale, def.r * 0.052), Math.max(0.8 / scale, def.r * 0.024));
      sprite = { canvas: off, halfWorld: size / 2 / scale };
      spriteCache.set(key, sprite);
      return sprite;
    }

    // Ragdoll state lives only in the renderer: engine state stays deterministic.
    const ragdolls = new Map();
    let lastSimTime = null;
    let presentIds = new Set();

    function createPose(rig, b) {
      const init = (segs) => {
        const pos = new Array(segs.length);
        const vel = new Array(segs.length);
        for (let i = 0; i < segs.length; i++) {
          pos[i] = wrapAngle(b.angle + segs[i].rest);
          vel[i] = b.spin;
        }
        return { pos, vel };
      };
      const g = init(rig.gills);
      const l = init(rig.legs);
      const t = init(rig.tail);
      return {
        tier: b.tier,
        boss: !!b.boss,
        gp: g.pos,
        gv: g.vel,
        lp: l.pos,
        lv: l.vel,
        tp: t.pos,
        tv: t.vel,
        pvx: b.vx,
        pvy: b.vy
      };
    }

    function stepPendulums(segs, pos, vel, body, ex, ey, h) {
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const err = wrapAngle(pos[i] - (body.angle + seg.rest));
        // Pseudo-force in the body's accelerating frame: gravity minus acceleration. A limb
        // pointing along (cos θ, sin θ) feels torque ∝ E_y cos θ − E_x sin θ.
        const torque = seg.grav * (ey * Math.cos(pos[i]) - ex * Math.sin(pos[i]));
        const acc = -seg.k * err - seg.c * (vel[i] - body.spin) + torque;
        vel[i] += acc * h;
        pos[i] = wrapAngle(pos[i] + vel[i] * h);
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
          stepPendulums(rig.gills, pose.gp, pose.gv, b, ex, ey, h);
          stepPendulums(rig.legs, pose.lp, pose.lv, b, ex, ey, h);
          stepPendulums(rig.tail, pose.tp, pose.tv, b, ex, ey, h);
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
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.angle) ctx.rotate(b.angle);
      if (b.boss) {
        // soft plasma aura behind the fuse axolotl
        const aura = ctx.createRadialGradient(0, 0, R * 0.72, 0, 0, R * 1.32);
        aura.addColorStop(0, 'rgba(255,116,222,0.36)');
        aura.addColorStop(0.6, 'rgba(110,236,255,0.14)');
        aura.addColorStop(1, 'rgba(110,236,255,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.32, 0, TAU);
        ctx.fill();
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const limbs = rig ? makeLimbProvider(b.boss ? 'boss' : b.tier, v.dpr * v.scale) : null;
      if (rig) drawRigBack(ctx, rig, b.boss ? BOSS_PAL : def, R, 1, b.angle, pose, limbs);
      const sprite = b.boss ? getBossSprite(v) : getTorsoSprite(b.tier, v);
      ctx.drawImage(sprite.canvas, -sprite.halfWorld, -sprite.halfWorld, sprite.halfWorld * 2, sprite.halfWorld * 2);
      if (rig) {
        drawRigTail(ctx, rig, b.boss ? BOSS_PAL : def, R, 1, b.angle, pose, limbs);
        drawRigFront(ctx, rig, b.boss ? BOSS_PAL : def, R, 1, b.angle, pose, limbs);
      }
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

      // Everything inside the glass is clipped to the tank interior so decorative gills, legs and
      // tails pressed against a wall tuck behind the frame instead of drawing over it.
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
      const radius = Math.min(rect.width, rect.height) * 0.385;
      drawAxolotl(ctx, tierIndex, rect.width / 2, rect.height / 2 + radius * 0.02, radius, 0);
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
      for (const [id, pose] of ragdolls) {
        const rig = pose.boss ? getBossRig() : getRig(pose.tier);
        if (!rig) continue;
        out.push({
          id,
          tier: pose.tier,
          boss: pose.boss,
          gills: round(pose.gp),
          legs: round(pose.lp),
          tail: round(pose.tp),
          restGills: rig.gills.map((seg) => Math.round(seg.rest * 1000) / 1000),
          restLegs: rig.legs.map((seg) => Math.round(seg.rest * 1000) / 1000),
          restTail: rig.tail.map((seg) => Math.round(seg.rest * 1000) / 1000)
        });
      }
      return out;
    }

    return Object.freeze({
      resize,
      render,
      drawPreview,
      drawBossPreview,
      drawLadder,
      clientToWorldX,
      drawAxolotl,
      getView: () => view,
      getRagdollDebug
    });
  }

  AB.render = Object.freeze({ createRenderer, drawAxolotl, drawBossAxolotl, drawLimbs, DANGER_VISIBLE_AFTER, WORLD_BOTTOM_MARGIN });
})(globalThis);
