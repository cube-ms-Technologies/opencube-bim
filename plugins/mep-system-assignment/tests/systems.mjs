// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// System assignment: the system types a project gets, the system of a run and of what is connected
// to it, the names of systems; and MEP without any of it when the plugin is not loaded.
// node plugins/mep-system-assignment/tests/systems.mjs
import { dependants } from '../../../tests/harness.mjs';

const { plugins } = await import('../../../src/kernel/plugins.js');
const { params } = await import('../../../src/kernel/api.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE } = await import('../../../src/model/params.js');
const { newProject } = await import('../../../src/model/template.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const { ensureMEP, mepTypes, mepMaterials } = await import('../../mep-core/catalog.js');
const { systemAssigner } = await import('../../mep-core/network.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const names = (net) => net.systems.filter((s) => s.runs.length).map((s) => s.name).sort().join(', ');
const systemParam = () => INSTANCE.duct.find((p) => p.key === 'system');

// ------------------------------------------------ with the plugin
{
  const doc = buildSampleProject({ clientId: 'sys001', user: 'Test' });
  const regen = new Regen(doc);
  const net = regen.shared('mep');
  ok(names(net) === 'Cable Tray Run, Conduit Run, Domestic Cold Water 1, Return Air 1, Supply Air 1', `the sample's systems: ${names(net)}`);
  const duct = doc.byCat('duct').find((d) => d.system === 'sys-ra');
  const g = regen.get(duct.id);
  ok(g.sysId === 'sys-ra' && g.sysName === 'Return Air 1' && g.mat === 'm-sys-ra' && g.color === doc.type('sys-ra').color, 'a run takes its system\'s name, material and colour');
  ok(doc.typesOf('ductSystem').length === 4 && doc.typesOf('pipeSystem').length === 7 && doc.c.materials.has('m-sys-fp') && params.get('ductSystem')?.type, 'a project has the eleven system types and their materials, with Type Settings');
  ok(systemParam().options({ doc }).length === 4 && systemAssigner.now.typesFor(doc, 'pipe').length === 7 && systemAssigner.now.typesFor(doc, 'cableTray').length === 0, 'a duct can take any of four system types, a pipe any of seven, a tray none');
  // changing the System Type of one run changes the whole connected system
  doc.run('System', () => systemParam().apply('sys-ea', duct, { doc, regen }));
  const after = new Regen(doc).shared('mep');
  ok(names(after).includes('Exhaust Air 1') && !names(after).includes('Return Air') && doc.byCat('duct').filter((d) => d.system === 'sys-ea').length === net.sysOf.get(duct.id).runs.length, 'System Type set on one run goes to every run connected to it');
  // a run with no system of its own starts with the default; one whose type is gone falls back to it
  const bare = newProject({ clientId: 'sys002', user: 'Test' });
  let a, b;
  bare.run('runs', () => {
    ensureMEP(bare);
    const lv = bare.levels()[0].id;
    a = bare.addEl({ cat: 'duct', typeId: 'dut-rect', levelId: lv, a: [0, 0], b: [4000, 0], offA: 2800 });
    b = bare.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: lv, a: [0, 2000], b: [4000, 2000], offA: 2800, system: 'no-such-type' });
  });
  const r2 = new Regen(bare);
  ok(r2.get(a.id).sysId === 'sys-sa' && r2.get(b.id).sysId === 'sys-dcw' && systemAssigner.now.ofConnector('Sanitary') === 'sys-san' && systemAssigner.now.startsWith('conduit') === null, 'a new duct is Supply Air and a new pipe Domestic Cold Water; a connector names its system');
}

// ------------------------------------------------ without it
for (const id of dependants('mep-system-assignment')) await plugins.deactivate(id); // (what requires it, where the edition has any)
await plugins.deactivate('mep-system-assignment');
{
  const doc = buildSampleProject({ clientId: 'sys003', user: 'Test' });
  const regen = new Regen(doc);
  const net = regen.shared('mep');
  ok(doc.byCat('duct').length > 5 && net.fittings.size > 0 && names(net) === 'Cable Tray Run, Conduit Run, Unassigned, Unassigned, Unassigned', `without the plugin: runs and fittings as before, systems without a type (${names(net)})`);
  const duct = doc.byCat('duct')[0];
  const g = regen.get(duct.id);
  ok(g.sysId === null && g.mat === doc.type(duct.typeId).mat && duct.system === 'sys-sa', 'a run draws in its own type\'s material; what it says of its system is kept');
  ok(!mepTypes().some((t) => t.cat === 'ductSystem') && !mepMaterials().some((m) => m.id.startsWith('m-sys-')) && doc.typesOf('ductSystem').length === 0 && !params.get('ductSystem') && systemParam().options({ doc }).length === 0,
    'no system types or materials are added to a project, and there is none to choose');
  let ifc = '';
  try { ifc = exportIFC(doc, regen, {}); } catch (e) { ifc = `ERROR ${e.message}`; }
  ok(/IFCDUCTSEGMENT/.test(ifc) && !/IFCDISTRIBUTIONSYSTEM\(/.test(ifc) && !/^ERROR/.test(ifc), 'IFC writes the ducts, and no distribution systems');
}

// ------------------------------------------------ and back
await plugins.activate(['mep-system-assignment']);
{
  const doc = buildSampleProject({ clientId: 'sys004', user: 'Test' });
  ok(names(new Regen(doc).shared('mep')).includes('Supply Air 1') && doc.typesOf('pipeSystem').length === 7, 'loaded again, it is all back');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
