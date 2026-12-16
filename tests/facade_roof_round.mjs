// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Facades, roofs and slab edges from the testers' tracker: facade grid layout rules and lines,
// Segments On/Off, facade outlines, Roof by Profile, Roof on Face, Edge Profiles:
//   node tests/facade_roof_round.mjs
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const G = await import('../src/core/geom.js');
const ops = await import('../src/model/ops.js');
const FE = await import('../plugins/arch-curtain-walls/facadeEdit.js');
const F = await import('../plugins/arch-curtain-walls/facade.js');
const R = await import('../plugins/arch-roofs/forms.js');
const E = await import('../plugins/arch-slabs/edgeProfile.js');
const K = await import('../plugins/profiles/profiles.js'); // (the kit of profile bars and edge sections)
const { INSTANCE, typeParams, FIELD_DEFS, volumeOf } = await import('../src/model/params.js');
const { buildPlan, sectionGeometry } = await import('../src/views/display.js');
const { buildSection } = await import('../plugins/views-sections/sectionView.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
const { sectionView } = await import('../src/model/views.js');
const { meshVolume, orientSoup } = await import('../src/geometry/csg.js');
// the tools load too (their commands import them on demand)
const tools = await Promise.all(['../plugins/arch-curtain-walls/facadeGrid.js', '../plugins/arch-roofs/formTools.js', '../plugins/arch-slabs/edgeTool.js'].map((p) => import(p)));

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 0.6) => Math.abs(a - b) <= t;
const same = (a, b, t = 0.6) => a.length === b.length && a.every((x, i) => near(x, b[i], t));
const ctx = () => ({ doc: app.doc, regen: app.regen });

function attach(doc) {
  app.doc = doc;
  app.regen = new Regen(doc);
  app.groupEdit = null;
  doc.bus.on('change', (evt) => app.regen.invalidate(evt.changes));
  return doc;
}
const triCount = (parts) => parts.reduce((s, p) => s + p.pos.length / 9, 0);
const soupVol = (pos) => Math.abs(meshVolume(orientSoup(pos)));

ok(tools.every((m) => Object.keys(m).length), 'the facade grid, roof and edge profile tools load');

// ---------------------------------------------------------------- Row 48: layout rules
{
  const P = (rule) => F.gridPositions(rule, 0, 7000).map((x) => Math.round(x));
  ok(same(P({ layout: 'spacing', spacing: 1500, just: 'start' }), [1500, 3000, 4500, 6000]), 'Every Spacing, measured from the start: 1500, 3000, 4500, 6000');
  ok(same(P({ layout: 'spacing', spacing: 2000, just: 'end' }), [1000, 3000, 5000]), 'Every Spacing, measured from the end: 1000, 3000, 5000');
  ok(same(P({ layout: 'spacing', spacing: 2000, just: 'center' }), [500, 2500, 4500, 6500]), 'Every Spacing, from the centre: equal end panels (500, 2500, 4500, 6500)');
  ok(same(P({ layout: 'number', count: 3 }), [1750, 3500, 5250]), 'Number of Lines: 3 lines evenly (1750, 3500, 5250)');
  ok(same(P({ layout: 'max', spacing: 2000 }), [1750, 3500, 5250]), 'Equal, Up to Spacing 2000: four equal panels of 1750');
  ok(P({ layout: 'none' }).length === 0, 'None: no lines');
}

const doc = attach(newProject({ clientId: 'fcr01', user: 'Test' }));
const [L1, L2] = doc.levels();
K.ensureEnvelopeKit(doc);
ok(doc.type('pf-bar-box60x200') && doc.type('ep-upstand') && doc.type('wt-cw3') && doc.settings.defaults.slabEdge === 'ep-upstand', 'the built-in profile bars, edge sections, Edge Profile types and a facade type load');
ok(K.ensureEnvelopeKit(doc) === false, 'and only once');

