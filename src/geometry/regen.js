// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Derived geometry for every element, computed lazily and cached until a change
// invalidates it. Everything here is in millimetres, plan X/Y plus elevation Z.
import * as G from '../core/geom.js';
import * as C from '../core/clip.js';
import { noticing } from '../core/failures.js';
import { arcFromBulge, circumcenter, bulgeThrough, arcParam } from '../core/arcs.js';
import { isSettingsRecord } from '../model/doc.js';
import { regen as geometryOf, regenRules, regenMods, regenAfter, regenShared, regenGround, objectRuntime } from '../kernel/api.js';
import { hostsOf } from '../model/hosts.js';
import { foreignGeo } from '../model/foreign.js';
                                                   
                                                                                                                                   
                                                       
                                                          
import { hasEnds, hasPoint } from '../model/fields.js';
import { entryIn } from '../core/lists.js';

/** An element's geometry: what its class works out for it (regen.register), an object whose fields that class alone defines. */
// biome-ignore lint/suspicious/noExplicitAny: open by design: each class (regen.register) defines its own geometry's fields
                                             
/** A storey's enclosed areas (Regen.levelRegions). */
                                             
/** The underside or the top of a roof, slab or ceiling (Regen.surfaceAt): its height over a plan point, or null off it, and its outlines. */
                                                                           
/** A layer of a type (a wall's, a slab's, a roof's): its function, material and thickness (mm); core: part of the structure. */
                                                                                 
/** What other classes change about an element's geometry (regen.modify): by end, the fields each changes (its class says which). */
                                             
/** What a rule is given after a change (regen.addRule): the changes, the ids to work out again (it adds to them), the classes changed, and addCat(...classes) for every element of those. */
                                                                                                                                          
// What is kept of a storey's enclosed areas: the areas with the outlines and extent they came from, or what
// working them out threw; check: they are looked at again when next asked for.
                                                                                                                 
// An element whose geometry is being worked out: the enclosed areas it read (storey id -> the areas, or what they threw).
                                                          
/** The geometry of an imported or generic mesh (Regen.genericGeo). */
                                                                                                        
/** The geometry of an element placed in an enclosed region, a room or a space (Regen.regionGeo). */
                                                                                                                                                                                                  

// The follow-on rules, lowest order first (regen.addRule(fn, { order }) in src/kernel/api.js).
let ruleList                          = null;
regenRules.onChange(() => { ruleList = null; });
const rulesInOrder = ()                   => (ruleList ||= regenRules.all().sort((a, b) => a.order - b.order));

// What other classes change about an element's geometry (regen.modify): each end's changes merged.
export function modsOf(cat     , regen             , el               , raw     )                 {
  let out                 = null;
  for (const fn of regenMods.of(cat)) {
    const m                 = fn(regen, el, raw);
    if (!m) continue;
    out = out || {};
    for (const [k, v] of Object.entries(m)) out[k] = { ...(out[k] || {}), ...v };
  }
  return out;
}

// The classes whose outlines bound the enclosed areas of a storey (Regen.regionsOf).
const BOUNDING = ['wall', 'roomSep', 'column', 'acolumn'];

// The same outlines, point for point (numbers compared with Object.is).
function sameRings(a          , b          )          {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = b[i];
    if (p === q) continue;
    if (!p || !q || p.length !== q.length) return false;
    for (let j = 0; j < p.length; j++) {
      const u = p[j], v = q[j];
      if (u === v) continue;
      if (!u || !v || u.length !== v.length) return false;
      for (let k = 0; k < u.length; k++) if (!Object.is(u[k], v[k])) return false;
    }
  }
  return true;
}
const sameBox = (a                        , b                        )          => a === b || (!!a && !!b && Object.is(a.minX, b.minX) && Object.is(a.minY, b.minY) && Object.is(a.maxX, b.maxX) && Object.is(a.maxY, b.maxY));
// the extent of each of a storey's enclosed areas (levelRegions' result -> boxes), for finding the one a point is in
const extents = new WeakMap                ();

/** The thickest a layer of a wall, floor or roof is taken to be (mm). */
export const MOST_LAYER = 10000;
/** A layer's thickness, as a number from 0 to MOST_LAYER; `or` where it is not a finite number. */
export const layerThk = (v         , or = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, 0), MOST_LAYER) : or);
/**
 * The layers of a wall, floor or roof type as the geometry takes them, each from 0 to MOST_LAYER thick
 * (a file can say any thickness, and a layer of -1e300 mm made the rooms beside its wall work for ever);
 * one layer of the type's thickness, else `fallback`, where it has none.
 */
export function typeLayers(t                               , fallback = 150)          {
  if (!t?.layers?.length) return [{ fn: 'structure', mat: 'm-default', thk: layerThk(t?.thk) || fallback, core: true }];
  return t.layers.every((l) => layerThk(l?.thk, NaN) === l?.thk) ? t.layers : t.layers.map((l) => ({ ...l, thk: layerThk(l?.thk) }));
}

export class Regen {
  /** What a class works out from an element's record alone, by element id. */
                                 
  /** The geometry worked out, by element id (null where there is none). */
                                         
  /** The next revision number. */
                          
  /** The project, once it has one (the app's own is made before a project is open: Shell.attachDoc gives it one). */
                               
  /** The project: an error before it has one. */
  get doc()      { if (!this.attached) throw new Error('The geometry has no project yet'); return this.attached; }
  set doc(d     ) { this.attached = d; }
  /** The elements hosted by each host, by its id; null until next asked for. */
                                                       
  /** The elements whose geometry is being worked out, innermost last. */
                             
