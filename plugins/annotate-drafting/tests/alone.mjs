// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Drafting as a plugin: what it adds (2D lines, hatch areas, text, 2D symbols, keynotes and riser
// numbers, with their properties, drawing and commands; the project's keynote list; 2D views and
// legends), what a project keeps when it is not loaded, and that loading it again brings it all
// back.
// node plugins/annotate-drafting/tests/alone.mjs
import { requirers, dependants } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, viewParams } = await import('../../../src/model/params.js');
const { CATS } = await import('../../../src/model/categories.js');
const { buildPlan, sectionGeometry } = await import('../../../src/views/display.js');
const { viewportInfo, viewportPaperItems } = await import('../../../src/views/paper.js');
const { buildSection } = await import('../../views-sections/sectionView.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { draftingView, legendView } = await import('../views.js');
const { buildDrafting } = await import('../draftingView.js');
const { legendKinds, legendLayout } = await import('../legend.js');
const { setKeynoteList, keynoteList } = await import('../keynotes.js');
const { TextTool } = await import('../tools.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'adraft1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool(t) { app.tool = t; }, setSelection() {}, setPrompt() {}, refreshRibbon() {}, refreshOptions() {}, openView() {} };
app.selection = new Set();
// what is said on the console while something is drawn (a drawing that fails says so there)
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const sampleText = doc.byCat('text')[0];
const plan = doc.view(sampleText.viewId);
const sec = [...doc.c.views.values()].find((v) => v.kind === 'section');
const wall = doc.byCat('wall')[0], stair = doc.byCat('stair')[0];
const built = () => buildPlan(doc, regen, doc.view(plan.id));
const secItems = () => { const v = doc.view(sec.id); return buildSection(doc, regen, v, sectionGeometry(doc, regen, v)).items; };
const of = (items, id) => items.filter((it) => it.id === id);
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };
// (what is laid out on paper is kept until the project changes: an edit and its undo)
const touch = () => { doc.run('Touch', () => doc.patch('views', plan.id, { name: `${plan.name}.` })); doc.undo(); };

const CLASSES = ['text', 'dline', 'region', 'symbol', 'keynote', 'riserNum'];
const COMMANDS = ['dline', 'region', 'symbol2d', 'breakLine', 'text', 'textLeader', 'addLeader', 'removeLeaders', 'straightenLeader', 'reattachLeader',
  'keynoteTag', 'freeKeynote', 'keynoteList', 'keynoteLegend', 'riserNumber', 'draftingView', 'legend'];
const KINDS = ['drafting', 'legend'];
const all = () => CLASSES.every((c) => CATS[c] && INSTANCE[c] && reg.annotations.has(c)) && COMMANDS.every((id) => commands.get(id)) && KINDS.every((k) => reg.viewKinds.has(k))
  && reg.sketchKinds.has('region') && reg.keynoteLists.has('list') && reg.legendKinds.has('keynotes');
const none = () => !CLASSES.some((c) => CATS[c] || INSTANCE[c] || reg.annotations.has(c)) && !COMMANDS.some((id) => commands.get(id)) && !KINDS.some((k) => reg.viewKinds.has(k))
  && !reg.sketchKinds.has('region') && !reg.keynoteLists.has('list') && !reg.legendKinds.has('keynotes');
const keynoteRow = () => INSTANCE.wall.find((p) => p.key === 'keynote');

