// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// IFC import: converts an IFC2x3/IFC4 model into native elements and keeps everything else as
// generic imported geometry (meshes from web-ifc). Lengths in millimetres, X east / Y north / Z up.
// This reads the file, the storeys and the grids; each class is read by what its own plugin
// registers (ifc.import.register in src/kernel/api.js, usually plugins/<id>/ifcRead.js), which is
// handed this importer with its readers of the file and the helpers classes share.
//
// Its parts: the shapes it reads into (./ifcTypes.js), what it reads once of the whole file (./ifcIndex.js: units
// and relationships), profiles (./ifcProfiles.js), how the materials it makes look (./ifcLooks.js), and the
// records an import in a worker sends back (./ifcRecords.js).
//
// This module also runs in a worker (./ifcWorker.js: a reference import, a linked model), so it loads
// nothing that draws or needs the page: the dialogs are in ./ifcImportDialog.js, and arcs come from
// src/core/arcs.js (src/geometry/regen.js pulls in three.js, which a module worker cannot resolve).
import * as G from '../../src/core/geom.js';
import { ifcImport as readers, ifcPsets } from '../../src/kernel/api.js';
import { arcParam } from '../../src/core/arcs.js';
import { shareShells, tameTrims } from './trims.js';
import { planView, hasEnds } from '../../src/plugin/model.js';
import { addType, findType, knownTypes } from './typeLists.js';
import { v3, fx, IDENT, round1 } from '../../src/io/ifcMath.js';
import { PSET_PREFIX, psetName } from '../../src/plugin/io.js';
import type { Doc, LevelRec, MaterialRec, ProjectData, TypeRec } from '../../src/plugin/model.js';
import type { Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { Frame } from '../../src/plugin/io.js';
import { loadWebIFC, readFailure, sizeOf, type WebIfc, type WebIfcApi } from './webIfc.js';
export { loadWebIFC, releaseWebIFC, readFailure, type WebIfc, type WebIfcApi } from './webIfc.js';
import type {
  Extrusion, FlatMesh, Id, IfcAttr, IfcEntity, ImportLayer, ImportOptions, ImportResult, MaterialLook, MeshColor,
  PropertySet, ReaderEntry, WallInfo, WorkerGlobals,
} from './ifcTypes.js';
export type { Extrusion, FlatMesh, Id, IfcEntity, ImportLayer, ImportOptions, ImportResult, Profile, Progress, PropertySet, WallInfo } from './ifcTypes.js';
export { applyRecords, docSnapshot, txRecords } from './ifcRecords.js';
import { LEVEL_PLANS } from './ifcRecords.js';
import { indexRelations, readUnits } from './ifcIndex.js';
import { colorMaterial, coreLayers, materialLook } from './ifcLooks.js';
import { profile } from './ifcProfiles.js';
import { checkShapes, countTriangles, metBefore, placedBefore } from './ifcShapes.js';

// A growing Float64Array (mesh positions without a number boxed for each or an array resized).
class F64 {
  declare a: Float64Array;
  declare n: number;
  constructor(n = 4096) { this.a = new Float64Array(n); this.n = 0; }
  push3(x: number, y: number, z: number) {
    if (this.n + 3 > this.a.length) { const b = new Float64Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z;
  }
  get() { return this.a.subarray(0, this.n); }
}

const DEFAULT_COLORS = [['concrete', '#b4b4ae', 'concrete', 'Concrete'], ['brick', '#b0634a', 'diag', 'Masonry'], ['aac', '#ddd8cb', 'cross', 'Masonry'], ['block', '#ddd8cb', 'cross', 'Masonry'], ['cmu', '#a9a9a3', 'cross', 'Masonry'],
  ['plaster', '#ece8df', 'sand', 'Plaster'], ['gypsum', '#f2f2f0', 'sand', 'Gypsum'], ['glass', '#9fcbe3', 'none', 'Glass'], ['steel', '#7f868d', 'solid', 'Metal'], ['metal', '#7f868d', 'solid', 'Metal'], ['alumin', '#bfc4c9', 'solid', 'Metal'],
  ['wood', '#a26d3d', 'wood', 'Wood'], ['timber', '#a26d3d', 'wood', 'Wood'], ['insul', '#efd96a', 'insul', 'Insulation'], ['tile', '#d9d1c2', 'none', 'Ceramic'], ['screed', '#cdc8bd', 'sand', 'Concrete'], ['stone', '#8e8a86', 'cross', 'Stone'], ['earth', '#8d7150', 'earth', 'Earth']];

// ------------------------------------------------------------------ core import
function ifcReaders(): ReaderEntry[] {
  return readers.entries().map(([key, def], i) => ({ key, i, ...def, order: def.order ?? 500 })).sort((a, b) => a.order - b.order || a.i - b.i);
}
/**
 * Refuses what is not an IFC file before web-ifc reads it: given a few junk bytes it can stay busy for
 * half a minute and then fail inside, and given a file with no data it throws from within. An IFC file
 * starts with ISO-10303-21; (after a byte order mark or blank lines), has a DATA section with entities
 * in it, and ends with END-ISO-10303-21;.
 */
export function checkIFCText(bytes: Uint8Array | ArrayBuffer): Uint8Array;
export function checkIFCText(bytes: Uint8Array | ArrayBuffer | Blob): Uint8Array | Blob;
export function checkIFCText(bytes: Uint8Array | ArrayBuffer | Blob) {
  // (a File, in a worker: its first and last bytes are read here, the rest by web-ifc as it asks: openModel)
  if (isBlob(bytes)) { checkEnds(readSync(bytes, 0, 65536), readSync(bytes, Math.max(0, bytes.size - 4096), bytes.size)); return bytes; }
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  checkEnds(u8.subarray(0, Math.min(u8.length, 65536)), u8.subarray(Math.max(0, u8.length - 4096)));
  return u8;
}
function checkEnds(first: Uint8Array, last: Uint8Array) {
  const dec = new TextDecoder();
  const head = dec.decode(first).replace(/^\uFEFF/, '').trimStart();
  if (!head.startsWith('ISO-10303-21;')) throw new Error('The file is not an IFC file: it does not start with ISO-10303-21;.');
  if (/\bDATA;\s*ENDSEC;/.test(head)) throw new Error('The IFC file has no data in it.');
  const tail = dec.decode(last);
  if (!/END-ISO-10303-21;[\s\0]*$/.test(tail)) throw new Error('The IFC file is cut short: it does not end with END-ISO-10303-21;.');
}
const isBlob = (src: unknown): src is Blob => typeof Blob !== 'undefined' && src instanceof Blob;
function readSync(blob: Blob, from: number, to: number) {
  const Reader = (globalThis as WorkerGlobals).FileReaderSync; // (a worker's)
  if (typeof Reader !== 'function') throw new Error('An IFC file is read from its bytes outside a worker.');
  return new Uint8Array(new Reader().readAsArrayBuffer(blob.slice(from, to)));
}

// The file's bytes (a Uint8Array), or in a worker the File itself, read 16 MB at a time as web-ifc asks for
// it: no copy of the whole file beside web-ifc's own.
function openModel(api: WebIfcApi, src: Uint8Array | Blob) {
  const settings = { COORDINATE_TO_ORIGIN: false };
  if (!isBlob(src)) return api.OpenModel(src, settings);
  const SLICE = 16 << 20;
  let at = -1, buf: Uint8Array | null = null;
  return api.OpenModelFromCallback((offset, size) => {
    if (offset >= src.size) return new Uint8Array(0);
    if (!buf || offset < at || offset + Math.min(size, src.size - offset) > at + buf.length) {
      at = offset;
      buf = readSync(src, offset, Math.min(src.size, offset + Math.max(SLICE, size)));
    }
    return buf.subarray(offset - at, Math.min(buf.length, offset - at + size));
  }, settings);
}

/**
 * Read an IFC file into a document, as one undoable step. bytes: the file's bytes, or in a worker the File.
 * opts: { mode: 'native' | 'reference', onProgress({ phase, done, total }) (phase: what it is doing: 'parse',
 * 'relations', the key of each reader, 'geometry'), views: false (no plan views for the storeys it makes:
 * whoever takes the records makes them, applyRecords), only (the products to read), api and W (Node) }.
 * -> { created, warnings, levels, newLevels (the storeys it made), ms, schema }
 */
export async function importIFC(bytes: Uint8Array | ArrayBuffer | Blob, doc: Doc, opts: ImportOptions = {}) {
  bytes = checkIFCText(bytes);
  const { api, W } = await loadWebIFC(opts);
  try { api.SetLogLevel?.(W.LogLevel?.LOG_LEVEL_OFF ?? 6); } catch { /* older builds */ }
  const t0 = Date.now();
  opts.onProgress?.({ phase: 'parse', done: 0, total: 1 });
  let model: number;
  try { model = openModel(api, bytes); } catch (e) { throw readFailure(e, true); }
  if (model < 0) throw new Error('The file could not be read as IFC.');
  try {
    tameTrims(api, W, model); shareShells(api, W, model);
    const ctx = new Importer(api, W, model, doc, { ...opts, size: sizeOf(bytes) });
    let result!: ImportResult;
    doc.run('Import IFC', () => { result = ctx.run(); });
    result.ms = Date.now() - t0;
    result.schema = api.GetModelSchema(model);
    return result;
  } catch (e) { throw readFailure(e); } finally {
    try { api.CloseModel(model); } catch { /* already closed */ }
  }
}

// ------------------------------------------------------------------ the IFC project file
// (docs/IFC-PROJECT-FILE.md; written by plugins/io-ifc-export/project.js)
const PROJECT_FORMAT = 'openCUBE project';
const PROJECT_VERSION = 1;
// The sets a project file carries the app's own records and marks in (readProjectFile reads them): what an
// import makes of the file's products as objects of their own does not take them as properties
const RECORD_SETS = new Set(['Element', 'Object', 'Project', 'ProjectExtra', 'Written'].map(psetName));

/** A text written over several properties (Data, or DataParts and Data1, Data2...); every part must be there. */
function joinText(props: { [prop: string]: unknown }, name: string) {
  if (typeof props[name] === 'string') return props[name] as string;
  const n = Number(props[`${name}Parts`]) || 0;
  const there = Object.keys(props).filter((k) => k.startsWith(name) && /^\d+$/.test(k.slice(name.length))).length;
  if (!Number.isInteger(n) || n < 0 || n > there) throw new Error(`The file says ${name} is in ${props[`${name}Parts`]} parts, and ${there} are there.`);
  let out = '';
  for (let i = 1; i <= n; i++) {
    if (typeof props[`${name}${i}`] !== 'string') throw new Error(`Part ${i} of ${name} is missing from the file.`);
    out += props[`${name}${i}`];
  }
  return out;
}

/**
 * The project an IFC project file carries: { json, extras, foreign } (foreign: the products that
 * file did not write, which another tool added: they are read from their geometry), or null for an
 * IFC file that is not one.
 */
export async function readProjectFile(bytes: Uint8Array | ArrayBuffer, opts: { api?: WebIfcApi; W?: WebIfc } = {}): Promise<{ json: ProjectData; extras: { [id: string]: unknown }; foreign: Set<Id> } | null> {
  bytes = checkIFCText(bytes);
  const { api, W } = await loadWebIFC(opts);
  try { api.SetLogLevel?.(W.LogLevel?.LOG_LEVEL_OFF ?? 6); } catch { /* older builds */ }
  let model: number;
  try { model = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false }); } catch (e) { throw readFailure(e, true); }
  if (model < 0) throw new Error('The file could not be read as IFC.');
  try {
    tameTrims(api, W, model); shareShells(api, W, model);
    const imp = new Importer(api, W, model, null, { ...opts, size: sizeOf(bytes) });
    indexRelations(imp); checkShapes(imp); // (before its geometry is worked out below)
    const projectId = imp.ids(W.IFCPROJECT)[0];
    const head = (imp.psetsOf.get(projectId) || []).find((p) => p.name === psetName('Project'));
    if (!head || head.props.Format !== PROJECT_FORMAT) return null;
    if (Number(head.props.Version) > PROJECT_VERSION) throw new Error('This IFC project file was written by a newer version of the app.');
    const json = JSON.parse(joinText(head.props, 'Data'));
    json.elements ||= {};
    // each element's record, from its entity's sets. An entity is the project's own when it carries a set
    // of the app's (docs/IFC-PROJECT-FILE.md, rules 4 and 5); a second entity claiming an element id
    // already taken is a copy another program made, and is read as something added (rule 6)
    const ours = new Set();
    const taken = new Set();
    for (const [id, list] of imp.psetsOf) {
      const mark = list.find((p) => p.name === psetName('Element'));
      const copy = mark && taken.has(String(mark.props.ElementId));
      if (!copy && list.some((p) => p.name.startsWith(PSET_PREFIX))) ours.add(id);
      if (!mark || copy) continue;
      taken.add(String(mark.props.ElementId));
      let record = null;
      if ('Record' in mark.props || 'RecordParts' in mark.props) record = JSON.parse(joinText(mark.props, 'Record'));
      else {
        const def = ifcPsets.get(mark.props.Class as string);
        const sets = Object.fromEntries(list.filter((p) => p.name.startsWith(PSET_PREFIX)).map((p) => [p.name.slice(PSET_PREFIX.length), p.props]));
        record = def?.read ? def.read(sets, { id: mark.props.ElementId, cat: mark.props.Class }) : null;
      }
      if (record) json.elements[record.id || mark.props.ElementId] = record;
    }
    // (an element whose entity is gone from the file, deleted by another program, is gone)
    for (const [id, rec] of Object.entries(json.elements)) if (rec === null) delete json.elements[id];
    // objects, from the IFC types of the types made from them (their sets are the types' own: HasPropertySets)
    json.families ||= {};
    for (const id of imp.ids(W.IFCPROPERTYSET)) {
      const set = imp.L(id);
      if (imp.S(set?.Name) !== psetName('Object')) continue;
      const props: { [prop: string]: unknown } = {};
      for (const pr of imp.list(set?.HasProperties)) { const p = imp.LR(pr); if (p && imp.is(p, W.IFCPROPERTYSINGLEVALUE)) props[imp.S(p.Name)] = imp.V(p.NominalValue); }
      if (!('Record' in props) && !('RecordParts' in props)) continue;
      const rec = JSON.parse(joinText(props, 'Record'));
      json.families[rec.id || props.ObjectId] = rec;
    }
    for (const [id, rec] of Object.entries(json.families)) if (rec === null) delete json.families[id];
    // what plugins keep in the file besides the records
    const extras: { [id: string]: unknown } = {};
    for (const p of imp.psetsOf.get(projectId) || []) if (p.name === psetName('ProjectExtra')) extras[p.props.Id as string] = JSON.parse(joinText(p.props, 'Data'));
    // the products this file did not write: neither they nor what they are part of carry a set of the app's
    const isOurs = (id: Id) => { for (let x = id, n = 0; x != null && n < 50; x = imp.parentOf.get(x), n++) if (ours.has(x)) return true; return false; };
    const foreign = new Set<Id>();
    // (the geometry of the whole model is worked out only where some product with a shape is not the app's:
    // a file the app wrote and nobody changed has none, and opens without it. Openings and grids are seen
    // to below, and web-ifc streams no meshes of openings or spaces, nor of a product with no shape)
    const SEEN_BELOW = new Set([W.IFCOPENINGELEMENT, W.IFCOPENINGSTANDARDCASE, W.IFCGRID, W.IFCSPACE].filter((t) => t != null));
    const notOurs = [...api.GetLineIDsWithType(model, W.IFCPRODUCT, true)].filter((id) => !isOurs(id) && !SEEN_BELOW.has(api.GetLineType(model, id)) && imp.L(id)?.Representation);
    if (notOurs.length) api.StreamAllMeshes(model, (mesh) => { if (!isOurs(mesh.expressID)) foreign.add(mesh.expressID); });
    for (const id of imp.ids(W.IFCGRID)) if (!isOurs(id)) foreign.add(id);
    // an opening is another program's where neither it nor what fills it is the app's (with nothing in it: where its host is not)
    for (const [host, ops] of imp.voids) for (const o of ops) { const f = imp.fills.get(o); if (!isOurs(o) && !(f != null ? isOurs(f) : isOurs(host))) foreign.add(o); }
    return { json, extras, foreign };
  } catch (e) { throw readFailure(e); } finally {
    try { api.CloseModel(model); } catch { /* already closed */ }
  }
}

