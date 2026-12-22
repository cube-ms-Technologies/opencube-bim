// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP read in from IFC (ifc.import.register in src/kernel/api.js): duct, pipe and cable carrier
// segments become runs sized from their extruded section, joined where the file's fittings were;
// terminals, equipment and fixtures become the nearest component type; systems come from the
// file's groups. What each class is read from, and the type it takes, is what it says (mepClass in
// classes.js: ifc, run.ifc, ifcRead). `imp` is the importer (plugins/io-ifc-import).
import * as G from '../../src/core/geom.js';
import { v3, fx, round1, round2, round6, lowOf, highOf } from '../../src/io/ifcMath.js';
import { categories } from '../../src/kernel/api.js';
import { ensureMEP, RUN_CATS, COMP_CATS, mepDef, sectionOf, shapeOf } from './catalog.js';
import { systemAssigner } from './network.js';
import { psetName } from '../../src/plugin/io.js';
                                                     
                                                         
                                                  
                                                                             
import { entryIn } from '../../src/plugin/model.js';

/** The importer, with what this keeps on it: the system type of each group read (systemTypeOf). */
                                                                        
/** What the classes read (readers): the classes of run in each IFC class of segment, the IFC classes of fittings, the class and type of each IFC class of component, and the IFC classes to look for. */
                   
                              
                    
                             
                 
 
/** What a product of an IFC class of component becomes: a component of a class, of the type it gives from the predefined type, the words of the names and the system's classification. */
                                                                                         
/** What an MEP product is (mepClass): a run of a class, a fitting joining runs of a family, or a component. */
              
                                                                       
                                                          
                                               
/** An MEP product found in the file: its id, its entity, and what it is. */
                                                    
/** A segment read: what it is, its straight piece (segGeom), and its ends P, moved to the fittings' nodes; bridge: a short run added between two fittings. */
                                                                                      
/** A segment's straight piece (segGeom). */
                                                       
/** A segment's end ('0' or '1'), as a fitting joins it. */
                                        

// The system type for a system classification, from whoever assigns systems.
const systemFor = (cls                    ) => systemAssigner.now?.ofConnector(cls) ?? null;
// The system types a class of run can take, and all of them.
const systemTypesFor = (doc     , cat        ) => systemAssigner.now?.typesFor(doc, cat) || [];
const allSystemTypes = (doc     ) => [...new Set(inOrder(RUN_CATS).flatMap((cat) => systemTypesFor(doc, cat)))];

// The classes there are, in the order of the list of classes (whichever plugin started first).
const inOrder = (cats             ) => [...cats].sort((a, b) => (categories.get(a)?.order ?? 0) - (categories.get(b)?.order ?? 0));
// What the classes read: for each IFC class of segment, the classes of run in it; the IFC classes
// of fittings; for each IFC class of component, the class it is and the type it takes; the IFC
// classes to look for, in that order.
function readers()          {
  const segs = new Map                  (), fits = new Set        (), comps = new Map                ();
  for (const cat of inOrder(RUN_CATS)) {
    const def = mepDef(cat), x = def.run?.ifc;
    if (!def.ifc || !x) continue;
    entryIn(segs, def.ifc, () => []).push(cat);
    fits.add(x.fitting);
  }
  for (const cat of inOrder(COMP_CATS)) for (const [cls, type] of Object.entries(mepDef(cat).ifcRead || {})) if (!comps.has(cls)) comps.set(cls, { cat, type });
  const scan = [...segs.keys(), ...fits, ...comps.keys()].map((c) => c.toUpperCase());
  return { segs, fits, comps, scan: [...new Set([...scan, ...GENERIC_SCAN])] };
}

