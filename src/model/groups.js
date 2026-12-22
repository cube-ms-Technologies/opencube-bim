// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Groups (IfcGroup): several elements worked with as one, and kept the same in every copy.
//
// Members stay ordinary elements in doc.c.elements, so regen, plans, sections, 3D, schedules, IFC
// and links need nothing special for them. A member carries
//   groupId  the group instance it belongs to, and
//   gk       its key in the group type (the same in every instance, so instances can be matched).
// A group instance is an element { cat: 'group', typeId, levelId, p, rot, mirrored, offset }:
// no geometry of its own, just the placement of its origin (plan point, rotation, mirrored,
// origin storey offset) and the reference storey. A group type is a record in doc.c.types
// { cat: 'group', family: GROUP_FAMILY, name, def }, where def is a snapshot of one instance's
// members with that instance's placement. Copying a group copies its elements like any others
// (the copies join the copied instance); Finish in Edit Group re-snapshots the type from the
// edited instance and brings every other instance in line, member by member (by gk).
// Groups can nest: a group instance can be a member of another group.
import * as G from '../core/geom.js';
import { app } from '../ctx.js';
import { xfEl, mirrorPatch, deleteElements, raiseElements, moveElements, uniqueName, nextMark } from './ops.js';
import { arcFromBulge } from '../geometry/regen.js';
import { hostsOf, hostOf, isInsert } from './hosts.js';
import { classTrait, isForeign, pendingPatch } from './foreign.js';
                                                                                   
                                                  
                                              
                                                 
                                         
                                                  
import { hasEnds } from './fields.js';
import { entryIn } from '../core/lists.js';

/** Where a group instance places its members: its origin in plan, its rotation (radians), and whether it is mirrored. */
                                                                         
/** The map from one frame to another: fn maps the points; rot is its turn, mirror the angle of its axis where it mirrors (else null). */
                                                                           
/** A group type's definition: the members of one instance with that instance's placement (its frame, reference storey and offset). */
                                                                                                                          
/** An Edit Group session (app.groupEdit): the instance, where the undo history stood as it began, and what was in it, drawn and taken out since. */
                            
             
                 
           
                                                                                           
                        
                      
                     
                       
                                                   
                   
                           
                                  
 
/** A hit-test candidate: an element under the pointer (sub: a part of it). */
                                                        
/** A display list as groups index it: its items, and the items of each element (by id). */
                                                                                        
// A box in plan.
                                                                         

export const GROUP_FAMILY = 'Group';
// values each instance keeps for its own copy of a member
const PER_INSTANCE = ['mark', 'ifcGuid'];

const doc = ()      => app.doc;
// Storeys and grids, view-specific annotation and imported or linked files cannot go into a group:
// their classes say so (groupable: false in categories.register; where the plugin is not loaded, what
// the project saved of the class: classTrait in ./foreign.js).
export const canGroup = (e                                  )          => !!e && !e.viewId && classTrait(doc(), e.cat, 'groupable') !== false;

/** The group being edited (Edit Group), or null. */
export function editingGroup(d             = doc())                {
  const ge                               = app.groupEdit;
  return ge && ge.doc === d && d?.el(ge.id) ? ge.id : null;
}

// ---------------------------------------------------------------- structure
/** Map of group id -> ids of its direct members. */
export function childrenIndex(d = doc())                        {
  const m = new Map                  ();
  for (const e of d.elements()) {
    if (!e.groupId) continue;
    entryIn(m, e.groupId, () => []).push(e.id);
  }
  return m;
}

/** The records of ids whose elements are there (an id whose element is gone is left out). */
const records = (ids                   , d     ) => ids.map((id) => d.el(id)).filter((e) => e !== undefined);

/**
 * Every element inside a group (members, and the members of nested groups), each once. (Groups a file
 * makes each other's members, or a group its own, are each taken once and the walk ends.)
 */
export function descendants(gid        , d = doc(), idx = childrenIndex(d))           {
  const out           = [];
  const seen = new Set([gid]);
  const stack = [...(idx.get(gid) || [])];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    const k = idx.get(id);
    if (k) stack.push(...k);
  }
  return out;
}

export const groupTypes = (d = doc())               => d.typesOf('group');
export const instancesOf = (typeId                    , d = doc())                  => d.byCat('group').filter((g               ) => g.typeId === typeId);

/** True when element id lies inside group gid (at any depth). */
export function isInside(id        , gid        , d = doc())          {
  let e = d.el(id);
  for (let n = 0; e?.groupId && n < 64; n++) {
    if (e.groupId === gid) return true;
    e = d.el(e.groupId);
  }
  return false;
}

/** What a click on element id selects: the outermost group around it (below the group being
 *  edited), or the element itself. */
