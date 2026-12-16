// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Large, realistic IFC files per discipline, for testing import, saving, storage and memory with
// big models (discipline files of one tower, 46 MB to 220 MB, imported into one project, or
// linked into a federated model). The app does not use it; plugins/io-ifc-import/tests/ifc_large.mjs does.
//
//   node tools/make-big-ifc.mjs --discipline plumbing --mb 46 --out /tmp/plb.ifc
//   node tools/make-big-ifc.mjs --discipline plumbing --mb 46 --schema IFC2X3 --ports no --out /tmp/plb2x3.ifc
//   node tools/make-big-ifc.mjs --set /some/folder [--scale 0.25]
//
// Disciplines: architecture (walls with layered materials, openings, doors, windows, slabs, spaces,
// furniture), structure (columns, beams, footings, slabs), facade (curtain walls aggregating plates
// and members), mechanical (duct segments, fittings, air terminals, equipment, distribution
// systems), electrical (cable carrier segments and fittings, light fixtures, outlets, boards) and
// plumbing (pipe segments, fittings, sanitary terminals, valves, distribution systems). Every
// element has property sets (a Pset_*Common and the Revit-style instance sets), walls and slabs
// have quantities, repeated families are mapped items, fittings are unique faceted B-reps (or
// triangulated face sets in IFC4), as exporters write them. Storeys are added until the file
// reaches the size asked for. --ports no leaves out distribution ports (as many exports do).
// --schema IFC2X3 writes the IFC2x3 forms (IfcFlowSegment + IfcPipeSegmentType, IfcSystem, ...).
// Plumbing variants: --pipes sweptdisk (IfcSweptDiskSolid pipes), --fittings revolved
// (IfcRevolvedAreaSolid bends), --dense (many short pipes and light fittings: more elements per MB).
import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// ------------------------------------------------------------------ arguments
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'yes']);
  return acc;
}, []));

// ------------------------------------------------------------------ STEP writing
const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const fmt = (v) => { // a REAL as STEP writes it: always with a point
  if (!Number.isFinite(v)) return '0.';
  const r = Math.round(v * 1e4) / 1e4;
  const s = String(r);
  return /[.eE]/.test(s) ? s.replace(/e/, 'E') : `${s}.`;
};
const str = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
const ref = (id) => `#${id}`;
const list = (a) => `(${a.join(',')})`;
const refs = (a) => list(a.map(ref));

class Step {
  constructor(out, schema, seed) {
    this.out = out; this.schema = schema; this.id = 0; this.buf = []; this.bufLen = 0; this.bytes = 0;
    this.rand = rng(seed); this.counts = new Map();
  }
  get ifc4() { return this.schema === 'IFC4'; }
  e(type, ...a) {
    const id = ++this.id;
    const line = `#${id}=${type}(${a.join(',')});\n`;
    this.buf.push(line); this.bufLen += line.length;
    this.counts.set(type, (this.counts.get(type) || 0) + 1);
    return id;
  }
  raw(text) { this.buf.push(text); this.bufLen += text.length; }
  async flush(force = false) {
    if (!force && this.bufLen < 4 << 20) return;
    const chunk = this.buf.join('');
    this.buf = []; this.bufLen = 0; this.bytes += Buffer.byteLength(chunk);
    if (!this.out.write(chunk)) await new Promise((r) => this.out.once('drain', r));
  }
  get size() { return this.bytes + this.bufLen; }
  guid() { let s = B64[Math.floor(this.rand() * 4)]; for (let i = 1; i < 22; i++) s += B64[Math.floor(this.rand() * 64)]; return str(s); }
}

// ------------------------------------------------------------------ IFC model building
class Model {
  constructor(w, opts) {
    this.w = w; this.o = opts;
    const e = (...a) => w.e(...a);
    this.pt0 = e('IFCCARTESIANPOINT', list(['0.', '0.', '0.']));
    this.dz = e('IFCDIRECTION', list(['0.', '0.', '1.']));
    this.dx = e('IFCDIRECTION', list(['1.', '0.', '0.']));
    this.dy = e('IFCDIRECTION', list(['0.', '1.', '0.']));
    this.p2 = e('IFCCARTESIANPOINT', list(['0.', '0.']));
    this.ax2 = e('IFCAXIS2PLACEMENT2D', ref(this.p2), '$');
    const person = e('IFCPERSON', '$', str('Tester'), str('CUBE'), '$', '$', '$', '$', '$');
    const org = e('IFCORGANIZATION', '$', str('openCUBE Test Data'), '$', '$', '$');
    const po = e('IFCPERSONANDORGANIZATION', ref(person), ref(org), '$');
    const appl = e('IFCAPPLICATION', ref(org), str('1.0'), str('openCUBE big IFC generator'), str('CUBEGEN'));
    this.oh = e('IFCOWNERHISTORY', ref(po), ref(appl), '$', '.ADDED.', '$', '$', '$', '1700000000');
    const wcs = e('IFCAXIS2PLACEMENT3D', ref(this.pt0), ref(this.dz), ref(this.dx));
    this.ctx = e('IFCGEOMETRICREPRESENTATIONCONTEXT', '$', str('Model'), '3', '1.E-05', ref(wcs), '$');
    this.body = e('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', str('Body'), str('Model'), '*', '*', '*', '*', ref(this.ctx), '$', '.MODEL_VIEW.', '$');
    this.axis = e('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', str('Axis'), str('Model'), '*', '*', '*', '*', ref(this.ctx), '$', '.GRAPH_VIEW.', '$');
    const units = [
      e('IFCSIUNIT', '*', '.LENGTHUNIT.', '.MILLI.', '.METRE.'),
      e('IFCSIUNIT', '*', '.AREAUNIT.', '$', '.SQUARE_METRE.'),
      e('IFCSIUNIT', '*', '.VOLUMEUNIT.', '$', '.CUBIC_METRE.'),
      e('IFCSIUNIT', '*', '.PLANEANGLEUNIT.', '$', '.RADIAN.'),
    ];
    const ua = e('IFCUNITASSIGNMENT', refs(units));
    this.project = e('IFCPROJECT', w.guid(), ref(this.oh), str(opts.project), '$', '$', str(opts.project), str('Construction'), refs([this.ctx]), ref(ua));
    this.sitePl = e('IFCLOCALPLACEMENT', '$', ref(wcs));
    this.site = e('IFCSITE', w.guid(), ref(this.oh), str('Site'), '$', '$', ref(this.sitePl), '$', '$', '.ELEMENT.', '$', '$', '0.', '$', '$');
    this.bldgPl = e('IFCLOCALPLACEMENT', ref(this.sitePl), ref(wcs));
    this.bldg = e('IFCBUILDING', w.guid(), ref(this.oh), str('Tower'), '$', '$', ref(this.bldgPl), '$', '$', '.ELEMENT.', '$', '$', '$');
    e('IFCRELAGGREGATES', w.guid(), ref(this.oh), '$', '$', ref(this.project), refs([this.site]));
    e('IFCRELAGGREGATES', w.guid(), ref(this.oh), '$', '$', ref(this.site), refs([this.bldg]));
    this.storeys = [];
    this.styles = new Map();
    this.materials = new Map();
    this.types = new Map();
    this.maps = new Map();
    this.groups = new Map(); // system name -> { id, members }
    this.byMaterial = new Map();
    this.byType = new Map();
  }

  e(...a) { return this.w.e(...a); }
  get g() { return this.w.guid(); }
  get i4() { return this.w.ifc4; }
  pt(p) { return this.e('IFCCARTESIANPOINT', list(p.map(fmt))); }
  dir(d) { return this.e('IFCDIRECTION', list(d.map(fmt))); }
  a3(o, z, x) { return this.e('IFCAXIS2PLACEMENT3D', ref(this.pt(o)), z ? ref(this.dir(z)) : '$', x ? ref(this.dir(x)) : '$'); }
  place(parent, o, z, x) { return this.e('IFCLOCALPLACEMENT', ref(parent), ref(this.a3(o, z, x))); }

