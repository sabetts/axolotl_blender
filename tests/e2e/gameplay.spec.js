import { test, expect } from '@playwright/test';
import {
  openGame,
  openDebug,
  hideDebugPanel,
  startPlaying,
  snapshot,
  debugStep,
  dragTilt,
  worldToClient,
  waitFrames,
  watchErrors,
  blockedRequests,
  expectNoHorizontalOverflow
} from './helpers.js';

async function focusId(page) {
  return page.evaluate(() => (document.activeElement && document.activeElement.id) || '');
}

function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

async function addMergingPair(page, tier = 0, x = 180) {
  return page.evaluate(
    ({ tier, x }) => {
      const ab = window.__axolotlBlender;
      const floor = ab.world.FLOOR_Y;
      const r = ab.tiers[tier].r;
      ab.addAxolotl(tier, x, floor - r);
      ab.addAxolotl(tier, x + 2 * r, floor - r);
      return ab.step(0.08);
    },
    { tier, x }
  );
}

// Every guarded page (openGame/openDebug installs the route guard) must finish with zero blocked requests.
test.afterEach(async ({ page }) => {
  const blocked = blockedRequests(page);
  expect(blocked, 'requests blocked by the self-containment guard: ' + blocked.join(', ')).toEqual([]);
});

test.describe('phone gameplay', () => {
  test('loads from file:// with zero network requests, no console errors, no debug DOM and an inert background behind the start dialog', async ({ page }) => {
    const errors = watchErrors(page);
    await openGame(page);
    await expect(page).toHaveTitle('Axolotl Blender');
    await expect(page.getByTestId('play')).toBeVisible();
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'start');
    await expect(page.locator('#card-start')).toBeVisible();
    await expect(page.locator('#debug-panel')).toHaveCount(0);
    expect(await page.evaluate(() => typeof window.__axolotlBlender)).toBe('undefined');
    expect(await page.evaluate(() => document.querySelectorAll('script[src], link[rel="stylesheet"], img[src], iframe[src], audio[src], video[src], source[src], object[data]').length)).toBe(0);
    expect(await page.evaluate(() => location.protocol)).toBe('file:');

    // Modal background is inert while the start dialog is open; the menu/sound controls live in
    // the menu card and are unreachable from the start dialog.
    const modalState = await page.evaluate(() => ({
      hudInert: document.getElementById('hud').inert,
      canvasInert: document.getElementById('game').inert,
      menuDisabled: document.getElementById('btn-menu').disabled,
      menuInsideHud: document.getElementById('hud').contains(document.getElementById('btn-menu')),
      soundInsideMenuCard: document.getElementById('card-menu').contains(document.getElementById('btn-sound')),
      startSoundInCard: document.getElementById('card-start').contains(document.getElementById('btn-start-sound')),
      overSoundInCard: document.getElementById('card-over').contains(document.getElementById('btn-over-sound'))
    }));
    expect(modalState).toEqual({
      hudInert: true,
      canvasInert: true,
      menuDisabled: true,
      menuInsideHud: true,
      soundInsideMenuCard: true,
      startSoundInCard: true,
      overSoundInCard: true
    });

    // Tab cycles inside the start card: Play -> card Sound toggle -> Play. Shift+Tab reverses it.
    await expect(page.getByTestId('play')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#btn-start-sound')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('play')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#btn-start-sound')).toBeFocused();

    // The ladder is drawn procedurally into its canvas before the first frame.
    const ladderInk = await page.evaluate(() => {
      const canvas = document.getElementById('ladder-canvas');
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let opaque = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) opaque++;
      return opaque;
    });
    expect(ladderInk).toBeGreaterThan(1000);
    await expectNoHorizontalOverflow(page);
    expect(blockedRequests(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('debug inspector and hook exist only with ?debug=1; inspector buttons drive the game', async ({ page }) => {
    await openDebug(page, { seed: 'e2e-debug' });
    await expect(page.locator('#debug-panel')).toBeVisible();
    const info = await page.evaluate(() => ({
      hasHook: typeof window.__axolotlBlender === 'object',
      world: window.__axolotlBlender.world,
      status: window.__axolotlBlender.snapshot().status,
      tilt: window.__axolotlBlender.setTilt(0.5, -0.25),
      clamped: window.__axolotlBlender.setTilt(9, -9),
      tiersFrozen: Object.isFrozen(window.__axolotlBlender.tiers) && Object.isFrozen(window.__axolotlBlender.tiers[0])
    }));
    expect(info.hasHook).toBe(true);
    expect(info.world).toMatchObject({ W: 448, H: 772, TOP_Y: 24, RIM_Y: 178 });
    expect(info.tilt).toEqual({ x: 0.5, y: -0.25 });
    expect(info.clamped).toEqual({ x: 1, y: -1 });
    expect(info.status).toBe('ready');
    expect(info.tiersFrozen).toBe(true);

    await page.keyboard.press('Backquote');
    await expect(page.locator('#debug-panel')).toBeHidden();
    await page.keyboard.press('Backquote');
    await expect(page.locator('#debug-panel')).toBeVisible();

    await page.evaluate(() => window.__axolotlBlender.start());
    await expect(page.getByRole('button', { name: 'Run 1s' })).toBeVisible();
    await page.getByRole('button', { name: 'Run 1s' }).click();
    let snap = await snapshot(page);
    expect(snap.time).toBeGreaterThanOrEqual(0.95);
    expect(snap.batches).toBe(1);
    expect(snap.bodies.length + snap.merges * 2).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Batch', exact: true }).click();
    snap = await snapshot(page);
    expect(snap.batches).toBe(2);
    expect(snap.pendingSpawns).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Game over' }).click();
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'over');
    await expect(page.getByTestId('over-score')).toHaveText(String(snap.score));
    await expect(page.getByTestId('over-batches')).toHaveText('2');
  });

  test('pointer drag tilts the tank and springs back; merges update the HUD with no pointer focus frame', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-drag' });
    await hideDebugPanel(page);
    await startPlaying(page);
    // Keep the controlled merge isolated from the first batch (tilt input still works normally).
    await page.evaluate(() => window.__axolotlBlender.clearSpawns());
    expect(await focusId(page)).toBe('game');
    // Started with a pointer, so the keyboard-only focus frame is not shown.
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('game')).outlineStyle)).toBe('none');

    // HUD starts with batch 1 and a live countdown.
    await expect(page.getByTestId('batch-num')).toHaveText('#1');
    await expect(page.getByTestId('next-name')).toHaveText(/^\d+\.\ds$/);

    // Drag right from the playfield: gravity rolls right and tilt returns to neutral on release.
    await dragTilt(page, 90, 0, { release: false });
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    let snap = await snapshot(page);
    expect(snap.gravityX).toBeGreaterThan(0.6);
    expect(snap.gravityX).toBeLessThan(0.9);
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);

    // Drag up lifts gravity toward the top of the tank.
    await dragTilt(page, 0, -90, { release: false });
    await expect.poll(async () => (await snapshot(page)).tiltY).toBeLessThan(-0.85);
    snap = await snapshot(page);
    expect(snap.gravityY).toBeLessThan(0);
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltY)).toBeLessThan(0.05);

    // A real merge updates score, best, biggest axolotl and the over card later.
    await page.evaluate(() => window.__axolotlBlender.freeze(true));
    const merged = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.setTilt(0, 0);
      ab.clearSpawns();
      const floor = ab.world.FLOOR_Y;
      const r = ab.tiers[0].r;
      ab.addAxolotl(0, 150, floor - r);
      ab.addAxolotl(0, 150 + 2 * r, floor - r);
      return ab.step(0.12);
    });
    expect(merged.merges).toBeGreaterThanOrEqual(1);
    expect(merged.score).toBeGreaterThanOrEqual(1);
    expect(merged.maxTier).toBeGreaterThanOrEqual(1);
    expect(merged.bodies.some((b) => b.tier === 1)).toBe(true);
    await expect(page.getByTestId('score')).toHaveText(String(merged.score));
    await expect(page.getByTestId('best')).toHaveText(String(merged.best));
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test('batches arrive on the countdown, update the HUD, and upward tilt can lift axolotls to the lid', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-batches' });
    await hideDebugPanel(page);
    await startPlaying(page);
    await page.evaluate(() => window.__axolotlBlender.freeze(true));

    let snap = await debugStep(page, 0.2);
    expect(snap.batches).toBe(1);
    expect(snap.bodies.length).toBeGreaterThan(0);
    expect(snap.pendingSpawns).toBeGreaterThan(0);
    // Freshly dropped axolotls overhead are still incoming (even if they bump or merge), so no warning yet.
    expect(snap.overfillTimer).toBe(0);
    await expect(page.locator('#danger')).toBeHidden();
    await expect(page.getByTestId('next-name')).toHaveText(snap.nextBatchTimer.toFixed(1) + 's');
    await expect(page.getByTestId('batch-num')).toHaveText('#1');
    await expect(page.locator('#next-card')).toHaveAttribute('aria-label', /next batch in \d+\.\d seconds/i);

    // Advance to just past the scheduled arrival of batch 2.
    snap = await debugStep(page, snap.nextBatchTimer + 0.05);
    expect(snap.batches).toBe(2);
    expect(snap.time).toBeGreaterThan(9.4);
    await expect(page.getByTestId('batch-num')).toHaveText('#2');
    await expect(page.locator('#live')).toContainText('Batch 2 incoming');
    expect(snap.pendingSpawns).toBeGreaterThan(0);

    // Tilting fully up pulls countable axolotls from the floor to the lid and starts the drying timer.
    await page.evaluate(() => window.__axolotlBlender.setTilt(0, -1));
    snap = await debugStep(page, 1.1);
    expect(snap.status).toBe('playing');
    expect(snap.tiltY).toBe(-1);
    expect(snap.gravityY).toBeLessThan(-0.99);
    expect(snap.bodies.some((b) => b.y < 160)).toBe(true);
    expect(snap.overfillTimer).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('real touch drag tilts the tank and releasing springs back to neutral', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-touch' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const cdp = await page.context().newCDPSession(page);
    const box = await page.locator('#game').boundingBox();
    const sx = box.x + box.width * 0.5;
    const sy = box.y + box.height * 0.42;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: sx, y: sy, id: 1, radiusX: 6, radiusY: 6, force: 1 }]
    });
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: sx + 15 * i, y: sy, id: 1, radiusX: 6, radiusY: 6, force: 1 }]
      });
    }
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test('resting thumb in the bottom margin does not tilt; a second pointer cannot hijack an active tilt', async ({ page }) => {
    await openDebug(page, { seed: 'e2e-multitouch' });
    await hideDebugPanel(page);
    await startPlaying(page);

    // Bottom paper margin: press and drag there is ignored.
    const box = await page.locator('#game').boundingBox();
    const margin = await page.evaluate(() => window.AxolotlBlender.render.WORLD_BOTTOM_MARGIN);
    const x = box.x + box.width * 0.5;
    const y = box.y + box.height - Math.max(4, margin / 2);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 80, y, { steps: 4 });
    await waitFrames(page, 3);
    let snap = await snapshot(page);
    expect(Math.abs(snap.tiltX)).toBeLessThan(0.01);
    await page.mouse.up();
    await waitFrames(page, 2);

    // A thumb resting in the margin is ignored and must not consume pointer ownership:
    // a second (non-primary) finger on the playfield can still start tilting.
    const marginPoint = { x, y };
    const playPoint = await worldToClient(page, 224, 430);
    const afterThumb = await page.evaluate(
      ({ marginPoint, playPoint }) => {
        const ab = window.__axolotlBlender;
        const canvas = document.getElementById('game');
        const pe = (type, id, primary, pt, buttons) =>
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: id,
            pointerType: 'touch',
            isPrimary: primary,
            button: 0,
            buttons,
            clientX: pt.x,
            clientY: pt.y
          });
        canvas.dispatchEvent(pe('pointerdown', 21, true, marginPoint, 1));
        canvas.dispatchEvent(pe('pointerdown', 22, false, playPoint, 1));
        canvas.dispatchEvent(pe('pointermove', 22, false, { x: playPoint.x + 80, y: playPoint.y }, 1));
        return ab.snapshot().tiltX;
      },
      { marginPoint, playPoint }
    );
    expect(Math.abs(afterThumb)).toBeLessThan(0.05);
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    await page.evaluate(() => {
      document.getElementById('game').dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 22, pointerType: 'touch', isPrimary: false, clientX: 300, clientY: 430 })
      );
    });
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);

    // Synthetic multi-touch: pointer A owns the tilt; pointer B down/move/up is ignored (first finger hijack attempt).
    const a = await worldToClient(page, 224, 430);
    const b = await worldToClient(page, 360, 430);
    const result = await page.evaluate(
      ({ a, b }) => {
        const ab = window.__axolotlBlender;
        const canvas = document.getElementById('game');
        const pe = (type, id, primary, pt, buttons) =>
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: id,
            pointerType: 'touch',
            isPrimary: primary,
            button: 0,
            buttons,
            clientX: pt.x,
            clientY: pt.y
          });
        canvas.dispatchEvent(pe('pointerdown', 11, true, a, 1));
        canvas.dispatchEvent(pe('pointerdown', 12, false, b, 1));
        canvas.dispatchEvent(pe('pointermove', 12, false, b, 1));
        canvas.dispatchEvent(pe('pointerup', 12, false, b, 0));
        const afterSecond = ab.snapshot().tiltX;
        canvas.dispatchEvent(pe('pointermove', 11, true, { x: a.x + 80, y: a.y }, 1));
        return { afterSecond };
      },
      { a, b }
    );
    expect(Math.abs(result.afterSecond)).toBeLessThan(0.05);
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    // Release pointer A via a real mouse up only if captured; dispatch pointerup on the canvas.
    await page.evaluate(() => {
      const canvas = document.getElementById('game');
      canvas.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: 300, clientY: 430 })
      );
    });
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);
    snap = await snapshot(page);
    expect(snap.status).toBe('playing');
  });

  test('keyboard tilts, ignores auto-repeat, pauses/resumes, traps focus (including Sound), and restores focus after header clicks', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-keys' });
    await hideDebugPanel(page);
    await startPlaying(page);

    // Keyboard input switches on the keyboard-only focus frame and holds tilt while pressed.
    await page.keyboard.down('ArrowRight');
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById('game')).outlineStyle)).toBe('solid');
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    await page.keyboard.up('ArrowRight');
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);

    await page.keyboard.down('ArrowLeft');
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeLessThan(-0.85);
    await page.keyboard.up('ArrowLeft');
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);

    await page.keyboard.down('d');
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    await page.keyboard.up('d');
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);

    await page.keyboard.down('w');
    await expect.poll(async () => (await snapshot(page)).tiltY).toBeLessThan(-0.85);
    await page.keyboard.up('w');
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltY)).toBeLessThan(0.05);

    // Two held direction keys form a normalized diagonal; auto-repeat must not cancel the other key.
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowDown');
    await expect.poll(async () => {
      const s = await snapshot(page);
      return Math.abs(s.tiltX - Math.SQRT1_2) < 0.05 && Math.abs(s.tiltY - Math.SQRT1_2) < 0.05;
    }).toBe(true);
    await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true, cancelable: true }));
    });
    await expect.poll(async () => {
      const s = await snapshot(page);
      return Math.abs(s.tiltX - Math.SQRT1_2) < 0.05 && Math.abs(s.tiltY - Math.SQRT1_2) < 0.05;
    }).toBe(true);
    await page.keyboard.up('ArrowDown');
    await expect.poll(async () => {
      const s = await snapshot(page);
      return s.tiltX > 0.85 && Math.abs(s.tiltY) < 0.05;
    }).toBe(true);
    await page.keyboard.up('ArrowRight');
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);

    // R recenters during play and clears a held tilt key so the tilt does not spring back.
    await page.keyboard.down('ArrowRight');
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    const recenterLive = await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
      return document.getElementById('live').textContent;
    });
    expect(recenterLive).toContain('Tilt recentered');
    await waitFrames(page, 6);
    expect(Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);
    await page.keyboard.up('ArrowRight');

    // Held/repeat events must not machine-gun pause, mute or toggle overlays.
    const repeated = await page.evaluate(() => {
      const before = window.__axolotlBlender.snapshot();
      for (const key of ['p', 'P', 'Escape', 'm', ' ']) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true }));
      }
      const after = window.__axolotlBlender.snapshot();
      return {
        status: after.status,
        overlayHidden: document.getElementById('overlay').hidden,
        muted: document.getElementById('btn-sound').getAttribute('aria-pressed'),
        beforeStatus: before.status
      };
    });
    expect(repeated.status).toBe('playing');
    expect(repeated.beforeStatus).toBe('playing');
    expect(repeated.overlayHidden).toBe(true);
    expect(repeated.muted).toBe('false');

    await page.keyboard.press('p');
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'menu');
    await expect(page.locator('#card-menu')).toBeVisible();
    await expect(page.getByTestId('waterline-legend')).toContainText('Waterline');
    await expect(page.getByTestId('resume')).toBeFocused();
    expect(await page.evaluate(() => document.getElementById('hud').inert && document.getElementById('game').inert)).toBe(true);
    expect((await snapshot(page)).status).toBe('paused');
    const frozenTime = (await snapshot(page)).time;
    await page.waitForTimeout(220);
    expect((await snapshot(page)).time).toBe(frozenTime);

    // Focus cycles Resume -> Start over -> Sound -> Resume. A repeat Tab while a dialog is open
    // must still go through the trap (not native browser traversal).
    const repeatTab = await page.evaluate(() => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', repeat: true, bubbles: true, cancelable: true });
      document.activeElement.dispatchEvent(event);
      return { prevented: event.defaultPrevented, active: document.activeElement && document.activeElement.id };
    });
    expect(repeatTab).toEqual({ prevented: true, active: 'btn-restart' });
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('recenter')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#btn-sound')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('resume')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#btn-sound')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.locator('#overlay')).toBeHidden();
    await expect.poll(async () => (await snapshot(page)).status).toBe('playing');
    expect(await focusId(page)).toBe('game');
    expect(await page.evaluate(() => document.getElementById('hud').inert || document.getElementById('game').inert)).toBe(false);

    // Menu button + Resume work with the mouse, and the pointer focus frame is hidden again.
    await page.locator('#btn-menu').click();
    await expect(page.locator('#card-menu')).toBeVisible();
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'menu');
    await expect(page.locator('#btn-menu')).toBeDisabled();
    await page.getByTestId('resume').click();
    await expect(page.locator('#overlay')).toBeHidden();
    await expect.poll(async () => (await snapshot(page)).status).toBe('playing');
    expect(await focusId(page)).toBe('game');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('game')).outlineStyle)).toBe('none');

    // Keyboard mute works during play; the sound toggle lives in the menu and swaps icons/label.
    await page.keyboard.press('m');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-label', 'Mute sound');
    await expect(page.locator('#sound-label')).toHaveText('Sound off');
    await page.locator('#btn-menu').click();
    await expect(page.locator('#icon-sound-off')).toBeVisible();
    await expect(page.locator('#icon-sound-on')).toBeHidden();
    await page.keyboard.press('m');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#icon-sound-on')).toBeVisible();
    await expect(page.locator('#icon-sound-off')).toBeHidden();
    await expect(page.locator('#sound-label')).toHaveText('Sound on');

    // Assistive-tech .click() (no pointer/key event, detail 0) toggles mute but must NOT move focus.
    await page.locator('#btn-sound').focus();
    await page.locator('#btn-sound').evaluate((el) => el.click());
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    expect(await focusId(page)).toBe('btn-sound');
    await page.locator('#btn-sound').evaluate((el) => el.click());
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    expect(await focusId(page)).toBe('btn-sound');

    // Mouse toggling Sound in the menu keeps focus there; Resume hands focus back for keyboard tilt.
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    expect(await focusId(page)).toBe('btn-sound');
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('resume').click();
    await expect(page.locator('#overlay')).toBeHidden();
    expect(await focusId(page)).toBe('game');
    await page.keyboard.down('ArrowRight');
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    await page.keyboard.up('ArrowRight');
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);

    // Start over from the menu discards the run, so the first tap arms it and the second
    // confirms; it then begins a fresh run and returns focus to the canvas.
    await page.locator('#btn-menu').click();
    await expect(page.locator('#card-menu')).toBeVisible();
    const beforeRestart = await snapshot(page);
    expect((await debugStep(page, 0.4)).time).toBe(beforeRestart.time);
    await page.getByTestId('restart').click();
    await expect(page.locator('#card-menu')).toBeVisible();
    await expect(page.getByTestId('restart')).toHaveText('Tap again to start over');
    const armed = await snapshot(page);
    expect(armed.status).toBe('paused');
    expect(armed.time).toBe(beforeRestart.time);
    // While the dialog is open and the run is paused, debug stepping cannot advance the clock.
    await debugStep(page, 0.4);
    const pausedSnap = await snapshot(page);
    expect(pausedSnap.time).toBe(armed.time);
    await page.getByTestId('restart').click();
    await expect(page.locator('#overlay')).toBeHidden();
    await expect.poll(async () => (await snapshot(page)).status).toBe('playing');
    const fresh = await snapshot(page);
    expect(fresh.score).toBe(0);
    expect(fresh.batches).toBe(1);
    expect(fresh.time).toBeLessThan(1);
    expect(fresh.seed).toBe('e2e-keys');
    expect(beforeRestart.seed).toBe('e2e-keys');
    expect(await focusId(page)).toBe('game');
    expect(errors).toEqual([]);
  });

  test('visibilitychange auto-pauses an active game and freezes the board', async ({ page }) => {
    await openDebug(page, { seed: 'e2e-hidden' });
    await hideDebugPanel(page);
    await startPlaying(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    });
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'menu');
    await expect(page.locator('#card-menu')).toBeVisible();
    const frozen = await snapshot(page);
    expect(frozen.status).toBe('paused');
    await page.waitForTimeout(220);
    expect((await snapshot(page)).time).toBe(frozen.time);
    await page.keyboard.press('Escape');
    await expect(page.locator('#overlay')).toBeHidden();
    await expect.poll(async () => (await snapshot(page)).status).toBe('playing');
  });

  test('game over shows results with batches/time/new best, announces them, traps focus, freezes the board; Play again reuses the seed and best persists', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-over' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const initial = await snapshot(page);
    expect(initial.batches).toBe(1);

    // Freeze the realtime loop and earn exactly one point by merging two cherries.
    const merged = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
      ab.clearSpawns();
      const floor = ab.world.FLOOR_Y;
      const r = ab.tiers[0].r;
      ab.addAxolotl(0, 150, floor - r);
      ab.addAxolotl(0, 150 + 2 * r, floor - r);
      return ab.step(1.2);
    });
    expect(merged.score).toBe(1);
    expect(merged.merges).toBe(1);
    expect(merged.maxTier).toBe(1);
    expect(merged.bodies.some((b) => b.tier === 1)).toBe(true);
    await expect(page.getByTestId('score')).toHaveText('1');
    await expect(page.getByTestId('best')).toHaveText('1');

    const over = await page.evaluate(() => window.__axolotlBlender.forceGameOver());
    const duration = formatClock(over.time);
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'over');
    await expect(page.locator('#card-over')).toBeVisible();
    await expect(page.getByTestId('over-score')).toHaveText('1');
    await expect(page.getByTestId('over-best')).toHaveText('1');
    await expect(page.getByTestId('over-biggest')).toHaveText('Eyed egg');
    await expect(page.getByTestId('over-batches')).toHaveText('1');
    await expect(page.locator('.result-extra')).toContainText('Batches reached');
    await expect(page.getByTestId('over-time')).toHaveText(duration);
    await expect(page.locator('#new-best')).toBeVisible();
    await expect(page.getByTestId('again')).toBeFocused();
    await expect(page.locator('#btn-menu')).toBeDisabled();
    await expect(page.locator('#btn-resume')).toBeHidden();
    await expect(page.locator('#card-over')).toHaveAttribute('aria-describedby', 'over-eyebrow over-summary');
    const summary = `Score 1. Best 1. Batches reached 1 in ${duration}. Biggest axolotl Eyed egg.`;
    await expect(page.locator('#over-summary')).toHaveText(summary);
    await expect(page.locator('#live')).toContainText('Game over. ' + summary);
    expect(await page.evaluate(() => document.getElementById('hud').inert && document.getElementById('game').inert)).toBe(true);

    // Over-dialog focus cycle: Play again -> Sound -> Play again.
    await page.keyboard.press('Tab');
    await expect(page.locator('#btn-over-sound')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('again')).toBeFocused();

    const snapOver = await snapshot(page);
    expect(snapOver.status).toBe('over');
    const overTime = snapOver.time;
    await page.waitForTimeout(240);
    expect((await snapshot(page)).time).toBe(overTime);

    // Play again jumps straight into a fresh run with the same URL seed, keeping the best score.
    await page.getByTestId('again').click();
    await expect(page.locator('#overlay')).toBeHidden();
    await expect.poll(async () => (await snapshot(page)).status).toBe('playing');
    const again = await snapshot(page);
    expect(again.score).toBe(0);
    expect(again.batches).toBe(1);
    expect(again.best).toBe(1);
    expect(again.seed).toBe('e2e-over');
    await expect(page.getByTestId('score')).toHaveText('0');
    await expect(page.getByTestId('best')).toHaveText('1');
    expect(await focusId(page)).toBe('game');
    expect(await page.evaluate(() => document.getElementById('hud').inert || document.getElementById('game').inert)).toBe(false);

    // Reloading restores best from localStorage.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__axolotlBlender);
    await expect(page.getByTestId('best')).toHaveText('1');
    await expect(page.getByTestId('play')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('axolotlblender.best.v1'))).toBe('1');
    expect((await snapshot(page)).best).toBe(1);
    expect(errors).toEqual([]);
  });

  test('best and mute persist under Axolotl Blender keys and unrelated legacy keys are ignored', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      localStorage.setItem('shakeit.best.v1', '4321');
      localStorage.setItem('shakeit.muted.v1', '1');
      localStorage.setItem('fruitjumble.best.v1', '4322');
      localStorage.setItem('fruitjumble.muted.v1', '1');
    });
    await openDebug(page, { seed: 'e2e-storage-keys' });
    await hideDebugPanel(page);
    await expect(page.getByTestId('best')).toHaveText('0');
    await expect(page.locator('#btn-start-sound')).toHaveAttribute('aria-pressed', 'false');
    await startPlaying(page);
    const snap = await addMergingPair(page, 0, 180);
    expect(snap.best).toBe(1);
    await page.locator('#btn-menu').click();
    await expect(page.locator('#card-menu')).toBeVisible();
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    const stored = await page.evaluate(() => ({
      best: localStorage.getItem('axolotlblender.best.v1'),
      muted: localStorage.getItem('axolotlblender.muted.v1'),
      legacyBest: localStorage.getItem('shakeit.best.v1'),
      legacyMuted: localStorage.getItem('shakeit.muted.v1'),
      oldFruitBest: localStorage.getItem('fruitjumble.best.v1'),
      oldFruitMuted: localStorage.getItem('fruitjumble.muted.v1')
    }));
    expect(stored).toEqual({ best: '1', muted: '1', legacyBest: '4321', legacyMuted: '1', oldFruitBest: '4322', oldFruitMuted: '1' });
    expect(errors).toEqual([]);
  });

  test('blocked localStorage never breaks play, results, or Play again', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      const fail = () => {
        throw new Error('storage blocked');
      };
      Storage.prototype.getItem = fail;
      Storage.prototype.setItem = fail;
      Storage.prototype.removeItem = fail;
    });
    await openDebug(page, { seed: 'e2e-nostorage' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const prepared = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.clearSpawns();
      return ab.snapshot();
    });
    expect(prepared.status).toBe('playing');
    const snap = await addMergingPair(page, 0, 180);
    expect(snap.score).toBe(1);
    expect(snap.best).toBe(1);
    await expect(page.getByTestId('best')).toHaveText('1');

    await page.evaluate(() => window.__axolotlBlender.forceGameOver());
    await expect(page.locator('#card-over')).toBeVisible();
    await expect(page.getByTestId('over-score')).toHaveText('1');
    await expect(page.getByTestId('over-best')).toHaveText('1');
    await expect(page.locator('#new-best')).toBeVisible();
    await page.getByTestId('again').click();
    await expect(page.locator('#overlay')).toBeHidden();
    await expect.poll(async () => (await snapshot(page)).status).toBe('playing');
    const again = await snapshot(page);
    expect(again.score).toBe(0);
    expect(again.best).toBe(1);

    // Mute still toggles in-session even when storage writes fail.
    await page.locator('#btn-menu').click();
    await expect(page.locator('#card-menu')).toBeVisible();
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#sound-label')).toHaveText('Sound off');
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#sound-label')).toHaveText('Sound on');
    expect(errors).toEqual([]);
  });

  test('a real overfill tower starts the danger warning and reaches game over after the grace timer', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-danger' });
    await hideDebugPanel(page);
    await startPlaying(page);

    const afterDemo = await page.evaluate(() => window.__axolotlBlender.dangerDemo());
    expect(afterDemo.status).toBe('playing');
    expect(afterDemo.overfullCount).toBe(1);
    expect(afterDemo.overfillTimer).toBeGreaterThan(0.2);

    await expect(page.locator('#danger')).toBeVisible();
    await expect(page.locator('#danger .danger-label')).toHaveText('Back in the water!');
    await expect(page.locator('#alert')).toHaveText('Back in the water! Axolotls are above the waterline.');
    await expect(page.locator('#danger-time')).toHaveText(/^\d\.\ds$/);
    await expect(page.locator('#hint')).toHaveClass(/is-hidden/);

    // Presentation debounce: below the shared 0.1 s threshold the pill stays hidden; at/above it appears.
    const thresholds = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      const pill = document.getElementById('danger');
      ab.freeze(true);
      ab.setOverfill(0.05);
      const below = { hidden: pill.hidden, timer: ab.snapshot().overfillTimer };
      ab.setOverfill(0.1);
      const at = { hidden: pill.hidden };
      ab.setOverfill(0.2);
      ab.setOverfill(0);
      const cleared = { hidden: pill.hidden };
      ab.setOverfill(0.2);
      ab.freeze(false);
      return { below, at, cleared };
    });
    expect(thresholds.below).toEqual({ hidden: true, timer: 0.05 });
    expect(thresholds.at.hidden).toBe(false);
    expect(thresholds.cleared.hidden).toBe(true);

    // The timer is real: the overlay appears only after the remaining grace elapses.
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'over', { timeout: 9000 });
    await expect(page.locator('#card-over')).toBeVisible();
    await expect(page.getByTestId('over-biggest')).toHaveText('Emperor axolotl');
    await expect(page.getByTestId('over-score')).toHaveText('0');
    await expect(page.getByTestId('over-batches')).toHaveText('1');
    await expect(page.locator('#new-best')).toBeHidden();
    await expect(page.locator('#danger')).toBeHidden();
    await expect(page.locator('#alert')).toHaveText('');
    const snap = await snapshot(page);
    expect(snap.status).toBe('over');
    expect(snap.overfillTimer).toBe(5);
    expect(snap.time).toBeGreaterThan(5);
    await expect(page.getByTestId('over-time')).toHaveText(formatClock(snap.time));
    expect(errors).toEqual([]);
  });

  test('sound can be toggled from the start card and game-over card, and announces the change', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-sound-cards' });
    await expect(page.locator('#card-start')).toBeVisible();
    const startSound = page.locator('#btn-start-sound');
    await expect(startSound).toBeVisible();
    await startSound.click();
    await expect(startSound).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btn-over-sound')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#live')).toHaveText('Sound off');
    await startSound.click();
    await expect(startSound).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#live')).toHaveText('Sound on');
    await startSound.click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('play').click();
    await expect(page.locator('#overlay')).toBeHidden();
    await page.evaluate(() => window.__axolotlBlender.forceGameOver());
    await expect(page.locator('#card-over')).toBeVisible();
    const overSound = page.locator('#btn-over-sound');
    await expect(overSound).toBeVisible();
    await expect(overSound).toHaveAttribute('aria-pressed', 'true');
    await overSound.click();
    await expect(overSound).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#btn-start-sound')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#live')).toHaveText('Sound on');
    expect(errors).toEqual([]);
  });

  test('dragging to tilt rolls axolotl across the floor and into a merge', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-roll-merge' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const setup = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.clearBodies();
      const floor = ab.world.FLOOR_Y;
      const r = ab.tiers[0].r;
      const a = ab.addAxolotl(0, 90, floor - r);
      const b = ab.addAxolotl(0, 240, floor - r);
      return { ids: [a.id, b.id], merges: ab.snapshot().merges };
    });
    await dragTilt(page, 90, 0, { release: false });
    await expect.poll(async () => {
      const snap = await snapshot(page);
      const ids = setup.ids;
      const stillThere = snap.bodies.filter((b) => ids.includes(b.id)).length;
      return stillThere < 2 && snap.merges > setup.merges;
    }, { timeout: 5000 }).toBe(true);
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test('device orientation calibrates its neutral hold and tips the tank left/right and up', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
        Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {
          configurable: true,
          value: () => Promise.resolve('granted')
        });
      }
    });
    await openDebug(page, { seed: 'e2e-sensor' });
    await hideDebugPanel(page);
    await startPlaying(page);
    await waitFrames(page, 2);
    const fire = (gamma, beta) =>
      page.evaluate(
        ({ gamma, beta }) => {
          const ev = new Event('deviceorientation');
          Object.defineProperty(ev, 'gamma', { value: gamma });
          Object.defineProperty(ev, 'beta', { value: beta });
          window.dispatchEvent(ev);
        },
        { gamma, beta }
      );
    // First event only calibrates the neutral hold.
    await fire(4, 62);
    await waitFrames(page, 6);
    let snap = await snapshot(page);
    expect(Math.abs(snap.tiltX)).toBeLessThan(0.05);
    expect(Math.abs(snap.tiltY)).toBeLessThan(0.05);
    // Tip right: gamma rises 36° -> full right tilt.
    await fire(40, 62);
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    snap = await snapshot(page);
    expect(snap.gravityX).toBeGreaterThan(0.6);
    // Tip the top edge away: beta drops 32° -> gravity lifts toward the top of the tank.
    await fire(4, 30);
    await expect.poll(async () => (await snapshot(page)).tiltY).toBeLessThan(-0.85);
    snap = await snapshot(page);
    expect(snap.gravityY).toBeLessThan(0);
    // Returning to the calibrated hold levels out again.
    await fire(4, 62);
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltY)).toBeLessThan(0.05);
    await expect(page.locator('#hint-touch')).toHaveText(/Tip your phone to tumble/);

    // R recenters: it re-zeros the hold at the current pose and announces the change.
    await fire(40, 62);
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    const recenterLive = await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
      return document.getElementById('live').textContent;
    });
    expect(recenterLive).toContain('Tilt recentered');
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);
    await waitFrames(page, 4);
    await expect(page.locator('#hint-touch')).toHaveText(/Tip your phone to tumble/);
    // The next orientation event becomes the new neutral baseline at the current pose.
    await fire(40, 62);
    await waitFrames(page, 6);
    snap = await snapshot(page);
    expect(Math.abs(snap.tiltX)).toBeLessThan(0.05);
    await fire(76, 62);
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    // Sensor input expires after ~900 ms without events, avoiding a stuck tilt if events stop.
    await page.waitForTimeout(1000);
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test('a same-step merge does not overwrite the game-over live announcement', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-over-live' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const result = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
      ab.clearSpawns();
      const rim = ab.world.RIM_Y;
      ab.addAxolotl(0, 150, rim - 40);
      ab.addAxolotl(0, 178, rim - 40);
      ab.setOverfill(ab.config.OVERFILL_GRACE - ab.config.FIXED_DT);
      const snap = ab.step(ab.config.FIXED_DT);
      return {
        status: snap.status,
        score: snap.score,
        live: document.getElementById('live').textContent,
        summary: document.getElementById('over-summary').textContent
      };
    });
    expect(result.status).toBe('over');
    expect(result.score).toBe(1);
    expect(result.summary).toContain('Score 1.');
    expect(result.live).toBe('Game over. ' + result.summary);
    expect(result.live).not.toContain('Merged');
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'over');
    await expect(page.locator('#over-summary')).toHaveText(result.summary);
    expect(errors).toEqual([]);
  });

  test('the Next batch card and Space dump the next batch early once the current batch has landed', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-dump' });
    await hideDebugPanel(page);
    await startPlaying(page);
    await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
    });

    // While batch 1 is still dropping, the card shows Landing… and is not actionable.
    let snap = await snapshot(page);
    expect(snap.batches).toBe(1);
    expect(snap.pendingSpawns).toBeGreaterThan(0);
    await expect(page.getByTestId('next-card')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('next-card')).toHaveClass(/is-waiting/);
    await expect(page.getByTestId('next-label')).toHaveText('Landing\u2026');
    await page.getByTestId('next-card').click({ force: true });
    await expect(page.locator('#live')).toContainText('Still landing');
    await expect(page.getByTestId('next-card')).toHaveClass(/is-nudge/);
    snap = await debugStep(page, 0.02);
    expect(snap.batches).toBe(1, 'early dump while spawning is rejected');

    // Once the spawn queue drains, the card switches to Dump early with a chevron; a click dumps batch 2.
    snap = await debugStep(page, 1.0);
    expect(snap.pendingSpawns).toBe(0);
    await expect(page.getByTestId('next-card')).toHaveAttribute('aria-disabled', 'false');
    await expect(page.getByTestId('next-card')).toHaveClass(/is-actionable/);
    await expect(page.getByTestId('next-label')).toHaveText('Dump early');
    await expect(page.locator('#next-card .dump-chevron')).toBeVisible();
    await page.getByTestId('next-card').click();
    snap = await debugStep(page, 0.02);
    expect(snap.batches).toBe(2);
    await expect(page.getByTestId('batch-num')).toHaveText('#2');
    await expect(page.locator('#live')).toContainText('Batch 2 incoming with');
    await expect(page.getByTestId('next-card')).toHaveAttribute('aria-disabled', 'true');

    // Keyboard Space also dumps the next batch early (without needing a mouse click on the card).
    await debugStep(page, 1.0);
    await expect(page.getByTestId('next-label')).toHaveText('Dump early');
    await page.evaluate(() => document.getElementById('game').focus());
    await page.keyboard.press('Space');
    snap = await debugStep(page, 0.02);
    expect(snap.batches).toBe(3);
    await expect(page.getByTestId('batch-num')).toHaveText('#3');

    // Enter also dumps early; once batch 4 lands, the next actionable dump is labelled Start boss.
    await debugStep(page, 1.0);
    await expect(page.getByTestId('next-label')).toHaveText('Dump early');
    await page.evaluate(() => document.getElementById('game').focus());
    await page.keyboard.press('Enter');
    snap = await debugStep(page, 0.02);
    expect(snap.batches).toBe(4);
    await expect(page.getByTestId('batch-num')).toHaveText('#4');
    await debugStep(page, 1.0);
    await expect(page.getByTestId('next-label')).toHaveText('Start boss');
    await page.evaluate(() => document.getElementById('game').focus());
    await page.keyboard.press('Enter');
    snap = await debugStep(page, 0.02);
    expect(snap.batches).toBe(5);
    expect(snap.bossActive).toBe(true);
    await expect(page.getByTestId('next-label')).toHaveText('Boss');
    expect(errors).toEqual([]);
  });

  test('a boss wave announces itself, pauses normal batches, and clearing fuse axolotls awards points and hides the banner', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-boss-clear' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const scheduled = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
      ab.clearSpawns();
      for (let i = 0; i < 4; i++) ab.nextBatch();
      return ab.snapshot();
    });
    expect(scheduled.batches).toBe(5);
    expect(scheduled.bossActive).toBe(true);
    expect(scheduled.bossRound).toBe(1);
    expect(scheduled.bossTotal).toBe(2);
    expect(scheduled.bossRemaining).toBe(2);
    await expect(page.locator('#next-card')).toHaveAttribute('aria-disabled', 'true');

    // Spawn the two real fuse axolotls and verify the banner/HUD/boss art state.
    let snap = await debugStep(page, 0.4);
    await waitFrames(page, 2);
    expect(snap.bodies.filter((b) => b.boss).length).toBe(2);
    expect(snap.batches).toBe(5);
    await expect(page.locator('#boss')).toBeVisible();
    await expect(page.locator('#boss-left')).toHaveText('2');
    await expect(page.locator('#boss-time')).toHaveText(/^\d+\.\ds$/);
    await expect(page.getByTestId('next-label')).toHaveText('Boss');
    await expect(page.getByTestId('batch-num')).toHaveText('2 left');
    await expect(page.locator('#boss .boss-hint')).toHaveText('Bump two fuse axolotls together to burst them!');
    await expect(page.getByTestId('next-card')).toHaveAttribute('aria-label', /Bump two fuse axolotls together to burst them/);
    // Danger and boss pills share the top stack without overlapping when both are live.
    await page.evaluate(() => window.__axolotlBlender.setOverfill(1.2));
    await waitFrames(page, 2);
    await expect(page.locator('#danger')).toBeVisible();
    const stacked = await page.evaluate(() => {
      const boss = document.getElementById('boss').getBoundingClientRect();
      const danger = document.getElementById('danger').getBoundingClientRect();
      return { gap: danger.top - boss.bottom };
    });
    expect(stacked.gap).toBeGreaterThanOrEqual(0);
    await page.evaluate(() => window.__axolotlBlender.setOverfill(0));
    await waitFrames(page, 2);
    await expect(page.locator('#danger')).toBeHidden();
    const timerBefore = snap.bossTimer;
    snap = await debugStep(page, 1.0);
    expect(snap.batches).toBe(5, 'no normal batch arrives while the boss wave is active');
    expect(snap.bossTimer).toBeLessThan(timerBefore);

    // Clear the spawned fuse axolotls bodies while the wave stays active, then test 10s/5s milestones.
    await page.evaluate(() => window.__axolotlBlender.clearBodies());
    snap = await debugStep(page, 10.4);
    expect(snap.status).toBe('playing');
    expect(snap.bossTimer).toBeLessThanOrEqual(10);
    await expect(page.locator('#live')).toContainText('10 seconds left');
    // Pausing and resuming does not re-announce an already-heard milestone.
    await page.locator('#btn-menu').click();
    await expect(page.locator('#card-menu')).toBeVisible();
    await page.evaluate(() => {
      document.getElementById('live').textContent = '';
    });
    await page.getByTestId('resume').click();
    await waitFrames(page, 2);
    await expect(page.locator('#live')).not.toContainText('10 seconds left');
    snap = await debugStep(page, 4.8);
    expect(snap.bossTimer).toBeLessThanOrEqual(5);
    await expect(page.locator('#live')).toContainText('5 seconds left');

    // A controlled touching fuse pair annihilates, clears the wave, awards 75 total and restores HUD.
    await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      const floor = ab.world.FLOOR_Y;
      const r = ab.tiers[ab.config.BOSS_TIER].r;
      ab.addBossAxolotl(180, floor - r);
      ab.addBossAxolotl(180 + 2 * r, floor - r);
    });
    snap = await debugStep(page, 0.02);
    await waitFrames(page, 2);
    expect(snap.bossActive).toBe(false);
    expect(snap.bossRemaining).toBe(0);
    expect(snap.score).toBe(75);
    expect(snap.merges).toBe(0);
    expect(snap.bodies.filter((b) => b.boss).length).toBe(0);
    await expect(page.locator('#boss')).toBeHidden();
    await expect(page.getByTestId('next-label')).toHaveText('Dump early');
    await expect(page.getByTestId('batch-num')).toHaveText('#5');
    const liveAfterClear = await page.locator('#live').textContent();
    expect(liveAfterClear).toContain('Fuse axolotl burst. Plus 25. Score 25.');
    expect(liveAfterClear).toContain('Boss wave 1 cleared! Plus 50. Score 75.');
    expect(liveAfterClear.indexOf('Fuse axolotl burst')).toBeLessThan(liveAfterClear.indexOf('Boss wave 1 cleared'));
    await expect(page.getByTestId('next-card')).toHaveAttribute('aria-disabled', 'false');
    expect(snap.nextBatchTimer).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  });

  test('a boss wave that times out ends the run with a Boss wave failed results card', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-boss-fail' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const scheduled = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
      ab.clearSpawns();
      for (let i = 0; i < 4; i++) ab.nextBatch();
      ab.clearSpawns(); // leave the two fuse axolotls unspawned; the countdown still runs out
      return ab.snapshot();
    });
    expect(scheduled.bossActive).toBe(true);
    const snap = await debugStep(page, scheduled.bossTimeLimit + 0.2);
    await waitFrames(page, 2);
    expect(snap.status).toBe('over');
    expect(snap.overReason).toBe('boss');
    expect(snap.bossTimer).toBe(0);
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'over');
    await expect(page.locator('#card-over')).toBeVisible();
    await expect(page.locator('#over-eyebrow')).toHaveText('Boss wave failed!');
    await expect(page.locator('#live')).toContainText('Boss wave failed. Game over.');
    await expect(page.locator('#over-summary')).toContainText('Boss wave failed. Score 0.');
    await expect(page.locator('.result-extra')).toContainText('Batches reached');
    await expect(page.locator('#card-over')).toHaveAttribute('aria-describedby', 'over-eyebrow over-summary');
    await expect(page.locator('#boss')).toBeHidden();
    await expect(page.locator('#danger')).toBeHidden();
    await expect(page.getByTestId('over-batches')).toHaveText('5');
    expect(errors).toEqual([]);
  });

  test('overfill during a boss wave keeps the Too dry! results and does not label it a boss failure', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-boss-overfill' });
    await hideDebugPanel(page);
    await startPlaying(page);
    await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
      ab.clearSpawns();
      for (let i = 0; i < 4; i++) ab.nextBatch();
    });
    let snap = await debugStep(page, 0.4);
    expect(snap.bossActive).toBe(true);
    expect(snap.bodies.filter((b) => b.boss).length).toBe(2);
    snap = await page.evaluate(() => window.__axolotlBlender.forceGameOver());
    await waitFrames(page, 2);
    expect(snap.status).toBe('over');
    expect(snap.overReason).toBe('overfill');
    expect(snap.bossActive).toBe(true);
    await expect(page.locator('#overlay')).toHaveAttribute('data-screen', 'over');
    await expect(page.locator('#over-eyebrow')).toHaveText('Too dry!');
    await expect(page.locator('#over-summary')).not.toContainText('Boss wave failed');
    await expect(page.locator('#live')).not.toContainText('Boss wave failed');
    await expect(page.getByTestId('next-label')).toHaveText('Next batch');
    await expect(page.getByTestId('batch-num')).toHaveText('#5');
    await expect(page.getByTestId('next-card')).toHaveAttribute('aria-label', 'Next batch');
    await expect(page.locator('#boss')).toBeHidden();
    await expect(page.locator('#danger')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('denied motion permission silently falls back to drag tilt and shows the drag hint', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(() => {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
        Object.defineProperty(DeviceOrientationEvent, 'requestPermission', {
          configurable: true,
          value: () => Promise.resolve('denied')
        });
      }
    });
    await openDebug(page, { seed: 'e2e-sensor-denied' });
    await hideDebugPanel(page);
    await startPlaying(page);
    await expect(page.locator('#hint-touch')).toHaveText('Drag to tilt the tank');
    await dragTilt(page, 90, 0, { release: false });
    await expect.poll(async () => (await snapshot(page)).tiltX).toBeGreaterThan(0.85);
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await snapshot(page)).tiltX)).toBeLessThan(0.05);
    expect((await snapshot(page)).status).toBe('playing');
    expect(errors).toEqual([]);
  });
});

