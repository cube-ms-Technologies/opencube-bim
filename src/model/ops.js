// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Model operations shared by tools and commands. All of them must run inside a doc transaction.
import { onCopy, onDelete, onMove, transforms, raises, viewDeleted } from '../kernel/api.js';
import * as G from '../core/geom.js';
import { app } from '../ctx.js';
import { planView } from './views.js';
import { arcFromBulge, arcParam, wallFrame, wallProject } from '../geometry/regen.js';
import { hostsOf, hostOf, placedByHost, hostOffset, isInsert, withCarried } from './hosts.js';
import { isForeign, pendingPatch, readTransform, IDENTITY, classTrait } from './foreign.js';
import { categories } from '../kernel/api.js';
import { mepComponent, mepRun } from './categories.js';
                                                                                                                      
                                                            
                                                          
import { hasEnds, hasPoint } from './fields.js';
                                                     
import { entryIn } from '../core/lists.js';

/** A point or a vector in plan, in millimetres: [x, y]. */
                          
/** A map of points in plan onto points in plan: a move, a turn or a mirror. */
                                           
/** Fields to write on a record, by name (a field given as undefined is taken out): what doc.setEl takes. */
                               
/** A storey: an element of the class 'level', with its name and its elevation (mm). */
                                                                                                
/** How xfEl turns or mirrors an element besides mapping its points: rot, a turn in radians; mirror, the angle of a mirror's axis. */
                                                                
/** How copyElements copies: fn maps the points in place of the move by delta; levelId, the storey the copies go on; topLevelId, their top storey. */
                                                                                                     
/** What a move in a section or an elevation reads of the view's geometry: d, the direction along the view. */
                                             
// A point in space that runs connect to, with the connector domain it joins (mepEnds).
                                                            
// A project's JSON as it opens: its collections as objects of records by id.
                                                                                                                              
// planView (./views.js) as called here, with no name: the plan takes its storey's.
                                                                                                          

// What is placed along a wall by its distance `t` from the wall's start: its doors, windows and
// openings. (Not everything the wall hosts: a tag of the wall has no place along it.)
const alongOf = (id        ) => app.regen.hostedOf(id).filter((h               )                                     => typeof h.t === 'number');

// Imported files (PDFs) no element uses any more.
export function dropUnusedFiles(d     )         {
  if (!d.c.files?.size) return 0;
  const used = new Set        ();
  for (const e of d.elements()) if (e.fileId) used.add(e.fileId);
  let n = 0;
  for (const id of [...d.c.files.keys()]) if (!used.has(id)) { d.remove('files', id); n++; }
  return n;
}

// How an element moves, turns and mirrors by its shape, as its class says (moves in categories.register):
// placed at a point, which moves, and turned by rot: those classes and the MEP components (their classes say their discipline and no run)
const atPoint = (cat        ) => categories.get(cat)?.moves === 'point' || mepComponent(cat);
// along a line, its ends a and b: those classes (a Clip Zone by its two corners) and the MEP runs (their classes say how they run)
const alongLine = (cat        ) => categories.get(cat)?.moves === 'line' || mepRun(cat);
// by its outline: a boundary, with its holes
const byOutline = (cat        ) => categories.get(cat)?.moves === 'outline';

const doc = ()      => app.doc;

// ---------------------------------------------------------------- naming
export function nextMark(cat        )         {
  const s = doc().settings;
  const nm = { ...(s.nextMark || {}) };
  const n = nm[cat] || 1;
  // skip marks already used
  let k = n;
  const used = new Set(doc().byCat(cat).map((e               ) => e.mark));
  while (used.has(String(k))) k++;
  nm[cat] = k + 1;
  doc().patch('meta', 'settings', { nextMark: nm });
  return String(k);
}

function incName(name        )         {
  if (/^\d+$/.test(name)) return String(Number(name) + 1);
  const m = /^(.*?)(\d+)$/.exec(name);
  if (m) return m[1] + String(Number(m[2]) + 1);
  if (/^[A-Z]+$/.test(name)) {
    const chars = name.split('');
    let i = chars.length - 1;
    while (i >= 0) {
      if (chars[i] === 'Z') { chars[i] = 'A'; i--; }
      else { chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1); break; }
    }
    if (i < 0) chars.unshift('A');
    let out = chars.join('');
    if (out === 'I' || out === 'O') out = incName(out); // grids skip I and O
    return out;
  }
  return `${name}1`;
}

export function nextGridName()         {
  const grids = doc().byCat('grid');
  const last = app.lastGridName || (grids.length ? grids[grids.length - 1].name : null);
  if (!last) return '1';
  let n = incName(last);
  const used = new Set(grids.map((g               ) => g.name));
  while (used.has(n)) n = incName(n);
  return n;
}

export function uniqueName(base        , used                     )         {
  if (!used.has(base)) return base;
  let n = base;
  while (used.has(n)) n = incName(/\d$/.test(n) ? n : `${n} 1`);
  return n;
}

// ---------------------------------------------------------------- levels
export function addLevel(elevation        , name                , makeViews = true)          {
  const d = doc();
  const used = new Set        (d.levels().map((l               ) => l.name ?? ''));
  const nm = name || uniqueName(`Storey ${d.levels().length + 1}`, used);
  const lv = d.addEl({ id: d.newId('L'), cat: 'level', name: nm, elevation, story: true });
  if (makeViews) {
    d.add('views', (planView              )(d, lv.id, 'floor'));
    d.add('views', (planView              )(d, lv.id, 'ceiling'));
    d.add('views', (planView              )(d, lv.id, 'structural'));
  }
  return lv           ;
}