  storey(i, elevation) {
    const pl = this.e('IFCLOCALPLACEMENT', ref(this.bldgPl), ref(this.a3([0, 0, elevation])));
    const name = i === 0 ? 'Ground Floor' : `Level ${String(i).padStart(2, '0')}`;
    const id = this.e('IFCBUILDINGSTOREY', this.g, ref(this.oh), str(name), '$', '$', ref(pl), '$', str(name), '.ELEMENT.', fmt(elevation));
    const s = { id, pl, elevation, name, items: [] };
    this.storeys.push(s);
    return s;
  }
  closeStorey(s) {
    if (s.items.length) this.e('IFCRELCONTAINEDINSPATIALSTRUCTURE', this.g, ref(this.oh), '$', '$', refs(s.items), ref(s.id));
  }
  finish() {
    this.e('IFCRELAGGREGATES', this.g, ref(this.oh), '$', '$', ref(this.bldg), refs(this.storeys.map((s) => s.id)));
    for (const [, m] of this.byMaterial) if (m.items.length) this.e('IFCRELASSOCIATESMATERIAL', this.g, ref(this.oh), '$', '$', refs(m.items), ref(m.id));
    for (const [, t] of this.byType) if (t.items.length) this.e('IFCRELDEFINESBYTYPE', this.g, ref(this.oh), '$', '$', refs(t.items), ref(t.id));
    for (const [, s] of this.groups) {
      if (s.members.length) this.e('IFCRELASSIGNSTOGROUP', this.g, ref(this.oh), '$', '$', refs(s.members), '$', ref(s.id));
      if (this.i4) this.e('IFCRELSERVICESBUILDINGS', this.g, ref(this.oh), '$', '$', ref(s.id), refs([this.bldg]));
    }
  }

  // ---- presentation
  style(name, rgb, transparency = 0) {
    if (this.styles.has(name)) return this.styles.get(name);
    const col = this.e('IFCCOLOURRGB', '$', ...rgb.map(fmt));
    const rend = this.e('IFCSURFACESTYLERENDERING', ref(col), fmt(transparency), '$', '$', '$', '$', '$', '$', '.NOTDEFINED.');
    const ss = this.e('IFCSURFACESTYLE', str(name), '.BOTH.', refs([rend]));
    const out = this.i4 ? ss : this.e('IFCPRESENTATIONSTYLEASSIGNMENT', refs([ss]));
    this.styles.set(name, out);
    return out;
  }
  styled(item, style) { this.e('IFCSTYLEDITEM', ref(item), refs([style]), '$'); return item; }

  material(name) {
    if (!this.materials.has(name)) {
      const id = this.i4 ? this.e('IFCMATERIAL', str(name), '$', '$') : this.e('IFCMATERIAL', str(name));
      this.materials.set(name, id);
    }
    return this.materials.get(name);
  }
  associate(matId, el) {
    if (!this.byMaterial.has(matId)) this.byMaterial.set(matId, { id: matId, items: [] });
    this.byMaterial.get(matId).items.push(el);
  }
  layerSetUsage(name, layers) {
    const key = `lsu:${name}`;
    if (this.materials.has(key)) return this.materials.get(key);
    const ls = layers.map(([mat, t]) => (this.i4 ? this.e('IFCMATERIALLAYER', ref(this.material(mat)), fmt(t), '.F.', str(mat), '$', '$', '$') : this.e('IFCMATERIALLAYER', ref(this.material(mat)), fmt(t), '.F.')));
    const set = this.i4 ? this.e('IFCMATERIALLAYERSET', refs(ls), str(name), '$') : this.e('IFCMATERIALLAYERSET', refs(ls), str(name));
    const total = layers.reduce((s, [, t]) => s + t, 0);
    const usage = this.i4 ? this.e('IFCMATERIALLAYERSETUSAGE', ref(set), '.AXIS2.', '.POSITIVE.', fmt(-total / 2), '$') : this.e('IFCMATERIALLAYERSETUSAGE', ref(set), '.AXIS2.', '.POSITIVE.', fmt(-total / 2));
    this.materials.set(key, usage);
    return usage;
  }

  // ---- properties
  value(v) {
    if (typeof v === 'boolean') return `IFCBOOLEAN(${v ? '.T.' : '.F.'})`;
    if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) < 1e6 ? `IFCINTEGER(${v})` : `IFCREAL(${fmt(v)})`;
    if (Array.isArray(v)) return `${v[0]}(${typeof v[1] === 'number' ? fmt(v[1]) : str(v[1])})`;
    return `IFCLABEL(${str(v)})`;
  }
  pset(name, props) {
    const ps = Object.entries(props).filter(([, v]) => v != null).map(([k, v]) => this.e('IFCPROPERTYSINGLEVALUE', str(k), '$', this.value(v), '$'));
    return this.e('IFCPROPERTYSET', this.g, ref(this.oh), str(name), '$', refs(ps));
  }
  props(el, sets) {
    for (const [name, props] of Object.entries(sets)) this.e('IFCRELDEFINESBYPROPERTIES', this.g, ref(this.oh), '$', '$', refs([el]), ref(this.pset(name, props)));
  }
  quantities(el, name, q) {
    const qs = Object.entries(q).map(([k, [kind, v]]) => (this.i4 ? this.e(kind, str(k), '$', '$', fmt(v), '$') : this.e(kind, str(k), '$', '$', fmt(v))));
    const eq = this.e('IFCELEMENTQUANTITY', this.g, ref(this.oh), str(name), '$', str('BaseQuantities'), refs(qs));
    this.e('IFCRELDEFINESBYPROPERTIES', this.g, ref(this.oh), '$', '$', refs([el]), ref(eq));
  }
  // Revit-style instance sets: identity data, constraints, dimensions, phasing and the common set
  revit(el, s, extra = {}, common = {}) {
    const w = this.w;
    const mark = `${w.id}`;
    this.props(el, {
      [common.name || 'Pset_ElementCommon']: { Reference: common.ref || 'Standard', Status: 'New', IsExternal: false, ...common.props },
      'Identity Data': { Mark: mark, Comments: '', 'Type Mark': common.typeMark || '', Workset: this.o.workset, 'Edited by': '', 'Design Option': 'Main Model' },
      Constraints: { Level: s.name, 'Reference Level': s.name, 'Schedule Level': s.name, 'Host Id': `${el}` },
      Phasing: { 'Phase Created': 'New Construction', 'Phase Demolished': 'None' },
      Other: { Category: this.o.category, Family: common.family || this.o.category, 'Family and Type': `${common.family || this.o.category}: ${common.ref || 'Standard'}`, 'IfcExportAs': '', ...extra },
    });
  }

  // ---- types and groups
  type(key, make) {
    if (!this.byType.has(key)) this.byType.set(key, { id: make(), items: [] });
    return this.byType.get(key);
  }
  typed(key, make, el) { this.type(key, make).items.push(el); }
  system(name, kind) {
    if (!this.groups.has(name)) {
      const id = this.i4 ? this.e('IFCDISTRIBUTIONSYSTEM', this.g, ref(this.oh), str(name), '$', str(kind.cls), str(name), `.${kind.enum}.`)
        : this.e('IFCSYSTEM', this.g, ref(this.oh), str(name), '$', str(kind.cls));
      this.groups.set(name, { id, members: [] });
    }
    return this.groups.get(name);
  }

  // ---- geometry
  rect(x, y) { return this.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(this.ax2), fmt(x), fmt(y)); }
  circle(r) { return this.e('IFCCIRCLEPROFILEDEF', '.AREA.', '$', ref(this.ax2), fmt(r)); }
  hollow(r, t) { return this.e('IFCCIRCLEHOLLOWPROFILEDEF', '.AREA.', '$', ref(this.ax2), fmt(r), fmt(t)); }
  ishape(b, d, tw, tf) {
    return this.i4 ? this.e('IFCISHAPEPROFILEDEF', '.AREA.', '$', ref(this.ax2), fmt(b), fmt(d), fmt(tw), fmt(tf), fmt(tf), '$', '$')
      : this.e('IFCISHAPEPROFILEDEF', '.AREA.', '$', ref(this.ax2), fmt(b), fmt(d), fmt(tw), fmt(tf), fmt(tf));
  }
  poly(pts, closed = true) {
    const ids = pts.map((p) => this.pt(p));
    if (closed) ids.push(ids[0]);
    return this.e('IFCPOLYLINE', refs(ids));
  }
  arbitrary(pts, voids = []) {
    if (!voids.length) return this.e('IFCARBITRARYCLOSEDPROFILEDEF', '.AREA.', '$', ref(this.poly(pts)));
    return this.e('IFCARBITRARYPROFILEDEFWITHVOIDS', '.AREA.', '$', ref(this.poly(pts)), refs(voids.map((v) => this.poly(v))));
  }
  extrude(profile, depth, pos = null, dir = this.dz) {
    return this.e('IFCEXTRUDEDAREASOLID', ref(profile), ref(pos ?? this.e('IFCAXIS2PLACEMENT3D', ref(this.pt0), '$', '$')), ref(dir), fmt(depth));
  }
  shape(items, kind = 'SweptSolid', axisPts = null) {
    const reps = [this.e('IFCSHAPEREPRESENTATION', ref(this.body), str('Body'), str(kind), refs(items))];
    if (axisPts) reps.unshift(this.e('IFCSHAPEREPRESENTATION', ref(this.axis), str('Axis'), str('Curve2D'), refs([this.poly(axisPts, false)])));
    return this.e('IFCPRODUCTDEFINITIONSHAPE', '$', '$', refs(reps));
  }
  // A mesh as a faceted B-rep (IFC2x3, and IFC4 for B-rep families) or a triangulated face set.
  mesh(verts, faces, tfs = false) {
    if (tfs && this.i4) {
      const pl = this.e('IFCCARTESIANPOINTLIST3D', list(verts.map((v) => list(v.map(fmt)))));
      const tris = [];
      for (const f of faces) for (let k = 1; k + 1 < f.length; k++) tris.push(list([f[0] + 1, f[k] + 1, f[k + 1] + 1]));
      return this.e('IFCTRIANGULATEDFACESET', ref(pl), '$', '.T.', list(tris), '$');
    }
    const pids = verts.map((v) => this.pt(v));
    const fids = faces.map((f) => {
      const loop = this.e('IFCPOLYLOOP', refs(f.map((k) => pids[k])));
      const bound = this.e('IFCFACEOUTERBOUND', ref(loop), '.T.');
      return this.e('IFCFACE', refs([bound]));
    });
    return this.e('IFCFACETEDBREP', ref(this.e('IFCCLOSEDSHELL', refs(fids))));
  }
  // A family's geometry once (IfcRepresentationMap), placed by IfcMappedItem.
  mapped(key, make) {
    if (!this.maps.has(key)) {
      const { item, kind } = make();
      const rep = this.e('IFCSHAPEREPRESENTATION', ref(this.body), str('Body'), str(kind), refs([item]));
      this.maps.set(key, this.e('IFCREPRESENTATIONMAP', ref(this.e('IFCAXIS2PLACEMENT3D', ref(this.pt0), '$', '$')), ref(rep)));
    }
    const op = this.e('IFCCARTESIANTRANSFORMATIONOPERATOR3D', '$', '$', ref(this.pt0), '1.', '$');
    const mi = this.e('IFCMAPPEDITEM', ref(this.maps.get(key)), ref(op));
    return this.e('IFCPRODUCTDEFINITIONSHAPE', '$', '$', refs([this.e('IFCSHAPEREPRESENTATION', ref(this.body), str('Body'), str('MappedRepresentation'), refs([mi]))]));
  }
  // element header: GlobalId, OwnerHistory, Name, Description, ObjectType, placement, shape, Tag
  head(name, objType, pl, shape) { return [this.g, ref(this.oh), str(name), '$', str(objType), ref(pl), shape ? ref(shape) : '$', str(`${this.w.id + 1}`)]; }
  // IFC4 classes with PredefinedType; IFC2x3 drops it (or uses the generic flow classes)
  el(cls4, cls2x3, pre, name, objType, pl, shape, extra4 = [], extra2 = []) {
    const h = this.head(name, objType, pl, shape);
    return this.i4 ? this.e(cls4, ...h, ...extra4, pre ? `.${pre}.` : '$') : this.e(cls2x3, ...h, ...extra2);
  }
  port(owner, pl, flow, name) {
    const id = this.i4 ? this.e('IFCDISTRIBUTIONPORT', this.g, ref(this.oh), str(name), '$', '$', ref(pl), '$', `.${flow}.`, '$', '$')
      : this.e('IFCDISTRIBUTIONPORT', this.g, ref(this.oh), str(name), '$', '$', ref(pl), '$', `.${flow}.`);
    if (this.i4) this.e('IFCRELNESTS', this.g, ref(this.oh), '$', '$', ref(owner), refs([id]));
    else this.e('IFCRELCONNECTSPORTTOELEMENT', this.g, ref(this.oh), '$', '$', ref(id), ref(owner));
    return id;
  }
  connect(a, b) { if (a && b) this.e('IFCRELCONNECTSPORTS', this.g, ref(this.oh), '$', '$', ref(a), ref(b), '$'); }
}