let fid;
doc.run('Facade', () => { fid = doc.addEl({ cat: 'wall', typeId: 'wt-cw', a: [0, 0], b: [7000, 0], baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id; });
const lay = () => app.regen.get(fid).facade;
{
  const f = lay();
  ok(same(f.lines.v.map((l) => l.at), [1500, 3000, 4500, 6000]) && same(f.lines.h.map((l) => l.at), [1500]), `the type's 1500 grid: 4 vertical, 1 horizontal (${f.lines.v.map((l) => l.at)} / ${f.lines.h.map((l) => l.at)})`);
  ok(f.panels.length === 10 && f.counts.glass === 10, `10 glass panels (${f.panels.length})`);
  const area = f.panels.reduce((s, p) => s + p.area, 0);
  ok(near(area, 7000 * 3000, 1), 'the panels fill the facade');
  ok(near(f.barLength, 38300, 1), `profile bars: 4 x 2900 vertical, 6700 horizontal, a 20000 border (${f.barLength})`);
  const parts = partsFor(doc.el(fid), app.regen.get(fid));
  ok(parts.some((p) => p.mat === 'm-alum') && parts.some((p) => p.mat === 'm-glass'), 'the 3D parts: aluminium profile bars and glass panels');
}
// the type's layout per direction
const tPatch = (patch) => doc.run('Type', () => doc.patch('types', 'wt-cw', { curtain: { ...doc.type('wt-cw').curtain, ...patch } }));
tPatch({ vLayout: 'number', vCount: 3, hLayout: 'number', hCount: 2 });
ok(same(lay().lines.v.map((l) => l.at), [1750, 3500, 5250]) && same(lay().lines.h.map((l) => l.at), [1000, 2000]), 'Number of Lines in both directions: 3 vertical, 2 horizontal lines');
tPatch({ vLayout: 'spacing', vSpacing: 2000, vJust: 'center', hLayout: 'max', hSpacing: 1400 });
ok(same(lay().lines.v.map((l) => l.at), [500, 2500, 4500, 6500]) && same(lay().lines.h.map((l) => l.at), [1000, 2000]), `spacing from the centre, and Equal, Up to Spacing (${lay().lines.v.map((l) => l.at)} / ${lay().lines.h.map((l) => l.at)})`);
tPatch({ vLayout: 'spacing', vSpacing: 1500, vJust: 'start', hLayout: 'spacing', hSpacing: 1500 });
// type parameters
{
  const keys = typeParams(doc.type('wt-cw'), doc).map((p) => p.key);
  ok(['vLayout', 'vSpacing', 'vCount', 'vJust', 'hLayout', 'hJust', 'vBar', 'hBar', 'edgeBar', 'border', 'barsThrough', 'panelKind', 'solidMat'].every((k) => keys.includes(k)), 'Type Settings: layout, spacing, number, justification per direction, profile bars, border, panels');
}
// profile bars from Profiles
tPatch({ vBar: 'pf-bar-box60x200' });
{
  const f = lay();
  ok(f.lines.v.every((l) => l.shape?.id === 'pf-bar-box60x200') && f.lines.h[0].shape?.id == null, 'vertical lines take the Box 60 x 200 profile, horizontal ones the rectangle');
  const hb = f.bars.filter((b) => b.dir === 'h');
  ok(hb.length === 5 && near(hb[0].path[1][0], 1500 - 30), `horizontal bars stop at the box bars (half its 60 width: ${hb[0]?.path[1][0]})`);
}
tPatch({ vBar: undefined });

// ---------------------------------------------------------------- Row 48: lines a user adds, moves, deletes
{
  doc.run('Add line', () => FE.addGridLine(doc, app.regen, fid, 'v', 2200));
  const f = lay();
  ok(f.lines.v.length === 5 && f.lines.v.some((l) => near(l.at, 2200)) && f.lines.v.every((l) => l.own), 'a vertical line added at 2200: the facade\'s lines are its own now');
  const kept = doc.el(fid).facade.v.find((l) => near(l.at, 3000)).id;
  doc.run('Move line', () => FE.moveGridLine(doc, app.regen, fid, 'v', kept, 3300));
  ok(lay().lines.v.some((l) => near(l.at, 3300)) && !lay().lines.v.some((l) => near(l.at, 3000)), 'a line moved from 3000 to 3300');
  tPatch({ vSpacing: 1000 });
  ok(lay().lines.v.length === 5, 'its own lines stay when the type\'s spacing changes');
  tPatch({ vSpacing: 1500 });
  doc.run('Remove line', () => FE.removeGridLine(doc, app.regen, fid, 'v', kept));
  ok(lay().lines.v.length === 4 && !lay().lines.v.some((l) => near(l.at, 3300)), 'a line removed');
  doc.run('Add h', () => FE.addGridLine(doc, app.regen, fid, 'h', 2400));
  ok(same(lay().lines.h.map((l) => l.at), [1500, 2400]), 'a horizontal line added 2400 above the base');
  let threw = false;
  try { doc.run('Out', () => FE.addGridLine(doc, app.regen, fid, 'v', 9000)); } catch { threw = true; }
  ok(threw && lay().lines.v.length === 4, 'a line outside the facade is refused');
  for (let i = 0; i < 6; i++) doc.undo(); // add h, remove, the two type changes, move, add
  ok(!doc.el(fid).facade && lay().lines.v.length === 4 && lay().lines.h.length === 1, 'Undo all the way gives the type\'s grid back');
  doc.redo();
  ok(lay().lines.v.length === 5, 'and Redo the added line');
  doc.run('Reset', () => FE.resetFacadeGrid(doc, fid));
  ok(!doc.el(fid).facade && lay().lines.v.length === 4, 'Reset Facade Grid hands the grid back to the type');
}

// ---------------------------------------------------------------- Row 60: Segments On/Off
{
  const f0 = lay();
  const v = f0.lines.v[0]; // u 1500, segments 0-1500 and 1500-3000
  const seg = v.segs.find((s) => s.a > 1000);
  const before = f0.panels.length, bars0 = f0.bars.length, len0 = f0.barLength;
  let on;
  doc.run('Segment', () => { on = FE.toggleSegment(doc, app.regen, fid, 'v', v.key, seg.mid); });
  const f1 = lay();
  ok(on === false && f1.panels.length === before - 1, `removing the upper segment of the first line joins two panels (${before} to ${f1.panels.length})`);
  const big = f1.panels.find((p) => G.pointInShape([750, 2500], p.shape));
  ok(big && G.pointInShape([2200, 2500], big.shape) && near(big.area, 3000 * 1500, 1), 'the joined panel spans 0 to 3000 along the facade');
  ok(f1.barLength < len0 - 1000, `its profile bar goes (${Math.round(len0)} to ${Math.round(f1.barLength)})`);
  ok(f1.lines.v[0].segs.filter((s) => !s.on).length === 1, 'one segment is marked removed');
  // horizontal bars run through where the vertical one is gone
  ok(f1.bars.some((b) => b.dir === 'h' && b.path[0][0] < 100 && b.path[1][0] > 2900), 'the horizontal bar runs on across the removed crossing');
  doc.run('Segment back', () => { on = FE.toggleSegment(doc, app.regen, fid, 'v', f1.lines.v[0].key, seg.mid); });
  ok(on === true && lay().panels.length === before && lay().bars.length === bars0, 'bringing it back splits the panels again');
  // a horizontal segment
  const h = lay().lines.h[0];
  doc.run('H segment', () => FE.toggleSegment(doc, app.regen, fid, 'h', h.key, 2250));
  ok(lay().panels.length === before - 1 && lay().panels.some((p) => near(p.area, 1500 * 3000, 1)), 'removing a horizontal segment joins the panels above and below');
  doc.undo(); doc.undo(); doc.undo();
  ok(lay().panels.length === before && !doc.el(fid).facade, 'Undo restores the segments');
  // a line removed earlier in the same edit has no segments to toggle, as it has no place to move to
  const gone = (edit) => { try { doc.run('Gone', () => { FE.removeGridLine(doc, app.regen, fid, 'v', v.key); edit(); }); return ''; } catch (e) { return e.message; } };
  const said = [gone(() => FE.toggleSegment(doc, app.regen, fid, 'v', v.key, seg.mid)), gone(() => FE.moveGridLine(doc, app.regen, fid, 'v', v.key, 2000))];
  ok(said.every((m) => m === 'That grid line is gone.') && !doc.el(fid).facade, `toggling a segment of a line that is gone says so, as moving it does (${said.join(' / ')})`);
}

// ---------------------------------------------------------------- Row 48: panels and bars per line
{
  doc.run('Solid', () => FE.setPanelKind(doc, app.regen, fid, 750, 750, 'solid'));
  doc.run('Empty', () => FE.setPanelKind(doc, app.regen, fid, 2250, 750, 'empty'));
  const f = lay();
  ok(f.counts.solid === 1 && f.counts.empty === 1 && f.counts.glass === 8, `one solid, one empty, eight glass panels (${JSON.stringify(f.counts)})`);
  const parts = partsFor(doc.el(fid), app.regen.get(fid));
  ok(parts.some((p) => p.mat === 'm-alum') && parts.find((p) => p.mat === 'm-glass'), 'solid and glass panels have their materials');
  doc.run('Cycle', () => FE.cyclePanel(doc, app.regen, fid, 750, 750));
  ok(lay().counts.solid === 0 && lay().counts.empty === 2, 'clicking again: solid to empty');
  const v1 = lay().lines.v[1];
  doc.run('No bar', () => FE.setLineBar(doc, app.regen, fid, 'v', v1.key, 'none'));
  ok(!lay().lines.v[1].shape && !lay().bars.some((b) => b.dir === 'v' && near(b.path[0][0], 3000)), 'a line\'s profile bar switched off');
  doc.run('T bar', () => FE.setLineBar(doc, app.regen, fid, 'v', lay().lines.v[1].key, 'pf-bar-t60x150'));
  ok(lay().lines.v[1].shape?.name === 'T 60 x 150mm', 'and given the T profile instead');
  doc.run('Toggle', () => FE.toggleLineBar(doc, app.regen, fid, 'v', lay().lines.v[1].key));
  ok(!lay().lines.v[1].shape, 'Profile Bars On/Off switches it off');
  doc.run('Toggle', () => FE.toggleLineBar(doc, app.regen, fid, 'v', lay().lines.v[1].key));
  ok(!!lay().lines.v[1].shape, 'and on again');
  // the border per side
  doc.run('Bottom off', () => FE.setBorderBar(doc, fid, 'bottom', 'none'));
  const bd = lay().border;
  ok(bd.length === 1 && !bd[0].closed && bd[0].path.length === 4 && !bd[0].sides.includes('bottom'), 'the bottom border bar switched off: the border runs up, along the top and down');
  // Properties
  const params = INSTANCE.wall.filter((p) => !p.when || p.when(doc.el(fid), ctx()));
  const pb = params.find((p) => p.key === 'border_bottom');
  ok(pb && pb.get(doc.el(fid), ctx()) === false && params.some((p) => p.key === 'facadeGrid') && params.some((p) => p.action === 'cmd:facadeGrid'), 'Properties: the grid, its panels, Edit Grid and the border sides');
  ok(!INSTANCE.wall.find((p) => p.key === 'facadeGrid').when({ cat: 'wall', typeId: 'wt-gen200' }, ctx()), 'and only for glazed facades');
  doc.run('Bottom on', () => doc.setEl(fid, pb.set(true, doc.el(fid), ctx())));
  ok(lay().border.length === 1 && lay().border[0].closed, 'switched back on from Properties');
  ok(FIELD_DEFS.barLength.get(doc.el(fid), ctx()) > 30000 && FIELD_DEFS.glassPanels.get(doc.el(fid), ctx()) === 8, 'schedules: profile bar length and glass panels');
  doc.run('Reset', () => FE.resetFacadeGrid(doc, fid));
}

// ---------------------------------------------------------------- plan and section
{
  const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
  const items = buildPlan(doc, app.regen, plan).items.filter((it) => it.id === fid);
  const bars = items.filter((it) => it.t === 'poly' && it.fill === '#3a3a3a');
  ok(bars.length === 6, `the plan cuts 4 vertical and 2 border profile bars (${bars.length})`);
  ok(items.filter((it) => it.t === 'pl' && it.w === 'thin').length === 10, 'and shows the glass of 5 panels as two lines each');
  const sv = sectionView(doc, [3700, -2000], [3700, 2000], 'Cross', { depth: 4000 });
  doc.run('Section', () => doc.add('views', sv));
  const dl = buildSection(doc, app.regen, sv, sectionGeometry(doc, app.regen, sv), {});
  ok(dl.items.some((it) => it.id === fid && it.cut), 'a section across the facade cuts its panels and bars');
}

// ---------------------------------------------------------------- Row 49: the facade's outline
{
  // a gable: 7000 wide, 3000 at the sides, 4500 at the ridge
  doc.run('Gable', () => doc.setEl(fid, { topLevel: null, height: 4500, profile: { L: 7000, outer: [[0, 0], [7000, 0], [7000, 3000], [3500, 4500], [0, 3000]], holes: [] } }));
  const f = lay();
  const area = f.panels.reduce((s, p) => s + p.area, 0);
  ok(near(area, 7000 * 3000 + (7000 * 1500) / 2, 2), `the panels fill the gable outline (${Math.round(area / 1e6 * 100) / 100} m²)`);
  const mid = f.lines.v.find((l) => near(l.at, 3000));
  const top = Math.max(...mid.segs.map((s) => s.b));
  ok(near(top, 3000 + 1500 * (3000 / 3500), 1), `the grid line at 3000 stops at the sloping outline (${Math.round(top)})`);
  ok(f.border.length === 1 && f.border[0].closed && f.border[0].path.length === 5, 'a profile bar runs round the five-sided outline');
  ok(f.lines.h.map((l) => l.at).join() === '1500,3000', `the horizontal grid reaches into the gable (${f.lines.h.map((l) => l.at)})`);
  const parts = partsFor(doc.el(fid), app.regen.get(fid));
  ok(triCount(parts) > 100 && parts.every((p) => p.pos.every(Number.isFinite)), 'its 3D parts are built');
  const zMax = Math.max(...parts.flatMap((p) => p.pos.filter((_, i) => i % 3 === 2)));
  ok(zMax <= 4500 + 0.5, `nothing rises above the ridge (${Math.round(zMax)})`);
  // the outline editor accepts glazed facades
  const src = (await import('node:fs')).readFileSync(new URL('../plugins/arch-walls/profile.ts', import.meta.url), 'utf8'); // (the module profile.js is written as profile.ts)
  ok(!src.includes('A glazed facade follows its grid'), 'Edit Wall Outline opens on a glazed facade');
  // a facade set into a solid wall cuts its outline out of it
  let host;
  doc.run('Host', () => { host = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: [-2000, 0], b: [9000, 0], baseLevel: L1.id, height: 6000, loc: 'center' }).id; });
  const hg = app.regen.get(host);
  const hArea = hg.shape2d.reduce((s, sh) => s + Math.abs(G.polyArea(sh.outer)) - sh.holes.reduce((a, hh) => a + Math.abs(G.polyArea(hh)), 0), 0);
  ok(near(hArea, 11000 * 6000 - (7000 * 3000 + 7000 * 750), 10), `the wall round it has a gable-shaped opening (${Math.round(hArea / 1e4) / 100} m²)`);
  doc.undo();
  doc.undo();
  ok(!doc.el(fid).profile && near(lay().panels.reduce((s, p) => s + p.area, 0), 21e6, 1), 'Undo gives the rectangle back');
  // an opening in the outline: no panels there, a border of bars round it
  doc.run('Hole', () => doc.setEl(fid, { profile: { L: 7000, outer: [[0, 0], [7000, 0], [7000, 3000], [0, 3000]], holes: [[[2000, 500], [2000, 2500], [5000, 2500], [5000, 500]]] } }));
  const fh = lay();
  ok(near(fh.panels.reduce((s, p) => s + p.area, 0), 21e6 - 6e6, 2) && fh.border.length === 2, 'an opening drawn in the outline: no panels in it, profile bars round it');
  doc.undo();
  // a curved facade
  let aid;
  doc.run('Curved', () => { aid = doc.addEl({ cat: 'wall', typeId: 'wt-cw', a: [0, -9000], b: [6000, -9000], bulge: 0.3, baseLevel: L1.id, topLevel: L2.id, loc: 'center' }).id; });
  const ga = app.regen.get(aid);
  const pa = partsFor(doc.el(aid), ga);
  ok(ga.arc && ga.facade.lines.v.length === Math.floor((ga.L - 50) / 1500) && pa.every((p) => p.pos.length && p.pos.every(Number.isFinite)), `a curved facade: its grid along the arc (${ga.facade.lines.v.length} lines over ${Math.round(ga.L)})`);
  // its panels follow the curve: their points stay near the wall's arc
  const glass = pa.find((p) => p.mat === 'm-glass').pos;
  let worst = 0;
  for (let i = 0; i < glass.length; i += 3) worst = Math.max(worst, Math.abs(Math.hypot(glass[i] - ga.arc.c[0], glass[i + 1] - ga.arc.c[1]) - ga.arc.rc));
  ok(worst < 30, `its glass follows the arc (within ${worst.toFixed(1)} mm)`);
  const planA = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
  ok(buildPlan(doc, app.regen, planA).items.some((it) => it.id === aid && it.fill === '#3a3a3a'), 'the plan cuts its profile bars');
  doc.undo();
}

