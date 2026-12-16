// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tools that follow the point under the pointer (Dimension, Edit Wall Outline, Edit Facade Grid)
// keep that point in a field of their own: a tool's cursor is the CSS cursor the views show over
// themselves, and stays one while the pointer moves. A dimension is not placed before the pointer
// has given it a place.
//   node tests/tool_cursor.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { DimTool } = await import('../plugins/annotate-dimensions/tools.js');
const { ProfileTool } = await import('../plugins/arch-walls/profile.js');
const { FacadeGridTool } = await import('../plugins/arch-curtain-walls/facadeGrid.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'tcur01', user: 'Tester' });
app.doc = doc;
app.regen = new Regen(doc);
doc.bus.on('change', (evt) => app.regen.invalidate(evt.changes));
const [L1, L2] = doc.levels();
const types = doc.typesOf('wall');
let wall, cw;
doc.run('Walls', () => {
  wall = doc.addEl({ cat: 'wall', typeId: types.find((t) => !t.curtain).id, a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
  cw = doc.addEl({ cat: 'wall', typeId: types.find((t) => t.curtain).id, a: [0, 4000], b: [6000, 4000], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id;
});
app.ui = {
  toast() {}, setPrompt() {}, refreshOptions() {}, refreshRibbon() {}, controllers: new Map(),
  setSelection(ids) { app.selection = new Set(ids); }, setTool(t) { app.tool?.finish?.(); app.tool = t; t?.start?.(); }, activeView: null,
};
app.scene3d = { clearPreview() {} };
// an elevation looking at both walls (y = -3000, looking north): u = x, screen 0.1 px per mm; nothing in it to pick
const sec = {
  id: 'elev', kind: 'section', k: 0.1, view: null, geometry: () => ({ a: [0, -3000], d: [1, 0], look: [0, 1] }),
  toScreen: ([u, z]) => [u * 0.1, 800 - z * 0.1], toModel: (sx, sy) => [sx / 0.1, (800 - sy) / 0.1], schedule() {},
  hitTest: () => [], snap: () => ({}),
};
const at = (u, z) => ({ button: 0, sx: u * 0.1, sy: 800 - z * 0.1, p: [u, z], raw: [u, z] });
app.ui.activeView = sec;
// what a view shows over itself while a tool runs (src/views/canvasView.js)
const css = (tool) => tool.cursor || 'default';

// Dimension: two references picked, Enter places the dimension where the pointer is
const dim = new DimTool();
app.ui.setTool(dim);
dim.refs = [{ p: [0, 1000] }, { p: [3000, 1000] }];
dim.D = [0, 1];
const n0 = doc.byCat('dim').length;
const early = dim.onKey({ key: 'Enter' });
ok(!early && doc.byCat('dim').length === n0, 'Dimension: Enter before the pointer has moved places nothing');
dim.onMove(at(1500, 2500), sec);
ok(css(dim) === 'crosshair', `Dimension: the view shows a crosshair while the pointer moves (${css(dim)})`);
dim.onKey({ key: 'Enter' });
const placed = doc.byCat('dim').at(-1);
ok(doc.byCat('dim').length === n0 + 1 && String(placed?.off) === '1500,2500', `Dimension: Enter then places it where the pointer is (${placed?.off})`);

// Edit Wall Outline: the pointer's point along the wall shows in the prompt; the view's cursor stays a cursor
const prof = new ProfileTool(wall);
app.ui.setTool(prof);
prof.onMove(at(2000, 1500), sec);
ok(css(prof) === 'crosshair', `Edit Wall Outline: the view shows a crosshair while the pointer moves (${css(prof)})`);
prof.setMode('line');
prof.onDown(at(1000, 1000), sec);
prof.onMove(at(2000, 1000), sec);
prof.onDown(at(2000, 1000), sec);
ok(prof.draft?.length === 2 && prof.draft[1].join() === '2000,1000' && css(prof) === 'crosshair', 'Edit Wall Outline: a line drawn follows the pointer');
app.ui.setTool(null);

// Edit Facade Grid: a vertical line added where the pointer is
const grid = new FacadeGridTool(cw, 'addV');
ok(css(grid) === 'crosshair', `Edit Facade Grid: the view shows a crosshair from the start (${css(grid)})`);
app.ui.setTool(grid);
grid.onMove(at(2500, 1500), sec);
ok(css(grid) === 'crosshair', `Edit Facade Grid: and while the pointer moves (${css(grid)})`);
app.ui.setTool(null);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
