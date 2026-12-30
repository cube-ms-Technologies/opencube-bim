// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The editor's page as a site serves it (hosting/): node tests/hosting_page.mjs
//
//   prepare   hosting/prepare.mjs puts the tag of its script before the page's first script and after the page's
//             Content Security Policy, and lets that ask the host reports go to; the rest is as it was, and with nowhere
//             for reports to go the policy is too. Given neither a cookie's name nor where reports go, it leaves the
//             release as the build made it. A page made ready already, one whose policy is not there, comes after a
//             script, stands in a comment, does not run the page's own files or has no place for the host, a folder no
//             build wrote, an address for reports that is none or comes without the site's address, a site's address
//             that is none, and a cookie's name that is none, are refused
//   the page  the release (npm run build) made ready so, opened in Chromium at an address of the test's own, which the
//             test itself answers: someone new whom the site signed in is not asked for a name, has theirs and is not shown
//             What's new; a name they type stays at the next visit; with no cookie of the site's the app asks, as
//             anywhere else; the page asks no other address for anything, and nothing fails
//   reports   there, a command that fails is reported once: its kind, its place, the version and the email of the account.
//             What the app tells the person is told by its place alone (tests/hosting_reports.mjs has what a
//             report may hold, and which are sent). The same copy served anywhere else reports nothing
// It needs esbuild (npm ci); its browser part, Playwright with Chromium. Without them it says so and is skipped.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { prepare, ready, reportsTo, siteHost, TAG, userCookie } from '../hosting/prepare.mjs';
import { skip } from './support.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const refused = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };

// ---------------------------------------------------------------- prepare
const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const REPORTS = 'https://o1.ingest.example.com', DSN = `https://${'0'.repeat(32)}@o1.ingest.example.com/42`;
// (the site's address and its cookie, as a site's secrets would give them: names of the test's own)
const SITE = 'https://editor.example.com/bim/', COOKIE = 'site-user';
const policyOf = (page) => /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)?.[1] ?? '';
{
  const page = ready(PAGE), tag = page.indexOf(TAG);
  ok(page.split(TAG).length === 2 && tag === PAGE.search(/<script\b/i) && tag > page.indexOf('Content-Security-Policy') && page.replace(`${TAG}\n`, '') === PAGE,
    'its script is the page\'s first, after the page\'s policy, and the rest of the page is as it was');
  const reporting = ready(PAGE, reportsTo(DSN));
  ok(policyOf(reporting) === policyOf(PAGE).replace("connect-src 'self';", `connect-src 'self' ${REPORTS};`) && policyOf(reporting) !== policyOf(PAGE) && reporting.replace(` ${REPORTS}`, '') === page,
    `with somewhere for reports to go, the policy lets the page ask that host too, and nothing else changes (${REPORTS})`);
  const meta = /<meta http-equiv="Content-Security-Policy"[^>]*>\n/.exec(PAGE)?.[0] || '';
  const wrong = [page, PAGE.replace(meta, ''), PAGE.replace(meta, '').replace('</head>', `${meta}</head>`), PAGE.replace(meta, `<!-- ${meta} -->`), PAGE.replace("script-src 'self'", "script-src 'none'"), PAGE.replace("connect-src 'self'", "connect-src 'none'")];
  const why = await Promise.all(wrong.map((p) => refused(() => ready(p, REPORTS))));
  ok(!!meta && why.every(Boolean), `a page made ready already, and one whose policy is not there, comes after a script, is in a comment, does not run the page's own files or has no place for the host, are refused (${[...new Set(why)].join('; ')})`);
  const none = ['http://x', `${DSN}?a`, 'https://key@o1.example.com/1', `https://${'0'.repeat(32)}@o1.example.com; script-src */1`];
  const said = await Promise.all(none.map((d) => refused(() => reportsTo(d))));
  ok(said.every((m, i) => m && !m.includes(none[i])) && reportsTo('') === '', `and so is an address for reports that is none, which the log does not repeat (${said[0]})`);
  const places = ['http://editor.example.com/bim/', 'https://editor.example.com/bim', 'https://editor.example.com/bim/?a=1', 'https://editor.example.com/b im/', 'editor.example.com/'];
  const placed = await Promise.all(places.map((u) => refused(() => siteHost(u))));
  ok(siteHost(SITE) === 'editor.example.com' && siteHost('https://editor.example.com/') === 'editor.example.com' && siteHost('') === ''
    && placed.every((m, i) => m && !m.includes(places[i])), `the site's address is an https address of a folder, and another is refused without being repeated (${placed[0]})`);
  const cookies = ['a b', 'a=b', 'a;b', 'x'.repeat(65), 'é'];
  const named = await Promise.all(cookies.map((c) => refused(() => userCookie(c))));
  ok(userCookie(COOKIE) === COOKIE && userCookie('') === '' && named.every((m, i) => m && !m.includes(cookies[i])),
    `and the cookie's name is one a page's script can read, another refused without being repeated (${named[0]})`);
}

