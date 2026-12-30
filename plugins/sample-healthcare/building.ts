// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The structure and rooms: grids, columns, beams, slabs, footings and piles; the walls, doors and furniture of each
// storey; stairs, lifts and shafts.
import { BAY, CEILING, COLUMN, CORE, CORRIDOR, DEPTH, DUCT_FACE, GRID_Y, NORTH, ROOM, SIDES, WET } from './frame.js';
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
/** Half the width of the duct round a soil stack. */
const STACK_BOX = 250;
/**
 * What outlets go on at the side of half a bay (h: -1 the west half, 1 the east), and how far its face is from the bay's
 * middle: a partition, the building's end wall, or the column where the room is open to the next.
 */
export function sideFace(b: Builder, st: Storey, side: Side, bay: number, h: number): { s: number; column?: boolean } {
  const rooms = roomsOf(b, st, side), next = rooms[bay + h];
  if (!next) return { s: BAY / 2 - 112 };
  return kitOf(rooms[bay]).open && kitOf(next).open ? { s: BAY / 2 - 300, column: true } : { s: BAY / 2 - 50 };
}
const box = (x0: number, y0: number, x1: number, y1: number): XY[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** How deep the footings are under the ground floor of a building with no basement. */
const FOOTING = 1500;
/** Beams and walls stop this far under the slab's top: two faces in one plane would show through each other. */
const UNDER = 20;
/** How deep the piles under a basement reach. */
const PILE = 9600;

/** The outline of a storey's slab. */
const plateOf = (b: Builder) => box(-150, -150, b.length + 150, DEPTH + 150);

export function structure(b: Builder, storeys: Storey[]) {
  const { bays, basement } = b.of, LENGTH = b.length, GRID_X = Array.from({ length: bays + 1 }, (_, i) => i * BAY);
  GRID_X.forEach((x, i) => { b.add({ cat: 'grid', name: String(i + 1), a: [x, DEPTH + 5000], b: [x, -5000], bubbleA: true, bubbleB: false }); });
  GRID_Y.forEach((y, i) => { b.add({ cat: 'grid', name: 'ABCDE'[i], a: [-5000, y], b: [LENGTH + 5000, y], bubbleA: true, bubbleB: false }); });
  for (const st of storeys) {
    if (!st.next) continue;
    for (const x of GRID_X) for (const y of GRID_Y) b.add({ cat: 'column', typeId: 'sc-600x600', p: [x, y], rot: 0, baseLevel: st.level.id,
      baseOffset: basement || st !== storeys[0] ? 0 : -FOOTING, topLevel: st.next.id, topOffset: 0,
      // (rooms end at the columns that glazing stops at)
      ...(st.index && (y === 0 || y === DEPTH || (y === DEPTH / 2 && (!x || x === LENGTH))) ? { roomBounding: true } : {}) });
    const beam = (p: XY, q: XY) => b.add({ cat: 'beam', typeId: 'bm-300x600', a: p, b: q, levelId: st.next?.id, offA: -UNDER, offB: -UNDER, usage: 'girder' });
    for (const y of GRID_Y) for (let i = 0; i < bays; i++) beam([GRID_X[i], y], [GRID_X[i + 1], y]);
    for (const x of GRID_X) for (let j = 1; j < GRID_Y.length; j++) beam([x, GRID_Y[j - 1]], [x, GRID_Y[j]]);
  }
  const [base] = storeys, plate = plateOf(b);
  if (basement) {
    b.add({ cat: 'footing', typeId: 'fd-raft600', levelId: base.level.id, offset: 0, boundary: box(-900, -900, LENGTH + 900, DEPTH + 900) });
    for (const x of GRID_X) for (const y of GRID_Y) b.add({ cat: 'column', typeId: 'sc-pile600', p: [x, y], rot: 0, baseLevel: base.level.id, baseOffset: -PILE,
      topLevel: base.level.id, topOffset: -600 });
  } else {
    const pad = { cat: 'footing', typeId: 'fd-2400', rot: 0, levelId: base.level.id, offset: -FOOTING };
    for (const x of GRID_X) for (const y of GRID_Y) b.add({ ...pad, p: [x, y] });
    // (the ground floor's walls stand on beams from pad to pad)
    const tie = (p: XY, q: XY) => b.add({ cat: 'beam', typeId: 'bm-300x450', a: p, b: q, levelId: base.level.id, offA: -200, offB: -200, usage: 'girder' });
    for (const y of GRID_Y) for (let i = 0; i < bays; i++) tie([GRID_X[i], y], [GRID_X[i + 1], y]);
    for (const x of GRID_X) for (let j = 1; j < GRID_Y.length; j++) tie([x, GRID_Y[j - 1]], [x, GRID_Y[j]]);
  }
  for (const st of storeys) {
    if (st.index && st.next) b.add({ cat: 'floor', typeId: 'ft-rcc200', levelId: st.level.id, offset: 0, boundary: plate, structural: true });
  }
}

/** The walls, doors, ceilings and furniture of a storey. */
export function interiors(b: Builder, st: Storey) {
  if (!st.next) return;
  const top = st.next.id, LENGTH = b.length;
  const wall: AddWall = (p, q, typeId = 'wt-gyp100', extra = {}) => b.add({ cat: 'wall', typeId, a: p, b: q, baseLevel: st.level.id, baseOffset: 0,
    topLevel: top, topOffset: -UNDER, loc: 'center', roomBounding: true, ...extra });
  const door = (hostId: string, t: number, typeId: string) => b.add({ cat: 'door', typeId, hostId, t, sill: 0 });
  if (st.index) for (const side of SIDES) { frontRooms(b, st, side, wall, door); }
  for (const side of SIDES) coreRooms(b, st, side, wall, door);
  wall([0, GRID_Y[2]], [LENGTH, GRID_Y[2]], 'wt-brick115');
  if (!st.index) return;
  const ceiling = (boundary: XY[], typeId = 'ct-grid') => b.add({ cat: 'ceiling', typeId, levelId: st.level.id, offset: st.height - CEILING, boundary });
  for (const side of SIDES) {
    const over = (x0: number, x1: number, v0: number, v1: number) => ceiling(box(x0, Math.min(side.y(v0), side.y(v1)), x1, Math.max(side.y(v0), side.y(v1))));
    over(112, LENGTH - 112, -CORRIDOR + FACE, -FACE);
    // (where the rooms are open to the corridor their ceiling goes on over the line between them)
    for (const [i, j, open] of stretches(roomsOf(b, st, side))) {
      over(i ? i * BAY : 112, j < b.of.bays ? j * BAY : LENGTH - 112, open ? -FACE : FACE, ROOM - 112);
    }
    b.of.core[side.name].forEach((kind, bay) => {
      if (['stair', 'shaft', 'lifts'].includes(kind)) return;
      const from = kind === 'lift' ? 2500 : bay ? 100 : 112, to = BAY - (bay < b.of.bays - 1 ? 100 : 112);
      over(bay * BAY + from, bay * BAY + to, -CORRIDOR - CORE + FACE, -CORRIDOR - FACE);
    });
  }
}

/** How far the face of a brick partition is from its middle. */
const FACE = 57;
/** The stretches of a front's rooms that are open to the corridor, and those that are not: from one bay to another. */
function stretches(rooms: Kind[]) {
  const out: [from: number, to: number, open: boolean][] = [];
  rooms.forEach((k, i) => {
    const open = !!kitOf(k).open, last = out[out.length - 1];
    if (last?.[2] === open) last[1] = i + 1; else out.push([i, i + 1, open]);
  });
  return out;
}

type AddWall = (p: XY, q: XY, typeId?: string, extra?: object) => string;
type AddDoor = (hostId: string, t: number, typeId: string) => string;

function frontRooms(b: Builder, st: Storey, side: Side, wall: AddWall, door: AddDoor) {
  const rooms = roomsOf(b, st, side), y = (v: number) => side.y(v);
  /** The panel of a services duct: up to just over the ceiling, where the pipes come into it. */
  const panel = (p: XY, q: XY) => wall(p, q, 'wt-gyp100', { topLevel: null, topOffset: 0, height: st.height - CEILING + 100 });
  // the wall to the corridor, between the areas open to it, with the rooms' doors
  for (const [i, j, open] of stretches(rooms)) {
    if (open) continue;
    const id = wall([i * BAY, y(0)], [j * BAY, y(0)], 'wt-brick115');
    for (let k = i; k < j; k++) for (const h of [-1, 1]) door(id, middle(k) + h * 2700 - i * BAY, 'dt-df1200');
  }
  rooms.forEach((kind, bay) => {
    const kit = kitOf(kind), xc = middle(bay);
    if (bay && !(kit.open && kitOf(rooms[bay - 1]).open)) wall([bay * BAY, y(0)], [bay * BAY, y(ROOM)]);
    const duct = DUCT_FACE - 50;
    if (!kit.whole) wall([xc, y(0)], [xc, y(ROOM)], 'wt-brick115');
    else if (hasStack(b, side, bay)) { // (the soil stack that comes down through the room is boxed in, on all sides where the room is open)
      const [w, e] = [xc - STACK_BOX, xc + STACK_BOX], from = kit.open ? WET - (duct - WET) : 0;
      wall([w, y(from)], [w, y(duct)]);
      wall([w, y(duct)], [e, y(duct)]);
      wall([e, y(duct)], [e, y(from)]);
      if (kit.open) wall([e, y(from)], [w, y(from)]);
    }
    for (const h of [-1, 1]) {
      const x = (s: number) => xc + h * s;
      // the duct behind the basin, and the water closet, that hang on it
      if (kit.ensuite || kit.basin) {
        const [from, to] = [kit.whole ? STACK_BOX : 0, kit.ensuite ? 1900 : 1750];
        panel([x(from), y(duct)], [x(to), y(duct)]);
        if (!kit.ensuite) panel([x(to), y(duct)], [x(to), y(0)]);
      }
      if (kit.ensuite) {
        wall([xc, y(2400)], [x(1900), y(2400)]);
        door(wall([x(1900), y(0)], [x(1900), y(2400)]), 1700, 'dt-sf750');
      }
      for (const [typeId, s, v, turn] of kit.furniture) {
        if (!s && h > 0) continue; // (in the middle of the bay: there is one)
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
    if (bay) wall([x, y0], [x, y1], [kind, rooms[bay - 1]].some((k) => k === 'stair' || k === 'lifts' || k === 'lift')
      || kind === 'shaft' ? 'wt-rcc200' : 'wt-brick115');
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
      if (st.index) cubicles(st, side, x, wall, door);
    } else if (kind === 'stair') door(front, side.name === 'N' ? 6500 : LENGTH - 6500, 'dt-sf1000');
    else if (kind === 'nurse' && st.index) { for (const k of [1800, 5400]) door(front, x + k, 'dt-op900'); } else door(front, x + 6200, 'dt-sf900');
  });
}

/** The duct behind the toilets' water closets, along the middle wall, and a cubicle round each. */
function cubicles(st: Storey, side: Side, x0: number, wall: AddWall, door: AddDoor) {
  const y = (d: number) => side.y(-CORRIDOR - CORE + d), low = { topLevel: null, topOffset: 0 }, DEEP = 1950;
  wall([x0, y(DUCT_FACE - 50)], [x0 + BAY, y(DUCT_FACE - 50)], 'wt-gyp100', { ...low, height: st.height - CEILING + 100 });
  const thin = (p: XY, q: XY) => wall(p, q, 'wt-cubicle', { ...low, height: 2150, roomBounding: false });
  for (const half of [TOILETS.slice(0, 3), TOILETS.slice(3)]) {
    const from = half[0] < BAY / 2 ? 57 : BAY / 2 + 57, to = from + BAY / 2 - 114, front = thin([x0 + from, y(DEEP)], [x0 + to, y(DEEP)]);
    for (const x of half) door(front, x - from, 'dt-sf750');
    for (const x of half.slice(1)) thin([x0 + x - 500, y(DUCT_FACE)], [x0 + x - 500, y(DEEP)]);
  }
}
/** Where in their bay the toilets' water closets stand. */
export const TOILETS = [650, 1650, 2650, 4550, 5550, 6550];

/**
 * The stairs' plan, from the end of the building (d) and from the corridor's wall (w): the landing between a flight up and the
 * flight back from A to B, the flights from B to C, where the floor is; W wide each, from the wall's face; the second beside
 * the face of the beams in the middle.
 */
const STAIR = { A: COLUMN, B: 1900, C: 5150, W: 1600, FROM: 70, TO: CORE - 150 };

/** The two stairs, from the basement to the roof, each with its railings; the openings for them, the lifts and the shafts; and the roof, with its own. */
export function vertical(b: Builder, storeys: Storey[]) {
  const LENGTH = b.length, roof = storeys[storeys.length - 1], last = storeys[storeys.length - 2], [base] = storeys;
  const span = (x0: number, x1: number, ya: number, yb: number) => box(Math.min(x0, x1), Math.min(ya, yb), Math.max(x0, x1), Math.max(ya, yb));
  const hole = (x0: number, x1: number, ya: number, yb: number) => b.add({
    cat: 'shaft', boundary: span(x0, x1, ya, yb), baseLevel: base.level.id, baseOffset: 1000, topLevel: last.level.id, topOffset: 200 });
  const open: XY[][] = []; // (in the roof)
  for (const side of SIDES) {
    const y = (w: number) => side.y(-CORRIDOR - w), west = side === NORTH, { A, B, C, W, FROM, TO } = STAIR;
    const x = (d: number) => (west ? d : LENGTH - d), up = y(FROM + W / 2), down = y(TO - W / 2);
    for (const st of storeys) {
      if (!st.next) continue;
      const id = b.add({
        cat: 'stair', typeId: st.height > 4500 ? 'st-rcc' : 'st-rcc-150', baseLevel: st.level.id, baseOffset: 0, topLevel: st.next.id, topOffset: 0, width: W,
        runs: [{ a: [x(C), up], b: [x(B), up] }, { a: [x(B), down], b: [x(C), down] }],
      });
      // balusters in the well, and a handrail along the walls: the corridor's, an upstand at the landing's end, and a
      // lining in line with the beams over the middle wall
      b.add({ cat: 'railing', typeId: 'rl-1050', hostId: id, side: 'left', levelId: st.level.id });
      b.add({ cat: 'railing', typeId: 'rl-stair', hostId: id, side: 'right', levelId: st.level.id });
      const wall = (typeId: string, p: XY, q: XY, more: object) => b.add({ cat: 'wall', typeId, a: p, b: q, baseLevel: st.level.id, baseOffset: 0,
        loc: 'center',
        roomBounding: false, ...more });
      wall('wt-lining', [x(A), y(TO + 40)], [x(BAY - COLUMN), y(TO + 40)], { topLevel: st.next.id, topOffset: -UNDER });
      wall('wt-upstand', [x(A - 50), y(FROM)], [x(A - 50), y(CORE - COLUMN)], { baseOffset: st.height / 2 - 150, topLevel: null, height: 1250 });
      // where the flights meet a floor, from railing to railing; on the roof, to the wall
      const rail = (path: XY[]) => b.add({ cat: 'railing', typeId: 'rl-1050', path, levelId: st.next?.id, offset: 0 });
      rail([[x(C + 10), y(TO - W + 50)], [x(C + 10), y(st.next.id === roof.level.id ? FROM + 10 : FROM + W - 50)]]);
    }
    hole(x(150), x(C), y(FROM), y(TO));
    hole(b.shaft + 200, b.shaft + 6950, y(400), y(3300));
    open.push(span(x(HEAD + 120), x(C), y(FROM), y(TO))); // (what comes up a shaft goes through the roof where it is)
    b.of.core[side.name].forEach((kind, bay) => {
      const lifts = kind === 'lifts' ? [0, 1, 2] : kind === 'lift' ? [0] : [];
      for (const k of lifts) hole(bay * BAY + k * 2400 + 200, bay * BAY + k * 2400 + 2200, y(200), y(3300));
    });
    // the head of each stair, on the roof: clear of the parapet, its walls' inside in line with the stair's, and its own roof over
    // the walls' faces
    const e = [x(HEAD), x(7000)].sort((p, q) => p - q), f = [y(FROM - 120), y(TO + 120)].sort((p, q) => p - q);
    const ring: XY[] = [[e[0], f[1]], [e[1], f[1]], [e[1], f[0]], [e[0], f[0]]];
    const walls = ring.map((p, i) => b.add({ cat: 'wall', typeId: 'wt-panel', a: p, b: ring[(i + 1) % 4], baseLevel: roof.level.id, baseOffset: 0,
      topLevel: null, height: 2800, loc: 'coreCenter', roomBounding: true }));
    b.add({ cat: 'door', typeId: 'dt-sf1000', hostId: walls[west ? 1 : 3], t: 1000, sill: 0 });
    b.add({ cat: 'roof', typeId: 'rt-rcc', levelId: roof.level.id, baseOffset: 2800, boundary: box(e[0] - 420, f[0] - 420, e[1] + 420, f[1] + 420),
      slopes: [null, null, null, null] });
  }
  b.add({ cat: 'roof', typeId: 'rt-rcc', levelId: roof.level.id, baseOffset: UNDER - 156, boundary: plateOf(b), holes: open,
    slopes: [null, null, null, null] });
}
/** Where the core of the outer wall of a stair's head is, from the end of the building: its face is just inside the parapet. */
const HEAD = 460;
