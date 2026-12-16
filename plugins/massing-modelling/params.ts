// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties of masses, site limits and zones, and context, the schedule fields of masses and
// the "mass floors" schedule rows (one per floor, for the Mass Floors schedule).
import { massingSettings, TYPOLOGIES, TYPOLOGY_PARAM_LABEL, ROOFS, STRUCTURES } from './catalog.js';
import { stackOf, withFloors } from './geom.js';
import type { Choice, FieldDef, Param, ParamCtx } from '../../src/plugin/model.js';
import type { Doc, ElementRecord, Regen } from '../../src/plugin-api/declared.js';
import type { TypologyParam } from './catalog.js';
import type { MassGeo, StackGroup } from './geom.js';

/** A row of the Mass Floors schedule (massFloorRows): a floor of a mass, its function, elevation (mm), height, area and outer perimeter. */
export interface MassFloorRow { id: string; cat: 'massFloor'; massName: string; floorNo: number; fn: string; fnName: string; elev: number; h: number; area: number; perimeter: number; levelId?: string }

export const G_ID = 'Identification', G_CON = 'Placement', G_SHAPE = 'Massing', G_FL = 'Floors', G_ROOF = 'Roof', G_EN = 'Energy and Carbon', G_AREA = 'Area Metrics', G_ZON = 'Zoning', G_CTX = 'Context';
export const geo = (e: ElementRecord, c: ParamCtx) => c.regen.get(e.id);
export const text = (key: string, label: string, group = G_ID): Param => ({ key, label, group, kind: 'text', get: (e) => e[key] ?? '', set: (v) => ({ [key]: v }) });
export const ro = (key: string, label: string, group: string, get: (e: ElementRecord, c: ParamCtx) => unknown, kind = 'ro'): Param => ({ key, label, group, kind, get, readonly: true });
export const len = (key: string, label: string, group: string, extra: Partial<Param> = {}): Param => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v > 0 ? v : undefined }), ...extra });
export const num = (key: string, label: string, group: string, extra: Partial<Param> = {}): Param => ({ key, label, group, kind: 'num', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v > 0 ? v : undefined }), ...extra });
const fnOptions = (c: ParamCtx) => massingSettings(c.doc).functions.map((f): Choice => [f.id, f.name]);
const m2 = (v: number | null | undefined) => (v == null ? '' : `${Math.round(v / 1e6).toLocaleString()} m²`);

// Generator parameters (length, depth, ...) of a parametric mass.
const genLen = (k: TypologyParam): Param => ({
  key: `gen_${k}`, label: TYPOLOGY_PARAM_LABEL[k], group: G_SHAPE, kind: 'len',
  when: (e) => !!e.gen && (TYPOLOGIES[e.gen.type]?.params || []).includes(k),
  get: (e) => { const g = e.gen; return g ? (g[k] ?? TYPOLOGIES[g.type]?.def?.[k] ?? 0) : 0; },
  set: (v, e) => (v > 0 ? { gen: { ...e.gen, [k]: v } } : null),
});

// Apply a change to every group of the stack (or the top group for the floor count: fewer than the groups
// below it have, and the groups are taken off from the top down to as many floors as asked: withFloors).
const stackSet = (fn: (st: Required<StackGroup>[], v: number) => StackGroup[]) => (v: number, e: ElementRecord) => ({ stack: fn(stackOf(e), v), floors: undefined, floorH: undefined, fn: undefined });
const sameAll = <K extends keyof StackGroup>(list: Required<StackGroup>[], k: K) => (list.every((g) => g[k] === list[0][k]) ? list[0][k] : undefined);