// ------------------------------------------------ with the plugin
let note, line, hatch, brk, key, risers, secNote, dv, dvNote, symbols, keys;
{
  ok(all() && CLASSES.every((c) => CATS[c].viewSpecific) && typeof CATS.text.viewGrips === 'function' && CATS.keynote.viewGripsOnly === true,
    'the six classes are there, each a view\'s own, with their drawing and commands; the two kinds of view, the hatch area\'s sketch, the keynote list and its legend');
  ok(INSTANCE.text.some((p) => p.key === 'text') && INSTANCE.dline.some((p) => p.key === 'length') && INSTANCE.keynote.some((p) => p.key === 'show') && INSTANCE.riserNum.length > 0 && INSTANCE.region.length > 0 && INSTANCE.symbol.length > 0,
    'text, 2D lines, hatch areas, 2D symbols, keynotes and riser numbers have their properties');
  ok(of(built().items, sampleText.id).some((it) => it.t === 'text' && it.text === sampleText.text), `the sample's text note is drawn in its plan ("${sampleText.text}")`);
  // the project's keynotes, and the Keynote row every element shows
  doc.run('Keynotes', () => { setKeynoteList(doc, [{ key: 'A1', text: 'Blockwork' }, { key: 'A2', text: 'Plaster' }]); doc.setEl(wall.id, { keynote: 'A1' }); });
  const choices = reg.keynoteChoices(doc);
  ok(keynoteList(doc).length === 2 && choices.length === 3 && choices[0].join() === ',None' && choices.some(([k]) => k === 'A1') && keynoteRow().when() === true && keynoteRow().options({ doc }).length === 3,
    'the project keeps its Keynote List, and the Keynote row of an element offers it');
  // one of each in the plan; a note in the section
  doc.run('Draft', () => {
    note = doc.addEl({ cat: 'text', viewId: plan.id, p: [3000, 9000], text: 'CHECK ON SITE', size: 2.5, leaders: [{ end: [-800, -600] }] });
    line = doc.addEl({ cat: 'dline', viewId: plan.id, a: [1000, 9500], b: [2500, 9500] });
    hatch = doc.addEl({ cat: 'region', viewId: plan.id, boundary: [[4000, 9000], [5000, 9000], [5000, 9800], [4000, 9800]] });
    brk = doc.addEl({ cat: 'symbol', viewId: plan.id, kind: 'break', a: [6000, 9000], b: [7000, 9000] });
    key = doc.addEl({ cat: 'keynote', viewId: plan.id, hostId: wall.id, p: [8000, 9500], show: 'keytext', leaders: [{ end: [-500, -500] }] });
    risers = doc.addEl({ cat: 'riserNum', viewId: plan.id, hostId: stair.id });
    secNote = doc.addEl({ cat: 'text', viewId: sec.id, p: [1000, 3000], text: 'SECTION NOTE' });
  });
  const b = built();
  ok(of(b.items, note.id).some((it) => it.t === 'text' && it.text === 'CHECK ON SITE') && of(b.items, note.id).some((it) => it.t === 'pl' || it.t === 'line'), 'a text note draws its text and its leader');
  ok(of(b.items, line.id).length >= 1 && b.snaps.segs.some((s) => s.id === line.id) && of(b.items, hatch.id).some((it) => it.t === 'shapes') && of(b.items, brk.id).length >= 1,
    'a 2D line (the pointer snaps to it), a hatch area and a Break Line are drawn');
  ok(of(b.items, key.id).some((it) => it.t === 'text' && it.text === 'A1') && of(b.items, key.id).some((it) => it.t === 'text' && it.text === 'Blockwork'), 'a keynote on a wall reads the wall\'s key and its text from the list');
  ok(of(b.items, risers.id).filter((it) => it.t === 'text').length > 2, `riser numbers are written on the stair (${of(b.items, risers.id).filter((it) => it.t === 'text').length})`);
  ok(of(secItems(), secNote.id).some((it) => it.text === 'SECTION NOTE'), 'in a section a text note is drawn where it was placed');
  // a 2D view and legends
  doc.run('Views', () => {
    dv = doc.add('views', draftingView(doc, 'Typical Detail', 5));
    dvNote = doc.addEl({ cat: 'text', viewId: dv.id, p: [100, 100], text: 'DETAIL' });
    doc.addEl({ cat: 'dline', viewId: dv.id, a: [0, 0], b: [600, 0] });
    symbols = doc.add('views', legendView(doc, 'Symbols', 'symbols'));
    keys = doc.add('views', legendView(doc, 'Keynotes', 'keynotes'));
  });
  const d = buildDrafting(doc, regen, doc.view(dv.id)), rows = (v) => viewParams(doc.view(v.id)).map((p) => p.key).join();
  ok(of(d.items, dvNote.id).some((it) => it.text === 'DETAIL') && d.items.length >= 2 && rows(dv).startsWith('scale,vg,name,opening') && viewParams(doc.view(dv.id))[0].get(doc.view(dv.id)) === 5,
    'a 2D view draws what is drawn in it, at its scale (1 : 5), and has its properties');
  const kinds = legendKinds().map(([k]) => k), lay = legendLayout(doc, doc.view(keys.id));
  ok(kinds.slice(0, 3).join() === 'symbols,materials,lines' && kinds.includes('keynotes') && legendLayout(doc, doc.view(symbols.id)).items.length > 20
    && lay.items.some((it) => it.text === 'A1') && !lay.items.some((it) => it.text === 'A2') && rows(symbols).startsWith('content,vg,name,opening') && rows(keys).startsWith('content,keynoteScope,vg,name,opening'),
    `legends: symbols, materials, line styles and what plugins bring (${kinds.join(', ')}); the keynotes legend lists the keys in use, and adds its row to the legend's properties`);
  const onPaper = viewportInfo(dv.id), legendOnPaper = viewportInfo(symbols.id), placed = viewportPaperItems({ viewId: dv.id, x: 200, y: 150 });
  ok(onPaper.scale === 5 && !onPaper.legend && placed.length === onPaper.items.length && placed.length >= 2 && legendOnPaper.scale === 1 && legendOnPaper.legend === true && Math.abs(legendOnPaper.w - legendLayout(doc, doc.view(symbols.id)).w) < 1e-6,
    `on paper a 2D view is at its scale and a legend at its size (${Math.round(legendOnPaper.w)} x ${Math.round(legendOnPaper.h)} mm)`);
  ok(new TextTool().name === 'text' && commands.get('text').creates === 'text' && (!commands.get('sheetIndex') || commands.stateOf('sheetIndex').hidden === false), 'the Text tool says the class it makes; Sheet Index is offered while legends are shown');
}
// ------------------------------------------------ what is placed on an element: a keynote goes with it, riser numbers follow their stair
const { moveElements, rotateElements, mirrorElements, deleteElements } = await import('../../../src/model/ops.js');
const { noteLeaders } = await import('../leaders.js');
const near = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
{
  const at = (id) => { const k = doc.el(id); return { p: k.p, tip: noteLeaders(doc, k, 1)[0].end }; };
  let secKey, free;
  doc.run('More keynotes', () => {
    secKey = doc.addEl({ cat: 'keynote', viewId: sec.id, hostId: wall.id, p: [1500, 2000], leaders: [{ end: [-300, -300] }] });
    free = doc.addEl({ cat: 'keynote', viewId: plan.id, key: 'A2', p: [8000, 11000], leaders: [{ end: [-500, -500] }] });
  });
  const k0 = at(key.id), still = () => JSON.stringify([doc.el(secKey.id), doc.el(free.id), doc.el(risers.id)]), s0 = still();
  const numbers = () => of(built().items, risers.id).filter((it) => it.t === 'text').map((it) => it.p);
  ok(CATS.riserNum.byHost === true && !CATS.keynote.byHost && INSTANCE.keynote.find((p) => p.key === 'key').readonlyIf(doc.el(key.id)) === true,
    'riser numbers say they are placed by their stair; a keynote has a point of its own, and one on an element reads its key from the element');
  doc.run('Move', () => moveElements([wall.id], [700, -300]));
  const k1 = at(key.id);
  ok(near(k1.p, [k0.p[0] + 700, k0.p[1] - 300]) && near(k1.tip, [k0.tip[0] + 700, k0.tip[1] - 300]) && still() === s0,
    'a keynote placed on a wall moves with the wall, note and arrow; one in a section and a free one stay where they are');
  doc.undo();
  doc.run('Rotate', () => rotateElements([wall.id], [0, 0], Math.PI / 2));
  const k2 = at(key.id), turned = (q) => [-q[1], q[0]];
  ok(near(k2.p, turned(k0.p)) && near(k2.tip, turned(k0.tip)) && still() === s0, 'it turns with the wall: its arrow stays on the wall');
  doc.undo();
  doc.run('Mirror', () => mirrorElements([wall.id], [0, 0], [0, 1000], false));
  const k3 = at(key.id), flipped = (q) => [-q[0], q[1]];
  ok(near(k3.p, flipped(k0.p)) && near(k3.tip, flipped(k0.tip)) && still() === s0, 'and is mirrored with it');
  doc.undo();
  ok(near(at(key.id).p, k0.p) && near(at(key.id).tip, k0.tip), 'Undo puts it back with the wall, in the one step');
  const n0 = numbers();
  doc.run('Move', () => moveElements([stair.id], [500, 0]));
  const n1 = numbers();
  ok(still() === s0 && n1.length === n0.length && n1.every((p, i) => near(p, [n0[i][0] + 500, n0[i][1]])), 'riser numbers are left as they are when their stair moves, and are written on the stair where it is');
  doc.undo();
  doc.run('Delete', () => deleteElements([wall.id, stair.id]));
  ok(!doc.el(key.id) && !doc.el(secKey.id) && !doc.el(risers.id) && doc.el(free.id), 'a keynote and riser numbers go with their element when it is deleted; a free keynote stays');
  doc.undo();
  doc.run('Tidy', () => { doc.delEl(secKey.id); doc.delEl(free.id); });
}