// ------------------------------------------------------------------ mesh shapes (local mm)
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
// A tube along a path: round (n sides) or rectangular (w x h); open ends get caps.
function tube(path, { r = 50, n = 12, w = 0, h = 0 } = {}) {
  const verts = [], faces = [];
  const rings = path.map((p, i) => {
    const t = V.norm(V.sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]));
    const ref0 = Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const u = V.norm(V.cross(t, ref0)), v = V.cross(t, u);
    const ring = [];
    const corners = w ? [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] : null;
    const m = corners ? 4 : n;
    for (let k = 0; k < m; k++) {
      const [a, b] = corners ? corners[k] : [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n)];
      ring.push(verts.push(V.add(p, V.add(V.mul(u, a), V.mul(v, b)))) - 1);
    }
    return ring;
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    const A = rings[i], Bq = rings[i + 1], m = A.length;
    for (let k = 0; k < m; k++) faces.push([A[k], A[(k + 1) % m], Bq[(k + 1) % m], Bq[k]]);
  }
  faces.push([...rings[0]].reverse(), [...rings[rings.length - 1]]);
  return { verts, faces };
}
function merge(...parts) {
  const verts = [], faces = [];
  for (const p of parts) { const o = verts.length; verts.push(...p.verts); for (const f of p.faces) faces.push(f.map((k) => k + o)); }
  return { verts, faces };
}
function box(x0, y0, z0, x1, y1, z1) {
  const verts = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  return { verts, faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] };
}
function ellipsoid(rx, ry, rz, lat = 8, lon = 14, z0 = 0) {
  const verts = [], faces = [];
  for (let i = 0; i <= lat; i++) for (let j = 0; j < lon; j++) {
    const th = (Math.PI * i) / lat, ph = (2 * Math.PI * j) / lon;
    verts.push([rx * Math.sin(th) * Math.cos(ph), ry * Math.sin(th) * Math.sin(ph), z0 + rz * Math.cos(th)].map((v) => Math.round(v * 100) / 100));
  }
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
    const a = i * lon + j, b = i * lon + ((j + 1) % lon), c = (i + 1) * lon + ((j + 1) % lon), d = (i + 1) * lon + j;
    faces.push(i === 0 ? [a, c, d] : i === lat - 1 ? [a, b, d] : [a, b, c, d]);
  }
  return { verts, faces };
}

// ------------------------------------------------------------------ floor plate
const PLATE = { x: 64000, y: 40000, grid: 8000, storeyH: 3600 };
const GX = PLATE.x / PLATE.grid, GY = PLATE.y / PLATE.grid;

// ------------------------------------------------------------------ disciplines
const DISCIPLINES = {
  architecture: { category: 'Walls', workset: 'ARC_Interior', storey: architecture },
  structure: { category: 'Structural Framing', workset: 'STR_Frame', storey: structure },
  facade: { category: 'Curtain Panels', workset: 'FAC_Envelope', storey: facade },
  mechanical: { category: 'Ducts', workset: 'MEC_HVAC', storey: mechanical },
  electrical: { category: 'Cable Trays', workset: 'ELE_Containment', storey: electrical },
  plumbing: { category: 'Pipes', workset: 'PLB_Water', storey: plumbing },
};

