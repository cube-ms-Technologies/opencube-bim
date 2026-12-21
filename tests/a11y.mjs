// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app checked for accessibility as a browser sees it: node tests/a11y.mjs
//
// The app is served from this folder (serve.py) and opened in headless Chromium, in the light theme and
// the dark, and taken through what a user sees most: the window as it opens, each ribbon tab, the File
// menu, an element selected, the dialogs most used, and the Object Editor. In each, what is shown is
// checked against what Chromium works out for assistive technology (its accessibility tree, the one a
// screen reader reads) and against WCAG 2.2 level AA:
//   names       every control (button, link, field, tab, menu item, tree item, option...) and every
//               dialog, menu, tab list, tree, list box and image has a name (WCAG 4.1.2, 1.1.1); every
//               element given the role of a tree item is one, named, in Chromium's tree (1.3.1); a tree item
//               that holds others says whether it is open as it is drawn, and its name leaves out its arrow;
//               a name holds the words its control shows (2.5.3) and does not say its first word twice; a
//               field is not named by its tip alone, a table's column has a heading, and what is shown is in
//               a landmark (axe-core's rules label-title-only, empty-table-header and region)
//   references  aria-labelledby, aria-describedby, aria-controls and a label's for name elements that
//               are there, and once (4.1.2)
//   keyboard    every control can be reached with Tab, or is one of a group (tabs, a tree, a toolbar)
//               that Tab reaches, or is an item of a menu, which takes the focus as it opens and moves it
//               with the arrows; nothing hidden from assistive technology takes the focus; what has a
//               click handler, or the pointer's hand, can take the focus as well (a row picked by a click that
//               holds fields: it is picked as the focus comes to one of them); and the lists of the
//               dialogs that pick from one (Materials, Filters, Dash Patterns, Colour Fills, View
//               Standards, Profiles) move with the arrows and pick with Enter (2.1.1)
//   forms       Chromium's own checks of form fields (its DevTools Issues: a label for nothing, a field
//               with no label, ids twice). Not counted: "neither an id nor a name", which is about the
//               browser filling in forms, and this app keeps that off
//   contrast    text against what is behind it: 4.5 to 1, or 3 to 1 for large text (1.4.3). Text over
//               a picture or a view's canvas is not measured, nor a control that is turned off, nor text
//               that shows only while the pointer is over its control (until then it has no opacity)
//   page        the page has a language, a title and one main region (3.1.1, 2.4.2, 1.3.1)
//   axe         axe-core's rules of WCAG 2.2 A and AA, in each state, but for what AXE_ALLOWED says was
//               reviewed and left as it is (package.json pins axe-core; without it this part is left out)
// What a person checks by hand (a screen reader's reading, the order the focus moves in) is not here.
//   node tests/a11y.mjs --all   lists every element that fails, not the first few
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { skip, pageCoverage } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');

// axe-core (package.json pins it): the same states checked against its rules of WCAG 2.2 A and AA as well
let axeSource = null;
try { axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* said below, as a part left out */ }
// What axe reports that is reviewed and left as it is: [rule, the element's selector as a regular expression,
// why]. Each is a decision, not a fault to come back to; one that no longer matches anything is said, to be
// taken out.
const AXE_ALLOWED = [];
// rules of axe that are advice beside WCAG, checked too: a field named by its tip alone, a table's column with no
// heading, and what is shown outside every landmark
const AXE_ALSO = ['label-title-only', 'empty-table-header', 'region'];

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill());
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));

// roles whose element needs a name (WAI-ARIA 1.2: "name required"; images: WCAG 1.1.1)
const NAMED = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'textbox', 'searchbox', 'combobox', 'listbox', 'slider', 'spinbutton',
  'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'treeitem', 'option', 'tree', 'tablist', 'menu', 'dialog', 'alertdialog', 'image', 'img', 'meter', 'progressbar']);