  /** The enclosed areas each element's geometry read, by element id. */
                                                         
  /** Each element's revision, by id. */
                                   
  /** Each storey's enclosed areas, by storey id. */
                                              
  /** What is worked out once for many elements (regen.share), by name: its shape is its sharer's. */
                                            
  /** The elements whose geometry could not be worked out, or only in part, and why, by id (Model Checks lists them). */
                                        
  /** Told of an element the first time its geometry fails (the shell says so); kept when another Regen's work is taken over. */
                                                                
  constructor(doc            ) {
    this.attached = doc;
    this.cache = new Map();
    this.base = new Map(); // what a class works out from an element's record alone (a wall's base): kept until the record changes
    this.rev = new Map();
    this.counter = 1;
    this.roomCache = new Map(); // storey id -> { data, obstacles, check }: its enclosed areas (levelRegions)
    this.regionReads = new Map(); // element id -> Map(storey id -> data): the enclosed areas its geometry read
    this.reading = []; // the elements whose geometry is being worked out, innermost last: { regions }
    this.hostIdx = null;
    this.sharedCache = new Map();
    this.failures = new Map();
    this.onFailure = null;
  }

  reset()       {
    this.cache.clear(); this.base.clear(); this.roomCache.clear(); this.regionReads.clear(); this.hostIdx = null; this.sharedCache.clear(); this.failures.clear();
    this.rev.clear(); // (the ids of a project closed go; the counter goes on, so no revision is given twice)
    for (const id of this.doc.c.elements.keys()) this.bump(id);
  }

  /** Take over what another Regen worked out for its project (a project opened in steps: its
   *  geometry was worked out before it was shown). */
  adopt(other      )       {
    const told = this.onFailure;
    for (const k of Object.keys(other)                  ) this[k] = other[k];
    this.onFailure = told;
    if (told) for (const [id, why] of this.failures) told(id, why); // (what failed while it opened)
  }

  /** An element's geometry failed, or part of it: kept for Model Checks, and said the first time. */
  failed(id        , why         , what = 'regen failed')       {
    console.warn(what, id, why);
    const msg = why instanceof Error ? why.message : String(why);
    const first = !this.failures.has(id);
    this.failures.set(id, msg);
    if (first) this.onFailure?.(id, msg);
  }

  /** fn's result, or null where it failed; what failed in it, as a whole or in part (partFailed), is the element's failure
   *  (as failed: what, such as "its 3D parts", names what could not be made). */
  attempt   (id        , what        , fn         )           {
    const told           = [];
    let out           = null;
    try { out = noticing(told, fn); } catch (err) { told.push(`${what} could not be made (${err instanceof Error ? err.message : String(err)})`); }
    if (told.length) this.failed(id, [...new Set(told)].join('; '), what);
    return out;
  }

  bump(id        )       { this.rev.set(id, this.counter++); }
  revOf(id        )         { return this.rev.get(id) || 0; }

  invalidate(changes          )       {
    const ids = new Set        ();
    const cats = new Set     ();
    const written = new Set        ();
    let full = false;
    for (const ch of changes) {
      if (ch.coll === 'types' || ch.coll === 'materials' || ch.coll === 'families' || (ch.coll === 'meta' && isSettingsRecord(ch.id))) { full = true; break; }
      if (ch.coll !== 'elements') continue;
      ids.add(ch.id);
      written.add(ch.id);
      for (const e of [ch.before, ch.after]                                 ) {
        if (!e) continue;
        cats.add(e.cat);
        if (e.cat === 'level') full = true;
        if (!e.viewId) for (const h of hostsOf(e)) ids.add(h); // (an annotation changes nothing of its element)
      }
    }
    if (full) { this.reset(); return; }
    this.hostIdx = null;
    const addCat = (...cs       ) => { for (const e of this.doc.elements()) if (cs.includes(e.cat)) ids.add(e.id); };
    // what else follows from the change is for the classes to say (regen.addRule in src/kernel/api.js)
    const ctx              = { doc: this.doc, regen: this, changes, ids, cats, addCat };
    for (const rule of rulesInOrder()) rule.run(ctx                            );
    // what bounds the enclosed areas of the storeys: they are looked at again when next asked for (levelRegions)
    if (this.roomCache.size && (BOUNDING.some((c) => cats.has(c)) || [...ids].some((id) => BOUNDING.includes(this.doc.el(id)?.cat       )))) {
      for (const kept of this.roomCache.values()) kept.check = true;
    }
    for (const id of ids) this.forget(id, written.has(id));
  }

  // Drops what is kept of an element's geometry (and of its record, where that was written).
  forget(id        , written = true)       {
    this.cache.delete(id);
    if (written) this.base.delete(id);
    this.regionReads.delete(id);
    this.bump(id);
  }

  /** An element's geometry (null where there is none): of the class the caller says it reads (G), else as Geo. */
                                                 
  get(id        )             {
    const kept = this.cache.get(id);
    if (kept !== undefined || this.cache.has(id)) {
      // (kept while the enclosed areas its geometry read are the same)
      const reads = this.regionReads.get(id);
      if (!reads || this.sameRegions(reads)) return kept              ;
      this.forget(id, false);
    }
    const el = this.doc.el(id);
    if (!el) return null;
    let g             = null;
    const frame          = { regions: null };
    this.reading.push(frame);
    const told           = []; // (what a helper left out of it: src/core/failures.js)
    try {
      this.failures.delete(id);
      g = noticing(told, () => {
        let out             = null;
        try { out = this.compute(el); } catch (err) { this.failed(id, err); }
        if (out) out.rev = this.revOf(id);
        if (out) for (const more of regenAfter.all()) { try { more(this               , el, out); } catch (err) { this.failed(id, err, 'what is added to the geometry failed'); } } // regen.after
        return out;
      });
    } finally { this.reading.pop(); }
    if (told.length && !this.failures.has(id)) this.failed(id, [...new Set(told)].join('; '), 'part of the geometry failed');
    if (frame.regions) this.regionReads.set(id, frame.regions);
    this.cache.set(id, g);
    return g;
  }