function architecture(M, s, R) {
  const wallStyle = M.style('Plaster', [0.92, 0.9, 0.86]);
  const lsu = M.layerSetUsage('Basic Wall: Interior - 150 Partition', [['Gypsum Board', 15], ['Metal Stud Layer', 120], ['Gypsum Board', 15]]);
  const core = M.layerSetUsage('Basic Wall: Core - 250 Concrete', [['Plaster', 15], ['Concrete, Cast-in-Place', 220], ['Plaster', 15]]);
  const walls = [];
  // core walls around two shafts and the partitions on a 4 m module
  const addWall = (a, b, t, usage, name) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, 0];
    const pl = M.place(s.pl, [a[0], a[1], 0], [0, 0, 1], d);
    const prof = M.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(M.e('IFCAXIS2PLACEMENT2D', ref(M.pt([len / 2, 0])), '$')), fmt(len), fmt(t));
    const solid = M.styled(M.extrude(prof, PLATE.storeyH - 200), wallStyle);
    const id = M.el('IFCWALL', 'IFCWALLSTANDARDCASE', 'STANDARD', `${name}:${M.w.id}`, name, pl, M.shape([solid], 'SweptSolid', [[0, 0], [len, 0]]));
    s.items.push(id);
    M.associate(usage, id);
    M.typed(`wall:${name}`, () => M.e(M.i4 ? 'IFCWALLTYPE' : 'IFCWALLTYPE', M.g, ref(M.oh), str(name), '$', '$', '$', '$', '$', '$', '.STANDARD.'), id);
    M.revit(id, s, { Length: ['IFCLENGTHMEASURE', len], 'Unconnected Height': ['IFCLENGTHMEASURE', PLATE.storeyH - 200], Area: ['IFCAREAMEASURE', (len * (PLATE.storeyH - 200)) / 1e6] }, { name: 'Pset_WallCommon', ref: name, family: 'Basic Wall', props: { LoadBearing: usage === core, ExtendToStructure: false, FireRating: usage === core ? '2 HR' : '1 HR', AcousticRating: 'STC 45' } });
    M.quantities(id, 'Qto_WallBaseQuantities', { Length: ['IFCQUANTITYLENGTH', len], Height: ['IFCQUANTITYLENGTH', PLATE.storeyH - 200], Width: ['IFCQUANTITYLENGTH', t], NetSideArea: ['IFCQUANTITYAREA', (len * (PLATE.storeyH - 200)) / 1e6] });
    walls.push({ id, pl, len, t, a, d });
    return walls[walls.length - 1];
  };
  for (const cx of [24000, 40000]) {
    const r = [[cx - 3000, 16000], [cx + 3000, 16000], [cx + 3000, 24000], [cx - 3000, 24000]];
    for (let k = 0; k < 4; k++) addWall(r[k], r[(k + 1) % 4], 250, core, 'Core - 250 Concrete');
  }
  for (let x = 4000; x < PLATE.x; x += 4000) {
    if (x > 18000 && x < 46000) continue;
    addWall([x, 2000], [x, 14000], 150, lsu, 'Interior - 150 Partition');
    addWall([x, 26000], [x, 38000], 150, lsu, 'Interior - 150 Partition');
  }
  for (const y of [14000, 26000]) for (let x = 2000; x < PLATE.x - 2000; x += 6000) addWall([x, y], [x + 6000, y], 150, lsu, 'Interior - 150 Partition');
  // doors and windows in the partitions: opening, filling element, mapped family geometry
  const doorStyle = M.style('Door - Timber', [0.64, 0.45, 0.28]);
  const glass = M.style('Glass', [0.62, 0.8, 0.9], 0.6);
  for (const w of walls) {
    if (w.len < 3000) continue;
    const n = Math.min(3, Math.floor(w.len / 3000));
    for (let k = 0; k < n; k++) {
      const isDoor = k % 2 === 0 || w.t > 200;
      const at = (w.len * (k + 0.5)) / n - 450;
      const W = isDoor ? 900 : 1200, H = isDoor ? 2100 : 1200, sill = isDoor ? 0 : 900;
      const opl = M.place(w.pl, [at, w.t / 2 + 10, sill], [0, -1, 0], [1, 0, 0]); // local y up, cut through the wall
      const oprof = M.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(M.e('IFCAXIS2PLACEMENT2D', ref(M.pt([W / 2, H / 2])), '$')), fmt(W), fmt(H));
      const op = M.el('IFCOPENINGELEMENT', 'IFCOPENINGELEMENT', 'OPENING', 'Opening', 'Opening', opl, M.shape([M.extrude(oprof, w.t + 20)]));
      M.e('IFCRELVOIDSELEMENT', M.g, ref(M.oh), '$', '$', ref(w.id), ref(op));
      const fpl = M.place(w.pl, [at, 0, sill]);
      const geo = M.mapped(isDoor ? 'door' : 'window', () => {
        const parts = isDoor ? merge(box(0, -60, 0, 50, 60, H), box(W - 50, -60, 0, W, 60, H), box(0, -60, H - 50, W, 60, H), box(50, -20, 0, W - 50, 20, H - 50))
          : merge(box(0, -50, 0, W, 50, 60), box(0, -50, H - 60, W, 50, H), box(0, -50, 0, 60, 50, H), box(W - 60, -50, 0, W, 50, H), box(60, -6, 60, W - 60, 6, H - 60));
        return { item: M.styled(M.mesh(parts.verts, parts.faces), isDoor ? doorStyle : glass), kind: 'Brep' };
      });
      const fill = isDoor
        ? (M.i4 ? M.e('IFCDOOR', ...M.head('Single-Flush:900 x 2100', 'Single-Flush', fpl, geo), fmt(H), fmt(W), '.DOOR.', '.SINGLE_SWING_LEFT.', '$') : M.e('IFCDOOR', ...M.head('Single-Flush:900 x 2100', 'Single-Flush', fpl, geo), fmt(H), fmt(W)))
        : (M.i4 ? M.e('IFCWINDOW', ...M.head('Fixed:1200 x 1200', 'Fixed', fpl, geo), fmt(H), fmt(W), '.WINDOW.', '.SINGLE_PANEL.', '$') : M.e('IFCWINDOW', ...M.head('Fixed:1200 x 1200', 'Fixed', fpl, geo), fmt(H), fmt(W)));
      M.e('IFCRELFILLSELEMENT', M.g, ref(M.oh), '$', '$', ref(op), ref(fill));
      s.items.push(fill);
      M.revit(fill, s, { Width: ['IFCLENGTHMEASURE', W], Height: ['IFCLENGTHMEASURE', H] }, { name: isDoor ? 'Pset_DoorCommon' : 'Pset_WindowCommon', ref: isDoor ? '900 x 2100' : '1200 x 1200', family: isDoor ? 'Single-Flush' : 'Fixed', props: { FireRating: '', IsExternal: false } });
    }
  }
  // slab with two shaft holes
  const slabStyle = M.style('Concrete', [0.7, 0.7, 0.68]);
  const prof = M.arbitrary([[0, 0], [PLATE.x, 0], [PLATE.x, PLATE.y], [0, PLATE.y]], [[[21500, 17500], [26500, 17500], [26500, 22500], [21500, 22500]], [[37500, 17500], [42500, 17500], [42500, 22500], [37500, 22500]]]);
  const slab = M.el('IFCSLAB', 'IFCSLAB', 'FLOOR', 'Floor:200 Concrete', 'Floor', M.place(s.pl, [0, 0, 0]), M.shape([M.styled(M.extrude(prof, 200, M.a3([0, 0, 0]), M.dir([0, 0, -1])), slabStyle)]), [], ['.FLOOR.']);
  s.items.push(slab);
  M.revit(slab, s, { 'Default Thickness': ['IFCLENGTHMEASURE', 200] }, { name: 'Pset_SlabCommon', ref: '200 Concrete', family: 'Floor', props: { LoadBearing: true } });
  M.quantities(slab, 'Qto_SlabBaseQuantities', { Width: ['IFCQUANTITYLENGTH', 200], NetArea: ['IFCQUANTITYAREA', 2510] });
  // spaces on the 8 m grid
  for (let i = 0; i < GX; i++) for (let j = 0; j < GY; j++) {
    if (j === 2 && (i === 3 || i === 5)) continue;
    const pl = M.place(s.pl, [i * PLATE.grid, j * PLATE.grid, 0]);
    const sp = M.i4 ? M.e('IFCSPACE', ...M.head(`${s.name} ${i}${j}`, 'Office', pl, M.shape([M.extrude(M.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(M.e('IFCAXIS2PLACEMENT2D', ref(M.pt([PLATE.grid / 2, PLATE.grid / 2])), '$')), fmt(PLATE.grid - 200), fmt(PLATE.grid - 200)), PLATE.storeyH - 300)])).slice(0, 7), str('Office'), '.ELEMENT.', '.INTERNAL.', '$')
      : M.e('IFCSPACE', ...M.head(`${s.name} ${i}${j}`, 'Office', pl, M.shape([M.extrude(M.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(M.e('IFCAXIS2PLACEMENT2D', ref(M.pt([PLATE.grid / 2, PLATE.grid / 2])), '$')), fmt(PLATE.grid - 200), fmt(PLATE.grid - 200)), PLATE.storeyH - 300)])).slice(0, 7), str('Office'), '.ELEMENT.', '.INTERNAL.', '$');
    M.e('IFCRELAGGREGATES', M.g, ref(M.oh), '$', '$', ref(s.id), refs([sp]));
    M.props(sp, { Pset_SpaceCommon: { Reference: 'Office', IsExternal: false, GrossPlannedArea: ['IFCAREAMEASURE', 64] } });
  }
  // furniture: desks and chairs (mapped families, generic geometry)
  const wood = M.style('Laminate', [0.85, 0.8, 0.7]);
  for (let k = 0; k < 140; k++) {
    const x = 1500 + R() * (PLATE.x - 3000), y = 1500 + R() * (PLATE.y - 3000);
    if (x > 20000 && x < 44000 && y > 15000 && y < 25000) continue;
    const desk = k % 2 === 0;
    const geo = M.mapped(desk ? 'desk' : 'chair', () => {
      const parts = desk ? merge(box(0, 0, 720, 1600, 800, 750), box(0, 0, 0, 40, 800, 720), box(1560, 0, 0, 1600, 800, 720), box(40, 760, 300, 1560, 780, 720))
        : merge(ellipsoid(260, 260, 60, 6, 12, 450), box(-230, 200, 450, 230, 240, 900), tube([[0, 0, 0], [0, 0, 450]], { r: 25, n: 8 }));
      return { item: M.styled(M.mesh(parts.verts, parts.faces), wood), kind: 'Brep' };
    });
    const f = M.e('IFCFURNISHINGELEMENT', ...M.head(desk ? 'Desk:1600 x 800' : 'Task Chair', desk ? 'Desk' : 'Chair', M.place(s.pl, [x, y, 0], [0, 0, 1], [Math.cos(k), Math.sin(k), 0]), geo));
    s.items.push(f);
    M.revit(f, s, {}, { name: 'Pset_FurnitureTypeCommon', ref: desk ? 'Desk' : 'Chair', family: desk ? 'Desk' : 'Chair' });
  }
}

