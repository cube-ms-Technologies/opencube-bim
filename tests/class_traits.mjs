// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a class says of itself that the core asks instead of naming the class, and what of it a project keeps for
// an edition without the class's plugin: node tests/class_traits.mjs
//
//   says       a probe plugin's classes say they stay out of groups, follow the Linked models switch, are walked on
//              (or through), lie on Walk's map as a layer of the site with trees, flip by a field, snap in 3D, are
//              dimensioned at their top, are ground; an annotation of theirs goes with its host and the parts of a
//              plan share it; a bar of theirs goes with its host when that is copied (and not without it), is drawn
//              without edges in 3D and shows through its host; and the core does each
//   saved      a project saves those traits of its classes (plain values only, no functions)
//   unloaded   with the plugin unloaded, the project opened again: its elements still stay out of groups, follow
//              the switch, go with their host, are shared by parts, flip, are walked on and lie on Walk's map, and
//              its bars are copied with their host and show through it
//   file       a file's traits are read as plain values: unknown keys, functions' stand-ins and __proto__ are left out
//   offered    New Schedule offers a class that says scheduled, after the class it names or at the end, and no other
//              class of a plugin; Roof on Face goes on an element whose class says faceHost, and on no other
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { plugins, registerPlugin } = await import('../src/kernel/plugins.js');
const { newProject } = await import('../src/model/template.js');
const { Doc } = await import('../src/model/doc.js');
const { canGroup } = await import('../src/model/groups.js');
const { selectable } = await import('../src/ui/selectable.js');
const { withHostOnly } = await import('../src/model/hosts.js');
const { partShared } = await import('../src/model/viewLinks.js');
const { FLIP } = await import('../src/model/actions.js');
const { classTrait, isForeign } = await import('../src/model/foreign.js');
const { passes, radarLayers, RADAR } = await import('../src/views/walk.js');
const { View3D } = await import('../src/views/view3d.js');
const { tempDims3d } = await import('../src/tools/select.js');
const { copyElements } = await import('../src/model/ops.js');
const { scheduleClasses } = await import('../plugins/schedules/ui.js');
const { RoofFaceTool } = await import('../plugins/arch-roofs/formTools.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const LAYER = { ground: 4.5, dark: ['#101010', '#202020', 2], light: ['#e0e0e0', null, 1.5], trees: true };
registerPlugin({
  id: 'probe-traits',
  version: '1.0.0',
  activate(api) {
    api.categories.register('probeBay', {
      label: 'Probe Bays', one: 'Probe Bay', group: 'model', moves: 'point',
      groupable: false, selectSwitch: 'selLinks', walk: 'floor', walkMap: LAYER, flipField: 'flip', pointDims: 'top', ground: true,
      snaps3d: (el, g) => [[el.p, g.z1, 'center']],
    });
    api.categories.register('probeShaft', { label: 'Probe Shafts', one: 'Probe Shaft', group: 'model', walk: 'pass' });
    api.categories.register('probeBar', { label: 'Probe Bars', one: 'Probe Bar', group: 'model', byHost: true, copiesWithHost: true, edges3d: false, xrayHost: true });
    api.categories.register('probeNote', { label: 'Probe Notes', one: 'Probe Note', group: 'annotation', viewSpecific: true, byHost: true, hostOffset: 'off', partShared: true });
    api.categories.register('probeHall', { label: 'Probe Halls', one: 'Probe Hall', group: 'model', scheduled: true, faceHost: true });
    api.categories.register('probeWing', { label: 'Probe Wings', one: 'Probe Wing', group: 'model', scheduled: 'probeHall' });
  },
});
await plugins.activate(['probe-traits']);

const doc = newProject({ clientId: 'traits1', user: 'Tester' });
const geos = new Map();
app.doc = doc; app.regen = { get: (id) => geos.get(id) || null }; app.prefs = {}; app.selection = new Set();
const [L1] = doc.levels();
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan');
let bay, note, bar;
doc.run('Probe', () => {
  bay = doc.addEl({ cat: 'probeBay', levelId: L1.id, p: [1000, 2000] }).id;
  doc.addEl({ cat: 'probeShaft', levelId: L1.id, p: [0, 0] }).id;
  note = doc.addEl({ cat: 'probeNote', viewId: plan.id, hostId: bay, off: [500, 500] }).id;
  bar = doc.addEl({ cat: 'probeBar', levelId: L1.id, hostId: bay }).id;
  doc.addEl({ cat: 'grid', name: 'A', a: [0, -5000], b: [0, 5000] });
});
geos.set(bay, { p: [1000, 2000], z0: 0, z1: 1200 });

// what the classes say, and the core does
const says = (d) => {
  const out = [];
  if (canGroup(d.el(bay))) out.push('grouped');
  app.prefs.selLinks = false; if (selectable(bay)) out.push('selected with Linked models off'); app.prefs.selLinks = true;
  if (!selectable(bay)) out.push('not selected with Linked models on');
  if (!withHostOnly(d.el(note))) out.push('note not with its host');
  if (!partShared('probeNote', d)) out.push('note not shared by parts');
  if (!passes('probeShaft') || passes('probeBay')) out.push('walk passes wrongly');
  const L = radarLayers(RADAR.dark, 'dark', d), ord = L.order;
  if (!(ord.indexOf('probeBay') > ord.indexOf('parking') && ord.indexOf('probeBay') < ord.indexOf('planting'))) out.push(`map order (${ord.slice(0, 4).join(', ')})`);
  if (!same(L.site.probeBay, LAYER.dark) || !L.trees.has('probeBay') || !same(radarLayers(RADAR.light, 'light', d).site.probeBay, LAYER.light)) out.push('map style');
  return out;
};
app.doc = doc;
// a bar: seen through its host in 3D, drawn without edges, and copied with its host, not without it
const hosted = (d) => {
  const out = [];
  const v3 = [...d.c.views.values()].find((v) => v.kind === '3d') || { id: 'v3', kind: '3d' };
  const hosts = Object.assign(Object.create(View3D.prototype), { temp: null, xrayCache: null }).xrayHosts(v3);
  if (!hosts?.has(bay) || hosts.size !== 1) out.push(`hosts seen through: ${JSON.stringify([...(hosts || [])])}`);
  if (classTrait(d, 'probeBar', 'edges3d') !== false) out.push('edges');
  let map;
  d.run('Copy', () => { map = copyElements([bay], [0, 8000]); });
  if (!map.get(bar) || d.el(map.get(bar))?.hostId !== map.get(bay)) out.push('the bar is not copied with its host');
  d.undo();
  d.run('Copy the bar', () => { map = copyElements([bar], [0, 8000]); });
  if (map.size) { out.push('the bar is copied without its host'); d.undo(); }
  return out;
};
let wrong = says(doc);
ok(!wrong.length, `the classes say how the core treats their elements, and it does (${wrong.join('; ') || 'all as said'})`);
wrong = hosted(doc);
ok(!wrong.length, `a bar goes with its host when that is copied, is drawn without edges and shows through its host, as its class says (${wrong.join('; ') || 'all as said'})`);
{
  const r = FLIP.run({ ids: [bay] }, { doc, app, regen: app.regen });
  ok(r.flipped === 1 && doc.el(bay).flip === true, 'Flip turns the field the class names');
  doc.run('Back', () => doc.setEl(bay, { flip: undefined }));
}
{
  app.ui = null;
  const v = Object.assign(Object.create(View3D.prototype), { pts3d: null });
  const pts = v.snapPts3d().filter((q) => q.id === bay);
  ok(pts.length === 1 && same(pts[0].p, [1000, 2000]) && pts[0].z === 1200 && pts[0].kind === 'center', `its points snap in 3D, as its class says (${JSON.stringify(pts[0] || null)})`);
  const g = Object.assign(Object.create(View3D.prototype), { pick: () => ({ object: { userData: { id: bay } }, point: { z: 1.2 } }) });
  ok(g.groundUnder(0, 0) === 1200, 'what is placed on the ground lands on it, as its class says it is ground');
  const dims = tempDims3d(bay, {});
  ok(dims.length >= 1 && dims.every((d) => d.a[2] === 1200 && d.b[2] === 1200) && dims.some((d) => d.value === 1000), `it is dimensioned to the grid, at its top (${dims.map((d) => `${d.value} at ${d.a[2]}`).join(', ')})`);
}

// what a project keeps of its classes
// what New Schedule offers, and what Roof on Face goes on
{
  const cats = scheduleClasses();
  ok(cats.includes('probeHall') && cats.indexOf('probeWing') === cats.indexOf('probeHall') + 1 && !cats.some((c) => ['probeBay', 'probeShaft', 'probeBar', 'probeNote'].includes(c)),
    `New Schedule offers the classes that say scheduled, each after the class it names, and no other (${cats.join(', ')})`);
  let hall, wing;
  doc.run('Probe faces', () => {
    hall = doc.addEl({ cat: 'probeHall', levelId: L1.id, p: [0, 0] }).id;
    wing = doc.addEl({ cat: 'probeWing', levelId: L1.id, p: [0, 0] }).id;
  });
  const at = (id) => RoofFaceTool.prototype.faceAt.call({}, { pick: () => ({ object: { userData: { id }, geometry: null }, faceIndex: 0 }) }, 0, 0);
  ok(at(hall) === null && at(wing)?.error, 'Roof on Face goes on an element whose class says faceHost (no face here, so nothing yet), and not on another');
  doc.run('Probe faces gone', () => { doc.delEl(hall); doc.delEl(wing); });
}

const json = JSON.parse(JSON.stringify(doc.toJSON()));
const traits = json.meta?.plugins?.traits || {};
ok(same(traits.probeBay, { groupable: false, selectSwitch: 'selLinks', flipField: 'flip', walk: 'floor', walkMap: LAYER }) && same(traits.probeNote, { hostOffset: 'off', partShared: true }) && same(traits.probeShaft, { walk: 'pass' })
  && same(traits.probeBar, { copiesWithHost: true, edges3d: false, xrayHost: true }),
  `the project saves its classes' traits, plain values only (${JSON.stringify(traits)})`);

// the plugin unloaded: the project opened again
await plugins.deactivate('probe-traits');
const again = new Doc(json, { clientId: 'traits2' });
app.doc = again;
ok(isForeign(again.el(bay)) && classTrait(again, 'probeBay', 'groupable') === false, 'unloaded, its elements are of a class not here, and what the project saved of it is read');
wrong = says(again);
ok(!wrong.length, `its elements are treated as the plugin would have them (${wrong.join('; ') || 'all as saved'})`);
wrong = hosted(again);
ok(!wrong.length, `its bars still go with their host, are drawn without edges and show through it (${wrong.join('; ') || 'all as saved'})`);
{
  const r = FLIP.run({ ids: [bay] }, { doc: again, app, regen: app.regen });
  ok(r.flipped === 1 && again.el(bay).flip === true, 'Flip still turns the field the class named');
}
ok(same(JSON.parse(JSON.stringify(again.toJSON())).meta.plugins.traits, traits), 'saved again here, the project keeps what it said of the classes');

// a file's traits are anyone's
const odd = structuredClone(json);
odd.meta.plugins.traits = JSON.parse('{"__proto__": {"groupable": false}, "probeBay": {"groupable": false, "walk": {"a": [1, {"b": "x"}]}, "secret": "x", "walkMap": "fitting"}, "probeNote": "not an object"}');
const d3 = new Doc(odd, { clientId: 'traits3' });
ok(same(d3.fileTraits.probeBay, { groupable: false, walk: { a: [1, { b: 'x' }] }, walkMap: 'fitting' }) && !d3.fileTraits.probeNote && !Object.hasOwn(d3.fileTraits, '__proto__') && classTrait(d3, 'wallLike', 'groupable') === undefined && ({}).groupable === undefined,
  `a file's traits keep the known keys with plain values, and nothing else (${JSON.stringify(d3.fileTraits)})`);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
