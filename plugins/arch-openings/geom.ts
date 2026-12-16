// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The geometry of a door, a window or a wall opening: where it sits in its host (the wall's
// section at its mid-height), its size, the side it faces and swings to, and the object its type
// is made from, if it has one. Regen keeps what it shares with walls (hostedOf, openingSize).
import * as G from '../../src/core/geom.js';
import { wallFrame, wallSection, sig } from '../../src/plugin/geometry.js';
import type { BBox } from '../../src/core/geom.js';
import type { Geo } from '../../src/plugin/geometry.js';
import type { ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';

/** What a door, a window or an opening is drawn from in plan and in 3D: its geometry, or the tool's preview of one. */
export interface InsertShape {
  /** Its centre on the wall's centre line, the wall's direction there and its left normal, and the normal toward the wall's exterior. */
  c: number[]; d: number[]; n: number[]; extN: number[];
  /** The wall's thickness there. */
  T: number;
  /** Its width and height, and the heights of its bottom and top. */
  w: number; h: number; z0: number; z1: number;
  type: Partial<TypeRecord> | null | undefined;
  /** +1 when it faces (a door swings to) the exterior side, -1 the other. */
  facing: number;
  /** +1, or -1 for a door hinged on its other side. */
  hand: number;
  /** How it opens: 'single', 'double', 'sliding', 'fixed', 'casement', 'opening' or 'family'. */
  kind: string;
  /** The geometry of the object its type is made from, where it has one. */
  family?: Geo | null;
}
/** A door's, a window's or a wall opening's geometry: where it sits in its host, and the host's section there. */
export interface OpeningGeo extends InsertShape {
  hostId: string;
  /** Its distance along the wall. */
  t: number;
  /** The wall's exterior side (+1 left of its direction). */
  s: number;
  leftOff: number; rightOff: number; cOff: number;
  type: TypeRecord | undefined;
  curvedHost: boolean;
  bbox?: BBox; sig?: string;
}

export function hostedGeo(regen: Regen, el: ElementRecord): OpeningGeo | null {
  const host = regen.doc.el(el.hostId as string);
  if (!host) return null;
  const hg0 = regen.get(host.id);
  if (!hg0?.center) return null; // (a host with no geometry of its own: its class is not loaded)
  const u = el.t;
  if (u == null) return null;
  const t = regen.doc.type(el.typeId);
  const sz = regen.openingSize(el);
  const z0 = regen.elev(host.baseLevel) + (el.sill ?? 0);
  // in a tapered or slanted wall: its thickness and centre at the insert's mid-height
  const hg = wallSection(hg0, z0 + sz.h / 2);
  const fr = wallFrame(hg, u);
  const center = fr.p;
  // Facing: the side the door swings to / the window's exterior. +1 = exterior side.
  const facing = el.flipFacing ? -1 : 1;
  const g: OpeningGeo = {
    hostId: host.id, t: u, w: sz.w, h: sz.h, z0, z1: z0 + sz.h, c: center, d: fr.d, n: fr.n,
    extN: G.mul(fr.n, hg.s), s: hg.s, T: hg.T, leftOff: hg.leftOff, rightOff: hg.rightOff, cOff: hg.cOff, type: t, facing,
    hand: el.flipHand ? -1 : 1, kind: t?.kind || 'opening', curvedHost: !!hg.arc,
  };
  if (t?.familyId) { g.family = regen.familyOf(t, el); g.kind = t.kind || 'family'; }
  g.bbox = G.bbox(G.segRect(G.sub(center, G.mul(fr.d, sz.w * 0.5)), G.add(center, G.mul(fr.d, sz.w / 2)), hg.T / 2 + sz.w));
  g.sig = sig([center, fr.d, sz, z0, hg.T, g.facing, g.hand, el.typeId, t, hg.cOff, el.values, t?.familyId && regen.doc.family(t.familyId)?.rev]); // (the type whole: its frame and leaf sizes show)
  return g;
}