export function unitOf(id        , d = doc())         {
  const ge = editingGroup(d);
  let e = d.el(id), u = id;
  for (let n = 0; e?.groupId && n < 64; n++) {
    if (e.groupId === ge) break;
    const g = d.el(e.groupId);
    if (!g) break;
    u = g.id;
    e = g;
  }
  return u;
}

const isGroup = (id        , d = doc()) => d.el(id)?.cat === 'group';

/** A selection made whole: a member stands for its group (the group and all it holds), unless
 *  opts.member (Tab reached the member itself: it alone, read-only). While a group is edited only
 *  what is inside it can be selected. Group ids come first. */
export function normalizeSelection(ids          , opts                       = {})           {
  const d             = doc();
  if (!d) return ids;
  const ge = editingGroup(d);
  if (!ge && !ids.some((id) => { const e = d.el(id); return e && (e.groupId || e.cat === 'group'); })) return ids;
  let idx                               = null;
  const head           = [], tail           = [], seen = new Set        ();
  const push = (list          , id        ) => { if (!seen.has(id)) { seen.add(id); list.push(id); } };
  for (const id of ids) {
    const e = d.el(id);
    if (ge && (!e || !isInside(id, ge, d))) continue;
    if (!e) { push(tail, id); continue; }
    if (opts.member && e.groupId) { push(tail, id); continue; }
    const u = unitOf(id, d);
    if (isGroup(u, d)) {
      idx ??= childrenIndex(d);
      push(head, u);
      for (const m of descendants(u, d, idx)) push(tail, m);
    } else push(tail, id);
  }
  return [...head, ...tail];
}

/** The selected ids that are not inside another selected group: what Properties and the ribbon
 *  describe (one group rather than its walls and doors). */
export function topUnits(ids                   , d = doc())           {
  const set = new Set(ids);
  const ge = editingGroup(d);
  return ids.filter((id) => {
    let e = d.el(id);
    for (let n = 0; e?.groupId && e.groupId !== ge && n < 64; n++) {
      if (set.has(e.groupId)) return false;
      e = d.el(e.groupId);
    }
    return true;
  });
}

/** Members selected without their group (Tab): they can be looked at, not changed. */
export function lockedMembers(ids                   , d = doc())           {
  const set = new Set(ids);
  return ids.filter((id) => {
    const e = d?.el(id);
    if (!e?.groupId) return false;
    const u = unitOf(id, d);
    return u !== id && !set.has(u);
  });
}

/** Whether element id is pinned, itself or through a group around it (below the group being edited):
 *  what a pinned group holds is not moved or deleted without it, and the group is not. */
export function isPinned(id        , d = doc())          {
  const ge = editingGroup(d);
  let e = d?.el(id);
  for (let n = 0; e && n < 64; n++) {
    if (e.pinned) return true;
    if (!e.groupId || e.groupId === ge) return false;
    e = d.el(e.groupId);
  }
  return false;
}

/** The one group the selection is, or null. */
export function selectedGroup(ids                   , d = doc())                {
  const top = topUnits(ids, d).filter((id) => d.el(id));
  return top.length === 1 && isGroup(top[0], d) ? top[0] : null;
}

/** Window selection keeps a group only when all of it is inside the window. */
export function boxUnits(ids          , crossing         , d             = doc())           {
  if (crossing || !d) return ids;
  const set = new Set(ids);
  let idx                               = null;
  const whole = new Map                 ();
  return ids.filter((id) => {
    const u = unitOf(id, d);
    if (u === id || !isGroup(u, d)) return true;
    if (!whole.has(u)) {
      idx ??= childrenIndex(d);
      whole.set(u, descendants(u, d, idx).every((m) => { const e = d.el(m); return set.has(m) || !e || e.cat === 'group'; }));
    }
    return whole.get(u);
  });
}

/** Hit-test candidates with groups first: the group, then (for Tab) each member under the pointer
 *  as a read-only pick. While a group is edited only what is inside it can be picked. */
export function groupCandidates                     (cands     , d             = doc())      {
  if (!d || !cands?.length) return cands;
  const ge = editingGroup(d);
  if (!ge && !cands.some((c) => d.el(c.id)?.groupId)) return cands;
  const out      = [], seen = new Set        ();
  for (const c of cands) {
    if (ge && !isInside(c.id, ge, d)) continue;
    const u = d.el(c.id) && c.sub == null ? unitOf(c.id, d) : c.id;
    if (u !== c.id) {
      if (!seen.has(u)) { seen.add(u); out.push({ ...c, id: u, cat: 'group', sub: null, group: true }); }
      out.push({ ...c, member: true });
    } else if (!seen.has(`${c.id}|${c.sub ?? ''}`)) { seen.add(`${c.id}|${c.sub ?? ''}`); out.push(c); }
  }
  return out;
}

