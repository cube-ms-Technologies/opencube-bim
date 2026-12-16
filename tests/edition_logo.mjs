// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An edition's own logo and page icon (branding.logo, branding.icon: src/ui/brand.js, docs/PLUGINS.md, Editions):
//   node tests/edition_logo.mjs
//
//   the portal bar  the brand as the shell fills it (showBrand on #brand): the edition's logo, an <img> whose
//                   file, alt text and size are the manifest's, in place of the mark; where its file does not
//                   load, the mark where the edition names it, else no brand (and no divider after it)
//   the tab         the page's icon (showPageIcon on <link rel="icon">): the mark or the plain cube at once,
//                   the edition's own once its file has loaded, and never one that does not load
//   as today        an edition without them (the open one) shows the mark, or nothing, as before, and the
//                   page's icon is pageIcon() with nothing else asked for
//   its own files   only a path in the app's folder to an SVG or PNG is taken: an address, a path from the
//                   top or out of the folder, a hidden name or another kind of file is left out, and said;
//                   the app, the manifest's schema and tools/build.mjs take the same paths
//   What's new      the note on the openCUBE mark in the top bar and the tab is left out where a logo or an
//                   icon of the edition's own is there instead
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.OPENCUBE_TEST_EDITION = 'open'; // (what it checks as today is the open edition's, in an overlay's tests too)
const { ROOT } = await import('./harness.mjs');
const brand = await import('../src/ui/brand.js');
const { setBranding, branding, showBrand, showPageIcon, pageIcon, openCubeMark, ownFile } = brand;
const { entries } = await import('../src/ui/whatsnew.js');

const root = fileURLToPath(ROOT);
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// just enough of a DOM: elements with children, attributes as properties, classes, and the images made
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.cls = new Set(); this.hidden = false; this.title = ''; this.parentNode = null; this.nextElementSibling = null; }
  get className() { return [...this.cls].join(' '); }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { return { contains: (c) => this.cls.has(c) }; }
  append(...kids) { for (const c of kids) { c.parentNode = this; this.children.push(c); } }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; }
  set innerHTML(v) { this.html = v; this.children = []; }
  get innerHTML() { return this.html ?? ''; }
}
const made = [];
globalThis.document = { createElement: (t) => { const e = new El(t); made.push(e); return e; } };
// the portal bar's brand and the divider after it, as index.html has them
const portal = () => { const bar = new El('div'), div = new El('span'); div.className = 'pb-div'; bar.nextElementSibling = div; return { bar, div }; };
const warned = [];
const { warn } = console;
console.warn = (...a) => warned.push(a.join(' '));

const START = branding(); // (the open edition's, which the harness took)
const DEMO = { name: 'Demo BIM', maker: 'Demo', mark: '' };