export const MASSING_INSTANCE: { mass: Param[] } = {
  mass: [
    { key: 'levelId', label: 'Storey', group: G_CON, kind: 'level', get: (e) => e.levelId ?? null, set: (v) => ({ levelId: v || null }) },
    { key: 'baseOffset', label: 'Base Offset', group: G_CON, kind: 'len', get: (e) => e.baseOffset || 0, set: (v) => ({ baseOffset: v }) },
    { key: 'onTerrain', label: 'Sits on Terrain', group: G_CON, kind: 'bool', get: (e) => e.onTerrain !== false, set: (v) => ({ onTerrain: v }) },
    ro('typology', 'Typology', G_SHAPE, (e) => (e.gen ? TYPOLOGIES[e.gen.type]?.label || e.gen.type : 'Sketched footprint')),
    ...(['L', 'L2', 'W', 'R'] as TypologyParam[]).map(genLen),
    { key: 'gen_rot', label: 'Rotation', group: G_SHAPE, kind: 'angle', when: (e) => !!e.gen && e.gen.type !== 'line', get: (e) => e.gen?.rot || 0, set: (v, e) => ({ gen: { ...e.gen, rot: v } }) },
    { key: 'gen_align', label: 'Path Alignment', group: G_SHAPE, kind: 'enum', when: (e) => e.gen?.type === 'line', options: () => [['center', 'Centre'], ['left', 'Left edge'], ['right', 'Right edge']], get: (e) => e.gen?.align || 'center', set: (v, e) => ({ gen: { ...e.gen, align: v } }) },
    {
      key: 'floorsTotal', label: 'Floors', group: G_FL, kind: 'num', get: (e) => stackOf(e).reduce((s, g) => s + g.n, 0),
      set: stackSet(withFloors),
    },
    {
      key: 'floorH', label: 'Floor-to-Floor Height', group: G_FL, kind: 'len', get: (e) => { const st = stackOf(e); return sameAll(st.slice(st.length > 1 ? 1 : 0), 'h') ?? st[st.length - 1].h; },
      set: stackSet((st, v) => (v > 0 ? st.map((g, i) => (i === 0 && st.length > 1 ? g : { ...g, h: v })) : st)),
    },
    {
      key: 'fnAll', label: 'Function', group: G_FL, kind: 'enum', options: (c: ParamCtx) => [['', '<by floor>'], ...fnOptions(c)], get: (e) => sameAll(stackOf(e), 'fn') ?? '',
      set: (v, e) => (v ? { stack: stackOf(e).map((g) => ({ ...g, fn: v })), floorFns: undefined, fn: undefined, floors: undefined, floorH: undefined } : null),
    },
    {
      key: 'groundFn', label: 'Ground Floor Function', group: G_FL, kind: 'enum', options: fnOptions, get: (e) => e.floorFns?.[0] || stackOf(e)[0].fn,
      set: (v, e) => {
        const st = stackOf(e);
        if (st[0].n === 1) return { stack: [{ ...st[0], fn: v }, ...st.slice(1)], floors: undefined, floorH: undefined, fn: undefined };
        return { stack: [{ ...st[0], n: 1, fn: v }, { ...st[0], n: st[0].n - 1 }, ...st.slice(1)], floors: undefined, floorH: undefined, fn: undefined };
      },
    },
    {
      key: 'groundH', label: 'Ground Floor Height', group: G_FL, kind: 'len', get: (e) => stackOf(e)[0].h,
      set: (v, e) => {
        if (!(v > 0)) return null;
        const st = stackOf(e);
        if (st[0].n === 1) return { stack: [{ ...st[0], h: v }, ...st.slice(1)], floors: undefined, floorH: undefined, fn: undefined };
        return { stack: [{ ...st[0], n: 1, h: v }, { ...st[0], n: st[0].n - 1 }, ...st.slice(1)], floors: undefined, floorH: undefined, fn: undefined };
      },
    },
    { key: 'editStack', label: 'Floor Stack', group: G_FL, kind: 'button', button: 'Edit...', action: 'cmd:editStack' },
    { key: 'roof', label: 'Roof', group: G_ROOF, kind: 'enum', options: () => ROOFS, get: (e) => e.roof || 'flat', set: (v) => ({ roof: v === 'flat' ? undefined : v }) },
    { key: 'pitch', label: 'Pitch (°)', group: G_ROOF, kind: 'num', when: (e) => !!e.roof && e.roof !== 'flat', get: (e) => e.pitch ?? 30, set: (v) => (v > 0 && v < 75 ? { pitch: v } : null) },
    ro('roofNote', 'Roof Built', G_ROOF, (e, c) => { const r = geo(e, c)?.roofs?.[0]; return !r ? '' : r.asked && r.asked !== r.kind ? `${r.kind} (${r.asked} needs a convex plate without courtyards)` : r.kind; }),
    { key: 'structure', label: 'Structure', group: G_EN, kind: 'enum', options: () => [['', '<project default>'], ...STRUCTURES.map((s): Choice => [s.id, s.name])], get: (e) => e.structure || '', set: (v) => ({ structure: v || undefined }) },
    { key: 'wwr', label: 'Window-to-Wall Ratio (%)', group: G_EN, kind: 'num', get: (e, c) => Math.round(100 * (e.wwr ?? massingSettings(c.doc).wwr)), set: (v) => (v >= 0 && v <= 95 ? { wwr: v / 100 } : null) },
    ro('gfa', 'Gross Floor Area', G_AREA, (e, c) => geo(e, c)?.gfa, 'area'),
    ro('gfaByFn', 'GFA by Function', G_AREA, (e, c) => { const g = geo(e, c) as MassGeo | null; const S = massingSettings(c.doc); return g ? Object.entries(g.byFn).map(([fn, a]) => `${S.fn(fn).name} ${m2(a)}`).join(', ') : ''; }),
    ro('nfa', 'Net Floor Area', G_AREA, (e, c) => { const g = geo(e, c) as MassGeo | null; const S = massingSettings(c.doc); return g ? Object.entries(g.byFn).reduce((s, [fn, a]) => s + a * S.fn(fn).eff, 0) : 0; }, 'area'),
    ro('footprint', 'Footprint', G_AREA, (e, c) => { return geo(e, c)?.footArea; }, 'area'),
    ro('heightTotal', 'Height', G_AREA, (e, c) => { const g = geo(e, c); return g ? g.height + g.rise : 0; }, 'len'),
    ro('facadeArea', 'Facade Area', G_AREA, (e, c) => geo(e, c)?.facade, 'area'),
    ro('volume', 'Volume', G_AREA, (e, c) => geo(e, c)?.volume, 'vol'),
    text('name', 'Name'), text('mark', 'Mark'), text('comments', 'Comments'),
  ],
};

