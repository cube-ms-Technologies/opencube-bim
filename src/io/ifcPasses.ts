// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC export passes for the core classes: generic/imported geometry and groups. src/builtin.js
// registers them in this order via ifc.export.register(key, { order, run(ifc) }) (src/kernel/api.js);
// `ifc` is the context the writer (plugins/io-ifc-export) hands each pass.
import { E, I, T, bool, label, ident, psetName } from './ifcValues.js';
import type { IfcTyped } from './ifcValues.js';
import { isForeign, requiresLabel } from '../model/foreign.js';
import { hostOf } from '../model/hosts.js';
import type { Doc } from '../model/doc.js';
import type { Regen } from '../geometry/regen.js';
import type { ElementRecord } from '../plugin-api/declared.js';

/** An entity the STEP writer has written: #ref in the file. */
export interface StepRef { ref: number }

/** A storey as the writer keeps it: its entity, its placement, its elevation and what it contains. */
export interface IfcStorey { ent: StepRef; pl: StepRef; elev: number; contained: StepRef[]; spaces: StepRef[] }

/** A property set's values by property name (a value left out, null or undefined, is not written). */
export type IfcProps = Record<string, IfcTyped | null | undefined>;

/**
 * What the IFC writer (plugins/io-ifc-export) hands each export pass: the document, the STEP writer S,
 * the elements to write and its helpers. The members the passes here use are typed; the writer's
 * other helpers are its own.
 */
export interface IfcExportContext {
  readonly doc: Doc;
  readonly regen: Regen;
  /** The export's options; `stats` gathers what it did (proxies: the classes written as proxies). */
  readonly opts: { stats?: { proxies?: string[] } };
  /** The STEP writer: add(TYPE, ...attributes) writes an entity. */
  readonly S: { add(type: string, ...attributes: unknown[]): StepRef };
  /** Every element of the document. */
  readonly elements: readonly ElementRecord[];
  /** The owner history every rooted entity names. */
  readonly oh: StepRef;
  /** A GlobalId of its own for a seed. */
  gid(seed: string): string;
  /** A product's GlobalId: the one it was imported with, else one from its id. */
  pgid(el: ElementRecord): string;
  /** The storey of a level (the first storey for none). */
  storeyOf(levelId: string | undefined): IfcStorey;
  /** A placement in a storey. */
  placeIn(storey: IfcStorey): StepRef;
  /** A tessellated Body of mesh parts (null when they have no triangles). */
  tessBody(parts: readonly { mat?: string; pos?: ArrayLike<number> }[], storey: IfcStorey): StepRef | null;
  /** A product definition shape of representations. */
  pds(reps: readonly StepRef[]): StepRef;
  /** Counts one more entity of an IFC class (what the export reports). */
  count(ifcClass: string): void;
  /** The product written for an element id. */
  readonly productOf: Map<string, { ent: StepRef; pl: StepRef; st: IfcStorey }>;
  /** The entity written for an element id (for model groups). */
  readonly entOf: Map<string, StepRef>;
  /** Relates an entity to what `key` names, made once by `make` (a material association). */
  associate(key: string, make: () => StepRef, ent: StepRef): void;
  /** The entity of a material. */
  matEnt(id: string): StepRef;
  /** A property set on an entity. */
  pset(ent: StepRef, name: string, props: IfcProps): void;
  /** The identity property set of an element's entity, with the class it is listed under (and the entity, for model groups). */
  identity(ent: StepRef, el: ElementRecord, className: string): void;
  /** The writer's other helpers. */
  readonly [helper: string]: unknown;
}