// ---------------------------------------------------------------- Row 50: Roof by Profile
{
  const T = 156; // Concrete Roof 150 + Waterproofing
  let rid;
  doc.run('Roof by Profile', () => {
    rid = doc.addEl({ cat: 'roof', form: 'profile', typeId: 'rt-rcc', levelId: L2.id, baseOffset: 0, a: [0, 10000], d: [1, 0], pts: [[0, 0], [4000, 2000], [8000, 0]], depth0: 0, depth1: 6000 }).id;
  });
  const g = app.regen.get(rid);
  ok(g && g.form === 'profile' && g.faces.length === 2 && g.ifcKind === 'GABLE_ROOF', 'a gable profile makes two roof planes');
  // e = perp(d) = (0, 1): the extrusion runs from y 10000 to 16000
  const p = [2000, 13000];
  ok(near(g.bottomAt(p), 3000 + 1000) && near(g.topAt(p), 3000 + 1000 + T * Math.hypot(1, 0.5), 0.5), `under the line at u 2000 the underside is at ${g.bottomAt(p)} and the top ${Math.round(g.topAt(p))}`);
  ok(g.bottomAt([2000, 17000]) == null && g.bottomAt([9000, 13000]) == null, 'nothing beyond its extrusion or its line');
  const len = 2 * Math.hypot(4000, 2000);
  ok(near(g.slopeArea, len * 6000, 1) && Math.abs(g.volume - len * 6000 * T) / g.volume < 0.02, 'its slope area and volume');
  ok(near(volumeOf(doc.el(rid), ctx()), g.volume) && FIELD_DEFS.roofForm.get(doc.el(rid)) === 'Roof by Profile', 'schedules: volume and Roof Kind');
  const parts = partsFor(doc.el(rid), g);
  ok(parts.length === 2 && parts.every((pp) => pp.pos.length > 0), 'one solid per build-up layer');
  ok(near(parts.reduce((s, pp) => s + soupVol(pp.pos), 0), g.volume, g.volume * 0.01), 'the solids hold the volume');
  // the extrusion's start and end, edited
  doc.run('Depth', () => doc.setEl(rid, { depth1: 8000 }));
  ok(near(app.regen.get(rid).slopeArea, len * 8000, 1), 'a new extrusion end makes it deeper');
  ok(INSTANCE.roof.filter((pp) => !pp.when || pp.when(doc.el(rid), ctx())).some((pp) => pp.key === 'depth1') && !INSTANCE.roof.find((pp) => pp.key === 'slopeAll').when(doc.el(rid)), 'Properties: extrusion start and end (no edge slopes)');
  // a wall connected to its underside
  let wid;
  doc.run('Wall', () => { wid = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: [500, 12000], b: [7500, 12000], baseLevel: L1.id, height: 3000, loc: 'center', attachTop: rid }).id; });
  const wg = app.regen.get(wid);
  const zAt = (u) => { const pr = wg.topProfile; for (let i = 1; i < pr.length; i++) if (u <= pr[i][0] + 0.01) return pr[i - 1][1] + (pr[i][1] - pr[i - 1][1]) * (u - pr[i - 1][0]) / (pr[i][0] - pr[i - 1][0] || 1); return pr[pr.length - 1][1]; };
  ok(wg.topProfile && near(zAt(3500), 3000 + 2000, 1) && near(zAt(0), 3000 + 250, 1), `Connect Top: the wall's top follows the roof's underside (${Math.round(zAt(0))} to ${Math.round(zAt(3500))})`);
  // moved with the wall's storey plan: the line moves with it
  doc.run('Move', () => ops.moveElements([rid], [1000, 0]));
  ok(same(doc.el(rid).a, [1000, 10000]) && near(app.regen.get(rid).bottomAt([3000, 13000]), 4000), 'Move takes the roof\'s line with it');
  doc.run('Rotate', () => ops.rotateElements([rid], [1000, 10000], Math.PI / 2));
  ok(same(doc.el(rid).d, [0, 1], 1e-6) && app.regen.get(rid).bottomAt([1000 - 3000, 12000]) != null, 'Rotate turns it');
  doc.undo(); doc.undo();
  // a plan sees it
  const plan2 = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L2.id);
  ok(buildPlan(doc, app.regen, plan2).items.some((it) => it.id === rid), 'the storey\'s plan draws it');
  doc.undo(); doc.undo(); doc.undo();
  ok(!doc.el(rid), 'Undo takes it away');
}

