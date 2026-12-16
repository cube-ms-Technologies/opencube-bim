// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Sections: what a section clipped to its crop draws of a cut (on screen and on paper), and what it
// draws with Clip View off; and the lines of the model beyond a section on paper are those of the
// project that is open, not another's at the same epoch (a copy of the same project, opened next).
// node plugins/views-sections/tests/sections.mjs
import '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { sectionGeometry } = await import('../../../src/views/display.js');
const { sectionView } = await import('../../../src/model/views.js');
const { buildSection } = await import('../sectionView.js');
const { SECTION_PAPER } = await import('../paper.js');
const { Doc } = await import('../../../src/model/doc.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'vsec1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)

// ------------------------------------------------ a short section, clipped to its crop
// (3 m along the sample's long section line: the walls, slabs and roof it cuts run on far beyond it)
let short;
doc.run('Section', () => { short = doc.add('views', sectionView(doc, [5000, 8500], [8000, 8500], 'Short')); });
const extent = (items) => {
  let u0 = Infinity, u1 = -Infinity, z0 = Infinity, z1 = -Infinity, n = 0;
  for (const it of items) if (it.cut) for (const s of it.shapes) for (const p of [...s.outer, ...(s.holes || []).flat()]) { u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); n++; }
  return { u0, u1, z0, z1, n };
};
const inside = (e, geo) => e.n > 0 && e.u0 >= -0.5 && e.u1 <= geo.L + 0.5 && e.z0 >= geo.zMin - 0.5 && e.z1 <= geo.zMax + 0.5;
const geo = sectionGeometry(doc, regen, doc.view(short.id));
const shown = buildSection(doc, regen, doc.view(short.id), geo);
const cut = extent(shown.items);
ok(inside(cut, geo), `a section's cut is drawn inside its crop (u 0 to ${geo.L}, z ${geo.zMin} to ${geo.zMax}): u ${cut.u0} to ${cut.u1}, z ${cut.z0} to ${cut.z1}`);
const cutIds = new Set(shown.items.filter((it) => it.cut).map((it) => it.id));
const snapped = shown.snaps.segs.filter((s) => cutIds.has(s.id)).flatMap((s) => [s.a, s.b]);
ok(snapped.length && snapped.every((p) => p[0] >= -0.5 && p[0] <= geo.L + 0.5), 'and what snaps of it is inside the crop too');
const onPaper = extent(SECTION_PAPER.info(doc.view(short.id), { doc, regen }).items);
ok(inside(onPaper, geo), `on paper (a sheet, a PDF, a DXF) too: u ${onPaper.u0} to ${onPaper.u1}`);
// Clip View off: the cut of what it crosses is drawn whole, as before
doc.run('Clip View', () => doc.patch('views', short.id, { cropOn: false }));
const whole = extent(buildSection(doc, regen, doc.view(short.id), sectionGeometry(doc, regen, doc.view(short.id))).items);
ok(whole.u0 < -1000 && whole.u1 > geo.L + 1000, `with Clip View off, it is drawn whole (u ${whole.u0} to ${whole.u1})`);

// ------------------------------------------------ another copy of the project, at the same epoch
// (the model beyond drawn offscreen: a stand-in for WebGL that says which project it was asked to draw)
{
  const json = buildSampleProject({ clientId: 'vsec2', user: 'Tester' }).toJSON();
  const other = structuredClone(json);
  const wall = Object.values(other.elements).find((e) => e.cat === 'wall');
  wall.a = [wall.a[0] + 3000, wall.a[1]];
  const secId = Object.values(json.views).find((v) => v.kind === 'section' && !v.elevation).id;
  const drawnFor = [];
  const renderer = { clippingPlanes: [], getRenderTarget: () => null, setRenderTarget() {}, getClearColor: (c) => c, getClearAlpha: () => 1, setClearColor() {}, clear() {}, render() {}, readRenderTargetPixels() {} };
  app.scene3d = { getRenderer: () => renderer, sync(d) { drawnFor.push(d); }, prepare() {}, scene: { traverse() {}, overrideMaterial: null } };
  const open = (j) => { const d = new Doc(j); app.doc = d; app.regen = new Regen(d); return d; };
  const lines = () => SECTION_PAPER.edges({ ...SECTION_PAPER.info(app.doc.view(secId), { doc: app.doc, regen: app.regen }), kind: 'section', view: app.doc.view(secId) });
  const A = open(json);
  const a = lines();
  const B = open(other);
  const b = lines();
  ok(A.epoch === B.epoch && a && b && drawnFor.length === 2 && drawnFor[1] === B,
    `a copy of the project opened next, at the same epoch (${B.epoch}): the lines beyond its section on paper are drawn for it, not the first copy's (drawn for ${drawnFor.map((d) => (d === A ? 'the first' : d === B ? 'the copy' : '?')).join(', ')})`);
  ok(lines() === b && drawnFor.length === 2, 'while what it keeps for itself is kept');
  delete app.scene3d;
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
