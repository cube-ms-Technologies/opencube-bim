// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Window and crossing selection in a plan (boxSelect in src/views/canvasView.js): a window takes what
// lies wholly inside it, a crossing what it touches; a room counts as inside a window when its
// reference point is inside it.
//    node tests/select_window.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { Regen } = await import('../src/geometry/regen.js');
const { CanvasView } = await import('../src/views/canvasView.js');
const { buildPlan } = await import('../src/views/display.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'selwin1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
// a room whose area is drawn, and the plan of its storey
const room = doc.byCat('room').find((r) => regen.get(r.id)?.shape);
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === room.levelId && (v.sub || 'floor') === 'floor');
const dl = buildPlan(doc, regen, plan);
ok(dl.items.some((it) => it.id === room.id && it.cat === 'room'), `the plan draws the room ${room.number || room.name}`);
// the view, as a plan shows it: 0.05 px a mm, the room's reference point in the middle
const view = Object.assign(Object.create(CanvasView.prototype), { k: 0.05, cx: room.p[0], cy: room.p[1], W: 2000, H: 2000, displayList: () => dl });
const around = (half) => [[1000 - half, 1000 - half], [1000 + half, 1000 + half]]; // a square of screen px about the point
const box = (half, crossing) => { const [a, b] = around(half); return crossing ? view.boxSelect(b, a, true) : view.boxSelect(a, b, false); };

// a window about the reference point alone (20 px: 400 mm each way), not the whole of the room's area
const outline = dl.items.find((it) => it.id === room.id).shapes[0].outer;
const inSmall = (q) => Math.abs(q[0] - room.p[0]) <= 400 && Math.abs(q[1] - room.p[1]) <= 400;
ok(!outline.every(inSmall), 'the small window leaves out some of the room\'s area');
ok(box(20, false).includes(room.id), 'a window about the room\'s reference point selects the room');
// a window that holds neither the point nor all of the area leaves it
const off = Object.assign(Object.create(CanvasView.prototype), { ...view, cx: room.p[0] + 100000, cy: room.p[1] + 100000 });
ok(!off.boxSelect([990, 990], [1010, 1010], false).includes(room.id), 'a window away from the room does not select it');
// a crossing about the point touches the room's area: the room is selected so too
ok(box(20, true).includes(room.id), 'a crossing about the point selects the room');
// elements other than rooms: a window takes them only when they are wholly inside
const walls = new Set(doc.byCat('wall').map((w) => w.id));
const small = box(20, false).filter((id) => walls.has(id));
ok(!small.length, `a small window selects no wall that is not wholly inside it (${small.length})`);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