test.describe('articulated axolotls', () => {
  test('head, gills, body links, jointed arms, legs and tail lag and swing like a ragdoll while tumbling, then settle at rest', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-ragdoll' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const body = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.setTilt(0, 0);
      ab.clearSpawns();
      ab.freeze(false);
      // Drop a pink axolotl spinning fast so every limb trails behind the body rotation.
      return ab.addAxolotl(3, 224, 330, { spin: 11, vy: -260, vx: 90 });
    });
    // Sample the whole tumble for ~1.4 s and record the peak lag of every chain separately, so
    // a regression that stiffens just the arms (or just the head, gills, legs or tail) cannot be
    // masked by another appendage still swinging.
    const peak = await page.evaluate(
      (id) =>
        new Promise((resolve) => {
          const ab = window.__axolotlBlender;
          const wrap = (a) => {
            let x = a % (Math.PI * 2);
            if (x > Math.PI) x -= Math.PI * 2;
            else if (x <= -Math.PI) x += Math.PI * 2;
            return x;
          };
          const maxLag = (angles, rest, b) => Math.max(...angles.map((a, i) => Math.abs(wrap(a - (b.angle + rest[i])))));
          const bend = (joints, rest, a, b) => Math.abs(wrap(wrap(joints[b] - joints[a]) - wrap(rest[b] - rest[a])));
          const out = { head: 0, gills: 0, body: 0, spineBend: 0, arms: 0, legs: 0, tail: 0, elbow: 0, knee: 0, tailBend: 0 };
          const t0 = performance.now();
          const loop = () => {
            const s = ab.snapshot();
            const b = s.bodies.find((x) => x.id === id);
            const p = ab.ragdoll().find((x) => x.id === id);
            if (b && p) {
              out.head = Math.max(out.head, Math.abs(wrap(p.head - (b.angle + p.restHead))));
              out.gills = Math.max(out.gills, maxLag(p.gills, p.restGills, b));
              out.body = Math.max(out.body, maxLag(p.body, p.restBody, b));
              out.spineBend = Math.max(
                out.spineBend,
                bend(p.body, p.restBody, 0, 1),
                bend(p.body, p.restBody, 1, 2)
              );
              out.arms = Math.max(out.arms, maxLag(p.arms, p.restArms, b));
              out.legs = Math.max(out.legs, maxLag(p.legs, p.restLegs, b));
              out.tail = Math.max(out.tail, maxLag(p.tail, p.restTail, b));
              out.elbow = Math.max(out.elbow, bend(p.arms, p.restArms, 0, 1), bend(p.arms, p.restArms, 2, 3));
              out.knee = Math.max(out.knee, bend(p.legs, p.restLegs, 0, 1), bend(p.legs, p.restLegs, 2, 3));
              out.tailBend = Math.max(
                out.tailBend,
                bend(p.tail, p.restTail, 0, 1),
                bend(p.tail, p.restTail, 1, 2),
                bend(p.tail, p.restTail, 2, 3)
              );
            }
            if (performance.now() - t0 > 1500) resolve(out);
            else requestAnimationFrame(loop);
          };
          // Hard timeout guard in case frames are throttled so the test fails on its thresholds
          // rather than hanging; resolving twice is harmless.
          setTimeout(() => resolve(out), 3000);
          requestAnimationFrame(loop);
        }),
      body.id
    );
    expect(peak.head, 'head lags on its neck joint').toBeGreaterThan(0.15);
    expect(peak.gills, 'gills lag').toBeGreaterThan(0.3);
    expect(peak.body, 'body links lag').toBeGreaterThan(0.2);
    expect(peak.spineBend, 'body links bend relative to each other').toBeGreaterThan(0.05);
    expect(peak.arms, 'arms lag').toBeGreaterThan(0.4);
    expect(peak.legs, 'legs lag').toBeGreaterThan(0.4);
    expect(peak.tail, 'tail lags').toBeGreaterThan(0.4);
    expect(peak.elbow, 'elbows bend relative to the upper arms').toBeGreaterThan(0.1);
    expect(peak.knee, 'knees bend relative to the thighs').toBeGreaterThan(0.1);
    expect(peak.tailBend, 'tail links bend relative to each other').toBeGreaterThan(0.1);
    // Joint limits keep the spine and tail from folding into knots while still allowing flop.
    expect(peak.spineBend, 'spine bend stays within joint limits').toBeLessThan(0.72);
    expect(peak.tailBend, 'tail bend stays within joint limits').toBeLessThan(0.72);
    expect(peak.elbow, 'elbow bend stays within joint limits').toBeLessThan(0.95);
    expect(peak.knee, 'knee bend stays within joint limits').toBeLessThan(0.95);

    // Let the body drop, roll and come to rest on the sand. The limbs must actually stop moving
    // (a stable 350 ms window with tiny frame-to-frame change), not merely swing through rest.
    const settled = await page.evaluate(
      (id) =>
        new Promise((resolve) => {
          const ab = window.__axolotlBlender;
          const wrap = (a) => {
            let x = a % (Math.PI * 2);
            if (x > Math.PI) x -= Math.PI * 2;
            else if (x <= -Math.PI) x += Math.PI * 2;
            return x;
          };
          const t0 = performance.now();
          let prev = null;
          let prevTime = 0;
          let stableSince = 0;
          const loop = () => {
            const s = ab.snapshot();
            const b = s.bodies.find((x) => x.id === id);
            const p = ab.ragdoll().find((x) => x.id === id);
            const now = performance.now();
            if (b && p) {
              const flat = [p.head, ...p.gills, ...p.body, ...p.arms, ...p.legs, ...p.tail];
              if (prev) {
                let delta = 0;
                for (let i = 0; i < flat.length; i++) delta = Math.max(delta, Math.abs(wrap(flat[i] - prev[i])));
                // Compare angular speed rather than per-frame delta so the settle window behaves
                // the same at 30 fps and 60 fps.
                const dt = Math.max(1 / 240, (now - prevTime) / 1000);
                if (delta / dt < 0.9) {
                  if (!stableSince) stableSince = now;
                } else {
                  stableSince = 0;
                }
                if (stableSince && now - stableSince >= 350) {
                  const lag = (angles, rest) => Math.max(...angles.map((a, i) => Math.abs(wrap(a - (b.angle + rest[i])))));
                  resolve({
                    timeout: false,
                    droop: Math.max(
                      lag(p.gills, p.restGills),
                      lag(p.body, p.restBody),
                      lag(p.arms, p.restArms),
                      lag(p.legs, p.restLegs),
                      lag(p.tail, p.restTail)
                    ),
                    ms: Math.round(now - t0)
                  });
                  return;
                }
              }
              prev = flat;
              prevTime = now;
            }
            if (now - t0 > 12000) {
              resolve({ timeout: true, droop: 99, ms: Math.round(now - t0) });
              return;
            }
            requestAnimationFrame(loop);
          };
          requestAnimationFrame(loop);
        }),
      body.id
    );
    expect(settled.timeout, `limbs settle within 12 s (took ${settled.ms} ms)`).toBe(false);
    expect(settled.droop, 'settled gills, legs and tail hang in a relaxed droop').toBeGreaterThan(0.1);
    expect(settled.droop, 'settled droop stays bounded instead of folding flat').toBeLessThan(2.0);

    // A fresh merge gives the newborn its own resting pose rather than inheriting stale limbs.
    const merged = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.clearBodies();
      const floor = ab.world.FLOOR_Y;
      const r = ab.tiers[3].r;
      ab.addAxolotl(3, 170, floor - r);
      ab.addAxolotl(3, 170 + 2 * r, floor - r);
      const snap = ab.step(1.2);
      return { bodies: snap.bodies };
    });
    expect(merged.bodies.length).toBe(1);
    expect(merged.bodies[0].tier).toBe(4);
    await waitFrames(page, 2);
    const newbornInfo = await page.evaluate((id) => {
      const ab = window.__axolotlBlender;
      const body = ab.snapshot().bodies.find((x) => x.id === id);
      const pose = ab.ragdoll().find((p) => p.id === id);
      return { body, pose };
    }, merged.bodies[0].id);
    const newborn = newbornInfo.pose;
    expect(newborn).toBeTruthy();
    expect(newborn.tier).toBe(4);
    // A merged newborn starts at its rest pose rather than inheriting stale limbs.
    const wrapRest = (a) => {
      let x = a % (Math.PI * 2);
      if (x > Math.PI) x -= Math.PI * 2;
      else if (x <= -Math.PI) x += Math.PI * 2;
      return x;
    };
    const restDelta = (angles, rest) =>
      Math.max(...angles.map((a, i) => Math.abs(wrapRest(a - (newbornInfo.body.angle + rest[i])))));
    expect(restDelta(newborn.gills, newborn.restGills)).toBeLessThan(0.05);
    expect(restDelta(newborn.body, newborn.restBody)).toBeLessThan(0.05);
    expect(restDelta(newborn.arms, newborn.restArms)).toBeLessThan(0.05);
    expect(restDelta(newborn.legs, newborn.restLegs)).toBeLessThan(0.05);
    expect(restDelta(newborn.tail, newborn.restTail)).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test('segmented lizard rigs have a jointed head, body links, arms, legs and tail; pose pruning, reduced-motion toggle and new-game reset', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-ragdoll-rigs' });
    await hideDebugPanel(page);
    await startPlaying(page);
    const ids = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
      ab.clearBodies();
      const out = {};
      for (let tier = 2; tier < ab.tiers.length; tier++) {
        const k = tier - 2;
        out[ab.tiers[tier].id] = ab.addAxolotl(tier, 78 + (k % 4) * 88, 240 + Math.floor(k / 4) * 95).id;
      }
      out.boss = ab.addBossAxolotl(224, 540).id;
      return out;
    });
    await waitFrames(page, 3);
    const rigs = await page.evaluate(() => window.__axolotlBlender.ragdoll());
    const byId = (id) => rigs.find((p) => p.id === id);
    const wrapRest = (a) => {
      let x = a % (Math.PI * 2);
      if (x > Math.PI) x -= Math.PI * 2;
      else if (x <= -Math.PI) x += Math.PI * 2;
      return x;
    };
    // Golden and Wild are drawn in profile, so they have a single fan of three gills; the fuse
    // axolotl, hatchling and upright morphs fan six. Every rig has a neck joint, two 2-joint
    // arms, two 2-joint legs and a 4-link tail.
    expect(byId(ids.golden)).toBeTruthy();
    expect(byId(ids.wild)).toBeTruthy();
    expect(byId(ids.boss).boss).toBe(true);
    for (const [name, id] of Object.entries(ids)) {
      const p = byId(id);
      const profiled = name === 'golden' || name === 'wild';
      expect(p.gills.length, `${name} gill count`).toBe(profiled ? 3 : 6);
      expect(typeof p.head).toBe('number');
      expect(p.restHead).toBeCloseTo(-Math.PI / 2, 3);
      expect(p.body.length).toBe(3);
      expect(p.arms.length).toBe(4);
      expect(p.legs.length).toBe(4);
      expect(p.tail.length).toBe(4);
      expect(p.restGills.length).toBe(p.gills.length);
      expect(p.restBody.length).toBe(3);
      expect(p.restArms.length).toBe(4);
      expect(p.restLegs.length).toBe(4);
      expect(p.restTail.length).toBe(4);
      // The rest spine is a gentle lizard curve, never folded back into a ball/zigzag: adjacent
      // body-link bends stay under ~40 degrees. Elbows, knees and tail links are bent at rest
      // rather than straight rigid sticks.
      if (name !== 'hatchling') {
        for (let i = 1; i < p.restBody.length; i++) {
          const bend = Math.abs(wrapRest(p.restBody[i] - p.restBody[i - 1]));
          expect(bend, `${name} rest spine bend ${i} stays gentle`).toBeLessThan(0.7);
        }
      }
      expect(p.restArms[1]).not.toBe(p.restArms[0]);
      expect(p.restLegs[1]).not.toBe(p.restLegs[0]);
      expect(p.restTail[1]).not.toBe(p.restTail[0]);
    }

    // Removing bodies prunes their ragdoll poses on the next render.
    await page.evaluate(() => window.__axolotlBlender.clearBodies());
    await waitFrames(page, 3);
    expect(await page.evaluate(() => window.__axolotlBlender.ragdoll())).toEqual([]);
    await page.evaluate(() => window.__axolotlBlender.addAxolotl(3, 200, 300));
    await waitFrames(page, 3);
    expect((await page.evaluate(() => window.__axolotlBlender.ragdoll())).length).toBe(1);

    // Toggling reduced motion mid-run clears live poses and stops simulating...
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await waitFrames(page, 3);
    expect(await page.evaluate(() => window.__axolotlBlender.ragdoll())).toEqual([]);
    // ...and switching back resumes with fresh poses.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await waitFrames(page, 3);
    expect((await page.evaluate(() => window.__axolotlBlender.ragdoll())).length).toBe(1);

    // A new game resets ragdoll state.
    await page.evaluate(() => window.__axolotlBlender.newGame('e2e-ragdoll-reset'));
    await waitFrames(page, 3);
    expect(await page.evaluate(() => window.__axolotlBlender.ragdoll())).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('reduced motion draws axolotls in their rest pose without ragdoll simulation', async ({ page }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDebug(page, { seed: 'e2e-ragdoll-reduced' });
    await hideDebugPanel(page);
    await startPlaying(page);
    await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.setTilt(0, 0);
      ab.clearBodies();
      ab.freeze(false);
      ab.addAxolotl(3, 224, 360, { spin: 10, vy: -240 });
    });
    await waitFrames(page, 12);
    expect(await page.evaluate(() => window.__axolotlBlender.snapshot().bodies.length)).toBe(1);
    expect(await page.evaluate(() => window.__axolotlBlender.ragdoll())).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('reduced motion preference', () => {
  test.use({ reducedMotion: 'reduce' });

  test('game still merges and suppresses particles/shake with reduced motion enabled', async ({ page }) => {
    const errors = watchErrors(page);
    await openDebug(page, { seed: 'e2e-reduced' });
    await hideDebugPanel(page);
    expect(await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await startPlaying(page);
    const result = await page.evaluate(() => {
      const ab = window.__axolotlBlender;
      ab.freeze(true);
      ab.setTilt(0, 0);
      const floor = ab.world.FLOOR_Y;
      const r = ab.tiers[0].r;
      ab.addAxolotl(0, 150, floor - r);
      ab.addAxolotl(0, 150 + 2 * r, floor - r);
      // 0.04 s is below the debug clear threshold, so the merge's cosmetic FX remain inspectable.
      const snap = ab.step(0.04);
      return { status: snap.status, score: snap.score, merges: snap.merges, fx: snap.fx };
    });
    expect(result.status).toBe('playing');
    expect(result.score).toBe(1);
    expect(result.merges).toBe(1);
    expect(result.fx.reducedMotion).toBe(true);
    expect(result.fx.particles).toBe(0);
    expect(result.fx.shaking).toBe(false);
    expect(result.fx.rings).toBeGreaterThan(0);
    expect(result.fx.texts).toBeGreaterThan(0);
    expect(result.fx.pops).toBe(0);
    await expect(page.getByTestId('score')).toHaveText('1');
    await waitFrames(page, 2);
    expect(errors).toEqual([]);
  });
});
