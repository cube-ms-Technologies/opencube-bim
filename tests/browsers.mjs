// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app in Firefox and in Safari's engine (WebKit), not only Chromium: node tests/browsers.mjs
//
// The other browser tests use Chromium. This opens the app, served from this folder (serve.py), in each
// of Playwright's Firefox and WebKit that is installed, and checks what a first visit does: the sample
// project opens in a 3D view, over its floor plan, the start screen takes a name, the ribbon's modes switch, a 3D
// view draws (WebGL 2), the project is saved in the page's storage and comes back after a reload, and
// nothing fails on the page. Then the viewer for phones, on a phone's screen: every browser on an iPhone or
// an iPad draws with WebKit. README.md (Running it) says which browsers the app is for.
// The tests on GitHub install both (npx playwright install --with-deps chromium firefox webkit), and
// run under a virtual display (xvfb-run): there Firefox opens a window on it, as headless Firefox on a
// machine without a graphics card has no WebGL at all. It
// needs Playwright and Python 3; a browser that is not installed is left out with a SKIP line, and with
// neither it is skipped.
import fs from 'node:fs';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip, pageCoverage } from './support.mjs';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');
// (BROWSERS=chromium,firefox,webkit names others: chromium, to try the test itself where only it is installed)
const wanted = (process.env.BROWSERS || 'firefox,webkit').split(',').map((x) => x.trim()).filter(Boolean);
const engines = wanted.filter((n) => { try { return fs.existsSync(pw[n].executablePath()); } catch { return false; } });
if (!engines.length) skip(`Playwright has none of ${wanted.join(', ')} installed (npx playwright install ${wanted.join(' ')})`);
// (one left out says so on a SKIP line, which tools/run-tests.mjs counts: in CI a browser that did not install fails the run)
for (const n of wanted.filter((x) => !engines.includes(x))) console.log(`SKIP ${n}: Playwright's ${n} is not installed (npx playwright install ${n})`);

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));

// Firefox turns WebGL off where it would draw without a graphics card (a CI runner draws in software), so
// there it is told to keep it on, and in CI with a display (xvfb-run) it opens a window rather than run
// headless: the test is of the app in Firefox, not of the runner's graphics.
const options = { firefox: { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false }, headless: !(process.env.CI && process.env.DISPLAY) } };

/** The viewer for phones and tablets (src/ui/mobile/), on a phone's screen and worked with taps. (Firefox emulates no phone: there it is a small window with touch.) */
async function viewer(browser, B, name) {
  const size = { width: 390, height: 844 };
  const context = await browser.newContext({ viewport: size, screen: size, hasTouch: true, ...(name === 'firefox' ? {} : { isMobile: true }) });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?viewer`);
  await page.tap('[data-do=continue]', { timeout: 90000 }); // (the message of the first visit)
  await page.tap('[data-do="starter:sample"]');
  await page.waitForSelector('.mv-stage', { timeout: 90000 });
  await page.waitForFunction(() => window.opencubeApp.scene3d.objs.size > 100 && !window.opencubeApp.ui.activeView.frame, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.touchscreen.tap(195, 400);
  const title = await page.waitForSelector('.mv-details h2', { timeout: 15000 }).then((e) => e.textContent(), () => '');
  ok(!!title, `${B}: on a phone's screen a sample opens in the viewer, and a tap says what an element is (${title || 'nothing'})`);
  await page.tap('.mv-x');
  await page.tap('[data-tool=cut]');
  await page.tap('.mv-chip:last-child');
  const cut = await page.waitForFunction(() => window.opencubeApp.ui.activeView.cut?.max[2] < 4000, null, { timeout: 15000 }).then(() => true, () => false);
  await page.tap('[data-way=length]');
  const line = await page.locator('.mv-trim').boundingBox();
  await page.touchscreen.tap(line.x + line.width * 0.4, line.y + line.height / 2);
  const both = await page.waitForFunction(() => { const c = window.opencubeApp.ui.activeView.cut; return c?.min[0] > 0 && c.max[2] < 4000; }, null, { timeout: 15000 }).then(() => true, () => false);
  await page.tap('[data-tool=walk]');
  const walks = await page.waitForFunction(() => window.opencubeApp.ui.activeView.walk?.on, null, { timeout: 30000 }).then(() => true, () => false);
  await page.tap('[data-tool=walk]');
  ok(cut && both && walks, `${B}: Cut opens the model at a storey (${cut}), and along its length as well (${both}), and Walk walks (${walks})`);
  const same = await page.evaluate(() => {
    const { doc } = window.opencubeApp, name = doc.meta('info').name;
    doc.run('Rename', () => doc.patch('meta', 'info', { name: 'Changed' }));
    return doc.meta('info').name === name;
  });
  ok(same && !errors.length, `${B}: nothing there changes the project, and nothing fails on the page${errors.length ? `: ${errors.slice(0, 3).join('; ')}` : ''}`);
  await context.close();
}

