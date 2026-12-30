// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a site that counts its visits tells Google Analytics of the page (hosting/measure.mjs): node tests/hosting_measure.mjs
//
// The page is a stand-in: a window with its document and its address, as the page's first script finds them.
//   address    Google is told it without what follows #, and without its query but for a campaign's tags (utm_source and
//              the others, and gclid)
//   referrer   of where the person came from, the site alone (https://<host>/): not its page, its query or what follows
//              #, and nothing where there is none
//   the tag    starts as gtag.js does: each command goes to window.dataLayer as the arguments of its call, which is all
//              the tag reads. First, before it starts and for every event, the page's title, address and referrer,
//              Google signals and ad personalisation off, and the tag's cookies on the page's host alone, under names of
//              the app's own; then the time; then the data stream, whose first page view is told the same; nothing else
//              (no user id, email or name, no event of the app's own). Google's tag for that stream is added to the
//              page, to load when it can
//   the title  is the page's own, as it was when the script ran: a project the app opens later names the window, and
//              Google is never told that name, nor what the address says by then
import { addressOf, GOOGLE_TAG, measure, referrerOf } from '../hosting/measure.mjs';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
/** Whether two objects hold the same keys with the same values, in whatever order. */
const same = (a, b) => !!a && !!b && JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

// ---------------------------------------------------------------- the address
const SITE = 'https://editor.example.com/bim/';
const CAMPAIGN = 'utm_source=news&utm_medium=email&utm_campaign=launch&gclid=abc123';
const addresses = [
  [`${SITE}?debug&${CAMPAIGN}&edition=open#plan`, `${SITE}?${CAMPAIGN}`], [`${SITE}?project=Tower%20A&utm_content=a%20b#Tower%20A`, `${SITE}?utm_content=a+b`],
  [`${SITE}?debug#Tower%20A`, SITE], [SITE, SITE], [`${SITE}?utmost=1&xgclid=2`, SITE],
];
const wrong = addresses.filter(([href, want]) => addressOf(href) !== want);
ok(!wrong.length, "the address Google is told is the page's without what follows #, and without its query but for a campaign's tags"
  + `${wrong.map(([href]) => `; ${href} gives ${addressOf(href)}`).join('')}`);

// ---------------------------------------------------------------- where the person came from
const referrers = [
  ['https://mail.example.org/inbox?token=abc#message', 'https://mail.example.org/'], [`${SITE}sign-in?code=123&name=Priya#done`, 'https://editor.example.com/'],
  ['http://localhost:8080/a/b?c=d', 'http://localhost:8080/'], ['https://someone:secret@example.org/x', 'https://example.org/'],
  ['android-app://com.google.android.gm/', 'android-app://com.google.android.gm/'], ['', ''], ['not an address', ''], ['data:text/html,Tower', ''],
];
const unlike = referrers.filter(([referrer, want]) => referrerOf(referrer) !== want);
ok(!unlike.length, 'of where the person came from, Google is told the site alone: not its page, its query or what follows #, and nothing where there is none'
  + `${unlike.map(([referrer]) => `; ${referrer} gives ${referrerOf(referrer)}`).join('')}`);

// ---------------------------------------------------------------- the tag
/** A stand-in for the window of a page at `href` titled `title`, opened from `referrer`, as the page's first script finds
 *  it; what the script adds to the page's head is kept in `added`. */
function pageAt(href, title, referrer = '') {
  const added = [];
  const document = { title, referrer, head: { append: (...els) => added.push(...els) }, createElement: (tag) => ({ tagName: tag.toUpperCase() }) };
  return { win: { document, location: { href } }, added };
}
const ID = 'G-TEST123456', TITLE = 'openCUBE BIM';
const { win, added } = pageAt(`${SITE}?debug&utm_source=test#plan`, TITLE, `${SITE}sign-in?code=123#done`);
const before = Date.now();
measure(win, ID);
const pushed = win.dataLayer ?? [], commands = pushed.map((a) => Array.from(a));
const told = {
  page_title: TITLE, page_location: `${SITE}?utm_source=test`, page_referrer: 'https://editor.example.com/',
  allow_google_signals: false, allow_ad_personalization_signals: false,
};
ok(Array.isArray(win.dataLayer) && pushed.length === 3 && pushed.every((a) => Object.prototype.toString.call(a) === '[object Arguments]'),
  `each command goes to window.dataLayer as the arguments of its call, which is all Google's tag reads (${commands.map(([c]) => c).join(', ')})`);
const [set, js, config] = commands;
ok(set?.[0] === 'set' && set.length === 2 && same(set[1], told), "first, before the tag starts and for every event it sends, the page's title as it was "
  + "built, its address with the campaign's tag alone and the site the person came from; Google signals and ad personalisation off; and "
  + `nothing else, so the tag keeps its cookies as it does anywhere (${JSON.stringify(set?.[1])})`);
ok(js?.[0] === 'js' && js.length === 2 && js[1] instanceof Date && js[1].getTime() >= before, 'then the time it starts');
ok(config?.[0] === 'config' && config[1] === ID && config.length === 3 && same(config[2], told),
  'then the data stream, whose first page view is told the same, and nothing else: no user id, email or name');
const odd = pageAt(SITE, TITLE);
measure(odd.win, 'G-A&B=C');
const [script] = added;
ok(added.length === 1 && script.tagName === 'SCRIPT' && script.async === true && GOOGLE_TAG === 'https://www.googletagmanager.com/gtag/js'
  && script.src === `${GOOGLE_TAG}?id=${ID}` && odd.added[0]?.src === `${GOOGLE_TAG}?id=G-A%26B%3DC`,
  `and Google's tag for that stream is added to the page, to load when it can, its ID a value of its address (${script?.src})`);
const fromNowhere = Array.from(odd.win.dataLayer?.[0] ?? [])[1];
ok(fromNowhere?.page_referrer === '' && fromNowhere.page_location === SITE, 'a page opened from nowhere tells Google it came from nowhere');

win.document.title = 'Tower A * · Level 1 · openCUBE BIM';
win.location.href = `${SITE}?debug&project=Tower%20A#Tower%20A`;
win.document.referrer = `${SITE}?project=Tower%20A`;
ok(!/Tower|debug|code=|sign-in|#/.test(JSON.stringify(pushed)) && pushed.length === 3,
  'what Google is told stays as it was when the page opened: a project the app opens later, which names the window, is never told');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