/** Plans and sections: a group's id draws (hovers, highlights) as all its members' items; while a
 *  group is edited everything else is halftone. */
export function indexGroups                       (dl   , d             = doc())    {
  if (!d || !dl?.byId) return dl;
  const groups = d.byCat('group');
  if (!groups.length) return dl;
  const idx = childrenIndex(d);
  const ge = editingGroup(d);
  if (ge) {
    // halftone copies of the items outside the group (a plan's items can be shared with the
    // display list it builds next: src/views/display.js), and the index made again from them
    const inside = new Set(descendants(ge, d, idx));
    dl.items = dl.items.map((it) => (it.id && !inside.has(it.id) && d.el(it.id) ? { ...it, ht: true } : it));
    dl.byId = new Map();
    for (const it of dl.items) {
      if (!it.id) continue;
      entryIn(dl.byId, it.id, () => []).push(it);
    }
  }
  for (const g of groups) {
    const items                = [];
    for (const id of descendants(g.id, d, idx)) for (const it of dl.byId.get(id) || []) items.push(it);
    if (items.length) dl.byId.set(g.id, items);
  }
  return dl;
}

/** 3D: the members of a hovered group (outlined together), or null. */
export function hoverIds(id                           , d = doc())                     {
  if (!id || !isGroup(id, d)) return null;
  return new Set(descendants(id, d));
}

/** 3D while a group is edited: everything outside it, drawn see-through. */
export function editGhostIds(d = doc())                     {
  const ge = editingGroup(d);
  if (!ge) return null;
  const inside = new Set(descendants(ge, d));
  const out = new Set        ();
  for (const e of d.elements()) if (!inside.has(e.id) && !e.viewId && e.cat !== 'level') out.add(e.id);
  return out;
}

// ---------------------------------------------------------------- extents
function elPoints(e               )                {
  if (e.a && e.b) return [e.a, e.b];
  if (e.boundary?.length) return e.boundary;
  if (e.path?.length) return e.path;
  if (e.runs?.length) return e.runs.flatMap((r) => [r.a, r.b]);
  if (e.p) return [e.p];
  return [];
}

/** Plan extents of a group's members (regenerated geometry where there is some; inserts, doors
 *  and windows, are inside their walls, and their swings are left out: insert in their class). */
export function groupBBox(gid        , d = doc(), regen                           = app.regen)              {
  let bb              = null;
  for (const id of descendants(gid, d)) {
    const e = d.el(id);
    if (!e || e.cat === 'group' || isInsert(e)) continue;
    const g = regen?.get?.(id);
    const b = g?.bbox && Number.isFinite(g.bbox.minX) ? g.bbox : (elPoints(e).length ? G.bbox(elPoints(e)) : null);
    if (b) bb = G.bboxUnion(bb, b);
  }
  return bb;
}

function membersBBox(ids                   , d     , regen                          )              {
  let bb              = null;
  for (const id of ids) {
    const e = d.el(id);
    if (!e || isInsert(e)) continue;
    if (e.cat === 'group') { const b = groupBBox(id, d, regen); if (b) bb = G.bboxUnion(bb, b); continue; }
    const g = regen?.get?.(id);
    const b = g?.bbox && Number.isFinite(g.bbox.minX) ? g.bbox : (elPoints(e).length ? G.bbox(elPoints(e)) : null);
    if (b) bb = G.bboxUnion(bb, b);
  }
  return bb;
}

const levelOfEl = (e               , d     )                => e.levelId || e.baseLevel || hostOf(d, e)?.baseLevel || hostOf(d, e)?.levelId || null;

// ---------------------------------------------------------------- placement transforms
export const frameOf = (g               )        => ({ p: g.p || [0, 0], rot: g.rot || 0, mirrored: !!g.mirrored });

// The map taking geometry placed at frame A to frame B: a rotation and translation, or (when one
// of them is mirrored and the other not) a reflection and translation.
export function frameMap(A       , B       )           {
  if (!!A.mirrored === !!B.mirrored) {
    const rot = B.rot - A.rot;
    return { fn: (q) => G.add(B.p, G.rotate(G.sub(q, A.p), rot)), rot, mirror: null };
  }
  const psi = (A.rot + B.rot) / 2;
  const axis = G.fromAngle(psi, 1000);
  return { fn: (q) => G.add(B.p, G.mirror(G.sub(q, A.p), [0, 0], axis)), rot: 0, mirror: psi };
}

function wallLength(w               )         {
  if (!hasEnds(w)) return 0;
  if (w.bulge) { const A = arcFromBulge(w.a, w.b, w.bulge); if (A) return A.R * Math.abs(A.sweep); }
  return G.dist(w.a, w.b);
}

