// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a plugin's kind of view tells the core (views.registerKind: title, icon, explorer, holds, drafting):
// node tests/view_kinds.mjs. The core names no kind of view it does not bring; a plugin's kind that views are
// placed on (sheets, in an edition that brings them) says so, and the core treats it as paper. Here a kind of the test's own, 'page':
//   title, icon  its tab's title and its icon; a legend's icon is its kind's
//   drafting     the 2D drafting tools work in it, and say so where they do not
//   holds        it is paper: drawn in paper millimetres, not a target of View Standards; a keynote legend placed
//                on one can list the keynotes on its views; the File menu's PDF entry and the sample's message
//                name it
//   explorer     its own heading in the Project Explorer, with the views placed on each folded under it, and its
//                own group in the Opening View's list, ahead of the core's (in Chromium)
import './harness.mjs';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { pageCoverage } from './support.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { app } = await import('../src/ctx.js');
const { viewKinds, legendKinds, fileMenu, starters } = await import('../src/kernel/api.js');
const { viewTitle, viewIcon } = await import('../src/ui/shell.js');
const { explorerKinds } = await import('../src/ui/explorerKinds.js');
const { draftsIn, draftingHint } = await import('../src/tools/draw.js');
const { targetView } = await import('../src/ui/viewLinks.js');
const { paperScale } = await import('../plugins/annotate-drafting/annoTools.js');
const { legendViewIds, keynoteScopes } = await import('../plugins/annotate-drafting/keynotes.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const text = (t) => (typeof t === 'function' ? t() : t);
const pdfLabel = () => text(fileMenu.all().find((e) => e.command === 'exportPDF')?.label);

// ------------------------------------------------------------------ without a kind that holds views
// (an edition with sheets has one of its own: what follows is then its)
const before = viewKinds.values().filter((d) => d.holds);
if (!before.length) {
  ok(!keynoteScopes().some(([v]) => v === 'sheet') && pdfLabel() === 'PDF (Current View)' && draftingHint() === 'Open a plan, section, elevation or 2D view.',
    `with no kind of view that views are placed on, a keynote legend lists the project's keynotes only, and nothing names one (${pdfLabel()}; ${draftingHint()})`);
}

// ------------------------------------------------------------------ a kind of the test's own
const doc = buildSampleProject({ clientId: 'kinds01', user: 'Test' });
app.doc = doc;
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
const offKind = viewKinds.register('page', {
  controller: () => null,
  title: (v) => `Page: ${v.number} - ${v.name}`,
  icon: () => 'pdf',
  explorer: { folder: 'Pages', one: 'Page', label: (v) => `${v.number} - ${v.name}`, compare: (a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }) },
  holds: (v) => v.on || [],
  drafting: true,
});
const offLegend = legendKinds.register('pages', { label: 'Page Index', layout: () => ({ items: [], w: 0, h: 0 }), icon: 'register' });
let legend, p2, p1;
doc.run('Pages', () => {
  legend = doc.add('views', { kind: 'legend', name: 'Keys', content: 'keynotes', keynoteScope: 'sheet' });
  p2 = doc.add('views', { kind: 'page', name: 'Sections', number: 'A102', on: [] });
  p1 = doc.add('views', { kind: 'page', name: 'Plans', number: 'A101', on: [plan.id, legend.id] });
});
const index = { kind: 'legend', name: 'Index', content: 'pages' };

ok(viewTitle(p1) === 'Page: A101 - Plans' && viewIcon(p1) === 'pdf' && viewIcon(index) === 'register' && viewIcon(legend) === 'legend' && viewTitle(plan).startsWith('Floor Plan: '),
  `a plugin's kind gives its views' titles and icons, and a kind of legend its legends' icon (${viewTitle(p1)}, ${viewIcon(p1)}, ${viewIcon(index)})`);
ok(draftsIn('page') && draftsIn('plan') && draftsIn('legend') && !draftsIn('3d') && !draftsIn('schedule') && !draftsIn(undefined) && draftingHint().endsWith(', or a page.'),
  `the drafting tools work in a kind that says so, and say where they work (${draftingHint()})`);
ok(paperScale({ view: p1 }) === 1 && paperScale({ view: legend }) === 1 && paperScale({ view: plan }) === (plan.scale || 100),
  'a view that views are placed on is drawn in paper millimetres, as a legend is');
app.selection = new Set([p1.id]);
app.ui = { activeView: { view: plan } };
ok(targetView() === plan, 'a page selected is not what View Standards act on: the active view is');
app.selection = new Set();

const ids = legendViewIds(doc, legend);
const scope = keynoteScopes().find(([v]) => v === 'sheet');
const holder = viewKinds.values().find((d) => d.holds && d.explorer);
ok(ids?.length === 3 && ids.includes(p1.id) && ids.includes(plan.id) && ids.includes(legend.id) && !ids.includes(p2.id) && scope?.[1] === `On Its ${holder.explorer.folder}`,
  `a keynote legend placed on a page lists the keynotes of that page and of the views on it, and its scope is offered (${scope?.[1]})`);
