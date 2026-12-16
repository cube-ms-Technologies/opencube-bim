// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A view on paper (src/views/paper.js): what it keeps is the open project's, not another's at the same
// epoch (a copy of the same project, opened next), its 3D views drawn as lines too (src/views/projection.js);
// and a view placed at its own scale or a 3D view at its own size gives its items (DXF) at that scale and
// size, as it is painted.
// node tests/paper.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { Doc } = await import('../src/model/doc.js');
const { Regen } = await import('../src/geometry/regen.js');
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const PV = await import('../src/views/paper.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const json = buildSampleProject({ clientId: 'ppr001', user: 'Test' }).toJSON();
const plan = Object.values(json.views).find((v) => v.kind === 'plan' && v.sub === 'floor');
const view3d = Object.values(json.views).find((v) => v.kind === '3d');
const open = (j) => { const d = new Doc(j); app.doc = d; app.regen = new Regen(d); return d; };

// ------------------------------------------------ another copy of the project, at the same epoch
// (the 3D view drawn offscreen: a stand-in for WebGL that counts what it draws)
const drawnFor = [];
const renderer = { getPixelRatio: () => 1, setPixelRatio() {}, setSize() {}, setScissorTest() {}, setClearColor() {}, clear() {}, render() { drawnFor.push(app.doc); }, domElement: {} };
app.scene3d = { getRenderer: () => renderer, sync() {}, prepare() {}, scene: {} };
globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) };
const image = () => PV.modelImage(app.doc.view(view3d.id), {}, 20000, 15000, 0.01);
{
  const A = open(json);
  const a = PV.viewportInfo(plan.id), imgA = image();
  const other = structuredClone(json);
  other.views[plan.id].scale = 50;
  const B = open(other);
  const b = PV.viewportInfo(plan.id), imgB = image();
  ok(A.epoch === B.epoch && a.scale === 100 && b.scale === 50 && b !== a && b.view.scale === 50,
    `a copy of the project opened next, at the same epoch (${B.epoch}): its plan on paper is its own, at 1:${b?.scale}, not the first copy's`);
  ok(imgA && imgB && imgB !== imgA && drawnFor.length === 2 && drawnFor[1] === B, 'and its 3D view is drawn again for it, not the first copy\'s picture');
  ok(image() === imgB && drawnFor.length === 2, 'while what it keeps for itself is kept');
}
delete globalThis.document;

// and a 3D view drawn as lines (Hidden Line, or every 3D view in a DXF): the model drawn offscreen, a stand-in for
// WebGL that says which project it was asked to draw
{
  const drawnFor = [];
  const renderer = { clippingPlanes: [], getRenderTarget: () => null, setRenderTarget() {}, getClearColor: (c) => c, getClearAlpha: () => 1, setClearColor() {}, clear() {}, render() {}, readRenderTargetPixels() {} };
  app.scene3d = { getRenderer: () => renderer, sync(d) { drawnFor.push(d); }, prepare() {}, scene: { traverse() {}, overrideMaterial: null } };
  const lines = () => PV.projector({ lines3d: true })(PV.viewportInfo(view3d.id));
  const A = open(json);
  const a = lines();
  const B = open(structuredClone(json));
  const b = lines();
  ok(A.epoch === B.epoch && a && b && drawnFor.length === 2 && drawnFor[1] === B,
    `a copy of the project opened next: its 3D view as lines is drawn for it, not the first copy's (drawn for ${drawnFor.map((d) => (d === A ? 'the first' : d === B ? 'the copy' : '?')).join(', ')})`);
  ok(lines() === b && drawnFor.length === 2, 'while what it keeps for itself is kept');
  // it keeps the lines of the last 40 it drew (as a section's), not of every size and view drawn in a session
  const sized = (w) => PV.projector({ lines3d: true })(PV.viewportInfo(view3d.id, null, [w, 150]));
  for (let w = 101; w <= 141; w++) sized(w);
  const drawn = drawnFor.length;
  sized(141);
  const last = drawnFor.length === drawn;
  sized(101);
  ok(last && drawnFor.length === drawn + 1, `of 41 sizes drawn, the last is kept and the first is let go (the first drawn again: ${drawnFor.length - drawn === 1 ? 'yes' : 'no'})`);
}
delete app.scene3d;

// ------------------------------------------------ at its own scale and size, as painted
{
  open(json);
  const at = (vp) => PV.viewportPaperItems({ viewId: plan.id, x: 0, y: 0, ...vp }).filter((it) => it.t === 'line');
  const own = at({}), half = at({ scaleOverride: 50 });
  const twice = own.length > 10 && own.length === half.length && own.every((it, i) => [0, 1].every((k) => Math.abs(half[i].a[k] - 2 * it.a[k]) < 1e-6 && Math.abs(half[i].b[k] - 2 * it.b[k]) < 1e-6));
  ok(twice, 'a plan placed at 1:50 (its view at 1:100) gives its items at 1:50, twice the size, as it is painted');
  const vp = { viewId: view3d.id, x: 150, y: 100, size3d: [300, 120] };
  const frame = PV.viewportPaperItems(vp).find((it) => it.t === 'poly');
  const xs = frame.pts.map((p) => p[0]), ys = frame.pts.map((p) => p[1]);
  ok(Math.min(...xs) === 0 && Math.max(...xs) === 300 && Math.min(...ys) === 40 && Math.max(...ys) === 160,
    'a 3D view placed at 300 x 120 mm is framed at that size (as it is painted), not at 200 x 150');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
