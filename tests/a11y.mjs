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
//               dialog, menu, tab list, tree, list box and image has a name (WCAG 4.1.2, 1.1.1)
//   references  aria-labelledby, aria-describedby, aria-controls and a label's for name elements that
//               are there, and once (4.1.2)
//   keyboard    every control can be reached with Tab, or is one of a group (tabs, a tree, a toolbar)
//               that Tab reaches, or is an item of a menu, which takes the focus as it opens and moves it
//               with the arrows; nothing hidden from assistive technology takes the focus (2.1.1)
//   forms       Chromium's own checks of form fields (its DevTools Issues: a label for nothing, a field
//               with no label, ids twice). Not counted: "neither an id nor a name", which is about the
//               browser filling in forms, and this app keeps that off
//   contrast    text against what is behind it: 4.5 to 1, or 3 to 1 for large text (1.4.3). Text over
//               a picture or a view's canvas is not measured, nor a control that is turned off, nor text
//               that shows only while the pointer is over its control (until then it has no opacity)
//   page        the page has a language, a title and one main region (3.1.1, 2.4.2, 1.3.1)
// What a person checks by hand (a screen reader's reading, the order the focus moves in) is not here.
//   node tests/a11y.mjs --all   lists every element that fails, not the first few
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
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
  const out = { refs: [], keyboard: [], hiddenFocus: [], contrast: [], page: {}, measured: 0 };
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
  out.page = { lang: document.documentElement.lang, title: document.title.trim(), main: document.querySelectorAll('main, [role=main]').length };
  return out;
}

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
  ok(!nameless.length, `${state}: each of its ${live.length} controls, dialogs, menus, lists and images has a name${list(nameless)}`);
  ok(!r.refs.length && !forms.length, `${state}: what labels and describes them is there, once, and Chromium finds nothing wrong with its form fields${list([...r.refs, ...forms])}`);
  ok(!r.keyboard.length && !r.hiddenFocus.length, `${state}: every control is reached from the keyboard, and nothing hidden takes the focus${list([...r.keyboard, ...r.hiddenFocus.map((x) => `hidden but focusable: ${x}`)])}`);
  ok(!r.contrast.length, `${state}: its text stands out from what is behind it (WCAG AA, ${r.measured} pieces of text)${list(r.contrast)}`);
  return r;
}

try {
  for (const scheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme: scheme });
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
    for (const [cmd, what] of [['about', 'About'], ['shortcuts', 'Keyboard Shortcuts'], ['projectInfo', 'Project Details'], ['vg', 'Graphic Settings'], ['lineStyles', 'Line Styles'], ['materials', 'Materials'], ['snapsSettings', 'Snaps']]) {
      await page.evaluate((c) => window.opencubeApp.commands.run(c), cmd);
      await page.waitForTimeout(300);
      await check(page, cdp, issues, T(`${what}`));
      await closeAll();
      await page.keyboard.press('Escape');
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
console.log(`\n${totals.states} states, ${totals.controls} controls and the like, ${totals.measured} pieces of text measured`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
