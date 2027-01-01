// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tools of the viewer on phones and tablets (src/ui/mobile/tools.ts), and the details of what is tapped
// (src/ui/mobile/details.ts), worked with a finger on the office sample: node tests/mobile_tools.mjs
//
//   Views      every view of the project but its schedules, by kind; a tap shows one, and a drawing fills the screen
//   Layers     what the view shows, by trade and class, hidden and shown again; it stays hidden in the next view
//   ahead      in a section and an elevation Layers, Zoom and a double tap know what is seen beyond the line too
//   Cut        along the height (at a storey, or anywhere), the length and the width, each from both ends and all at once;
//              the slice that is left is moved along; Whole, or another view, shows all of it again
//   Measure    two taps catch on corners and give the true length, in 3D and in a plan
//   Walk       the pad walks, a finger looks round, a storey is gone to, and the camera is put back afterwards
//   a part     in a view clipped to one storey, that storey fills the screen, and Layers, Cut and Walk know only it
//   details    what a tap picks, its figures and all its values as plain text; Hide, Isolate and Zoom. A double tap zooms,
//              also where the sheet of the first of its taps has come up under the finger
// Nothing of it changes the project, which is the same to the letter afterwards.
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pageCoverage, skip } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const is = (got, want, m) => {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  ok(a === b, `${m} (${a}${a === b ? '' : `, not ${b}`})`);
};

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); });
});
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());

const size = { width: 390, height: 844 };
const context = await browser.newContext({ viewport: size, screen: size, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
await context.route((url) => !url.href.startsWith(base), (route) => route.abort());
await context.addInitScript(() => { localStorage.setItem('opencube.prefs', JSON.stringify({ mobileTold: true })); });
const page = await context.newPage();
const wrong = [];
page.on('pageerror', (e) => wrong.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
const finger = await context.newCDPSession(page);

/** The view has drawn what it was last asked to. */
const drawn = () => page.evaluate(async () => {
  const v = window.opencubeApp.ui.activeView, frame = () => new Promise((r) => requestAnimationFrame(r));
  await frame();
  for (let i = 0; i < 200 && v.frame; i++) await frame();
  await frame();
});
/** Does what taps the page, and waits until the page has heard of it (`type`): a busy computer may tell it only afterwards. */
const heard = async (type, act) => {
  await page.evaluate((t) => { window.heard = false; window.addEventListener(t, () => { window.heard = true; }, { capture: true, once: true }); }, type);
  await act();
  await page.waitForFunction(() => window.heard, null, { timeout: 10000 });
};
const press = async (sel) => { await heard('click', () => page.locator(sel).first().tap()); await drawn(); };
const tool = (id) => press(`.mv-t[data-tool="${id}"]`);
/** A tap on the view, clear of the last one (two at one spot are a double tap). */
const tap = async (x, y) => { await page.waitForTimeout(420); await heard('pointerup', () => page.touchscreen.tap(x, y)); await drawn(); };
/** A finger put down at one point and drawn to another, held there for a while. */
const draw = async (from, to, hold = 0) => {
  const at = (p) => [{ x: p[0], y: p[1] }];
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  for (let i = 1; i <= 6; i++) {
    await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from.map((a, k) => a + ((to[k] - a) * i) / 6)) });
  }
  await page.waitForTimeout(hold);
  const held = await page.evaluate(() => {
    const w = window.opencubeApp.ui.activeView.walk;
    return w && { pos: w.walker.pos.toArray(), stick: w.stick };
  });
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await drawn();
  return held;
};
const texts = (sel) => page.$$eval(sel, (els) => els.map((e) => e.textContent.trim().replace(/\s+/g, ' ')));
const middle = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const state = () => page.evaluate(() => { const { doc } = window.opencubeApp; return `${doc.epoch}|${JSON.stringify(doc.toJSON())}`; });
const showing = () => page.evaluate(() => {
  const { ui } = window.opencubeApp, v = ui.activeView;
  return { kind: v.kind, name: v.view.name, open: ui.controllers.size };
});
/** A point of the view with nothing of the model under it, or with an element of this class (CSS pixels). */
const spot = (cat = null) => page.evaluate((c) => {
  const { doc, ui } = window.opencubeApp;
  for (let y = 130; y < 700; y += 8) for (let x = 16; x < 380; x += 8) {
    const all = [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].map(([dx, dy]) => ui.activeView.candidatesAt(x + dx, y + dy)[0]?.id);
    if (c ? all.every((id) => id && id === all[0]) && doc.el(all[0]).cat === c : all.every((id) => !id)) return [x, y];
  }
  return null;
}, cat);
const look = (name) => heard('click', () => page.locator('.mv-view', { hasText: name }).first().tap()).then(drawn);

