// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A project closed is let go: node tests/project_close.mjs
//
// When another project is opened (docattach), nothing keeps the one before. The regen keeps no grid of its walls,
// columns and beams, no terrain's surface (what arch-walls, struct-framing and civil-terrain keep on it) and no
// revision of its elements; the 3D scene keeps none of its meshes, no merged batch (their buffers are let go on the
// GPU as well), none of the parts kept for drawing its elements again, and nothing of the sync, frame and picking
// index it last made; a section keeps none of its cuts; the Project Explorer's listeners keep none of the projects
// it showed; and neither its autosave nor its picture for the start screen, both made, hold it. The project open at
// start (the sample project, with a terrain added) is shown in a plan, the 3D view
// and a section; then another is opened as Open opens one, and a garbage collection (Chromium with --expose-gc)
// takes the first project, every one of its elements, and the parts kept for one of its walls. Then an IFC file
// imported on the page: the page lets web-ifc go once it is read (its WebAssembly memory, the size of the largest
// file read, with it), and a second import loads it again. Last, the start panel (no view open) is shown and
// hidden twice, a recent project of 4 MB more the second time, and the heap is where it was: the panel keeps
// the recent projects' names, and reads the one clicked from storage.
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import { skip } from './support.mjs';
import { writeIFC } from '../tools/make-big-ifc.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));

