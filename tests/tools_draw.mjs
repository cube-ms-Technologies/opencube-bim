// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The line tools (src/tools/draw.js) and Measure (src/tools/dim.js), driven as a user drives them,
// with what they make checked: a Reference Line between two clicks (one too short is not drawn), on
// no storey; Room Boundary Lines chained, one of them a length typed; a rectangle's four sides, and
// lines picked on a reference line; grids named in order with a bubble at their start; 2D Lines in the
// view they are drawn in, in the line style chosen, in an elevation too; 3D Lines on the plan's storey.
// The 3D preview is the line the next click makes. Escape stops a chain and keeps the tool, and the
// tools say where they work when started where they do not. Measure gives the length between two
// points and its parts across and up, makes nothing, and starts again on the next click.
//   node tests/tools_draw.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan } = await import('../src/views/display.js');
const { CanvasView } = await import('../src/views/canvasView.js');
const { settleEdit } = await import('../src/model/settle.js');
const { SimpleLineTool } = await import('../src/tools/draw.js');
const { MeasureTool } = await import('../src/tools/dim.js');
const { lineStyleOptions, DEFAULT_LINE_STYLE } = await import('../src/model/lines.js');
const { GridTool } = await import('../plugins/datums/tools.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const toasts = [];
const lastToast = () => toasts.at(-1) || '';
app.ui = {
  activeView: null, controllers: new Map(), prompt: '',
  toast(m) { toasts.push(m); }, setPrompt(t) { this.prompt = t; }, refreshOptions() {}, refreshRibbon() {},
  setSelection(ids) { app.selection = new Set(ids); },
  setTool(t) { app.tool?.finish?.(); app.tool = t; t?.start?.(); },
};
const run = (tool) => { app.ui.setTool(tool); return tool; };

const doc = newProject({ clientId: 'tdraw1', user: 'Tester' });
app.doc = doc;
app.regen = new Regen(doc);
app.selection = new Set();
app.toolMemory = {};
let version = 0;
doc.bus.on('change', (evt) => { app.regen.invalidate(evt.changes); version++; });
doc.settle = (tx) => settleEdit(doc, app.regen, tx); // what follows an edit, as the shell attaches it
const [L1] = doc.levels();
// the storey 1 plan as the tools see it: 0.1 px a mm, model (0, 0) at the screen point (600, 450), its own display list
const K = 0.1;
const rec = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id && (v.sub || 'floor') === 'floor');
let drawn = null;
const plan = {
  id: rec.id, kind: 'plan', k: K, dpr: 1, cursor: null, snapInfo: null, hover: null,
  get view() { return doc.view(rec.id); },
  toScreen: (p) => [600 + p[0] * K, 450 - p[1] * K],
  toModel: (sx, sy) => [(sx - 600) / K, (450 - sy) / K],
  displayList() { if (drawn?.v !== version) drawn = { v: version, dl: buildPlan(doc, app.regen, this.view) }; return drawn.dl; },
  hitTest: CanvasView.prototype.hitTest,
  snap(sx, sy) { return { p: this.toModel(sx, sy), kind: null }; },
  schedule() {},
};
// an elevation looking north (u along x, z up), 0.1 px a mm
const elevRec = [...doc.c.views.values()].find((v) => v.kind === 'section');
const elev = {
  id: elevRec.id, kind: 'section', k: 0.1, cursor: null, snapInfo: null,
  get view() { return doc.view(elevRec.id); },
  toScreen: ([u, z]) => [u * 0.1, 800 - z * 0.1], toModel: (sx, sy) => [sx / 0.1, (800 - sy) / 0.1],
  hitTest: () => [], snap: (sx, sy) => ({ p: [sx / 0.1, (800 - sy) / 0.1] }), schedule() {},
};
app.ui.activeView = plan;
const at = (x, y, mods = {}) => {
  const [sx, sy] = app.ui.activeView.toScreen([x, y]);
  return { button: 0, sx, sy, p: [x, y], raw: [x, y], ...mods };
};
const click = (tool, x, y, mods) => tool.onDown(at(x, y, mods), app.ui.activeView);
const clicks = (tool, pts) => { for (const [x, y] of pts) click(tool, x, y); };
const point = (tool, x, y) => { const e = at(x, y); app.ui.activeView.cursor = e.p; tool.onMove(e, app.ui.activeView); };
const seg = (e) => (e ? `${e.a.map(Math.round)} to ${e.b.map(Math.round)}` : 'none');
const newest = (cat, n0) => doc.byCat(cat).slice(n0);

