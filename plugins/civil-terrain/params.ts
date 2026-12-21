// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties for civil elements and their types, and their schedule fields.
import { rl } from './catalog.js';
import { terrainRegions, topoVolumes } from './terrain.js';
import type { FieldDef, Param, ParamCtx, tLen, tMat } from '../../src/plugin/model.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import type { TopoGeo } from './terrain.js';

/** What a class's type settings are made with (civilClass passes src/model/params.js's helpers). */
export interface TypeParamHelpers { tLen: typeof tLen; tMat: typeof tMat; TYPE_IDENT: Param<TypeRecord>[] }

export const G_CON = 'Placement', G_DIM = 'Dimensions', G_ID = 'Identification', G_CIV = 'Civil';
export const len = (key: string, label: string, group: string, extra: Partial<Param> = {}): Param => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v }), ...extra });
export const ro = (key: string, label: string, group: string, get: (e: ElementRecord, c: ParamCtx) => unknown, kind = 'ro'): Param => ({ key, label, group, kind, get, readonly: true });
const text = (key: string, label: string, group = G_ID): Param => ({ key, label, group, kind: 'text', get: (e) => e[key] ?? '', set: (v) => ({ [key]: v }) });
export const level = (label = 'Storey'): Param => ({ key: 'levelId', label, group: G_CON, kind: 'level', get: (e) => e.levelId ?? null, set: (v) => ({ levelId: v }) });
export const rot: Param = { key: 'rot', label: 'Rotation', group: G_CON, kind: 'angle', get: (e) => e.rot || 0, set: (v) => ({ rot: v }) };
export const IDENT = [text('mark', 'Mark'), text('comments', 'Comments')];
export const typeOf = (e: ElementRecord, c: ParamCtx): Partial<TypeRecord> => c.doc.type(e.typeId) || {};
export const geo = (e: ElementRecord, c: ParamCtx) => c.regen.get(e.id);

const m3 = (v: number | null | undefined) => (v == null ? '' : `${(v / 1e9).toFixed(1)} m³`);
const vol = (key: 'cut' | 'fill') => (e: ElementRecord, c: ParamCtx) => m3(topoVolumes(c.regen.get(e.id) as TopoGeo | null)?.[key]);

// (what is worked out from the areas that grade a terrain, shown where a plugin brings some: terrainRegions.add)
const graded = (p: Param): Param => ({ ...p, when: () => terrainRegions.all().length > 0 });

export const CIVIL_INSTANCE: { topo: Param[] } = {
  topo: [
    level('Reference Storey'),
    ro('npts', 'Survey Points', G_CIV, (e) => e.points?.length ?? 0),
    graded({ key: 'grading', label: 'Apply Grading', group: G_CIV, kind: 'bool', get: (e) => !e.noGrading, set: (v) => ({ noGrading: v ? undefined : true }) }),
    graded(ro('gradedBy', 'Grading Areas', G_CIV, (e, c) => c.regen.get(e.id)?.regions?.length ?? 0)),
    graded(ro('cut', 'Cut', G_CIV, vol('cut'))), graded(ro('fill', 'Fill', G_CIV, vol('fill'))),
    graded(ro('net', 'Net (fill - cut)', G_CIV, (e, c) => { const v = topoVolumes(c.regen.get(e.id) as TopoGeo | null); return v ? m3(v.fill - v.cut) : ''; })),
    ro('minRL', 'Lowest Point (RL)', G_CIV, (e, c) => { const g = c.regen.get(e.id); return g ? rl(g.tin.bbox.minZ) : ''; }),
    ro('maxRL', 'Highest Point (RL)', G_CIV, (e, c) => { const g = c.regen.get(e.id); return g ? rl(g.tin.bbox.maxZ) : ''; }),
    ...IDENT,
  ],
};

export function civilTypeParams(t: TypeRecord, { tLen, tMat, TYPE_IDENT }: TypeParamHelpers): Param<TypeRecord>[] | null {
  const num = (key: string, label: string, group: string): Param<TypeRecord> => ({ key, label, group, kind: 'num', get: (tt) => tt[key] ?? 0, set: (v) => ({ [key]: v }) });
  switch (t.cat) {
    case 'topo': return [tLen('thk', 'Thickness'), tLen('contour', 'Contour Interval', 'Graphics'), num('majorEvery', 'Major Contour Every', 'Graphics'), tMat('topMat', 'Surface Material'), tMat('mat', 'Body Material'), ...TYPE_IDENT];
    default: return null;
  }
}

export const CIVIL_FIELDS: { [key: string]: FieldDef } = {
};
