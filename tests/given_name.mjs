// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The name a site that signs people in gives the app: node tests/given_name.mjs
//
//   the cookie   hosting/person.mjs reads the person the site signed in from the cookie it names (USER_COOKIE), with a
//                name in any script; no cookie, another, one cut short, one that is not JSON or holds something else gives
//                no name
//   the app      takes the name (takeGivenName, src/ui/welcome.ts) where it has none, and again when the site gives
//                another than the one taken last: one typed here stays, and with none given nothing changes
//   the start    asks first whether anyone was here before (someone new is not shown What's new), then takes the name,
//                then says who is using the app (src/app.ts); tests/hosting_page.mjs opens the page so
import fs from 'node:fs';
import '../tools/overlay.mjs';
import { person, givePageName } from '../hosting/person.mjs';

const { takeGivenName } = await import('../src/ui/welcome.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// ---------------------------------------------------------------- the cookie
const cookie = (p, name = 'site-user') => `${name}=${Buffer.from(typeof p === 'string' ? p : JSON.stringify(p), 'utf8').toString('base64url')}`;
const priya = { email: 'priya@example.com', firstName: 'Priya', lastName: 'Raman' };
const read = (c) => person(c, 'site-user');
ok(JSON.stringify(read(`theme=dark; ${cookie(priya)}; other=1`)) === '{"email":"priya@example.com","name":"Priya Raman"}', 'the cookie names the person, among other cookies');
const names = [['José', 'Núñez Ångström'], ['प्रिया', 'शर्मा'], ['O\'Brien', '<b>"x"</b>'], ['李', '小龍']];
ok(names.every(([firstName, lastName]) => read(cookie({ firstName, lastName }))?.name === `${firstName} ${lastName}`), 'and so with names in any script, and with quotes and tags in them, as they are');
ok(read(cookie({ firstName: 'Cher', lastName: '' }))?.name === 'Cher' && read(cookie({ firstName: '', lastName: 'Raman' }))?.name === 'Raman' && read(cookie({ email: 'a@b.c', firstName: '', lastName: '' }))?.name === '',
  'either name may be empty: the other is the name, and two empty ones are none');
const none = ['', cookie(priya, 'other-user'), `x${cookie(priya)}`, 'site-user=', 'site-user=%%%', cookie(priya).slice(0, -5), cookie('{"firstName":'), cookie('null'), cookie('7'), cookie('["Priya"]'), cookie({ firstName: 7, lastName: { a: 1 } }), 'site-user=_w'];
ok(none.every((c) => !read(c)?.name && !read(c)?.email), 'no cookie, another one, one cut short, one that is not JSON or UTF-8 and one that holds something else name nobody');
{
  const head = [];
  const page = { createElement: (tag) => ({ tag }), head: { append: (e) => head.push(e) } };
  givePageName(page, ''); givePageName(page, undefined);
  ok(!head.length, 'with no name the page is given none');
  givePageName(page, 'Priya Raman');
  ok(JSON.stringify(head) === '[{"tag":"meta","name":"opencube-user","content":"Priya Raman"}]', 'and with one, in the meta the app reads');
}

// ---------------------------------------------------------------- the app
{
  const prefs = { theme: 'dark' };
  ok(takeGivenName(prefs, '  Priya   Raman ') && prefs.user === 'Priya Raman' && prefs.theme === 'dark', `with no name yet, the one given is taken (${prefs.user})`);
  ok(!takeGivenName(prefs, 'Priya Raman') && prefs.user === 'Priya Raman', 'the same one is not taken again');
  prefs.user = 'P. Raman'; // (as setUser in src/app.ts keeps a name typed)
  ok(!takeGivenName(prefs, 'Priya Raman') && prefs.user === 'P. Raman', 'so a name typed since stays');
  ok(takeGivenName(prefs, 'Priya Sharma') && prefs.user === 'Priya Sharma', 'until the site gives a new one');
}
{
  const prefs = { user: 'Sam Typed' };
  ok(!takeGivenName(prefs, 'Priya Raman') && JSON.stringify(prefs) === '{"user":"Sam Typed"}', 'a name typed before any was given stays');
  ok([undefined, null, '', '   ', '...'].every((g) => !takeGivenName(prefs, g) && !takeGivenName({}, g)) && prefs.user === 'Sam Typed', 'no name given, or one with no letter or digit, changes nothing');
}
const app = fs.readFileSync(new URL('../src/app.ts', import.meta.url), 'utf8');
const order = ['firstRun = localStorage.getItem(PREFS_KEY) === null', 'app.prefs = loadPrefs();', 'takeGivenName(app.prefs, given)', 'app.identity = identity(app.prefs);'].map((t) => app.indexOf(t));
ok(order.every((at, i) => at > (order[i - 1] ?? 0)), 'the start asks whether anyone was here before, then takes the name, then says who is using the app');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