// ---------------------------------------------------------------- imported / generic geometry
function ifcGeneric(ifc: IfcExportContext) {
  const { doc, regen, opts, S, pgid, oh, storeyOf, placeIn, matEnt, associate, pset, identity, pds, tessBody, productOf, count, elements } = ifc;
  const PROXY_OK = new Set(['IfcBuildingElementProxy', 'IfcCovering', 'IfcRailing', 'IfcRoof', 'IfcSlab', 'IfcStair', 'IfcMember', 'IfcPlate', 'IfcFurniture', 'IfcChimney', 'IfcShadingDevice', 'IfcRamp', 'IfcRampFlight', 'IfcCurtainWall', 'IfcColumn', 'IfcBeam', 'IfcWall', 'IfcFooting', 'IfcPile', 'IfcGeographicElement', 'IfcCivilElement', 'IfcDistributionChamberElement']);
  const propValue = (v: unknown) => {
    if (typeof v === 'boolean') return bool(v);
    if (typeof v === 'number' && Number.isFinite(v)) return Number.isInteger(v) ? T('IFCINTEGER', I(v)) : T('IFCREAL', v);
    if (v == null || v === '') return null;
    return label(String(v).slice(0, 255));
  };
  for (const el of elements) {
    // elements of plugins that are not loaded are written as proxies from their saved shape
    const foreign = isForeign(el);
    if (el.cat !== 'generic' && !foreign) continue;
    const g = regen.get(el.id);
    if (!g?.pos?.length) continue;
    const host = hostOf(doc, el);
    const st = storeyOf(el.levelId || el.baseLevel || host?.levelId || host?.baseLevel);
    const pl = placeIn(st);
    const body = tessBody(foreign ? g.parts : [{ mat: g.mat, pos: g.pos }], st);
    const ic = el.ifcClass;
    const cls = ic && PROXY_OK.has(ic) ? ic : 'IfcBuildingElementProxy';
    const name = el.name || (foreign ? el.mark || requiresLabel(doc, el) : 'Generic Object');
    if (foreign && opts.stats) { opts.stats.proxies ||= []; opts.stats.proxies.push(el.cat); }
    const objType = cls === 'IfcBuildingElementProxy' && el.ifcClass && el.ifcClass !== cls ? el.ifcClass : name;
    // IfcCivilElement has no predefined type; IfcPile adds a construction type
    const tail = cls === 'IfcCivilElement' ? [] : cls === 'IfcPile' ? [E('NOTDEFINED'), null] : [E('NOTDEFINED')];
    const ent = S.add(cls.toUpperCase(), pgid(el), oh, name, null, objType, pl, body ? pds([body]) : null, el.mark || null, ...tail);
    count(cls);
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
    if (g.mat) associate(`mat|${g.mat}`, () => matEnt(g.mat), ent);
    const props: IfcProps = {};
    for (const [k, v] of Object.entries(el.props || {}).slice(0, 200)) { const pv = propValue(v); if (pv) props[k.slice(0, 255)] = pv; }
    pset(ent, 'Imported_Properties', props);
    identity(ent, el, 'Generic Objects');
  }
}

// ---------------------------------------------------------------- model groups
function ifcGroups(ifc: IfcExportContext) {
  const { doc, S, gid, pgid, oh, pset, entOf, productOf, count, elements } = ifc;
  // Each group instance becomes an IfcGroup (ObjectType: its group type); its members, exported as
  // their own entities, are assigned by IfcRelAssignsToGroup, and a nested group is a member of its parent.
  const groupEls = elements.filter((e) => e.cat === 'group');
  if (groupEls.length) {
    const groupEnt = new Map<string, StepRef>();
    for (const el of groupEls) {
      const t = doc.type(el.typeId);
      const ent = S.add('IFCGROUP', pgid(el), oh, t?.name || 'Group', el.comments || null, `Group:${t?.name || ''}`);
      count('IfcGroup');
      groupEnt.set(el.id, ent);
      pset(ent, psetName('Group'), { GroupType: label(t?.name || ''), ElementId: ident(el.id), ReferenceStorey: label(doc.level(el.levelId)?.name || ''), Mirrored: bool(!!el.mirrored) });
    }
    for (const el of groupEls) {
      const objs = elements.filter((e) => e.groupId === el.id).map((e) => groupEnt.get(e.id) || productOf.get(e.id)?.ent || entOf.get(e.id)).filter(Boolean);
      if (objs.length) S.add('IFCRELASSIGNSTOGROUP', gid(`${el.id}|members`), oh, null, null, [...new Set(objs)], null, groupEnt.get(el.id));
    }
  }
}

/** The passes above: [key, run(ifc), order]. */
export const IFC_PASSES: [key: string, run: (ifc: IfcExportContext) => void, order: number][] = [
  ['generic', ifcGeneric, 100],
  ['groups', ifcGroups, 210],
];