{
  // (a folder with what a build writes, enough for prepare to take it as one)
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'site-fake-'));
  for (const f of ['.opencube-build', 'index.html', 'THIRD-PARTY-NOTICES.md']) fs.writeFileSync(path.join(fake, f), f === 'index.html' ? PAGE : '');
  const before = fs.readdirSync(fake).map((f) => fs.readFileSync(path.join(fake, f), 'utf8')).join('\0');
  const left = await prepare(fake);
  const after = fs.readdirSync(fake).map((f) => fs.readFileSync(path.join(fake, f), 'utf8')).join('\0');
  ok(/left as the build made it/.test(left) && before === after, `given neither a cookie's name nor where reports go, the release stays as the build made it (${left})`);
  const alone = await refused(() => prepare(fake, { dsn: DSN }));
  ok(/needs SITE_URL/.test(alone) && fs.readdirSync(fake).map((f) => fs.readFileSync(path.join(fake, f), 'utf8')).join('\0') === before,
    `and where reports go without the site's address is refused, with nothing written (${alone})`);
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
console.log(`     ${await prepare(dist, { dsn: DSN, url: SITE, cookie: COOKIE })}`);
ok(/\n## Sentry's browser SDK \d+\.\d+\.\d+\n[\s\S]*\nMIT License\n/.test(fs.readFileSync(path.join(dist, 'THIRD-PARTY-NOTICES.md'), 'utf8')), 'the notices beside the page name the code the script carries of others, with its licence');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const browser = await chromium.launch();
/** A browser of someone's own, signed in at the site as `who` or not, that is given only what the test answers: the page
 *  at `site`, and an ear for its reports. */
async function visitor(who, site = SITE) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // (as the site sets it: of the whole host, secure, and not hidden from the page's scripts)
  if (who) await context.addCookies([{ name: COOKIE, value: Buffer.from(JSON.stringify(who)).toString('base64url'), url: new URL('/', site).href, secure: true, sameSite: 'Lax' }]);
  const wrong = [], reports = [];
  await context.route(() => true, (route) => {
    const url = route.request().url().split(/[?#]/)[0];
    if (url === `${REPORTS}/api/42/envelope/`) { reports.push(route.request().postData()); return route.fulfill({ contentType: 'application/json', body: '{}', headers: { 'access-control-allow-origin': '*' } }); }
    const file = url.startsWith(site) ? path.join(dist, decodeURIComponent(url.slice(site.length)) || 'index.html') : '';
    if (!file || !fs.existsSync(file)) { wrong.push(`asked for ${url}`); return route.abort(); }
    return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  /** The page opened afresh, and what it shows once the app has started. */
  const open = async () => {
    const page = await context.newPage();
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(`${site}?debug`);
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
  return { context, open, wrong, reports };
}
/** Runs a command that fails, three times, and one that tells the person what it cannot do, and gives reports time to go. */
async function fail(page) {
  await page.evaluate(() => {
    const app = window.opencubeApp;
    app.commands.register('test.fault', { label: 'Fault', run() { return app.doc.info.nothing.pos; } });
    app.commands.register('test.answer', { label: 'Answer', run() { throw new Error("There is no profile 'Tower A'."); } });
    for (const id of ['test.fault', 'test.fault', 'test.answer', 'test.fault']) app.commands.run(id);
  });
  await page.waitForTimeout(1500);
}
const PRIYA = { email: 'priya@example.com', firstName: 'Priya', lastName: 'Raman' };
/** Whether an address is one of the app's own scripts, as the site serves them. */
const inApp = (url) => typeof url === 'string' && url.startsWith(SITE) && /^(chunks|plugins|src)\/[^?#]+\.js$/.test(url.slice(SITE.length));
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
  ok(!signedIn.wrong.length && !signedIn.reports.length, `nothing fails, and the page asks no other address for anything${signedIn.wrong.length ? `: ${signedIn.wrong.slice(0, 3).join(' | ')}` : ''}`);

  await fail(again.page);
  // (an envelope: a line for it, a line for the event in it, and the event)
  const sent = signedIn.reports.map((body) => JSON.parse(body.split('\n')[2]));
  const fault = sent.find((e) => e.level === 'error'), answer = sent.find((e) => e.level === 'info');
  const thrown = fault?.exception.values[0], told = answer?.exception.values[0];
  ok(sent.length === 2 && thrown?.type === 'TypeError' && thrown.value === "Cannot read properties of undefined (reading 'pos')" && inApp(thrown.stacktrace.frames.at(-1).filename),
    `a command that fails is reported, once, by its kind and its place in the app (${thrown?.type}: ${thrown?.value}, in ${thrown?.stacktrace.frames.at(-1).filename})`);
  ok(fault?.user.email === PRIYA.email && Object.keys(fault.user).join() === 'email' && fault.environment === 'open' && /^open-bim@(dev|[0-9a-f]{7})$/.test(fault.release) && JSON.stringify(fault.tags) === '{"site":"open","app":"bim"}' && !!fault.contexts.browser?.name,
    `with the version, the browser and the email of the account (${fault?.release}, ${fault?.contexts.browser?.name} ${fault?.contexts.browser?.version})`);
  ok(/^Error at (chunks|plugins|src)\/\S+\.js:\d+$/.test(told?.value) && !answer.user, `what the app tells the person is told by its place alone, without the email (${told?.value})`);
  await again.page.evaluate(() => {
    const app = window.opencubeApp;
    setTimeout(() => app.commands.register('', {}), 0); // (nothing catches this one)
    void (async () => { app.doc.patch('meta', 'info', { author: 'Tower A' }); })(); // (nor waits for this: an edit outside a transaction, a mistake of the app's own)
    app.bus.on('test.printed', () => { throw 'Tower A'; }); // (no error, which the app prints with a word before it)
    app.bus.emit('test.printed');
  });
  await again.page.waitForTimeout(1500);
  const more = signedIn.reports.slice(2).map((body) => JSON.parse(body.split('\n')[2])).map((e) => `${e.level}, ${e.exception.values[0].type}, handled ${e.exception.values[0].mechanism.handled}`).sort();
  ok(more.join('; ') === 'error, Error, handled false; error, TypeError, handled false; error, console.error, handled true',
    `an error nothing catches is reported too, and so are something printed that is no error and a promise nobody waits for, which is a mistake of the app's own and so a fault (${more.join('; ')})`);
  const all = signedIn.reports.join('\n').replaceAll(PRIYA.email, '');
  ok(signedIn.reports.length === 5 && !/Tower|Priya|Raman|Sample Office|debug|breadcrumb|User-Agent|Mozilla/i.test(all), 'and no report holds a name of theirs or of anything they make, what follows ? in the address, or what else the page printed');
  await signedIn.context.close();

  const elsewhere = await visitor(PRIYA, 'https://bim.example.org/');
  await fail((await elsewhere.open()).page);
  ok(!elsewhere.reports.length, 'the same copy served anywhere else reports nothing');
  await elsewhere.context.close();

  const unknown = await visitor(null);
  const { page, seen } = await unknown.open();
  ok(seen.asks && !seen.name && !unknown.wrong.length, "with no cookie of the site's the start screen asks for a name, as anywhere else");
  await fail(page);
  ok(unknown.reports.length === 2 && unknown.reports.every((body) => !('user' in JSON.parse(body.split('\n')[2]))), 'and its reports name no account');
  await unknown.context.close();
} finally {
  await browser.close();
  fs.rmSync(dist, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
