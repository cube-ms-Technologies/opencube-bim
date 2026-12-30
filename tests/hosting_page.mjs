// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The editor's page as a site serves it (hosting/): node tests/hosting_page.mjs
//
//   prepare   hosting/prepare.mjs puts the tag of its script before the page's first script and after the page's
//             Content Security Policy, and lets that ask the host reports go to; the rest is as it was, and with nowhere
//             for reports to go the policy is too. To count visits, the policy lets the page load Google's tag and send
//             to Google Analytics as well, from the hosts Google lists (of google.com, Google Analytics' own alone) and
//             no others, with reports or without. The release's _headers gives the page's policy as far as the page's
//             goes. Given none of a cookie's name, where reports go and a measurement ID, it leaves the release as the
//             build made it. A page made ready already, one whose policy is not there, comes after a script, stands in
//             a comment, does not run the page's own files or has no place for the host, a folder no build wrote, a
//             _headers that does not give the page's policy as the build wrote it where the page's is to ask more, an
//             address for reports or a measurement ID that is none or comes without the site's address, a site's
//             address that is none, and a cookie's name that is none, are refused; and, to count visits, a page with no
//             title before its first script or with more than one policy, or whose policy says what scripts load in
//             script-src-elem or has no place for Google's hosts (without counting, it is made ready). The command the
//             deploy runs takes each of the four from its environment to where it goes, and repeats none of them
//   the page  the release (npm run build) made ready so, opened in Chromium at an address of the test's own, which the
//             test itself answers: someone new whom the site signed in is not asked for a name, has theirs and is not shown
//             What's new; a name they type stays at the next visit; with no cookie of the site's the app asks, as
//             anywhere else; the page asks no other address for anything, and nothing fails
//   reports   there, a command that fails is reported once: its kind, its place, the version and the email of the account.
//             What the app tells the person is told by its place alone (tests/hosting_reports.mjs has what a
//             report may hold, and which are sent). The same copy served anywhere else reports nothing
//   visits    a copy of the same release made ready to count visits, and not to report, opened there from a page of the
//             site's with a code in its address (which the page is given as the one it was opened from), and with a
//             campaign's tag in its own: it loads Google's tag for its data stream (a stand-in the test answers with),
//             and tells it the page's own title, its address with that tag alone and the site the person came from,
//             never the name of the project the app opens, nor anything of the person's or the rest of an address; it
//             asks no other address than its own and Google's tag, and nothing fails. Each copy is made ready by the
//             command the deploy runs, given the site's secrets in its environment, and its page and _headers are as
//             prepare makes them, Google's hosts in the policy of the copy that counts visits alone. The same copy
//             served anywhere else asks Google nothing (tests/hosting_measure.mjs has what Google is told)
// It needs esbuild (npm ci); its browser part, Playwright with Chromium. Without them it says so and is skipped.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { headersWith, measurementId, prepare, ready, reportsTo, siteHost, TAG, userCookie } from '../hosting/prepare.mjs';
import { skip } from './support.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const refused = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };
/** Whether two objects hold the same keys with the same values, in whatever order. */
const same = (a, b) => !!a && !!b && JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
/** The command the deploy runs on the release in `folder` (node hosting/prepare.mjs <folder>), with the site's secrets
 *  `secrets` in its environment as the deploy gives them, and the others of the four empty: how it ended and what it
 *  said. */
const command = (folder, secrets = {}) => spawnSync(process.execPath, [path.join(ROOT, 'hosting', 'prepare.mjs'), folder], {
  encoding: 'utf8', env: { ...process.env, SITE_URL: '', USER_COOKIE: '', SENTRY_DSN: '', GA_MEASUREMENT_ID: '', ...secrets },
});