  // The geometry of an element comes from whatever its class registered
  // (regen.register(cat, { geometry(regen, el) }) in src/kernel/api.js).
  compute(el               )      {
    const h = geometryOf.get(el.cat);
    // (a class that is not registered: its plugin is not loaded. Its geometry is the shape saved for it, where one was)
    return h ? h.geometry(this               , el) : foreignGeo(this.doc, el) || { z0: 0, z1: 0 };
  }

  elev(levelId                    )         { return this.doc.elev(levelId); }

  // ---------------------------------------------------------------- what is hosted
  // (A wall's own geometry is its plugin's: plugins/arch-walls/geom.js. The wall maths others
  // work from is at the end of this file.)
  hostedOf(hostId        )                  {
    if (!this.hostIdx) {
      this.hostIdx = new Map();
      for (const e of this.doc.elements()) {
        if (e.hostId == null) continue;
        for (const h of hostsOf(e)) {
          entryIn(this.hostIdx, h, () => []).push(e);
        }
      }
    }
    return this.hostIdx.get(hostId) || [];
  }

  openingSize(el               )                           {
    const t = this.doc.type(el.typeId);
    if (el.cat === 'opening') return { w: el.w || 900, h: el.h || 2100 };
    return { w: el.w || t?.w || 900, h: el.h || t?.h || 2100 };
  }

  /**
   * The underside ('under') or top ('over') of a roof, slab or ceiling: { z(p) -> z or null where
   * the plan point p is not under or over it, loops: its outlines (where heights step) }.
   */
  surfaceAt(id        , side                  )                 {
    const el = this.doc.el(id);
    const g = el && this.get(id);
    if (!g) return null;
    if (el.cat === 'roof' && g.faces) {
      return { z: side === 'under' ? g.bottomAt : g.topAt, loops: g.faces.flatMap((f                     ) => f.shapes.flatMap((s) => [s.outer, ...(s.holes || [])])) };
    }
    if ((el.cat === 'floor' || el.cat === 'ceiling') && g.shapes) {
      const on = (p      ) => g.shapes.some((s       ) => G.pointInShape(p, s)) || g.shapes.some((s       ) => G.polyDistance(p, s.outer) < 5);
      const zAt = side === 'under' ? (p      ) => g.bottomAt?.(p) ?? g.z0 : (p      ) => g.topAt?.(p) ?? g.z1;
      const loops           = g.shapes.flatMap((s       ) => [s.outer, ...(s.holes || [])]);
      // a shaped top bends along its triangles' edges: a wall connected to it steps there too
      if (g.shape) for (const t of g.shape.tin.tris) loops.push(t.map((i        ) => g.shape.tin.pts[i]));
      return { z: (p) => (on(p) ? zAt(p) : null), loops };
    }
    return null;
  }

  // ---------------------------------------------------------------- the layers of a type
  // (The geometry of slabs, ceilings and shafts is their plugin's, plugins/arch-slabs/geom.js, and a
  // roof's is plugins/arch-roofs/geom.js: both ask for the layers of their type here.)
  layersOf(t                               , fallback = 150)          { return typeLayers(t, fallback); }

  // ---------------------------------------------------------------- objects
  // The geometry of an object's definition for one type and element (doors, windows and placed objects).
  familyOf(t                               , el                      )             {
    if (!t?.familyId) return null;
    const fam = this.doc.family(t.familyId);
    if (!fam) return null;
    const runtime = objectRuntime(); // (what turns a definition into geometry: objects.runtime in src/kernel/api.js)
    if (!runtime) return null;
    try { return runtime.geometry(this.doc             , t, el, fam); } catch (err) {
      if (el) this.failed(el.id, err, 'family geometry failed'); else console.warn('family geometry failed', t.familyId, err);
      return null;
    }
  }

  // ---------------------------------------------------------------- imported / generic geometry
  // el.mesh.pos: triangle soup in model millimetres; el.place = { t: [x, y, z], r: radians about Z }.
  genericGeo(el               )                 {
    const src = el.mesh?.pos || [];
    const r = el.place?.r || 0, t = el.place?.t || [0, 0, 0];
    const c = Math.cos(r), s = Math.sin(r);
    // where it was imported (no move or turn since), the element's own triangles serve as they
    // are: no second copy of every imported mesh (they are never changed in place)
    const same = !r && !t[0] && !t[1] && !t[2];
    // (MeshGeo's pos: the element's own triangles where it has not moved, a Float32Array as imported)
    const pos = (same ? src : new Array(src.length))            ;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < src.length; i += 3) {
      const x = src[i] * c - src[i + 1] * s + t[0], y = src[i] * s + src[i + 1] * c + t[1], z = src[i + 2] + t[2];
      if (!same) { pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; }
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    if (!pos.length) return null;
    const g          = { pos, mat: el.mat || 'm-default', z0: minZ, z1: maxZ, bbox: { minX, minY, maxX, maxY } };
    g.sig = `${el.id}|${src.length}|${sig([t, r, el.mat])}`;
    return g;
  }

