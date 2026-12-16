// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What MEP reads of a class (mepClass in plugins/mep-core/classes.js), shown with two classes of a
// test plugin, a gas pipe and a gas meter: the section of a run, its rows and its type's settings,
// how it draws, joins, is drawn with the tools, written to IFC and read back. And the system type a
// file's system is read as: the classification its words or its kind name, given a type by whoever
// assigns systems.
// node plugins/mep-core/tests/declared.mjs
import { ROOT } from '../../../tests/harness.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { INSTANCE, typeParams } = await import('../../../src/model/params.js');
const { mepClass } = await import('../classes.js');
const { mepContent, ensureMEP, conn, UP } = await import('../catalog.js');
const { runRaw, sizeLabel, systemAssigner } = await import('../network.js');
const { runTag } = await import('../tags.js');
const { drawMEPRun } = await import('../plan.js');
const { MEPRunTool, MEPComponentTool } = await import('../tools.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { importIFC } = await import('../../io-ifc-import/ifcImport.js');

const require = createRequire(import.meta.url);
const W = require('../../../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();
const IFC = { api, W };

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const tryIt = (fn) => { try { return fn(); } catch (err) { return { threw: err.message }; } };

// ------------------------------------------------ the test plugin
const GAS_TYPES = [
  { id: 'gp-cu', cat: 'gasPipe', family: 'Gas Pipe', name: 'Copper', mat: 'm-copper', bend: 2, d: 22 },
  { id: 'gp-pe', cat: 'gasPipe', family: 'Gas Pipe', name: 'Polyethylene', mat: 'm-pvc', bend: 2, d: 22 },
  { id: 'gm-std', cat: 'gasMeter', family: 'Gas Meter', name: 'Standard', shape: 'box', w: 400, d: 250, h: 500, mat: 'm-equip', offset: 3000, flow: 3, load: 10,
    conns: [conn(0, 0, 500, UP, 'gas', null, 22, 'Gas Out')] },
];
plugins.register({
  id: 'test-mep-gas', requires: ['mep-core'],
  activate(a) {
    mepClass(a, 'gasPipe', {
      order: 495, typed: 185, label: 'Gas Pipes', one: 'Gas Pipe', ifc: 'IfcPipeSegment', mep: 'plumbing',
      run: {
        domain: 'gas', fitting: 'Gas Fitting', belowSlab: 300, slope: true,
        section: { shape: 'round', sizes: [15, 22, 28], d: 22, od: (dn) => dn + 2, showOD: true },
        ifc: { pre: 'FLEXIBLESEGMENT', port: 'PIPE', fitting: 'IfcPipeFitting', qto: ['Qto_PipeSegmentBaseQuantities', 'GrossCrossSectionArea'], type: (text) => (/polyethylene/.test(text) ? 'gp-pe' : 'gp-cu') },
      },
      schedule: ['type', 'size', 'length', 'count'],
    });
    mepClass(a, 'gasMeter', {
      order: 505, typed: 235, label: 'Gas Meters', one: 'Gas Meter', ifc: 'IfcFlowMeter', ifcPre: 'GASMETER', mep: 'plumbing',
      systems: true, flow: true, load: true, source: true, onWall: true, ceilingAbove: 1500, ifcRead: { IfcFlowMeter: () => 'gm-std' },
      schedule: ['type', 'count'],
    });
    a.onDeactivate(mepContent.add({ types: GAS_TYPES, defaults: { gasPipe: 'gp-cu', gasMeter: 'gm-std' } }));
  },
});
await plugins.activate(['test-mep-gas']);

const who = { clientId: 'mepdecl', user: 'Tester' };
const doc = newProject(who);
ensureMEP(doc);
const [L1] = doc.levels();
const ids = {};
doc.run('Gas', () => {
  // the meter's outlet is 500 above its base, where the first pipe starts
  ids.meter = doc.addEl({ cat: 'gasMeter', typeId: 'gm-std', levelId: L1.id, p: [0, 0], rot: 0, offset: 2000 }).id;
  ids.g1 = doc.addEl({ cat: 'gasPipe', typeId: 'gp-cu', levelId: L1.id, a: [0, 0], b: [4000, 0], offA: 2500, offB: 2500, d: 15 }).id;
  ids.g2 = doc.addEl({ cat: 'gasPipe', typeId: 'gp-pe', levelId: L1.id, a: [4000, 0], b: [4000, 3000], offA: 2500, offB: 2500 }).id;
  ids.pipe = doc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: L1.id, a: [0, 6000], b: [4000, 6000], offA: 2800, offB: 2800, d: 50, system: 'sys-dcw' }).id;
});
const regen = new Regen(doc);
const c = { doc, regen };
const keys = (rows) => (rows || []).map((p) => p.key).join();