ok(pdfLabel() === `PDF (Current ${holder.explorer.one} or View)`, `the File menu's PDF entry names the paper (${pdfLabel()})`);
const opened = starters.get('sample')?.opened?.(doc) || '';
ok(before.length || opened.includes('Section 1 and page A101 - Plans'), `the sample's message names the first page (${opened})`);
ok(explorerKinds().some(([k]) => k === 'page'), 'the kind has its own heading in the Project Explorer');

offLegend(); offKind();
ok(!draftsIn('page') && !explorerKinds().some(([k]) => k === 'page') && (before.length || pdfLabel() === 'PDF (Current View)'), 'without the kind, nothing of it is left');

// ------------------------------------------------------------------ the Project Explorer and the Opening View's list, in Chromium
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { /* said below */ }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!chromium || !python) {
  console.log(`SKIP the Project Explorer and the Opening View's list (${!chromium ? 'Playwright is not installed' : 'Python 3 is not installed'})`);
} else {
  const ROOT = fileURLToPath(new URL('..', import.meta.url));
  const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
  const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => server.kill());
  const base = `http://127.0.0.1:${port}`;
  const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
  for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));
  const browser = pageCoverage(await chromium.launch());
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
    await page.goto(`${base}/index.html?nostart`);
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
    const got = await page.evaluate(async () => {
      const app = window.opencubeApp;
      const { viewKinds } = await import('./src/kernel/api.js');
      const { openingView } = await import('./src/ui/dialogs.js');
      const { explorerKinds } = await import('./src/ui/explorerKinds.js');
      const plan = [...app.doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
      const off = viewKinds.register('page', {
        controller: () => null, title: (v) => `Page: ${v.number} - ${v.name}`, icon: () => 'pdf',
        explorer: { folder: 'Pages', one: 'Page', label: (v) => `${v.number} - ${v.name}`, compare: (a, b) => String(a.number).localeCompare(String(b.number)) },
        holds: (v) => v.on || [],
      });
      app.doc.run('Pages', () => {
        app.doc.add('views', { kind: 'page', name: 'Sections', number: 'A102', on: [] });
        app.doc.add('views', { kind: 'page', name: 'Plans', number: 'A101', on: [plan.id] });
      });
      app.browser.render();
      // (a node's name: its spans but the arrow and a badge)
      const name = (n) => [...n.children].filter((c) => c.tagName === 'SPAN' && !c.classList.contains('tw') && !c.classList.contains('tree-badge')).map((c) => c.textContent).join('');
      const heads = [...document.querySelectorAll('.tree > li.tree-sec > .node')].map(name);
      const sec = [...document.querySelectorAll('.tree > li.tree-sec')].find((li) => name(li.querySelector(':scope > .node')) === 'Pages');
      const pages = sec ? [...sec.querySelectorAll(':scope > ul > li > .node')].map(name) : [];
      const under = sec ? [...sec.querySelectorAll(':scope > ul > li > ul > li > .node')].map(name) : [];
      const drag = sec ? [...sec.querySelectorAll(':scope > ul > li > .node')].map((n) => n.draggable) : [];
      const folders = explorerKinds().map(([, d]) => d.explorer.folder);
      openingView();
      const groups = [...document.querySelectorAll('.dialog select optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]);
      app.dialogs.closeTop();
      off();
      app.browser.render();
      const after = [...document.querySelectorAll('.tree > li.tree-sec > .node')].map(name);
      return { heads, pages, under, drag, groups, folders, after, plan: plan.name };
    });
    ok(got.heads.includes('Pages') && JSON.stringify(got.pages) === '["A101 - Plans","A102 - Sections"]' && JSON.stringify(got.under) === JSON.stringify([got.plan]) && got.drag.every((d) => !d),
      `the Project Explorer has a heading for the kind, its views named and ordered as it says, the views placed on one under it, and none dragged (${JSON.stringify(got.pages)}, ${JSON.stringify(got.under)})`);
    // (a plugin's kinds come first, ahead of the core's; an edition with sheets has a group of its own there too)
    const labels = got.groups.map(([g]) => g), at = labels.indexOf('Pages');
    ok(at >= 0 && JSON.stringify(got.groups[at][1]) === '["A101 - Plans","A102 - Sections"]' && labels.slice(0, at).every((g) => got.folders.includes(g)) && labels.length > at + 1,
      `the Opening View's list has a group for it, with the other kinds plugins bring, ahead of the core's (${JSON.stringify(labels)})`);
    ok(!got.after.includes('Pages'), 'without the kind, its heading goes');
  } finally {
    await browser.close();
  }
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