// What an MEP product is: { kind: 'run' | 'fit' | 'comp', cat, fam, cls, pre }, or null. A segment
// is the class of run with its IFC class and predefined type, else the first with its IFC class;
// its fittings' IFC class joins it to them (fam). IFC2x3-style generic flow occurrences take their
// class from their type object.
function mepClass(imp          , id        , p           , R         )                 {
  let cls = imp.cls(p);
  const tobj = imp.L(imp.typeOf.get(id));
  if (GENERIC_FLOW.has(cls) && tobj) cls = imp.cls(tobj).replace(/Type$/, '');
  const pre = imp.S(p.PredefinedType) || imp.S(tobj?.PredefinedType);
  const runs = R.segs.get(cls);
  if (runs) {
    const cat = runs.find((c) => mepDef(c).run?.ifc?.pre === pre) || runs[0];
    return { kind: 'run', cat, fam: mepDef(cat).run?.ifc?.fitting ?? '', cls, pre };
  }
  if (R.fits.has(cls)) return { kind: 'fit', fam: cls, cls, pre };
  return R.comps.has(cls) ? { kind: 'comp', cls, pre } : null;
}

/** Read every MEP product in the file that nothing has read yet (done: the ids read so far). */
export function readMEP(imp          , done             ) {
  const W = imp.W;
  const R = readers();
  const found          = [];
  for (const name of R.scan) {
    for (const id of imp.ids(W[name])) {
      if (done.has(id)) continue;
      const p = imp.L(id);
      const k = p && mepClass(imp, id, p, R);
      if (k) found.push({ id, p, ...k });
    }
  }
  if (!found.length) return;
  ensureMEP(imp.doc);
  const segs = new Map         ();
  for (const f of found) {
    if (f.kind !== 'run') continue;
    const s = segGeom(imp, f.id, f.p, f.cat);
    if (s) segs.set(f.id, { ...f, ...s, P: [s.P0, s.P1]           });
    else imp.warn(`${f.cls} ${imp.S(f.p.Name) || f.id}: no straight section found; kept as generic geometry.`);
  }
  const fits = found.filter((f) => f.kind === 'fit');
  const bridges = joinAtFittings(imp, segs, fits);
  for (const s of segs.values()) if (mepRun(imp, s)) done.add(s.id);
  for (const s of bridges) mepRun(imp, s);
  for (const f of fits) done.add(f.id); // the app derives fittings at run nodes
  for (const c of found) if (c.kind === 'comp' && mepComp(imp, c, R.comps.get(c.cls))) done.add(c.id);
}

// Straight piece of a segment: { P0, P1, dir, shape: 'rect'|'round'|'poly', w (across, horizontal), h, from }.
function segGeom(imp          , id        , p           , cat        ) {
  const F = imp.placement(p.ObjectPlacement);
  for (const { item, frame } of imp.bodyItems(p, F)) {
    const ext = imp.extrusion(item, frame);
    if (!ext) continue;
    const pr = ext.prof;
    let shape        , w        , h        , c2          , ux     ;
    if (pr.kind === 'round') { shape = 'round'; w = h = pr.d; c2 = [pr.pos.o[0], pr.pos.o[1]]; ux = ext.F.x; }
    else if (pr.kind === 'rect' || pr.kind === 'hss') { shape = 'rect'; w = pr.x; h = pr.y; c2 = [pr.pos.o[0], pr.pos.o[1]]; ux = v3.norm(fx.dir(ext.F, pr.pos.x)); }
    else {
      const xs = pr.outer.map((q) => q[0]), ys = pr.outer.map((q) => q[1]);
      const x0 = lowOf(xs), x1 = highOf(xs), y0 = lowOf(ys), y1 = highOf(ys);
      shape = 'poly'; w = x1 - x0; h = y1 - y0; c2 = [(x0 + x1) / 2, (y0 + y1) / 2]; ux = ext.F.x;
    }
    const P0 = ext.toW(c2), dir = ext.dirW;
    const P1 = v3.add(P0, v3.mul(dir, ext.depth));
    if (Math.abs(dir[2]) < 0.999 && Math.abs(ux[2]) > 0.7) [w, h] = [h, w];
    if (!(w > 0.5 && h > 0.5 && ext.depth > 1)) continue;
    return { P0, P1, dir, shape, w, h, from: 'profile' };
  }
  // No extruded section: the axis (or the long side of the bounds) and the mesh extents across it.
  const mesh = imp.meshOf(id);
  if (!mesh) return null;
  const pts         = [];
  for (let i = 0; i + 2 < mesh.pos.length; i += 3) pts.push([mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]]);
  let P0              = null, P1              = null;
  for (const r of imp.reps(p, 'Axis')) {
    for (const ir of imp.list(r.Items)) {
      const cp = imp.curvePoints(imp.LR(ir));
      if (cp && cp.length >= 2) { P0 = fx.apply(F, cp[0]); P1 = fx.apply(F, cp[cp.length - 1]); break; }
    }
    if (P0) break;
  }
  if (!P0 || !P1 || dist3(P0, P1) < 1) {
    const lo = [0, 1, 2].map((k) => lowOf(pts.map((q) => q[k]))), hi = [0, 1, 2].map((k) => highOf(pts.map((q) => q[k])));
    const ext = hi.map((v, k) => v - lo[k]);
    const k = ext.indexOf(highOf(ext));
    const c = lo.map((v, i) => (v + hi[i]) / 2);
    P0 = [...c]; P1 = [...c];
    P0[k] = lo[k]; P1[k] = hi[k];
  }
  const dir = v3.norm(v3.sub(P1, P0));
  const u = Math.abs(dir[2]) > 0.999 ? [1, 0, 0] : v3.norm([-dir[1], dir[0], 0]);
  const v = v3.cross(dir, u);
  const span = (ax      ) => { const s = pts.map((q) => v3.dot(q, ax)); return highOf(s) - lowOf(s); };
  const shape = ({ round: 'round', channel: 'poly' }                               )[shapeOf(sectionOf(cat), {})] || 'rect';
  const w = span(u), h = span(v);
  if (!(w > 0.5 && h > 0.5)) return null;
  return { P0, P1, dir, shape, w, h, from: 'mesh' };
}