// ------------------------------------------------ a run's section, size and tag
const R1 = runRaw(doc, doc.el(ids.g1)), R2 = runRaw(doc, doc.el(ids.g2));
ok(R1.shape === 'round' && R1.nominal === 15 && R1.w === 17 && R2.nominal === 22 && R2.w === 24, `a gas pipe is round and sized by its nominal diameter, its own or its type's (${R1.shape} ${R1.nominal}/${R1.w}, ${R2.nominal}/${R2.w})`);
ok(sizeLabel(R1) === '15ø' && runTag(doc.el(ids.g1), regen.get(ids.g1), { doc }).lines[0] === '15ø', `its size reads as a nominal diameter (${sizeLabel(R1)})`);

// ------------------------------------------------ the network
const net = regen.shared('mep');
const sys = net.sysOf.get(ids.g1);
ok(sys && net.sysOf.get(ids.meter)?.includes(sys) && sys.runs.includes(ids.g2) && sys.name === 'Gas Pipe Run', `the meter's gas outlet joins the gas pipe that starts on it (${sys?.name})`);

// ------------------------------------------------ properties and type settings
ok(keys(INSTANCE.gasPipe).startsWith('levelId,midElev,offA,offB,d,od,size,length,slope,service,mark,comments'), `a gas pipe's rows: a size from its list, its outside diameter, a service type (${keys(INSTANCE.gasPipe)})`);
const dRow = INSTANCE.gasPipe?.find((p) => p.key === 'd');
ok(dRow?.options().map(([s]) => s).join() === '15,22,28' && INSTANCE.gasPipe.find((p) => p.key === 'od').get(doc.el(ids.g1), c) === 17, 'the size is one of its own; the outside diameter is worked out from it');
ok(keys(INSTANCE.gasMeter).startsWith('levelId,offset,rot,flow,systemName,load,mark,comments'), `a gas meter's rows: its flow, the systems it is on, its load (${keys(INSTANCE.gasMeter)})`);
const pipeType = typeParams(doc.type('gp-cu'), doc), meterType = typeParams(doc.type('gm-std'), doc);
ok(keys(pipeType).startsWith('d,bend,mat') && pipeType.find((p) => p.key === 'bend')?.label === 'Bend Radius (x diameter)' && keys(meterType).startsWith('w,d,h,offset,flow,load,mat'),
  `Type Settings of each: ${keys(pipeType)} | ${keys(meterType)}`);

// ------------------------------------------------ plans
const items = [];
drawMEPRun(doc.el(ids.g1), regen.get(ids.g1), (it) => items.push(it), () => {}, () => {}, 'medium');
ok(items.length && items.every((it) => it.t === 'line' || it.t === 'pl') && items[0].w === 'heavy', `a run sized by nominal diameter draws single-line at medium detail (${[...new Set(items.map((it) => it.t))].join()})`);

// ------------------------------------------------ the tools
app.doc = doc; app.regen = regen; app.toolMemory = {};
app.ui = { toolType: () => null, refreshOptions() {}, toast() {}, setPrompt() {} };
const runTool = new MEPRunTool('gasPipe');
const runOpts = tryIt(() => runTool.options().map((o) => o.label).join());
ok(runTool.label === 'Gas Pipe' && runTool.round && runOpts === 'Diameter:,Centre Elevation:,Slope:' && runTool.props().d === 22 && runTool.props().w === undefined,
  `the Gas Pipe tool offers its sizes and a slope, and draws by diameter (${JSON.stringify(runOpts)})`);
const compTool = new MEPComponentTool('gasMeter', 'Gas Meter');
compTool.levelOf = () => L1.id;
const storey = doc.levelAbove(L1.id).elevation - doc.elev(L1.id);
ok(compTool.wallHosted && compTool.elevation() === Math.min(3000, storey - 900), `the Gas Meter tool puts it on a wall face, and one set high under the slab above (${compTool.elevation()})`);