// (tags draw their leaders with this plugin and are unloaded with it: a plan is then without both)
const ids = () => new Set([...CLASSES, 'tag'].flatMap((c) => doc.byCat(c).map((e) => e.id)));
const mine = (items) => { const s = ids(); return items.filter((x) => s.has(x.id)).length; };
const p0 = built(), s0 = secItems();
const drawnPlan = mine(p0.items), drawnSec = mine(s0), restPlan = p0.items.length - drawnPlan, restSec = s0.length - drawnSec;
const count = () => CLASSES.map((c) => doc.byCat(c).length).join();
const counted = count(), views0 = doc.c.views.size;

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('annotate-drafting'); } catch (err) { refused = err.message; }
const NEED = requirers('annotate-drafting');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
const BACK = dependants('annotate-drafting');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('annotate-drafting');
regen.reset();
{
  ok(none() && CATS.wall && reg.planDisplay.has('annotations') && reg.sectionDisplay.has('annotations'), 'without the plugin: no such classes, drawing, commands or kinds of view; a view\'s other annotations are still drawn');
  ok(project() === kept && count() === counted && doc.c.views.size === views0 && doc.view(dv.id) && doc.view(keys.id) && keynoteList(doc).length === 2 && doc.el(wall.id).keynote === 'A1',
    'the project is untouched: its notes, lines, keynotes and riser numbers, its 2D view and legends, its Keynote List and the wall\'s keynote are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).byCat('text').length === doc.byCat('text').length, 'and they are saved and opened with it');
  ok(reg.keynoteChoices(doc) === null && keynoteRow() && keynoteRow().when() === false && keynoteRow().options({ doc }).join() === ',None',
    'the Keynote row of an element is not shown, as nothing brings the list');
  let threw = '', left = null, leftSec = [];
  try { left = quiet(built); leftSec = quiet(secItems); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && mine(left.items) === 0 && left.items.length === restPlan && mine(leftSec) === 0 && leftSec.length === restSec,
    `plans and sections draw everything else as before, without them and without tags, and nothing throws or fails${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
  touch();
  ok(viewportInfo(dv.id) === null && viewportInfo(symbols.id) === null && viewportPaperItems({ viewId: dv.id, x: 200, y: 150 }).length === 0
    && (!commands.get('sheetIndex') || commands.stateOf('sheetIndex').hidden === true), 'a 2D view or a legend placed on a sheet is left out, and Sheet Index is hidden');
}

// ------------------------------------------------ and back
await plugins.activate(['annotate-drafting', ...BACK]);
regen.reset();
const p1 = built(), s1 = secItems();
ok(all() && mine(p1.items) === drawnPlan && p1.items.length === p0.items.length && mine(s1) === drawnSec && s1.length === s0.length && p1.snaps.pts.length === p0.snaps.pts.length
  && p1.items.map((x) => x.id).join() === p0.items.map((x) => x.id).join(), 'loaded again, it is all back: plans and sections draw what they drew, in the same order');
ok(keynoteRow().when() === true && reg.keynoteChoices(doc).length === 3 && buildDrafting(doc, regen, doc.view(dv.id)).items.length >= 2 && viewportInfo(dv.id)?.scale === 5
  && legendLayout(doc, doc.view(keys.id)).items.some((it) => it.text === 'A1'), 'and so are the Keynote row, the 2D view and the keynotes legend');

// ------------------------------------------------ a project saved before a keynote's element was its host
{
  const old = JSON.parse(JSON.stringify(doc.toJSON()));
  let was = 0;
  for (const el of Object.values(old.elements)) if ((el.cat === 'keynote' || el.cat === 'riserNum') && el.hostId) { el.target = el.hostId; delete el.hostId; was++; }
  const newer = plugins.opening(old, { 'annotate-drafting': { schema: 1 } });
  const after = Object.values(old.elements).filter((el) => el.cat === 'keynote' || el.cat === 'riserNum');
  ok(was === 2 && newer.size === 0 && after.filter((el) => el.hostId).length === 2 && !after.some((el) => 'target' in el),
    'a project saved before is brought up to date when it is opened: the element a keynote or riser numbers are of is their host');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