// Chromium's DevTools Issues about form fields that say something to assistive technology
const FORM_ISSUES = new Set(['FormLabelForNameError', 'FormDuplicateIdForInputError', 'FormInputWithNoLabelError', 'FormAriaLabelledByToNonExistingId',
  'FormLabelForMatchesNonExistingIdError', 'FormLabelHasNeitherForNorNestedInput', 'FormInputAssignedAutocompleteValueToIdOrNameAttributeError']);

// In the page: what of it a browser alone can tell (the focus, the references, the contrast, the page)
function inPage() {
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible';
  const where = (e) => { const p = []; for (let x = e; x && x !== document.body && p.length < 4; x = x.parentElement) p.push(x.tagName.toLowerCase() + (x.id ? `#${x.id}` : '') + (typeof x.className === 'string' && x.className.trim() ? `.${x.className.trim().split(/\s+/)[0]}` : '')); return p.reverse().join('>'); };
  const say = (e) => `${where(e)} "${(e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || '').trim().slice(0, 30)}"`;
  const out = { folds: [], names: [], refs: [], keyboard: [], clickOnly: [], hiddenFocus: [], contrast: [], page: {}, measured: 0 };
  // a tree item that holds others: open or folded as it is drawn
  for (const e of document.querySelectorAll('[role=treeitem]')) {
    const ul = e.parentElement?.querySelector(':scope > ul');
    if (!ul || !shown(e)) continue;
    const open = String(getComputedStyle(ul).display !== 'none');
    if (e.getAttribute('aria-expanded') !== open) out.folds.push(`${say(e)} aria-expanded="${e.getAttribute('aria-expanded')}", drawn ${open === 'true' ? 'open' : 'folded'}`);
  }
  // a name given to a control that shows words: it holds them (what a user says to press it by voice)
  const words = (t) => (t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  for (const e of document.querySelectorAll('button[aria-label], a[aria-label], [role=button][aria-label]')) {
    if (!shown(e) || e.closest('[aria-hidden=true]')) continue;
    const says = words(e.textContent), name = words(e.getAttribute('aria-label'));
    if (says && !` ${name} `.includes(` ${says} `)) out.names.push(`${say(e)} shows "${e.textContent.trim()}"`);
    if (/^(\S+) \1( |$)/.test(name)) out.names.push(`${say(e)} says its first word twice`);
  }
  // references
  for (const e of document.querySelectorAll('[aria-labelledby], [aria-describedby], [aria-controls], label[for]')) {
    if (!shown(e) && e.tagName !== 'LABEL') continue;
    for (const a of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for']) {
      for (const id of (e.getAttribute(a) || '').split(/\s+/).filter(Boolean)) {
        const n = document.querySelectorAll(`[id="${CSS.escape(id)}"]`).length;
        if (n !== 1) out.refs.push(`${say(e)} ${a}="${id}" names ${n ? `${n} elements` : 'nothing'}`);
      }
    }
  }
  // the keyboard: a control Tab reaches, or one of a group Tab reaches
  const GROUP = '[role=tablist], [role=menu], [role=menubar], [role=tree], [role=listbox], [role=toolbar], [role=radiogroup], [role=grid], [role=treegrid]';
  const CONTROL = 'button, a[href], input, select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=treeitem], [role=option], [role=slider], [role=spinbutton], [role=combobox], [role=textbox], [role=searchbox]';
  const off = (e) => e.matches(':disabled') || e.closest('[aria-disabled=true], [inert]') || (e.tagName === 'INPUT' && e.type === 'hidden');
  const reached = (e) => e.tabIndex >= 0;
  for (const e of document.querySelectorAll(CONTROL)) {
    if (!shown(e) || off(e) || e.closest('[aria-hidden=true]')) continue;
    if (reached(e)) continue;
    const g = e.parentElement?.closest(GROUP);
    if (g && (reached(g) || [...g.querySelectorAll(CONTROL)].some((c) => shown(c) && !off(c) && reached(c)))) continue;
    if (g?.matches('[role=menu], [role=menubar]') && e.hasAttribute('tabindex')) continue; // (focused by the menu)
    // (a control inside another control, as an option of a select, goes with it)
    if (e.parentElement?.closest(CONTROL)) continue;
    out.keyboard.push(say(e));
  }
  // what is clicked on (a click handler, or the pointer's hand over it) can take the focus too: it is a
  // control, in one, or an item of a group Tab reaches (the handlers seen as the page adds them: clickable())
  const clicky = window.__clickable || new WeakSet(), picks = window.__picksOnFocus || new WeakSet();
  for (const e of document.body.querySelectorAll('*')) {
    if (!clicky.has(e) && typeof e.onclick !== 'function' && getComputedStyle(e).cursor !== 'pointer') continue;
    if (!shown(e) || off(e) || e.closest('[aria-hidden=true], canvas, svg') || e.tagName === 'CANVAS' || e.tagName === 'LABEL') continue;
    const box = e.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue; // (nothing there to click: an empty holder of buttons it handles the clicks of)
    if (e.tabIndex >= 0 || e.closest(CONTROL)?.tabIndex >= 0) continue;
    // (what holds a control goes with it; a row of a table is picked as well as holding its fields, so the focus
    // coming to one of them must pick it: a focus handler on the row, or on each field of it)
    const held = [...e.querySelectorAll(CONTROL)].filter((c) => shown(c) && !off(c));
    if (held.length && (e.tagName !== 'TR' || picks.has(e) || held.every((c) => picks.has(c) || c.tagName === 'BUTTON'))) continue;
    const item = e.closest(CONTROL), g = item?.parentElement?.closest(GROUP);
    if (item && g && [...g.querySelectorAll(CONTROL)].some((c) => shown(c) && !off(c) && reached(c))) continue;
    if (item && g?.matches('[role=menu], [role=menubar]')) continue; // (focused by the menu)
    // (a part of one already listed, as a row's name in a row that cannot be reached, is not said again)
    if (out.clickOnly.some((x) => x.el.contains(e))) continue;
    out.clickOnly.push({ el: e, said: say(e) });
  }
  out.clickOnly = out.clickOnly.map((x) => x.said);
  for (const e of document.querySelectorAll('[aria-hidden=true] *, [aria-hidden=true]')) {
    if (shown(e) && !off(e) && e.tabIndex >= 0 && e.matches(`${CONTROL}, [tabindex]`)) out.hiddenFocus.push(say(e));
  }
  // contrast (WCAG 2: relative luminance; colours with alpha laid over what is behind them)
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (t, b) => { const a = t.a + b.a * (1 - t.a); if (!a) return { r: 0, g: 0, b: 0, a: 0 }; const mix = (k) => (t[k] * t.a + b[k] * b.a * (1 - t.a)) / a; return { r: mix('r'), g: mix('g'), b: mix('b'), a }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const seen = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement;
    if (!n.textContent.trim() || !e || seen.has(e)) continue;
    seen.add(e);
    if (!shown(e) || e.closest('[aria-hidden=true], [inert], option, :disabled, [aria-disabled=true]')) continue;
    const s = getComputedStyle(e);
    let opacity = 1, picture = false;
    const layers = [];
    for (let x = e; x; x = x.parentElement) {
      const xs = getComputedStyle(x);
      opacity *= Number(xs.opacity);
      if (xs.backgroundImage !== 'none' || x.tagName === 'CANVAS') { picture = true; break; }
      const b = parse(xs.backgroundColor);
      if (b && b.a > 0) layers.push(b);
      if (b && b.a === 1) break;
    }
    if (picture || opacity < 0.05) continue; // (over a picture, or not shown until the pointer is over it)
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    const c = parse(s.color);
    const fg = over({ ...c, a: c.a * opacity }, bg);
    const size = parseFloat(s.fontSize), large = size >= 24 || (Number(s.fontWeight) >= 700 && size >= 18.66);
    const need = large ? 3 : 4.5, L1 = lum(fg), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    out.measured++;
    if (ratio < need) out.contrast.push(`${say(e)} ${ratio.toFixed(2)} (needs ${need}): ${s.color} on rgb(${bg.r.toFixed(0)}, ${bg.g.toFixed(0)}, ${bg.b.toFixed(0)})`);
  }
  out.treeItems = [...document.querySelectorAll('[role=treeitem]')].filter((e) => shown(e) && !e.closest('[aria-hidden=true]')).length;
  out.page = { lang: document.documentElement.lang, title: document.title.trim(), main: document.querySelectorAll('main, [role=main]').length };
  return out;
}

const axeAllowedSeen = new Set();
if (!axeSource) console.log('SKIP the checks of axe-core: it is not installed (npm ci)');
const browser = pageCoverage(await chromium.launch());
const totals = { states: 0, controls: 0, measured: 0 };
async function check(page, cdp, issues, state) {
  await page.waitForTimeout(250);
  totals.states++;
  issues.length = 0;
  await cdp.send('Audits.checkFormsIssues').catch(() => {});
  await page.waitForTimeout(100);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const live = nodes.filter((n) => !n.ignored && NAMED.has(n.role?.value));
  totals.controls += live.length;
  const nameless = [];
  for (const n of live.filter((x) => !(x.name?.value || '').trim())) {
    const html = n.backendDOMNodeId ? (await cdp.send('DOM.getOuterHTML', { backendNodeId: n.backendDOMNodeId }).catch(() => ({ outerHTML: '?' }))).outerHTML : '?';
    nameless.push(`${n.role.value}: ${html.replace(/\s+/g, ' ').slice(0, 110)}`);
  }
  const forms = [];
  for (const i of issues) {
    const t = i.details?.genericIssueDetails?.errorType;
    if (!FORM_ISSUES.has(t)) continue;
    const id = i.details.genericIssueDetails.violatingNodeId;
    const html = id ? (await cdp.send('DOM.getOuterHTML', { backendNodeId: id }).catch(() => ({ outerHTML: '?' }))).outerHTML : '';
    forms.push(`${t}: ${html.replace(/\s+/g, ' ').slice(0, 110)}`);
  }
  const r = await page.evaluate(inPage);
  totals.measured += r.measured;
  const MAX = process.argv.includes('--all') ? Infinity : 6; // (--all lists every one)
  const list = (a) => (a.length ? `: ${[...new Set(a)].slice(0, MAX).join('; ')}${a.length > MAX ? `; and ${a.length - MAX} more` : ''}` : '');
  // a tree's items reach assistive technology as tree items, each named (not as unnamed generic elements:
  // an item's role holds only where its parents' roles let it, a tree's group or the tree itself)
  const axItems = live.filter((n) => n.role.value === 'treeitem' && (n.name?.value || '').trim()).length;
  if (r.treeItems) {
    const arrows = live.filter((n) => n.role.value === 'treeitem' && /[▼▶]/.test(n.name?.value || '')).map((n) => n.name.value);
    ok(!r.folds.length && !arrows.length, `${state}: its tree items say whether they are open, and their names leave out the arrow${list([...r.folds, ...arrows])}`);
  }
  ok(!r.names.length, `${state}: a control's name holds the words it shows, and says none twice${list(r.names)}`);
  if (r.treeItems) ok(axItems === r.treeItems, `${state}: each of its ${r.treeItems} tree items is a named tree item to assistive technology (${axItems} are)`);
  ok(!nameless.length, `${state}: each of its ${live.length} controls, dialogs, menus, lists and images has a name${list(nameless)}`);
  ok(!r.refs.length && !forms.length, `${state}: what labels and describes them is there, once, and Chromium finds nothing wrong with its form fields${list([...r.refs, ...forms])}`);
  ok(!r.keyboard.length && !r.hiddenFocus.length, `${state}: every control is reached from the keyboard, and nothing hidden takes the focus${list([...r.keyboard, ...r.hiddenFocus.map((x) => `hidden but focusable: ${x}`)])}`);
  ok(!r.clickOnly.length, `${state}: what is clicked on can take the focus too${list(r.clickOnly)}`);
  ok(!r.contrast.length, `${state}: its text stands out from what is behind it (WCAG AA, ${r.measured} pieces of text)${list(r.contrast)}`);
  if (axeSource) {
    if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(axeSource);
    const found = await page.evaluate(async (AXE_ALSO) => {
      const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, rules: Object.fromEntries(AXE_ALSO.map((id) => [id, { enabled: true }])), resultTypes: ['violations'] });
      return res.violations.flatMap((v) => v.nodes.map((n) => ({ rule: v.id, target: n.target.join(' '), html: n.html.replace(/\s+/g, ' ').slice(0, 90), why: n.failureSummary?.split('\n')[1]?.trim() || v.help })));
    }, AXE_ALSO);
    const kept = found.filter((f) => { const a = AXE_ALLOWED.find(([rule, re]) => rule === f.rule && re.test(f.target)); if (a) axeAllowedSeen.add(a); return !a; });
    ok(!kept.length, `${state}: axe finds nothing against WCAG 2.2 A and AA${list(kept.map((f) => `${f.rule}: ${f.target} ${f.html} (${f.why})`))}`);
  }
  return r;
}

