// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The structure, envelope and rooms: grids, columns, beams, slabs and footings; the fronts; the walls,
// doors and furniture of each storey; stairs, lifts and shafts.
import { BAY, CEILING, CORE, CORRIDOR, DEPTH, GRID_Y, NORTH, ROOM, SIDES } from './frame.js';
import { KITS } from './programme.js';
import type { Builder, Side, Storey, XY } from './frame.js';
import type { Kind, Kit } from './programme.js';

/** The kit of a kind of room. */
export const kitOf = (k: Kind): Kit => KITS[k];
/** The rooms of a storey above ground on a side, bay by bay; none in the basement. */
export const roomsOf = (b: Builder, st: Storey, side: Side): Kind[] => b.of.floors[st.index - 1]?.[side.name] ?? [];
/** Whether a kind of room drains to the soil stack in the middle of its bay. */
export const isWet = (k: Kind | undefined): boolean => !!k && !!(kitOf(k).basin || kitOf(k).ensuite);
/** Whether there is a soil stack in the middle of a bay: some storey has a wet room there. */
export const hasStack = (b: Builder, side: Side, bay: number): boolean => b.of.floors.some((f) => isWet(f[side.name][bay]));
/** The middle of a bay. */
export const middle = (bay: number) => bay * BAY + BAY / 2;
const box = (x0: number, y0: number, x1: number, y1: number): XY[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** How deep the footings are under the ground floor of a building with no basement. */
const FOOTING = 1500;

export function structure(b: Builder, storeys: Storey[]) {
  const { bays, basement } = b.of, LENGTH = b.length, GRID_X = Array.from({ length: bays + 1 }, (_, i) => i * BAY);
  GRID_X.forEach((x, i) => { b.add({ cat: 'grid', name: String(i + 1), a: [x, DEPTH + 5000], b: [x, -5000], bubbleA: true, bubbleB: false }); });
  GRID_Y.forEach((y, i) => { b.add({ cat: 'grid', name: 'ABCDE'[i], a: [-5000, y], b: [LENGTH + 5000, y], bubbleA: true, bubbleB: false }); });
  for (const st of storeys) {
    if (!st.next) continue;
    for (const x of GRID_X) for (const y of GRID_Y) b.add({ cat: 'column', typeId: 'sc-600x600', p: [x, y], rot: 0, baseLevel: st.level.id,
      baseOffset: basement || st !== storeys[0] ? 0 : -FOOTING, topLevel: st.next.id, topOffset: 0 });
    const beam = (p: XY, q: XY) => b.add({ cat: 'beam', typeId: 'bm-300x600', a: p, b: q, levelId: st.next?.id, offA: 0, offB: 0, usage: 'girder' });
    for (const y of GRID_Y) for (let i = 0; i < bays; i++) beam([GRID_X[i], y], [GRID_X[i + 1], y]);
    for (const x of GRID_X) for (let j = 1; j < GRID_Y.length; j++) beam([x, GRID_Y[j - 1]], [x, GRID_Y[j]]);
  }
  const [base] = storeys, plate = box(-150, -150, LENGTH + 150, DEPTH + 150);
  if (basement) b.add({ cat: 'footing', typeId: 'fd-raft600', levelId: base.level.id, offset: 0, boundary: box(-900, -900, LENGTH + 900, DEPTH + 900) });
  else {
    const pad = { cat: 'footing', typeId: 'fd-2400', rot: 0, levelId: base.level.id, offset: -FOOTING };
    for (const x of GRID_X) for (const y of GRID_Y) b.add({ ...pad, p: [x, y] });
  }
  for (const st of storeys) {
    if (!st.index) continue;
    if (st.next) b.add({ cat: 'floor', typeId: 'ft-rcc200', levelId: st.level.id, offset: 0, boundary: plate, structural: true });
    else b.add({ cat: 'roof', typeId: 'rt-rcc', levelId: st.level.id, baseOffset: -156, boundary: plate, slopes: [null, null, null, null] });
  }
}

/** The fronts: a wall round each storey with a window to each half bay, glazed where a waiting area is; the basement's retaining walls; the parapet. */
export function envelope(b: Builder, storeys: Storey[]) {
  const LENGTH = b.length, BAYS = b.of.bays;
  const corners: XY[] = [[0, DEPTH], [LENGTH, DEPTH], [LENGTH, 0], [0, 0]]; // (clockwise: the outside is outside)
  for (const st of storeys) {
    const wall = (typeId: string, p: XY, q: XY, extra = {}) => b.add({
      cat: 'wall', typeId, a: p, b: q, baseLevel: st.level.id, baseOffset: 0, topLevel: st.next?.id ?? null,
        ...(st.next ? { topOffset: 0 } : { height: 1100 }), loc: 'center', roomBounding: true, ...extra,
    });
    if (!st.next || !st.index) {
      for (let i = 0; i < 4; i++) wall(st.index ? 'wt-rcc200' : 'wt-rcc300', corners[i], corners[(i + 1) % 4]);
      continue;
    }
    // each end: the corridors look out through a window, or have a way in on the ground floor
    for (const [i, x] of [[1, LENGTH], [3, 0]]) {
      const id = wall('wt-aac200', corners[i], corners[(i + 1) % 4]);
      for (const side of SIDES) {
        const t = x ? DEPTH - side.y(-CORRIDOR / 2) : side.y(-CORRIDOR / 2);
        b.add(st.index === 1 ? { cat: 'door', typeId: 'dt-df1200', hostId: id, t, sill: 0 } : { cat: 'window', typeId: 'wn-sl1800', hostId: id, t, sill: 750 });
      }
    }
    // each front, in stretches of glazing and of wall
    for (const side of SIDES) {
      const y = side.y(ROOM), rooms = roomsOf(b, st, side), glazed = (i: number) => kitOf(rooms[i]).open;
      for (let i = 0, j = 0; i < BAYS; i = j) {
        while (j < BAYS && glazed(j) === glazed(i)) j++;
        const [p, q]: XY[] = side.sign > 0 ? [[i * BAY, y], [j * BAY, y]] : [[j * BAY, y], [i * BAY, y]];
        if (glazed(i)) { wall('wt-cw2', p, q); continue; }
        const id = wall('wt-aac200', p, q);
        for (let k = 0; k < (j - i) * 2; k++) b.add({ cat: 'window', typeId: 'wn-sl1800', hostId: id, t: 1800 + k * 3600, sill: 750 });
      }
    }
  }
}

/** The walls, doors, ceilings and furniture of a storey. */
export function interiors(b: Builder, st: Storey) {
  if (!st.next) return;
  const top = st.next.id, LENGTH = b.length;
  const wall = (p: XY, q: XY, typeId = 'wt-gyp100') => b.add({ cat: 'wall', typeId, a: p, b: q, baseLevel: st.level.id, baseOffset: 0, topLevel: top,
    topOffset: 0, loc: 'center', roomBounding: true });
  const door = (hostId: string, t: number, typeId: string) => b.add({ cat: 'door', typeId, hostId, t, sill: 0 });
  if (st.index) for (const side of SIDES) { frontRooms(b, st, side, wall, door); }
  for (const side of SIDES) coreRooms(b, st, side, wall, door);
  wall([0, GRID_Y[2]], [LENGTH, GRID_Y[2]], 'wt-brick115');
  if (!st.index) return;
  const ceiling = (boundary: XY[], typeId = 'ct-grid') => b.add({ cat: 'ceiling', typeId, levelId: st.level.id, offset: st.height - CEILING, boundary });
  for (const side of SIDES) {
    const y0 = side.y(80), y1 = side.y(ROOM - 120), c0 = side.y(-80), c1 = side.y(-CORRIDOR + 80);
    ceiling(box(120, Math.min(y0, y1), LENGTH - 120, Math.max(y0, y1)));
    ceiling(box(120, Math.min(c0, c1), LENGTH - 120, Math.max(c0, c1)));
  }
}

type AddWall = (p: XY, q: XY, typeId?: string) => string;
type AddDoor = (hostId: string, t: number, typeId: string) => string;

function frontRooms(b: Builder, st: Storey, side: Side, wall: AddWall, door: AddDoor) {
  const rooms = roomsOf(b, st, side), BAYS = b.of.bays, y = (v: number) => side.y(v);
  // the wall to the corridor, between the areas open to it, with the rooms' doors
  for (let i = 0, j = 0; i < BAYS; i = j) {
    while (j < BAYS && !!kitOf(rooms[j]).open === !!kitOf(rooms[i]).open) j++;
    if (kitOf(rooms[i]).open) continue;
    const id = wall([i * BAY, y(0)], [j * BAY, y(0)], 'wt-brick115');
    for (let k = i; k < j; k++) for (const h of [-1, 1]) door(id, middle(k) + h * 2700 - i * BAY, 'dt-df1200');
  }
  rooms.forEach((kind, bay) => {
    const kit = kitOf(kind), xc = middle(bay);
    if (bay && !(kit.open && kitOf(rooms[bay - 1]).open)) wall([bay * BAY, y(0)], [bay * BAY, y(ROOM)]);
    if (!kit.whole) wall([xc, y(0)], [xc, y(ROOM)], 'wt-brick115');
    else if (hasStack(b, side, bay)) { // (the soil stack that comes down through the room is boxed in)
      wall([xc - 250, y(0)], [xc - 250, y(700)]);
      wall([xc - 250, y(700)], [xc + 250, y(700)]);
      wall([xc + 250, y(700)], [xc + 250, y(0)]);
    }
    for (const h of [-1, 1]) {
      const x = (s: number) => xc + h * s;
      if (kit.ensuite) {
        wall([xc, y(2400)], [x(1900), y(2400)]);
        door(wall([x(1900), y(0)], [x(1900), y(2400)]), 1700, 'dt-sf750');
      }
      for (const [typeId, s, v, turn] of kit.furniture) {
        // (turned in quarters, from its back toward the front of the building; a bed's head is to the wall beside it)
        const rot = turn % 2 ? (turn === 3 ? -h : h) * (Math.PI / 2) : (turn ? Math.PI : 0) + side.back;
        b.add({ cat: 'furniture', typeId, p: [x(s), y(v)], rot, levelId: st.level.id, offset: 0 });
      }
    }
  });
}

function coreRooms(b: Builder, st: Storey, side: Side, wall: AddWall, door: AddDoor) {
  const y0 = side.y(-CORRIDOR), y1 = side.y(-CORRIDOR - CORE), rooms = b.of.core[side.name], LENGTH = b.length;
  const front = wall([0, y0], [LENGTH, y0], 'wt-brick115');
  rooms.forEach((kind, bay) => {
    const x = bay * BAY;
    if (bay) wall([x, y0], [x, y1], [kind, rooms[bay - 1]].some((k) => k === 'lifts' || k === 'lift') || kind === 'shaft' ? 'wt-rcc200' : 'wt-brick115');
    if (kind === 'lifts') {
      for (const k of [1, 2]) wall([x + k * 2400, y0], [x + k * 2400, y1], 'wt-rcc200');
      for (const k of [0, 1, 2]) door(front, x + 1200 + k * 2400, 'dt-df1200');
    } else if (kind === 'lift') { // (one, and a store beside it)
      wall([x + 2400, y0], [x + 2400, y1], 'wt-rcc200');
      door(front, x + 1200, 'dt-df1200');
      door(front, x + 6200, 'dt-sf900');
    } else if (kind === 'toilets') {
      wall([x + BAY / 2, y0], [x + BAY / 2, y1], 'wt-brick115');
      for (const k of [900, BAY - 900]) door(front, x + k, 'dt-sf900');
    } else if (kind === 'stair') door(front, side.name === 'N' ? 6500 : LENGTH - 6500, 'dt-sf1000');
    else if (kind === 'nurse' && st.index) { for (const k of [1800, 5400]) door(front, x + k, 'dt-op900'); } else door(front, x + 6200, 'dt-sf900');
  });
}

/** The two stairs, from the basement to the roof, each with its railings; and the openings for them, the lifts and the shafts. */
export function vertical(b: Builder, storeys: Storey[]) {
  const LENGTH = b.length, roof = storeys[storeys.length - 1], last = storeys[storeys.length - 2], [base] = storeys;
  const hole = (x0: number, x1: number, ya: number, yb: number, top: Storey, topOffset: number) => b.add({
    cat: 'shaft', boundary: box(x0, Math.min(ya, yb), x1, Math.max(ya, yb)), baseLevel: base.level.id, baseOffset: 1000, topLevel: top.level.id, topOffset,
  });
  for (const side of SIDES) {
    const y = (w: number) => side.y(-CORRIDOR - w), west = side === NORTH;
    const x = (d: number) => (west ? d : LENGTH - d);
    for (const st of storeys) {
      if (!st.next) continue;
      const run = (Math.ceil(st.height / 175) / 2 - 1) * 250;
      const id = b.add({
        cat: 'stair', typeId: 'st-rcc', baseLevel: st.level.id, baseOffset: 0, topLevel: st.next.id, topOffset: 0, width: 1400,
        runs: [{ a: [x(5900), y(1000)], b: [x(5900 - run), y(1000)] }, { a: [x(5900 - run), y(2560)], b: [x(5900), y(2560)] }],
      });
      for (const s of ['left', 'right']) b.add({ cat: 'railing', typeId: 'rl-1050', hostId: id, side: s, levelId: st.level.id });
    }
    hole(Math.min(x(1150), x(5900)), Math.max(x(1150), x(5900)), y(280), y(3280), roof, 200);
    hole(b.shaft + 200, b.shaft + 6950, y(400), y(3300), roof, 200);
    b.of.core[side.name].forEach((kind, bay) => {
      const lifts = kind === 'lifts' ? [0, 1, 2] : kind === 'lift' ? [0] : [];
      for (const k of lifts) hole(bay * BAY + k * 2400 + 200, bay * BAY + k * 2400 + 2200, y(200), y(3300), last, 200);
    });
    // the head of each stair, on the roof
    const e = [x(200), x(7000)].sort((p, q) => p - q), f = [y(120), y(3400)].sort((p, q) => p - q);
    const ring: XY[] = [[e[0], f[1]], [e[1], f[1]], [e[1], f[0]], [e[0], f[0]]];
    const walls = ring.map((p, i) => b.add({ cat: 'wall', typeId: 'wt-aac200', a: p, b: ring[(i + 1) % 4], baseLevel: roof.level.id, baseOffset: 0,
      topLevel: null, height: 2800, loc: 'center', roomBounding: true }));
    b.add({ cat: 'door', typeId: 'dt-sf1000', hostId: walls[west ? 1 : 3], t: 1000, sill: 0 });
    b.add({ cat: 'roof', typeId: 'rt-rcc', levelId: roof.level.id, baseOffset: 2800, boundary: box(e[0] - 200, f[0] - 200, e[1] + 200, f[1] + 200),
      slopes: [null, null, null, null] });
  }
}
