// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of MEP runs and components. The network (nodes, fittings, systems, flows) is shared by
// all MEP elements: regen.shared('mep') (network.js builds it).
import * as G from '../../src/core/geom.js';
import { sig } from '../../src/plugin/geometry.js';
import { v3, straightStations, isVertical } from '../../src/geometry/sweep3d.js';
import { libraryFamily, libraryConns } from '../../src/model/library.js';
import { turnedOver } from '../../src/geometry/solids.js';
import type { ElementRecord, LibraryConnector, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { TypeRec } from '../../src/plugin/model.js';
import type { Box, Box3, Frame, PartData, Shape, Station, Vec2, Vec3 } from '../../src/plugin/geometry.js';
import type { SectionShape } from './classes.js';
import type { TypeConnector } from './catalog.js';
import type { Fitting, MEPNetwork, MEPSystem } from './network.js';
import { hasPoint } from '../../src/plugin/model.js';

/** A connector of a component, in space: where it is, the way it points, the domain it joins, its system classification, its size and its name. */
export interface Connector { p: Vec3; dir: Vec3; domain: string; cls: string; size: number; name: string }

/** A run's geometry: its centre line and section, the straight piece between its fittings (P0 to P1), the fittings it owns, its system and flow. */
export interface RunGeo {
  cat: string;
  A: Vec3;
  B: Vec3;
  P0: Vec3;
  P1: Vec3;
  dir: Vec3;
  f: Frame;
  ring: Vec2[];
  shape: SectionShape;
  w: number;
  h: number;
  nominal: number | null;
  len: number;
  vertical: boolean;
  sysId: string | null;
  sysName: string;
  system: MEPSystem | undefined;
  color: string;
  mat: string;
  flow: number | undefined;
  run: Station[];
  fittings: Fitting[];
  z0: number;
  z1: number;
  bbox: Box;
  sig?: string;
  /** Its plan outlines and its fittings', worked out once (plan.js). */
  _plan?: { run: Shape[]; fittings: Shape[][] };
}

/** A line of a library fixture's plan symbol, in its own frame: a line, a polyline, a circle or a text. */
export type PlanSymbol = (
  | { t: 'line'; a: [number, number]; b: [number, number] }
  | { t: 'pl'; pts: [number, number][]; closed?: boolean }
  | { t: 'circle'; c: [number, number]; r: number }
  | { t: 'text'; p: [number, number]; text: string; size: number }
) & { w?: string; dash?: string };
/** A fixture from a library (libraryFamily), in its own frame: its extent, its 3D parts and its plan symbol. */
export interface LibraryFamily { bbox: Box3; parts: PartData[]; plan?: PlanSymbol[] }

/** A component's geometry: a box at p turned by rot, its bottom z0 and top z1, its connectors in space; or a library fixture's family. */
export interface CompGeo {
  cat: string;
  p: Vec2;
  rot: number;
  z0: number;
  z1: number;
  w: number;
  d: number;
  h: number;
  shape: string;
  mat: string;
  neck?: number;
  neckH?: number;
  conns: Connector[];
  /** Its footprint in plan. */
  rect: Vec2[];
  /** A fixture from a library: its family (parts and plan symbol in its own frame), and the height its frame stands on. */
  family?: LibraryFamily;
  zBase?: number;
  /** Equipment on a stand: the height of its legs. */
  standH?: number;
  /** Turned over left to right in its own frame, x the other way (as Mirror leaves it: turnOver in src/model/ops.js). */
  mirrored?: boolean;
  bbox: Box;
  sig: string;
}

// A run: its straight piece (cut back to the fittings at its ends) plus the fittings it owns.
export function mepRunGeo(regen: Regen, el: ElementRecord): RunGeo | null {
  const net: MEPNetwork = regen.shared('mep');
  const R = net.runs.get(el.id);
  if (!R) return null;
  const tr = net.trims.get(el.id) ?? {};
  const P0 = v3.add(R.A, v3.mul(R.dir, tr.a)), P1 = v3.sub(R.B, v3.mul(R.dir, tr.b));
  const run = straightStations(P0, P1, R.f, R.ring);
  const fittings = net.fittings.get(el.id) || [];
  const sys = net.sysOf.get(el.id) as MEPSystem | undefined;
  let z0 = Infinity, z1 = -Infinity, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const st of [run, ...fittings.flatMap((f) => f.pieces)]) {
    for (const s of st) {
      const ez = (Math.abs(s.f.u[2]) * R.w + Math.abs(s.f.v[2]) * R.h) / 2;
      const ex = (Math.abs(s.f.u[0]) * R.w + Math.abs(s.f.v[0]) * R.h) / 2, ey = (Math.abs(s.f.u[1]) * R.w + Math.abs(s.f.v[1]) * R.h) / 2;
      z0 = Math.min(z0, s.p[2] - ez); z1 = Math.max(z1, s.p[2] + ez);
      minX = Math.min(minX, s.p[0] - ex); maxX = Math.max(maxX, s.p[0] + ex); minY = Math.min(minY, s.p[1] - ey); maxY = Math.max(maxY, s.p[1] + ey);
    }
  }
  const g: RunGeo = {
    cat: el.cat, A: R.A, B: R.B, P0, P1, dir: R.dir, f: R.f, ring: R.ring, shape: R.shape, w: R.w, h: R.h, nominal: R.nominal, len: R.len,
    vertical: isVertical(R.dir), sysId: R.sysId, sysName: sys?.name || '', system: sys, color: R.color, mat: R.mat,
    flow: net.runFlow.get(el.id), run, fittings, z0, z1, bbox: { minX, minY, maxX, maxY },
  };
  g.sig = sig([P0, P1, R.w, R.h, R.shape, R.mat, R.f.u, fittings.map((f) => [f.kind, f.pieces.map((p) => p.map((s) => s.p))])]);
  return g;
}