// ---------------------------------------------------------------- Row 50: Roof on Face
{
  let mid;
  doc.run('Mass', () => { mid = doc.addEl({ cat: 'mass', levelId: L1.id, gen: { type: 'box', c: [30000, 0], L: 12000, W: 8000 }, floors: 3, fn: 'office' }).id; });
  const topZ = Math.max(...R.elementTriangles(app.regen, mid).flatMap((t) => t.map((q) => q[2])));
  const tris = R.elementTriangles(app.regen, mid);
  const region = R.faceRegion(tris, [0, 0, 1], [30000, 0, topZ]);
  ok(region.length >= 2 && region.every((t) => t.every((q) => near(q[2], topZ))), `the top face of the mass is found (${region.length} triangles at ${topZ})`);
  let rid;
  doc.run('Roof on Face', () => { rid = doc.addEl({ cat: 'roof', form: 'face', typeId: 'rt-gen150', levelId: L1.id, baseOffset: 0, faces: [{ host: mid, n: [0, 0, 1], p: [30000, 0, topZ], tris: R.packTris(region) }] }).id; });
  const g = app.regen.get(rid);
  ok(g && near(g.area, 12000 * 8000, 10) && near(g.z0, topZ) && near(g.z1, topZ + 150), `a roof on it: 12 x 8 m from ${g?.z0} to ${g?.z1}`);
  ok(near(g.bottomAt([30000, 0]), topZ) && near(g.topAt([30000, 0]), topZ + 150) && g.bottomAt([0, 0]) == null, 'its underside and top over the face, nothing elsewhere');
  ok(near(g.volume, 12000 * 8000 * 150, 1e6) && g.live, 'its volume, and it is on the mass');
  // the mass grows a storey: the roof follows
  doc.run('Taller', () => doc.setEl(mid, { floors: 4 }));
  const topZ2 = Math.max(...R.elementTriangles(app.regen, mid).flatMap((t) => t.map((q) => q[2])));
  ok(topZ2 > topZ + 1000 && near(app.regen.get(rid).z0, topZ2), `the mass one storey taller: the roof follows to ${topZ2}`);
  // a wall under it connects to it
  let wid;
  doc.run('Wall', () => { wid = doc.addEl({ cat: 'wall', typeId: 'wt-gen200', a: [27000, -2000], b: [33000, -2000], baseLevel: L1.id, height: 3000, loc: 'center', attachTop: rid }).id; });
  ok(app.regen.get(wid).topProfile?.some((q) => near(q[1], topZ2)), 'a wall connects its top to it');
  // a sloping face: the mass with a gable roof
  doc.run('Gable', () => doc.setEl(mid, { roof: 'gable', pitch: 30 }));
  const all = R.elementTriangles(app.regen, mid);
  const slope = all.find((t) => { const n = R.upNormal(t); return n && n[2] > 0.5 && n[2] < 0.95; });
  ok(!!slope, 'the gable mass has sloping faces');
  if (slope) {
    const n = R.upNormal(slope);
    const pc = [(slope[0][0] + slope[1][0] + slope[2][0]) / 3, (slope[0][1] + slope[1][1] + slope[2][1]) / 3, (slope[0][2] + slope[1][2] + slope[2][2]) / 3];
    const reg = R.faceRegion(all, n, pc);
    doc.run('On slope', () => doc.setEl(rid, { faces: [{ host: mid, n, p: pc, tris: R.packTris(reg) }] }));
    const g2 = app.regen.get(rid);
    ok(g2 && g2.faces.length === 1 && g2.faces[0].k > 0.5 && g2.ifcKind === 'FREEFORM', `on a sloping face it slopes too (slope ${g2?.faces[0].k.toFixed(2)})`);
    const z = g2.bottomAt([pc[0], pc[1]]);
    ok(near(z, pc[2], 1), 'and lies on it');
  }
  // the mass is deleted: the roof keeps its copy of the face
  doc.run('Delete mass', () => ops.deleteElements([mid]));
  const g3 = app.regen.get(rid);
  ok(doc.el(rid) && g3 && !g3.live, 'with the mass gone the roof stays on its own copy of the face');
  doc.undo();
  ok(app.regen.get(rid).live, 'Undo puts the mass back under it');
  const ids = [rid, wid, mid];
  doc.run('Clean', () => ops.deleteElements(ids));
}

