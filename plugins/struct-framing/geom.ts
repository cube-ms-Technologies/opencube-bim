// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of columns, pillars and beams: a section profile from the type, a column between its
// storeys, a beam between its ends, trimmed at the columns it frames into and changed at its ends by
// what other plugins say (regen.modify: steel connections); and their 3D parts.
import * as G from '../../src/core/geom.js';
import { modsOf, sig } from '../../src/geometry/regen.js';
import { prism, sweep } from '../../src/plugin/geometry.js';
import type { BBox, Vec2 } from '../../src/core/geom.js';
import type { GeoMods } from '../../src/plugin/geometry.js';
import type { ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import { entryIn, hasEnds, hasPoint } from '../../src/plugin/model.js';

/** A column's section, in its plan (mm, about its point): its outline, its holes, its width and depth. */
export interface Profile { outer: Vec2[]; holes: Vec2[][]; w: number; h: number }
/** A column's or a pillar's geometry: where it stands, its outline in plan, and the heights it spans. */
export interface ColumnGeo {
  p: Vec2; rot: number; outer: Vec2[]; holes: Vec2[][]; z0: number; z1: number; shape: string; mat: string; prof: Profile;
  bbox?: BBox; sig?: string;
}
/** A beam's section: across the beam (v) and down from its top (its top at 0), with its width and depth. */
export interface BeamProfile { width: number; depth: number; outer: Vec2[]; holes: Vec2[][] }
/** A beam before it is trimmed (what regen.modify is given as raw): its type, its section, the heights and plan points of its ends. */
export interface BeamRaw {
  t: TypeRecord | undefined; prof: BeamProfile; zA: number; zB: number; a: Vec2; b: Vec2;
  /** The heights of its ends once they are trimmed (beamGeo sets them). */
  zA2?: number; zB2?: number;
}
/** A cope at a beam's end (regen.modify: steel connections), and the end it is at. */
export interface Cope { end: string; [field: string]: unknown }
/** A beam's geometry: its ends trimmed and offset, its direction and normal, its section and footprint, and the heights it spans. */
export interface BeamGeo {
  a: Vec2; b: Vec2; axisA: Vec2; axisB: Vec2; d: Vec2; n: Vec2; zA: number; zB: number; prof: BeamProfile; mat: string; foot: Vec2[];
  z0: number; z1: number; L: number; shape: string;
  bbox?: BBox; sig?: string;
  /** What other classes changed at its ends (regen.modify), by end. */
  ends?: GeoMods;
  copes?: Cope[];
  /** The sizes of an I or C section a cope cuts, and where its web is. */
  sec?: { d: number; bf: number; tw: number; tf: number; web: number };
}
// Where a beam's end crosses an edge of an outline (G.segSeg): the point, and how far along the beam and the edge.
interface Crossing { p: Vec2; t: number; u: number }
// What can trim a beam's end: a column's outline or a beam's footprint, and the heights it spans.
interface FramingItem { el: ElementRecord; column: boolean; outer: Vec2[]; z0: number; z1: number }
// The framing by cell of the grid (and 'all' for what is too big for it), as indices into items.
interface FramingGrid { rev: number; counter: number; items: FramingItem[]; cells: Map<string, number[]> }

/** A steel section's sizes (mm): what a type from a damaged file leaves out reads as a C 200 x 75's. */
const steel = (t: TypeRecord | null | undefined) => ({ d: t?.d || 200, bf: t?.bf || 75, tw: t?.tw || 6, tf: t?.tf || 10, t: t?.t || 10 });

export function profileOf(_regen: Regen, t: TypeRecord | null | undefined): Profile {
  const shape = t?.shape || 'rect';
  if (shape === 'round') {
    const r = (t?.d || 300) / 2, pts: Vec2[] = [];
    for (let i = 0; i < 32; i++) pts.push(G.fromAngle((i / 32) * Math.PI * 2, r));
    return { outer: pts, holes: [], w: r * 2, h: r * 2 };
  }
  if (shape === 'I') {
    const { d, bf, tw, tf } = steel(t);
    const x = bf / 2, y = d / 2, w = tw / 2;
    return {
      outer: [[-x, -y], [x, -y], [x, -y + tf], [w, -y + tf], [w, y - tf], [x, y - tf], [x, y], [-x, y], [-x, y - tf], [-w, y - tf], [-w, -y + tf], [-x, -y + tf]],
      holes: [], w: bf, h: d,
    };
  }
  if (shape === 'C') {
    // channel: web on the -x side, toes towards +x
    const { d, bf, tw, tf } = steel(t), x = bf / 2, y = d / 2;
    return { outer: [[-x, -y], [x, -y], [x, -y + tf], [-x + tw, -y + tf], [-x + tw, y - tf], [x, y - tf], [x, y], [-x, y]], holes: [], w: bf, h: d };
  }
  if (shape === 'L') {
    // angle: heel at (-x, -y), legs along +x and +y
    const { d, bf, t: th } = steel(t), x = bf / 2, y = d / 2;
    return { outer: [[-x, -y], [x, -y], [x, -y + th], [-x + th, -y + th], [-x + th, y], [-x, y]], holes: [], w: bf, h: d };
  }
  const b = t?.b || 300, h = t?.h || 300;
  const outer: Vec2[] = [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]];
  const holes: Vec2[][] = [];
  if (shape === 'hss' && t?.t) {
    const i = t.t;
    holes.push([[-b / 2 + i, -h / 2 + i], [-b / 2 + i, h / 2 - i], [b / 2 - i, h / 2 - i], [b / 2 - i, -h * 0.5 + i]]);
  }
  return { outer, holes, w: b, h };
}

