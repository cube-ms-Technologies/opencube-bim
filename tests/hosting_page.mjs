// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The editor's page as a site serves it (hosting/): node tests/hosting_page.mjs
//
//   prepare   hosting/prepare.mjs puts the tag of its script before the page's first script and after the page's
//             Content Security Policy; the rest, the policy with it, is as it was. Given no cookie's name, it leaves the
//             release as the build made it. A page made ready already, one whose policy is not there, comes after a
//             script, stands in a comment or does not run the page's own files, a folder no build wrote, and a cookie's
//             name that is none, are refused. The command the deploy runs takes the name from its environment, and does
//             not repeat it
//   the page  the release (npm run build) made ready so, opened in Chromium at an address of the test's own, which the
//             test itself answers: someone new whom the site signed in is not asked for a name, has theirs and is not shown
//             What's new; a name they type stays at the next visit; with no cookie of the site's the app asks, as
//             anywhere else; the page asks no other address for anything, a command that fails among it
// It needs esbuild (npm ci); its browser part, Playwright with Chromium. Without them it says so and is skipped.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { prepare, ready, TAG, userCookie } from '../hosting/prepare.mjs';
import { skip } from './support.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const refused = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };
/** The command the deploy runs on the release in `folder` (node hosting/prepare.mjs <folder>), with the cookie's name in its
 *  environment as the deploy gives it: how it ended and what it said. */
const command = (folder, cookie = '') => spawnSync(process.execPath, [path.join(ROOT, 'hosting', 'prepare.mjs'), folder], {
  encoding: 'utf8', env: { ...process.env, USER_COOKIE: cookie },
});

// ---------------------------------------------------------------- prepare
const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
// (the site's address and its cookie: the test's own)
const SITE = 'https://editor.example.com/bim/', COOKIE = 'site-user';
{
  const page = ready(PAGE), tag = page.indexOf(TAG);
  ok(page.split(TAG).length === 2 && tag === PAGE.search(/<script\b/i) && tag > page.indexOf('Content-Security-Policy') && page.replace(`${TAG}\n`, '') === PAGE,
    'its script is the page\'s first, after the page\'s policy, and the rest of the page is as it was');
  const meta = /<meta http-equiv="Content-Security-Policy"[^>]*>\n/.exec(PAGE)?.[0] || '';
  const wrong = [page, PAGE.replace(meta, ''), PAGE.replace(meta, '').replace('</head>', `${meta}</head>`), PAGE.replace(meta, `<!-- ${meta} -->`), PAGE.replace("script-src 'self'", "script-src 'none'")];
  const why = await Promise.all(wrong.map((p) => refused(() => ready(p))));
  ok(!!meta && why.every(Boolean), `a page made ready already, and one whose policy is not there, comes after a script, is in a comment or does not run the page's own files, are refused (${[...new Set(why)].join('; ')})`);
  const cookies = ['a b', 'a=b', 'a;b', 'x'.repeat(65), 'é'];
  const named = await Promise.all(cookies.map((c) => refused(() => userCookie(c))));
  ok(userCookie(COOKIE) === COOKIE && userCookie('') === '' && named.every((m, i) => m && !m.includes(cookies[i])),
    `the cookie's name is one a page's script can read, another refused without being repeated (${named[0]})`);
}

{
  // (a folder with what a build writes, enough for prepare to take it as one)
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'site-fake-'));
  for (const f of ['.opencube-build', 'index.html']) fs.writeFileSync(path.join(fake, f), f === 'index.html' ? PAGE : '');
  const held = () => fs.readdirSync(fake).map((f) => fs.readFileSync(path.join(fake, f), 'utf8')).join('\0');
  const before = held(), none = command(fake), unlike = command(fake, 'site user');
  ok(none.status === 0 && /left as the build made it/.test(none.stdout) && held() === before,
    `given no cookie's name, the release stays as the build made it (${none.stdout.trim()})`);
  ok(unlike.status === 1 && /USER_COOKIE is not/.test(unlike.stderr) && !unlike.stderr.includes('site user') && held() === before,
    `and the command the deploy runs takes it from its environment: one that is none is refused, with nothing written (${unlike.stderr.trim()})`);
  fs.rmSync(fake, { recursive: true, force: true });
}

// ---------------------------------------------------------------- the page, in a browser
const require = createRequire(import.meta.url);
try { require.resolve('esbuild'); } catch { skip('esbuild is not installed (npm ci)'); }
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }

const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'site-release-'));
ok(/not a build of the app/.test(await refused(() => prepare(dist))) && !fs.readdirSync(dist).length, 'a folder no build wrote is refused, and left as it is');
const built = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'tools', 'build.mjs'), dist, '--bundle'], { encoding: 'utf8' });
ok(built.status === 0, `the release is built (${(built.stdout || built.stderr).trim().split('\n').pop()})`);
// (as the deploy makes the release ready: by the command)
const original = fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), made = command(dist, COOKIE);
ok(made.status === 0 && /gives the app the name of whom the site signed in/.test(made.stdout) && fs.readFileSync(path.join(dist, 'index.html'), 'utf8') === ready(original),
  `and made ready by the command the deploy runs (${(made.stdout || made.stderr).trim()})`);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const browser = await chromium.launch();
/** A browser of someone's own, signed in at the site as `who` or not, that is given only what the test answers: the page. */
async function visitor(who) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // (as the site sets it: of the whole host, secure, and not hidden from the page's scripts)
  if (who) await context.addCookies([{ name: COOKIE, value: Buffer.from(JSON.stringify(who)).toString('base64url'), url: new URL('/', SITE).href, secure: true, sameSite: 'Lax' }]);
  const wrong = [];
  await context.route(() => true, (route) => {
    const url = route.request().url().split(/[?#]/)[0];
    const file = url.startsWith(SITE) ? path.join(dist, decodeURIComponent(url.slice(SITE.length)) || 'index.html') : '';
    if (!file || !fs.existsSync(file)) { wrong.push(`asked for ${url}`); return route.abort(); }
    return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  /** The page opened afresh, and what it shows once the app has started. */
  const open = async () => {
    const page = await context.newPage();
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(`${SITE}?debug`);
    await page.waitForSelector('#start-screen .ss-main:not([aria-busy])', { timeout: 60000 });
    const asks = await page.evaluate(() => !!document.querySelector('#ss-name, .wl'));
    await page.click('[data-do=continue], [data-do=samples]'); // (the project left last, or else the first sample model)
    if (await page.$('.dialog')) await page.click('[data-do^=starter]');
    await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
    if (!(await page.evaluate(() => window.opencubeApp.prefs.setUp))) await page.click('[data-do=setup]'); // (the first project opened begins with setting up)
    const seen = await page.evaluate((asked) => ({
      asks: asked, name: window.opencubeApp.identity.user, chip: document.getElementById('user-chip').title,
      author: window.opencubeApp.doc.info.author, news: !!document.querySelector('.wn'),
    }), asks);
    return { page, seen };
  };
  return { context, open, wrong };
}
const PRIYA = { email: 'priya@example.com', firstName: 'Priya', lastName: 'Raman' };
try {
  const signedIn = await visitor(PRIYA);
  const first = await signedIn.open();
  ok(first.seen.name === 'Priya Raman' && !first.seen.asks && first.seen.chip.startsWith('Priya Raman: ') && first.seen.author === 'Priya Raman',
    `someone new whom the site signed in is not asked for a name: it is theirs, on their profile and on the project that opens (${first.seen.chip})`);
  ok(!first.seen.news, "and is not shown What's new, as nothing is new to them");
  await first.page.click('#user-chip');
  await first.page.fill('#wl-name', 'P. Raman');
  await first.page.keyboard.press('Enter');
  await first.page.close();
  const again = await signedIn.open();
  ok(again.seen.name === 'P. Raman' && !again.seen.asks, `a name they type in the app stays at the next visit (${again.seen.name})`);
  ok(!signedIn.wrong.length, `nothing fails, and the page asks no other address for anything${signedIn.wrong.length ? `: ${signedIn.wrong.slice(0, 3).join(' | ')}` : ''}`);
  // (a command that fails: the app prints it, and tells nobody else)
  await again.page.evaluate(() => {
    const app = window.opencubeApp;
    app.commands.register('test.fault', { label: 'Fault', run() { return app.doc.info.nothing.pos; } });
    app.commands.run('test.fault');
  });
  await again.page.waitForTimeout(1500);
  ok(signedIn.wrong.length > 0 && !signedIn.wrong.some((w) => w.startsWith('asked for')), `nor does it when a command fails (${signedIn.wrong[0]})`);
  await signedIn.context.close();

  const unknown = await visitor(null);
  const { seen } = await unknown.open();
  ok(seen.asks && !seen.name && !unknown.wrong.length, "with no cookie of the site's the start screen asks for a name, as anywhere else");
  await unknown.context.close();
} finally {
  await browser.close();
  fs.rmSync(dist, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