function structure(M, s, _R, i) {
  const conc = M.style('Concrete, Cast-in-Place', [0.66, 0.66, 0.64]);
  const steel = M.style('Steel', [0.5, 0.53, 0.56]);
  const colProf = i < 10 ? M.rect(800, 800) : M.rect(600, 600);
  for (let gx = 0; gx <= GX; gx++) for (let gy = 0; gy <= GY; gy++) {
    const pl = M.place(s.pl, [gx * PLATE.grid, gy * PLATE.grid, 0]);
    const c = M.el('IFCCOLUMN', 'IFCCOLUMN', 'COLUMN', `Concrete-Rectangular-Column:${i < 10 ? '800 x 800' : '600 x 600'}`, 'Column', pl, M.shape([M.styled(M.extrude(colProf, PLATE.storeyH), conc)]));
    s.items.push(c);
    M.associate(M.material('Concrete, Cast-in-Place'), c);
    M.revit(c, s, { Length: ['IFCLENGTHMEASURE', PLATE.storeyH], 'Structural Usage': 'Column' }, { name: 'Pset_ColumnCommon', ref: '800 x 800', family: 'Concrete-Rectangular-Column', props: { LoadBearing: true } });
    M.quantities(c, 'Qto_ColumnBaseQuantities', { Length: ['IFCQUANTITYLENGTH', PLATE.storeyH], CrossSectionArea: ['IFCQUANTITYAREA', 0.64] });
    if (i === 0) {
      const fpl = M.place(s.pl, [gx * PLATE.grid, gy * PLATE.grid, -1500]);
      const f = M.e('IFCFOOTING', ...M.head('Footing-Rectangular:3000 x 3000 x 900', 'Footing', fpl, M.shape([M.styled(M.extrude(M.rect(3000, 3000), 900), conc)])), '.PAD_FOOTING.');
      s.items.push(f);
      M.revit(f, s, { Width: ['IFCLENGTHMEASURE', 3000], Thickness: ['IFCLENGTHMEASURE', 900] }, { name: 'Pset_FootingCommon', ref: '3000 x 3000 x 900', family: 'Footing-Rectangular', props: { LoadBearing: true } });
    }
  }
  // beams along both grid directions, with secondary beams between
  const ib = M.ishape(300, 600, 12, 20), ib2 = M.ishape(200, 400, 9, 14);
  const beam = (a, b, prof, name) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, 0];
    const pl = M.place(s.pl, [a[0], a[1], PLATE.storeyH - 300], [0, 0, 1], d);
    const solid = M.styled(M.extrude(prof, len, M.a3([0, 0, 0], [1, 0, 0], [0, 1, 0]), M.dz), steel);
    const id = M.el('IFCBEAM', 'IFCBEAM', 'BEAM', name, 'Beam', pl, M.shape([solid], 'SweptSolid', [[0, 0], [len, 0]]));
    s.items.push(id);
    M.associate(M.material('Steel, S355'), id);
    M.revit(id, s, { 'Cut Length': ['IFCLENGTHMEASURE', len], 'Structural Usage': 'Girder', 'Start Level Offset': ['IFCLENGTHMEASURE', 0] }, { name: 'Pset_BeamCommon', ref: name, family: 'Universal Beam', props: { LoadBearing: true, Span: ['IFCPOSITIVELENGTHMEASURE', len] } });
  };
  for (let gy = 0; gy <= GY; gy++) for (let gx = 0; gx < GX; gx++) beam([gx * PLATE.grid, gy * PLATE.grid], [(gx + 1) * PLATE.grid, gy * PLATE.grid], ib, 'UB 610x305x149');
  for (let gx = 0; gx <= GX; gx++) for (let gy = 0; gy < GY; gy++) beam([gx * PLATE.grid, gy * PLATE.grid], [gx * PLATE.grid, (gy + 1) * PLATE.grid], ib, 'UB 610x305x149');
  for (let gx = 0; gx < GX; gx++) for (let gy = 0; gy < GY; gy++) for (const f of [0.33, 0.66]) beam([gx * PLATE.grid + f * PLATE.grid, gy * PLATE.grid], [gx * PLATE.grid + f * PLATE.grid, (gy + 1) * PLATE.grid], ib2, 'UB 406x178x60');
  const slab = M.el('IFCSLAB', 'IFCSLAB', 'FLOOR', 'Floor:Structural 250', 'Floor', M.place(s.pl, [0, 0, 0]), M.shape([M.styled(M.extrude(M.arbitrary([[0, 0], [PLATE.x, 0], [PLATE.x, PLATE.y], [0, PLATE.y]]), 250, M.a3([0, 0, 0]), M.dir([0, 0, -1])), conc)]), [], ['.FLOOR.']);
  s.items.push(slab);
  M.revit(slab, s, {}, { name: 'Pset_SlabCommon', ref: 'Structural 250', family: 'Floor', props: { LoadBearing: true } });
}

function facade(M, s, _R) {
  const glass = M.style('Glass - Low E', [0.55, 0.72, 0.82], 0.55);
  const alu = M.style('Aluminium - Anodised', [0.75, 0.77, 0.8]);
  const H = PLATE.storeyH;
  const sides = [[[0, 0], [PLATE.x, 0]], [[PLATE.x, 0], [PLATE.x, PLATE.y]], [[PLATE.x, PLATE.y], [0, PLATE.y]], [[0, PLATE.y], [0, 0]]];
  for (const [a, b] of sides) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, 0];
    const cwpl = M.place(s.pl, [a[0], a[1], 0], [0, 0, 1], d);
    const cw = M.el('IFCCURTAINWALL', 'IFCCURTAINWALL', 'NOTDEFINED', 'Curtain Wall:Unitised 1600', 'Curtain Wall', cwpl, null);
    s.items.push(cw);
    M.revit(cw, s, {}, { name: 'Pset_CurtainWallCommon', ref: 'Unitised 1600', family: 'Curtain Wall' });
    const parts = [];
    const n = Math.round(len / 1600);
    for (let k = 0; k < n; k++) {
      const x = (len * k) / n, wpan = len / n;
      for (const [z0, hh, kind] of [[0, 900, 'Spandrel'], [900, H - 900, 'Vision']]) {
        const pl = M.place(cwpl, [x + 25, -150, z0 + 25]);
        const plate = M.el('IFCPLATE', 'IFCPLATE', 'CURTAIN_PANEL', `System Panel:${kind}`, 'Curtain Panel', pl, M.shape([M.styled(M.extrude(M.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(M.e('IFCAXIS2PLACEMENT2D', ref(M.pt([(wpan - 50) / 2, 12])), '$')), fmt(wpan - 50), '24.'), hh - 50, M.a3([0, 0, 0])), kind === 'Vision' ? glass : alu)]));
        parts.push(plate);
        M.revit(plate, s, { Width: ['IFCLENGTHMEASURE', wpan], Height: ['IFCLENGTHMEASURE', hh] }, { name: 'Pset_PlateCommon', ref: kind, family: 'System Panel' });
      }
      const mpl = M.place(cwpl, [x, -150, 0]);
      const mull = M.el('IFCMEMBER', 'IFCMEMBER', 'MULLION', 'Rectangular Mullion:50 x 150', 'Mullion', mpl, M.shape([M.styled(M.extrude(M.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(M.e('IFCAXIS2PLACEMENT2D', ref(M.pt([0, 75])), '$')), '50.', '150.'), H), alu)]));
      parts.push(mull);
      M.revit(mull, s, { Length: ['IFCLENGTHMEASURE', H] }, { name: 'Pset_MemberCommon', ref: '50 x 150', family: 'Rectangular Mullion' });
      for (const z of [0, 900]) {
        const tpl = M.place(cwpl, [x, -150, z], [1, 0, 0], [0, 1, 0]);
        const tr = M.el('IFCMEMBER', 'IFCMEMBER', 'MULLION', 'Rectangular Mullion:50 x 150', 'Transom', tpl, M.shape([M.styled(M.extrude(M.e('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', ref(M.e('IFCAXIS2PLACEMENT2D', ref(M.pt([75, 0])), '$')), '150.', '50.'), wpan), alu)]));
        parts.push(tr);
        M.revit(tr, s, { Length: ['IFCLENGTHMEASURE', wpan] }, { name: 'Pset_MemberCommon', ref: '50 x 150', family: 'Rectangular Mullion' });
      }
      // bracket (unique small B-rep, as exported family geometry)
      const br = merge(box(0, 0, 0, 120, 200, 10), box(0, 0, 0, 10, 200, 120), tube([[60, 100, 10], [60, 100, 80]], { r: 12, n: 8 }));
      const bpl = M.place(cwpl, [x, -150, -20]);
      const bracket = M.e('IFCBUILDINGELEMENTPROXY', ...M.head('Facade Bracket', 'Bracket', bpl, M.shape([M.styled(M.mesh(br.verts, br.faces), alu)], 'Brep')), ...(M.i4 ? ['.NOTDEFINED.'] : ['$']));
      parts.push(bracket);
      M.revit(bracket, s, {}, { name: 'Pset_BuildingElementProxyCommon', ref: 'Bracket', family: 'Facade Bracket' });
    }
    M.e('IFCRELAGGREGATES', M.g, ref(M.oh), '$', '$', ref(cw), refs(parts));
  }
}

