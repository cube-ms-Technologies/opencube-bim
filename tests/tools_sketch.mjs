// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The sketch tool (src/tools/sketch.js) driven as a user drives it in a plan, with the element its
// Finish makes or changes checked: a slab sketched as a rectangle, as a chain of lines that closes on
// itself (a length typed for one), as polygons (two loops, two slabs), with a hole; picked on the faces
// of the walls round a room, or by Pick Room; a ceiling by Pick Room at its height; a roof by Pick Walls,
// out by its overhang, with a gable end where a line defines no slope; a railing's open path. An open or
// crossing outline is refused and nothing is made; Escape never ends a sketch; Cancel leaves the model
// as it was. Editing a slab's outline: its lines moved, offset and joined at the corners, aligned to a
// reference line and extended to it, split, turned, mirrored (a copy makes a second slab), copied many
// times, with Undo putting the slab back.
//   node tests/tools_sketch.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan } = await import('../src/views/display.js');
const { CanvasView } = await import('../src/views/canvasView.js');
const { settleEdit } = await import('../src/model/settle.js');
const { commands } = await import('../src/kernel/commands.js');
const { SketchTool, sketchKindOf } = await import('../src/tools/sketch.js');
const G = await import('../src/core/geom.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const toasts = [];
const lastToast = () => toasts.at(-1) || '';
app.commands = commands;
app.ui = {
  activeView: null, controllers: new Map(), prompt: '',
  toast(m) { toasts.push(m); }, setPrompt(t) { this.prompt = t; }, refreshOptions() {}, refreshRibbon() {},
  setSelection(ids) { app.selection = new Set(ids); },
  setTool(t) { app.tool?.finish?.(); app.tool = t; t?.start?.(); },
  toolType: (cat) => app.doc.defaultType(cat)?.id,
};
const run = (tool) => { app.ui.setTool(tool); return tool; };

// a project of two storeys, and its storey 1 plan as the tools see it (0.1 px a mm, model (0, 0) at the
// screen point (600, 450)): the plan's own display list, and the canvas view's hit test over it
let doc, L1, L2, plan, version = 0;
const K = 0.1;
function fresh(tag) {
  doc = newProject({ clientId: `tsk${tag}`, user: 'Tester' });
  app.doc = doc;
  app.regen = new Regen(doc);
  doc.bus.on('change', (evt) => { app.regen.invalidate(evt.changes); version++; });
  doc.settle = (tx) => settleEdit(doc, app.regen, tx); // what follows an edit, as the shell attaches it
  [L1, L2] = doc.levels();
  const rec = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id && (v.sub || 'floor') === 'floor');
  let drawn = null;
  plan = {
    id: rec.id, kind: 'plan', k: K, dpr: 1, cursor: null, snapInfo: null, hover: null,
    get view() { return doc.view(rec.id); },
    toScreen: (p) => [600 + p[0] * K, 450 - p[1] * K],
    toModel: (sx, sy) => [(sx - 600) / K, (450 - sy) / K],
    displayList() { if (drawn?.v !== version) drawn = { v: version, dl: buildPlan(doc, app.regen, this.view) }; return drawn.dl; },
    hitTest: CanvasView.prototype.hitTest,
    snap(sx, sy) { return { p: this.toModel(sx, sy), kind: null }; },
    schedule() {},
  };
  app.ui.activeView = plan;
  app.selection = new Set();
  app.tool = null;
}
const at = (x, y, mods = {}) => { const [sx, sy] = plan.toScreen([x, y]); return { button: 0, sx, sy, p: [x, y], raw: [x, y], ...mods }; };
const click = (tool, x, y, mods) => tool.onDown(at(x, y, mods), plan);
const clicks = (tool, pts) => { for (const [x, y] of pts) click(tool, x, y); };
const point = (tool, x, y) => { const e = at(x, y); plan.cursor = e.p; tool.onMove(e, plan); };
const option = (tool, label) => tool.options().find((o) => o.label === label);

