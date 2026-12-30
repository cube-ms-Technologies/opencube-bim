// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A wall's geometry: its plan base (location line, thickness, layers, lean), its ends where it
// meets other walls (mitred corners, tees, points where three or more meet, walls joined at different
// heights), its elevation shape
// with the openings of what it hosts and its edited outline, and a top or bottom connected to a
// roof, slab or ceiling. The wall maths others work from (a wall's frame, sections, arcs, plan
// bands) is in src/geometry/regen.js.
import * as G from '../../src/core/geom.js';
import * as C from '../../src/core/clip.js';
import { partFailed } from '../../src/plugin/geometry.js';
import { facade } from './facade.js';
import { wallFrame, interpProfile, taperSection, planBands, wallSection, arcFromBulge, arcParam, sig, typeLayers, layerThk } from '../../src/geometry/regen.js';
import type { BBox, PointLike } from '../../src/core/geom.js';
import type { Layer, Regen, Shape, Vec2, WallArc, WallBase, WallGeo, WallLean, WallLocation, WallTaperEnd } from '../../src/plugin/geometry.js';
import type { Doc, ElementRec, TypeRec } from '../../src/plugin/model.js';
import type { Change } from '../../src/plugin-api/declared.js';
import { wrapKey, wrapOf } from './parts.js';
import type { Wrap } from './parts.js';
import type { FacadeOf } from './facade.js';
import { entryIn, hasEnds } from '../../src/plugin/model.js';

const TOL = 2; // mm, endpoint coincidence for joins
const HOSTED = new Set(['door', 'window', 'opening']);
const MAX_TAPER = (60 * Math.PI) / 180;

/** A glazed facade type's grid (a wall type's `curtain`): its spacing, its profile bars and its panels. arch-curtain-walls reads the rest of it. */
export interface Curtain { vSpacing: number; hSpacing: number; mullionW: number; mullionD: number; mullionMat: string; panelMat: string; panelThk: number; [field: string]: unknown }
/** A wall's base (wallBase): what its record, its type and its storeys give, kept by the regen until the record changes. */
export interface WallB extends WallBase {
  /** Its bottom and its top. */
  z0: number;
  z1: number;
  /** Its type's grid where it is a glazed facade, else null. */
  curtain: Curtain | null;
  /** Its type. */
  type: TypeRec | undefined;
  /** At a height where it leans (wallAt): how far a corner there may be from where it is at the base. */
  leanShift?: number;
}
/** How one end of a wall ends (wallEnd): its left and right corners; what it joins ('node': walls that end at one point, 'tee': the face of a wall it butts into) and with which walls; hub: the point it runs through where three or more walls meet. */
export interface WallJoin { left: Vec2; right: Vec2; join: 'node' | 'tee' | null; with?: string[]; hub?: Vec2 }
/** An opening in a wall's elevation shape (u along it, z): a door, window or opening it hosts, or a glazed facade set into it (its edited outline: poly). */
export interface WallOpening { id: string; cat: string; u0: number; u1: number; z0: number; z1: number; poly?: Vec2[] }
/** A wall's geometry (wallGeo): its base, its corners and plan, its joins, the openings in it and its elevation shape. */
export interface WallG extends WallB, WallGeo {
  joinA: WallJoin;
  joinB: WallJoin;
  openings: WallOpening[];
  /** Its top where it runs under a roof, slab or ceiling: [u, z] along it. */
  topProfile: Vec2[] | null;
  shape2d: Shape[];
  /** Its finish layers turned in at its openings (parts.js), where its type says so. */
  wrap: Wrap | null;
  /** Where its left and its right face start and end, along it. */
  uL: number[];
  uR: number[];
  /** Its centre line's two ends. */
  center: Vec2[];
  /** Its base's height (z0 is its lowest point). */
  baseZ: number;
  /** It has an edited outline. */
  profiled: boolean;
  taper: { bot: WallTaperEnd; top: WallTaperEnd } | null;
  /** Its thickness at the bottom, at the top, and on average. */
  Tbot: number;
  Ttop: number;
  Tmean: number;
  bbox: BBox;
  sig: string;
  /** A glazed facade's grid, panels and profile bars, where arch-curtain-walls works them out (facade.of). */
  facade?: FacadeOf | null;
}
// The cells of the walls' grid a footprint covers (cellBox).
interface CellBox { x0: number; x1: number; y0: number; y1: number }
// The walls placed in the cells of a grid (wallGrid), kept on the regen: each cell's walls by id; each wall's base and cells
// (placed); the document revision and the regen's counter it was brought up to date at; the walls in the document's order, each
// one's place there (pos), and the places of the straight glazed facades (curtains).
interface WallGrid {
  doc: Doc;
  cells: Map<string, string[]>;
  placed: Map<string, { B: WallB; keys: string[] }>;
  /** The cells the placed walls are in, all walls together (MOST_CELLS). */
  keyCount: number;
  rev: number;
  counter: number;
  walls: readonly ElementRec[];
  pos: Map<string, number>;
  curtains: number[];
}
// The regen, with the walls' grid it keeps.
interface WallRegen extends Regen { wallGrid?: WallGrid }
// A side of a wall's end in plan (endInfo): a line through p along d, or a circle about c of radius r.
type Side = { p: Vec2; d: Vec2; c?: undefined; r?: undefined } | { c: Vec2; r: number; p?: undefined; d?: undefined };
// A wall's end in plan (endInfo): its point, the direction it leaves in (u), its two sides, its corners square to it, its thickness.
interface EndInfo { P: Vec2; u: Vec2; left: Side; right: Side; perpL: Vec2; perpR: Vec2; T: number }
// A wall at a node (nodeCorners): its id, its base and the end that is there.
interface NodePart { id: string; B: WallB; end: 'a' | 'b' }
// Its end at the node, with the angle it leaves at.
interface NodeEnd extends EndInfo { id: string; atA: boolean; ang: number }