// Runs that met at a fitting are extended to the fitting's node: its placement origin when that
// lies on every connected run's line (as the app writes them), else the point nearest all
// the lines (the mid point for collinear runs). Connections come from ports, or from the
// segment ends that meet an end face of the fitting when the file has no ports. Fittings
// connected straight to each other get a short run between their nodes. Returns those runs.
function joinAtFittings(imp          , segs              , fits                                   ) {
  const fitById = new Map                                     (fits.map((f) => [f.id, f]));
  const ends = new Map                         (); // fitting id -> Map(`${segId}:${end}` -> { s, end })
  const add = (fid    , s     , end        ) => { entryIn(ends, fid, () => new Map()).set(`${s.id}:${end}`, { s, end }); };
  const nearestEnd = (s     , q     ) => (dist3(s.P[0], q) <= dist3(s.P[1], q) ? 0 : 1);
  const portAt = (pid    ) => { const port = imp.L(pid); return port?.ObjectPlacement ? imp.placement(port.ObjectPlacement).o : null; };
  const links = new Map                            (); // fitting-to-fitting: `${fa}|${fb}` -> { fa, fb }
  for (const [pa, pb] of imp.portLinks) {
    const oa = imp.portOwner.get(pa), ob = imp.portOwner.get(pb);
    if (oa != null && ob != null && fitById.has(oa) && fitById.has(ob) && oa !== ob) {
      const [fa, fb] = oa < ob ? [oa, ob] : [ob, oa];
      links.set(`${fa}|${fb}`, { fa, fb });
      continue;
    }
    for (const [fo, sp, so] of [[oa, pb, ob], [ob, pa, oa]]) {
      const sg = segs.get(so);
      if (!fitById.has(fo) || !sg) continue;
      const q = portAt(sp);
      if (q) add(fo, sg, nearestEnd(sg, q));
    }
  }
  const linked = new Set([...links.values()].flatMap((l) => [l.fa, l.fb]));
  const meshPts = new Map                ();
  const pointsOf = (fid        ) => {
    const had = meshPts.get(fid);
    if (had) return had;
    const mesh = imp.meshOf(fid);
    const pts         = [];
    if (mesh) for (let i = 0; i + 2 < mesh.pos.length; i += 3) pts.push([mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]]);
    meshPts.set(fid, pts);
    return pts;
  };
  // Segment ends in a grid of cells, so a fitting looks only at the ends near it: a plumbing file with
  // tens of thousands of fittings and pipes and no ports took minutes comparing every fitting with every
  // pipe. Candidates keep the order of the runs, as before.
  const CELL = 1000;
  const cell = (v        ) => Math.floor(v / CELL);
  const order = new Map            ([...segs.keys()].map((id, i) => [id, i]));
  let grid                               = null;
  const endsNear = (b0          , b1          ) => {
    if (!grid) {
      const made = new Map                  ();
      for (const s of segs.values()) s.P.forEach((q, end) => { const k = `${cell(q[0])},${cell(q[1])},${cell(q[2])}`; entryIn(made, k, () => []).push({ s, end }); });
      grid = made;
    }
    const out           = [];
    const [i0, j0, k0] = b0.map((v) => cell(v - 2)), [i1, j1, k1] = b1.map((v) => cell(v + 2));
    if (!G.walkable(i0, i1, j0, j1, k0, k1) || (i1 - i0 + 1) * (j1 - j0 + 1) * (k1 - k0 + 1) > 4096) {
      for (const s of segs.values()) s.P.forEach((_q, end) => { out.push({ s, end }); });
      return out;
    }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) for (const e of grid.get(`${i},${j},${k}`) || []) out.push(e);
    return out.sort((a, b) => (order.get(a.s.id) ?? 0) - (order.get(b.s.id) ?? 0) || a.end - b.end);
  };
  for (const f of fits) {
    if (ends.has(f.id) || linked.has(f.id)) continue;
    const pts = pointsOf(f.id);
    if (!pts.length) continue;
    const lo = [0, 1, 2].map((k) => lowOf(pts.map((q) => q[k]))), hi = [0, 1, 2].map((k) => highOf(pts.map((q) => q[k])));
    const inside = (q     ) => q.every((v, k) => v >= lo[k] - 2 && v <= hi[k] + 2);
    // a segment end joins the fitting when the fitting has an end face on the segment's end plane
    const faceAt = (s     , q     ) => {
      const r = 0.75 * Math.max(s.w, s.h) + 1;
      let n = 0;
      for (const v of pts) { const d = v3.sub(v, q); if (Math.abs(v3.dot(d, s.dir)) < 0.5 && Math.hypot(...d) <= r && ++n >= 3) return true; }
      return false;
    };
    for (const { s, end } of endsNear(lo, hi)) { const q = s.P[end]; if (s.fam === f.fam && inside(q) && faceAt(s, q)) add(f.id, s, end); }
  }
  // nodes
  const nodes = new Map         ();
  const degree = new Map            ();
  for (const l of links.values()) for (const f of [l.fa, l.fb]) degree.set(f, (degree.get(f) || 0) + 1);
  let bad = 0;
  for (const fid of new Set([...ends.keys(), ...degree.keys()])) {
    const list = [...(ends.get(fid)?.values() || [])];
    if (list.length + (degree.get(fid) || 0) < 2) continue;
    const out = ({ s, end }        ) => (end === 0 ? v3.mul(s.dir, -1) : s.dir);
    const offLine = (q     , e        ) => {
      const d = v3.sub(q, e.s.P[e.end]), o = out(e);
      const along = v3.dot(d, o);
      return { along, perp: Math.hypot(...v3.sub(d, v3.mul(o, along))) };
    };
    const origin = imp.placement(imp.L(fid)?.ObjectPlacement).o;
    let node            ;
    if (list.length && list.every((e) => { const o = offLine(origin, e); return o.perp < 1 && o.along > -1; })) node = origin;
    else if (list.length >= 2) node = nearestPoint(list.map((e) => ({ p: e.s.P[e.end], d: e.s.dir })));
    else if (list.length === 1) node = v3.add(list[0].s.P[list[0].end], v3.mul(out(list[0]), Math.max(0, offLine(origin, list[0]).along)));
    else node = origin;
    const reach = 4 * Math.max(0, ...list.map((e) => Math.max(e.s.w, e.s.h))) + 300;
    if (!node || !list.every((e) => { const o = offLine(node, e); return o.along > -1 && o.along < reach && o.perp < Math.max(5, 0.05 * reach); })) { bad++; continue; }
    nodes.set(fid, node);
    for (const e of list) e.s.P[e.end] = [...node];
  }
  if (bad) imp.warn(`${bad} fitting(s) did not line up with the runs they join; those runs keep their own ends.`);
  // Short runs between fittings that were connected directly, with the section, type and
  // system of a run on either fitting (one in line with the new run first).
  const bridges        = [];
  for (const { fa, fb } of links.values()) {
    const A = nodes.get(fa), B = nodes.get(fb);
    if (!A || !B || dist3(A, B) < 2) continue;
    const dir = v3.norm(v3.sub(B, A));
    const ref = [...(ends.get(fa)?.values() || []), ...(ends.get(fb)?.values() || [])].map((e) => e.s)
      .sort((x, y) => Math.abs(v3.dot(y.dir, dir)) - Math.abs(v3.dot(x.dir, dir)))[0];
    if (ref) bridges.push({ ...ref, P: [A, B], dir, bridge: true });
  }
  if (bridges.length) imp.warn(`${bridges.length} short run(s) were added between fittings that were connected to each other directly.`);
  return bridges;
}

