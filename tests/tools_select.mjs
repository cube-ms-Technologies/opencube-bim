// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Select tool (src/tools/select.js) driven as a user drives it, press, move and release, with what
// it selects and what it changes in the model checked. In a plan: a click selects, a click on nothing
// clears, Ctrl adds and Shift takes off; a window takes what is wholly inside it, a crossing what it
// touches; a drag moves the selection (a door slides along its wall); Escape drops a drag before it
// lands; a wall that Shift takes off as the drag starts is not dragged, nor is a pinned wall, and its
// pin unpins it; Tab over a wall offers the walls joined to it, and a click takes them all; a wall's
// end grip moves the end and the wall joined there follows; its flip and join controls; a grid's
// bubbles; a room's point; a door's flip controls; the ends and flip of an elevation's line; a curved
// wall's middle grip and its radius typed; a wall's, a door's and a grid's temporary dimensions, a
// value typed in each. In an elevation: a wall's top, base and end grips (a base above the top is
// refused), its height typed, and a storey's level dragged and its height typed. Undo puts each
// change back.
//   node tests/tools_select.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan, sectionGeometry } = await import('../src/views/display.js');
const { CanvasView } = await import('../src/views/canvasView.js');
const { settleEdit } = await import('../src/model/settle.js');
const { SelectTool } = await import('../src/tools/select.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (p, q, tol = 0.5) => !!p && Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;
const fmt = (p) => (p ? `(${p.map((x) => Math.round(x)).join(', ')})` : 'none');

// what the Select tool asks of the shell; a value typed in a temporary dimension is the next one queued
const toasts = [];
const lastToast = () => toasts.at(-1) || '';
const typed = [];
const edited = [];
app.ui = {
  activeView: null, controllers: new Map(), prompt: '',
  toast(m) { toasts.push(m); }, setPrompt(t) { this.prompt = t; }, refreshOptions() {}, refreshRibbon() {}, setHoverInfo() {},
  setSelection(ids) { app.selection = new Set(ids); },
  addToSelection(ids) { for (const id of ids) app.selection.add(id); },
  removeFromSelection(ids) { for (const id of ids) app.selection.delete(id); },
  setTool(t) { app.tool?.finish?.(); app.tool = t; t?.start?.(); },
  editElement(id) { edited.push(id); },
  inlineEdit(_sx, _sy, _text, done) { done(typed.shift()); },
};

const doc = newProject({ clientId: 'tsel01', user: 'Tester' });
app.doc = doc;
app.regen = new Regen(doc);
app.selection = new Set();
let version = 0;
doc.bus.on('change', (evt) => { app.regen.invalidate(evt.changes); version++; });
doc.settle = (tx) => settleEdit(doc, app.regen, tx); // what follows an edit, as the shell attaches it
const [L1, L2] = doc.levels();

// the storey 1 plan as the tool sees it: 0.1 px a mm, model (0, 0) at the screen point (600, 450); what
// it draws is the plan's own display list, and it hits and box-selects as a plan does
const K = 0.1;
const rec = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === L1.id && (v.sub || 'floor') === 'floor');
let drawn = null;
const plan = {
  id: rec.id, kind: 'plan', k: K, dpr: 1, cursor: null, snapInfo: null, hover: null, box: null,
  get view() { return doc.view(rec.id); },
  toScreen: (p) => [600 + p[0] * K, 450 - p[1] * K],
  toModel: (sx, sy) => [(sx - 600) / K, (450 - sy) / K],
  xf(p) { return this.toScreen(p); },
  displayList() { if (drawn?.v !== version) drawn = { v: version, dl: buildPlan(doc, app.regen, this.view) }; return drawn.dl; },
  hitTest: CanvasView.prototype.hitTest, candidates: CanvasView.prototype.candidates, boxSelect: CanvasView.prototype.boxSelect,
  snap(sx, sy) { return { p: this.toModel(sx, sy), kind: null }; },
  schedule() {},
};
app.ui.activeView = plan;
// pointer events at model points (or, in an elevation, at (along, up))
const at = (v, x, y, mods = {}) => { const [sx, sy] = v.toScreen([x, y]); return { button: 0, sx, sy, p: [x, y], raw: [x, y], ...mods }; };
const sel = new SelectTool();
app.ui.setTool(sel);
const press = (x, y, mods, v = plan) => { sel.onMove(at(v, x, y, mods), v); sel.onDown(at(v, x, y, mods), v); };
const release = (x, y, mods, v = plan) => sel.onUp(at(v, x, y, mods), v);
const click = (x, y, mods, v = plan) => { press(x, y, mods, v); release(x, y, mods, v); };
const drag = (from, to, mods, v = plan) => { press(...from, mods, v); sel.onMove(at(v, ...to, mods), v); release(...to, mods, v); };
const selected = () => [...app.selection].sort().join();
// a value typed in the temporary dimension n of the one selected element: a click on it, as the view draws it
function typeInDim(n, value, v = plan) {
  const dims = [];
  const g = new Proxy({}, { get: (_o, k) => (k === 'tempDim' ? (a, b, label, opt) => { dims.push({ a, b, label, opt }); } : () => {}) });
  sel.drawOverlay(g, v);
  typed.push(value);
  dims[n]?.opt.onClick({ sx: 0, sy: 0 });
  return dims;
}
const grip = (id, v, pick) => sel.grips(id, v).find(pick);

