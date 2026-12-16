// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP in IFC: a pass of the export (ifc.export.register in src/kernel/api.js). Ducts, pipes, cable
// trays and conduits are flow segments with their fittings; terminals, equipment and fixtures their
// IFC classes; systems, ports and their connections follow the network. What each class is written
// as is what it says (mepClass in classes.js: ifc, run.ifc, ifcPre).
import { E, T, label, ident, psetName } from '../../src/plugin/io.js';
import { partsFor } from '../../src/plugin/geometry.js';
import * as G from '../../src/core/geom.js';
import { RUN_CATS, COMP_CATS, FITTING_LABEL, mepDef, sectionOf, runOfDomain } from './catalog.js';
import { sizeLabel } from './network.js';
import { mepFittingPos } from './solids.js';
import type { Doc, ElementRecord, Part, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { Fitting, MEPNetwork, MEPNode, MEPSystem, NetRun } from './network.js';
import type { CompGeo, Connector, RunGeo } from './regen.js';

/** An entity written to the file, by its reference (#ref). */
interface Ent { ref: number }
/** A property's value as the file writes it (src/io/ifcValues.js). */
type IfcProp = ReturnType<typeof T>;
/** A storey as the export writes it: its placement and elevation, and what it contains. */
interface IfcStorey { pl: Ent; elev: number; contained: Ent[] }
/**
 * What the IFC export hands a pass (plugins/io-ifc-export/ifc.js): the project, the writer S, and the
 * helpers; what this pass uses of them is typed here.
 */
interface IfcExport {
  doc: Doc;
  regen: Regen;
  opts: { ports?: boolean };
  S: { add(type: string, ...args: unknown[]): Ent };
  elements: ElementRecord[];
  hasMEP: boolean;
  oh: Ent;
  bldg: Ent;
  zAxis: Ent;
  ctxBody: Ent;
  ctxAxis: Ent;
  /** The IFC type class and predefined type of each kind of type object. */
  TYPE_CLASS: { [kind: string]: [string, string] };
  productOf: Map<string, { ent: Ent; pl: Ent; st: IfcStorey }>;
  gid(seed: string): string;
  pgid(el: ElementRecord): string;
  /** A point and a direction: (x, y, z). */
  pt3(...xyz: number[]): Ent;
  pt2(x: number, y: number): Ent;
  dir3(...xyz: number[]): Ent;
  axis3(p: Ent, refDir?: Ent): Ent;
  storeyOf(levelId: string | undefined): IfcStorey;
  placeIn(st: IfcStorey): Ent;
  matEnt(id: string): Ent;
  styled(item: Ent, matId: string): Ent;
  associate(key: string, make: () => Ent, obj: Ent): void;
  typeOf(typeId: string | undefined, kind: string, obj: Ent): void;
  pset(obj: Ent, name: string, props: { [name: string]: IfcProp }): void;
  qto(obj: Ent, seed: string, name: string, list: [kind: string, name: string, value: number][]): void;
  identity(obj: Ent, el: ElementRecord, cat: string | undefined): void;
  shapeRep(context: Ent, id: string, type: string, items: Ent[]): Ent;
  pds(reps: Ent[]): Ent;
  profileOf(outer: Vec2[]): Ent | null;
  rectProfile(cx: number, cy: number, x: number, y: number): Ent;
  faceSets(parts: Part[] | null, xf: (x: number, y: number, z: number) => number[]): Ent[];
  sweptBody(items: Ent[]): Ent;
  typeName(el: ElementRecord): string;
  m2(v: number): number;
  count(cls: string): void;
  /** The other helpers (this pass does not use them). */
  [helper: string]: unknown;
}
/** How a class of run is written (runSpec). */
type RunSpec = NonNullable<ReturnType<typeof runSpec>>;
/** A port written: its entity and its flow direction. */
interface Port { ent: Ent; flow: string }
/** An element ports are nested in: its entity and placement, its ports, and a point and direction in its own frame. */
interface PortHost { ent: Ent; pl: Ent; ports: Port[]; local(p: Vec3, d: Vec3): Vec3[] }
interface RunInfo extends PortHost { st: IfcStorey; g: RunGeo; el: ElementRecord; R: NetRun; spec: RunSpec }
interface CompInfo extends PortHost { st: IfcStorey; g: CompGeo; el: ElementRecord }
interface FitInfo extends PortHost { st: IfcStorey; fit: Fitting; seed: string }

// How a class of run is written: its IFC class and predefined type, its type's class, its
// fittings', its ports' kind and its quantities (run.ifc in the class's definition), or null.
function runSpec(cat: string) {
  const def = mepDef(cat), x = def.run?.ifc;
  if (!x || !def.ifc) return null;
  const cls = def.ifc.toUpperCase();
  return { cls, count: def.ifc, pre: x.pre, type: `${cls}TYPE`, fit: x.fitting.toUpperCase(), fitCount: x.fitting, port: x.port, qto: x.qto[0], qtoArea: x.qto[1], carrier: !!x.carrier };
}
// Fitting predefined types: IfcDuctFittingTypeEnum / IfcPipeFittingTypeEnum, IfcCableCarrierFittingTypeEnum.
const FLOW_FIT_PRE = { elbow: 'BEND', tee: 'JUNCTION', cross: 'JUNCTION', transition: 'TRANSITION' };
const CARRIER_FIT_PRE = { elbow: 'BEND', tee: 'TEE', cross: 'CROSS', transition: 'REDUCER' };
const FIT_KIND_LABEL = { elbow: 'Elbow', tee: 'Tee', cross: 'Cross', transition: 'Transition' };
// Component class and predefined type by type shape.
const MEP_COMP_CLASS: { [shape: string]: [string, string] } = {
  diffuser: ['IfcAirTerminal', 'DIFFUSER'], grille: ['IfcAirTerminal', 'GRILLE'],
  ahu: ['IfcUnitaryEquipment', 'AIRHANDLER'], fcu: ['IfcUnitaryEquipment', 'AIRCONDITIONINGUNIT'], heater: ['IfcBoiler', 'WATER'],
  wc: ['IfcSanitaryTerminal', 'TOILETPAN'], basin: ['IfcSanitaryTerminal', 'WASHHANDBASIN'], sink: ['IfcSanitaryTerminal', 'SINK'],
  drain: ['IfcWasteTerminal', 'FLOORWASTE'], sprinkler: ['IfcFireSuppressionTerminal', 'SPRINKLER'],
  troffer: ['IfcLightFixture', 'DIRECTIONSOURCE'], downlight: ['IfcLightFixture', 'POINTSOURCE'], linear: ['IfcLightFixture', 'DIRECTIONSOURCE'],
  socket: ['IfcOutlet', 'POWEROUTLET'], data: ['IfcOutlet', 'DATAOUTLET'], switch: ['IfcSwitchingDevice', 'TOGGLESWITCH'],
  panel: ['IfcElectricDistributionBoard', 'DISTRIBUTIONBOARD'],
};
// ... and for a type of another shape, the class's own IFC class (ifc) and predefined type (ifcPre).
const compClassOf = (cat: string): [string, string] | null => { const def = mepDef(cat); return def.ifc ? [def.ifc, def.ifcPre || 'NOTDEFINED'] : null; };
// Type objects for runs ('mep:<cat>') and components ('mep:<shape>' or 'mep:<cat>').
const typeClass = ([c, p]: [string, string]) => [`${c.toUpperCase()}TYPE`, p];
const mepTypeClass = (specs: Map<string, RunSpec>) => Object.fromEntries([
  ...[...specs].map(([cat, s]) => [`mep:${cat}`, [s.type, s.pre]]),
  ...Object.entries(MEP_COMP_CLASS).map(([k, cp]) => [`mep:${k}`, typeClass(cp)]),
  ...[...COMP_CATS].flatMap((cat) => { const cp = compClassOf(cat); return cp ? [[`mep:${cat}`, typeClass(cp)]] : []; }),
]);
// System classification -> IfcDistributionSystemEnum.
const SYSTEM_ENUM: { [cls: string]: string } = {
  SupplyAir: 'VENTILATION', ReturnAir: 'VENTILATION', OutdoorAir: 'VENTILATION', ExhaustAir: 'EXHAUST',
  DomesticColdWater: 'DOMESTICCOLDWATER', DomesticHotWater: 'DOMESTICHOTWATER', Sanitary: 'SEWAGE', Vent: 'VENT',
  FireProtectionWet: 'FIREPROTECTION', HydronicSupply: 'HEATING', HydronicReturn: 'HEATING',
};

export function ifcMEP(ifc: IfcExport) {
  const { doc, regen, opts, S, gid, pgid, pt3, pt2, dir3, zAxis, axis3, oh, hasMEP, ctxBody, ctxAxis, bldg, storeyOf, placeIn, matEnt, styled, associate,
    TYPE_CLASS, typeOf, pset, qto, identity, shapeRep, pds, profileOf, faceSets, sweptBody, rectProfile, typeName, m2, productOf, count, elements } = ifc;
  if (hasMEP) exportMEP();
  function exportMEP() {
    const net: MEPNetwork = regen.shared('mep');
    const sub = (a: Vec3, b: Vec3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const len3 = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
    const posLen = (v: number) => T('IFCPOSITIVELENGTHMEASURE', Math.max(v, 0.01));
    const lenM = (v: number) => T('IFCLENGTHMEASURE', v);
    const flowM = (lps: number) => T('IFCVOLUMETRICFLOWRATEMEASURE', lps / 1000);
    const runInfo = new Map<string, RunInfo>(); // run id -> { ent, pl, st, g, el, R, spec, ports, local }
    const compInfo = new Map<string, CompInfo>(); // component id -> { ent, pl, st, g, el, ports, local }
    const fitInfo = new Map<Vec3, FitInfo>(); // network node point (array identity) -> { ent, pl, st, fit, seed, ports, local }
    const fitsOfRun = new Map<string, Ent[]>(); // run id -> [fitting entity]
    const specs = new Map([...RUN_CATS].map((cat): [string, RunSpec | null] => [cat, runSpec(cat)]).filter(([, sp]) => sp) as [string, RunSpec][]);
    Object.assign(TYPE_CLASS, mepTypeClass(specs));
    const sysProps = (sysList: (MEPSystem | undefined)[]): { [name: string]: IfcProp } => {
      const named = sysList.filter((s) => s?.sys) as (MEPSystem & { sys: TypeRecord })[];
      if (!named.length) return {};
      return {
        'System Name': label(named.map((s) => s.name).join(', ')),
        'System Type': label([...new Set(named.map((s) => s.sys.name))].join(', ')),
        'System Classification': label([...new Set(named.map((s) => s.sys.cls))].join(', ')),
      };
    };

    // the runs (with the fittings each owns), then the components, then the systems they make
    for (const el of elements) writeRun(el);
    for (const el of elements) writeComp(el);
    for (const s of net.systems) writeSystem(s);
    if (opts.ports) exportPorts(net, runInfo, compInfo, fitInfo);

    // Runs: the straight piece as an extruded section, plus the full 3D axis of that piece.
    function writeRun(el: ElementRecord) {
      const spec = specs.get(el.cat);
      if (!spec) return;
      const g: RunGeo | null = regen.get(el.id);
      const R = net.runs.get(el.id);
      if (!g?.run || !R) return;
      const st = storeyOf(el.levelId);
      const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
      const lo = (p: Vec3) => [p[0], p[1], p[2] - st.elev];
      const L = len3(sub(g.P1, g.P0));
      const prof = g.shape === 'round' ? S.add('IFCCIRCLEPROFILEDEF', E('AREA'), null, S.add('IFCAXIS2PLACEMENT2D', pt2(0, 0), null), g.w / 2)
        : g.shape === 'rect' ? rectProfile(0, 0, g.w, g.h) : profileOf(g.ring);
      const pos = S.add('IFCAXIS2PLACEMENT3D', pt3(...lo(g.P0)), dir3(...g.dir), dir3(...g.f.u));
      const body = prof ? sweptBody([styled(S.add('IFCEXTRUDEDAREASOLID', prof, pos, zAxis, Math.max(L, 0.01)), g.mat)]) : null;
      const axisRep = shapeRep(ctxAxis, 'Axis', 'Curve3D', [S.add('IFCPOLYLINE', [pt3(...lo(g.P0)), pt3(...lo(g.P1))])]);
      const pl = placeIn(st);
      const name = typeName(el);
      const ent = S.add(spec.cls, pgid(el), oh, name, null, name, pl, pds(body ? [axisRep, body] : [axisRep]), el.mark || null, E(spec.pre));
      count(spec.count);
      productOf.set(el.id, { ent, pl, st });
      st.contained.push(ent);
      typeOf(el.typeId, `mep:${el.cat}`, ent);
      const matId = t.mat || g.mat;
      associate(`mat|${matId}`, () => matEnt(matId), ent);
      identity(ent, el, mepDef(el.cat).label);
      const sys = net.sysOf.get(el.id) as MEPSystem | undefined;
      const offA = el.offA ?? 0, offB = el.offB ?? offA;
      const props: { [name: string]: IfcProp } = { Size: label(sizeLabel({ cat: el.cat, shape: g.shape, w: g.w, h: g.h, nominal: g.nominal })) };
      if (sectionOf(el.cat).sizes) { props['Nominal Diameter'] = posLen(g.nominal ?? 0); props['Outside Diameter'] = posLen(g.w); }
      else if (g.shape === 'round') props.Diameter = posLen(g.w);
      else { props.Width = posLen(g.w); props.Height = posLen(g.h); }
      Object.assign(props, sysProps([sys]));
      if (typeof g.flow === 'number' && Number.isFinite(g.flow)) props.Flow = flowM(g.flow);
      props['Centre Elevation'] = lenM(offA);
      if (offB !== offA) { props['Start Centre Elevation'] = lenM(offA); props['End Centre Elevation'] = lenM(offB); }
      if (el.service) props['Service Type'] = label(el.service);
      pset(ent, psetName('MEP'), props);
      const area = g.shape === 'round' ? (Math.PI * g.w * g.w) / 4 : g.shape === 'rect' ? g.w * g.h : Math.abs(G.polyArea(g.ring));
      const perim = g.shape === 'round' ? Math.PI * g.w : g.shape === 'rect' ? 2 * (g.w + g.h) : G.polyPerimeter(g.ring);
      qto(ent, el.id, spec.qto, [['L', 'Length', L], ['A', spec.qtoArea, m2(area)], ['A', 'OuterSurfaceArea', m2(perim * L)]]);
      runInfo.set(el.id, { ent, pl, st, g, el, R, spec, ports: [], local: (p, d) => [lo(p), d] });

      // Fittings this run owns: separate elements placed at their node, tessellated.
      const fits: Ent[] = [];
      (g.fittings || []).forEach((f, i) => {
        const pos3 = mepFittingPos(f);
        const node = f.node;
        const fpl = S.add('IFCLOCALPLACEMENT', st.pl, axis3(pt3(node[0], node[1], node[2] - st.elev)));
        const items = faceSets([{ mat: f.mat || g.mat, pos: pos3 }], (x, y, z) => [x - node[0], y - node[1], z - node[2]]);
        const fb = items.length ? shapeRep(ctxBody, 'Body', 'Tessellation', items) : null;
        const kind = FIT_KIND_LABEL[f.kind] || f.kind;
        const fname = `${FITTING_LABEL[el.cat] || 'Fitting'}:${kind} ${f.size}`;
        const pre = (spec.carrier ? CARRIER_FIT_PRE : FLOW_FIT_PRE)[f.kind] || 'NOTDEFINED';
        const seed = `${el.id}|fitting|${i}`;
        const fe = S.add(spec.fit, gid(seed), oh, fname, null, fname, fpl, fb ? pds([fb]) : null, null, E(pre));
        count(spec.fitCount);
        st.contained.push(fe);
        associate(`mat|${matId}`, () => matEnt(matId), fe);
        const fprops: { [name: string]: IfcProp } = { Size: label(f.size), ...sysProps([sys]) };
        if (f.kind === 'elbow' && Number.isFinite(f.angle)) fprops.Angle = T('IFCPLANEANGLEMEASURE', f.angle);
        pset(fe, psetName('MEP'), fprops);
        pset(fe, psetName('Identity'), { Class: label(`${FITTING_LABEL[el.cat] || 'Fitting'}s`), OwnerElementId: ident(el.id) });
        fitInfo.set(node, { ent: fe, pl: fpl, st, fit: f, seed, ports: [], local: (p, d) => [sub(p, node), d] });
        fits.push(fe);
      });
      fitsOfRun.set(el.id, fits);
    }

    // Components: tessellated in their own placement (insertion point, rotation), so the
    // placement carries position, rotation and elevation.
    function writeComp(el: ElementRecord) {
      if (!COMP_CATS.has(el.cat)) return;
      const g: CompGeo | null = regen.get(el.id);
      if (!g) return;
      const st = storeyOf(el.levelId);
      const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
      const own = t.shape ? MEP_COMP_CLASS[t.shape] : undefined;
      const typeKey = own ? `mep:${t.shape}` : `mep:${el.cat}`;
      const [cls, pre] = own || compClassOf(el.cat) || [];
      if (!cls) return;
      const c = Math.cos(g.rot || 0), s = Math.sin(g.rot || 0);
      const o = [g.p[0], g.p[1], g.z0];
      const toLocal = (x: number, y: number, z: number) => { const dx = x - o[0], dy = y - o[1]; return [dx * c + dy * s, -dx * s + dy * c, z - o[2]]; };
      const dirLocal = (d: Vec3) => [d[0] * c + d[1] * s, -d[0] * s + d[1] * c, d[2]];
      const pl = S.add('IFCLOCALPLACEMENT', st.pl, axis3(pt3(o[0], o[1], o[2] - st.elev), dir3(c, s, 0)));
      const items = faceSets(partsFor(el, g, 'medium'), toLocal);
      const body = items.length ? shapeRep(ctxBody, 'Body', 'Tessellation', items) : null;
      const name = typeName(el);
      const ent = S.add(cls.toUpperCase(), pgid(el), oh, name, null, name, pl, body ? pds([body]) : null, el.mark || null, E(pre ?? 'NOTDEFINED'));
      count(cls);
      productOf.set(el.id, { ent, pl, st });
      st.contained.push(ent);
      typeOf(el.typeId, typeKey, ent);
      const mat = t.mat;
      if (mat) associate(`mat|${mat}`, () => matEnt(mat), ent);
      identity(ent, el, mepDef(el.cat).label);
      const props: { [name: string]: IfcProp } = {
        Size: label(`${Math.round(g.w)} x ${Math.round(g.d)} x ${Math.round(g.h)}`),
        'Elevation from Storey': lenM(el.offset ?? t.offset ?? 0),
        ...sysProps((net.sysOf.get(el.id) as MEPSystem[] | undefined) || []),
      };
      const flow = Number(el.flow ?? t.flow);
      if (!mepDef(el.cat).source && (el.flow ?? t.flow) != null && Number.isFinite(flow)) props.Flow = flowM(flow);
      const load = Number(el.load ?? t.load);
      if ((el.load ?? t.load) != null && Number.isFinite(load)) props['Apparent Load (VA)'] = T('IFCREAL', load);
      pset(ent, psetName('MEP'), props);
      compInfo.set(el.id, { ent, pl, st, g, el, ports: [], local: (p, d) => [toLocal(p[0], p[1], p[2]), dirLocal(d)] });
    }

    // Systems: one IfcDistributionSystem per classified network, grouping its runs, their
    // fittings and the components on it, serving the building.
    function writeSystem(s: MEPSystem) {
      if (!s.sys) return;
      const members = new Map<number, Ent>();
      for (const id of s.runs) {
        const ri = runInfo.get(id);
        if (ri) members.set(ri.ent.ref, ri.ent);
        for (const fe of fitsOfRun.get(id) || []) members.set(fe.ref, fe);
      }
      for (const id of s.comps) { const ci = compInfo.get(id); if (ci) members.set(ci.ent.ref, ci.ent); }
      if (!members.size) return;
      const seed = `${[...s.runs, ...s.comps].sort()[0]}|system`;
      const ent = S.add('IFCDISTRIBUTIONSYSTEM', gid(seed), oh, s.name, null, s.sys.cls, s.sys.name, E((s.sys.cls && SYSTEM_ENUM[s.sys.cls]) || 'NOTDEFINED'));
      count('IfcDistributionSystem');
      S.add('IFCRELASSIGNSTOGROUP', gid(`${seed}|members`), oh, null, null, [...members.values()], null, ent);
      S.add('IFCRELSERVICESBUILDINGS', gid(`${seed}|services`), oh, null, null, ent, [bldg]);
      const props: { [name: string]: IfcProp } = { 'System Type': label(s.sys.name), 'System Classification': label(s.sys.cls) };
      if (s.flow) props.Flow = flowM(s.flow);
      pset(ent, psetName('MEP'), props);
    }
  }

  // Ports at run ends, fitting ends and component connectors, nested in their element and
  // connected where they meet. Flow directions follow the network from its equipment.
  function exportPorts(net: MEPNetwork, runInfo: Map<string, RunInfo>, compInfo: Map<string, CompInfo>, fitInfo: Map<Vec3, FitInfo>) {
    const neg = (a: Vec3) => [-a[0], -a[1], -a[2]];
    const SUPPLY = new Set(['SupplyAir', 'DomesticColdWater', 'DomesticHotWater', 'FireProtectionWet', 'HydronicSupply']);
    // Direction of a component connector, from its name ("Cold In", "Hot Out") or its role: a
    // class that says source (equipment) gives out supply and takes in return, the rest the other way.
    const connFlow = (el: ElementRecord, c: Connector) => {
      if (/\b(in|inlet|intake)\b/i.test(c.name || '')) return 'SINK';
      if (/\b(out|outlet)\b/i.test(c.name || '')) return 'SOURCE';
      if (!c.cls) return 'NOTDEFINED';
      const supply = SUPPLY.has(c.cls);
      return mepDef(el.cat).source ? (supply ? 'SOURCE' : 'SINK') : (supply ? 'SINK' : 'SOURCE');
    };
    // inlet end ('a' | 'b') of each run whose system has equipment to start from
    const inletOf = new Map<string, string>();
    for (const s of net.systems) {
      const root = s.conns.find((c) => c.c && mepDef(doc.el(c.compId)?.cat ?? '').source);
      const comp = root && doc.el(root.compId);
      if (!root?.c || !comp || !s.runs.length) continue;
      const rootFlow = connFlow(comp, root.c);
      if (rootFlow !== 'SOURCE' && rootFlow !== 'SINK') continue;
      const away = rootFlow === 'SOURCE';
      let start: MEPNode | null = null;
      for (const id of s.runs) for (const w of ['a', 'b']) {
        const n = net.nodeOf.get(`${id}:${w}`);
        if (n?.conns.some((c) => c.compId === root.compId && c.idx === root.idx)) start = n;
      }
      if (!start) continue;
      const seen = new Set([start]);
      const queue = [start];
      for (let n = queue.shift(); n !== undefined; n = queue.shift()) {
        for (const e of n.ends) {
          if (inletOf.has(e.id)) continue;
          const other = e.which === 'a' ? 'b' : 'a';
          inletOf.set(e.id, away ? e.which : other);
          const m = net.nodeOf.get(`${e.id}:${other}`);
          if (m && !seen.has(m)) { seen.add(m); queue.push(m); }
        }
      }
    }
    const portFor = (info: PortHost, seed: string, name: string, p: Vec3, d: Vec3, kind: string, sysEnum: string | null, flow: string) => {
      const [lp, ld] = info.local(p, d);
      const ref = Math.abs(ld[2]) < 0.9 ? [ld[1], -ld[0], 0] : [1, 0, 0];
      const ppl = S.add('IFCLOCALPLACEMENT', info.pl, S.add('IFCAXIS2PLACEMENT3D', pt3(lp[0], lp[1], lp[2]), dir3(ld[0], ld[1], ld[2]), dir3(ref[0], ref[1], ref[2])));
      const ent = S.add('IFCDISTRIBUTIONPORT', gid(seed), oh, name, null, null, ppl, null, E(flow), E(kind), sysEnum ? E(sysEnum) : null);
      count('IfcDistributionPort');
      const port = { ent, flow };
      info.ports.push(port);
      return port;
    };
    const connect = (seed: string, p1: Port, p2: Port) => {
      const [a, b] = p2.flow === 'SOURCE' && p1.flow !== 'SOURCE' ? [p2, p1] : [p1, p2];
      S.add('IFCRELCONNECTSPORTS', gid(seed), oh, null, null, a.ent, b.ent, null);
      count('IfcRelConnectsPorts');
    };
    const sysEnumOf = (R: NetRun) => (R?.sys?.cls && SYSTEM_ENUM[R.sys.cls]) || null;
    const runPort = new Map<string, Port>(); // `${id}:${which}` -> port
    for (const [id, info] of runInfo) {
      for (const which of ['a', 'b']) {
        const inlet = info.spec.carrier ? null : inletOf.get(id);
        const flow = !inlet ? 'NOTDEFINED' : inlet === which ? 'SINK' : 'SOURCE';
        const p = which === 'a' ? info.g.P0 : info.g.P1;
        const out = which === 'a' ? neg(info.g.dir) : info.g.dir;
        runPort.set(`${id}:${which}`, portFor(info, `${id}|port|${which}`, which === 'a' ? 'Start' : 'End', p, out, info.spec.port, sysEnumOf(info.R), flow));
      }
    }
    const compPort = new Map<string, Port>(); // `${compId}#${idx}` -> port
    // the ports of the class of run that joins it
    const portKind = (domain: string) => { const cat = runOfDomain(domain); return (cat && runSpec(cat)?.port) || 'PIPE'; };
    for (const [id, info] of compInfo) {
      (info.g.conns || []).forEach((c, idx) => {
        compPort.set(`${id}#${idx}`, portFor(info, `${id}|port|${idx}`, c.name || `Connector ${idx + 1}`, c.p, c.dir, portKind(c.domain), SYSTEM_ENUM[c.cls] || null, connFlow(info.el, c)));
      });
    }
    for (const cat of Object.keys(net.clusters)) {
      for (const n of net.clusters[cat].nodes) {
        const fi = fitInfo.get(n.p);
        const free: Port[] = [];
        n.ends.forEach((e, k) => {
          const rp = runPort.get(`${e.id}:${e.which}`);
          const ri = runInfo.get(e.id);
          if (!rp || !ri) return;
          if (!fi) { free.push(rp); return; }
          // the fitting's port faces the run: flow leaves the fitting where the run's inlet is
          const inlet = ri.spec.carrier ? null : inletOf.get(e.id);
          const flow = !inlet ? 'NOTDEFINED' : inlet === e.which ? 'SOURCE' : 'SINK';
          const p = e.which === 'a' ? ri.g.P0 : ri.g.P1;
          const fp = portFor(fi, `${fi.seed}|port|${e.id}`, `Port ${k + 1}`, p, e.out, ri.spec.port, sysEnumOf(ri.R), flow);
          connect(`${fi.seed}|link|${e.id}`, fp, rp);
        });
        if (free.length === 2) { connect(`${n.ends[0].id}|${n.ends[0].which}|link`, free[0], free[1]); free.length = 0; }
        for (const cn of n.conns) {
          const cp = compPort.get(`${cn.compId}#${cn.idx}`);
          const rp = free.length === 1 ? free.shift() : null;
          if (cp && rp) connect(`${cn.compId}|link|${cn.idx}`, cp, rp);
        }
      }
    }
    const nest = (seed: string, info: PortHost) => { if (info.ports.length) S.add('IFCRELNESTS', gid(`${seed}|ports`), oh, null, null, info.ent, info.ports.map((p) => p.ent)); };
    for (const [id, info] of runInfo) nest(id, info);
    for (const info of fitInfo.values()) nest(info.seed, info);
    for (const [id, info] of compInfo) nest(id, info);
  }
}
