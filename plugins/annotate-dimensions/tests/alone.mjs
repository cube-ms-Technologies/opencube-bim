// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Dimensions, spot heights, Slope Indicators and Coordinate Labels as a plugin: what it adds (the
// four classes with their properties, how each draws in plans and sections, their tools), what a
// project keeps when it is not loaded, and that loading it again brings it all back.
// node plugins/annotate-dimensions/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE } = await import('../../../src/model/params.js');
const { CATS } = await import('../../../src/model/categories.js');
const { fmtElev } = await import('../../../src/core/units.js');
const { buildPlan, sectionGeometry } = await import('../../../src/views/display.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { DimTool, SpotTool } = await import('../tools.js');
const { coordValues } = await import('../draw.js');
const { constraints } = await import('../constraints.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'adim1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection() {}, setPrompt() {}, refreshRibbon() {}, refreshOptions() {} };
app.selection = new Set();
// what is said on the console while something is drawn (a drawing that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const dims = doc.byCat('dim');
const plan = doc.view(dims[0].viewId);
const L1 = doc.el(plan.levelId);
const sec = [...doc.c.views.values()].find((v) => v.kind === 'section');
const built = () => buildPlan(doc, regen, doc.view(plan.id));
const secItems = () => { const v = doc.view(sec.id); return buildSection(doc, regen, v, sectionGeometry(doc, regen, v)).items; };
const of = (items, id) => items.filter((it) => it.id === id);
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };

const CLASSES = ['dim', 'spot', 'slope', 'coord'];
const COMMANDS = ['dim', 'spot', 'spotSlope', 'spotCoord'];
const all = () => CLASSES.every((c) => CATS[c] && INSTANCE[c] && reg.annotations.has(c)) && COMMANDS.every((id) => commands.get(id));
const none = () => !CLASSES.some((c) => CATS[c] || INSTANCE[c] || reg.annotations.has(c)) && !COMMANDS.some((id) => commands.get(id));