// A member record placed through X. Elements hosted by another member follow their host (a door
// keeps its distance along its wall, flipped end for end on a mirrored wall).
function placeRecord(rec               , X          , byId                                    )                {
  const r = structuredClone(rec);
  const host = hostsOf(r).map((h        ) => byId.get(h)).find(Boolean);
  if (host) {
    if (X.mirror != null && isInsert(r) && host.cat === 'wall') { r.t = wallLength(host) - (r.t || 0); r.flipHand = !r.flipHand; }
    return r;
  }
  // a member whose plugin is not loaded: its own fields only its plugin can read, so its place is kept
  // on its record, as Move and Copy keep it (src/model/foreign.js)
  if (isForeign(r) && !r.viewId) return Object.assign(r, pendingPatch(r, X.fn));
  Object.assign(r, X.mirror != null ? mirrorPatch(r, X.fn, X.mirror) : xfEl(r, X.fn, { rot: X.rot }));
  return r;
}

// Replace every string that is a key of map, anywhere in v (host, members, ends, references...).
                                                             
function remap(v         , map                             )          {
  if (typeof v === 'string') return map.has(v) ? map.get(v) : v;
  if (Array.isArray(v)) return v.map((x) => remap(x, map));
  if (v && typeof v === 'object') { const o                          = {}; for (const k of Object.keys(v)) o[k] = remap((v                           )[k], map); return o; }
  return v;
}

// Levels of members follow the instance's reference level: a member one level above the type's
// reference level stays one level above the instance's.
function levelShift(fromId                           , toId                           , d     )                                              {
  if (!fromId || !toId || fromId === toId) return null;
  const lv = d.levels();
  const i0 = lv.findIndex((l               ) => l.id === fromId), i1 = lv.findIndex((l               ) => l.id === toId);
  if (i0 < 0 || i1 < 0) return null;
  const k = i1 - i0;
  return (id) => { const i = lv.findIndex((l               ) => l.id === id); return i >= 0 && lv[i + k] ? lv[i + k].id : undefined; };
}
function shiftLevels(r               , shift                                    , toId        , d     )       {
  const z0 = d.elev(r.baseLevel || r.levelId) + (r.baseOffset || 0); // before the base moves
  for (const key of ['levelId', 'baseLevel']         ) { const cur = r[key]; if (cur) r[key] = shift(cur) || toId; }
  if (r.topLevel) {
    const top = shift(r.topLevel);
    if (top) r.topLevel = top;
    else {
      // no level that far above: keep the height it had
      const z1 = d.elev(r.topLevel) + (r.topOffset || 0);
      r.topLevel = null;
      r.height = Math.max(100, Math.round(z1 - z0));
    }
  }
}

// gk path of an element up to (not including) the instance: members of nested groups are told
// apart by the nested group's own key.
function keyPath(e                                  , rootId        , look                                           )         {
  const parts           = [];
  for (let n = 0; e && e.id !== rootId && n < 64; n++) {
    parts.unshift(e.gk || e.id);
    e = e.groupId && e.groupId !== rootId ? look(e.groupId) : null;
  }
  return parts.join('/');
}

/** Snapshot of an instance: its members with its placement (the definition of its type). */
export function snapshot(gid        , d = doc())           {
  const g = d.el(gid);
  if (!g) throw new Error(`snapshot: there is no group ${gid}`);
  const members = records(descendants(gid, d), d).map((e) => structuredClone(e));
  return { inst: gid, p: [...(g.p || [0, 0])], rot: g.rot || 0, mirrored: !!g.mirrored, levelId: g.levelId || null, offset: g.offset || 0, members };
}

/** Make instance gid hold exactly def's members, placed at its origin, rotation, mirroring,
 *  reference level and offset. Members that match (by gk) keep their ids; others are added or
 *  deleted. Runs inside a transaction. */
