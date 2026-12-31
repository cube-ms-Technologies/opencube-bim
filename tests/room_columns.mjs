// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Rooms beside a column that stands in a wall or where walls end: node tests/room_columns.mjs
//
// A column and a wall over it bound the rooms on both sides together, whichever way each is drawn: the area of a room
// is what its walls and its column leave, and it does not run on into the next one through the column.
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const doc = newProject({ clientId: 'rooms', user: 'Tester' }), regen = new Regen(doc), [low] = doc.levels();
doc.bus.on('change', ({ changes }) => regen.invalidate(changes));
const add = (el) => { let made; doc.run('make', () => { made = doc.addEl(el); }); return made; };
const take = (...els) => doc.run('take', () => { for (const el of els) doc.delEl(el.id); });

// two rooms of 4 by 5 m inside, with a wall of 200 mm between them
const wall = (a, b) => add({ cat: 'wall', typeId: 'wt-gen200', a, b, loc: 'center', baseLevel: low.id, topLevel: null, height: 3000 });
const T = 200, H = T / 2, W = 4000, D = 5000, X = W + T;
const E = 2 * W + T + H, N = D + H, around = [[-H, -H], [E, -H], [E, N], [-H, N]];
around.forEach((p, i) => { wall(p, around[(i + 1) % 4]); });
const room = (number, x) => add({ cat: 'room', levelId: low.id, name: 'Room', number, p: [x, D / 2] });
const rooms = [room('1', W / 2), room('2', X + W / 2)];
const areas = () => rooms.map((r) => regen.get(r.id).area / 1e6), both = (m2) => areas().every((a) => Math.abs(a - m2) < 0.001), say = () => areas().map((a) => a.toFixed(2)).join(' and ');

/** A square column type of this size. */
const square = (cat, size) => {
  const id = `${cat}-${size}`;
  doc.run('type', () => doc.put('types', { ...doc.typesOf(cat).find((t) => t.shape === 'rect'), id, name: id, b: size, h: size }));
  return id;
};
const column = (cat, size, p) => add({ cat, typeId: square(cat, size), p, baseLevel: low.id, topLevel: null, height: 3000, ...(cat === 'column' ? { roomBounding: true } : {}) });
const mid = W + H, whole = (W * D) / 1e6;
for (const [way, a, b] of [['one way', [mid, -H], [mid, D + H]], ['the other way', [mid, D + H], [mid, -H]]]) {
  const between = wall(a, b);
  ok(both(whole), `a wall drawn ${way} between two rooms: ${say()} m2`);
  for (const cat of ['column', 'acolumn']) {
    const slim = column(cat, T, [mid, D / 2]);
    ok(both(whole), `${cat} as wide as the wall, in it: ${say()} m2`);
    take(slim);
    const wide = column(cat, 600, [mid, D / 2]);
    ok(both(whole - 0.2 * 0.6), `${cat} wider than the wall, in it: ${say()} m2`);
    take(wide);
  }
  take(between);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