  // ---------------------------------------------------------------- ground
  // Finished ground level at (x, y), graded, or null where there is none: from whatever says where the
  // ground is (regen.ground in src/kernel/api.js; terrain does).
  groundZ(x        , y        )                {
    for (const g of regenGround.all()) { const z = g.at?.(this               , x, y); if (z != null) return z; }
    return null;
  }

  // Existing ground (before grading): what roads that follow the terrain sample.
  existingZ(x        , y        )                {
    for (const g of regenGround.all()) { const z = g.existing?.(this               , x, y); if (z != null) return z; }
    return null;
  }

  // ---------------------------------------------------------------- shared
  // Something worked out once for many elements (regen.share in src/kernel/api.js): built when first
  // asked for, kept until it is dropped or the whole model is worked out again.
  shared(name        )          {
    if (!this.sharedCache.has(name)) {
      const build = regenShared.get(name);
      if (!build) return null;
      this.sharedCache.set(name, build(this               ));
    }
    return this.sharedCache.get(name);
  }

  drop(name        )       { this.sharedCache.delete(name); }

  // ---------------------------------------------------------------- enclosed regions
  // The areas of a storey enclosed by walls, room boundary lines and columns that bound rooms:
  // what a room or a space takes its outline from, and what Pick Room outlines. An element whose
  // geometry reads them is kept while they come out the same, and worked out again when they do not.
  levelRegions(levelId        )          {
    const at = this.reading[this.reading.length - 1];
    let data         ;
    try { data = this.regionsOf(levelId); } catch (err) { if (at) { at.regions ||= new Map(); at.regions.set(levelId, err); } throw err; }
    if (at) { at.regions ||= new Map(); at.regions.set(levelId, data); }
    return data;
  }

  // (areas that cannot be worked out, from odd values in a record, count by what that threw: an element
  // that read them is worked out again once they can be)
  sameRegions(reads                      )          {
    for (const [levelId, read] of reads) {
      let now         ;
      try { now = this.regionsOf(levelId); } catch (err) { now = err; }
      if (now !== read) return false;
    }
    return true;
  }

  // A storey's enclosed areas are worked out from the outlines of what bounds them, in the document's
  // order; after a change to any of that they are kept where those outlines are the same as before.
  regionsOf(levelId        )          {
    const kept = this.roomCache.get(levelId);
    if (kept && !kept.check) { if (kept.failed) throw kept.failed; if (kept.data) return kept.data; }
    try { return this.enclosedAreas(levelId, kept?.failed ? null : kept); } catch (err) { this.roomCache.set(levelId, { failed: err, check: false }); throw err; }
  }

  enclosedAreas(levelId        , kept                                )          {
    const lv = this.elev(levelId);
    const probe = lv + 1200;
    const obstacles           = [];
    // their extent (as G.bbox gives it), in which a boundary line counts by its ends
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const extend = (pts        ) => {
      for (const p of pts) {
        if (p[0] < minX) minX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] > maxY) maxY = p[1];
      }
    };
    for (const e of this.doc.elements()) {
      if (e.cat === 'wall' && e.roomBounding !== false) {
        const g = this.get(e.id);
        if (!g || g.z0 > probe || g.z1 < lv + 100) continue;
        obstacles.push(g.poly); extend(g.poly);
      } else if (e.cat === 'roomSep' && e.levelId === levelId) {
        if (hasEnds(e)) { obstacles.push(G.segRect(e.a, e.b, 1, 1)); extend([e.a, e.b]); }
      } else if ((e.cat === 'column' && e.roomBounding === true) || (e.cat === 'acolumn' && e.roomBounding !== false)) {
        const g = this.get(e.id);
        if (!g || g.z0 > probe || g.z1 < lv + 100) continue;
        obstacles.push(g.outer); extend(g.outer);
      }
    }
    // (the areas come from the outlines and their extent alone)
    const bb = obstacles.length ? { minX, minY, maxX, maxY } : null;
    if (kept?.obstacles && kept.data && sameRings(kept.obstacles, obstacles) && sameBox(kept.bb, bb)) { kept.check = false; return kept.data; }
    let regions          = [];
    if (bb) {
      const big = G.rectPoly([bb.minX - 10000, bb.minY - 10000], [bb.maxX + 10000, bb.maxY + 10000]);
      // Where a wall ends against another's face: its corners are made points of that face (sharePoints),
      // so the union does not leave a hair between them; and the regions are asked to be strictly simple,
      // as Clipper could return the rooms on both sides as one polygon touching itself along that end.
      // (Only the difference: asked of the union of many walls, it takes three times as long.)
      const solid = C.union(C.sharePoints(obstacles));
      regions = C.boolean('difference', [big], solid, 'nonzero', true).filter((r       ) => !(Math.abs(G.bbox(r.outer).minX - (bb.minX - 10000)) < 1));
    }
    const data          = { regions };
    this.roomCache.set(levelId, { data, obstacles, bb, check: false });
    return data;
  }

  // The geometry of an element placed in an enclosed region (a room, a space): the region its point
  // is in, from its storey up to its upper limit.
  regionGeo(rm               )            {
    const lv = this.elev(rm.levelId);
    const above = this.doc.levelAbove(rm.levelId);
    const up = rm.upperLevel ? this.elev(rm.upperLevel) + (rm.limitOffset || 0) : lv + (rm.limitOffset ?? (above ? above.elevation - lv : 3000));
    const data = this.levelRegions(rm.levelId ?? ''); // (no storey: no areas)
    // the first area its point is in, looked for among those whose extent holds the point (no other can); one
    // from a damaged file, without its point, is in none, and stands at the origin
    const { regions } = data, inNone = !hasPoint(rm), p       = hasPoint(rm) ? rm.p : [0, 0];
    let boxes = extents.get(data);
    if (!boxes) { boxes = regions.map((r) => G.bbox(r.outer)); extents.set(data, boxes); }
    let shape               = null;
    for (let i = 0; i < regions.length && !inNone; i++) {
      const b = boxes[i];
      if (p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minY && p[1] <= b.maxY && G.pointInShape(p, regions[i])) { shape = regions[i]; break; }
    }
    const area = shape ? C.shapeArea(shape) : 0;
    const g            = {
      shape, enclosed: !!shape, area, perimeter: shape ? G.polyPerimeter(shape.outer) + shape.holes.reduce((s, h) => s + G.polyPerimeter(h), 0) : 0,
      z0: lv, z1: Math.max(up, lv + 1), height: up - lv, p,
    };
    g.volume = area * g.height;
    g.bbox = shape ? G.bbox(shape.outer) : G.bbox([p]);
    g.sig = sig([shape, lv, up]);
    return g;
  }

  // ---------------------------------------------------------------- whole model
  modelBBox()       {
    let bb             = null;
    let z0 = Infinity, z1 = -Infinity;
    for (const e of this.doc.elements()) {
      if (e.cat === 'level' || e.cat === 'room' || e.cat === 'roomSep' || e.viewId) continue;
      if (e.cat === 'grid' || e.cat === 'refplane') { if (hasEnds(e)) bb = G.bboxUnion(bb, G.bbox([e.a, e.b])); continue; }
      const g = this.get(e.id);
      if (g?.bbox) bb = G.bboxUnion(bb, g.bbox);
      if (g && Number.isFinite(g.z0)) { z0 = Math.min(z0, g.z0); z1 = Math.max(z1, g.z1); }
    }
    const lv = this.doc.levels();
    if (lv.length) { z0 = Math.min(z0, lv[0].elevation); z1 = Math.max(z1, lv[lv.length - 1].elevation); }
    if (!bb) bb = { minX: 0, minY: 0, maxX: 20000, maxY: 15000 };
    if (!Number.isFinite(z0)) { z0 = 0; z1 = 3000; }
    return { ...bb, minZ: z0, maxZ: z1 };
  }
}