// ---------------------------------------------------------------- Row 55: Edge Profiles
{
  let sid;
  doc.run('Slab', () => { sid = doc.addEl({ cat: 'floor', typeId: 'ft-rcc150', levelId: L2.id, offset: 0, boundary: [[0, 20000], [6000, 20000], [6000, 24000], [0, 24000]], holes: [] }).id; });
  const slab = doc.el(sid);
  let eid;
  doc.run('Edge Profile', () => { eid = doc.addEl({ cat: 'slabEdge', typeId: 'ep-upstand', hostId: sid, edges: [E.edgeRef(slab, -1, 0), E.edgeRef(slab, -1, 1)] }).id; });
  let g = app.regen.get(eid);
  ok(g && near(g.length, 10000) && g.pieces.length === 1 && g.sweeps[0].pieces.length === 1, `two edges in one run: 10 m long, one piece (${g?.length})`);
  const segs = g.sweeps[0].pieces[0].segs;
  ok(segs.length === 2 && segs[0].clipB && segs[1].clipA, 'mitred where the edges meet');
  const m = segs[0].clipB.m;
  ok(near(Math.abs(m[0]), Math.SQRT1_2, 1e-3) && near(Math.abs(m[1]), Math.SQRT1_2, 1e-3), 'on the 45° plane between them');
  ok(near(g.z0, 3000) && near(g.z1, 3300), `on the slab's top edge, 300 high (${g.z0} to ${g.z1})`);
  // inside the slab's outline (an upstand): every plan point is within the slab
  ok(g.lines.every((l) => [...l.a, ...l.b].every((q) => q[0] >= -0.5 && q[0] <= 6000.5 && q[1] >= 19999.5 && q[1] <= 24000.5)), 'the upstand stands on the slab, its face on the slab\'s edge');
  const vol = 150 * 300 * (6000 + 4000 - 150);
  ok(near(g.volume, vol, vol * 0.01), `its volume, the corner counted once (${Math.round(g.volume / 1e6)} litres)`);
  ok(near(FIELD_DEFS.length.get(doc.el(eid), ctx()), 10000) && FIELD_DEFS.edgeAt.get(doc.el(eid), ctx()) === 'Top' && FIELD_DEFS.level.get(doc.el(eid), ctx()) === L2.name, 'schedules: length, edge and storey');
  // the slab changes: the profile follows
  doc.run('Stretch', () => doc.setEl(sid, { boundary: [[0, 20000], [8000, 20000], [8000, 24000], [0, 24000]] }));
  g = app.regen.get(eid);
  ok(near(g.length, 12000), `the slab 2 m longer: the profile follows (${g.length})`);
  doc.run('Corner', () => doc.setEl(sid, { boundary: [[0, 20000], [8000, 20000], [8000, 24000], [4000, 25000], [0, 24000]] }));
  ok(near(app.regen.get(eid).length, 12000), 'a point added to the outline: the picked edges are found by their middles');
  doc.undo(); doc.undo();
  // bottom edge, offsets, flip
  doc.run('Bottom', () => doc.setEl(eid, { at: 'bottom', vOff: -50 }));
  g = app.regen.get(eid);
  ok(near(g.z0, 3000 - 150 - 50) && near(g.z1, 3000 - 150 + 300 - 50), 'at the bottom edge, 50 lower');
  doc.run('Flip', () => doc.setEl(eid, { flip: true, at: undefined, vOff: undefined }));
  g = app.regen.get(eid);
  ok(g.lines.every((l) => [...l.a, ...l.b].every((q) => q[1] <= 20000.5 || q[0] >= 5999.5)), 'Flip puts it outside the slab\'s edge');
  doc.run('Unflip', () => doc.setEl(eid, { flip: undefined }));
  // all edges: a closed loop
  doc.run('All', () => doc.setEl(eid, { edges: [0, 1, 2, 3].map((i) => E.edgeRef(doc.el(sid), -1, i)) }));
  g = app.regen.get(eid);
  ok(g.sweeps[0].pieces.length === 1 && g.sweeps[0].pieces[0].closed && near(g.length, 20000), 'all four edges: one closed loop, mitred all round');
  // a downstand on the bottom
  doc.run('Type', () => doc.setEl(eid, { typeId: 'ep-downstand' }));
  g = app.regen.get(eid);
  ok(near(g.z0, 3000 - 150 - 450) && near(g.z1, 3000 - 150), 'a downstand hangs from the bottom edge');
  // in plan, 3D and IFC
  const plan2 = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === L1.id);
  ok(partsFor(doc.el(eid), g).length === 1, 'its 3D part');
  const pi = buildPlan(doc, app.regen, { ...plan2, range: { top: 4000, cut: 2500, bottom: 0, depth: 0 } }).items.filter((it) => it.id === eid);
  ok(pi.length >= 2, `the plan below it draws it (${pi.length} items)`);
  // copying the slab copies its edge profile
  let n0 = doc.byCat('slabEdge').length;
  doc.run('Copy', () => ops.copyElements([sid], [0, 10000]));
  ok(doc.byCat('slabEdge').length === n0 + 1 && doc.byCat('slabEdge').some((e) => e.hostId !== sid), 'copying the slab copies its Edge Profile with it');
  doc.undo();
  // a recess cuts the slab
  const slabVol = () => soupVol(partsFor(doc.el(sid), app.regen.get(sid)).flatMap((p) => p.pos));
  const v0 = slabVol();
  doc.run('Recess', () => doc.setEl(eid, { typeId: 'ep-recess', edges: [E.edgeRef(doc.el(sid), -1, 0)] }));
  const sg = app.regen.get(sid);
  const v1 = slabVol();
  ok(sg.cuts?.length === 1 && v0 - v1 > 100 * 50 * 5000 && v0 - v1 < 102 * 52 * 6200, `a Recess takes 100 x 50 out of the slab along the edge (${Math.round((v0 - v1) / 1e6)} litres)`);
  ok(partsFor(doc.el(eid), app.regen.get(eid)).length === 0 && volumeOf(doc.el(eid), ctx()) === 0, 'and is not a solid of its own');
  // IFC
  doc.run('Upstand', () => doc.setEl(eid, { typeId: 'ep-upstand' }));
  n0 = doc.byCat('slabEdge').length;
  doc.run('Delete slab', () => ops.deleteElements([sid]));
  ok(doc.byCat('slabEdge').length === n0 - 1, 'deleting the slab deletes its Edge Profile');
  doc.undo();
  ok(app.regen.get(eid) && !app.regen.get(sid).cuts, 'Undo brings both back, the slab whole');
}