// A component (terminal, equipment, fixture, sprinkler, light, device): a box placed at p,
// rotated by rot (turned over left to right first where it is mirrored), its bottom `offset` above the
// level, with connectors in world space.
export function mepCompGeo(regen: Regen, el: ElementRecord): CompGeo {
  if (!hasPoint(el)) throw new Error(`${el.cat} ${el.id} has no point`); // (from a damaged file: it is not built)
  const at = el.p;
  const t: Partial<TypeRecord> = regen.doc.type(el.typeId) || {};
  const z0 = regen.elev(el.levelId) + (el.offset ?? t.offset ?? 0);
  const rot = el.rot || 0, c = Math.cos(rot), s = Math.sin(rot), fx = el.mirrored ? -1 : 1;
  const W = t.w || 600, D = t.d || 600, H = t.h || 100;
  const toW = (q: readonly number[]): Vec3 => [at[0] + fx * q[0] * c - q[1] * s, at[1] + fx * q[0] * s + q[1] * c, z0 + (q[2] || 0)];
  const rect = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W * 0.5, D / 2]].map((q): Vec2 => { const w = toW(q); return [w[0], w[1]]; });
  // interior library fixtures (t.lib, from the interior library): body, plan symbol and connectors from the library
  const own = t.lib ? libraryFamily(t as TypeRec) as LibraryFamily | null : null;
  const lib = own && el.mirrored ? turnedOver(own) : own;
  const conns = (lib ? libraryConns(t as TypeRec) : t.conns || []).map((cn: TypeConnector | LibraryConnector): Connector => ({
    p: toW(cn.at), dir: [fx * cn.dir[0] * c - cn.dir[1] * s, fx * cn.dir[0] * s + cn.dir[1] * c, cn.dir[2]], domain: cn.domain, cls: cn.cls, size: cn.size, name: cn.name,
  }));
  const top = lib ? lib.bbox.maxZ : H + (t.neckH || 0);
  const g = { cat: el.cat, p: at, rot, z0, z1: z0 + top, w: W, d: D, h: H, shape: t.shape || 'box', mat: t.mat || 'm-equip', neck: t.neck, neckH: t.neckH, conns, rect } as Partial<CompGeo> as CompGeo; // (its bbox and sig are added below)
  if (lib) Object.assign(g, { family: lib, zBase: z0, z0: z0 + lib.bbox.minZ });
  if (t.standH) g.standH = t.standH; // equipment on a stand (overhead tank): legs below its base
  if (el.mirrored) g.mirrored = true;
  g.bbox = G.bbox(rect);
  g.sig = sig([rect, z0, W, D, H, t.shape, t.mat, t.neck, t.neckH, t.lib && [t.lib, t.mirror], t.standH, !!el.mirrored]);
  return g;
}