// ------------------------------------------------ with the plugin
let spot, slope, coord, secSpot;
const MC = !!constraints.equal; // (locked lengths and equal spacing: a plugin may fill them in, ./constraints.js)
{
  ok(all() && CLASSES.every((c) => CATS[c].viewSpecific) && Object.keys(CATS).indexOf('dim') < Object.keys(CATS).indexOf('spot') && Object.keys(CATS).indexOf('slope') < Object.keys(CATS).indexOf('coord'),
    'the four classes are there, each a view\'s own, in their places in the list, with their drawing and commands');
  // (model constraints add Equal Spacing and Locked to a dimension: an edition may not have them)
  ok((MC ? INSTANCE.dim.map((p) => p.key).slice(0, 2).join() === 'eq,locked' : !INSTANCE.dim.some((p) => p.key === 'eq' || p.key === 'locked')) && INSTANCE.spot[0].key === 'prefix' && INSTANCE.slope.map((p) => p.key).slice(0, 2).join() === 'mode,len' && INSTANCE.coord[0].key === 'elev',
    `a spot height, a Slope Indicator and a Coordinate Label have their properties; a dimension has ${MC ? 'Equal Spacing and Locked, which this edition adds' : 'neither Equal Spacing nor Locked, which this edition does not add'}`);
  // the sample's dimensions: a line, a witness line and a tick at each reference, a text on each segment
  const d = dims[0], it = of(built().items, d.id);
  const texts = it.filter((x) => x.t === 'text').map((x) => x.text);
  ok(dims.length === 2 && it.length === 1 + d.refs.length * 2 + (d.refs.length - 1) && texts.length === d.refs.length - 1 && texts.every((t) => /6000|6\.0/.test(t)),
    `a dimension between ${d.refs.length} grids draws its line, its witness lines and ticks, and ${texts.length} lengths (${texts[0]} each)`);
  doc.run('EQ', () => doc.setEl(d.id, { eq: true }));
  if (MC) ok(of(built().items, d.id).filter((x) => x.t === 'text').every((x) => x.text === 'EQ'), 'with Equal Spacing on, equal segments read EQ (this edition has the constraints)');
  else ok(of(built().items, d.id).filter((x) => x.t === 'text').map((x) => x.text).join() === texts.join(), 'with Equal Spacing on (from a project made where model constraints are), the segments still read their lengths');
  doc.undo();
  // a spot height, a slope indicator and a coordinate label on the first storey's slab
  doc.run('Annotate', () => {
    spot = doc.addEl({ cat: 'spot', viewId: plan.id, p: [3000, 3000], prefix: 'FFL' });
    slope = doc.addEl({ cat: 'slope', viewId: plan.id, p: [5000, 3000] });
    coord = doc.addEl({ cat: 'coord', viewId: plan.id, p: [7000, 3000], elev: true });
    secSpot = doc.addEl({ cat: 'spot', viewId: sec.id, p: [1000, 3000] });
  });
  const b = built(), c = coordValues(doc, [7000, 3000]);
  const spotText = of(b.items, spot.id)[0]?.text, slopeText = of(b.items, slope.id).find((x) => x.t === 'text')?.text, coordTexts = of(b.items, coord.id).filter((x) => x.t === 'text').map((x) => x.text);
  ok(spotText === `FFL ${fmtElev(L1.elevation)}` && of(b.items, spot.id)[0].t === 'spot', `a spot height on the slab reads the slab's top, after its prefix ("${spotText}")`);
  ok(of(b.items, slope.id).length === 3 && slopeText === 'Level' && b.snaps.pts.some((s) => s.id === slope.id && s.kind === 'end'), 'a Slope Indicator on a flat slab draws its arrow and reads Level; the pointer snaps to it');
  ok(coordTexts.length === 3 && coordTexts[0] === `N ${c.n}` && coordTexts[1] === `E ${c.e}` && coordTexts[2].startsWith('EL '), `a Coordinate Label reads its northing, easting and height (${coordTexts.join(', ')})`);
  const s = of(secItems(), secSpot.id);
  ok(s.length === 1 && s[0].text === fmtElev(3000) && !secItems().some((x) => x.cat === 'slope' || x.cat === 'coord'), 'in a section a spot height reads the height it is at');
  // the tools
  const n0 = doc.byCat('spot').length;
  new SpotTool().onDown({ p: [9000, 3000] }, { id: plan.id });
  ok(doc.byCat('spot').length === n0 + 1 && doc.byCat('spot').at(-1).viewId === plan.id && new DimTool().name === 'dim' && commands.get('dim').creates === 'dim', 'the Spot Height tool places one where it is clicked; Dimension says the class it makes');
  doc.undo();
}
const ids = () => new Set([...CLASSES.flatMap((c) => doc.byCat(c).map((e) => e.id))]);
const mine = (items) => { const s = ids(); return items.filter((x) => s.has(x.id)).length; };
const p0 = built(), s0 = secItems();
const drawnPlan = mine(p0.items), drawnSec = mine(s0), restPlan = p0.items.length - drawnPlan, restSec = s0.length - drawnSec, snaps0 = p0.snaps.pts.length;

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('annotate-dimensions'); } catch (err) { refused = err.message; }
const NEED = requirers('annotate-dimensions');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('annotate-dimensions');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('annotate-dimensions');
regen.reset();
{
  ok(none() && CATS.text && reg.sectionDisplay.has('annotations') && reg.planDisplay.has('annotations'), 'without the plugin: no such classes, drawing or commands; a view\'s other annotations are still drawn');
  ok(project() === kept && doc.byCat('dim').length === dims.length && doc.el(spot.id) && doc.el(slope.id) && doc.el(coord.id), 'the project is untouched: its dimensions and labels are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('dim').length === dims.length, 'and they are saved and opened with it');
  let threw = '', left = null, leftSec = [];
  try { left = quiet(built); leftSec = quiet(secItems); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && mine(left.items) === 0 && left.items.length === restPlan && mine(leftSec) === 0 && leftSec.length === restSec && left.snaps.pts.length === snaps0 - 1,
    `plans and sections draw everything else as before, without them, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
}

// ------------------------------------------------ and back
await plugins.activate(['annotate-dimensions', ...BACK]);
regen.reset();
const p1 = built(), s1 = secItems();
ok(all() && mine(p1.items) === drawnPlan && p1.items.length === p0.items.length && mine(s1) === drawnSec && s1.length === s0.length && p1.snaps.pts.length === snaps0
  && p1.items.map((x) => x.id).join() === p0.items.map((x) => x.id).join(), 'loaded again, it is all back: plans and sections draw what they drew, in the same order');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