function mepRun(imp          , s     ) {
  const doc = imp.doc;
  const [P0, P1] = s.P;
  if (dist3(P0, P1) < 2) return false;
  const levelId = imp.levelFor(s.id, Math.min(P0[2], P1[2]));
  const e = imp.elev(levelId);
  const a = round2(P0), b0 = round2(P1);
  const b = G.dist(a, b0) < 0.5 ? [...a] : b0;
  const ft = imp.famType(s.id, '');
  const mat = imp.L(imp.materialOf.get(s.id)) || imp.L(imp.materialOf.get(imp.typeOf.get(s.id)));
  const text = `${ft.family} ${ft.name} ${imp.S(s.p.Name)} ${imp.S(s.p.ObjectType)} ${imp.S(mat?.Name)}`.toLowerCase();
  const named = ft.name ? doc.typesOf(s.cat).find((t) => t.family === ft.family && t.name === ft.name) : null;
  const num = (k        ) => { const v = imp.pset(s.id, psetName('MEP'), k); return typeof v === 'number' && v > 0 ? v * imp.mm : null; };
  // the type the file names, else the one the class gives for its words; the size as its section says
  const def = mepDef(s.cat), sec = sectionOf(s.cat), x = def.run?.ifc;
  if (!x) return false;
  let fields                                                        ;
  if (sec.sizes) { // sized by nominal diameter: the file's, from the words of its names, or the one whose outside diameter is nearest
    const typeId = named?.id || x.type(text, true);
    const t = doc.type(typeId);
    const dn = num('Nominal Diameter') ?? x.size?.(text) ?? sec.sizes.reduce((best, d) => (Math.abs(sec.od(d, t) - s.w) < Math.abs(sec.od(best, t) - s.w) ? d : best), sec.sizes[0]);
    fields = { typeId, d: round1(dn) };
  } else {
    // round where its class can be and the segment is (or, read from its mesh, the file gives a diameter)
    const round = typeof sec.shape === 'function' ? s.shape === 'round' || (s.from === 'mesh' && num('Diameter') != null) : sec.shape === 'round';
    const typeId = named && (shapeOf(sec, named) === 'round') === round ? named.id : x.type(text, round);
    fields = round ? { typeId, d: round1(s.w) } : { typeId, w: round1(s.w), h: round1(s.h) };
  }
  const system = def.systems ? mepSystemFor(imp, s.id, s.cat) : null;
  const service = imp.pset(s.id, psetName('MEP'), 'Service Type');
  doc.addEl({
    cat: s.cat, ...fields, levelId, a, b, offA: round1(P0[2] - e), offB: round1(P1[2] - e), ...(system ? { system } : {}),
    ...(typeof service === 'string' && service ? { service } : {}), ...(s.bridge ? {} : { mark: imp.S(s.p.Tag) || undefined, ifcGuid: imp.S(s.p.GlobalId) }),
  });
  imp.bump(s.cat);
  return true;
}