for (const name of engines) {
  const browser = pageCoverage(await pw[name].launch(options[name] || {}));
  try {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
    // A ResizeObserver whose callbacks change the size of what is observed makes the browser give up on a frame's
    // notifications ("ResizeObserver loop ..."): the page says on its console which elements' observers ran
    // last, so a failure names them and not only the browser's message.
    await context.addInitScript(() => {
      const RO = window.ResizeObserver;
      if (!RO) return;
      const ran = [];
      const named = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
      window.ResizeObserver = class extends RO {
        constructor(cb) { super((entries, ob) => { for (const e of entries) ran.push(`${named(e.target)} ${Math.round(e.contentRect.width)}x${Math.round(e.contentRect.height)}`); ran.splice(0, Math.max(0, ran.length - 8)); return cb(entries, ob); }); }
      };
      window.addEventListener('error', (e) => { if (/ResizeObserver/.test(e.message)) console.warn(`resize-observers: ${ran.join(', ')}`); });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const glSaid = []; // what the browser says of WebGL on its console, for a 3D view that does not draw
    const observers = []; // the elements whose ResizeObservers ran last, where the browser gave up on some
    page.on('console', (m) => {
      if (/webgl|\bgl\b|egl|glx/i.test(m.text())) glSaid.push(m.text());
      if (m.text().startsWith('resize-observers: ')) observers.push(m.text().slice(18));
    });
    await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
    const B = `${name} ${browser.version()}`;
    await page.goto(`${base}/index.html`);
    await page.fill('#ss-name', 'Test User', { timeout: 90000 }); // (the start screen)
    await page.click('[data-do=samples]');
    await page.click('[data-do="starter:sample"]'); // (the office, which opens in its 3D view, over a plan)
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView?.view?.kind === '3d', null, { timeout: 90000 }).catch(() => {});
    await page.check('.su input[value=full]'); // (the ribbon, whose tabs are looked at below)
    await page.click('[data-do=setup]'); // (the first project opened begins with setting up)
    const first = await page.evaluate(() => ({ els: window.opencubeApp.doc.byCat('wall').length, kind: window.opencubeApp.ui.activeView.view.kind }));
    ok(first.els > 0 && first.kind === '3d', `${B}: the sample project opens in its 3D view (${first.els} walls)`);
    await page.evaluate(() => { const a = window.opencubeApp; a.ui.openView([...a.doc.c.views.values()].find((v) => v.kind === 'plan').id); });
    ok((await page.evaluate(() => window.opencubeApp.identity.user)) === 'Test User', `${B}: the start screen takes a name`);
    await page.click('.rmode');
    await page.waitForSelector('.rmode-menu');
    const modes = await page.$$eval('.rmode-item', (els) => els.length);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.opencubeApp.ribbon.setMode('analyze'));
    const tabs = await page.$$eval('.rtab', (els) => els.map((e) => e.textContent));
    ok(modes >= 3 && tabs.includes('Checks'), `${B}: the ribbon's modes switch (${modes} modes; Analyze: ${tabs.join(', ')})`);
    await page.evaluate(() => window.opencubeApp.commands.run('view3d'));
    await page.waitForFunction(() => window.opencubeApp.ui.activeView?.view?.kind === '3d', null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const drawn = await page.evaluate(() => { const sc = window.opencubeApp.scene3d; return { objs: sc?.objs?.size || 0, gl2: !!document.createElement('canvas').getContext('webgl2') }; });
    // why there is no WebGL 2, where there is none: the reason the browser gives (webglcontextcreationerror)
    const why = drawn.gl2 ? '' : await page.evaluate(() => {
      const c = document.createElement('canvas');
      let said = '';
      c.addEventListener('webglcontextcreationerror', (e) => { said = e.statusMessage; });
      return c.getContext('webgl2') ? '' : `no WebGL 2: ${said || 'no reason given'}${c.getContext('webgl') ? '; WebGL 1 works' : '; no WebGL 1 either'}`;
    });
    ok(drawn.gl2 && drawn.objs > 0, `${B}: a 3D view draws the model, with WebGL 2 (${drawn.objs} objects)${why ? `: ${why}${glSaid.length ? `; ${glSaid.slice(0, 2).join('; ')}` : ''}` : ''}`);
    // the project is kept in the page's storage (IndexedDB) and comes back on a reload
    await page.evaluate(() => window.opencubeApp.doc.run('Rename', () => window.opencubeApp.doc.patch('meta', 'info', { name: 'Kept Here' })));
    await page.evaluate(() => window.opencubeApp.files?.autosaveNow?.());
    await page.waitForTimeout(2500);
    await page.reload();
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 90000 });
    const kept = await page.evaluate(() => window.opencubeApp.doc.meta('info')?.name);
    ok(kept === 'Kept Here', `${B}: the project is kept in the page's storage and comes back after a reload (${kept})`);
    ok(!errors.length, `${B}: nothing fails on the page${errors.length ? `: ${errors.slice(0, 3).join('; ')}` : ''}${observers.length ? ` (the observers that ran last: ${observers.slice(0, 2).join('; ')})` : ''}`);
    await context.close();
    await viewer(browser, B, name);
  } finally { await browser.close(); }
}

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log('\nALL PASS');
process.exit(0); // (the server is a child of this one: exiting stops it)