// What the readers are handed (ifc.import.register): the file, the indexes of its relationships, and the helpers they share.
class Importer {
  declare api: WebIfcApi;
  /** How many of each kind it made, by class ('wall') or 'type:<class>'. */
  declare created: { [kind: string]: number };
  /** The project it imports into, or null where only the file's relations are read (readProjectFile). */
  declare into: Doc | null;
  /** The project it imports into: an error where there is none (readProjectFile reads relations only). */
  get doc(): Doc { if (!this.into) throw new Error('This IFC reading has no project to import into'); return this.into; }
  /** Opening -> the element that fills it. */
  declare fills: Map<Id, Id>;
  /** Product -> the groups (systems) it is in. */
  declare groupsOf: Map<Id, Id[]>;
  declare lastTick: number | undefined;
  /** Storey -> the level it is read as. */
  declare levelOf: Map<Id, string>;
  /** The entities read, by id. */
  declare lines: Map<number, IfcEntity | null>;
  /** The model, as web-ifc numbers it. */
  declare m: number;
  /** Material name -> its id in the project. */
  declare matByName: Map<string, string>;
  /** Material name -> what the file says of how it looks (materialLook). */
  declare looks: Map<string, MaterialLook> | undefined;
  /** The material layers the file says are of their set's core (coreLayers). */
  declare cores: Set<Id> | undefined;
  /** Product or type -> its material (or layer set, or its usage). */
  declare materialOf: Map<Id, Id>;
  /** Millimetres a length unit of the file. */
  declare mm: number;
  /** The levels it made. */
  declare newLevels: string[];
  declare opts: ImportOptions & { mode: 'native' | 'reference'; levelMatchTol: number };
  /** Part -> what it is part of (aggregation). */
  declare parentOf: Map<Id, Id>;
  /** Placement -> its frame in the world. */
  declare placements: Map<number, Frame>;
  /** Ports connected to each other. */
  declare portLinks: [Id, Id][];
  /** Port -> the element it belongs to. */
  declare portOwner: Map<Id, Id>;
  /** Product or type -> its property sets. */
  declare psetsOf: Map<Id, PropertySet[]>;
  /** Radians a plane angle unit of the file. */
  declare rad: number;
  /** Product -> the storey (spatial structure) it is in. */
  declare storeyOf: Map<Id, Id>;
  /** `${class}|${key}` -> the type found or made (getType). */
  declare typeCache: Map<string, string>;
  /** Product -> its type object. */
  declare typeOf: Map<Id, Id>;
  /** Element -> the openings in it. */
  declare voids: Map<Id, Id[]>;
  declare W: WebIfc;
  /** Wall -> what the doors and windows in it need of it (the walls' reader fills it). */
  declare wallInfo: Map<number, WallInfo>;
  declare warnings: string[];
  constructor(api: WebIfcApi, W: WebIfc, model: number, doc: Doc | null, opts: ImportOptions) {
    this.api = api; this.W = W; this.m = model; this.into = doc;
    this.opts = { mode: 'native', levelMatchTol: 50, ...opts };
    this.lines = new Map();
    this.warnings = [];
    this.created = {};
    this.placements = new Map();
    this.matByName = new Map();
    this.typeCache = new Map();
    this.newLevels = [];
  }