const made = (cat, fields) => { let id; doc.run('Add', () => { id = doc.addEl({ cat, ...fields }).id; }); return id; };
const wall = (a, b, more = {}) => made('wall', {
  typeId: 'wt-gen200', a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center', ...more,
});
const show = (id) => `${fmt(doc.el(id).a)} to ${fmt(doc.el(id).b)}`;
const ends = (id, a, b, tol) => near(doc.el(id).a, a, tol) && near(doc.el(id).b, b, tol);

// a room of four walls, a wall on its own, a door in the south wall, two grids
const [S, E, N, W] = [[[0, 0], [6000, 0]], [[6000, 0], [6000, 4000]], [[6000, 4000], [0, 4000]], [[0, 4000], [0, 0]]].map(([a, b]) => wall(a, b));
const lone = wall([10000, 0], [16000, 0]);
const door = made('door', { typeId: doc.defaultType('door').id, hostId: S, t: 3000 });
const g1 = made('grid', { name: 'A', a: [-2000, -3000], b: [-2000, 8000], bubbleA: true, bubbleB: false });
made('grid', { name: 'B', a: [20000, -3000], b: [20000, 8000], bubbleA: true, bubbleB: false });

// ------------------------------------------------------------------ clicks, Ctrl and Shift
click(13000, 0);
ok(selected() === lone && plan.hover === lone, 'a click on a wall selects it');
click(13000, 6000);
ok(selected() === '', 'a click on nothing clears the selection');
click(13000, 0);
click(3000, 4000, { ctrl: true });
ok(selected() === [lone, N].sort().join(), 'Ctrl+click adds a wall to the selection');
click(13000, 0, { shift: true });
ok(selected() === N, 'Shift+click takes one off');
sel.onDbl(at(plan, 3000, 4000), plan);
ok(edited.at(-1) === N, 'a double click edits the element under the pointer');

// ------------------------------------------------------------------ window and crossing
{
  app.ui.setSelection([]);
  drag([9000, -1000], [17000, 1000]);
  ok(selected() === lone && !plan.box, 'a window drawn left to right takes what is wholly inside it');
  drag([5000, 1000], [-1000, -1000]);
  const hit = new Set(app.selection);
  ok(hit.has(S) && hit.has(W) && hit.has(door) && !hit.has(lone) && !hit.has(N),
    'a crossing drawn right to left takes what it touches (two walls of the room, and the door)');
  drag([9000, -1000], [17000, 1000], { ctrl: true });
  ok(app.selection.has(lone) && app.selection.has(S), 'Ctrl with a window adds to the selection');
  drag([9000, -1000], [17000, 1000], { shift: true });
  ok(!app.selection.has(lone) && app.selection.has(S), 'Shift with a window takes off what it holds');
}