// ---------------------------------------------------------------- delete
export function deleteElements(ids                   )              {
  const d = doc();
  const kill = new Set(ids);
  // views (section markers) can be part of the selection too
  for (const id of ids) {
    const v = d.view(id);
    if (v) { kill.delete(id); deleteView(id); }
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of d.elements()) {
      if (kill.has(e.id)) continue;
      const dep = hostsOf(e).some((h        ) => kill.has(h))
        || (e.groupId && kill.has(e.groupId)) // a model group goes with its members
        || ([e.levelId, e.baseLevel].some((l) => typeof l === 'string' && kill.has(l)) && e.cat !== 'level');
      if (dep) { kill.add(e.id); grew = true; }
    }
  }
  // a model group left with no members goes too (not the one being edited: it can be filled again)
  const kids = new Map                  ();
  for (const e of d.elements()) if (e.groupId) { entryIn(kids, e.groupId, () => []).push(e.id); }
  for (let more = kids.size > 0; more;) {
    more = false;
    for (const [g, list] of kids) if (!kill.has(g) && g !== app.groupEdit?.id && list.every((id) => kill.has(id))) { kill.add(g); more = true; }
  }
  // dimensions lose references; drop the dimension when fewer than two remain
  for (const e of d.elements()) {
    const was = e.refs;
    if (e.cat !== 'dim' || kill.has(e.id) || !was) continue;
    const keep = was.map((r        ) => !r.id || !kill.has(r.id));
    const refs = was.filter((_        , i        ) => keep[i]);
    if (refs.length !== was.length) {
      if (refs.length < 2) { kill.add(e.id); continue; }
      // a locked length survives where both its ends do (a dimension's `locks`, set through the slot of plugins/annotate-dimensions/constraints.js)
      let locks                                     ;
      if (e.locks) {
        const at           = []; let n = 0;
        keep.forEach((k         , i        ) => { at[i] = k ? n++ : -1; });
        locks = {};
        for (const [k, v] of Object.entries(e.locks)) if (at[+k] >= 0 && at[+k + 1] >= 0) locks[at[+k]] = v;
        if (!Object.keys(locks).length) locks = undefined;
      }
      d.setEl(e.id, e.locks ? { refs, locks } : { refs });
    }
  }
  for (const id of kill) {
    const e = d.el(id);
    if (e?.cat === 'level') for (const v of [...d.c.views.values()]) if (v.levelId === id) deleteView(v.id); // (with what is drawn in them and placed of them)
    // walls/columns that use this level as top constraint become unconnected
    if (e?.cat === 'level') {
      for (const o of d.elements()) if (o.topLevel === id && !kill.has(o.id)) d.setEl(o.id, { topLevel: null, height: (o.height || 3000) });
    }
    d.delEl(id);
    // what else goes with an element of this class (ops.onDelete in src/kernel/api.js)
    if (e) for (const fn of onDelete.of(e.cat)) fn(e, { doc: d             , kill });
  }
  return kill;
}

export function deleteView(id        )       {
  const d = doc();
  for (const e of [...d.elements()]) if (e.viewId === id) d.delEl(e.id);
  const v = d.view(id);
  if (v) for (const also of viewDeleted.all()) also(v, { doc: d              }); // what else goes with it (views.onDelete in src/kernel/api.js)
  // the project opens on its first floor plan again
  if (d.settings.openingView === id) d.patch('meta', 'settings', { openingView: undefined });
  d.remove('views', id);
}

// ---------------------------------------------------------------- transforms
// What sits at a point moves its point; a keynote's leaders and a symbol turn with it.
function movePlaced(e               , fn       , opts        , p       ) {
  if (atPoint(e.cat) || e.cat === 'room' || e.cat === 'fillLegend' || e.cat === 'text' || e.cat === 'spot' || e.cat === 'slope' || e.cat === 'coord') { if (hasPoint(e)) p.p = fn(e.p); }
  if (e.cat === 'keynote' && hasPoint(e)) {
    const at = e.p;
    p.p = fn(at); // a keynote moves with its leaders (stored from p; plugins/annotate-drafting/leaders.js)
    // one placed on an element turns and mirrors with it as one thing, so its arrow stays on the element
    if (e.hostId != null && e.leaders && (opts.rot || opts.mirror != null)) {
      const vec = (v    ) => G.sub(fn(G.add(at, v)), p.p);
      p.leaders = e.leaders.map((l        ) => ({ ...l, end: l.end && vec(l.end), ...(l.elbow ? { elbow: vec(l.elbow) } : {}) }));
    }
  }
  if (e.cat === 'symbol') { if (hasEnds(e)) { p.a = fn(e.a); p.b = fn(e.b); } if (e.p) { p.p = fn(e.p); if (opts.rot) p.rot = (e.rot || 0) + opts.rot; } }
  if (e.cat === 'footing' && e.p) p.p = fn(e.p);
}

// Lines, outlines and the runs of a stair or a ramp move point by point.
function moveShape(e               , fn       , p       ) {
  if (alongLine(e.cat) && hasEnds(e)) { p.a = fn(e.a); p.b = fn(e.b); }
  if ((byOutline(e.cat) && e.boundary) || (e.cat === 'footing' && e.boundary)) {
    p.boundary = e.boundary.map(fn);
    if (e.holes) p.holes = e.holes.map((h      ) => h.map(fn));
    if (e.spts) p.spts = e.spts.map((q          ) => [...fn([q[0], q[1]]), q[2]]); // a shaped slab's points
  }
  if (e.runs) p.runs = e.runs.map((r) => ({ a: fn(r.a), b: fn(r.b) })); // drawn as runs: a stair, a ramp
}

// An imported PDF and a placed model (a generic element) move by their centre and turn with it.
function moveImported(e               , fn       , opts        , p       ) {
  // an imported PDF: its centre moves; it turns in plan, and a mirror shows it back to front
  if (e.cat === 'pdf' && e.p) {
    p.p = fn(e.p);
    if (opts.rot) p.rot = (e.rot || 0) + opts.rot;
    if (opts.mirror != null) { p.rot = 2 * opts.mirror - (e.rot || 0) + Math.PI; p.mirrored = !e.mirrored || undefined; if (e.spin) p.spin = -e.spin; }
  }
  if (e.cat === 'generic' && e.place) {
    const t = e.place.t || [0, 0, 0];
    p.place = { ...e.place, t: [...fn([t[0], t[1]]), t[2]], r: (e.place.r || 0) + (opts.rot || 0) };
  }
}

