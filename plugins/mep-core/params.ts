// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties for MEP elements and types, and their schedule fields.
// Parameters may carry `when(el, ctx)` (shown only when true) and `apply(v, el, ctx)` (edits
// more than the element itself, e.g. a system type change runs through the whole system).
import { RUN_CATS, COMP_CATS, mepDef, sectionOf, shapeOf } from './catalog.js';
import { sizeLabel, systemAssigner } from './network.js';
import type { Doc, FieldDef, Param, ParamCtx } from '../../src/plugin/model.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { MEPClassDef } from './classes.js';
import type { MEPNetwork } from './network.js';

// The project's MEP networks (regen.shared('mep'): network.js builds them).
const mepNet = (c: ParamCtx) => c.regen.shared('mep') as MEPNetwork;
// The names of the systems an element is in: a run is in one, a component in each its connectors join.
const systemNames = (c: ParamCtx, id: string) => {
  const s = mepNet(c).sysOf.get(id);
  return (Array.isArray(s) ? s : s ? [s] : []).map((x) => x.name).join(', ');
};

/** The rows a type's settings are made of (src/model/params.js), handed in by the caller. */
interface TypeRows {
  tLen(key: string, label: string, group?: string): Param<TypeRecord>;
  tMat(key: string, label: string): Param<TypeRecord>;
  TYPE_IDENT: Param<TypeRecord>[];
}

const G_CON = 'Placement', G_MEC = 'Mechanical', G_DIM = 'Dimensions', G_ID = 'Identification', G_ELEC = 'Electrical';

const levelOf: Param = { key: 'levelId', label: 'Reference Storey', group: G_CON, kind: 'level', get: (e) => e.levelId ?? null, set: (v) => ({ levelId: v }) };
const len = (key: string, label: string, group: string, extra: Partial<Param> = {}): Param => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v }), ...extra });
const ro = (key: string, label: string, group: string, get: NonNullable<Param['get']>, kind = 'ro'): Param => ({ key, label, group, kind, get, readonly: true });
const text = (key: string, label: string, group = G_ID): Param => ({ key, label, group, kind: 'text', get: (e) => e[key] ?? '', set: (v) => ({ [key]: v }) });
const IDENT = [text('mark', 'Mark'), text('comments', 'Comments')];

const typeOf = (e: ElementRecord, c: ParamCtx): Partial<TypeRecord> => c.doc.type(e.typeId) || {};

// Elevations: one middle elevation for level runs, start/end for sloped and vertical ones.
const midElev: Param = {
  key: 'midElev', label: 'Centre Elevation', group: G_CON, kind: 'len',
  get: (e) => e.offA ?? 0,
  set: (v, e) => { const d = (e.offB ?? e.offA ?? 0) - (e.offA ?? 0); return { offA: v, offB: v + d }; },
};
const startElev: Param = { ...len('offA', 'Start Centre Elevation', G_CON), when: (e) => { return (e.offB ?? e.offA) !== e.offA; } };
const endElev: Param = { key: 'offB', label: 'End Centre Elevation', group: G_CON, kind: 'len', get: (e) => e.offB ?? e.offA ?? 0, set: (v) => ({ offB: v }), when: (e) => (e.offB ?? e.offA) !== e.offA };

const sizeEnum = (sizes: number[]): Param => ({ key: 'd', label: 'Diameter', group: G_DIM, kind: 'enum', options: () => sizes.map((s) => [s, `${s} mm`]), get: (e, c) => e.d ?? typeOf(e, c).d, set: (v) => ({ d: Number(v) }) });

// The system type of a run applies to the whole connected system.
function systemTypeParam(cat: string): Param {
  return {
    key: 'system', label: 'System Type', group: G_MEC, kind: 'enum',
    options: (c) => (systemAssigner.now?.typesFor(c?.doc || (globalThis as typeof globalThis & { app?: { doc: Doc | null } }).app?.doc, cat) || []).map((t) => [t.id, t.name]),
    get: (e, c) => c.regen.get(e.id)?.sysId || e.system,
    set: (v) => ({ system: v }),
    apply: (v, e, c) => {
      const s = mepNet(c).sysOf.get(e.id);
      for (const id of (s && !Array.isArray(s) && s.runs) || [e.id]) c.doc.setEl(id, { system: v }); // (a run: every run of its system)
    },
  };
}