export function syncInstance(gid        , def                             , d = doc())       {
  const inst = d.el(gid);
  if (!inst || !def?.members) return;
  const idx = childrenIndex(d);
  const cur = records(descendants(gid, d, idx), d);
  const curByKey = new Map(cur.map((e) => [keyPath(e, gid, (id) => d.el(id)), e]));
  const byId = new Map(def.members.map((r) => [r.id, r]));
  const idMap = new Map([[def.inst, gid]]);
  for (const r of def.members) {
    const ex = curByKey.get(keyPath(r, def.inst, (id) => byId.get(id)));
    idMap.set(r.id, ex && ex.cat === r.cat ? ex.id : d.newId('e'));
  }
  const X = frameMap(def, frameOf(inst));
  const shift = levelShift(def.levelId, inst.levelId, d);
  const keep = new Set        ();
  for (const r of def.members) {
    const n = remap(placeRecord(r, X, byId), idMap);
    n.id = idMap.get(r.id) ?? d.newId('e');
    if (r.gk !== undefined) n.gk = r.gk; // keys are names in the type, not references
    const foreign = isForeign(r) && !r.viewId;
    if (shift && foreign) {
      // (its storey is one of its own fields: it rises to the storey it would be on instead, as a copy to another storey does)
      const own = r.levelId || r.baseLevel, to = own && shift(own);
      if (to) Object.assign(n, pendingPatch(n, (q    ) => q, d.elev(to) - d.elev(own)));
    } else if (shift && inst.levelId) shiftLevels(n, shift, inst.levelId, d);
    const ex = d.el(n.id);
    keep.add(n.id);
    if (ex) {
      for (const k of PER_INSTANCE) { if (ex[k] !== undefined) n[k] = ex[k]; else delete n[k]; }
      const patch        = { ...n };
      for (const k of Object.keys(ex)) if (!(k in n)) patch[k] = undefined;
      d.patch('elements', n.id, patch);
    } else {
      delete n.ifcGuid;
      delete n.pinned;
      if (n.cat === 'door' && n.mark) n.mark = nextMark('door');
      if ((n.cat === 'column' || n.cat === 'beam') && n.mark) n.mark = '';
      d.addEl(n);
      const shape = foreign ? d.shapes?.get(r.id) : undefined;
      if (shape) d.shapes?.set(n.id, shape); // (drawn from the same shape, through its transform)
    }
  }
  const gone = cur.filter((e) => !keep.has(e.id)).map((e) => e.id);
  if (gone.length) deleteElements(gone);
  const dz = (inst.offset || 0) - (def.offset || 0);
  if (Math.abs(dz) > 1e-6) raiseElements([...keep], dz);
}

// ---------------------------------------------------------------- operations (inside doc.run)
/** Name for the next group type: Group 1, Group 2, ... */
export function nextGroupName(d = doc())         {
  const used = new Set(groupTypes(d).map((t) => t.name));
  let n = groupTypes(d).length + 1;
  while (used.has(`Group ${n}`)) n++;
  return `Group ${n}`;
}

/** What Create Group would put in a group: the selection's units, the doors, windows and other
 *  elements hosted by them, and connections between them; { ids, left } where left are
 *  the elements that cannot go in (annotation, datums, inserts without their host). */
export function groupableSet(ids                   , d = doc(), opts                        = {})                                    {
  const ge = editingGroup(d);
  const units = [...new Set(ids.filter((id) => d.el(id)).map((id) => unitOf(id, d)))];
  const set = new Set        (), left           = [];
  for (const id of units) {
    const e = d.el(id);
    if (!e || e.id === ge) continue;
    // Create Group inside an edited group nests what is in it; Add takes what is outside it
    if (ge && !opts.outside && !isInside(id, ge, d)) { left.push(id); continue; }
    if (ge && opts.outside && (isInside(id, ge, d) || isInside(ge, id, d))) continue;
    if (e.cat === 'group' || canGroup(e)) set.add(id); else left.push(id);
  }
  // what hangs on the members comes along
  const loose = (e               ) => !e.groupId || (!opts.outside && e.groupId === ge);
  for (let grew = true; grew;) {
    grew = false;
    for (const e of d.elements()) {
      if (set.has(e.id) || !loose(e) || !canGroup(e)) continue;
      const hosts = hostsOf(e);
      if (hosts.length && hosts.every((h        ) => set.has(h))) { set.add(e.id); grew = true; }
    }
  }
  // and what hangs on something left out stays out
  for (let shrank = true; shrank;) {
    shrank = false;
    for (const id of [...set]) {
      const e = d.el(id);
      if (hostsOf(e).some((h        ) => d.el(h) && !set.has(h))) { set.delete(id); left.push(id); shrank = true; }
    }
  }
  return { ids: [...set], left: [...new Set(left)] };
}

/** Create Group: a new group type and its first instance from ids. Returns { group, type, left }
 *  or null when nothing can be grouped. */