// MEP runs: Manhattan branches from a riser; each straight piece a segment, each corner a fitting
// (a unique B-rep bend), connected through ports unless --ports no.
function runs(M, s, R, spec) {
  const z = PLATE.storeyH - spec.drop;
  const sys = spec.systems;
  for (let b = 0; b < spec.branches; b++) {
    const system = sys[b % sys.length];
    const group = M.system(system.name, system);
    let p = [spec.riser[0] + (b % 4) * 300, spec.riser[1] + Math.floor(b / 4) * 300 * (b % 2 ? 1 : -1), z];
    let dirIdx = b % 4;
    const size = spec.sizes[b % spec.sizes.length];
    let prevPort = null;
    const legs = spec.legs + Math.floor(R() * 3);
    for (let l = 0; l < legs; l++) {
      const DIRS = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]];
      const d = DIRS[dirIdx];
      const L = spec.len[0] + R() * (spec.len[1] - spec.len[0]);
      // stay inside the plate
      const q = V.add(p, V.mul(d, L));
      if (q[0] < 1000 || q[0] > PLATE.x - 1000 || q[1] < 1000 || q[1] > PLATE.y - 1000) break;
      const fitLen = size.d * 1.5;
      const a = V.add(p, V.mul(d, l === 0 ? 0 : fitLen)), bq = V.add(p, V.mul(d, L - fitLen));
      const segLen = Math.hypot(...V.sub(bq, a));
      // segment: extruded along local Z from a, placement Z = run direction
      const pl = M.place(s.pl, a, d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]);
      let solid;
      if (size.round && M.o.pipes === 'sweptdisk' && spec.hollow) { // pipes as swept disks along their axis (as several MEP tools write them)
        solid = M.styled(M.e('IFCSWEPTDISKSOLID', ref(M.poly([[0, 0, 0], [0, 0, segLen]], false)), fmt(size.d / 2), fmt(size.d / 2 - Math.max(2, size.d * 0.06)), '0.', '1.'), spec.style);
      } else {
        const prof = size.round ? (spec.hollow ? M.hollow(size.d / 2, Math.max(2, size.d * 0.06)) : M.circle(size.d / 2)) : M.rect(size.w, size.d);
        solid = M.styled(M.extrude(prof, segLen), spec.style);
      }
      const seg = M.el(spec.seg[0], 'IFCFLOWSEGMENT', spec.seg[1], `${spec.family}:${system.name} ${size.label}`, spec.family, pl, M.shape([solid], 'SweptSolid'));
      s.items.push(seg);
      group.members.push(seg);
      if (!M.i4) M.typed(`${spec.segType}:${size.label}`, () => M.e(spec.segType, M.g, ref(M.oh), str(`${spec.family} ${size.label}`), '$', '$', '$', '$', '$', '$', `.${spec.seg[1]}.`), seg);
      M.revit(seg, s, { Size: size.label, Length: ['IFCLENGTHMEASURE', segLen], 'System Name': system.name, 'System Classification': system.cls, 'Outside Diameter': ['IFCLENGTHMEASURE', size.d] }, { name: spec.segPset, ref: size.label, family: spec.family, props: { NominalDiameter: ['IFCPOSITIVELENGTHMEASURE', size.d] } });
      if (spec.ports) {
        const p0 = M.port(seg, M.place(pl, [0, 0, 0]), 'SINK', 'In'), p1 = M.port(seg, M.place(pl, [0, 0, segLen]), 'SOURCE', 'Out');
        M.connect(prevPort, p0);
        prevPort = p1;
      }
      // corner fitting at the end of the leg (a bend into the next direction)
      p = V.add(p, V.mul(d, L));
      const turn = R() < 0.5 ? 1 : 3;
      const fpl = M.place(s.pl, p, [0, 0, 1], d);
      // bend in local coords: incoming along +x ending at node, leaving along local y (+ or -)
      const side = turn === 1 ? 1 : -1;
      // a quarter circle of radius fitLen from (-fitLen, 0) (coming in along +x) to (0, side * fitLen)
      const path = [];
      for (let k = 0; k <= 6; k++) { const t = (Math.PI / 2) * (k / 6); path.push([-fitLen + fitLen * Math.sin(t), side * (fitLen - fitLen * Math.cos(t)), 0]); }
      const geo = size.round ? tube(path, { r: size.d / 2 + 4, n: size.d > 120 ? 16 : 10 }) : tube(path, { w: size.w + 10, h: size.d + 10 });
      const extra = spec.fitDetail ? merge(geo, tube([[-fitLen, 0, 0], [-fitLen + 30, 0, 0]], { r: size.d / 2 + 10, n: 10 }), tube([[0, side * (fitLen - 30), 0], [0, side * fitLen, 0]], { r: size.d / 2 + 10, n: 10 })) : geo;
      let fitShape;
      if (size.round && M.o.fittings === 'revolved' && spec.hollow) {
        // a bend as a revolved circle: the profile at the bend's start, turned 90 degrees about the bend's centre
        const pos = M.a3([-fitLen, 0, 0], [1, 0, 0], [0, side, 0]);
        const axis = M.e('IFCAXIS1PLACEMENT', ref(M.pt([fitLen, 0, 0])), ref(M.dir([0, -side, 0])));
        fitShape = M.shape([M.styled(M.e('IFCREVOLVEDAREASOLID', ref(M.circle(size.d / 2 + 4)), ref(pos), ref(axis), fmt(Math.PI / 2)), spec.style)], 'SweptSolid');
      } else fitShape = M.shape([M.styled(M.mesh(extra.verts, extra.faces, spec.tfs), spec.style)], spec.tfs && M.i4 ? 'Tessellation' : 'Brep');
      const fit = M.el(spec.fit[0], 'IFCFLOWFITTING', 'BEND', `${spec.fitFamily}:${size.label}`, spec.fitFamily, fpl, fitShape);
      s.items.push(fit);
      group.members.push(fit);
      if (!M.i4) M.typed(`${spec.fitType}:${size.label}`, () => M.e(spec.fitType, M.g, ref(M.oh), str(`${spec.fitFamily} ${size.label}`), '$', '$', '$', '$', '$', '$', '.BEND.'), fit);
      M.revit(fit, s, { Size: size.label, 'System Name': system.name, Angle: ['IFCPLANEANGLEMEASURE', Math.PI / 2] }, { name: spec.fitPset, ref: size.label, family: spec.fitFamily });
      if (spec.ports) {
        const f0 = M.port(fit, M.place(fpl, [-fitLen, 0, 0]), 'SINK', 'In'), f1 = M.port(fit, M.place(fpl, [0, side * fitLen, 0]), 'SOURCE', 'Out');
        M.connect(prevPort, f0);
        prevPort = f1;
      }
      dirIdx = (dirIdx + turn) % 4;
    }
    // terminal at the end
    if (spec.terminal) {
      const t = spec.terminal;
      const geo = M.mapped(t.key, () => { const m = t.mesh(); return { item: M.styled(M.mesh(m.verts, m.faces), t.style), kind: 'Brep' }; });
      const tpl = M.place(s.pl, [p[0], p[1], t.z ?? z - 300]);
      const term = M.el(t.cls[0], 'IFCFLOWTERMINAL', t.cls[1], `${t.family}:${t.type}`, t.family, tpl, geo);
      s.items.push(term);
      group.members.push(term);
      if (!M.i4) M.typed(`${t.typeCls}:${t.type}`, () => M.e(t.typeCls, M.g, ref(M.oh), str(`${t.family} ${t.type}`), '$', '$', '$', '$', '$', '$', `.${t.cls[1]}.`), term);
      M.revit(term, s, { 'System Name': system.name, 'System Classification': system.cls, Flow: ['IFCVOLUMETRICFLOWRATEMEASURE', 0.05] }, { name: t.pset, ref: t.type, family: t.family });
      if (spec.ports) M.connect(prevPort, M.port(term, M.place(tpl, [0, 0, 300]), 'SINK', 'In'));
    }
  }
}