// ------------------------------------------------------------------ Reference Line
{
  const rp = run(new SimpleLineTool('refplane', 'Reference Line'));
  ok(app.tool === rp && /start point/.test(app.ui.prompt), 'Reference Line asks for the start point');
  click(rp, 0, 0);
  point(rp, 5000, 0);
  ok(String(rp.pendingSegs(plan)) === String([[[0, 0], [5000, 0]]]), 'while the pointer moves, the 3D views preview the line the next click makes');
  click(rp, 10, 0);
  ok(doc.byCat('refplane').length === 0 && rp.start0, 'a second click 10 mm from the first draws nothing (too short to be meant)');
  click(rp, 5000, 0);
  const [r] = doc.byCat('refplane');
  ok(r && seg(r) === '0,0 to 5000,0' && !r.levelId && !r.viewId && rp.start0 === null,
    `a Reference Line between the two clicks, on no storey; the next starts anew (${seg(r)})`);
  click(rp, 0, 1000);
  ok(rp.escape() === true && rp.start0 === null && rp.escape() === false, 'Escape forgets a start point; a second Escape ends the tool');
  doc.undo();
  ok(doc.byCat('refplane').length === 0, 'Undo takes the line away');
  app.ui.activeView = elev;
  run(new SimpleLineTool('refplane', 'Reference Line'));
  ok(app.tool === null && /plan view/.test(lastToast()), 'Reference Line does not start in an elevation, and says so');
  app.ui.activeView = plan;
}

// ------------------------------------------------------------------ Room Boundary Lines: a chain, a length typed, a rectangle, lines picked
{
  const n0 = doc.byCat('roomSep').length;
  const rs = run(new SimpleLineTool('roomSep', 'Room Boundary Line', { chain: true }));
  clicks(rs, [[0, 0], [4000, 0], [4000, 3000]]);
  point(rs, 3000, 3000);
  rs.onLength(2500);
  const made = newest('roomSep', n0);
  ok(made.length === 3 && made.map(seg).join('; ') === '0,0 to 4000,0; 4000,0 to 4000,3000; 4000,3000 to 1500,3000' && made.every((e) => e.levelId === L1.id),
    `Room Boundary Line in a chain: each click goes on from the last, a length typed (2500) too, on storey 1 (${made.map(seg).join('; ')})`);
  ok(rs.escape() === true && rs.start0 === null && app.tool === rs, 'Escape stops the chain; the tool goes on');

  rs.drawModeOptions().onChange('rect');
  click(rs, 10000, 0);
  click(rs, 10010, 3000);
  ok(newest('roomSep', n0).length === 3, 'a rectangle under 3 px wide is not drawn');
  click(rs, 14000, 3000);
  const sides = newest('roomSep', n0).slice(3);
  ok(sides.length === 4 && sides.map(seg).sort().join('; ') === '10000,0 to 10000,3000; 10000,3000 to 14000,3000; 14000,0 to 10000,0; 14000,3000 to 14000,0',
    `Rectangle: its four sides from two corners (${sides.map(seg).sort().join('; ')})`);
  doc.undo();
  ok(newest('roomSep', n0).length === 3, 'one Undo takes the four sides away');

  let ref;
  doc.run('Add', () => { ref = doc.addEl({ cat: 'refplane', a: [0, 8000], b: [6000, 8000] }).id; });
  rs.drawModeOptions().onChange('pick');
  click(rs, 3000, 9000);
  click(rs, 3000, 8000);
  const picked = newest('roomSep', n0).slice(3);
  ok(picked.length === 1 && seg(picked[0]) === '0,8000 to 6000,8000' && doc.el(ref),
    `Pick Lines: a click on a reference line draws a line along it; a click on nothing draws none (${seg(picked[0])})`);
  app.ui.setTool(null);
}