function moveMass(e               , fn       , opts        , p       ) {
  // masses: sketched outlines and paths, parametric masses by their centre (or path) and rotation
  // (mirrored by angle: exact for the symmetric typologies, an L comes out turned rather than reflected)
  if (e.cat === 'mass' && e.boundary) {
    p.boundary = e.boundary.map(fn);
    if (e.holes) p.holes = e.holes.map((h      ) => h.map(fn));
    if (opts.mirror) { p.boundary.reverse(); if (p.holes) p.holes.forEach((h      ) => { h.reverse(); }); }
  }
  if (e.cat === 'mass' && e.gen) {
    if (e.gen.type === 'line') p.gen = { ...e.gen, path: e.gen.path?.map(fn) };
    else p.gen = { ...e.gen, c: e.gen.c && fn(e.gen.c), rot: opts.mirror != null ? 2 * opts.mirror - (e.gen.rot || 0) : (e.gen.rot || 0) + (opts.rot || 0) };
  }
}

// A dimension: its offset and the points it measures move, and its direction turns.
function moveDim(e               , fn       , opts        , p       ) {
  if (e.cat === 'dim') {
    if (e.off) p.off = fn(e.off);
    if (e.refs) p.refs = e.refs.map((r        ) => ({ ...r, p: fn(r.p) }));
    const D = e.D;
    if (D && opts.rot) p.D = G.rotate(D, opts.rot);
    if (D && opts.mirror != null) p.D = G.fromAngle(2 * opts.mirror - G.angle(D)); // (its direction turned over with its points)
  }
}

export function xfEl(e               , fn       , opts         = {})        {
  const p        = {};
  // (in this order: a later step may set again what an earlier one did)
  movePlaced(e, fn, opts, p);
  moveShape(e, fn, p);
  moveImported(e, fn, opts, p);
  moveMass(e, fn, opts, p);
  moveDim(e, fn, opts, p);
  if (opts.rot && (atPoint(e.cat) || e.cat === 'footing' || e.cat === 'text')) p.rot = (e.rot || 0) + opts.rot;
  // a model group's origin turns and mirrors with it (its members are transformed themselves)
  if (e.cat === 'group') {
    p.p = fn(e.p || [0, 0]);
    if (opts.rot) p.rot = (e.rot || 0) + opts.rot;
    if (opts.mirror != null) { p.rot = 2 * opts.mirror - (e.rot || 0); p.mirrored = !e.mirrored; }
  }
  // a class a plugin brought says how its elements move (ops.transform in src/kernel/api.js)
  for (const how of transforms.of(e.cat)) Object.assign(p, how(e, fn, opts));
  return p;
}

// Move elements, keeping wall and beam joins.
export function moveElements(ids                   , delta             )       {
  const d = doc();
  // a host carries what it hosts (src/model/hosts.js)
  ids = withCarried(d, ids);
  const set = new Set(ids);
  const before = mepEnds(ids);
  const fn = (q             ) => G.add(q, delta);
  const movedWalls                  = [];
  for (const id of ids) {
    const e = d.el(id);
    if (!e || e.pinned) continue;
    if (isForeign(e) && !e.viewId) { d.setEl(id, pendingPatch(e, fn)); continue; } // its plugin is not loaded: kept on its record (src/model/foreign.js)
    if (e.cat === 'level') continue;
    // one placed by its host at an offset of its own (a tag): the offset moves (hostOffset in its class)
    const off = hostOffset(e);
    if (off) { d.setEl(id, { [off]: G.add((e[off]                        ) || [0, 0], delta) }); continue; }
    // an insert slides along its host (a door along its wall: insert in its class)
    if (e.hostId && isInsert(e)) {
      if (set.has(e.hostId          )) continue;
      const hg = app.regen.get          (e.hostId          );
      if (!hg || e.t === undefined) continue;
      const t = G.clamp(wallProject(hg, G.add(wallFrame(hg, e.t).p, delta)).u, 0, hg.L);
      d.setEl(id, { t });
      continue;
    }
    if (e.cat === 'wall') movedWalls.push({ ...e });
    d.setEl(id, xfEl(e, fn));
  }
  for (const id of ids) {
    const v = d.view(id);
    if (v?.callout && v.kind === 'plan' && v.crop) {
      // a detail view's boundary moved in its plan: the detail shows the new area
      d.patch('views', id, { crop: { minX: v.crop.minX + delta[0], maxX: v.crop.maxX + delta[0], minY: v.crop.minY + delta[1], maxY: v.crop.maxY + delta[1] }, calloutBubble: v.calloutBubble ? fn(v.calloutBubble) : undefined });
    } else if (v && v.kind === 'section' && hasEnds(v) && !v.callout) d.patch('views', id, { a: fn(v.a), b: fn(v.b), auto: false });
  }
  followJoins(movedWalls, set, (q) => G.add(q, delta));
  followRuns(ids, set, delta, before);
  // what else follows a move is for the classes to say (ops.onMove in src/kernel/api.js): '*' hears
  // of every move once, a class of each of its elements that moved
  const ctx = { doc: d             , ids, set, delta }                      ;
  for (const fn of onMove.of('*')) fn(null, ctx);
  for (const id of ids) { const e = d.el(id); if (e) for (const fn of onMove.of(e.cat)) fn(e, ctx); }
}

// Patches that put the top or the base of a wall/column at elevation z, as its shape handles
// do: top/base offsets when tied to storeys, the free height otherwise.
export function topPatch(el               , z        ) {
  const d = doc();
  if (el.topLevel) return { topOffset: Math.round(z - d.elev(el.topLevel)) };
  return { height: Math.round(z - (d.elev(el.baseLevel) + (el.baseOffset || 0))) };
}
export function basePatch(el               , z        , g                ) {
  const p                                          = { baseOffset: Math.round(z - doc().elev(el.baseLevel)) };
  if (!el.topLevel) p.height = Math.round(g.z1 - z); // keep the top where it is
  return p;
}

// Rises a class can say it makes (ops.raise in src/kernel/api.js), to a tenth of a millimetre:
const r1 = (x        ) => Math.round(x * 10) / 10;
/** Through one field of its own, which is def where it has none: raiseField('offset'), raiseField('sill'). */
export const raiseField = (k        , def = 0) => (e               , dz        ) => ({ [k]: r1(((e[k]                      ) ?? def) + dz) });
/** Through its Base Offset, and its Top Offset where its top is tied to a storey (a wall, a column, a stair). */
export const raiseBaseTop = (e               , dz        ) => ({ ...raiseField('baseOffset')(e, dz), ...(e.topLevel ? raiseField('topOffset')(e, dz) : {}) });
/** Through the heights of its two ends, offA and offB (a beam, a duct). */
export const raiseEnds = (e               , dz        ) => ({ offA: r1((e.offA ?? 0) + dz), offB: r1((e.offB ?? e.offA ?? 0) + dz) });

