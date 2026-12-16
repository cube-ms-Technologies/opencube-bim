// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC4 (ISO 10303-21) export. Lengths in millimetres, areas in m², volumes in m³.
// Spatial structure: IfcProject > IfcSite > IfcBuilding > IfcBuildingStorey per level.
// GlobalIds are derived from element ids, so exporting the same project twice gives the same GUIDs.
// This file is the writer: what a file starts with, and what a pass writes with. The rest comes
// from the passes the classes register (the core's are in src/io/ifcPasses.js); the values a pass
// hands the writer are in src/io/ifcValues.js. opts.ports asks the MEP passes for connected ports.
import * as G from '../../src/core/geom.js';
import { ifcExport, ifcElements, projectLocations, categories } from '../../src/kernel/api.js';
import { arcFromBulge } from '../../src/geometry/regen.js';
import * as C from '../../src/core/clip.js';
import { sweepExtrusions } from '../../src/geometry/sweep.js';
import { ifcGuid, E, I, bool, label, ident, real, psetName } from '../../src/plugin/io.js';
import { writeProject, prepareObjects } from './project.js';
import { APP_NAME, branding } from '../../src/ui/brand.js';
import type { Doc, ElementRecord, IfcExportPass, Part, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Vec3 } from '../../src/core/vec3.js';
import type { Geo, Layer, Sweep, SweepExtrusion } from '../../src/plugin/geometry.js';
import type { ProjectData } from '../../src/plugin/model.js';
import { hasEnds } from '../../src/plugin/model.js';

/** A value the writer writes as STEP: $ (null), a boolean, a number, a text, a list, or an object (StepObject). */
export type StepValue = null | undefined | boolean | number | string | StepValue[] | StepObject;
/** A value as an object: a reference to an entity (#ref), an integer, an enumeration, a typed value, or * (DERIVED). */
export interface StepObject { ref?: number; int?: number; enumv?: string; typed?: string; v?: StepValue; derived?: boolean }
/** A reference to an entity of the file (#ref): what add() returns. */
export interface StepRef { ref: number }
/** A storey as the writer keeps it: its entity, its placement, its height (mm), and what it holds. */
export interface IfcStorey { ent: StepRef; pl: StepRef; elev: number; contained: StepRef[]; spaces: StepRef[] }
/** The site's level, which what stands in the site (on no storey) is placed from: its height (mm); what it holds is siteContained. */
export interface IfcSiteLevel { elev: number; contained?: undefined }
/**
 * An element's product as the passes leave it for each other (productOf): its entity, its placement,
 * and the storey it is placed from (the site's level for what stands in the site). A plugin that keeps
 * more on its products says so by augmenting this interface (a pile cap the piles under it).
 */
export interface IfcProduct { ent: StepRef; pl: StepRef; st: IfcStorey | IfcSiteLevel }
/** What the IFC project file adds to the export (./project.js): the project as Save saves it (doc.toJSON, its records by id) and what plugins keep in the file. */
export interface IfcProjectFile { json: ProjectData; extras?: { [plugin: string]: unknown } }
/** How exportIFC writes: the file's name and author, counts to fill in, connected ports for the MEP passes, and the project file's parts. */
export interface IfcExportOptions {
  fileName?: string;
  author?: string;
  /** Filled in: how many entities of each kind, and the elements written as proxies. */
  stats?: { counts?: { [cls: string]: number }; proxies?: unknown[] };
  ports?: boolean;
  project?: IfcProjectFile;
}
/** A point as the writer maps one into a storey: [x, y, z] in mm. */
type MapXyz = (x: number, y: number, z: number) => number[];

/**
 * What the writer hands every pass (ifc.export.register in src/kernel/api.js): the project, the STEP
 * writer S, the entities made before the passes, the helpers they write with, and what they leave for
 * each other and for the relationships written at the end.
 */
