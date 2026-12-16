// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP through IFC4: export (segments, fittings, terminals, equipment, systems, ports), validation
// with ifcopenshell, and re-import as native MEP elements.
// Run:  node plugins/mep-core/tests/mep_ifc.mjs        (set IFC_VALIDATE=0 to skip the ifcopenshell checks)
import { ROOT } from '../../../tests/harness.mjs';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../../../src/model/template.js');
// (flows are worked out by services engineering: an edition without it, the open one, has none)
const { networkSteps } = await import('../network.js');
const FLOWS = networkSteps.all().length > 0; // (flows are worked out by a step a plugin adds to the network, where the edition has one)
const { Regen } = await import('../../../src/geometry/regen.js');
const { ensureMEP, RUN_CATS, COMP_CATS } = await import('../catalog.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { importIFC } = await import('../../io-ifc-import/ifcImport.js');
const { partsFor } = await import('../../../src/geometry/solids.js');

const require = createRequire(import.meta.url);
const W = require('../../../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();
const IFC = { api, W };

// IFC_PYTHON: full path to a Python with ifcopenshell 0.9. OPENCUBE_SAMPLES: a folder of IFC files from other
// programs, with the MEP files in its mep folder.
const PY = (await import('../../../tests/support.mjs')).ifcPython() || '';
const SAMPLES = process.env.OPENCUBE_SAMPLES ? `${process.env.OPENCUBE_SAMPLES}/mep` : '';
// networks: connected runs the app should rebuild. The water file's one system runs through a pump
// and two tanks, which have no built-in type and stay generic, so it splits into three there.
const EXTERNAL = SAMPLES ? [{ path: `${SAMPLES}/office_hvac_MECH.ifc`, networks: 2 }, { path: `${SAMPLES}/two_storey_water_PLUMB.ifc`, networks: 3 }] : [];
if (!SAMPLES) console.log('SKIP the MEP files from another exporter (OPENCUBE_SAMPLES not set)');
const OUT = new URL('tests/out/', ROOT);
mkdirSync(OUT, { recursive: true });

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const near = (a, b, t = 1) => Math.abs(a - b) <= t;
const d3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const who = { clientId: 'mepifc', user: 'MEP IFC Test' };
const ALL_CATS = [...RUN_CATS, ...COMP_CATS];
const countCats = (doc) => Object.fromEntries(ALL_CATS.map((c) => [c, doc.byCat(c).length]));
const fmt = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ');
const bag = (list) => list.slice().sort().join(' | ');

// ---------------------------------------------------------------- the scenario
// tests/mep.mjs: AHU, supply ducts with a riser, a tee and elbows, two diffusers, a cold water
// pipe with a drop, a cable tray with a turn. Plus one of every other run and component type:
// a transition, a round outdoor air duct, a sloped PVC sanitary pipe, conduit, a water heater
// feeding a basin (DHW with equipment, so flow directions), and every terminal/fixture/device.
function buildScenario() {
  const doc = newProject(who);
  ensureMEP(doc);
  const [L1] = doc.levels();
  const lv = L1.id;
  const ids = {};
  doc.run('scenario', () => {
    const D = (a, b, off = 3000, extra = {}) => doc.addEl({ cat: 'duct', typeId: 'dut-rect', levelId: lv, a, b, offA: off, offB: off, w: 600, h: 400, system: 'sys-sa', ...extra }).id;
    const P = (a, b, offA, offB, extra = {}) => doc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: lv, a, b, offA, offB, d: 50, system: 'sys-dcw', ...extra }).id;
    const C = (typeId, p, extra = {}) => doc.addEl({ cat: doc.type(typeId).cat, typeId, levelId: lv, p, rot: 0, offset: doc.type(typeId).offset ?? 0, ...extra }).id;
    // --- tests/mep.mjs
    ids.ahu = C('me-ahu', [0, 0], { offset: 0 });
    ids.riser = D([700, 0], [700, 0], 1400, { offB: 3000 });
    ids.d1 = D([700, 0], [6000, 0]);
    ids.d2 = D([6000, 0], [12000, 0]);
    ids.br = D([6000, 0], [6000, 5000], 3000, { w: 400, h: 300 });
    ids.d3 = D([12000, 0], [12000, -4000]);
    ids.drop = D([6000, 5000], [6000, 5000], 3000, { offB: 2900, w: 400, h: 300 });
    ids.t1 = C('at-sd600', [6000, 5000], { offset: 2700, flow: 150 });
    ids.t2 = C('at-sd600', [12000, -4000], { offset: 2800, flow: 200 });
    ids.p1 = P([0, 3000], [4000, 3000], 3200, 3200);
    ids.p2 = P([4000, 3000], [4000, 3000], 3200, 1000);
    ids.tray = doc.addEl({ cat: 'cableTray', typeId: 'tt-ladder', levelId: lv, a: [0, 8000], b: [5000, 8000], offA: 3300, offB: 3300 }).id;
    ids.tray2 = doc.addEl({ cat: 'cableTray', typeId: 'tt-ladder', levelId: lv, a: [5000, 8000], b: [5000, 11000], offA: 3300, offB: 3300 }).id;
    // --- coverage
    ids.e1 = D([0, 30000], [5000, 30000], 3000, { w: 500, h: 300, system: 'sys-ea' }); // transition at 5000
    ids.e2 = D([5000, 30000], [9000, 30000], 3000, { w: 400, h: 300, system: 'sys-ea' });
    ids.o1 = doc.addEl({ cat: 'duct', typeId: 'dut-round', levelId: lv, a: [0, 36000], b: [6000, 36000], offA: 3100, offB: 3100, d: 300, system: 'sys-oa' }).id;
    ids.o2 = doc.addEl({ cat: 'duct', typeId: 'dut-round', levelId: lv, a: [6000, 36000], b: [6000, 39000], offA: 3100, offB: 3100, d: 300, system: 'sys-oa' }).id;
    ids.san = P([0, 46000], [6000, 46000], 200, 140, { typeId: 'pt-pvc', d: 100, system: 'sys-san' });
    ids.c1 = doc.addEl({ cat: 'conduit', typeId: 'cdt-emt', levelId: lv, a: [0, 42000], b: [4000, 42000], offA: 2900, offB: 2900, d: 25 }).id;
    ids.c2 = doc.addEl({ cat: 'conduit', typeId: 'cdt-emt', levelId: lv, a: [4000, 42000], b: [4000, 42000], offA: 2900, offB: 1250, d: 25 }).id;
    // water heater: cold in at (-120, 0, 1600), hot out at (120, 0, 1600); hot water to a basin
    // whose hot connector is at (80, -180, 600) from its insertion point
    ids.wh = C('me-wh', [20000, 46000], { offset: 0 });
    ids.h1 = P([20120, 46000], [20120, 46000], 1600, 2800, { typeId: 'pt-copper', d: 25, system: 'sys-dhw' });
    ids.h2 = P([20120, 46000], [25000, 46000], 2800, 2800, { typeId: 'pt-copper', d: 25, system: 'sys-dhw' });
    ids.h3 = P([25000, 46000], [25000, 46000], 2800, 600, { typeId: 'pt-copper', d: 25, system: 'sys-dhw' });
    ids.basin = C('pf-basin', [24920, 46180]);
    ids.k1 = P([19880, 46000], [19880, 46000], 1600, 3000, { typeId: 'pt-copper', d: 25 });
    ids.k2 = P([19880, 46000], [15000, 46000], 3000, 3000, { typeId: 'pt-copper', d: 25 });
    const rest = ['at-rg600', 'at-eg300', 'me-fcu', 'pf-wc', 'pf-sink', 'pf-fd', 'sp-pendent', 'lf-troffer', 'lf-down', 'lf-linear', 'ef-socket', 'ef-switch', 'ef-data', 'ee-panel'];
    rest.forEach((t, i) => { ids[t] = C(t, [i * 2500, 52000], { rot: [0, Math.PI / 2, 0.3, -2][i % 4] }); });
  });
  return { doc, ids };
}