/**
 * An arc of a location line (arcFromBulge): centre c, radius R, start angle a0 and sweep (radians, positive
 * counter-clockwise); sigma: 1 where an offset to the left makes the radius larger, -1 where it makes it smaller.
 */
                                                                                     
/** A wall's arc, with the radii of its centre line (rc) and of its left and right faces (rL, rR). */
                                                                           
/** How a wall's faces lean (plugins/arch-walls): how far the exterior (kE) and interior (kI) faces move in per mm of height above zr. */
                                                                
/**
 * A wall's base (wallBase in plugins/arch-walls) as the wall helpers here read it: its location line a->b
 * (unit direction d, left normal n; L, its length along the centre line), its thickness T and layers (the
 * core from depth coreA to coreB, from the exterior face), s (-1 when flipped), the offsets of its exterior
 * and interior faces, its left and right faces and its centre line from the location line, its arc where it
 * is curved and its lean where its faces lean. A wall's geometry has these and more of its class's own.
 */
                                       
                                                                      
                                                                                  
                                                                                             
 
/** A wall's end corners: left and right at its start (Ls, Rs) and its end (Le, Re), and the point an end runs through where three or more walls meet there (Hs, He). */
                                                                                             
/** Where a wall's faces (xE, xI) and core (cA, cB) are at a height, as depths from its exterior face at the height where it has the type's width (taperSection). */
                                                                              
/** A wall whose faces lean, at its bottom or its top: the height, the corners there and the depths there. */
                                                                                
/** A wall's geometry as the wall helpers read it: its base and corners, its plan, and the rest its class works out. */
                                                        
                                                          
               
                          
                                               
                    
                                                  
                                                          
                                                                                 
                    
 
/** A band of a wall's plan: a layer between depths o0 and o1 in the type's layers (r0, r1 from the section's exterior face), and its outline. */
                                                                                                                                     
/** One end of a wall in a section (wallEndCut): the point at a depth, whether that point is a corner of a band, the point it runs through, and its points from left to right. */
                                                                                                                      
/** Where a wall's location line is: its centre, its core's centre, or a face of its finish or of its core. */
                                                                                                 

// Point and frame on a wall's centre line at distance u from its start (for inserts, IFC openings).
// Returns { p, d (tangent), n (left normal) }.
export function wallFrame(g          , u        )                                {
  if (g.arc) {
    const A = g.arc;
    const ang = A.a0 + (A.sweep >= 0 ? 1 : -1) * (u / A.rc);
    const radial = [Math.cos(ang), Math.sin(ang)];
    const p = G.add(A.c, G.mul(radial, A.rc));
    const d = A.sweep >= 0 ? G.perp(radial) : G.mul(G.perp(radial), -1);
    return { p, d, n: G.perp(d) };
  }
  const c0 = G.add(g.a, G.mul(g.n, g.cOff));
  return { p: G.add(c0, G.mul(g.d, u)), d: g.d, n: g.n };
}

