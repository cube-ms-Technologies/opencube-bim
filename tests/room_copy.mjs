// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The number a copy of a room takes (copyElements, src/model/ops.js): node tests/room_copy.mjs
//
// A room numbered with a number is copied with the next one (0 after -1 too); a room whose number is
// not one is copied with none.
import './harness.mjs';
import { skip } from './support.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { CATS } = await import('../src/model/categories.js');
const { copyElements } = await import('../src/model/ops.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };

if (!CATS.room) skip('this edition has no rooms');
const doc = newProject({ clientId: 'rmcopy1', user: 'Test' });
app.doc = doc;
const L1 = doc.levels()[0].id;
const copyOf = (number) => {
  let room, map;
  doc.run('Room', () => { room = doc.addEl({ cat: 'room', levelId: L1, p: [1000, 1000], name: 'Room', number }); });
  doc.run('Copy', () => { map = copyElements([room.id], [5000, 0]); });
  return doc.el(map.get(room.id))?.number;
};
ok(copyOf('7') === '8' && copyOf('B12') === '', 'a room numbered 7 is copied as 8; one numbered B12 is copied with no number');
ok(copyOf('-1') === '0', 'a room numbered -1 is copied as 0');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