export interface IfcWriter {
  doc: Doc; regen: Regen; opts: IfcExportOptions; S: Step; info: Doc['info'];
  used: Set<string>; usedGuids: Set<string>;
  /** A GlobalId from a seed, one no other entity has. */
  gid(seed: string): string;
  /** A product's GlobalId: the one it was imported with, else one from its id. */
  pgid(el: ElementRecord): string;
  levels: ElementRecord[]; projectSeed: string;
  pt3(x: number, y: number, z: number): StepRef; pt2(x: number, y: number): StepRef;
  dir3(x: number, y: number, z: number): StepRef; dir2(x: number, y: number): StepRef;
  origin: StepRef; zAxis: StepRef; axis3(p?: StepRef | null, refDir?: StepRef | null): StepRef; identityAxis: StepRef;
  now: Date; person: StepRef; org: StepRef; pao: StepRef; devOrg: StepRef; app: StepRef; oh: StepRef;
  hasMEP: boolean; flowUnit(): StepRef; units: StepRef;
  ctx: StepRef; ctxBody: StepRef; ctxAxis: StepRef; ctxFoot: StepRef;
  project: StepRef; sitePl: StepRef; loc: { lat: number; lon: number; elevation?: number } | null; dms(x: number): StepValue[];
  site: StepRef; bldgPl: StepRef; bldg: StepRef;
  storeys: Map<string, IfcStorey>; firstStorey: IfcStorey;
  storeyOf(levelId: string | null | undefined): IfcStorey;
  placeIn(st: { pl: StepRef }): StepRef;
  matEnt(id: string): StepRef; styleFor(id: string): StepRef; styled(item: StepRef, matId?: string | null): StepRef;
  layerSet(t: TypeRecord, kind: string | undefined): StepRef;
  matAssoc: Map<string, { relating: StepRef; objects: StepRef[] }>;
  associate(key: string, relatingFactory: () => StepRef, obj: StepRef): void;
  typeRels: Map<string, { ent: StepRef; objects: StepRef[] }>;
  TYPE_CLASS: { [kind: string]: [string, string?] };
  typeOf(typeId: string, kind: string, obj: StepRef | null, extra?: { op?: string; part?: string }): void;
  psets: Map<string, { name: string; props: [string, StepValue][]; objects: StepRef[] }>;
  pset(obj: StepRef, name: string, props: { [prop: string]: StepValue }): void;
  qto(obj: StepRef, seed: string, name: string, list: [kind: string, name: string, value: number][]): void;
  entOf: Map<string, StepRef>;
  identity(obj: StepRef, el: ElementRecord, cat: string): void;
  shapeRep(c: StepRef, id: string, type: string, items: StepValue[]): StepRef;
  pds(reps: StepValue[]): StepRef;
  ring2(pts: readonly PointLike[]): StepRef | null;
  profileOf(outer: PointLike[], holes?: PointLike[][], name?: string | null): StepRef | null;
  extrudeZ(prof: StepRef | null, z0: number, depth: number, matId?: string | null): StepRef | null;
  faceSets(parts: readonly Part[] | null, xf: MapXyz): StepRef[];
  storeyXf(st: { elev: number }): MapXyz;
  tessBody(parts: readonly Part[] | null, st: { elev: number }): StepRef | null;
  sweptBody(items: (StepRef | null | undefined)[]): StepRef | null;
  namedProfile(loops: PointLike[][], name?: string | null): StepRef | null;
  segmentSolid(prof: StepRef, e: SweepExtrusion, st: { elev: number }, clip: boolean): StepRef;
  sweepBody(list: { sw: Sweep | null | undefined; name?: string | null; mat?: string | null }[], st: { elev: number }): StepRef | null;
  rectProfile(cx: number, cy: number, x: number, y: number, refDir?: StepRef | null): StepRef;
  boxSolid(o: PointLike, dx: PointLike, sx: number, sy: number, z0: number, h: number, matId?: string | null): StepRef;
  polyArea(outer: readonly PointLike[], holes?: readonly PointLike[][]): number;
  typeName(el: ElementRecord): string;
  m2(v: number): number; m3(v: number): number;
  hostedOpening: Map<string, StepRef>; fillsDone: Set<string>;
  /** The product of each element, its placement, and the storey (or, for what stands in the site, the site's level) it is placed from. */
  productOf: Map<string, IfcProduct>;
  counts: { [cls: string]: number }; count(cls: string): void;
  elements: ElementRecord[];
  wallArc(el: ElementRecord): { c: Vec2; r: number; ccw: boolean } | null;
  wallBodyShape(el: ElementRecord, g: Geo): { outer: PointLike[]; holes: PointLike[][] }[];
  wallAxisCurve(el: ElementRecord, loc: (p: PointLike) => PointLike): StepRef;
  siteContained: StepRef[]; siteSt: IfcSiteLevel;
  /** What one pass leaves for the ones after it. */
  shared: { objects?: Set<string>; [key: string]: unknown };
  /** Entities no one element's (the project file marks them as written by the app). */
  written: StepRef[];
  /** The property sets each type's IFC type carries (the project file's objects: ./project.js). */
  typePsets: Map<string, StepRef[]>;
}

// ------------------------------------------------------------------ STEP encoding
const DERIVED: StepObject = { derived: true };
function str(s: unknown) {
  let out = '';
  for (const ch of String(s)) {
    const c = ch.codePointAt(0) ?? 0;
    if (ch === "'") out += "''";
    else if (ch === '\\') out += '\\\\';
    else if (c >= 32 && c <= 126) out += ch;
    else if (c <= 0xffff) out += `\\X2\\${c.toString(16).toUpperCase().padStart(4, '0')}\\X0\\`;
    else out += `\\X4\\${c.toString(16).toUpperCase().padStart(8, '0')}\\X0\\`;
  }
  return `'${out}'`;
}

function enc(v: StepValue): string {
  if (v === null || v === undefined) return '$';
  if (v === DERIVED) return '*';
  if (typeof v === 'boolean') return v ? '.T.' : '.F.';
  if (typeof v === 'number') return real(v);
  if (typeof v === 'string') return str(v);
  if (Array.isArray(v)) return `(${v.map(enc).join(',')})`;
  if (v.ref) return `#${v.ref}`;
  if (v.int !== undefined) return String(Math.round(v.int));
  if (v.enumv !== undefined) return `.${v.enumv}.`;
  if (v.typed) return `${v.typed}(${enc(v.v)})`;
  throw new Error(`Cannot encode ${JSON.stringify(v)}`);
}

class Step {
  /** What once() made, by its key. */
  declare cache: Map<string, unknown>;
  /** The DATA section, one entity a line. */
  declare lines: string[];
  /** The last entity's number. */
  declare n: number;
  constructor() { this.lines = []; this.n = 0; this.cache = new Map(); }
  add(type: string, ...args: StepValue[]): StepRef {
    const id = ++this.n;
    this.lines.push(`#${id}=${type}(${args.map(enc).join(',')});`);
    return { ref: id };
  }
  once<T>(key: string, make: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, make());
    return this.cache.get(key) as T;
  }
}