// ------------------------------------------------------------------ drag to move, Escape, a door along its wall
click(13000, 0);
drag([13000, 0], [13000, 2000]);
ok(ends(lone, [10000, 2000], [16000, 2000]) && selected() === lone, `a drag on the selected wall moves it by the drag (${show(lone)})`);
doc.undo();
ok(ends(lone, [10000, 0], [16000, 0]), 'Undo puts it back');
press(13000, 0);
sel.onMove(at(plan, 13000, 3000), plan);
ok(sel.escape() === true && !sel.drag, 'Escape during the drag drops it');
release(13000, 3000);
ok(ends(lone, [10000, 0], [16000, 0]) && selected() === lone, 'and the wall stays where it was, still selected');
ok(sel.escape() === true && selected() === '', 'Escape again clears the selection');
click(13000, 0);
drag([11000, 0], [11000, 2000], { shift: true });
ok(ends(lone, [10000, 0], [16000, 0]) && selected() === '', 'a drag that starts with Shift on the selected wall takes it off and moves nothing');

click(3000, 0);
ok(selected() === door, 'a click on the door selects the door, before the wall it is in');
drag([3000, 0], [4000, 700]);
ok(doc.el(door).t === 4000 && doc.el(door).hostId === S, `a dragged door slides along its wall: across the wall does not take it out (t ${doc.el(door).t})`);
doc.undo();

// ------------------------------------------------------------------ pinned
{
  doc.run('Pin', () => doc.setEl(lone, { pinned: true }));
  click(11000, 0);
  drag([11000, 0], [11000, 2000]);
  ok(ends(lone, [10000, 0], [16000, 0]) && /Pinned/.test(app.ui.prompt), `a pinned wall is not dragged; the status bar says it is pinned (${show(lone)})`);
  const pin = grip(lone, plan, (gp) => gp.pin);
  ok(pin && near(pin.p, [13000, 0]) && sel.grips(lone, plan).length === 1, 'a pinned wall has only its pin, in its middle');
  click(...pin.p);
  ok(!doc.el(lone).pinned, 'a click on the pin unpins it');
}

// ------------------------------------------------------------------ Tab: the walls joined to a wall
{
  app.ui.setSelection([]);
  sel.onMove(at(plan, 13000, 6000), plan);
  ok(sel.onKey({ key: 'Tab', preventDefault() {} }) === false, 'Tab with nothing under the pointer is left to the browser');
  sel.onMove(at(plan, 3000, 4000), plan);
  ok(sel.onKey({ key: 'Tab', preventDefault() {} }) === true && plan.chainHover?.size === 4 && /Chain of 4 walls/.test(app.ui.prompt),
    'Tab over a wall of the room offers the chain of its four walls');
  sel.onDown(at(plan, 3000, 4000), plan);
  release(3000, 4000);
  ok(selected() === [S, E, N, W].sort().join(), 'a click then selects all four');
  // Tab where two walls meet: past the chain, the other wall under the pointer
  app.ui.setSelection([]);
  sel.onMove(at(plan, 6000, 0), plan);
  const first = sel.current()?.id;
  sel.onKey({ key: 'Tab', preventDefault() {} }); // (the chain first)
  sel.onKey({ key: 'Tab', preventDefault() {} });
  const second = sel.current()?.id;
  sel.onDown(at(plan, 6000, 0), plan);
  release(6000, 0);
  ok(new Set([first, second]).size === 2 && [first, second].every((id) => id === S || id === E) && selected() === second,
    'at the corner, Tab past the chain steps to the other wall, and a click selects that one');
}

// ------------------------------------------------------------------ a wall's grips and controls
{
  app.ui.setSelection([S]);
  drag([6000, 0], [7000, -500]);
  ok(ends(S, [0, 0], [7000, -500]) && near(doc.el(E).a, [7000, -500]),
    `dragging the end of the south wall moves it, and the east wall joined there follows (${show(S)}; ${show(E)})`);
  doc.undo();
  ok(ends(S, [0, 0], [6000, 0]) && near(doc.el(E).a, [6000, 0]), 'Undo puts both back');
  const flip = grip(S, plan, (gp) => gp.flip);
  click(...flip.p);
  ok(doc.el(S).flip === true, 'a click on the wall\'s flip control flips it');
  const join = grip(S, plan, (gp) => gp.join);
  click(...join.p);
  ok(doc.el(S).noJoinA === true, 'a click on its join control at the start stops the join there');
  click(...grip(S, plan, (gp) => gp.join).p);
  ok(!doc.el(S).noJoinA, 'and a second click allows it again');
}