/**
 * How an element placed at a point mirrors when its class draws it turned over (ops.transform): turned over
 * left to right in its own frame (mirrored: x the other way) and turned by the rotation that puts it where the
 * mirror does, 2a - rot + pi (a the mirror's angle). What faces its +y still faces the way its mirror image does,
 * and mirrored twice it is as it was. (The core's rule for a class that does not say, 2a - rot, turns it over
 * about its own x axis: its mirror image only where it is the same both sides of that axis.)
 */
export function turnOver(e               , _map         , opts        )        {
  if (opts.mirror == null) return {};
  const r = 2 * opts.mirror - (e.rot || 0) + Math.PI;
  return { rot: Math.atan2(Math.sin(r), Math.cos(r)), mirrored: !e.mirrored || undefined };
}

// The patch that raises or lowers an element by dz through its class's own offsets (Base/Top
// Offset, Sill Height and so on), or null for a class that has none. typeOf(id) gives a type.
export function raisePatch(e               , dz        , typeOf                                                     = (id) => doc().type(id))                           {
  // what its class says (ops.raise)
  const own = raises.get(e.cat);
  if (own) return own(e, dz, typeOf)                            ;
  // an MEP component: its offset, or its type's (mepComponent: its class says its discipline and no run); an MEP run:
  // its two ends (mepRun: its class says how it runs)
  if (mepComponent(e.cat)) return raiseField('offset', typeOf(e.typeId)?.offset ?? 0)(e, dz);
  if (mepRun(e.cat)) return raiseEnds(e, dz);
  const up = (k        ) => raiseField(k)(e, dz);
  switch (e.cat) {
    case 'level': return up('elevation');
    case 'generic': { const t = e.place?.t || [0, 0, 0]; return { place: { ...(e.place || {}), t: [t[0], t[1], r1((t[2] || 0) + dz)] } }; }
    case 'group': return up('offset'); // its members are raised themselves
    default: return null;
  }
}

// Raise or lower model elements by dz through each class's own offsets, turning a vertical
// move in an elevation into Base/Top Offset, Sill Height and so on.
export function raiseElements(ids                   , dz        )       {
  const d = doc();
  const set = new Set(ids);
  for (const id of ids) {
    const e = d.el(id);
    if (!e || e.pinned) continue;
    if (isForeign(e) && !e.viewId) { d.setEl(id, pendingPatch(e, (q    ) => q, dz)); continue; } // its plugin is not loaded: kept on its record
    // (an insert whose wall rises too rides along with it, below)
    if (isInsert(e) && set.has(e.hostId          )) continue;
    const patch = raisePatch(e, dz, (tid) => d.type(tid));
    if (patch) d.setEl(id, patch);
    // inserts measure their sill from the level, so they ride along with their wall
    // (read from the document: copies made in this transaction are not in regen's index yet)
    if (e.cat === 'wall') for (const h of [...d.elements()].filter((x               ) => x.hostId === id && !x.viewId)) d.setEl(h.id, raiseField('sill')(h, dz)); // (not its annotations)
  }
}

/**
 * A step of opening a project (project.opening, registered by src/builtin.js): an element moved
 * while its plugin was not loaded is moved by its `pendingTransform` through its class's own rules,
 * as Move, Rotate and Mirror do (one placed by its host just follows it), and that field and
 * `needsRegen` are taken off so its geometry is made again from its record.
 */
export function settlePending(json             )       {
  const types = json.types || {};
  const elements = json.elements || {};
  for (const [id, el] of Object.entries(elements)) {
    if (!el || (el.pendingTransform === undefined && el.needsRegen === undefined) || !categories.has(el.cat)) continue;
    const { pendingTransform: M, needsRegen, ...rest } = el;
    let out = rest;
    if (Array.isArray(M) && M.length === 16 && !placedByHost(rest)) {
      const T = readTransform(M);
      out = { ...out, ...(T.mirror != null ? mirrorPatch(out, T.fn, T.mirror) : xfEl(out, T.fn, T.rot ? { rot: T.rot } : {})) };
      if (T.dz) out = { ...out, ...(raisePatch(out, T.dz, (tid) => (tid ? types[tid] : undefined)) || {}) };
      // a class whose rules do not move it (the record is unchanged though the transform is not the
      // identity) keeps the transform pending rather than losing it
      const still = M.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-9);
      if (!still && JSON.stringify(out) === JSON.stringify(rest)) out = { ...out, pendingTransform: M };
    }
    elements[id] = out;
  }
}

// Move by a delta measured in a view. In sections and elevations the delta is (along the
// view, up): the horizontal part moves elements in plan, the vertical part raises them.
// Annotations that belong to the view move in the view's own coordinates.
export function moveInView(ids                   , delta             , view                               , geo                              )       {
  if (view?.kind !== 'section' || !geo) { moveElements(ids, delta); return; }
  const d = doc();
  const els = ids.map((id) => d.el(id)).filter((e) => e !== undefined);
  const model = els.filter((e) => e.viewId !== view.id).map((e) => e.id);
  for (const e of els) if (e.viewId === view.id) d.setEl(e.id, xfEl(e, (q) => G.add(q, delta)));
  if (Math.abs(delta[0]) > 0.01) moveElements(model, G.mul(geo.d, delta[0]));
  if (Math.abs(delta[1]) > 0.01) raiseElements(model, delta[1]);
}

export function copyInView(ids                   , delta             , view                               , geo                              )                      {
  if (view?.kind !== 'section' || !geo) return copyElements(ids, delta);
  const d = doc();
  const own = ids.filter((id) => d.el(id)?.viewId === view.id);
  const model = ids.filter((id) => { const e = d.el(id); return !!e && e.viewId !== view.id; });
  const map = copyElements(model, G.mul(geo.d, delta[0]));
  // copied inserts whose wall was copied too ride along with it
  const copies = [...map.values()].filter((id) => { const c = d.el(id); return !(c?.hostId && [...map.values()].includes(c.hostId          )); });
  if (Math.abs(delta[1]) > 0.01) raiseElements(copies, delta[1]);
  for (const [k, v] of copyElements(own, delta, { fn: (q) => G.add(q, delta) })) map.set(k, v);
  return map;
}