export function columnGeo(regen: Regen, c: ElementRecord): ColumnGeo {
  if (!hasPoint(c)) throw new Error(`column ${c.id} has no point`); // (from a damaged file: it is not built)
  const t = regen.doc.type(c.typeId);
  // (mirrored: its section turned over left to right, as Mirror leaves it, turnOver in src/model/ops.js; an angle is not the same both sides)
  const own = profileOf(regen, t), X = (q: Vec2): Vec2 => [-q[0], q[1]];
  const prof = c.mirrored ? { ...own, outer: own.outer.map(X).reverse(), holes: own.holes.map((h) => h.map(X).reverse()) } : own;
  const rot = c.rot || 0;
  const at = c.p;
  const xf = (p: Vec2) => G.add(G.rotate(p, rot), at);
  const z0 = regen.elev(c.baseLevel) + (c.baseOffset || 0);
  const z1 = c.topLevel ? regen.elev(c.topLevel) + (c.topOffset || 0) : z0 + (c.height || 3000);
  const outer = prof.outer.map(xf), holes = prof.holes.map((h) => h.map(xf));
  const g: ColumnGeo = { p: at, rot, outer, holes, z0, z1: Math.max(z1, z0 + 1), shape: t?.shape || 'rect', mat: t?.mat || 'm-concrete', prof };
  g.bbox = G.bbox(outer);
  g.sig = sig([outer, holes, z0, g.z1, g.mat]);
  return g;
}

export function beamProfile(_regen: Regen, t: TypeRecord | null | undefined): BeamProfile {
  const shape = t?.shape || 'rect';
  if (shape === 'I') {
    const { d, bf, tw, tf } = steel(t), x = bf / 2, w = tw / 2;
    // v across, z down from the top (top at 0)
    return {
      width: bf, depth: d,
      outer: [[-x, -d], [x, -d], [x, -d + tf], [w, -d + tf], [w, -tf], [x, -tf], [x, 0], [-x, 0], [-x, -tf], [-w, -tf], [-w, -d + tf], [-x, -d + tf]],
      holes: [],
    };
  }
  if (shape === 'C') {
    const { d, bf, tw, tf } = steel(t), x = bf / 2;
    return { width: bf, depth: d, outer: [[-x, -d], [x, -d], [x, -d + tf], [-x + tw, -d + tf], [-x + tw, -tf], [x, -tf], [x, 0], [-x, 0]], holes: [] };
  }
  if (shape === 'L') {
    // vertical leg on the -v side (its back in the member's plane), horizontal leg at the top
    const { d, bf, t: th } = steel(t), x = bf / 2;
    return { width: bf, depth: d, outer: [[-x, -d], [-x + th, -d], [-x + th, -th], [x, -th], [x, 0], [-x, 0]], holes: [] };
  }
  const b = t?.b || 230, h = t?.h || 450;
  const i = shape === 'hss' ? t?.t : 0;
  const holes: Vec2[][] = i ? [[[-b / 2 + i, -h + i], [-b / 2 + i, -i], [b / 2 - i, -i], [b / 2 - i, -h + i]]] : [];
  return { width: b, depth: h, outer: [[-b / 2, -h], [b / 2, -h], [b / 2, 0], [-b / 2, 0]], holes };
}