// System type of a run: from the distribution system it is grouped in (classification in
// ObjectType, system type name, keywords, predefined type), else from its own properties; one of
// the system types its class can take.
function mepSystemFor(imp          , id    , cat        ) {
  const can = systemTypesFor(imp.doc, cat);
  const ok = (tid               ) => (tid && can.some((t) => t.id === tid) ? tid : null);
  for (const g of imp.groupsOf.get(id) || []) {
    const s = imp.L(g);
    if (!s || !(imp.is(s, imp.W.IFCDISTRIBUTIONSYSTEM) || imp.is(s, imp.W.IFCSYSTEM) || imp.is(s, imp.W.IFCDISTRIBUTIONCIRCUIT))) continue;
    const t = ok(systemTypeOf(imp, g));
    if (t) return t;
  }
  const cls = imp.pset(id, psetName('MEP'), 'System Classification');
  if (typeof cls === 'string' && ok(systemFor(cls.split(',')[0].trim()))) return systemFor(cls.split(',')[0].trim());
  const nm = imp.pset(id, psetName('MEP'), 'System Type');
  return (typeof nm === 'string' && can.find((t) => t.name === nm.split(',')[0].trim())?.id) || null;
}

function systemTypeOf(imp             , gid    ) {
  const cache = imp.sysTypeCache ?? new Map                   ();
  imp.sysTypeCache = cache;
  const had = cache.get(gid);
  if (had !== undefined) return had;
  const s = imp.L(gid);
  const norm = (x         ) => String(x || '').toUpperCase().replace(/[^A-Z]/g, '');
  const types = allSystemTypes(imp.doc);
  const ot = norm(imp.S(s?.ObjectType));
  const names = [imp.S(s?.LongName), imp.S(s?.Name), imp.S(s?.Name).replace(/[\s\d-]+$/, '')].map(norm).filter(Boolean);
  let id = (ot && types.find((t) => norm(t.cls) === ot || norm(t.name) === ot)?.id) || types.find((t) => names.includes(norm(t.name)))?.id || null;
  if (!id) {
    const txt = `${imp.S(s?.Name)} ${imp.S(s?.LongName)} ${imp.S(s?.ObjectType)}`;
    id = systemFor(SYSTEM_KEYWORDS.find(([re]) => re.test(txt))?.[1] || ENUM_SYSTEM[imp.S(s?.PredefinedType)]);
  }
  cache.set(gid, id);
  return id;
}