// ---------------------------------------------------------------- helpers
function validate(file, script) {
  if (!PY || !existsSync(PY)) { console.log(`  (validation skipped for ${file})`); return; }
  const r = spawnSync(PY, ['-I', fileURLToPath(new URL(`tests/${script}`, ROOT)), file], { encoding: 'utf8', timeout: 300000 });
  const lines = `${r.stdout}`.split(/\r?\n/).filter((l) => /^(Validation|Products|Ports|Systems|Geometry|GlobalIds|MEP|RESULT)/.test(l));
  for (const l of lines) console.log(`  ${l}`);
  if (r.status !== 0) console.log(`${r.stdout}`.split(/\r?\n/).filter((l) => /^\s+(#|\[|Ifc)/.test(l)).slice(0, 20).map((l) => `  ${l}`).join('\n'), r.stderr);
  ok(r.status === 0, `ifcopenshell (${script}) validates ${file.split(/[\\/]/).pop()}`);
}
async function importInto(bytes, name) {
  const doc = newProject(who, { name, levels: [] });
  const res = await importIFC(bytes, doc, { ...IFC });
  return { doc, res };
}
const fittingKinds = (net) => bag([...net.fittings.values()].flat().map((f) => `${f.cat}:${f.kind}`));
const systemSigs = (_doc, net) => bag(net.systems.map((s) => `${s.sys?.name || s.name}: ${s.runs.length} runs, ${s.comps.length} comps, ${Math.round(s.flow * 100) / 100} L/s`));

// Compare an imported document with its source: elements, sizes, systems, fittings, flows.
function compare(src, srcRegen, doc, tag) {
  const a = countCats(src), b = countCats(doc);
  ok(JSON.stringify(a) === JSON.stringify(b), `${tag}: element counts match (${fmt(b)})`);
  const regen = new Regen(doc);
  const bad = [...doc.elements()].filter((e) => (RUN_CATS.has(e.cat) || COMP_CATS.has(e.cat)) && !regen.get(e.id));
  ok(!bad.length, `${tag}: every MEP element regenerates`);
  const sn = srcRegen.shared('mep'), dn = regen.shared('mep');
  ok(sn.systems.length === dn.systems.length, `${tag}: system count ${sn.systems.length} -> ${dn.systems.length}`);
  const ss = systemSigs(src, sn), ds = systemSigs(doc, dn);
  ok(ss === ds, `${tag}: systems keep their type, members and flow`);
  if (ss !== ds) console.log(`    source:   ${ss}\n    imported: ${ds}`);
  ok(fittingKinds(sn) === fittingKinds(dn), `${tag}: the app derives the same fittings (${[...dn.fittings.values()].flat().length})`);
  // runs: same centre line, section, type and system
  let runsOk = 0, nRuns = 0;
  const miss = [];
  for (const e of src.elements()) {
    if (!RUN_CATS.has(e.cat)) continue;
    nRuns++;
    const g = srcRegen.get(e.id);
    const m = doc.byCat(e.cat).find((x) => { const h = regen.get(x.id); return h && d3(h.A, g.A) < 1 && d3(h.B, g.B) < 1; });
    const h = m && regen.get(m.id);
    const good = m && h.shape === g.shape && near(h.w, g.w, 0.5) && near(h.h, g.h, 0.5) && h.nominal === g.nominal && m.typeId === e.typeId && h.sysId === g.sysId;
    if (good) runsOk++; else miss.push(`${e.cat} ${e.id} ${m ? `${h.shape} ${h.w}x${h.h} ${h.nominal} ${m.typeId} ${h.sysId}` : 'missing'}`);
  }
  if (miss.length) console.log(`    run mismatches: ${miss.join(' | ')}`);
  ok(runsOk === nRuns, `${tag}: runs keep centre line, size, type and system (${runsOk}/${nRuns})`);
  // components: same type, position, rotation, elevation, flow and load
  let compsOk = 0, nComps = 0;
  const cmiss = [];
  const angle = (x, y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
  for (const e of src.elements()) {
    if (!COMP_CATS.has(e.cat)) continue;
    nComps++;
    const t = src.type(e.typeId);
    const m = doc.byCat(e.cat).find((x) => x.typeId === e.typeId && Math.hypot(x.p[0] - e.p[0], x.p[1] - e.p[1]) < 1);
    const flow = (x, tt) => Number(x.flow ?? tt?.flow ?? 0);
    const good = m && angle(m.rot || 0, e.rot || 0) < 1e-4 && near(m.offset, e.offset ?? t.offset ?? 0, 0.5) && near(flow(m, doc.type(m.typeId)), flow(e, t), 0.01)
      && near(Number(m.load ?? doc.type(m.typeId)?.load ?? 0), Number(e.load ?? t.load ?? 0), 0.01);
    if (good) compsOk++; else cmiss.push(`${e.cat} ${e.typeId} ${m ? `rot ${m.rot}/${e.rot} off ${m.offset}/${e.offset} flow ${m.flow}` : 'missing'}`);
  }
  if (cmiss.length) console.log(`    component mismatches: ${cmiss.join(' | ')}`);
  ok(compsOk === nComps, `${tag}: components keep type, position, rotation, elevation and flow (${compsOk}/${nComps})`);
  return regen;
}

// ---------------------------------------------------------------- 1. export and validate
const { doc: src, ids } = buildScenario();
const srcRegen = new Regen(src);
const net = srcRegen.shared('mep');
const fitKinds = [...net.fittings.values()].flat().map((f) => f.kind);
ok(fitKinds.filter((k) => k === 'tee').length === 1 && fitKinds.includes('transition'), `scenario has tees, elbows and a transition (${bag(fitKinds)})`);
const sa = net.sysOf.get(ids.d1);
ok(sa?.name === 'Supply Air 1' && sa.comps.includes(ids.ahu) && (FLOWS ? near(sa.flow, 350) : !sa.flow), `supply system joins the AHU and both diffusers (${sa?.name}, ${sa?.flow} L/s)`);
for (const e of src.elements()) {
  if (!RUN_CATS.has(e.cat) && !COMP_CATS.has(e.cat)) continue;
  const parts = partsFor(e, srcRegen.get(e.id), 'medium');
  if (!parts.some((p) => p.pos.length)) ok(false, `${e.cat} ${e.id} has geometry`);
}

// Default export (what File > Export IFC writes): segments, fittings, components, systems,
// property sets and quantities, no ports. It passes the stock validator.
const stats = {};
const text = exportIFC(src, srcRegen, { stats });
const file = fileURLToPath(new URL('mep.ifc', OUT));
writeFileSync(file, text);
const c = stats.counts;
const nCat = (cat) => src.byCat(cat).length;
const nFit = (cats) => [...net.fittings.values()].flat().filter((f) => cats.includes(f.cat)).length;
console.log(`export: ${Math.round(text.length / 1024)} KB; ${fmt(c)}`);
ok(c.IfcDuctSegment === nCat('duct') && c.IfcPipeSegment === nCat('pipe') && c.IfcCableCarrierSegment === nCat('cableTray') + nCat('conduit'), 'one flow segment per run');
ok(c.IfcDuctFitting === nFit(['duct']) && c.IfcPipeFitting === nFit(['pipe']) && c.IfcCableCarrierFitting === nFit(['cableTray', 'conduit']), 'one flow fitting per derived fitting');
ok(c.IfcAirTerminal === 4 && c.IfcUnitaryEquipment === 2 && c.IfcBoiler === 1 && c.IfcSanitaryTerminal === 3 && c.IfcWasteTerminal === 1 && c.IfcFireSuppressionTerminal === 1
  && c.IfcLightFixture === 3 && c.IfcOutlet === 2 && c.IfcSwitchingDevice === 1 && c.IfcElectricDistributionBoard === 1, 'terminals, fixtures and equipment get their IFC classes');
const classified = net.systems.filter((s) => s.sys).length;
ok(c.IfcDistributionSystem === classified, `one IfcDistributionSystem per classified system (${c.IfcDistributionSystem})`);
ok(!text.includes('IFCDISTRIBUTIONPORT'), 'no ports unless asked for');
for (const [pre, what] of [['.BEND.', 'bends'], ['.JUNCTION.', 'junctions'], ['.TRANSITION.', 'transitions'], ['.DIFFUSER.', 'diffusers'], ['.GRILLE.', 'grilles'], ['.AIRHANDLER.', 'air handler'],
  ['.AIRCONDITIONINGUNIT.', 'fan coil'], ['.TOILETPAN.', 'WC'], ['.WASHHANDBASIN.', 'basin'], ['.FLOORWASTE.', 'floor drain'], ['.SPRINKLER.', 'sprinkler'], ['.POWEROUTLET.', 'socket'],
  ['.DATAOUTLET.', 'data outlet'], ['.TOGGLESWITCH.', 'switch'], ['.DISTRIBUTIONBOARD.', 'panel'], ['.CONDUITSEGMENT.', 'conduit'], ['.CABLETRAYSEGMENT.', 'cable tray'],
  ['.VENTILATION.', 'ventilation systems'], ['.SEWAGE.', 'sanitary system'], ['.DOMESTICHOTWATER.', 'hot water system']]) {
  if (!text.includes(pre)) ok(false, `predefined type ${pre} for ${what}`);
}
ok(/IFCPROPERTYSINGLEVALUE\('Centre Elevation',\$,IFCLENGTHMEASURE\(3000\.\)/.test(text) && /'System Name',\$,IFCLABEL\('Supply Air 1'\)/.test(text) && (!FLOWS || /'Flow',\$,IFCVOLUMETRICFLOWRATEMEASURE\(0\.35\)/.test(text))
  && /IFCQUANTITYLENGTH\('Length'/.test(text), `openCUBE_MEP property set (Size, System Name${FLOWS ? ', Flow' : ''}, Centre Elevation) and run lengths`);
validate(file, 'validate_ifc.py');
validate(file, 'validate_mep_ifc.py');

// With opts.ports: ports at every run end, fitting end and connector, connected where they meet.
// (validate_ifc.py wants a container and a body for every product, which ports do not have;
// validate_mep_ifc.py runs the same checks and checks ports as ports.)
const statsP = {};
const textPorts = exportIFC(src, srcRegen, { ports: true, stats: statsP });
const filePorts = fileURLToPath(new URL('mep_ports.ifc', OUT));
writeFileSync(filePorts, textPorts);
const cp = statsP.counts;
const expectPorts = 2 * (nCat('duct') + nCat('pipe') + nCat('cableTray') + nCat('conduit')) + [...net.fittings.values()].flat().reduce((s, f) => s + f.ends.length, 0)
  + [...src.elements()].filter((e) => COMP_CATS.has(e.cat)).reduce((s, e) => s + (srcRegen.get(e.id).conns?.length || 0), 0);
ok(cp.IfcDistributionPort === expectPorts && cp.IfcRelConnectsPorts > 0, `ports at every run end, fitting end and connector (${cp.IfcDistributionPort}), ${cp.IfcRelConnectsPorts} connections`);
ok(/IFCDISTRIBUTIONPORT\('[^']+',#\d+,'Supply Air',\$,\$,#\d+,\$,\.SOURCE\.,\.DUCT\.,\.VENTILATION\.\)/.test(textPorts), 'the AHU supply port is a ventilation source');
validate(filePorts, 'validate_mep_ifc.py');

// ---------------------------------------------------------------- 2. re-import
{
  const { doc, res } = await importInto(new TextEncoder().encode(textPorts), 'MEP round trip');
  console.log(`import: created ${fmt(res.created)}`);
  if (res.warnings.length) console.log(`  warnings: ${res.warnings.join(' | ')}`);
  ok(!res.created.generic, 'no MEP product falls back to generic geometry');
  const regen = compare(src, srcRegen, doc, 'round trip');
  const sa2 = regen.shared('mep').systems.find((s) => s.sys?.cls === 'SupplyAir');
  ok(sa2 && sa2.comps.length === 3 && (FLOWS ? near(sa2.flow, 350) : !sa2.flow), `imported supply system joins the AHU and both diffusers (${sa2?.flow} L/s)`);
  // a second export of the imported model is the same model
  const stats2 = {};
  const text2 = exportIFC(doc, regen, { ports: true, stats: stats2 });
  const file2 = fileURLToPath(new URL('mep_reimport.ifc', OUT));
  writeFileSync(file2, text2);
  const sorted = (o) => JSON.stringify(Object.entries(o).sort());
  ok(sorted(stats2.counts) === sorted(cp), 'exporting the imported model gives the same IFC content');
  if (sorted(stats2.counts) !== sorted(cp)) console.log(`    first:  ${fmt(cp)}\n    second: ${fmt(stats2.counts)}`);
  validate(file2, 'validate_mep_ifc.py');
}
{
  // no ports: runs are joined at the fittings whose end faces they meet
  const { doc, res } = await importInto(new TextEncoder().encode(text), 'MEP round trip without ports');
  console.log(`import (no ports): created ${fmt(res.created)}`);
  compare(src, srcRegen, doc, 'round trip without ports');
}

// The sample project's MEP fit-out (when it has one) comes back the same way.
{
  const { buildSampleProject } = await import('../../sample-project/sample.js');
  const sample = buildSampleProject(who);
  if ([...sample.elements()].some((e) => RUN_CATS.has(e.cat))) {
    const sRegen = new Regen(sample);
    const { doc } = await importInto(new TextEncoder().encode(exportIFC(sample, sRegen, { ports: true })), 'Sample MEP');
    compare(sample, sRegen, doc, 'sample project');
  } else console.log('SKIP the sample project (no MEP in it)');
}

// ---------------------------------------------------------------- 3. MEP files from another exporter
for (const { path, networks: expect } of EXTERNAL) {
  const name = path.split('/').pop();
  if (!existsSync(path)) { console.log(`SKIP ${name} (not found)`); continue; }
  const bytes = new Uint8Array(readFileSync(path));
  const m = api.OpenModel(bytes);
  const n = (code) => api.GetLineIDsWithType(m, code).size();
  const segs = n(W.IFCDUCTSEGMENT) + n(W.IFCPIPESEGMENT) + n(W.IFCCABLECARRIERSEGMENT);
  const comps = n(W.IFCAIRTERMINAL) + n(W.IFCUNITARYEQUIPMENT) + n(W.IFCSANITARYTERMINAL) + n(W.IFCWASTETERMINAL) + n(W.IFCBOILER);
  const fileSystems = n(W.IFCDISTRIBUTIONSYSTEM);
  api.CloseModel(m);
  const t0 = performance.now();
  const { doc, res } = await importInto(bytes, name);
  const regen = new Regen(doc);
  const cats = countCats(doc);
  const runs = cats.duct + cats.pipe + cats.cableTray + cats.conduit;
  const compN = ALL_CATS.filter((k) => COMP_CATS.has(k)).reduce((s, k) => s + cats[k], 0);
  const mnet = regen.shared('mep');
  const fits = [...mnet.fittings.values()].flat();
  console.log(`${name}: ${Math.round(performance.now() - t0)} ms; ${fmt(cats)}; generic ${doc.byCat('generic').length}; ${fits.length} fittings derived; systems: ${bag(mnet.systems.filter((s) => s.sys).map((s) => `${s.sys.name} (${s.runs.length})`))}`);
  if (res.warnings.length) console.log(`  warnings: ${res.warnings.slice(0, 4).join(' | ')}`);
  const bridged = Number(/(\d+) short run/.exec(res.warnings.join(' '))?.[1] || 0);
  ok(runs === segs + bridged && compN === comps, `${name}: ${segs} segments -> ${runs} runs (${bridged} added between directly connected fittings), ${comps} terminals/equipment -> ${compN} components`);
  ok([...doc.elements()].every((e) => !(RUN_CATS.has(e.cat) || COMP_CATS.has(e.cat)) || regen.get(e.id)), `${name}: every MEP element regenerates`);
  const networks = mnet.systems.filter((s) => s.sys && s.runs.length);
  ok(fits.length > 0 && networks.length === expect, `${name}: runs join into ${expect} network(s) with system types (${networks.length}; the file has ${fileSystems} IfcDistributionSystem)`);
}

console.log(fails ? `${fails} FAILURES` : 'ALL PASS');
process.exit(fails ? 1 : 0);
