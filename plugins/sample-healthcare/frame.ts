// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The grid, storeys and heights the clinic and the hospital share, and what puts elements into them. Every storey is planned alike:
// rooms along the north and south fronts, a corridor behind each, and a core of shafts, stairs, lifts and
// rooms without windows between the corridors. The south half mirrors the north, so each part is written once,
// in the coordinates of a side: x along the building, and v across it, from the wall between corridor and
// rooms (v = 0) out to the front (v = 7200), or in over the corridor (v = -2700) to the middle (v = -6300).
import type { Doc, DraftOf, LevelRec, TypeRec } from '../../src/plugin/model.js';
import type { Building } from './programme.js';

/** A point in plan, and one with its height above a storey. */
export type XY = [x: number, y: number];
export type XYZ = [x: number, y: number, z: number];
type Fields = { [field: string]: unknown };

export const BAY = 7200, DEPTH = 27000;
/** The corridor's width, and half the core's depth. */
export const CORRIDOR = 2700, CORE = 3600;
export const ROOM = 7200;
export const GRID_Y = [0, 7200, 13500, 19800, 27000];
/** Half the width of a column: glazing stops at its face. */
export const COLUMN = 300;

/** A side of the building. */
export interface Side {
  name: 'N' | 'S';
  /** v to y. */
  y(v: number): number;
  /** The rotation of an object with its back (its -y) toward the corridor. */
  back: number;
  sign: number;
}
export const NORTH: Side = { name: 'N', y: (v) => 19800 + v, back: 0, sign: 1 };
export const SOUTH: Side = { name: 'S', y: (v) => 7200 - v, back: Math.PI, sign: -1 };
export const SIDES = [NORTH, SOUTH];

/** A storey: its level, its height to the next, and its number: 0 is a basement, 1 the ground floor. */
export interface Storey { level: LevelRec; next: LevelRec | null; height: number; index: number }

// Above the ceilings, services run in layers, given as depths under the floor above: over the ducts, between the
// beams (POCKET), the main ducts just under the beams (HIGH), the ducts that cross under them (MID), the trays
// and main pipes (LOW), and the small pipes that cross under those (CROSS); then the ceiling.
export const POCKET = 400, HIGH = 740, MID = 1060, LOW = 1230, CROSS = 1360, CEILING = 1500;

// Behind the fixtures of a wet room is a services duct: how far from the corridor (in the toilets, from the middle wall)
// its panel's face is, which the fixtures hang on, and the pipes in it: the soil stack, the drain and the water.
export const DUCT_FACE = 425, WET = 260;

export class Builder {
  readonly doc: Doc;
  /** What is built, how long it is, and where its shafts' bay begins. */
  readonly of: Building;
  readonly length: number;
  readonly shaft: number;
  constructor(doc: Doc, of: Building) { this.doc = doc; this.of = of; this.length = of.bays * BAY; this.shaft = of.core.N.indexOf('shaft') * BAY; }

  add(el: DraftOf<'elements'>): string { return this.doc.addEl(el).id; }

  /** Runs through points on a storey, each joined to the next. */
  run(cat: string, st: Storey, pts: XYZ[], extra: Fields) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay, az] = pts[i - 1], [bx, by, bz] = pts[i];
      this.add({ cat, levelId: st.level.id, a: [ax, ay], b: [bx, by], offA: az, offB: bz, ...extra });
    }
  }

  duct(st: Storey, pts: XYZ[], system: string, w: number, h: number) { this.run('duct', st, pts, { typeId: 'dut-rect', system, w, h }); }
  pipe(st: Storey, pts: XYZ[], system: string, d: number, typeId = 'pt-copper') { this.run('pipe', st, pts, { typeId, system, d }); }

  /** A component, at a point of a storey; the places of its connectors above the storey, in the order of its type's. */
  place(cat: string, typeId: string, st: Storey, p: XY, rot: number, offset: number, extra: Fields = {}): XYZ[] {
    this.add({ cat, typeId, levelId: st.level.id, p, rot, offset, ...extra });
    const t = this.doc.type(typeId) as TypeRec | undefined, c = Math.cos(rot), s = Math.sin(rot), fx = extra.mirrored ? -1 : 1;
    return (t?.conns ?? []).map(({ at }): XYZ => [p[0] + fx * at[0] * c - at[1] * s, p[1] + fx * at[0] * s + at[1] * c, offset + at[2]]);
  }
}

/** A run along a corridor that others join: it is put in once all of them are known, in a piece between each two. */
export class Main {
  private taps: Set<number>;
  private b: Builder;
  private st: Storey;
  private cat: string;
  /** What a piece has beside its place, by where its middle is. */
  private extra: (x: number) => Fields;
  readonly y: number;
  readonly z: number;
  constructor(b: Builder, st: Storey, cat: string, extra: (x: number) => Fields, y: number, z: number, ends: XY) {
    this.b = b; this.st = st; this.cat = cat; this.extra = extra; this.y = y; this.z = z;
    this.taps = new Set(ends);
  }

  /** The point at x, where something joins it. */
  at(x: number): XYZ { this.taps.add(Math.round(x)); return [Math.round(x), this.y, this.z]; }

  finish() {
    const xs = [...this.taps].sort((p, q) => p - q);
    for (let i = 1; i < xs.length; i++) {
      this.b.run(this.cat, this.st, [[xs[i - 1], this.y, this.z], [xs[i], this.y, this.z]], this.extra((xs[i - 1] + xs[i]) / 2));
    }
  }
}