// Terminals, fixtures and equipment -> a component of the class that reads its IFC class, of the
// type that class gives (the type with the same family and name when there is one), at the
// placement the app wrote, or centred on the geometry (bottom at its lowest point) for other files.
function mepComp(imp          , c                                  , reader                    ) {
  const { id, p } = c;
  const doc = imp.doc;
  const tobj = imp.L(imp.typeOf.get(id));
  const text = `${imp.S(p.Name)} ${imp.S(p.ObjectType)} ${imp.S(tobj?.Name)}`.toLowerCase();
  const sysCls = (imp.groupsOf.get(id) || []).filter((g) => imp.is(imp.L(g), imp.W.IFCDISTRIBUTIONSYSTEM, imp.W.IFCSYSTEM)).map((g) => doc.type(systemTypeOf(imp, g) ?? undefined)?.cls).find(Boolean) || '';
  const pick = reader && { cat: reader.cat, typeId: reader.type(c.pre, text, sysCls) };
  if (!pick?.typeId) return false;
  const ft = imp.famType(id, '');
  const named = ft.name ? doc.typesOf(pick.cat).find((t) => t.family === ft.family && t.name === ft.name) : null;
  const typeId = named?.id || pick.typeId;
  const F = imp.placement(p.ObjectPlacement);
  const rot = Math.hypot(F.x[0], F.x[1]) > 0.1 ? Math.atan2(F.x[1], F.x[0]) : 0;
  let pt = [F.o[0], F.o[1]], z0 = F.o[2];
  if (imp.pset(id, psetName('Identity'), 'ElementId') == null) {
    const mesh = imp.meshOf(id);
    if (mesh) {
      const cs = Math.cos(rot), sn = Math.sin(rot);
      let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
      z0 = Infinity;
      for (let i = 0; i + 2 < mesh.pos.length; i += 3) {
        const x = mesh.pos[i], y = mesh.pos[i + 1];
        const u = x * cs + y * sn, w = -x * sn + y * cs;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
        z0 = Math.min(z0, mesh.pos[i + 2]);
      }
      const uc = (u0 + u1) / 2, wc = (w0 + w1) / 2;
      pt = [uc * cs - wc * sn, uc * sn + wc * cs];
    }
  }
  const levelId = imp.levelFor(id, z0);
  const flow = imp.pset(id, psetName('MEP'), 'Flow');
  const load = imp.pset(id, psetName('MEP'), 'Apparent Load (VA)');
  doc.addEl({
    cat: pick.cat, typeId, levelId, p: round2(pt), rot: round6(rot), offset: round1(z0 - imp.elev(levelId)),
    ...(typeof flow === 'number' && !mepDef(pick.cat).source ? { flow: Math.round(flow * 1e6) / 1e3 } : {}),
    ...(typeof load === 'number' ? { load } : {}),
    mark: imp.S(p.Tag) || undefined, ifcGuid: imp.S(p.GlobalId),
  });
  imp.bump(pick.cat);
  return true;
}

