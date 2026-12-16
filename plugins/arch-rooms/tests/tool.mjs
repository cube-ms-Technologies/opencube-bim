// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Room tool, in a plan of two areas enclosed by walls: node plugins/arch-rooms/tests/tool.mjs
//   - it starts only in a plan, and says what to click
//   - hovering an enclosed area outlines it; a click there places a room numbered by its storey, and a tag with it
//   - a second room in the same area is refused; one outside any is placed, with a warning that it has no area
//   - Auto-Place fills each enclosed area that has no room yet, and says when there is none left
//   - a point inside a region is found even where its centroid is outside it (a U)
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/plugin.js');
const { Regen } = await import('../../../src/plugin/geometry.js');
const { newProject } = await import('../../../src/plugin/model.js');
const G = await import('../../../src/core/geom.js');
const { RoomTool, interiorPoint } = await import('../tool.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'roomtool1', user: 'Tester' });
const regen = new Regen(doc);
const toasts = [];
let prompt = '', tool = 'unset';
app.doc = doc; app.regen = regen;
app.ui = { toast: (m, k) => toasts.push([m, k]), toolType: () => null, setPrompt: (t) => { prompt = t; }, setTool: (t) => { tool = t; }, activeView: null };
const [L1, L2] = doc.levels();
const wallType = doc.typesOf('wall').find((t) => !t.curtain).id;
// two areas side by side: 0..6000 and 6000..10000 by 0..5000, sharing the wall at x = 6000
doc.run('Walls', () => {
  const w = (a, b) => doc.addEl({ cat: 'wall', typeId: wallType, a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
  w([0, 0], [10000, 0]); w([10000, 0], [10000, 5000]); w([10000, 5000], [0, 5000]); w([0, 5000], [0, 0]); w([6000, 0], [6000, 5000]);
});
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
const v = { kind: 'plan', id: plan.id, view: doc.view(plan.id) };
const rooms = () => doc.byCat('room');

// ---- where it starts
const t = new RoomTool();
t.redraw = () => {};
t.start();
ok(tool === null && /plan view/.test(toasts.at(-1)?.[0] || ''), `with no plan open it says to open one, and ends (${toasts.at(-1)?.[0]})`);
app.ui.activeView = v;
tool = 'unset';
t.start();
ok(tool === 'unset' && /enclosed/.test(prompt) && !t.wantsSnap(), `in a plan it starts, and says what to click (${prompt})`);
const optLabels = t.options().map((o) => o.label);
ok(optLabels.includes('Tag When Placed') && optLabels.includes('Auto-Place Rooms'), `its options: ${optLabels.join(', ')}`);

// ---- hover, then a click in the first area
t.onMove({ raw: [2000, 2000] }, v);
const outlined = [];
t.drawOverlay({ pl: (pts, closed) => outlined.push([pts, closed]) }, v);
ok(t.hoverRegion && G.pointInShape([2000, 2000], t.hoverRegion) && outlined.length >= 1 && outlined[0][1] === true, 'hovering an enclosed area outlines it');
t.onMove({ raw: [-3000, -3000] }, v);
outlined.length = 0;
t.drawOverlay({ pl: (pts) => outlined.push(pts) }, v);
ok(t.hoverRegion === null && outlined.length === 0, 'outside every area nothing is outlined');
t.onDown({ raw: [2000, 2000] }, v);
const [first] = rooms();
const tagged = [...doc.elements()].some((e) => e.cat === 'tag' && e.hostId === first?.id && e.viewId === plan.id);
ok(rooms().length === 1 && first.number === '101' && first.levelId === L1.id && tagged, `a click there places room ${first?.number} on the storey, tagged in the plan`);
const n0 = toasts.length;
t.onDown({ raw: [3000, 1000] }, v);
ok(rooms().length === 1 && /already has a room/.test(toasts.at(-1)?.[0] || '') && toasts.length === n0 + 1, 'a second room in the same area is refused, and why is said');

// ---- outside any area
t.options()[0].onChange(false);
t.onDown({ raw: [-3000, -3000] }, v);
const outside = rooms().find((r) => r.p[0] === -3000);
ok(outside?.number === '102' && /not enclosed/.test(toasts.at(-1)?.[0] || '') && ![...doc.elements()].some((e) => e.cat === 'tag' && e.hostId === outside.id),
  'outside any area the room is placed (102), with a warning that it has no area, and untagged with Tag When Placed off');

// ---- Auto-Place
t.auto();
const auto = rooms().filter((r) => r.id !== first.id && r.id !== outside.id);
ok(auto.length === 1 && auto[0].p[0] > 6000 && auto[0].p[0] < 10000 && auto[0].number === '103' && /1 rooms placed/.test(toasts.at(-1)?.[0] || ''),
  `Auto-Place fills the other area, the one with no room yet (${auto[0]?.number} at ${auto[0]?.p?.map(Math.round)})`);
t.auto();
ok(rooms().length === 3 && /No unoccupied/.test(toasts.at(-1)?.[0] || ''), 'and a second time finds no area left, and says so');
// on the storey above, numbered from 201
const plan2 = [...doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor' && x.levelId === L2.id);
const v2 = { kind: 'plan', id: plan2.id, view: doc.view(plan2.id) };
doc.run('Room', () => t.place([2000, 2000], v2));
ok(rooms().some((r) => r.levelId === L2.id && r.number === '201'), "a room on the next storey is numbered from that storey's hundred (201)");

// ---- a point inside a U, whose centroid is not
const U = { outer: [[0, 0], [9000, 0], [9000, 9000], [6000, 9000], [6000, 3000], [3000, 3000], [3000, 9000], [0, 9000]], holes: [] };
const c = G.polyCentroid(U.outer), p = interiorPoint(U);
ok(!G.pointInShape(c, U) && G.pointInShape(p, U), `a point inside a U is found, though its centroid is outside it (centroid ${c.map(Math.round)}, point ${p.map(Math.round)})`);
const box = { outer: [[0, 0], [4000, 0], [4000, 4000], [0, 4000]], holes: [] };
ok(G.eq(interiorPoint(box), [2000, 2000], 1), 'and the centroid where it is inside');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