// ---------------------------------------------------------------- prepare
const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const REPORTS = 'https://o1.ingest.example.com', DSN = `https://${'0'.repeat(32)}@o1.ingest.example.com/42`;
// (the site's address, its cookie and its data stream in Google Analytics, as a site's secrets would give them: the
// test's own)
const SITE = 'https://editor.example.com/bim/', COOKIE = 'site-user', GA = 'G-TEST123456';
// (what the page's policy is to let it load and ask of Google to count visits, by directive: the hosts Google lists for
// its tag without its ads features, and of google.com Google Analytics' own alone, in img-src as well as connect-src,
// as Google's help for Analytics names it)
const GOOGLE = {
  'script-src': ['https://www.googletagmanager.com'],
  'img-src': ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com'],
  'connect-src': ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com'],
};
const policyOf = (page) => /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page)?.[1] ?? '';
/** The release's _headers as the build writes it for a page: its policy as a header, with who may frame the page. */
const headersOf = (page) => `/*\n  Content-Security-Policy: ${policyOf(page)}; frame-ancestors 'none'\n`;
/** A policy's directives, in order: { name: [source, ...] }. */
const directives = (policy) => Object.fromEntries(policy.split('; ').map((d) => d.split(' ')).map(([name, ...sources]) => [name, sources]));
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
  // (to count visits: what each directive of the policy holds after what it held, and the rest of the page as it was)
  const page = ready(PAGE), measured = ready(PAGE, '', true);
  const was = directives(policyOf(page)), now = directives(policyOf(measured));
  const kept = Object.keys(now).join() === Object.keys(was).join()
    && Object.entries(was).every(([k, s]) => now[k].slice(0, s.length).join(' ') === s.join(' '));
  const added = Object.fromEntries(Object.entries(now).map(([k, s]) => [k, s.slice(was[k]?.length ?? 0)]).filter(([, s]) => s.length));
  ok(kept && JSON.stringify(added) === JSON.stringify(GOOGLE) && measured.replace(policyOf(measured), () => policyOf(page)) === page,
    "to count visits, the policy lets the page load Google's tag and send to Google Analytics, from the hosts Google lists (of google.com, Google "
    + `Analytics' own alone) and no others, and nothing else changes (${Object.entries(added).map(([k, s]) => `${k} + ${s.join(' ')}`).join('; ')})`);
  const both = ready(PAGE, REPORTS, true), asks = directives(policyOf(both))['connect-src'].join(' ');
  ok(both.replace(` ${REPORTS}`, '') === measured && asks === ["'self'", REPORTS, ...GOOGLE['connect-src']].join(' '),
    `and with reports too, the page asks their host and Google's (connect-src ${asks})`);
  const title = /<title>[^<]*<\/title>\n/.exec(PAGE)?.[0] || '', meta = /<meta http-equiv="Content-Security-Policy"[^>]*>\n/.exec(PAGE)?.[0] || '';
  // (a second policy, which the browser holds the page to as well, and a script-src-elem, by which it loads scripts: either
  // would keep out Google's tag, whose host goes in the first policy's script-src)
  const lacking = [
    PAGE.replace(title, ''), PAGE.replace(title, '').replace('</head>', `${title}</head>`), PAGE.replace(title, `<!-- ${title} -->`),
    PAGE.replace(title, '<title> </title>\n'), PAGE.replace("img-src 'self' data: blob:; ", ''),
    PAGE.replace("connect-src 'self'", 'connect-src https://editor.example.com'), PAGE.replace("img-src 'self'", "img-src 'self'; img-src 'self'"),
    PAGE.replace(meta, `${meta}${meta}`), PAGE.replace("script-src 'self'", "script-src-elem 'self'; script-src 'self'"),
  ];
  const why = await Promise.all(lacking.map((p) => refused(() => ready(p, '', true))));
  const asBefore = await Promise.all(lacking.map((p) => refused(() => ready(p))));
  ok(!!title && !!meta && why.every(Boolean) && asBefore.every((m) => !m), 'to count visits, a page with no title before its first script or with more '
    + "than one policy, or whose policy says what scripts load in script-src-elem or does not hold script-src, img-src and connect-src from 'self' once "
    + `each, is refused; without counting, it is made ready (${[...new Set(why)].join('; ')})`);
  const before = headersOf(PAGE), after = headersWith(before, policyOf(PAGE), policyOf(both));
  const unheld = [before.replace("frame-ancestors 'none'", "frame-ancestors 'self'"), before.replace("connect-src 'self'", "connect-src 'self' https:"), ''];
  const unsaid = await Promise.all(unheld.map((h) => refused(() => headersWith(h, policyOf(PAGE), policyOf(both)))));
  ok(after === headersOf(both) && after !== before && unsaid.every(Boolean), "the release's _headers is given the page's policy as far as the page's goes, "
    + `with who may frame the page as it was; one that does not give the page's policy as the build wrote it is refused (${unsaid[0]})`);
  const ids = ['UA-123456-1', 'GTM-ABC1234', 'G-test123456', 'G-ABC12', `G-${'A'.repeat(17)}`, ' G-TEST123456', 'G-TEST 123456', `${GA}; script-src *`];
  const unlike = await Promise.all(ids.map((i) => refused(() => measurementId(i))));
  ok(measurementId(GA) === GA && measurementId('') === '' && unlike.every((m, i) => m && !m.includes(ids[i])),
    `a measurement ID is G- and capital letters and digits, and another is refused without being repeated (${unlike[0]})`);
}