function mechanical(M, s, R) {
  const style = M.style('Galvanised Steel', [0.72, 0.74, 0.76]);
  const grille = M.style('Grille - White', [0.95, 0.95, 0.95]);
  runs(M, s, R, {
    drop: 500, branches: 40, legs: 3, len: [3000, 9000], riser: [24000, 20000], style, ports: M.o.ports, tfs: true, fitDetail: false,
    seg: ['IFCDUCTSEGMENT', 'RIGIDSEGMENT'], segType: 'IFCDUCTSEGMENTTYPE', fit: ['IFCDUCTFITTING', 'BEND'], fitType: 'IFCDUCTFITTINGTYPE',
    family: 'Rectangular Duct', fitFamily: 'Rectangular Elbow - Radius', segPset: 'Pset_DuctSegmentTypeCommon', fitPset: 'Pset_DuctFittingTypeCommon',
    sizes: [{ w: 600, d: 400, label: '600x400' }, { w: 400, d: 300, label: '400x300' }, { round: true, d: 315, label: '315 dia' }, { w: 800, d: 500, label: '800x500' }],
    systems: [{ name: 'Supply Air 1', cls: 'Supply Air', enum: 'VENTILATION' }, { name: 'Return Air 1', cls: 'Return Air', enum: 'VENTILATION' }, { name: 'Exhaust Air 1', cls: 'Exhaust Air', enum: 'EXHAUST' }],
    terminal: { key: 'diffuser', cls: ['IFCAIRTERMINAL', 'DIFFUSER'], typeCls: 'IFCAIRTERMINALTYPE', family: 'Supply Diffuser', type: '600x600', pset: 'Pset_AirTerminalTypeCommon', style: grille, z: PLATE.storeyH - 400,
      mesh: () => merge(box(-300, -300, 0, 300, 300, 40), box(-150, -150, 40, 150, 150, 200), ...[0, 1, 2, 3].map((k) => box(-260 + k * 130, -260, -5, -200 + k * 130, 260, 0))) },
  });
  for (let k = 0; k < 2; k++) {
    const pl = M.place(s.pl, [20000 + k * 24000, 18000, 0]);
    const m = merge(box(0, 0, 0, 2400, 1200, 1800), box(100, -100, 1500, 500, 0, 1700), tube([[1200, 600, 1800], [1200, 600, 2400]], { r: 300, n: 16 }));
    const eq = M.el('IFCUNITARYEQUIPMENT', 'IFCENERGYCONVERSIONDEVICE', 'AIRHANDLER', 'AHU:Packaged 12 kW', 'Air Handling Unit', pl, M.shape([M.styled(M.mesh(m.verts, m.faces), style)], 'Brep'));
    s.items.push(eq);
    if (!M.i4) M.typed('ahu', () => M.e('IFCUNITARYEQUIPMENTTYPE', M.g, ref(M.oh), str('AHU Packaged'), '$', '$', '$', '$', '$', '$', '.AIRHANDLER.'), eq);
    M.revit(eq, s, { 'Cooling Capacity': ['IFCPOWERMEASURE', 12000] }, { name: 'Pset_UnitaryEquipmentTypeCommon', ref: 'Packaged 12 kW', family: 'AHU' });
  }
}

function electrical(M, s, R) {
  const style = M.style('Galvanised Steel', [0.72, 0.74, 0.76]);
  const lum = M.style('Luminaire - White', [0.97, 0.97, 0.95]);
  // cable trays: U-profile extrusions and bends
  runs(M, s, R, {
    drop: 300, branches: 16, legs: 3, len: [6000, 14000], riser: [40000, 20000], style, ports: false, tfs: true, fitDetail: false,
    seg: ['IFCCABLECARRIERSEGMENT', 'CABLETRAYSEGMENT'], segType: 'IFCCABLECARRIERSEGMENTTYPE', fit: ['IFCCABLECARRIERFITTING', 'BEND'], fitType: 'IFCCABLECARRIERFITTINGTYPE',
    family: 'Cable Tray with Fittings', fitFamily: 'Cable Tray Horizontal Bend', segPset: 'Pset_CableCarrierSegmentTypeCommon', fitPset: 'Pset_CableCarrierFittingTypeCommon',
    sizes: [{ w: 300, d: 100, label: '300x100' }, { w: 450, d: 100, label: '450x100' }, { w: 600, d: 150, label: '600x150' }],
    systems: [{ name: 'Power', cls: 'Power', enum: 'ELECTRICAL' }, { name: 'Data', cls: 'Data', enum: 'DATA' }],
    terminal: null,
  });
  const fixture = (cls, key, family, type, pset, z, mesh) => {
    for (let k = 0; k < (cls[0] === 'IFCLIGHTFIXTURE' ? 120 : 70); k++) {
      const x = 1200 + R() * (PLATE.x - 2400), y = 1200 + R() * (PLATE.y - 2400);
      const geo = M.mapped(key, () => { const m = mesh(); return { item: M.styled(M.mesh(m.verts, m.faces), lum), kind: 'Brep' }; });
      const id = M.el(cls[0], 'IFCFLOWTERMINAL', cls[1], `${family}:${type}`, family, M.place(s.pl, [x, y, z]), geo);
      s.items.push(id);
      M.system('Lighting & Power', { cls: 'Power', enum: 'ELECTRICAL' }).members.push(id);
      if (!M.i4) M.typed(`${cls[0]}`, () => M.e(cls[0] === 'IFCLIGHTFIXTURE' ? 'IFCLIGHTFIXTURETYPE' : 'IFCOUTLETTYPE', M.g, ref(M.oh), str(`${family} ${type}`), '$', '$', '$', '$', '$', '$', `.${cls[1]}.`), id);
      M.revit(id, s, { 'Apparent Load': ['IFCPOWERMEASURE', 40], Circuit: `DB-${s.name}-${k % 12}` }, { name: pset, ref: type, family });
    }
  };
  fixture(['IFCLIGHTFIXTURE', 'DIRECTIONSOURCE'], 'panel', 'Recessed Panel', '600x600 LED', 'Pset_LightFixtureTypeCommon', PLATE.storeyH - 450, () => merge(box(-300, -300, 0, 300, 300, 60), box(-280, -280, -4, 280, 280, 0)));
  fixture(['IFCOUTLET', 'POWEROUTLET'], 'outlet', 'Duplex Receptacle', 'Standard', 'Pset_OutletTypeCommon', 300, () => merge(box(-45, 0, -70, 45, 40, 70), box(-30, -5, -50, 30, 0, 50)));
  for (let k = 0; k < 2; k++) {
    const m = merge(box(0, 0, 0, 800, 300, 2000), box(20, -20, 200, 780, 0, 1900));
    const db = M.el('IFCELECTRICDISTRIBUTIONBOARD', 'IFCFLOWCONTROLLER', 'DISTRIBUTIONBOARD', 'Panelboard:400A', 'Distribution Board', M.place(s.pl, [22000 + k * 20000, 15500, 0]), M.shape([M.styled(M.mesh(m.verts, m.faces), style)], 'Brep'));
    s.items.push(db);
    M.revit(db, s, {}, { name: 'Pset_ElectricDistributionBoardTypeCommon', ref: '400A', family: 'Panelboard' });
  }
}