// The connector domain an MEP run joins ('air' for a duct), as its class says (run.domain).
const runDomain = (cat        ) => categories.get(cat)?.run?.domain;

// 3D points that runs connect to on the elements about to move: run ends and connectors, with the
// connector domain each joins (a run follows a point of its own domain).
function mepEnds(ids                   )           {
  const d = doc();
  const pts           = [];
  for (const id of ids) {
    const e = d.el(id);
    if (!e) continue;
    if (mepRun(e.cat)) {
      if (!hasEnds(e)) continue;
      const z = d.elev(e.levelId), domain = runDomain(e.cat);
      pts.push({ domain, p: [e.a[0], e.a[1], z + (e.offA ?? 0)] }, { domain, p: [e.b[0], e.b[1], z + (e.offB ?? e.offA ?? 0)] });
    } else if (e.p) {
      for (const c of app.regen.get(id)?.conns || []) pts.push({ domain: c.domain, p: c.p });
    }
  }
  return pts.filter((x) => x.domain);
}

// After moving by delta, ends of runs that were connected to what moved follow it. Vertical
// risers move whole (a diffuser takes its drop along), and what hangs on them follows in turn.
function followRuns(_ids                   , set                     , delta             , before          )       {
  if (!before.length) return;
  const d = doc();
  const done = new Set(set);
  let queue = before;
  for (let pass = 0; pass < 4 && queue.length; pass++) {
    const next           = [];
    for (const e of d.elements()) {
      if (!mepRun(e.cat) || done.has(e.id) || !hasEnds(e)) continue;
      const z = d.elev(e.levelId), domain = runDomain(e.cat);
      const ends = ([['a', e.offA ?? 0], ['b', e.offB ?? e.offA ?? 0]]         ).map(([k, off]) => ({ k, P: [e[k][0], e[k][1], z + off] }));
      const hit = ends.filter((x) => queue.some((q) => q.domain === domain && Math.hypot(q.p[0] - x.P[0], q.p[1] - x.P[1], q.p[2] - x.P[2]) < 5));
      if (!hit.length) continue;
      done.add(e.id);
      if (G.eq(e.a, e.b, 0.5)) {
        d.setEl(e.id, { a: G.add(e.a, delta), b: G.add(e.b, delta) });
        for (const x of ends) if (!hit.includes(x)) next.push({ domain, p: x.P });
      } else d.setEl(e.id, Object.fromEntries(hit.map((x) => [x.k, G.add(e[x.k], delta)])));
    }
    queue = next;
  }
}

// Split a run at plan point p, keeping its slope; returns the new run's id.
export function splitRun(id        , p             )                {
  const d = doc();
  const el = d.el(id);
  if (!el || !hasEnds(el)) return null;
  const pr = G.closestOnSeg(p, el.a, el.b);
  if (pr.t <= 0.001 || pr.t >= 0.999) return null;
  const offA = el.offA ?? 0, offB = el.offB ?? offA;
  const zX = Math.round((offA + (offB - offA) * pr.t) * 10) / 10;
  const c = structuredClone(el);
  c.id = d.newId('e');
  c.a = pr.p; c.offA = zX; c.b = el.b; c.offB = offB;
  delete c.mark;
  d.addEl(c);
  d.setEl(id, { b: pr.p, offB: zX });
  return c.id;
}

// True when e lies inside the model group being edited (Edit Group).
function inEditedGroup(e                           )          {
  const ge = app.groupEdit?.id;
  for (let n = 0; ge && e?.groupId && n < 64; n++) {
    if (e.groupId === ge) return true;
    e = doc().el(e.groupId);
  }
  return false;
}

// After walls in `moved` (old copies) changed by `fn`, stretch walls joined to them.
export function followJoins(moved                          , set                     , fn       )       {
  const d = doc();
  for (const old of moved) {
    const now = d.el(old.id);
    if (!now || !hasEnds(now) || !hasEnds(old)) continue;
    for (const v of d.byCat('wall')) {
      if (set.has(v.id) || v.id === old.id || !hasEnds(v) || !sameHeights(old, v)) continue;
      if (v.groupId && !inEditedGroup(v)) continue; // walls in a model group keep the group's shape
      let a     = v.a, b     = v.b, changed = false;
      for (const oldEnd of [old.a, old.b]) {
        if (G.eq(v.a, oldEnd, 1)) { a = fn(oldEnd); changed = true; }
        if (G.eq(v.b, oldEnd, 1)) { b = fn(oldEnd); changed = true; }
      }
      // T-joins: an end of v lying on the old wall's line moves to the new line
      for (const end of ['a', 'b']) {
        const P = end === 'a' ? v.a : v.b;
        if ((end === 'a' ? a !== v.a : b !== v.b)) continue;
        if (old.bulge || now.bulge) continue;
        const pr = G.closestOnSeg(P, old.a, old.b);
        if (pr.d > 1 || pr.t < 0.001 || pr.t > 0.999) continue;
        const other = end === 'a' ? v.b : v.a;
        const X = G.lineLine(other, P, now.a, now.b);
        if (X) { if (end === 'a') a = X; else b = X; changed = true; }
      }
      if (changed) setWallEnds(v.id, a, b);
    }
  }
}

// Walls whose heights overlap by a millimetre or more, as their joins ask (wallBase in plugins/arch-walls): two walls
// stacked storey on storey only touch, and do not join (one whose height cannot be told is taken to join).
export function sameHeights(v               , w               )          {
  const d = doc();
  const span = (e               ) => {
    const z0 = d.elev(e.baseLevel) + (e.baseOffset || 0);
    return [z0, Math.max(e.topLevel ? d.elev(e.topLevel) + (e.topOffset || 0) : z0 + (e.height || 3000), z0 + 1)];
  };
  const [a0, a1] = span(v), [b0, b1] = span(w);
  return !(Math.min(a1, b1) - Math.max(a0, b0) < 1);
}

