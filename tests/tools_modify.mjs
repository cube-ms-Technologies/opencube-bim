// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Modify tools (src/tools/modify.js) driven as a user drives them in a plan, click by click,
// with what they do to the model checked: Move by two points, by a typed distance and kept
// horizontal; Move in an elevation raises what it moves; Copy, once and many times; Rotate by two
// rays, by a typed angle, as a copy and about a centre placed; Mirror about a line drawn or a line
// picked; Array of N evenly spaced, to the next or to the last member; Align of a wall's face to a
// reference line; Join Corner, Trim or Extend, Split (a door past the split moves to the new wall),
// Offset to the side pointed at; Match Type; Paste where the user clicks, on this storey or another.
// Escape forgets a point clicked and keeps the tool; Undo puts the model back; pinned elements stay.
//   node tests/tools_modify.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildPlan } = await import('../src/views/display.js');
const { CanvasView } = await import('../src/views/canvasView.js');
const { settleEdit } = await import('../src/model/settle.js');
const {
  MoveTool, RotateTool, MirrorTool, ArrayTool, AlignTool, TrimTool, SplitTool, OffsetTool, MatchTypeTool, PasteTool,
} = await import('../src/tools/modify.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (p, q, tol = 0.5) => !!p && Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;
const fmt = (p) => (p ? `(${p.map((x) => Math.round(x)).join(', ')})` : 'none');

// what the tools ask of the shell: the selection, the prompt, messages, and setting the tool
const toasts = [];
const lastToast = () => toasts.at(-1) || '';
app.ui = {
  activeView: null, controllers: new Map(), prompt: '',
  toast(m) { toasts.push(m); }, setPrompt(t) { this.prompt = t; }, refreshOptions() {}, refreshRibbon() {},
  setSelection(ids) { app.selection = new Set(ids); },
  addToSelection(ids) { for (const id of ids) app.selection.add(id); },
  removeFromSelection(ids) { for (const id of ids) app.selection.delete(id); },
  setTool(t) { app.tool?.finish?.(); app.tool = t; t?.start?.(); },
};
const run = (tool) => { app.ui.setTool(tool); return tool; };

// A project of two storeys, and a plan of a storey as the tools see it: 0.1 px a mm, model (0, 0) at the
// screen point (600, 450); what it draws is the plan's own display list, and it finds what is under the
// pointer as a plan does (the canvas view's hit test over that list).
let doc, L1, L2, plan, version = 0;
const K = 0.1;
function planOf(level) {
  const rec = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.levelId === level.id && (v.sub || 'floor') === 'floor');
  let drawn = null;
  return {
    id: rec.id, kind: 'plan', k: K, dpr: 1, cursor: null, snapInfo: null, hover: null,
    get view() { return doc.view(rec.id); },
    toScreen: (p) => [600 + p[0] * K, 450 - p[1] * K],
    toModel: (sx, sy) => [(sx - 600) / K, (450 - sy) / K],
    displayList() { if (drawn?.v !== version) drawn = { v: version, dl: buildPlan(doc, app.regen, this.view) }; return drawn.dl; },
    hitTest: CanvasView.prototype.hitTest,
    snap(sx, sy) { return { p: this.toModel(sx, sy), kind: null }; },
    schedule() {},
  };
}
function fresh(tag) {
  doc = newProject({ clientId: `tmod${tag}`, user: 'Tester' });
  app.doc = doc;
  app.regen = new Regen(doc);
  doc.bus.on('change', (evt) => { app.regen.invalidate(evt.changes); version++; });
  doc.settle = (tx) => settleEdit(doc, app.regen, tx); // what follows an edit, as the shell attaches it
  [L1, L2] = doc.levels();
  plan = planOf(L1);
  app.ui.activeView = plan;
  app.selection = new Set();
  app.tool = null;
  app.toolMemory = {};
}
// a pointer at a model point of the active view: a click, and a move (the view keeps the point under the pointer)
const at = (x, y, mods = {}) => {
  const [sx, sy] = app.ui.activeView.toScreen([x, y]);
  return { button: 0, sx, sy, p: [x, y], raw: [x, y], ...mods };
};
const click = (tool, x, y, mods) => tool.onDown(at(x, y, mods), app.ui.activeView);
const point = (tool, x, y) => { const e = at(x, y); app.ui.activeView.cursor = e.p; tool.onMove(e, app.ui.activeView); };
const option = (tool, label) => tool.options().find((o) => o.label === label);

