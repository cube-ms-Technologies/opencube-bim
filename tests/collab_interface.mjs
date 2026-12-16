// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The interface's own listeners in the plugin contract: node tests/collab_interface.mjs
//
// The plugin contract asks that nothing writes to the document while it tells its listeners of a
// change, and that applying someone else's change makes no change of this copy's own
// (docs/COLLABORATION.md, rule 5). The listeners of the interface (the views, the panels,
// Properties, the Project Explorer, the ribbon's contextual tabs, the status bar and what plugins
// add) exist only in a browser, so this test opens the whole app in headless Chromium and, for the
// demo and the sample:
//   open      opens a view of every kind the project has (a plan, a 3D view, a section, a schedule,
//             a sheet, ...), side by side, and every panel, with a wall selected
//   edit      edits an element of every class (a note on it, then a move), each selected and shown
//             in Properties first; while the document tells its listeners of a change no transaction
//             may begin, and every change set it makes must be one of the edits (neither opening the
//             views and panels nor what they draw afterwards writes)
//   undo      undoes every edit and redoes it, the views now tabs of one frame, switched as it goes:
//             the same holds, and the elements are as before the edits, then as after them
//   arrive    a second copy of the project, opened the same way, receives those change sets while
//             its views are switched, one view opened and one closed, and each element is selected
//             as its changes arrive: it makes no change of its own (from the moment it is opened),
//             nothing begins while it tells its listeners, and it ends with the same elements as the
//             first copy
//   caught    a listener planted to write on a change, at once and on the next frame, is caught by
//             both checks, which name where it wrote
// No error may reach the page and none may be shown. Where a write is found, the check names the
// transaction and where it began. The views draw on animation frames, a second or more for a large
// project in a browser without a graphics card, so the test waits for one after every few changes.
// The open edition's tree has no demo: that part says so and is skipped. It needs Playwright with
// Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip, pageCoverage } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');
let browser;
try { browser = pageCoverage(await chromium.launch()); } catch (e) { skip(`Chromium cannot be started: ${String(e.message || e).split('\n')[0]}`); }

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const t0 = Date.now();
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));