// Straight walls: a -> b is the location line. Curved walls add `bulge` (DXF convention: the
// arc runs counter-clockwise from a to b when bulge > 0, |bulge| = tan(included angle / 4)).
// u = distance along the wall's centre line from its start; `profile` (edited elevation
// outline, z relative to the base) and openings make the wall's 2D elevation shape.
// The base comes from the wall's record alone (with its type and storeys): the regen keeps it until
// the record changes.
export function wallBase(regen: Regen, w: ElementRec): WallB {
  if (regen.base.has(w.id)) return regen.base.get(w.id) as WallB;
  const B = baseOf(regen, w);
  regen.base.set(w.id, B);
  return B;
}

function baseOf(regen: Regen, w: ElementRec): WallB {
  if (!hasEnds(w)) throw new Error(`wall ${w.id} has no ends`); // (from a damaged file: it is not built)
  const doc = regen.doc;
  const t = doc.type(w.typeId);
  const curtain: Curtain | null = t?.curtain || null;
  const layers: Layer[] = curtain
    ? [{ fn: 'structure', mat: curtain.panelMat, thk: layerThk(curtain.mullionD), core: true }]
    : typeLayers(t, 200);
  const T = layers.reduce((s, l) => s + l.thk, 0);
  let coreA = 0, coreB = T;
  const ci = layers.findIndex((l) => l.core);
  if (ci >= 0) {
    let li = ci;
    while (li + 1 < layers.length && layers[li + 1].core) li++;
    coreA = layers.slice(0, ci).reduce((s, l) => s + l.thk, 0);
    coreB = layers.slice(0, li + 1).reduce((s, l) => s + l.thk, 0);
  }
  const locOff = { center: T / 2, coreCenter: (coreA + coreB) / 2, finExt: 0, finInt: T, coreExt: coreA, coreInt: coreB }[(w.loc || 'center') as WallLocation] ?? T / 2;
  const { a, b } = w;
  const d = G.norm(G.sub(b, a));
  const n = G.perp(d);
  const s = w.flip ? -1 : 1;
  const extOff = s * locOff;
  const intOff = -s * (T - locOff);
  const leftOff = Math.max(extOff, intOff), rightOff = Math.min(extOff, intOff);
  const cOff = (leftOff + rightOff) / 2;
  const z0 = regen.elev(w.baseLevel) + (w.baseOffset || 0);
  const z1 = w.topLevel ? regen.elev(w.topLevel) + (w.topOffset || 0) : z0 + (w.height || 3000);
  let arc = arcFromBulge(a, b, w.bulge) as WallArc | null;
  if (arc) {
    arc.rc = arc.R + arc.sigma * cOff;
    arc.rL = arc.R + arc.sigma * leftOff;
    arc.rR = arc.R + arc.sigma * rightOff;
    if (Math.min(arc.rL, arc.rR) < 10) arc = null; // tighter than the wall is thick: draw it straight
  }
  const L = arc ? arc.rc * Math.abs(arc.sweep) : G.dist(a, b);
  const B: WallB = {
    a, b, d, n, L, T, s, extOff, intOff, layers, coreA, coreB, z0, z1: Math.max(z1, z0 + 1), curtain,
    leftOff, rightOff, cOff, type: t, arc,
  };
  B.lean = curtain ? null : wallLean(w, B);
  return B;
}

// The walls near a point, for the joins: a grid of the walls' base footprints (each grown by the join
// tolerance, its line's two ends with it), brought up to date when the records change (doc._rev): a wall
// whose base is not the one it was placed with is placed again, one no longer there is taken out. A wall
// joins another only at that one's ends or inside its base footprint (teeFace, below), so the walls a
// point is not near cannot join there; they come out in the document's order, as a scan of every wall
// gives them, so the joins are the same, found in a few walls instead of all of them.
const CELL = 2000; // mm
const cellOf = (P: PointLike) => `${Math.floor(P[0] / CELL)},${Math.floor(P[1] / CELL)}`;
// The cells of the grid walls are found in, at most, all walls together (MOST_CELLS): past it, a wall of
// more than FEW_CELLS is in every cell instead. A wall of a few cells always has its own, so that an
// ordinary wall is never compared with every other.
const MOST_CELLS = 1e6, FEW_CELLS = 100;
// the cells a wall's base footprint covers, { x0, x1, y0, y1 }, or null for every cell (one too large, or not finite)
function cellBox(B: WallB): CellBox | null {
  const pts = [B.a, B.b];
  if (B.arc) { const r = Math.max(B.arc.rL, B.arc.rR); pts.push([B.arc.c[0] - r, B.arc.c[1] - r], [B.arc.c[0] + r, B.arc.c[1] + r]); }
  else for (const off of [B.rightOff, B.leftOff]) pts.push(G.add(B.a, G.mul(B.n, off)), G.add(B.b, G.mul(B.n, off)));
  const g = TOL + 1;
  const x0 = Math.floor((Math.min(...pts.map((p) => p[0])) - g) / CELL), x1 = Math.floor((Math.max(...pts.map((p) => p[0])) + g) / CELL);
  const y0 = Math.floor((Math.min(...pts.map((p) => p[1])) - g) / CELL), y1 = Math.floor((Math.max(...pts.map((p) => p[1])) + g) / CELL);
  if (!G.walkable(x0, x1, y0, y1) || (x1 - x0 + 1) * (y1 - y0 + 1) > 1e5) return null;
  return { x0, x1, y0, y1 };
}
// the cells a wall is placed in: none for a glazed facade or a wall of no length, 'all' for every cell
function cellKeys(B: WallB): string[] {
  if (B.curtain || B.L < 1) return [];
  const box = cellBox(B);
  if (!box) return ['all'];
  const keys = [];
  for (let x = box.x0; x <= box.x1; x++) for (let y = box.y0; y <= box.y1; y++) keys.push(`${x},${y}`);
  return keys;
}
function wallGrid(regen: WallRegen): WallGrid {
  const doc = regen.doc;
  let grid = regen.wallGrid;
  // (and while the regen has dropped nothing since: an invalidate after a change made in a transaction)
  if (grid && grid.rev === doc._rev && grid.counter === regen.counter) return grid;
  if (!grid || grid.doc !== doc) grid = { doc, cells: new Map(), placed: new Map(), keyCount: 0 } as WallGrid; // placed: wall id -> { B, keys }
  const { cells, placed } = grid;
  const take = (id: string, keys: string[]) => { grid.keyCount -= keys.length; for (const k of keys) { const list = cells.get(k); if (!list) continue; list.splice(list.indexOf(id), 1); if (!list.length) cells.delete(k); } };
  const walls = doc.byCatShared('wall');
  const pos = new Map<string, number>(), curtains: number[] = [];
  walls.forEach((v, i) => {
    pos.set(v.id, i);
    const B = wallBase(regen, v);
    if (B.curtain && !B.arc) curtains.push(i);
    const was = placed.get(v.id);
    if (was && was.B === B) return;
    if (was) take(v.id, was.keys);
    let keys = cellKeys(B);
    if (keys.length > FEW_CELLS && grid.keyCount + keys.length > MOST_CELLS) keys = ['all'];
    grid.keyCount += keys.length;
    for (const k of keys) entryIn(cells, k, () => []).push(v.id);
    placed.set(v.id, { B, keys });
  });
  for (const [id, was] of placed) if (!pos.has(id)) { take(id, was.keys); placed.delete(id); }
  Object.assign(grid, { rev: doc._rev, counter: regen.counter, walls, pos, curtains });
  regen.wallGrid = grid;
  return grid;
}
/** Another project is open in the regen (docattach): the grid of the one before, which holds its walls, goes. */
export function forgetWallGrid(regen: WallRegen): void {
  if (regen.wallGrid && regen.wallGrid.doc !== regen.doc) delete regen.wallGrid;
}
// the walls that may join at point P, in the document's order
function wallsNear(regen: Regen, P: PointLike): ElementRec[] {
  const { walls, cells, pos } = wallGrid(regen);
  const here = cells.get(cellOf(P)) || [];
  const all = cells.get('all');
  const idx = (all ? [...new Set([...here, ...all])] : here).map((id) => pos.get(id)).filter((i) => i !== undefined).sort((a, b) => a - b);
  return idx.map((i) => walls[i]);
}