export const MASSING_FIELDS: { [key: string]: FieldDef } = {
  massName: { label: 'Mass', get: (e) => e.name || e.mark || '' },
  massType: { label: 'Typology', get: (e) => (e.gen ? TYPOLOGIES[e.gen.type]?.label || e.gen.type : 'Sketched') },
  massFloors: { label: 'Floors', kind: 'num', get: (e, c) => c.regen.get(e.id)?.floors.length || 0 },
  massHeight: { label: 'Height', kind: 'len', get: (e, c) => { const g = c.regen.get(e.id); return g ? g.height + g.rise : 0; } },
  massGfa: { label: 'GFA', kind: 'area', get: (e, c) => c.regen.get(e.id)?.gfa || 0 },
  massNfa: { label: 'NFA', kind: 'area', get: (e, c) => { const g = c.regen.get(e.id) as MassGeo | null; const S = massingSettings(c.doc); return g ? Object.entries(g.byFn).reduce((s, [fn, a]) => s + a * S.fn(fn).eff, 0) : 0; } },
  massFootprint: { label: 'Footprint', kind: 'area', get: (e, c) => c.regen.get(e.id)?.footArea || 0 },
  massFunctions: { label: 'Functions', get: (e, c) => { const g = c.regen.get(e.id); const S = massingSettings(c.doc); return g ? Object.keys(g.byFn).map((fn) => S.fn(fn).name).join(', ') : ''; } },
  floorMass: { label: 'Mass', get: (e) => e.massName },
  floorNumber: { label: 'Floor', kind: 'num', get: (e) => e.floorNo },
  floorFn: { label: 'Function', get: (e) => e.fnName },
  floorElev: { label: 'Elevation', kind: 'len', get: (e) => e.elev },
  floorHeight: { label: 'Floor Height', kind: 'len', get: (e) => e.h },
  floorArea: { label: 'Floor Area', kind: 'area', get: (e) => e.area },
  floorPerimeter: { label: 'Exterior Perimeter', kind: 'len', get: (e) => e.perimeter },
};

export const MASS_FIELDS = ['massName', 'massType', 'massFunctions', 'massFloors', 'massHeight', 'massFootprint', 'massGfa', 'massNfa', 'count'];
export const MASS_FLOOR_FIELDS = ['floorMass', 'floorNumber', 'floorFn', 'floorElev', 'floorHeight', 'floorArea', 'floorPerimeter'];

// One row per floor of every mass (the "Mass Floors" schedule).
export function massFloorRows(doc: Doc, regen: Regen) {
  const S = massingSettings(doc);
  const rows: MassFloorRow[] = [];
  for (const m of doc.byCat('mass')) {
    const g: MassGeo | null = regen.get(m.id);
    if (!g) continue;
    for (const f of g.floors) {
      let per = 0;
      for (const s of f.shapes) for (const ring of [s.outer, ...s.holes]) for (let i = 0; i < ring.length; i++) per += Math.hypot(ring[(i + 1) % ring.length][0] - ring[i][0], ring[(i + 1) % ring.length][1] - ring[i][1]);
      rows.push({ id: m.id, cat: 'massFloor', massName: m.name || m.mark || 'Mass', floorNo: f.i + 1, fn: f.fn, fnName: S.fn(f.fn).name, elev: g.base + f.z0, h: f.h, area: f.area, perimeter: per, levelId: m.levelId });
    }
  }
  return rows;
}