// Change a wall's ends; hosted inserts keep their absolute position unless the wall translated.
export function setWallEnds(id        , a             , b             )       {
  const d = doc();
  const w = d.el(id);
  if (!w) return;
  if (!hasEnds(w)) { d.setEl(id, { a, b }); return; } // (a wall from a damaged file is given its ends)
  const dA = G.sub(a, w.a), dB = G.sub(b, w.b);
  const translated = G.eq(dA, dB, 0.01);
  d.setEl(id, { a, b });
  if (translated) return;
  if (w.bulge) {
    const A0 = arcFromBulge(w.a, w.b, w.bulge), A1 = arcFromBulge(a, b, w.bulge);
    const k = A0 && A1 ? A1.R / A0.R : 1;
    for (const h of alongOf(id)) d.setEl(h.id, { t: h.t * k });
    return;
  }
  const od = G.norm(G.sub(w.b, w.a));
  const nd = G.norm(G.sub(b, a));
  const L = G.dist(a, b);
  for (const h of alongOf(id)) {
    const P = G.add(w.a, G.mul(od, h.t));
    const t = G.dot(G.sub(P, a), nd);
    d.setEl(h.id, { t: G.clamp(t, 0, L) });
  }
}

// What is copied with these: what its class says goes with its host, edge profiles with their slab, and
// a ramp's railings with the ramp.
function withHosted(d     , ids                   )           {
  const hostSet = new Set(ids);
  const goes = (r            ) => hostSet.has(r.hostId          ) && !hostSet.has(r.id);
  return [...new Set([
    ...ids,
    ...[...d.elements()].filter((r) => goes(r) && classTrait(d, r.cat, 'copiesWithHost')).map((r) => r.id),
    ...d.byCat('slabEdge').filter(goes).map((r) => r.id),
    ...d.byCat('railing').filter((r) => goes(r) && d.el(r.hostId          )?.cat === 'ramp').map((r) => r.id),
  ])];
}

// Whether the copy of an element goes with its host: an insert, one placed by its host at an offset
// of its own (a tag), or a railing, a footing, a slab edge or one its class says goes with its host, on one.
function followsHost(d     , e            ) {
  return !!(e.hostId && isInsert(e)) || !!hostOffset(e)
    || !!((e.cat === 'railing' || e.cat === 'footing' || e.cat === 'slabEdge' || classTrait(d, e.cat, 'copiesWithHost')) && e.hostId);
}

// The copy of one that goes with its host: an insert goes in the copy of its host, or in the wall where
// its copy lands; the rest only with a copy of their host. False when it is not copied.
function copyHosted(d     , e            , c            , map                     , fn       )          {
  if (e.hostId && isInsert(e)) {
    // an insert: in the copy of its host, or in the wall where its copy lands
    if (map.has(e.hostId          )) c.hostId = map.get(e.hostId          );
    else {
      const hg = app.regen.get          (e.hostId          );
      if (!hg || e.t === undefined) return false;
      const target = fn(wallFrame(hg, e.t).p);
      const host = findHostWall(target, d.el(e.hostId          )?.baseLevel) || e.hostId;
      const hg2 = app.regen.get          (host          );
      if (!hg2) return false;
      c.hostId = host;
      c.t = G.clamp(wallProject(hg2, target).u, 0, hg2.L);
    }
    if (e.cat === 'door' && e.mark) c.mark = nextMark('door');
    return true;
  }
  if (!map.has(e.hostId          )) return false;
  c.hostId = map.get(e.hostId          );
  return true;
}

// The copy of one that does not go with a host: moved, its hosts and what it measures the copies where
// they are copied too, and a new name or number where it has one; on another storey when copied to one.
function copyFree(e            , c            , map                     , fn       , opts          ) {
  Object.assign(c, xfEl(e, fn, opts));
  // hosted by something that is copied too: by its copy (a cap's pile, a keynote on an element)
  if (e.hostId != null) c.hostId = Array.isArray(e.hostId) ? e.hostId.map((h        ) => map.get(h) || h) : map.get(e.hostId) || e.hostId;
  // a dimension of what is copied too measures the copies
  if (e.cat === 'dim' && c.refs) c.refs = c.refs.map((r        ) => (r.id && map.has(r.id) ? { ...r, id: map.get(r.id) } : r));
  if (e.cat === 'grid') { c.name = nextGridName(); app.lastGridName = c.name; }
  if (e.cat === 'room') { const n = Number(e.number) + 1; c.number = Number.isNaN(n) ? '' : String(n); }
  if (opts.levelId) {
    for (const k of ['levelId', 'baseLevel']) if (c[k]) c[k] = opts.levelId;
    if (c.topLevel && opts.topLevelId !== undefined) c.topLevel = opts.topLevelId;
  }
}

export function copyElements(ids                   , delta             , opts           = {})                      {
  const d = doc();
  const map = new Map                ();
  ids = withHosted(d, ids);
  // (one its class says goes with its host, whose host is not copied, is not copied)
  const hostLeft = (e            ) => e.hostId != null && !map.has(e.hostId          ) && !!classTrait(d, e.cat, 'copiesWithHost');
  const fn = opts.fn || ((q             ) => G.add(q, delta));
  // a host before what it hosts, and annotations (a tag, a dimension) after what they are of
  const rank = (id        ) => { const e = d.el(id); return (e?.viewId ? 2 : 0) + (e?.hostId ? 1 : 0); };
  const order = [...ids].sort((x, y) => rank(x) - rank(y));
  for (const id of order) {
    const e = d.el(id);
    if (!e || e.cat === 'level') continue;
    const c = structuredClone(e);
    c.id = d.newId(e.cat === 'grid' ? 'g' : 'e');
    delete c.pinned;
    // a view's own element copied to another storey goes into the same kind of view of that storey (none: it is not copied)
    if (e.viewId && opts.levelId) {
      const to = viewOnStorey(d.view(e.viewId), opts.levelId);
      if (!to) continue;
      c.viewId = to.id;
    }
    if (isForeign(e) && !e.viewId) {
      // an element of a plugin that is not loaded: the same record under a new id, with the copy's transform added to what
      // is pending on it, drawn from the same shape. (A copy to another storey stays on its storey and rises to the other.)
      // One its class said goes with its host is copied only with it, as where its plugin is loaded.
      if (hostLeft(e)) continue;
      const own = e.levelId || e.baseLevel;
      Object.assign(c, pendingPatch(e, fn, opts.levelId && own ? d.elev(opts.levelId) - d.elev(own) : 0));
      if (e.hostId != null) c.hostId = Array.isArray(e.hostId) ? e.hostId.map((h        ) => map.get(h) || h) : map.get(e.hostId) || e.hostId;
      d.addEl(c);
      const shape = d.shapes.get(id);
      if (shape) d.shapes.set(c.id, shape);
      map.set(id, c.id);
      continue;
    }
    if (followsHost(d, e)) { if (!copyHosted(d, e, c, map, fn)) continue; }
    else copyFree(e, c, map, fn, opts);
    if ((e.cat === 'column' || e.cat === 'beam') && e.mark) c.mark = '';
    // what a copy of this class needs changed before it is added (ops.onCopy in src/kernel/api.js)
    for (const fn of onCopy.of(e.cat)) fn(c, e, { doc: d             , map, opts });
    d.addEl(c);
    map.set(id, c.id);
  }
  remapGroupIds(map);
  return map;
}