// Two walls whose heights do not overlap by a millimetre: they do not join (wallEnd), and neither is
// embedded in the other (wallGeo). Walls stacked storey on storey only touch.
const apart = (p: { z0: number; z1: number }, q: { z0: number; z1: number }) => Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0) < 1;

// The walls whose geometry may read the walls `changes` changed: the changed walls, the walls with an end
// in a cell such a wall's footprint covers (they may join it there: wallsNear), and where it is a straight
// glazed facade, the walls whose footprint shares a cell with its own (it may be embedded in them); in
// each case only those whose height overlaps the changed wall's (not apart), as the joins ask. Each
// changed wall counts as it was, as it is, and as the regen last read it (its base, kept until its record
// changes), so walls worked out in between are found too.
const MAX_CELLS = 1e6;
// A changed wall's base as wallsReading looks for the walls near it: its cells, its bottom and its top.
interface Reach extends CellBox { z0: number; z1: number }
export function wallsReading(regen: Regen, changes: readonly Change[]): Set<string> {
  const doc = regen.doc;
  const out = new Set<string>(), boxes: Reach[] = [], facades: Reach[] = [];
  let every = false;
  // a base that cannot be worked out (odd values in the record): every wall may read it
  const tryBase = (rec: ElementRec) => { try { return baseOf(regen, rec); } catch { return null; } };
  const tryBox = (B: WallB | null) => { try { return B && cellBox(B); } catch { return null; } };
  for (const ch of changes) {
    if (ch.coll !== 'elements') continue;
    const recs = [ch.before, ch.after, doc.el(ch.id)].filter((r) => r?.cat === 'wall');
    if (!recs.length) continue;
    out.add(ch.id);
    const bases = recs.map(tryBase);
    if (regen.base.has(ch.id)) bases.push(regen.base.get(ch.id) as WallB);
    for (const B of bases) {
      const box = tryBox(B);
      if (!B || !box) { every = true; break; }
      const reach = { ...box, z0: B.z0, z1: B.z1 };
      boxes.push(reach);
      if (B.curtain && !B.arc) facades.push(reach);
    }
    if (every) break;
  }
  // (the cells of many boxes, each with the boxes that cover it)
  let cells: Map<string, Reach[]> | null = null;
  if (!every && boxes.length > 64) {
    cells = new Map();
    for (const b of boxes) {
      if (cells.size + (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) > MAX_CELLS) { every = true; break; }
      for (let x = b.x0; x <= b.x1; x++) for (let y = b.y0; y <= b.y1; y++) {
        const k = `${x},${y}`, at = cells.get(k);
        if (at) at.push(b); else cells.set(k, [b]);
      }
    }
  }
  // the changed walls' boxes that cover the cell of point p
  const at = (p: unknown): Reach[] => {
    if (!Array.isArray(p)) return [];
    if (cells) return cells.get(cellOf(p)) || [];
    const x = Math.floor(p[0] / CELL), y = Math.floor(p[1] / CELL);
    return boxes.filter((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
  };
  const meets = (p: CellBox, q: CellBox | null) => !q || (p.x0 <= q.x1 && q.x0 <= p.x1 && p.y0 <= q.y1 && q.y0 <= p.y1);
  for (const w of doc.byCatShared('wall')) {
    if (every) { out.add(w.id); continue; }
    const near = [...at(w.a), ...at(w.b)];
    if (!near.length && !facades.length) continue;
    let B = null;
    try { B = wallBase(regen, w); } catch { out.add(w.id); continue; }
    if (near.some((b) => !apart(b, B))) { out.add(w.id); continue; }
    if (!B.curtain && !B.arc && facades.some((f) => !apart(f, B) && meets(f, tryBox(B)))) out.add(w.id);
  }
  return out;
}

// A wall's plan base at height z: a tapered or slanted wall's faces have moved there, a
// vertical wall is the same at every height.
export function wallAt(_regen: Regen, B: WallB, z: number): WallB {
  if (!B.lean) return B;
  const sec = taperSection(B, z);
  const extOff = B.extOff - B.s * sec.xE, intOff = B.extOff - B.s * sec.xI;
  const leftOff = Math.max(extOff, intOff), rightOff = Math.min(extOff, intOff);
  const arc = B.arc && { ...B.arc, rL: B.arc.R + B.arc.sigma * leftOff, rR: B.arc.R + B.arc.sigma * rightOff };
  const cOff = (leftOff + rightOff) / 2;
  // how far the wall has leaned here: a corner may move that much further from its base end
  return { ...B, extOff, intOff, leftOff, rightOff, cOff, T: leftOff - rightOff, arc, leanShift: Math.abs(cOff - (B.cOff ?? cOff)) + Math.abs(leftOff - rightOff - B.T) };
}

// Corners at one end of a wall; `z` (optional) solves the join at that height, for walls whose
// faces lean (they or the walls they meet are tapered or slanted).
export function wallEnd(regen: Regen, w: ElementRec, B0: WallB, which: 'a' | 'b', z: number | null = null): WallJoin {
  const at = (VB: WallB) => (z == null ? VB : wallAt(regen, VB, z));
  const B = at(B0);
  const info = endInfo(B, which);
  const P = info.P;
  const toWall = (lu: Vec2, ru: Vec2) => (which === 'a' ? { left: lu, right: ru } : { left: ru, right: lu });
  const def: WallJoin = { ...toWall(info.perpL, info.perpR), join: null };
  if (which === 'a' ? w.noJoinA : w.noJoinB) return def;
  if (B.curtain) return def;
  const parts: NodePart[] = [{ id: w.id, B, end: which }];
  const others: [ElementRec, WallB, WallB][] = [];
  for (const v of wallsNear(regen, P)) {
    if (v.id === w.id) continue;
    const VB0 = wallBase(regen, v);
    if (VB0.curtain || VB0.L < 1) continue;
    if (apart(B, VB0)) continue;
    const VB = at(VB0);
    others.push([v, VB0, VB]);
    if (G.eq(VB.a, P, TOL) && !v.noJoinA) parts.push({ id: v.id, B: VB, end: 'a' });
    else if (G.eq(VB.b, P, TOL) && !v.noJoinB) parts.push({ id: v.id, B: VB, end: 'b' });
  }
  if (parts.length >= 2) {
    const r = nodeCorners(parts);
    return { ...r, join: 'node', with: parts.filter((p) => p.id !== w.id).map((p) => p.id) };
  }
  const Q = G.add(P, G.mul(info.u, Math.min(B.L / 2, 500)));
  const wl = which === 'a' ? info.left : info.right, wr = which === 'a' ? info.right : info.left;
  const lim = B.T * 6 + 2000;
  for (const [v, VB0, VB] of others) {
    // the wall it butts into is found at its base; at other heights its face has moved
    let face = teeFace(VB0, P, Q, info.u);
    if (face && VB !== VB0) face = teeFace(VB, P, Q, info.u, true);
    if (!face) continue;
    const left = intersectCurves(wl, face, P), right = intersectCurves(wr, face, P);
    if (left && right && G.dist(left, P) < lim && G.dist(right, P) < lim) return { left, right, join: 'tee', with: [v.id] };
  }
  return def;
}

/**
 * An edited profile is a file's, as an outline is: held to an outline's counts, and its crossings with the
 * openings to MOST_CROSSINGS, before Clipper, which cannot be stopped once started, is given it. Throws why not.
 */
function checkProfile(outer: Vec2[], holes: Vec2[][], opRects: Vec2[][]) {
  const n = (x: number) => x.toLocaleString('en');
  const all = outer.length + holes.reduce((t, hh) => t + hh.length, 0);
  const many = outer.length > G.MOST_RING_POINTS || holes.length > G.MOST_RINGS || holes.some((hh) => hh.length > G.MOST_RING_POINTS);
  if (many || all > G.MOST_OUTLINE_POINTS) {
    throw new Error(`its edited profile has more points or holes than can be worked out (${n(G.MOST_RING_POINTS)} points,`
      + ` ${n(G.MOST_RINGS)} holes, ${n(G.MOST_OUTLINE_POINTS)} points in all), so it is not drawn`);
  }
  if (G.crossings([outer, ...holes, ...opRects], G.MOST_CROSSINGS) > G.MOST_CROSSINGS) {
    throw new Error(`its edited profile and openings cross one another more than the ${n(G.MOST_CROSSINGS)} times they may, so it is not drawn`);
  }
}

/** A wall's or a facade's edited profile, as its record holds it. */
interface Profile { outer: Vec2[]; holes?: Vec2[][] | null }
/**
 * The openings of a wall without those for a facade set in it whose edited profile cannot be cut out of it: one
 * that is held to an outline's counts on its own, as on a facade standing alone (which is not drawn then), and all
 * of them where they have too many points, or cross one another and the wall's outline too often, together. The
 * wall is drawn without the opening, and says so. `rings`: the wall's outline and holes.
 */
function facadesCut(openings: WallOpening[], profiles: Map<WallOpening, Profile>, rings: Vec2[][]): WallOpening[] {
  if (!profiles.size) return openings;
  const uncut = (err: unknown) => partFailed('the opening for a glazed facade set in it is not cut', err);
  let kept = openings.filter((o) => {
    const p = profiles.get(o);
    if (!p) return true;
    try { checkProfile(p.outer, (p.holes || []).filter((h) => h.length >= 3), []); return true; } catch (err) { uncut(err); return false; }
  });
  const polys = kept.flatMap((o) => (o.poly ? [o.poly] : []));
  if (!polys.length) return kept;
  const n = (x: number) => x.toLocaleString('en');
  if ([...rings, ...polys].reduce((t, r) => t + r.length, 0) > G.MOST_OUTLINE_POINTS) {
    uncut(`its outline and the edited profiles of the facades in it have more than ${n(G.MOST_OUTLINE_POINTS)} points in all`);
    kept = kept.filter((o) => !o.poly);
  } else if (G.crossings([...rings, ...kept.map(openingRing)], G.MOST_CROSSINGS) > G.MOST_CROSSINGS) {
    uncut(`the edited profiles of the facades in it cross its outline, its openings or one another more than ${n(G.MOST_CROSSINGS)} times`);
    kept = kept.filter((o) => !o.poly);
  }
  return kept;
}
const openingRing = (o: WallOpening): Vec2[] => o.poly || [[o.u0, o.z0], [o.u1, o.z0], [o.u1, o.z1], [o.u0, o.z1]];

// The finishes a wall turns in, as its type says: at its openings, and at its ends that no other wall covers (one that joins
// nothing, or only glazing), each given to wrapOf as an outline just past it.
function wrapsOf(regen: Regen, B: WallB, a: WallJoin, b: WallJoin, outer: Vec2[], openings: Vec2[][], shape2d: Shape[]): Wrap | null {
  if (B.curtain || !(B.type?.wrapOpenings || B.type?.wrapEnds)) return null;
  const bare = (j: WallJoin) => !j.join || (j.with ?? []).every((id) => { const v = regen.doc.el(id); return !v || !!wallBase(regen, v).curtain; });
  const { minY, maxY } = G.bbox(outer);
  const past = (u0: number, u1: number): Vec2[] => [[u0, minY - 10], [u1, minY - 10], [u1, maxY + 10], [u0, maxY + 10]];
  return wrapOf(B.type, B.layers, B.T, shape2d, openings, [...(bare(a) ? [past(-20, 0)] : []), ...(bare(b) ? [past(B.L, B.L + 20)] : [])]);
}

export function wallGeo(regen: Regen, w: ElementRec): WallG | null {
  const B = wallBase(regen, w);
  if (B.L < 1) return null;
  let ea = wallEnd(regen, w, B, 'a');
  let eb = wallEnd(regen, w, B, 'b');
  // Leaning faces (this wall's, or those of a wall it joins): the corners move with height.
  // Faces are planes, so solving the joins at the bottom and the top gives every height between.
  let taper: { bot: WallTaperEnd; top: WallTaperEnd } | null = null;
  // (Hs, He: the point an end runs through where three or more walls meet there and none goes on
  // through it: nodeCorners)
  const hubs = (a: WallJoin, b: WallJoin) => ({ ...(a.hub && { Hs: a.hub }), ...(b.hub && { He: b.hub }) });
  const leans = !!B.lean || [...(ea.with || []), ...(eb.with || [])].some((id) => { const v = regen.doc.el(id); return v && wallBase(regen, v).lean; });
  if (leans) {
    ea = wallEnd(regen, w, B, 'a', B.z0); eb = wallEnd(regen, w, B, 'b', B.z0);
    const ta = wallEnd(regen, w, B, 'a', B.z1), tb = wallEnd(regen, w, B, 'b', B.z1);
    taper = {
      bot: { z: B.z0, Ls: ea.left, Rs: ea.right, Le: eb.left, Re: eb.right, ...hubs(ea, eb), sec: taperSection(B, B.z0) },
      top: { z: B.z1, Ls: ta.left, Rs: ta.right, Le: tb.left, Re: tb.right, ...hubs(ta, tb), sec: taperSection(B, B.z1) },
    };
  }
  const Ls = ea.left, Rs = ea.right, Le = eb.left, Re = eb.right;
  const hub = hubs(ea, eb);
  const bands = planBands(B, { Ls, Rs, Le, Re, ...hub }, taper ? taper.bot.sec : taperSection(B, B.z0));
  const poly = bands.poly;
  const layerPolys = bands.layers;
  const u = (p: PointLike) => G.dot(G.sub(p, B.a), B.d);
  const baseElev = regen.elev(w.baseLevel);
  let openings: WallOpening[] = [];
  const profiles = new Map<WallOpening, Profile>(); // (the edited profile of the facade an opening is cut to)
  for (const h of regen.hostedOf(w.id)) {
    if (!HOSTED.has(h.cat) || h.t === undefined) continue;
    const sz = regen.openingSize(h);
    const z0 = baseElev + (h.sill ?? 0);
    openings.push({ id: h.id, cat: h.cat, u0: h.t - sz.w / 2, u1: h.t + sz.w / 2, z0, z1: z0 + sz.h });
  }
  // Glazed facades drawn inside a wall are embedded: they cut an opening in it.
  if (!B.curtain && !B.arc) {
    const { walls, curtains } = wallGrid(regen); // (the straight facades only: no other wall is embedded)
    for (const v of curtains.map((i) => walls[i])) {
      if (v.id === w.id) continue;
      const VB = wallBase(regen, v);
      if (!VB.curtain || VB.arc || Math.abs(G.cross(B.d, VB.d)) > 0.02) continue;
      const ca = G.add(VB.a, G.mul(VB.n, VB.cOff)), cb = G.add(VB.b, G.mul(VB.n, VB.cOff));
      const sa = G.sideDist(ca, B.a, B.b) - B.cOff, sb = G.sideDist(cb, B.a, B.b) - B.cOff;
      if (Math.abs(sa) > B.T / 2 + 1 || Math.abs(sb) > B.T / 2 + 1) continue;
      let u0 = Math.min(u(ca), u(cb)), u1 = Math.max(u(ca), u(cb));
      u0 = Math.max(u0, 0); u1 = Math.min(u1, B.L);
      if (u1 - u0 < 10) continue;
      const z0 = Math.max(VB.z0, B.z0), z1 = Math.min(VB.z1, B.z1);
      if (z1 - z0 < 10) continue;
      const op: WallOpening = { id: v.id, cat: 'curtain', u0, u1, z0, z1 };
      // a facade with an edited outline cuts that outline out
      const vp = v.profile;
      if (vp?.outer && vp.outer.length >= 3) {
        const sc = vp.L ? VB.L / vp.L : 1, sgn = G.dot(VB.d, B.d) > 0 ? 1 : -1, ua = u(ca);
        op.poly = vp.outer.map(([uu, zz]: Vec2) => [ua + sgn * uu * sc, VB.z0 + zz]);
        profiles.set(op, vp as Profile);
      }
      openings.push(op);
    }
  }
  // Connect Top/Bottom: the top runs under the roof, slab or ceiling it is connected to, the
  // bottom over the one it stands on (where the wall is under or over it; elsewhere its own height)
  const topProfile = w.attachTop ? attachProfile(regen, w, B, w.attachTop, 'top') : null;
  const baseProfile = w.attachBase ? attachProfile(regen, w, B, w.attachBase, 'base') : null;
  // Elevation shape in (u, z): edited profile, connected top and bottom or a rectangle, minus openings.
  let outer: Vec2[], holes: Vec2[][] = [];
  const wp = w.profile;
  if (wp?.outer && wp.outer.length >= 3) {
    const sc = wp.L ? B.L / wp.L : 1;
    outer = wp.outer.map(([uu, zz]: Vec2) => [uu * sc, B.z0 + zz]);
    holes = (wp.holes || []).filter((hh: Vec2[]) => hh.length >= 3).map((hh: Vec2[]) => hh.map(([uu, zz]) => [uu * sc, B.z0 + zz]));
  } else if (topProfile || baseProfile) {
    const bottom = baseProfile || [[0, B.z0], [B.L, B.z0]];
    const zb = (uu: number) => interpProfile(bottom, uu);
    // the top never comes below the bottom
    const top = (topProfile || [[0, B.z1], [B.L, B.z1]]).map(([uu, zz]) => [uu, Math.max(zz, zb(uu) + 1)]);
    outer = [...bottom, ...[...top].reverse()];
  } else outer = [[0, B.z0], [B.L, B.z0], [B.L, B.z1], [0, B.z1]];
  openings = facadesCut(openings, profiles, [outer, ...holes]);
  const opRects = openings.map(openingRing);
  if (wp?.outer && wp.outer.length >= 3) checkProfile(outer, holes, opRects);
  const shape2d: Shape[] = opRects.length || holes.length ? C.difference([{ outer, holes }], opRects) : [{ outer: G.ccw(outer), holes: [] }];
  const zs = outer.map((p) => p[1]);
  const center: Vec2[] = B.arc
    ? [G.add(B.arc.c, G.fromAngle(B.arc.a0, B.arc.rc)), G.add(B.arc.c, G.fromAngle(B.arc.a0 + B.arc.sweep, B.arc.rc))]
    : [G.add(B.a, G.mul(B.n, B.cOff)), G.add(B.b, G.mul(B.n, B.cOff))];
  const g = {
    ...B, poly, Ls, Le, Re, Rs, ...hub, joinA: ea, joinB: eb, layerPolys, openings, topProfile, shape2d,
    wrap: wrapsOf(regen, B, ea, eb, outer, opRects, shape2d),
    uL: B.arc ? [0, B.L] : [u(Ls), u(Le)], uR: B.arc ? [0, B.L] : [u(Rs), u(Re)], center,
    // (the lowest and highest point not by spreading the outline's: it may have more points than a call takes)
    z0: zs.reduce((a, b) => Math.min(a, b), Infinity), z1: zs.reduce((a, b) => Math.max(a, b), -Infinity), baseZ: B.z0, profiled: !!w.profile, taper,
  } as WallG;
  // thickness at the bottom and the top (they differ on a tapered wall), and on average
  g.Tbot = taper ? taper.bot.sec.xI - taper.bot.sec.xE : B.T;
  g.Ttop = taper ? taper.top.sec.xI - taper.top.sec.xE : B.T;
  g.Tmean = (g.Tbot + g.Ttop) / 2;
  g.bbox = G.bbox(taper ? [...poly, ...wallSection(g, g.z0).poly, ...wallSection(g, g.z1).poly] : poly);
  g.sig = sig([poly, g.z0, g.z1, layerPolys.map((l) => [l.mat, l.poly]), shape2d, B.curtain && [w.typeId, regen.doc.type(w.typeId)?.curtain, w.facade], B.arc && [B.arc.c, B.arc.R], taper && [taper.top.Ls, taper.top.Rs, taper.top.Le, taper.top.Re], wrapKey(g.wrap)]);
  if (B.curtain) facade.of?.(regen, w, g); // its grid, panels and profile bars, where facades are loaded (facade.js)
  return g;
}

// Where a wall's top (end 'top') or bottom ('base') meets the roof, slab or ceiling `id`, as [u, z]
// along the wall: under (over) it the element's underside (top), elsewhere the wall's own top
// (bottom). The height steps where the wall crosses the element's edges.
export function attachProfile(regen: Regen, _w: ElementRec, B: WallB, id: string, end: 'top' | 'base' = 'top'): Vec2[] | null {
  const S = regen.surfaceAt(id, end === 'top' ? 'under' : 'over');
  if (!S) return null;
  const own = end === 'top' ? B.z1 : B.z0;
  const out: Vec2[] = [];
  if (B.arc) {
    const n = Math.min(G.MOST_STEPS, Math.max(8, Math.ceil(B.L / 250)));
    for (let i = 0; i <= n; i++) {
      const uu = (B.L * i) / n;
      const z = S.z(wallFrame(B, uu).p);
      out.push([uu, z == null ? own : z]);
    }
    return out;
  }
  const c0 = G.add(B.a, G.mul(B.n, B.cOff)), c1 = G.add(B.b, G.mul(B.n, B.cOff));
  const ts = new Set([0, 1]);
  const eps = Math.min(1e-4, 0.5 / Math.max(B.L, 1)); // half a millimetre either side of an edge
  for (const pts of S.loops) {
    for (let i = 0; i < pts.length; i++) {
      const r = G.segSeg(c0, c1, pts[i], pts[(i + 1) % pts.length]);
      if (r) for (const t of [r.t - eps, r.t + eps]) ts.add(Math.max(0, Math.min(1, t)));
    }
  }
  for (const t of [...ts].sort((x, y) => x - y)) {
    const z = S.z(G.lerp(c0, c1, t));
    out.push([t * B.L, z == null ? own : z]);
  }
  return out;
}

// ---------------------------------------------------------------- a wall's lean
function wallLean(w: ElementRec, B: WallB): WallLean | null {
  const ang = (a: unknown) => Math.max(-MAX_TAPER, Math.min(MAX_TAPER, Number(a) || 0));
  let kE = 0, kI = 0;
  if (w.xsec === 'tapered') { kE = Math.tan(ang(w.taperExt)); kI = Math.tan(ang(w.taperInt)); }
  else if (w.xsec === 'slanted') { const k = Math.tan(ang(w.slant)); kE = -k; kI = k; }
  if (Math.abs(kE) < 1e-6 && Math.abs(kI) < 1e-6) return null;
  const zr = w.xsec === 'tapered' && w.widthAt === 'top' ? B.z1 : B.z0;
  // the thin end keeps at least 10 mm: steeper tapers are eased off to that
  const thin = Math.min(...[B.z0, B.z1].map((z) => B.T - (kE + kI) * (z - zr)));
  if (thin < 10) {
    // (a wall no thicker than that, or one the lean does not thin, has nothing to ease: it stands upright)
    if (!(B.T > 10) || !(B.T - thin > 1e-9)) return null;
    const f = (B.T - 10) / (B.T - thin); kE *= f; kI *= f;
  }
  return { kE, kI, zr };
}

// ---------------------------------------------------------------- joins
// Plan description of a wall end: outgoing direction u and the two side curves (left/right of u).
function endInfo(B: WallB, end: 'a' | 'b'): EndInfo {
  const atA = end === 'a';
  const P = atA ? B.a : B.b;
  if (B.arc) {
    const A = B.arc;
    const ang = atA ? A.a0 : A.a0 + A.sweep;
    const sg = A.sweep >= 0 ? 1 : -1;
    const tan = [-Math.sin(ang) * sg, Math.cos(ang) * sg];
    const u = atA ? tan : G.mul(tan, -1);
    const rl = atA ? A.rL : A.rR, rr = atA ? A.rR : A.rL;
    const left: Side = { c: A.c, r: rl }, right: Side = { c: A.c, r: rr };
    const radial = [Math.cos(ang), Math.sin(ang)];
    return { P, u, left, right, perpL: G.add(A.c, G.mul(radial, rl)), perpR: G.add(A.c, G.mul(radial, rr)), T: B.T };
  }
  const u = atA ? B.d : G.mul(B.d, -1);
  const lo = atA ? B.leftOff : -B.rightOff, ro = atA ? B.rightOff : -B.leftOff;
  const pu = G.perp(u);
  const pl = G.add(P, G.mul(pu, lo)), pr = G.add(P, G.mul(pu, ro));
  const left: Side = { p: pl, d: u }, right: Side = { p: pr, d: u };
  return { P, u, left, right, perpL: pl, perpR: pr, T: B.T };
}

function lineCircle(p: PointLike, d: PointLike, c: PointLike, r: number): Vec2[] {
  const dn = G.norm(d);
  const f = G.sub(p, c);
  const b = G.dot(dn, f);
  const disc = b * b - (G.dot(f, f) - r * r);
  if (disc < 0) return [];
  const q = Math.sqrt(disc);
  return [G.add(p, G.mul(dn, -b - q)), G.add(p, G.mul(dn, -b + q))];
}

function circleCircle(c0: PointLike, r0: number, c1: PointLike, r1: number): Vec2[] {
  const D = G.dist(c0, c1);
  if (D < 1e-6 || D > r0 + r1 || D < Math.abs(r0 - r1)) return [];
  const a = (r0 * r0 - r1 * r1 + D * D) / (2 * D);
  const h = Math.sqrt(Math.max(0, r0 * r0 - a * a));
  const m = G.add(c0, G.mul(G.sub(c1, c0), a / D));
  const off = G.mul(G.perp(G.norm(G.sub(c1, c0))), h);
  return [G.add(m, off), G.sub(m, off)];
}

// Intersection of two side curves ({p, d} lines or {c, r} circles) nearest to `near`.
function intersectCurves(A: Side, B: Side, near: PointLike): Vec2 | null {
  let pts: Vec2[];
  if (A.d && B.d) { const X = G.lineIntersect(A.p, A.d, B.p, B.d); pts = X ? [X] : []; }
  else if (A.d || B.d) { const [L, K] = A.d ? [A, B] : [B, A]; pts = L.d && K.c ? lineCircle(L.p, L.d, K.c, K.r) : []; }
  else pts = circleCircle(A.c, A.r, B.c, B.r);
  let best: Vec2 | null = null;
  for (const p of pts) if (!best || G.dist(p, near) < G.dist(best, near)) best = p;
  return best;
}

// The face of wall VB that a wall ending at P (heading into Q) abuts, when P lies along VB.
// `found`: the abutment was already established (at the base); just give the face.
function teeFace(VB: WallB, P: PointLike, Q: PointLike, u: PointLike, found = false): Side | null {
  if (!VB.arc) {
    if (!found) {
      if (Math.abs(G.cross(u, VB.d)) < 0.08) return null;
      const pr = G.projectOnLine(P, VB.a, VB.b);
      const tl = pr.t * VB.L;
      if (tl < TOL || tl > VB.L - TOL) return null;
      const sd = G.sideDist(P, VB.a, VB.b);
      if (Math.abs(sd - VB.cOff) > VB.T / 2 + TOL) return null;
    }
    const faceOff = G.sideDist(Q, VB.a, VB.b) > VB.cOff ? VB.leftOff : VB.rightOff;
    return { p: G.add(VB.a, G.mul(VB.n, faceOff)), d: VB.d };
  }
  const A = VB.arc;
  if (!found) {
    const rp = G.dist(P, A.c);
    if (rp < Math.min(A.rL, A.rR) - TOL || rp > Math.max(A.rL, A.rR) + TOL) return null;
    const ang = arcParam(A, P);
    if (ang * A.rc < TOL || ang * A.rc > VB.L - TOL) return null;
    if (Math.abs(G.dot(u, G.norm(G.sub(P, A.c)))) < 0.08) return null;
  }
  return { c: A.c, r: G.dist(Q, A.c) > A.rc ? Math.max(A.rL, A.rR) : Math.min(A.rL, A.rR) };
}

// Mitered corners for walls meeting at one node, and `hub`, the point the end runs through where three
// or more meet and none goes on through the point (below). parts[0] is the wall being solved.
function nodeCorners(parts: NodePart[]): { left: Vec2; right: Vec2; hub?: Vec2 } {
  const info = parts.map((p): NodeEnd => {
    const e = endInfo(p.B, p.end);
    return { ...e, id: p.id, atA: p.end === 'a', ang: Math.atan2(e.u[1], e.u[0]) };
  });
  const self = info[0];
  const P = self.P;
  const sorted = [...info].sort((x, y) => x.ang - y.ang);
  const k = sorted.length;
  const i = sorted.indexOf(self);
  const next = sorted[(i + 1) % k], prev = sorted[(i - 1 + k) % k];
  const maxT = Math.max(...info.map((x) => x.T));
  // a leaning wall's corners move in or out with height: allow for that as well as for the mitre
  const lean = Math.max(0, ...parts.map((p) => p.B.leanShift || 0));
  const corner = (A: NodeEnd, Bp: NodeEnd) => {
    let th = Bp.ang - A.ang;
    while (th <= 0) th += Math.PI * 2;
    while (th > Math.PI * 2) th -= Math.PI * 2;
    if (th < 0.05 || th > Math.PI * 2 - 0.05 || Math.abs(th - Math.PI) < 0.02) return null;
    const X = intersectCurves(A.left, Bp.right, P);
    if (!X || G.dist(X, P) > maxT * 4 + 1000 + 2 * lean) return null;
    return X;
  };
  // Three or more walls at a point, two of them running straight through (opposite ways, in line) with at
  // most one other wall on either side, as at a T or an X: that pair goes on as one wall, square at the
  // point, and the others end against its faces. (Mitred one to the next, they left the middle of the point
  // to no wall: a gap, which also broke the rooms there.) The pair is the first in the order of the walls'
  // ids, so each wall at the point finds the same one. (With two others or more on one side, those would
  // leave a gap between them and its face: such a point is filled from the point itself, below.)
  const byId = [...info].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  let through: NodeEnd[] | null = null;
  if (k >= 3) {
    const inLine = (x: NodeEnd, y: NodeEnd) => { let th = Math.abs(y.ang - x.ang) % (Math.PI * 2); th = Math.min(th, Math.PI * 2 - th); return Math.abs(th - Math.PI) < 0.02; };
    for (let a = 0; a < k && !through; a++) for (let b = a + 1; b < k; b++) if (inLine(byId[a], byId[b])) { through = [byId[a], byId[b]]; break; }
    if (through) {
      const pair = through;
      const side = (x: NodeEnd) => G.cross(pair[0].u, x.u) > 0;
      const others = info.filter((x) => !pair.includes(x));
      if (others.filter(side).length > 1 || others.filter((x) => !side(x)).length > 1) through = null;
    }
    if (through?.includes(self)) return self.atA ? { left: self.perpL, right: self.perpR } : { left: self.perpR, right: self.perpL };
  }
  const leftU = (k > 1 && next !== self ? corner(self, next) : null) || self.perpL;
  const rightU = (k > 1 && prev !== self ? corner(prev, self) : null) || self.perpR;
  // Convert from "left/right of outgoing direction" to the wall's own left/right.
  const r: { left: Vec2; right: Vec2; hub?: Vec2 } = self.atA ? { left: leftU, right: rightU } : { left: rightU, right: leftU };
  // Three or more walls and no such pair (a Y, or more walls at uneven angles): each wall's end runs from
  // one corner in to the point and out to the other corner, so the walls fill the point between them, each
  // up to the lines it shares with its neighbours. The point is the end of the first wall in the order of
  // the ids, so every wall at the point takes the same one (their ends may differ by the join tolerance).
  // Where a leaning wall has moved off that point at this height, it is the middle of the corners the
  // walls make with one another instead (the same for each wall: summed from that first wall round).
  if (k >= 3 && !through) {
    const N = byId[0].P;
    const offOf = (B: WallB) => (B.arc ? B.arc.sigma * (G.dist(N, B.arc.c) - B.arc.R) : G.dot(G.sub(N, B.a), B.n));
    if (parts.every((p) => { const off = offOf(p.B); return off >= p.B.rightOff - TOL && off <= p.B.leftOff + TOL; })) r.hub = N;
    else {
      const from = sorted.indexOf(byId[0]);
      const xs = sorted.map((_, j) => corner(sorted[(from + j) % k], sorted[(from + j + 1) % k]));
      const met = xs.filter((x) => x != null);
      if (met.length === xs.length) r.hub = [met.reduce((s, x) => s + x[0], 0) / k, met.reduce((s, x) => s + x[1], 0) / k];
    }
  }
  return r;
}