// ---------------------------------------------------------------- tapered and slanted walls
// A wall's Cross-Section: 'vertical' (the default); 'slanted', both faces leaning by `slant`
// (positive tops lean toward the exterior), so the thickness stays the type's; or 'tapered', each
// face leaning in by its own angle (`taperExt`, `taperInt`; negative leans out) for retaining walls
// and battered faces, with the type's width at the bottom or, with `widthAt` 'top', at the top.
// As slopes: how far each face moves in (the exterior face toward the interior, the interior face
// toward the exterior) per mm of height above `zr`, where the wall has the type's width.
export const WALL_SECTIONS                     = [['vertical', 'Vertical'], ['slanted', 'Slanted'], ['tapered', 'Tapered']];

/** The height of a profile [[u, z], ...] (u rising) at u, by straight lines between its points. */
export function interpProfile(prof        , u        )         {
  if (!prof.length) return 0;
  if (u <= prof[0][0]) return prof[0][1];
  for (let i = 1; i < prof.length; i++) {
    const [u0, z0] = prof[i - 1], [u1, z1] = prof[i];
    if (u <= u1) return u1 - u0 < 1e-9 ? z1 : z0 + ((z1 - z0) * (u - u0)) / (u1 - u0);
  }
  return prof[prof.length - 1][1];
}

// Where a wall's faces and core are at height z, as depths from the exterior face at `zr`.
export function taperSection(B          , z        )             {
  const ln = B.lean;
  if (!ln) return { xE: 0, xI: B.T, cA: B.coreA, cB: B.coreB };
  const h = z - ln.zr;
  const xE = ln.kE * h, xI = B.T - ln.kI * h;
  return { xE, xI, cA: xE + B.coreA, cB: xI - (B.T - B.coreB) };
}

// Depth of the layer boundary at o (a depth in the type's layers) in a section: finishes keep
// their thickness and the core takes up the change; when the core would vanish, every layer scales.
export function taperDepth(B          , sec            , o        )         {
  if (!B.lean) return o;
  const core = sec.cB - sec.cA;
  if (core < 1) return sec.xE + (o / B.T) * (sec.xI - sec.xE);
  if (o <= B.coreA) return sec.xE + o;
  if (o >= B.coreB) return sec.xI - (B.T - o);
  return sec.cA + ((o - B.coreA) / (B.coreB - B.coreA || 1)) * core;
}

// One end of a wall, 's' (its start) or 'e', between the corners in C ({ Ls, Rs, Le, Re }) in section
// `sec`. Where three or more walls meet at that end and no two of them go on as one wall, C also has
// the point the end runs through (Hs or He: arch-walls/geom.js, nodeCorners): from one corner to that
// point and on to the other, so the walls fill the middle of the node between them.
//   at(r)          the point on the end at depth r from the exterior face
//   inBand(r0, r1) whether that point is a corner of the band between depths r0 and r1
//   pts            the end's points from its left corner to its right
// The point lies on the location line, between the faces, as a rule. On a face, or past one (a leaning
// wall at a height, or ends a little apart), it belongs to the outermost band on that side; where that
// face's corner is not nearer the far end than the face's own end there, the corner is dropped, so the
// outline does not double back on itself.
const END_EPS = 1e-3; // mm
export function wallEndCut(B          , C             , sec                             = { xE: 0, xI: B.T }, end            = 's')          {
  const Tz = sec.xI - sec.xE || 1;
  const Lp = end === 's' ? C.Ls : C.Le, Rp = end === 's' ? C.Rs : C.Re, H = end === 's' ? C.Hs : C.He;
  const extIsLeft = B.s > 0;
  const E = extIsLeft ? Lp : Rp, I = extIsLeft ? Rp : Lp;
  if (!H) return { at: (r) => G.lerp(E, I, r / Tz), inBand: () => false, H: null, pts: [Lp, Rp] };
  const A = B.arc, extOff = B.extOff - B.s * sec.xE;
  // the point's depth, from its offset from the location line
  const rH = B.s * (extOff - (A ? A.sigma * (G.dist(H, A.c) - A.R) : G.dot(G.sub(H, B.a), B.n)));
  // how far along the wall from this end, to compare two points
  const u = (p      ) => (end === 's' ? 1 : -1) * (A ? arcParam(A, p) * A.rc : G.dot(G.sub(p, B.a), B.d));
  // 'in': between the faces; 'ext', 'int': on or past that face; 'none': where the end meets that face
  // takes the face's corner's place, and the point is not a corner of its own
  let kind                                = 'in', Ex = E, Ix = I;
  if (rH < END_EPS) {
    kind = 'ext';
    const M = rH > -END_EPS ? H : G.lerp(H, I, -rH / (Tz - rH));
    if (!(u(E) - u(M) > END_EPS)) { kind = 'none'; Ex = M; }
  } else if (rH > Tz - END_EPS) {
    kind = 'int';
    const M = rH < Tz + END_EPS ? H : G.lerp(E, H, Tz / rH);
    if (!(u(I) - u(M) > END_EPS)) { kind = 'none'; Ix = M; }
  }
  // on a curved wall the point at depth r is put on that depth's arc, where the line through it crosses
  const onArc = (P0      , P1      , t        , r        )       => {
    if (!A) return G.lerp(P0, P1, t);
    const rad = A.R + A.sigma * (extOff - B.s * r), D = G.sub(P1, P0), F = G.sub(P0, A.c);
    const a = G.dot(D, D), b = 2 * G.dot(F, D), c = G.dot(F, F) - rad * rad, disc = b * b - 4 * a * c;
    if (!(a > 1e-12) || disc < 0) return G.lerp(P0, P1, t);
    const ts = [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)].filter((x) => x > -0.01 && x < 1.01);
    return ts.length ? G.lerp(P0, P1, ts.reduce((x, y) => (Math.abs(y - t) < Math.abs(x - t) ? y : x))) : G.lerp(P0, P1, t);
  };
  const at = (r        )       => {
    if (kind === 'in') {
      if (r <= rH) return rH - r < END_EPS ? H : onArc(E, H, r / rH, r);
      return r - rH < END_EPS ? H : onArc(H, I, (r - rH) / (Tz - rH), r);
    }
    if (rH < END_EPS) return r < END_EPS ? Ex : onArc(H, I, (r - rH) / (Tz - rH), r);
    return r > Tz - END_EPS ? Ix : onArc(E, H, r / rH, r);
  };
  const inBand = (r0        , r1        ) => (kind === 'in' ? rH - r0 >= END_EPS && r1 - rH >= END_EPS : kind === 'ext' ? r0 < END_EPS : kind === 'int' ? r1 > Tz - END_EPS : false);
  const Lx = extIsLeft ? Ex : Ix, Rx = extIsLeft ? Ix : Ex;
  return { at, inBand, H, pts: kind === 'none' ? [Lx, Rx] : [Lx, H, Rx] };
}