// ---------------------------------------------------------------- without a logo or an icon: as today
{
  ok(START.logo === null && START.icon === '' && START.mark === 'opencube', 'the open edition gives no logo or icon of its own, and names the openCUBE mark');
  const { bar, div } = portal();
  made.length = 0;
  showBrand(bar);
  const ids = (h) => h.replace(/"oc\d+"|#oc\d+\)/g, 'oc'); // (its gradient's id is new each time it is drawn)
  ok(ids(bar.innerHTML) === ids(openCubeMark(22)) && /class="ocube-mark"/.test(bar.innerHTML) && (bar.innerHTML.match(/<path /g) || []).length === 6 && /height="22"/.test(bar.innerHTML)
    && bar.title === brand.APP_NAME && !bar.hidden && !div.hidden && !made.length && !bar.children.length,
    'its portal bar shows the openCUBE mark, 22 pixels high and titled with its name, and makes no image, as before');
  const link = { href: '' };
  showPageIcon(link);
  ok(link.href === pageIcon() && /^data:image\/svg\+xml,/.test(link.href) && !made.length, 'its page icon is the openCUBE mark\'s, given at once, with nothing else asked for');
  setBranding({ mark: '' });
  const none = portal();
  showBrand(none.bar);
  const plain = { href: '' };
  showPageIcon(plain);
  ok(none.bar.hidden && none.div.hidden && !none.bar.innerHTML && !made.length && plain.href === pageIcon() && !decodeURIComponent(plain.href).includes('linearGradient'),
    'an edition with no mark and no logo shows no brand and no divider in its portal bar, and the plain cube as its icon, as before');
  setBranding({ mark: 'opencube' });
}

// ---------------------------------------------------------------- with a logo and an icon of its own
{
  setBranding({ ...DEMO, logo: { src: 'editions/demo/logo.svg', alt: 'Demo & "Co" <b>', height: 26, aspect: 4 }, icon: 'editions/demo/icon.png' });
  const B = branding();
  ok(B.logo?.src === 'editions/demo/logo.svg' && B.logo.alt === 'Demo & "Co" <b>' && B.logo.height === 26 && B.logo.aspect === 4 && B.icon === 'editions/demo/icon.png' && !warned.length,
    'an edition\'s logo ({ src, alt, height, aspect }) and icon are taken from its branding');
  const { bar, div } = portal();
  made.length = 0;
  showBrand(bar);
  const img = bar.children[0];
  ok(bar.children.length === 1 && img?.tagName === 'IMG' && img.className === 'pb-logo' && img.src === 'editions/demo/logo.svg' && img.alt === 'Demo & "Co" <b>'
    && img.height === 26 && img.width === 104 && img.draggable === false && bar.title === 'Demo BIM' && !bar.hidden && !div.hidden,
    'its portal bar shows its logo, an image of its file 26 pixels high and 104 wide (its aspect), with its alt text, titled with the product\'s name');
  ok(bar.html === undefined && !bar.innerHTML.includes('<b>'), 'the logo is an element made in the page, its path and alt text set on it, never written into HTML');
  img.onerror();
  ok(!bar.children.length && bar.hidden && div.hidden, 'where its file does not load, the logo is taken away, and with no mark named the brand is hidden as it would be without a logo');
  setBranding({ mark: 'opencube' });
  const marked = portal();
  showBrand(marked.bar);
  marked.bar.children[0].onerror();
  ok(!marked.bar.children.length && /class="ocube-mark"/.test(marked.bar.innerHTML) && !marked.bar.hidden && marked.bar.title === 'Demo BIM',
    'and where the edition names the mark, the mark is shown in its place');

  setBranding({ mark: '' });
  made.length = 0;
  const link = { href: '' };
  showPageIcon(link);
  const probe = made[0];
  ok(link.href === pageIcon() && made.length === 1 && probe.tagName === 'IMG' && probe.src === 'editions/demo/icon.png', 'its page icon: the plain cube at once, while its own file is loaded');
  probe.onload();
  ok(link.href === 'editions/demo/icon.png', 'and its own once the file has loaded');
  made.length = 0;
  const failing = { href: '' };
  showPageIcon(failing);
  made[0].onerror?.();
  ok(failing.href === pageIcon(), 'where its file does not load, the plain cube stays (or the mark, where it names one)');
}

// ---------------------------------------------------------------- the logo's alt text and size where the manifest leaves them out
{
  setBranding({ ...DEMO, logo: { src: 'logo.png' } });
  let L = branding().logo;
  const at = (src, more = {}) => { setBranding({ logo: { src, ...more } }); const { bar } = portal(); showBrand(bar); return bar.children[0]; };
  const plain = at('logo.png');
  ok(L?.alt === 'Demo' && L.height === 22 && L.aspect === null && plain.alt === 'Demo' && plain.height === 22 && plain.width === undefined,
    'with no alt text, the logo\'s is the maker\'s name; with no height, it is drawn 22 pixels high, as the mark; with no aspect, as wide as its file');
  setBranding({ maker: '' });
  ok(branding().logo?.alt === 'Demo BIM', 'with no maker either, its alt text is the product\'s name');
  ok(at('logo.png', { height: 100 }).height === 34 && at('logo.png', { height: 3 }).height === 12 && at('logo.png', { height: -5, aspect: 'wide' }).height === 22 && at('logo.png', { aspect: -1 }).width === undefined,
    'its height is kept within the portal bar (12 to 34 pixels); a height or aspect that is not a positive number is left out');
  setBranding({ about: 'x' });
  L = branding().logo;
  setBranding({ logo: null, icon: '' });
  ok(L?.src === 'logo.png' && branding().logo === null && branding().icon === '', 'what the branding leaves out stays as it is; null and "" take the logo and the icon away');
}

// ---------------------------------------------------------------- only files of its own
{
  const good = ['logo.svg', 'editions/acme/logo.svg', 'plugins/acme-brand/img/Logo_2x.PNG', 'brand/acme-logo.v2.svg'];
  const bad = ['https://example.org/logo.svg', '//example.org/logo.svg', '/logo.svg', '../logo.svg', 'editions/../../logo.svg', 'editions/./logo.svg',
    '.hidden/logo.svg', 'editions/.logo.svg', 'data:image/svg+xml,<svg/>', 'javascript:alert(1)//.svg', 'file:///etc/logo.svg', 'C:\\logo.svg',
    'editions\\acme\\logo.svg', 'logo.svg?x=1', 'logo.svg#x', 'logo.gif', 'logo.svg.js', 'a b/logo.svg', 'logo%2e%2e.svg', '', 42, null, { src: 'logo.svg' }];
  const taken = bad.filter((p) => ownFile(p));
  ok(good.every((p) => ownFile(p) === p) && !taken.length, `a path in the app's folder to an SVG or PNG is taken; an address, a path from the top or out of the folder, a hidden name or another kind of file is not${taken.length ? ` (taken: ${taken.join(', ')})` : ''}`);
  warned.length = 0;
  setBranding({ ...DEMO, logo: { src: 'https://example.org/logo.svg', alt: 'x' }, icon: '../icon.png' });
  ok(branding().logo === null && branding().icon === '' && warned.length === 2 && warned.every((w) => /is not a file of this build/.test(w)),
    'an edition\'s logo or icon that is not a file of its own is left out, and the console says so');
  const { bar } = portal();
  made.length = 0;
  showBrand(bar);
  ok(bar.hidden && !made.length, 'and its portal bar is as it would be without one');

  // the manifest's schema and tools/build.mjs take paths by the same rule as the app
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'types', 'plugin.schema.json'), 'utf8'));
  const props = schema.$defs.edition.properties.branding.properties;
  const pat = [new RegExp(props.logo.properties.src.pattern), new RegExp(props.icon.pattern)];
  const strs = [...good, ...bad.filter((p) => typeof p === 'string')];
  const differ = strs.filter((p) => pat.some((re) => re.test(p) !== !!ownFile(p)));
  const rule = (f) => (fs.readFileSync(path.join(root, f), 'utf8').match(/const OWN_FILE = (\/.*\/i);/) || [])[1];
  ok(!differ.length && rule('src/ui/brand.ts') && rule('src/ui/brand.ts') === rule('tools/build.mjs'),
    `the manifest's schema ($defs.edition: branding.logo.src, branding.icon) and tools/build.mjs take the same paths as the app${differ.length ? ` (not: ${differ.join(', ')})` : ''}`);
  const { checkSchema } = await import('../src/kernel/actions.js');
  const manifest = (b) => ({ id: 'demo', plugins: [], branding: { name: 'Demo BIM', ...b } });
  ok(!checkSchema(schema.$defs.edition, manifest({ logo: { src: 'editions/demo/logo.svg', alt: 'Demo', height: 22, aspect: 4.4 }, icon: 'editions/demo/icon.svg' }))
    && !checkSchema(schema.$defs.edition, manifest({ logo: null }))
    && checkSchema(schema.$defs.edition, manifest({ logo: { alt: 'Demo' } })) && checkSchema(schema.$defs.edition, manifest({ logo: { src: 'logo.svg', width: 90 } }))
    && checkSchema(schema.$defs.edition, manifest({ logo: { src: 'logo.svg', height: 60 } })) && checkSchema(schema.$defs.edition, manifest({ icon: 3 })),
    'a manifest with a logo and an icon fits the edition\'s shape; one whose logo has no file, a key it does not know or a height past the bar\'s does not');
}

// ---------------------------------------------------------------- the shell and the start-up use them; What's new
{
  const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  ok(/showBrand\(\$\('brand'\)\)/.test(src('src/ui/shell.ts')) && !/openCubeMark/.test(src('src/ui/shell.ts')) && /showPageIcon\(icon\)/.test(src('src/main.ts')),
    'the shell fills the portal bar\'s brand with showBrand, and the start-up gives the page its icon with showPageIcon');
  const NOTE = /^openCUBE has its own mark/;
  const noted = () => entries().some((e) => e.items.some((t) => NOTE.test(t)));
  setBranding({ ...START, logo: null, icon: '' });
  const before = noted();
  setBranding({ logo: { src: 'logo.svg' } });
  const withLogo = noted();
  setBranding({ logo: null, icon: 'icon.svg' });
  const withIcon = noted();
  setBranding({ icon: '' });
  ok(before && !withLogo && !withIcon && noted(), 'What\'s new tells of the openCUBE mark in the top bar and the tab where it is there, and not where a logo or an icon of the edition\'s own is');
}

console.warn = warn;
delete globalThis.document;
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