// ---------------------------------------------------------------- IFC
{
  let rid, sid2, eid2;
  doc.run('More', () => {
    rid = doc.addEl({ cat: 'roof', form: 'profile', typeId: 'rt-rcc', levelId: L2.id, baseOffset: 0, a: [0, 40000], d: [1, 0], pts: [[0, 0], [5000, 1000]], depth0: 0, depth1: 4000 }).id;
    sid2 = doc.addEl({ cat: 'floor', typeId: 'ft-rcc150', levelId: L1.id, offset: 0, boundary: [[0, 50000], [5000, 50000], [5000, 54000], [0, 54000]], holes: [] }).id;
  });
  doc.run('Edge', () => { eid2 = doc.addEl({ cat: 'slabEdge', typeId: 'ep-recess', hostId: sid2, edges: [E.edgeRef(doc.el(sid2), -1, 2)] }).id; });
  const txt = exportIFC(doc, app.regen, {});
  const s = typeof txt === 'string' ? txt : txt?.text || String(txt);
  ok(/IFCCURTAINWALL\(/.test(s) && /IFCMEMBER\([^;]*\.MULLION\./.test(s) && /IFCPLATE\([^;]*\.CURTAIN_PANEL\./.test(s), 'IFC: the facade with its profile bars (MULLION) and panels (CURTAIN_PANEL) as parts');
  ok(/IFCBUILDINGELEMENTPROXY\([^;]*'Edge Profile'/.test(s) && s.includes('openCUBE_EdgeProfile'), 'IFC: Edge Profiles as typed proxies with their profile, edge and length');
  ok(/IFCROOF\([^;]*\.SHED_ROOF\./.test(s), 'IFC: a roof by profile with its roof kind');
  void rid; void eid2;
}

// ---------------------------------------------------------------- the tools, driven without a browser
{
  const toasts = [];
  app.ui = {
    toast: (m) => toasts.push(m), setPrompt() {}, refreshOptions() {}, refreshRibbon() {}, controllers: new Map(),
    setSelection(ids) { app.selection = new Set(ids); }, toolType: (cat) => app.doc.defaultType(cat)?.id,
    setTool(t) { app.tool?.finish?.(); app.tool = t; t?.start?.(); }, activeView: null,
  };
  app.toolMemory = {};
  app.toolTypes = {};
  // an elevation looking at the facade (y = -3000, looking north): u = x, screen 0.1 px per mm
  const sec = { kind: 'section', k: 0.1, geometry: () => ({ a: [0, -3000], d: [1, 0], look: [0, 1] }), toScreen: ([u, z]) => [u * 0.1, 800 - z * 0.1], toModel: (sx, sy) => [sx / 0.1, (800 - sy) / 0.1], schedule() {} };
  const at = (u, z) => ({ button: 0, sx: u * 0.1, sy: 800 - z * 0.1, p: [u, z], raw: [u, z] });
  app.ui.activeView = sec;
  app.selection = new Set([fid]);
  const { FacadeGridTool, facadeViewMap } = tools[0];
  ok(facadeViewMap(sec, app.regen.get(fid))?.kind === 'section', 'an elevation that sees the facade side-on can edit its grid');
  const t = new FacadeGridTool(fid, 'addV');
  app.ui.setTool(t);
  t.onDown(at(2500, 2000), sec);
  ok(lay().lines.v.some((l) => near(l.at, 2500)), 'Edit Facade Grid > Vertical Line: a click adds a line at 2500');
  t.setMode('segments');
  const before = lay().panels.length;
  t.onDown(at(3000, 2200), sec);
  ok(lay().panels.length === before - 1, 'Segments On/Off: a click on a segment takes it out');
  t.setMode('panels');
  t.onDown(at(5200, 700), sec);
  ok(lay().counts.solid === 1, 'Panels: a click makes a glass panel solid');
  t.setMode('select');
  t.onDown(at(4500, 700), sec);
  ok(t.sel?.dir === 'v', 'Select Lines: a click picks a line');
  t.onMove(at(4800, 700), sec);
  t.onUp(at(4800, 700), sec);
  ok(lay().lines.v.some((l) => near(l.at, 4800)) && !lay().lines.v.some((l) => near(l.at, 4500)), 'dragging it moves it (to 4800)');
  t.onKey({ key: 'Delete', preventDefault() {} });
  ok(!lay().lines.v.some((l) => near(l.at, 4800)), 'Delete removes it');
  ok(t.options().length > 3 && t.contextTab().panels.length === 3, 'its Tool Options and ribbon tab');
  app.ui.setTool(null);
  doc.run('Reset', () => FE.resetFacadeGrid(doc, fid));

  // Roof by Profile in a section
  const { RoofProfileTool, RoofFaceTool } = tools[1];
  const sec2 = { ...sec, geometry: () => ({ a: [0, 60000], d: [1, 0], look: [0, 1] }), cursor: null };
  app.ui.activeView = sec2;
  const rp = new RoofProfileTool();
  app.ui.setTool(rp);
  // without depths set by hand, a new roof runs across the building, along the view
  {
    const fit = new RoofProfileTool();
    fit.userDepth = false;
    app.ui.setTool(fit);
    for (const [u, z] of [[0, 3000], [3000, 4500], [6000, 3000]]) fit.onDown(at(u, z), sec2);
    fit.onKey({ key: 'Enter', preventDefault() {} });
    const f = doc.byCat('roof').filter((r) => r.form === 'profile').pop();
    let lo = Infinity, hi = -Infinity;
    for (const e of doc.elements()) {
      if (!['wall', 'floor', 'column', 'acolumn'].includes(e.cat) && !(e.cat === 'roof' && e.id !== f?.id)) continue;
      const b = app.regen.get(e.id)?.bbox;
      if (b) { lo = Math.min(lo, b.minY - 60000); hi = Math.max(hi, b.maxY - 60000); }
    }
    ok(f && near(f.depth0, lo, 1) && near(f.depth1, hi, 1), `with no depths set, Roof by Profile runs across the building (${f?.depth0} to ${f?.depth1})`);
    if (f) doc.run('Delete', () => doc.removeEl ? doc.removeEl(f.id) : doc.remove('elements', f.id));
    app.ui.setTool(null);
  }
  app.ui.setTool(rp);
  rp.depth0 = 500; rp.depth1 = 5500; rp.userDepth = true; // as typed in Tool Options
  for (const [u, z] of [[0, 3000], [3000, 4500], [6000, 3000]]) rp.onDown(at(u, z), sec2);
  const n0 = doc.byCat('roof').length;
  rp.onKey({ key: 'Enter', preventDefault() {} });
  const made = doc.byCat('roof').filter((r) => r.form === 'profile').pop();
  ok(doc.byCat('roof').length === n0 + 1 && made.levelId === L2.id && same(made.pts.flat(), [0, 0, 3000, 1500, 6000, 0]) && made.depth0 === 500, 'Roof by Profile: three clicks and Enter make a gable roof on Storey 2');
  ok(near(app.regen.get(made.id).bottomAt([3000, 63000]), 4500), 'its ridge is where it was clicked');
  // edit it: drag the ridge point up
  app.ui.setTool(null);
  app.selection = new Set([made.id]);
  const ed = new RoofProfileTool(made.id);
  app.ui.setTool(ed);
  ed.onDown(at(3000, 4500), sec2);
  ed.onMove({ ...at(3000, 5000) }, sec2);
  ed.onUp();
  ed.finishLine();
  ok(near(app.regen.get(made.id).bottomAt([3000, 63000]), 5000), 'Edit Roof Profile: the ridge dragged up to 5000');

  // Roof on Face: a click on a mass's top in 3D
  let mid;
  doc.run('Mass', () => { mid = doc.addEl({ cat: 'mass', levelId: L1.id, gen: { type: 'box', c: [0, 80000], L: 10000, W: 10000 }, floors: 2, fn: 'office' }).id; });
  const tris = R.elementTriangles(app.regen, mid);
  const top = tris.find((tr) => { const n = R.upNormal(tr); return n && n[2] > 0.99 && tr.every((q) => q[2] > 5000); });
  const arr = new Float32Array(top.flat());
  const c = [(top[0][0] + top[1][0] + top[2][0]) / 3, (top[0][1] + top[1][1] + top[2][1]) / 3, top[0][2]];
  const v3 = { kind: '3d', pick: () => ({ object: { userData: { id: mid }, geometry: { attributes: { position: { array: arr } } } }, faceIndex: 0, point: { x: c[0] / 1000, y: c[1] / 1000, z: c[2] / 1000 } }) };
  app.ui.activeView = v3;
  const rf = new RoofFaceTool();
  app.ui.setTool(rf);
  rf.on3dDown(10, 10, { button: 0 }, v3);
  ok(rf.faces.length === 1 && rf.faces[0].region.length >= 2, 'Roof on Face: a click on the mass\'s top picks its whole face');
  rf.create();
  const fr = doc.byCat('roof').filter((r) => r.form === 'face').pop();
  ok(fr && near(app.regen.get(fr.id).area, 1e8, 10) && fr.faces[0].host === mid, 'Create Roof makes a 10 x 10 m roof on it');

  // Edge Profile in a plan
  let sid;
  doc.run('Slab', () => { sid = doc.addEl({ cat: 'floor', typeId: 'ft-rcc150', levelId: L2.id, offset: 0, boundary: [[0, 90000], [5000, 90000], [5000, 94000], [0, 94000]], holes: [] }).id; });
  const plan = { kind: 'plan', k: 0.1, view: { levelId: L2.id }, schedule() {} };
  app.ui.activeView = plan;
  const { EdgeProfileTool } = tools[2];
  const ep = new EdgeProfileTool();
  app.ui.setTool(ep);
  ep.onDown({ button: 0, raw: [2500, 90020], p: [2500, 90020] }, plan);
  ep.onDown({ button: 0, raw: [4990, 92000], p: [4990, 92000] }, plan);
  ok(ep.count === 2, 'Edge Profile: two clicks pick two edges of the slab');
  ep.create();
  const made2 = doc.byCat('slabEdge').find((e) => e.hostId === sid);
  ok(made2 && near(app.regen.get(made2.id).length, 9000) && made2.typeId === 'ep-upstand', 'Finish makes one 9 m Edge Profile round the corner');
  app.ui.setTool(null);
  ok(!toasts.some((m) => /not|failed/i.test(m)), `no warnings on the way (${toasts.join(' | ')})`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