export function beamRaw(regen: Regen, bm: ElementRecord): BeamRaw {
  if (!hasEnds(bm)) throw new Error(`beam ${bm.id} has no ends`); // (from a damaged file: it is not built)
  const t = regen.doc.type(bm.typeId);
  const prof = beamProfile(regen, t);
  const zA = regen.elev(bm.levelId) + (bm.offA || 0);
  const zB = regen.elev(bm.levelB || bm.levelId) + (bm.offB ?? bm.offA ?? 0);
  return { t, prof, zA, zB, a: bm.a, b: bm.b };
}


// What can trim a beam's end, near a point: the columns' outlines and the beams' footprints, in a grid
// kept while the records are as they were (doc._rev) and the regen has dropped nothing (regen.counter).
// An end is trimmed only by an outline it is inside, so the ones a point is not near cannot trim it;
// they come in the document's order, as a scan of every element gives them.
const FCELL = 2000; // mm
function framingGrid(regen: Regen): FramingGrid {
  const doc = regen.doc;
  const cached = regen.framingGrid;
  if (cached && cached.rev === doc._rev && cached.counter === regen.counter) return cached;
  const items: FramingItem[] = [], cells = new Map<string, number[]>();
  // (at most 1e5 cells an item, and 1e6 in all for items of more than 100: those past it are in every
  // cell; an item of a few cells always has its own, so that it is never compared with every other)
  let keyCount = 0;
  for (const c of doc.elements()) {
    let it: FramingItem | null = null;
    if (c.cat === 'column' || c.cat === 'acolumn') { const cg = regen.get(c.id); if (cg?.outer) it = { el: c, column: true, outer: cg.outer, z0: cg.z0, z1: cg.z1 }; }
    else if (c.cat === 'beam') { const o = beamRaw(regen, c); if (o) it = { el: c, column: false, outer: G.segRect(o.a, o.b, o.prof.width / 2), z0: Math.min(o.zA, o.zB) - o.prof.depth, z1: Math.max(o.zA, o.zB) }; }
    if (!it) continue;
    const i = items.push(it) - 1;
    const xs = it.outer.map((p) => p[0]), ys = it.outer.map((p) => p[1]);
    const x0 = Math.floor((Math.min(...xs) - 1) / FCELL), x1 = Math.floor((Math.max(...xs) + 1) / FCELL);
    const y0 = Math.floor((Math.min(...ys) - 1) / FCELL), y1 = Math.floor((Math.max(...ys) + 1) / FCELL);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (!G.walkable(x0, x1, y0, y1) || count > 1e5 || (count > 100 && keyCount + count > 1e6)) { entryIn(cells, 'all', () => []).push(i); continue; }
    keyCount += count;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = `${x},${y}`; entryIn(cells, k, () => []).push(i); }
  }
  regen.framingGrid = { rev: doc._rev, counter: regen.counter, items, cells };
  return regen.framingGrid;
}
/** Another project is open in the regen (docattach): the grid of the one before, which holds its columns and beams, goes
 *  (one made for this project as it opened, src/io/openProject.js, stays). */
export function forgetFramingGrid(regen: Regen & { framingGrid?: FramingGrid }): void {
  if (regen.framingGrid?.items.some((it) => regen.doc.el(it.el.id) !== it.el)) delete regen.framingGrid;
}
function framingNear(regen: Regen, P: Vec2): FramingItem[] {
  const { items, cells } = framingGrid(regen);
  const here = cells.get(`${Math.floor(P[0] / FCELL)},${Math.floor(P[1] / FCELL)}`) || [];
  const all = cells.get('all');
  const idx = all ? [...new Set([...here, ...all])].sort((a, b) => a - b) : here;
  return idx.map((i) => items[i]);
}