// ------------------------------------------------ IFC, written and read back
const out = tryIt(() => exportIFC(doc, regen, { ports: true }));
const text = typeof out === 'string' ? out : out?.text || '';
const line = (re) => text.split('\n').find((l) => re.test(l)) || '';
ok(/FLEXIBLESEGMENT/.test(line(/=IFCPIPESEGMENT\('[^']*',#\d+,'Gas Pipe:Copper'/)) && /RIGIDSEGMENT/.test(line(/=IFCPIPESEGMENT\('[^']*',#\d+,'Pipe/)) && /GASMETER/.test(line(/=IFCFLOWMETER\(/)) && /GASMETER/.test(line(/=IFCFLOWMETERTYPE\(/)),
  `IFC writes each as its class says: a flexible pipe segment, a gas meter${out?.threw ? ` (${out.threw})` : ''}`);
ok(/'Gas Pipes'/.test(text) && /'Gas Meters'/.test(text) && /'Nominal Diameter',\$,IFCPOSITIVELENGTHMEASURE\(15\.?\)/.test(text) && !/IFCVOLUMETRICFLOWRATEMEASURE\(0\.003\)/.test(text),
  "with their class names and the gas pipe's nominal diameter; the meter's flow is not written (a system starts from it)");

const doc2 = newProject({ ...who, clientId: 'mepdecl2' });
const renamed = text.replaceAll('Gas Pipe:Polyethylene', 'Gas Main:Polyethylene'); // a family the project does not have
let res = null;
try { res = await importIFC(new TextEncoder().encode(renamed), doc2, { ...IFC }); } catch (err) { res = { threw: err.message }; }
const gas = doc2.byCat('gasPipe').sort((a, b) => a.d - b.d), meter = doc2.byCat('gasMeter')[0];
ok(gas.length === 2 && gas[0].d === 15 && gas[0].typeId === 'gp-cu' && gas[1].d === 22 && gas[1].typeId === 'gp-pe' && doc2.byCat('pipe').length === 1,
  `read back: the flexible segments as gas pipes (a type the file names, and one from the words of its name), the rigid one as a pipe${res?.threw ? ` (${res.threw})` : ''}`);
ok(meter?.typeId === 'gm-std' && meter.flow === undefined, 'the gas meter is read as the class says, without a flow of its own (a system starts from it)');

// ------------------------------------------------ the system type of a file's system
const real = systemAssigner.now;
const MINE = { ExhaustAir: 'tsys-ex', DomesticColdWater: 'tsys-cw' };
systemAssigner.use({ ...real, ofConnector: (cls) => MINE[cls] || real.ofConnector(cls) });
const sysDoc = newProject({ ...who, clientId: 'mepdecl3' });
ensureMEP(sysDoc);
sysDoc.run('Runs', () => {
  sysDoc.addEl({ cat: 'duct', typeId: 'dut-rect', levelId: sysDoc.levels()[0].id, a: [0, 0], b: [5000, 0], offA: 3000, offB: 3000, w: 400, h: 300, system: 'sys-ea' });
  sysDoc.addEl({ cat: 'pipe', typeId: 'pt-steel', levelId: sysDoc.levels()[0].id, a: [0, 2000], b: [5000, 2000], offA: 3000, offB: 3000, d: 50, system: 'sys-dcw' });
});
const sysText = exportIFC(sysDoc, new Regen(sysDoc), {})
  // a system named in words only, and one by its kind only
  .replace(/(IFCDISTRIBUTIONSYSTEM\('[^']*',#\d+,)'Exhaust Air 1',\$,'ExhaustAir','Exhaust Air',\.EXHAUST\.\)/, "$1'EF-1',$,$,'Kitchen exhaust',.NOTDEFINED.)")
  .replace(/(IFCDISTRIBUTIONSYSTEM\('[^']*',#\d+,)'Domestic Cold Water 1',\$,'DomesticColdWater','Domestic Cold Water',\.DOMESTICCOLDWATER\.\)/, "$1'W-1',$,$,'Main',.DOMESTICCOLDWATER.)");
const sysDoc2 = newProject({ ...who, clientId: 'mepdecl4' });
ensureMEP(sysDoc2);
sysDoc2.run('Types', () => {
  sysDoc2.add('types', { id: 'tsys-ex', cat: 'ductSystem', name: 'Kitchen Extract', abbr: 'KE', cls: 'ExhaustAir', color: '#888888', mat: 'm-sys-ea' });
  sysDoc2.add('types', { id: 'tsys-cw', cat: 'pipeSystem', name: 'Cold Main', abbr: 'CM', cls: 'DomesticColdWater', color: '#888888', mat: 'm-sys-dcw' });
});
await importIFC(new TextEncoder().encode(sysText), sysDoc2, { ...IFC });
systemAssigner.use(real);
ok(/'EF-1'/.test(sysText) && /'W-1'/.test(sysText) && sysDoc2.byCat('duct')[0]?.system === 'tsys-ex' && sysDoc2.byCat('pipe')[0]?.system === 'tsys-cw',
  `a system read by its words (exhaust) or its kind (domestic cold water) takes the type whoever assigns systems gives that classification (${sysDoc2.byCat('duct')[0]?.system}, ${sysDoc2.byCat('pipe')[0]?.system})`);

// ------------------------------------------------ the test plugin unloaded
await plugins.deactivate('test-mep-gas');
ok(!INSTANCE.gasPipe && !INSTANCE.gasMeter && regen.reset() === undefined && !new Regen(doc).shared('mep').runs.has(ids.g1) && new Regen(doc).shared('mep').runs.has(ids.pipe), 'unloaded, its classes go; the pipe is a run as before');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