const made = (cat, fields) => { let id; doc.run('Add', () => { id = doc.addEl({ cat, ...fields }).id; }); return id; };
const wall = (a, b, typeId = 'wt-gen200') => made('wall', { typeId, a, b, baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' });
const at2 = (id, a, b, tol) => near(doc.el(id)?.a, a, tol) && near(doc.el(id)?.b, b, tol);
const show = (id) => (doc.el(id) ? `${fmt(doc.el(id).a)} to ${fmt(doc.el(id).b)}` : 'gone');
const others = (cat, ...not) => doc.byCat(cat).filter((e) => !not.includes(e.id));

// ------------------------------------------------------------------ Move
{
  fresh('01');
  const w = wall([0, 0], [6000, 0]);
  app.ui.setSelection([w]);
  const mv = run(new MoveTool());
  ok(app.tool === mv && mv.ids?.join() === w && !mv.base, 'Move starts on the selected wall and asks for the start point');
  click(mv, 1000, 1000);
  point(mv, 2000, 1500);
  ok(String(mv.preview3d()?.delta) === '1000,500', `Move: while the pointer moves, the wall is shown moved by where it points (${mv.preview3d()?.delta})`);
  click(mv, 3000, 2500);
  ok(at2(w, [2000, 1500], [8000, 1500]) && app.tool === null,
    `Move: the wall moves from the start point to the end point clicked, and the tool ends (${show(w)})`);
  doc.undo();
  ok(at2(w, [0, 0], [6000, 0]), 'Undo puts the moved wall back');

  // a distance typed: along where the pointer points from the start point
  app.ui.setSelection([w]);
  const typed = run(new MoveTool());
  click(typed, 0, 0);
  point(typed, 700, 0);
  typed.onLength(2500);
  ok(at2(w, [2500, 0], [8500, 0]), `Move: a distance typed (2500) moves the wall that far toward the pointer (${show(w)})`);
  doc.undo();

  // Constrain: kept horizontal or vertical, whichever the pointer is nearer
  app.ui.setSelection([w]);
  const con = run(new MoveTool());
  option(con, 'Constrain').onChange(true);
  click(con, 0, 0);
  click(con, 3000, 400);
  ok(at2(w, [3000, 0], [9000, 0]), `Move with Constrain: a click 3000 across and 400 up moves the wall 3000 across only (${show(w)})`);
  doc.undo();

  // Escape forgets the start point and keeps the tool; a second Escape lets it end
  app.ui.setSelection([w]);
  const esc = run(new MoveTool());
  click(esc, 500, 500);
  const reset = esc.escape();
  ok(reset && esc.base === null && app.tool === esc && /start point/.test(app.ui.prompt),
    'Move: Escape after the start point forgets it, and the tool asks for it again');
  ok(esc.escape() === false && at2(w, [0, 0], [6000, 0]), 'a second Escape ends the tool (it says so), and the wall has not moved');
  app.ui.setTool(null);

  // nothing selected: the user picks, then presses Enter
  app.ui.setSelection([]);
  const pick = run(new MoveTool());
  ok(pick.picking && !pick.wantsSnap() && /select elements/.test(app.ui.prompt),
    'Move with nothing selected asks for elements to be picked first (no snapping while picking)');
  ok(pick.onKey({ key: 'Enter' }) === true && pick.picking, 'Enter with nothing picked keeps on picking');
  click(pick, 3000, 0);
  click(pick, 3000, 0, { shift: true });
  ok(!app.selection.has(w), 'a click on the wall picks it, and a Shift+click takes it off again');
  click(pick, 3000, 0);
  pick.onKey({ key: 'Enter' });
  ok(!pick.picking && pick.ids?.join() === w && pick.wantsSnap(), 'picked, then Enter: Move goes on with the wall, snapping again');
  click(pick, 0, 0);
  click(pick, 0, 1000);
  ok(at2(w, [0, 1000], [6000, 1000]), `the picked wall is moved by the next two clicks (${show(w)})`);
  doc.undo();

  // pinned: left where it is, and the user is told
  const w2 = wall([0, 4000], [6000, 4000]);
  doc.run('Pin', () => doc.setEl(w, { pinned: true }));
  app.ui.setSelection([w]);
  run(new MoveTool());
  ok(app.tool === null && /pinned/.test(lastToast()), `Move with only a pinned wall selected says it is pinned and ends ("${lastToast()}")`);
  app.ui.setSelection([w, w2]);
  const part = run(new MoveTool());
  ok(part.ids?.join() === w2 && /Pinned elements were left out/.test(lastToast()),
    'with a pinned wall and another selected, Move takes the other and says the pinned one was left out');
  click(part, 0, 0);
  click(part, 1000, 0);
  ok(at2(w, [0, 0], [6000, 0]) && at2(w2, [1000, 4000], [7000, 4000]), 'the pinned wall stays; the other moves');
}

// ------------------------------------------------------------------ Move in an elevation
{
  fresh('02');
  const w = wall([0, 0], [6000, 0]);
  // an elevation looking north at the wall: u is x, up is z (0.1 px a mm)
  const rec = [...doc.c.views.values()].find((v) => v.kind === 'section');
  const elev = {
    id: rec.id, kind: 'section', k: 0.1, cursor: null, snapInfo: null,
    get view() { return doc.view(rec.id); },
    geometry: () => ({ a: [0, -3000], d: [1, 0], look: [0, 1], L: 20000 }),
    toScreen: ([u, z]) => [u * 0.1, 800 - z * 0.1], toModel: (sx, sy) => [sx / 0.1, (800 - sy) / 0.1],
    hitTest: () => [], snap: (sx, sy) => ({ p: [sx / 0.1, (800 - sy) / 0.1] }), schedule() {},
  };
  app.ui.activeView = elev;
  app.ui.setSelection([w]);
  const mv = run(new MoveTool());
  ok(app.tool === mv, 'Move works in an elevation');
  click(mv, 1000, 0);
  click(mv, 2500, 500);
  const e = doc.el(w);
  ok(at2(w, [1500, 0], [7500, 0]) && e.baseOffset === 500 && e.topOffset === 500,
    `Move in an elevation: across moves the wall along the view, up raises it (${show(w)}, base ${e.baseOffset}, top ${e.topOffset})`);
  doc.undo();
  app.ui.setSelection([w]);
  run(new RotateTool());
  ok(app.tool === null && /plan views/.test(lastToast()) && at2(w, [0, 0], [6000, 0]),
    `Rotate does not start in an elevation and says where it works ("${lastToast()}")`);
}

// ------------------------------------------------------------------ Copy
{
  fresh('03');
  const w = wall([0, 0], [6000, 0]);
  app.ui.setSelection([w]);
  const cp = run(new MoveTool(true));
  click(cp, 0, 0);
  click(cp, 0, 3000);
  const [c] = others('wall', w);
  ok(doc.byCat('wall').length === 2 && at2(w, [0, 0], [6000, 0]) && c && at2(c.id, [0, 3000], [6000, 3000]),
    `Copy: a new wall 3000 up, the original where it was (${c ? show(c.id) : 'no copy'})`);
  ok([...app.selection].join() === c?.id && app.tool === null, 'the copy is selected and the tool ends');
  doc.undo();
  ok(doc.byCat('wall').length === 1, 'Undo takes the copy away');

  app.ui.setSelection([w]);
  const many = run(new MoveTool(true));
  option(many, 'Multiple').onChange(true);
  click(many, 0, 0);
  click(many, 0, 2000);
  click(many, 0, 4000);
  const ys = others('wall', w).map((x) => x.a[1]).sort((p, q) => p - q);
  ok(ys.join() === '2000,4000' && app.tool === many,
    `Copy with Multiple: each click makes another copy from the same start point, and the tool goes on (${ys})`);
  app.ui.setTool(null);
}

// ------------------------------------------------------------------ Rotate
{
  fresh('04');
  const w = wall([0, 0], [6000, 0]);
  app.ui.setSelection([w]);
  const ro = run(new RotateTool());
  ok(near(ro.center, [3000, 0]), `Rotate: the centre of rotation starts at the middle of the selection ${fmt(ro.center)}`);
  click(ro, 4500, 0);
  click(ro, 3000, 1500);
  ok(at2(w, [3000, -3000], [3000, 3000], 1) && app.tool === null,
    `Rotate by two rays, east then north: the wall turns 90 degrees about its middle (${show(w)})`);
  doc.undo();
  ok(at2(w, [0, 0], [6000, 0]), 'Undo turns it back');

  // an angle typed in Tool Options
  app.ui.setSelection([w]);
  const typed = run(new RotateTool());
  option(typed, 'Angle:').onChange('45');
  const s = 3000 * Math.SQRT1_2;
  ok(at2(w, [3000 - s, -s], [3000 + s, s], 1), `Rotate with 45 typed in Tool Options turns the wall 45 degrees counter-clockwise (${show(w)})`);
  doc.undo();

  // as a copy: the original stays
  app.ui.setSelection([w]);
  const cp = run(new RotateTool());
  option(cp, 'Copy').onChange(true);
  option(cp, 'Angle:').onChange('90');
  const [c] = others('wall', w);
  ok(at2(w, [0, 0], [6000, 0]) && c && at2(c.id, [3000, -3000], [3000, 3000], 1),
    `Rotate with Copy: a turned copy, the original as it was (${c ? show(c.id) : 'no copy'})`);
  doc.undo();

  // a centre placed by the user
  app.ui.setSelection([w]);
  const pc = run(new RotateTool());
  option(pc, 'Place center').onClick();
  click(pc, 0, 0);
  ok(near(pc.center, [0, 0]) && app.tool === pc, 'Place center: the next click is the new centre');
  click(pc, 1000, 0);
  click(pc, 0, 1000);
  ok(at2(w, [0, 0], [0, 6000], 1), `the wall turns about the centre placed, at its end (${show(w)})`);
  doc.undo();

  // Escape forgets the start ray
  app.ui.setSelection([w]);
  const esc = run(new RotateTool());
  click(esc, 4500, 0);
  ok(esc.escape() === true && esc.r0 === null && app.tool === esc && esc.escape() === false,
    'Rotate: Escape after the start ray forgets it; a second Escape ends the tool');
  ok(at2(w, [0, 0], [6000, 0]), 'and the wall has not turned');
  app.ui.setTool(null);
}

// ------------------------------------------------------------------ Mirror
{
  fresh('05');
  const w = wall([0, 0], [6000, 0]);
  const ref = made('refplane', { a: [-1000, 2000], b: [8000, 2000] });
  // by a line drawn: a copy, by default
  app.ui.setSelection([w]);
  const md = run(new MirrorTool(true));
  click(md, 0, 2000);
  click(md, 1000, 2000);
  const [c] = others('wall', w);
  ok(at2(w, [0, 0], [6000, 0]) && c && at2(c.id, [6000, 4000], [0, 4000]) && [...app.selection].join() === c.id && app.tool === null,
    `Mirror by Line: a copy mirrored about the line drawn (y 2000), selected, the original kept (${c ? show(c.id) : 'no copy'})`);
  doc.undo();

  // Copy off: the wall itself is mirrored
  app.ui.setSelection([w]);
  const mv = run(new MirrorTool(true));
  option(mv, 'Copy').onChange(false);
  click(mv, 0, -1000);
  click(mv, 1000, -1000);
  ok(doc.byCat('wall').length === 1 && at2(w, [6000, -2000], [0, -2000]), `Mirror by Line with Copy off moves the wall to its mirror image (${show(w)})`);
  doc.undo();

  // by an edge picked: the reference line under the pointer is the axis
  app.ui.setSelection([w]);
  const mp = run(new MirrorTool(false));
  ok(!mp.wantsSnap(), 'Mirror by Edge does not snap (it picks a line)');
  point(mp, 3000, 2000);
  ok(near(mp.axis?.[0], [-1000, 2000]) && near(mp.axis?.[1], [8000, 2000]),
    `the reference line under the pointer is shown as the axis ${fmt(mp.axis?.[0])} to ${fmt(mp.axis?.[1])}`);
  click(mp, 3000, 1000);
  ok(app.tool === mp && doc.byCat('wall').length === 1, 'a click where there is no line does nothing; the tool waits');
  click(mp, 3000, 2000);
  const [c2] = others('wall', w);
  ok(c2 && at2(c2.id, [6000, 4000], [0, 4000]) && doc.el(ref), `a click on it mirrors a copy of the wall about it (${c2 ? show(c2.id) : 'no copy'})`);
  doc.undo();

  // a wall picked as the axis: its location line
  const v = wall([8000, -2000], [8000, 3000]);
  app.ui.setSelection([w]);
  const mw = run(new MirrorTool(false));
  click(mw, 8000, 1000);
  const [c3] = others('wall', w, v);
  ok(c3 && at2(c3.id, [10000, 0], [16000, 0]),
    `Mirror by Edge about a wall: the copy is mirrored about the wall's location line, its ends swapped (${c3 ? show(c3.id) : 'no copy'})`);
}

// ------------------------------------------------------------------ Array
{
  fresh('06');
  const w = wall([0, 0], [6000, 0]);
  const ys = () => doc.byCat('wall').map((x) => Math.round(x.a[1])).sort((p, q) => p - q).join();
  app.ui.setSelection([w]);
  const ar = run(new ArrayTool());
  option(ar, 'Number:').onChange(4);
  click(ar, 0, 0);
  click(ar, 0, 1500);
  ok(ys() === '0,1500,3000,4500' && app.selection.size === 3 && app.tool === null,
    `Array of 4, the second click the next member: four walls 1500 apart, the three new ones selected (${ys()})`);
  doc.undo();
  ok(ys() === '0', 'Undo takes the whole array away in one step');

  app.ui.setSelection([w]);
  const last = run(new ArrayTool());
  option(last, 'Number:').onChange(5);
  option(last, 'Second click:').onChange('last');
  click(last, 0, 0);
  click(last, 0, 6000);
  ok(ys() === '0,1500,3000,4500,6000', `Array of 5, the second click the last member: the members spread evenly to it (${ys()})`);
  doc.undo();

  app.ui.setSelection([w]);
  const typed = run(new ArrayTool());
  click(typed, 0, 0);
  point(typed, 0, 300);
  typed.onLength(2000);
  ok(ys() === '0,2000,4000', `Array with a distance typed (2000) toward the pointer: three members (the default) 2000 apart (${ys()})`);
  doc.undo();

  const few = new ArrayTool();
  option(few, 'Number:').onChange(1);
  ok(few.count === 2, `Array takes no fewer than 2 members (${few.count})`);
}

// ------------------------------------------------------------------ Align
{
  fresh('07');
  const a = wall([0, 0], [6000, 0]);
  made('refplane', { a: [-1000, 5000], b: [8000, 5000] });
  const b = wall([0, 3000], [6000, 3000]);
  const v = wall([10000, 0], [10000, 6000]);
  const T = app.regen.get(b).T;
  const al = run(new AlignTool());
  ok(!al.wantsSnap() && al.cursor === 'pointer', 'Align picks lines: no snapping, a pointer cursor');
  point(al, 3000, 5000);
  ok(al.cand && near(al.cand.a, [-1000, 5000]), 'the reference line under the pointer is offered');
  click(al, 3000, 5000);
  click(al, 3000, 3000 + T / 2 - 5);
  ok(at2(b, [0, 5000 - T / 2], [6000, 5000 - T / 2]) && app.tool === al && /Aligned/.test(app.ui.prompt),
    `Align: the face of the wall clicked lines up with the reference line, and the tool goes on (${show(b)})`);
  click(al, 10000, 3000);
  ok(/parallel/.test(lastToast()) && at2(v, [10000, 0], [10000, 6000]), `a wall across the reference is not moved, and the user is told ("${lastToast()}")`);
  doc.run('Pin', () => doc.setEl(a, { pinned: true }));
  click(al, 3000, -T / 2 + 5);
  ok(/pinned/.test(lastToast()) && at2(a, [0, 0], [6000, 0]), 'a pinned wall is not aligned, and the user is told');
  ok(al.escape() === true && al.ref === null && al.escape() === false, 'Escape forgets the reference line; a second Escape ends the tool');
  doc.undo(); doc.undo();
  ok(at2(b, [0, 3000], [6000, 3000]), 'Undo puts the aligned wall back');
}

// ------------------------------------------------------------------ Join Corner, Trim or Extend
{
  fresh('08');
  const h = wall([0, 0], [4000, 0]);
  const v = wall([5000, 1000], [5000, 5000]);
  const tr = run(new TrimTool());
  click(tr, 2000, 3000);
  ok(!tr.first, 'Join Corner: a click away from any wall picks nothing');
  click(tr, 2000, 0);
  ok(tr.first?.id === h && /second wall/.test(app.ui.prompt), 'the first wall clicked is kept, and the tool asks for the second');
  click(tr, 2000, 0);
  ok(tr.first?.id === h, 'the same wall again is not the second');
  click(tr, 5000, 3000);
  ok(at2(h, [0, 0], [5000, 0]) && at2(v, [5000, 0], [5000, 5000]) && !tr.first,
    `Join Corner: both walls reach their corner, and the tool waits for the next pair (${show(h)}; ${show(v)})`);
  const p = wall([0, 2000], [4000, 2000]);
  click(tr, 2000, 0);
  click(tr, 2000, 2000);
  ok(/parallel/.test(lastToast()) && at2(p, [0, 2000], [4000, 2000]) && at2(h, [0, 0], [5000, 0]), 'parallel walls are left as they are, and the user is told');
  click(tr, 2000, 0);
  ok(tr.escape() === true && !tr.first && tr.escape() === false, 'Escape forgets the first wall; a second Escape ends the tool');
  app.ui.setTool(null);

  fresh('09');
  const bnd = wall([5000, -2000], [5000, 6000]);
  const short = wall([0, 0], [4000, 0]);
  const long = wall([0, 3000], [7000, 3000]);
  const te = run(new TrimTool(true));
  click(te, 5000, 1500);
  ok(te.first?.id === bnd, 'Trim or Extend: the first click is the boundary');
  click(te, 2000, 0);
  ok(at2(short, [0, 0], [5000, 0]), `a wall short of the boundary is extended to it (${show(short)})`);
  click(te, 2000, 3000);
  ok(at2(long, [0, 3000], [5000, 3000]) && te.first?.id === bnd,
    `a wall across it is trimmed, keeping the part clicked; the boundary stays for the next (${show(long)})`);
  doc.undo();
  ok(at2(long, [0, 3000], [7000, 3000]), 'Undo gives the trimmed wall its length back');
}

// ------------------------------------------------------------------ Split
{
  fresh('10');
  const w = wall([0, 0], [6000, 0]);
  const door = made('door', { typeId: doc.defaultType('door').id, hostId: w, t: 4500 });
  const sp = run(new SplitTool());
  click(sp, 2000, 0);
  const [n] = others('wall', w);
  ok(at2(w, [0, 0], [2000, 0]) && n && at2(n.id, [2000, 0], [6000, 0]),
    `Split: the wall is two walls, meeting where it was clicked (${show(w)}; ${n ? show(n.id) : 'none'})`);
  ok(doc.el(door).hostId === n?.id && doc.el(door).t === 2500, `the door past the split is in the new wall, where it was (t ${doc.el(door).t})`);
  click(sp, 10, 0);
  ok(/away from the ends/.test(lastToast()) && doc.byCat('wall').length === 2, 'a click at the end of a wall splits nothing, and the user is told');
  click(sp, 3000, 3000);
  ok(doc.byCat('wall').length === 2 && app.tool === sp, 'a click where there is no wall does nothing; the tool goes on');
  doc.undo();
  ok(doc.byCat('wall').length === 1 && at2(w, [0, 0], [6000, 0]) && doc.el(door).hostId === w && doc.el(door).t === 4500,
    'Undo makes it one wall again, with the door in it');
}

// ------------------------------------------------------------------ Offset
{
  fresh('11');
  const w = wall([0, 0], [6000, 0]);
  const of = run(new OffsetTool());
  ok(of.dist === 1000 && of.copy, 'Offset starts at 1000 mm, as a copy');
  point(of, 3000, 50);
  ok(of.cand?.id === w, 'the wall under the pointer is the one offered');
  click(of, 3000, 50);
  const [up] = others('wall', w);
  ok(up && at2(up.id, [0, 1000], [6000, 1000]) && [...app.selection].join() === up.id && at2(w, [0, 0], [6000, 0]),
    `Offset: a click above the wall's line makes a copy 1000 above it, selected (${up ? show(up.id) : 'no copy'})`);
  click(of, 3000, -50);
  const down = others('wall', w, up?.id)[0];
  ok(down && at2(down.id, [0, -1000], [6000, -1000]), `a click below it: a copy 1000 below (${down ? show(down.id) : 'no copy'})`);
  option(of, 'Offset:').onChange(2500);
  option(of, 'Copy').onChange(false);
  click(of, 3000, 50);
  ok(at2(w, [0, 2500], [6000, 2500]) && doc.byCat('wall').length === 3,
    `with Copy off and 2500 set, the wall itself moves 2500 to the side clicked (${show(w)})`);
  click(of, 3000, -3000);
  ok(doc.byCat('wall').length === 3 && at2(w, [0, 2500], [6000, 2500]), 'a click where there is no wall does nothing');
  ok(new OffsetTool().dist === 2500, 'the distance set is remembered for the next Offset');
}

// ------------------------------------------------------------------ Match Type
{
  fresh('12');
  const a = wall([0, 0], [6000, 0], 'wt-gen200');
  const b = wall([0, 3000], [6000, 3000], 'wt-gen100');
  const f = made('floor', { typeId: doc.defaultType('floor').id, levelId: L1.id, offset: 0, boundary: [[10000, 0], [14000, 0], [14000, 3000], [10000, 3000]] });
  const mt = run(new MatchTypeTool());
  point(mt, 3000, 0);
  ok(plan.hover === a, 'Match Type highlights the element under the pointer');
  click(mt, 3000, 8000);
  ok(!mt.src, 'a click on nothing picks nothing');
  click(mt, 3000, 0);
  ok(mt.src?.id === a && /Generic - 200mm/.test(app.ui.prompt), `the first click picks the type to copy (${app.ui.prompt})`);
  click(mt, 3000, 3000);
  ok(doc.el(b).typeId === 'wt-gen200', `the next wall clicked takes that type (${doc.el(b).typeId})`);
  const ft = doc.el(f).typeId;
  click(mt, 10000, 1500);
  ok(/same layer/.test(lastToast()) && doc.el(f).typeId === ft, 'a slab clicked keeps its type, and the user is told it must be a wall');
  ok(mt.escape() === true && !mt.src && mt.escape() === false, 'Escape forgets the type picked; a second Escape ends the tool');
  doc.undo();
  ok(doc.el(b).typeId === 'wt-gen100', 'Undo gives the wall its own type back');
}

// ------------------------------------------------------------------ Paste
{
  fresh('13');
  const w = wall([0, 0], [6000, 0]);
  const door = made('door', { typeId: doc.defaultType('door').id, hostId: w, t: 4500 });
  // what Copy to Clipboard keeps (src/ui/commands.js): the elements, the corner of their box, their storey
  const bb = app.regen.get(w).bbox;
  const clip = { els: [w, door].map((id) => structuredClone(doc.el(id))), ref: [bb.minX, bb.minY], levelId: L1.id };
  const pt = run(new PasteTool(clip));
  click(pt, 10000, 10000 + bb.minY);
  const [nw] = others('wall', w);
  const [nd] = others('door', door);
  ok(nw && at2(nw.id, [10000, 10000], [16000, 10000]) && nw.baseLevel === L1.id,
    `Paste: the wall is pasted where the copied group's corner is clicked (${nw ? show(nw.id) : 'none'})`);
  ok(nd && nd.hostId === nw?.id && nd.t === 4500 && app.selection.size === 2 && app.tool === null,
    'the door copied with it is in the pasted wall; both are selected and the tool ends');
  doc.undo();
  ok(doc.byCat('wall').length === 1 && doc.byCat('door').length === 1, 'Undo takes the pasted wall and door away');

  // into the plan of the storey above
  app.ui.activeView = planOf(L2);
  const up = run(new PasteTool(clip));
  click(up, 0, bb.minY);
  const [w2] = others('wall', w);
  ok(w2 && at2(w2.id, [0, 0], [6000, 0]) && w2.baseLevel === L2.id && w2.topLevel === (doc.levelAbove(L2.id)?.id || null),
    `Paste in the plan of storey 2: the wall is on storey 2, up to the storey above it (${w2?.baseLevel === L2.id ? 'storey 2' : w2?.baseLevel})`);

  // not in an elevation
  app.ui.activeView = { kind: 'section', id: 'elev', schedule() {} };
  run(new PasteTool(clip));
  ok(app.tool === null && /plan view/.test(lastToast()), `Paste does not start outside a plan, and says so ("${lastToast()}")`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