// Plan outline and layer bands of a wall between end corners C ({ Ls, Rs, Le, Re }, and Hs, He where
// an end runs through the point three or more walls meet at: wallEndCut) in section `sec`. Each band
// keeps o0/o1 (depths in the type's layers, which the 3D faces use) and r0/r1 (depths from this
// section's exterior face).
export function planBands(B          , C             , sec            )                                        {
  const Tz = sec.xI - sec.xE || 1; // (layers that add up to nothing: no division by zero)
  const rel = (o        ) => taperDepth(B, sec, o) - sec.xE;
  const cs = wallEndCut(B, C, sec, 's'), ce = wallEndCut(B, C, sec, 'e');
  // an end's point, on the bands it is a corner of
  const hub = (cut         , r0        , r1        )         => (cut.H && cut.inBand(r0, r1) ? [cut.H] : []);
  let band                                    ;
  if (B.arc) {
    const A = B.arc;
    const extOff = B.extOff - B.s * sec.xE;
    const rAt = (r        ) => A.R + A.sigma * (extOff - B.s * r);
    band = (r0, r1) => {
      const p0 = arcPoints(A, rAt(r0), cs.at(r0), ce.at(r0));
      const p1 = arcPoints(A, rAt(r1), cs.at(r1), ce.at(r1));
      return [...p0, ...hub(ce, r0, r1), ...p1.reverse(), ...hub(cs, r0, r1)];
    };
  } else band = (r0, r1) => [cs.at(r0), ce.at(r0), ...hub(ce, r0, r1), ce.at(r1), cs.at(r1), ...hub(cs, r0, r1)];
  const poly = B.arc ? band(0, Tz) : [cs.pts[0], ...ce.pts, ...cs.pts.slice(1).reverse()];
  const layers              = [];
  let o = 0;
  for (const l of B.layers) {
    const r0 = rel(o), r1 = rel(o + l.thk);
    layers.push({ mat: l.mat, fn: l.fn, core: !!l.core, o0: o, o1: o + l.thk, r0, r1, poly: band(r0, r1) });
    o += l.thk;
  }
  return { poly, layers };
}

// A wall's plan at height z, in the shape of its geometry (poly, layer bands, corners, offsets,
// thickness), for plan cuts and inserts. Its layer depths count from that height's exterior face.
// Walls whose faces do not lean are the same at every height.
export function wallSection(g         , z        )          {
  if (!g?.taper) return g;
  const { bot, top } = g.taper;
  const t = (z - bot.z) / (top.z - bot.z || 1);
  const C                       = {};
  for (const k of ['Ls', 'Rs', 'Le', 'Re']         ) C[k] = G.lerp(bot[k], top[k], t);
  for (const k of ['Hs', 'He']         ) if (bot[k] && top[k]) C[k] = G.lerp(bot[k], top[k], t);
  const sec = taperSection(g, z);
  const { poly, layers } = planBands(g, C               , sec);
  const extOff = g.extOff - g.s * sec.xE, intOff = g.extOff - g.s * sec.xI;
  const leftOff = Math.max(extOff, intOff), rightOff = Math.min(extOff, intOff);
  const rel = (o        ) => taperDepth(g, sec, o) - sec.xE;
  return {
    ...g, ...C, poly, layerPolys: layers.map((l) => ({ ...l, o0: l.r0, o1: l.r1 })), T: sec.xI - sec.xE,
    extOff, intOff, leftOff, rightOff, cOff: (leftOff + rightOff) / 2, coreA: rel(g.coreA), coreB: rel(g.coreB),
    taper: null, lean: null, sectionZ: z,
  };
}

// Face offsets of a wall type (along the left normal of a->b) for a location line and flip.
export function wallOffsets(type                               , loc               = 'center', flip = false)                                                                       {
  const layers          = type?.curtain ? [{ thk: layerThk(type.curtain.mullionD), core: true }] : typeLayers(type, 200);
  const T = layers.reduce((s, l) => s + l.thk, 0);
  let coreA = 0, coreB = T;
  const ci = layers.findIndex((l) => l.core);
  if (ci >= 0) {
    let li = ci;
    while (li + 1 < layers.length && layers[li + 1].core) li++;
    coreA = layers.slice(0, ci).reduce((s, l) => s + l.thk, 0);
    coreB = layers.slice(0, li + 1).reduce((s, l) => s + l.thk, 0);
  }
  const locOff = { center: T / 2, coreCenter: (coreA + coreB) / 2, finExt: 0, finInt: T, coreExt: coreA, coreInt: coreB }[loc] ?? T / 2;
  const s = flip ? -1 : 1;
  const ext = s * locOff, int = -s * (T - locOff);
  return { T, left: Math.max(ext, int), right: Math.min(ext, int), ext, int };
}