  warn(msg: string) { if (this.warnings.length < 200 && !this.warnings.includes(msg)) this.warnings.push(msg); }
  bump(cat: string) { this.created[cat] = (this.created[cat] || 0) + 1; }

  // ---------------------------------------------------------------- entity access
  L(id: Id): IfcEntity | null {
    if (id == null) return null;
    const had = this.lines.get(id);
    if (had !== undefined) return had;
    let x: IfcEntity | null = null;
    try { x = this.api.GetLine(this.m, id, false); } catch { x = null; }
    this.lines.set(id, x);
    return x;
  }
  // An entity read once (relationships, property sets and values): not kept in the cache, which would
  // otherwise hold millions of property lines of a large file until the import ends.
  Ln(id: Id): IfcEntity | null {
    if (id == null) return null;
    const had = this.lines.get(id);
    if (had !== undefined) return had;
    try { return this.api.GetLine(this.m, id, false); } catch { return null; }
  }
  R(x: IfcEntity | number | null | undefined): Id { if (x == null) return null; if (typeof x === 'number') return x; if (x.type === 5) return x.value; return x.expressID ?? null; }
  LR(x: IfcEntity | number | null | undefined) { return this.L(this.R(x)); }
  V(x: unknown): unknown {
    if (x == null) return null;
    if (typeof x !== 'object') return x;
    if ('_representationValue' in x) return x._representationValue;
    if ('value' in x) return typeof x.value === 'object' ? this.V(x.value) : x.value;
    return null;
  }
  N(x: unknown) { const v = this.V(x); if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; }
  S(x: unknown) { const v = this.V(x); return v == null ? '' : String(v); }
  list<T>(x: T | T[] | null | undefined): T[] { return (Array.isArray(x) ? x : x == null ? [] : [x]) as T[]; }
  ids(code: number | undefined) {
    if (code == null) return [];
    const v = this.api.GetLineIDsWithType(this.m, code);
    const out: number[] = [];
    for (let i = 0; i < v.size(); i++) out.push(v.get(i));
    return out;
  }
  cls(e: IfcEntity) { try { return this.api.GetNameFromTypeCode(e.type); } catch { return ''; } }
  is(e: IfcEntity | null | undefined, ...codes: (number | undefined)[]) { return !!e && codes.some((c) => c != null && e.type === c); }