// ------------------------------------------------------------------ grids, a room, a door's controls
{
  app.ui.setSelection([g1]);
  const bubble = grip(g1, plan, (gp) => gp.box && gp.on);
  click(...bubble.p);
  ok(doc.el(g1).bubbleA === false, 'a click on a grid\'s bubble box at its start hides that bubble');
  drag([-2000, 8000], [-2000, 10000]);
  ok(near(doc.el(g1).b, [-2000, 10000]), `dragging a grid's end grip lengthens it (${fmt(doc.el(g1).b)})`);
  const dims = typeInDim(0, 21000);
  ok(dims.length === 1 && /22000/.test(dims[0].label) && near(doc.el(g1).a, [-1000, -3000]) && near(doc.el(g1).b, [-1000, 10000]),
    `grid A's temporary dimension to grid B, 22000 typed as 21000: it moves to 21000 from B (${fmt(doc.el(g1).a)})`);

  const room = made('room', { levelId: L1.id, p: [3000, 2000], name: 'Office' });
  app.ui.setSelection([room]);
  drag([3000, 2000], [2000, 3000]);
  ok(near(doc.el(room).p, [2000, 3000]), 'dragging a room\'s point grip moves it');

  app.ui.setSelection([door]);
  const flips = sel.grips(door, plan).filter((gp) => gp.flip);
  click(...flips[0].p);
  click(...flips[1].p);
  ok(doc.el(door).flipFacing === true && doc.el(door).flipHand === true, 'a door\'s two flip controls flip which way it faces and its hand');
}

// ------------------------------------------------------------------ temporary dimensions: a wall, a door
{
  app.ui.setSelection([N]);
  const dims = typeInDim(0, 3000);
  ok(dims.length === 1 && /4000/.test(dims[0].label) && ends(N, [6000, 3000], [0, 3000]),
    `the north wall's temporary dimension to the south wall, 4000 typed as 3000: it moves to 3000 (${show(N)})`);
  ok(near(doc.el(E).b, [6000, 3000]) && near(doc.el(W).a, [0, 3000]), 'the walls joined to it follow');
  doc.undo();
  ok(ends(N, [6000, 4000], [0, 4000]), 'Undo puts it back');

  app.ui.setSelection([door]);
  const dd = typeInDim(0, 500);
  ok(/3000/.test(dd[0]?.label) && doc.el(door).t === 500 && doc.el(door).hostId === S,
    `the door's temporary dimension from the west wall to its middle, 3000 typed as 500: it slides along its wall (t ${doc.el(door).t})`);
  doc.undo();
}

// ------------------------------------------------------------------ an elevation's line in the plan
{
  const er = [...doc.c.views.values()].find((v) => v.kind === 'section' && v.elevation && v.dirName === 'South');
  app.ui.setSelection([er.id]);
  const geo = sectionGeometry(doc, app.regen, er);
  const [ea, eb] = [geo.a, geo.b];
  drag(ea, [ea[0] - 1000, ea[1]]);
  const v1 = doc.view(er.id);
  ok(near(v1.a, [ea[0] - 1000, ea[1]]) && near(v1.b, eb) && v1.auto === false,
    `dragging the start of the South elevation's line moves it, and the line no longer follows the model (${fmt(v1.a)})`);
  const fl = grip(er.id, plan, (gp) => gp.flip);
  click(...fl.p);
  ok(near(doc.view(er.id).a, eb) && near(doc.view(er.id).b, [ea[0] - 1000, ea[1]]), 'a click on its flip control turns it to look the other way');
  doc.undo(); doc.undo();
}