export function beamGeo(regen: Regen, bm: ElementRecord): BeamGeo | null {
  const R = beamRaw(regen, bm);
  let a = R.a, b = R.b;
  const L0 = G.dist(a, b);
  if (L0 < 1) return null;
  const trimEnd = (P: Vec2, Q: Vec2, zP: number): Vec2 => {
    // Shorten the end P back to the face of a column or girder that contains it.
    let best = null as Crossing | null;
    const consider = (outer: Vec2[], z0: number, z1: number) => {
      if (zP - R.prof.depth > z1 + 1 || zP < z0 - 1) return;
      if (!G.pointInPoly(P, outer)) return;
      for (let i = 0; i < outer.length; i += 1) {
        const r = G.segSeg(P, Q, outer[i], outer[(i + 1) % outer.length]);
        if (r && r.t > 1e-6 && r.t < 0.9 && (!best || r.t > best.t)) best = r;
      }
    };
    // a column the end sits in wins over the other beams framing into that column (only what holds the
    // end can trim it: the supports near it, from a grid, in the document's order)
    const near = framingNear(regen, P);
    for (const it of near) if (it.column) consider(it.outer, it.z0, it.z1);
    if (best) return best.p;
    for (const it of near) if (!it.column && it.el.id !== bm.id) consider(it.outer, it.z0, it.z1);
    return best ? (best as Crossing).p : P;
  };
  if (!bm.noTrim) {
    const a2 = trimEnd(a, b, R.zA);
    const b2 = trimEnd(b, a, R.zB);
    // Keep the sloped beam's z consistent after trimming.
    const tA = G.dist(R.a, a2) / L0, tB = G.dist(R.a, b2) / L0;
    R.zA2 = R.zA + (R.zB - R.zA) * tA;
    R.zB2 = R.zA + (R.zB - R.zA) * tB;
    a = a2; b = b2;
  } else { R.zA2 = R.zA; R.zB2 = R.zB; }
  // what other classes change about the beam (regen.modify): each end may be set back (setback), reach
  // on (ext) or be put at a distance from its start (abs), and be coped (steel connections do all four)
  const mods = modsOf('beam', regen, bm, R);
  if (mods) {
    const d0 = G.norm(G.sub(R.b, R.a));
    for (const end of ['a', 'b']) {
      const m = mods[end];
      if (!m) continue;
      const sgn = end === 'a' ? 1 : -1;
      if (m.abs != null) {
        const p = G.add(end === 'a' ? R.a : R.b, G.mul(d0, sgn * m.abs));
        if (end === 'a') a = p; else b = p;
      } else {
        const sh = (m.setback || 0) - (m.ext || 0);
        if (end === 'a') a = G.add(a, G.mul(d0, sh)); else b = G.sub(b, G.mul(d0, sh));
      }
    }
    const tA = G.dot(G.sub(a, R.a), d0) / L0, tB = G.dot(G.sub(b, R.a), d0) / L0;
    R.zA2 = R.zA + (R.zB - R.zA) * tA;
    R.zB2 = R.zA + (R.zB - R.zA) * tB;
  }
  const d = G.norm(G.sub(b, a));
  const n = G.perp(d);
  const yOff = bm.yOff || 0; // lateral justification offset
  const a1 = G.add(a, G.mul(n, yOff)), b1 = G.add(b, G.mul(n, yOff));
  const foot = G.segRect(a1, b1, R.prof.width / 2);
  const zA = R.zA2 ?? R.zA, zB = R.zB2 ?? R.zB;
  const g: BeamGeo = {
    a: a1, b: b1, axisA: R.a, axisB: R.b, d, n, zA, zB, prof: R.prof, mat: R.t?.mat || 'm-concrete', foot,
    z0: Math.min(zA, zB) - R.prof.depth, z1: Math.max(zA, zB), L: G.dist(a1, b1), shape: R.t?.shape || 'rect',
  };
  g.bbox = G.bbox(foot);
  if (mods) {
    g.ends = mods;
    const shape = R.t?.shape, sec = steel(R.t);
    g.copes = ['a', 'b'].filter((e) => mods[e]?.cope).map((e) => ({ end: e, ...mods[e].cope }));
    if (g.copes.length && (shape === 'I' || shape === 'C')) {
      g.sec = { d: sec.d, bf: sec.bf, tw: sec.tw, tf: sec.tf, web: shape === 'C' ? (sec.tw - sec.bf) / 2 : 0 };
    } else g.copes = [];
  }
  g.sig = sig([a1, b1, g.zA, g.zB, R.prof.outer, g.mat, g.copes || null]);
  return g;
}

export function columnParts(g: ColumnGeo | null | undefined) {
  if (!g) return [];
  return [prism(g.mat, g.outer, g.holes, g.z0, g.z1)];
}

export function beamParts(g: BeamGeo | null | undefined) {
  if (!g) return [];
  const { a, b, n, zA, zB, prof } = g;
  return [sweep(g.mat, prof.outer, prof.holes, (x, y, s) => {
    const p = s ? b : a;
    const z = s ? zB : zA;
    return [p[0] + n[0] * x, p[1] + n[1] * x, z + y];
  })];
}