export function createGroup(ids                   , opts                                             = {}, d = doc())                                                                    {
  const { ids: members, left } = groupableSet(ids, d);
  if (!members.length) return null;
  const ge = editingGroup(d);
  const name = uniqueName(opts.name || nextGroupName(d), new Set(groupTypes(d).map((t) => t.name)));
  const bb = membersBBox(members, d, app.regen);
  const p = bb ? [Math.round((bb.minX + bb.maxX) / 2), Math.round((bb.minY + bb.maxY) / 2)] : [0, 0];
  // reference level: the one asked for, else the lowest level of the members
  const lv = d.levels();
  const used = records(members, d).map((e) => levelOfEl(e, d)).filter(Boolean);
  const levelId = ((opts.levelId && used.includes(opts.levelId) && opts.levelId) || lv.find((l               ) => used.includes(l.id))?.id || opts.levelId || lv[0]?.id || undefined);
  const type = d.add('types', { cat: 'group', family: GROUP_FAMILY, name });
  const g = d.addEl({ id: d.newId('e'), cat: 'group', typeId: type.id, levelId, p, rot: 0, offset: 0, ...(ge ? { groupId: ge } : {}) });
  for (const id of members) d.setEl(id, { groupId: g.id, gk: id });
  d.patch('types', type.id, { def: snapshot(g.id, d) });
  return { group: d.el(g.id) ?? g, type: d.type(type.id) ?? type, left };
}

/** Ungroup: the members become ordinary elements (or members of the group around it). */
export function ungroup(gid        , d = doc())           {
  const g = d.el(gid);
  if (g?.cat !== 'group') return [];
  const kids = [...d.elements()].filter((e) => e.groupId === gid);
  for (const e of kids) d.setEl(e.id, { groupId: g.groupId || undefined, gk: g.groupId ? e.gk : undefined });
  d.delEl(gid);
  return kids.map((e) => e.id);
}

/** Place an instance of a type at plan point p on a level. Returns its id. */
export function placeGroup(typeId        , p             , levelId                           , opts                                                        = {}, d = doc())                {
  const t = d.type(typeId);
  if (!t?.def) return null;
  const g = d.addEl({ id: d.newId('e'), cat: 'group', typeId, levelId: (levelId || t.def.levelId)                      , p: [...p], rot: opts.rot || 0, offset: opts.offset ?? t.def.offset ?? 0, ...(opts.mirrored ? { mirrored: true } : {}) });
  syncInstance(g.id, t.def, d);
  return g.id;
}

// Before a type is snapshotted: members whose host left the group leave it too, and every
// member has its own key (a copy, a split or a paste inside the group brings its original's).
function tidyMembers(gid        , d     , keepFirst                      = new Set())           {
  const all = new Set(descendants(gid, d));
  const out           = [];
  for (const id of all) {
    const e = d.el(id);
    if (e?.groupId === gid && hostsOf(e).some((h        ) => d.el(h) && !all.has(h))) { d.setEl(id, { groupId: undefined, gk: undefined }); out.push(id); }
  }
  const kids = [...d.elements()].filter((e) => e.groupId === gid).sort((a, b) => (keepFirst.has(b.id) ? 1 : 0) - (keepFirst.has(a.id) ? 1 : 0));
  const seen = new Set        ();
  for (const e of kids) {
    let k = e.gk;
    if (!k || seen.has(k)) { k = e.id; while (seen.has(k)) k = d.newId('k'); d.setEl(e.id, { gk: k }); }
    seen.add(k);
  }
  return out;
}

/** The type of gid takes gid's members; every other instance of it (and the types that hold it)
 *  follows. Returns the ids that left the group (inserts whose host was taken out). */
export function updateTypeFrom(gid        , opts                                   = {}, d = doc())           {
  const g = d.el(gid);
  const t = g && d.type(g.typeId);
  if (!t) return [];
  const left = tidyMembers(gid, d, opts.before);
  const def = snapshot(gid, d);
  d.patch('types', t.id, { def });
  for (const o of instancesOf(t.id, d)) if (o.id !== gid) syncInstance(o.id, def, d);
  refreshHolders(t.id, d);
  return left;
}

// Types whose instances hold an instance of typeId keep a definition that matches.
function refreshHolders(typeId        , d     , seen = new Set([typeId]))       {
  const idx = childrenIndex(d);
  for (const t of groupTypes(d)) {
    if (seen.has(t.id)) continue;
    const inst = instancesOf(t.id, d)[0];
    if (!inst) continue;
    if (descendants(inst.id, d, idx).some((id) => d.el(id)?.cat === 'group' && d.el(id)?.typeId === typeId)) {
      seen.add(t.id);
      d.patch('types', t.id, { def: snapshot(inst.id, d) });
      refreshHolders(t.id, d, seen);
    }
  }
}

/** Give an instance another group type (Properties' type selector). */
export function setInstanceType(gid        , typeId        , d = doc())       {
  const t = d.type(typeId);
  if (!t?.def || !d.el(gid)) return;
  d.setEl(gid, { typeId });
  syncInstance(gid, t.def, d);
}

/** Duplicate a group type (no instances; Place puts one in). */
export function duplicateGroupType(typeId        , name                           , d = doc())                    {
  const t = d.type(typeId);
  if (!t) return null;
  const used = new Set(groupTypes(d).map((x) => x.name));
  return d.add('types', { ...structuredClone(t), id: undefined, name: uniqueName(name || `${t.name} 2`, used) });
}