  // ---------------------------------------------------------------- placements
  pt(x: IfcEntity | number | null | undefined): Vec3 {
    const p = this.LR(x);
    const c = this.list(p?.Coordinates).map((q) => (this.N(q) ?? 0) * this.mm);
    return [c[0] || 0, c[1] || 0, c[2] || 0];
  }
  dir(x: IfcEntity | number | null | undefined, def: Vec3): Vec3 {
    const d = this.LR(x);
    if (!d) return def;
    const r = this.list(d.DirectionRatios).map((q) => this.N(q) ?? 0);
    return v3.norm([r[0] || 0, r[1] || 0, r[2] || 0]);
  }
  axis(x: IfcEntity | number | null | undefined): Frame {
    const a = this.LR(x);
    if (!a) return IDENT;
    const o = this.pt(a.Location);
    if (this.is(a, this.W.IFCAXIS2PLACEMENT2D)) {
      const xd = this.dir(a.RefDirection, [1, 0, 0]);
      const xx = v3.norm([xd[0], xd[1], 0]);
      return { o, x: xx, y: [-xx[1], xx[0], 0], z: [0, 0, 1] };
    }
    const z = this.dir(a.Axis, [0, 0, 1]);
    let xr = this.dir(a.RefDirection, Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    xr = v3.norm(v3.sub(xr, v3.mul(z, v3.dot(xr, z))));
    if (!Number.isFinite(xr[0]) || Math.hypot(...xr) < 0.5) xr = Math.abs(z[0]) < 0.9 ? v3.norm(v3.cross([0, 1, 0], z)) : v3.norm(v3.cross(z, [1, 0, 0]));
    return { o, x: xr, y: v3.cross(z, xr), z };
  }
  placement(x: IfcEntity | number | null | undefined): Frame {
    const id = this.R(x);
    if (id == null) return IDENT;
    const had = this.placements.get(id);
    if (had) return had;
    this.placements.set(id, IDENT); // guard against cycles
    const p = this.L(id);
    let F = IDENT;
    if (p && this.is(p, this.W.IFCLOCALPLACEMENT)) F = fx.compose(this.placement(p.PlacementRelTo), this.axis(p.RelativePlacement));
    this.placements.set(id, F);
    return F;
  }

  // Cartesian transformation operator (mapped items).
  operator(x: IfcEntity | number | null | undefined): Frame {
    const o = this.LR(x);
    if (!o) return IDENT;
    const s = this.N(o.Scale) ?? 1;
    const a1 = this.dir(o.Axis1, [1, 0, 0]), a2 = this.dir(o.Axis2, [0, 1, 0]);
    const a3 = this.dir(o.Axis3, v3.cross(a1, a2));
    return { o: this.pt(o.LocalOrigin), x: v3.mul(a1, s), y: v3.mul(a2, s), z: v3.mul(a3, s) };
  }

  pset(id: Id, set: string, prop: string) {
    for (const ps of [...(this.psetsOf.get(id) || []), ...(this.psetsOf.get(this.typeOf.get(id)) || [])]) {
      if (ps.name === set && prop in ps.props) return ps.props[prop];
    }
    return undefined;
  }
  allProps(id: number) {
    const out: { [prop: string]: unknown } = {};
    for (const ps of [...(this.psetsOf.get(this.typeOf.get(id)) || []), ...(this.psetsOf.get(id) || [])]) {
      if (RECORD_SETS.has(ps.name)) continue; // (the app's own records and marks: no property of what is imported)
      for (const [k, v] of Object.entries(ps.props)) if (v != null && typeof v !== 'object') out[`${ps.name}.${k}`] = v;
    }
    return out;
  }

  // ---------------------------------------------------------------- levels and storeys
  buildLevels() {
    const W = this.W, doc = this.doc;
    this.levelOf = new Map(); // storey express id -> level id
    const storeys = this.ids(W.IFCBUILDINGSTOREY).flatMap((id) => {
      const s = this.L(id);
      if (!s) return [];
      const F = this.placement(s.ObjectPlacement);
      const z = s.ObjectPlacement ? F.o[2] : (this.N(s.Elevation) ?? 0) * this.mm;
      return [{ id, name: this.S(s.Name) || 'Storey', z, guid: this.S(s.GlobalId) }];
    }).sort((a, b) => a.z - b.z);
    const existing = doc.levels();
    for (const s of storeys) {
      let lv = existing.find((l) => Math.abs(l.elevation - s.z) <= this.opts.levelMatchTol);
      if (!lv) {
        const used = new Set(doc.levels().map((l) => l.name));
        let name = s.name;
        for (let i = 2; used.has(name); i += 1) name = `${s.name} (${i})`;
        lv = doc.addEl({ id: doc.newId('L'), cat: 'level', name, elevation: Math.round(s.z * 10) / 10, story: true, ifcGuid: s.guid }) as LevelRec;
        this.levelViews(lv.id);
        this.bump('level');
        existing.push(lv);
      }
      this.levelOf.set(s.id, lv.id);
    }
    if (!doc.levels().length) {
      const lv = doc.addEl({ id: doc.newId('L'), cat: 'level', name: 'Storey 1', elevation: 0, story: true });
      this.levelViews(lv.id);
      this.bump('level');
    }
  }
  // the plan views of a storey it made (opts.views false: made by whoever takes the records, applyRecords)
  levelViews(levelId: string) {
    this.newLevels.push(levelId);
    if (this.opts.views !== false) for (const sub of LEVEL_PLANS) this.doc.add('views', planView(this.doc, levelId, sub));
  }

  // Level of a product: its storey, its parent's storey, else the highest level at or below z.
  levelFor(id: Id, z: number | null = null): string {
    let cur = id;
    for (let i = 0; i < 6 && cur != null; i++) {
      const st = this.storeyOf.get(cur);
      const own = st != null ? this.levelOf.get(st) : undefined;
      if (own !== undefined) return own;
      const par = this.parentOf.get(cur);
      const parents = par != null ? this.levelOf.get(par) : undefined;
      if (parents !== undefined) return parents;
      cur = par;
    }
    const lv = this.doc.levels();
    if (z == null) return lv[0].id;
    let best = lv[0];
    for (const l of lv) if (l.elevation <= z + 1) best = l;
    return best.id;
  }
  elev(levelId: string) { return this.doc.elev(levelId); }
  levelAt(z: number) { return this.doc.levels().find((l) => Math.abs(l.elevation - z) < 2) || null; }

  // ---------------------------------------------------------------- representations
  reps(prod: IfcEntity, ident: string) {
    const out: IfcEntity[] = [];
    const pds = this.LR(prod.Representation);
    for (const rr of this.list(pds?.Representations)) {
      const r = this.LR(rr);
      if (!r) continue;
      const rid = this.S(r.RepresentationIdentifier);
      if (ident && rid !== ident && !(ident === 'Body' && rid === '' )) continue;
      out.push(r);
    }
    return out;
  }

  // Items of the Body representation with the frame they live in (mapped items expanded).
  bodyItems(prod: IfcEntity, F: Frame) {
    const out: { item: IfcEntity; frame: Frame }[] = [], seen = new Set<string>(); // (an item listed twice at one place: once)
    const visit = (item: IfcEntity | null, frame: Frame, depth: number) => {
      if (!item || depth > 4 || metBefore(seen, item.expressID ?? null, frame)) return;
      if (this.is(item, this.W.IFCMAPPEDITEM)) {
        const src = this.LR(item.MappingSource);
        const origin = this.axis(src?.MappingOrigin);
        const target = this.operator(item.MappingTarget);
        const fr = fx.compose(fx.compose(frame, target), origin);
        for (const it of this.list(this.LR(src?.MappedRepresentation)?.Items)) visit(this.LR(it), fr, depth + 1);
        return;
      }
      out.push({ item, frame });
    };
    for (const r of this.reps(prod, 'Body')) for (const it of this.list(r.Items)) visit(this.LR(it), F, 0);
    return out;
  }

  // First operand of a chain of boolean results, plus the solids subtracted from it.
  baseSolid(item: IfcEntity | null) {
    const W = this.W;
    let it = item;
    const cuts: (IfcEntity | null)[] = [];
    for (let i = 0; i < 200 && it && (this.is(it, W.IFCBOOLEANCLIPPINGRESULT) || this.is(it, W.IFCBOOLEANRESULT)); i++) {
      if (this.S(it.Operator) === 'DIFFERENCE') cuts.push(this.LR(it.SecondOperand));
      it = this.LR(it.FirstOperand);
    }
    return { it, cuts: cuts.filter(Boolean) as IfcEntity[] };
  }

  // Swept solid analysis (boolean results use their first operand; `cuts` lists the subtracted solids).
  extrusion(item: IfcEntity | null, frame: Frame): Extrusion | null {
    const W = this.W;
    const { it, cuts } = this.baseSolid(item);
    if (!it || !this.is(it, W.IFCEXTRUDEDAREASOLID)) return null;
    const F = fx.compose(frame, this.axis(it.Position));
    const d = this.dir(it.ExtrudedDirection, [0, 0, 1]);
    const depth = (this.N(it.Depth) ?? 0) * this.mm;
    const prof = profile(this, this.LR(it.SweptArea));
    if (!prof || !(depth > 0)) return null;
    const dirW = v3.norm(fx.dir(F, d));
    const toW = (p: Vec2) => fx.apply(F, [p[0], p[1], 0]);
    return { F, dirW, depth, prof, toW, cuts, frame };
  }

  // z range of a vertical extrusion after cuts that remove a full-plan slice at its top or bottom
  // (walls cut by the slab above, as many exporters write them).
  trimmedZ(ext: Extrusion, z0: number, z1: number): [number, number] {
    const foot = ext.prof.outer.map((q) => { const w = ext.toW(q); return [w[0], w[1]]; });
    for (const cut of ext.cuts || []) {
      const c = this.extrusion(cut, ext.frame);
      if (!c || Math.abs(c.dirW[2]) < 0.999) continue;
      const poly = c.prof.outer.map((q) => { const w = c.toW(q); return [w[0], w[1]]; });
      if (!foot.every((p) => G.pointInPoly(p, poly) || poly.some((q, i) => G.distToSeg(p, q, poly[(i + 1) % poly.length]) < 1))) continue;
      const za = c.toW([0, 0])[2], zb = za + c.dirW[2] * c.depth;
      const c0 = Math.min(za, zb), c1 = Math.max(za, zb);
      if (c0 <= z0 + 1 && c1 > z0 && c1 < z1) z0 = c1;
      else if (c1 >= z1 - 1 && c0 < z1 && c0 > z0) z1 = c0;
    }
    return [z0, z1];
  }

  curvePoints(c: IfcEntity | null, depth = 0): Vec3[] | null {
    const W = this.W;
    if (!c || depth > 6) return null;
    if (this.is(c, W.IFCPOLYLINE)) return this.list(c.Points).map((p) => this.pt(p));
    if (this.is(c, W.IFCINDEXEDPOLYCURVE)) {
      const pl = this.LR(c.Points);
      const coords = this.list(pl?.CoordList).map((row) => this.list(row).map((q) => (this.N(q) ?? 0) * this.mm));
      const segs = this.list(c.Segments);
      if (!segs.length) return coords.map((q) => [q[0], q[1], q[2] || 0]);
      const out: Vec3[] = [];
      for (const sg of segs) {
        // IfcLineIndex / IfcArcIndex: { value: [i, j, ...] } (1-based)
        const idx = this.list(Array.isArray(sg?.value) ? sg.value : Array.isArray(sg) ? sg : []).map((q) => (this.N(q) ?? 1) - 1);
        const typeName = String(sg?.name || sg?.constructor?.name || '');
        const pts = idx.map((i) => coords[i]).filter(Boolean);
        if (/ARC/i.test(typeName) && pts.length === 3) out.push(...arcThrough(pts[0], pts[1], pts[2]));
        else out.push(...pts);
      }
      return out.map((q) => [q[0], q[1], q[2] || 0]);
    }
    if (this.is(c, W.IFCCOMPOSITECURVE)) {
      const out: Vec3[] = [];
      for (const sr of this.list(c.Segments)) {
        const seg = this.LR(sr);
        const pts = this.curvePoints(this.LR(seg?.ParentCurve), depth + 1);
        if (!pts) return null;
        const fwd = this.V(seg?.SameSense) !== false;
        out.push(...(fwd ? pts : [...pts].reverse()));
      }
      return out;
    }
    if (this.is(c, W.IFCTRIMMEDCURVE)) {
      const arc = this.trimmedArc(c);
      if (arc) return arc.points;
      return null;
    }
    if (this.is(c, W.IFCCIRCLE)) {
      const F = this.axis(c.Position);
      const r = (this.N(c.Radius) ?? 0) * this.mm;
      const pts: Vec3[] = [];
      for (let i = 0; i < 48; i++) { const t = (i / 48) * Math.PI * 2; pts.push(fx.apply(F, [Math.cos(t) * r, Math.sin(t) * r, 0])); }
      return pts;
    }
    return null;
  }

  // IfcTrimmedCurve on an IfcCircle -> { c, r, a (start), b (end), ccw, points } in the curve's frame.
  trimmedArc(c: IfcEntity) {
    const W = this.W;
    const basis = this.LR(c.BasisCurve);
    if (!basis || !this.is(basis, W.IFCCIRCLE)) {
      if (basis && this.is(basis, W.IFCLINE)) {
        const p0 = this.trimPoint(c.Trim1), p1 = this.trimPoint(c.Trim2);
        if (p0 && p1) return { line: true, a: p0, b: p1, points: [p0, p1] };
      }
      return null;
    }
    const F = this.axis(basis.Position);
    const r = (this.N(basis.Radius) ?? 0) * this.mm;
    const angOf = (tr: IfcAttr) => {
      for (const t of this.list(tr)) {
        const ref = this.LR(t);
        if (ref && this.is(ref, W.IFCCARTESIANPOINT)) {
          const p = this.pt(t);
          const q = [v3.dot(v3.sub(p, F.o), F.x), v3.dot(v3.sub(p, F.o), F.y)];
          return Math.atan2(q[1], q[0]);
        }
      }
      for (const t of this.list(tr)) {
        const n = this.N(t);
        if (n != null) return n * this.rad;
      }
      return null;
    };
    const TAU = Math.PI * 2;
    let a0 = angOf(c.Trim1), a1 = angOf(c.Trim2);
    if (a0 == null || a1 == null) return null;
    const sense = this.V(c.SenseAgreement) !== false;
    // the sweep within one turn, (0, 2 pi]: a file's angles may be any size (turns added one at a time to
    // -1e300 never reach 0), and one too large to subtract is no arc
    let sweep = (sense ? a1 - a0 : a0 - a1) % TAU;
    if (!Number.isFinite(sweep)) return null;
    if (sweep <= 1e-9) sweep += TAU;
    a0 %= TAU;
    const pts: Vec3[] = [];
    const n = Math.max(4, Math.ceil(sweep / (Math.PI / 24)));
    for (let i = 0; i <= n; i += 1) {
      const t = a0 + (sense ? 1 : -1) * (sweep * i) / n;
      pts.push(fx.apply(F, [Math.cos(t) * r, Math.sin(t) * r, 0]));
    }
    return { c: F.o, r, ccw: sense, sweep, a: pts[0], b: pts[pts.length - 1], points: pts, F };
  }
  trimPoint(tr: IfcAttr): Vec3 | null {
    for (const t of this.list(tr)) {
      const ref = this.LR(t);
      if (ref && this.is(ref, this.W.IFCCARTESIANPOINT)) return this.pt(t);
    }
    return null;
  }

  // ---------------------------------------------------------------- materials and types
  materialId(name: string, color?: string | null): string {
    const doc = this.doc;
    const nm = String(name || '').trim() || (color ? `Imported ${color}` : 'Imported');
    const had = this.matByName.get(nm);
    if (had !== undefined) return had;
    let m = [...doc.c.materials.values()].find((x) => x.name === nm);
    if (!m) {
      // its colour, transparency and class as the file has them, else (and its hatch always) as its name suggests
      const look = materialLook(this, nm);
      const low = nm.toLowerCase();
      const hit = DEFAULT_COLORS.find(([k]) => low.includes(k));
      const transparency = look?.transparency ?? (low.includes('glass') || low.includes('glaz') ? 0.6 : 0);
      m = doc.add('materials', {
        id: doc.newId('m'), name: nm, color: look?.color || color || hit?.[1] || '#c8c8c8', cut: hit?.[2] || 'none', cls: look?.cls || hit?.[3] || 'Generic',
        ...(transparency ? { transparency } : {}),
      }) as MaterialRec;
    }
    this.matByName.set(nm, m.id);
    return m.id;
  }

  // Material layers (ordered left to right of the axis, i.e. the app's exterior-first order).
  layersOf(prodId: number, thickness: number | null | undefined) {
    const W = this.W;
    const rel = this.L(this.materialOf.get(prodId)) || this.L(this.materialOf.get(this.typeOf.get(prodId)));
    let sense = 'NEGATIVE', offset: number | null = null, set: IfcEntity | null = null, setName = '';
    if (rel && this.is(rel, W.IFCMATERIALLAYERSETUSAGE)) {
      sense = this.S(rel.DirectionSense) || 'POSITIVE';
      offset = (this.N(rel.OffsetFromReferenceLine) ?? 0) * this.mm;
      set = this.LR(rel.ForLayerSet);
    } else if (rel && this.is(rel, W.IFCMATERIALLAYERSET)) {
      set = rel;
      const tu = this.L(this.materialOf.get(this.typeOf.get(prodId)));
      if (tu && this.is(tu, W.IFCMATERIALLAYERSETUSAGE)) { sense = this.S(tu.DirectionSense) || sense; offset = (this.N(tu.OffsetFromReferenceLine) ?? 0) * this.mm; }
    }
    let layers: ImportLayer[] | null = null;
    if (set) {
      setName = this.S(set.LayerSetName);
      const cores = coreLayers(this);
      layers = this.list(set.MaterialLayers).map((lr) => {
        const l = this.LR(lr);
        const mat = this.LR(l?.Material);
        return { mat: this.materialId(this.S(mat?.Name)), thk: (this.N(l?.LayerThickness) ?? 0) * this.mm, fn: normalizeFn(this.S(l?.Name)), name: this.S(mat?.Name), core: cores.has(this.R(lr)) };
      }).filter((l) => l.thk > 0.01);
      if (sense === 'POSITIVE') layers.reverse();
    }
    let single: string | null = null;
    if (!layers?.length) {
      if (rel && this.is(rel, W.IFCMATERIAL)) single = this.S(rel.Name);
      else if (rel && (this.is(rel, W.IFCMATERIALLIST))) single = this.S(this.LR(this.list(rel.Materials)[0])?.Name);
      else if (rel && this.is(rel, W.IFCMATERIALCONSTITUENTSET)) single = this.S(this.LR(this.LR(this.list(rel.MaterialConstituents)[0])?.Material)?.Name);
    }
    if (layers?.length && thickness != null && Math.abs(layers.reduce((s, l) => s + l.thk, 0) - thickness) > 1.5) {
      this.warn('A material layer set did not match its wall thickness; a single layer was used.');
      layers = null;
    }
    if (!layers?.length) layers = thickness != null ? [{ mat: this.materialId(single || 'Imported'), thk: thickness, fn: 'structure' }] : null;
    if (layers?.length) {
      // the core: the layers the file says are, else the first structure layer, else the thickest
      const said = layers.some((l) => l.core);
      let ci = layers.findIndex((l) => l.fn === 'structure');
      const ls = layers;
      if (ci < 0) ci = ls.reduce((bi, l, i) => (l.thk > ls[bi].thk ? i : bi), 0);
      layers = layers.map((l, i) => ({ fn: l.fn, mat: l.mat, thk: Math.round(l.thk * 100) / 100, core: said ? !!l.core : i === ci }));
    }
    return { layers, sense, offset, setName, single };
  }

  // Split "Object:Type" names, as the app and other authoring tools write them.
  famType<F extends string | null>(prodId: number, fallbackFamily: F): { family: string | F; name: string; typeName: string } {
    const p = this.L(prodId);
    const t = this.L(this.typeOf.get(prodId));
    const objType = this.S(p?.ObjectType);
    const name = this.S(p?.Name);
    const src = [objType, name].find((x) => x.includes(':')) || '';
    if (src) { const i = src.indexOf(':'); return { family: src.slice(0, i).trim() || fallbackFamily, name: src.slice(i + 1).trim(), typeName: this.S(t?.Name) }; }
    return { family: fallbackFamily, name: this.S(t?.Name) || objType || '', typeName: this.S(t?.Name) };
  }

  // Find or create a type. match(t) decides reuse among existing types of the category (the first that does, in typesOf's order: ./typeLists.js).
  getType(cat: string, key: string, match: (t: TypeRec) => boolean, make: () => { family?: string; name: string; [field: string]: unknown }): string {
    const had = this.typeCache.get(`${cat}|${key}`);
    if (had !== undefined) return had;
    let t = findType(this.doc, cat, match);
    if (!t) {
      const rec = make(), { used } = knownTypes(this.doc, cat);
      let nm = rec.name;
      for (let i = 2; used.has(`${rec.family}|${nm}`); i++) nm = `${rec.name} (${i})`;
      t = addType(this.doc, { id: this.doc.newId('t'), cat, ...rec, name: nm });
      this.bump(`type:${cat}`);
    }
    this.typeCache.set(`${cat}|${key}`, t.id);
    return t.id;
  }

  // ---------------------------------------------------------------- generic geometry (web-ifc meshes)
  // World positions (mm, Z up, to a hundredth of a millimetre) of an element's triangles as a
  // Float64Array, its main colour and opacity. fm: the flat mesh web-ifc streams (StreamAllMeshes),
  // else it is read here.
  meshOf(id: number, given: FlatMesh | null = null) {
    const own = !given;
    let fm = given;
    if (!fm) { try { fm = this.api.GetFlatMesh(this.m, id); } catch { return null; } }
    const out = new F64(1024);
    let color: MeshColor | null = null, best = 0;
    const n = fm.geometries.size(), seen = new Set<string>(); // (a geometry placed twice at one place is built once)
    for (let i = 0, tris = 0; i < n; i++) {
      const pg = fm.geometries.get(i);
      let geo: ReturnType<WebIfcApi['GetGeometry']>;
      if (placedBefore(seen, pg)) continue;
      try { geo = this.api.GetGeometry(this.m, pg.geometryExpressID); } catch { continue; }
      const vd = this.api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
      const ix = this.api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
      const T = pg.flatTransformation;
      // web-ifc returns metres in a Y-up frame: (x, y, z)_web = (X, Z, -Y)_ifc.
      const end = ix.length - (ix.length % 3); tris += end / 3; countTriangles(this, id, tris);
      for (let k = 0; k < end; k++) {
        const j = ix[k] * 6, x = vd[j], y = vd[j + 1], z = vd[j + 2];
        const X = T[0] * x + T[4] * y + T[8] * z + T[12], Y = T[1] * x + T[5] * y + T[9] * z + T[13], Z = T[2] * x + T[6] * y + T[10] * z + T[14];
        out.push3(Math.round(X * 100000) / 100, Math.round(-Z * 100000) / 100, Math.round(Y * 100000) / 100);
      }
      if (ix.length > best) { best = ix.length; color = pg.color; }
      try { geo.delete?.(); } catch { /* not needed */ }
    }
    if (own) { try { fm.delete?.(); } catch { /* not needed */ } }
    const pos = out.get();
    const tri = pos.length - (pos.length % 9);
    if (!tri) return null;
    const hex = color ? `#${[color.x, color.y, color.z].map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')}` : null;
    return { pos: tri === pos.length ? pos : pos.subarray(0, tri), color: hex, alpha: color?.w ?? 1 };
  }

  // What is not converted keeps its triangles, relative to the element's lowest corner (place.t, whole
  // millimetres): small numbers, exact to a hundredth of a millimetre even for georeferenced coordinates,
  // and shorter in the project's file. fm: the flat mesh web-ifc streams, where it streams it.
  makeGeneric(id: number, why: string, fm: FlatMesh | null = null) {
    const p = this.L(id);
    if (!p) return false;
    const mesh = this.meshOf(id, fm);
    if (!mesh) { if (why) this.warn(`${this.cls(p)} ${this.S(p.Name) || id}: no geometry (${why}).`); return false; }
    const P = mesh.pos;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity;
    for (let i = 0; i < P.length; i += 3) { if (P[i] < x0) x0 = P[i]; if (P[i + 1] < y0) y0 = P[i + 1]; if (P[i + 2] < z0) z0 = P[i + 2]; }
    const t = [Math.round(x0), Math.round(y0), Math.round(z0)];
    const pos: number[] = new Array(P.length);
    for (let i = 0; i < P.length; i += 3) {
      pos[i] = Math.round((P[i] - t[0]) * 100) / 100; pos[i + 1] = Math.round((P[i + 1] - t[1]) * 100) / 100; pos[i + 2] = Math.round((P[i + 2] - t[2]) * 100) / 100;
    }
    const levelId = this.levelFor(id, z0);
    const rel = this.L(this.materialOf.get(id)) || this.L(this.materialOf.get(this.typeOf.get(id)));
    let mname = '';
    if (rel) {
      if (this.is(rel, this.W.IFCMATERIAL)) mname = this.S(rel.Name);
      else if (this.is(rel, this.W.IFCMATERIALLAYERSETUSAGE)) mname = this.S(this.LR(this.LR(this.list(this.LR(rel.ForLayerSet)?.MaterialLayers)[0])?.Material)?.Name);
      else if (this.is(rel, this.W.IFCMATERIALLAYERSET)) mname = this.S(this.LR(this.LR(this.list(rel.MaterialLayers)[0])?.Material)?.Name);
    }
    const mat = mname ? this.materialId(mname, mesh.color) : colorMaterial(this, mesh.color, mesh.alpha);
    this.doc.addEl({
      cat: 'generic', name: this.S(p.Name) || this.cls(p), levelId, mesh: { pos }, mat,
      ifcClass: this.cls(p), ifcGuid: this.S(p.GlobalId), props: this.allProps(id), place: { t, r: 0 }, mark: this.S(p.Tag) || undefined,
    });
    this.bump('generic');
    return true;
  }

  // ---------------------------------------------------------------- run
  // Progress for the caller, at most ten times a second: { phase, done, total }.
  tick(phase: string, done = 0, total = 0, force = false) {
    const fn = this.opts.onProgress;
    if (!fn) return;
    const now = Date.now();
    if (!force && now - (this.lastTick || 0) < 100) return;
    this.lastTick = now;
    try { fn({ phase, done, total }); } catch { /* the caller's problem */ }
  }

  run(): ImportResult {
    const W = this.W;
    this.tick('relations', 0, 1, true);
    readUnits(this); checkShapes(this); // (a file whose shapes list more than can be built is refused here)
    indexRelations(this);
    this.buildLevels();
    const native = this.opts.mode !== 'reference';
    const done = new Set<number>();
    this.wallInfo = new Map(); // express id -> { el, a, b, d, n, arc, levelId }
    // (opts.only: the products to read, when the others are already in the project: an IFC project file's)
    const only = this.opts.only || null;
    if (only) {
      for (const id of this.ids(W.IFCGRID)) if (!only.has(id)) done.add(id);
      // (the openings of what is read: those that are to be read, or whose filling is)
      for (const [host, ops] of this.voids) this.voids.set(host, ops.filter((o) => only.has(o) || only.has(this.fills.get(o))));
      this.api.StreamAllMeshes(this.m, (mesh) => { if (!only.has(mesh.expressID)) done.add(mesh.expressID); });
    }
    this.grids(done);
    const classes = (...names: string[]) => names.flatMap((n) => this.ids(W[n])).filter((id) => !only || only.has(id));
    if (native) {
      // each IFC class goes to whatever registered to read it (ifc.import.register in src/kernel/api.js);
      // what nothing reads becomes generic geometry below
      for (const r of ifcReaders()) {
        if (r.classes) {
          const ids = classes(...r.classes);
          this.tick(r.key, 0, ids.length, true);
          ids.forEach((id, i) => { if (r.read(this, id)) done.add(id); this.tick(r.key, i + 1, ids.length); });
        } else { this.tick(r.key, 0, 1, true); r.run(this, done); }
      }
    } else {
      for (const id of classes('IFCSPACE')) done.add(id); // spaces are volumes, not geometry to keep
    }
    // Everything else with geometry becomes generic, converted as web-ifc streams each mesh (one pass over
    // the geometry: it was worked out twice, once to list it and once to read it).
    const skip = new Set([W.IFCOPENINGELEMENT, W.IFCSPACE, W.IFCSITE, W.IFCBUILDING, W.IFCBUILDINGSTOREY, W.IFCGRID, W.IFCANNOTATION, W.IFCVIRTUALELEMENT, W.IFCOPENINGSTANDARDCASE, W.IFCDISTRIBUTIONPORT].filter((x) => x != null));
    let total = 0, seen = 0;
    try { total = Math.max(0, this.api.GetLineIDsWithType(this.m, W.IFCPRODUCT, true).size() - done.size); } catch { total = 0; }
    this.tick('geometry', 0, total, true);
    this.api.StreamAllMeshes(this.m, (mesh) => {
      const id = mesh.expressID;
      seen++;
      this.tick('geometry', seen, Math.max(total, seen));
      if (done.has(id) || (only && !only.has(id))) return;
      const p = this.L(id);
      if (!p || skip.has(p.type)) return;
      this.makeGeneric(id, 'generic', mesh);
      done.add(id);
    });
    this.tick('geometry', seen, seen, true);
    this.lines.clear(); // (the entity cache is not needed any more)
    return { created: this.created, warnings: this.warnings, levels: this.created.level || 0, newLevels: this.newLevels };
  }

  // ---------------------------------------------------------------- grids
  grids(done = new Set<number>()) {
    const W = this.W;
    const existing = this.doc.byCat('grid');
    for (const gid of this.ids(W.IFCGRID)) {
      if (done.has(gid)) continue;
      const g = this.L(gid);
      if (!g) continue;
      const F = this.placement(g.ObjectPlacement);
      for (const ar of [...this.list(g.UAxes), ...this.list(g.VAxes), ...this.list(g.WAxes)]) {
        const ax = this.LR(ar);
        const pts = this.curvePoints(this.LR(ax?.AxisCurve));
        if (!ax || !pts || pts.length < 2) continue;
        const a3 = fx.apply(F, pts[0]), b3 = fx.apply(F, pts[pts.length - 1]);
        const a = [round1(a3[0]), round1(a3[1])], b = [round1(b3[0]), round1(b3[1])];
        if (G.dist(a, b) < 1) continue;
        const name = this.S(ax.AxisTag) || String(existing.length + 1);
        if (existing.some((e) => e.name === name && hasEnds(e) && G.eq(e.a, a, 2) && G.eq(e.b, b, 2))) continue;
        const el = this.doc.addEl({ cat: 'grid', name, a, b, bubbleA: true, bubbleB: false });
        existing.push(el);
        this.bump('grid');
      }
    }
  }

  // Faces of body items as world polygons { outer, holes } (face sets, breps, swept solids).
  facePolys(items: { item: IfcEntity; frame: Frame }[]) {
    const W = this.W, out: { outer: Vec3[]; holes: Vec3[][] }[] = [];
    const coords = (list: IfcAttr) => this.list(this.LR(list)?.CoordList).map((row) => this.list(row).map((q) => (this.N(q) ?? 0) * this.mm));
    const idx = (x: IfcAttr) => this.list(x).map((q) => (this.N(q) ?? 1) - 1);
    for (const { item, frame } of items) {
      const { it } = this.baseSolid(item);
      if (!it) continue;
      const P = (q: Vec3) => fx.apply(frame, [q[0], q[1], q[2] || 0]);
      if (this.is(it, W.IFCTRIANGULATEDFACESET)) {
        const cs = coords(it.Coordinates);
        const pn = it.PnIndex ? idx(it.PnIndex) : null;
        const at = (i: number) => cs[pn ? pn[i] : i];
        for (const tri of this.list(it.CoordIndex)) {
          const ix = idx(tri);
          const pts = ix.map(at);
          if (pts.length === 3 && pts.every(Boolean)) out.push({ outer: pts.map(P), holes: [] });
        }
      } else if (this.is(it, W.IFCPOLYGONALFACESET)) {
        const cs = coords(it.Coordinates);
        const pn = it.PnIndex ? idx(it.PnIndex) : null;
        const at = (i: number) => cs[pn ? pn[i] : i];
        for (const fr of this.list(it.Faces)) {
          const f = this.LR(fr);
          const outer = idx(f?.CoordIndex).map(at).filter(Boolean).map(P);
          const holes = this.list(f?.InnerCoordIndices).map((h) => idx(h).map(at).filter(Boolean).map(P));
          if (outer.length >= 3) out.push({ outer, holes });
        }
      } else if (this.is(it, W.IFCFACETEDBREP) || this.is(it, W.IFCFACEBASEDSURFACEMODEL) || this.is(it, W.IFCSHELLBASEDSURFACEMODEL)) {
        const shells = this.is(it, W.IFCFACETEDBREP) ? [it.Outer] : this.list(it.FbsmFaces ?? it.SbsmBoundary);
        for (const sr of shells) {
          for (const fr of this.list(this.LR(sr)?.CfsFaces)) {
            let outer: Vec3[] | null = null;
            const holes: Vec3[][] = [];
            for (const br of this.list(this.LR(fr)?.Bounds)) {
              const bnd = this.LR(br);
              const loop = this.LR(bnd?.Bound);
              const pts = this.list(loop?.Polygon).map((q) => P(this.pt(q)));
              if (pts.length < 3) continue;
              if (this.is(bnd, W.IFCFACEOUTERBOUND) && !outer) outer = pts; else holes.push(pts);
            }
            if (!outer) outer = holes.shift() ?? null;
            if (outer) out.push({ outer, holes });
          }
        }
      } else {
        const ex = this.extrusion(it, frame);
        if (!ex) continue;
        const top = (q: Vec2) => v3.add(ex.toW(q), v3.mul(ex.dirW, ex.depth));
        out.push({ outer: ex.prof.outer.map((q) => ex.toW(q)), holes: ex.prof.holes.map((h) => h.map((q) => ex.toW(q))) });
        out.push({ outer: ex.prof.outer.map(top), holes: ex.prof.holes.map((h) => h.map(top)) });
        for (const ring of [ex.prof.outer, ...ex.prof.holes]) {
          for (let i = 0; i < ring.length; i += 1) {
            const q0 = ring[i], q1 = ring[(i + 1) % ring.length];
            out.push({ outer: [ex.toW(q0), ex.toW(q1), top(q1), top(q0)], holes: [] });
          }
        }
      }
    }
    return out;
  }

  // Distance along a wall's centre line (arc length for curved walls).
  alongWall(info: WallInfo, p: Vec2) {
    return info.arc ? arcParam(info.arc, p) * info.rc : G.dot(G.sub(p, info.A), info.d);
  }

}

// The importer, for the readers' types (it is handed to them, not imported).
export type { Importer };

// ------------------------------------------------------------------ helpers
function normalizeFn(name: string) {
  const s = String(name || '').toLowerCase();
  if (/finish ?1|finish1/.test(s)) return 'finish1';
  if (/finish ?2|finish2/.test(s)) return 'finish2';
  if (/substrate/.test(s)) return 'substrate';
  if (/thermal|air|insul/.test(s)) return 'thermal';
  if (/membrane/.test(s)) return 'membrane';
  return 'structure';
}

function arcThrough(p1: Vec3, p2: Vec3, p3: Vec3) {
  const ax = p1[0], ay = p1[1], bx = p2[0], by = p2[1], cx = p3[0], cy = p3[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return [p1, p2, p3];
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const r = Math.hypot(ax - ux, ay - uy);
  const a0 = Math.atan2(ay - uy, ax - ux), a2 = Math.atan2(cy - uy, cx - ux);
  const ccw = ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) > 0;
  const norm = (t: number) => { while (t < 0) t += Math.PI * 2; return t; };
  const sweep = ccw ? norm(a2 - a0) : -norm(a0 - a2);
  const n = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 24)));
  const out: Vec3[] = [];
  for (let i = 0; i <= n; i++) { const t = a0 + (sweep * i) / n; out.push([ux + Math.cos(t) * r, uy + Math.sin(t) * r, p1[2] || 0]); }
  return out;
}
