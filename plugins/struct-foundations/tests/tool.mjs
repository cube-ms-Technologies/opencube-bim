// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The footing tools, in a plan: node plugins/struct-foundations/tests/tool.mjs
//   - Pad Footing places the project's pad type at a point, turned as the tool is, on the plan's storey, and its footprint is that type's
//   - At Columns puts one under each column selected, or else under each lowest column of the storey, once
//   - Strip Footing puts one under each wall clicked or selected, once, and says so when there is no strip type
//   - a raft's sketch makes one footing of the slab type per outline, with its holes
//   - each form has the type parameters it uses; the commands start their tools
import '../../../tests/harness.mjs';

const { app, commands } = await import('../../../src/plugin.js');
const { Regen } = await import('../../../src/plugin/geometry.js');
const { newProject } = await import('../../../src/plugin/model.js');
const { SketchTool } = await import('../../../src/plugin/tools.js');
const { footingTypeParams } = await import('../params.js');
const { FootingTool, WallFootingTool } = await import('../tools.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'foottool1', user: 'Tester' });
const regen = new Regen(doc);
const toasts = [];
let set = null;
app.doc = doc; app.regen = regen; app.selection = new Set();
app.ui = { toast: (m, k) => toasts.push([m, k]), toolType: () => null, setPrompt() {}, setTool: (t) => { set = t; }, activeView: null };
const [L1, L2] = doc.levels();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
let under = [];
const v = { kind: 'plan', id: plan.id, view: doc.view(plan.id), hover: null, hitTest: (_sx, _sy, o = {}) => under.map((id) => ({ id, cat: doc.el(id)?.cat })).filter((it) => !o.filter || o.filter(it)) };
app.ui.activeView = v;
const footings = () => doc.byCat('footing');
const formOf = (f) => doc.type(f.typeId)?.form || 'isolated';

// ---- Pad Footing
const pad = new FootingTool();
const padType = pad.type;
ok(padType && formOf({ typeId: padType.id }) === 'isolated', `Pad Footing places the project's pad type (${padType?.name})`);
const fp = pad.footprint([1000, 2000]);
ok(fp.length === 4 && Math.abs(fp[1][0] - fp[0][0] - padType.w) < 1e-6 && Math.abs(fp[2][1] - fp[1][1] - padType.l) < 1e-6, `its footprint is the type's, ${padType.w} by ${padType.l}, about the point`);
pad.rot = Math.PI / 2;
pad.onDown({ p: [1000, 2000] }, v);
const [f1] = footings();
ok(footings().length === 1 && f1.typeId === padType.id && f1.levelId === L1.id && f1.p[0] === 1000 && f1.p[1] === 2000 && f1.rot === Math.PI / 2 && f1.offset === 0,
  'a click places it at the point, turned as the tool is, on the plan\'s storey');
ok(pad.props([0, 0], null, 0, null) === null && pad.props([0, 0], null, 0, L1.id)?.levelId === L1.id, 'with no storey it places nothing; a storey given is used');
ok(pad.options()[0].label === 'At Columns', 'its option places footings at columns');

// ---- At Columns
const colType = doc.defaultType('column')?.id || doc.typesOf('column')[0].id;
let c1, c2, c3;
doc.run('Columns', () => {
  const col = (p, base) => doc.addEl({ cat: 'column', typeId: colType, p, rot: 0, baseLevel: base, baseOffset: 0, topLevel: base === L1.id ? L2.id : base, topOffset: base === L1.id ? 0 : 3000 }).id;
  c1 = col([5000, 0], L1.id); c2 = col([10000, 0], L1.id); c3 = col([15000, 0], L2.id);
});
app.selection = new Set([c1]);
pad.atColumns();
ok(footings().filter((f) => f.p[0] === 5000).length === 1 && footings().length === 2 && /1 footings placed/.test(toasts.at(-1)?.[0] || ''), 'At Columns puts one under each column selected');
app.selection = new Set();
pad.atColumns();
const at = (id) => footings().filter((f) => f.p[0] === doc.el(id).p[0] && f.p[1] === doc.el(id).p[1]).length;
ok(footings().length === 3 && at(c1) === 1 && at(c2) === 1 && at(c3) === 0, 'with none selected, under each column that starts lowest on the storey, not one above, and not again under c1');
pad.atColumns();
ok(footings().length === 3 && /already has a footing/.test(toasts.at(-1)?.[0] || ''), 'a second time it places none, and says so');

// ---- Strip Footing
let w1, w2;
const wallType = doc.typesOf('wall').find((t) => !t.curtain).id;
doc.run('Walls', () => {
  const w = (a, b) => doc.addEl({ cat: 'wall', typeId: wallType, a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
  w1 = w([0, 5000], [6000, 5000]); w2 = w([0, 9000], [6000, 9000]);
});
const strip = new WallFootingTool();
ok(strip.type?.form === 'wall' && !strip.wantsSnap() && strip.options()[0].label === 'Under Selected Walls', `Strip Footing places the strip type (${strip.type?.name})`);
under = [w1];
strip.onMove({ sx: 0, sy: 0 }, v);
ok(v.hover === w1, 'hovering a wall marks it');
strip.onDown({ sx: 0, sy: 0 }, v);
const s1 = footings().find((f) => f.hostId === w1);
ok(s1 && formOf(s1) === 'wall', 'a click puts a strip footing under the wall');
strip.onDown({ sx: 0, sy: 0 }, v);
ok(footings().filter((f) => f.hostId === w1).length === 1 && /already have footings/.test(toasts.at(-1)?.[0] || ''), 'a second click puts no other there, and says so');
under = [];
const n0 = footings().length;
strip.onMove({ sx: 0, sy: 0 }, v);
strip.onDown({ sx: 0, sy: 0 }, v);
ok(v.hover === null && footings().length === n0, 'nothing under the cursor, nothing marked or placed');
app.selection = new Set([w1, w2, c1]);
strip.selected();
ok(footings().filter((f) => f.hostId === w2).length === 1 && footings().filter((f) => f.hostId === w1).length === 1 && !footings().some((f) => f.hostId === c1),
  'Under Selected Walls does the walls selected that have none, and nothing else selected');
// a project with no strip type
const bare = newProject({ clientId: 'foottool2', user: 'Tester' });
const bareRegen = new Regen(bare);
const [B1, B2] = bare.levels();
let bw;
bare.run('Wall', () => { bw = bare.addEl({ cat: 'wall', typeId: bare.typesOf('wall').find((t) => !t.curtain).id, a: [0, 0], b: [3000, 0], baseLevel: B1.id, baseOffset: 0, topLevel: B2.id, topOffset: 0, loc: 'center' }).id; });
bare.run('No strips', () => { for (const t of bare.typesOf('footing').filter((x) => x.form === 'wall')) bare.remove('types', t.id); });
app.doc = bare; app.regen = bareRegen;
new WallFootingTool().make([bw]);
ok(bare.byCat('footing').length === 0 && /no strip footing type/.test(toasts.at(-1)?.[0] || ''), `with no strip type it places none, and says so (${toasts.at(-1)?.[0]})`);
app.doc = doc; app.regen = regen;

// ---- a raft
const raft = new SketchTool('slabFooting').cfg;
const loops = [{ pts: [[0, 0], [8000, 0], [8000, 8000], [0, 8000]] }, { pts: [[2000, 2000], [3000, 2000], [3000, 3000], [2000, 3000]] }];
const made = raft.elements({ levelId: L1.id }, { loops });
ok(made.length === 1 && doc.type(made[0].typeId)?.form === 'slab' && made[0].holes.length === 1 && made[0].levelId === L1.id, 'a raft\'s sketch makes one footing of the slab type per outline, with the one inside as its hole');

// ---- type parameters, commands
const names = (t) => footingTypeParams(t).map((p) => p.key);
ok(names({ form: 'wall' }).includes('width') && names({ form: 'slab' }).includes('thk') && !names({ form: 'slab' }).includes('width') && names({}).includes('l'),
  'each form has the type parameters it uses: a strip its width, a raft its thickness, a pad its width and length');
commands.run('isoFooting');
const padSet = set;
commands.run('wallFooting');
const stripSet = set;
commands.run('slabFooting');
ok(padSet instanceof FootingTool && stripSet instanceof WallFootingTool && set instanceof SketchTool && set.kind === 'slabFooting', 'the commands start their tools: Pad, Strip and a raft\'s sketch');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