/** Delete a group type with all its instances. */
export function deleteGroupType(typeId        , d = doc())       {
  const insts = instancesOf(typeId, d).map((g) => g.id);
  if (insts.length) deleteElements(insts);
  d.remove('types', typeId);
}

/** Reference Level: the group moves to another level (members keep their levels relative to it). */
export function moveGroupToLevel(gid        , levelId        , d = doc())       {
  const g = d.el(gid);
  if (!g || !levelId || g.levelId === levelId) return;
  const shift = levelShift(g.levelId, levelId, d);
  if (!shift) { d.setEl(gid, { levelId }); return; }
  for (const e of records(descendants(gid, d), d)) {
    const r = structuredClone(e);
    shiftLevels(r, shift, levelId, d);
    const patch        = {};
    for (const k of ['levelId', 'baseLevel', 'topLevel', 'height']) if (JSON.stringify(r[k]) !== JSON.stringify(e[k])) patch[k] = r[k];
    if (Object.keys(patch).length) d.setEl(e.id, patch);
  }
  d.setEl(gid, { levelId });
}

/** Origin Level Offset: raise or lower the whole group. */
export function setGroupOffset(gid        , offset        , d = doc())       {
  const g = d.el(gid);
  if (!g || !Number.isFinite(offset)) return;
  const dz = offset - (g.offset || 0);
  if (Math.abs(dz) < 1e-6) return;
  raiseElements(descendants(gid, d), dz);
  d.setEl(gid, { offset: Math.round(offset * 10) / 10 });
}

/** Move the whole group so its origin is at p. */
export function moveGroupTo(gid        , p    , d = doc())       {
  const g = d.el(gid);
  if (!g || isPinned(gid, d)) return; // (pinned: it stays, with all it holds)
  const delta = G.sub(p, g.p || [0, 0]);
  if (G.len(delta) < 1e-6) return;
  moveElements([gid, ...descendants(gid, d)], delta);
}

/** Add elements to a group (Edit Group > Add): walls bring their doors and windows. */
export function addToGroup(gid        , ids                   , d = doc())           {
  const { ids: add } = groupableSet(ids, d, { outside: true });
  const out           = [];
  for (const id of add) {
    const e = d.el(id);
    if (!e || id === gid || isInside(gid, id, d) || isInside(id, gid, d)) continue;
    d.setEl(id, { groupId: gid, gk: undefined });
    out.push(id);
  }
  return out;
}

/** Remove elements from a group (Edit Group > Remove): they stay in the model, ungrouped, with
 *  their doors and windows. */
export function removeFromGroup(gid        , ids                   , d = doc())           {
  const out = new Set        ();
  for (const id of ids) {
    const e = d.el(id);
    if (!e || e.groupId !== gid) continue;
    out.add(id);
    for (const h of d.elements()) if (h.groupId === gid && hostsOf(h).includes(id)) out.add(h.id);
  }
  for (const id of out) d.setEl(id, { groupId: undefined, gk: undefined });
  if (app.groupEdit?.id === gid) for (const id of out) app.groupEdit.removed.add(id);
  return [...out];
}

/** Plan lines of a type's members placed with their origin at p (Place's preview). */
export function previewLines(typeId        , p             , rot = 0, d = doc())                                   {
  const def                       = d.type(typeId)?.def;
  if (!def) return [];
  const X = frameMap(def, { p, rot, mirrored: false });
  const out                                   = [];
  for (const r of def.members) {
    if (r.hostId || r.cat === 'group') continue;
    const pts = elPoints(r).map(X.fn);
    if (pts.length) out.push({ pts, closed: !!r.boundary });
  }
  return out;
}

// ---------------------------------------------------------------- Edit Group
// Editing happens in place on one instance: each change is an ordinary undoable step. Finish
// gathers what was drawn meanwhile into the group, updates the type and every other instance,
// and folds the session into one undo step; Cancel undoes the session.

export function beginGroupEdit(gid        , d = doc())                   {
  const g = d.el(gid);
  if (g?.cat !== 'group' || !g.typeId) return null;
  endGroupEdit();
  const ge            = { id: gid, typeId: g.typeId, doc: d, mark: d.undoStack.at(-1) || null, before: new Set(descendants(gid, d)), added: new Set(), removed: new Set() };
  ge.off = d.bus.on('change', (evt                                     ) => {
    if (app.groupEdit !== ge) return;
    // its mark undone, the step under it is the mark (as the change is heard, the step undone is still the last)
    if (evt.kind === 'undo' && ge.mark && d.undoStack.at(-1) === ge.mark) ge.mark = d.undoStack.at(-2) || null;
    if (!d.el(gid)) { endGroupEdit(); return; }
    if (evt.kind !== 'edit') return;
    for (const c of evt.changes) if (c.coll === 'elements' && !c.before && c.after) ge.added.add(c.id);
  });
  app.groupEdit = ge;
  return ge;
}

