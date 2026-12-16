// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramp properties for Properties, Type Settings and schedules.
import { slopeText } from './geom.js';
import type * as P from '../../src/model/params.js';
import type { FieldDef, Param, ParamCtx } from '../../src/plugin/model.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { RampGeo } from './geom.js';

const g = (e: ElementRecord, c: ParamCtx) => c.regen.get(e.id) as RampGeo | null;
const level = (key: string, label: string, none?: string): Param => ({ key, label, group: 'Placement', kind: 'level', none, get: (e) => e[key] ?? null, set: (v) => ({ [key]: v || null }) });
const len = (key: string, label: string, group = 'Placement'): Param => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v }) });
const ro = (key: string, label: string, get: (e: ElementRecord, c: ParamCtx) => unknown, kind = 'ro'): Param => ({ key, label, group: 'Dimensions', kind, get, readonly: true });
const text = (key: string, label: string, def: string): Param => ({ key, label, group: 'Graphics', kind: 'text', get: (e) => e[key] ?? def, set: (v) => ({ [key]: v }) });

export const slopeLabel = (gg: RampGeo | null | undefined) => {
  const s = gg?.slope ?? 0;
  return s > 0 ? `${slopeText(s)} (${(s * 100).toFixed(1)}%)` : '';
};
const rise = (e: ElementRecord, c: ParamCtx) => { const gg = g(e, c); return gg ? gg.z1 - gg.z0 : 0; };

export const RAMP_INSTANCE: { ramp: Param[] } = {
  ramp: [
    level('baseLevel', 'Base Storey'), len('baseOffset', 'Base Offset'),
    level('topLevel', 'Top Storey', 'None'), len('topOffset', 'Top Offset'),
    {
      key: 'height', label: 'Height', group: 'Placement', kind: 'len',
      get: (e, c) => (e.topLevel ? g(e, c)?.H ?? 0 : e.height ?? 600),
      set: (v, e) => (e.topLevel || !(v > 0) ? null : { height: v }),
      readonlyIf: (e: ElementRecord) => !!e.topLevel,
    },
    text('textUp', 'Text (Up)', 'UP'), text('textDown', 'Text (Down)', 'DN'),
    { ...len('width', 'Width', 'Dimensions'), get: (e, c) => e.width || c.doc.type(e.typeId)?.width || 1200, set: (v) => (v >= 100 ? { width: v } : null) },
    ro('rise', 'Rise', rise, 'len'),
    ro('length', 'Sloped Length', (e, c) => g(e, c)?.total ?? 0, 'len'),
    ro('slope', 'Slope', (e, c) => slopeLabel(g(e, c))),
    ro('maxSlope', 'Maximum Slope', (e, c) => `1 : ${c.doc.type(e.typeId)?.maxSlope || 12}`),
    ro('need', 'Length Needed at Max Slope', (e, c) => g(e, c)?.need ?? 0, 'len'),
    ro('runs', 'Runs / Landings', (e, c) => { const gg = g(e, c); return gg ? `${gg.runs.length} / ${gg.landings.length}` : ''; }),
    { key: 'mark', label: 'Mark', group: 'Identification', kind: 'text', get: (e) => e.mark ?? '', set: (v) => ({ mark: v }) },
    { key: 'comments', label: 'Comments', group: 'Identification', kind: 'text', get: (e) => e.comments ?? '', set: (v) => ({ comments: v }) },
  ],
};

export function rampTypeParams(_t: TypeRecord, { tLen, tMat, TYPE_IDENT }: Pick<typeof P, 'tLen' | 'tMat' | 'TYPE_IDENT'>): Param<TypeRecord>[] {
  const pos = (p: Param<TypeRecord>): Param<TypeRecord> => ({ ...p, set: (v) => (v > 0 ? { [p.key]: v } : null) });
  return [
    { key: 'shape', label: 'Shape', group: 'Construction', kind: 'enum', options: () => [['thick', 'Thick'], ['solid', 'Solid']], get: (tt) => tt.shape || 'thick', set: (v) => ({ shape: v }) },
    pos(tLen('thickness', 'Thickness', 'Construction')),
    { key: 'function', label: 'Function', group: 'Construction', kind: 'enum', options: () => { return [['Interior', 'Interior'], ['Exterior', 'Exterior']]; }, get: (tt) => tt.function || 'Interior', set: (v) => ({ function: v }) },
    { key: 'railings', label: 'Railings on Both Sides', group: 'Construction', kind: 'bool', get: (tt) => tt.railings !== false, set: (v) => ({ railings: v }) },
    tMat('mat', 'Ramp Material'),
    pos(tLen('maxRun', 'Maximum Run Length', 'Limits')),
    { key: 'maxSlope', label: 'Maximum Slope (1 : x)', group: 'Limits', kind: 'num', get: (tt) => tt.maxSlope || 12, set: (v) => (v >= 1 ? { maxSlope: v } : null) },
    pos(tLen('width', 'Default Width', 'Limits')),
    ...TYPE_IDENT,
  ];
}

// Schedule fields (Length, Width, Area and Volume come from the generic ones).
export const RAMP_FIELDS: { [key: string]: FieldDef } = {
  rampSlope: { label: 'Slope', get: (e, c) => slopeLabel(g(e, c)) },
  rampRise: { label: 'Rise', kind: 'len', get: rise },
};