const browser = await chromium.launch({ args: ['--js-flags=--expose-gc'] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  // (a boolean: a handle to the view itself would keep it, and its project, alive)
  await page.waitForFunction(() => !!(window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView), null, { timeout: 60000 });
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });
  // the active view has drawn everything (the 3D view: its elements synced and its batches built)
  await page.evaluate(() => {
    const app = window.opencubeApp, sc = app.scene3d;
    const drawn = (c) => !c.frame && (c.kind === '3d' ? !c.building && !sc.syncJob && !sc.batchesLeft : !c.baseDirty);
    window.shown = async () => { for (let i = 0; i < 1200 && app.ui.activeView && !drawn(app.ui.activeView); i++) await new Promise((r) => requestAnimationFrame(r)); };
  });

  // ------------------------------------------------------------------ the first project, drawn
  const first = await page.evaluate(async () => {
    const app = window.opencubeApp, sc = app.scene3d;
    const { getParts } = await import('/src/views/scene3d.js');
    const { actions } = await import('/src/kernel/actions.js');
    await actions.run('civil.importPoints', { text: '1 500100 200100 10.0\n2 500140 200100 10.5\n3 500100 200130 11.2\n4 500140 200130 12.0' });
    const views = [...app.doc.c.views.values()];
    app.ui.openView(views.find((v) => v.kind === 'plan').id); await window.shown();
    app.commands.run('view3d'); await window.shown();
    app.ui.openView(views.find((v) => v.kind === 'section' && !v.elevation).id); await window.shown();
    // (both are done by themselves, seconds later: a test that ran fast enough did not see what they keep)
    await app.files.autosaveNow(); await (await import('/src/ui/pictures.js')).takePicture();
    const wall = app.doc.byCat('wall')[0], g = app.regen.get(wall.id);
    const parts = getParts(wall, g, 'medium');
    const geometries = [...sc.batches.chunks.values()].flat().map((c) => c.obj?.geometry).filter(Boolean);
    window.held = { doc: new WeakRef(app.doc), els: [...app.doc.elements()].map((e) => new WeakRef(e)), parts: new WeakRef(parts), disposed: 0 };
    for (const geo of geometries) geo.addEventListener('dispose', () => { window.held.disposed++; });
    return {
      els: window.held.els.length, chunks: geometries.length, objs: sc.objs.size, parts: getParts(wall, g, 'medium') === parts,
      wallGrid: app.regen.wallGrid?.doc === app.doc, framingGrid: !!app.regen.framingGrid?.items.length, ground: app.regen.ground?.existing.size || 0,
    };
  });
  ok(first.els > 100 && first.objs > 100 && first.chunks > 0 && first.parts && first.wallGrid && first.framingGrid && first.ground === 1,
    `the first project is drawn: ${first.objs} elements in 3D, merged into ${first.chunks} chunks, their parts kept; the regen keeps the grids of its walls and its framing, and its terrain's surface`);

  // ------------------------------------------------------------------ another project opened, as Open opens one
  const opened = await page.evaluate(async () => {
    const app = window.opencubeApp, sc = app.scene3d;
    const { newProject } = await import('/src/model/template.js');
    const doc = await app.files.loadProject({ json: newProject(app.identity, { name: 'Second' }).toJSON() }, 'Second');
    // (as it is opened: before the 3D view draws again, which would build its batches anew)
    return { open: !!doc && app.doc === doc, objs: sc.objs.size, batches: sc.batches.stats(), disposed: window.held.disposed };
  });
  // the first project is let go before any 3D view draws the second (what the 3D scene's last sync was for holds nothing of it)
  const early = await page.evaluate(async () => {
    for (let i = 0; i < 4; i++) { window.gc(); await new Promise((r) => setTimeout(r, 50)); }
    return { doc: !window.held.doc.deref(), els: window.held.els.filter((w) => w.deref()).length };
  });
  ok(early.doc && early.els === 0, `before the 3D view draws the second project, a garbage collection takes the first (${early.doc ? 'project gone' : 'project kept'}, ${early.els} of ${first.els} elements kept)`);
  const second = await page.evaluate(async (opened) => {
    const app = window.opencubeApp;
    app.commands.run('view3d'); await window.shown();
    return {
      ...opened,
      wallGrid: !app.regen.wallGrid || app.regen.wallGrid.doc === app.doc, framingGrid: !app.regen.framingGrid || app.regen.framingGrid.items.every((it) => app.doc.el(it.el.id) === it.el), ground: app.regen.ground?.existing.size || 0,
      revs: [...app.regen.rev.keys()].filter((id) => !app.doc.el(id)).length,
    };
  }, opened);
  ok(second.open && second.objs === 0 && second.batches.chunks === 0 && second.batches.members === 0 && second.disposed === first.chunks,
    `another project opened, the 3D scene holds none of the first's elements and no batch, and every chunk's buffers were let go (${second.disposed} of ${first.chunks}; ${JSON.stringify(second.batches)})`);
  ok(second.wallGrid && second.framingGrid && second.ground === 0 && second.revs === 0, `the regen keeps no grid of the first project's walls or framing, nor its terrain's surface or its elements' revisions (${JSON.stringify(second)})`);

  // ------------------------------------------------------------------ the first project is let go
  const gone = await page.evaluate(async () => {
    for (let i = 0; i < 4; i++) { window.gc(); await new Promise((r) => setTimeout(r, 50)); }
    const { held } = window;
    return { doc: !held.doc.deref(), els: held.els.filter((w) => w.deref()).length, parts: !held.parts.deref() };
  });
  ok(gone.doc && gone.els === 0, `a garbage collection takes the first project and its elements (${gone.doc ? 'project gone' : 'project kept'}, ${gone.els} of ${first.els} elements kept)`);
  ok(gone.parts, 'and the parts kept for drawing one of its walls again');

  // ------------------------------------------------------------------ an IFC file imported on the page, then another
  const OUT = fileURLToPath(new URL('out/', import.meta.url));
  mkdirSync(OUT, { recursive: true });
  await writeIFC({ discipline: 'architecture', mb: 0.3, out: `${OUT}arch-close.ifc`, seed: 11 });
  const ifcText = readFileSync(`${OUT}arch-close.ifc`, 'utf8');
  const ifc = await page.evaluate(async (text) => {
    const app = window.opencubeApp;
    const { importOnPage } = await import('/plugins/io-ifc-import/ifcImportDialog.js');
    const { loadWebIFC } = await import('/plugins/io-ifc-import/ifcImport.js');
    const { newProject } = await import('/src/model/template.js');
    const read = async () => { const doc = newProject(app.identity, { name: 'IFC', levels: [] }); const res = await importOnPage(new File([text], 'arch-close.ifc'), doc, { mode: 'native', say() {} }); return res ? doc.byCat('wall').length : 0; };
    // (weak references taken in a function of their own: a variable of this one would keep it while it waits)
    const [held, memory] = await (async () => { const { api } = await loadWebIFC(); return [new WeakRef(api), new WeakRef(api.wasmModule.HEAPU8.buffer)]; })();
    const walls = await read();
    for (let i = 0; i < 4; i++) { window.gc(); await new Promise((r) => setTimeout(r, 50)); } // (a deref before would keep it until the next task)
    const gone = !held.deref() && !memory.deref();
    return { walls, gone, again: await read() };
  }, ifcText);
  ok(ifc.walls > 0 && ifc.gone, `an IFC file imported on the page (${ifc.walls} walls), web-ifc is let go and a garbage collection takes its memory`);
  ok(ifc.again === ifc.walls, `a second import loads it again and reads the file as the first did (${ifc.again} walls)`);

  // ------------------------------------------------------------------ the start panel, shown and hidden twice
  // (it stays while hidden: what it keeps of the recent projects is their names, not their text)
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await page.evaluate(async () => { for (let i = 0; i < 4; i++) { window.gc(); await new Promise((r) => setTimeout(r, 50)); } });
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  const MB = 1 << 20;
  const startOnce = (k) => page.evaluate(async (k) => {
    const app = window.opencubeApp;
    const { newProject } = await import('/src/model/template.js');
    // a recent project of 4 MB of text, kept in the page's storage as Open keeps one
    const doc = newProject(app.identity, { name: `Recent ${k}`, levels: [] });
    doc.info.address = String.fromCharCode(97 + k).repeat(4 << 20);
    await app.files.remember(doc);
    const el = app.ui.startPage;
    await app.files.renderStart(el);
    el.classList.add('hidden');
    return el.querySelectorAll('.recent-item').length;
  }, k);
  const shownFirst = await startOnce(1);
  const h1 = await heap();
  const shownSecond = await startOnce(2);
  const h2 = await heap();
  ok(shownFirst >= 1 && shownSecond === shownFirst + 1 && h2 - h1 < 2 * MB,
    `the start panel, shown and hidden again with one more recent project of 4 MB, keeps none of their text (${shownSecond} recent projects; the heap ${((h2 - h1) / MB).toFixed(1)} MB above where it was)`);
  const reopened = await page.evaluate(async () => {
    const app = window.opencubeApp, el = app.ui.startPage;
    app.files.confirmDiscard = async () => true; // (this page's project is not worth keeping)
    const item = [...el.querySelectorAll('.recent-item')].find((b) => b.textContent.includes('Recent 2'));
    item.click();
    for (let i = 0; i < 200 && app.doc.info.name !== 'Recent 2'; i++) await new Promise((r) => setTimeout(r, 50));
    return { name: app.doc.info.name, text: app.doc.info.address?.length };
  });
  ok(reopened.name === 'Recent 2' && reopened.text === 4 << 20, `a recent project clicked on the start panel is read from storage and opened (${reopened.name}, ${reopened.text} characters)`);
} finally {
  await browser.close();
  server.kill();
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