const made = (cat, fields) => { let id; doc.run('Add', () => { id = doc.addEl({ cat, ...fields }).id; }); return id; };
const wall = (a, b) => made('wall', { typeId: 'wt-gen200', a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
// four walls round a room 6000 by 4000 (their faces inside at 100 and 5900, 100 and 3900)
const room = () => [[[0, 0], [6000, 0]], [[6000, 0], [6000, 4000]], [[6000, 4000], [0, 4000]], [[0, 4000], [0, 0]]].map(([a, b]) => wall(a, b));
const slab = (boundary) => made('floor', { typeId: doc.defaultType('floor').id, levelId: L1.id, offset: 0, boundary });
// an outline as its corners, rounded and sorted (the order a loop starts in does not matter)
const corners = (pts) => (pts || []).map((p) => p.map((x) => Math.round(x)).join(',')).sort().join(' ');
const rect = (x0, y0, x1, y1) => corners([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const area = (pts) => Math.round(Math.abs(G.polyArea(pts || [])));
// the sketch lines selected as a user does: Select, a click on the first, Ctrl+click on the others
const selectLines = (sk, idx = sk.lines.map((_, i) => i)) => {
  sk.setMode('modify');
  idx.forEach((i, n) => { const m = G.mid(sk.lines[i].a, sk.lines[i].b); click(sk, m[0], m[1], n ? { ctrl: true } : {}); });
};

// ------------------------------------------------------------------ new slabs: rectangle, chain, polygon, hole
{
  fresh('01');
  const sk = run(new SketchTool('floor'));
  ok(sk.isSketch && sk.levelId === L1.id && sk.mode === 'line' && app.tool === sk, 'Slab: the sketch starts on the plan\'s storey, drawing lines');
  sk.setMode('rect');
  click(sk, 0, 0);
  click(sk, 6000, 4000);
  const ghost = sk.ghosts();
  ok(sk.lines.length === 4 && ghost.length === 1 && ghost[0].cat === 'floor' && corners(ghost[0].boundary) === rect(0, 0, 6000, 4000),
    'a rectangle is four sketch lines, and the 3D views preview the slab they close');
  sk.contextTab().panels[0].items[0].run(); // the ribbon's Finish
  const [f] = doc.byCat('floor');
  ok(f && corners(f.boundary) === rect(0, 0, 6000, 4000) && f.levelId === L1.id && f.typeId === doc.defaultType('floor').id && !f.holes?.length,
    `Finish makes a slab of the rectangle, of the default type, on storey 1 (${corners(f?.boundary)})`);
  ok(app.tool === null, 'and the sketch ends');
  doc.undo();
  ok(doc.byCat('floor').length === 0, 'Undo takes the slab away');

  // a chain of lines, one of them a length typed, that closes on its first point
  const ch = run(new SketchTool('floor'));
  click(ch, 0, 0);
  point(ch, 300, 0);
  ch.onLength(5000);
  ok(ch.lines.length === 1 && String(ch.start0) === '5000,0',
    `a length typed (5000) draws a line that long toward the pointer, and the next starts at its end (${ch.start0})`);
  clicks(ch, [[5000, 3000], [0, 3000], [0, 0]]);
  ok(ch.start0 === null && ch.lines.length === 4, 'a click back on the first point closes the chain');
  ch.finishSketch();
  const [c] = doc.byCat('floor');
  ok(c && corners(c.boundary) === rect(0, 0, 5000, 3000) && area(c.boundary) === 15e6, `the closed chain makes a slab of 15 m2 (${corners(c?.boundary)})`);
  doc.undo();

  // polygons: one closed by Enter, one by a click near its first point; two loops make two slabs
  const pg = run(new SketchTool('floor'));
  pg.setMode('polygon');
  clicks(pg, [[0, 0], [4000, 0], [2000, 3000]]);
  ok(pg.onKey({ key: 'Enter' }) === true && pg.lines.length === 3, 'Polygon: Enter closes the points clicked into a loop');
  clicks(pg, [[10000, 0], [14000, 0], [14000, 3000], [10000, 3000], [10030, 20]]);
  ok(pg.lines.length === 7 && !pg.poly, 'a click near the first point closes the second polygon (it adds no corner of its own)');
  pg.finishSketch();
  const tri = doc.byCat('floor').find((x) => x.boundary.length === 3);
  const quad = doc.byCat('floor').find((x) => x.boundary.length === 4);
  ok(doc.byCat('floor').length === 2 && corners(tri?.boundary) === corners([[0, 0], [4000, 0], [2000, 3000]])
    && corners(quad?.boundary) === rect(10000, 0, 14000, 3000),
    'two loops apart make two slabs: the triangle and the rectangle drawn');
  doc.undo();

  // a loop inside another is a hole in it
  const ho = run(new SketchTool('floor'));
  ho.setMode('rect');
  clicks(ho, [[0, 0], [8000, 6000], [3000, 2000], [5000, 4000]]);
  ho.finishSketch();
  const [h] = doc.byCat('floor');
  ok(doc.byCat('floor').length === 1 && corners(h?.boundary) === rect(0, 0, 8000, 6000)
    && h.holes?.length === 1 && corners(h.holes[0]) === rect(3000, 2000, 5000, 4000),
    'a rectangle inside another: one slab, with a hole where the inner one is');
}

// ------------------------------------------------------------------ outlines refused; Escape; Cancel
{
  fresh('02');
  const sk = run(new SketchTool('floor'));
  clicks(sk, [[0, 0], [5000, 0], [5000, 3000]]);
  sk.finishSketch();
  ok(doc.byCat('floor').length === 0 && /closed loops/.test(lastToast()) && app.tool === sk,
    `Finish with an open outline makes nothing, says why, and the sketch goes on ("${lastToast()}")`);
  ok(sk.escape() === true && sk.start0 === null && app.tool === sk, 'Escape stops the line being drawn; the sketch goes on');
  ok(sk.escape() === true && app.tool === sk && sk.lines.length === 2, 'Escape again does not end the sketch, and keeps its lines (Finish or Cancel does)');
  clicks(sk, [[5000, 3000], [0, 3000], [0, 0]]);
  sk.finishSketch();
  ok(doc.byCat('floor').length === 1 && corners(doc.byCat('floor')[0].boundary) === rect(0, 0, 5000, 3000),
    'the outline drawn on from there closes, and Finish makes the slab');

  const x = run(new SketchTool('floor'));
  x.setMode('polygon');
  clicks(x, [[10000, 0], [14000, 3000], [14000, 0], [10000, 3000]]);
  x.onKey({ key: 'Enter' });
  x.finishSketch();
  ok(doc.byCat('floor').length === 1 && /intersect/.test(lastToast()), `an outline that crosses itself makes nothing, and the user is told ("${lastToast()}")`);
  x.contextTab().panels[0].items[1].run(); // the ribbon's Cancel
  ok(app.tool === null && doc.byCat('floor').length === 1, 'Cancel ends the sketch and makes nothing');

  // a sketch is drawn in a plan (or a 3D view), not in an elevation
  app.ui.activeView = { kind: 'section', id: 'elev', schedule() {} };
  run(new SketchTool('floor'));
  ok(app.tool === null && /plan or 3D view/.test(lastToast()), `a slab sketch does not start in an elevation, and says where it can ("${lastToast()}")`);
}

// ------------------------------------------------------------------ Pick Walls, Pick Room, Pick Lines
{
  fresh('03');
  room();
  const sk = run(new SketchTool('floor'));
  sk.setMode('pick');
  clicks(sk, [[3000, 50], [5950, 2000], [3000, 3950], [50, 2000], [3000, 50]]);
  ok(sk.lines.length === 4, 'Pick Walls: a line on the face of each wall clicked (a wall picked twice gives one line)');
  sk.finishSketch();
  const [f] = doc.byCat('floor');
  ok(corners(f?.boundary) === rect(100, 100, 5900, 3900),
    `the slab is on the inside faces of the walls, its corners where they meet (${corners(f?.boundary)})`);
  doc.undo();

  const off = run(new SketchTool('floor'));
  off.setMode('pick');
  option(off, 'Offset:').onChange(100);
  clicks(off, [[3000, 50], [5950, 2000], [3000, 3950], [50, 2000]]);
  off.finishSketch();
  ok(corners(doc.byCat('floor')[0]?.boundary) === rect(200, 200, 5800, 3800),
    `Pick Walls with an offset of 100: the outline is 100 in from the faces (${corners(doc.byCat('floor')[0]?.boundary)})`);
  doc.undo();

  const rm = run(new SketchTool('floor'));
  rm.setMode('room');
  click(rm, 9000, 9000);
  ok(rm.lines.length === 0 && /no area enclosed/.test(lastToast()), 'Pick Room outside any room takes nothing, and says why');
  point(rm, 3000, 2000);
  ok(corners(rm.roomHover?.outer) === rect(100, 100, 5900, 3900), 'the room under the pointer is outlined before the click');
  click(rm, 3000, 2000);
  click(rm, 3000, 2000);
  ok(rm.lines.length === 4, 'a click in the room takes its outline (once, however often it is clicked)');
  rm.finishSketch();
  ok(corners(doc.byCat('floor')[0]?.boundary) === rect(100, 100, 5900, 3900), 'Pick Room: the slab covers the room inside the walls');
  doc.undo();

  // a new ceiling starts by picking its room, and is at its height above the storey
  const ce = run(new SketchTool('ceiling'));
  ok(ce.mode === 'room', 'Ceiling starts in Pick Room');
  click(ce, 2000, 1000);
  ce.finishSketch();
  const [c] = doc.byCat('ceiling');
  ok(c && corners(c.boundary) === rect(100, 100, 5900, 3900) && c.offset === 2700 && c.levelId === L1.id,
    `the ceiling covers the room, 2700 above storey 1 (${c?.offset})`);

  // Pick Lines: a reference line taken as a sketch line
  made('refplane', { a: [0, 8000], b: [6000, 8000] });
  const pl = run(new SketchTool('floor'));
  pl.setMode('picklines');
  click(pl, 3000, 8000);
  click(pl, 3000, 9000);
  ok(pl.lines.length === 1 && corners([pl.lines[0].a, pl.lines[0].b]) === corners([[0, 8000], [6000, 8000]]),
    'Pick Lines: a click on a reference line takes it as a sketch line; a click on nothing takes none');
  pl.cancelSketch();
  ok(doc.byCat('floor').length === 0, 'Cancel: no slab is made from it');
}

// ------------------------------------------------------------------ a roof by Pick Walls, a gable end; a railing's path
{
  fresh('04');
  room();
  const rf = run(new SketchTool('roof'));
  rf.setMode('pick');
  clicks(rf, [[3000, -50], [6050, 2000], [3000, 4050], [-50, 2000]]);
  ok(rf.lines.length === 4 && rf.lines.every((l) => l.slope === 30), 'Roof by Pick Walls: a line out from each wall, each defining a slope of 30 degrees');
  // the line on the east wall is selected, and defines no slope: a gable
  const east = rf.lines.findIndex((l) => Math.round(l.a[0]) === 6700 && Math.round(l.b[0]) === 6700);
  selectLines(rf, [east]);
  option(rf, 'Defines slope').onChange(false);
  selectLines(rf, [0]);
  option(rf, 'Slope (°):').onChange(40);
  rf.finishSketch();
  const [r] = doc.byCat('roof');
  ok(r && corners(r.boundary) === rect(-700, -700, 6700, 4700),
    `the roof is 600 out from the outer faces of the walls, its overhang (${corners(r?.boundary)})`);
  const eastAt = r ? r.boundary.findIndex((p, i) => Math.round(p[0]) === 6700 && Math.round(r.boundary[(i + 1) % 4][0]) === 6700) : -1;
  ok(r && r.slopes[eastAt] == null && r.slopes.filter((s) => s === 40).length === 1 && r.slopes.filter((s) => s === 30).length === 2,
    `the east edge has no slope (a gable), one edge was set to 40 degrees, the others keep 30 (${r?.slopes})`);
  ok(sketchKindOf(r) === 'roof', 'the roof is one the roof sketch edits');

  const ra = run(new SketchTool('railing'));
  clicks(ra, [[0, 6000], [3000, 6000], [3000, 8000]]);
  ra.finishSketch();
  const [rl] = doc.byCat('railing');
  ok(rl && rl.path.map((p) => p.join()).join(' ') === '0,6000 3000,6000 3000,8000' && rl.levelId === L1.id && app.tool === null,
    'Railing: its path is the chain of lines clicked, in order');
  const br = run(new SketchTool('railing'));
  clicks(br, [[0, 9000], [3000, 9000]]);
  br.escape();
  clicks(br, [[1500, 9000], [1500, 11000]]);
  br.finishSketch();
  ok(doc.byCat('railing').length === 1 && /one continuous chain/.test(lastToast()),
    `a path that branches makes no railing, and the user is told ("${lastToast()}")`);
  br.cancelSketch();
}

// ------------------------------------------------------------------ editing a slab's outline
{
  fresh('05');
  const f = slab([[0, 0], [6000, 0], [6000, 4000], [0, 4000]]);
  const ref = made('refplane', { a: [-2000, 5000], b: [9000, 5000] });
  const edit = () => run(new SketchTool(sketchKindOf(doc.el(f)), f));
  const b = () => corners(doc.el(f).boundary);

  // the whole outline moved
  let sk = edit();
  ok(sk.lines.length === 4 && sk.editId === f, 'Edit: the slab\'s outline is loaded as four sketch lines');
  ok(sk.sketchCommand('move') === true && sk.mode === 'modify' && /Select sketch lines first/.test(lastToast()),
    'Move with no sketch line selected asks for a selection first');
  selectLines(sk);
  ok(sk.sel.size === 4, 'Select: a click and Ctrl+clicks select the four lines');
  sk.sketchCommand('move');
  click(sk, 0, 0);
  ok(sk.escape() === true && sk.mode === 'move' && !sk.base, 'Escape forgets Move\'s start point and stays in Move');
  click(sk, 0, 0);
  point(sk, 500, 0);
  sk.onLength(1000);
  ok(sk.mode === 'modify', 'a distance typed (1000) moves them, and Select is on again');
  sk.finishSketch();
  ok(b() === rect(1000, 0, 7000, 4000) && doc.byCat('floor').length === 1 && [...app.selection].join() === f,
    `Finish: the same slab, moved 1000 (${b()}), selected`);
  doc.undo();
  ok(b() === rect(0, 0, 6000, 4000), 'Undo puts the slab\'s outline back');

  // one side offset out, then joined at its corners
  sk = edit();
  sk.sketchCommand('offset');
  option(sk, 'Copy').onChange(false);
  sk.onLength(1500);
  ok(sk.offsetDist === 1500, 'Offset: a length typed sets how far');
  point(sk, 6040, 2000);
  click(sk, 6040, 2000);
  sk.finishSketch();
  ok(b() === rect(0, 0, 6000, 4000) && /closed loops/.test(lastToast()), 'the side moved out leaves the outline open: Finish refuses it, the slab as it was');
  sk.sketchCommand('trim');
  click(sk, 3000, 0);
  click(sk, 7500, 2000);
  click(sk, 3000, 4000);
  click(sk, 7500, 2000);
  sk.finishSketch();
  ok(b() === rect(0, 0, 7500, 4000), `Join Corner on the sides next to it closes the outline: the slab is 1500 wider (${b()})`);
  doc.undo();

  // a side aligned to a reference line, then the sides next to it extended to it
  sk = edit();
  sk.sketchCommand('align');
  click(sk, 3000, 5000);
  ok(sk.ref && sk.ref.a[1] === 5000, 'Align: the reference line clicked is kept');
  click(sk, 3000, 4000);
  sk.sketchCommand('trimSingle');
  click(sk, 3000, 5000);
  click(sk, 0, 2000);
  click(sk, 6000, 2000);
  sk.finishSketch();
  ok(b() === rect(0, 0, 6000, 5000) && doc.el(ref), `Align then Trim or Extend to it: the slab reaches the reference line (${b()})`);
  doc.undo();

  // a side split: the outline gets a point there
  sk = edit();
  sk.sketchCommand('split');
  click(sk, 2000, 0);
  ok(sk.lines.length === 5, 'Split: the line clicked is two lines');
  sk.finishSketch();
  ok(doc.el(f).boundary.length === 5 && b().includes('2000,0'), `the slab's outline has a point where the side was split (${b()})`);
  doc.undo();

  // the outline turned by an angle typed
  sk = edit();
  selectLines(sk);
  sk.sketchCommand('rotate');
  option(sk, 'Angle (°):').onChange(90);
  option(sk, 'Rotate').onClick();
  sk.finishSketch();
  ok(b() === rect(1000, -1000, 5000, 5000), `Rotate 90 degrees: the slab turns about the middle of its outline (${b()})`);
  doc.undo();

  // turned by two clicks about the middle of the lines selected
  sk = edit();
  selectLines(sk);
  sk.sketchCommand('rotate');
  click(sk, 6000, 2000);
  click(sk, 3000, 5000);
  sk.finishSketch();
  ok(b() === rect(1000, -1000, 5000, 5000), `Rotate by two clicks, east then north: a quarter turn too (${b()})`);
  doc.undo();

  // mirrored as a copy: a second slab
  sk = edit();
  selectLines(sk);
  sk.sketchCommand('mirrorDraw');
  click(sk, 0, 5000);
  click(sk, 1000, 5000);
  ok(sk.lines.length === 8, 'Mirror by Line copies the selected lines mirrored');
  sk.finishSketch();
  const second = doc.byCat('floor').find((x) => x.id !== f);
  ok(b() === rect(0, 0, 6000, 4000) && second && corners(second.boundary) === rect(0, 6000, 6000, 10000),
    'Finish: the slab as it was, and a second slab, mirrored about the line');
  doc.undo();
  ok(doc.byCat('floor').length === 1, 'Undo takes the second slab away');

  // mirrored in place about the reference line picked
  sk = edit();
  selectLines(sk);
  sk.sketchCommand('mirrorPick');
  option(sk, 'Copy').onChange(false);
  point(sk, 3000, 5000);
  click(sk, 3000, 5000);
  sk.finishSketch();
  ok(b() === rect(0, 6000, 6000, 10000) && doc.byCat('floor').length === 1,
    `Mirror by Edge with Copy off: the slab itself is mirrored about the reference line (${b()})`);
  doc.undo();

  // copied many times: a slab for each copy
  sk = edit();
  selectLines(sk);
  sk.sketchCommand('copy');
  option(sk, 'Multiple').onChange(true);
  clicks(sk, [[0, 0], [10000, 0], [0, 0], [10000, 0]]);
  ok(sk.mode === 'copy' && sk.lines.length === 12, 'Copy with Multiple: each start and end clicked copies the last copy again, and Copy stays on');
  sk.finishSketch();
  const xs = doc.byCat('floor').map((x) => Math.min(...x.boundary.map((p) => p[0]))).sort((p, q) => p - q);
  ok(xs.join() === '0,10000,20000', `Finish: the slab and two copies of it, 10000 apart (${xs})`);
  doc.undo();

  // a line deleted: the outline is open, Finish refuses, Cancel leaves the slab
  sk = edit();
  selectLines(sk, [2]);
  ok(sk.onKey({ key: 'Delete', preventDefault() {} }) === true && sk.lines.length === 3, 'Delete takes the selected line out of the sketch');
  sk.finishSketch();
  sk.cancelSketch();
  ok(b() === rect(0, 0, 6000, 4000) && app.tool === null && [...app.selection].join() === f,
    'with it gone the outline is open; Cancel ends the sketch and the slab is as it was, selected');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