// Copies of model group members belong to the copy of their group. A member copied without its
// group (only possible while that group is edited) stays in it; anywhere else it is ungrouped.
export function remapGroupIds(map                             )       {
  const d = doc();
  for (const dst of map.values()) {
    const c = d.el(dst);
    if (!c?.groupId) continue;
    if (map.has(c.groupId)) d.setEl(dst, { groupId: map.get(c.groupId) });
    else if (c.groupId !== app.groupEdit?.id) d.setEl(dst, { groupId: undefined, gk: undefined });
  }
}

export function rotateElements(ids                   , center             , ang        )       {
  const d = doc();
  const fn = (q             ) => G.rotate(q, ang, center);
  ids = withCarried(d, ids); // a host carries what it hosts
  for (const id of ids) {
    const e = d.el(id);
    // (an element placed by its host is not turned on its own: a door, a railing on a stair)
    if (!e || e.pinned || placedByHost(e) || e.cat === 'level') continue;
    if (isForeign(e) && !e.viewId) { d.setEl(id, pendingPatch(e, fn)); continue; } // its plugin is not loaded: kept on its record
    d.setEl(id, xfEl(e, fn, { rot: ang }));
  }
}

// The patch that mirrors element e by fn, a reflection about an axis at angle axisAng (model
// groups place their members through it too).
export function mirrorPatch(e               , fn       , axisAng        )        {
  const p = xfEl(e, fn, { mirror: axisAng });
  if (e.cat === 'wall' && hasEnds(e)) { p.a = fn(e.b); p.b = fn(e.a); }
  // an outline is reversed, so that it keeps its sense (what goes by its edges, as a roof's slopes do, its class
  // says through ops.transform: edge i of the outline is edge n - 2 - i of the reversed one)
  if (byOutline(e.cat) && e.boundary) p.boundary = e.boundary.map(fn).reverse();
  // (turned over about its own x axis, unless its class says how it turns over: ops.transform)
  if ((atPoint(e.cat) || e.cat === 'footing') && p.rot === undefined) p.rot = 2 * axisAng - (e.rot || 0);
  return p;
}

export function mirrorElements(ids                   , a             , b             , copy = true)                             {
  const d = doc();
  const fn = (q             ) => G.mirror(q, a, b);
  const axisAng = G.angle(G.sub(b, a));
  const patchFor = (e               ) => mirrorPatch(e, fn, axisAng);
  // what is turned over by the mirror's patch, in place or as a copy: not a tag or an insert (they follow their host)
  const ownPatch = (e               ) => e.cat !== 'level' && !hostOffset(e) && !(e.hostId && isInsert(e));
  if (!copy) {
    ids = withCarried(d, ids); // a host carries what it hosts
    for (const id of ids) {
      const e = d.el(id);
      if (!e || e.pinned || e.cat === 'level' || hostOffset(e)) continue; // (a tag is not mirrored on its own)
      if (isForeign(e) && !e.viewId) { d.setEl(id, pendingPatch(e, fn)); continue; } // its plugin is not loaded: kept on its record
      if (!ownPatch(e)) continue; // (an insert follows its host)
      const p = patchFor(e);
      d.setEl(id, p);
      if (e.cat === 'wall' && hasEnds(e)) {
        const L = G.dist(e.a, e.b);
        for (const h of alongOf(id)) d.setEl(h.id, { t: L - h.t, flipHand: !h.flipHand });
      }
    }
    return null;
  }
  const map = copyElements(ids, [0, 0], { fn });
  // each copy of what Mirror in place turns over (not what Copy adds of its own) is turned over as its element
  // would be (a class a plugin brought, as its ops.transform says), still referring to the copies it referred to
  const turned = new Set(withCarried(d, ids));
  for (const [src, dst] of map) {
    const e = d.el(src);
    const c = d.el(dst);
    if (!e || !c || isForeign(e)) continue; // (the copy of an element whose plugin is not loaded took the mirror as its pending transform)
    if (turned.has(src) && ownPatch(e)) {
      const p = patchFor(e);
      if (p.refs) p.refs = p.refs.map((r        ) => (r.id && map.has(r.id) ? { ...r, id: map.get(r.id) } : r)); // (a dimension of copies measures them)
      d.setEl(dst, p);
    }
    if (e.cat === 'wall' && hasEnds(e)) {
      const L = G.dist(e.a, e.b);
      for (const h of alongOf(src)) {
        const hc = map.get(h.id);
        if (hc) d.setEl(hc, { t: L - h.t, flipHand: !h.flipHand });
      }
    }
  }
  return map;
}

export function findHostWall(p    , levelId                )                {
  let best                                   = null;
  for (const w of doc().byCat('wall')) {
    if (levelId && w.baseLevel !== levelId) continue;
    const g = app.regen.get          (w.id);
    if (!g || g.curtain) continue;
    const pr = wallProject(g, p);
    if (pr.u < -1 || pr.u > g.L + 1) continue;
    if (pr.dist <= g.T / 2 + 2 && (!best || pr.dist < best.d)) best = { id: w.id, d: pr.dist };
  }
  return best?.id || null;
}