// ------------------------------------------------------------------ a curved wall
{
  const arc = wall([0, 10000], [6000, 10000], { bulge: 0.5 });
  app.ui.setSelection([arc]);
  const mid = grip(arc, plan, (gp) => gp.shape === 'tri');
  drag(mid.p, [3000, 10000 - 3000]);
  const R = app.regen.get(arc).arc.R;
  ok(doc.el(arc).bulge && Math.abs(R - 3000) < 1, `dragging a curved wall's middle grip to 3000 from its chord makes it a half circle (R ${Math.round(R)})`);
  typeInDim(0, 5000);
  ok(Math.abs(app.regen.get(arc).arc.R - 5000) < 1 && ends(arc, [0, 10000], [6000, 10000]),
    `its radius typed as 5000: the same ends, a flatter arc (R ${Math.round(app.regen.get(arc).arc.R)})`);
  typeInDim(0, 2000);
  ok(/more than half the chord/.test(lastToast()) && Math.abs(app.regen.get(arc).arc.R - 5000) < 1, 'a radius under half the chord is refused, and said why');
}

// ------------------------------------------------------------------ in an elevation: a wall's grips, its height, a storey
{
  // an elevation looking north from y = -3000: along is x + 2000, up is z (0.1 px a mm)
  const er = [...doc.c.views.values()].find((v) => v.kind === 'section');
  const elev = {
    id: er.id, kind: 'section', k: 0.1, dpr: 1, cursor: null, snapInfo: null, hover: null,
    get view() { return doc.view(er.id); },
    geometry: () => ({ a: [-2000, -3000], b: [22000, -3000], d: [1, 0], look: [0, 1], L: 24000 }),
    toScreen: ([u, z]) => [u * 0.1, 800 - z * 0.1], toModel: (sx, sy) => [sx / 0.1, (800 - sy) / 0.1],
    hitTest: () => [], snap(sx, sy) { return { p: this.toModel(sx, sy), kind: null }; }, schedule() {},
  };
  app.ui.activeView = elev;
  const z0 = doc.elev(L1.id), z1 = doc.elev(L2.id);
  app.ui.setSelection([lone]);
  const top = grip(lone, elev, (gp) => gp.shape === 'tri' && gp.dir[1] === 1);
  ok(top && near(top.p, [15000, z1]), `the wall seen side on has a top grip in the middle of its top ${fmt(top?.p)}`);
  drag(top.p, [15000, z1 + 500], {}, elev);
  ok(app.regen.get(lone).z1 === z1 + 500 && doc.el(lone).topOffset === 500,
    `dragging it up 500 raises the wall's top by 500 (top offset ${doc.el(lone).topOffset})`);
  drag([15000, z0], [15000, z1 + 1000], {}, elev);
  ok(/base must stay below the top/.test(lastToast()) && app.regen.get(lone).z0 === z0, 'its base dragged above its top is refused, and said why');
  drag([15000, z0], [15000, z0 + 300], {}, elev);
  ok(app.regen.get(lone).z0 === z0 + 300 && doc.el(lone).baseOffset === 300, 'its base dragged up 300 raises the base');
  drag([18000, (z0 + 300 + z1 + 500) / 2], [19000, (z0 + 300 + z1 + 500) / 2], {}, elev);
  ok(ends(lone, [10000, 0], [17000, 0]), `the grip at its end, dragged along the view, makes it longer (${show(lone)})`);
  const dims = typeInDim(0, 2500, elev);
  ok(/^H /.test(dims[0]?.label) && app.regen.get(lone).z1 - app.regen.get(lone).z0 === 2500,
    `its height typed as 2500 in its temporary dimension (${dims[0]?.label})`);

  app.ui.setSelection([L2.id]);
  const lv = grip(L2.id, elev, () => true);
  drag(lv.p, [lv.p[0], z1 + 200], {}, elev);
  ok(doc.el(L2.id).elevation === z1 + 200, `dragging storey 2's level grip moves it up 200 (${doc.el(L2.id).elevation})`);
  typeInDim(0, 3500, elev);
  ok(doc.el(L2.id).elevation === z0 + 3500, `its height above storey 1 typed as 3500 (${doc.el(L2.id).elevation})`);
  doc.undo(); doc.undo();
  ok(doc.el(L2.id).elevation === z1, 'Undo puts the storey back');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
