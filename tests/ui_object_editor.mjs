// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Object Editor and Custom Objects, used through their windows and dialogs in a browser:
//   node tests/ui_object_editor.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium:
//   - New Object (File menu) offers each template with its own layers; the table it opens shows its
//     types, forms, properties and size, and is not in the project yet
//   - a property's value changes the forms that use it, and its material theirs; another type shows
//     its own size; types are added, renamed and deleted, and a name already used is refused
//   - a click on the table in the 3D view's Top view selects its top
//   - forms and plan symbols clicked in the Plan, Front and Right views (box, cylinder, extrusion,
//     blend, revolve, sweep, a void, line, circle, arc) take the points clicked, a void cuts the top
//     it reaches, and a plan symbol is refused in the Front view
//   - a selected form's fields show what their formulas give; a number typed replaces a formula and
//     a word is refused; mirrored copies, copies, Move and a drag in the Plan view put the form where
//     they say; the eye hides a form
//   - Undo and Redo step through the editor's changes and leave the project's undo as it was
//   - Object Types: a type's value, a new property and its kind, a property renamed everywhere it is
//     used, one in use deleted only when confirmed, a type duplicated and deleted from its menu
//   - minimised to a bar and floating, the editor keeps the object, and floating it has the keyboard
//     only while it is the one clicked; Save writes the object's file
//   - Add to Project loads it with its types as one undo step; an element placed with Place Object
//     takes its size and follows it when it is changed and added again; while the editor is minimised
//     the project has the keyboard (Escape ends Place Object); closing with changes not added asks first
//   - Load Object takes the saved file as a new object beside the loaded one, or over it
//   - Edit Object on a placed element opens its object; on a door of a built-in type it opens an
//     editable copy, and the door switches to it once it is added
//   - Custom Object: its layer and properties, its name, an extrusion sketched in the plan, its End
//     in Properties, Object Types, Finish Object as one undo step, and Cancel Object putting back a
//     form deleted while editing
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip, pageCoverage } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); });
});
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
const browser = pageCoverage(await chromium.launch());
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });
  // What the checks read in the page: the open editor (objectEditorForTests), a mesh's extents and
  // volume, and the toasts, kept to be read here and not shown (they would sit over the views clicked).
  await page.evaluate(() => {
    const A = window.opencubeApp;
    const t = { toasts: [] };
    window.oeTest = t;
    A.ui.toast = (m) => { t.toasts.push(m); };
    A.snaps.enabled = false; // (the points clicked in the project's views are the points it takes)
    t.oe = async () => (await import('/plugins/object-editor/editor.js')).objectEditorForTests();
    const r3 = (x) => Math.round(x * 1000) / 1000;
    t.ext = (pos) => {
      if (!pos?.length) return {};
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i += 3) {
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
      }
      let v = 0;
      for (let i = 0; i + 8 < pos.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.slice(i, i + 9);
        v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
      }
      return { lo: lo.map(r3), hi: hi.map(r3), vol: Math.round(Math.abs(v / 6)) };
    };
    const txt = (el) => (el ? el.textContent.trim() : null);
    const value = (i) => (!i ? null : i.matches('input[type=checkbox]') ? i.checked : i.matches('input, select') ? i.value : txt(i));
    // once the page has drawn what was last done: the editor draws its views in the next frame and its
    // Properties in a task of their own after an edit (a wait of so many milliseconds is too short on a busy machine)
    t.drawn = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    t.state = async () => {
      await t.drawn();
      const o = await t.oe();
      if (!o) return null;
      const e = o.ed;
      return {
        fam: structuredClone(e.fam), typeIdx: e.typeIdx, sel: e.sel, tool: e.tool, mode: e.mode,
        forms: e.ev.solids.map((s) => ({
          i: s.index, err: s.error || s.cutError || '', hidden: !!s.hidden, void: !!s.void, mat: s.part?.mat, ...t.ext((s.part || s.voidPart)?.pos),
        })),
        state: txt(e.stateEl), info: txt(e.infoEl), errs: txt(e.errEl), prompt: txt(e.promptEl),
        tree: [...e.treeEl.querySelectorAll('.fe-node')].map(txt), heads: [...e.treeEl.querySelectorAll('.fe-tree-h')].map(txt),
        props: Object.fromEntries([...e.propsEl.querySelectorAll('.fe-prow')]
          .map((r) => [txt(r.querySelector('label')), value(r.querySelector('input, select, .fe-ro, .mat-pick'))])),
        phead: txt(e.propsEl.querySelector('.fe-phead')), types: [...e.typesEl.querySelectorAll('option')].map(txt),
        undoOff: e.undoBtn.disabled, redoOff: e.redoBtn.disabled, hidden: e.root.hidden, chip: txt(e.chip), style: e.root.style.width,
      };
    };
    // Object Types: its columns (the current type marked *) and its rows of values; a row marked to be found
    t.types = () => ({
      cols: [...document.querySelectorAll('.fe-tt thead th.fe-tt-type')]
        .map((th) => `${txt(th.querySelector('span'))}${th.classList.contains('cur') ? '*' : ''}`),
      rows: Object.fromEntries([...document.querySelectorAll('.fe-tt tbody tr:not(.group)')].map((r) => {
        const c = [...r.children], q = (i, sel) => c[i].querySelector(sel);
        const values = c.slice(4, -1).map((td) => value(td.querySelector('input, .mat-pick')));
        return [q(0, 'input').value, [q(1, 'select').value, q(2, 'select').value, q(3, 'input').checked, ...values]];
      })),
    });
    t.mark = (sel, test) => {
      document.querySelectorAll('[data-t]').forEach((x) => { x.removeAttribute('data-t'); });
      const el = [...document.querySelectorAll(sel)].find(test);
      if (el) el.dataset.t = 'here';
      return !!el;
    };
    // a placed object's size, and that of its first form (the table's top), from its geometry in the project
    t.placed = (id) => {
      const g = A.regen.get(id), e = t.ext(g?.family?.parts?.[0]?.pos), b = g?.bbox, r = Math.round;
      return g && { top: [r(e.hi[0] - e.lo[0]), r(e.hi[1] - e.lo[1])].join(' x '), size: b && [r(b.maxX - b.minX), r(b.maxY - b.minY)].join(' x ') };
    };
    // a model point of the project's active view, at the nearest whole pixel, and the model point that pixel is
    t.viewAt = (p) => {
      const v = A.ui.activeView, r = v.over.getBoundingClientRect(), s = v.toScreen(p);
      const X = Math.round(r.left + s[0]), Y = Math.round(r.top + s[1]);
      return { X, Y, p: v.toModel(X - r.left, Y - r.top) };
    };
  });
  const st = () => page.evaluate(() => window.oeTest.state());
  const toasts = () => page.evaluate(() => window.oeTest.toasts.splice(0));
  const undoNames = () => page.evaluate(() => window.opencubeApp.doc.undoStack.map((u) => u.name));
  const exact = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  const button = (scope, label) => page.locator(`${scope} button`).filter({ hasText: exact(label) }).first();
  const fe = (label) => button('.fe-ribbon', label).click(); // the editor's ribbon
  const rib = (label) => button('#ribbon', label).click(); // the project's ribbon
  const topDialog = () => page.locator('.modal-back').last().locator('.dialog');
  const dialogTitle = () => page.evaluate(() => [...document.querySelectorAll('.dialog .dialog-head span')].map((s) => s.textContent).pop() || null);
  // (a dialog puts the focus in its first field a moment after it opens: fields are filled once it has)
  const ready = () => page.waitForFunction(() => [...document.querySelectorAll('.dialog')].pop()?.contains(document.activeElement));
  const answer = async (text) => {
    await ready();
    if (text != null) await topDialog().locator('input[type=text]').first().fill(text);
    await topDialog().locator('.dialog-foot .btn.primary').click();
  };
  const cancel = () => topDialog().locator('.dialog-foot .btn:not(.primary)').last().click();
  // (and once the page has drawn it: Properties drawn again after a field is typed into another one would take what is typed there away)
  const typeInto = async (locator, text) => { await locator.fill(text); await locator.press('Enter'); await page.evaluate(() => window.oeTest.drawn()); };
  const prop = (label) => page.locator('.fe-props .fe-prow').filter({ has: page.locator('label', { hasText: exact(label) }) }).locator('input, select').first();
  const treeNode = (name) => page.locator('.fe-tree .fe-node').filter({ has: page.locator('.fe-node-n', { hasText: exact(name) }) });
  // a point of one of the editor's drawing views, clicked (each snaps to the view's grid of 50 at this size)
  const paneAt = (kind, p) => page.evaluate(async ([k, q]) => {
    await window.oeTest.drawn(); // (a view fitted or resized in the next frame has its scale from then)
    const pane = (await window.oeTest.oe()).ed.panes[k], r = pane.cv.getBoundingClientRect(), s = pane.toS(q);
    return [r.left + s[0], r.top + s[1]];
  }, [kind, p]);
  const clickPane = async (kind, ...pts) => { for (const p of pts) { const [x, y] = await paneAt(kind, p); await page.mouse.click(x, y); } };
  const doc = (fn, arg) => page.evaluate(fn, arg);

  // ------------------------------------------------------------------ New Object: the template and its layer
  await page.click('#file-btn');
  await page.click('[role=menu] [role=menuitem]:has-text("New Object")');
  await page.waitForSelector('.dialog');
  const tplDialog = await page.evaluate(() => {
    const [tpl, layer] = document.querySelectorAll('.dialog select');
    const read = () => [...layer.options].map((o) => o.value);
    const out = { title: document.querySelector('.dialog .dialog-head span').textContent, templates: [...tpl.options].map((o) => o.textContent) };
    out.furniture = read();
    tpl.value = 'door'; tpl.dispatchEvent(new Event('change'));
    out.door = read();
    tpl.value = 'furniture'; tpl.dispatchEvent(new Event('change'));
    return out;
  });
  ok(tplDialog.title === 'New Object - Select Template' && tplDialog.templates.join() === 'Furniture (Table),Door (Single Swing),Window (Fixed / Casement)'
    && tplDialog.door.join() === 'Doors' && tplDialog.furniture.includes('Equipment') && tplDialog.furniture.length === 6,
  `New Object offers three templates (${tplDialog.templates.join(', ')}); a door's only layer is Doors, `
    + `furniture has ${tplDialog.furniture.length} (${tplDialog.furniture.slice(0, 3).join(', ')}, ...)`);
  await page.selectOption('.dialog select >> nth=1', 'Equipment');
  await answer();
  await page.waitForSelector('.fe-root');
  let s = await st();
  ok(s.fam.name === 'Table - Rectangular' && s.fam.category === 'Equipment' && s.state === 'Not in the project yet'
    && s.types.join() === '1200 x 700mm,1800 x 900mm' && s.tree.join() === 'Top,Leg 1,Leg 2,Leg 3,Leg 4'
    && s.info === '2 types · 6 properties · 5 forms · 1200 x 700 x 750' && s.errs === 'No errors' && s.undoOff,
  `the table opens on the layer chosen (${s.fam.category}), ${s.state.toLowerCase()}: ${s.types.length} types, `
    + `forms ${s.tree.join(', ')}; "${s.info}", ${s.errs}`);
  ok(s.props.Width === '1200' && s.props.Depth === '700' && s.props['Leg Size'] === '60' && s.phead.endsWith('Table - Rectangular'),
    `with nothing selected, Properties shows the first type's values (Width ${s.props.Width}, Depth ${s.props.Depth}, Leg Size ${s.props['Leg Size']})`);
  const undoBefore = (await undoNames()).length;
  // the project's object definitions, but for those the sample has (its trees, hedges and solar panels are custom objects)
  await doc(() => {
    const own = new Set(window.opencubeApp.doc.c.families.keys());
    window.oeAdded = () => [...window.opencubeApp.doc.c.families.values()].filter((f) => !own.has(f.id));
  });

  // ------------------------------------------------------------------ a property's value, a material, the types
  await typeInto(prop('Width'), '1500');
  s = await st();
  const top0 = s.forms[0];
  ok(s.info.endsWith('1500 x 700 x 750') && top0.hi[0] - top0.lo[0] === 1500 && s.forms[2].hi[0] === 750 && !s.undoOff && s.fam.types[0].values.Width === 1500,
    `Width 1500 typed in Properties widens the top to ${top0.hi[0] - top0.lo[0]} and moves the right legs out to ${s.forms[2].hi[0]} `
      + `("${s.info}"); Undo is on`);
  await page.locator('.fe-props .mat-pick').click();
  await page.locator('.mat-menu input[type=search]').fill('screed');
  const matName = await page.locator('.mat-menu .mi .mat-nm').first().textContent();
  await page.locator('.mat-menu .mi').first().click();
  s = await st();
  const matId = s.fam.types[0].values.Material;
  ok(/screed/i.test(matName) && s.forms.every((f) => f.mat === matId) && s.props.Material === matName,
    `a material picked for the type (${matName}) is every form's, through its Material property (${s.forms.map((f) => f.mat).join(', ')})`);
  await page.selectOption('.fe-types select', '1');
  s = await st();
  ok(s.typeIdx === 1 && s.info.endsWith('1800 x 900 x 750') && s.props.Width === '1800', `the second type shows its own size: "${s.info}"`);
  await button('.fe-types', 'New').click();
  ok(await dialogTitle() === 'New Type', 'New asks the new type\'s name');
  await answer('Bench');
  await button('.fe-types', 'Rename').click();
  await answer('Long Bench');
  s = await st();
  const bench = s.fam.types[2];
  ok(s.types.join() === '1200 x 700mm,1800 x 900mm,Long Bench' && s.typeIdx === 2 && bench.values.Width === 1800 && bench.values.Depth === 900,
    `a new type starts from the current type's values and is renamed (${s.types.join(', ')}; ${bench.values.Width} x ${bench.values.Depth})`);
  await toasts();
  await button('.fe-types', 'New').click();
  await answer('1200 x 700mm');
  const refused = await toasts();
  await button('.fe-types', 'Delete').click();
  s = await st();
  ok(refused.includes('A type with that name already exists.') && s.types.join() === '1200 x 700mm,1800 x 900mm' && s.typeIdx === 0,
    `a type named as another is refused ("${refused[0]}"), and Delete takes the current type away (${s.types.join(', ')})`);

  // ------------------------------------------------------------------ the 3D view picks forms
  await button('.fe-pane[data-pane="3d"]', 'Top').click();
  const glBox = await page.locator('.fe-gl canvas').boundingBox();
  await page.mouse.click(glBox.x + glBox.width / 2, glBox.y + glBox.height / 2);
  s = await st();
  ok(s.sel?.kind === 'solid' && s.sel.i === 0 && s.phead.endsWith('Top') && s.tree.length === 5,
    `a click on the table in the 3D view's Top view selects its top (${JSON.stringify(s.sel)}, Properties of "${s.phead}")`);
  await page.keyboard.press('Escape');
  s = await st();
  ok(s.sel === null && s.phead.endsWith('Table - Rectangular'), 'Escape lets the selection go, and Properties shows the type\'s values again');

  // ------------------------------------------------------------------ forms and plan symbols, clicked in the views
  await fe('Box');
  ok((await st()).prompt.startsWith('Box: click two opposite corners'), 'the Box tool says what to click');
  await clickPane('plan', [900, 500], [1100, 800]);
  s = await st();
  let f = s.fam.solids[5];
  ok(f?.kind === 'box' && f.name === 'Box 6' && [f.x, f.y, f.z, f.w, f.d, f.h].join() === '1000,650,0,200,300,300' && s.forms[5].hi.join() === '1100,800,300',
    `a box clicked in the Plan view between (900, 500) and (1100, 800) is ${f?.w} x ${f?.d}, centred at (${f?.x}, ${f?.y}), ${f?.h} high, `
      + `named after the table's 5 ("${f?.name}")`);
  await fe('Cylinder');
  await clickPane('front', [-1100, 200], [-1000, 200]);
  s = await st();
  f = s.fam.solids[6];
  ok(f?.kind === 'cylinder' && f.axis === 'y' && f.r === '100' && f.cx === '-1100' && f.cz === '200'
    && near(s.forms[6].lo[0], -1200, 0.5) && near(s.forms[6].hi[2], 300, 0.5),
  `a cylinder clicked in the Front view (centre, then a point on it) runs front to back, radius ${f?.r} about (${f?.cx}, ${f?.cz})`);
  await fe('Extrusion');
  await clickPane('side', [600, 0], [900, 0], [900, 400]);
  await page.keyboard.press('Enter');
  s = await st();
  f = s.fam.solids[7];
  ok(f?.kind === 'extrusion' && f.plane === 'side' && JSON.stringify(f.profile) === '[["600","0"],["900","0"],["900","400"]]'
    && s.forms[7].lo.join() === '-50,600,0' && s.forms[7].hi.join() === '50,900,400',
  `an extrusion clicked in the Right view (three corners, then Enter) is that triangle (${JSON.stringify(f?.profile)}), 100 deep across X`);
  await fe('Blend');
  await clickPane('plan', [-1200, -900], [-900, -900], [-900, -600], [-1200, -600]);
  await page.keyboard.press('Enter');
  ok((await st()).prompt.startsWith('Blend: now sketch the top loop'), 'a blend asks for its top once its base is closed');
  await clickPane('plan', [-1100, -800], [-1000, -800], [-1000, -700], [-1100, -700]);
  await page.keyboard.press('Enter');
  s = await st();
  f = s.fam.solids[8];
  ok(f?.kind === 'blend' && f.base.length === 4 && f.top.length === 4 && !s.forms[8].err
    && s.forms[8].lo.join() === '-1200,-900,0' && s.forms[8].hi.join() === '-900,-600,300',
  `a blend from a 300 square base to a 100 square top is ${s.forms[8].hi[2]} high, `
    + `from (${s.forms[8].lo.slice(0, 2)}) to (${s.forms[8].hi.slice(0, 2)})`);
  await fe('Revolve');
  await clickPane('front', [-1300, 0], [-1300, 400]);
  await clickPane('front', [-1300, 0], [-1200, 0], [-1300, 400]);
  await page.keyboard.press('Enter');
  s = await st();
  f = s.fam.solids[9];
  const cone = Math.PI * 100 * 100 * 400 / 3;
  ok(f?.kind === 'revolve' && f.axis.length === 2 && s.forms[9].lo[0] === -1400 && s.forms[9].hi[0] === -1200 && s.forms[9].hi[2] === 400
    && Math.abs(s.forms[9].vol / cone - 1) < 0.03,
  `a triangle revolved about an upright axis in the Front view is a cone, ${s.forms[9].vol} mm³ (${Math.round(cone)} for a true one)`);
  await fe('Sweep');
  await clickPane('plan', [-1200, 900], [-600, 900]);
  await page.keyboard.press('Enter');
  s = await st();
  f = s.fam.solids[10];
  ok(f?.kind === 'sweep' && f.path.length === 2 && f.closed === false && s.forms[10].lo[0] === -1200 && s.forms[10].hi[0] === -600 && s.forms[10].hi[2] === 50,
    `a sweep along a path clicked in the Plan view runs ${s.forms[10].hi[0] - s.forms[10].lo[0]} along it, its 50 x 50 profile sitting on it`);
  await fe('Make voids');
  ok(await button('.fe-ribbon', 'Making voids').count() === 1 && (await st()).prompt.includes('(void: it cuts the solids it reaches)'),
    'Make voids turns the forms into voids, and says so');
  await fe('Box');
  await clickPane('front', [-100, 600], [100, 800]);
  await fe('Making voids');
  s = await st();
  f = s.fam.solids[11];
  ok(f?.void === true && f.name === 'Void Box 1' && s.heads.some((x) => x.startsWith('Voids')) && s.forms[0].vol === 1500 * 700 * 30 - 200 * 100 * 30
    && s.forms[0].lo.join() === top0.lo.join() && s.forms[0].hi.join() === top0.hi.join(),
  `a void box through the top in the Front view cuts 200 x 100 out of it: ${s.forms[0].vol} mm³ of top left, `
    + `listed under "${s.heads.find((x) => x.startsWith('Voids'))}"`);
  await fe('Line');
  await clickPane('plan', [300, -1000], [700, -1000]);
  await page.keyboard.press('Escape');
  await fe('Circle');
  await clickPane('plan', [-500, -1000], [-400, -1000]);
  await fe('Arc');
  await clickPane('plan', [100, 1000], [200, 1000], [100, 1100]);
  await toasts();
  await fe('Line');
  await clickPane('front', [0, 1000]);
  const notFront = await toasts();
  await page.keyboard.press('Escape');
  s = await st();
  const [ln, ci, ar] = s.fam.symbolic;
  ok(s.fam.symbolic.length === 3 && ln.t === 'line' && ln.a.join() === '300,-1000' && ln.b.join() === '700,-1000' && ci.t === 'circle' && ci.r === '100'
    && ar.t === 'arc' && ar.a0 === '0' && ar.a1 === '90' && s.heads.some((x) => x.startsWith('Plan Symbols')) && s.tool === 'select',
  `plan symbols clicked in the Plan view: a line (${ln.a} to ${ln.b}), a circle of radius ${ci.r}, an arc from ${ar.a0}° to ${ar.a1}°; Escape ends the tool`);
  ok(notFront.includes('Plan symbols are drawn in the Plan view.') && s.fam.symbolic.length === 3,
    `a plan symbol is refused in the Front view ("${notFront[0]}")`);
  // (from the revolve's left at -1400 to the box's right at 1100, and from the circle's foot at -1100 to the arc's top at 1100)
  ok(s.info === '2 types · 6 properties · 12 forms · 2500 x 2200 x 750' && s.errs === 'No errors' && s.forms.every((x) => !x.err),
    `every form builds, and the object's size takes them in: "${s.info}", ${s.errs}`);

  // ------------------------------------------------------------------ a selected form: its fields, copies, Move, a drag, the eye
  await treeNode('Leg 1').click();
  s = await st();
  ok(s.phead === 'BoxLeg 1' && s.props['Width (X)'] === '60' && s.props['Height (Z)'] === '720' && s.props['Centre X'] === '-720',
    `a leg's fields show what their formulas give: Width ${s.props['Width (X)']} ([Leg Size]), `
      + `Height ${s.props['Height (Z)']}, Centre X ${s.props['Centre X']}`);
  await typeInto(prop('Width (X)'), '80');
  await prop('Depth (Y)').fill('deep');
  await prop('Depth (Y)').press('Enter');
  s = await st();
  const depthField = await prop('Depth (Y)').evaluate((i) => ({ err: i.classList.contains('err'), title: i.title }));
  ok(s.fam.solids[1].w === '80' && s.forms[1].hi[0] - s.forms[1].lo[0] === 80 && s.fam.solids[1].d === '[Leg Size]',
    `a number typed over a formula replaces it (Width ${s.fam.solids[1].w}, the leg ${s.forms[1].hi[0] - s.forms[1].lo[0]} wide)`);
  ok(depthField.err && depthField.title === 'Type a number.' && s.fam.solids[1].d === '[Leg Size]',
    `a word typed in a field is refused ("${depthField.title}") and the field keeps its formula`);
  await page.evaluate(() => document.activeElement?.blur());
  await treeNode('Leg 1').click();
  await fe('Mirror Left/Right');
  s = await st();
  const mir = s.forms[12];
  ok(s.fam.solids[12]?.name === 'Leg 1 mirrored' && s.fam.solids[12].x === 'Width / 2 - [Leg Size] / 2'
    && mir.lo[0] === -s.forms[1].hi[0] && mir.hi[0] === -s.forms[1].lo[0],
  `a mirrored copy left to right keeps its formula, negated (x = ${s.fam.solids[12]?.x}): from ${mir.lo[0]} to ${mir.hi[0]}`);
  await page.keyboard.press('Control+d');
  await fe('Move...');
  ok(await dialogTitle() === 'Move', 'Move asks for a distance');
  await ready();
  await topDialog().locator('input').nth(1).fill('200');
  await answer();
  s = await st();
  const moved = s.fam.solids[13];
  ok(moved?.name === 'Leg 1 mirrored copy' && moved.y === '-(Depth / 2 - [Leg Size] / 2) + 200'
    && s.forms[13].lo[1] === mir.lo[1] + 200 && s.forms[13].lo[0] === mir.lo[0],
  `a copy (Ctrl+D) moved 200 along Y keeps its formula (y = ${moved?.y}) and stands 200 behind the mirrored leg`);
  await treeNode('Box 6').click();
  const [gx, gy] = await paneAt('plan', [1000, 650]);
  const [hx, hy] = await paneAt('plan', [1300, 650]);
  await page.mouse.move(gx, gy);
  await page.mouse.down();
  await page.mouse.move((gx + hx) / 2, gy, { steps: 3 });
  await page.mouse.move(hx, hy, { steps: 3 });
  await page.mouse.up();
  s = await st();
  ok(s.fam.solids[5].x === '1300' && s.fam.solids[5].y === '650' && s.forms[5].lo[0] === 1200,
    `a box dragged 300 to the right in the Plan view moves there (x ${s.fam.solids[5].x})`);
  const eye = treeNode('Top').locator('.fe-eye');
  await eye.click();
  s = await st();
  const hiddenTop = s.forms[0].hidden && s.fam.solids[0].visible === 'false';
  await eye.click();
  s = await st();
  ok(hiddenTop && !s.forms[0].hidden && s.fam.solids[0].visible === '', 'the eye hides the top, and shows it again');

  // ------------------------------------------------------------------ Undo and Redo in the editor
  const all = (await st()).tree.length;
  await treeNode('Sweep 1').click();
  await page.keyboard.press('Delete');
  const afterDelete = await st();
  await page.keyboard.press('Control+z');
  const afterUndo = await st();
  await page.keyboard.press('Control+y');
  const afterRedo = await st();
  await page.locator('.fe-head button[aria-label=Undo]').click();
  s = await st();
  ok(afterDelete.tree.length === all - 1 && !afterDelete.tree.includes('Sweep 1') && afterUndo.tree.includes('Sweep 1') && afterRedo.tree.length === all - 1
    && s.tree.includes('Sweep 1') && s.tree.length === all && !s.redoOff,
  `Delete takes the sweep away (${afterDelete.tree.length} of ${all} forms and symbols left), Ctrl+Z brings it back, `
    + 'Ctrl+Y takes it again, and Undo brings it back');
  ok((await undoNames()).length === undoBefore && await doc(() => window.oeAdded().length) === 0,
    `the editor's changes are not the project's: its undo has the ${undoBefore} steps it had, and the object is not in it yet`);

  // ------------------------------------------------------------------ Object Types
  await fe('Add Property');
  await answer('Shelf Height');
  s = await st();
  ok(s.fam.params.at(-1)?.name === 'Shelf Height' && s.fam.types.every((x) => x.values['Shelf Height'] === 0) && s.props['Shelf Height'] === '0',
    `Add Property adds a length to every type (${s.fam.params.at(-1)?.name}: ${s.props['Shelf Height']}), shown in Properties`);
  await fe('Object Types');
  await page.waitForSelector('.fe-tt');
  await ready();
  let tt = await page.evaluate(() => window.oeTest.types());
  ok(tt.cols.join() === '1200 x 700mm*,1800 x 900mm' && tt.rows.Width.join() === 'len,Dimensions,false,1500,1800' && tt.rows.Material[0] === 'material',
    `Object Types has a column for each type (${tt.cols.join(', ')}) and a row for each property (Width: ${tt.rows.Width.join(', ')})`);
  const row = async (name) => {
    await page.evaluate((n) => window.oeTest.mark('.fe-tt tbody tr', (r) => r.querySelector('input')?.value === n), name);
    return page.locator('[data-t=here]');
  };
  await typeInto((await row('Height')).locator('td').nth(5).locator('input'), '900');
  await (await row('Shelf Height')).locator('select[aria-label=Kind]').selectOption('bool');
  await (await row('Shelf Height')).locator('input[aria-label="Occurrence property"]').click();
  s = await st();
  tt = await page.evaluate(() => window.oeTest.types());
  const shelf = s.fam.params.find((p) => p.name === 'Shelf Height');
  ok(s.fam.types[1].values.Height === 900 && tt.rows.Height.slice(3).join() === '750,900' && shelf.kind === 'bool' && shelf.instance
    && s.fam.types.every((x) => x.values['Shelf Height'] === false),
  `a type's value is typed in its column (Height ${tt.rows.Height.slice(3).join(' and ')}); `
    + 'a property made Yes/No turns its values to No, and occurrence');
  await typeInto((await row('Top Thickness')).locator('input[aria-label="Property name"]'), 'Top Depth');
  s = await st();
  ok(s.fam.solids[0].z === 'Height - [Top Depth]' && s.fam.solids[0].h === '[Top Depth]' && s.fam.types[0].values['Top Depth'] === 30
    && !('Top Thickness' in s.fam.types[0].values) && s.errs === 'No errors',
  `a property renamed is renamed in the forms that use it (z = ${s.fam.solids[0].z}) and in the types' values`);
  await (await row('Leg Size')).locator('td.fe-tt-x button').click();
  const asked = await page.evaluate(() => [...document.querySelectorAll('.dialog')].pop().querySelector('.dialog-body').textContent);
  await cancel();
  await (await row('Shelf Height')).locator('td.fe-tt-x button').click();
  s = await st();
  ok(/^"Leg Size" is used in \d+ formula or geometry field\(s\)/.test(asked) && s.fam.params.some((p) => p.name === 'Leg Size')
    && !s.fam.params.some((p) => p.name === 'Shelf Height'),
  `a property in use is deleted only when confirmed ("${asked.slice(0, 50)}...": cancelled, kept); one not used goes at once`);
  await page.locator('.fe-tt thead th.fe-tt-type').first().locator('.fe-tt-more').click();
  await page.click('.menu [role=menuitem]:has-text("Duplicate...")');
  const dupName = await topDialog().locator('input').inputValue();
  await answer('Wide Top');
  tt = await page.evaluate(() => window.oeTest.types());
  const dup = tt.cols.join();
  await page.locator('.fe-tt thead th.fe-tt-type').nth(2).locator('.fe-tt-more').click();
  await page.click('.menu [role=menuitem]:has-text("Delete")');
  await page.locator('.fe-tt thead th.fe-tt-type').first().click();
  tt = await page.evaluate(() => window.oeTest.types());
  ok(dupName === '1200 x 700mm 2' && dup === '1200 x 700mm,1800 x 900mm,Wide Top*' && tt.cols.join() === '1200 x 700mm*,1800 x 900mm',
    `a type's menu duplicates it (offered as "${dupName}", made "Wide Top" and current: ${dup}) and deletes it; a click on a type's name makes it current`);
  await button('.dialog-foot', 'Done').click();

  // ------------------------------------------------------------------ minimised, floating, renamed, saved
  await page.locator('.fe-head button[aria-label=Minimise]').click();
  const min = await st();
  await button('.fe-chip', 'Restore').click();
  const restored = await st();
  ok(min.hidden && min.mode === 'min' && min.chip.startsWith('Object EditorTable - Rectangular · not in the project yet')
    && !restored.hidden && restored.mode === 'max' && !restored.chip,
  `minimised, the editor is a bar ("${min.chip}"); Restore brings it back as it was`);
  await page.locator('.fe-head .fe-wc[title="Float as a window over the project"]').click();
  const floated = await st();
  // (Ctrl+K, the project's key for its command search, says which of the two has the keyboard)
  const searchKey = async (where) => {
    await page.click(where);
    await page.keyboard.press('Control+k');
    return page.evaluate(() => document.activeElement?.id === 'search');
  };
  const inProject = await searchKey('#status-prompt'), inEditor = await searchKey('.fe-info');
  await page.locator('.fe-head .fe-wc[title="Fill the screen"]').click();
  ok(floated.mode === 'float' && /px$/.test(floated.style) && (await st()).mode === 'max',
    `the editor floats as a window (${floated.style} wide) and fills the screen again`);
  ok(inProject && !inEditor, 'floating, the editor has the keyboard once clicked, and the project once the project is clicked');
  await typeInto(page.locator('.fe-head .fe-name'), 'Test Table');

  // ------------------------------------------------------------------ Add to Project, then placed in the model
  await page.locator('.fe-head .fe-hbtn.primary').click();
  s = await st();
  const added = await doc(() => {
    const d = window.opencubeApp.doc, fam = window.oeAdded()[0];
    const types = [...d.c.types.values()].filter((t) => t.familyId === fam?.id);
    return {
      fam: fam && { id: fam.id, name: fam.name, cat: fam.cat, category: fam.category, forms: fam.solids.length },
      types: types.map((t) => [t.id, t.name, t.values.Width, t.values.Height]), tool: window.opencubeApp.toolTypes.furniture,
    };
  });
  let names = await undoNames();
  ok(added.fam?.name === 'Test Table' && added.fam.category === 'Equipment' && added.fam.forms === 14
    && added.types.map((x) => x[1]).join() === '1200 x 700mm,1800 x 900mm' && added.types[1][3] === 900
    && names.length === undoBefore + 1 && names.at(-1) === 'Load Object: Test Table' && s.state === 'In the project' && added.tool === added.types[0][0],
  `Add to Project loads "${added.fam?.name}" (${added.fam?.category}, ${added.fam?.forms} forms) `
    + `with its types (${added.types.map((x) => x[1]).join(', ')}) as one undo step `
    + `("${names.at(-1)}"); the editor says "${s.state}", and Place Object takes its first type`);
  await page.locator('.fe-head button[aria-label=Minimise]').click();
  await page.click('.rtab-list [role=tab]:has-text("Architecture")');
  await page.click('#ribbon button[data-cmd=component]');
  const spot = await doc(() => window.oeTest.viewAt([3000, -4000]));
  await page.mouse.click(spot.X, spot.Y);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const placed = await doc((typeId) => {
    const A = window.opencubeApp, el = [...A.doc.elements()].find((e) => e.typeId === typeId);
    return el && { id: el.id, p: el.p, tool: A.tool?.name, ...window.oeTest.placed(el.id) };
  }, added.types[0][0]);
  const topOf = (id) => doc((x) => window.oeTest.placed(x).top, id);
  ok(placed && near(placed.p[0], spot.p[0]) && near(placed.p[1], spot.p[1]) && placed.top === '1500 x 700' && `${s.info}`.endsWith(`${placed.size} x 750`),
    `Place Object puts the table where the plan is clicked, as its type: its top ${placed?.top}, `
      + `the whole object ${placed?.size} as the editor said ("${s.info}")`);
  ok(placed?.tool === 'select', `with the editor minimised the project has the keyboard: Escape ends Place Object (the tool is ${placed?.tool})`);
  await page.locator('.fe-chip .fe-chip-main').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.fe-head .fe-hbtn:not(.primary)').click()]);
  const saved = { name: download.suggestedFilename(), text: fs.readFileSync(await download.path(), 'utf8') };
  const file = JSON.parse(saved.text);
  ok(saved.name === 'Test Table.ocobj' && file.family?.id === added.fam.id && file.family.name === 'Test Table'
    && file.family.solids.length === 14 && file.family.types[0].values.Width === 1500,
  `Save writes "${saved.name}": the object with its id, its ${file.family?.solids.length} forms and its types (Width ${file.family?.types[0].values.Width})`);
  await typeInto(prop('Width'), '2000');
  const changed = await st();
  await page.locator('.fe-head .fe-hbtn.primary').click();
  const follows = await topOf(placed.id);
  ok(changed.state === 'Changes not added' && follows === '2000 x 700' && (await undoNames()).at(-1) === 'Load Object: Test Table',
    `the placed table follows the object when it is changed ("${changed.state}") and added again: its top ${follows}`);
  await typeInto(prop('Depth'), '800');
  await page.locator('.fe-head button[aria-label=Close]').click();
  const closeAsk = await page.evaluate(() => [...document.querySelectorAll('.dialog')].pop()?.textContent);
  await cancel();
  const stillOpen = await st();
  await page.locator('.fe-head button[aria-label=Close]').click();
  await answer();
  ok(/^Object Editor.*Close the Object Editor and discard the changes to "Test Table"/.test(closeAsk) && stillOpen
    && !(await st()) && !(await page.locator('.fe-root').count()),
  'closing with changes not added asks first: Cancel keeps the editor, OK closes it');

  // ------------------------------------------------------------------ Load Object: beside the loaded one, or over it
  const load = async (overwrite) => {
    await page.click('#file-btn');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[role=menu] [role=menuitem]:has-text("Load Object")')]);
    await chooser.setFiles({ name: saved.name, mimeType: 'application/json', buffer: Buffer.from(saved.text) });
    await page.waitForSelector('.dialog');
    const text = await page.evaluate(() => [...document.querySelectorAll('.dialog .dialog-body')].pop().textContent);
    const n = (await undoNames()).length;
    if (overwrite) await answer(); else await cancel();
    await page.waitForFunction((m) => window.opencubeApp.doc.undoStack.length === m, n + 1);
    return text;
  };
  const loadAsk = await load(false);
  const beside = await doc(() => {
    const d = window.opencubeApp.doc;
    return window.oeAdded().map((x) => `${x.name}:${[...d.c.types.values()].filter((t) => t.familyId === x.id).length}`);
  });
  await page.keyboard.press('Control+z');
  const undone = await doc(() => window.oeAdded().length);
  await load(true);
  const over = await doc(([id, fid]) => {
    const d = window.opencubeApp.doc;
    return { top: window.oeTest.placed(id).top, n: window.oeAdded().length, type: d.el(id).typeId, fam: d.family(fid)?.name };
  }, [placed.id, added.fam.id]);
  ok(/"Test Table" is already loaded in this project\. Overwrite/.test(loadAsk) && beside.join() === 'Test Table:2,Test Table (2):2' && undone === 1,
    `Load Object asks before it overwrites ("${loadAsk.slice(0, 44)}..."); not overwriting, `
      + `it loads a new object beside it (${beside.join(', ')}), undone in one step`);
  ok(over.n === 1 && over.fam === 'Test Table' && over.top === '1500 x 700' && over.type === added.types[0][0],
    `overwriting puts the saved object back over the loaded one: the placed table's top is ${over.top} again, of the same type`);
  await page.keyboard.press('Control+z');
  const back = await topOf(placed.id);
  ok(back === '2000 x 700', `the project's undo takes the overwrite back (the table's top ${back})`);

  // ------------------------------------------------------------------ Edit Object: a placed object, and a built-in door
  await doc((id) => window.opencubeApp.ui.setSelection([id]), placed.id);
  await page.click('#ribbon button[data-cmd=editFamily]');
  await page.waitForSelector('.fe-root');
  s = await st();
  ok(s.fam.id === added.fam.id && s.state === 'In the project' && s.fam.types[0].values.Width === 2000 && s.forms.length === 14,
    `Edit Object on the placed table opens its object (${s.fam.name}, ${s.state.toLowerCase()}, `
      + `${s.forms.length} forms, Width ${s.fam.types[0].values.Width})`);
  await page.locator('.fe-head button[aria-label=Close]').click();
  const door = await doc(() => {
    const A = window.opencubeApp, d = [...A.doc.elements()].find((e) => e.cat === 'door' && !A.doc.type(e.typeId)?.familyId);
    A.ui.setSelection([d.id]);
    return { id: d.id, type: d.typeId, family: A.doc.type(d.typeId).family };
  });
  await toasts();
  await page.click('#ribbon button[data-cmd=editFamily]');
  await page.waitForSelector('.fe-root');
  s = await st();
  const copyNote = (await toasts())[0] || '';
  await page.locator('.fe-head .fe-hbtn.primary').click();
  const switched = await doc((id) => {
    const A = window.opencubeApp, t = A.doc.type(A.doc.el(id).typeId);
    return { type: t.id, familyId: t.familyId, fam: A.doc.family(t.familyId)?.name };
  }, door.id);
  const swapNote = (await toasts()).pop() || '';
  ok(s.fam.cat === 'door' && s.fam.name.startsWith(door.family) && s.state === 'Not in the project yet'
    && copyNote.startsWith(`${door.family} is built in, so it opens as an editable copy`),
  `Edit Object on a door of a built-in type (${door.family}) opens an editable copy, "${s.fam.name}" ("${copyNote.slice(0, 60)}...")`);
  ok(switched.familyId && switched.fam === s.fam.name && switched.type !== door.type && /the 1 selected element now uses it/.test(swapNote),
    `added to the project, the copy is what the door uses (${switched.fam}): "${swapNote}"`);
  await page.locator('.fe-head button[aria-label=Close]').click();
  await page.keyboard.press('Control+z');
  ok(await doc((id) => window.opencubeApp.doc.el(id).typeId, door.id) === door.type && !(await page.locator('.fe-root').count()),
    'the project\'s undo gives the door its built-in type back');

  // ------------------------------------------------------------------ Custom Object
  const beforeCustom = (await undoNames()).length;
  await page.click('.rtab-list [role=tab]:has-text("Architecture")');
  await page.click('#ribbon button[data-cmd=modelInPlace]');
  await page.waitForSelector('.ip-cat-list');
  const layers = await page.evaluate(async () => {
    const [disc] = document.querySelectorAll('.dialog select'), list = document.querySelector('.ip-cat-list');
    const search = document.querySelector('.dialog .dlg-search');
    const opts = () => [...list.options].map((o) => o.value);
    const out = { all: opts().length };
    disc.value = 'structure'; disc.dispatchEvent(new Event('change'));
    out.structure = opts();
    search.value = 'foot'; search.dispatchEvent(new Event('input'));
    out.foot = opts();
    search.value = ''; search.dispatchEvent(new Event('input'));
    disc.value = 'all'; disc.dispatchEvent(new Event('change'));
    list.value = 'column'; list.dispatchEvent(new Event('change'));
    out.column = [...document.querySelectorAll('.ip-fparams td:first-child')].map((td) => td.textContent);
    list.value = 'furniture'; list.dispatchEvent(new Event('change'));
    out.furniture = [...document.querySelectorAll('.ip-fparams td:first-child')].map((td) => td.textContent);
    return out;
  });
  ok(layers.structure.join() === 'beam,column,specialtyEquip,footing,generic,floor,wall' && layers.foot.join() === 'footing'
    && layers.all > layers.structure.length && layers.column.includes('Structural Material Type')
    && !layers.furniture.includes('Structural Material Type') && layers.furniture.includes('Room Reference Point'),
  `Custom Object first asks its layer: ${layers.all} layers, ${layers.structure.length} for Structure, "foot" finds ${layers.foot}; `
    + 'a column\'s properties have its structural material, furniture\'s do not');
  await answer();
  ok(await dialogTitle() === 'Name' && await topDialog().locator('input').inputValue() === 'Furniture 1', 'then its name, offered as "Furniture 1"');
  await answer('Kiosk Counter');
  await page.waitForFunction(() => window.opencubeApp.inplace);
  const session = await doc(() => {
    const A = window.opencubeApp, s = A.inplace, el = A.doc.el(s.elId);
    return { el: s.elId, cat: el.cat, category: el.category, tab: document.querySelector('#rtab-context')?.textContent };
  });
  ok(session.cat === 'inplace' && session.category === 'furniture' && session.tab === 'Custom Object (Furniture): Kiosk Counter',
    `the custom object is made on its layer (${session.category}) and modelled in the project ("${session.tab}")`);
  await rib('Extrusion');
  await rib('Rectangle');
  const ca = await doc(() => window.oeTest.viewAt([2000, -3000])), cb = await doc(() => window.oeTest.viewAt([4000, -2000]));
  await page.mouse.click(ca.X, ca.Y);
  await page.mouse.click(cb.X, cb.Y);
  await rib('Finish');
  const form = () => doc(() => {
    const A = window.opencubeApp, s = A.inplace, g = A.regen.get(s.elId);
    return { forms: s.fam.solids.length, sel: s.sel, to: s.fam.solids[0]?.to, ...window.oeTest.ext(g?.forms?.[0]?.pos) };
  });
  let k = await form();
  const [x0, x1] = [Math.min(ca.p[0], cb.p[0]), Math.max(ca.p[0], cb.p[0])], [y0, y1] = [Math.min(ca.p[1], cb.p[1]), Math.max(ca.p[1], cb.p[1])];
  ok(k.forms === 1 && k.sel === 0 && near(k.lo[0], x0) && near(k.hi[0], x1) && near(k.lo[1], y0) && near(k.hi[1], y1) && k.lo[2] === 0 && k.hi[2] === 1000,
    `an extrusion sketched as a rectangle in the plan is the rectangle clicked (${Math.round(x1 - x0)} x ${Math.round(y1 - y0)}), 1000 high`);
  const psRow = (label) => page.locator('#properties .ps-row').filter({ has: page.locator('.ps-label', { hasText: exact(label) }) }).locator('input').first();
  // (Properties is drawn again in the frame after a change: a field is typed in once it has been)
  const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await drawn();
  await typeInto(psRow('Extrusion End'), '1500');
  await page.waitForFunction(() => window.opencubeApp.inplace?.fam.solids[0].to === '1500');
  await drawn();
  await toasts();
  await typeInto(psRow('Extrusion End'), 'Height');
  const noFormula = await toasts();
  k = await form();
  ok(k.to === '1500' && k.hi[2] === 1500 && noFormula.includes('"Height": type a number.'),
    `its End typed in Properties makes it ${k.hi[2]} high; a property's name is refused there ("${noFormula[0]}")`);
  await rib('Object Types');
  await page.waitForSelector('.ip-ftypes');
  await ready();
  const ipRow = (n) => page.locator(`.ip-ftypes tr[data-param="${n}"]`);
  await button('.dialog', 'New Property...').click();
  await answer('Counter Height');
  await ipRow('Counter Height').locator('td').nth(4).locator('input').fill('1100');
  await ipRow('Counter Height').locator('td').nth(4).locator('input').press('Tab');
  await button('.dialog', 'New Property...').click();
  await answer('Finish');
  await ipRow('Finish').locator('select').first().selectOption('material');
  const fin = await page.evaluate(() => {
    const r = document.querySelector('.ip-ftypes tr[data-param="Finish"]');
    return { group: r.querySelectorAll('select')[1].value, picker: !!r.querySelector('.mat-pick') };
  });
  await ipRow('Finish').locator('button.x').click();
  await ipRow('Counter Height').locator('td').first().locator('input').fill('Top Height');
  await ipRow('Counter Height').locator('td').first().locator('input').press('Tab');
  await topDialog().locator('.dialog-foot .btn.primary').click();
  const ipParams = await doc(() => {
    const s = window.opencubeApp.inplace;
    return { params: s.fam.params.map((p) => `${p.name}:${p.kind}`), values: s.typeValues };
  });
  ok(fin.group === 'Materials' && fin.picker && ipParams.params.join() === 'Top Height:len' && ipParams.values['Top Height'] === 1100,
    `Object Types adds a property with its value, renames it (${ipParams.params.join()}, ${ipParams.values['Top Height']}); `
      + `one made a material moves to ${fin.group} with a material to pick, and × deletes it`);
  await rib('Object Layer and Properties');
  await page.waitForFunction(() => document.activeElement?.matches('.ip-cat-list')); // (the list takes the focus once it is filled)
  await page.selectOption('.ip-cat-list', 'casework');
  await page.fill('.ip-fparams input[data-fparam=classCode]', 'C-100');
  await answer();
  const relayered = await doc(() => {
    const A = window.opencubeApp, s = A.inplace;
    return { category: A.doc.el(s.elId).category, code: s.fam.fparams?.classCode };
  });
  ok(relayered.category === 'casework' && relayered.code === 'C-100',
    `Object Layer and Properties moves it to another layer (${relayered.category}) with its properties (code ${relayered.code})`);
  await rib('Finish Object');
  const finished = await doc((id) => {
    const A = window.opencubeApp;
    return { live: !!A.inplace, sel: [...A.selection], vol: A.regen.get(id)?.volume };
  }, session.el);
  names = await undoNames();
  const area = (x1 - x0) * (y1 - y0);
  ok(!finished.live && finished.sel.join() === session.el && names.length === beforeCustom + 1 && names.at(-1) === 'Custom Object: Kiosk Counter'
    && Math.abs(finished.vol / (area * 1500) - 1) < 1e-6,
  `Finish Object makes it one undo step ("${names.at(-1)}"), selected, ${(finished.vol / 1e9).toFixed(2)} m³`);
  await page.click('#ribbon button[data-cmd=editInPlace]');
  await page.waitForFunction(() => window.opencubeApp.inplace);
  await page.locator('#optionsbar select').first().selectOption('0');
  await rib('Delete');
  const emptied = await form();
  await toasts();
  await rib('Finish Object');
  const noForms = await toasts();
  await rib('Cancel Object');
  const cancelled = await doc((id) => {
    const A = window.opencubeApp, fam = A.doc.family(A.doc.type(A.doc.el(id).typeId)?.familyId);
    return { live: !!A.inplace, forms: fam?.solids?.length, vol: A.regen.get(id)?.volume };
  }, session.el);
  ok(emptied.forms === 0 && noForms[0]?.startsWith('The custom object has no forms yet') && !cancelled.live && cancelled.forms === 1
    && cancelled.vol === finished.vol && (await undoNames()).length === names.length,
  `Edit Custom Object: its form deleted, Finish Object is refused ("${noForms[0]?.slice(0, 40)}..."), `
    + 'and Cancel Object puts the form back with nothing to undo');
  await page.keyboard.press('Control+z');
  ok(!(await doc((id) => !!window.opencubeApp.doc.el(id), session.el)), 'the project\'s undo takes the whole custom object away');
  if (errors.length) ok(false, `the page reported errors: ${errors.join('; ')}`);
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