/** Stop editing without changing anything more. */
export function endGroupEdit()       {
  const ge                               = app.groupEdit;
  if (!ge) return;
  app.groupEdit = null;
  ge.off?.();
  ge.onEnd?.(ge);
}

// Where the steps after mark start in the undo history: its first step when mark is no longer there (the
// oldest steps go once there are many: src/model/doc.js _capUndo), so an index would point too far.
function firstAfter(d     , mark                 )         {
  return (mark ? d.undoStack.lastIndexOf(mark) : -1) + 1;
}

// The undo steps after mark become one step called name.
function squash(d     , mark                 , name        )       {
  d.squashUndo(firstAfter(d, mark), name);
}

/** Finish: { gid, left, instances } or { empty: true } when the group would be left empty. */
export function finishGroupEdit(d = doc())                                                                              {
  const ge                               = app.groupEdit;
  if (!ge || ge.doc !== d) return null;
  const gid = ge.id;
  if (!d.el(gid)) { endGroupEdit(); return null; }
  let left           = [];
  try {
    d.run('Edit Group', () => {
      // what was drawn, placed or pasted while editing joins the group
      const add = [...ge.added].filter((id) => { const e = d.el(id); return e && !e.groupId && !ge.removed.has(id) && canGroup(e); });
      if (add.length) addToGroup(gid, add, d);
      if (!descendants(gid, d).some((id) => d.el(id)?.cat !== 'group' || descendants(id, d).length)) throw new Error('empty group');
      left = updateTypeFrom(gid, { before: ge.before }, d);
    });
  } catch (err) {
    if ((err         ).message === 'empty group') return { empty: true };
    throw err;
  }
  squash(d, ge.mark, 'Edit Group');
  endGroupEdit();
  return { gid, left, instances: instancesOf(d.el(gid)?.typeId, d).length };
}

/** Cancel: undo what was done while editing. */
export function cancelGroupEdit(d = doc())                     {
  const ge                               = app.groupEdit;
  if (!ge) return;
  const gid = ge.id;
  app.groupEdit = null; // undo below without the session listening
  let n = 0;
  const from = firstAfter(d, ge.mark);
  if (ge.doc === d) while (d.undoStack.length > from && d.canUndo()) { d.undo(); n++; }
  if (n) d.redoStack.splice(Math.max(0, d.redoStack.length - n), n);
  app.groupEdit = ge;
  endGroupEdit();
  return gid;
}

// ---------------------------------------------------------------- Properties
const deg =(r                    ) => `${(Math.round(((r || 0) * 180) / Math.PI * 100) / 100).toFixed(2)}°`;
/** A group's Properties. */
export const GROUP_INSTANCE          = [
  { key: 'levelId', label: 'Reference Storey', group: 'Placement', kind: 'level', get: (e) => e.levelId ?? null, set: () => null, apply: (v, e) => moveGroupToLevel(e.id, v) },
  { key: 'offset', label: 'Origin Offset from Storey', group: 'Placement', kind: 'len', get: (e) => e.offset || 0, set: () => null, apply: (v, e) => setGroupOffset(e.id, v) },
  { key: 'ox', label: 'Origin X', group: 'Placement', kind: 'len', get: (e) => e.p?.[0] || 0, set: () => null, apply: (v, e) => moveGroupTo(e.id, [v, e.p?.[1] || 0]) },
  { key: 'oy', label: 'Origin Y', group: 'Placement', kind: 'len', get: (e) => e.p?.[1] || 0, set: () => null, apply: (v, e) => moveGroupTo(e.id, [e.p?.[0] || 0, v]) },
  { key: 'rot', label: 'Rotation', group: 'Placement', kind: 'ro', get: (e) => deg(e.rot), readonly: true },
  { key: 'mirrored', label: 'Mirrored', group: 'Placement', kind: 'ro', get: (e) => !!e.mirrored, readonly: true },
  { key: 'gtype', label: 'Group Type', group: 'Identification', kind: 'ro', get: (e, c) => c.doc.type(e.typeId)?.name || '', readonly: true },
  { key: 'members', label: 'Members', group: 'Identification', kind: 'ro', get: (e, c) => descendants(e.id, c.doc).filter((id) => c.doc.el(id)?.cat !== 'group').length, readonly: true },
  { key: 'comments', label: 'Comments', group: 'Identification', kind: 'text', get: (e) => e.comments ?? '', set: (v) => ({ comments: v }) },
];