try {
  for (const scheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: scheme });
    // (the elements the page gives a click handler, to find those the keyboard cannot reach)
    await context.addInitScript(() => {
      const seen = new WeakSet(), picks = new WeakSet(), add = EventTarget.prototype.addEventListener;
      window.__clickable = seen;
      window.__picksOnFocus = picks;
      EventTarget.prototype.addEventListener = function (type, ...rest) {
        if ((type === 'click' || type === 'dblclick') && this instanceof Element) seen.add(this);
        if ((type === 'focusin' || type === 'focus') && this instanceof Element) picks.add(this);
        return add.call(this, type, ...rest);
      };
    });
    const page = await context.newPage();
    await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
    const cdp = await context.newCDPSession(page);
    const issues = [];
    cdp.on('Audits.issueAdded', (e) => issues.push(e.issue));
    await cdp.send('DOM.getDocument', { depth: -1 });
    await cdp.send('Audits.enable');
    await page.goto(`${base}/index.html?nostart`);
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); document.querySelectorAll('.wn-toast, .toast').forEach((t) => { t.remove(); }); });
    const closeAll = () => page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });
    const T = (s) => `${s} (${scheme})`;

    const first = await check(page, cdp, issues, T('the window as it opens'));
    if (scheme === 'light') {
      ok(first.page.lang && first.page.title && first.page.main === 1, `the page says its language (${first.page.lang}) and its title ("${first.page.title}"), and has one main region (${first.page.main})`);
    }
    // the same with the user's name set, whose initials show at the top right
    await page.evaluate(() => { const chip = document.getElementById('user-chip'); chip.click(); });
    await page.fill('#wl-name', 'Ada Lovelace');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('user-chip').textContent === 'AL');
    await check(page, cdp, issues, T('the window with a user name set'));
    // a group of the Project Explorer, folded and opened with a click, Enter and Space
    if (scheme === 'light') {
      const group = page.locator('.tree > .tree-sec > .node').first();
      const state = () => group.evaluate((n) => ({ says: n.getAttribute('aria-expanded'), open: String(getComputedStyle(n.parentElement.querySelector(':scope > ul')).display !== 'none') }));
      const seen = [await state()];
      await group.click(); seen.push(await state());
      await group.focus();
      for (const key of ['Enter', 'Space', 'ArrowLeft', 'ArrowRight']) { await page.keyboard.press(key); seen.push(await state()); }
      ok(seen.every((x) => x.says === x.open) && seen.map((x) => x.open).join() === 'true,false,true,false,false,true',
        `a group of the Project Explorer says whether it is open after a click, Enter, Space, Left and Right (says ${seen.map((x) => x.says)}, is ${seen.map((x) => x.open)})`);
    }
    // each ribbon tab
    const tabs = await page.locator('.rtab-list [role=tab]').allTextContents();
    for (const [i, name] of tabs.entries()) {
      await page.locator('.rtab-list [role=tab]').nth(i).click();
      await check(page, cdp, issues, T(`the ribbon's ${name.trim()} tab`));
    }
    await page.locator('.rtab-list [role=tab]').first().click();
    // the File menu
    await page.click('#file-btn');
    await page.waitForSelector('[role=menu]');
    await check(page, cdp, issues, T('the File menu'));
    await page.keyboard.press('Escape');
    // an element selected
    await page.evaluate(() => { const app = window.opencubeApp; const all = [...app.doc.elements()]; const w = all.find((e) => e.kind === 'wall') || all[0]; app.ui.setSelection([w.id]); });
    await check(page, cdp, issues, T('a wall selected, with its properties'));
    await page.evaluate(() => window.opencubeApp.ui.setSelection([]));
    // the dialogs most used
    // (two of each list the project has none of, to move between: filters, colour fills, view standards)
    if (scheme === 'light') {
      await page.evaluate(async () => {
        const app = window.opencubeApp, doc = app.doc;
        const { setItems } = await import('/src/model/records.js');
        const { makeFill, saveFills } = await import('/src/model/colourFill.js');
        const { newStandard } = await import('/src/model/viewLinks.js');
        const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan');
        doc.run('Lists to pick from', () => {
          setItems(doc, 'filter', [{ id: 'f-a', name: 'Walls Over 3 m', cats: ['wall'], rules: [] }, { id: 'f-b', name: 'Doors', cats: ['door'], rules: [] }]);
          saveFills(doc, [makeFill(doc, app.regen, 'roomName', { id: 'cf-a', name: 'Rooms A' }), makeFill(doc, app.regen, 'roomName', { id: 'cf-b', name: 'Rooms B' })].filter(Boolean));
          newStandard(doc, plan, 'Plans A'); newStandard(doc, plan, 'Plans B');
          doc.patch('views', app.ui.activeView.view.id, { vgFilters: [{ id: 'f-a', enabled: true, visible: true }, { id: 'f-b', enabled: true, visible: true }] });
        });
        await (await import('/src/kernel/actions.js')).actions.run('annotate.setKeynotes', { keys: [{ key: '03', text: 'Concrete', parent: '' }, { key: '04', text: 'Masonry', parent: '' }], renames: {} });
      });
    }
    const LISTS = ['materials', 'viewFilters', 'linePatterns', 'colourFills', 'viewStandards', 'profiles'];
    for (const [cmd, what] of [['about', 'About'], ['shortcuts', 'Keyboard Shortcuts'], ['projectInfo', 'Project Details'], ['vg', 'Graphic Settings'], ['lineStyles', 'Line Styles'], ['materials', 'Materials'],
      ['viewFilters', 'Filters'], ['linePatterns', 'Dash Patterns'], ['colourFills', 'Colour Fills'], ['viewStandards', 'View Standards'], ['profiles', 'Profiles'], ['snapsSettings', 'Snaps'],
      ['keynoteList', 'Keynote List'], ['browserStorage', 'Browser Storage']]) {
      await page.evaluate((c) => { window.opencubeApp.commands.run(c); }, cmd); // (not waiting for a dialog that answers when it closes)
      await page.waitForTimeout(300);
      await check(page, cdp, issues, T(`${what}`));
      // its list from the keyboard: Tab reaches the row picked, Down moves to the next, Enter picks it
      if (scheme === 'light' && LISTS.includes(cmd)) {
        const box = page.locator('.dialog [role=listbox]').first();
        const rows = await box.locator('[role=option]').count();
        if (rows < 2) ok(false, `${what}: its list is a list box of the rows it has (${rows} options found)`);
        else {
          await box.locator('[role=option][tabindex="0"]').focus();
          const before = await page.evaluate(() => document.activeElement?.textContent);
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('Enter');
          await page.waitForTimeout(100);
          const after = await page.evaluate(() => { const a = document.activeElement; return { text: a?.textContent, picked: a?.getAttribute('aria-selected'), role: a?.getAttribute('role'), tab: a?.tabIndex }; });
          ok(after.role === 'option' && after.picked === 'true' && after.tab === 0 && after.text !== before,
            `${what}: its list is a list box the keyboard moves in and picks from, and the focus stays on the row picked (${JSON.stringify(before?.slice(0, 20))} to ${JSON.stringify(after.text?.slice(0, 20))})`);
        }
      }
      await closeAll();
      await page.keyboard.press('Escape');
    }
    // the dialogs whose rows are picked by the focus as well as by a click: Tab into a row's field picks its row
    if (scheme === 'light') {
      const PICKED = [
        ['Graphic Settings\' filters', (app) => { app.dialogs.visibilityGraphics(app.ui.activeView.view.id, { tab: 'filters' }); }],
        ['Line Styles', (app) => { app.commands.run('lineStyles'); }],
        ['Edit Build-up', (app) => { app.dialogs.editStructure('', app.doc.typesOf('wall').find((t) => t.layers?.length > 1), () => {}); }],
        ['Keynote List', (app) => { app.commands.run('keynoteList'); }],
      ];
      for (const [what, open] of PICKED) {
        await page.evaluate(`(${open})(window.opencubeApp)`);
        await page.waitForSelector('.dialog table.grid');
        // (past the moment after it opens when a dialog gives its first field the focus: a timer of the page's own)
        await page.evaluate(() => new Promise((r) => { setTimeout(r, 100); }));
        await check(page, cdp, issues, T(`${what}, with rows`));
        // the first field of the last two rows with fields, each focused in turn
        const seen = await page.evaluate(() => {
          const rows = [...document.querySelectorAll('.dialog table.grid tr')].filter((r) => r.querySelector('td input, td select')).slice(-2);
          const look = () => rows.map((r) => `${r.className}|${r.style.background}`);
          return rows.map((r, i) => { const f = r.querySelector('td input, td select'); f.focus(); const l = look(); return { i, looks: l, kept: document.activeElement === f }; });
        });
        ok(seen.length === 2 && seen.every((x) => x.kept) && seen[0].looks[0] === seen[1].looks[1] && seen[0].looks[1] === seen[1].looks[0] && seen[0].looks[0] !== seen[0].looks[1],
          `${what}: the focus coming to a row's field picks the row, and stays on the field (${JSON.stringify(seen.map((x) => x.looks))})`);
        if (what === 'Graphic Settings\' filters') {
          const off = await page.evaluate(() => { const [a, b] = document.querySelectorAll('.dialog tr[data-filter]'); const state = (r) => { r.querySelector('input').focus(); return ['Up', 'Down'].map((l) => [...document.querySelectorAll('.dialog .gx-bar .btn')].find((x) => x.textContent === l).disabled); }; return [state(a), state(b)]; });
          ok(JSON.stringify(off) === '[[true,false],[false,true]]', `and its Up and Down go by the row picked (turned off: ${JSON.stringify(off)})`);
        }
        await closeAll();
      }
    }
    // the Object Editor, maximised over the project
    await page.click('#file-btn');
    await page.click('[role=menu] [role=menuitem]:has-text("New Object")');
    await page.waitForSelector('.dialog');
    await check(page, cdp, issues, T('New Object\'s templates'));
    await page.locator('.dialog-foot .btn.primary').last().click();
    await page.waitForSelector('.fe-root');
    await page.waitForTimeout(500);
    await check(page, cdp, issues, T('the Object Editor'));
    await context.close();
  }
} finally { await browser.close(); }
if (axeSource) {
  const stale = AXE_ALLOWED.filter((a) => !axeAllowedSeen.has(a));
  ok(!stale.length, `each of the ${AXE_ALLOWED.length} things axe reports that are left as they are is still there${stale.length ? `: take out ${stale.map(([rule, re]) => `${rule} ${re}`).join(', ')}` : ''}`);
}
console.log(`\n${totals.states} states, ${totals.controls} controls and the like, ${totals.measured} pieces of text measured`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