try {
  await page.goto(`${base}/index.html?viewer`);
  await page.waitForSelector('body.started', { timeout: 60000 });
  await page.locator('#mv button').filter({ hasText: /^Office/ }).first().tap();
  await page.waitForFunction(() => window.opencubeApp?.ui?.activeView?.cam && document.querySelector('.mv-stage'), null, { timeout: 60000 });
  await page.waitForTimeout(400);
  await drawn();
  // (a value of a file that someone else made, which must stay text)
  const BAD = '<img src=x onerror="window.hurt=1">';
  await page.evaluate((bad) => { for (const e of window.opencubeApp.doc.elements()) if (e.cat === 'floor') e.comments = bad; }, BAD);
  const before = await state();
  is(await texts('.mv-t'), ['Views', 'Layers', 'Cut', 'Measure', 'Walk'], 'a 3D view has the five tools');

  // ---------------------------------------------------------------- details
  {
    const roof = await spot('floor'); // (the green roof, the highest of the floors)
    const at = await page.evaluate(async ([x, y]) => {
      const app = window.opencubeApp, { fmtArea } = await import('/src/core/units.js'), { catLabel } = await import('/src/model/categories.js');
      const { id } = app.ui.activeView.candidatesAt(x, y)[0], t = app.doc.type(app.doc.el(id).typeId);
      return { id, area: fmtArea(app.regen.get(id).area), label: catLabel('floor', false), type: t.name, layer: app.doc.mat(t.layers[0].mat).name };
    }, roof);
    await tap(...roof);
    is(await page.evaluate(() => [...window.opencubeApp.selection]), [at.id], 'a tap selects what is under it');
    is([await texts('.mv-details h2'), await texts('.mv-details .mv-title p')], [[at.label], [at.type]], 'and a sheet says what it is, and its type');
    ok((await texts('.mv-figs div')).includes(`Area${at.area}`), `with its area among its figures (${(await texts('.mv-figs div')).join(', ')})`);
    ok(!(await page.locator('.mv-all').isVisible()), 'the rest waits');
    await press('.mv-more');
    const all = (await texts('.mv-all')).join(' ');
    const open = await page.locator('.mv-all').isVisible();
    ok(open && all.includes(at.layer) && all.includes('Build-up'), `All details says what it is made of too (${at.layer})`);
    const hurt = await page.evaluate(() => !!window.hurt) || await page.locator('.mv-all img').count() > 0;
    ok(all.includes(BAD) && !hurt, 'a value that is written as markup is shown as it is written');
    is(await page.$$eval('.mv-details input, .mv-details select, .mv-details textarea', (e) => e.length), 0, 'there is nothing to fill in');
    await press('.mv-more');
    // Isolate, Show all, Zoom, Hide
    const shown = () => page.evaluate(() => [...window.opencubeApp.scene3d.objs.values()].filter((o) => o.group.visible).length);
    const whole = await shown();
    await press('.mv-acts .mv-b:nth-child(2)');
    is([await shown(), (await texts('.mv-hid'))[0]], [1, 'IsolatedShow all'], 'Isolate leaves only that, and says so over the view');
    const sizes = () => page.evaluate((id) => {
      const v = window.opencubeApp.ui.activeView, g = window.opencubeApp.regen.get(id).bbox;
      const xs = [[g.minX, g.minY], [g.maxX, g.maxY], [g.minX, g.maxY], [g.maxX, g.minY]].map((p) => v.project([...p, 7200], v.camera())[0]);
      return Math.max(...xs) - Math.min(...xs);
    }, at.id);
    const was = await sizes();
    await press('.mv-acts .mv-b:nth-child(3)');
    ok(await sizes() > was * 1.05, `Zoom fills what the sheet leaves of the screen with it (${Math.round(was)} to ${Math.round(await sizes())} px)`);
    await press('.mv-acts .mv-b:nth-child(2)');
    is([await shown(), await page.locator('.mv-hid').count()], [whole, 0], 'the same button shows the rest again');
    await press('.mv-acts .mv-b:nth-child(1)');
    await page.waitForFunction((id) => !window.opencubeApp.scene3d.objs.get(id)?.group.visible, at.id, { timeout: 5000 }).catch(() => {}); // (what is asked next says)
    const gone = await page.evaluate((id) => window.opencubeApp.scene3d.objs.get(id)?.group.visible || false, at.id);
    const said = [gone, await page.locator('.mv-details').count(), await texts('.mv-hid span:nth-child(2)')];
    is(said, [false, 0, ['1 element hidden']], 'Hide takes it away, with its sheet');
    await press('.mv-hid');
    is(await shown(), whole, 'and the button over the view brings it back');
    // (what is in a wall goes with it, both ways)
    const parts = await page.evaluate(async () => {
      const { doc, regen } = window.opencubeApp, { hideElement, isolateElement } = await import('/src/ui/mobile/hidden.js');
      const wall = [...doc.elements()].find((e) => e.cat === 'wall' && regen.hostedOf(e.id).length > 1).id;
      isolateElement(wall);
      window.wall = () => hideElement(wall);
      return regen.hostedOf(wall).length + 1;
    });
    await drawn();
    const alone = await shown();
    await page.evaluate(() => window.wall());
    await drawn();
    ok(alone > 1 && alone <= parts && await shown() === whole - alone, `a wall shown by itself has its windows (${alone}), and hidden then, all but those are there (${await shown()} of ${whole})`);
    await press('.mv-hid');
    const sky = await spot(), wall = await spot('wall');
    await tap(...roof);
    // (two taps of which the first only closed the list of tools: it picked nothing, so the second is for what is under it)
    const near = await page.evaluate(async ([x, y]) => {
      const v = window.opencubeApp.ui.activeView, was = { target: v.target.toArray(), pos: v.camPos.toArray(), size: v.size }, { id } = v.candidatesAt(x, y)[0];
      (await import('/src/ui/mobile/details.js')).zoomTo(x, y, performance.now() + 1000);
      const got = v.size;
      (await import('/src/ui/mobile/sight.js')).fit(v, [id]);
      const want = v.size;
      v.restoreCam(was);
      v.saveCamera();
      v.schedule(true);
      return [got, want, was.size].map((n) => Math.round(n * 1000));
    }, wall);
    ok(near[0] === near[1] && near[0] !== near[2], `a double tap away from the thing whose details are open zooms to what is there (${near.join(', ')} mm)`);
    await drawn();
    await tap(...sky);
    const after = await page.evaluate(() => [window.opencubeApp.selection.size, !!document.querySelector('.mv-details')]);
    is(after, [0, false], 'a tap beside the model closes the sheet and lets go');
    // held sideways the sheet comes up at the side, over a part of the model: two taps there are for the model
    const stood = await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return { target: v.target.toArray(), pos: v.camPos.toArray(), size: v.size }; });
    await page.setViewportSize({ width: size.height, height: size.width });
    await page.waitForTimeout(420);
    await drawn();
    const [x, y, id] = await page.evaluate(() => {
      const { doc, ui } = window.opencubeApp;
      for (let y1 = 170; y1 < 250; y1 += 4) for (let x1 = 600; x1 > 460; x1 -= 4) {
        const e = ui.activeView.candidatesAt(x1, y1)[0]?.id;
        if (['wall', 'window', 'door', 'column'].includes(doc.el(e)?.cat)) return [x1, y1, e];
      }
      return [];
    });
    const wide = await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return { target: v.target.toArray(), pos: v.camPos.toArray(), size: v.size }; });
    for (const [taps, gap, busy, before] of [[2, 50, 0], [2, 50, 400], [3, 120, 0], [3, 120, 400], [3, 200, 0], [3, 120, 0, true]]) {
      // (a heavy model keeps a phone busy with every picture: it hears of the second tap when the sheet has been there for
      // a while, and of the click that ends it when the third is down already)
      await page.evaluate((c) => { const v = window.opencubeApp.ui.activeView; v.restoreCam(c); v.schedule(true); }, wide);
      await page.waitForTimeout(420);
      await drawn();
      await page.evaluate((ms) => {
        const v = window.opencubeApp.ui.activeView, real = Object.getPrototypeOf(v).render;
        v.render = function (...given) { const r = real.apply(this, given); for (const t = performance.now(); performance.now() - t < ms;) { /* busy */ } return r; };
      }, busy);
      // (or the sheet is not where it will be when the second comes, which is still the view's then)
      if (before) await page.evaluate(() => {
        const none = new CSSStyleSheet();
        let downs = 0;
        none.replaceSync('.mv-details { pointer-events: none }');
        document.adoptedStyleSheets.push(none);
        window.addEventListener('pointerdown', function second() {
          if (++downs < 2) return;
          none.replaceSync('');
          window.removeEventListener('pointerdown', second, true);
        }, true);
      });
      const sent = [], from = Date.now() / 1000;
      for (let i = 0; i < taps * 2; i++) {
        // (when the finger did it is said with it: a busy computer sends them further apart than a finger's taps are)
        const timestamp = from + (i * gap) / 1000;
        sent.push(finger.send('Input.dispatchTouchEvent', i % 2 ? { type: 'touchEnd', touchPoints: [], timestamp } : { type: 'touchStart', touchPoints: [{ x, y }], timestamp }));
        await page.waitForTimeout(gap);
      }
      await Promise.all(sent);
      await page.waitForTimeout(420);
      await drawn();
      const twice = await page.evaluate(([x1, y1, was]) => {
        const { selection, ui } = window.opencubeApp, v = ui.activeView, over = document.elementFromPoint(x1, y1);
        delete v.render;
        return [[...selection], !!over.closest('.mv-details'), v.size < was * 0.8, document.querySelectorAll('.mv-hid').length];
      }, [x, y, wide.size]);
      is(twice, [[id], true, true, 0], `${taps > 2 ? 'three' : 'two'}${gap > 150 ? ' slow' : ''} taps where the sheet comes up zoom to what is under it, and press nothing on the sheet${busy ? ', however late a busy phone hears of them' : ''}${before ? ', also where the second came before the sheet' : ''}`);
      await press('.mv-details .mv-x');
    }
    is(await page.locator('.mv-details').count(), 0, 'which can be pressed a moment later');
    await page.setViewportSize(size);
    await page.waitForTimeout(420);
    await page.evaluate((c) => { const v = window.opencubeApp.ui.activeView; v.restoreCam(c); v.saveCamera(); v.schedule(true); }, stood);
    await drawn();
  }

  // ---------------------------------------------------------------- Layers
  {
    const seen = (cat) => page.evaluate((c) => {
      const { doc, scene3d } = window.opencubeApp;
      return [...doc.elements()].filter((e) => e.cat === c && scene3d.objs.get(e.id)?.group.visible).length;
    }, cat);
    const walls = await seen('wall'), columns = await seen('column');
    await tool('layers');
    const trades = await page.$$eval('.mv-trade', (els) => els.map((e) => e.dataset.trade));
    is(trades, ['Architecture', 'Structure', 'Services', 'Site'], 'Layers lists the trades that the model has');
    is(await page.locator('.mv-veil').count(), 0, 'and leaves the model in sight');
    await press('[data-trade="Structure"] .mv-sw');
    is([await seen('column'), await seen('wall')], [0, walls], 'a trade is hidden, and no other');
    await press('[data-trade="Architecture"] .mv-tname');
    await press('[data-cat="wall"]');
    const part = await page.locator('[data-trade="Architecture"] .mv-sw').getAttribute('aria-checked');
    is([await seen('wall'), part], [0, 'mixed'], 'and one class of another, whose switch says that it is in part');
    await press('.mv-x');
    is(await page.locator('.mv-t.on').count(), 0, 'closing the sheet turns the tool off');
    await tool('views');
    await look('Storey 1');
    const hides = await page.evaluate(() => !!window.opencubeApp.ui.activeView.temp?.hideCats?.has('wall'));
    ok(hides && await page.locator('.mv-hid').count() === 1, 'what is hidden stays hidden in the next view');
    await tool('views');
    await look('3D View');
    await tool('layers');
    await press('.mv-every');
    is([await seen('wall'), await seen('column'), await page.locator('.mv-hid').count()], [walls, columns, 0], 'Show all shows it all again');
    await press('.mv-x');
    // the phone turned while the sheet is open, which had moved the model out of its way
    const sky = await spot(), stood = await page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return { target: v.target.toArray(), pos: v.camPos.toArray(), size: v.size }; });
    await page.waitForTimeout(420);
    await page.touchscreen.tap(...sky);
    await page.touchscreen.tap(...sky);
    await drawn();
    await tool('layers');
    await page.setViewportSize({ width: size.height, height: size.width });
    await page.waitForTimeout(420);
    await press('.mv-x');
    await page.waitForTimeout(420);
    await drawn();
    const span = await page.evaluate(() => {
      const v = window.opencubeApp.ui.activeView, xs = [];
      for (let x = 2; x < innerWidth; x += 6) for (let y = 60; y < innerHeight - 80; y += 6) if (v.pick(x, y)) { xs.push(x); break; }
      return [xs[0], innerWidth - xs.at(-1)];
    });
    ok(Math.abs(span[0] - span[1]) < 60, `turned with Layers open, the model is in the middle once it is closed (${span[0]} px free on the left, ${span[1]} on the right)`);
    await page.setViewportSize(size);
    await page.waitForTimeout(420);
    await page.evaluate((c) => { const v = window.opencubeApp.ui.activeView; v.restoreCam(c); v.saveCamera(); v.schedule(true); }, stood);
    await drawn();
  }

  // ---------------------------------------------------------------- Cut
  {
    const box = () => page.evaluate(() => { const { cut } = window.opencubeApp.ui.activeView; return cut ? [...cut.min, ...cut.max].map(Math.round) : null; });
    const cut = async () => (await box())?.[5] ?? null;
    /** How far what can be seen, and tapped, goes along each axis (mm), and across the screen (CSS pixels). */
    const extent = () => page.evaluate(() => {
      const v = window.opencubeApp.ui.activeView, low = [Infinity, Infinity, Infinity, Infinity], high = low.map((n) => -n);
      for (let x = 6; x < 390; x += 12) for (let y = 130; y < 600; y += 12) {
        const hit = v.pick(x, y);
        if (hit) [...hit.point.toArray().map((n) => n * 1000), x].forEach((n, i) => { low[i] = Math.min(low[i], n); high[i] = Math.max(high[i], n); });
      }
      return { low: low.map(Math.round), high: high.map(Math.round) };
    });
    /** A handle drawn to another place. (The finger rests there before it is lifted: the browser would take a flick, and the next tap to stop it.) */
    const pull = (from, to) => draw(from, to, 60);
    const camera = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView; return { target: v.target.toArray(), pos: v.camPos.toArray(), size: v.size }; });
    const restore = async (c) => { await page.evaluate((was) => { const v = window.opencubeApp.ui.activeView; v.restoreCam(was); v.saveCamera(); v.schedule(true); }, c); await drawn(); };
    const camWas = await camera();
    await page.evaluate(async () => (await import('/src/ui/mobile/stage.js')).frameWhole());
    await drawn();
    const stood = await camera(), all = await extent(), high = all.high[2];
    await tool('cut');
    is(await texts('.mv-ways button'), ['Height', 'Length', 'Width'], 'Cut opens the model along its height, its length and its width');
    is([await texts('.mv-chip'), await page.locator('.mv-whole').isDisabled()], [['Storey 2', 'Storey 1'], true], 'the height has its storeys to cut at, from the top down');
    await press('.mv-chip:last-child');
    const at = await cut();
    ok(at > 1200 && at <= 2600, `a storey is cut over people's heads and under its ceilings (${at} mm)`);
    ok(high > 7000 && (await extent()).high[2] <= at + 1, `and nothing over that is there to see or to tap (${high}, then ${(await extent()).high[2]} mm)`);
    // a handle goes with the finger that holds it
    const line = async () => page.locator('.mv-trim').boundingBox();
    const top = await middle('.mv-handle.last'), long = (await line()).height;
    await pull([top[0], top[1] + 8], [top[0], top[1] + 8 - long * 0.25]);
    const by = await cut(), went = top[1] - (await middle('.mv-handle.last'))[1];
    ok(by > at + 1000 && Math.abs(went - long * 0.25) < 1.5, `its upper end goes with the finger (${at} to ${by} mm)`);
    const knob = page.locator('.mv-handle.last');
    is(await knob.evaluate((e) => ['role', 'aria-label', 'aria-valuenow'].map((k) => e.getAttribute(k))), ['slider', 'Cut from the top', String(by)], 'and says what it is, and where, to a screen reader');
    await knob.press('ArrowDown');
    is(await cut(), by - 100, 'an arrow key moves it by 100 mm');
    await pull(await middle('.mv-handle.first'), [top[0], (await middle('.mv-handle.first'))[1] - long * 0.45]);
    const low = await box(), left = await extent();
    ok(low[2] > 0 && low[5] === by - 100 && left.low[2] >= low[2] - 1 && left.high[2] <= low[5] + 1, `its lower end cuts from below (${left.low[2]} to ${left.high[2]} mm are left)`);
    await press('.mv-chip:last-child');
    is([(await box())[2] < all.low[2], await cut()], [true, at], 'a storey lower than that has its floor again');
    await press('.mv-chip:last-child');
    is(await box(), null, 'and pressed again, it is whole');
    await press('.mv-chip:last-child');
    // the length, from both of its ends
    await press('[data-way=length]');
    is([await page.locator('.mv-slide').count(), await texts('.mv-mark b')], [0, ['1', '2', '3', '4']], 'the line of the length lies in the card, with the grid on it');
    const wide = (await line()).width - 52, across = async (which, part) => { const a = await middle(`.mv-handle.${which}`); await pull(a, [a[0] + wide * part, a[1]]); };
    await across('first', 0.35);
    const one = await box(), rest = await extent();
    ok(one[0] > 0 && one[5] === at && one[3] > all.high[0], `its left end cuts from the left, on top of what is cut already (from ${one[0]} mm)`);
    ok(rest.low[0] >= one[0] - 1 && rest.low[3] > all.low[3] + 40 && rest.high[3] >= all.high[3] - 12, `what was at the left of the screen is gone (from ${all.low[3]} to ${rest.low[3]} px)`);
    await across('last', -0.35);
    const two = await box(), slice = await extent();
    ok(two[0] === one[0] && two[3] < all.high[0] - 3000 && slice.high[0] <= two[3] + 1, `and its right end from the right, so that a slice is left (${two[0]} to ${two[3]} mm)`);
    // (what stands round the building has a small part of the line, however large the site is; a part without any of it is even)
    const scale = await page.evaluate(async () => {
      const { lineOf } = await import('/src/ui/mobile/cut.js'), site = lineOf(-5e5, 5e5, 0, 4e4), far = lineOf(0, 1e4, 2e4, 3e4);
      const back = [-5e5, -3e5, 0, 1e4, 4e4, 2e5, 5e5].map((x) => Math.round(site.place(site.part(x)) - x));
      return [back, [site.part(0), site.part(4e4), far.part(5e3)].map((n) => Math.round(n * 100))];
    });
    is(scale, [[0, 0, 0, 0, 0, 0, 0], [12, 88, 50]], 'a building on a large site has most of the line');
    // the slice is moved along, as thick as it is, and no further than the model
    const mid = await middle('.mv-keep');
    await pull(mid, [mid[0] - wide * 0.1, mid[1]]);
    const moved = await box();
    ok(moved[0] < two[0] - 1000 && Math.abs(moved[3] - moved[0] - (two[3] - two[0])) < 2, `drawn by its middle, the slice goes through the model (to ${moved[0]} mm)`);
    await pull(await middle('.mv-keep'), [0, mid[1]]);
    const end = await box();
    ok(end[0] < all.low[0] && Math.abs(end[3] - end[0] - (two[3] - two[0])) < 501, `and stops where the model does (${end[0]} to ${end[3]} mm)`);
    await across('last', -1);
    const thin = await box();
    ok(thin[3] - thin[0] >= 300 && await page.locator('.mv-handle').count() === 2, `the ends do not pass each other (${thin[3] - thin[0]} mm are left)`);
    // the width, and the three of them together
    await press('[data-way=width]');
    is([await texts('.mv-mark b'), await page.$$eval('.mv-ways button', (e) => e.map((x) => [x.getAttribute('aria-label'), x.getAttribute('aria-pressed')].join()))], [['A', 'B', 'C'], ['Height, cut,false', 'Length, cut,false', 'Width,true']], 'the width has a line of its own, and each way that is cut says so');
    await press('.mv-whole');
    const again = await extent(), off = [0, 1, 2].map((i) => Math.max(Math.abs(again.low[i] - all.low[i]), Math.abs(again.high[i] - all.high[i])));
    ok(await box() === null && await page.locator('.mv-ways .cut').count() === 0 && off.every((n) => n < 900), `Whole shows all of it again (to within ${off.join(', ')} mm, by what is under a point here and there)`);
    const half = await line();
    await tap(half.x + half.width * 0.4, half.y + 20);
    ok((await box())?.[1] > 0, `a press on the line brings the nearer end there (${(await box())?.[1]} mm)`);
    await press('.mv-whole');
    // turned to look from behind, the left of the line is still the left of the screen
    await restore({ ...stood, pos: [2 * stood.target[0] - stood.pos[0], 2 * stood.target[1] - stood.pos[1], stood.pos[2]] });
    await pull([200, 200], [206, 200]);
    for (const name of ['length', 'width']) {
      await press(`[data-way=${name}]`);
      const full = await extent();
      await across('first', 0.4);
      const part = await extent(), from = await box();
      ok(part.low[3] > full.low[3] + 40 && part.high[3] >= full.high[3] - 12 && from[name === 'length' ? 3 : 4] < full.high[name === 'length' ? 0 : 1], `from behind, the left end of the ${name} cuts from the left of the screen (${full.low[3]} to ${part.low[3]} px)`);
      await press('.mv-whole');
    }
    await restore(stood);
    await pull([200, 200], [212, 200]);
    // two taps beside what is left fill the screen with it
    await press('[data-way=length]');
    await across('first', 0.5);
    await across('last', -0.2);
    const few = await extent();
    await page.waitForTimeout(420);
    await page.touchscreen.tap(30, 180);
    await page.touchscreen.tap(30, 180);
    await drawn();
    const near = await extent();
    ok(near.high[3] - near.low[3] > Math.max(300, (few.high[3] - few.low[3]) * 1.2), `two taps beside what is left fill the screen with that (${few.high[3] - few.low[3]} to ${near.high[3] - near.low[3]} px)`);
    await restore(stood);
    await tool('cut');
    const away = [await box() != null, await page.locator('.mv-cutopen').count(), await page.locator('.mv-trim').count()];
    is(away, [true, 1, 0], 'the model stays cut when the tool is put away, and the tool is marked');
    const dots = await page.evaluate(async () => {
      const { drawTools } = await import('/src/ui/mobile/stage.js'), { prefs } = window.opencubeApp, out = {};
      for (const where of ['button', 'column', 'bar']) {
        prefs.viewerTools = where;
        drawTools();
        if (where === 'button') document.querySelector('.mv-fab').click();
        const b = document.querySelector('.mv-t[data-tool="cut"]'), d = getComputedStyle(b, '::after'), r = b.getBoundingClientRect(), p = b.querySelector('svg').getBoundingClientRect();
        out[where] = [r.left + parseFloat(d.left) + parseFloat(d.width) / 2 - p.right, r.top + parseFloat(d.top) + parseFloat(d.height) / 2 - p.top].map(Math.round);
        if (where === 'button') document.querySelector('.mv-fab').click();
      }
      return out;
    });
    ok(Object.values(dots).every((d) => d.every((n) => Math.abs(n) < 9)), `by a dot at the corner of its picture, wherever the tools are (${JSON.stringify(dots)} px from it)`);
    await press('[data-to=home]');
    await press('[data-do=back]');
    is([await box() != null, await page.locator('.mv-cutopen').count()], [true, 1], 'also after a look at the first page');
    await tool('cut');
    is(await page.$$eval('.mv-ways [aria-pressed=true]', (e) => e.map((x) => x.dataset.way)), ['length'], 'the tool opens again at the way that was cut last');
    await press('.mv-whole');
    is([await box(), (await extent()).high[2]], [null, high], 'where Whole shows all of it');
    await press('[data-way=height]');
    await press('.mv-chip:last-child');
    await tool('views');
    await look('Storey 1');
    await tool('views');
    await look('3D View');
    is([await box(), await page.locator('.mv-cutopen').count()], [null, 0], 'and so does another view');
    // held sideways there is little room: the card would cover the front of the model
    await page.setViewportSize({ width: size.height, height: size.width });
    await page.waitForTimeout(420);
    await page.evaluate(async () => (await import('/src/ui/mobile/stage.js')).frameWhole());
    await drawn();
    const lowest = () => page.evaluate(() => { const v = window.opencubeApp.ui.activeView; for (let y = innerHeight - 2; y > 60; y -= 2) for (let x = 200; x < 640; x += 5) if (v.pick(x, y)) return y; return 0; });
    const full = [await camera(), await lowest()];
    await tool('cut');
    const card = (await page.locator('.mv-panel').boundingBox()).y, clear = await lowest();
    await tool('cut');
    ok(full[1] > card && clear < card, `sideways the model keeps clear of the card (its front goes from ${full[1]} to ${clear} px, the card is at ${Math.round(card)})`);
    const near1 = (a, b) => JSON.stringify(a, (_, n) => (typeof n === 'number' ? Math.round(n * 1000) : n)) === JSON.stringify(b, (_, n) => (typeof n === 'number' ? Math.round(n * 1000) : n));
    ok(near1(await camera(), full[0]), 'and back as the tool is put away');
    await page.setViewportSize(size);
    await page.waitForTimeout(420);
    await restore(camWas);
  }

  // ---------------------------------------------------------------- Measure
  {
    const spoken = (mm) => page.evaluate(async (d) => (await import('/src/ui/mobile/measure.js')).spoken(d), mm);
    // two corners of what is seen, from the edges the view draws
    const two = await page.evaluate(async () => {
      const { modelSnap } = await import('/src/views/modelSnap.js');
      const v = window.opencubeApp.ui.activeView, ends = [], apart = (a, b) => Math.hypot(...a.map((c, i) => c - b[i]));
      for (let x = 60; x < 340; x += 4) for (let y = 290; y < 550; y += 4) {
        const s = modelSnap(v, x, y, { reach: 2.4 });
        if (s?.kind === 'end' && !ends.some((e) => apart(e.P, s.P) < 1)) ends.push({ P: s.P, at: v.project(s.P).slice(0, 2) });
      }
      // (the first with no other near it on the screen, and the one furthest from that)
      const alone = ends.filter((e) => !ends.some((o) => o !== e && apart(o.at, e.at) < 16)), a = alone[0];
      const b = alone.reduce((far, e) => (apart(e.at, a.at) > apart(far.at, a.at) ? e : far));
      return { a: a.at, b: b.at, long: apart(a.P, b.P), by: a.P.map((c, i) => Math.abs(c - b.P[i])) };
    });
    await tool('measure');
    is(await texts('.mv-said'), ['Tap two points. They catch on corners and edges.'], 'Measure says what to do');
    await tap(two.a[0] + 3, two.a[1] - 3);
    is(await texts('.mv-said'), ['Now tap the second point.'], 'then what next');
    await tap(two.b[0] - 3, two.b[1] + 3);
    is(await texts('.mv-said > b'), [await spoken(two.long)], 'two taps near two corners give the length between the corners');
    is(await texts('.mv-said dd'), await Promise.all(two.by.map(spoken)), 'and its X, Y and Z');
    is(await page.locator('.mv-details').count(), 0, 'nothing is selected by them');
    await tap(two.a[0], two.a[1]);
    is(await texts('.mv-said'), ['Now tap the second point.'], 'a third tap starts again');
    await tap(two.b[0], two.b[1]);
    await page.waitForTimeout(420);
    await Promise.all([1, 2].map(() => page.touchscreen.tap(two.a[0], two.a[1]))); // (at once: a wait between them is longer on a slow machine)
    await drawn();
    is(await texts('.mv-said'), ['Now tap the second point.'], 'and a double tap is one point, not two');
    await tool('measure');
    is(await page.evaluate(() => window.opencubeApp.tool.name), 'look', 'put away, nothing of it is left');
    // in a plan, between the centres of two columns
    await tool('views');
    await look('Storey 1');
    await page.waitForTimeout(100);
    await drawn();
    is(await texts('.mv-t'), ['Views', 'Layers', 'Measure'], 'a plan has the tools that are of use in it');
    const cols = await page.evaluate(() => {
      const app = window.opencubeApp, v = app.ui.activeView, apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const pts = v.displayList().snaps.pts.filter((s) => s.kind === 'center' && app.doc.el(s.id)?.cat === 'column').map((s) => s.p);
      const a = pts[0], b = pts.reduce((far, p) => (apart(p, a) > apart(far, a) ? p : far));
      return { a: v.toScreen(a), b: v.toScreen(b), long: apart(a, b) };
    });
    ok(cols.a.concat(cols.b).every((c) => c > 0) && Math.max(cols.a[0], cols.b[0]) < 390, 'the plan is in the screen');
    await tool('measure');
    await tap(cols.a[0], cols.a[1]);
    await tap(cols.b[0], cols.b[1]);
    is(await texts('.mv-said > b'), [await spoken(cols.long)], 'the plan measures as true');
    is(await texts('.mv-said dt'), ['X', 'Y'], 'in its two directions');
    await tool('measure');
  }

  // ---------------------------------------------------------------- Views
  {
    await tool('views');
    const kindsOf = ['3D views', 'Floor plans', 'Ceiling plans', 'Structural plans', 'Sections', 'Elevations'];
    is(await texts('.mv-vlist h3'), kindsOf, 'Views lists the views by kind');
    const kinds = await page.$$eval('.mv-view', (els) => els.map((e) => window.opencubeApp.doc.view(e.dataset.view).kind));
    ok(kinds.length > 10 && !kinds.includes('schedule'), `without the schedules (${kinds.length})`);
    is(await texts('.mv-view[aria-current]'), ['Storey 1'], 'with the one on screen marked');
    await page.locator('.mv-find').fill('north');
    is(await texts('.mv-view'), ['North'], 'a word finds one');
    await look('North');
    is(await showing(), { kind: 'section', name: 'North', open: 1 }, 'and a tap shows it, alone');
    // (what is beyond the line of an elevation or a section is the model itself, and not in the list of what is drawn)
    const cut = await page.evaluate(() => [...window.opencubeApp.doc.c.views.values()].find((v) => v.kind === 'section' && !v.elevation).name);
    for (const name of ['North', cut]) {
      if (name !== 'North') { await tool('views'); await look(name); }
      await tool('layers');
      const trades = await page.$$eval('.mv-trade', (els) => els.map((e) => e.dataset.trade));
      ok(trades.includes('Architecture') && trades.includes('Structure'), `in "${name}", Layers has the trades of what is seen beyond its line (${trades.join(', ')})`);
      await press('.mv-x');
      const seen = await page.evaluate(() => {
        const v = window.opencubeApp.ui.activeView;
        for (let y = 220; y < 640; y += 7) for (let x = 40; x < 350; x += 7) {
          const g = v.candidates(x, y, { tolPx: 3, filter: (it) => it.cat === 'window' })[0];
          if (g) return { x, y, id: g.id, view: { cx: v.cx, cy: v.cy, k: v.k } };
        }
        return null;
      });
      /** How much larger the view is now, and how far the middle of the window is from the middle of what the sheet and the bar leave. */
      const near = () => page.evaluate(({ id, view }) => {
        const v = window.opencubeApp.ui.activeView, b = v.elementBox(id), at = v.toScreen([(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]);
        const top = document.querySelector('.mv-top').getBoundingClientRect().bottom, low = (document.querySelector('.mv-sheet') || document.querySelector('.mv-tools')).getBoundingClientRect().top;
        return { times: v.k / view.k, off: Math.hypot(at[0] - innerWidth / 2, at[1] - (top + low) / 2) };
      }, seen);
      const good = (n) => n.times > 2 && n.off < 30, says = (n) => `${n.times.toFixed(1)} times, ${Math.round(n.off)} px off the middle`;
      await tap(seen.x, seen.y);
      is(await page.evaluate(() => [...window.opencubeApp.selection]), [seen.id], 'a tap picks a window there');
      await press('.mv-acts .mv-b:nth-child(3)');
      const zoomed = await near();
      ok(good(zoomed), `Zoom goes to it (${says(zoomed)})`);
      await press('.mv-details .mv-x');
      await page.evaluate((c) => { const v = window.opencubeApp.ui.activeView; Object.assign(v, c); v.schedule(true); }, seen.view);
      await tap(seen.x, seen.y);
      await page.touchscreen.tap(seen.x, seen.y);
      await drawn();
      const twice = await near();
      ok(good(twice), `and so does a double tap (${says(twice)})`);
      if (await page.locator('.mv-details').count()) await press('.mv-details .mv-x');
    }
    await tool('views');
    await look('3D View');
    is(await showing(), { kind: '3d', name: '3D View', open: 1 }, 'and the model again');
  }

  // ---------------------------------------------------------------- Walk
  {
    const camera = () => page.evaluate(() => {
      const v = window.opencubeApp.ui.activeView;
      return [...v.target.toArray(), ...v.camPos.toArray(), v.size].map((n) => Math.round(n * 1000));
    });
    const walker = () => page.evaluate(() => {
      const w = window.opencubeApp.ui.activeView.walk;
      return w && { pos: w.walker.pos.toArray(), yaw: w.walker.yaw, storey: w.storey()?.name };
    });
    const far = (a, b) => Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]);
    const was = await camera();
    await tool('walk');
    await page.waitForFunction(() => window.opencubeApp.ui.activeView.walk && document.querySelector('.mv-chip.on'), null, { timeout: 30000 });
    is(await texts('.mv-chip'), ['Roof', 'Storey 2', 'Storey 1'], 'Walk has the storeys to go to');
    is(await texts('.mv-chip.on'), ['Storey 1'], 'and starts on the ground');
    ok(await page.locator('.walk-hud, .walk-map').count() === 0, 'without what the editor shows of it');
    const pad = await middle('.mv-stick'), start = await walker();
    // (they may face a wall: whichever way is free)
    let most = 0, last = start;
    for (const way of [[0, -46], [0, 46], [46, 0], [-46, 0]]) {
      if (most > 0.4) break;
      most = Math.max(most, far(await draw(pad, [pad[0] + way[0], pad[1] + way[1]], 500), last));
      last = await walker();
    }
    ok(most > 0.4, `the pad walks (${most.toFixed(2)} m in half a second)`);
    await page.waitForTimeout(150);
    const rest = await walker();
    await page.waitForTimeout(250);
    ok(far(await walker(), rest) < 0.02, 'and let go, they stand still');
    const half = await draw(pad, [pad[0], pad[1] - 24]);
    ok(half.stick.f > 0.2 && half.stick.f < 0.8 && !half.stick.run, `pushed half way, they go slower (${half.stick.f.toFixed(2)})`);
    const yaw = (await walker()).yaw;
    await draw([300, 300], [200, 300]);
    const turned = (await walker()).yaw - yaw;
    ok(turned < -0.3 && turned > -0.8, `a finger drawn to the left looks to the right (${turned.toFixed(2)} rad)`);
    await press('.mv-chip:nth-child(2)');
    is([(await walker()).storey, Math.round((await walker()).pos[2] * 10) / 10 >= 3.6], ['Storey 2', true], 'a storey is gone to');
    await tool('walk');
    is([await camera(), await walker() || null, await page.locator('.mv-stick').count()], [was, null, 0], 'put away, the view is as it was before');
  }

  // ---------------------------------------------------------------- a view of a part of the building
  {
    const all = await page.evaluate(async () => {
      const { doc, ui } = window.opencubeApp, { layersOf } = await import('/src/ui/mobile/layers.js');
      const three = [...doc.c.views.values()].find((v) => v.name === '3D View'), low = doc.levels().find((l) => l.name === 'Storey 2').elevation, big = { min: [-1e5, -1e5], max: [1e5, 1e5] };
      doc.c.views.set('part', { ...structuredClone(three), id: 'part', name: 'Storey 2 by itself', sectionBox: { min: [...big.min, low + 50], max: [...big.max, low + 3400] } });
      return Object.fromEntries(layersOf(ui.activeView).map((l) => [l.cat, l.n]));
    });
    await tool('views');
    await look('Storey 2 by itself');
    const part = await page.evaluate(async () => {
      const { ui } = window.opencubeApp, v = ui.activeView, { layersOf } = await import('/src/ui/mobile/layers.js');
      let [from, to] = [390, 0];
      for (let x = 2; x < 390; x += 4) for (let y = 80; y < 760; y += 8) if (v.pick(x, y)) { from = Math.min(from, x); to = Math.max(to, x); }
      return { wide: to - from, n: Object.fromEntries(layersOf(v).map((l) => [l.cat, l.n])) };
    });
    ok(part.wide > 300, `it fills the width of the screen (${part.wide} px of 390)`);
    ok(part.n.wall > 0 && part.n.wall < all.wall && part.n.column < all.column, `Layers counts what is in it (${part.n.wall} of ${all.wall} walls, ${part.n.column} of ${all.column} columns)`);
    await tool('cut');
    is(await texts('.mv-chip'), ['Storey 2'], 'Cut offers the storey that is in it');
    const own = () => page.evaluate(() => { const { cut, view } = window.opencubeApp.ui.activeView; return [view.sectionBox.min, view.sectionBox.max, cut.min, cut.max].map((p) => Math.round(p[2])); });
    const up = await middle('.mv-handle.first');
    await draw(up, [up[0], up[1] - 60], 60);
    const [low, high, from, to] = await own();
    ok(from > low + 300 && from < high - 300 && to === high, `and cuts from its own floor and ceiling (${from} mm, of ${low} to ${high})`);
    await press('.mv-whole');
    await tool('cut');
    await tool('walk');
    await page.waitForFunction(() => window.opencubeApp.ui.activeView.walk?.walker, null, { timeout: 30000 });
    await page.waitForTimeout(300);
    is([await texts('.mv-chip'), await page.evaluate(() => { const w = window.opencubeApp.ui.activeView.walk; return w.storeyUnder?.()?.name ?? null; })], [[], null], 'and Walk starts on it, with no other to go to');
    await tool('walk');
    await page.evaluate(() => window.opencubeApp.doc.c.views.delete('part'));
  }

  is(await state() === before, true, 'the project is the same to the letter after all of it');
  is(wrong.filter((m) => !/ERR_FAILED/.test(m)), [], 'no errors on the way');
} catch (e) {
  ok(false, `the test ran to its end: ${e.stack}`);
}
await browser.close();
server.kill();
console.log(fails ? `${fails} failed` : 'All passed');
process.exit(fails ? 1 : 0);