{
  // (a folder with what a build writes, enough for prepare to take it as one)
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'site-fake-'));
  for (const f of ['.opencube-build', 'index.html', 'THIRD-PARTY-NOTICES.md']) fs.writeFileSync(path.join(fake, f), f === 'index.html' ? PAGE : '');
  const held = () => fs.readdirSync(fake).map((f) => fs.readFileSync(path.join(fake, f), 'utf8')).join('\0');
  const before = held();
  const left = await prepare(fake);
  ok(/left as the build made it/.test(left) && held() === before,
    `given none of a cookie's name, where reports go and a measurement ID, the release stays as the build made it (${left})`);
  const alone = await refused(() => prepare(fake, { dsn: DSN }));
  ok(/needs SITE_URL/.test(alone) && held() === before, `and where reports go without the site's address is refused, with nothing written (${alone})`);
  const uncounted = await refused(() => prepare(fake, { ga: GA, cookie: COOKIE }));
  const unlike = await refused(() => prepare(fake, { ga: 'UA-123456-1', url: SITE }));
  ok(/^GA_MEASUREMENT_ID needs SITE_URL/.test(uncounted) && /^GA_MEASUREMENT_ID is not/.test(unlike) && held() === before,
    `and so is counting visits without the site's address, or with an ID that is none (${uncounted})`);
  // (the command the deploy runs, given none of the four in its environment or one alone: it leaves the release as it
  // was, or is refused for that one as prepare is, which shows where each goes)
  const given = [{}, { GA_MEASUREMENT_ID: GA }, { SENTRY_DSN: DSN }, { USER_COOKIE: 'site user' }, { SITE_URL: 'http://editor.example.com/bim/' }];
  const says = [/left as the build made it/, /GA_MEASUREMENT_ID needs SITE_URL/, /SENTRY_DSN needs SITE_URL/, /USER_COOKIE is not/, /SITE_URL is not/];
  const off = given.filter((secrets, i) => {
    const { status, stdout, stderr } = command(fake, secrets);
    return status !== (i ? 1 : 0) || !says[i].test(i ? stderr : stdout) || Object.values(secrets).some((v) => `${stdout}${stderr}`.includes(v));
  });
  ok(!off.length && held() === before, "the command the deploy runs takes each of the four from its environment to where it goes: given none it leaves "
    + 'the release as it was, and it is refused as prepare is, without repeating what it was given'
    + `${off.map((s) => `; not so given ${Object.keys(s).join() || 'none'}`).join('')}`);
  // (a _headers that someone changed after the build: what the page is to ask more cannot go in there too)
  fs.writeFileSync(path.join(fake, '_headers'), headersOf(PAGE).replace("connect-src 'self'", "connect-src 'self' https:"));
  const changed = held();
  const unsent = await Promise.all([{ ga: GA, url: SITE }, { dsn: DSN, url: SITE }].map((site) => refused(() => prepare(fake, site))));
  ok(unsent.every((m) => /^_headers does not give the policy of index\.html/.test(m)) && held() === changed,
    `and so is a release whose _headers does not give the page's policy as the build wrote it, where the page is to ask more (${unsent[0]})`);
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
// (a copy of the same release, made ready to count visits and not to report: the page counts them with no reports on.
// Each is made ready as the deploy makes the release ready: by the command, with the site's secrets in its environment)
const counting = fs.mkdtempSync(path.join(os.tmpdir(), 'site-counting-'));
fs.cpSync(dist, counting, { recursive: true });
const original = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const made = [
  command(dist, { SITE_URL: SITE, USER_COOKIE: COOKIE, SENTRY_DSN: DSN }), command(counting, { SITE_URL: SITE, USER_COOKIE: COOKIE, GA_MEASUREMENT_ID: GA }),
];
for (const { stdout, stderr } of made) console.log(`     ${(stdout || stderr).trim()}`);
ok(made.every((m) => m.status === 0 && /gives the app the name of whom the site signed in/.test(m.stdout))
  && /reports faults as open-bim@\S+ and counts no visits/.test(made[0].stdout)
  && /reports nothing \(no SENTRY_DSN\) and counts its visits/.test(made[1].stdout),
  "each copy is made ready by the command the deploy runs, from the site's secrets in its environment: one to report, the other to count visits");