// ---------------------------------------------------------------- wall curve helpers
// Arcs of location lines by DXF bulge (arcFromBulge, circumcenter, bulgeThrough, arcParam) are in
// src/core/arcs.js, a module of their own that a worker can load; they are offered here as before.
export { arcFromBulge, circumcenter, bulgeThrough, arcParam };

// Bulge from a centre and the start/end points, going the short way unless `ccw` says otherwise.
export function bulgeFromCenter(c             , a             , b             , ccw         )         {
  const ang = (p             ) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  let sweep = ang(b) - ang(a);
  if (ccw) { while (sweep <= 0) sweep += Math.PI * 2; } else { while (sweep >= 0) sweep -= Math.PI * 2; }
  return Math.tan(sweep / 4);
}

// Points along a concentric arc of radius r from (the radial projection of) P0 to P1, inclusive.
export function arcPoints(A     , r        , P0             , P1             )         {
  const dir = A.sweep >= 0 ? 1 : -1;
  const f0 = Math.atan2(P0[1] - A.c[1], P0[0] - A.c[0]);
  const f1 = Math.atan2(P1[1] - A.c[1], P1[0] - A.c[0]);
  let d = (f1 - f0) * dir;
  while (d < 0) d += Math.PI * 2;
  const want = Math.abs(A.sweep);
  if (Math.abs(d - Math.PI * 2 - want) < Math.abs(d - want)) d -= Math.PI * 2;
  const step = Math.max(Math.min((5 * Math.PI) / 180, 250 / Math.max(r, 1)), (0.5 * Math.PI) / 180);
  const n = Math.max(2, Math.ceil(Math.abs(d) / step));
  const out         = [];
  for (let i = 0; i <= n; i += 1) out.push(G.add(A.c, G.fromAngle(f0 + dir * (d * i) / n, r)));
  return out;
}

// Project a plan point onto a wall's centre line: { u, off (signed, + = left), dist, p }.
export function wallProject(g          , p             )                                                    {
  if (g.arc) {
    const A = g.arc;
    const ang = arcParam(A, p);
    const r = G.dist(p, A.c);
    return { u: ang * A.rc, off: A.sigma * (r - A.rc), dist: Math.abs(r - A.rc), p: G.add(A.c, G.mul(G.norm(G.sub(p, A.c)), A.rc)) };
  }
  const c0 = G.add(g.a, G.mul(g.n, g.cOff));
  const u = G.dot(G.sub(p, c0), g.d);
  const off = G.dot(G.sub(p, c0), g.n);
  return { u, off, dist: Math.abs(off), p: G.add(c0, G.mul(g.d, u)) };
}

// Plan polygon covering the wall across its thickness between u0 and u1 (gaps, highlights).
export function wallBand(g          , u0        , u1        , grow = 20)         {
  if (g.arc) {
    const A = g.arc;
    const half = g.T * 0.5 + grow;
    const fA = (uu        ) => A.a0 + (A.sweep >= 0 ? 1 : -1) * (uu / A.rc);
    const rin = Math.max(1, A.rc - half), rout = A.rc + half;
    const n = Math.min(G.MOST_STEPS, Math.max(2, Math.ceil(Math.abs(fA(u1) - fA(u0)) / ((3 * Math.PI) / 180))));
    const inner         = [], outer         = [];
    for (let i = 0; i <= n; i++) {
      const f = fA(u0 + ((u1 - u0) * i) / n);
      inner.push(G.add(A.c, G.fromAngle(f, rin)));
      outer.push(G.add(A.c, G.fromAngle(f, rout)));
    }
    return [...inner, ...outer.reverse()];
  }
  const c0 = G.add(g.a, G.mul(g.n, g.cOff));
  return G.segRect(G.add(c0, G.mul(g.d, u0)), G.add(c0, G.mul(g.d, u1)), g.T / 2 + grow);
}

// u-intervals where the wall's elevation shape covers height z (the plan cut) and the gaps left.
export function wallCover(g         , z        )                     {
  const zz = z + 0.013;
  const out                     = [];
  for (const sh of g.shape2d || []) {
    const xs           = [];
    for (const ring of [sh.outer, ...(sh.holes || [])]) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        if ((p[1] - zz) * (q[1] - zz) < 0) xs.push(p[0] + ((zz - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
      }
    }
    xs.sort((x, y) => x - y);
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  }
  out.sort((x, y) => x[0] - y[0]);
  const merged                     = [];
  for (const iv of out) {
    const last = merged[merged.length - 1];
    if (last && iv[0] <= last[1] + 0.5) last[1] = Math.max(last[1], iv[1]); else merged.push([...iv]);
  }
  return merged;
}

export function wallGaps(g         , z        )                     {
  const cover = wallCover(g, z);
  const gaps                     = [];
  let cur = -1000;
  for (const [a, b] of cover) { if (a > cur + 0.5) gaps.push([cur, a]); cur = Math.max(cur, b); }
  if (cur < g.L + 1000) gaps.push([cur, g.L + 1000]);
  // (within a metre of the wall's ends: an outline that reaches far past them leaves no gap out there)
  return gaps.filter(([a, b]) => b > 0.5 && a < g.L - 0.5).map(([a, b]) => [Math.max(a, -1000), Math.min(b, g.L + 1000)]);
}

export function sig(v         )         {
  return JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 10) / 10 : x));
}
