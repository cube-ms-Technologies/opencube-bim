// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The script of the cube.ms pages that launch the editor (hosting/cube.ms/page.js), in Chromium:
//   node tests/hosting_cube_ms_page.mjs
// Two pages of the test's own, their launchers and dialogs made as Webflow makes them on cube.ms, are served at
// https://www.cube.ms/open/bim and https://www.cube.ms/open, and the script at /open/bim/app/cube-page.js. The
// editor's address (without a last slash, as www.cube.ms serves it) is answered with no content (204), so a page
// that asks for it stays as it is, to be looked at.
// The visitor is signed in to CUBE where the browser holds the cookie CUBE sets on cube.ms (cube_logged_in=1).
//   signed out   the BIM dialog's first action is the link to sign in to CUBE (its sign-in page at the top of
//                app.cube.ms), back to the editor, and its link to GitHub comes second; the wording that says the
//                editor is coming soon is replaced, the site's own wording is kept; a launcher opens the dialog
//   signed in    the hero's and the footer's launchers, clicked or by Enter, open the editor in the same tab, and
//                the dialog stays closed; the page's own handlers still see the click (the site's analytics)
//   #sign-in     opens the dialog for a visitor signed out and the editor for one signed in; the address loses it
//   the rest     the openCUBE CAD dialog and its launcher are as they were, though that launcher reads Launch in
//                Browser too; the script loaded twice does no more than once
// It needs Playwright with Chromium; without them it says so and is skipped.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { skip } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const SITE = 'https://www.cube.ms';
const EDITOR = `${SITE}/open/bim/app`;
const SIGN_IN = 'https://app.cube.ms/?redirectUrl=https%3A%2F%2Fwww.cube.ms%2Fopen%2Fbim%2Fapp';
const GITHUB = 'https://github.com/cube-ms-Technologies/opencube-bim';
const SCRIPT = fs.readFileSync(new URL('../hosting/cube.ms/page.js', import.meta.url), 'utf8');

// The pages: a dialog as Webflow writes one on cube.ms, the BIM dialog's actions, and a launcher.
const dialog = (id, tag, title, text, actions) => `<dialog aria-labelledby="${id}-title" id="${id}" class="os-modal w-modal">
<div class="os-modal_body"><button aria-label="Close" type="button" commandfor="${id}" command="close" class="os-modal_close w-modal-trigger">×</button>
<div class="rvt-card_tag">${tag}</div><h3 id="${id}-title" class="os-proj_title">${title}</h3><p class="os-proj_text">${text}</p>
${actions}</div></dialog>`;
const BIM_ACTIONS = `<div class="os-modal_actions"><a href="${GITHUB}" target="_blank" class="hero-ai_button w-button">Go to GitHub →</a>
<button type="button" commandfor="w-modal-bim" command="close" class="hero-ai_button is-secondary w-button w-modal-trigger">Close</button></div>`;
const launcher = (id, classes) => `<button type="button" commandfor="${id}" command="show-modal" class="${classes} w-modal-trigger">`
  + 'Launch in Browser →</button>';
const CAD = dialog('w-modal-cad', 'openCUBE CAD', 'Coming soon', 'openCUBE CAD is still in development.',
  '<button type="button" commandfor="w-modal-cad" command="close" class="hero-ai_button os-btn-sm w-button w-modal-trigger">Got it</button>');
const page = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>openCUBE</title></head><body>
${body}
<script src="/open/bim/app/cube-page.js" defer></script></body></html>`;
const PAGES = {
  // openCUBE BIM's: the hero's launcher, the dialog as Webflow has it until the editor is live, and the footer's
  // launcher, whose words are in boxes of their own
  [`${SITE}/open/bim`]: page(`<main>${launcher('w-modal-bim', 'hero-ai_button')}