// The rows of a run: its size as its section says (run.section in the class's definition).
function runParams(cat: string, def: Partial<MEPClassDef>) {
  const out = [levelOf, midElev, startElev, endElev];
  const s = sectionOf(cat);
  const w: Param = { ...len('w', 'Width', G_DIM), get: (e, c) => e.w ?? typeOf(e, c).w }, h: Param = { ...len('h', 'Height', G_DIM), get: (e, c) => e.h ?? typeOf(e, c).h };
  const d: Param = { ...len('d', 'Diameter', G_DIM), get: (e, c) => e.d ?? typeOf(e, c).d };
  if (s.sizes) { // sized by nominal diameter
    out.push(sizeEnum(s.sizes));
    if (s.showOD) out.push(ro('od', 'Outside Diameter', G_DIM, (e, c) => c.regen.get(e.id)?.w, 'len'));
  } else if (typeof s.shape === 'function') { // round or not by its type
    const isRound = (e: ElementRecord, c: ParamCtx) => shapeOf(s, typeOf(e, c)) === 'round';
    out.push({ ...w, when: (e, c) => !isRound(e, c) }, { ...h, when: (e, c) => !isRound(e, c) }, { ...d, when: isRound });
  } else out.push(...(s.shape === 'round' ? [d] : [w, h]));
  out.push(ro('size', 'Size', G_DIM, (e, c) => { const g = c.regen.get(e.id); return g ? sizeLabel({ cat: e.cat, shape: g.shape, w: g.w, h: g.h, nominal: g.nominal }) : ''; }));
  out.push(ro('length', 'Length', G_DIM, (e, c) => { return c.regen.get(e.id)?.len; }, 'len'));
  out.push(ro('slope', 'Slope', G_DIM, (e, c) => { const g = c.regen.get(e.id); if (!g || g.vertical) return ''; const run = Math.hypot(g.B[0] - g.A[0], g.B[1] - g.A[1]); return run ? `${((Math.abs(g.B[2] - g.A[2]) / run) * 100).toFixed(2)}%` : ''; }));
  if (def.systems) {
    out.push(systemTypeParam(cat));
    out.push(ro('systemName', 'System Name', G_MEC, (e, c) => c.regen.get(e.id)?.sysName || ''));
    out.push(ro('systemCls', 'System Classification', G_MEC, (e, c) => c.regen.get(e.id)?.system?.sys?.cls || ''));
  } else out.push(text('service', 'Service Type', G_ELEC));
  return [...out, ...IDENT];
}

// The rows of a component: its flow, the systems it is on and its load, where its class has them.
function compParams(def: Partial<MEPClassDef>) {
  const out: Param[] = [
    { key: 'levelId', label: 'Storey', group: G_CON, kind: 'level', get: (e) => e.levelId ?? null, set: (v) => ({ levelId: v }) },
    { key: 'offset', label: 'Elevation from Storey', group: G_CON, kind: 'len', get: (e, c) => e.offset ?? typeOf(e, c).offset ?? 0, set: (v) => ({ offset: v }) },
    { key: 'rot', label: 'Rotation', group: G_CON, kind: 'angle', get: (e) => e.rot || 0, set: (v) => ({ rot: v }) },
  ];
  if (def.flow) out.push({ key: 'flow', label: 'Flow (L/s)', group: G_MEC, kind: 'num', get: (e, c) => e.flow ?? typeOf(e, c).flow ?? 0, set: (v) => ({ flow: v }) });
  if (def.systems) out.push(ro('systemName', 'System Name', G_MEC, (e, c) => systemNames(c, e.id)));
  if (def.load) out.push({ key: 'load', label: 'Apparent Load (VA)', group: G_ELEC, kind: 'num', get: (e, c) => e.load ?? typeOf(e, c).load ?? 0, set: (v) => ({ load: v }) });
  return [...out, ...IDENT];
}

/** The properties of the elements of an MEP class, from its definition (mepClass in classes.js). */
export const mepParams = (cat: string, def: Partial<MEPClassDef>): Param[] => (def.run ? runParams(cat, def) : compParams(def));

// Type parameters for MEP types (null for other categories).
export function mepTypeParams(t: TypeRecord, helpers: TypeRows): Param<TypeRecord>[] | null {
  const { tLen, tMat, TYPE_IDENT } = helpers;
  const num = (key: string, label: string, group: string): Param<TypeRecord> => ({ key, label, group, kind: 'num', get: (tt) => tt[key] ?? 0, set: (v) => ({ [key]: v }) });
  if (RUN_CATS.has(t.cat)) {
    const s = sectionOf(t.cat);
    if (s.sizes) return [num('d', 'Default Size (mm)', 'Dimensions'), num('bend', 'Bend Radius (x diameter)', 'Fittings'), tMat('mat', 'Material'), ...TYPE_IDENT];
    return [...(shapeOf(s, t) === 'round' ? [tLen('d', 'Default Diameter')] : [tLen('w', 'Default Width'), tLen('h', 'Default Height')]),
      num('bend', 'Bend Radius (x width)', 'Fittings'), tMat('mat', 'Material'), ...TYPE_IDENT];
  }
  if (COMP_CATS.has(t.cat)) {
    return [tLen('w', 'Width'), tLen('d', 'Depth'), tLen('h', 'Height'), tLen('offset', 'Default Elevation', 'Placement'),
      ...(t.flow != null ? [num('flow', 'Default Flow (L/s)', 'Mechanical')] : []), ...(t.load != null ? [num('load', 'Apparent Load (VA)', 'Electrical')] : []),
      tMat('mat', 'Material'), ...TYPE_IDENT];
  }
  return null;
}

export const MEP_FIELDS: { [key: string]: FieldDef } = {
  systemType: { label: 'System Type', get: (e, c) => c.doc.type(c.regen.get(e.id)?.sysId)?.name || '' },
  systemName: { label: 'System Name', get: (e, c) => systemNames(c, e.id) },
  size: { label: 'Size', get: (e, c) => { const g = c.regen.get(e.id); return g ? sizeLabel({ cat: e.cat, shape: g.shape, w: g.w, h: g.h, nominal: g.nominal }) : ''; } },
  flow: { label: 'Flow (L/s)', kind: 'num', get: (e, c) => { if (RUN_CATS.has(e.cat) && mepDef(e.cat).systems) return c.regen.get(e.id)?.flow ?? ''; return e.flow ?? c.doc.type(e.typeId)?.flow ?? ''; } },
  load: { label: 'Load (VA)', kind: 'num', get: (e, c) => e.load ?? c.doc.type(e.typeId)?.load ?? 0 },
};
