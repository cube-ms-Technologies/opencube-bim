// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Which entries of What's new are new to someone (unseen, src/ui/whatsnew.js): node tests/whatsnew_unseen.mjs
//
//   seen       the entries newer than the one they dismissed last; none after the newest; all when they dismissed none, or
//              something that is no entry's id at all
//   gone       an entry they dismissed that is in no list any more (its id was changed since): the entries newer than its
//              day, which every id starts with, so that a changed id does not show them all again
process.env.OPENCUBE_TEST_EDITION = 'open';
await import('./harness.mjs');
const { entries, unseen } = await import('../src/ui/whatsnew.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ids = (list) => list.map((e) => e.id).join();

const list = entries();
ok(list.length > 3 && list.every((e) => /^\d{4}-\d{2}-\d{2}-/.test(e.id) && e.id.startsWith(e.date)), `every id starts with its entry's day (${list.length} entries)`);
ok(unseen(list, list[0].id).length === 0, 'after the newest was dismissed, nothing is new');
ok(ids(unseen(list, list[2].id)) === ids(list.slice(0, 2)), 'after an older one, the entries newer than it are');
ok(ids(unseen(list, null)) === ids(list) && ids(unseen(list, 'not an id')) === ids(list), 'with none dismissed, or something that is no id, all are');

// (a day that has entries of its own, and one before it that has some too)
const day = list[0].date, older = list.find((e) => e.date < day).date;
ok(unseen(list, `${day}-a-note-whose-id-changed`).length === 0, `an entry of the newest day that is in no list any more shows nothing again (${day})`);
ok(ids(unseen(list, `${older}-a-note-whose-id-changed`)) === ids(list.filter((e) => e.date > older)), `and one of an older day, what is newer than that day (${older})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
