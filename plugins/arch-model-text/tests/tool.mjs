// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The 3D Text tool in a plan, a section and a 3D view: node plugins/arch-model-text/tests/tool.mjs
//   - it loads the 3D Text types into a project that has none, and remembers its settings for the next time
//   - in a plan, Horizontal text lies at the point clicked, turned as set (Space turns it 90°); Vertical text
//     stands on the face of the wall clicked, facing out from it, or where it was clicked when there is no wall
//   - the words are asked for where the click was, and nothing is placed for none
//   - in a section, it goes on the face picked, or stands on the section plane facing the viewer
//   - in a 3D view, upright on a wall's face, flat on a floor's, and not on a face seen from below
import '../../../tests/harness.mjs';

const THREE = await import('three');
const { app } = await import('../../../src/plugin.js');
const { Regen } = await import('../../../src/plugin/geometry.js');
const { newProject } = await import('../../../src/plugin/model.js');
const { MODEL_TEXT_TYPES } = await import('../catalog.js');
const { ModelTextTool } = await import('../tools.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

const doc = newProject({ clientId: 'mttool1', user: 'Tester' });
const regen = new Regen(doc);
const toasts = [];
let prompt = '', words = 'Lobby', asked = null;
app.doc = doc; app.regen = regen; app.toolMemory = {};
app.ui = {
  toast: (m, k) => toasts.push([m, k]), toolType: () => null, setPrompt: (t) => { prompt = t; }, setTool() {}, refreshOptions() {}, activeView: null,
  inlineEdit: (sx, sy, now, done) => { asked = [sx, sy, now]; done(words); },
};
const [L1, L2] = doc.levels();
// a project with no 3D Text types: the tool loads them
doc.run('No 3D Text', () => { for (const t of doc.typesOf('modeltext')) doc.remove('types', t.id); doc.patch('meta', 'settings', { defaults: { ...doc.settings.defaults, modeltext: undefined } }); });
let wall;
doc.run('Wall', () => { wall = doc.addEl({ cat: 'wall', typeId: doc.typesOf('wall').find((t) => !t.curtain).id, a: [0, 0], b: [6000, 0], baseLevel: L1.id, baseOffset: 0, topLevel: L2.id, topOffset: 0, loc: 'center' }).id; });
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
let under = [];
const v = {
  kind: 'plan', id: plan.id, view: doc.view(plan.id), k: 0.1, cursor: [0, 0],
  hitTest: (_sx, _sy, o = {}) => under.map((id) => ({ id, cat: doc.el(id)?.cat })).filter((it) => !o.filter || o.filter(it)),
};
app.ui.activeView = v;
const texts = () => doc.byCat('modeltext');
const last = () => texts().at(-1);

// ---- the types, the prompt and what it remembers
const t = new ModelTextTool();
t.redraw = () => {};
ok(t.orient === 'flat' && t.depth === 50 && t.align === 'left' && t.offsetUp === 2400, 'it starts Horizontal, 50 deep, aligned left, upright text 2400 above the storey');
t.start();
ok(MODEL_TEXT_TYPES.every((x) => doc.type(x.id)) && doc.settings.defaults.modeltext === MODEL_TEXT_TYPES[0].id && /Space turns/.test(prompt),
  `started in a project with no 3D Text types, it loads them, and says what to click (${prompt})`);
const opts = t.options();
ok(opts.map((o) => o.label).join('|') === 'Working Plane:|Offset:|Depth:|Align:|Rotation (°):', `its options: ${opts.map((o) => o.label).join(' ')}`);
opts[2].onChange(80); opts[2].onChange(-5); opts[3].onChange('center'); opts[4].onChange(30); opts[4].onChange(Number.NaN); opts[1].onChange(150);
ok(t.depth === 80 && t.align === 'center' && t.rotDeg === 30 && t.offsetFlat === 150, 'depth (not one under zero), alignment, rotation (not one not a number) and offset are set from them');
const mem = app.toolMemory.modelText;
ok(mem.depth === 80 && mem.align === 'center' && mem.rotDeg === 30 && mem.offsetFlat === 150, 'and remembered');
const again = new ModelTextTool();
ok(again.depth === 80 && again.align === 'center' && again.rotDeg === 30 && again.offsetFlat === 150, 'so the next 3D Text tool starts with them');
let prevented = false;
ok(t.onKey({ key: ' ', preventDefault: () => { prevented = true; } }) === true && t.rotDeg === 120 && prevented && t.onKey({ key: 'x' }) === false, 'Space turns flat text 90°; other keys are not its');

// ---- a plan, Horizontal
t.onMove({ p: [1000, 2000], sx: 10, sy: 20 }, v);
const lines = [];
const g = { line: (a, b) => lines.push([a, b]), circle() {} };
t.drawOverlay(g, v);
ok(t.hov?.orient === 'flat' && t.hov.offset === 150 && near(t.hov.rot, (120 * Math.PI) / 180) && lines.length === 2, 'hovering previews flat text at the point, turned as set, with its reading direction');
t.onDown({ p: [1000, 2000], sx: 10, sy: 20, button: 0 }, v);
const flat = last();
ok(texts().length === 1 && flat.text === 'Lobby' && flat.orient === 'flat' && flat.p[0] === 1000 && flat.depth === 80 && flat.align === 'center' && flat.offset === 150 && flat.levelId === L1.id && asked?.[0] === 10,
  'a click asks for the words where it was, and places them flat at the point, as set');
words = '   ';
t.onDown({ p: [1000, 2000], sx: 10, sy: 20, button: 0 }, v);
t.onDown({ p: [1000, 2000], sx: 10, sy: 20, button: 2 }, v);
ok(texts().length === 1, 'no words, no text; and a right click asks for none');
words = 'Hall';

// ---- a plan, Vertical
t.options()[0].onChange('upright');
ok(t.orient === 'upright' && /wall face/.test(prompt) && !t.options().some((o) => o.label === 'Rotation (°):'), 'Vertical asks for a wall face, and has no rotation of its own');
ok(t.onKey({ key: ' ', preventDefault() {} }) === false, 'and Space does not turn it');
under = [wall];
t.onMove({ p: [3000, 900], sx: 0, sy: 0 }, v);
lines.length = 0;
t.drawOverlay(g, v);
const face = t.hov?.face;
ok(t.hov?.orient === 'upright' && face && near(face.N[1], 1) && lines.length === 4, 'over a wall it previews the text on the face on the side of the cursor, facing out from it');
t.onDown({ p: [3000, 900], sx: 0, sy: 0, button: 0 }, v);
const up = last();
ok(up.orient === 'upright' && up.offset === 2400 && up.p[1] > 0 && up.p[1] < 900 && near(Math.abs(up.rot), Math.PI), `and places it standing on that face, facing out from it (at ${up.p.map(Math.round)}, turned ${up.rot.toFixed(3)})`);
t.onDown({ p: [3000, -900], sx: 0, sy: 0, button: 0 }, v);
ok(last().p[1] < 0, 'the face on the other side when the cursor is there');
under = [];
t.onDown({ p: [9000, 9000], sx: 0, sy: 0, button: 0 }, v);
ok(last().orient === 'upright' && last().p[0] === 9000, 'with no wall under the cursor it stands where it was clicked');
ok(t.planPlace({ p: [0, 0] }, { ...v, view: { ...v.view, levelId: undefined } }) === null, 'a plan with no storey has nowhere to put it');
lines.length = 0;
t.drawOverlay(g, { ...v, cursor: null });
t.drawOverlay(g, { kind: 'section' });
ok(lines.length === 0, 'and no preview but in a plan, with the cursor in it');

// ---- a section
const n0 = texts().length;
const sec = {
  kind: 'section', view: { id: 'sec' }, geometry: () => ({ d: [1, 0], look: [0, 1] }),
  pick3d: () => null, world: (x, y) => [x, 4000, y],
};
t.onDown({ p: [2500, 3200], sx: 5, sy: 6, button: 0 }, sec);
const s1 = last();
ok(texts().length === n0 + 1 && s1.orient === 'upright' && s1.p[0] === 2500 && s1.p[1] === 4000 && near(s1.offset, 3200 - doc.elev(L2.id)) && s1.levelId === L2.id,
  'in a section, with nothing picked, it stands on the section plane where clicked, on the storey under that height');
ok(t.onDown({ p: [0, 0], sx: 0, sy: 0, button: 0 }, { ...sec, geometry: () => null }) === undefined && texts().length === n0 + 1, 'a section with no geometry yet places nothing');

// ---- picked faces (a section, then a 3D view)
const mesh = (id) => { const o = new THREE.Object3D(); o.userData.id = id; o.updateMatrixWorld(); return o; };
const hit = (x, y, z, n, id = wall) => ({ point: new THREE.Vector3(x / 1000, y / 1000, z / 1000), face: { normal: new THREE.Vector3(...n) }, object: mesh(id) });
t.onDown({ p: [0, 0], sx: 0, sy: 0, button: 0 }, { ...sec, pick3d: () => hit(1000, 100, 1500, [0, -1, 0]) });
const s2 = last();
ok(s2.orient === 'upright' && s2.p[0] === 1000 && near(s2.offset, 1500) && s2.levelId === L1.id, 'in a section, on a wall face picked it stands on that face, on the wall\'s storey');
const cam = new THREE.PerspectiveCamera();
cam.position.set(0, -10, 5); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
let picked = hit(2000, 0, 1200, [0, -1, 0]);
const v3 = { kind: '3d', view: { id: '3d' }, cam, pick: () => picked, project: (P) => [P[0] / 100, P[1] / 100, 0] };
t.on3dMove(0, 0, {}, v3);
const drawn = [];
const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => drawn.push([k, ...a])), set: (o, k, val) => { o[k] = val; return true; } });
t.draw3d(ctx, v3);
ok(t.hov3?.orient === 'upright' && drawn.some(([k, s]) => k === 'fillText' && s === 'Upright'), 'in a 3D view, hovering a wall marks its face as upright');
ok(t.on3dDown(0, 0, { button: 0 }, v3) === true && last().orient === 'upright' && near(last().offset, 1200), 'a click there places the text standing on it');
picked = hit(2000, 3000, 300, [0, 0, 1]);
t.on3dDown(0, 0, { button: 0 }, v3);
ok(last().orient === 'flat' && last().p[1] === 3000 && near(last().offset, 300), 'on a floor\'s face it lies flat');
const n1 = texts().length;
picked = hit(2000, 3000, 2700, [0, 0, -1]);
cam.position.set(0, 0, -10); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
ok(t.on3dDown(0, 0, { button: 0 }, v3) === true && texts().length === n1 && /Click a face/.test(prompt), 'not on a face seen from below: it asks for a face instead');
picked = null;
ok(t.on3dDown(0, 0, { button: 0 }, v3) === true && texts().length === n1 && t.on3dDown(0, 0, { button: 2 }, v3) === false, 'nor where there is no face; and a right click is not its');
ok(t.faceIn3d(0, 0, { ...v3, cam: null }) === null, 'a 3D view with no camera has no face under the cursor');
t.hov3 = null;
drawn.length = 0;
t.draw3d(ctx, v3);
ok(drawn.length === 0, 'and nothing hovered, nothing marked');
app.ui.activeView = v3;
ok(/Click a face/.test(t.firstPrompt()), "in a 3D view it asks for a face from the start");
app.ui.activeView = v;

// ---- elsewhere
t.onDown({ p: [0, 0], sx: 0, sy: 0, button: 0 }, { kind: 'sheet', view: { id: 's' } });
ok(/plan, section or 3D/.test(toasts.at(-1)?.[0] || ''), 'anywhere else it says where 3D Text goes');
ok(near(t.levelAt(-5000).elevation, L1.elevation) && t.levelAt(doc.elev(L2.id) + 10).id === L2.id, 'a height below every storey is on the lowest; one above a storey is on it');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