// ------------------------------------------------------------------ MEP mapping
// IFC2x3-style generic flow occurrences, looked for after the classes' own.
const GENERIC_FLOW = new Set(['IfcFlowSegment', 'IfcFlowFitting', 'IfcFlowTerminal', 'IfcEnergyConversionDevice', 'IfcFlowController']);
const GENERIC_SCAN = [...GENERIC_FLOW].map((c) => c.toUpperCase());
// System names -> system classifications (checked in order), then IfcDistributionSystemEnum ->
// classification; whoever assigns systems gives the system type of one.
const SYSTEM_KEYWORDS                     = [
  [/exhaust/i, 'ExhaustAir'], [/return\s*air/i, 'ReturnAir'], [/outdoor|outside\s*air|fresh\s*air/i, 'OutdoorAir'], [/supply\s*air/i, 'SupplyAir'],
  [/hot\s*water|\bdhw\b/i, 'DomesticHotWater'], [/cold\s*water|\bdcw\b|potable/i, 'DomesticColdWater'], [/sanitary|soil|waste|sewage|drain/i, 'Sanitary'],
  [/\bvent\b/i, 'Vent'], [/fire|sprinkler/i, 'FireProtectionWet'],
  [/(hydronic|heating|chilled)[^,]*return|\bc?hwr\b/i, 'HydronicReturn'], [/hydronic|heating|chilled|\bc?hws\b/i, 'HydronicSupply'],
];
const ENUM_SYSTEM                          = {
  VENTILATION: 'SupplyAir', AIRCONDITIONING: 'SupplyAir', EXHAUST: 'ExhaustAir', DOMESTICCOLDWATER: 'DomesticColdWater', WATERSUPPLY: 'DomesticColdWater',
  DOMESTICHOTWATER: 'DomesticHotWater', SEWAGE: 'Sanitary', DRAINAGE: 'Sanitary', WASTEWATER: 'Sanitary', DISPOSAL: 'Sanitary', VENT: 'Vent',
  FIREPROTECTION: 'FireProtectionWet', HEATING: 'HydronicSupply', CHILLEDWATER: 'HydronicSupply', CONDENSERWATER: 'HydronicSupply',
};

// Point nearest to a set of 3D lines { p, d } (least squares), pulled weakly towards the mean
// of the points so collinear lines give their mid point.
function nearestPoint(lines                      ) {
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0], c = [0, 0, 0];
  for (const { p, d } of lines) {
    for (let i = 0; i < 3; i++) {
      c[i] += p[i] / lines.length;
      for (let j = 0; j < 3; j++) { const a = (i === j ? 1 : 0) - d[i] * d[j]; M[i][j] += a; b[i] += a * p[j]; }
    }
  }
  const lam = 1e-6 * lines.length;
  for (let i = 0; i < 3; i += 1) { M[i][i] += lam; b[i] += lam * c[i]; }
  const det = (m            ) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M);
  if (!(Math.abs(D) > 1e-18)) return null;
  return [0, 1, 2].map((k) => det(M.map((row, i) => row.map((v, j) => (j === k ? b[i] : v)))) / D);
}

const dist3 = (a     , b     ) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