<a href="${GITHUB}" class="hero-ai_button is-secondary">View on GitHub</a>
${dialog('w-modal-bim', 'openCUBE BIM', 'Live in your browser soon', 'We are finishing the browser version.', BIM_ACTIONS)}</main>
<footer><button data-cs-link="wrapper" type="button" commandfor="w-modal-bim" command="show-modal"`
    + ' class="footer-top--right-link w-inline-block w-modal-trigger"><div class="footer-top-right-link--contents">'
    + '<div>LAUNCH IN BROWSER</div><div data-cs-link="arrow">-&gt;</div></div></button></footer>'),
  // all of openCUBE's: BIM's launcher, its dialog in wording of the site's own, and CAD's launcher, labelled as BIM's
  // is (only what its dialog links to tells the two apart), and its dialog
  [`${SITE}/open`]: page(`${launcher('w-modal-bim', 'os-more')}
${dialog('w-modal-bim', 'openCUBE BIM', 'Model in your browser', 'Free, and open source.', BIM_ACTIONS)}
${launcher('w-modal-cad', 'hero-ai_button os-btn-sm')}
${CAD}`),
};
const HERO = 'main button[command="show-modal"]', FOOTER = 'footer button[command="show-modal"]';

const browser = await chromium.launch();
/** A page in a browser of its own, its visitor signed in to CUBE or not, that loads only what this test serves. */
async function visit(signedIn) {
  const context = await browser.newContext();
  if (signedIn) await context.addCookies([{ name: 'cube_logged_in', value: '1', domain: '.cube.ms', path: '/', secure: true, sameSite: 'Lax' }]);
  await context.route(() => true, (route) => {
    const url = route.request().url().replace(/#.*/, '');
    if (url === EDITOR) return route.fulfill({ status: 204 });
    if (url === `${EDITOR}/cube-page.js`) return route.fulfill({ contentType: 'text/javascript', body: SCRIPT });
    return PAGES[url] ? route.fulfill({ contentType: 'text/html', body: PAGES[url] }) : route.abort();
  });
  return context.newPage();
}
/** Whether doing `act` has the page ask for the editor, as a navigation of the page's own tab, within 5 s. */
async function opensEditor(page, act) {
  const asked = page.waitForRequest((r) => r.url() === EDITOR, { timeout: 5000 })
    .then((r) => r.isNavigationRequest() && r.frame() === page.mainFrame(), () => false);
  await act();
  return asked;
}
/** What the page shows of a dialog: whether it is open, its title and text, and its actions. */
const look = (page, id) => page.evaluate((id) => {
  const d = document.getElementById(id);
  const actions = [...(d.querySelector('.os-modal_actions')?.children ?? [])];
  return {
    open: d.open,
    modal: d.matches(':modal'),
    title: d.querySelector('.os-proj_title').textContent,
    text: d.querySelector('.os-proj_text').textContent,
    actions: actions.map((a) => ({ tag: a.tagName, classes: a.className, href: a.getAttribute('href'), words: a.textContent })),
  };
}, id);
/** Whether the CAD dialog is as the page was written, node for node. */
const cadAsWritten = (page) => page.evaluate((html) => {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content.firstElementChild.isEqualNode(document.getElementById('w-modal-cad'));
}, CAD);

try {
  // ------------------------------------------------------------------ signed out
  {
    const tab = await visit(false);
    await tab.goto(`${SITE}/open/bim`);
    const bim = await look(tab, 'w-modal-bim');
    const [signIn, github, close] = bim.actions;
    const leads = bim.actions.length === 3 && signIn.tag === 'A' && signIn.href === SIGN_IN && signIn.words === 'Sign in →';
    ok(leads && signIn.classes === 'hero-ai_button w-button',
      `signed out, the BIM dialog's first action is the link to sign in to CUBE, which brings the visitor to the editor (${signIn?.words} ${signIn?.href})`);
    ok(github?.href === GITHUB && github.classes === 'hero-ai_button w-button is-secondary' && close?.words === 'Close',
      `and its link to GitHub comes second, as Close does (${github?.classes})`);
    ok(bim.title === 'Open openCUBE BIM in your browser' && bim.text.startsWith('Sign in with your CUBE account to start modelling. '),
      `and the wording that said the editor was coming soon says how to start ("${bim.title}")`);
    await tab.click(HERO);
    ok((await look(tab, 'w-modal-bim')).modal, 'and a launcher opens the dialog');
    await tab.context().close();
  }
  {
    const tab = await visit(false);
    await tab.goto(`${SITE}/open`);
    const bim = await look(tab, 'w-modal-bim');
    ok(bim.title === 'Model in your browser' && bim.text === 'Free, and open source.' && bim.actions[0]?.href === SIGN_IN,
      `wording of the site's own is kept, and the dialog leads with the Sign in link all the same ("${bim.title}")`);
    ok(await cadAsWritten(tab), 'the openCUBE CAD dialog is as the page has it, though it says soon and its launcher reads Launch in Browser');
    await tab.context().close();
  }

  // ------------------------------------------------------------------ signed in
  {
    const tab = await visit(true);
    await tab.goto(`${SITE}/open/bim`);
    const closed = async () => !(await look(tab, 'w-modal-bim')).open;
    // (a handler of the page's own, where the site's analytics put theirs: on the document, as the click comes down)
    await tab.evaluate(() => { window.clicks = 0; document.addEventListener('click', () => { window.clicks++; }, true); });
    ok(await opensEditor(tab, () => tab.click(HERO)) && await closed(), "signed in, the hero's launcher opens the editor in the same tab, and not the dialog");
    ok(await tab.evaluate(() => window.clicks) === 1, "and the page's own handlers still see the click, as the site's analytics do");
    ok(await opensEditor(tab, () => tab.click(FOOTER)) && await closed(), "and so does the footer's, clicked on its words");
    await tab.focus(HERO);
    ok(await opensEditor(tab, () => tab.keyboard.press('Enter')) && await closed(), "and the hero's by the keyboard (Enter)");
    const bim = await look(tab, 'w-modal-bim');
    ok(bim.title === 'Live in your browser soon' && bim.actions.length === 2, 'and the dialog is left as Webflow wrote it');
    await tab.context().close();
  }
  {
    const tab = await visit(true);
    await tab.goto(`${SITE}/open`);
    ok(await cadAsWritten(tab), 'signed in too, the openCUBE CAD dialog is as the page has it');
    ok(await opensEditor(tab, () => tab.click('.os-more')), "the launcher of all of openCUBE's page opens the editor");
    await tab.click('button[commandfor="w-modal-cad"][command="show-modal"]');
    ok(await tab.evaluate(() => document.getElementById('w-modal-cad').open), "and openCUBE CAD's launcher still opens its own dialog");
    await tab.context().close();
  }

  // ------------------------------------------------------------------ #sign-in, where the editor's page sends a visitor not signed in
  {
    const tab = await visit(false);
    await tab.goto(`${SITE}/open/bim#sign-in`);
    const at = await tab.evaluate(() => location.href);
    ok((await look(tab, 'w-modal-bim')).modal && at === `${SITE}/open/bim`,
      `#sign-in, signed out, opens the dialog, and the address is left without it (${at})`);
    await tab.context().close();
  }
  {
    const tab = await visit(true);
    const opened = await opensEditor(tab, () => tab.goto(`${SITE}/open/bim#sign-in`, { waitUntil: 'commit' }));
    const at = await tab.evaluate(() => location.href);
    ok(opened && !(await look(tab, 'w-modal-bim')).open && at === `${SITE}/open/bim`, `and, signed in, opens the editor (${at})`);
    await tab.context().close();
  }

  // ------------------------------------------------------------------ loaded twice
  {
    const tab = await visit(false);
    await tab.goto(`${SITE}/open/bim`);
    const shown = () => tab.evaluate(() => [...document.querySelectorAll('main, footer')].map((e) => e.outerHTML).join('\n'));
    const once = await shown();
    await tab.addScriptTag({ url: '/open/bim/app/cube-page.js' });
    ok((await shown()) === once, 'loaded a second time, the script changes nothing more of the page');
    await tab.context().close();
  }
  {
    const tab = await visit(true);
    await tab.goto(`${SITE}/open/bim`);
    await tab.addScriptTag({ url: '/open/bim/app/cube-page.js' });
    ok(await opensEditor(tab, () => tab.click(HERO)) && !(await look(tab, 'w-modal-bim')).open,
      'and, signed in, a launcher still opens the editor, and not the dialog');
    await tab.context().close();
  }
} finally {
  await browser.close();
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