// ------------------------------------------------------------------ export
// After the project, its storeys, materials and types, passes write the rest:
// ifc.export.register(key, { order, run(ifc), units(doc) }) in src/kernel/api.js, where units names
// the derived units the pass needs ('flow'). `ifc` holds the writer S and the helpers below;
// ifc.shared holds what one pass leaves for the ones after it.
function ifcPasses() {
  // (the core's own pass, among them: classes written one element at a time)
  return [['elements', { order: 75, run: ifcElementsPass }] satisfies [string, IfcExportPass], ...ifcExport.entries()].map(([key, def], i) => ({ key, order: def.order ?? 500, i, run: def.run, units: def.units }))
    .sort((a, b) => a.order - b.order || a.i - b.i);
}

export function exportIFC(doc: Doc, regen: Regen, opts: IfcExportOptions = {}) {
  const S = new Step();
  const info = doc.info || {};
  const used = new Set<string>();
  const usedGuids = new Set<string>();
  const gid = (seed: string) => {
    let s = seed, i = 0;
    while (used.has(s)) s = `${seed}#${++i}`;
    used.add(s);
    let g = ifcGuid(s);
    while (usedGuids.has(g)) g = ifcGuid(`${s}#${++i}`);
    usedGuids.add(g);
    return g;
  };
  // Products keep the GlobalId they were imported with (unless a copy already used it).
  const pgid = (el: ElementRecord) => {
    const g = el?.ifcGuid;
    if (typeof g === 'string' && /^[0-9A-Za-z_$]{22}$/.test(g) && !usedGuids.has(g)) { usedGuids.add(g); used.add(el.id); return g; }
    return gid(el.id);
  };
  const levels = doc.levels();
  const projectSeed = levels[0]?.id || 'project';

  // Points and directions are shared.
  const pt3 = (x: number, y: number, z: number) => S.once(`p3|${real(x)}|${real(y)}|${real(z)}`, () => S.add('IFCCARTESIANPOINT', [x, y, z]));
  const pt2 = (x: number, y: number) => S.once(`p2|${real(x)}|${real(y)}`, () => S.add('IFCCARTESIANPOINT', [x, y]));
  const dir3 = (x: number, y: number, z: number) => {
    const l = Math.hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    return S.once(`d3|${real(x)}|${real(y)}|${real(z)}`, () => S.add('IFCDIRECTION', [x, y, z]));
  };
  const dir2 = (x: number, y: number) => {
    const l = Math.hypot(x, y) || 1;
    return S.once(`d2|${real(x / l)}|${real(y / l)}`, () => S.add('IFCDIRECTION', [x / l, y / l]));
  };
  const origin = pt3(0, 0, 0);
  const zAxis = dir3(0, 0, 1);
  const axis3 = (p?: StepRef | null, refDir?: StepRef | null) => S.add('IFCAXIS2PLACEMENT3D', p || origin, refDir ? zAxis : null, refDir || null);
  const identityAxis = S.add('IFCAXIS2PLACEMENT3D', origin, null, null);

  // Owner history
  const now = new Date();
  // (the project's author, as Project Details says: a name only where the project gives one)
  const person = S.add('IFCPERSON', null, opts.author ?? (info.author || 'Unknown'), null, null, null, null, null, null);
  const org = S.add('IFCORGANIZATION', null, info.organization || 'Organization', null, null, null);
  const pao = S.add('IFCPERSONANDORGANIZATION', person, org, null);
  // (the application is the edition's: its name, and its maker, or its name where it has none)
  const devOrg = S.add('IFCORGANIZATION', null, branding().maker || APP_NAME, null, null, null);
  const app = S.add('IFCAPPLICATION', devOrg, '1.0', APP_NAME, APP_NAME.replace(/[^A-Za-z0-9]+/g, '') || 'BIM');
  const oh = S.add('IFCOWNERHISTORY', pao, app, null, null, null, null, null, I(Math.floor(now.getTime() / 1000)));

  // Units and contexts (MEP flows are volumetric flow rates in m³/s)
  const hasMEP = ifcPasses().some((p) => p.units?.(doc)?.includes('flow')); // a pass that writes flows asks for their unit
  const flowUnit = () => S.add('IFCDERIVEDUNIT', [
    S.add('IFCDERIVEDUNITELEMENT', S.add('IFCSIUNIT', DERIVED, E('LENGTHUNIT'), null, E('METRE')), I(3)),
    S.add('IFCDERIVEDUNITELEMENT', S.add('IFCSIUNIT', DERIVED, E('TIMEUNIT'), null, E('SECOND')), I(-1)),
  ], E('VOLUMETRICFLOWRATEUNIT'), null);
  const units = S.add('IFCUNITASSIGNMENT', [
    S.add('IFCSIUNIT', DERIVED, E('LENGTHUNIT'), E('MILLI'), E('METRE')),
    S.add('IFCSIUNIT', DERIVED, E('AREAUNIT'), null, E('SQUARE_METRE')),
    S.add('IFCSIUNIT', DERIVED, E('VOLUMEUNIT'), null, E('CUBIC_METRE')),
    S.add('IFCSIUNIT', DERIVED, E('PLANEANGLEUNIT'), null, E('RADIAN')),
    ...(hasMEP ? [flowUnit()] : []),
  ]);
  // the project's location, once set (project.location in src/kernel/api.js): its true north (degrees
  // clockwise from the plan's up) is the context's TrueNorth, and its latitude, longitude and elevation the
  // site's (a north may be set where the place is not)
  const where = projectLocations.all().map((fn) => fn(doc)).find(Boolean) || null;
  const loc = where?.lat != null && where.lon != null ? { lat: where.lat, lon: where.lon, elevation: where.elevation } : null;
  const north = ((where?.north || 0) * Math.PI) / 180;
  const ctx = S.add('IFCGEOMETRICREPRESENTATIONCONTEXT', null, 'Model', I(3), 0.01, identityAxis, dir2(Math.sin(north), Math.cos(north)));
  const ctxBody = S.add('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', 'Body', 'Model', DERIVED, DERIVED, DERIVED, DERIVED, ctx, null, E('MODEL_VIEW'), null);
  const ctxAxis = S.add('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', 'Axis', 'Model', DERIVED, DERIVED, DERIVED, DERIVED, ctx, null, E('GRAPH_VIEW'), null);
  const ctxFoot = S.add('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', 'FootPrint', 'Model', DERIVED, DERIVED, DERIVED, DERIVED, ctx, null, E('PLAN_VIEW'), null);

  const project = S.add('IFCPROJECT', gid(`${projectSeed}|project`), oh, info.name || 'Project', null, null, info.number || null, info.status || null, [ctx], units);
  const sitePl = S.add('IFCLOCALPLACEMENT', null, identityAxis);
  // an angle as degrees, minutes, seconds and millionths of a second, each within its range: from the whole
  // number of millionths (minutes and seconds worked out apart could round a millionth up to a whole second)
  const dms = (x: number) => {
    const sg = x < 0 ? -1 : 1, t = Math.round(Math.abs(x) * 3.6e9);
    return [Math.floor(t / 3.6e9), Math.floor(t / 6e7) % 60, Math.floor(t / 1e6) % 60, t % 1e6].map((v) => I(sg * v));
  };
  const site = S.add('IFCSITE', gid(`${projectSeed}|site`), oh, 'Default Site', null, null, sitePl, null, null, E('ELEMENT'), loc ? dms(loc.lat) : null, loc ? dms(loc.lon) : null, loc ? (loc.elevation || 0) * 1000 : null, null, null);
  const bldgPl = S.add('IFCLOCALPLACEMENT', sitePl, identityAxis);
  const bldg = S.add('IFCBUILDING', gid(`${projectSeed}|building`), oh, info.name || 'Building', null, null, bldgPl, null, null, E('ELEMENT'), null, null, null);
  S.add('IFCRELAGGREGATES', gid(`${projectSeed}|agg-project`), oh, null, null, project, [site]);
  S.add('IFCRELAGGREGATES', gid(`${projectSeed}|agg-site`), oh, null, null, site, [bldg]);

  const storeys = new Map<string, IfcStorey>();
  for (const lv of levels) {
    const elev = lv.elevation ?? 0;
    const pl = S.add('IFCLOCALPLACEMENT', bldgPl, axis3(pt3(0, 0, elev)));
    const st = S.add('IFCBUILDINGSTOREY', pgid(lv), oh, lv.name, null, null, pl, null, null, E('ELEMENT'), lv.elevation);
    storeys.set(lv.id, { ent: st, pl, elev, contained: [], spaces: [] });
  }
  if (!storeys.size) {
    const pl = S.add('IFCLOCALPLACEMENT', bldgPl, identityAxis);
    const st = S.add('IFCBUILDINGSTOREY', gid(`${projectSeed}|storey`), oh, 'Storey 1', null, null, pl, null, null, E('ELEMENT'), 0);
    storeys.set('_', { ent: st, pl, elev: 0, contained: [], spaces: [] });
  }
  S.add('IFCRELAGGREGATES', gid(`${projectSeed}|agg-building`), oh, null, null, bldg, [...storeys.values()].map((s) => s.ent));
  const [firstStorey] = storeys.values(); // (there is one at least: made above where there were none)
  const storeyOf = (levelId: string | null | undefined) => (levelId && storeys.get(levelId)) || firstStorey;
  const placeIn = (st: { pl: StepRef }) => S.add('IFCLOCALPLACEMENT', st.pl, identityAxis);

  // ---------------------------------------------------------------- materials & styles
  const matEnt = (id: string): StepRef => S.once(`mat|${id}`, () => {
    const m = doc.mat(id);
    const ent = S.add('IFCMATERIAL', m?.name ?? id, null, m?.cls || null);
    const st = styleFor(id);
    const sr = S.add('IFCSTYLEDREPRESENTATION', ctx, 'Style', 'Material', [S.add('IFCSTYLEDITEM', null, [st], null)]);
    S.add('IFCMATERIALDEFINITIONREPRESENTATION', null, null, [sr], ent);
    return ent;
  });
  function styleFor(id: string): StepRef {
    return S.once(`style|${id}`, () => {
      const m = doc.mat(id);
      const hex = (m?.color || '#cccccc').replace('#', '');
      const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const rgb = S.add('IFCCOLOURRGB', null, c[0], c[1], c[2]);
      const shading = S.add('IFCSURFACESTYLESHADING', rgb, m?.transparency || 0);
      return S.add('IFCSURFACESTYLE', m?.name ?? id, E('BOTH'), [shading]);
    });
  }
  const styled = (item: StepRef, matId?: string | null) => { S.add('IFCSTYLEDITEM', item, [styleFor(matId || 'm-default')], null); return item; };

  // a type's layers, each named by its function; a layer of the core says so in openCUBE_Layer (Core), which an import reads back.
  // The set is named family:type, or by the type alone when it has no family.
  const layerSet = (t: TypeRecord, kind: string | undefined) => S.once(`lset|${t.id}`, () => {
    const layers = (t.layers || []).filter((l: Layer) => l.thk > 0).map((l: Layer) => {
      const ent = S.add('IFCMATERIALLAYER', l.mat ? matEnt(l.mat) : null, l.thk, null, l.fn || null, null, null, null);
      if (l.core) S.add('IFCMATERIALPROPERTIES', psetName('Layer'), null, [S.add('IFCPROPERTYSINGLEVALUE', 'Core', null, bool(true), null)], ent);
      return ent;
    });
    return S.add('IFCMATERIALLAYERSET', layers, kind ? `${kind}:${t.name}` : t.name, null);
  });

  const matAssoc = new Map<string, { relating: StepRef; objects: StepRef[] }>(); // key -> { relating, objects }
  const associate = (key: string, relatingFactory: () => StepRef, obj: StepRef) => {
    let a = matAssoc.get(key);
    if (!a) { a = { relating: relatingFactory(), objects: [] }; matAssoc.set(key, a); }
    a.objects.push(obj);
  };

  // ---------------------------------------------------------------- types
  const typeRels = new Map<string, { ent: StepRef; objects: StepRef[] }>(); // typeId -> { ent, objects }
  const TYPE_CLASS: { [kind: string]: [string, string?] } = {
    wall: ['IFCWALLTYPE', 'STANDARD'], curtain: ['IFCCURTAINWALLTYPE', 'NOTDEFINED'], door: ['IFCDOORTYPE', 'DOOR'], window: ['IFCWINDOWTYPE', 'WINDOW'],
    floor: ['IFCSLABTYPE', 'FLOOR'], roof: ['IFCSLABTYPE', 'ROOF'],
    ceiling: ['IFCCOVERINGTYPE', 'CEILING'],
  };
  for (const [cat, def] of categories.entries()) { if (def.ifcType) TYPE_CLASS[cat] = def.ifcType; Object.assign(TYPE_CLASS, def.ifcTypes); } // classes that say theirs (categories.register in src/kernel/api.js)
  const typePsets = new Map<string, StepRef[]>(); // typeId -> the property sets its IFC type carries (the project file's objects: ./project.js)
  const typeOf = (typeId: string, kind: string, obj: StepRef | null, extra: { op?: string; part?: string } = {}) => {
    const t = doc.type(typeId);
    if (!t) return;
    const key = `${typeId}|${kind}`;
    if (!typeRels.has(key)) {
      const [cls, pre = 'NOTDEFINED'] = TYPE_CLASS[kind]; // (a predefined type not given: IFC's value for none)
      const base = [gid(`${typeId}|type|${kind}`), oh, t.name, null, null, typePsets.get(typeId) || null, null, null, t.family];
      let ent: StepRef;
      if (cls === 'IFCDOORTYPE') ent = S.add(cls, ...base, E(pre), E(extra.op || 'NOTDEFINED'), false, null);
      else if (cls === 'IFCWINDOWTYPE') ent = S.add(cls, ...base, E(pre), E(extra.part || 'NOTDEFINED'), false, null);
      else if (cls === 'IFCFURNITURETYPE') ent = S.add(cls, ...base, E('NOTDEFINED'), E(pre));
      else ent = S.add(cls, ...base, E(pre));
      typeRels.set(key, { ent, objects: [] });
      if (t.layers?.length && (kind === 'wall' || kind === 'floor' || kind === 'roof' || kind === 'ceiling')) {
        associate(`type-lset|${typeId}`, () => layerSet(t, t.family), ent);
      }
    }
    if (obj) typeRels.get(key)?.objects.push(obj);
  };

  // ---------------------------------------------------------------- property sets & quantities
  const psets = new Map<string, { name: string; props: [string, StepValue][]; objects: StepRef[] }>(); // key -> { name, props, objects }
  const pset = (obj: StepRef, name: string, props: { [prop: string]: StepValue }) => {
    const clean = Object.entries(props).filter(([, v]) => v !== undefined && v !== null);
    if (!clean.length) return;
    const key = `${name}|${JSON.stringify(clean)}`;
    let set = psets.get(key);
    if (!set) { set = { name, props: clean, objects: [] }; psets.set(key, set); }
    set.objects.push(obj);
  };
  const qto = (obj: StepRef, seed: string, name: string, list: [kind: string, name: string, value: number][]) => {
    const q = list.filter(([, , v]) => Number.isFinite(v) && v >= 0).map(([kind, qn, v]) => {
      if (kind === 'L') return S.add('IFCQUANTITYLENGTH', qn, null, null, v, null);
      if (kind === 'A') return S.add('IFCQUANTITYAREA', qn, null, null, v, null);
      return S.add('IFCQUANTITYVOLUME', qn, null, null, v, null);
    });
    if (!q.length) return;
    const set = S.add('IFCELEMENTQUANTITY', gid(`${seed}|${name}`), oh, name, null, null, q);
    S.add('IFCRELDEFINESBYPROPERTIES', gid(`${seed}|${name}|rel`), oh, null, null, [obj], set);
  };
  const entOf = new Map<string, StepRef>(); // element id -> its product, for model groups (IfcGroup)
  const identity = (obj: StepRef, el: ElementRecord, cat: string) => {
    if (el?.id && !entOf.has(el.id)) entOf.set(el.id, obj);
    return pset(obj, psetName('Identity'), { ElementId: ident(el.id), Mark: el.mark ? label(el.mark) : undefined, Class: label(cat) });
  };

  // ---------------------------------------------------------------- geometry helpers
  const shapeRep = (c: StepRef, id: string, type: string, items: StepValue[]) => S.add('IFCSHAPEREPRESENTATION', c, id, type, items);
  const pds = (reps: StepValue[]) => S.add('IFCPRODUCTDEFINITIONSHAPE', null, null, reps);
  const ring2 = (pts: readonly PointLike[]) => {
    const clean = G.cleanPoly(pts, 0.05);
    if (clean.length < 3) return null;
    return S.add('IFCPOLYLINE', [...clean, clean[0]].map((p) => pt2(p[0], p[1])));
  };
  const profileOf = (outer: PointLike[], holes: PointLike[][] = [], name: string | null = null) => {
    const o = ring2(G.ccw(outer));
    if (!o) return null;
    const hs = holes.map((h) => ring2(G.cw(h))).filter(Boolean);
    if (hs.length) return S.add('IFCARBITRARYPROFILEDEFWITHVOIDS', E('AREA'), name, o, hs);
    return S.add('IFCARBITRARYCLOSEDPROFILEDEF', E('AREA'), name, o);
  };
  const extrudeZ = (prof: StepRef | null, z0: number, depth: number, matId?: string | null) => {
    if (!prof || !(depth > 0.01)) return null;
    return styled(S.add('IFCEXTRUDEDAREASOLID', prof, axis3(pt3(0, 0, z0)), zAxis, depth), matId);
  };
  // One IfcTriangulatedFaceSet per part (none when there are no parts); xf maps world mm -> local coordinates.
  const faceSets = (parts: readonly Part[] | null, xf: MapXyz) => {
    const items: StepRef[] = [];
    for (const p of parts || []) {
      const coords: number[][] = [], index: StepValue[][] = [], map = new Map<string, number>();
      const vid = (x: number, y: number, z: number) => {
        const q = xf(x, y, z);
        const k = `${Math.round(q[0] * 100)},${Math.round(q[1] * 100)},${Math.round(q[2] * 100)}`;
        let i = map.get(k);
        if (i === undefined) { i = coords.length; coords.push([Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4, Math.round(q[2] * 1e4) / 1e4]); map.set(k, i); }
        return i;
      };
      const P = p.pos ?? [];
      for (let i = 0; i + 8 < P.length; i += 9) {
        const a = vid(P[i], P[i + 1], P[i + 2]), b = vid(P[i + 3], P[i + 4], P[i + 5]), c = vid(P[i + 6], P[i + 7], P[i + 8]);
        if (a === b || b === c || a === c) continue;
        const A = coords[a], B = coords[b], C = coords[c];
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        if (Math.hypot(cx, cy, cz) < 1e-3) continue;
        index.push([I(a + 1), I(b + 1), I(c + 1)]);
      }
      if (!index.length) continue;
      const list = S.add('IFCCARTESIANPOINTLIST3D', coords);
      items.push(styled(S.add('IFCTRIANGULATEDFACESET', list, null, null, index, null), p.mat || 'm-default'));
    }
    return items;
  };
  const storeyXf = (st: { elev: number }) => (x: number, y: number, z: number) => { return [x, y, z - st.elev]; };
  const tessBody = (parts: readonly Part[] | null, st: { elev: number }) => {
    const items = faceSets(parts, storeyXf(st));
    return items.length ? shapeRep(ctxBody, 'Body', 'Tessellation', items) : null;
  };
  const sweptBody = (items: (StepRef | null | undefined)[]) => {
    const ok = items.filter(Boolean);
    return ok.length ? shapeRep(ctxBody, 'Body', 'SweptSolid', ok) : null;
  };
  // Profile sweeps (railings and other elements built on profiles, geometry/sweep.js): each path segment
  // extrudes the named profile along itself; at a mitred corner the extrusion runs past the corner
  // and an IfcBooleanClippingResult cuts it on the mitre plane (an IfcHalfSpaceSolid). A body is
  // all 'Clipping' (a square end then gets a cut 1 mm beyond it, which removes nothing) or all
  // 'SweptSolid', as IFC4 asks of a representation's items.
  const namedProfile = (loops: PointLike[][], name?: string | null) => S.once(`swprof|${name}|${JSON.stringify(loops)}`, () => profileOf(loops[0], loops.slice(1), name || null));
  const segmentSolid = (prof: StepRef, e: SweepExtrusion, st: { elev: number }, clip: boolean) => {
    const y = [e.z[1] * e.x[2] - e.z[2] * e.x[1], e.z[2] * e.x[0] - e.z[0] * e.x[2], e.z[0] * e.x[1] - e.z[1] * e.x[0]];
    const dl = (v: readonly number[]) => v[0] * e.dir[0] + v[1] * e.dir[1] + v[2] * e.dir[2];
    const pos = S.add('IFCAXIS2PLACEMENT3D', pt3(e.o[0], e.o[1], e.o[2] - st.elev), dir3(...e.z as Vec3), dir3(...e.x as Vec3));
    let solid = S.add('IFCEXTRUDEDAREASOLID', prof, pos, dir3(dl(e.x), dl(y), dl(e.z)), Math.max(e.depth, 0.1));
    const clips = e.clips.length || !clip ? e.clips : [{ p: e.o.map((v, i) => v + e.dir[i] * (e.depth + 1)), normal: e.dir }];
    for (const c of clips) {
      // (an Axis goes with a RefDirection, as IFC4 asks: any direction square to the plane's normal)
      const n = c.normal;
      const ref: Vec3 = Math.abs(n[2]) < 0.9 ? [-n[1], n[0], 0] : [1, 0, -n[0] / n[2]];
      const plane = S.add('IFCPLANE', S.add('IFCAXIS2PLACEMENT3D', pt3(c.p[0], c.p[1], c.p[2] - st.elev), dir3(...n as Vec3), dir3(...ref)));
      solid = S.add('IFCBOOLEANCLIPPINGRESULT', E('DIFFERENCE'), solid, S.add('IFCHALFSPACESOLID', plane, false));
    }
    return solid;
  };
  // The Body of one or more sweeps [{ sw, name, mat }] in a storey.
  const sweepBody = (list: { sw: Sweep | null | undefined; name?: string | null; mat?: string | null }[], st: { elev: number }) => {
    const segs: { prof: StepRef; e: SweepExtrusion; mat: string | null | undefined }[] = [];
    for (const { sw, name, mat } of list) {
      const prof = sw?.pieces?.length ? namedProfile(sw.loops, name) : null;
      if (prof) for (const e of sweepExtrusions(sw)) segs.push({ prof, e, mat });
    }
    if (!segs.length) return null;
    const clip = segs.some((s) => s.e.clips.length);
    return shapeRep(ctxBody, 'Body', clip ? 'Clipping' : 'SweptSolid', segs.map((s) => styled(segmentSolid(s.prof, s.e, st, clip), s.mat)));
  };
  const rectProfile = (cx: number, cy: number, x: number, y: number, refDir: StepRef | null = null) =>
    S.add('IFCRECTANGLEPROFILEDEF', E('AREA'), null, S.add('IFCAXIS2PLACEMENT2D', pt2(cx, cy), refDir), Math.max(x, 0.1), Math.max(y, 0.1));
  // Box solid in a frame with origin o (local x along dx), extruded up from z0.
  const boxSolid = (o: PointLike, dx: PointLike, sx: number, sy: number, z0: number, h: number, matId?: string | null) => {
    const prof = rectProfile(0, 0, sx, sy);
    return styled(S.add('IFCEXTRUDEDAREASOLID', prof, axis3(pt3(o[0], o[1], z0), dir3(dx[0], dx[1], 0)), zAxis, Math.max(h, 0.1)), matId);
  };
  const polyArea = (outer: readonly PointLike[], holes: readonly PointLike[][] = []) => Math.abs(G.polyArea(outer)) - holes.reduce((s, h) => s + Math.abs(G.polyArea(h)), 0);
  const typeName = (el: ElementRecord) => { const t = doc.type(el.typeId); return t ? `${t.family}:${t.name}` : el.cat; };
  const m2 = (v: number) => v / 1e6, m3 = (v: number) => v / 1e9;

  const hostedOpening = new Map<string, StepRef>(); // `${hostedId}` -> opening entity
  const fillsDone = new Set<string>();
  const productOf = new Map<string, IfcProduct>(); // element id -> entity
  const counts: { [cls: string]: number } = {};
  const count = (cls: string) => { counts[cls] = (counts[cls] || 0) + 1; };

  const elements = [...doc.elements()];

  // Location-line arc of a curved wall (DXF bulge: CCW from a to b when bulge > 0).
  const wallArc = (el: ElementRecord) => {
    const A = hasEnds(el) ? arcFromBulge(el.a, el.b, el.bulge) : null;
    return A ? { c: A.c, r: A.R, ccw: A.sweep > 0 } : null;
  };
  // Elevation shape (u, z) of a wall body before openings (they are voids in IFC).
  const wallBodyShape = (el: ElementRecord, g: Geo) => {
    const wp = el.profile;
    if (wp?.outer && wp.outer.length >= 3) {
      const sc = wp.L ? g.L / wp.L : 1;
      const tr = (r: number[][]) => r.map(([u, z]) => [u * sc, g.baseZ + z]);
      return C.union([{ outer: tr(wp.outer), holes: (wp.holes || []).filter((h: number[][]) => h.length >= 3).map(tr) }]);
    }
    if (g.topProfile) return [{ outer: G.ccw([[0, g.baseZ], [g.L, g.baseZ], ...[...g.topProfile].reverse()]), holes: [] }];
    return [{ outer: G.ccw([[0, g.baseZ], [g.L, g.baseZ], [g.L, g.z1], [0, g.z1]]), holes: [] }];
  };
  const wallAxisCurve = (el: ElementRecord, loc: (p: PointLike) => PointLike) => {
    const A = wallArc(el);
    if (!A || !hasEnds(el)) {
      const L = hasEnds(el) ? G.dist(el.a, el.b) : 0;
      return S.add('IFCPOLYLINE', [pt2(0, 0), pt2(L, 0)]);
    }
    const c = loc(A.c), a = loc(el.a), b = loc(el.b);
    const circle = S.add('IFCCIRCLE', S.add('IFCAXIS2PLACEMENT2D', pt2(c[0], c[1]), null), A.r);
    return S.add('IFCTRIMMEDCURVE', circle, [pt2(a[0], a[1])], [pt2(b[0], b[1])], A.ccw, E('CARTESIAN'));
  };
  // what passes leave for each other and for the relationships at the end
  const siteContained: StepRef[] = [];
  const siteSt: IfcSiteLevel = { elev: 0 };

  const ifc: IfcWriter = { doc, regen, opts, S, info, used, usedGuids, gid, pgid, levels, projectSeed, pt3, pt2, dir3, dir2, origin, zAxis, axis3, identityAxis, now, person, org, pao, devOrg, app, oh, hasMEP, flowUnit, units, ctx, ctxBody, ctxAxis, ctxFoot, project, sitePl, loc, dms, site, bldgPl, bldg, storeys, firstStorey, storeyOf, placeIn, matEnt, styleFor, styled, layerSet, matAssoc, associate, typeRels, TYPE_CLASS, typeOf, psets, pset, qto, entOf, identity, shapeRep, pds, ring2, profileOf, extrudeZ, faceSets, storeyXf, tessBody, sweptBody, namedProfile, segmentSolid, sweepBody, rectProfile, boxSolid, polyArea, typeName, m2, hostedOpening, fillsDone, productOf, counts, count, elements, wallArc, wallBodyShape, wallAxisCurve, siteContained, siteSt, m3, shared: {}, written: [], typePsets };
  // the project file's objects ride on IFC types, so they are set up before the passes write those (./project.js)
  if (opts.project) prepareObjects(ifc, opts.project);
  for (const p of ifcPasses()) p.run(ifc);
  // the IFC project file: what makes the project again when the file is opened (./project.js)
  if (opts.project) writeProject(ifc, opts.project);

  // ---------------------------------------------------------------- relationships
  for (const [lid, st] of storeys) {
    if (st.contained.length) S.add('IFCRELCONTAINEDINSPATIALSTRUCTURE', gid(`${lid}|contains`), oh, null, null, st.contained, st.ent);
    if (st.spaces.length) S.add('IFCRELAGGREGATES', gid(`${lid}|spaces`), oh, null, null, st.ent, st.spaces);
  }
  if (siteContained.length) S.add('IFCRELCONTAINEDINSPATIALSTRUCTURE', gid(`${projectSeed}|site-contains`), oh, null, null, siteContained, site);
  for (const [key, r] of typeRels) if (r.objects.length) S.add('IFCRELDEFINESBYTYPE', gid(`${key}|deftype`), oh, null, null, r.objects, r.ent);
  for (const [key, r] of matAssoc) S.add('IFCRELASSOCIATESMATERIAL', gid(`${key}|assocmat`), oh, null, null, r.objects, r.relating);
  let pi = 0;
  for (const p of psets.values()) {
    const props = p.props.map(([k, v]) => S.add('IFCPROPERTYSINGLEVALUE', k, null, v, null));
    const set = S.add('IFCPROPERTYSET', gid(`${projectSeed}|pset|${p.name}|${pi}`), oh, p.name, null, props);
    S.add('IFCRELDEFINESBYPROPERTIES', gid(`${projectSeed}|pset|${p.name}|${pi}|rel`), oh, null, null, p.objects, set);
    pi++;
  }

  // ---------------------------------------------------------------- file
  const fileName = opts.fileName || `${(info.name || 'project').replace(/[^\w.-]+/g, '_')}.ifc`;
  const ts = now.toISOString().slice(0, 19);
  const header = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');",
    `FILE_NAME(${str(fileName)},${str(ts)},(${str(opts.author ?? (info.author || ''))}),(${str(info.organization || '')}),${str(`${APP_NAME} IFC exporter`)},${str(`${APP_NAME} 1.0`)},'');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
  ];
  let text: string;
  try { text = [...header, ...S.lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'); } catch (e) {
    // (past the longest text the browser can hold, some 500 MB: said as such, not as "Invalid string length")
    if (e instanceof RangeError) throw new Error(`the model is too large to write as one IFC file here: its ${S.lines.length.toLocaleString('en')} entities make more text than the browser can hold`);
    throw e;
  }
  if (opts.stats) opts.stats.counts = counts;
  return text;
}

// ------------------------------------------------------------------ the writer's own pass
// Classes written one element at a time, in document order (ifc.export.element in
// src/kernel/api.js): the class's writer adds the entity; its storey, placement, material and
// containment are handled here the same way for all of them.
function ifcElementsPass(ifc: IfcWriter) {
  const { doc, regen, storeyOf, placeIn, typeName, associate, matEnt, productOf, elements } = ifc;
  for (const el of elements) {
    const write = ifcElements.get(el.cat);
    if (!write) continue;
    const g = regen.get(el.id);
    if (!g) continue;
    const host = el.hostId ? doc.el(el.hostId as string) : null;
    const st = storeyOf(host ? host.baseLevel : el.levelId);
    const t: Partial<TypeRecord> = doc.type(el.typeId) || {};
    const pl = placeIn(st);
    const ent = write(ifc, el, g, { st, t, pl, name: typeName(el) });
    if (!ent) continue;
    const tmat = t.mat;
    if (tmat) associate(`mat|${tmat}`, () => matEnt(tmat), ent);
    productOf.set(el.id, { ent, pl, st });
    st.contained.push(ent);
  }
}