ok(/\n## Sentry's browser SDK \d+\.\d+\.\d+\n[\s\S]*\nMIT License\n/.test(fs.readFileSync(path.join(dist, 'THIRD-PARTY-NOTICES.md'), 'utf8')), 'the notices beside the page name the code the script carries of others, with its licence');
const madeReady = (folder) => fs.readFileSync(path.join(folder, 'index.html'), 'utf8');
ok(madeReady(dist) === ready(original, REPORTS) && madeReady(counting) === ready(original, '', true),
  "Google's hosts are only in the policy of the copy that counts visits, and the reports' host only in that of the copy that reports");
const stale = [dist, counting].filter((f) => fs.readFileSync(path.join(f, '_headers'), 'utf8') !== headersOf(madeReady(f)));
ok(!stale.length, "and each copy's _headers gives its page's policy as a header, as far as the page's goes, for a host that sends it"
  + `${stale.length ? ` (not ${stale.map((f) => path.basename(f)).join(', ')})` : ''}`);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
// (Google's tag, and what the test answers for it: a stand-in that says it ran, and sends nothing)
const GOOGLE_TAG = 'https://www.googletagmanager.com/gtag/js', STAND_IN = 'window.googleTag = document.currentScript.src;';
const browser = await chromium.launch();
/** A browser of someone's own, signed in at the site as `who` or not, that is given only what the test answers: the page
 *  at `site`, of the release in `folder`, an ear for its reports and, for the copy that counts visits, Google's tag. */
async function visitor(who, site = SITE, folder = dist) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // (as the site sets it: of the whole host, secure, and not hidden from the page's scripts)
  if (who) await context.addCookies([{ name: COOKIE, value: Buffer.from(JSON.stringify(who)).toString('base64url'), url: new URL('/', site).href, secure: true, sameSite: 'Lax' }]);
  const wrong = [], reports = [], google = [];
  await context.route(() => true, (route) => {
    const asked = route.request().url(), url = asked.split(/[?#]/)[0];
    if (url === `${REPORTS}/api/42/envelope/`) { reports.push(route.request().postData()); return route.fulfill({ contentType: 'application/json', body: '{}', headers: { 'access-control-allow-origin': '*' } }); }
    // (a release that does not count visits has no business with Google: there it is any other address, and wrong)
    if (url === GOOGLE_TAG && folder === counting) { google.push(asked); return route.fulfill({ contentType: 'text/javascript', body: STAND_IN }); }
    const file = url.startsWith(site) ? path.join(folder, decodeURIComponent(url.slice(site.length)) || 'index.html') : '';
    if (!file || !fs.existsSync(file)) { wrong.push(`asked for ${url}`); return route.abort(); }
    return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  /** The page opened afresh (`query` after ?debug in its address, from the page at `from` where one is given), and what it
   *  shows once the app has started. */
  const open = async (query = '', from = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(`${site}?debug${query}`, from ? { referer: from } : {});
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
  return { context, open, wrong, reports, google };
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

  // (visits: the copy made ready to count them, opened from a page of the site's with a code in its address and with a
  // campaign's tag in its own, where a project is given a name)
  const counted = await visitor(PRIYA, SITE, counting), signIn = `${SITE}sign-in?code=123`;
  const { page: tab } = await counted.open('&utm_source=test', signIn);
  await tab.evaluate(() => { const { doc } = window.opencubeApp; doc.run('Rename', () => doc.patch('meta', 'info', { name: 'Tower A' })); });
  await tab.waitForFunction(() => document.title.startsWith('Tower A'), null, { timeout: 10000 });
  const inPage = await tab.evaluate(() => ({
    title: document.title, referrer: document.referrer, ran: window.googleTag, layer: JSON.stringify((window.dataLayer || []).map((a) => Array.from(a))),
  }));
  const layer = JSON.parse(inPage.layer), [, given] = layer.find(([c]) => c === 'set') || [], config = layer.find(([c]) => c === 'config') || [];
  const fixed = {
    page_title: /<title>([^<]*)<\/title>/.exec(madeReady(counting))?.[1], page_location: `${SITE}?utm_source=test`, page_referrer: `${new URL(SITE).origin}/`,
    allow_google_signals: false, allow_ad_personalization_signals: false,
  };
  ok(counted.google.length === 1 && counted.google[0] === `${GOOGLE_TAG}?id=${GA}` && inPage.ran === counted.google[0],
    `the copy that counts visits loads Google's tag for its data stream, which runs (${counted.google.join(', ') || 'not asked for'})`);
  ok(inPage.referrer === signIn && layer.map(([c]) => c).join() === 'set,js,config' && same(given, fixed) && config[1] === GA && same(config[2], fixed),
    "and tells it first, for every event, the page's own title, its address with the campaign's tag alone and the site the person came from, not the "
    + "page there that the page was opened from, with Google signals and ad personalisation off and its cookies the page's host's alone "
    + `(${fixed.page_title}, ${fixed.page_location}, ${fixed.page_referrer}; opened from ${inPage.referrer || 'nowhere'})`);
  ok(inPage.title.startsWith('Tower A') && !/Tower|Sample Office|Priya|Raman|debug|sign-in|code=/i.test(`${inPage.layer} ${counted.google.join(' ')}`),
    `never the name of the project, which the app gives the window (${inPage.title}), nor anything of the person's or the rest of an address`);
  ok(!counted.wrong.length && !counted.reports.length, "and the page asks no other address than its own and Google's tag, and nothing fails"
    + `${counted.wrong.length ? `: ${counted.wrong.slice(0, 3).join(' | ')}` : ''}`);
  await counted.context.close();

  const away = await visitor(PRIYA, 'https://bim.example.org/', counting);
  const { page: there } = await away.open('&utm_source=test');
  const counts = await there.evaluate(() => window.dataLayer !== undefined);
  ok(!away.google.length && !counts, 'the same copy served anywhere else asks Google nothing, and counts no visit');
  await away.context.close();
} finally {
  await browser.close();
  fs.rmSync(dist, { recursive: true, force: true });
  fs.rmSync(counting, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