const some = (list, n = 3) => list.slice(0, n).join('; ') + (list.length > n ? ` (and ${list.length - n} more)` : '');

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });

  // what the steps below share in the page (window.ci)
  const projects = await page.evaluate(async (base) => {
    const app = window.opencubeApp;
    while (document.querySelector('.modal-back')) app.dialogs.closeTop();
    const { Doc } = await import(`${base}/src/model/doc.js`);
    const { starters, viewKinds } = await import(`${base}/src/kernel/api.js`);
    const { moveElements } = await import(`${base}/src/model/ops.js`);
    const { wireSet } = await import(`${base}/src/kernel/sync.js`);
    const frames = (n = 1) => new Promise((r) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : r()); step(); });
    // where a transaction began or a change set was made: the app's own lines of the stack
    const where = () => (new Error().stack || '').split('\n').slice(1).map((s) => s.trim().replace(/^at /, '').replaceAll(base, ''))
      .filter((s) => /\/(src|plugins)\//.test(s) && !/\/src\/(model\/doc|core\/events)\.js/.test(s)).slice(0, 4).join(' < ') || 'code of no file of the app';
    // Watches a document for that contract: what begins while it tells its listeners
    // of a change, and every change set it makes, with whether it came from the test's own steps.
    const watch = (doc, who) => {
      const w = { during: [], sets: [], own: 0 };
      let telling = 0;
      const emit = doc.bus.emit.bind(doc.bus), begin = doc.begin.bind(doc);
      doc.bus.emit = (...args) => { telling++; try { return emit(...args); } finally { telling--; } };
      doc.begin = (...args) => { if (telling) w.during.push(`${who}: "${args[0]}" begun at ${where()}`); return begin(...args); };
      doc.bus.on('commit', (s) => w.sets.push({ set: wireSet(s), ours: w.own > 0, where: w.own > 0 ? '' : where() }));
      w.ours = (fn) => { w.own++; try { return fn(); } finally { w.own--; } };
      // what was found since a mark (w.mark()): transactions begun while telling, change sets not the test's
      w.mark = () => ({ during: w.during.length, sets: w.sets.length });
      w.since = (m) => ({ during: w.during.slice(m.during), others: w.sets.slice(m.sets).filter((s) => !s.ours).map((s) => `"${s.set.name}" made at ${s.where}`) });
      return w;
    };
    // errors the interface shows (a command that failed, say)
    const shown = [];
    const toast = app.ui.toast.bind(app.ui);
    app.ui.toast = (msg, kind) => { if (kind === 'err') shown.push(String(msg)); return toast(msg, kind); };
    // A view of every kind the project has that something shows (a section rather than an
    // elevation, the sheet with the most views on it), and no other: side by side, or as tabs of
    // one frame.
    const openViews = (doc, arrange) => {
      const on = new Map();
      for (const vp of doc.byCat('viewport')) on.set(vp.viewId, (on.get(vp.viewId) || 0) + 1);
      const pick = {};
      for (const v of doc.c.views.values()) {
        if (!viewKinds.get(v.kind)?.controller) continue;
        const cur = pick[v.kind];
        if (!cur || (v.kind === 'sheet' && (on.get(v.id) || 0) > (on.get(cur.id) || 0)) || (v.kind === 'section' && cur.elevation && !v.elevation)) pick[v.kind] = v;
      }
      const views = Object.values(pick);
      for (const v of views) { app.ui.openView(v.id); counted(app.ui.controllers.get(v.id)); }
      for (const id of [...app.ui.controllers.keys()]) if (!views.some((v) => v.id === id)) app.ui.closeView(id);
      if (arrange === 'tile') app.ui.win.tile(); else app.ui.win.tabs();
      return views;
    };
    // how many times each open view has drawn (draws.clear() starts the count again)
    const draws = new Map(), wrapped = new WeakSet();
    const counted = (c) => {
      if (!c || wrapped.has(c)) return;
      wrapped.add(c);
      const render = c.render.bind(c);
      c.render = (...args) => { draws.set(c.id, (draws.get(c.id) || 0) + 1); return render(...args); };
    };
    const fewest = () => Math.min(...[...app.ui.controllers.keys()].map((id) => draws.get(id) || 0));
    // the next open view made the active one, and the Model Tree and the Project Explorer (which
    // share a dock) brought to the front in turn
    let turn = 0;
    const nextView = () => {
      const ids = [...app.ui.controllers.keys()];
      app.ui.activateView(ids[++turn % ids.length]);
      if (app.ui.win.panels.has('tree')) app.ui.win.show(turn % 2 ? 'tree' : 'browser');
    };
    // Properties showing what is selected now (what its next frame would draw)
    const showProps = () => app.props.render();
    const elementsOf = (doc) => JSON.stringify(doc.toJSON().elements);
    window.ci = { Doc, starters, moveElements, frames, watch, shown, openViews, nextView, showProps, elementsOf, draws, fewest };
    return starters.entries().map(([id]) => id);
  }, base);

  let last = null;
  for (const name of ['demo', 'sample']) {
    if (!projects.includes(name)) { console.log(`SKIP the ${name}: this edition has no ${name} project`); continue; }
    last = name;

    // ---------------------------------------------------------------- open
    const opened = await page.evaluate(async (name) => {
      const app = window.opencubeApp, ci = window.ci;
      ci.shown.length = 0;
      const built = await ci.starters.get(name).build(app.identity);
      ci.snapshot = JSON.stringify(built.toJSON());
      const doc = new ci.Doc(JSON.parse(ci.snapshot), { clientId: 'uiedit', user: 'Editor' });
      ci.editor = ci.watch(doc, 'editor');
      app.ui.attachDoc(doc, { fresh: true });
      const views = ci.openViews(doc, 'tile');
      for (const id of app.ui.win.panels.keys()) app.ui.win.show(id);
      for (const id of ['properties', 'browser']) app.ui.win.show(id); // (in front of what shares their docks)
      // what plugins add that follows changes and is not a panel: the Area Metrics
      if (app.commands.get('metricsPanel') && !document.getElementById('ms-dash')) await app.commands.run('metricsPanel');
      app.ui.setSelection([doc.byCat('wall')[0].id]);
      await ci.frames(2);
      const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
      return {
        views: views.map((v) => `${v.kind} "${v.name}"`),
        drawn: views.filter((v) => shown(app.ui.controllers.get(v.id)?.el)).length,
        panels: [...app.ui.win.panels.keys()].filter((id) => shown(app.ui.win.itemEl(id))),
        // biome-ignore lint/performance/useDomNodeTextContent: what the panel shows, laid out (hidden rows left out, rows apart)
        props: /\bwall\b/i.test(document.getElementById('properties')?.innerText || ''),
        tab: app.ribbon.context?.title || '',
        status: app.ui.right.textContent,
        // biome-ignore lint/performance/useDomNodeTextContent: what the panel shows, not its hidden text
        explorer: (document.getElementById('browser')?.innerText || '').length > 0,
        metrics: shown(document.getElementById('ms-dash')),
      };
    }, name);
    ok(opened.views.length >= 3 && opened.drawn === opened.views.length && opened.panels.includes('properties') && opened.panels.includes('browser') && opened.props && opened.explorer && opened.tab && opened.status,
      `${name}: the interface is open: ${opened.views.join(', ')}, side by side (${opened.drawn} in sight); ${opened.panels.length} panels in sight (${opened.panels.join(', ')})${opened.metrics ? ' and the Area Metrics' : ''}; a wall selected: in Properties, the ribbon's "${opened.tab}" tab and the status bar's "${opened.status}"`);

    // ---------------------------------------------------------------- edit
    const edit = await page.evaluate(async (name) => {
      const app = window.opencubeApp, ci = window.ci, doc = app.doc;
      const w = ci.editor;
      ci.before = ci.elementsOf(doc);
      ci.draws.clear();
      const tabs = new Set();
      let edited = 0;
      for (const cat of [...new Set([...doc.elements()].map((e) => e.cat))].sort()) {
        const el = doc.byCat(cat)[0];
        if (!el || cat === 'level') continue;
        app.ui.setSelection([el.id]);
        ci.showProps();
        tabs.add(app.ribbon.context?.title);
        w.ours(() => doc.run(`Note on ${cat}`, () => doc.setEl(el.id, { comments: `checked by ${name}` })));
        try { w.ours(() => doc.run(`Move ${cat}`, () => ci.moveElements([el.id], [250, 0]))); } catch { /* a class that cannot be moved this way */ }
        ci.showProps();
        if (++edited % 15 === 0) await ci.frames(1);
      }
      await ci.frames(1);
      ci.after = ci.elementsOf(doc);
      return { edited, sets: w.sets.length, tabs: tabs.size, drew: ci.fewest(), ...w.since({ during: 0, sets: 0 }), shown: [...ci.shown] };
    }, name);
    ok(edit.edited > 10 && edit.sets >= edit.edited && edit.drew > 0, `${name}: ${edit.sets} change sets on elements of ${edit.edited} classes, each selected first (shown in Properties, and the ribbon's tab for it: ${edit.tabs} different ones), every view drawing ${edit.drew} times or more as they are made`);
    ok(!edit.during.length, `${name}: nothing begins a transaction while the document tells its listeners of a change${edit.during.length ? `: ${some(edit.during)}` : ''}`);
    ok(!edit.others.length, `${name}: every change set is one of the edits: neither opening the views and panels nor what they do after a change writes${edit.others.length ? `: ${some(edit.others)}` : ''}`);

    // ---------------------------------------------------------------- undo
    const undo = await page.evaluate(async () => {
      const app = window.opencubeApp, ci = window.ci, doc = app.doc, w = ci.editor;
      app.ui.win.tabs();
      ci.draws.clear();
      const n = w.sets.filter((s) => s.ours && s.set.kind === 'edit').length;
      const from = w.sets.length, mark = w.mark();
      let switched = 0;
      const step = async (cmd) => {
        for (let i = 1; i <= n; i++) { w.ours(() => app.commands.run(cmd)); if (i % 12 === 0) { ci.nextView(); switched++; } }
        await ci.frames(1);
      };
      await step('undo');
      const undone = ci.elementsOf(doc) === ci.before;
      await step('redo');
      const sets = w.sets.slice(from);
      return {
        n, switched, drew: ci.fewest(), undos: sets.filter((s) => s.set.kind === 'undo').length, redos: sets.filter((s) => s.set.kind === 'redo').length,
        undone, redone: ci.elementsOf(doc) === ci.after, ...w.since(mark), shown: [...ci.shown],
      };
    });
    ok(undo.undos === undo.n && undo.redos === undo.n && undo.undone && undo.redone && undo.drew > 0,
      `${name}: the ${undo.n} edits undone and redone with the interface open, switching views ${undo.switched} times (each drawing ${undo.drew} times or more): the elements are as before the edits, then as after them${undo.undone ? '' : ' (not as before)'}${undo.redone ? '' : ' (not as after)'}`);
    ok(!undo.during.length && !undo.others.length, `${name}: and nothing writes while undo and redo are told to the interface${undo.during.length || undo.others.length ? `: ${some([...undo.during, ...undo.others])}` : ''}`);

    // ---------------------------------------------------------------- arrive
    const arrive = await page.evaluate(async () => {
      const app = window.opencubeApp, ci = window.ci, A = app.doc;
      const sets = ci.editor.sets.map((s) => s.set);
      const B = new ci.Doc(JSON.parse(ci.snapshot), { clientId: 'uirecv', user: 'Receiver' });
      const w = ci.watch(B, 'receiver');
      ci.receiver = w;
      app.ui.attachDoc(B, { fresh: true });
      const views = ci.openViews(B, 'tabs');
      await ci.frames(1);
      ci.draws.clear();
      // a view not open yet, opened half way and closed later
      const extra = [...B.c.views.values()].find((v) => !app.ui.controllers.has(v.id) && (v.kind === 'plan' || v.kind === '3d'));
      let switched = 0, k = 0;
      for (const set of sets) {
        const id = set.ops.find((o) => o.coll === 'elements')?.id;
        const select = id && B.el(id) && !app.selection.has(id);
        if (select) { app.ui.setSelection([id]); ci.showProps(); }
        B.applyRemote(set);
        if (select) ci.showProps();
        k++;
        if (extra && k === Math.floor(sets.length / 2)) app.ui.openView(extra.id);
        if (extra && k === Math.floor((sets.length * 3) / 4)) app.ui.closeView(extra.id);
        if (k % 4 === 0) { ci.nextView(); switched++; }
        if (k === Math.floor(sets.length / 2)) await ci.frames(1);
      }
      await ci.frames(1);
      return {
        sets: sets.length, switched, drew: ci.fewest(), views: views.length + (extra ? 1 : 0), own: w.since({ during: 0, sets: 0 }).others, during: w.during,
        same: ci.elementsOf(B) === ci.elementsOf(A), shown: [...ci.shown], modals: document.querySelectorAll('.modal-back').length,
      };
    });
    ok(arrive.sets > 0 && arrive.same && arrive.drew > 0, `${name}: the ${arrive.sets} change sets reach a second copy with ${arrive.views} views open (switched ${arrive.switched} times, one opened and closed as they arrive, each drawing ${arrive.drew} times or more), which then holds the same elements`);
    ok(!arrive.own.length, `${name}: applying someone else's change makes no change of the receiver's own, with the interface open (nor does opening it)${arrive.own.length ? `: ${some(arrive.own)}` : ''}`);
    ok(!arrive.during.length, `${name}: and nothing begins a transaction while the receiver tells its listeners of a change${arrive.during.length ? `: ${some(arrive.during)}` : ''}`);
    const shown = [...new Set([...edit.shown, ...undo.shown, ...arrive.shown])];
    ok(!errors.length && !shown.length && !arrive.modals, `${name}: no error reaches the page, none is shown, and no dialog is left open${errors.length ? `: ${some(errors)}` : ''}${shown.length ? `; shown: ${some(shown)}` : ''}${arrive.modals ? `; ${arrive.modals} dialogs open` : ''}`);
    errors.length = 0;
  }

  // ---------------------------------------------------------------- caught
  // (on the last project's receiver: a listener that writes on someone else's change, at once and on
  // the next frame, is what the checks above would report)
  if (last) {
    const caught = await page.evaluate(async () => {
      const app = window.opencubeApp, ci = window.ci, B = app.doc, w = ci.receiver;
      const el = [...B.elements()].find((e) => e.cat === 'wall') || [...B.elements()].find((e) => e.cat !== 'level');
      const off = app.bus.on('docchange', (evt) => {
        if (evt.kind !== 'remote') return;
        B.run('Written at once', () => B.setEl(el.id, { comments: 'at once' }));
        requestAnimationFrame(() => B.run('Written on a frame', () => B.setEl(el.id, { comments: 'on a frame' })));
      });
      const other = new ci.Doc(JSON.parse(JSON.stringify(B.toJSON())), { clientId: 'uiplant', user: 'Other' });
      other.bus.on('commit', (s) => B.applyRemote(s));
      other.run('A change from elsewhere', () => other.setEl(el.id, { mark: 'from elsewhere' }));
      off();
      await ci.frames(2);
      return { during: w.during, own: w.sets.map((s) => `"${s.set.name}" made at ${s.where}`) };
    });
    const atOnce = caught.during.find((d) => d.includes('Written at once') && d.includes('/src/ui/shell.js'));
    const onFrame = caught.own.find((d) => d.includes('Written on a frame'));
    ok(atOnce && onFrame && caught.own.some((d) => d.includes('Written at once')),
      `${last}: a listener planted to write on someone else's change is caught, where it wrote at once (${atOnce ? atOnce.split(' begun at ')[1] : 'not caught'}) and on the next frame (${onFrame ? 'caught' : 'not caught'})`);
  }
} finally {
  await browser.close();
  server.kill();
}

console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