function plumbing(M, s, R) {
  const copper = M.style('Copper', [0.72, 0.45, 0.2]);
  const pvc = M.style('PVC - Grey', [0.6, 0.62, 0.64]);
  const ceramic = M.style('Vitreous China', [0.97, 0.97, 0.97]);
  const pipes = (style, systems, sizes, branches, terminal) => runs(M, s, R, {
    drop: 700, branches: M.o.dense ? branches * 3 : branches, legs: M.o.dense ? 6 : 4, len: M.o.dense ? [1200, 3000] : [2000, 7000], riser: [23000, 21000], style, ports: M.o.ports, tfs: false, fitDetail: !M.o.dense, hollow: true,
    seg: ['IFCPIPESEGMENT', 'RIGIDSEGMENT'], segType: 'IFCPIPESEGMENTTYPE', fit: ['IFCPIPEFITTING', 'BEND'], fitType: 'IFCPIPEFITTINGTYPE',
    family: 'Pipe Types', fitFamily: 'Elbow - Generic', segPset: 'Pset_PipeSegmentTypeCommon', fitPset: 'Pset_PipeFittingTypeCommon',
    sizes, systems, terminal,
  });
  const wc = { key: 'wc', cls: ['IFCSANITARYTERMINAL', 'TOILETPAN'], typeCls: 'IFCSANITARYTERMINALTYPE', family: 'Water Closet - Flush Valve', type: 'Wall Mounted', pset: 'Pset_SanitaryTerminalTypeCommon', style: ceramic, z: 0,
    mesh: () => merge(ellipsoid(190, 270, 200, 10, 18, 380), box(-180, -330, 380, 180, -280, 800), tube([[0, -300, 800], [0, -300, 1100]], { r: 20, n: 10 })) };
  const basin = { key: 'basin', cls: ['IFCSANITARYTERMINAL', 'WASHHANDBASIN'], typeCls: 'IFCSANITARYTERMINALTYPE', family: 'Lavatory - Vanity', type: '560x430', pset: 'Pset_SanitaryTerminalTypeCommon', style: ceramic, z: 0,
    mesh: () => merge(ellipsoid(280, 215, 120, 8, 18, 800), tube([[0, 0, 0], [0, 0, 700]], { r: 60, n: 12 }), tube([[0, -180, 900], [0, -180, 1000]], { r: 12, n: 8 })) };
  pipes(copper, [{ name: 'Domestic Cold Water 1', cls: 'Domestic Cold Water', enum: 'DOMESTICCOLDWATER' }, { name: 'Domestic Hot Water 1', cls: 'Domestic Hot Water', enum: 'DOMESTICHOTWATER' }],
    [{ round: true, d: 28, label: '25 mm' }, { round: true, d: 35, label: '32 mm' }, { round: true, d: 54, label: '50 mm' }, { round: true, d: 22, label: '20 mm' }], 36, basin);
  pipes(pvc, [{ name: 'Sanitary 1', cls: 'Sanitary', enum: 'SEWAGE' }, { name: 'Vent 1', cls: 'Vent', enum: 'VENT' }],
    [{ round: true, d: 110, label: '100 mm' }, { round: true, d: 75, label: '65 mm' }, { round: true, d: 160, label: '150 mm' }], 18, wc);
  // valves on the risers (unique B-reps), and the risers themselves
  for (let k = 0; k < 24; k++) {
    const x = 22000 + (k % 6) * 200, y = 20000 + Math.floor(k / 6) * 250;
    const m = merge(tube([[-80, 0, 0], [80, 0, 0]], { r: 30, n: 14 }), ellipsoid(40, 40, 40, 6, 12, 0), tube([[0, 0, 40], [0, 0, 140]], { r: 8, n: 8 }), box(-60, -8, 140, 60, 8, 150));
    const pl = M.place(s.pl, [x, y, 1200]);
    const v = M.el('IFCVALVE', 'IFCFLOWCONTROLLER', 'ISOLATING', 'Gate Valve:50 mm', 'Valve', pl, M.shape([M.styled(M.mesh(m.verts, m.faces), copper)], 'Brep'));
    s.items.push(v);
    M.system(k % 2 ? 'Domestic Hot Water 1' : 'Domestic Cold Water 1', { cls: 'Domestic Water', enum: 'DOMESTICCOLDWATER' }).members.push(v);
    if (!M.i4) M.typed('valve', () => M.e('IFCVALVETYPE', M.g, ref(M.oh), str('Gate Valve'), '$', '$', '$', '$', '$', '$', '.ISOLATING.'), v);
    M.revit(v, s, { Size: '50 mm' }, { name: 'Pset_ValveTypeCommon', ref: '50 mm', family: 'Gate Valve' });
    const rpl = M.place(s.pl, [x, y + 120, 0]);
    const riser = M.el('IFCPIPESEGMENT', 'IFCFLOWSEGMENT', 'RIGIDSEGMENT', 'Pipe Types:Riser 50 mm', 'Pipe Types', rpl, M.shape([M.styled(M.extrude(M.hollow(27, 2), PLATE.storeyH), copper)]));
    s.items.push(riser);
    if (!M.i4) M.typed('IFCPIPESEGMENTTYPE:riser', () => M.e('IFCPIPESEGMENTTYPE', M.g, ref(M.oh), str('Riser 50 mm'), '$', '$', '$', '$', '$', '$', '.RIGIDSEGMENT.'), riser);
    M.revit(riser, s, { Size: '50 mm', Length: ['IFCLENGTHMEASURE', PLATE.storeyH] }, { name: 'Pset_PipeSegmentTypeCommon', ref: '50 mm', family: 'Pipe Types' });
  }
}

// ------------------------------------------------------------------ one file
export async function writeIFC({ discipline, mb, schema = 'IFC4', out, ports = true, seed = 7, pipes = 'extruded', fittings = 'brep', dense = false }) {
  const D = DISCIPLINES[discipline];
  if (!D) throw new Error(`unknown discipline ${discipline} (${Object.keys(DISCIPLINES).join(', ')})`);
  const stream = createWriteStream(out);
  const w = new Step(stream, schema, seed);
  const name = out.split('/').pop();
  w.raw(`ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [${schema === 'IFC4' ? 'ReferenceView_V1.2' : 'CoordinationView_V2.0'}]'),'2;1');\nFILE_NAME(${str(name)},'2026-11-20T10:00:00',('Tester'),('openCUBE Test Data'),'openCUBE big IFC generator','openCUBE big IFC generator','');\nFILE_SCHEMA(('${schema}'));\nENDSEC;\nDATA;\n`);
  const M = new Model(w, { project: 'Sample Tower', category: D.category, workset: D.workset, ports, pipes, fittings, dense });
  const R = rng(seed * 31 + discipline.length);
  const target = mb * 1024 * 1024;
  let i = 0;
  while (w.size < target - 200000 && i < 400) {
    const s = M.storey(i, i * PLATE.storeyH);
    D.storey(M, s, R, i);
    M.closeStorey(s);
    await w.flush();
    i++;
  }
  M.finish();
  w.raw('ENDSEC;\nEND-ISO-10303-21;\n');
  await w.flush(true);
  await new Promise((r) => stream.end(r));
  const products = [...w.counts].filter(([k]) => /^(IFCWALL|IFCSLAB|IFCCOLUMN|IFCBEAM|IFCFOOTING|IFCDOOR|IFCWINDOW|IFCPLATE|IFCMEMBER|IFCCURTAINWALL|IFCDUCT|IFCPIPE|IFCCABLE|IFCAIR|IFCSANITARY|IFCVALVE|IFCLIGHT|IFCOUTLET|IFCELECTRIC|IFCUNITARY|IFCFLOW|IFCENERGY|IFCFURNISHING|IFCBUILDINGELEMENTPROXY|IFCSPACE)/.test(k) && !/TYPE$/.test(k));
  return { out, bytes: w.bytes, storeys: i, lines: w.id, products: Object.fromEntries(products) };
}

// ------------------------------------------------------------------ command line
const SET = [ // a tower's set of discipline files: about 46, 120, 150 and 220 MB, plus the other disciplines
  ['plumbing', 46, 'IFC4', true], ['plumbing', 46, 'IFC2X3', false], ['structure', 120, 'IFC4', true], ['mechanical', 150, 'IFC4', true],
  ['architecture', 220, 'IFC4', true], ['facade', 60, 'IFC4', true], ['electrical', 40, 'IFC4', true],
];
if (import.meta.url === `file://${process.argv[1]}`) {
  const t0 = Date.now();
  if (args.set) {
    mkdirSync(args.set, { recursive: true });
    const scale = Number(args.scale || 1);
    for (const [discipline, mb, schema, ports] of SET) {
      const out = join(args.set, `Tower_${discipline}_${schema}${ports ? '' : '_noports'}_${Math.round(mb * scale)}MB.ifc`);
      const r = await writeIFC({ discipline, mb: mb * scale, schema, out, ports });
      console.log(`${out}: ${(r.bytes / 1048576).toFixed(1)} MB, ${r.storeys} storeys, ${r.lines} lines`, JSON.stringify(r.products));
    }
  } else {
    const discipline = args.discipline || 'plumbing';
    const schema = (args.schema || 'IFC4').toUpperCase();
    const out = args.out || `${discipline}_${schema}.ifc`;
    const r = await writeIFC({ discipline, mb: Number(args.mb || 20), schema, out, ports: args.ports !== 'no', seed: Number(args.seed || 7), pipes: args.pipes || 'extruded', fittings: args.fittings || 'brep', dense: args.dense === 'yes' });
    console.log(`${out}: ${(r.bytes / 1048576).toFixed(1)} MB, ${r.storeys} storeys, ${r.lines} lines`, JSON.stringify(r.products));
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
