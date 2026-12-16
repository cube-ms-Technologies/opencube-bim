// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tools that draw what a view shows (src/tools/viewLinkTools.js, src/tools/fillLegendTool.js),
// driven as a user drives them in a plan: Clip Zone draws a named zone between two corners (one too
// small is refused), and with "Clip this view to it" clips the plan to it; a zone's corner and side
// grips resize it, and the plan clipped to it follows; Draw View Clipping sets the plan's clipping,
// and is refused in a plan a zone clips; Duplicate as Part makes a part of the plan (of its parent,
// when drawn in a part) clipped to the area drawn, or to the whole view with Enter; Colour Fill
// Legend places the plan's legend where it is clicked. Escape forgets a first corner; each tool
// says where it works when started outside a plan.
//   node tests/tools_views.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan } = await import('../src/views/display.js');
const { CanvasView } = await import('../src/views/canvasView.js');
const { ClipZoneTool, PartTool, ViewClipTool } = await import('../src/tools/viewLinkTools.js');
const { FillLegendTool } = await import('../src/tools/fillLegendTool.js');
const { SelectTool } = await import('../src/tools/select.js');
const { settleEdit } = await import('../src/model/settle.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const box = (r) => (r ? [r.minX, r.minY, r.maxX, r.maxY].map((x) => Math.round(x)).join(',') : 'none');

const toasts = [];
const lastToast = () => toasts.at(-1) || '';
const opened = [];
let fitted = 0;
app.ui = {
  activeView: null, controllers: new Map(), prompt: '',
  toast(m) { toasts.push(m); }, setPrompt(t) { this.prompt = t; }, refreshOptions() {}, refreshRibbon() {}, setHoverInfo() {},
  setSelection(ids) { app.selection = new Set(ids); },
  setTool(t) { app.tool?.finish?.(); app.tool = t; t?.start?.(); },
  openView(id) { opened.push(id); },
};
const run = (tool) => { app.ui.setTool(tool); return tool; };

const doc = newProject({ clientId: 'tviews1', user: 'Tester' });
app.doc = doc;
app.regen = new Regen(doc);
app.selection = new Set();
app.toolMemory = {};
let version = 0;
doc.bus.on('change', (evt) => { app.regen.invalidate(evt.changes); version++; });
doc.settle = (tx) => settleEdit(doc, app.regen, tx); // what follows an edit, as the shell attaches it
const [L1, L2] = doc.levels();
const planRec = (lv) => [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === lv.id && (v.sub || 'floor') === 'floor');
// a plan as the tools see it: 0.1 px a mm, model (0, 0) at the screen point (600, 450), its own display list
const K = 0.1;
function controller(id) {
  let drawn = null;
  return {
    id, kind: 'plan', k: K, dpr: 1, cursor: null, snapInfo: null, hover: null,
    get view() { return doc.view(id); },
    toScreen: (p) => [600 + p[0] * K, 450 - p[1] * K],
    toModel: (sx, sy) => [(sx - 600) / K, (450 - sy) / K],
    displayList() { if (drawn?.v !== version) drawn = { v: version, dl: buildPlan(doc, app.regen, this.view) }; return drawn.dl; },
    hitTest: CanvasView.prototype.hitTest,
    snap(sx, sy) { return { p: this.toModel(sx, sy), kind: null }; },
    schedule() {}, zoomToFit() { fitted++; },
  };
}
const plan1 = controller(planRec(L1).id);
const plan2 = controller(planRec(L2).id);
app.ui.activeView = plan1;
const at = (v, x, y) => { const [sx, sy] = v.toScreen([x, y]); return { button: 0, sx, sy, p: [x, y], raw: [x, y] }; };
const click = (tool, x, y, v = app.ui.activeView) => tool.onDown(at(v, x, y), v);
const elevation = { kind: 'section', id: [...doc.c.views.values()].find((v) => v.kind === 'section').id, schedule() {} };

// ------------------------------------------------------------------ Clip Zone
{
  const cz = run(new ClipZoneTool());
  ok(!cz.tieView && app.tool === cz, 'Clip Zone starts in a plan, not clipping the view to the zone');
  click(cz, 0, 0);
  click(cz, 50, 3000);
  ok(doc.byCat('clipZone').length === 0 && /larger/.test(lastToast()) && cz.start0, 'a zone narrower than 100 mm is refused; the first corner is kept');
  click(cz, 8000, 6000);
  const [z] = doc.byCat('clipZone');
  ok(z && String(z.a) === '0,0' && String(z.b) === '8000,6000' && z.name === 'Clip Zone 1' && [...app.selection].join() === z.id,
    `the second corner draws "Clip Zone 1" between the corners, selected (${z?.a} to ${z?.b})`);
  ok(!plan1.view.clipZone && app.tool === cz && !cz.start0, 'the plan is not clipped to it; the tool waits for the next zone');
  cz.options()[0].onChange(true);
  click(cz, 10000, 8000);
  click(cz, 2000, 1000);
  const z2 = doc.byCat('clipZone').find((x) => x.id !== z.id);
  ok(z2?.name === 'Clip Zone 2' && plan1.view.clipZone === z2.id && box(plan1.view.crop) === '2000,1000,10000,8000' && plan1.view.cropOn,
    `with "Clip this view to it", the plan is clipped to the new zone (${box(plan1.view.crop)})`);
  ok(new ClipZoneTool().tieView, 'the choice is remembered for the next Clip Zone');
  click(cz, 0, 0);
  ok(cz.escape() === true && !cz.start0 && cz.escape() === false, 'Escape forgets a first corner; a second Escape ends the tool');
  app.ui.setTool(null);

  // a zone's grips, through the Select tool: drag a corner, then a side
  app.ui.setSelection([z2.id]);
  const sel = run(new SelectTool());
  const grips = sel.grips(z2.id, plan1);
  ok(grips.length === 8, 'a selected Clip Zone has eight grips: its corners and the middles of its sides');
  const drag = (from, to, v = plan1) => { sel.onDown(at(v, ...from), v); sel.onMove(at(v, ...to), v); sel.onUp(at(v, ...to), v); };
  drag([10000, 8000], [12000, 9000]);
  const r = doc.el(z2.id);
  ok(String(r.a) === '2000,1000' && String(r.b) === '12000,9000', `dragging its corner resizes the zone (${r.a} to ${r.b})`);
  ok(box(plan1.view.crop) === '2000,1000,12000,9000', `and the plan clipped to it follows (${box(plan1.view.crop)})`);
  drag([2000, 5000], [0, 5000]);
  ok(String(doc.el(z2.id).a) === '0,1000', `dragging the middle of its left side moves that side alone (${doc.el(z2.id).a} to ${doc.el(z2.id).b})`);
  drag([6000, 9000], [6000, 1050]);
  ok(/cannot be that small/.test(lastToast()) && String(doc.el(z2.id).b) === '12000,9000',
    'a side dragged to within 100 mm of the other is refused, and the zone kept');
  doc.undo();
  ok(String(doc.el(z2.id).a) === '2000,1000', 'Undo puts the side back');
  app.ui.setTool(null);
  app.ui.setSelection([]);

  // Draw View Clipping in the plan the zone clips is refused
  run(new ViewClipTool());
  ok(app.tool === null && /Clip Zone "Clip Zone 2"/.test(lastToast()), `Draw View Clipping in a plan a zone clips says so and ends ("${lastToast()}")`);
  app.ui.activeView = elevation;
  run(new ClipZoneTool());
  ok(app.tool === null && /Open a plan/.test(lastToast()), 'Clip Zone does not start outside a plan, and says so');
  app.ui.activeView = plan1;
}

// ------------------------------------------------------------------ Draw View Clipping
{
  app.ui.activeView = plan2;
  ok(!plan2.view.cropOn, 'the plan of storey 2 is not clipped to begin with');
  const vc = run(new ViewClipTool());
  click(vc, 1000, 1000);
  ok(vc.escape() === true && !vc.start0, 'Escape forgets the first corner');
  click(vc, 1000, 1000);
  click(vc, 5000, 4000);
  ok(box(plan2.view.crop) === '1000,1000,5000,4000' && plan2.view.cropOn && app.tool === null && fitted === 1,
    `Draw View Clipping: the plan shows what is between the corners clicked, zoomed to it, and the tool ends (${box(plan2.view.crop)})`);
  doc.undo();
  ok(!plan2.view.cropOn, 'Undo takes the clipping off');
}

// ------------------------------------------------------------------ Duplicate as Part
{
  app.ui.activeView = plan2;
  const parent = plan2.view;
  const n0 = doc.c.views.size;
  const pt = run(new PartTool());
  click(pt, 0, 0);
  click(pt, 4000, 3000);
  const part = [...doc.c.views.values()].find((v) => v.partOf === parent.id);
  ok(part && part.name === `${parent.name} - Part 1` && box(part.crop) === '0,0,4000,3000' && part.cropOn && part.levelId === L2.id,
    `Duplicate as Part: a part of the plan, clipped to the area drawn (${part?.name}, ${box(part?.crop)})`);
  ok(opened.at(-1) === part?.id && app.tool === null && doc.c.views.size === n0 + 1, 'the part is opened and the tool ends');

  // drawn in the part: a part of the same plan, by Enter the whole of it
  app.ui.activeView = controller(part.id);
  const again = run(new PartTool());
  ok(again.onKey({ key: 'Enter' }) === true, 'Enter takes the whole view');
  const p2 = [...doc.c.views.values()].find((v) => v.partOf === parent.id && v.id !== part.id);
  ok(p2 && p2.name === `${parent.name} - Part 2` && p2.partOf === parent.id && !p2.cropOn,
    `a part made in a part is a part of its plan, named on from the first (${p2?.name})`);
  app.ui.activeView = plan2;
  const wv = run(new PartTool());
  wv.options()[0].onClick();
  ok([...doc.c.views.values()].filter((v) => v.partOf === parent.id).length === 3, 'Whole View in Tool Options makes another part');
  doc.undo(); doc.undo(); doc.undo();
  ok(doc.c.views.size === n0, 'Undo takes the parts away');
  app.ui.activeView = elevation;
  run(new PartTool());
  ok(app.tool === null && doc.c.views.size === n0, 'Duplicate as Part does not start outside a plan');
}

// ------------------------------------------------------------------ Colour Fill Legend
{
  app.ui.activeView = plan2;
  const fl = run(new FillLegendTool());
  ok(/no Colour Fill yet/.test(lastToast()) && app.tool === fl, 'Colour Fill Legend in a plan without a Colour Fill says how to give it one, and goes on');
  click(fl, 2000, 7000);
  const [leg] = doc.byCat('fillLegend');
  ok(leg && leg.viewId === plan2.id && String(leg.p) === '2000,7000' && [...app.selection].join() === leg.id && app.tool === null,
    `the legend is placed in the plan where it is clicked, selected, and the tool ends (${leg?.p})`);
  doc.run('Colour Fill', () => doc.patch('views', plan1.id, { colorScheme: 'byName' }));
  app.ui.activeView = plan1;
  const n = toasts.length;
  run(new FillLegendTool());
  ok(toasts.length === n && app.tool, 'in a plan with a Colour Fill it says nothing and waits for the click');
  app.ui.activeView = elevation;
  run(new FillLegendTool());
  ok(app.tool === null && /plan view/.test(lastToast()) && doc.byCat('fillLegend').length === 1, 'it does not start outside a plan, and places nothing');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