// ------------------------------------------------------------------ Grids
{
  const n0 = doc.byCat('grid').length;
  const gt = run(new GridTool());
  ok(gt.chain === false, 'Grid draws one line at a time');
  clicks(gt, [[0, -1000], [0, 9000], [6000, -1000], [6000, 9000]]);
  const gs = newest('grid', n0);
  ok(gs.length === 2 && gs[0].name && gs[1].name && gs[0].name !== gs[1].name && gs.every((g) => g.bubbleA === true && g.bubbleB === false && !g.levelId),
    `two grids, each named on from the last (${gs.map((g) => g.name)}), with a bubble at the start, on every storey`);
  app.ui.setTool(null);
}

// ------------------------------------------------------------------ 2D Lines and 3D Lines
{
  const dl = run(new SimpleLineTool('dline', '2D Line', { chain: true, viewSpecific: true, allowSection: true }));
  const styles = lineStyleOptions(doc).map(([id]) => id);
  const other = styles.find((s) => s !== DEFAULT_LINE_STYLE);
  dl.options().find((o) => o.label === 'Line Style:').onChange(other);
  clicks(dl, [[0, 20000], [3000, 20000]]);
  const [d] = doc.byCat('dline');
  ok(d && d.viewId === plan.id && !d.levelId && d.lineStyle === other && seg(d) === '0,20000 to 3000,20000',
    `2D Line: drawn in the plan, in the line style chosen (${d?.lineStyle})`);
  app.ui.setTool(null);
  ok(new SimpleLineTool('dline', '2D Line').lineStyle === other, 'the line style is remembered for the next 2D Line');

  app.ui.activeView = elev;
  const de = run(new SimpleLineTool('dline', '2D Line', { chain: true, viewSpecific: true, allowSection: true }));
  ok(app.tool === de, '2D Line works in an elevation');
  clicks(de, [[0, 0], [0, 3000]]);
  const ed = doc.byCat('dline').find((x) => x.viewId === elev.id);
  ok(ed && seg(ed) === '0,0 to 0,3000', `drawn there, it belongs to the elevation (${seg(ed)})`);
  app.ui.activeView = { kind: '3d', id: 'v3d', schedule() {} };
  run(new SimpleLineTool('dline', '2D Line', { chain: true, viewSpecific: true, allowSection: true }));
  ok(app.tool === null && /Open a plan, section, elevation or 2D view/.test(lastToast()),
    `2D Line does not start in a 3D view and says where it works ("${lastToast()}")`);
  app.ui.activeView = plan;

  const ml = run(new SimpleLineTool('modelLine', '3D Line', { chain: true }));
  clicks(ml, [[0, 30000], [2000, 30000]]);
  const [m] = doc.byCat('modelLine');
  ok(m && m.levelId === L1.id && !m.viewId && m.lineStyle === DEFAULT_LINE_STYLE, `3D Line: on the plan's storey, in the default line style (${m?.lineStyle})`);
  app.ui.setTool(null);
}

// ------------------------------------------------------------------ Measure
{
  const n = [...doc.elements()].length;
  const ms = run(new MeasureTool());
  ok(ms.escape() === false, 'Measure: Escape with nothing measured ends the tool');
  click(ms, 1000, 1000);
  ok(/second point/.test(app.ui.prompt), 'the first click asks for the second point');
  click(ms, 4000, 5000);
  ok(String(ms.result) === '1000,1000,4000,5000' && /Length 5000\b.*ΔX 3000\b.*ΔY 4000\b/.test(app.ui.prompt),
    `the second click gives the length and its parts (${app.ui.prompt})`);
  ok([...doc.elements()].length === n, 'and makes no element');
  click(ms, 0, 0);
  ok(!ms.result && String(ms.a) === '0,0', 'the next click starts a new measurement');
  ok(ms.escape() === true && !ms.a && /first point/.test(app.ui.prompt), 'Escape forgets it, and asks for the first point again');
  app.ui.activeView = elev;
  const se = run(new MeasureTool());
  click(se, 0, 0);
  click(se, 0, 3000);
  ok(/Length 3000\b.*ΔX 0\b.*ΔY 3000\b/.test(app.ui.prompt), `in an elevation, between two points one above the other: their height apart (${app.ui.prompt})`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