// ---------------------------------------------------------------- walls: split, trim, offset
export function splitWall(id        , p             )                {
  const d = doc();
  const w = d.el(id);
  if (!w || (w.cat !== 'wall' && !alongLine(w.cat)) || !hasEnds(w)) return null;
  if (mepRun(w.cat)) return splitRun(id, p);
  if (w.bulge) return splitArcWall(w, p);
  const pr = G.closestOnSeg(p, w.a, w.b);
  if (pr.t < 0.01 || pr.t > 0.99) return null;
  const X = pr.p;
  const L1 = G.dist(w.a, X);
  const nid = d.newId('e');
  d.addEl({ ...structuredClone(w), id: nid, a: X, b: w.b, mark: w.mark ? `${w.mark}b` : w.mark });
  d.setEl(id, { b: X });
  if (w.cat === 'wall') {
    for (const h of alongOf(id)) {
      if (h.t > L1) d.setEl(h.id, { hostId: nid, t: h.t - L1 });
    }
  }
  return nid;
}

// Split a curved wall at the angle of p; both halves keep the same centre and radius.
function splitArcWall(w                       , p             )                {
  const d = doc();
  const A = arcFromBulge(w.a, w.b, w.bulge);
  if (!A) return null;
  const sw = Math.abs(A.sweep);
  const f = arcParam(A, p) / sw;
  if (!(f > 0.01 && f < 0.99)) return null;
  const dir = Math.sign(A.sweep);
  const X = G.add(A.c, G.fromAngle(A.a0 + dir * sw * f, A.R));
  const g = app.regen.get(w.id);
  const L1 = g ? g.L * f : 0;
  const nid = d.newId('e');
  d.addEl({ ...structuredClone(w), id: nid, a: X, b: w.b, bulge: dir * Math.tan((sw * (1 - f)) / 4), mark: w.mark ? `${w.mark}b` : w.mark });
  d.setEl(w.id, { b: X, bulge: dir * Math.tan((sw * f) / 4) });
  for (const h of alongOf(w.id)) {
    if (h.t > L1) d.setEl(h.id, { hostId: nid, t: h.t - L1 });
  }
  return nid;
}

// Trim/extend two linear elements to their intersection, keeping the picked sides.
export function trimCorner(id1        , pick1             , id2        , pick2             )          {
  const d = doc();
  const e1 = d.el(id1), e2 = d.el(id2);
  if (!e1 || !e2 || !hasEnds(e1) || !hasEnds(e2) || e1.bulge || e2.bulge) return false;
  const X = G.lineLine(e1.a, e1.b, e2.a, e2.b);
  if (!X) return false;
  const fix = (e                       , pick             ) => {
    // keep the end on the picked side of the intersection
    const t = G.dot(G.sub(pick, X), G.sub(e.b, e.a));
    const keepA = t < 0;
    const a = keepA ? e.a : X, b = keepA ? X : e.b;
    if (e.cat === 'wall') setWallEnds(e.id, a, b); else d.setEl(e.id, { a, b });
  };
  fix(e1, pick1); fix(e2, pick2);
  return true;
}

// Trim/extend one element to a boundary element.
export function trimToBoundary(boundaryId        , id        , pick             )          {
  const d = doc();
  const bnd = d.el(boundaryId), e = d.el(id);
  if (!bnd || !e || !hasEnds(bnd) || !hasEnds(e) || bnd.bulge || e.bulge) return false;
  const X = G.lineLine(bnd.a, bnd.b, e.a, e.b);
  if (!X) return false;
  const da = G.dist(e.a, X), db = G.dist(e.b, X);
  const onSeg = G.closestOnSeg(X, e.a, e.b).d < 1;
  let a = e.a, b = e.b;
  if (onSeg) {
    // trim: keep the picked side
    const keepA = G.dot(G.sub(pick, X), G.sub(e.b, e.a)) < 0;
    if (keepA) b = X; else a = X;
  } else if (da < db) a = X; else b = X;
  if (e.cat === 'wall') setWallEnds(id, a, b); else d.setEl(id, { a, b });
  return true;
}

export function offsetCopy(id        , dist        , side        , copy = true)                            {
  const d = doc();
  const e = d.el(id);
  if (!e || !alongLine(e.cat) || !hasEnds(e)) return null;
  if (e.bulge) {
    // concentric copy: same angles and bulge, radius grows or shrinks
    const A = arcFromBulge(e.a, e.b, e.bulge);
    if (!A) return null;
    const k = dist * side * (e.bulge > 0 ? -1 : 1);
    if (A.R + k < 50) return null;
    const out = (q             ) => G.add(A.c, G.mul(G.norm(G.sub(q, A.c)), A.R + k));
    if (!copy) { setWallEnds(id, out(e.a), out(e.b)); return id; }
    const map = copyElements([id], [0, 0], { fn: out });
    return map.get(id);
  }
  const n = G.mul(G.perp(G.norm(G.sub(e.b, e.a))), dist * side);
  if (!copy) { d.setEl(id, { a: G.add(e.a, n), b: G.add(e.b, n) }); return id; }
  const map = copyElements([id], n);
  return map.get(id);
}

// ---------------------------------------------------------------- copy to storeys (Paste to Storeys)
export function pasteToLevels(ids                   , levelIds                   )           {
  const d = doc();
  const out           = [];
  const src = ids.map((id) => d.el(id)).filter(Boolean)                ;
  const srcLevel = src.map((e) => e.levelId || e.baseLevel || hostOf(d, e)?.baseLevel).find(Boolean);
  for (const lid of levelIds) {
    if (lid === srcLevel) continue;
    const above = d.levelAbove(lid);
    const map = copyElements(ids, [0, 0], { levelId: lid, topLevelId: above ? above.id : null });
    out.push(...map.values());
  }
  return out;
}

// ---------------------------------------------------------------- misc
/** The view of storey levelId of the same kind as view (a plan of the same kind: floor, ceiling...), where
 *  view is one of a storey's: where what is drawn in it goes when it is copied to that storey; else null. */
export function viewOnStorey(view                               , levelId        )                    {
  if (!view?.levelId) return null;
  if (view.levelId === levelId) return view;
  return [...doc().c.views.values()].find((v) => v.kind === view.kind && v.levelId === levelId && (v.sub || null) === (view.sub || null)) || null;
}

export function ensurePlanForLevel(levelId        )                         {
  const d = doc();
  return [...d.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === levelId);
}
